package geminibanana

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"
	"github.com/fatballfish/pic-gallery/internal/provider"
)

func sampleJPEG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	img.Set(0, 0, color.NRGBA{R: 245, G: 158, B: 11, A: 255})
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85}); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func samplePNG(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestGenerateAndEditNativeGeminiV1Beta(t *testing.T) {
	jpegBytes := sampleJPEG(t, 1280, 720)
	b64Out := base64.StdEncoding.EncodeToString(jpegBytes)

	var seenPath string
	var seenAPIKey string
	var seenUA string
	var seenPayload map[string]any

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		seenAPIKey = r.Header.Get("x-goog-api-key")
		seenUA = r.Header.Get("User-Agent")
		if err := json.NewDecoder(r.Body).Decode(&seenPayload); err != nil {
			t.Errorf("decode payload: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("x-request-id", "req-banana-001")
		_, _ = w.Write([]byte(`{
			"candidates": [{
				"content": {
					"role": "model",
					"parts": [
						{"text": "composed obsidian banana"},
						{"inlineData": {"mimeType": "image/jpeg", "data": "` + b64Out + `"}}
					]
				},
				"finishReason": "STOP",
				"index": 0
			}],
			"usageMetadata": {
				"promptTokenCount": 263,
				"candidatesTokenCount": 1680,
				"thoughtsTokenCount": 420,
				"totalTokenCount": 2363,
				"candidatesTokensDetails": [{"modality": "IMAGE", "tokenCount": 1680}]
			}
		}`))
	}))
	defer srv.Close()

	client := New(Config{
		BaseURL: srv.URL + "/antigravity",
		APIKey:  "sk-banana-test",
	})
	temp := 0.8
	resp, err := client.Generate(context.Background(), provider.ImageRequest{
		Model:       "gemini-3.1-flash-image",
		Prompt:      "A glowing neon banana on obsidian",
		AspectRatio: "8:1",
		Size:        "2k",
		NativeOptions: &nativeimage.Options{
			Banana: &nativeimage.BananaOptions{
				Temperature:        &temp,
				ResponseModalities: []string{"TEXT", "IMAGE"},
			},
		},
	})
	if err != nil {
		t.Fatalf("Generate failed: %v", err)
	}
	if seenPath != "/antigravity/v1beta/models/gemini-3.1-flash-image:generateContent" {
		t.Fatalf("unexpected path: %s", seenPath)
	}
	if seenAPIKey != "sk-banana-test" || seenUA != defaultUserAgent {
		t.Fatalf("unexpected headers: key=%q ua=%q", seenAPIKey, seenUA)
	}
	genCfg, _ := seenPayload["generationConfig"].(map[string]any)
	if _, hasMaxTokens := genCfg["maxOutputTokens"]; hasMaxTokens {
		t.Fatal("must never send maxOutputTokens to Banana upstream")
	}
	imgCfg, _ := genCfg["imageConfig"].(map[string]any)
	if imgCfg["aspectRatio"] != "8:1" || imgCfg["imageSize"] != "2K" {
		t.Fatalf("unexpected imageConfig: %#v", imgCfg)
	}
	if len(resp.Data) != 1 || resp.Data[0].Width != 1280 || resp.Data[0].Height != 720 || resp.Data[0].Format != "jpeg" {
		t.Fatalf("unexpected image result: %#v", resp.Data)
	}
	if resp.Data[0].RevisedPrompt != "composed obsidian banana" {
		t.Fatalf("expected text note in RevisedPrompt, got %q", resp.Data[0].RevisedPrompt)
	}
	if !strings.Contains(string(resp.Usage), `"image_tokens":1680`) {
		t.Fatalf("expected image_tokens in usage, got %s", string(resp.Usage))
	}

	// Verify Edit with inlineData pure base64 (no data: prefix)
	refPNG := samplePNG(t, 256, 256)
	_, err = client.Edit(context.Background(), provider.ImageRequest{
		Model:       "gemini-nano-banana-3",
		Prompt:      "Add a blue party hat",
		AspectRatio: "9:16",
		Size:        "4K",
		ReferenceImages: []provider.ImageInput{
			{Filename: "ref.png", MIMEType: "image/png", Data: refPNG},
		},
	})
	if err != nil {
		t.Fatalf("Edit failed: %v", err)
	}
	contents, _ := seenPayload["contents"].([]any)
	firstContent, _ := contents[0].(map[string]any)
	parts, _ := firstContent["parts"].([]any)
	if len(parts) != 2 {
		t.Fatalf("expected 2 parts (inlineData + text), got %d", len(parts))
	}
	firstPart, _ := parts[0].(map[string]any)
	inlineData, _ := firstPart["inlineData"].(map[string]any)
	dataStr, _ := inlineData["data"].(string)
	if strings.HasPrefix(dataStr, "data:") || inlineData["mimeType"] != "image/png" {
		t.Fatalf("inlineData must carry pure base64 without data URI prefix: %#v", inlineData)
	}
}

func TestEndpointRoutingModesAndUpstreamGoogleError(t *testing.T) {
	ep, err := generateContentEndpoint("https://api.mikiko.cc", "gemini-3.1-flash-image", "antigravity", "x-goog-api-key", "sk-1")
	if err != nil || ep != "https://api.mikiko.cc/antigravity/v1beta/models/gemini-3.1-flash-image:generateContent" {
		t.Fatalf("antigravity route failed: %q %v", ep, err)
	}
	ep, err = generateContentEndpoint("https://api.mikiko.cc", "gemini-nano-banana-3", "gemini_v1beta", "query", "sk-2")
	if err != nil || ep != "https://api.mikiko.cc/v1beta/models/gemini-nano-banana-3:generateContent?key=sk-2" {
		t.Fatalf("gemini_v1beta query route failed: %q %v", ep, err)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"error":{"code":429,"message":"Resource has been exhausted","status":"RESOURCE_EXHAUSTED"}}`))
	}))
	defer srv.Close()

	client := New(Config{BaseURL: srv.URL, APIKey: "sk-err"})
	_, err = client.Generate(context.Background(), provider.ImageRequest{
		Model:  "gemini-3.1-flash-image",
		Prompt: "quota check",
	})
	if err == nil {
		t.Fatal("expected upstream error")
	}
	upErr, ok := provider.AsUpstreamError(err)
	if !ok || upErr.HTTPStatus != 429 || upErr.Code != "RESOURCE_EXHAUSTED" {
		t.Fatalf("unexpected upstream error classification: %#v (err=%v)", upErr, err)
	}
}
