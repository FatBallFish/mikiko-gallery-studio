package provider

import (
	"context"
	"encoding/json"
	"time"

	"github.com/fatballfish/pic-gallery/internal/domain/nativeimage"

	domainproject "github.com/fatballfish/pic-gallery/internal/domain/project"
)

type ProviderType string

const (
	ProviderTypeOpenAI       ProviderType = "openai"
	ProviderTypeOpenRouter   ProviderType = "openrouter"
	ProviderTypeGeminiBanana ProviderType = "gemini_banana"
)

type TaskType string

const (
	TaskTypeTextToImage           TaskType = "text_to_image"
	TaskTypeImageEdit             TaskType = "image_edit"
	TaskTypeTextToVideo           TaskType = "text_to_video"
	TaskTypeImageToVideo          TaskType = "image_to_video"
	TaskTypeFirstLastFrameToVideo TaskType = "first_last_frame_to_video"
	TaskTypeReferenceToVideo      TaskType = "reference_to_video"
	TaskTypeVideoEdit             TaskType = "video_edit"
	TaskTypeVideoExtend           TaskType = "video_extend"
)

func IsSupportedTaskType(value string) bool {
	switch TaskType(value) {
	case TaskTypeTextToImage, TaskTypeImageEdit, TaskTypeTextToVideo, TaskTypeImageToVideo, TaskTypeFirstLastFrameToVideo,
		TaskTypeReferenceToVideo, TaskTypeVideoEdit, TaskTypeVideoExtend:
		return true
	default:
		return false
	}
}

type ResponseFormat string

const (
	ResponseFormatURL     ResponseFormat = "url"
	ResponseFormatB64JSON ResponseFormat = "b64_json"
)

type ImageInput struct {
	Filename string
	MIMEType string
	Data     []byte
}

type ImageRequest struct {
	Operation         nativeimage.Operation
	NativeOptions     *nativeimage.Options
	Model             string
	TaskType          TaskType
	Prompt            string
	Size              string
	AspectRatio       string
	Background        string
	Quality           string
	OutputFormat      string
	OutputCompression int
	Moderation        string
	OutputImageCount  int
	ResponseFormat    ResponseFormat
	// SendResponseFormat asks the adapter to forward response_format even for
	// models that normally reject it (GPT Image on official OpenAI).
	SendResponseFormat bool
	ReferenceImages    []ImageInput
	Mask               *ImageInput
	User               string
}

type ImageResult struct {
	Layer             *nativeimage.LayerMetadata `json:"layer,omitempty"`
	Name              string                     `json:"name,omitempty"`
	MediaAssetID      string                     `json:"media_asset_id,omitempty"`
	ID                string                     `json:"id,omitempty"`
	ProjectID         string                     `json:"project_id,omitempty"`
	Project           *domainproject.Snapshot    `json:"project,omitempty"`
	URL               string                     `json:"url,omitempty"`
	DownloadURL       string                     `json:"download_url,omitempty"`
	PreviewExpiresAt  *time.Time                 `json:"preview_expires_at,omitempty"`
	DownloadExpiresAt *time.Time                 `json:"download_expires_at,omitempty"`
	B64JSON           string                     `json:"b64_json,omitempty"`
	RevisedPrompt     string                     `json:"revised_prompt,omitempty"`
	Format            string                     `json:"format,omitempty"`
	MimeType          string                     `json:"mime_type,omitempty"`
	FileSizeBytes     int64                      `json:"file_size_bytes"`
	Width             int                        `json:"width"`
	Height            int                        `json:"height"`
	SHA256            string                     `json:"sha256,omitempty"`
	StorageConfigID   string                     `json:"storage_config_id,omitempty"`
	ObjectKey         string                     `json:"object_key,omitempty"`
	StorageDriver     string                     `json:"storage_driver,omitempty"`
	ImageGroup        string                     `json:"image_group,omitempty"`
	VisibilityStatus  string                     `json:"visibility_status,omitempty"`
	ReviewReason      string                     `json:"review_reason,omitempty"`
	PublishedAt       *time.Time                 `json:"published_at,omitempty"`
}

type ImageResponse struct {
	Created           int64                 `json:"created,omitempty"`
	Data              []ImageResult         `json:"data"`
	ProviderRequestID string                `json:"provider_request_id,omitempty"`
	Operation         nativeimage.Operation `json:"operation,omitempty"`
	Usage             json.RawMessage       `json:"usage,omitempty"`
	ProviderMetadata  json.RawMessage       `json:"-"`
}

type ImageProvider interface {
	Generate(ctx context.Context, req ImageRequest) (ImageResponse, error)
	Edit(ctx context.Context, req ImageRequest) (ImageResponse, error)
}
