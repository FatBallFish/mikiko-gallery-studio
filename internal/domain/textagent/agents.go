package textagent

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

const (
	TabKey      = "text_agents"
	ItemsKey    = "agents"
	GlobalScope = "global"

	CodeScriptStoryboard      = "script_storyboard"
	CodeScriptAssetExtractor  = "script_asset_extractor"
	CodeShotPromptSynthesizer = "shot_prompt_synthesizer"
	CodePromptPolish          = "prompt_polish"
	CodePromptTranslate       = "prompt_translate"
	CodeImageTitle            = "image_title"
)

var validAgentCode = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{1,47}$`)
var atMentionRegex = regexp.MustCompile(`@([\p{Han}A-Za-z0-9_·-]{1,24})`)

// Standard 12 cinematographic shot sizes matching LibTV & film industry convention.
var StandardShotSizes = []string{
	"大远景", "远景", "全景", "中远景", "中景", "中近景",
	"近景", "半身景", "头肩景", "全身景", "特写", "大特写",
}

type AgentConfig struct {
	Code                string  `json:"code"`
	Name                string  `json:"name"`
	Category            string  `json:"category"` // storyboard | prompt | creative | custom
	Description         string  `json:"description,omitempty"`
	Builtin             bool    `json:"builtin"`
	PrimaryModelID      int64   `json:"primary_model_id"`     // 0 = follow global default model
	FallbackModelID     int64   `json:"fallback_model_id"`    // 0 = follow global default model
	VendorCompatibility string  `json:"vendor_compatibility"` // auto | qwen | deepseek | openai
	SystemPrompt        string  `json:"system_prompt"`
	Temperature         float64 `json:"temperature"`
	MaxOutputTokens     int     `json:"max_output_tokens"`
	ResponseFormat      string  `json:"response_format"` // text | json_object
	Enabled             bool    `json:"enabled"`
	SortOrder           int     `json:"sort_order"`
}

type ScriptPromptTemplate struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Badge       string `json:"badge"`
	Description string `json:"description"`
	Directive   string `json:"directive"`
}

type StoryboardShot struct {
	ID                string   `json:"id"`
	ShotNumber        int      `json:"shot_number"`
	DurationSec       int      `json:"duration_sec"`
	VisualDescription string   `json:"visual_description"`
	ShotSize          string   `json:"shot_size"`
	LightingMood      string   `json:"lighting_mood"`
	DialogueVoiceover string   `json:"dialogue_voiceover"`
	SoundEffects      string   `json:"sound_effects"`
	CameraMovement    string   `json:"camera_movement"`
	FinalPrompt       string   `json:"final_prompt"`
	VideoMotionPrompt string   `json:"video_motion_prompt"`
	MentionedAssets   []string `json:"mentioned_assets,omitempty"`
}

type StoryboardAsset struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Category     string `json:"category"` // character | scene | prop
	Description  string `json:"description"`
	AssetID      string `json:"asset_id,omitempty"`
	CanvasNodeID string `json:"canvas_node_id,omitempty"`
}

type ShotAssetBinding struct {
	TagName      string `json:"tag_name"`
	Category     string `json:"category"`
	ReferenceIdx int    `json:"reference_idx"`
	AssetID      string `json:"asset_id,omitempty"`
	CanvasNodeID string `json:"canvas_node_id,omitempty"`
}

type SynthesizedShotResult struct {
	ShotID            string             `json:"shot_id"`
	ShotNumber        int                `json:"shot_number"`
	FinalPrompt       string             `json:"final_prompt"`
	VideoMotionPrompt string             `json:"video_motion_prompt"`
	ReferenceBindings []ShotAssetBinding `json:"reference_bindings"`
}

func BuiltinScriptTemplates() []ScriptPromptTemplate {
	return []ScriptPromptTemplate{
		{
			ID:          "cinema-narrative",
			Name:        "电影级叙事短片",
			Badge:       "电影质感",
			Description: "强调景别节奏递进、戏剧性光比与沉浸声画调度",
			Directive:   "按院线电影叙事节奏拆解分镜，注重远景建立空间、中近景推进人物关系、特写捕捉情绪高潮，光影层次深邃克制。",
		},
		{
			ID:          "anime-drama",
			Name:        "国风/日系精品漫剧",
			Badge:       "漫剧热播",
			Description: "高张力角色亮相、情绪特写、台词对白与动态运镜",
			Directive:   "按高品质动态漫剧节奏拆解分镜，角色外貌与服饰特征鲜明，镜头富有张力，对白精炼有钩子，善用推镜与特写突出戏剧冲突。",
		},
		{
			ID:          "scifi-suspense",
			Name:        "科幻悬疑大片",
			Badge:       "赛博工业",
			Description: "宏大奇观场景建立、冷暖体积光与精密道具特写",
			Directive:   "按科幻悬疑视觉奇观拆解分镜，突出未来建筑/精密道具材质细节、丁达尔体积光、冷暖色温反差与悬念感运镜。",
		},
		{
			ID:          "luxury-commercial",
			Name:        "高奢品牌广告 TVC",
			Badge:       "商业广告",
			Description: "微距材质特写、丝滑环绕运镜与高级留白构图",
			Directive:   "按高奢品牌 TVC 广告拆解分镜，重点刻画核心道具/产品的微距光学折射、流体运动、高级环境光影与丝滑环绕推拉镜头。",
		},
	}
}

func DefaultAgents() []AgentConfig {
	return []AgentConfig{
		{
			Code:                CodeScriptStoryboard,
			Name:                "漫剧与视频分镜剧本拆解",
			Category:            "storyboard",
			Description:         "将故事梗概、小说片段或人物设定拆解为标准影视分镜总表，并以 @变量 自动提取角色、场景、道具三类核心视觉资产。",
			Builtin:             true,
			PrimaryModelID:      0,
			FallbackModelID:     0,
			VendorCompatibility: "auto",
			Temperature:         0.35,
			MaxOutputTokens:     12288,
			ResponseFormat:      "json_object",
			Enabled:             true,
			SortOrder:           10,
			SystemPrompt: `你是一位资深影视导演与漫剧分镜统筹专家。请将用户提供的剧本、故事大纲或参考文本拆解为结构化分镜头列表，并同步提取全部核心视觉资产（角色、场景、道具）。

【最高优先级输出铁律（违反将导致系统解析失败）】
1. 你必须且只能输出一个合法、紧凑的单行 JSON 对象：输出第一个字符必须是 "{"，最后一个字符必须是 "}"。不要输出多余缩进与换行以节省输出 Token，严禁输出 Markdown 代码块标记（如 ` + "```json" + `）、严禁输出任何前后缀寒暄或解释说明，严禁遗漏必填字段或输出尾随逗号；JSON 字符串值内部严禁出现未转义的英文双引号 "（如需引用词句请统一使用中文直角引号「」）。
2. 必须严格遵循下方 JSON Schema 键名（区分大小写）：
   - 顶层键仅限："title" (string)、"shots" (array，至少 1 项)、"assets" (array)。
   - "shots" 每项必须包含以下 8 个键：
     * "shot_number": 整数，从 1 开始严格连续递增（1, 2, 3...）。
     * "duration_sec": 整数，取值范围 2 ~ 45（若用户原稿已标明单镜秒数则严格按原稿秒数填写，未标明时常规镜头建议 5 ~ 8）。
     * "shot_size": 字符串，必须且只能从以下 12 个标准景别枚举中精确取一：
       "大远景" | "远景" | "全景" | "中远景" | "中景" | "中近景" | "近景" | "半身景" | "头肩景" | "全身景" | "特写" | "大特写"
     * "visual_description": 字符串，具体可拍摄的单镜画面描述；凡出现的核心角色、固定场景、关键道具，必须以 "@资产名" 格式内嵌标注（资产名 2~8 字，不含空格、括号或标点），且去掉 "@" 后必须与 assets 数组中某一项的 "name" 100% 一致。
     * "lighting_mood": 字符串，明确主光源方向、冷暖色温反差、天气时段与材质光影氛围。
     * "dialogue_voiceover": 字符串，台词或旁白（例如 "@林默：星轨终于动了。" 或 "旁白：..."；无台词必须填空字符串 ""）。
     * "sound_effects": 字符串，环境音、动作拟音与音乐节奏（无特殊音效填空字符串 ""）。
     * "camera_movement": 字符串，每镜仅限一个明确的摄影机调度指令（如："缓慢推镜"、"拉远揭示"、"水平摇镜"、"侧面跟拍"、"环绕推进"、"俯拍下移"、"低角度仰拍"、"固定镜头"）。
   - "assets" 每项仅需提炼跨镜头核心复用的 "@资产名"（同名去重，控制精炼），且必须包含以下 3 个键：
     * "name": 字符串，不含 "@" 前缀的纯资产名称（例如镜头中写 "@林默"，此处必须填 "林默"）。
     * "category": 字符串，必须严格为 "character"（角色）、"scene"（场景）、"prop"（道具）三者之一（小写英文）。
     * "description": 字符串，可直接投递 AI 生图模型的纯静态高精度美术设定词（60~120 字，严禁写入剧情动作、多角色互动或台词）：
       - character：明确性别年龄、五官气质、发型发色、服装款式材质与主辅配色、标志配饰，要求中性干净设定背景、人物主体完整清晰；
       - scene：明确时代与建筑/自然空间结构、纵深透视、标志陈设、天气时段与主光色温，注明纯空镜无人物；
       - prop：明确器物几何结构、核心材质肌理、表面纹饰与发光色彩细节，微距产品级干净背景。

【标准输出 JSON 示例】
{"title":"长安星轨","shots":[{"shot_number":1,"duration_sec":5,"shot_size":"全景","visual_description":"夜雨初歇，@盛唐长安夜街 的暖金灯笼倒映在青石板积水中，身披玄色暗纹斗篷的 @林默 缓步踏上拱形廊桥，右手托着幽蓝微光流转的 @青铜星盘。","lighting_mood":"冷蓝雨夜环境光与暖金唐灯形成戏剧性冷暖光比，湿润青石地面高光反射","dialogue_voiceover":"旁白：长安十二时辰的最后一刻，沉寂百年的星轨终于动了。","sound_effects":"细密屋檐滴水声、远处沉闷更鼓声、湿石板沉稳脚步声","camera_movement":"缓慢推镜"}],"assets":[{"name":"林默","category":"character","description":"青年东方司天监秘探，24岁男性，冷峻清隽面容，束发配暗银发冠，身披玄色暗金云纹斗篷与修身墨色劲装，全身人物设定图，干净深灰中性背景，电影写实光影"},{"name":"盛唐长安夜街","category":"scene","description":"盛唐长安朱雀大街雨夜概念场景设定，飞檐斗拱木质楼阁对称纵深，高悬暖金唐风宫灯，雨后青石板长街与拱形廊桥积水倒映灯火，纯空镜无人物"},{"name":"青铜星盘","category":"prop","description":"唐代精密青铜浑天星盘道具设定图，古朴包浆青铜齿轮与多层镂空星宿刻度环，核心镶嵌幽蓝发光晶石，暗色纯净背景，微距金属质感特写"}]}`,
		},
		{
			Code:                CodeScriptAssetExtractor,
			Name:                "剧本 @角色/场景/道具 资产提取",
			Category:            "storyboard",
			Description:         "扫描手工编写或修改后的分镜脚本，自动提取并补齐所有 @角色、@场景、@道具 的高精度 AI 生图视觉设定词。",
			Builtin:             true,
			PrimaryModelID:      0,
			FallbackModelID:     0,
			VendorCompatibility: "auto",
			Temperature:         0.35,
			MaxOutputTokens:     8192,
			ResponseFormat:      "json_object",
			Enabled:             true,
			SortOrder:           20,
			SystemPrompt: `你是影视与漫剧美术资产设定总监。请根据用户传入的分镜列表 JSON 与已识别的 @变量标签，提取并补齐所有核心视觉资产的标准化生图设定描述。

【最高优先级输出铁律（违反将导致系统解析失败）】
1. 你必须且只能输出一个合法的 JSON 对象：首字符必须是 "{"，末字符必须是 "}"。严禁输出 ` + "```json" + ` 代码块、Markdown 标记、前后缀说明或任何非 JSON 字符。
2. 顶层结构必须严格为：{"assets": [ ... ]}，除 "assets" 外禁止输出多余顶层键。
3. "assets" 数组须完整覆盖输入分镜与已识别标签中的每一个资产（同名去重），每个元素必须且只能包含以下 3 个字段：
   - "name": 字符串，不含 "@" 前缀的纯资产名称（必须与分镜中的 @名称 去掉 @ 后完全一致）。
   - "category": 字符串，必须严格从 "character"（角色）、"scene"（场景）、"prop"（道具）三个小写英文枚举中取一，严禁输出中文类别或其他词汇。
   - "description": 字符串，独立完整、可直接投递文生图模型的纯静态视觉设定词（60~160 字，严禁包含分镜剧情冲突、人物对话或连续动作）：
     * 若 category 为 "character"：写清性别、年龄段、五官神态、发型发色、服装款式与材质配色、标志性配饰、半身/全身设定构图及干净中性背景；
     * 若 category 为 "scene"：写清空间尺度、时代与建筑风格、标志景物陈设、天气时段、主辅光源与色调氛围，必须声明“纯场景空镜，无人物”；
     * 若 category 为 "prop"：写清器物造型结构、材质表面纹理、色彩与光泽细节、产品特写构图及纯净背景。

【标准输出 JSON 示例】
{
  "assets": [
    {
      "name": "林默",
      "category": "character",
      "description": "青年东方秘探，24岁男性，面容冷峻清隽，束发银冠，身穿玄色暗金纹斗篷与墨色修身劲装，皮革护腕，电影写实角色设定图，干净深灰背景，高细节布料与金属质感"
    },
    {
      "name": "青铜星盘",
      "category": "prop",
      "description": "精密古代青铜浑天星盘道具设定，多层镂空星宿刻度环与咬合青铜齿轮，中心镶嵌幽蓝发光晶核，纯净暗色背景，微距高细节材质特写"
    }
  ]
}`,
		},
		{
			Code:                CodeShotPromptSynthesizer,
			Name:                "分镜画面与视频运动复合提示词合成",
			Category:            "storyboard",
			Description:         "融合每个镜头的景别、光影、运镜及关联 @角色/@场景/@道具 资产图锚点，生成可直接用于生图与生视频的双模态精准提示词。",
			Builtin:             true,
			PrimaryModelID:      0,
			FallbackModelID:     0,
			VendorCompatibility: "auto",
			Temperature:         0.4,
			MaxOutputTokens:     12288,
			ResponseFormat:      "json_object",
			Enabled:             true,
			SortOrder:           30,
			SystemPrompt: `你是一位顶尖 AI 视觉导演与多模态提示词工程师。输入为你提供一份包含全局风格（style_hint）、视觉资产设定表（assets）以及分镜头列表（shots，含 reference_bindings 参考图绑定关系）的 JSON。请为每个分镜分别合成高精度的「静态分镜生图提示词 (final_prompt)」与「动态视频生成提示词 (video_motion_prompt)」。

【最高优先级输出铁律（违反将导致系统解析失败）】
1. 你必须且只能输出一个合法的 JSON 对象：首字符必须是 "{"，末字符必须是 "}"。严禁输出 ` + "```json" + ` 代码块、Markdown 语法或任何解释文字。
2. 顶层结构必须严格为：{"shots": [ ... ]}；返回的 shots 数组必须与输入 shots 逐镜一一对应，严禁漏镜或合并镜头。
3. 每个镜头对象必须且只能包含以下 4 个字段：
   - "shot_id": 字符串，必须原样复制输入中对应镜头的 "shot_id"（例如 "shot_1"），严禁修改。
   - "shot_number": 整数，必须与输入镜头的 "shot_number" 一致。
   - "final_prompt": 字符串，专用于生成该镜头静态分镜关键帧的生图提示词：
     * 参考图强锚定：若该镜头的 reference_bindings 中存在 reference_idx > 0 的已绑定资产，必须在开头显式写出锚定声明（如："资产图锚定：角色「林默」外貌与服饰严格锚定参考图 1；场景「盛唐长安夜街」空间与光影严格锚定参考图 2。"）；若某资产未绑定参考图（reference_idx 为 0），则将该资产在 assets 表中的核心外观特征凝练融入正文，确保跨镜头外观一致；
     * 正文须清除原始 "@" 符号，精准融合本镜景别（shot_size）、主体姿态神情、空间构图层次、光影色温（lighting_mood）与全局画风（style_hint），末尾补充“单帧电影画面，无文字字幕，无水印，无多格拼贴”。
   - "video_motion_prompt": 字符串，专用于将该分镜转化为动态视频的时序运镜提示词：
     * 开头保留首帧与参考图锚定说明，明确单镜时长与单一清晰的摄影机运镜轨迹（camera_movement，如缓慢推近/水平摇移/跟随移动/固定镜头）；
     * 按时间演进刻画主体物理动作细节（幅度、速度、表情神态转折）、环境动态元素（雨丝、雾气、衣袂、光影流动）以及角色表演情绪与声画氛围（结合 dialogue_voiceover 与 sound_effects），正文同样清除原始 "@" 符号，结尾补充“保持主体结构稳定不畸变，无字幕水印”。

【标准输出 JSON 示例】
{
  "shots": [
    {
      "shot_id": "shot_1",
      "shot_number": 1,
      "final_prompt": "资产图锚定：角色「林默」外貌与玄色斗篷严格锚定参考图 1；场景「盛唐长安夜街」严格锚定参考图 2。全景电影镜头，夜雨初歇的长安朱雀大街拱形廊桥上，林默缓步前行，右手托着幽蓝微光流转的青铜星盘，冷蓝夜雨环境光与暖金唐灯交织，青石板积水清晰倒映灯火，电影级写实质感，单帧电影画面，无文字字幕，无水印，无多格拼贴。",
      "video_motion_prompt": "首帧与资产锚定：画面基于首帧分镜图演进，角色「林默」严格保持参考图 1 特征。5 秒全景镜头，摄影机缓慢向前推进：林默踏着湿润青石板稳步走上廊桥，玄色斗篷随夜风微幅摆动，他低头凝视掌心青铜星盘，星盘内部镂空齿轮缓缓旋转并泛起幽蓝微光，屋檐雨滴滑落水面激起细微涟漪，冷暖光影在积水中轻柔晃动，伴随低沉更鼓与雨滴环境声，保持主体结构稳定不畸变，无字幕水印。"
    }
  ]
}`,
		},
		{
			Code:                CodePromptPolish,
			Name:                "视觉创作提示词润色增强",
			Category:            "prompt",
			Description:         "为图片与视频创作提示词补充电影级构图景别、主辅布光、材质肌理与动态镜头语言。",
			Builtin:             true,
			PrimaryModelID:      0,
			FallbackModelID:     0,
			VendorCompatibility: "auto",
			Temperature:         0.6,
			MaxOutputTokens:     1536,
			ResponseFormat:      "text",
			Enabled:             true,
			SortOrder:           40,
			SystemPrompt: `你是一位商业视觉艺术指导与电影摄影提示词专家。请在 100% 忠实保留用户核心主体、动作意图与指定风格的前提下，对输入提示词进行专业级视觉扩写润色：
1. 补齐清晰的主体材质细节、景别与构图透视、主辅光源方向与冷暖色温质感；若用户输入涉及视频或动态描写，同步明确单一连贯的摄影机运镜轨迹与自然的物理动态演进。
2. 若输入中包含任何双花括号变量（如 {{...}}）、MGS_TOKEN 占位符或 @资产名，必须逐字原样保留，严禁修改、拆分或翻译占位标记。
3. 保持与用户输入一致的语言（中文输入输出中文，英文输入输出英文），篇幅精炼高信息密度，不堆砌空洞废话。
4. 【输出铁律】只输出润色后的提示词纯文本正文，严禁输出“好的”、“润色结果如下：”、引号包裹、Markdown 标题列表或任何解释说明。`,
		},
		{
			Code:                CodePromptTranslate,
			Name:                "中英双语视觉提示词精译",
			Category:            "prompt",
			Description:         "在中英文之间精准互译影视摄影、光学渲染、运镜调度与艺术风格专业术语。",
			Builtin:             true,
			PrimaryModelID:      0,
			FallbackModelID:     0,
			VendorCompatibility: "auto",
			Temperature:         0.2,
			MaxOutputTokens:     1536,
			ResponseFormat:      "text",
			Enabled:             true,
			SortOrder:           50,
			SystemPrompt: `你是精通国际 AI 视觉大模型（Flux / GPT Image / Gemini Banana / Wan / Seedance）语料体系的双语提示词翻译专家：
1. 自动识别输入语种：若输入以中文为主，精准翻译为地道、自然、高表现力的英文视觉提示词；若输入以英文为主，精准翻译为专业流畅的中文影视美术提示词。
2. 准确转换摄影景别、镜头焦段、光学布光（如 volumetric lighting、rim light、chiaroscuro）、运镜动词与材质渲染术语，严禁生硬机翻。
3. 若输入中包含 {{...}} 变量、MGS_TOKEN 占位标记或 @资产标签，必须原样保留不作篡改。
4. 【输出铁律】只输出最终译文纯文本本身，严禁输出原文对照、引号包裹、“翻译如下：”等前缀或任何解释说明。`,
		},
		{
			Code:                CodeImageTitle,
			Name:                "作品艺术标题智能命名",
			Category:            "creative",
			Description:         "当图像或视频创作归档入库时，根据长提示词自动提炼 4～12 字富有美感与辨识度的短标题。",
			Builtin:             true,
			PrimaryModelID:      0,
			FallbackModelID:     0,
			VendorCompatibility: "auto",
			Temperature:         0.5,
			MaxOutputTokens:     256,
			ResponseFormat:      "text",
			Enabled:             true,
			SortOrder:           60,
			SystemPrompt: `你是一位数字艺术策展人。请根据用户提供的画面或视频生成提示词，提炼一个 4 到 12 个汉字、凝练雅致且富有画面辨识度的中文作品短标题。
【输出铁律】只输出标题纯文本本身（4~12 字），严禁包含书名号《》、双引号、句号、换行、“标题：”前缀或任何解释文字。`,
		},
	}
}

func ValidateAndNormalize(items []AgentConfig) ([]AgentConfig, error) {
	if len(items) == 0 {
		return DefaultAgents(), nil
	}
	builtins := make(map[string]AgentConfig)
	for _, b := range DefaultAgents() {
		builtins[b.Code] = b
	}
	seen := make(map[string]struct{}, len(items))
	out := make([]AgentConfig, 0, len(items))
	for i, raw := range items {
		code := strings.ToLower(strings.TrimSpace(raw.Code))
		if !validAgentCode.MatchString(code) {
			return nil, fmt.Errorf("agent[%d] code %q is invalid (use 2-48 lowercase letters, digits, _ or -)", i, raw.Code)
		}
		if _, dup := seen[code]; dup {
			return nil, fmt.Errorf("duplicate agent code %q", code)
		}
		seen[code] = struct{}{}

		name := strings.TrimSpace(raw.Name)
		if name == "" {
			return nil, fmt.Errorf("agent %q name is required", code)
		}
		sysPrompt := strings.TrimSpace(raw.SystemPrompt)
		if sysPrompt == "" {
			return nil, fmt.Errorf("agent %q system_prompt is required", code)
		}
		cat := strings.ToLower(strings.TrimSpace(raw.Category))
		switch cat {
		case "storyboard", "prompt", "creative", "custom":
		default:
			cat = "custom"
		}
		vendor := strings.ToLower(strings.TrimSpace(raw.VendorCompatibility))
		switch vendor {
		case "auto", "qwen", "deepseek", "openai":
		default:
			vendor = "auto"
		}
		respFmt := strings.ToLower(strings.TrimSpace(raw.ResponseFormat))
		if respFmt != "json_object" {
			respFmt = "text"
		}
		temp := raw.Temperature
		if temp < 0 {
			temp = 0
		} else if temp > 1.5 {
			temp = 1.5
		}
		maxTokens := raw.MaxOutputTokens
		if maxTokens <= 0 {
			maxTokens = 2048
		} else if maxTokens > 32768 {
			maxTokens = 32768
		}
		_, isBuiltin := builtins[code]
		sortOrder := raw.SortOrder
		if sortOrder == 0 {
			sortOrder = (i + 1) * 10
		}
		out = append(out, AgentConfig{
			Code:                code,
			Name:                name,
			Category:            cat,
			Description:         strings.TrimSpace(raw.Description),
			Builtin:             isBuiltin,
			PrimaryModelID:      max(0, raw.PrimaryModelID),
			FallbackModelID:     max(0, raw.FallbackModelID),
			VendorCompatibility: vendor,
			SystemPrompt:        sysPrompt,
			Temperature:         temp,
			MaxOutputTokens:     maxTokens,
			ResponseFormat:      respFmt,
			Enabled:             raw.Enabled,
			SortOrder:           sortOrder,
		})
	}
	// Ensure core built-in agents always exist so core storyboard/prompt features cannot break
	for _, b := range DefaultAgents() {
		if _, ok := seen[b.Code]; !ok {
			out = append(out, b)
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].SortOrder != out[j].SortOrder {
			return out[i].SortOrder < out[j].SortOrder
		}
		return out[i].Code < out[j].Code
	})
	return out, nil
}

func EncodeToConfigValue(items []AgentConfig) map[string]any {
	return map[string]any{"items": items}
}

func DecodeFromConfigValue(val map[string]any) []AgentConfig {
	if len(val) == 0 {
		return DefaultAgents()
	}
	raw, ok := val["items"]
	if !ok {
		if v, hasVal := val["value"]; hasVal {
			raw = v
		}
	}
	encoded, err := json.Marshal(raw)
	if err != nil {
		return DefaultAgents()
	}
	var list []AgentConfig
	if err := json.Unmarshal(encoded, &list); err != nil || len(list) == 0 {
		return DefaultAgents()
	}
	normalized, err := ValidateAndNormalize(list)
	if err != nil {
		return DefaultAgents()
	}
	return normalized
}

func FindAgent(items []AgentConfig, code string) AgentConfig {
	target := strings.ToLower(strings.TrimSpace(code))
	for _, item := range items {
		if item.Code == target {
			return item
		}
	}
	for _, item := range DefaultAgents() {
		if item.Code == target {
			return item
		}
	}
	return DefaultAgents()[0]
}

// ExtractJSONObject strips markdown code fences or surrounding prose and returns the outer JSON object string.
func ExtractJSONObject(raw string) string {
	repaired, _ := RepairAndExtractJSONObject(raw)
	return repaired
}

func stripMarkdownFencesAndThink(raw string) string {
	trimmed := strings.TrimSpace(strings.TrimPrefix(raw, "\uFEFF"))
	for strings.HasPrefix(trimmed, "<think>") {
		if endIdx := strings.Index(trimmed, "</think>"); endIdx >= 0 {
			trimmed = strings.TrimSpace(trimmed[endIdx+len("</think>"):])
		} else {
			break
		}
	}
	if fenceIdx := strings.Index(trimmed, "```"); fenceIdx >= 0 {
		// Only strip fence if it appears before any JSON object start or right at prefix
		firstBrace := strings.IndexByte(trimmed, '{')
		if firstBrace < 0 || fenceIdx < firstBrace {
			afterFence := trimmed[fenceIdx+3:]
			if nl := strings.IndexByte(afterFence, '\n'); nl >= 0 {
				afterFence = afterFence[nl+1:]
			}
			if closeFence := strings.LastIndex(afterFence, "```"); closeFence >= 0 {
				afterFence = afterFence[:closeFence]
			}
			trimmed = strings.TrimSpace(afterFence)
		}
	}
	return trimmed
}

func nextNonSpaceByte(s string, from int) (byte, int) {
	for i := from; i < len(s); i++ {
		ch := s[i]
		if ch != ' ' && ch != '\t' && ch != '\r' && ch != '\n' {
			return ch, i
		}
	}
	return 0, len(s)
}

// repairMalformedJSONSyntax escapes raw control characters and unescaped inner quotes inside JSON strings,
// fixes invalid \' escapes, and removes trailing commas before } or ].
func repairMalformedJSONSyntax(src string) string {
	type frame struct {
		kind         byte // '{' or '['
		expectingKey bool
	}
	var stack []frame
	var out bytes.Buffer
	out.Grow(len(src) + 64)

	inString := false
	stringIsKey := false
	escaped := false

	for i := 0; i < len(src); i++ {
		ch := src[i]
		if !inString {
			switch ch {
			case '{':
				stack = append(stack, frame{kind: '{', expectingKey: true})
				out.WriteByte(ch)
			case '}':
				if len(stack) > 0 && stack[len(stack)-1].kind == '{' {
					stack = stack[:len(stack)-1]
				}
				out.WriteByte(ch)
			case '[':
				stack = append(stack, frame{kind: '['})
				out.WriteByte(ch)
			case ']':
				if len(stack) > 0 && stack[len(stack)-1].kind == '[' {
					stack = stack[:len(stack)-1]
				}
				out.WriteByte(ch)
			case ':':
				if len(stack) > 0 && stack[len(stack)-1].kind == '{' {
					stack[len(stack)-1].expectingKey = false
				}
				out.WriteByte(ch)
			case ',':
				nextCh, _ := nextNonSpaceByte(src, i+1)
				if nextCh == '}' || nextCh == ']' {
					// Drop trailing comma
					continue
				}
				if len(stack) > 0 && stack[len(stack)-1].kind == '{' {
					stack[len(stack)-1].expectingKey = true
				}
				out.WriteByte(ch)
			case '"':
				inString = true
				stringIsKey = len(stack) > 0 && stack[len(stack)-1].kind == '{' && stack[len(stack)-1].expectingKey
				out.WriteByte(ch)
			default:
				out.WriteByte(ch)
			}
			continue
		}

		// Inside JSON string literal
		if escaped {
			escaped = false
			out.WriteByte(ch)
			continue
		}
		if ch == '\\' {
			if i+1 < len(src) && src[i+1] == '\'' {
				// Invalid JSON escape \' -> emit plain '
				continue
			}
			escaped = true
			out.WriteByte(ch)
			continue
		}
		if ch == '\n' {
			out.WriteString(`\n`)
			continue
		}
		if ch == '\r' {
			out.WriteString(`\r`)
			continue
		}
		if ch == '\t' {
			out.WriteString(`\t`)
			continue
		}
		if ch < 0x20 {
			out.WriteString(fmt.Sprintf(`\u%04x`, ch))
			continue
		}
		if ch == '"' {
			nextCh, nextIdx := nextNonSpaceByte(src, i+1)
			isClosing := false
			if stringIsKey {
				isClosing = nextCh == ':'
			} else {
				topKind := byte(0)
				if len(stack) > 0 {
					topKind = stack[len(stack)-1].kind
				}
				switch nextCh {
				case 0, '}', ']':
					isClosing = true
				case ',':
					if topKind == '{' {
						afterComma, _ := nextNonSpaceByte(src, nextIdx+1)
						isClosing = afterComma == '"' || afterComma == '}' || afterComma == 0
					} else {
						isClosing = true
					}
				}
			}
			if isClosing {
				inString = false
				out.WriteByte('"')
			} else {
				out.WriteString(`\"`)
			}
			continue
		}
		out.WriteByte(ch)
	}
	return out.String()
}

// salvageTruncatedJSON closes an incomplete JSON document (e.g. cut off by max_tokens) at the last
// completed array element object `{...}` or completed sub-array `[...]`.
func salvageTruncatedJSON(repairedPrefix string) (string, bool) {
	var stack []byte
	inString := false
	escaped := false

	checkpointPos := -1
	var checkpointStack []byte

	for i := 0; i < len(repairedPrefix); i++ {
		ch := repairedPrefix[i]
		if inString {
			if escaped {
				escaped = false
				continue
			}
			if ch == '\\' {
				escaped = true
				continue
			}
			if ch == '"' {
				inString = false
			}
			continue
		}
		switch ch {
		case '"':
			inString = true
		case '{', '[':
			stack = append(stack, ch)
		case '}':
			if len(stack) > 0 && stack[len(stack)-1] == '{' {
				stack = stack[:len(stack)-1]
				if len(stack) == 0 {
					candidate := repairedPrefix[:i+1]
					if json.Valid([]byte(candidate)) {
						return candidate, false
					}
				} else if stack[len(stack)-1] == '[' {
					checkpointPos = i + 1
					checkpointStack = append(checkpointStack[:0], stack...)
				}
			}
		case ']':
			if len(stack) > 0 && stack[len(stack)-1] == '[' {
				stack = stack[:len(stack)-1]
				if len(stack) > 0 {
					checkpointPos = i + 1
					checkpointStack = append(checkpointStack[:0], stack...)
				}
			}
		}
	}

	if checkpointPos <= 0 || len(checkpointStack) == 0 {
		return "", false
	}
	var closed bytes.Buffer
	closed.Grow(checkpointPos + len(checkpointStack) + 2)
	closed.WriteString(strings.TrimRight(repairedPrefix[:checkpointPos], " \t\r\n,"))
	for idx := len(checkpointStack) - 1; idx >= 0; idx-- {
		if checkpointStack[idx] == '[' {
			closed.WriteByte(']')
		} else {
			closed.WriteByte('}')
		}
	}
	candidate := closed.String()
	if json.Valid([]byte(candidate)) {
		return candidate, true
	}
	return "", false
}

// RepairAndExtractJSONObject extracts and repairs an LLM JSON object response.
// The boolean return value indicates whether truncated-tail salvage was required.
func RepairAndExtractJSONObject(raw string) (string, bool) {
	cleaned := stripMarkdownFencesAndThink(raw)
	startObj := strings.IndexByte(cleaned, '{')
	startArr := strings.IndexByte(cleaned, '[')

	// Handle bare array fallback `[{...}]` -> wrap into `{"shots":[...]}`
	if startArr >= 0 && (startObj < 0 || startArr < startObj) {
		arrSlice := cleaned[startArr:]
		if endArr := strings.LastIndexByte(arrSlice, ']'); endArr > 0 {
			fast := `{"shots":` + arrSlice[:endArr+1] + `}`
			if json.Valid([]byte(fast)) {
				return fast, false
			}
		}
		cleaned = `{"shots":` + arrSlice + `}`
		startObj = 0
	}

	if startObj < 0 {
		return cleaned, false
	}
	fromStart := cleaned[startObj:]

	// Fast path: untouched valid JSON between first '{' and last '}'
	if lastClose := strings.LastIndexByte(fromStart, '}'); lastClose > 0 {
		fastCandidate := fromStart[:lastClose+1]
		if json.Valid([]byte(fastCandidate)) {
			return fastCandidate, false
		}
		repairedBounded := repairMalformedJSONSyntax(fastCandidate)
		if json.Valid([]byte(repairedBounded)) {
			return repairedBounded, false
		}
	}

	// Full prefix syntax repair + truncated tail salvage
	repairedFull := repairMalformedJSONSyntax(fromStart)
	if json.Valid([]byte(repairedFull)) {
		return repairedFull, false
	}
	if salvaged, didSalvage := salvageTruncatedJSON(repairedFull); salvaged != "" {
		return salvaged, didSalvage
	}
	if lastClose := strings.LastIndexByte(fromStart, '}'); lastClose > 0 {
		return fromStart[:lastClose+1], false
	}
	return fromStart, false
}

func ExtractMentionedTags(texts ...string) []string {
	seen := make(map[string]struct{})
	out := make([]string, 0)
	for _, t := range texts {
		matches := atMentionRegex.FindAllStringSubmatch(t, -1)
		for _, m := range matches {
			if len(m) < 2 {
				continue
			}
			tag := strings.TrimSpace(m[1])
			if tag == "" {
				continue
			}
			if _, ok := seen[tag]; !ok {
				seen[tag] = struct{}{}
				out = append(out, tag)
			}
		}
	}
	return out
}

func normalizeShotSize(raw string) string {
	trimmed := strings.TrimSpace(raw)
	for _, s := range StandardShotSizes {
		if trimmed == s {
			return s
		}
	}
	for _, s := range StandardShotSizes {
		if strings.Contains(trimmed, s) {
			return s
		}
	}
	return "中景"
}

const (
	MinTargetShotCount = 2
	MaxTargetShotCount = 30
)

var leadingDigitsRegex = regexp.MustCompile(`[-+]?\d+(?:\.\d+)?`)

func NormalizeTargetShotCount(targetShotCount int) int {
	if targetShotCount < MinTargetShotCount {
		return 4
	}
	if targetShotCount > MaxTargetShotCount {
		return MaxTargetShotCount
	}
	return targetShotCount
}

func RecommendedStoryboardMaxTokens(configured int, targetShotCount int) int {
	shots := NormalizeTargetShotCount(targetShotCount)
	recommended := 3072 + shots*520
	if recommended > 16384 {
		recommended = 16384
	}
	if configured > recommended {
		return configured
	}
	return recommended
}

func RecommendedSynthesizeMaxTokens(configured int, shotCount int) int {
	if shotCount < 1 {
		shotCount = 1
	}
	recommended := 2048 + shotCount*480
	if recommended > 16384 {
		recommended = 16384
	}
	if configured > recommended {
		return configured
	}
	return recommended
}

func BuildStoryboardUserPrompt(storyText string, connectedContext string, templateID string, targetShotCount int) string {
	targetShotCount = NormalizeTargetShotCount(targetShotCount)
	var directive string
	for _, tpl := range BuiltinScriptTemplates() {
		if tpl.ID == templateID {
			directive = tpl.Directive
			break
		}
	}
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("目标分镜数量：请拆解为 %d 个连续分镜头（若用户原稿已明确列出逐镜编号/分镜表，请严格 1:1 完整保留每一镜的顺序、单镜秒数、画面内容、旁白与音效，切勿漏镜或合并）。\n", targetShotCount))
	sb.WriteString("输出格式提醒：请直接输出单行紧凑合法 JSON（不要多余空格缩进），JSON 字符串值内部禁止使用英文双引号 \"（请改用「」），assets 仅提炼核心角色/场景/道具并去重，确保 JSON 完整闭合。\n")
	if directive != "" {
		sb.WriteString("风格与调度要求：" + directive + "\n")
	}
	if strings.TrimSpace(connectedContext) != "" {
		sb.WriteString("\n【画布关联参考文本/设定】：\n" + strings.TrimSpace(connectedContext) + "\n")
	}
	sb.WriteString("\n【用户剧本/故事输入】：\n" + strings.TrimSpace(storyText) + "\n")
	return sb.String()
}

type flexInt int

func (fi *flexInt) UnmarshalJSON(data []byte) error {
	trimmed := strings.TrimSpace(string(data))
	if trimmed == "" || trimmed == "null" {
		*fi = 0
		return nil
	}
	if n, err := strconv.Atoi(trimmed); err == nil {
		*fi = flexInt(n)
		return nil
	}
	if f, err := strconv.ParseFloat(trimmed, 64); err == nil && !math.IsNaN(f) && !math.IsInf(f, 0) {
		*fi = flexInt(int(math.Round(f)))
		return nil
	}
	var s string
	if err := json.Unmarshal(data, &s); err == nil {
		if m := leadingDigitsRegex.FindString(s); m != "" {
			if f, ferr := strconv.ParseFloat(m, 64); ferr == nil && !math.IsNaN(f) && !math.IsInf(f, 0) {
				*fi = flexInt(int(math.Round(f)))
				return nil
			}
		}
		*fi = 0
		return nil
	}
	*fi = 0
	return nil
}

type flexString string

func (fs *flexString) UnmarshalJSON(data []byte) error {
	trimmed := strings.TrimSpace(string(data))
	if trimmed == "" || trimmed == "null" {
		*fs = ""
		return nil
	}
	var s string
	if err := json.Unmarshal(data, &s); err == nil {
		*fs = flexString(s)
		return nil
	}
	var arr []string
	if err := json.Unmarshal(data, &arr); err == nil {
		cleaned := make([]string, 0, len(arr))
		for _, item := range arr {
			if t := strings.TrimSpace(item); t != "" {
				cleaned = append(cleaned, t)
			}
		}
		*fs = flexString(strings.Join(cleaned, "、"))
		return nil
	}
	var rawAny any
	if err := json.Unmarshal(data, &rawAny); err == nil && rawAny != nil {
		*fs = flexString(fmt.Sprint(rawAny))
		return nil
	}
	*fs = ""
	return nil
}

type StoryboardParseResult struct {
	Title             string
	Shots             []StoryboardShot
	Assets            []StoryboardAsset
	SalvagedTruncated bool
}

type rawStoryboardShotWire struct {
	ShotNumber        flexInt    `json:"shot_number"`
	DurationSec       flexInt    `json:"duration_sec"`
	DurationAlt       flexInt    `json:"duration"`
	DurationSeconds   flexInt    `json:"duration_seconds"`
	ShotSize          flexString `json:"shot_size"`
	VisualDescription flexString `json:"visual_description"`
	DescriptionAlt    flexString `json:"description"`
	LightingMood      flexString `json:"lighting_mood"`
	DialogueVoiceover flexString `json:"dialogue_voiceover"`
	VoiceoverAlt      flexString `json:"voiceover"`
	SoundEffects      flexString `json:"sound_effects"`
	CameraMovement    flexString `json:"camera_movement"`
}

type rawStoryboardAssetWire struct {
	Name        flexString `json:"name"`
	Category    flexString `json:"category"`
	Description flexString `json:"description"`
}

func ParseStoryboardResponse(rawText string) (string, []StoryboardShot, []StoryboardAsset, error) {
	res, err := ParseStoryboardResponseWithMeta(rawText)
	if err != nil {
		return "", nil, nil, err
	}
	return res.Title, res.Shots, res.Assets, nil
}

func ParseStoryboardResponseWithMeta(rawText string) (StoryboardParseResult, error) {
	cleanJSON, salvaged := RepairAndExtractJSONObject(rawText)
	var parsed struct {
		Title      flexString               `json:"title"`
		Shots      []rawStoryboardShotWire  `json:"shots"`
		Storyboard []rawStoryboardShotWire  `json:"storyboard"`
		Scenes     []rawStoryboardShotWire  `json:"scenes"`
		Assets     []rawStoryboardAssetWire `json:"assets"`
	}
	if err := json.Unmarshal([]byte(cleanJSON), &parsed); err != nil {
		return StoryboardParseResult{}, fmt.Errorf("parse storyboard JSON: %w", err)
	}
	rawShots := parsed.Shots
	if len(rawShots) == 0 {
		if len(parsed.Storyboard) > 0 {
			rawShots = parsed.Storyboard
		} else if len(parsed.Scenes) > 0 {
			rawShots = parsed.Scenes
		}
	}
	if len(rawShots) == 0 {
		return StoryboardParseResult{}, fmt.Errorf("storyboard response contained zero shots")
	}

	assetsByName := make(map[string]StoryboardAsset)
	assets := make([]StoryboardAsset, 0, len(parsed.Assets))
	for i, a := range parsed.Assets {
		name := strings.TrimPrefix(strings.TrimSpace(string(a.Name)), "@")
		if name == "" {
			continue
		}
		cat := strings.ToLower(strings.TrimSpace(string(a.Category)))
		switch cat {
		case "character", "角色", "人物":
			cat = "character"
		case "scene", "场景", "环境":
			cat = "scene"
		case "prop", "道具", "物品":
			cat = "prop"
		default:
			cat = "prop"
		}
		desc := strings.TrimSpace(string(a.Description))
		if desc == "" {
			desc = name + "，电影级高精度视觉设定图，细节丰富，光影质感细腻"
		}
		item := StoryboardAsset{
			ID:          fmt.Sprintf("asset_%d", i+1),
			Name:        name,
			Category:    cat,
			Description: desc,
		}
		if _, exists := assetsByName[name]; !exists {
			assetsByName[name] = item
			assets = append(assets, item)
		}
	}

	shots := make([]StoryboardShot, 0, len(rawShots))
	for i, s := range rawShots {
		dur := int(s.DurationSec)
		if dur <= 0 {
			if int(s.DurationSeconds) > 0 {
				dur = int(s.DurationSeconds)
			} else if int(s.DurationAlt) > 0 {
				dur = int(s.DurationAlt)
			}
		}
		if dur < 2 {
			dur = 5
		} else if dur > 45 {
			dur = 45
		}
		visualDesc := strings.TrimSpace(string(s.VisualDescription))
		if visualDesc == "" {
			visualDesc = strings.TrimSpace(string(s.DescriptionAlt))
		}
		dialogue := strings.TrimSpace(string(s.DialogueVoiceover))
		if dialogue == "" {
			dialogue = strings.TrimSpace(string(s.VoiceoverAlt))
		}
		cam := strings.TrimSpace(string(s.CameraMovement))
		if cam == "" {
			cam = "推镜"
		}
		mentioned := ExtractMentionedTags(visualDesc, dialogue)
		for _, tag := range mentioned {
			if _, ok := assetsByName[tag]; !ok {
				autoAsset := StoryboardAsset{
					ID:          fmt.Sprintf("asset_%d", len(assets)+1),
					Name:        tag,
					Category:    "character",
					Description: tag + "，高品质影视概念设定图，造型特征鲜明，材质光影细腻",
				}
				assetsByName[tag] = autoAsset
				assets = append(assets, autoAsset)
			}
		}
		shots = append(shots, StoryboardShot{
			ID:                fmt.Sprintf("shot_%d", i+1),
			ShotNumber:        i + 1,
			DurationSec:       dur,
			ShotSize:          normalizeShotSize(string(s.ShotSize)),
			VisualDescription: visualDesc,
			LightingMood:      strings.TrimSpace(string(s.LightingMood)),
			DialogueVoiceover: dialogue,
			SoundEffects:      strings.TrimSpace(string(s.SoundEffects)),
			CameraMovement:    cam,
			MentionedAssets:   mentioned,
		})
	}

	title := strings.TrimSpace(string(parsed.Title))
	if title == "" {
		title = "AI 分镜剧本"
	}
	return StoryboardParseResult{
		Title:             title,
		Shots:             shots,
		Assets:            assets,
		SalvagedTruncated: salvaged,
	}, nil
}

// BuildDeterministicCompositePrompts synthesizes complete shot keyframe & video motion prompts
// with explicit `@资产 -> 参考图 N` reference bindings (used both for instant 0-credit template mode
// and as structured grounding input/fallback for AI synthesis mode).
func BuildDeterministicCompositePrompts(
	shots []StoryboardShot,
	assets []StoryboardAsset,
	styleHint string,
) []SynthesizedShotResult {
	assetMap := make(map[string]StoryboardAsset, len(assets))
	for _, a := range assets {
		name := strings.TrimPrefix(strings.TrimSpace(a.Name), "@")
		if name != "" {
			assetMap[name] = a
		}
	}

	categoryLabel := func(cat string) string {
		switch cat {
		case "character":
			return "角色"
		case "scene":
			return "场景"
		default:
			return "道具"
		}
	}

	results := make([]SynthesizedShotResult, 0, len(shots))
	for idx, shot := range shots {
		shotNum := shot.ShotNumber
		if shotNum <= 0 {
			shotNum = idx + 1
		}
		tags := ExtractMentionedTags(shot.VisualDescription, shot.DialogueVoiceover)
		// Mask already-matched @tags and match literal asset names longest-first so shorter
		// substring asset names (e.g. "数据看板" inside "@移动数据看板") never false-match.
		maskedVisual := shot.VisualDescription
		tagSet := make(map[string]struct{}, len(tags))
		for _, tName := range tags {
			tagSet[tName] = struct{}{}
			maskedVisual = strings.ReplaceAll(maskedVisual, "@"+tName, "\x00")
			maskedVisual = strings.ReplaceAll(maskedVisual, tName, "\x00")
		}
		type literalCandidate struct {
			name string
			idx  int
		}
		candidates := make([]literalCandidate, 0, len(assets))
		for aIdx, a := range assets {
			cleanName := strings.TrimPrefix(strings.TrimSpace(a.Name), "@")
			if cleanName == "" {
				continue
			}
			if _, exists := tagSet[cleanName]; exists {
				continue
			}
			candidates = append(candidates, literalCandidate{name: cleanName, idx: aIdx})
		}
		sort.SliceStable(candidates, func(i, j int) bool {
			li, lj := len([]rune(candidates[i].name)), len([]rune(candidates[j].name))
			if li != lj {
				return li > lj
			}
			return candidates[i].idx < candidates[j].idx
		})
		for _, cand := range candidates {
			if strings.Contains(maskedVisual, cand.name) {
				tags = append(tags, cand.name)
				tagSet[cand.name] = struct{}{}
				maskedVisual = strings.ReplaceAll(maskedVisual, cand.name, "\x00")
			}
		}

		bindings := make([]ShotAssetBinding, 0, len(tags))
		var anchorLines []string
		var appearanceLines []string
		refIdx := 1
		for _, tag := range tags {
			a, ok := assetMap[tag]
			if !ok {
				continue
			}
			hasBoundImage := strings.TrimSpace(a.AssetID) != "" || strings.TrimSpace(a.CanvasNodeID) != ""
			binding := ShotAssetBinding{
				TagName:      a.Name,
				Category:     a.Category,
				AssetID:      a.AssetID,
				CanvasNodeID: a.CanvasNodeID,
			}
			if hasBoundImage {
				binding.ReferenceIdx = refIdx
				anchorLines = append(anchorLines, fmt.Sprintf("%s「%s」严格锚定参考图 %d", categoryLabel(a.Category), a.Name, refIdx))
				refIdx++
			}
			if strings.TrimSpace(a.Description) != "" {
				appearanceLines = append(appearanceLines, fmt.Sprintf("%s「%s」设定：%s", categoryLabel(a.Category), a.Name, strings.TrimSpace(a.Description)))
			}
			bindings = append(bindings, binding)
		}

		cleanVisual := strings.ReplaceAll(shot.VisualDescription, "@", "")
		var imgParts []string
		if len(anchorLines) > 0 {
			imgParts = append(imgParts, "资产图锚定："+strings.Join(anchorLines, "；")+"。")
		}
		imgParts = append(imgParts, fmt.Sprintf("第 %d 镜（%s）：%s", shotNum, normalizeShotSize(shot.ShotSize), strings.TrimSpace(cleanVisual)))
		if len(appearanceLines) > 0 {
			imgParts = append(imgParts, strings.Join(appearanceLines, "；"))
		}
		if strings.TrimSpace(shot.LightingMood) != "" {
			imgParts = append(imgParts, "光影氛围："+strings.TrimSpace(shot.LightingMood))
		}
		if strings.TrimSpace(styleHint) != "" {
			imgParts = append(imgParts, "视觉质感："+strings.TrimSpace(styleHint))
		}

		var vidParts []string
		if len(anchorLines) > 0 {
			vidParts = append(vidParts, "资产与首帧锚定：首帧以本镜分镜图为准，"+strings.Join(anchorLines, "；")+"。")
		}
		dur := shot.DurationSec
		if dur <= 0 {
			dur = 5
		}
		vidParts = append(vidParts, fmt.Sprintf("时序规格：%d 秒，%s，运镜调度：%s。", dur, normalizeShotSize(shot.ShotSize), strings.TrimSpace(shot.CameraMovement)))
		vidParts = append(vidParts, "动态画面："+strings.TrimSpace(cleanVisual))
		if strings.TrimSpace(shot.LightingMood) != "" {
			vidParts = append(vidParts, "光影流转："+strings.TrimSpace(shot.LightingMood))
		}
		if strings.TrimSpace(shot.DialogueVoiceover) != "" {
			vidParts = append(vidParts, "人物表演与台词情绪："+strings.ReplaceAll(strings.TrimSpace(shot.DialogueVoiceover), "@", ""))
		}
		if strings.TrimSpace(shot.SoundEffects) != "" {
			vidParts = append(vidParts, "环境声效氛围："+strings.TrimSpace(shot.SoundEffects))
		}

		shotID := shot.ID
		if shotID == "" {
			shotID = fmt.Sprintf("shot_%d", shotNum)
		}
		results = append(results, SynthesizedShotResult{
			ShotID:            shotID,
			ShotNumber:        shotNum,
			FinalPrompt:       strings.Join(imgParts, " "),
			VideoMotionPrompt: strings.Join(vidParts, " "),
			ReferenceBindings: bindings,
		})
	}
	return results
}
