package modelhealth

import (
	"context"
	"strings"
	"time"

	"github.com/fatballfish/pic-gallery/pkg/errs"
)

type Dimension string

const (
	DimensionAccountModel Dimension = "account_model"
	DimensionRoute        Dimension = "route"
)

type MediaType string

const (
	MediaTypeAll   MediaType = "all"
	MediaTypeImage MediaType = "image"
	MediaTypeVideo MediaType = "video"
	MediaTypeText  MediaType = "text"
)

type HealthStatus string

const (
	StatusNoData   HealthStatus = "no_data"
	StatusHealthy  HealthStatus = "healthy"
	StatusDegraded HealthStatus = "degraded"
	StatusCritical HealthStatus = "critical"
)

const (
	MaxCustomRange      = 31 * 24 * time.Hour
	MaxBucketCount      = 2880 // up to 48h at 1-minute granularity
	DegradedMaxErrRatio = 20.0 // <= 20% yellow (degraded), > 20% red (critical)
)

type QueryRequest struct {
	Window        string
	From          time.Time
	To            time.Time
	BucketMinutes int
	Dimension     Dimension
	MediaType     MediaType
}

type BucketCell struct {
	Index     int          `json:"index"`
	Total     int          `json:"total"`
	Success   int          `json:"success"`
	Failed    int          `json:"failed"`
	Pending   int          `json:"pending,omitempty"`
	ErrorRate float64      `json:"error_rate"`
	Status    HealthStatus `json:"status"`
	TopError  string       `json:"top_error,omitempty"`
}

type ModelSeries struct {
	Key             string       `json:"key"`
	MediaType       string       `json:"media_type"`
	ModelCode       string       `json:"model_code"`
	DisplayName     string       `json:"display_name"`
	AccountID       int64        `json:"account_id,omitempty"`
	AccountName     string       `json:"account_name,omitempty"`
	AdapterType     string       `json:"adapter_type,omitempty"`
	RouteCode       string       `json:"route_code,omitempty"`
	RouteName       string       `json:"route_name,omitempty"`
	Enabled         bool         `json:"enabled"`
	TotalRequests   int          `json:"total_requests"`
	SuccessRequests int          `json:"success_requests"`
	FailedRequests  int          `json:"failed_requests"`
	PendingRequests int          `json:"pending_requests,omitempty"`
	ErrorRate       float64      `json:"error_rate"`
	Status          HealthStatus `json:"status"`
	LastErrorCode   string       `json:"last_error_code,omitempty"`
	LastErrorAt     *time.Time   `json:"last_error_at,omitempty"`
	Buckets         []BucketCell `json:"buckets"`
}

type Summary struct {
	TotalModels      int     `json:"total_models"`
	ActiveModels     int     `json:"active_models"`
	HealthyModels    int     `json:"healthy_models"`
	DegradedModels   int     `json:"degraded_models"`
	CriticalModels   int     `json:"critical_models"`
	NoDataModels     int     `json:"no_data_models"`
	TotalRequests    int     `json:"total_requests"`
	SuccessRequests  int     `json:"success_requests"`
	FailedRequests   int     `json:"failed_requests"`
	OverallErrorRate float64 `json:"overall_error_rate"`
}

type Report struct {
	GeneratedAt   time.Time     `json:"generated_at"`
	From          time.Time     `json:"from"`
	To            time.Time     `json:"to"`
	Window        string        `json:"window"`
	BucketMinutes int           `json:"bucket_minutes"`
	BucketCount   int           `json:"bucket_count"`
	BucketStarts  []time.Time   `json:"bucket_starts"`
	Dimension     Dimension     `json:"dimension"`
	MediaType     MediaType     `json:"media_type"`
	Summary       Summary       `json:"summary"`
	Models        []ModelSeries `json:"models"`
}

type Store interface {
	QueryModelHealth(ctx context.Context, req NormalizedQuery) (Report, error)
}

type NormalizedQuery struct {
	Now           time.Time
	From          time.Time
	To            time.Time
	Window        string
	BucketMinutes int
	BucketCount   int
	BucketStarts  []time.Time
	Dimension     Dimension
	MediaType     MediaType
}

type Service struct {
	store Store
	now   func() time.Time
}

func NewService(store Store, now func() time.Time) *Service {
	if now == nil {
		now = time.Now
	}
	return &Service{store: store, now: now}
}

func ClassifyHealth(total, failed int) (float64, HealthStatus) {
	if total <= 0 {
		return 0, StatusNoData
	}
	rate := float64(failed) * 100 / float64(total)
	if failed <= 0 {
		return 0, StatusHealthy
	}
	if rate <= DegradedMaxErrRatio {
		return roundTwo(rate), StatusDegraded
	}
	return roundTwo(rate), StatusCritical
}

func roundTwo(v float64) float64 {
	return float64(int64(v*100+0.5)) / 100
}

func (s *Service) Query(ctx context.Context, req QueryRequest) (Report, error) {
	if s == nil || s.store == nil {
		return Report{}, errs.Internal("model health service is unavailable")
	}
	normalized, err := s.normalizeQuery(req)
	if err != nil {
		return Report{}, err
	}
	return s.store.QueryModelHealth(ctx, normalized)
}

func (s *Service) normalizeQuery(req QueryRequest) (NormalizedQuery, error) {
	now := s.now().UTC()
	dim := Dimension(strings.ToLower(strings.TrimSpace(string(req.Dimension))))
	if dim == "" {
		dim = DimensionAccountModel
	}
	if dim != DimensionAccountModel && dim != DimensionRoute {
		return NormalizedQuery{}, errs.BadRequest("dimension must be account_model or route")
	}

	mediaType := MediaType(strings.ToLower(strings.TrimSpace(string(req.MediaType))))
	if mediaType == "" {
		mediaType = MediaTypeAll
	}
	if mediaType != MediaTypeAll && mediaType != MediaTypeImage && mediaType != MediaTypeVideo && mediaType != MediaTypeText {
		return NormalizedQuery{}, errs.BadRequest("media_type must be all, image, video, or text")
	}

	window := strings.ToLower(strings.TrimSpace(req.Window))
	var from, to time.Time
	if window == "" && !req.From.IsZero() && !req.To.IsZero() {
		window = "custom"
	}
	if window == "" {
		window = "60m"
	}

	if window == "custom" {
		from = req.From.UTC()
		to = req.To.UTC()
		if from.IsZero() || to.IsZero() || !from.Before(to) {
			return NormalizedQuery{}, errs.BadRequest("from and to must define a valid time range")
		}
		if to.Sub(from) > MaxCustomRange {
			return NormalizedQuery{}, errs.BadRequest("custom range must not exceed 31 days")
		}
	} else {
		duration, ok := presetWindowDuration(window)
		if !ok {
			return NormalizedQuery{}, errs.BadRequest("window must be one of 5m, 15m, 30m, 60m, 6h, 24h, 48h, 7d, or custom")
		}
		to = now
		from = now.Add(-duration)
	}

	span := to.Sub(from)
	bucketMinutes := req.BucketMinutes
	if bucketMinutes <= 0 {
		bucketMinutes = defaultBucketMinutes(span)
	}
	switch bucketMinutes {
	case 1, 5, 10, 30, 60:
	default:
		return NormalizedQuery{}, errs.BadRequest("bucket_minutes must be one of 1, 5, 10, 30, or 60")
	}

	bucketDuration := time.Duration(bucketMinutes) * time.Minute
	alignedFrom := from.Truncate(bucketDuration)
	alignedTo := to.Truncate(bucketDuration)
	if alignedTo.Before(to) {
		alignedTo = alignedTo.Add(bucketDuration)
	}
	if !alignedFrom.Before(alignedTo) {
		alignedTo = alignedFrom.Add(bucketDuration)
	}

	bucketCount := int(alignedTo.Sub(alignedFrom) / bucketDuration)
	if bucketCount < 1 {
		bucketCount = 1
	}
	if bucketCount > MaxBucketCount {
		return NormalizedQuery{}, errs.BadRequest("selected time range and granularity produce too many buckets; please select a coarser granularity")
	}

	starts := make([]time.Time, bucketCount)
	for i := 0; i < bucketCount; i++ {
		starts[i] = alignedFrom.Add(time.Duration(i) * bucketDuration)
	}

	return NormalizedQuery{
		Now:           now,
		From:          alignedFrom,
		To:            alignedTo,
		Window:        window,
		BucketMinutes: bucketMinutes,
		BucketCount:   bucketCount,
		BucketStarts:  starts,
		Dimension:     dim,
		MediaType:     mediaType,
	}, nil
}

func presetWindowDuration(window string) (time.Duration, bool) {
	switch window {
	case "5m":
		return 5 * time.Minute, true
	case "15m":
		return 15 * time.Minute, true
	case "30m":
		return 30 * time.Minute, true
	case "60m", "1h":
		return 60 * time.Minute, true
	case "6h":
		return 6 * time.Hour, true
	case "24h", "1d":
		return 24 * time.Hour, true
	case "48h", "2d":
		return 48 * time.Hour, true
	case "7d":
		return 7 * 24 * time.Hour, true
	default:
		return 0, false
	}
}

func defaultBucketMinutes(span time.Duration) int {
	switch {
	case span <= 60*time.Minute:
		return 1
	case span <= 6*time.Hour:
		return 5
	case span <= 24*time.Hour:
		return 30
	default:
		return 60
	}
}
