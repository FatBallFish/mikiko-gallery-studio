package scriptstudio

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/fatballfish/pic-gallery/internal/domain/textagent"
	domaintextmodel "github.com/fatballfish/pic-gallery/internal/domain/textmodel"
	textprovider "github.com/fatballfish/pic-gallery/internal/provider/text"
	"github.com/fatballfish/pic-gallery/pkg/errs"
)

type TextModelExecutor interface {
	ExecutePrompt(ctx context.Context, primaryModelID, fallbackModelID int64, req textprovider.OptimizeRequest) (textprovider.OptimizeResponse, domaintextmodel.Model, error)
}

type AgentConfigReader interface {
	GetTextAgents(ctx context.Context) ([]textagent.AgentConfig, int64, error)
}

type Service struct {
	textModels TextModelExecutor
	agents     AgentConfigReader
}

func NewService(textModels TextModelExecutor, agents AgentConfigReader) *Service {
	return &Service{textModels: textModels, agents: agents}
}

type PublicAgentInfo struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	Category    string `json:"category"`
	Description string `json:"description,omitempty"`
	Builtin     bool   `json:"builtin"`
}

type PublicTextAgentsResult struct {
	Version         int64                            `json:"version"`
	Agents          []PublicAgentInfo                `json:"agents"`
	ScriptTemplates []textagent.ScriptPromptTemplate `json:"script_templates"`
	ShotSizes       []string                         `json:"shot_sizes"`
}

type GenerateScriptRequest struct {
	StoryText        string `json:"story_text"`
	ConnectedContext string `json:"connected_context"`
	TemplateID       string `json:"template_id"`
	TargetShotCount  int    `json:"target_shot_count"`
	AgentCode        string `json:"agent_code"`
}

type GenerateScriptResult struct {
	Title        string                      `json:"title"`
	Shots        []textagent.StoryboardShot  `json:"shots"`
	Assets       []textagent.StoryboardAsset `json:"assets"`
	ModelCode    string                      `json:"model_code"`
	LatencyMS    int64                       `json:"latency_ms"`
	InputTokens  int                         `json:"input_tokens"`
	OutputTokens int                         `json:"output_tokens"`
}

type ExtractAssetsRequest struct {
	Shots          []textagent.StoryboardShot  `json:"shots"`
	ExistingAssets []textagent.StoryboardAsset `json:"existing_assets"`
}

type ExtractAssetsResult struct {
	Assets []textagent.StoryboardAsset `json:"assets"`
}

type SynthesizePromptsRequest struct {
	Mode      string                      `json:"mode"` // "ai" | "template"
	Shots     []textagent.StoryboardShot  `json:"shots"`
	Assets    []textagent.StoryboardAsset `json:"assets"`
	StyleHint string                      `json:"style_hint"`
}

type SynthesizePromptsResult struct {
	Mode      string                            `json:"mode"`
	ModelCode string                            `json:"model_code,omitempty"`
	Shots     []textagent.SynthesizedShotResult `json:"shots"`
}

func (s *Service) LoadConfiguredAgents(ctx context.Context) ([]textagent.AgentConfig, int64) {
	if s != nil && s.agents != nil {
		items, version, err := s.agents.GetTextAgents(ctx)
		if err == nil && len(items) > 0 {
			return items, version
		}
	}
	return textagent.DefaultAgents(), 1
}

func BuildOptimizeRequestFromAgent(agent textagent.AgentConfig, userPrompt string) textprovider.OptimizeRequest {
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

func (s *Service) ListPublicAgents(ctx context.Context) PublicTextAgentsResult {
	agents, version := s.LoadConfiguredAgents(ctx)
	publicItems := make([]PublicAgentInfo, 0, len(agents))
	for _, ag := range agents {
		if !ag.Enabled {
			continue
		}
		publicItems = append(publicItems, PublicAgentInfo{
			Code:        ag.Code,
			Name:        ag.Name,
			Category:    ag.Category,
			Description: ag.Description,
			Builtin:     ag.Builtin,
		})
	}
	shotSizes := append([]string(nil), textagent.StandardShotSizes...)
	return PublicTextAgentsResult{
		Version:         version,
		Agents:          publicItems,
		ScriptTemplates: textagent.BuiltinScriptTemplates(),
		ShotSizes:       shotSizes,
	}
}

func truncateLogSnippet(s string, headMax, tailMax int) string {
	s = strings.TrimSpace(s)
	if len(s) <= headMax+tailMax+20 {
		return s
	}
	return s[:headMax] + " ...[truncated]... " + s[len(s)-tailMax:]
}

func (s *Service) GenerateScript(ctx context.Context, req GenerateScriptRequest) (GenerateScriptResult, error) {
	if s == nil || s.textModels == nil {
		return GenerateScriptResult{}, errs.New(503, errs.CodeUpstreamUnavailable, "text model service is unavailable")
	}
	if strings.TrimSpace(req.StoryText) == "" && strings.TrimSpace(req.ConnectedContext) == "" {
		return GenerateScriptResult{}, errs.BadRequest("请输入故事大纲或先连入画布文本便签")
	}
	agentCode := strings.TrimSpace(req.AgentCode)
	if agentCode == "" {
		agentCode = textagent.CodeScriptStoryboard
	}
	agents, _ := s.LoadConfiguredAgents(ctx)
	agent := textagent.FindAgent(agents, agentCode)

	targetShots := textagent.NormalizeTargetShotCount(req.TargetShotCount)
	userPrompt := textagent.BuildStoryboardUserPrompt(req.StoryText, req.ConnectedContext, req.TemplateID, targetShots)
	optReq := BuildOptimizeRequestFromAgent(agent, userPrompt)
	optReq.MaxOutputTokens = textagent.RecommendedStoryboardMaxTokens(agent.MaxOutputTokens, targetShots)

	execCtx, cancel := context.WithTimeout(ctx, 180*time.Second)
	defer cancel()
	started := time.Now()
	resp, usedModel, err := s.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, optReq)
	if err != nil {
		return GenerateScriptResult{}, err
	}

	parsed, parseErr := textagent.ParseStoryboardResponseWithMeta(resp.Text)
	minExpectedShots := max(2, targetShots*4/5)
	severelyTruncated := parseErr == nil &&
		(resp.FinishReason == "length" || parsed.SalvagedTruncated) &&
		len(parsed.Shots) < minExpectedShots

	if parseErr != nil || severelyTruncated {
		slog.WarnContext(ctx, "storyboard script generation attempt 1 needs retry",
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
			if retryResp, retryModel, retryExecErr := s.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, retryReq); retryExecErr == nil {
				if retryParsed, retryParseErr := textagent.ParseStoryboardResponseWithMeta(retryResp.Text); retryParseErr == nil && len(retryParsed.Shots) >= len(parsed.Shots) {
					parsed = retryParsed
					parseErr = nil
					usedModel = retryModel
					resp.InputTokens += retryResp.InputTokens
					resp.OutputTokens += retryResp.OutputTokens
				} else {
					slog.WarnContext(ctx, "storyboard script generation retry parse failed",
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
		return GenerateScriptResult{}, errs.New(502, "SCRIPT_PARSE_FAILED", "AI 返回的分镜结构无法解析，请稍后重试")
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
	if assets == nil {
		assets = make([]textagent.StoryboardAsset, 0)
	}
	return GenerateScriptResult{
		Title:        title,
		Shots:        shots,
		Assets:       assets,
		ModelCode:    usedModel.ModelCode,
		LatencyMS:    time.Since(started).Milliseconds(),
		InputTokens:  resp.InputTokens,
		OutputTokens: resp.OutputTokens,
	}, nil
}

func (s *Service) ExtractAssets(ctx context.Context, req ExtractAssetsRequest) (ExtractAssetsResult, error) {
	if len(req.Shots) == 0 {
		return ExtractAssetsResult{}, errs.BadRequest("请先添加至少一个分镜镜头")
	}

	existingByName := make(map[string]textagent.StoryboardAsset)
	for _, ex := range req.ExistingAssets {
		name := strings.TrimPrefix(strings.TrimSpace(ex.Name), "@")
		if name != "" {
			existingByName[name] = ex
		}
	}

	var allTexts []string
	for _, sh := range req.Shots {
		allTexts = append(allTexts, sh.VisualDescription, sh.DialogueVoiceover)
	}
	tags := textagent.ExtractMentionedTags(allTexts...)

	if s != nil && s.textModels != nil {
		agents, _ := s.LoadConfiguredAgents(ctx)
		agent := textagent.FindAgent(agents, textagent.CodeScriptAssetExtractor)
		shotsRaw, _ := json.Marshal(req.Shots)
		prompt := fmt.Sprintf("分镜列表 JSON：%s\n已识别 @标签：%s\n请输出所有核心角色、场景、道具的完整视觉设定单行紧凑 JSON。", string(shotsRaw), strings.Join(tags, ", "))
		optReq := BuildOptimizeRequestFromAgent(agent, prompt)
		if optReq.MaxOutputTokens < 8192 {
			optReq.MaxOutputTokens = 8192
		}
		execCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
		defer cancel()
		if resp, _, err := s.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, optReq); err == nil {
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
				for _, ex := range req.ExistingAssets {
					cleanName := strings.TrimPrefix(strings.TrimSpace(ex.Name), "@")
					if _, ok := seen[cleanName]; !ok && cleanName != "" {
						merged = append(merged, ex)
					}
				}
				return ExtractAssetsResult{Assets: merged}, nil
			}
		}
	}

	fallback := append([]textagent.StoryboardAsset(nil), req.ExistingAssets...)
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
	if fallback == nil {
		fallback = make([]textagent.StoryboardAsset, 0)
	}
	return ExtractAssetsResult{Assets: fallback}, nil
}

func (s *Service) SynthesizePrompts(ctx context.Context, req SynthesizePromptsRequest) (SynthesizePromptsResult, error) {
	if len(req.Shots) == 0 {
		return SynthesizePromptsResult{}, errs.BadRequest("分镜列表不能为空")
	}

	deterministic := textagent.BuildDeterministicCompositePrompts(req.Shots, req.Assets, req.StyleHint)
	mode := strings.ToLower(strings.TrimSpace(req.Mode))
	if mode != "ai" || s == nil || s.textModels == nil {
		return SynthesizePromptsResult{
			Mode:  "template",
			Shots: deterministic,
		}, nil
	}

	agents, _ := s.LoadConfiguredAgents(ctx)
	agent := textagent.FindAgent(agents, textagent.CodeShotPromptSynthesizer)
	compactShots := make([]map[string]any, 0, len(req.Shots))
	for i, sh := range req.Shots {
		var bindings []textagent.ShotAssetBinding
		if i < len(deterministic) {
			bindings = deterministic[i].ReferenceBindings
		}
		compactShots = append(compactShots, map[string]any{
			"shot_id":            sh.ID,
			"shot_number":        sh.ShotNumber,
			"duration_sec":       sh.DurationSec,
			"shot_size":          sh.ShotSize,
			"camera_movement":    sh.CameraMovement,
			"visual_description": sh.VisualDescription,
			"lighting_mood":      sh.LightingMood,
			"sound_effects":      sh.SoundEffects,
			"dialogue_voiceover": sh.DialogueVoiceover,
			"reference_bindings": bindings,
		})
	}
	inputPayload, _ := json.Marshal(map[string]any{
		"style_hint": req.StyleHint,
		"assets":     req.Assets,
		"shots":      compactShots,
	})
	optReq := BuildOptimizeRequestFromAgent(agent, string(inputPayload))
	optReq.MaxOutputTokens = textagent.RecommendedSynthesizeMaxTokens(agent.MaxOutputTokens, len(req.Shots))
	execCtx, cancel := context.WithTimeout(ctx, 180*time.Second)
	defer cancel()
	resp, usedModel, err := s.textModels.ExecutePrompt(execCtx, agent.PrimaryModelID, agent.FallbackModelID, optReq)
	if err != nil {
		return SynthesizePromptsResult{
			Mode:  "template_fallback",
			Shots: deterministic,
		}, nil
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
		for _, sh := range aiParsed.Shots {
			idx, ok := byID[sh.ShotID]
			if !ok {
				idx, ok = byNum[sh.ShotNumber]
			}
			if !ok {
				continue
			}
			if strings.TrimSpace(sh.FinalPrompt) != "" {
				deterministic[idx].FinalPrompt = strings.TrimSpace(sh.FinalPrompt)
			}
			if strings.TrimSpace(sh.VideoMotionPrompt) != "" {
				deterministic[idx].VideoMotionPrompt = strings.TrimSpace(sh.VideoMotionPrompt)
			}
		}
	}

	return SynthesizePromptsResult{
		Mode:      "ai",
		ModelCode: usedModel.ModelCode,
		Shots:     deterministic,
	}, nil
}
