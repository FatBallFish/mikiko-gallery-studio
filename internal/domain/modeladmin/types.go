package modeladmin

import (
	"github.com/fatballfish/pic-gallery/internal/domain/imagepricing"
	"time"
)

type LifecycleAudit struct {
	ActorType  string
	ActorID    string
	Action     string
	TargetType string
	TargetID   string
	RequestID  string
	IPAddr     string
	UserAgent  string
}

const (
	AdapterTypeQwenImage        = "qwen_image"
	AdapterTypeSeedreamImage    = "seedream_image"
	AdapterTypeGeminiBanana     = "gemini_banana"
	AdapterTypeOpenAICompatible = "openai_compatible"
	AdapterTypeOpenRouter       = "openrouter"
	AdapterTypeSeedance         = "seedance"
	AdapterTypeMiniMax          = "minimax"
	AdapterTypeGasic            = "gasic"
	AdapterTypeBailian          = "bailian"
	AuthTypeAPIKey              = "api_key"

	ModelAccountStatusEnabled  = "enabled"
	ModelAccountStatusDisabled = "disabled"
	ModelAccountStatusError    = "error"

	RouteModelVisibilityPublic = "public"
	RouteModelVisibilityGroups = "groups"
	RouteModelVisibilityHidden = "hidden"
)

type CredentialsStatus struct {
	HasAPIKey bool `json:"has_api_key"`
}

type ModelAccount struct {
	ID                     int64             `json:"id"`
	Name                   string            `json:"name"`
	AdapterType            string            `json:"adapter_type"`
	AuthType               string            `json:"auth_type"`
	BaseURL                string            `json:"base_url"`
	CredentialsStatus      CredentialsStatus `json:"credentials_status"`
	CredentialsEncrypted   map[string]string `json:"-"`
	CredentialsFingerprint string            `json:"credentials_fingerprint,omitempty"`
	Status                 string            `json:"status"`
	Priority               int               `json:"priority"`
	Weight                 int               `json:"weight"`
	ConcurrencyLimit       int               `json:"concurrency_limit"`
	TimeoutMS              int               `json:"timeout_ms"`
	ErrorMessage           string            `json:"error_message,omitempty"`
	LastUsedAt             *time.Time        `json:"last_used_at,omitempty"`
	Extra                  map[string]any    `json:"extra,omitempty"`
	CreatedAt              time.Time         `json:"created_at"`
	UpdatedAt              time.Time         `json:"updated_at"`
}

type ModelAccountWriteRequest struct {
	Name             string
	AdapterType      string
	AuthType         string
	BaseURL          string
	Credentials      map[string]string
	Status           string
	Priority         int
	Weight           int
	ConcurrencyLimit int
	TimeoutMS        int
	Extra            map[string]any
}

type ModelAccountListRequest struct {
	Page        int
	PageSize    int
	AdapterType string
	AuthType    string
	Status      string
	Keyword     string
}

type ModelAccountListPage struct {
	Items    []ModelAccount `json:"items"`
	Page     int            `json:"page"`
	PageSize int            `json:"page_size"`
	Total    int            `json:"total"`
}

type ModelAccountModel struct {
	ID                        int64          `json:"id"`
	AccountID                 int64          `json:"account_id"`
	AccountName               string         `json:"account_name,omitempty"`
	ModelCode                 string         `json:"model_code"`
	DisplayName               string         `json:"display_name"`
	TaskTypes                 []string       `json:"task_types"`
	BaseResolution            []string       `json:"base_resolution"`
	Quality                   []string       `json:"quality"`
	MaxReferenceImageCount    int            `json:"max_reference_image_count"`
	MaxImageCount             int            `json:"max_image_count"`
	SizeModes                 []string       `json:"size_modes"`
	SupportedRatios           []string       `json:"supported_ratios"`
	SupportedPixelSizes       []string       `json:"supported_pixel_sizes"`
	SupportsCustomRatio       bool           `json:"supports_custom_ratio"`
	OutputFormat              []string       `json:"output_format"`
	SupportedBackgrounds      []string       `json:"supported_backgrounds"`
	OutputCompression         int            `json:"output_compression"`
	SupportsOutputCompression bool           `json:"supports_output_compression"`
	SupportsCustomSize        bool           `json:"supports_custom_size"`
	MinWidth                  int            `json:"min_width"`
	MaxWidth                  int            `json:"max_width"`
	MinHeight                 int            `json:"min_height"`
	MaxHeight                 int            `json:"max_height"`
	Moderation                []string       `json:"moderation"`
	CostPerImage              string         `json:"cost_per_image"`
	Currency                  string         `json:"currency"`
	Enabled                   bool           `json:"enabled"`
	Extra                     map[string]any `json:"extra,omitempty"`
	CreatedAt                 time.Time      `json:"created_at"`
	UpdatedAt                 time.Time      `json:"updated_at"`
}

type ModelAccountModelWriteRequest struct {
	AccountID                 int64
	ModelCode                 string
	DisplayName               string
	TaskTypes                 []string
	BaseResolution            []string
	Quality                   []string
	MaxReferenceImageCount    int
	MaxImageCount             int
	SizeModes                 []string
	SupportedRatios           []string
	SupportedPixelSizes       []string
	SupportsCustomRatio       bool
	OutputFormat              []string
	SupportedBackgrounds      []string
	OutputCompression         int
	SupportsOutputCompression bool
	SupportsCustomSize        bool
	MinWidth                  int
	MaxWidth                  int
	MinHeight                 int
	MaxHeight                 int
	Moderation                []string
	CostPerImage              string
	Currency                  string
	Enabled                   bool
	Extra                     map[string]any
}

type ModelAccountModelListRequest struct {
	Page      int
	PageSize  int
	AccountID int64
	ModelCode string
	Enabled   *bool
}

type ModelAccountModelListPage struct {
	Items    []ModelAccountModel `json:"items"`
	Page     int                 `json:"page"`
	PageSize int                 `json:"page_size"`
	Total    int                 `json:"total"`
}

type RouteModel struct {
	ImagePricing *imagepricing.Config `json:"image_pricing,omitempty"`
	ID           int64                `json:"id"`
	Code         string               `json:"code"`
	Name         string               `json:"name"`
	Description  string               `json:"description"`
	Visibility   string               `json:"visibility"`
	MediaType    string               `json:"media_type"`
	Enabled      bool                 `json:"enabled"`
	SortOrder    int                  `json:"sort_order"`
	GroupIDs     []int64              `json:"group_ids,omitempty"`
	GroupCodes   []string             `json:"group_codes,omitempty"`
	IconKey      string               `json:"icon_key,omitempty"`
	IconSVG      string               `json:"icon_svg,omitempty"`
	CreatedAt    time.Time            `json:"created_at"`
	UpdatedAt    time.Time            `json:"updated_at"`
}

// RouteModelGroup buckets route models for the two-level user picker. A
// route model may belong to several groups.
type RouteModelGroup struct {
	ID            int64     `json:"id"`
	Code          string    `json:"code"`
	Name          string    `json:"name"`
	Description   string    `json:"description"`
	MediaType     string    `json:"media_type"`
	IconKey       string    `json:"icon_key,omitempty"`
	IconSVG       string    `json:"icon_svg,omitempty"`
	SortOrder     int       `json:"sort_order"`
	Enabled       bool      `json:"enabled"`
	RouteModelIDs []int64   `json:"route_model_ids,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type RouteModelGroupWriteRequest struct {
	Code          string
	Name          string
	Description   string
	MediaType     string
	IconKey       string
	IconSVG       string
	SortOrder     int
	Enabled       bool
	RouteModelIDs []int64
}

type RouteModelWriteRequest struct {
	// ImagePricingPresent distinguishes an omitted field from explicit null on updates.
	ImagePricingPresent bool
	ImagePricing        *imagepricing.Config
	Code                string
	Name                string
	Description         string
	Visibility          string
	MediaType           string
	Enabled             bool
	SortOrder           int
	GroupIDs            []int64
	IconKey             string
	IconSVG             string
}

type RouteModelListRequest struct {
	Page       int
	PageSize   int
	Visibility string
	Enabled    *bool
	Keyword    string
}

type RouteModelListPage struct {
	Items    []RouteModel `json:"items"`
	Page     int          `json:"page"`
	PageSize int          `json:"page_size"`
	Total    int          `json:"total"`
}

type RouteModelCandidate struct {
	ID             int64  `json:"id"`
	RouteModelID   int64  `json:"route_model_id"`
	AccountModelID int64  `json:"account_model_id"`
	AccountID      int64  `json:"account_id,omitempty"`
	AccountName    string `json:"account_name,omitempty"`
	ModelCode      string `json:"model_code,omitempty"`
	Priority       int    `json:"priority"`
	Weight         int    `json:"weight"`
	FallbackOrder  int    `json:"fallback_order"`
	Enabled        bool   `json:"enabled"`
}

type RouteModelCandidateWriteRequest struct {
	RouteModelID   int64
	AccountModelID int64
	Priority       int
	Weight         int
	FallbackOrder  int
	Enabled        bool
}

type RouteModelPrice struct {
	ID                  int64  `json:"id"`
	RouteModelID        int64  `json:"route_model_id"`
	RouteModelCode      string `json:"route_model_code,omitempty"`
	TaskType            string `json:"task_type"`
	BaseResolution      string `json:"base_resolution"`
	BasePoints          string `json:"base_points"`
	ReferenceMultiplier string `json:"reference_multiplier"`
	Enabled             bool   `json:"enabled"`
}

type RouteModelPriceWriteRequest struct {
	RouteModelID        int64
	TaskType            string
	BaseResolution      string
	BasePoints          string
	ReferenceMultiplier string
	Enabled             bool
}

type RouteModelPriceListRequest struct {
	Page           int
	PageSize       int
	RouteModelID   int64
	TaskType       string
	BaseResolution string
	Enabled        *bool
}

type RouteModelPriceListPage struct {
	Items    []RouteModelPrice `json:"items"`
	Page     int               `json:"page"`
	PageSize int               `json:"page_size"`
	Total    int               `json:"total"`
}

type Provider struct {
	ID                  int64     `json:"id"`
	ProviderCode        string    `json:"provider_code"`
	ProviderType        string    `json:"provider_type"`
	AuthConfigEncrypted string    `json:"auth_config_encrypted,omitempty"`
	HealthStatus        string    `json:"health_status"`
	Enabled             bool      `json:"enabled"`
	CreatedAt           time.Time `json:"created_at"`
	UpdatedAt           time.Time `json:"updated_at"`
}

type ProviderWriteRequest struct {
	ProviderCode        string
	ProviderType        string
	AuthConfigEncrypted string
	HealthStatus        string
	Enabled             bool
}

type ProviderListRequest struct {
	Page         int
	PageSize     int
	ProviderType string
	Enabled      *bool
}

type ProviderListPage struct {
	Items    []Provider `json:"items"`
	Page     int        `json:"page"`
	PageSize int        `json:"page_size"`
	Total    int        `json:"total"`
}

type ProviderModel struct {
	ID                      int64      `json:"id"`
	ProviderID              int64      `json:"provider_id"`
	ProviderCode            string     `json:"provider_code"`
	ModelCode               string     `json:"model_code"`
	CompatMode              string     `json:"compat_mode"`
	SupportsImageInput      bool       `json:"supports_image_input"`
	SupportsMask            bool       `json:"supports_mask"`
	SupportedBaseResolution []string   `json:"supported_base_resolution"`
	Quality                 []string   `json:"quality"`
	SupportedRatios         []string   `json:"supported_ratios"`
	OutputFormat            []string   `json:"output_format"`
	OutputCompression       int        `json:"output_compression"`
	Moderation              []string   `json:"moderation"`
	MaxImageCount           int        `json:"max_image_count"`
	MaxReferenceImageCount  int        `json:"max_reference_image_count"`
	TimeoutMS               int        `json:"timeout_ms"`
	InputCost               string     `json:"input_cost"`
	OutputCost              string     `json:"output_cost"`
	Currency                string     `json:"currency"`
	HealthStatus            string     `json:"health_status"`
	LastHealthCheckedAt     *time.Time `json:"last_health_checked_at,omitempty"`
	Enabled                 bool       `json:"enabled"`
	CreatedAt               time.Time  `json:"created_at"`
	UpdatedAt               time.Time  `json:"updated_at"`
}

type ProviderModelWriteRequest struct {
	ProviderCode            string
	ModelCode               string
	CompatMode              string
	SupportsImageInput      bool
	SupportsMask            bool
	SupportedBaseResolution []string
	Quality                 []string
	SupportedRatios         []string
	OutputFormat            []string
	OutputCompression       int
	Moderation              []string
	MaxImageCount           int
	MaxReferenceImageCount  int
	TimeoutMS               int
	InputCost               string
	OutputCost              string
	Currency                string
	HealthStatus            string
	LastHealthCheckedAt     *time.Time
	Enabled                 bool
}

type ProviderModelListRequest struct {
	Page         int
	PageSize     int
	ProviderCode string
	ModelCode    string
	Enabled      *bool
}

type ProviderModelListPage struct {
	Items    []ProviderModel `json:"items"`
	Page     int             `json:"page"`
	PageSize int             `json:"page_size"`
	Total    int             `json:"total"`
}

type Route struct {
	ID              int64     `json:"id"`
	GroupCode       string    `json:"group_code"`
	TaskType        string    `json:"task_type"`
	ProviderModelID int64     `json:"provider_model_id"`
	ProviderCode    string    `json:"provider_code"`
	Priority        int       `json:"priority"`
	WeightPercent   int       `json:"weight_percent"`
	FallbackOrder   int       `json:"fallback_order"`
	Enabled         bool      `json:"enabled"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

type RouteWriteRequest struct {
	GroupCode       string
	TaskType        string
	ProviderModelID int64
	ProviderCode    string
	Priority        int
	WeightPercent   int
	FallbackOrder   int
	Enabled         bool
}

type RouteListRequest struct {
	Page         int
	PageSize     int
	GroupCode    string
	TaskType     string
	ProviderCode string
	Enabled      *bool
}

type RouteListPage struct {
	Items    []Route `json:"items"`
	Page     int     `json:"page"`
	PageSize int     `json:"page_size"`
	Total    int     `json:"total"`
}
