import React, { FormEvent, useEffect, useMemo, useState } from 'react'
import { Bot, Play, Plus, RotateCcw, SlidersHorizontal, Trash2, Workflow } from 'lucide-react'
import type {
  TextAgentCategory,
  TextAgentConfig,
  TextAgentTestResult,
  TextModel,
  TextModelAccount,
} from '../../../shared/api-types'
import { adminApi } from '../../../shared/admin-api'
import {
  Badge,
  Button,
  Drawer,
  EmptyBlock,
  InlineFeedback,
  Modal,
  RefreshIconButton,
  TooltipIconButton,
} from '../components'
import { AdminNumberInput, AdminSelect, AdminSwitch } from '../ui/adminPrimitives'
import { DataTable, type ColumnDef } from '../ui/dataTable'
import { FormSection, LedgerField } from './AdminMediaTabs'

type PlatformScenarioSpec = {
  code: string
  name: string
  category: TextAgentCategory
  callSite: string
  triggerSummary: string
  responseFormat: 'text' | 'json_object'
  temperature: number
  maxOutputTokens: number
  sampleTestInput: string
  defaultSystemPrompt: string
}

const PLATFORM_SCENARIO_CATALOG: PlatformScenarioSpec[] = [
  {
    code: 'script_storyboard',
    name: '漫剧与视频分镜剧本拆解',
    category: 'storyboard',
    callSite: '无限画布 · 剧本节点（第 1 步：AI 拆解分镜与初始资产）',
    triggerSummary: '用户在画布剧本节点输入故事梗概点击「AI 生成分镜」时触发，严格按 JSON Schema 输出分镜总表与 @角色/@场景/@道具设定。',
    responseFormat: 'json_object',
    temperature: 0.35,
    maxOutputTokens: 12288,
    sampleTestInput: '目标分镜数量：请拆解为 2 个连续分镜头。\n【用户剧本/故事输入】：\n夜雨初歇的长安朱雀大街，青年秘探林默手持微光流转的青铜星盘缓步走上廊桥。',
    defaultSystemPrompt: `你是一位资深影视导演与漫剧分镜统筹专家。请将用户提供的剧本、故事大纲或参考文本拆解为结构化分镜头列表，并同步提取全部核心视觉资产（角色、场景、道具）。

【最高优先级输出铁律（违反将导致系统解析失败）】
1. 你必须且只能输出一个合法、紧凑的单行 JSON 对象：输出第一个字符必须是 "{"，最后一个字符必须是 "}"。不要输出多余缩进与换行以节省输出 Token，严禁输出 Markdown 代码块标记（如 \`\`\`json）、严禁输出任何前后缀寒暄或解释说明，严禁遗漏必填字段或输出尾随逗号；JSON 字符串值内部严禁出现未转义的英文双引号 "（如需引用词句请统一使用中文直角引号「」）。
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
    code: 'script_asset_extractor',
    name: '剧本 @角色/场景/道具 资产提取',
    category: 'storyboard',
    callSite: '无限画布 · 剧本节点（第 2 步：扫描补齐 @角色/@场景/@道具设定）',
    triggerSummary: '从已手工编辑或增补的分镜脚本中扫描所有 @变量，输出严格 JSON 结构的角色/场景/道具纯静态生图设定词。',
    responseFormat: 'json_object',
    temperature: 0.35,
    maxOutputTokens: 8192,
    sampleTestInput: '分镜列表 JSON：[{"shot_number":1,"visual_description":"@林默 站在 @盛唐长安夜街 凝视手中的 @青铜星盘"}]\n已识别 @标签：林默, 盛唐长安夜街, 青铜星盘',
    defaultSystemPrompt: `你是影视与漫剧美术资产设定总监。请根据用户传入的分镜列表 JSON 与已识别的 @变量标签，提取并补齐所有核心视觉资产的标准化生图设定描述。

【最高优先级输出铁律（违反将导致系统解析失败）】
1. 你必须且只能输出一个合法的 JSON 对象：首字符必须是 "{"，末字符必须是 "}"。严禁输出 \`\`\`json 代码块、Markdown 标记、前后缀说明或任何非 JSON 字符。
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
    code: 'shot_prompt_synthesizer',
    name: '分镜画面与视频运动复合提示词合成',
    category: 'storyboard',
    callSite: '无限画布 · 剧本节点（AI 智能合成分镜生图与视频运镜提示词）',
    triggerSummary: '融合每个镜头的景别、光影、运镜及关联 @资产参考图锚点，严格按 JSON 输出静态分镜生图与动态视频运镜双模态提示词。',
    responseFormat: 'json_object',
    temperature: 0.4,
    maxOutputTokens: 12288,
    sampleTestInput: '{"style_hint":"电影级写实","assets":[{"name":"林默","category":"character","description":"24岁玄衣青年秘探"}],"shots":[{"shot_id":"shot_1","shot_number":1,"duration_sec":5,"shot_size":"中近景","camera_movement":"缓慢推镜","visual_description":"@林默 在夜雨廊桥上低头开启星盘","lighting_mood":"冷蓝夜雨与暖金灯火反差","reference_bindings":[{"tag_name":"林默","category":"character","reference_idx":1}]}]}',
    defaultSystemPrompt: `你是一位顶尖 AI 视觉导演与多模态提示词工程师。输入为你提供一份包含全局风格（style_hint）、视觉资产设定表（assets）以及分镜头列表（shots，含 reference_bindings 参考图绑定关系）的 JSON。请为每个分镜分别合成高精度的「静态分镜生图提示词 (final_prompt)」与「动态视频生成提示词 (video_motion_prompt)」。

【最高优先级输出铁律（违反将导致系统解析失败）】
1. 你必须且只能输出一个合法的 JSON 对象：首字符必须是 "{"，末字符必须是 "}"。严禁输出 \`\`\`json 代码块、Markdown 语法或任何解释文字。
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
    code: 'prompt_polish',
    name: '视觉创作提示词润色增强',
    category: 'prompt',
    callSite: '创作工作台 & 无限画布 · 生图/生视频提示词「AI 润色」',
    triggerSummary: '用户在图片或视频输入框点击润色时调用，补充构图景别、主辅布光、材质细节与连贯镜头运动。',
    responseFormat: 'text',
    temperature: 0.6,
    maxOutputTokens: 1536,
    sampleTestInput: '一只机械白鹤掠过清晨薄雾中的赛博江南水乡屋檐',
    defaultSystemPrompt: `你是一位商业视觉艺术指导与电影摄影提示词专家。请在 100% 忠实保留用户核心主体、动作意图与指定风格的前提下，对输入提示词进行专业级视觉扩写润色：
1. 补齐清晰的主体材质细节、景别与构图透视、主辅光源方向与冷暖色温质感；若用户输入涉及视频或动态描写，同步明确单一连贯的摄影机运镜轨迹与自然的物理动态演进。
2. 若输入中包含任何双花括号变量（如 {{...}}）、MGS_TOKEN 占位符或 @资产名，必须逐字原样保留，严禁修改、拆分或翻译占位标记。
3. 保持与用户输入一致的语言（中文输入输出中文，英文输入输出英文），篇幅精炼高信息密度，不堆砌空洞废话。
4. 【输出铁律】只输出润色后的提示词纯文本正文，严禁输出“好的”、“润色结果如下：”、引号包裹、Markdown 标题列表或任何解释说明。`,
  },
  {
    code: 'prompt_translate',
    name: '中英双语视觉提示词精译',
    category: 'prompt',
    callSite: '创作工作台 & 无限画布 · 提示词「中英互译」按钮',
    triggerSummary: '在中英文之间精准互译影视摄影、光学渲染、运镜调度与扩散模型艺术术语。',
    responseFormat: 'text',
    temperature: 0.2,
    maxOutputTokens: 1536,
    sampleTestInput: '电影级中近景，逆光丁达尔体积光，身穿银白宇航服的少女站在开满发光蓝色鸢尾花的陨石坑边缘，超清 8K 胶片质感',
    defaultSystemPrompt: `你是精通国际 AI 视觉大模型（Flux / GPT Image / Gemini Banana / Wan / Seedance）语料体系的双语提示词翻译专家：
1. 自动识别输入语种：若输入以中文为主，精准翻译为地道、自然、高表现力的英文视觉提示词；若输入以英文为主，精准翻译为专业流畅的中文影视美术提示词。
2. 准确转换摄影景别、镜头焦段、光学布光（如 volumetric lighting、rim light、chiaroscuro）、运镜动词与材质渲染术语，严禁生硬机翻。
3. 若输入中包含 {{...}} 变量、MGS_TOKEN 占位标记或 @资产标签，必须原样保留不作篡改。
4. 【输出铁律】只输出最终译文纯文本本身，严禁输出原文对照、引号包裹、“翻译如下：”等前缀或任何解释说明。`,
  },
  {
    code: 'image_title',
    name: '作品艺术标题智能命名',
    category: 'creative',
    callSite: '历史资产库 & 灵感画廊 · 自动提炼作品标题',
    triggerSummary: '当图片或视频生成完成归档入库时，根据长提示词自动提炼 4~12 字简短雅致的作品标题。',
    responseFormat: 'text',
    temperature: 0.5,
    maxOutputTokens: 256,
    sampleTestInput: '夜雨初歇的盛唐长安朱雀大街，青年秘探手持散发幽蓝光芒的青铜浑天星盘踏上廊桥，冷暖电影光影',
    defaultSystemPrompt: `你是一位数字艺术策展人。请根据用户提供的画面或视频生成提示词，提炼一个 4 到 12 个汉字、凝练雅致且富有画面辨识度的中文作品短标题。
【输出铁律】只输出标题纯文本本身（4~12 字），严禁包含书名号《》、双引号、句号、换行、“标题：”前缀或任何解释文字。`,
  },
]

const CUSTOM_SCENARIO_SENTINEL = '__custom_openapi__'

const CATEGORY_LABELS: Record<TextAgentCategory, string> = {
  storyboard: '漫剧与分镜剧本',
  prompt: '提示词工程',
  creative: '创意辅助',
  custom: '自定义扩展场景',
}

function findScenarioSpec(code: string): PlatformScenarioSpec | undefined {
  return PLATFORM_SCENARIO_CATALOG.find((item) => item.code === code)
}

export function TextAgentRoutingPanel({
  accounts,
  allModels,
  onFeedback,
}: {
  accounts: TextModelAccount[]
  allModels: TextModel[]
  onFeedback: (title: string, detail?: string) => void
}) {
  const [agents, setAgents] = useState<TextAgentConfig[]>([])
  const [version, setVersion] = useState<number>(1)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<{ isNew: boolean; scenarioPreset: string; draft: TextAgentConfig } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<TextAgentConfig | null>(null)
  const [testingAgent, setTestingAgent] = useState<TextAgentConfig | null>(null)
  const [testInput, setTestInput] = useState(
    '夜雨初歇的长安朱雀大街，青年秘探林默手持微光流转的青铜星盘缓步走上廊桥（请拆解 2 个分镜头）。',
  )
  const [testingBusy, setTestingBusy] = useState(false)
  const [testResult, setTestResult] = useState<TextAgentTestResult | null>(null)
  const [testError, setTestError] = useState('')

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  )
  const eligibleModels = useMemo(
    () =>
      allModels.filter((m) => {
        const acc = accountMap.get(m.account_id)
        return m.enabled && Boolean(acc?.enabled && acc?.secret_status?.has_secret)
      }),
    [accountMap, allModels],
  )

  const defaultModel = useMemo(() => allModels.find((m) => m.is_default), [allModels])

  const modelPickerOptions = useMemo(
    () => [
      {
        value: '0',
        label: defaultModel
          ? `跟随全局默认 (${defaultModel.display_name || defaultModel.model_code})`
          : '跟随全局默认优化模型',
      },
      ...eligibleModels.map((m) => {
        const acc = accountMap.get(m.account_id)
        return {
          value: String(m.id),
          label: `${m.display_name || m.model_code}${acc ? ` · ${acc.name}` : ''}`,
          description: m.model_code,
        }
      }),
    ],
    [accountMap, defaultModel, eligibleModels],
  )

  const resolveModelLabel = (modelId: number) => {
    if (!modelId) {
      return defaultModel
        ? `跟随全局默认 (${defaultModel.display_name || defaultModel.model_code})`
        : '跟随全局默认模型'
    }
    const found = allModels.find((m) => m.id === modelId)
    if (!found) return `模型 #${modelId}`
    const acc = accountMap.get(found.account_id)
    return `${found.display_name || found.model_code}${acc ? ` · ${acc.name}` : ''}`
  }

  const loadAgents = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await adminApi.getTextAgents()
      setAgents(Array.isArray(res.items) ? res.items : [])
      setVersion(Number(res.version || 1))
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 AI 业务场景路由失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAgents()
  }, [])

  const persistAgents = async (nextList: TextAgentConfig[], title: string) => {
    setSaving(true)
    setError('')
    try {
      const saved = await adminApi.updateTextAgents(version, nextList)
      setAgents(saved.items)
      setVersion(saved.version)
      onFeedback(title, `业务场景路由 v${saved.version} 已实时生效`)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存业务场景路由失败')
      return false
    } finally {
      setSaving(false)
    }
  }

  const configuredCodes = useMemo(() => new Set(agents.map((a) => a.code)), [agents])
  const unconfiguredSpecs = useMemo(
    () => PLATFORM_SCENARIO_CATALOG.filter((spec) => !configuredCodes.has(spec.code)),
    [configuredCodes],
  )

  const openAddScenarioDrawer = (preferredSpec?: PlatformScenarioSpec) => {
    setError('')
    const safePreferred = preferredSpec && !configuredCodes.has(preferredSpec.code) ? preferredSpec : undefined
    const targetSpec = safePreferred ?? unconfiguredSpecs[0]
    if (targetSpec) {
      setEditing({
        isNew: true,
        scenarioPreset: targetSpec.code,
        draft: {
          code: targetSpec.code,
          name: targetSpec.name,
          category: targetSpec.category,
          description: targetSpec.triggerSummary,
          builtin: true,
          primary_model_id: 0,
          fallback_model_id: 0,
          vendor_compatibility: 'auto',
          system_prompt: targetSpec.defaultSystemPrompt,
          temperature: targetSpec.temperature,
          max_output_tokens: targetSpec.maxOutputTokens,
          response_format: targetSpec.responseFormat,
          enabled: true,
          sort_order: (agents.length + 1) * 10,
        },
      })
      return
    }
    setEditing({
      isNew: true,
      scenarioPreset: CUSTOM_SCENARIO_SENTINEL,
      draft: {
        code: `scene_${Date.now().toString(36).slice(-4)}`,
        name: '',
        category: 'custom',
        description: '供外部 OpenAPI 或新增业务模块按场景标识调用',
        builtin: false,
        primary_model_id: 0,
        fallback_model_id: 0,
        vendor_compatibility: 'auto',
        system_prompt: '',
        temperature: 0.5,
        max_output_tokens: 2048,
        response_format: 'text',
        enabled: true,
        sort_order: (agents.length + 1) * 10,
      },
    })
  }

  const handleSelectScenarioPreset = (presetValue: string) => {
    if (!editing) return
    if (presetValue === CUSTOM_SCENARIO_SENTINEL) {
      setEditing({
        ...editing,
        scenarioPreset: CUSTOM_SCENARIO_SENTINEL,
        draft: {
          ...editing.draft,
          code: `scene_${Date.now().toString(36).slice(-4)}`,
          name: '',
          category: 'custom',
          description: '通过 OpenAPI 或新增业务模块按场景代码调用',
        },
      })
      return
    }
    const spec = findScenarioSpec(presetValue)
    if (!spec || configuredCodes.has(spec.code)) return
    setEditing({
      ...editing,
      scenarioPreset: spec.code,
      draft: {
        ...editing.draft,
        code: spec.code,
        name: spec.name,
        category: spec.category,
        description: spec.triggerSummary,
        response_format: spec.responseFormat,
        temperature: spec.temperature,
        max_output_tokens: spec.maxOutputTokens,
        system_prompt: spec.defaultSystemPrompt,
      },
    })
  }

  const handleSaveEditor = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    const { isNew, draft } = editing
    const code = draft.code.trim().toLowerCase()
    if (!code || !draft.name.trim() || !draft.system_prompt.trim()) {
      setError('请选择业务场景并确保名称与系统提示词不为空')
      return
    }
    if (isNew && agents.some((a) => a.code === code)) {
      setError(`业务场景 "${code}" 已存在于下方列表中，请直接在列表中编辑该场景`)
      return
    }
    const normalized: TextAgentConfig = {
      ...draft,
      code,
      name: draft.name.trim(),
      description: draft.description?.trim() || '',
      system_prompt: draft.system_prompt.trim(),
    }
    const nextList = isNew
      ? [...agents, normalized]
      : agents.map((a) => (a.code === normalized.code ? normalized : a))
    const ok = await persistAgents(nextList, isNew ? `已启用场景路由：${normalized.name}` : `已更新场景路由：${normalized.name}`)
    if (ok) setEditing(null)
  }

  const runLiveAgentTest = async () => {
    if (!testingAgent) return
    setTestingBusy(true)
    setTestError('')
    setTestResult(null)
    try {
      const res = await adminApi.testTextAgent({
        agent_code: testingAgent.code,
        sample_text: testInput,
        draft_agent: testingAgent,
      })
      setTestResult(res)
    } catch (err) {
      setTestError(err instanceof Error ? err.message : '场景试运行失败')
    } finally {
      setTestingBusy(false)
    }
  }

  const columns: ColumnDef<TextAgentConfig>[] = [
    {
      key: 'scenario',
      title: '业务场景与用户端触发位置',
      width: 'minmax(260px,2.1fr)',
      render: (ag) => {
        const spec = findScenarioSpec(ag.code)
        return (
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <strong className="text-[13.5px] font-semibold text-[var(--a-ink)]">{ag.name}</strong>
              {ag.builtin || spec ? (
                <Badge tone="primary">{spec ? '系统场景' : '内置核心'}</Badge>
              ) : (
                <Badge tone="neutral">扩展场景</Badge>
              )}
              <Badge tone={ag.response_format === 'json_object' ? 'success' : 'neutral'}>
                {ag.response_format === 'json_object' ? 'JSON 结构化' : '纯文本'}
              </Badge>
            </div>
            <div className="text-xs font-medium text-[var(--a-accent)]">
              触发点：{spec?.callSite ?? `API 调用代码 · ${ag.code}`}
            </div>
            <div className="text-xs leading-relaxed text-[var(--a-ink-3)]">
              {ag.description || spec?.triggerSummary || CATEGORY_LABELS[ag.category]}
            </div>
          </div>
        )
      },
    },
    {
      key: 'primaryModel',
      title: '首选主模型（即选即生效）',
      width: 'minmax(220px,1.5fr)',
      render: (ag) => (
        <AdminSelect
          size="sm"
          disabled={saving}
          ariaLabel={`${ag.name} 首选主模型`}
          value={String(ag.primary_model_id || 0)}
          options={modelPickerOptions}
          onValueChange={(next) => {
            const nextId = Number(next || 0)
            if (nextId === ag.primary_model_id) return
            const nextList = agents.map((item) =>
              item.code === ag.code ? { ...item, primary_model_id: nextId } : item,
            )
            void persistAgents(nextList, `${ag.name} 主模型已切换`)
          }}
        />
      ),
    },
    {
      key: 'fallbackModel',
      title: '故障回退灾备模型',
      width: 'minmax(210px,1.4fr)',
      render: (ag) => (
        <AdminSelect
          size="sm"
          disabled={saving}
          ariaLabel={`${ag.name} 故障回退模型`}
          value={String(ag.fallback_model_id || 0)}
          options={[
            { value: '0', label: '自动回退全局默认模型' },
            ...modelPickerOptions.filter((opt) => opt.value !== '0'),
          ]}
          onValueChange={(next) => {
            const nextId = Number(next || 0)
            if (nextId === ag.fallback_model_id) return
            const nextList = agents.map((item) =>
              item.code === ag.code ? { ...item, fallback_model_id: nextId } : item,
            )
            void persistAgents(nextList, `${ag.name} 灾备模型已切换`)
          }}
        />
      ),
    },
    {
      key: 'enabled',
      title: '状态',
      width: 'minmax(76px,.5fr)',
      render: (ag) => (
        <AdminSwitch
          checked={ag.enabled}
          disabled={saving}
          ariaLabel={`启用场景 ${ag.name}`}
          onCheckedChange={(checked) => {
            const nextList = agents.map((item) =>
              item.code === ag.code ? { ...item, enabled: checked } : item,
            )
            void persistAgents(nextList, checked ? `已启用 ${ag.name}` : `已停用 ${ag.name}`)
          }}
        />
      ),
    },
    {
      key: 'actions',
      title: '操作',
      width: 'minmax(180px,1.1fr)',
      align: 'right',
      render: (ag) => (
        <span className="a-row-actions">
          <button
            type="button"
            className="a-row-btn"
            disabled={saving}
            onClick={() => {
              setError('')
              setEditing({
                isNew: false,
                scenarioPreset: findScenarioSpec(ag.code) ? ag.code : CUSTOM_SCENARIO_SENTINEL,
                draft: { ...ag },
              })
            }}
          >
            <SlidersHorizontal className="size-3.5" />
            Prompt 与参数
          </button>
          <TooltipIconButton
            label={`在线试运行 ${ag.name}`}
            disabled={saving}
            onClick={() => {
              setTestError('')
              setTestResult(null)
              const spec = findScenarioSpec(ag.code)
              if (spec?.sampleTestInput) setTestInput(spec.sampleTestInput)
              setTestingAgent(ag)
            }}
          >
            <Play />
          </TooltipIconButton>
          {!ag.builtin ? (
            <TooltipIconButton
              label={`删除 ${ag.name}`}
              disabled={saving}
              onClick={() => setDeleteTarget(ag)}
            >
              <Trash2 />
            </TooltipIconButton>
          ) : null}
        </span>
      ),
    },
  ]

  return (
    <div className="grid gap-4" data-admin-text-agents>
      <div className="a-banner a-banner--info">
        <Workflow className="size-4 shrink-0 text-[var(--a-info)]" aria-hidden="true" />
        <div className="grid gap-1">
          <strong className="text-[13px] text-[var(--a-ink)]">业务场景路由是如何生效的？</strong>
          <span className="text-xs leading-relaxed text-[var(--a-ink-2)]">
            平台每个 AI 文本功能（如无限画布的<strong>分镜拆解</strong>、<strong>@角色场景资产提取</strong>、创作台的<strong>提示词润色与翻译</strong>）都对应一个固定的业务场景。您可以在下方列表中直接通过下拉框为不同场景分配最擅长的模型（例如：分镜 JSON 拆解用 Qwen/DeepSeek，轻量润色用极速 Flash 模型），无需手工记忆任何内部调用代码。
          </span>
        </div>
      </div>

      {unconfiguredSpecs.length > 0 ? (
        <section className="a-panel a-panel--pad grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="m-0 text-sm font-bold text-[var(--a-ink)]">可一键开启的平台内置业务场景</h3>
              <p className="m-0 text-xs text-[var(--a-ink-3)]">以下前端场景当前正走全局默认逻辑，点击即可为其单独定制主备模型与专属系统提示词：</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {unconfiguredSpecs.map((spec) => (
              <button
                key={spec.code}
                type="button"
                disabled={saving}
                onClick={() => openAddScenarioDrawer(spec)}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--a-line-2)] bg-[var(--a-surface-2)] px-3 py-2 text-left text-xs font-medium text-[var(--a-ink)] transition-colors hover:border-[var(--a-accent)] hover:bg-[var(--a-accent-soft)]"
              >
                <Plus className="size-3.5 text-[var(--a-accent)]" />
                <span>
                  <strong className="font-semibold">{spec.name}</strong>
                  <span className="ml-1.5 text-[var(--a-ink-3)]">({spec.callSite})</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="a-panel a-panel--flush">
        <div className="a-panel__head">
          <div>
            <h2 className="flex items-center gap-2">
              <Bot size={16} />
              <span>AI 业务场景路由矩阵</span>
            </h2>
            <p>每个业务场景的触发点、首选主模型与故障回退策略一目了然；列表内下拉切换实时保存生效。</p>
          </div>
          <div className="a-row-actions">
            <RefreshIconButton label="刷新业务场景路由" refreshing={loading} onClick={() => void loadAgents()} />
            <Button variant="primary" size="sm" disabled={saving} onClick={() => openAddScenarioDrawer()}>
              <Plus size={14} />
              {unconfiguredSpecs.length > 0 ? '新增场景路由' : '新增自定义扩展场景'}
            </Button>
          </div>
        </div>

        {error && !editing ? (
          <div className="px-4 pt-3">
            <InlineFeedback tone="danger" message={error} />
          </div>
        ) : null}

        <DataTable
          className="cfg-account-table"
          minWidth={980}
          refreshing={loading}
          columns={columns}
          rows={agents}
          rowKey={(ag) => ag.code}
          empty={
            <EmptyBlock
              title="尚未配置专属业务场景路由"
              detail="点击上方预置场景按钮或右上角「新增场景路由」，即可为分镜拆解、提示词润色等场景绑定专属文本模型。"
            />
          }
        />
      </section>

      {editing ? (
        <Drawer
          wide
          title={editing.isNew ? '新增 AI 业务场景路由' : `场景参数与系统提示词 · ${editing.draft.name}`}
          description={
            findScenarioSpec(editing.draft.code)?.callSite ??
            `场景标识：${editing.draft.code} · 兼容千问 / DeepSeek / OpenAI`
          }
          onClose={() => {
            if (!saving) setEditing(null)
          }}
          footer={
            <>
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => setEditing(null)}>
                取消
              </Button>
              <div style={{ flex: 1 }} />
              <Button
                variant="secondary"
                size="sm"
                disabled={saving}
                onClick={() => {
                  setTestError('')
                  setTestResult(null)
                  const spec = findScenarioSpec(editing.draft.code)
                  if (spec?.sampleTestInput) setTestInput(spec.sampleTestInput)
                  setTestingAgent(editing.draft)
                }}
              >
                试运行当前草稿
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={saving}
                onClick={(e) => void handleSaveEditor(e as unknown as FormEvent)}
              >
                {saving ? '保存中...' : '保存场景配置'}
              </Button>
            </>
          }
        >
          {error ? <InlineFeedback tone="danger" message={error} /> : null}
          <form className="a-form" onSubmit={(e) => void handleSaveEditor(e)}>
            <FormSection index={1} title="绑定平台业务场景" description="已配置的平台内置核心场景不会在此重复出现；此处仅展示尚未配置的内置场景或新增自定义扩展场景。">
              {editing.isNew ? (
                unconfiguredSpecs.length > 0 ? (
                  <LedgerField label="选择待开启场景" required hint="仅未配置的平台内置场景支持一键添加；所有已配置内置场景请直接在主列表中编辑。">
                    <AdminSelect
                      ariaLabel="选择平台业务场景"
                      value={editing.scenarioPreset}
                      options={[
                        ...unconfiguredSpecs.map((spec) => ({
                          value: spec.code,
                          label: spec.name,
                          description: spec.callSite,
                        })),
                        {
                          value: CUSTOM_SCENARIO_SENTINEL,
                          label: '自定义扩展场景（供外部 OpenAPI 或新模块按标识调用）',
                        },
                      ]}
                      onValueChange={handleSelectScenarioPreset}
                    />
                  </LedgerField>
                ) : (
                  <div className="rounded-lg border border-[var(--a-accent-line)] bg-[var(--a-accent-soft)]/50 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--a-ink-2)]">
                    <strong className="font-semibold text-[var(--a-ink)]">平台全部 {PLATFORM_SCENARIO_CATALOG.length} 个内置核心业务场景均已配置生效</strong>
                    <div className="mt-0.5">
                      内置场景无需也不能重复新增（如需修改模型或提示词，请直接在列表中对应场景行编辑）；当前正在创建供外部 OpenAPI 或新业务模块调用的<strong>自定义扩展场景</strong>。
                    </div>
                  </div>
                )
              ) : (
                <div className="rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] px-3.5 py-2.5 text-xs">
                  <div className="font-semibold text-[var(--a-ink)]">
                    触发位置：{findScenarioSpec(editing.draft.code)?.callSite ?? `自定义扩展场景 (${editing.draft.code})`}
                  </div>
                  <div className="mt-0.5 text-[var(--a-ink-3)]">
                    {findScenarioSpec(editing.draft.code)?.triggerSummary ?? editing.draft.description}
                  </div>
                </div>
              )}

              <div className="a-form__pair">
                <LedgerField label="场景展示名称" required>
                  <input
                    className="a-input"
                    value={editing.draft.name}
                    onChange={(e) =>
                      setEditing({ ...editing, draft: { ...editing.draft, name: e.target.value } })
                    }
                    placeholder="例如：漫剧分镜剧本拆解"
                  />
                </LedgerField>
                {editing.scenarioPreset === CUSTOM_SCENARIO_SENTINEL && editing.isNew ? (
                  <LedgerField label="自定义场景标识" required hint="仅自定义扩展场景需要填写英文下划线标识。">
                    <input
                      className="a-input"
                      value={editing.draft.code}
                      onChange={(e) =>
                        setEditing({ ...editing, draft: { ...editing.draft, code: e.target.value } })
                      }
                      style={{ fontFamily: 'var(--font-admin-mono)' }}
                    />
                  </LedgerField>
                ) : (
                  <LedgerField label="厂商协议兼容策略" hint="自动适配千问、DeepSeek 思维链清洗与 OpenAI 接口。">
                    <AdminSelect
                      ariaLabel="厂商协议兼容策略"
                      value={editing.draft.vendor_compatibility}
                      options={[
                        { value: 'auto', label: '自动识别（推荐：千问 / DeepSeek / OpenAI）' },
                        { value: 'qwen', label: '阿里百炼千问 (Qwen Flash / Plus / Max)' },
                        { value: 'deepseek', label: 'DeepSeek (Chat / Reasoner)' },
                        { value: 'openai', label: 'OpenAI 原生' },
                      ]}
                      onValueChange={(next) =>
                        setEditing({
                          ...editing,
                          draft: {
                            ...editing.draft,
                            vendor_compatibility: next as TextAgentConfig['vendor_compatibility'],
                          },
                        })
                      }
                    />
                  </LedgerField>
                )}
              </div>

              <LedgerField label="场景职责说明">
                <input
                  className="a-input"
                  value={editing.draft.description ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, description: e.target.value },
                    })
                  }
                />
              </LedgerField>
            </FormSection>

            <FormSection index={2} title="主备模型路由与采样参数" description="主模型异常或限流时，系统自动无缝切换至灾备模型。">
              <div className="a-form__pair">
                <LedgerField label="首选主模型">
                  <AdminSelect
                    ariaLabel="首选主模型"
                    value={String(editing.draft.primary_model_id || 0)}
                    options={modelPickerOptions}
                    onValueChange={(next) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, primary_model_id: Number(next || 0) },
                      })
                    }
                  />
                </LedgerField>
                <LedgerField label="故障回退灾备模型">
                  <AdminSelect
                    ariaLabel="故障回退灾备模型"
                    value={String(editing.draft.fallback_model_id || 0)}
                    options={[
                      { value: '0', label: '自动回退全局默认模型' },
                      ...modelPickerOptions.filter((opt) => opt.value !== '0'),
                    ]}
                    onValueChange={(next) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, fallback_model_id: Number(next || 0) },
                      })
                    }
                  />
                </LedgerField>
              </div>

              <div className="a-form__pair">
                <LedgerField label="输出格式约束">
                  <AdminSelect
                    ariaLabel="输出格式约束"
                    value={editing.draft.response_format}
                    options={[
                      { value: 'text', label: '纯文本输出 (text)' },
                      { value: 'json_object', label: '严格 JSON 结构化输出 (json_object)' },
                    ]}
                    onValueChange={(next) =>
                      setEditing({
                        ...editing,
                        draft: {
                          ...editing.draft,
                          response_format: next as 'text' | 'json_object',
                        },
                      })
                    }
                  />
                </LedgerField>
                <LedgerField label="采样温度 (0 ~ 1.5)">
                  <AdminNumberInput
                    mode="decimal"
                    value={editing.draft.temperature}
                    onValueChange={(val) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, temperature: Math.min(1.5, Math.max(0, Number(val) || 0)) },
                      })
                    }
                  />
                </LedgerField>
              </div>

              <LedgerField label="最大输出 Token 数 (256 ~ 32768)">
                <AdminNumberInput
                  mode="integer"
                  suffix="tokens"
                  value={editing.draft.max_output_tokens}
                  onValueChange={(val) =>
                    setEditing({
                      ...editing,
                      draft: {
                        ...editing.draft,
                        max_output_tokens: Math.min(32768, Math.max(256, Number(val) || 2048)),
                      },
                    })
                  }
                />
              </LedgerField>
            </FormSection>

            <FormSection
              index={3}
              title="系统提示词模板 (System Prompt)"
              description={
                editing.draft.response_format === 'json_object'
                  ? '当前场景要求严格 JSON 结构化输出，请勿删除 JSON 键名定义与首尾纯对象输出铁律，否则下游解析可能失败。'
                  : '控制模型角色定位、术语风格与纯文本输出边界。'
              }
            >
              {(() => {
                const matchedSpec = findScenarioSpec(editing.draft.code)
                const canRestoreStandard =
                  matchedSpec && editing.draft.system_prompt.trim() !== matchedSpec.defaultSystemPrompt.trim()
                return canRestoreStandard ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] px-3 py-2 text-xs">
                    <span className="text-[var(--a-ink-2)]">
                      可一键载入平台最新校准的高精度 Schema 标准提示词模板：
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setEditing({
                          ...editing,
                          draft: {
                            ...editing.draft,
                            system_prompt: matchedSpec.defaultSystemPrompt,
                            response_format: matchedSpec.responseFormat,
                            temperature: matchedSpec.temperature,
                            max_output_tokens: matchedSpec.maxOutputTokens,
                          },
                        })
                      }
                    >
                      <RotateCcw className="size-3.5" />
                      套用官方标准提示词
                    </Button>
                  </div>
                ) : null
              })()}
              <LedgerField label="系统指令" required>
                <textarea
                  rows={12}
                  className="a-textarea"
                  style={{ minHeight: 240, fontFamily: 'var(--font-admin-mono)', fontSize: 12.5 }}
                  value={editing.draft.system_prompt}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, system_prompt: e.target.value },
                    })
                  }
                />
              </LedgerField>
            </FormSection>
          </form>
        </Drawer>
      ) : null}

      {testingAgent ? (
        <Modal
          title={`在线试运行场景 · ${testingAgent.name}`}
          detail={`当前命中策略：${resolveModelLabel(testingAgent.primary_model_id)} · 输出：${testingAgent.response_format === 'json_object' ? 'JSON 结构化' : '纯文本'}`}
          onClose={() => {
            if (!testingBusy) setTestingAgent(null)
          }}
          footer={
            <>
              <Button variant="ghost" disabled={testingBusy} onClick={() => setTestingAgent(null)}>
                关闭
              </Button>
              <Button variant="primary" disabled={testingBusy} onClick={() => void runLiveAgentTest()}>
                {testingBusy ? '正在请求大模型...' : '发送实测请求'}
              </Button>
            </>
          }
        >
          <div className="grid gap-3">
            {testError ? <InlineFeedback tone="danger" message={testError} /> : null}
            <LedgerField label="测试输入文本">
              <textarea
                rows={3}
                className="a-textarea"
                style={{ minHeight: 84 }}
                value={testInput}
                onChange={(e) => setTestInput(e.target.value)}
              />
            </LedgerField>
            {testResult ? (
              <div className="grid gap-2 rounded-xl border border-[var(--a-line)] bg-[var(--a-surface-2)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--a-ink-2)]">
                  <span>
                    实际响应模型：<strong className="a-mono">{testResult.model_code}</strong>
                  </span>
                  <span className="a-mono">
                    耗时 {testResult.latency_ms}ms · In {testResult.input_tokens} / Out {testResult.output_tokens} tokens
                  </span>
                </div>
                <pre className="a-mono m-0 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--a-line)] bg-[var(--a-surface)] p-2.5 text-xs leading-relaxed text-[var(--a-ink)]">
                  {testResult.output_text}
                </pre>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}

      {deleteTarget ? (
        <Modal
          title="移除场景专属配置"
          detail={`${deleteTarget.name} (${deleteTarget.code})`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Button variant="ghost" disabled={saving} onClick={() => setDeleteTarget(null)}>
                取消
              </Button>
              <Button
                variant="danger"
                disabled={saving}
                onClick={async () => {
                  const nextList = agents.filter((a) => a.code !== deleteTarget.code)
                  const ok = await persistAgents(nextList, `已移除场景配置 ${deleteTarget.name}`)
                  if (ok) setDeleteTarget(null)
                }}
              >
                确认移除
              </Button>
            </>
          }
        >
          <p className="m-0 text-sm leading-6 text-[var(--a-ink-2)]">
            移除后该业务场景将自动回退使用全局默认文本优化模型。
          </p>
        </Modal>
      ) : null}
    </div>
  )
}
