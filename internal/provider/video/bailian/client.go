// Package bailian adapts Alibaba Bailian (DashScope) Wan3.0 video generation.
// Wan3.0 is an all-in-one model: the task type is inferred from input.media[]
// types (first_frame/last_frame/reference_image/reference_video) plus prompt
// intent, covering text-to-video, first/last-frame i2v, multimodal
// reference-to-video, video editing and video extension.
//
// Protocol (DashScope async tasks):
//   - POST {base}/api/v1/services/aigc/video-generation/video-synthesis
//     with header X-DashScope-Async: enable → {output:{task_id}}
//   - GET  {base}/api/v1/tasks/{task_id} → {output:{task_status, video_url}}
//     with task_status PENDING/RUNNING/SUCCEEDED/FAILED/CANCELED/UNKNOWN
//   - POST {base}/api/v1/tasks/{task_id}/cancel
//
// Private or local deployment assets are unreachable from Aliyun directly: when
// in-memory asset bytes are supplied (or a private URL is resolved), the client
// uploads the file through the DashScope upload policy flow (which writes a
// private OSS object) and passes its oss://<objectKey> URI together with
// X-DashScope-OssResourceResolve: enable on the synthesis request.
package bailian

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"time"

	videoprovider "github.com/fatballfish/pic-gallery/internal/provider/video"
)

const providerCode = "bailian"

const (
	maxUploadImageBytes = 20 << 20 // Wan3.0 reference image limit
	maxUploadVideoBytes = 100 << 20
)

type Config struct {
	BaseURL    string
	APIKey     string
	ModelCode  string
	HTTPClient *http.Client
	Timeout    time.Duration
	Verified   bool
	Now        func() time.Time
}

type Client struct {
	baseURL, apiKey, modelCode string
	httpClient                 *http.Client
	timeout                    time.Duration
}

func NewClient(cfg Config) (*Client, error) {
	if !cfg.Verified {
		return nil, fmt.Errorf("bailian video configuration must pass a real-account verification before use")
	}
	if strings.TrimSpace(cfg.BaseURL) == "" || strings.TrimSpace(cfg.APIKey) == "" || strings.TrimSpace(cfg.ModelCode) == "" {
		return nil, fmt.Errorf("bailian base URL, API key and model code are required")
	}
	base := strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	// Accept bare workspace hosts as well as URLs carrying /compatible-mode/v1 or /api/v1.
	base = strings.TrimSuffix(base, "/compatible-mode/v1")
	base = strings.TrimSuffix(base, "/compatible-mode")
	base = strings.TrimSuffix(base, "/api/v1")
	if _, err := url.ParseRequestURI(base); err != nil {
		return nil, fmt.Errorf("parse bailian base URL: %w", err)
	}
	client := cfg.HTTPClient
	if client == nil {
		client = http.DefaultClient
	}
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = 20 * time.Second
	}
	return &Client{baseURL: base, apiKey: cfg.APIKey, modelCode: cfg.ModelCode, httpClient: client, timeout: timeout}, nil
}

type wanMedia struct {
	Type           string `json:"type"`
	URL            string `json:"url"`
	ReferenceVoice string `json:"reference_voice,omitempty"`
}

func isHappyWanModel(modelCode string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelCode))
	return strings.HasPrefix(lower, "happywan")
}

func isWan27Model(modelCode string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelCode))
	return strings.HasPrefix(lower, "wan2.7")
}

// isWan2SplitModel matches legacy Wan <= 2.6 models that still use the split
// size / img_url / first_frame_url / reference_urls payloads. Wan 2.7+, Wan 3.0
// and HappyWan all use the unified input.media[] + parameters.resolution/ratio API.
func isWan2SplitModel(modelCode string) bool {
	lower := strings.ToLower(strings.TrimSpace(modelCode))
	return strings.HasPrefix(lower, "wan2.6") ||
		strings.HasPrefix(lower, "wan2.5") ||
		strings.HasPrefix(lower, "wan2.2") ||
		strings.HasPrefix(lower, "wan2.1") ||
		strings.HasPrefix(lower, "wanx2.")
}

func (c *Client) Submit(ctx context.Context, req videoprovider.Request) (videoprovider.Job, error) {
	if err := validateRequest(req); err != nil {
		return videoprovider.Job{}, err
	}
	uploadedIdx := make(map[int]bool)
	if len(req.Inputs) > 0 {
		inputsCopy := append([]videoprovider.Input(nil), req.Inputs...)
		for idx := range inputsCopy {
			if len(inputsCopy[idx].Data) > 0 && strings.TrimSpace(inputsCopy[idx].URL) == "" {
				if _, ok := wanMediaType(inputsCopy[idx].Role); !ok {
					return videoprovider.Job{}, invalidRequest("unsupported input role " + inputsCopy[idx].Role)
				}
				uploadedURL, upErr := c.resolveAssetURL(ctx, inputsCopy[idx])
				if upErr != nil {
					return videoprovider.Job{}, upErr
				}
				inputsCopy[idx].URL = uploadedURL
				inputsCopy[idx].Data = nil
				uploadedIdx[idx] = true
			}
		}
		req.Inputs = inputsCopy
	}
	payload, pathSuffix, err := c.buildSubmitPayload(req, uploadedIdx)
	if err != nil {
		return videoprovider.Job{}, err
	}
	var response struct {
		Output struct {
			TaskID string `json:"task_id"`
		} `json:"output"`
		Code    string `json:"code"`
		Message string `json:"message"`
	}
	headers := map[string]string{"X-DashScope-Async": "enable"}
	if len(uploadedIdx) > 0 || hasOSSInputURL(req.Inputs) {
		headers["X-DashScope-OssResourceResolve"] = "enable"
	}
	if _, err := c.doJSON(ctx, http.MethodPost, pathSuffix, payload, &response, true, req.IdempotencyKey, headers); err != nil {
		return videoprovider.Job{}, err
	}
	if strings.TrimSpace(response.Output.TaskID) == "" {
		return videoprovider.Job{}, invalidResponse("missing task_id", nil)
	}
	return videoprovider.Job{ID: response.Output.TaskID, State: videoprovider.StateQueued}, nil
}

func hasOSSInputURL(inputs []videoprovider.Input) bool {
	for _, in := range inputs {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(in.URL)), "oss://") {
			return true
		}
	}
	return false
}

func (c *Client) buildSubmitPayload(req videoprovider.Request, uploadedIdx map[int]bool) (map[string]any, string, error) {
	endpoint := "/api/v1/services/aigc/video-generation/video-synthesis"
	lowerModel := strings.ToLower(strings.TrimSpace(c.modelCode))
	if strings.Contains(lowerModel, "kf2v") {
		endpoint = "/api/v1/services/aigc/image2video/video-synthesis"
	}

	if isWan2SplitModel(c.modelCode) {
		return c.buildWan2SplitPayload(req, endpoint, uploadedIdx)
	}

	isWan27 := isWan27Model(c.modelCode)
	isWan27I2V := isWan27 && strings.Contains(lowerModel, "-i2v")
	isWan27R2V := isWan27 && strings.Contains(lowerModel, "-r2v")
	isWan27Edit := isWan27 && strings.Contains(lowerModel, "videoedit")

	media := make([]wanMedia, 0, len(req.Inputs))
	var pendingR2VVoice string
	hasFirstFrame := false
	for idx, input := range req.Inputs {
		mediaType, ok := wanMediaType(input.Role)
		if !ok {
			return nil, "", invalidRequest("unsupported input role " + input.Role)
		}
		if !uploadedIdx[idx] && !publiclyRoutableAssetURL(input.URL) {
			return nil, "", invalidRequest("bailian input assets must be stored on publicly reachable storage; asset " + input.AssetID + " resolves to a private address")
		}
		if mediaType == "first_frame" {
			hasFirstFrame = true
		}
		if isWan27I2V {
			switch mediaType {
			case "reference_video":
				mediaType = "first_clip"
			case "reference_audio":
				mediaType = "driving_audio"
			}
		} else if isWan27R2V && mediaType == "reference_audio" {
			pendingR2VVoice = input.URL
			continue
		}
		media = append(media, wanMedia{Type: mediaType, URL: input.URL})
	}
	if isWan27R2V && pendingR2VVoice != "" {
		attached := false
		for idx := range media {
			if media[idx].Type == "reference_image" || media[idx].Type == "reference_video" {
				media[idx].ReferenceVoice = pendingR2VVoice
				attached = true
				break
			}
		}
		if !attached {
			media = append(media, wanMedia{Type: "reference_audio", URL: pendingR2VVoice})
		}
	}

	input := map[string]any{"prompt": req.Prompt}
	if neg, ok := req.ProviderOptions["negative_prompt"].(string); ok && strings.TrimSpace(neg) != "" {
		input["negative_prompt"] = strings.TrimSpace(neg)
	}
	if len(media) > 0 {
		input["media"] = media
	}

	taskLower := strings.ToLower(strings.TrimSpace(req.TaskType))
	ratioLower := strings.ToLower(strings.TrimSpace(req.AspectRatio))
	params := map[string]any{
		"resolution": mapResolution(req.Resolution),
		"ratio":      ratioLower,
		"duration":   req.DurationSeconds,
	}
	if isHappyWanModel(c.modelCode) {
		params["audio"] = req.GenerateAudio
		refTask := ""
		if optRef, ok := req.ProviderOptions["reference_task_type"].(string); ok && strings.TrimSpace(optRef) != "" {
			refTask = strings.ToLower(strings.TrimSpace(optRef))
			params["reference_task_type"] = refTask
		} else if len(media) > 0 {
			switch taskLower {
			case "video_edit":
				refTask = "edit"
			case "video_extend":
				refTask = "extend"
			case "reference_to_video":
				refTask = "reference"
			default:
				refTask = "auto"
			}
			params["reference_task_type"] = refTask
		}
		switch {
		case taskLower == "video_edit" || refTask == "edit":
			// Official HappyWan rule: video_edit requires ratio="adaptive" and duration=-1.
			params["ratio"] = "adaptive"
			params["duration"] = -1
		case taskLower == "video_extend" || refTask == "extend":
			// Official HappyWan rule: video_extend requires ratio="adaptive".
			params["ratio"] = "adaptive"
		case len(media) == 0 && ratioLower == "adaptive":
			params["ratio"] = "16:9"
		}
		if dynRange, ok := req.ProviderOptions["dynamic_range"].(string); ok && strings.TrimSpace(dynRange) != "" && mapResolution(req.Resolution) == "4K" {
			params["dynamic_range"] = strings.ToLower(strings.TrimSpace(dynRange))
		}
	} else if isWan27 {
		if v, ok := req.ProviderOptions["prompt_extend"].(bool); ok {
			params["prompt_extend"] = v
		}
		switch {
		case isWan27I2V:
			// Wan 2.7 I2V derives output ratio from first_frame / first_clip + resolution.
			delete(params, "ratio")
		case isWan27Edit:
			params["ratio"] = "adaptive"
		case isWan27R2V && hasFirstFrame && ratioLower == "adaptive":
			delete(params, "ratio")
		case ratioLower == "adaptive":
			params["ratio"] = "16:9"
		}
	} else {
		promptExtend := false
		if v, ok := req.ProviderOptions["prompt_extend"].(bool); ok {
			promptExtend = v
		}
		params["prompt_extend"] = promptExtend
		if req.GenerateAudio {
			params["audio"] = true
		}
		if taskLower == "video_extend" {
			params["ratio"] = "adaptive"
		}
	}
	for _, optKey := range []string{"watermark", "return_last_frame", "output_format", "seed", "shot_type"} {
		if optKey == "shot_type" && (isWan27 || isHappyWanModel(c.modelCode)) {
			continue
		}
		if value, ok := req.ProviderOptions[optKey]; ok {
			params[optKey] = value
		}
	}

	return map[string]any{
		"model":      c.modelCode,
		"input":      input,
		"parameters": params,
	}, endpoint, nil
}

func (c *Client) buildWan2SplitPayload(req videoprovider.Request, endpoint string, uploadedIdx map[int]bool) (map[string]any, string, error) {
	lowerModel := strings.ToLower(strings.TrimSpace(c.modelCode))
	input := map[string]any{"prompt": req.Prompt}
	if neg, ok := req.ProviderOptions["negative_prompt"].(string); ok && strings.TrimSpace(neg) != "" {
		input["negative_prompt"] = strings.TrimSpace(neg)
	}

	var firstFrameURL, lastFrameURL, audioURL string
	var refURLs []string
	for idx, item := range req.Inputs {
		if _, ok := wanMediaType(item.Role); !ok {
			return nil, "", invalidRequest("unsupported input role " + item.Role)
		}
		if !uploadedIdx[idx] && !publiclyRoutableAssetURL(item.URL) {
			return nil, "", invalidRequest("bailian input assets must be stored on publicly reachable storage; asset " + item.AssetID + " resolves to a private address")
		}
		switch strings.ToLower(strings.TrimSpace(item.Role)) {
		case "first_frame":
			firstFrameURL = item.URL
		case "last_frame":
			lastFrameURL = item.URL
		case "reference_audio":
			audioURL = item.URL
		case "reference_image", "reference_video":
			refURLs = append(refURLs, item.URL)
		}
	}

	params := map[string]any{
		"duration": req.DurationSeconds,
	}
	promptExtend := true
	if v, ok := req.ProviderOptions["prompt_extend"].(bool); ok {
		promptExtend = v
	}

	switch {
	case strings.Contains(lowerModel, "-r2v"):
		if len(refURLs) == 0 && firstFrameURL != "" {
			refURLs = append(refURLs, firstFrameURL)
		}
		if len(refURLs) > 0 {
			input["reference_urls"] = refURLs
		}
		params["size"] = mapWan2Size(req.Resolution, req.AspectRatio)
		if !strings.HasPrefix(lowerModel, "wanx2.1") && !strings.HasPrefix(lowerModel, "wan2.2") {
			params["audio"] = req.GenerateAudio
		}
	case strings.Contains(lowerModel, "kf2v") || (firstFrameURL != "" && lastFrameURL != ""):
		input["first_frame_url"] = firstFrameURL
		input["last_frame_url"] = lastFrameURL
		params["resolution"] = mapResolution(req.Resolution)
		params["prompt_extend"] = promptExtend
	case strings.Contains(lowerModel, "-i2v") || firstFrameURL != "":
		input["img_url"] = firstFrameURL
		if audioURL != "" {
			input["audio_url"] = audioURL
		}
		params["resolution"] = mapResolution(req.Resolution)
		params["prompt_extend"] = promptExtend
		if !strings.HasPrefix(lowerModel, "wanx2.1") && !strings.HasPrefix(lowerModel, "wan2.2") {
			params["audio"] = req.GenerateAudio
		}
	default:
		if audioURL != "" {
			input["audio_url"] = audioURL
		}
		params["size"] = mapWan2Size(req.Resolution, req.AspectRatio)
		params["prompt_extend"] = promptExtend
		if !strings.HasPrefix(lowerModel, "wanx2.1") && !strings.HasPrefix(lowerModel, "wan2.2") {
			params["audio"] = req.GenerateAudio
		}
	}

	for _, optKey := range []string{"watermark", "seed", "shot_type"} {
		if value, ok := req.ProviderOptions[optKey]; ok {
			params[optKey] = value
		}
	}

	return map[string]any{
		"model":      c.modelCode,
		"input":      input,
		"parameters": params,
	}, endpoint, nil
}

func (c *Client) Reconcile(ctx context.Context, req videoprovider.Request) (videoprovider.Job, bool, error) {
	job, err := c.Submit(ctx, req)
	if err != nil {
		return videoprovider.Job{}, false, err
	}
	return job, true, nil
}

func (c *Client) Get(ctx context.Context, ref videoprovider.JobRef) (videoprovider.Status, error) {
	if strings.TrimSpace(ref.ID) == "" {
		return videoprovider.Status{}, invalidRequest("job id is required")
	}
	var response struct {
		Output struct {
			TaskID     string `json:"task_id"`
			TaskStatus string `json:"task_status"`
			VideoURL   string `json:"video_url"`
			Results    []struct {
				URL      string `json:"url"`
				VideoURL string `json:"video_url"`
			} `json:"results"`
			Message string `json:"message"`
			Code    string `json:"code"`
		} `json:"output"`
		Usage map[string]any `json:"usage"`
	}
	if _, err := c.doJSON(ctx, http.MethodGet, "/api/v1/tasks/"+url.PathEscape(ref.ID), nil, &response, false, "", nil); err != nil {
		return videoprovider.Status{}, err
	}
	state, err := mapState(response.Output.TaskStatus)
	if err != nil {
		return videoprovider.Status{}, err
	}
	usage := clone(response.Usage)
	status := videoprovider.Status{JobID: response.Output.TaskID, State: state, Usage: usage, ErrorCode: response.Output.Code, ErrorMessage: firstNonEmpty(response.Output.Message, response.Output.Code)}
	if seconds := anySeconds(usage["output_video_duration"]); seconds > 0 {
		if status.Usage == nil {
			status.Usage = map[string]any{}
		}
		status.Usage["output_seconds"] = seconds
	} else if seconds := anySeconds(usage["video_duration"]); seconds > 0 {
		if status.Usage == nil {
			status.Usage = map[string]any{}
		}
		status.Usage["output_seconds"] = seconds
	} else if seconds := anySeconds(usage["duration"]); seconds > 0 {
		if status.Usage == nil {
			status.Usage = map[string]any{}
		}
		status.Usage["output_seconds"] = seconds
	}
	if inSeconds := anySeconds(usage["input_video_duration"]); inSeconds > 0 {
		if status.Usage == nil {
			status.Usage = map[string]any{}
		}
		status.Usage["input_seconds"] = inSeconds
	}
	if state == videoprovider.StateSucceeded {
		artifactURL := strings.TrimSpace(response.Output.VideoURL)
		if artifactURL == "" && len(response.Output.Results) > 0 {
			artifactURL = firstNonEmpty(response.Output.Results[0].VideoURL, response.Output.Results[0].URL)
		}
		if artifactURL != "" {
			status.Artifacts = []videoprovider.Artifact{{URL: artifactURL, MIMEType: "video/mp4"}}
		}
	}
	return status, nil
}

// Cancel uses the DashScope task cancel API; a task already finished answers
// an error which surfaces as a retryable schedule like the other adapters.
func (c *Client) Cancel(ctx context.Context, ref videoprovider.JobRef) (videoprovider.CancelResult, error) {
	if strings.TrimSpace(ref.ID) == "" {
		return videoprovider.CancelResult{}, invalidRequest("job id is required")
	}
	var response struct {
		Output struct {
			TaskStatus string `json:"task_status"`
		} `json:"output"`
		Code    string `json:"code"`
		Message string `json:"message"`
	}
	_, err := c.doJSON(ctx, http.MethodPost, "/api/v1/tasks/"+url.PathEscape(ref.ID)+"/cancel", map[string]any{}, &response, false, "", nil)
	if err != nil {
		return videoprovider.CancelResult{}, err
	}
	state, err := mapState(response.Output.TaskStatus)
	if err != nil {
		return videoprovider.CancelResult{}, invalidResponse("unknown cancel status", nil)
	}
	return videoprovider.CancelResult{Accepted: state == videoprovider.StateCancelled, State: state}, nil
}

func (c *Client) VerifyCallback(_ context.Context, _ http.Header, _ []byte) (videoprovider.CallbackEvent, error) {
	return videoprovider.CallbackEvent{}, invalidRequest("callbacks are not supported by the bailian provider")
}

func (c *Client) NormalizeUsage(status videoprovider.Status) (videoprovider.Usage, error) {
	return videoprovider.Usage{
		OutputSeconds:     decimal3(status.Usage["output_seconds"]),
		InputVideoSeconds: decimal3(status.Usage["input_seconds"]),
		Raw:               clone(status.Usage),
	}, nil
}

// resolveAssetURL passes public URLs through and uploads local/private
// deployment assets to DashScope temporary object storage, returning an
// oss://<objectKey> URI resolved via X-DashScope-OssResourceResolve: enable.
func (c *Client) resolveAssetURL(ctx context.Context, input videoprovider.Input) (string, error) {
	maxBytes := int64(maxUploadImageBytes)
	if strings.EqualFold(strings.TrimSpace(input.Role), "reference_video") {
		maxBytes = int64(maxUploadVideoBytes)
	}
	if len(input.Data) > 0 {
		if int64(len(input.Data)) > maxBytes {
			return "", invalidRequest(fmt.Sprintf("private asset exceeds %d bytes upload limit", maxBytes))
		}
		mimeType := strings.TrimSpace(input.MIMEType)
		if mimeType == "" {
			mimeType = http.DetectContentType(input.Data)
		}
		filename := sanitizeUploadFilename(path.Base(strings.TrimSpace(input.ObjectKey)), mimeType)
		return c.uploadToDashScope(ctx, filename, input.Data, mimeType)
	}
	if input.URL == "" {
		return "", invalidRequest("input url is required")
	}
	if publiclyRoutableAssetURL(input.URL) {
		return input.URL, nil
	}
	data, mimeType, err := c.downloadAsset(ctx, input, maxBytes)
	if err != nil {
		return "", err
	}
	filename := sanitizeUploadFilename(path.Base(strings.TrimSpace(input.ObjectKey)), mimeType)
	return c.uploadToDashScope(ctx, filename, data, mimeType)
}

func sanitizeUploadFilename(rawName, mimeType string) string {
	base := strings.TrimSpace(rawName)
	if base == "" || base == "." || base == "/" {
		base = "asset"
	}
	var b strings.Builder
	for _, r := range base {
		switch {
		case (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '.' || r == '_' || r == '-':
			b.WriteRune(r)
		default:
			b.WriteByte('_')
		}
	}
	cleaned := strings.Trim(b.String(), "._")
	if cleaned == "" {
		cleaned = "asset"
	}
	if !strings.Contains(cleaned, ".") {
		if ext, ok := extensionByMIME(mimeType); ok {
			cleaned += ext
		}
	}
	return cleaned
}

func extensionByMIME(mimeType string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/png":
		return ".png", true
	case "image/jpeg", "image/jpg":
		return ".jpg", true
	case "image/webp":
		return ".webp", true
	case "image/gif":
		return ".gif", true
	case "video/mp4":
		return ".mp4", true
	case "video/quicktime":
		return ".mov", true
	case "video/webm":
		return ".webm", true
	case "audio/mpeg", "audio/mp3":
		return ".mp3", true
	case "audio/wav", "audio/x-wav", "audio/wave":
		return ".wav", true
	case "audio/mp4", "audio/x-m4a", "audio/aac":
		return ".m4a", true
	case "audio/ogg":
		return ".ogg", true
	default:
		return "", false
	}
}

func (c *Client) downloadAsset(ctx context.Context, input videoprovider.Input, maxBytes int64) ([]byte, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, input.URL, nil)
	if err != nil {
		return nil, "", invalidRequest("parse private asset url: " + err.Error())
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, "", invalidRequest("download private asset: " + err.Error())
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, "", invalidRequest(fmt.Sprintf("download private asset: status %d", resp.StatusCode))
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
	if err != nil {
		return nil, "", invalidRequest("read private asset: " + err.Error())
	}
	if int64(len(raw)) > maxBytes {
		return nil, "", invalidRequest(fmt.Sprintf("private asset exceeds %d bytes upload limit", maxBytes))
	}
	mimeType := strings.TrimSpace(input.MIMEType)
	if mimeType == "" {
		mimeType = http.DetectContentType(raw)
	}
	return raw, mimeType, nil
}

// uploadToDashScope exchanges an in-memory asset for an oss:// URL via the
// DashScope upload policy flow.
func (c *Client) uploadToDashScope(ctx context.Context, filename string, data []byte, mimeType string) (string, error) {
	policyURL := fmt.Sprintf("/api/v1/uploads?action=getPolicy&model=%s", url.QueryEscape(c.modelCode))
	var policy struct {
		Data struct {
			Policy              string `json:"policy"`
			Signature           string `json:"signature"`
			UploadDir           string `json:"upload_dir"`
			UploadHost          string `json:"upload_host"`
			OSSAccessKeyID      string `json:"oss_access_key_id"`
			XOSSObjectACL       string `json:"x_oss_object_acl"`
			XOSSForbidOverwrite string `json:"x_oss_forbid_overwrite"`
		} `json:"data"`
		Code    string `json:"code"`
		Message string `json:"message"`
	}
	if _, err := c.doJSON(ctx, http.MethodGet, policyURL, nil, &policy, false, "", nil); err != nil {
		return "", err
	}
	if strings.TrimSpace(policy.Data.UploadHost) == "" {
		return "", invalidResponse("upload policy missing upload_host", nil)
	}
	objectKey := path.Join(policy.Data.UploadDir, filename)
	form := &bytes.Buffer{}
	writer := multipart.NewWriter(form)
	for _, field := range []struct{ key, value string }{
		{"OSSAccessKeyId", policy.Data.OSSAccessKeyID},
		{"policy", policy.Data.Policy},
		{"Signature", policy.Data.Signature},
		{"success_action_status", "200"},
	} {
		if field.value != "" {
			_ = writer.WriteField(field.key, field.value)
		}
	}
	if policy.Data.XOSSObjectACL != "" {
		_ = writer.WriteField("x-oss-object-acl", policy.Data.XOSSObjectACL)
	}
	if policy.Data.XOSSForbidOverwrite != "" {
		_ = writer.WriteField("x-oss-forbid-overwrite", policy.Data.XOSSForbidOverwrite)
	}
	_ = writer.WriteField("key", objectKey)
	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		return "", invalidRequest("build upload form: " + err.Error())
	}
	if _, err := part.Write(data); err != nil {
		return "", invalidRequest("write upload form: " + err.Error())
	}
	if err := writer.Close(); err != nil {
		return "", invalidRequest("close upload form: " + err.Error())
	}
	uploadReq, err := http.NewRequestWithContext(ctx, http.MethodPost, policy.Data.UploadHost, form)
	if err != nil {
		return "", invalidRequest("build upload request: " + err.Error())
	}
	uploadReq.Header.Set("Content-Type", writer.FormDataContentType())
	resp, err := c.httpClient.Do(uploadReq)
	if err != nil {
		return "", transportError(err, false)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 400 {
		return "", invalidRequest(fmt.Sprintf("upload asset to dashscope: status %d", resp.StatusCode))
	}
	// DashScope temporary upload policies write objects with x-oss-object-acl=private.
	// Passing an unsigned https://dashscope-file-mgr... URL causes async generation
	// workers (HappyWan / Wan) to fail with "Foundation FileDownload failed" (403).
	// Returning oss://<objectKey> paired with X-DashScope-OssResourceResolve: enable
	// lets DashScope resolve a signed internal URL before dispatching to the worker.
	return "oss://" + strings.TrimLeft(objectKey, "/"), nil
}

func wanMediaType(role string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(role)) {
	case "first_frame":
		return "first_frame", true
	case "last_frame":
		return "last_frame", true
	case "reference_image":
		return "reference_image", true
	case "reference_video":
		return "reference_video", true
	case "reference_audio":
		return "reference_audio", true
	default:
		return "", false
	}
}

func mapResolution(value string) string {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "480p":
		return "480P"
	case "1080p":
		return "1080P"
	case "2k":
		return "2K"
	case "4k":
		return "4K"
	default:
		return "720P"
	}
}

func mapWan2Size(resolution, aspectRatio string) string {
	res := strings.ToLower(strings.TrimSpace(resolution))
	ratio := strings.ToLower(strings.TrimSpace(aspectRatio))
	switch res {
	case "480p":
		switch ratio {
		case "9:16":
			return "480*832"
		case "1:1":
			return "624*624"
		default:
			return "832*480"
		}
	case "1080p":
		switch ratio {
		case "9:16":
			return "1080*1920"
		case "1:1":
			return "1440*1440"
		case "4:3":
			return "1632*1248"
		case "3:4":
			return "1248*1632"
		default:
			return "1920*1080"
		}
	default:
		switch ratio {
		case "9:16":
			return "720*1280"
		case "1:1":
			return "960*960"
		case "4:3":
			return "1088*832"
		case "3:4":
			return "832*1088"
		default:
			return "1280*720"
		}
	}
}

func mapState(value string) (videoprovider.State, error) {
	switch strings.ToUpper(strings.TrimSpace(value)) {
	case "", "PENDING":
		return videoprovider.StateQueued, nil
	case "RUNNING":
		return videoprovider.StateRunning, nil
	case "SUCCEEDED":
		return videoprovider.StateSucceeded, nil
	case "FAILED":
		return videoprovider.StateFailed, nil
	case "CANCELED", "CANCELLED":
		return videoprovider.StateCancelled, nil
	default:
		return videoprovider.StateFailed, invalidResponse("unknown provider status "+value, nil)
	}
}

func validateRequest(req videoprovider.Request) error {
	if strings.TrimSpace(req.IdempotencyKey) == "" || strings.TrimSpace(req.Prompt) == "" || (req.DurationSeconds <= 0 && req.DurationSeconds != -1) || req.Resolution == "" || req.AspectRatio == "" {
		return invalidRequest("idempotency key, prompt, duration, resolution and aspect ratio are required")
	}
	for _, input := range req.Inputs {
		if _, ok := wanMediaType(input.Role); !ok {
			return invalidRequest("unsupported input role " + input.Role)
		}
	}
	allowedOptions := map[string]bool{
		"prompt_extend":       true,
		"watermark":           true,
		"seed":                true,
		"shot_type":           true,
		"reference_task_type": true,
		"return_last_frame":   true,
		"negative_prompt":     true,
		"output_format":       true,
		"dynamic_range":       true,
	}
	if len(req.ProviderOptions) > 0 {
		for key := range req.ProviderOptions {
			if !allowedOptions[key] {
				return invalidRequest("unknown provider option " + key)
			}
		}
	}
	return nil
}

func (c *Client) doJSON(parent context.Context, method, path string, payload any, target any, submit bool, idempotencyKey string, extraHeaders map[string]string) (string, error) {
	ctx, cancel := context.WithTimeout(parent, c.timeout)
	defer cancel()
	var body *bytes.Reader
	if payload != nil {
		raw, err := json.Marshal(payload)
		if err != nil {
			return "", err
		}
		body = bytes.NewReader(raw)
	} else {
		body = bytes.NewReader(nil)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, body)
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+c.apiKey)
	req.Header.Set("Accept", "application/json")
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if idempotencyKey != "" {
		req.Header.Set("X-DashScope-Idempotency-Key", idempotencyKey)
	}
	for key, value := range extraHeaders {
		req.Header.Set(key, value)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", transportError(err, submit)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 400 {
		return "", decodeHTTPError(resp)
	}
	if err := json.NewDecoder(resp.Body).Decode(target); err != nil {
		return "", invalidResponse("decode response", err)
	}
	return resp.Header.Get("x-request-id"), nil
}

func decodeHTTPError(resp *http.Response) error {
	var payload struct {
		Code      string `json:"code"`
		Message   string `json:"message"`
		RequestID string `json:"request_id"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&payload)
	return videoprovider.ClassifyHTTP(providerCode, resp.StatusCode, payload.Code, payload.Message, payload.RequestID)
}

func transportError(err error, submit bool) error {
	return &videoprovider.Error{Provider: providerCode, Category: videoprovider.ErrorUnavailable, Code: "transport_error", Message: "provider request failed", Retryable: true, SubmissionUnknown: submit, Cause: err}
}

func invalidRequest(message string) error {
	return &videoprovider.Error{Provider: providerCode, Category: videoprovider.ErrorInvalidRequest, Code: "invalid_request", Message: message}
}

func invalidResponse(message string, cause error) error {
	return &videoprovider.Error{Provider: providerCode, Category: videoprovider.ErrorInvalidResponse, Code: "invalid_response", Message: message, Retryable: true, Cause: cause}
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}

func clone(value map[string]any) map[string]any {
	if value == nil {
		return nil
	}
	out := make(map[string]any, len(value))
	for k, v := range value {
		out[k] = v
	}
	return out
}

func anySeconds(value any) int64 {
	switch v := value.(type) {
	case float64:
		return int64(v)
	case int:
		return int64(v)
	case int64:
		return v
	case json.Number:
		n, _ := v.Int64()
		return n
	case string:
		n, _ := strconv.ParseInt(v, 10, 64)
		return n
	}
	return 0
}

func decimal3(value any) string {
	switch v := value.(type) {
	case float64:
		return fmt.Sprintf("%.3f", v)
	case int:
		return fmt.Sprintf("%d.000", v)
	case int64:
		return fmt.Sprintf("%d.000", v)
	case json.Number:
		f, _ := v.Float64()
		return fmt.Sprintf("%.3f", f)
	case string:
		f, err := strconv.ParseFloat(v, 64)
		if err == nil {
			return fmt.Sprintf("%.3f", f)
		}
	}
	return "0.000"
}

func publiclyRoutableAssetURL(raw string) bool {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	host := parsed.Hostname()
	if host == "" {
		return false
	}
	ips := []net.IP{}
	if ip := net.ParseIP(host); ip != nil {
		ips = append(ips, ip)
	} else if resolved, err := net.LookupIP(host); err == nil {
		ips = resolved
	} else {
		return false
	}
	for _, ip := range ips {
		if ip.IsGlobalUnicast() && !ip.IsPrivate() && !ip.IsLoopback() && !ip.IsLinkLocalUnicast() {
			return true
		}
	}
	return false
}
