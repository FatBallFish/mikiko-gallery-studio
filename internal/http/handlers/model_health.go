package handlers

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	domainadminauth "github.com/fatballfish/pic-gallery/internal/domain/adminauth"
	"github.com/fatballfish/pic-gallery/internal/service/modelhealth"
	"github.com/fatballfish/pic-gallery/pkg/errs"
	"github.com/fatballfish/pic-gallery/pkg/httpx"
)

func (a *API) HandleAdminMonitoringModelHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeMethodNotAllowed(w, r)
		return
	}
	if _, appErr := a.requireAdminPermission(r, domainadminauth.PermissionReadOnly); appErr != nil {
		httpx.WriteError(w, r, appErr)
		return
	}
	if a.modelHealth == nil {
		httpx.WriteError(w, r, errs.Internal("model health monitoring is unavailable"))
		return
	}
	query := r.URL.Query()
	req := modelhealth.QueryRequest{
		Window:    strings.TrimSpace(query.Get("window")),
		Dimension: modelhealth.Dimension(strings.TrimSpace(query.Get("dimension"))),
		MediaType: modelhealth.MediaType(strings.TrimSpace(query.Get("media_type"))),
	}
	if rawBucket := strings.TrimSpace(query.Get("bucket_minutes")); rawBucket != "" {
		parsed, err := strconv.Atoi(rawBucket)
		if err != nil {
			httpx.WriteError(w, r, errs.BadRequest("bucket_minutes must be a valid integer"))
			return
		}
		req.BucketMinutes = parsed
	}
	if rawFrom := strings.TrimSpace(query.Get("from")); rawFrom != "" {
		parsed, err := time.Parse(time.RFC3339, rawFrom)
		if err != nil {
			httpx.WriteError(w, r, errs.BadRequest("from must be an RFC3339 timestamp"))
			return
		}
		req.From = parsed
	}
	if rawTo := strings.TrimSpace(query.Get("to")); rawTo != "" {
		parsed, err := time.Parse(time.RFC3339, rawTo)
		if err != nil {
			httpx.WriteError(w, r, errs.BadRequest("to must be an RFC3339 timestamp"))
			return
		}
		req.To = parsed
	}
	report, err := a.modelHealth.Query(r.Context(), req)
	if err != nil {
		httpx.WriteError(w, r, normalizeAppError(err))
		return
	}
	httpx.WriteSuccess(w, r, http.StatusOK, report)
}
