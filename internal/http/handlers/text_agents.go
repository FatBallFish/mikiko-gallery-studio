package handlers

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	domainadminauth "github.com/fatballfish/pic-gallery/internal/domain/adminauth"
	"github.com/fatballfish/pic-gallery/internal/domain/textagent"
	"github.com/fatballfish/pic-gallery/internal/service/scriptstudio"
	"github.com/fatballfish/pic-gallery/pkg/errs"
	"github.com/fatballfish/pic-gallery/pkg/httpx"
)

func (a *API) scriptStudioService() *scriptstudio.Service {
	var textExec scriptstudio.TextModelExecutor
	if a != nil && a.textModels != nil {
		textExec = a.textModels
	}
	var agentReader scriptstudio.AgentConfigReader
	if a != nil && a.admin != nil {
		agentReader = a.admin
	}
	return scriptstudio.NewService(textExec, agentReader)
}

func (a *API) loadConfiguredTextAgents(ctx context.Context) ([]textagent.AgentConfig, int64) {
	return a.scriptStudioService().LoadConfiguredAgents(ctx)
}

func (a *API) HandlePublicTextAgents(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeMethodNotAllowed(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	httpx.WriteSuccess(w, r, http.StatusOK, a.scriptStudioService().ListPublicAgents(r.Context()))
}

func (a *API) HandleAdminTextAgents(w http.ResponseWriter, r *http.Request) {
	admin, appErr := a.requireAdminPermission(r, domainadminauth.PermissionManageConfig)
	if appErr != nil {
		httpx.WriteError(w, r, appErr)
		return
	}
	if a.admin == nil {
		httpx.WriteError(w, r, errs.New(http.StatusServiceUnavailable, "SERVICE_UNAVAILABLE", "admin config service unavailable"))
		return
	}
	switch r.Method {
	case http.MethodGet:
		w.Header().Set("Cache-Control", "no-store")
		items, version, err := a.admin.GetTextAgents(r.Context())
		if err != nil {
			httpx.WriteError(w, r, normalizeAppError(err))
			return
		}
		httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
			"version": version,
			"items":   items,
		})
	case http.MethodPut:
		var body struct {
			Version int64                   `json:"version"`
			Items   []textagent.AgentConfig `json:"items"`
		}
		if !decodeJSONBody(w, r, &body) {
			return
		}
		if body.Version <= 0 {
			_, currentVer, _ := a.admin.GetTextAgents(r.Context())
			body.Version = currentVer
		}
		updated, nextVer, err := a.admin.UpdateTextAgents(r.Context(), body.Version, body.Items, admin.AdminID)
		if err != nil {
			httpx.WriteError(w, r, normalizeAppError(err))
			return
		}
		_ = a.recordAudit(r, "admin", fmt.Sprintf("%d", admin.AdminID), "text_agents.update", "text_agents", "global", map[string]any{"count": len(updated), "version": nextVer})
		httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
			"version": nextVer,
			"items":   updated,
		})
	default:
		writeMethodNotAllowed(w, r)
	}
}

func (a *API) HandleAdminTestTextAgent(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, r)
		return
	}
	admin, appErr := a.requireAdminPermission(r, domainadminauth.PermissionManageConfig)
	if appErr != nil {
		httpx.WriteError(w, r, appErr)
		return
	}
	if a.textModels == nil {
		httpx.WriteError(w, r, errs.New(http.StatusServiceUnavailable, errs.CodeUpstreamUnavailable, "text model service is unavailable"))
		return
	}
	var body struct {
		AgentCode  string                 `json:"agent_code"`
		SampleText string                 `json:"sample_text"`
		DraftAgent *textagent.AgentConfig `json:"draft_agent,omitempty"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	var agent textagent.AgentConfig
	if body.DraftAgent != nil && strings.TrimSpace(body.DraftAgent.SystemPrompt) != "" {
		agent = *body.DraftAgent
	} else {
		agents, _ := a.loadConfiguredTextAgents(r.Context())
		agent = textagent.FindAgent(agents, body.AgentCode)
	}
	sample := strings.TrimSpace(body.SampleText)
	if sample == "" {
		sample = "雨夜的长安朱雀大街，青年秘探林默手持微光流转的青铜星盘走上廊桥（请拆解 2 个镜头）。"
	}

	execCtx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	started := time.Now()
	resp, usedModel, err := a.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, scriptstudio.BuildOptimizeRequestFromAgent(agent, sample))
	if err != nil {
		httpx.WriteError(w, r, normalizeAppError(err))
		return
	}
	latency := time.Since(started).Milliseconds()
	_ = a.recordAudit(r, "admin", fmt.Sprintf("%d", admin.AdminID), "text_agents.test", "text_agent", agent.Code, map[string]any{"model_id": usedModel.ID, "latency_ms": latency})
	httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
		"status":        "ok",
		"agent_code":    agent.Code,
		"model_id":      usedModel.ID,
		"model_code":    usedModel.ModelCode,
		"display_name":  usedModel.DisplayName,
		"latency_ms":    latency,
		"input_tokens":  resp.InputTokens,
		"output_tokens": resp.OutputTokens,
		"output_text":   resp.Text,
	})
}

func (a *API) HandleAgentScriptGenerate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, r)
		return
	}
	if _, appErr := a.requireUser(r); appErr != nil {
		httpx.WriteError(w, r, appErr)
		return
	}
	var body scriptstudio.GenerateScriptRequest
	if !decodeJSONBody(w, r, &body) {
		return
	}
	result, err := a.scriptStudioService().GenerateScript(r.Context(), body)
	if err != nil {
		httpx.WriteError(w, r, normalizeAppError(err))
		return
	}
	httpx.WriteSuccess(w, r, http.StatusOK, result)
}

func (a *API) HandleAgentScriptExtractAssets(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, r)
		return
	}
	if _, appErr := a.requireUser(r); appErr != nil {
		httpx.WriteError(w, r, appErr)
		return
	}
	var body scriptstudio.ExtractAssetsRequest
	if !decodeJSONBody(w, r, &body) {
		return
	}
	result, err := a.scriptStudioService().ExtractAssets(r.Context(), body)
	if err != nil {
		httpx.WriteError(w, r, normalizeAppError(err))
		return
	}
	httpx.WriteSuccess(w, r, http.StatusOK, result)
}

func (a *API) HandleAgentScriptSynthesizePrompts(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, r)
		return
	}
	if _, appErr := a.requireUser(r); appErr != nil {
		httpx.WriteError(w, r, appErr)
		return
	}
	var body scriptstudio.SynthesizePromptsRequest
	if !decodeJSONBody(w, r, &body) {
		return
	}
	result, err := a.scriptStudioService().SynthesizePrompts(r.Context(), body)
	if err != nil {
		httpx.WriteError(w, r, normalizeAppError(err))
		return
	}
	httpx.WriteSuccess(w, r, http.StatusOK, result)
}
