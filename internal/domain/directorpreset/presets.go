package directorpreset

import (
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

const (
	TabKey      = "director_presets"
	ItemsKey    = "items"
	GlobalScope = "global"
)

type Category string

const (
	CategoryStyle       Category = "style"
	CategoryPalette     Category = "palette"
	CategoryComposition Category = "composition"
)

var hexColorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
var idSlugRe = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$`)

type Preset struct {
	ID             string   `json:"id"`
	Category       Category `json:"category"`
	Name           string   `json:"name"`
	Badge          string   `json:"badge,omitempty"`
	Description    string   `json:"description,omitempty"`
	PromptFragment string   `json:"prompt_fragment"`
	SampleImageURL string   `json:"sample_image_url"`
	Swatches       []string `json:"swatches,omitempty"`
	SortOrder      int      `json:"sort_order"`
	Enabled        bool     `json:"enabled"`
}

func DefaultPresets() []Preset {
	return []Preset{
		// ==================== 1. 风格库 (Styles) ====================
		{
			ID:             "cinema-real",
			Category:       CategoryStyle,
			Name:           "电影级写实",
			Badge:          "ARRI 65",
			Description:    "宽银幕电影胶片光比与真实皮肤材质细节",
			PromptFragment: "电影级真实摄影质感，ARRI Alexa 65 宽容度，自然戏剧化布光，细腻材质与真实景深纹理",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-cinema-real",
			SortOrder:      10,
			Enabled:        true,
		},
		{
			ID:             "studio-product",
			Category:       CategoryStyle,
			Name:           "高奢商业静物",
			Badge:          "哈苏微距",
			Description:    "通透折射焦散与柔光棚拍高奢质感",
			PromptFragment: "高奢商业静物棚拍，哈苏中画幅微距光学镜头，精准高光焦散与丝滑暗部过渡",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-studio-product",
			SortOrder:      20,
			Enabled:        true,
		},
		{
			ID:             "arch-minimal",
			Category:       CategoryStyle,
			Name:           "极简建筑美学",
			Badge:          "几何天光",
			Description:    "纯粹几何建筑体块与北欧峡湾自然漫射光",
			PromptFragment: "极简主义当代建筑摄影，纯粹几何空间线条，冷峻大气自然天光与雾气层次",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-arch-minimal",
			SortOrder:      30,
			Enabled:        true,
		},
		{
			ID:             "macro-crystal",
			Category:       CategoryStyle,
			Name:           "微距晶莹植物",
			Badge:          "光学折射",
			Description:    "半透明生物微距与星云般内部散射微光",
			PromptFragment: "超微距光学摄影，半透明晶莹材质次表面散射，细腻焦外光斑与通透光感",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-macro-crystal",
			SortOrder:      40,
			Enabled:        true,
		},
		{
			ID:             "anime-film",
			Category:       CategoryStyle,
			Name:           "剧场版动画",
			Badge:          "通透云层",
			Description:    "高精细手绘背景美术与清透丁达尔光斑",
			PromptFragment: "高精细剧场版动画电影美术风格，清透天空体积云层，温暖空气光斑与细腻光影",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-anime-film",
			SortOrder:      50,
			Enabled:        true,
		},
		{
			ID:             "cyber-scifi",
			Category:       CategoryStyle,
			Name:           "未来赛博科幻",
			Badge:          "霓虹雨夜",
			Description:    "潮湿镜面街道反射与高对比科幻体积雾",
			PromptFragment: "未来主义赛博科幻概念视觉，潮湿反光材质表面，高对比霓虹体积雾与精密机械细节",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-cyber-scifi",
			SortOrder:      60,
			Enabled:        true,
		},
		{
			ID:             "kodak-film",
			Category:       CategoryStyle,
			Name:           "复古 35mm 胶片",
			Badge:          "Portra 400",
			Description:    "柔和银盐颗粒、温润肤色与胶片暗角",
			PromptFragment: "Kodak Portra 400 35mm 复古电影胶片摄影，柔和自然银盐颗粒，温润怀旧情绪光晕",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-kodak-film",
			SortOrder:      70,
			Enabled:        true,
		},
		{
			ID:             "3d-octane",
			Category:       CategoryStyle,
			Name:           "3D 潮玩渲染",
			Badge:          "Octane",
			Description:    "磨砂黏土/亚克力材质与全局光照柔光箱",
			PromptFragment: "Octane Render 3D 渲染艺术质感，精致磨砂与半透明次表面散射材质，全局光照柔光箱布光",
			SampleImageURL: "/api/public/v1/director-presets/samples/style-3d-octane",
			SortOrder:      80,
			Enabled:        true,
		},

		// ==================== 2. 配色库 (Palettes) ====================
		{
			ID:             "obsidian-amber",
			Category:       CategoryPalette,
			Name:           "黑曜流金",
			Badge:          "暗调暖金",
			Description:    "深邃黑曜石暗部衬托琥珀金高光",
			PromptFragment: "黑曜石深邃暗调配暖金琥珀高光电影配色，明暗对比深沉华丽",
			SampleImageURL: "/api/public/v1/director-presets/samples/palette-obsidian-amber",
			Swatches:       []string{"#0c0e14", "#26201a", "#92400e", "#f59e0b", "#fef3c7"},
			SortOrder:      10,
			Enabled:        true,
		},
		{
			ID:             "glacier-cyan",
			Category:       CategoryPalette,
			Name:           "冰川冷青",
			Badge:          "冷冽清透",
			Description:    "北欧冰川深蓝至澄澈天青渐变",
			PromptFragment: "冷冽冰川青蓝电影色调与澄澈高光配色，空气感清透纯净",
			SampleImageURL: "/api/public/v1/director-presets/samples/palette-glacier-cyan",
			Swatches:       []string{"#081420", "#0e3a53", "#0284c7", "#38bdf8", "#e0f2fe"},
			SortOrder:      20,
			Enabled:        true,
		},
		{
			ID:             "teal-orange",
			Category:       CategoryPalette,
			Name:           "好莱坞青橙",
			Badge:          "冷暖互补",
			Description:    "经典银幕冷青阴影与暖橙主体对比",
			PromptFragment: "经典好莱坞电影青橙冷暖互补对比色调，视觉层次鲜明立体",
			SampleImageURL: "/api/public/v1/director-presets/samples/palette-teal-orange",
			Swatches:       []string{"#0f2933", "#155e75", "#ea580c", "#fb923c", "#ffedd5"},
			SortOrder:      30,
			Enabled:        true,
		},
		{
			ID:             "morandi-mist",
			Category:       CategoryPalette,
			Name:           "莫兰迪柔雾",
			Badge:          "低饱和雅致",
			Description:    "高级暖灰与燕麦米白柔和过渡",
			PromptFragment: "高级低饱和莫兰迪柔雾灰调雅致配色，柔和舒缓极具艺术呼吸感",
			SampleImageURL: "/api/public/v1/director-presets/samples/palette-morandi-mist",
			Swatches:       []string{"#4b5563", "#8b8579", "#b8a99a", "#d6ccc2", "#f5ebe0"},
			SortOrder:      40,
			Enabled:        true,
		},
		{
			ID:             "neon-cyber",
			Category:       CategoryPalette,
			Name:           "赛博幻紫",
			Badge:          "双色霓虹",
			Description:    "高饱和洋红与电光青双色光污染",
			PromptFragment: "高饱和霓虹洋红与电光青赛博双色光效配色，暗夜反光炫目迷幻",
			SampleImageURL: "/api/public/v1/director-presets/samples/palette-neon-cyber",
			Swatches:       []string{"#120826", "#4c1d95", "#c026d3", "#22d3ee", "#f0abfc"},
			SortOrder:      50,
			Enabled:        true,
		},
		{
			ID:             "emerald-forest",
			Category:       CategoryPalette,
			Name:           "秘境苍翠",
			Badge:          "自然生机",
			Description:    "深林墨绿与晨曦金绿通透光感",
			PromptFragment: "幽深秘境苍翠森林绿与晨曦暖金透射光配色，生机盎然富有纵深",
			SampleImageURL: "/api/public/v1/director-presets/samples/palette-emerald-forest",
			Swatches:       []string{"#071a12", "#064e3b", "#059669", "#34d399", "#d1fae5"},
			SortOrder:      60,
			Enabled:        true,
		},

		// ==================== 3. 构图库 (Compositions) ====================
		{
			ID:             "rule-thirds",
			Category:       CategoryComposition,
			Name:           "三分法构图",
			Badge:          "黄金交点",
			Description:    "主体置于九宫格黄金交点，留白自然舒展",
			PromptFragment: "严谨三分法黄金交点构图，主次关系均衡，画面留白富有叙事呼吸感",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-rule-thirds",
			SortOrder:      10,
			Enabled:        true,
		},
		{
			ID:             "center-sym",
			Category:       CategoryComposition,
			Name:           "中心对称构图",
			Badge:          "极致几何",
			Description:    "中轴线严谨镜像对称，极具仪式感",
			PromptFragment: "韦斯·安德森式极致中心对称几何构图，中轴线视觉聚焦稳重庄严",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-center-sym",
			SortOrder:      20,
			Enabled:        true,
		},
		{
			ID:             "golden-spiral",
			Category:       CategoryComposition,
			Name:           "黄金螺旋引导",
			Badge:          "斐波那契",
			Description:    "曲线动势自然引导视线汇聚至视觉核心",
			PromptFragment: "斐波那契黄金螺旋视觉引导线构图，韵律流畅自然汇聚视觉焦点",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-golden-spiral",
			SortOrder:      30,
			Enabled:        true,
		},
		{
			ID:             "low-angle",
			Category:       CategoryComposition,
			Name:           "低机位仰拍",
			Badge:          "史诗张力",
			Description:    "贴地广角仰视镜头，强化主体宏伟气势",
			PromptFragment: "极具张力与史诗感的低机位广角仰拍镜头构图，凸显主体气场与纵深",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-low-angle",
			SortOrder:      40,
			Enabled:        true,
		},
		{
			ID:             "macro-dof",
			Category:       CategoryComposition,
			Name:           "特写浅景深",
			Badge:          "85mm f/1.2",
			Description:    "前景后景奶油般虚化，极致突出主体质感",
			PromptFragment: "85mm 大光圈近景特写构图，奶油焦外浅景深虚化，主体锐利突出",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-macro-dof",
			SortOrder:      50,
			Enabled:        true,
		},
		{
			ID:             "frame-in-frame",
			Category:       CategoryComposition,
			Name:           "前景框架景深",
			Badge:          "多层空间",
			Description:    "利用前景轮廓形成框景，营造三层空间纵深",
			PromptFragment: "前景虚化遮挡框架式构图，前景中景远景三层空间纵深丰富立体",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-frame-in-frame",
			SortOrder:      60,
			Enabled:        true,
		},
		{
			ID:             "diagonal",
			Category:       CategoryComposition,
			Name:           "对角线动势",
			Badge:          "速度张力",
			Description:    "沿对角线贯穿画面，强化运动感与戏剧冲突",
			PromptFragment: "充满动感张力的对角线延伸构图，画面动势鲜明富有冲击力",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-diagonal",
			SortOrder:      70,
			Enabled:        true,
		},
		{
			ID:             "aerial-wide",
			Category:       CategoryComposition,
			Name:           "高空鸟瞰全景",
			Badge:          "上帝视角",
			Description:    "航拍大远景俯瞰全貌，展现宏大空间格局",
			PromptFragment: "上帝视角高空航拍鸟瞰大远景全景构图，展现壮阔空间地貌与全局尺度",
			SampleImageURL: "/api/public/v1/director-presets/samples/comp-aerial-wide",
			SortOrder:      80,
			Enabled:        true,
		},
	}
}

func ValidateAndNormalize(items []Preset) ([]Preset, error) {
	if len(items) == 0 {
		return nil, fmt.Errorf("至少需要保留 1 项视觉预设")
	}
	if len(items) > 200 {
		return nil, fmt.Errorf("视觉预设总数不能超过 200 项")
	}
	seen := make(map[string]struct{}, len(items))
	out := make([]Preset, 0, len(items))
	for i, raw := range items {
		item := Preset{
			ID:             strings.TrimSpace(raw.ID),
			Category:       Category(strings.ToLower(strings.TrimSpace(string(raw.Category)))),
			Name:           strings.TrimSpace(raw.Name),
			Badge:          strings.TrimSpace(raw.Badge),
			Description:    strings.TrimSpace(raw.Description),
			PromptFragment: strings.TrimSpace(raw.PromptFragment),
			SampleImageURL: strings.TrimSpace(raw.SampleImageURL),
			SortOrder:      raw.SortOrder,
			Enabled:        raw.Enabled,
		}
		if !idSlugRe.MatchString(item.ID) {
			return nil, fmt.Errorf("第 %d 项预设 ID %q 格式无效（仅允许字母、数字、下划线或连字符）", i+1, item.ID)
		}
		if _, dup := seen[item.ID]; dup {
			return nil, fmt.Errorf("预设 ID %q 重复", item.ID)
		}
		seen[item.ID] = struct{}{}

		switch item.Category {
		case CategoryStyle, CategoryPalette, CategoryComposition:
		default:
			return nil, fmt.Errorf("预设 %q 的分类 %q 无效", item.ID, item.Category)
		}
		if item.Name == "" || len([]rune(item.Name)) > 40 {
			return nil, fmt.Errorf("预设 %q 的名称不能为空且不超过 40 字", item.ID)
		}
		if item.PromptFragment == "" || len([]rune(item.PromptFragment)) > 500 {
			return nil, fmt.Errorf("预设 %q 的拼接提示词不能为空且不超过 500 字", item.Name)
		}
		if len(item.SampleImageURL) > 260_000 {
			return nil, fmt.Errorf("预设 %q 的示例样图体积过大", item.Name)
		}
		if item.SampleImageURL == "" {
			item.SampleImageURL = "/api/public/v1/director-presets/samples/style-cinema-real"
		}
		if len(raw.Swatches) > 0 {
			if len(raw.Swatches) > 8 {
				return nil, fmt.Errorf("预设 %q 的色卡数量不能超过 8 个", item.Name)
			}
			swatches := make([]string, 0, len(raw.Swatches))
			for _, sw := range raw.Swatches {
				trimmed := strings.TrimSpace(sw)
				if !hexColorRe.MatchString(trimmed) {
					return nil, fmt.Errorf("预设 %q 的色值 %q 必须是 #RRGGBB 十六进制颜色", item.Name, sw)
				}
				swatches = append(swatches, strings.ToLower(trimmed))
			}
			item.Swatches = swatches
		}
		if item.SortOrder == 0 {
			item.SortOrder = (i + 1) * 10
		}
		out = append(out, item)
	}
	SortPresets(out)
	return out, nil
}

func SortPresets(items []Preset) {
	catRank := func(c Category) int {
		switch c {
		case CategoryStyle:
			return 1
		case CategoryPalette:
			return 2
		case CategoryComposition:
			return 3
		default:
			return 9
		}
	}
	sort.SliceStable(items, func(i, j int) bool {
		ri, rj := catRank(items[i].Category), catRank(items[j].Category)
		if ri != rj {
			return ri < rj
		}
		if items[i].SortOrder != items[j].SortOrder {
			return items[i].SortOrder < items[j].SortOrder
		}
		return items[i].ID < items[j].ID
	})
}

func DecodeFromConfigValue(configValue map[string]any) []Preset {
	if len(configValue) == 0 {
		return DefaultPresets()
	}
	rawValue, ok := configValue["value"]
	if !ok || rawValue == nil {
		return DefaultPresets()
	}
	encoded, err := json.Marshal(rawValue)
	if err != nil {
		return DefaultPresets()
	}
	var parsed []Preset
	if err := json.Unmarshal(encoded, &parsed); err != nil || len(parsed) == 0 {
		return DefaultPresets()
	}
	SortPresets(parsed)
	return parsed
}

func EncodeToConfigValue(items []Preset) map[string]any {
	raw, _ := json.Marshal(items)
	var generic []any
	_ = json.Unmarshal(raw, &generic)
	return map[string]any{"value": generic}
}

func FilterEnabled(items []Preset) []Preset {
	out := make([]Preset, 0, len(items))
	for _, item := range items {
		if item.Enabled {
			out = append(out, item)
		}
	}
	SortPresets(out)
	return out
}

// AssemblePrompt appends enabled style, palette, and composition prompt fragments onto userPrompt
// at submission time without modifying or requiring those fragments inside userPrompt itself.
func AssemblePrompt(userPrompt, styleID, paletteID, compID string, library []Preset) string {
	base := strings.TrimSpace(userPrompt)
	if base == "" {
		return ""
	}
	if len(library) == 0 {
		library = DefaultPresets()
	}
	byID := make(map[string]Preset, len(library))
	for _, p := range library {
		if p.Enabled {
			byID[p.ID] = p
		}
	}
	parts := []string{strings.TrimRight(base, "，,。;； ")}
	appendIfMatch := func(id string, expectedCat Category) {
		trimmed := strings.TrimSpace(id)
		if trimmed == "" {
			return
		}
		p, ok := byID[trimmed]
		if !ok || p.Category != expectedCat {
			return
		}
		frag := strings.TrimSpace(p.PromptFragment)
		if frag != "" && !strings.Contains(base, frag) {
			parts = append(parts, frag)
		}
	}
	appendIfMatch(styleID, CategoryStyle)
	appendIfMatch(paletteID, CategoryPalette)
	appendIfMatch(compID, CategoryComposition)
	return strings.Join(parts, "，")
}
