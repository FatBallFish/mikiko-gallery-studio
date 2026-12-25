package openai_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	textprovider "github.com/fatballfish/pic-gallery/internal/provider/text"
	textopenai "github.com/fatballfish/pic-gallery/internal/provider/text/openai"
)

func TestClientOptimizesWithChatCompletions(t *testing.T) {
	var requestPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestPath = r.URL.Path
		if got := r.Header.Get("Authorization"); got != "Bearer test-secret" {
			t.Fatalf("unexpected authorization header %q", got)
		}
		var body struct {
			Model               string `json:"model"`
			MaxCompletionTokens int    `json:"max_completion_tokens"`
			MaxOutputTokens     int    `json:"max_output_tokens"`
			Messages            []struct {
				Role    string `json:"role"`
				Content string `json:"content"`
			} `json:"messages"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatalf("decode request: %v", err)
		}
		if body.Model != "gpt-test" || len(body.Messages) != 2 || body.Messages[1].Content != "short prompt" || body.MaxCompletionTokens != 2000 || body.MaxOutputTokens != 0 {
			t.Fatalf("unexpected request body %#v", body)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("x-request-id", "req-chat")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"A detailed optimized prompt"}}],"usage":{"prompt_tokens":12,"completion_tokens":7}}`))
	}))
	defer server.Close()

	client, err := textopenai.NewClient(textopenai.Config{BaseURL: server.URL + "/v1", APIKey: "test-secret", APIStyle: textprovider.APIStyleChatCompletions})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	result, err := client.Optimize(context.Background(), textprovider.OptimizeRequest{Model: "gpt-test", SystemPrompt: "Improve image prompts", Prompt: "short prompt", MaxOutputTokens: 2000})
	if err != nil {
		t.Fatalf("Optimize: %v", err)
	}
	if requestPath != "/v1/chat/completions" {
		t.Fatalf("unexpected chat path %q", requestPath)
	}
	if result.Text != "A detailed optimized prompt" || result.InputTokens != 12 || result.OutputTokens != 7 || result.RequestID != "req-chat" {
		t.Fatalf("unexpected result %#v", result)
	}
}

func TestClientOptimizesWithResponsesStructuredOutput(t *testing.T) {
	var requestPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestPath = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"output":[{"content":[{"type":"output_text","text":"Optimized through Responses"}]}],"usage":{"input_tokens":9,"output_tokens":5}}`))
	}))
	defer server.Close()

	client, err := textopenai.NewClient(textopenai.Config{BaseURL: server.URL, APIKey: "test-secret", APIStyle: textprovider.APIStyleResponses})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	result, err := client.Optimize(context.Background(), textprovider.OptimizeRequest{Model: "gpt-test", SystemPrompt: "Improve", Prompt: "draft"})
	if err != nil {
		t.Fatalf("Optimize: %v", err)
	}
	if requestPath != "/v1/responses" {
		t.Fatalf("unexpected responses path %q", requestPath)
	}
	if result.Text != "Optimized through Responses" || result.InputTokens != 9 || result.OutputTokens != 5 {
		t.Fatalf("unexpected result %#v", result)
	}
}

func TestClientSanitizesProviderErrors(t *testing.T) {
	const secret = "secret-must-not-leak"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"code":"invalid_api_key","message":"upstream rejected ` + secret + `"}}`))
	}))
	defer server.Close()

	client, err := textopenai.NewClient(textopenai.Config{BaseURL: server.URL, APIKey: secret, APIStyle: textprovider.APIStyleChatCompletions})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	_, err = client.Optimize(context.Background(), textprovider.OptimizeRequest{Model: "gpt-test", Prompt: "draft"})
	if err == nil {
		t.Fatal("expected provider error")
	}
	if strings.Contains(err.Error(), secret) {
		t.Fatalf("provider error leaked credential: %v", err)
	}
	providerErr, ok := err.(*textprovider.Error)
	if !ok || providerErr.StatusCode != http.StatusUnauthorized || providerErr.Code != "invalid_api_key" {
		t.Fatalf("unexpected provider error %#v", err)
	}
}

func TestClientSupportsQwenDeepSeekMaxTokensJSONAndThinkStrip(t *testing.T) {
	var captured map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := json.NewDecoder(r.Body).Decode(&captured); err != nil {
			t.Fatalf("decode request: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"<think>\nplan shots\n</think>\n{\"shots\":[{\"shot_number\":1}]}"}}],"usage":{"prompt_tokens":20,"completion_tokens":15}}`))
	}))
	defer server.Close()

	client, err := textopenai.NewClient(textopenai.Config{BaseURL: server.URL + "/v1", APIKey: "sk-test", APIStyle: textprovider.APIStyleChatCompletions})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	temp := 0.4
	res, err := client.Optimize(context.Background(), textprovider.OptimizeRequest{
		Model:           "qwen3.8-flash",
		SystemPrompt:    "Return JSON.",
		Prompt:          "Story",
		MaxOutputTokens: 4096,
		Temperature:     &temp,
		ResponseFormat:  textprovider.ResponseFormatJSONObject,
	})
	if err != nil {
		t.Fatalf("Optimize: %v", err)
	}
	if captured["max_tokens"] != float64(4096) {
		t.Fatalf("expected max_tokens=4096 for qwen model, got %#v", captured)
	}
	if _, hasCompletion := captured["max_completion_tokens"]; hasCompletion {
		t.Fatalf("unexpected max_completion_tokens for qwen model: %#v", captured)
	}
	rf, _ := captured["response_format"].(map[string]any)
	if rf["type"] != "json_object" {
		t.Fatalf("expected response_format json_object, got %#v", captured["response_format"])
	}
	if captured["enable_thinking"] != false {
		t.Fatalf("expected enable_thinking=false for non-reasoner qwen3.8-flash, got %#v", captured["enable_thinking"])
	}
	if res.Text != `{"shots":[{"shot_number":1}]}` {
		t.Fatalf("expected stripped think block JSON, got %q", res.Text)
	}
}

func TestClientDecodesFinishReasonAndGraduatedMaxTokensFallback(t *testing.T) {
	var attempts []map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatalf("decode request: %v", err)
		}
		attempts = append(attempts, body)
		w.Header().Set("Content-Type", "application/json")
		if maxTok, _ := body["max_tokens"].(float64); maxTok > 8192 {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":{"code":"invalid_parameter_error","message":"max_tokens must be <= 8192"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"choices":[{"finish_reason":"length","message":{"content":"{\"shots\":[{\"shot_number\":1}]}"}}],"usage":{"prompt_tokens":30,"completion_tokens":8192}}`))
	}))
	defer server.Close()

	client, err := textopenai.NewClient(textopenai.Config{
		BaseURL:  server.URL + "/v1",
		APIKey:   "sk-test",
		APIStyle: textprovider.APIStyleChatCompletions,
	})
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	res, err := client.Optimize(context.Background(), textprovider.OptimizeRequest{
		Model:           "deepseek-chat",
		SystemPrompt:    "Return JSON.",
		Prompt:          "20 shots",
		MaxOutputTokens: 16384,
		ResponseFormat:  textprovider.ResponseFormatJSONObject,
	})
	if err != nil {
		t.Fatalf("Optimize should recover via 8192 cap fallback: %v", err)
	}
	if len(attempts) != 2 {
		t.Fatalf("expected 2 attempts (16384 -> 8192), got %d", len(attempts))
	}
	rf, _ := attempts[1]["response_format"].(map[string]any)
	if rf["type"] != "json_object" {
		t.Fatalf("expected retry #1 to preserve response_format=json_object while capping max_tokens=8192, got %#v", attempts[1])
	}
	if res.FinishReason != "length" {
		t.Fatalf("expected FinishReason=\"length\", got %q", res.FinishReason)
	}
}
