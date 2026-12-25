package geminibanana

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"math"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	_ "golang.org/x/image/webp"

	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"
	"github.com/fatballfish/pic-gallery/internal/provider"
)

const Adapter = nativeimage.AdapterBanana
const DefaultBaseURL = "https://api.mikiko.cc/antigravity"
const defaultUserAgent = "MikikoStudio/1.0"

type Config struct {
	BaseURL    string
	APIKey     string
	HTTPClient *http.Client
	Profile    *nativeimage.CapabilityProfile
}

type Client struct {
	config Config
}

func New(c Config) *Client {
	if strings.TrimSpace(c.BaseURL) == "" {
		c.BaseURL = DefaultBaseURL
	}
	if c.HTTPClient == nil {
		c.HTTPClient = &http.Client{Timeout: 600 * time.Second}
	}
	return &Client{config: c}
}

func (c *Client) Generate(ctx context.Context, r provider.ImageRequest) (provider.ImageResponse, error) {
	if r.Operation == "" {
		r.Operation = nativeimage.OperationGenerate
	}
	if r.Operation != nativeimage.OperationGenerate {
		return provider.ImageResponse{}, fmt.Errorf("Generate requires generate operation")
	}
	return c.run(ctx, r)
}

func (c *Client) Edit(ctx context.Context, r provider.ImageRequest) (provider.ImageResponse, error) {
	if r.Operation == "" {
		r.Operation = nativeimage.OperationEdit
	}
	if r.Operation != nativeimage.OperationEdit {
		return provider.ImageResponse{}, fmt.Errorf("Gemini Banana supports generate and edit only")
	}
	return c.run(ctx, r)
}

func (c *Client) run(ctx context.Context, r provider.ImageRequest) (provider.ImageResponse, error) {
	p, ok := nativeimage.ProfileForModel(r.Model)
	if c.config.Profile != nil {
		if err := nativeimage.ValidateProfile(*c.config.Profile); err != nil {
			return provider.ImageResponse{}, err
		}
		if ok && c.config.Profile.Model != r.Model {
			return provider.ImageResponse{}, fmt.Errorf("profile model conflicts with request model")
		}
		p = *c.config.Profile
		ok = true
	}
	if !ok || p.Adapter != Adapter {
		return provider.ImageResponse{}, fmt.Errorf("unknown Gemini Banana model profile %q", r.Model)
	}
	if r.Mask != nil || r.Quality != "" || r.OutputCompression != 0 || r.Moderation != "" || r.User != "" || r.SendResponseFormat {
		return provider.ImageResponse{}, fmt.Errorf("unsupported Gemini Banana request field")
	}
	if r.ResponseFormat != "" && r.ResponseFormat != provider.ResponseFormatURL && r.ResponseFormat != provider.ResponseFormatB64JSON {
		return provider.ImageResponse{}, fmt.Errorf("unsupported response format")
	}

	aspectRatio, imageSize, err := resolveBananaImageConfig(p, r.AspectRatio, r.Size)
	if err != nil {
		return provider.ImageResponse{}, err
	}
	count := r.OutputImageCount
	if count <= 0 {
		count = 1
	}
	if err := nativeimage.ValidateRequest(p, nativeimage.ValidationRequest{
		Operation:      r.Operation,
		Prompt:         r.Prompt,
		Size:           imageSize,
		AspectRatio:    aspectRatio,
		OutputFormat:   r.OutputFormat,
		Background:     r.Background,
		Count:          count,
		ReferenceCount: len(r.ReferenceImages),
		Options:        r.NativeOptions,
	}); err != nil {
		return provider.ImageResponse{}, err
	}

	parts := make([]map[string]any, 0, len(r.ReferenceImages)+1)
	for _, im := range r.ReferenceImages {
		allowedFormat := false
		for _, format := range p.InputFormats {
			if im.MIMEType == "image/"+format {
				allowedFormat = true
				break
			}
		}
		if !allowedFormat || len(im.Data) == 0 || !validMIME(im.MIMEType) {
			return provider.ImageResponse{}, fmt.Errorf("unsupported or empty Gemini Banana reference image")
		}
		if err := nativeimage.ValidateReference(ctx, Adapter, r.Operation, im.MIMEType, im.Data); err != nil {
			return provider.ImageResponse{}, err
		}
		parts = append(parts, map[string]any{
			"inlineData": map[string]any{
				"mimeType": im.MIMEType,
				"data":     base64.StdEncoding.EncodeToString(im.Data),
			},
		})
	}
	parts = append(parts, map[string]any{"text": r.Prompt})

	modalities := []string{"TEXT", "IMAGE"}
	routeMode := "auto"
	authMode := "x-goog-api-key"
	var temperature *float64
	if r.NativeOptions != nil && r.NativeOptions.Banana != nil {
		b := r.NativeOptions.Banana
		if len(b.ResponseModalities) > 0 {
			modalities = make([]string, 0, len(b.ResponseModalities))
			for _, item := range b.ResponseModalities {
				modalities = append(modalities, strings.ToUpper(strings.TrimSpace(item)))
			}
		}
		if b.RouteMode != "" {
			routeMode = b.RouteMode
		}
		if b.AuthMode != "" {
			authMode = b.AuthMode
		}
		if b.Temperature != nil {
			v := *b.Temperature
			temperature = &v
		}
	}

	// NOTE: Never send maxOutputTokens — Banana image models reject max_output_tokens with 400 INVALID_ARGUMENT.
	generationConfig := map[string]any{
		"responseModalities": modalities,
		"imageConfig": map[string]any{
			"aspectRatio": aspectRatio,
			"imageSize":   imageSize,
		},
	}
	if temperature != nil {
		generationConfig["temperature"] = *temperature
	}
	payload := map[string]any{
		"contents": []map[string]any{
			{
				"role":  "user",
				"parts": parts,
			},
		},
		"generationConfig": generationConfig,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return provider.ImageResponse{}, fmt.Errorf("marshal Gemini Banana payload: %w", err)
	}
	endpoint, err := generateContentEndpoint(c.config.BaseURL, r.Model, routeMode, authMode, c.config.APIKey)
	if err != nil {
		return provider.ImageResponse{}, err
	}

	var aggregated provider.ImageResponse
	var totalPromptTokens, totalOutputTokens, totalThoughtsTokens, totalImageTokens, totalTokens int64
	var rawSnapshots []json.RawMessage

	for i := 0; i < count; i++ {
		singleResp, usageStats, raw, callErr := c.doSingleGenerate(ctx, endpoint, authMode, body, r.Operation)
		if callErr != nil {
			return provider.ImageResponse{}, callErr
		}
		if aggregated.Created == 0 {
			aggregated.Created = singleResp.Created
			aggregated.Operation = r.Operation
			aggregated.ProviderRequestID = singleResp.ProviderRequestID
		}
		aggregated.Data = append(aggregated.Data, singleResp.Data...)
		totalPromptTokens += usageStats.promptTokens
		totalOutputTokens += usageStats.outputTokens
		totalThoughtsTokens += usageStats.thoughtsTokens
		totalImageTokens += usageStats.imageTokens
		totalTokens += usageStats.totalTokens
		rawSnapshots = append(rawSnapshots, raw)
	}

	usageMap := map[string]int64{
		"input_images":     int64(len(r.ReferenceImages)),
		"generated_images": int64(len(aggregated.Data)),
	}
	if totalPromptTokens > 0 {
		usageMap["prompt_tokens"] = totalPromptTokens
	}
	if totalOutputTokens > 0 {
		usageMap["output_tokens"] = totalOutputTokens
	}
	if totalThoughtsTokens > 0 {
		usageMap["thoughts_tokens"] = totalThoughtsTokens
	}
	if totalImageTokens > 0 {
		usageMap["image_tokens"] = totalImageTokens
	}
	if totalTokens > 0 {
		usageMap["total_tokens"] = totalTokens
	}
	if len(aggregated.Data) == 1 {
		usageMap["width"] = int64(aggregated.Data[0].Width)
		usageMap["height"] = int64(aggregated.Data[0].Height)
	}
	usageBytes, _ := json.Marshal(usageMap)
	aggregated.Usage = nativeimage.MeteringUsage(usageBytes)
	if len(rawSnapshots) == 1 {
		aggregated.ProviderMetadata = rawSnapshots[0]
	} else {
		metaBytes, _ := json.Marshal(rawSnapshots)
		aggregated.ProviderMetadata = metaBytes
	}
	return aggregated, nil
}

type bananaUsageStats struct {
	promptTokens   int64
	outputTokens   int64
	thoughtsTokens int64
	imageTokens    int64
	totalTokens    int64
}

func (c *Client) doSingleGenerate(ctx context.Context, endpoint, authMode string, body []byte, op nativeimage.Operation) (provider.ImageResponse, bananaUsageStats, json.RawMessage, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return provider.ImageResponse{}, bananaUsageStats{}, nil, fmt.Errorf("build Gemini Banana request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", defaultUserAgent)
	switch authMode {
	case "bearer":
		req.Header.Set("Authorization", "Bearer "+c.config.APIKey)
	case "query":
		// API key is already encoded in the endpoint query parameter.
	default:
		req.Header.Set("x-goog-api-key", c.config.APIKey)
	}

	resp, err := c.config.HTTPClient.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return provider.ImageResponse{}, bananaUsageStats{}, nil, fmt.Errorf("image request canceled: %w", ctx.Err())
		}
		return provider.ImageResponse{}, bananaUsageStats{}, nil, fmt.Errorf("image transport: %w", &transportError{
			upstream: provider.NewTransportError(provider.ProviderType(Adapter), err),
			cause:    err,
		})
	}
	defer resp.Body.Close()

	raw, err := nativeimage.ReadResponse(ctx, resp.Body, 64<<20)
	if err != nil {
		if ctx.Err() != nil {
			return provider.ImageResponse{}, bananaUsageStats{}, nil, fmt.Errorf("image response canceled: %w", ctx.Err())
		}
		if errors.Is(err, context.DeadlineExceeded) || os.IsTimeout(err) {
			upstream := provider.NewTransportError(provider.ProviderType(Adapter), err)
			upstream.Code = "timeout"
			upstream.Type = "timeout"
			upstream.Message = err.Error()
			return provider.ImageResponse{}, bananaUsageStats{}, nil, fmt.Errorf("image response timeout: %w", &transportError{
				upstream: upstream,
				cause:    err,
			})
		}
		return provider.ImageResponse{}, bananaUsageStats{}, nil, provider.NewInvalidResponseError(provider.ProviderType(Adapter), err)
	}

	var wire struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text       string `json:"text"`
					InlineData *struct {
						MimeType string `json:"mimeType"`
						Data     string `json:"data"`
					} `json:"inlineData"`
					InlineDataSnake *struct {
						MimeType string `json:"mime_type"`
						Data     string `json:"data"`
					} `json:"inline_data"`
				} `json:"parts"`
			} `json:"content"`
			FinishReason  string `json:"finishReason"`
			FinishMessage string `json:"finishMessage"`
		} `json:"candidates"`
		PromptFeedback *struct {
			BlockReason        string `json:"blockReason"`
			BlockReasonMessage string `json:"blockReasonMessage"`
		} `json:"promptFeedback"`
		UsageMetadata *struct {
			PromptTokenCount        int64 `json:"promptTokenCount"`
			CandidatesTokenCount    int64 `json:"candidatesTokenCount"`
			ThoughtsTokenCount      int64 `json:"thoughtsTokenCount"`
			TotalTokenCount         int64 `json:"totalTokenCount"`
			CandidatesTokensDetails []struct {
				Modality   string `json:"modality"`
				TokenCount int64  `json:"tokenCount"`
			} `json:"candidatesTokensDetails"`
		} `json:"usageMetadata"`
		Error *struct {
			Code    json.RawMessage `json:"code"`
			Message string          `json:"message"`
			Status  string          `json:"status"`
			Type    string          `json:"type"`
		} `json:"error"`
	}
	if err := json.Unmarshal(raw, &wire); err != nil {
		if ctx.Err() != nil {
			return provider.ImageResponse{}, bananaUsageStats{}, nil, fmt.Errorf("image response canceled: %w", ctx.Err())
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			e := &provider.UpstreamError{
				Provider:   provider.ProviderType(Adapter),
				HTTPStatus: resp.StatusCode,
				Message:    strings.TrimSpace(string(raw)),
				RequestID:  firstNonEmpty(resp.Header.Get("x-request-id"), resp.Header.Get("x-goog-request-id")),
			}
			provider.ClassifyUpstreamError(e)
			return provider.ImageResponse{}, bananaUsageStats{}, nil, e
		}
		return provider.ImageResponse{}, bananaUsageStats{}, nil, provider.NewInvalidResponseError(provider.ProviderType(Adapter), err)
	}

	requestID := firstNonEmpty(resp.Header.Get("x-request-id"), resp.Header.Get("x-goog-request-id"))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || wire.Error != nil {
		e := &provider.UpstreamError{
			Provider:   provider.ProviderType(Adapter),
			HTTPStatus: resp.StatusCode,
			RequestID:  requestID,
		}
		if wire.Error != nil {
			e.Code = firstNonEmpty(wire.Error.Status, rawJSONCodeString(wire.Error.Code))
			e.Type = wire.Error.Type
			e.Message = wire.Error.Message
		}
		provider.ClassifyUpstreamError(e)
		return provider.ImageResponse{}, bananaUsageStats{}, nil, e
	}

	if wire.PromptFeedback != nil && strings.TrimSpace(wire.PromptFeedback.BlockReason) != "" && len(wire.Candidates) == 0 {
		e := &provider.UpstreamError{
			Provider:   provider.ProviderType(Adapter),
			HTTPStatus: http.StatusBadRequest,
			Code:       wire.PromptFeedback.BlockReason,
			Message:    firstNonEmpty(wire.PromptFeedback.BlockReasonMessage, "prompt blocked by Gemini safety filter: "+wire.PromptFeedback.BlockReason),
			RequestID:  requestID,
		}
		provider.ClassifyUpstreamError(e)
		return provider.ImageResponse{}, bananaUsageStats{}, nil, e
	}

	invalid := func(msg string) (provider.ImageResponse, bananaUsageStats, json.RawMessage, error) {
		return provider.ImageResponse{}, bananaUsageStats{}, nil, provider.NewInvalidResponseError(provider.ProviderType(Adapter), fmt.Errorf("%s", msg))
	}

	var results []provider.ImageResult
	var textNotes []string
	var finishReasons []string
	for _, cand := range wire.Candidates {
		if reason := strings.TrimSpace(cand.FinishReason); reason != "" && !strings.EqualFold(reason, "STOP") {
			finishReasons = append(finishReasons, firstNonEmpty(cand.FinishMessage, reason))
		}
		for _, part := range cand.Content.Parts {
			if txt := strings.TrimSpace(part.Text); txt != "" {
				textNotes = append(textNotes, txt)
			}
			mimeType := ""
			b64Data := ""
			if part.InlineData != nil && strings.TrimSpace(part.InlineData.Data) != "" {
				mimeType = strings.TrimSpace(part.InlineData.MimeType)
				b64Data = strings.TrimSpace(part.InlineData.Data)
			} else if part.InlineDataSnake != nil && strings.TrimSpace(part.InlineDataSnake.Data) != "" {
				mimeType = strings.TrimSpace(part.InlineDataSnake.MimeType)
				b64Data = strings.TrimSpace(part.InlineDataSnake.Data)
			}
			if b64Data == "" {
				continue
			}
			decoded, decodeErr := base64.StdEncoding.DecodeString(b64Data)
			if decodeErr != nil || len(decoded) == 0 {
				return invalid("invalid inlineData base64 image payload")
			}
			cfg, decodedFormat, cfgErr := image.DecodeConfig(bytes.NewReader(decoded))
			if cfgErr != nil || cfg.Width <= 0 || cfg.Height <= 0 {
				return invalid("unable to decode inlineData image dimensions")
			}
			format := normalizeFormat(decodedFormat, mimeType)
			if format == "" {
				return invalid("unsupported inlineData image format")
			}
			results = append(results, provider.ImageResult{
				B64JSON:       b64Data,
				Format:        format,
				MimeType:      "image/" + format,
				FileSizeBytes: int64(len(decoded)),
				Width:         cfg.Width,
				Height:        cfg.Height,
			})
		}
	}

	if len(results) == 0 {
		if len(finishReasons) > 0 {
			e := &provider.UpstreamError{
				Provider:   provider.ProviderType(Adapter),
				HTTPStatus: http.StatusBadRequest,
				Code:       "GENERATION_BLOCKED",
				Message:    strings.Join(finishReasons, "; "),
				RequestID:  requestID,
			}
			provider.ClassifyUpstreamError(e)
			return provider.ImageResponse{}, bananaUsageStats{}, nil, e
		}
		return invalid("empty image response: no inlineData returned")
	}

	if note := strings.Join(textNotes, "\n"); note != "" {
		results[0].RevisedPrompt = note
	}

	var stats bananaUsageStats
	if u := wire.UsageMetadata; u != nil {
		stats.promptTokens = u.PromptTokenCount
		stats.outputTokens = u.CandidatesTokenCount
		stats.thoughtsTokens = u.ThoughtsTokenCount
		stats.totalTokens = u.TotalTokenCount
		for _, detail := range u.CandidatesTokensDetails {
			if strings.EqualFold(detail.Modality, "IMAGE") {
				stats.imageTokens += detail.TokenCount
			}
		}
	}

	return provider.ImageResponse{
		Created:           time.Now().Unix(),
		Data:              results,
		Operation:         op,
		ProviderRequestID: requestID,
		ProviderMetadata:  raw,
	}, stats, raw, nil
}

func resolveBananaImageConfig(p nativeimage.CapabilityProfile, requestedRatio, requestedSize string) (string, string, error) {
	ratio := strings.TrimSpace(requestedRatio)
	size := strings.TrimSpace(requestedSize)
	imageSize := ""

	switch strings.ToUpper(size) {
	case "", "AUTO":
		imageSize = "1K"
	case "1K", "2K", "4K":
		imageSize = strings.ToUpper(size)
	default:
		w, h, err := nativeimage.ParseDimensions(size)
		if err != nil {
			return "", "", fmt.Errorf("unsupported Gemini Banana size %q (use 1K, 2K, 4K, or WxH)", size)
		}
		pixels := w * h
		switch {
		case pixels <= 1572864:
			imageSize = "1K"
		case pixels <= 4500000 && containsString(p.SizeModes, "2K"):
			imageSize = "2K"
		case containsString(p.SizeModes, "4K"):
			imageSize = "4K"
		case containsString(p.SizeModes, "2K"):
			imageSize = "2K"
		default:
			imageSize = "1K"
		}
		if ratio == "" {
			ratio = nearestSupportedAspectRatio(w, h, p.AspectRatios)
		}
	}

	if !containsString(p.SizeModes, imageSize) {
		return "", "", fmt.Errorf("imageSize %q is not enabled for model %s", imageSize, p.Model)
	}
	if ratio == "" {
		ratio = "1:1"
	}
	if ratio == "7:3" && !containsString(p.AspectRatios, "7:3") && containsString(p.AspectRatios, "21:9") {
		ratio = "21:9"
	}
	if len(p.AspectRatios) > 0 && !containsString(p.AspectRatios, ratio) {
		return "", "", fmt.Errorf("aspectRatio %q is not supported by model %s", ratio, p.Model)
	}
	return ratio, imageSize, nil
}

func nearestSupportedAspectRatio(width, height int, allowed []string) string {
	if len(allowed) == 0 || width <= 0 || height <= 0 {
		return "1:1"
	}
	target := float64(width) / float64(height)
	best := allowed[0]
	bestDiff := math.Inf(1)
	for _, candidate := range allowed {
		parts := strings.Split(candidate, ":")
		if len(parts) != 2 {
			continue
		}
		rw, errW := strconv.Atoi(parts[0])
		rh, errH := strconv.Atoi(parts[1])
		if errW != nil || errH != nil || rw <= 0 || rh <= 0 {
			continue
		}
		diff := math.Abs(math.Log((float64(rw) / float64(rh)) / target))
		if diff < bestDiff {
			bestDiff = diff
			best = candidate
		}
	}
	return best
}

func generateContentEndpoint(base, model, routeMode, authMode, apiKey string) (string, error) {
	invalid := func() (string, error) {
		return "", fmt.Errorf("invalid Gemini Banana BaseURL: use an HTTP(S) origin or API prefix without credentials, query, fragment, or ambiguous path segments")
	}
	u, err := url.Parse(strings.TrimSpace(base))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || strings.Contains(base, "#") || u.Opaque != "" {
		return invalid()
	}
	if u.EscapedPath() != u.Path || strings.ContainsAny(u.Path, "\\ \t\r\n") {
		return invalid()
	}
	path := strings.TrimRight(u.Path, "/")
	if strings.Contains(path, "//") {
		return invalid()
	}
	for _, segment := range strings.Split(path, "/") {
		if segment == "." || segment == ".." {
			return invalid()
		}
	}
	escapedModel := url.PathEscape(strings.TrimSpace(model))
	if escapedModel == "" {
		return "", fmt.Errorf("Gemini Banana model code is required")
	}
	suffix := "/models/" + escapedModel + ":generateContent"

	switch {
	case strings.HasSuffix(path, ":generateContent"):
		// Full endpoint explicitly configured.
	case routeMode == "antigravity":
		switch {
		case strings.HasSuffix(path, "/antigravity/v1beta"):
			path += suffix
		case strings.HasSuffix(path, "/antigravity"):
			path += "/v1beta" + suffix
		case strings.HasSuffix(path, "/v1beta"):
			path = strings.TrimSuffix(path, "/v1beta") + "/antigravity/v1beta" + suffix
		default:
			path += "/antigravity/v1beta" + suffix
		}
	case routeMode == "gemini_v1beta":
		switch {
		case strings.HasSuffix(path, "/v1beta"):
			path += suffix
		default:
			path += "/v1beta" + suffix
		}
	default:
		// auto: respect /antigravity or /v1beta if present; otherwise append /v1beta.
		switch {
		case strings.HasSuffix(path, "/v1beta"):
			path += suffix
		case strings.HasSuffix(path, "/antigravity"):
			path += "/v1beta" + suffix
		default:
			path += "/v1beta" + suffix
		}
	}
	u.Path = path
	if authMode == "query" && strings.TrimSpace(apiKey) != "" {
		q := u.Query()
		q.Set("key", strings.TrimSpace(apiKey))
		u.RawQuery = q.Encode()
	}
	return u.String(), nil
}

func validMIME(s string) bool {
	switch s {
	case "image/png", "image/jpeg", "image/webp":
		return true
	default:
		return false
	}
}

func normalizeFormat(decodedFormat, mimeType string) string {
	switch strings.ToLower(strings.TrimSpace(decodedFormat)) {
	case "jpeg", "jpg":
		return "jpeg"
	case "png":
		return "png"
	case "webp":
		return "webp"
	}
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/jpeg", "image/jpg":
		return "jpeg"
	case "image/png":
		return "png"
	case "image/webp":
		return "webp"
	}
	return ""
}

func rawJSONCodeString(raw json.RawMessage) string {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return ""
	}
	var str string
	if json.Unmarshal(raw, &str) == nil {
		return strings.TrimSpace(str)
	}
	var num int
	if json.Unmarshal(raw, &num) == nil {
		return strconv.Itoa(num)
	}
	return trimmed
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func containsString(items []string, target string) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}

type transportError struct {
	upstream *provider.UpstreamError
	cause    error
}

func (e *transportError) Error() string   { return e.upstream.Error() }
func (e *transportError) Unwrap() []error { return []error{e.upstream, e.cause} }
