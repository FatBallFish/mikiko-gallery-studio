package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	domainadminauth "github.com/fatballfish/pic-gallery/internal/domain/adminauth"
	"github.com/fatballfish/pic-gallery/internal/domain/textagent"
	textprovider "github.com/fatballfish/pic-gallery/internal/provider/text"
	"github.com/fatballfish/pic-gallery/pkg/errs"
	"github.com/fatballfish/pic-gallery/pkg/httpx"
)

func (a *API) loadConfiguredTextAgents(ctx context.Context) ([]textagent.AgentConfig, int64) {
	if a != nil && a.admin != nil {
		items, version, err := a.admin.GetTextAgents(ctx)
		if err == nil && len(items) > 0 {
			return items, version
		}
	}
	return textagent.DefaultAgents(), 1
}

func buildOptimizeRequestFromAgent(agent textagent.AgentConfig, userPrompt string) textprovider.OptimizeRequest {
	temp := agent.Temperature
	useMaxTokens := agent.VendorCompatibility == "qwen" || agent.VendorCompatibility == "deepseek"
	return textprovider.OptimizeRequest{
		SystemPrompt:    agent.SystemPrompt,
		Prompt:          userPrompt,
		MaxOutputTokens: agent.MaxOutputTokens,
		Temperature:     &temp,
		ResponseFormat:  agent.ResponseFormat,
		UseMaxTokens:    useMaxTokens,
	}
}

func (a *API) HandlePublicTextAgents(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeMethodNotAllowed(w, r)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	agents, version := a.loadConfiguredTextAgents(r.Context())
	publicItems := make([]map[string]any, 0, len(agents))
	for _, ag := range agents {
		if !ag.Enabled {
			continue
		}
		publicItems = append(publicItems, map[string]any{
			"code":        ag.Code,
			"name":        ag.Name,
			"category":    ag.Category,
			"description": ag.Description,
			"builtin":     ag.Builtin,
		})
	}
	httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
		"version":          version,
		"agents":           publicItems,
		"script_templates": textagent.BuiltinScriptTemplates(),
		"shot_sizes":       textagent.StandardShotSizes,
	})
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
	resp, usedModel, err := a.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, buildOptimizeRequestFromAgent(agent, sample))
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

func truncateLogSnippet(s string, headMax, tailMax int) string {
	s = strings.TrimSpace(s)
	if len(s) <= headMax+tailMax+20 {
		return s
	}
	return s[:headMax] + " ...[truncated]... " + s[len(s)-tailMax:]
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
	if a.textModels == nil {
		httpx.WriteError(w, r, errs.New(http.StatusServiceUnavailable, errs.CodeUpstreamUnavailable, "text model service is unavailable"))
		return
	}
	var body struct {
		StoryText        string `json:"story_text"`
		ConnectedContext string `json:"connected_context"`
		TemplateID       string `json:"template_id"`
		TargetShotCount  int    `json:"target_shot_count"`
		AgentCode        string `json:"agent_code"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	if strings.TrimSpace(body.StoryText) == "" && strings.TrimSpace(body.ConnectedContext) == "" {
		httpx.WriteError(w, r, errs.BadRequest("请输入故事大纲或先连入画布文本便签"))
		return
	}
	agentCode := strings.TrimSpace(body.AgentCode)
	if agentCode == "" {
		agentCode = textagent.CodeScriptStoryboard
	}
	agents, _ := a.loadConfiguredTextAgents(r.Context())
	agent := textagent.FindAgent(agents, agentCode)

	targetShots := textagent.NormalizeTargetShotCount(body.TargetShotCount)
	userPrompt := textagent.BuildStoryboardUserPrompt(body.StoryText, body.ConnectedContext, body.TemplateID, targetShots)
	optReq := buildOptimizeRequestFromAgent(agent, userPrompt)
	optReq.MaxOutputTokens = textagent.RecommendedStoryboardMaxTokens(agent.MaxOutputTokens, targetShots)

	execCtx, cancel := context.WithTimeout(r.Context(), 180*time.Second)
	defer cancel()
	started := time.Now()
	resp, usedModel, err := a.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, optReq)
	if err != nil {
		httpx.WriteError(w, r, normalizeAppError(err))
		return
	}

	parsed, parseErr := textagent.ParseStoryboardResponseWithMeta(resp.Text)
	minExpectedShots := max(2, targetShots*4/5)
	severelyTruncated := parseErr == nil &&
		(resp.FinishReason == "length" || parsed.SalvagedTruncated) &&
		len(parsed.Shots) < minExpectedShots

	if parseErr != nil || severelyTruncated {
		slog.WarnContext(r.Context(), "storyboard script generation attempt 1 needs retry",
			"agent_code", agent.Code,
			"model_code", usedModel.ModelCode,
			"target_shots", targetShots,
			"parsed_shots", len(parsed.Shots),
			"salvaged", parsed.SalvagedTruncated,
			"finish_reason", resp.FinishReason,
			"input_tokens", resp.InputTokens,
			"output_tokens", resp.OutputTokens,
			"max_output_tokens", optReq.MaxOutputTokens,
			"parse_err", parseErr,
			"raw_snippet", truncateLogSnippet(resp.Text, 180, 240),
		)

		if deadline, ok := execCtx.Deadline(); !ok || time.Until(deadline) > 25*time.Second {
			retryTemp := 0.2
			retryReq := optReq
			retryReq.Temperature = &retryTemp
			if retryReq.MaxOutputTokens < 16384 {
				retryReq.MaxOutputTokens = 16384
			}
			retryReq.Prompt = userPrompt + fmt.Sprintf(
				"\n【重要重试修正】：上一次输出因篇幅过长或内嵌引号导致 JSON 被截断/解析中断。本次请严格输出完整 %d 个分镜头的单行紧凑 JSON（不要缩进换行），每个镜头 visual_description 控制在 95 字以内、asset description 控制在 85 字以内，所有字符串内部严禁出现英文双引号 \"（统一用「」），确保末尾完整闭合 ]}。\n",
				targetShots,
			)
			if retryResp, retryModel, retryExecErr := a.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, retryReq); retryExecErr == nil {
				if retryParsed, retryParseErr := textagent.ParseStoryboardResponseWithMeta(retryResp.Text); retryParseErr == nil && len(retryParsed.Shots) >= len(parsed.Shots) {
					parsed = retryParsed
					parseErr = nil
					usedModel = retryModel
					resp.InputTokens += retryResp.InputTokens
					resp.OutputTokens += retryResp.OutputTokens
				} else {
					slog.WarnContext(r.Context(), "storyboard script generation retry parse failed",
						"model_code", retryModel.ModelCode,
						"finish_reason", retryResp.FinishReason,
						"output_tokens", retryResp.OutputTokens,
						"retry_parse_err", retryParseErr,
						"raw_snippet", truncateLogSnippet(retryResp.Text, 180, 240),
					)
				}
			}
		}
	}

	if parseErr != nil || len(parsed.Shots) == 0 {
		httpx.WriteError(w, r, errs.New(http.StatusBadGateway, "SCRIPT_PARSE_FAILED", "AI 返回的分镜结构无法解析，请稍后重试"))
		return
	}

	title, shots, assets := parsed.Title, parsed.Shots, parsed.Assets
	initialSynthesized := textagent.BuildDeterministicCompositePrompts(shots, assets, "")
	for i := range shots {
		if strings.TrimSpace(shots[i].FinalPrompt) == "" && i < len(initialSynthesized) {
			shots[i].FinalPrompt = initialSynthesized[i].FinalPrompt
		}
		if strings.TrimSpace(shots[i].VideoMotionPrompt) == "" && i < len(initialSynthesized) {
			shots[i].VideoMotionPrompt = initialSynthesized[i].VideoMotionPrompt
		}
	}
	httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
		"title":         title,
		"shots":         shots,
		"assets":        assets,
		"model_code":    usedModel.ModelCode,
		"latency_ms":    time.Since(started).Milliseconds(),
		"input_tokens":  resp.InputTokens,
		"output_tokens": resp.OutputTokens,
	})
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
	var body struct {
		Shots          []textagent.StoryboardShot  `json:"shots"`
		ExistingAssets []textagent.StoryboardAsset `json:"existing_assets"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	if len(body.Shots) == 0 {
		httpx.WriteError(w, r, errs.BadRequest("请先添加至少一个分镜镜头"))
		return
	}

	existingByName := make(map[string]textagent.StoryboardAsset)
	for _, ex := range body.ExistingAssets {
		name := strings.TrimPrefix(strings.TrimSpace(ex.Name), "@")
		if name != "" {
			existingByName[name] = ex
		}
	}

	// Collect all @variables across shots
	var allTexts []string
	for _, s := range body.Shots {
		allTexts = append(allTexts, s.VisualDescription, s.DialogueVoiceover)
	}
	tags := textagent.ExtractMentionedTags(allTexts...)

	if a.textModels != nil {
		agents, _ := a.loadConfiguredTextAgents(r.Context())
		agent := textagent.FindAgent(agents, textagent.CodeScriptAssetExtractor)
		shotsRaw, _ := json.Marshal(body.Shots)
		prompt := fmt.Sprintf("分镜列表 JSON：%s\n已识别 @标签：%s\n请输出所有核心角色、场景、道具的完整视觉设定单行紧凑 JSON。", string(shotsRaw), strings.Join(tags, ", "))
		optReq := buildOptimizeRequestFromAgent(agent, prompt)
		if optReq.MaxOutputTokens < 8192 {
			optReq.MaxOutputTokens = 8192
		}
		execCtx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()
		if resp, _, err := a.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, optReq); err == nil {
			clean := textagent.ExtractJSONObject(resp.Text)
			var parsed struct {
				Assets []struct {
					Name        string `json:"name"`
					Category    string `json:"category"`
					Description string `json:"description"`
				} `json:"assets"`
			}
			if json.Unmarshal([]byte(clean), &parsed) == nil && len(parsed.Assets) > 0 {
				merged := make([]textagent.StoryboardAsset, 0, len(parsed.Assets))
				seen := make(map[string]struct{})
				for i, item := range parsed.Assets {
					name := strings.TrimPrefix(strings.TrimSpace(item.Name), "@")
					if name == "" {
						continue
					}
					if _, dup := seen[name]; dup {
						continue
					}
					seen[name] = struct{}{}
					cat := strings.ToLower(strings.TrimSpace(item.Category))
					if cat != "character" && cat != "scene" && cat != "prop" {
						cat = "character"
					}
					if prev, ok := existingByName[name]; ok {
						desc := strings.TrimSpace(prev.Description)
						if desc == "" {
							desc = strings.TrimSpace(item.Description)
						}
						merged = append(merged, textagent.StoryboardAsset{
							ID:           prev.ID,
							Name:         name,
							Category:     prev.Category,
							Description:  desc,
							AssetID:      prev.AssetID,
							CanvasNodeID: prev.CanvasNodeID,
						})
					} else {
						merged = append(merged, textagent.StoryboardAsset{
							ID:          fmt.Sprintf("asset_%d", i+1),
							Name:        name,
							Category:    cat,
							Description: strings.TrimSpace(item.Description),
						})
					}
				}
				// Retain any existing assets not returned by LLM
				for _, ex := range body.ExistingAssets {
					cleanName := strings.TrimPrefix(strings.TrimSpace(ex.Name), "@")
					if _, ok := seen[cleanName]; !ok && cleanName != "" {
						merged = append(merged, ex)
					}
				}
				httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{"assets": merged})
				return
			}
		}
	}

	// Deterministic local fallback if text model is unavailable
	fallback := append([]textagent.StoryboardAsset(nil), body.ExistingAssets...)
	for _, tag := range tags {
		if _, ok := existingByName[tag]; !ok {
			fallback = append(fallback, textagent.StoryboardAsset{
				ID:          fmt.Sprintf("asset_%d", len(fallback)+1),
				Name:        tag,
				Category:    "character",
				Description: tag + "，电影级高精度视觉概念设定图，造型特征清晰，光影质感细腻",
			})
		}
	}
	httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{"assets": fallback})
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
	var body struct {
		Mode      string                      `json:"mode"` // "ai" | "template"
		Shots     []textagent.StoryboardShot  `json:"shots"`
		Assets    []textagent.StoryboardAsset `json:"assets"`
		StyleHint string                      `json:"style_hint"`
	}
	if !decodeJSONBody(w, r, &body) {
		return
	}
	if len(body.Shots) == 0 {
		httpx.WriteError(w, r, errs.BadRequest("分镜列表不能为空"))
		return
	}

	deterministic := textagent.BuildDeterministicCompositePrompts(body.Shots, body.Assets, body.StyleHint)
	mode := strings.ToLower(strings.TrimSpace(body.Mode))
	if mode != "ai" || a.textModels == nil {
		httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
			"mode":  "template",
			"shots": deterministic,
		})
		return
	}

	agents, _ := a.loadConfiguredTextAgents(r.Context())
	agent := textagent.FindAgent(agents, textagent.CodeShotPromptSynthesizer)
	compactShots := make([]map[string]any, 0, len(body.Shots))
	for i, s := range body.Shots {
		var bindings []textagent.ShotAssetBinding
		if i < len(deterministic) {
			bindings = deterministic[i].ReferenceBindings
		}
		compactShots = append(compactShots, map[string]any{
			"shot_id":            s.ID,
			"shot_number":        s.ShotNumber,
			"duration_sec":       s.DurationSec,
			"shot_size":          s.ShotSize,
			"camera_movement":    s.CameraMovement,
			"visual_description": s.VisualDescription,
			"lighting_mood":      s.LightingMood,
			"sound_effects":      s.SoundEffects,
			"dialogue_voiceover": s.DialogueVoiceover,
			"reference_bindings": bindings,
		})
	}
	inputPayload, _ := json.Marshal(map[string]any{
		"style_hint": body.StyleHint,
		"assets":     body.Assets,
		"shots":      compactShots,
	})
	optReq := buildOptimizeRequestFromAgent(agent, string(inputPayload))
	optReq.MaxOutputTokens = textagent.RecommendedSynthesizeMaxTokens(agent.MaxOutputTokens, len(body.Shots))
	execCtx, cancel := context.WithTimeout(r.Context(), 180*time.Second)
	defer cancel()
	resp, usedModel, err := a.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, optReq)
	if err != nil {
		httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
			"mode":  "template_fallback",
			"shots": deterministic,
		})
		return
	}

	clean := textagent.ExtractJSONObject(resp.Text)
	var aiParsed struct {
		Shots []struct {
			ShotID            string `json:"shot_id"`
			ShotNumber        int    `json:"shot_number"`
			FinalPrompt       string `json:"final_prompt"`
			VideoMotionPrompt string `json:"video_motion_prompt"`
		} `json:"shots"`
	}
	if json.Unmarshal([]byte(clean), &aiParsed) == nil && len(aiParsed.Shots) > 0 {
		byID := make(map[string]int, len(deterministic))
		byNum := make(map[int]int, len(deterministic))
		for i, d := range deterministic {
			byID[d.ShotID] = i
			byNum[d.ShotNumber] = i
		}
		for _, s := range aiParsed.Shots {
			idx, ok := byID[s.ShotID]
			if !ok {
				idx, ok = byNum[s.ShotNumber]
			}
			if !ok {
				continue
			}
			if strings.TrimSpace(s.FinalPrompt) != "" {
				deterministic[idx].FinalPrompt = strings.TrimSpace(s.FinalPrompt)
			}
			if strings.TrimSpace(s.VideoMotionPrompt) != "" {
				deterministic[idx].VideoMotionPrompt = strings.TrimSpace(s.VideoMotionPrompt)
			}
		}
	}

	httpx.WriteSuccess(w, r, http.StatusOK, map[string]any{
		"mode":       "ai",
		"model_code": usedModel.ModelCode,
		"shots":      deterministic,
	})
}
