package textagent_test

import (
	"strings"
	"testing"

	"github.com/fatballfish/pic-gallery/internal/domain/textagent"
)

func TestParseStoryboardAndDeterministicCompositeSynthesis(t *testing.T) {
	raw := "```json\n" + `{
		"title": "长安星轨",
		"shots": [
			{
				"shot_number": 1,
				"duration_sec": 5,
				"shot_size": "全景",
				"visual_description": "@林默 踏入 @朱雀夜街，手中 @青铜星盘 泛起蓝光",
				"lighting_mood": "冷暖对比夜雨电影光",
				"dialogue_voiceover": "@林默：时辰到了。",
				"sound_effects": "雨滴与低沉钟声",
				"camera_movement": "推镜"
			}
		],
		"assets": [
			{"name": "林默", "category": "character", "description": "玄衣青年剑客"},
			{"name": "朱雀夜街", "category": "scene", "description": "盛唐雨夜长街"}
		]
	}` + "\n```"

	title, shots, assets, err := textagent.ParseStoryboardResponse(raw)
	if err != nil {
		t.Fatalf("ParseStoryboardResponse: %v", err)
	}
	if title != "长安星轨" || len(shots) != 1 {
		t.Fatalf("unexpected title=%q shots=%d", title, len(shots))
	}
	// @青铜星盘 was mentioned in visual_description and must be auto-extracted into assets
	if len(assets) != 3 {
		t.Fatalf("expected 3 assets including auto-completed @青铜星盘, got %#v", assets)
	}

	assets[0].AssetID = "11111111-1111-1111-1111-111111111111"
	assets[0].CanvasNodeID = "node_char_1"
	synthesized := textagent.BuildDeterministicCompositePrompts(shots, assets, "电影级写实")
	if len(synthesized) != 1 {
		t.Fatalf("expected 1 synthesized shot, got %d", len(synthesized))
	}
	got := synthesized[0]
	if !strings.Contains(got.FinalPrompt, "角色「林默」严格锚定参考图 1") {
		t.Fatalf("expected anchored asset reference in final_prompt, got %q", got.FinalPrompt)
	}
	if !strings.Contains(got.VideoMotionPrompt, "运镜调度：推镜") {
		t.Fatalf("expected camera movement in video_motion_prompt, got %q", got.VideoMotionPrompt)
	}
	if len(got.ReferenceBindings) != 3 || got.ReferenceBindings[0].ReferenceIdx != 1 {
		t.Fatalf("unexpected reference bindings: %#v", got.ReferenceBindings)
	}
}

func TestBuildStoryboardUserPromptAndDynamicTokensSupport20PlusShots(t *testing.T) {
	prompt := textagent.BuildStoryboardUserPrompt("企业宣导片 20 镜原稿", "", "luxury-commercial", 20)
	if !strings.Contains(prompt, "20 个连续分镜头") {
		t.Fatalf("expected 20 shots preserved in prompt (not clamped to 16), got: %s", prompt)
	}
	budget := textagent.RecommendedStoryboardMaxTokens(4096, 20)
	if budget < 12000 {
		t.Fatalf("expected dynamic max_output_tokens >= 12000 for 20 shots even when legacy config is 4096, got %d", budget)
	}
}

func TestParseStoryboardResponseRepairsInnerQuotesFlexibleTypesAndTrailingCommas(t *testing.T) {
	raw := "以下是为您拆解的分镜 JSON：\n```json\n" + `{
  "title": "数智于都 · 一滴血浆的旅程",
  "shots": [
    {
      "shot_number": "S01",
      "duration_sec": "12s",
      "shot_size": "航拍远景",
      "visual_description": "清晨薄雾中的 @浆站大楼，主标题"数智于都 · 一滴血浆的旅程"浮现。",
      "lighting_mood": "清晨柔和侧光",
      "dialogue_voiceover": "旁白：于都博雅单采血浆有限公司。\n数智于都，一滴血浆的旅程。",
      "sound_effects": ["钢琴单音", "弦乐铺底"],
      "camera_movement": "缓慢前推",
    },
    {
      "shot_number": "S02",
      "duration": 22.4,
      "shot_size": "俯拍近景",
      "visual_description": "俯拍 @智能平板，界面上的"情景对话 / 话术演练 / 合规问答"三行条目依次亮起，终点落在"74.8 吨"。",
      "lighting_mood": "屏幕科技蓝光",
      "dialogue_voiceover": "",
      "sound_effects": "训练进度音效",
      "camera_movement": "固定镜头"
    },
  ],
  "assets": [
    {
      "name": "@浆站大楼",
      "category": "场景",
      "description": "现代化米白外墙与玻璃幕墙建筑，纯空镜无人物",
    },
  ],
}` + "\n```\n希望符合要求。"

	meta, err := textagent.ParseStoryboardResponseWithMeta(raw)
	if err != nil {
		t.Fatalf("ParseStoryboardResponseWithMeta failed on repairable LLM JSON: %v", err)
	}
	if meta.SalvagedTruncated {
		t.Fatalf("expected non-truncated repair, got SalvagedTruncated=true")
	}
	if len(meta.Shots) != 2 {
		t.Fatalf("expected 2 shots, got %d", len(meta.Shots))
	}
	if meta.Shots[0].DurationSec != 12 {
		t.Fatalf("expected duration 12 parsed from \"12s\", got %d", meta.Shots[0].DurationSec)
	}
	if meta.Shots[1].DurationSec != 22 {
		t.Fatalf("expected duration 22 preserved up to 45s (not clamped to 15), got %d", meta.Shots[1].DurationSec)
	}
	if !strings.Contains(meta.Shots[1].VisualDescription, "情景对话") {
		t.Fatalf("expected inner quoted text preserved, got %q", meta.Shots[1].VisualDescription)
	}
	if meta.Shots[0].SoundEffects != "钢琴单音、弦乐铺底" {
		t.Fatalf("expected array sound_effects joined cleanly, got %q", meta.Shots[0].SoundEffects)
	}
	// @智能平板 should be auto-extracted even though only @浆站大楼 was in assets
	if len(meta.Assets) != 2 {
		t.Fatalf("expected 2 assets (1 explicit + 1 auto-extracted), got %#v", meta.Assets)
	}
}

func TestParseStoryboardResponseSalvagesTruncatedTail(t *testing.T) {
	// Simulates max_tokens cutting off mid-way through asset #2 after completing all shots
	truncated := `{"title":"数智于都","shots":[{"shot_number":1,"duration_sec":5,"shot_size":"特写","visual_description":"一滴血浆落入 @血浆袋","lighting_mood":"侧光","dialogue_voiceover":"","sound_effects":"水滴声","camera_movement":"固定镜头"},{"shot_number":2,"duration_sec":14,"shot_size":"全景","visual_description":"@迎宾机器人 引导 @献浆员 步入大厅","lighting_mood":"明亮冷白","dialogue_voiceover":"旁白：接待效率提升百分之三十。","sound_effects":"脚步声","camera_movement":"跟随移动"}],"assets":[{"name":"血浆袋","category":"prop","description":"医用透明血浆采集袋微距特写"},{"name":"迎宾机器人","category":"prop","description":"白色智能服务机器人，屏幕亮起蓝光，半截被截断`

	meta, err := textagent.ParseStoryboardResponseWithMeta(truncated)
	if err != nil {
		t.Fatalf("expected truncated tail salvage to succeed, got error: %v", err)
	}
	if !meta.SalvagedTruncated {
		t.Fatalf("expected SalvagedTruncated=true")
	}
	if len(meta.Shots) != 2 {
		t.Fatalf("expected all 2 completed shots salvaged, got %d", len(meta.Shots))
	}
	// @血浆袋 was completed in assets, and @迎宾机器人 + @献浆员 must be auto-completed from shots!
	if len(meta.Assets) != 3 {
		t.Fatalf("expected 3 complete assets after auto-completing @迎宾机器人 and @献浆员, got %#v", meta.Assets)
	}
}

func TestBuildDeterministicCompositePromptsAvoidsSubstringAssetCollision(t *testing.T) {
	shots := []textagent.StoryboardShot{{
		ID:                "shot_9",
		ShotNumber:        9,
		DurationSec:       6,
		ShotSize:          "近景",
		CameraMovement:    "跟随移动",
		VisualDescription: "@献浆员 拇指轻点手机完成预约；走廊里管理者查看手机上的 @移动数据看板，图表实时跳动。",
	}}
	assets := []textagent.StoryboardAsset{
		{ID: "a1", Name: "献浆员", Category: "character", AssetID: "11111111-1111-1111-1111-111111111111", CanvasNodeID: "n1"},
		{ID: "a2", Name: "数据看板", Category: "prop", AssetID: "22222222-2222-2222-2222-222222222222", CanvasNodeID: "n2"},
		{ID: "a3", Name: "移动数据看板", Category: "prop", AssetID: "33333333-3333-3333-3333-333333333333", CanvasNodeID: "n3"},
	}

	got := textagent.BuildDeterministicCompositePrompts(shots, assets, "")
	if len(got) != 1 {
		t.Fatalf("expected 1 shot result, got %d", len(got))
	}
	if len(got[0].ReferenceBindings) != 2 {
		t.Fatalf("expected only @献浆员 and @移动数据看板 (2 bindings, no substring false-match on 数据看板), got %#v", got[0].ReferenceBindings)
	}
	if got[0].ReferenceBindings[0].TagName != "献浆员" || got[0].ReferenceBindings[1].TagName != "移动数据看板" {
		t.Fatalf("unexpected bindings order/tags: %#v", got[0].ReferenceBindings)
	}
}
