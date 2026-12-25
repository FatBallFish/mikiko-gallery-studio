import { adminTaskTypeOptions } from './adminTaskTypes'

export type ImageModelPreset = {
  code: string
  displayName: string
  description: string
  taskTypes: string[]
  baseResolution: string[]
  sizeModes: string[]
  supportedRatios: string[]
  supportedPixelSizes: string[]
  supportsCustomRatio: boolean
  supportsCustomSize: boolean
  quality: string[]
  outputFormat: string[]
  supportedBackgrounds: string[]
  supportsOutputCompression: boolean
  moderation: string[]
  maxImageCount: string
  maxReferenceImageCount: string
  costPerImage: string
  currency: string
}

export type ImageAdapterCapabilityProfile = {
  adapterType: string
  label: string
  defaultBaseUrl: string
  baseUrlHint: string
  allowedSizeModes: Array<'auto' | 'ratio' | 'pixel'>
  supportsQualityParam: boolean
  supportsCustomRatioToggle: boolean
  supportsPixelBounds: boolean
  supportsBackgroundParam: boolean
  supportsCompressionToggle: boolean
  supportsModerationParam: boolean
  capabilityBanner: string
  presets: ImageModelPreset[]
}

const OPENAI_IMAGE_PRESETS: ImageModelPreset[] = [
  {
    code: 'gpt-image-2.6-flare',
    displayName: 'GPT Image 2.6 Flare',
    description: 'Codex 最新一代高动态光影旗舰生图与参考图编辑模型，支持 1K~4K 按比例/像素/自动出图',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K', '2K', '4K'],
    sizeModes: ['auto', 'ratio', 'pixel'],
    supportedRatios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536', '1280x720', '720x1280', '1024x768', '768x1024'],
    supportsCustomRatio: true,
    supportsCustomSize: true,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: [],
    maxImageCount: '4',
    maxReferenceImageCount: '10',
    costPerImage: '0.08000',
    currency: 'CNY',
  },
  {
    code: 'gpt-image-2.6-sunburst',
    displayName: 'GPT Image 2.6 Sunburst',
    description: 'Codex 2.6 商业级高色彩张力与质感生图/编辑模型，支持 1K~4K 按比例与像素控制',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K', '2K', '4K'],
    sizeModes: ['auto', 'ratio', 'pixel'],
    supportedRatios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536', '1280x720', '720x1280', '1024x768', '768x1024'],
    supportsCustomRatio: true,
    supportsCustomSize: true,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: [],
    maxImageCount: '4',
    maxReferenceImageCount: '10',
    costPerImage: '0.08000',
    currency: 'CNY',
  },
  {
    code: 'gpt-image-2.5-flare',
    displayName: 'GPT Image 2.5 Flare',
    description: 'Codex 2.5 高速精细光影生图与多参考图编辑主力模型（1K~4K 全画幅比例）',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K', '2K', '4K'],
    sizeModes: ['auto', 'ratio', 'pixel'],
    supportedRatios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536', '1280x720', '720x1280', '1024x768', '768x1024'],
    supportsCustomRatio: true,
    supportsCustomSize: true,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: [],
    maxImageCount: '4',
    maxReferenceImageCount: '10',
    costPerImage: '0.06000',
    currency: 'CNY',
  },
  {
    code: 'gpt-image-2.5-sunburst',
    displayName: 'GPT Image 2.5 Sunburst',
    description: 'Codex 2.5 明快色彩与插画海报强化版生图/编辑模型（1K~4K 全画幅比例）',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K', '2K', '4K'],
    sizeModes: ['auto', 'ratio', 'pixel'],
    supportedRatios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536', '1280x720', '720x1280', '1024x768', '768x1024'],
    supportsCustomRatio: true,
    supportsCustomSize: true,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: [],
    maxImageCount: '4',
    maxReferenceImageCount: '10',
    costPerImage: '0.06000',
    currency: 'CNY',
  },
  {
    code: 'gpt-image-2',
    displayName: 'GPT Image 2',
    description: 'Codex 标准均衡生图与图像编辑基座模型，支持 1K~4K 比例/像素/自动尺寸与透明背景',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K', '2K', '4K'],
    sizeModes: ['auto', 'ratio', 'pixel'],
    supportedRatios: ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536', '1280x720', '720x1280', '1024x768', '768x1024'],
    supportsCustomRatio: true,
    supportsCustomSize: true,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: [],
    maxImageCount: '4',
    maxReferenceImageCount: '10',
    costPerImage: '0.03000',
    currency: 'CNY',
  },
  {
    code: 'gpt-image-1.5',
    displayName: 'GPT Image 1.5',
    description: 'OpenAI 旗舰生图与图像编辑模型，支持透明背景、质量档位与审核控制',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K', '2K'],
    sizeModes: ['auto', 'pixel'],
    supportedRatios: ['1:1', '3:2', '2:3'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536'],
    supportsCustomRatio: false,
    supportsCustomSize: false,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: ['auto', 'low'],
    maxImageCount: '4',
    maxReferenceImageCount: '10',
    costPerImage: '0.04000',
    currency: 'USD',
  },
  {
    code: 'gpt-image-1',
    displayName: 'GPT Image 1',
    description: 'OpenAI 标准多模态生图与参考图编辑模型',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K', '2K'],
    sizeModes: ['auto', 'pixel'],
    supportedRatios: ['1:1', '3:2', '2:3'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536'],
    supportsCustomRatio: false,
    supportsCustomSize: false,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: ['auto', 'low'],
    maxImageCount: '4',
    maxReferenceImageCount: '10',
    costPerImage: '0.04000',
    currency: 'USD',
  },
  {
    code: 'gpt-image-1-mini',
    displayName: 'GPT Image 1 Mini',
    description: '轻量高速版生图模型，适合高频低成本出图',
    taskTypes: ['text_to_image', 'image_edit'],
    baseResolution: ['1K'],
    sizeModes: ['auto', 'pixel'],
    supportedRatios: ['1:1', '3:2', '2:3'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536'],
    supportsCustomRatio: false,
    supportsCustomSize: false,
    quality: ['auto', 'low', 'medium', 'high'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: ['auto', 'opaque', 'transparent'],
    supportsOutputCompression: true,
    moderation: ['auto', 'low'],
    maxImageCount: '4',
    maxReferenceImageCount: '5',
    costPerImage: '0.01500',
    currency: 'USD',
  },
  {
    code: 'flux-1.1-pro',
    displayName: 'FLUX 1.1 Pro (兼容网关)',
    description: '中转网关兼容生图模型（自动屏蔽不支持的审核与透明背景参数）',
    taskTypes: ['text_to_image'],
    baseResolution: ['1K', '2K'],
    sizeModes: ['ratio', 'pixel'],
    supportedRatios: ['1:1', '16:9', '9:16', '4:3', '3:4'],
    supportedPixelSizes: ['1024x1024', '1536x1024', '1024x1536'],
    supportsCustomRatio: false,
    supportsCustomSize: false,
    quality: ['auto'],
    outputFormat: ['png', 'jpeg', 'webp'],
    supportedBackgrounds: [],
    supportsOutputCompression: false,
    moderation: [],
    maxImageCount: '1',
    maxReferenceImageCount: '0',
    costPerImage: '0.04000',
    currency: 'USD',
  },
]

export const IMAGE_ADAPTER_PROFILES: Record<string, ImageAdapterCapabilityProfile> = {
  openai_compatible: {
    adapterType: 'openai_compatible',
    label: 'OpenAI 兼容接口',
    defaultBaseUrl: 'https://api.openai.com/v1',
    baseUrlHint: '官方或兼容中转网关请填写到 /v1；若上游中转不支持 moderation，可将审核等级留空。',
    allowedSizeModes: ['auto', 'ratio', 'pixel'],
    supportsQualityParam: true,
    supportsCustomRatioToggle: true,
    supportsPixelBounds: true,
    supportsBackgroundParam: true,
    supportsCompressionToggle: true,
    supportsModerationParam: true,
    capabilityBanner: '当前账号为 OpenAI 兼容协议：完整开放尺寸模式、质量档位、透明背景与可选审核等级（中转不支持审核时清空审核项即可避免报错）。',
    presets: OPENAI_IMAGE_PRESETS,
  },
  openrouter: {
    adapterType: 'openrouter',
    label: 'OpenRouter 聚合网关',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    baseUrlHint: 'OpenRouter 统一填写 https://openrouter.ai/api/v1。',
    allowedSizeModes: ['auto', 'ratio', 'pixel'],
    supportsQualityParam: true,
    supportsCustomRatioToggle: false,
    supportsPixelBounds: true,
    supportsBackgroundParam: false,
    supportsCompressionToggle: false,
    supportsModerationParam: false,
    capabilityBanner: '当前账号为 OpenRouter 聚合协议：已自动隐藏上游不支持的透明背景、输出压缩与审核等级开关，避免无效参数导致请求报错。',
    presets: [
      {
        code: 'black-forest-labs/flux.2-pro',
        displayName: 'FLUX.2 Pro',
        description: 'OpenRouter 高画质商业级文生图/参考图模型',
        taskTypes: ['text_to_image', 'image_edit'],
        baseResolution: ['1K', '2K'],
        sizeModes: ['ratio'],
        supportedRatios: ['1:1', '16:9', '9:16', '4:3', '3:4'],
        supportedPixelSizes: ['1024x1024'],
        supportsCustomRatio: false,
        supportsCustomSize: false,
        quality: ['auto'],
        outputFormat: ['png', 'webp'],
        supportedBackgrounds: [],
        supportsOutputCompression: false,
        moderation: [],
        maxImageCount: '1',
        maxReferenceImageCount: '4',
        costPerImage: '0.05000',
        currency: 'USD',
      },
    ],
  },
  gemini_banana: {
    adapterType: 'gemini_banana',
    label: 'Gemini Banana 原生生图',
    defaultBaseUrl: 'https://api.mikiko.cc/antigravity',
    baseUrlHint: 'AGY 分组推荐填写 https://api.mikiko.cc/antigravity；Gemini 原生或聚合分组填写 https://api.mikiko.cc。',
    allowedSizeModes: ['ratio'],
    supportsQualityParam: false,
    supportsCustomRatioToggle: false,
    supportsPixelBounds: false,
    supportsBackgroundParam: false,
    supportsCompressionToggle: false,
    supportsModerationParam: false,
    capabilityBanner: '当前账号为 Gemini Banana 原生协议：仅按官方画幅比例 + 1K/2K/4K 分辨率出图，已自动隐藏像素宽高、透明背景、压缩质量与审核等级等不支持字段。',
    presets: [],
  },
  qwen_image: {
    adapterType: 'qwen_image',
    label: '阿里百炼 Qwen / 万相原生生图',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com',
    baseUrlHint: '支持标准 https://dashscope.aliyuncs.com 或百炼业务空间地址 https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com，适配器自动拼接原生多模态路径。',
    allowedSizeModes: ['auto', 'pixel'],
    supportsQualityParam: false,
    supportsCustomRatioToggle: false,
    supportsPixelBounds: true,
    supportsBackgroundParam: false,
    supportsCompressionToggle: false,
    supportsModerationParam: false,
    capabilityBanner: '当前账号为阿里百炼原生生图协议（完整支持通义千问 Qwen Image 3.0/2.1/2.0 与通义万相 Wan 2.7/2.6 Image 系列）：按像素尺寸或自动尺寸控制画面，已自动隐藏不适用开关。',
    presets: [],
  },
  seedream_image: {
    adapterType: 'seedream_image',
    label: '火山方舟 Seedream 原生生图',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com',
    baseUrlHint: '填写火山方舟根地址 https://ark.cn-beijing.volces.com，不要重复拼接 /api/v3。',
    allowedSizeModes: ['pixel'],
    supportsQualityParam: false,
    supportsCustomRatioToggle: false,
    supportsPixelBounds: true,
    supportsBackgroundParam: false,
    supportsCompressionToggle: true,
    supportsModerationParam: false,
    capabilityBanner: '当前账号为火山方舟 Seedream 原生协议：按精确像素尺寸与分辨率档位出图，已自动隐藏透明背景、自定义比例与审核等级等无关字段。',
    presets: [],
  },
}

export function getImageAdapterProfile(adapterType: string): ImageAdapterCapabilityProfile {
  return IMAGE_ADAPTER_PROFILES[adapterType] ?? IMAGE_ADAPTER_PROFILES.openai_compatible!
}

export function allowedImageTaskOptions(adapterType: string) {
  void adapterType
  return adminTaskTypeOptions
}

export type VideoDurationMode = 'discrete' | 'range'

export type VideoModelPreset = {
  code: string
  displayName: string
  description: string
  taskTypes: string[]
  durationMode?: VideoDurationMode
  durationMin?: number
  durationMax?: number
  durations: string[]
  resolutionDurations?: Record<string, number[]>
  resolutions: string[]
  ratios: string[]
  audioModes: string[]
  providerMaxN: number
  promptMaxRunes: number
  inputFormats: string[]
  inputMaxMB: number
  maxRefImages?: number
  maxRefVideos?: number
  maxRefAudios?: number
  videoMaxMB?: number
  rateRows: Record<string, { primary: string; secondary: string }>
  freeImageCount?: number
  extraImageCNY?: string
}

export type VideoAdapterCapabilityProfile = {
  adapter: 'bailian' | 'seedance' | 'minimax' | 'gasic'
  label: string
  defaultBaseUrl: string
  baseUrlHint: string
  supportedTaskTypes: string[]
  durationOptions: string[]
  resolutionOptions: string[]
  ratioOptions: string[]
  audioOptions: Array<{ value: string; label: string }>
  inputFormatOptions: string[]
  supportsNativeBatchN: boolean
  capabilityBanner: string
  presets: VideoModelPreset[]
}

const ALL_SIX_VIDEO_TASKS = [
  'text_to_video',
  'image_to_video',
  'first_last_frame_to_video',
  'reference_to_video',
  'video_edit',
  'video_extend',
]

const MODERN_IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff', 'gif', 'heic', 'heif']

export const VIDEO_ADAPTER_PROFILES: Record<string, VideoAdapterCapabilityProfile> = {
  bailian: {
    adapter: 'bailian',
    label: '阿里百炼 · HappyWan / 通义万相 3.0 ~ 2.1',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/api/v1',
    baseUrlHint:
      '标准模型填写 https://dashscope.aliyuncs.com/api/v1；HappyWan / 万相 3.0 / 万相 2.7 业务空间模型推荐填写专属空间域名 https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com。',
    supportedTaskTypes: ALL_SIX_VIDEO_TASKS,
    durationOptions: ['3', '4', '5', '10', '15', '30', '45'],
    resolutionOptions: ['480p', '720p', '1080p', '4k'],
    ratioOptions: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
    audioOptions: [
      { value: 'silent', label: '静音输出' },
      { value: 'generated', label: 'AI 音画同生' },
    ],
    inputFormatOptions: MODERN_IMAGE_FORMATS,
    supportsNativeBatchN: false,
    capabilityBanner:
      '阿里百炼适配器已完整对齐官方三代协议：HappyWan（2~45s 全模态 + 4K + 视频编辑/延长）、万相 3.0（2~30s 30fps 全模态）、万相 2.7（2~15s 新版 media 协议）以及万相 2.6/2.5/2.2/2.1 系列，按视频秒数（CNY/秒）计费。',
    presets: [
      {
        code: 'happywan-prime',
        displayName: 'HappyWan Prime 优速旗舰版 (4K/45s)',
        description: '阿里 All-in-One 全能视频优速旗舰版：支持 2~45s 连续时长、480P~4K（含 HDR）、文/图/首尾帧/多模态参考/视频编辑/视频延长全任务',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 2,
        durationMax: 45,
        durations: ['5', '10', '15', '30', '45'],
        resolutions: ['480p', '720p', '1080p', '4k'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 25000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 50,
        maxRefVideos: 10,
        maxRefAudios: 10,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '0.45000', secondary: '0.27000' },
          '720p': { primary: '0.90000', secondary: '0.54000' },
          '1080p': { primary: '1.80000', secondary: '1.08000' },
          '4k': { primary: '3.30000', secondary: '1.98000' },
        },
      },
      {
        code: 'happywan-prime-us',
        displayName: 'HappyWan Prime 美区/国际优速版 (4K/45s)',
        description: 'HappyWan Prime 美国（弗吉尼亚）地域专属模型标识：能力对齐 Prime 旗舰版（2~45s、480P~4K 全模态生成与视频编辑/延长）',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 2,
        durationMax: 45,
        durations: ['5', '10', '15', '30', '45'],
        resolutions: ['480p', '720p', '1080p', '4k'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 25000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 50,
        maxRefVideos: 10,
        maxRefAudios: 10,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '0.49584', secondary: '0.29750' },
          '720p': { primary: '0.99168', secondary: '0.59501' },
          '1080p': { primary: '1.98335', secondary: '1.19001' },
          '4k': { primary: '3.63614', secondary: '2.18169' },
        },
      },
      {
        code: 'happywan',
        displayName: 'HappyWan 标准全能版 (45s 全模态)',
        description: '高性价比 All-in-One 全能参考视频标准版：支持 2~45s 连续时长、480P/720P/1080P、全模态参考及视频编辑与延长（不含 4K）',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 2,
        durationMax: 45,
        durations: ['5', '10', '15', '30', '45'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 25000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 50,
        maxRefVideos: 10,
        maxRefAudios: 10,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '0.30000', secondary: '0.30000' },
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.20000', secondary: '1.20000' },
        },
      },
      {
        code: 'wan3.0-video-prime',
        displayName: '通义万相 3.0 Video Prime 优速版 (30s)',
        description: '万相 3.0 All-in-One 优速版：支持 2~30s 连续时长、30fps 帧率、原生台词/BGM/音效与视频编辑延长（480P/720P/1080P）',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 2,
        durationMax: 30,
        durations: ['5', '10', '15', '30'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 5000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 20,
        maxRefImages: 20,
        maxRefVideos: 10,
        maxRefAudios: 10,
        videoMaxMB: 100,
        rateRows: {
          '480p': { primary: '0.45000', secondary: '0.45000' },
          '720p': { primary: '0.90000', secondary: '0.90000' },
          '1080p': { primary: '1.80000', secondary: '1.80000' },
        },
      },
      {
        code: 'wan3.0-video',
        displayName: '通义万相 3.0 Video 标准全能版 (30s)',
        description: '万相 3.0 All-in-One 标准版：支持 2~30s 连续时长、30fps、文/图/首尾帧/多模态参考/视频编辑与延长（480P/720P/1080P）',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 2,
        durationMax: 30,
        durations: ['5', '10', '15', '30'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 5000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 20,
        maxRefImages: 20,
        maxRefVideos: 10,
        maxRefAudios: 10,
        videoMaxMB: 100,
        rateRows: {
          '480p': { primary: '0.30000', secondary: '0.30000' },
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.20000', secondary: '1.20000' },
        },
      },
      {
        code: 'wan2.7-t2v',
        displayName: '通义万相 Wan 2.7 文生视频',
        description: '万相 2.7 新协议文生视频：文戏情感与动作张力升级，支持 2~15s 连续时长与 720P/1080P 原生有声视频',
        taskTypes: ['text_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['generated'],
        providerMaxN: 1,
        promptMaxRunes: 5000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        rateRows: {
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.7-i2v',
        displayName: '通义万相 Wan 2.7 图生视频 (首尾帧/续写)',
        description: '万相 2.7 新协议图生视频：支持首帧生视频、首尾帧过渡与首段视频续写（2~15s，720P/1080P 原生有声）',
        taskTypes: ['image_to_video', 'first_last_frame_to_video', 'video_extend'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['720p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['generated'],
        providerMaxN: 1,
        promptMaxRunes: 5000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        videoMaxMB: 100,
        rateRows: {
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.7-r2v',
        displayName: '通义万相 Wan 2.7 多主体参考生视频',
        description: '万相 2.7 新协议参考生视频：支持最多 5 个图/视频混合参考及角色音色绑定（2~15s，720P/1080P）',
        taskTypes: ['reference_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['generated'],
        providerMaxN: 1,
        promptMaxRunes: 5000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        maxRefImages: 5,
        maxRefVideos: 5,
        maxRefAudios: 1,
        videoMaxMB: 100,
        rateRows: {
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.7-videoedit',
        displayName: '通义万相 Wan 2.7 指令视频编辑',
        description: '自然语言指令局部或全局视频重绘、参考图替换视频元素及运镜特效复刻（720P/1080P）',
        taskTypes: ['video_edit'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 10,
        durations: ['5', '10'],
        resolutions: ['720p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 5000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        maxRefImages: 3,
        maxRefVideos: 1,
        maxRefAudios: 0,
        videoMaxMB: 100,
        rateRows: {
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.6-t2v',
        displayName: '通义万相 Wan 2.6 文生视频',
        description: '智能分镜调度多镜头叙事文生视频，支持 2~15s 连续整数时长与 720P/1080P 音画输出',
        taskTypes: ['text_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 1500,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        rateRows: {
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.6-i2v',
        displayName: '通义万相 Wan 2.6 首帧图生视频',
        description: '高质量首帧驱动图生视频模型，支持多人稳定对话音画同步与 2~15s 连续时长（720P/1080P）',
        taskTypes: ['image_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['720p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 1500,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        rateRows: {
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.6-i2v-flash',
        displayName: '通义万相 Wan 2.6 图生视频极速版',
        description: '低延迟高性价比首帧图生视频模型，官方支持 2~15s 连续时长与 720P/1080P 输出（不含 480P）',
        taskTypes: ['image_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['720p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 1500,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        rateRows: {
          '720p': { primary: '0.30000', secondary: '0.30000' },
          '1080p': { primary: '0.50000', secondary: '0.50000' },
        },
      },
      {
        code: 'wan2.6-r2v',
        displayName: '通义万相 Wan 2.6 多主体参考生视频',
        description: '支持角色/道具多参考素材锁定形象与音色一致性的漫剧模型（2~10s，720P/1080P）',
        taskTypes: ['reference_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 10,
        durations: ['5', '10'],
        resolutions: ['720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 1500,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        maxRefImages: 5,
        maxRefVideos: 3,
        maxRefAudios: 0,
        videoMaxMB: 100,
        rateRows: {
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.6-r2v-flash',
        displayName: '通义万相 Wan 2.6 参考生视频极速版',
        description: '高性价比多角色参考合拍模型，单价减半（2~10s，720P/1080P）',
        taskTypes: ['reference_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 10,
        durations: ['5', '10'],
        resolutions: ['720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 1500,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        maxRefImages: 5,
        maxRefVideos: 3,
        maxRefAudios: 0,
        videoMaxMB: 100,
        rateRows: {
          '720p': { primary: '0.30000', secondary: '0.30000' },
          '1080p': { primary: '0.50000', secondary: '0.50000' },
        },
      },
      {
        code: 'wan2.5-t2v-preview',
        displayName: '通义万相 Wan 2.5 文生视频预览版',
        description: '经典高稳定度有声文生视频模型（5s/10s，480P/720P/1080P）',
        taskTypes: ['text_to_video'],
        durationMode: 'discrete',
        durations: ['5', '10'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 1500,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        rateRows: {
          '480p': { primary: '0.30000', secondary: '0.30000' },
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.5-i2v-preview',
        displayName: '通义万相 Wan 2.5 图生视频预览版',
        description: '经典有声首帧图生视频模型（5s/10s，480P/720P/1080P）',
        taskTypes: ['image_to_video'],
        durationMode: 'discrete',
        durations: ['5', '10'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 1500,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 20,
        rateRows: {
          '480p': { primary: '0.30000', secondary: '0.30000' },
          '720p': { primary: '0.60000', secondary: '0.60000' },
          '1080p': { primary: '1.00000', secondary: '1.00000' },
        },
      },
      {
        code: 'wan2.2-kf2v-flash',
        displayName: '通义万相 Wan 2.2 首尾帧极速版',
        description: '高性价比首尾帧过渡专用模型（固定 5s 静音，480P 仅 0.10 元/秒）',
        taskTypes: ['first_last_frame_to_video'],
        durationMode: 'discrete',
        durations: ['5'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 800,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 10,
        rateRows: {
          '480p': { primary: '0.10000', secondary: '0.10000' },
          '720p': { primary: '0.20000', secondary: '0.20000' },
          '1080p': { primary: '0.48000', secondary: '0.48000' },
        },
      },
      {
        code: 'wan2.2-t2v-plus',
        displayName: '通义万相 Wan 2.2 文生视频 Plus',
        description: '影视级物理动态静音文生视频模型（固定 5s，支持 480P/1080P）',
        taskTypes: ['text_to_video'],
        durationMode: 'discrete',
        durations: ['5'],
        resolutions: ['480p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 800,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 10,
        rateRows: {
          '480p': { primary: '0.14000', secondary: '0.14000' },
          '1080p': { primary: '0.70000', secondary: '0.70000' },
        },
      },
      {
        code: 'wan2.2-i2v-flash',
        displayName: '通义万相 Wan 2.2 图生视频极速版',
        description: '超低成本静音首帧图生视频模型（固定 5s，480P/720P/1080P）',
        taskTypes: ['image_to_video'],
        durationMode: 'discrete',
        durations: ['5'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 800,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 10,
        rateRows: {
          '480p': { primary: '0.10000', secondary: '0.10000' },
          '720p': { primary: '0.20000', secondary: '0.20000' },
          '1080p': { primary: '0.48000', secondary: '0.48000' },
        },
      },
      {
        code: 'wan2.2-i2v-plus',
        displayName: '通义万相 Wan 2.2 图生视频 Plus',
        description: '高细节静音首帧图生视频模型（固定 5s，支持 480P/1080P）',
        taskTypes: ['image_to_video'],
        durationMode: 'discrete',
        durations: ['5'],
        resolutions: ['480p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 800,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 10,
        rateRows: {
          '480p': { primary: '0.14000', secondary: '0.14000' },
          '1080p': { primary: '0.70000', secondary: '0.70000' },
        },
      },
      {
        code: 'wanx2.1-t2v-turbo',
        displayName: '通义万相 2.1 文生视频 Turbo',
        description: '经典轻量静音文生视频模型（固定 5s，480P/720P）',
        taskTypes: ['text_to_video'],
        durationMode: 'discrete',
        durations: ['5'],
        resolutions: ['480p', '720p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 800,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 10,
        rateRows: {
          '480p': { primary: '0.24000', secondary: '0.24000' },
          '720p': { primary: '0.24000', secondary: '0.24000' },
        },
      },
      {
        code: 'wanx2.1-i2v-turbo',
        displayName: '通义万相 2.1 图生视频 Turbo',
        description: '经典轻量静音图生视频模型（支持 3/4/5s，480P/720P）',
        taskTypes: ['image_to_video'],
        durationMode: 'discrete',
        durations: ['3', '4', '5'],
        resolutions: ['480p', '720p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 800,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 10,
        rateRows: {
          '480p': { primary: '0.24000', secondary: '0.24000' },
          '720p': { primary: '0.24000', secondary: '0.24000' },
        },
      },
      {
        code: 'wanx2.1-kf2v-plus',
        displayName: '通义万相 2.1 首尾帧 Plus',
        description: '经典高细节首尾帧过渡模型（固定 5s 静音，720P）',
        taskTypes: ['first_last_frame_to_video'],
        durationMode: 'discrete',
        durations: ['5'],
        resolutions: ['720p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 800,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp'],
        inputMaxMB: 10,
        rateRows: {
          '720p': { primary: '0.70000', secondary: '0.70000' },
        },
      },
    ],
  },
  seedance: {
    adapter: 'seedance',
    label: '字节火山方舟 · Doubao Seedance 2.6 ~ 1.0',
    defaultBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    baseUrlHint:
      '火山方舟视频生成地址为 https://ark.cn-beijing.volces.com/api/v3；使用模型前请确保火山控制台已开通对应模型服务。',
    supportedTaskTypes: ALL_SIX_VIDEO_TASKS,
    durationOptions: ['4', '5', '8', '10', '12', '15', '20', '30'],
    resolutionOptions: ['480p', '720p', '1080p', '4k'],
    ratioOptions: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
    audioOptions: [
      { value: 'silent', label: '静音输出' },
      { value: 'generated', label: 'AI 音画同生' },
    ],
    inputFormatOptions: MODERN_IMAGE_FORMATS,
    supportsNativeBatchN: false,
    capabilityBanner:
      '字节火山 Seedance 完整覆盖 2.6 / 2.6-Flash / 2.5 / 2.5-Flash（4~30s 连贯直出 + 全模态参考/编辑/延长）与 2.0 / Fast / Mini（4~15s），采用百万视频 Token（CNY/百万 Token）计费。',
    presets: [
      {
        code: 'doubao-seedance-2-6-261215',
        displayName: '豆包 Seedance 2.6 旗舰版 (4K/30s)',
        description: '字节最新一代全模态音画旗舰：支持 4~30s 连贯直出、720p/1080p/4K（10bit HDR，无 480p）、最多 30 图 + 10 视频 + 10 音频参考及视频编辑/延长',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 4,
        durationMax: 30,
        durations: ['5', '10', '15', '30'],
        resolutions: ['720p', '1080p', '4k'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 30,
        maxRefVideos: 10,
        maxRefAudios: 10,
        videoMaxMB: 200,
        rateRows: {
          '720p': { primary: '70.00000', secondary: '42.00000' },
          '1080p': { primary: '77.00000', secondary: '46.00000' },
          '4k': { primary: '31.00000', secondary: '19.00000' },
        },
      },
      {
        code: 'doubao-seedance-2-6-flash-261215',
        displayName: '豆包 Seedance 2.6 Flash 极速版 (1080p/30s)',
        description: '新一代高性价比全模态音画极速版：支持 4~30s、480p/720p/1080p（不含 4K）、最多 10 图 + 5 视频 + 5 音频参考及视频编辑/延长',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 4,
        durationMax: 30,
        durations: ['5', '10', '15', '30'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 10,
        maxRefVideos: 5,
        maxRefAudios: 5,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '31.00000', secondary: '19.00000' },
          '720p': { primary: '28.00000', secondary: '17.00000' },
          '1080p': { primary: '25.00000', secondary: '15.00000' },
        },
      },
      {
        code: 'doubao-seedance-2-5-260628',
        displayName: '豆包 Seedance 2.5 旗舰音画版 (4K/30s)',
        description: '字节主力全模态音画同生旗舰：支持 4~30s 连续时长、480p/720p/1080p/4K 全分辨率、30 图 + 10 视频 + 10 音频参考及视频编辑/延长',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 4,
        durationMax: 30,
        durations: ['5', '10', '15', '30'],
        resolutions: ['480p', '720p', '1080p', '4k'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 30,
        maxRefVideos: 10,
        maxRefAudios: 10,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '70.00000', secondary: '42.00000' },
          '720p': { primary: '70.00000', secondary: '42.00000' },
          '1080p': { primary: '77.00000', secondary: '46.00000' },
          '4k': { primary: '31.00000', secondary: '19.00000' },
        },
      },
      {
        code: 'doubao-seedance-2-5-flash-261115',
        displayName: '豆包 Seedance 2.5 Flash 极速版 (30s)',
        description: 'Seedance 2.5 高速版：支持 4~30s 连续时长、480p/720p 输出与全模态参考/编辑/延长（不含 1080p/4K）',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 4,
        durationMax: 30,
        durations: ['5', '10', '15', '30'],
        resolutions: ['480p', '720p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 10,
        maxRefVideos: 5,
        maxRefAudios: 5,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '46.00000', secondary: '28.00000' },
          '720p': { primary: '46.00000', secondary: '28.00000' },
        },
      },
      {
        code: 'doubao-seedance-2-0-260128',
        displayName: '豆包 Seedance 2.0 专业版 (4K/15s)',
        description: '电影级运镜与光影质感：支持 4~15s 连续时长、480p/720p/1080p/4K、最多 9 图 + 3 视频 + 3 音频全模态参考与编辑延长',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 4,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['480p', '720p', '1080p', '4k'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '46.00000', secondary: '28.00000' },
          '720p': { primary: '46.00000', secondary: '28.00000' },
          '1080p': { primary: '51.00000', secondary: '31.00000' },
          '4k': { primary: '26.00000', secondary: '16.00000' },
        },
      },
      {
        code: 'doubao-seedance-2-0-fast-260128',
        displayName: '豆包 Seedance 2.0 Fast 极速版 (15s)',
        description: '高速全模态推理版：支持 4~15s 连续时长、480p/720p（官方不支持 1080p/4K）、首尾帧及多模态参考生视频',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 4,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['480p', '720p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '37.00000', secondary: '22.00000' },
          '720p': { primary: '37.00000', secondary: '22.00000' },
        },
      },
      {
        code: 'doubao-seedance-2-0-mini-260615',
        displayName: '豆包 Seedance 2.0 Mini 轻量普惠版 (15s)',
        description: '超低单价全模态音画模型：支持 4~15s 连续时长与 480p/720p 输出，适合大规模漫剧试片与批量分镜',
        taskTypes: ALL_SIX_VIDEO_TASKS,
        durationMode: 'range',
        durationMin: 4,
        durationMax: 15,
        durations: ['5', '10', '15'],
        resolutions: ['480p', '720p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: MODERN_IMAGE_FORMATS,
        inputMaxMB: 30,
        maxRefImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        videoMaxMB: 200,
        rateRows: {
          '480p': { primary: '23.00000', secondary: '14.00000' },
          '720p': { primary: '23.00000', secondary: '14.00000' },
        },
      },
      {
        code: 'doubao-seedance-1-5-pro-251215',
        displayName: '豆包 Seedance 1.5 Pro 经典有声版',
        description: '经典有声文生/首尾帧图生视频模型（4~12s，480p/720p/1080p）',
        taskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video'],
        durationMode: 'range',
        durationMin: 4,
        durationMax: 12,
        durations: ['4', '5', '8', '10', '12'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff', 'gif'],
        inputMaxMB: 30,
        rateRows: {
          '480p': { primary: '16.00000', secondary: '16.00000' },
          '720p': { primary: '16.00000', secondary: '16.00000' },
          '1080p': { primary: '16.00000', secondary: '16.00000' },
        },
      },
      {
        code: 'doubao-seedance-1-0-pro-250528',
        displayName: '豆包 Seedance 1.0 Pro 经典静音版',
        description: '初代高稳定静音文生/首尾帧图生视频模型（2~12s，480p/720p/1080p）',
        taskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 12,
        durations: ['5', '10'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff', 'gif'],
        inputMaxMB: 30,
        rateRows: {
          '480p': { primary: '15.00000', secondary: '15.00000' },
          '720p': { primary: '15.00000', secondary: '15.00000' },
          '1080p': { primary: '15.00000', secondary: '15.00000' },
        },
      },
      {
        code: 'doubao-seedance-1-0-pro-fast-251015',
        displayName: '豆包 Seedance 1.0 Pro Fast 轻量版',
        description: '低延迟静音文生/首帧图生视频模型（2~12s，480p/720p/1080p）',
        taskTypes: ['text_to_video', 'image_to_video'],
        durationMode: 'range',
        durationMin: 2,
        durationMax: 12,
        durations: ['5', '10'],
        resolutions: ['480p', '720p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff', 'gif'],
        inputMaxMB: 30,
        rateRows: {
          '480p': { primary: '4.20000', secondary: '4.20000' },
          '720p': { primary: '4.20000', secondary: '4.20000' },
          '1080p': { primary: '4.20000', secondary: '4.20000' },
        },
      },
    ],
  },
  minimax: {
    adapter: 'minimax',
    label: 'MiniMax · 海螺视频 (H3 V2 全系 / Hailuo V1 全系)',
    defaultBaseUrl: 'https://api.minimaxi.com',
    baseUrlHint:
      '国内站填写 https://api.minimaxi.com 或 https://api.minimax.cn；适配器自动分流 V2 多模态有声接口（MiniMax-H3 / Highspeed / Lite / Max）与 V1 导演运镜/主体参考接口（Hailuo 2.3 / 02 / Director / S2V）。',
    supportedTaskTypes: [
      'text_to_video',
      'image_to_video',
      'first_last_frame_to_video',
      'reference_to_video',
    ],
    durationOptions: ['4', '5', '6', '8', '10', '12', '15'],
    resolutionOptions: ['480p', '720p', '768p', '1080p', '2k'],
    ratioOptions: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
    audioOptions: [
      { value: 'silent', label: '静音输出' },
      { value: 'generated', label: '原生音频生成' },
    ],
    inputFormatOptions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
    supportsNativeBatchN: false,
    capabilityBanner:
      'MiniMax 适配器已严格对齐 V2 官方规格（H3 支持 768P/2K 4~15s；Highspeed/Lite 支持 480P/768P 4~15s；H3-Max 支持 480P/768P 5~15s，全系支持多模态参考）及 V1 Hailuo 2.3 / 02 / Director / S2V（自动执行 1080P 仅 6s 约束）。',
    presets: [
      {
        code: 'MiniMax-H3',
        displayName: '海螺 MiniMax H3 2K 旗舰版',
        description: 'V2 画质优先旗舰模型：支持 4~15s 连续时长、768P/2K 输出（无 1080P）、文/图/首尾帧/多模态参考（9图+3视频+3音频）与原生音画同生',
        taskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video', 'reference_to_video'],
        durationMode: 'range',
        durationMin: 4,
        durationMax: 15,
        durations: ['5', '6', '10', '15'],
        resolutions: ['768p', '2k'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 7000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
        inputMaxMB: 30,
        maxRefImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        videoMaxMB: 50,
        rateRows: {
          '768p': { primary: '0.50000', secondary: '0.50000' },
          '2k': { primary: '0.80000', secondary: '0.80000' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.20000',
      },
      {
        code: 'MiniMax-H3-Highspeed',
        displayName: '海螺 MiniMax H3 Highspeed 高速均衡版',
        description: 'V2 兼顾画质与速度主力模型：支持 4~15s 连续时长、480P/768P 输出、全任务类型（含多模态参考）与原生音频',
        taskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video', 'reference_to_video'],
        durationMode: 'range',
        durationMin: 4,
        durationMax: 15,
        durations: ['5', '6', '10', '15'],
        resolutions: ['480p', '768p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 7000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
        inputMaxMB: 30,
        maxRefImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        videoMaxMB: 50,
        rateRows: {
          '480p': { primary: '0.26000', secondary: '0.26000' },
          '768p': { primary: '0.40000', secondary: '0.40000' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.20000',
      },
      {
        code: 'MiniMax-H3-Lite',
        displayName: '海螺 MiniMax H3 Lite 普惠轻量版',
        description: 'V2 超低成本多模态有声版：支持 4~15s 连续时长、480P/768P 与多模态参考（R2V 需指定具体比例，不支持 adaptive）',
        taskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video', 'reference_to_video'],
        durationMode: 'range',
        durationMin: 4,
        durationMax: 15,
        durations: ['5', '6', '10', '15'],
        resolutions: ['480p', '768p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 7000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
        inputMaxMB: 30,
        maxRefImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        videoMaxMB: 50,
        rateRows: {
          '480p': { primary: '0.16000', secondary: '0.16000' },
          '768p': { primary: '0.26000', secondary: '0.26000' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.13000',
      },
      {
        code: 'MiniMax-H3-Max',
        displayName: '海螺 MiniMax H3 Max 多素材增强版',
        description: 'V2 多模态深度创作增强模型：官方支持 5~15s 连续时长（不含 4s）、480P/768P 输出、图片/视频/音频全模态参考（前 2 张图免费）',
        taskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video', 'reference_to_video'],
        durationMode: 'range',
        durationMin: 5,
        durationMax: 15,
        durations: ['5', '6', '10', '15'],
        resolutions: ['480p', '768p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'],
        audioModes: ['silent', 'generated'],
        providerMaxN: 1,
        promptMaxRunes: 7000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'],
        inputMaxMB: 30,
        maxRefImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        videoMaxMB: 50,
        rateRows: {
          '480p': { primary: '0.33000', secondary: '0.37000' },
          '768p': { primary: '0.50000', secondary: '0.97000' },
        },
        freeImageCount: 2,
        extraImageCNY: '0.50000',
      },
      {
        code: 'MiniMax-Hailuo-2.3',
        displayName: '海螺 Hailuo 2.3 导演运镜版 (V1)',
        description: '支持 15 种 [推进]/[拉远]/[环绕] 相机运镜语法（768P 支持 6s/10s，1080P 官方仅支持 6s，静音输出）',
        taskTypes: ['text_to_video', 'image_to_video'],
        durationMode: 'discrete',
        durations: ['6', '10'],
        resolutionDurations: { '768p': [6, 10], '1080p': [6] },
        resolutions: ['768p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
        inputMaxMB: 20,
        rateRows: {
          '768p': { primary: '0.40000', secondary: '0.40000' },
          '1080p': { primary: '0.58333', secondary: '0.58333' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.00000',
      },
      {
        code: 'MiniMax-Hailuo-2.3-Fast',
        displayName: '海螺 Hailuo 2.3 Fast 图生极速版 (V1)',
        description: '高性价比图生视频运镜极速版（官方仅支持图生视频：768P 6s/10s，1080P 仅 6s，静音输出）',
        taskTypes: ['image_to_video'],
        durationMode: 'discrete',
        durations: ['6', '10'],
        resolutionDurations: { '768p': [6, 10], '1080p': [6] },
        resolutions: ['768p', '1080p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
        inputMaxMB: 20,
        rateRows: {
          '768p': { primary: '0.22500', secondary: '0.22500' },
          '1080p': { primary: '0.38500', secondary: '0.38500' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.00000',
      },
      {
        code: 'MiniMax-Hailuo-02',
        displayName: '海螺 Hailuo 02 经典首尾帧版 (V1)',
        description: '经典高稳定性物理动态与首尾帧过渡模型（768P 支持 6s/10s，1080P 官方仅支持 6s，静音输出）',
        taskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video'],
        durationMode: 'discrete',
        durations: ['6', '10'],
        resolutionDurations: { '768p': [6, 10], '1080p': [6] },
        resolutions: ['768p', '1080p'],
        ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
        inputMaxMB: 20,
        rateRows: {
          '768p': { primary: '0.40000', secondary: '0.40000' },
          '1080p': { primary: '0.58333', secondary: '0.58333' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.00000',
      },
      {
        code: 'T2V-01-Director',
        displayName: '海螺 T2V-01-Director 导演文生版 (V1)',
        description: '初代导演级镜头控制文生视频模型（固定 6s，720P 静音输出）',
        taskTypes: ['text_to_video'],
        durationMode: 'discrete',
        durations: ['6'],
        resolutions: ['720p'],
        ratios: ['16:9'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
        inputMaxMB: 20,
        rateRows: {
          '720p': { primary: '0.50000', secondary: '0.50000' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.00000',
      },
      {
        code: 'I2V-01-Director',
        displayName: '海螺 I2V-01-Director 导演图生版 (V1)',
        description: '初代导演级镜头控制首帧图生视频模型（固定 6s，720P 静音输出）',
        taskTypes: ['image_to_video'],
        durationMode: 'discrete',
        durations: ['6'],
        resolutions: ['720p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
        inputMaxMB: 20,
        rateRows: {
          '720p': { primary: '0.50000', secondary: '0.50000' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.00000',
      },
      {
        code: 'I2V-01-live',
        displayName: '海螺 I2V-01-live 二次元角色动态版 (V1)',
        description: '专为二次元插画、漫画与 Live2D 角色表情动态优化的图生视频模型（固定 6s，720P 静音输出）',
        taskTypes: ['image_to_video'],
        durationMode: 'discrete',
        durations: ['6'],
        resolutions: ['720p'],
        ratios: ['adaptive'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
        inputMaxMB: 20,
        rateRows: {
          '720p': { primary: '0.50000', secondary: '0.50000' },
        },
        freeImageCount: 5,
        extraImageCNY: '0.00000',
      },
      {
        code: 'S2V-01',
        displayName: '海螺 S2V-01 单主体人物参考版 (V1)',
        description: '基于单张人物面部主体图片锁定角色长相一致性的参考生视频模型（固定 6s，720P 静音输出）',
        taskTypes: ['reference_to_video'],
        durationMode: 'discrete',
        durations: ['6'],
        resolutions: ['720p'],
        ratios: ['16:9'],
        audioModes: ['silent'],
        providerMaxN: 1,
        promptMaxRunes: 2000,
        inputFormats: ['jpg', 'jpeg', 'png', 'webp'],
        inputMaxMB: 20,
        maxRefImages: 1,
        maxRefVideos: 0,
        maxRefAudios: 0,
        rateRows: {
          '720p': { primary: '0.75000', secondary: '0.75000' },
        },
        freeImageCount: 1,
        extraImageCNY: '0.00000',
      },
    ],
  },
  gasic: {
    adapter: 'gasic',
    label: 'GASIC 聚合中转',
    defaultBaseUrl: 'https://api.example.com',
    baseUrlHint: '填写 GASIC 兼容视频网关地址，按单次任务固定人民币费率计费。',
    supportedTaskTypes: ['text_to_video', 'image_to_video', 'first_last_frame_to_video'],
    durationOptions: ['5', '10'],
    resolutionOptions: ['480p', '720p', '1080p'],
    ratioOptions: ['16:9', '9:16', '1:1'],
    audioOptions: [
      { value: 'silent', label: '静音输出' },
      { value: 'generated', label: '生成音频' },
    ],
    inputFormatOptions: ['jpg', 'jpeg', 'png', 'webp'],
    supportsNativeBatchN: false,
    capabilityBanner: 'GASIC 中转按每次视频生成固定人民币费率计费。',
    presets: [],
  },
}

export function getVideoAdapterProfile(adapterType: string): VideoAdapterCapabilityProfile {
  return VIDEO_ADAPTER_PROFILES[adapterType] ?? VIDEO_ADAPTER_PROFILES.seedance!
}

export type EffectiveVideoModelRules = {
  supportedTaskTypes: string[]
  supportsRangeDuration: boolean
  defaultDurationMode: VideoDurationMode
  minDurationBound: number
  maxDurationBound: number
  durationOptions: string[]
  resolutionOptions: string[]
  resolutionDurations?: Record<string, number[]>
  ratioOptions: string[]
  audioOptions: Array<{ value: string; label: string }>
  supportsAudioGeneration: boolean
  supportsNativeBatchN: boolean
  inputFormatOptions: string[]
  maxRefImages: number
  maxRefVideos: number
  maxRefAudios: number
  videoMaxMB: number
  hasImageInputs: boolean
  hasVideoInputs: boolean
  hasMultiImageReferencePricing: boolean
  modelCapabilityNote: string
}

export function resolveVideoModelCapabilityRules(
  adapterType: string,
  modelCode: string,
  selectedTaskTypes: string[],
): EffectiveVideoModelRules {
  const profile = getVideoAdapterProfile(adapterType)
  const lower = modelCode.trim().toLowerCase()
  const matchedPreset = profile.presets.find((p) => p.code.toLowerCase() === lower)

  let supportedTaskTypes = matchedPreset ? [...matchedPreset.taskTypes] : [...profile.supportedTaskTypes]
  let defaultDurationMode: VideoDurationMode = matchedPreset?.durationMode ?? 'discrete'
  let minDurationBound = matchedPreset?.durationMin ?? 2
  let maxDurationBound = matchedPreset?.durationMax ?? 45
  let supportsRangeDuration = defaultDurationMode === 'range'
  let durationOptions = matchedPreset ? [...matchedPreset.durations] : [...profile.durationOptions]
  let resolutionOptions = matchedPreset ? [...matchedPreset.resolutions] : [...profile.resolutionOptions]
  let resolutionDurations = matchedPreset?.resolutionDurations
  let ratioOptions = matchedPreset ? [...matchedPreset.ratios] : [...profile.ratioOptions]
  let supportsAudioGeneration = matchedPreset
    ? matchedPreset.audioModes.includes('generated')
    : profile.audioOptions.some((a) => a.value === 'generated')
  let inputFormats = matchedPreset ? [...matchedPreset.inputFormats] : [...profile.inputFormatOptions]
  let maxRefImages = matchedPreset?.maxRefImages ?? 10
  let maxRefVideos = matchedPreset?.maxRefVideos ?? 5
  let maxRefAudios = matchedPreset?.maxRefAudios ?? 3
  let videoMaxMB = matchedPreset?.videoMaxMB ?? 100
  let modelCapabilityNote = matchedPreset?.description ?? ''

  if (!matchedPreset) {
    if (adapterType === 'bailian') {
      if (lower.startsWith('happywan-prime')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 2
        maxDurationBound = 45
        resolutionOptions = ['480p', '720p', '1080p', '4k']
        maxRefImages = 50
        maxRefVideos = 10
        maxRefAudios = 10
        videoMaxMB = 200
        modelCapabilityNote = 'HappyWan Prime 优速旗舰：支持 2~45s 连续时长、480P~4K（含 HDR）及全模态生成/视频编辑/延长。'
      } else if (lower.startsWith('happywan')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 2
        maxDurationBound = 45
        resolutionOptions = ['480p', '720p', '1080p']
        maxRefImages = 50
        maxRefVideos = 10
        maxRefAudios = 10
        videoMaxMB = 200
        modelCapabilityNote = 'HappyWan 标准版：支持 2~45s 连续时长、480P/720P/1080P 及全模态生成/视频编辑/延长（不含 4K）。'
      } else if (lower.startsWith('wan3.0')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 2
        maxDurationBound = 30
        resolutionOptions = ['480p', '720p', '1080p']
        maxRefImages = 20
        maxRefVideos = 10
        maxRefAudios = 10
        modelCapabilityNote = '万相 3.0 All-in-One 模型：支持 2~30s 连续时长、30fps 与全模态参考/编辑/延长。'
      } else if (lower.includes('-t2v')) {
        supportedTaskTypes = ['text_to_video']
        const is26Or27 = lower.startsWith('wan2.6') || lower.startsWith('wan2.7')
        supportsRangeDuration = is26Or27
        defaultDurationMode = is26Or27 ? 'range' : 'discrete'
        minDurationBound = 2
        maxDurationBound = 15
        supportsAudioGeneration = !lower.startsWith('wan2.2') && !lower.startsWith('wanx2.1') && !lower.startsWith('wan2.1')
        resolutionOptions = is26Or27 ? ['720p', '1080p'] : ['480p', '720p', '1080p']
        ratioOptions = ['16:9', '9:16', '1:1', '4:3', '3:4']
        modelCapabilityNote = '纯文生视频（T2V）专用型号，不接收参考图或视频输入，已自动隐藏多媒体输入字段。'
      } else if (lower.includes('kf2v')) {
        supportedTaskTypes = ['first_last_frame_to_video']
        supportsAudioGeneration = false
        durationOptions = ['5']
        resolutionOptions = lower.includes('2.1') ? ['720p'] : ['480p', '720p', '1080p']
        ratioOptions = ['adaptive']
        modelCapabilityNote = '首尾帧过渡（KF2V）专用型号，输出无声视频并按首帧图像自适应宽高比。'
      } else if (lower.includes('-i2v')) {
        const is27 = lower.startsWith('wan2.7')
        const is26 = lower.startsWith('wan2.6')
        supportedTaskTypes = is27 ? ['image_to_video', 'first_last_frame_to_video', 'video_extend'] : ['image_to_video']
        supportsRangeDuration = is27 || is26
        defaultDurationMode = is27 || is26 ? 'range' : 'discrete'
        minDurationBound = 2
        maxDurationBound = 15
        supportsAudioGeneration = !lower.startsWith('wan2.2') && !lower.startsWith('wanx2.1') && !lower.startsWith('wan2.1')
        resolutionOptions = is27 || is26 ? ['720p', '1080p'] : ['480p', '720p', '1080p']
        ratioOptions = ['adaptive']
        modelCapabilityNote = is27
          ? '万相 2.7 图生视频支持首帧、首尾帧与首段视频续写（2~15s，720P/1080P）。'
          : '首帧图生视频（I2V）专用型号，画面比例自动跟随输入首帧。'
      } else if (lower.includes('-r2v')) {
        supportedTaskTypes = ['reference_to_video']
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 2
        maxDurationBound = lower.startsWith('wan2.7') ? 15 : 10
        resolutionOptions = ['720p', '1080p']
        ratioOptions = ['16:9', '9:16', '1:1', '4:3', '3:4']
        maxRefImages = 5
        maxRefVideos = lower.startsWith('wan2.7') ? 5 : 3
        modelCapabilityNote = '多主体参考生视频（R2V）专用型号，支持锁定角色形象与声音一致性。'
      } else if (lower.includes('videoedit')) {
        supportedTaskTypes = ['video_edit']
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 2
        maxDurationBound = 10
        resolutionOptions = ['720p', '1080p']
        ratioOptions = ['adaptive']
        modelCapabilityNote = '视频指令编辑型号，输出画幅比例自动匹配源视频。'
      }
    } else if (adapterType === 'seedance') {
      if (lower.includes('seedance-1-0') || lower.includes('seedance-1.0')) {
        supportedTaskTypes = lower.includes('fast')
          ? ['text_to_video', 'image_to_video']
          : ['text_to_video', 'image_to_video', 'first_last_frame_to_video']
        supportsAudioGeneration = false
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 2
        maxDurationBound = 12
        resolutionOptions = ['480p', '720p', '1080p']
        modelCapabilityNote = 'Seedance 1.0 系列仅输出静音视频（2~12s），已自动锁定静音模式。'
      } else if (lower.includes('seedance-1-5') || lower.includes('seedance-1.5')) {
        supportedTaskTypes = ['text_to_video', 'image_to_video', 'first_last_frame_to_video']
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 12
        resolutionOptions = ['480p', '720p', '1080p']
        modelCapabilityNote = 'Seedance 1.5 Pro 支持 4~12s 连续时长与原生有声输出。'
      } else if (lower.includes('seedance-2-6-flash') || lower.includes('seedance-2.6-flash')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 30
        resolutionOptions = ['480p', '720p', '1080p']
        maxRefImages = 10
        maxRefVideos = 5
        maxRefAudios = 5
        videoMaxMB = 200
        modelCapabilityNote = 'Seedance 2.6 Flash 支持 4~30s 连续时长与 480p/720p/1080p 全模态参考/编辑/延长。'
      } else if (lower.includes('seedance-2-6') || lower.includes('seedance-2.6')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 30
        resolutionOptions = ['720p', '1080p', '4k']
        maxRefImages = 30
        maxRefVideos = 10
        maxRefAudios = 10
        videoMaxMB = 200
        modelCapabilityNote = 'Seedance 2.6 旗舰版支持 4~30s 连贯直出与 720p/1080p/4K（不含 480p）。'
      } else if (lower.includes('seedance-2-5-flash') || lower.includes('seedance-2.5-flash')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 30
        resolutionOptions = ['480p', '720p']
        maxRefImages = 10
        maxRefVideos = 5
        maxRefAudios = 5
        videoMaxMB = 200
        modelCapabilityNote = 'Seedance 2.5 Flash 支持 4~30s 连续时长与 480p/720p 输出（不含 1080p/4K）。'
      } else if (lower.includes('seedance-2-5') || lower.includes('seedance-2.5')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 30
        resolutionOptions = ['480p', '720p', '1080p', '4k']
        maxRefImages = 30
        maxRefVideos = 10
        maxRefAudios = 10
        videoMaxMB = 200
        modelCapabilityNote = 'Seedance 2.5 旗舰版支持 4~30s 连续时长与 480p~4K 全分辨率音画同生。'
      } else if (lower.includes('fast') || lower.includes('mini')) {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 15
        resolutionOptions = ['480p', '720p']
        maxRefImages = 9
        maxRefVideos = 3
        maxRefAudios = 3
        videoMaxMB = 200
        modelCapabilityNote = 'Seedance 2.0 Fast / Mini 支持 4~15s 连续时长与 480p/720p 全模态输出（不含 1080p/4K）。'
      } else {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 15
        resolutionOptions = ['480p', '720p', '1080p', '4k']
        maxRefImages = 9
        maxRefVideos = 3
        maxRefAudios = 3
        videoMaxMB = 200
        modelCapabilityNote = 'Seedance 2.0 标准版支持 4~15s 连续时长与 480p~4K 全模态输出。'
      }
    } else if (adapterType === 'minimax') {
      if (lower.includes('hailuo')) {
        supportsAudioGeneration = false
        inputFormats = ['jpg', 'jpeg', 'png', 'webp']
        resolutionOptions = ['768p', '1080p']
        durationOptions = ['6', '10']
        resolutionDurations = { '768p': [6, 10], '1080p': [6] }
        supportedTaskTypes = lower.includes('fast')
          ? ['image_to_video']
          : lower.includes('2.3')
            ? ['text_to_video', 'image_to_video']
            : ['text_to_video', 'image_to_video', 'first_last_frame_to_video']
        modelCapabilityNote = 'Hailuo V1 导演运镜系列仅输出静音画面（768P 支持 6s/10s，1080P 官方仅支持 6s）。'
      } else if (lower.startsWith('t2v-01') || lower.startsWith('i2v-01') || lower.startsWith('s2v-01')) {
        supportsAudioGeneration = false
        inputFormats = ['jpg', 'jpeg', 'png', 'webp']
        resolutionOptions = ['720p']
        durationOptions = ['6']
        supportedTaskTypes = lower.startsWith('t2v-01')
          ? ['text_to_video']
          : lower.startsWith('s2v-01')
            ? ['reference_to_video']
            : ['image_to_video']
        maxRefImages = 1
        maxRefVideos = 0
        maxRefAudios = 0
        modelCapabilityNote = 'MiniMax V1 01 系列固定输出 6 秒 720P 静音视频。'
      } else if (lower === 'minimax-h3') {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = 4
        maxDurationBound = 15
        resolutionOptions = ['768p', '2k']
        maxRefImages = 9
        maxRefVideos = 3
        maxRefAudios = 3
        videoMaxMB = 50
        modelCapabilityNote = 'MiniMax H3 旗舰版官方支持 768P / 2K 分辨率（不含 1080P）、4~15s 连续时长与多模态参考。'
      } else {
        supportsRangeDuration = true
        defaultDurationMode = 'range'
        minDurationBound = lower === 'minimax-h3-max' ? 5 : 4
        maxDurationBound = 15
        resolutionOptions = ['480p', '768p']
        if (lower === 'minimax-h3-lite') {
          ratioOptions = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
        }
        maxRefImages = 9
        maxRefVideos = 3
        maxRefAudios = 3
        videoMaxMB = 50
        modelCapabilityNote = `MiniMax H3 系列支持 480P / 768P、${minDurationBound}~15s 连续时长、多模态参考与原生音频。`
      }
    }
  }

  // Ensure resolutionOptions always union any preset resolutions so existing valid tags remain selectable
  const unionRes = Array.from(new Set([...resolutionOptions, ...(matchedPreset?.resolutions ?? [])]))

  const audioOptions = supportsAudioGeneration
    ? profile.audioOptions
    : profile.audioOptions.filter((a) => a.value === 'silent')

  const hasImageInputs = selectedTaskTypes.some(
    (t) =>
      t === 'image_to_video' ||
      t === 'first_last_frame_to_video' ||
      t === 'reference_to_video' ||
      t === 'video_edit',
  )
  const hasVideoInputs = selectedTaskTypes.some(
    (t) =>
      (t === 'reference_to_video' && maxRefVideos > 0) ||
      t === 'video_edit' ||
      t === 'video_extend',
  )
  const hasMultiImageReferencePricing =
    adapterType === 'minimax' &&
    selectedTaskTypes.includes('reference_to_video') &&
    !lower.startsWith('s2v-01')

  return {
    supportedTaskTypes,
    supportsRangeDuration,
    defaultDurationMode,
    minDurationBound,
    maxDurationBound,
    durationOptions,
    resolutionOptions: unionRes,
    resolutionDurations,
    ratioOptions,
    audioOptions,
    supportsAudioGeneration,
    supportsNativeBatchN: profile.supportsNativeBatchN,
    inputFormatOptions: inputFormats,
    maxRefImages,
    maxRefVideos,
    maxRefAudios,
    videoMaxMB,
    hasImageInputs,
    hasVideoInputs,
    hasMultiImageReferencePricing,
    modelCapabilityNote,
  }
}

export function buildTaskAspectRatiosForModel(
  adapterType: string,
  modelCode: string,
  task: string,
  selectedRatios: string[],
): string[] {
  const lower = modelCode.trim().toLowerCase()
  const concrete = selectedRatios.filter((r) => r.toLowerCase() !== 'adaptive')
  const ensureConcrete = concrete.length ? concrete : ['16:9']

  if (task === 'video_edit' || task === 'video_extend') {
    return ['adaptive']
  }

  if (task === 'text_to_video') {
    if (adapterType === 'minimax') return ensureConcrete
    if (adapterType === 'bailian' && !lower.startsWith('wan3.0')) return ensureConcrete
    return selectedRatios.length ? [...selectedRatios] : ensureConcrete
  }

  if (task === 'image_to_video' || task === 'first_last_frame_to_video') {
    if (adapterType === 'minimax') return ['adaptive']
    if (
      adapterType === 'seedance' &&
      (lower.includes('seedance-2-5') ||
        lower.includes('seedance-2.5') ||
        lower.includes('seedance-2-6') ||
        lower.includes('seedance-2.6'))
    ) {
      return ['adaptive']
    }
    if (
      adapterType === 'bailian' &&
      !lower.startsWith('happywan') &&
      !lower.startsWith('wan3.0')
    ) {
      return ['adaptive']
    }
    return selectedRatios.includes('adaptive') ? [...selectedRatios] : ['adaptive', ...concrete]
  }

  if (task === 'reference_to_video' && lower === 'minimax-h3-lite') {
    return ensureConcrete
  }

  return selectedRatios.length ? [...selectedRatios] : ensureConcrete
}

export type EffectiveImageModelRules = {
  allowedSizeModes: Array<'auto' | 'ratio' | 'pixel'>
  lockSingleSizeMode: boolean
  supportsQualityParam: boolean
  qualityOptions: string[]
  supportsCustomRatioToggle: boolean
  supportsPixelBounds: boolean
  supportsCustomSizeToggle: boolean
  supportsBackgroundParam: boolean
  supportsCompressionToggle: boolean
  supportsModerationParam: boolean
  supportsBatchOutput: boolean
  maxNativeOutputCount: number
  supportsReferenceImages: boolean
  maxReferenceImagesCap: number
  ratioOptions: string[]
  outputFormatOptions: string[]
  modelCapabilityNote: string
}

export function resolveImageModelCapabilityRules(
  adapterType: string,
  modelCode: string,
  selectedTaskTypes: string[],
): EffectiveImageModelRules {
  const profile = getImageAdapterProfile(adapterType)
  const lower = modelCode.trim().toLowerCase()
  const isGptImage = lower.startsWith('gpt-image')
  const isGptImage2Family =
    lower === 'gpt-image-2' || lower.startsWith('gpt-image-2-') || lower.startsWith('gpt-image-2.')
  const isDalle3 = lower.includes('dall-e-3')
  const isRelayNonGpt =
    adapterType === 'openai_compatible' &&
    Boolean(lower) &&
    !isGptImage &&
    (lower.includes('flux') ||
      lower.includes('dall-e') ||
      lower.includes('midjourney') ||
      lower.includes('ideogram') ||
      lower.includes('recraft') ||
      lower.includes('sd') ||
      lower.includes('stable-diffusion') ||
      lower.includes('kolors') ||
      lower.includes('jimeng'))

  let allowedSizeModes = [...profile.allowedSizeModes]
  let supportsQualityParam = profile.supportsQualityParam
  let qualityOptions = ['auto', 'low', 'medium', 'high']
  let supportsCustomRatioToggle = profile.supportsCustomRatioToggle
  let supportsPixelBounds = profile.supportsPixelBounds
  let supportsCustomSizeToggle = profile.supportsPixelBounds
  let supportsBackgroundParam = profile.supportsBackgroundParam
  let supportsCompressionToggle = profile.supportsCompressionToggle
  let supportsModerationParam = profile.supportsModerationParam
  let maxNativeOutputCount = 10
  let maxReferenceImagesCap = 10
  let ratioOptions = ['1:1', '16:9', '9:16', '4:3', '3:4']
  let outputFormatOptions = ['png', 'jpeg', 'webp']
  let modelCapabilityNote = ''

  if (adapterType === 'gemini_banana') {
    const isFlash31 = lower.startsWith('gemini-3.1-flash-image')
    allowedSizeModes = ['ratio']
    supportsCustomSizeToggle = false
    maxNativeOutputCount = 4
    maxReferenceImagesCap = 14
    outputFormatOptions = ['png', 'jpeg']
    ratioOptions = isFlash31
      ? ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9', '1:4', '4:1', '1:8', '8:1']
      : ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9']
    modelCapabilityNote = isFlash31
      ? 'Gemini 3.1 Flash Image 支持 14 种官方比例（含 1:4 / 4:1 / 1:8 / 8:1 超长横竖幅）、最高 14 张参考图与单次 1~4 张并发。'
      : 'Gemini Banana 原生按比例 + 1K/2K/4K 档位出图，最高支持 14 张参考图与单次 1~4 张并发。'
  } else if (adapterType === 'qwen_image') {
    const isQwen3 = lower.startsWith('qwen-image-3.0')
    const isWan27 = lower.startsWith('wan2.7-')
    const isWan26 = lower.startsWith('wan2.6-')
    const isWan26T2I = lower === 'wan2.6-t2i'
    allowedSizeModes = ['auto', 'pixel']
    maxNativeOutputCount = isWan27 || isWan26 ? 4 : 6
    maxReferenceImagesCap = isWan26T2I ? 0 : isWan26 ? 4 : isWan27 ? 6 : isQwen3 ? 3 : 10
    outputFormatOptions = ['png']
    modelCapabilityNote = isWan27
      ? `通义万相 ${lower === 'wan2.7-image-pro' ? 'Wan 2.7 Image Pro（最高支持 4K）' : 'Wan 2.7 Image（最高支持 2K）'} 原生输出 PNG，单次最多生成 4 张，图像编辑最多传入 6 张参考图。`
      : isWan26T2I
        ? '通义万相 Wan 2.6 T2I 纯文生图型号原生输出 PNG（支持 1:4 ~ 4:1 画幅），不接收参考图输入。'
        : isWan26
          ? '通义万相 Wan 2.6 Image 原生输出 PNG（支持 1:4 ~ 4:1 画幅），单次最多生成 4 张，图像编辑最多传入 4 张参考图。'
          : isQwen3
            ? '通义千问 Qwen Image 3.0 原生输出 PNG，单次最多生成 6 张，图像编辑最多传入 3 张参考图。'
            : '通义千问 Qwen Image 2.1 / 2.0 原生输出 PNG，单次最多生成 6 张，图像编辑最多传入 10 张参考图。'
  } else if (adapterType === 'seedream_image') {
    allowedSizeModes = ['pixel']
    maxNativeOutputCount = 1
    maxReferenceImagesCap = 10
    outputFormatOptions = ['png', 'jpeg']
    modelCapabilityNote = '火山 Seedream 原生单次请求固定生成 1 张图片（多张由平台自动并发拆分），已自动隐藏单次最大出图数。'
  } else if (adapterType === 'openrouter') {
    const isFlux = lower.includes('flux')
    allowedSizeModes = isFlux ? ['ratio'] : ['ratio', 'pixel']
    supportsCustomSizeToggle = !isFlux
    supportsQualityParam = !isFlux
    maxNativeOutputCount = isFlux ? 1 : 4
    maxReferenceImagesCap = 4
    outputFormatOptions = ['png', 'jpeg', 'webp']
    modelCapabilityNote = isFlux
      ? 'OpenRouter FLUX 系列按画幅比例出图且单次原生生成 1 张，已自动隐藏质量、像素宽高与多余开关。'
      : 'OpenRouter 聚合协议已自动屏蔽透明背景与审核等级等 OpenAI 专有字段。'
  } else if (isGptImage2Family) {
    allowedSizeModes = ['auto', 'ratio', 'pixel']
    supportsCustomRatioToggle = true
    supportsCustomSizeToggle = true
    maxNativeOutputCount = 10
    maxReferenceImagesCap = 10
    ratioOptions = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9']
    modelCapabilityNote = 'Codex GPT Image 2 / 2.5 / 2.6 系列完整支持按比例（1K/2K/4K）、按像素及自动尺寸出图；若接入 Codex 兼容网关，建议将「审核等级」留空以避免上游报 moderation 错误。'
  } else if (isGptImage) {
    allowedSizeModes = ['auto', 'pixel']
    supportsCustomRatioToggle = false
    supportsCustomSizeToggle = false
    maxNativeOutputCount = 10
    maxReferenceImagesCap = lower.includes('mini') ? 5 : 10
    ratioOptions = ['1:1', '3:2', '2:3']
    modelCapabilityNote = 'OpenAI GPT Image 仅接受官方固定像素尺寸（1024×1024 / 1536×1024 / 1024×1536），已隐藏任意宽高范围输入；若走第三方中转网关报 moderation 错误，清空「审核等级」即可。'
  } else if (isRelayNonGpt) {
    supportsBackgroundParam = false
    supportsCompressionToggle = false
    supportsModerationParam = false
    supportsCustomSizeToggle = false
    supportsCustomRatioToggle = false
    supportsQualityParam = isDalle3
    qualityOptions = isDalle3 ? ['auto', 'standard', 'hd'] : ['auto']
    maxNativeOutputCount = lower.includes('flux') || isDalle3 ? 1 : 4
    modelCapabilityNote = '检测到非 GPT 兼容网关模型（如 FLUX / DALL·E / MJ）：已自动屏蔽透明背景、输出压缩与审核等级，防止上游因未知参数报错。'
  }

  return {
    allowedSizeModes,
    lockSingleSizeMode: allowedSizeModes.length === 1,
    supportsQualityParam,
    qualityOptions,
    supportsCustomRatioToggle,
    supportsPixelBounds,
    supportsCustomSizeToggle,
    supportsBackgroundParam,
    supportsCompressionToggle,
    supportsModerationParam,
    supportsBatchOutput: maxNativeOutputCount > 1,
    maxNativeOutputCount,
    supportsReferenceImages: selectedTaskTypes.includes('image_edit'),
    maxReferenceImagesCap,
    ratioOptions,
    outputFormatOptions,
    modelCapabilityNote,
  }
}
