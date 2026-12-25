export type UserRoute =
  | 'landing'
  | 'login'
  | 'workbench'
  | 'canvas'
  | 'gallery'
  | 'docs'

export type AdminModule =
  | 'overview'
  | 'cashier'
  | 'routing'
  | 'users-commerce'
  | 'settings'

/**
 * Unified credits formatter — eliminates the 4 competing formats found on live:
 * (`71 银币 81.8 积分` vs `7181.80 ◈` vs `1000.00000` vs `15636`).
 */
export function formatCredits(
  points: number,
  mode: 'compact' | 'tiered' = 'compact'
): string {
  if (!Number.isFinite(points)) return '0 积分'
  if (mode === 'tiered') {
    const silver = Math.floor(points / 100)
    const rem = Number((points - silver * 100).toFixed(1))
    if (silver > 0) {
      return `${silver.toLocaleString('en-US')} 银币 · ${rem} 积分`
    }
  }
  const formatted = Number.isInteger(points)
    ? points.toLocaleString('en-US')
    : points.toLocaleString('en-US', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })
  return `${formatted} 积分`
}

export interface ModelOption {
  id: string
  group: string
  name: string
  vendor: string
  media: 'image' | 'video'
  badge: string
  summary: string
  latency: string
  baseCost: number
  maxRefs: number
  resolutions: string[]
}

export const MODEL_CATALOG: ModelOption[] = [
  {
    id: 'seedream-5-pro',
    group: '即梦视觉系列',
    name: 'Seedream 5.0 Pro',
    vendor: 'ByteDance Volcengine',
    media: 'image',
    badge: '旗舰生图',
    summary: '原生 4K 光学质感与中文排版渲染，支持多达 5 张多角色参考融合与图层拆分',
    latency: '~6.4s',
    baseCost: 18,
    maxRefs: 5,
    resolutions: ['1K · 1024px', '2K · 2048px', '4K · 4096px'],
  },
  {
    id: 'flux-1-ultra',
    group: 'Flux 光学系列',
    name: 'Flux.1 Pro Ultra',
    vendor: 'Black Forest Labs',
    media: 'image',
    badge: '摄影级胶片',
    summary: '中画幅真实皮肤肌理与建筑自然散景，擅长商业棚拍与工业设计定妆',
    latency: '~8.1s',
    baseCost: 24,
    maxRefs: 3,
    resolutions: ['1K · 1024px', '2K · 2048px', '4K · Raw'],
  },
  {
    id: 'gpt-image-1-5',
    group: 'OpenAI 原生系列',
    name: 'GPT-Image 1.5 Studio',
    vendor: 'OpenAI Enterprise',
    media: 'image',
    badge: '指令精修',
    summary: '极强复杂空间指令遵循、透明通道 PNG 直出与局部遮罩无痕重绘',
    latency: '~9.5s',
    baseCost: 32,
    maxRefs: 4,
    resolutions: ['1024×1024', '1536×1024', '1024×1536'],
  },
  {
    id: 'seedance-2-5-director',
    group: '即梦导演视频',
    name: 'Seedance 2.5 Director',
    vendor: 'ByteDance Volcengine',
    media: 'video',
    badge: '首尾帧运镜',
    summary: '支持文生视频、首尾帧平滑插值、角色/音频三模态参考协同与物理流体运动',
    latency: '~42s',
    baseCost: 145,
    maxRefs: 3,
    resolutions: ['720P · 24fps', '1080P · 24fps', '1080P · 60fps'],
  },
  {
    id: 'kling-2-master',
    group: '可灵电影系列',
    name: 'Kling 2.0 Master',
    vendor: 'Kuaishou Visual',
    media: 'video',
    badge: '大片级动态',
    summary: '10 秒长镜头时空一致性保持，支持大幅度摇移跟拍与视频无损续写',
    latency: '~58s',
    baseCost: 180,
    maxRefs: 2,
    resolutions: ['720P · 30fps', '1080P · 30fps'],
  },
  {
    id: 'wan-2-6-cinema',
    group: '通义万相视频',
    name: 'Wan 2.6 Cinema',
    vendor: 'Alibaba Tongyi',
    media: 'video',
    badge: '高性价比',
    summary: '灵动风格化动画与电商动态海报高速合成，支持运动幅度精准调节',
    latency: '~34s',
    baseCost: 95,
    maxRefs: 1,
    resolutions: ['720P · 24fps', '1080P · 24fps'],
  },
]

export interface AssetGroup {
  id: string
  name: string
  color: string
  totalCount: number
  system?: boolean
}

export const INITIAL_ASSET_GROUPS: AssetGroup[] = [
  { id: 'all', name: '全部项目资产', color: '#F59E0B', totalCount: 118, system: true },
  { id: 'starred', name: '精选星标收藏', color: '#FBBF24', totalCount: 24, system: true },
  { id: 'arch-prism', name: '黑曜石建筑分镜', color: '#22D3EE', totalCount: 36 },
  { id: 'luxury-product', name: '高奢器物与珠宝', color: '#A78BFA', totalCount: 29 },
  { id: 'editorial-film', name: '胶片人像设定集', color: '#34D399', totalCount: 18 },
  { id: 'ungrouped', name: '未归类草稿', color: '#94A3B8', totalCount: 11, system: true },
]

export interface StudioAsset {
  id: string
  title: string
  mediaType: 'image' | 'video'
  taskMode: string
  imageUrl: string
  prompt: string
  modelId: string
  modelName: string
  dimensions: string
  aspectRatio: string
  durationSec?: number
  fileSize: string
  costPoints: number
  groupId: string
  starred: boolean
  createdAt: string
  author: string
  status: 'completed' | 'rendering' | 'queued'
  progress?: number
}

export const INITIAL_STUDIO_ASSETS: StudioAsset[] = [
  {
    id: 'ast-901',
    title: '黑曜石双色棱镜悬浮雕塑 · 暮色镜湖',
    mediaType: 'image',
    taskMode: '文生图 · 光学渲染',
    imageUrl: '/art/prism-sculpture.jpg',
    prompt:
      '巨型切面黑曜石与琥珀双色玻璃建筑雕塑悬浮于暮色黑色镜面湖泊之上，金色焦散光束穿过暗色晶体折射水面，哈苏中画幅超精细摄影，f/2.8',
    modelId: 'seedream-5-pro',
    modelName: 'Seedream 5.0 Pro',
    dimensions: '3840 × 2160',
    aspectRatio: '16:9',
    fileSize: '8.4 MB · PNG',
    costPoints: 24,
    groupId: 'arch-prism',
    starred: true,
    createdAt: '2026-12-22 00:32',
    author: 'Linnea Studio',
    status: 'completed',
  },
  {
    id: 'ast-902',
    title: '峡湾悬崖粗野主义美术馆 · 推轨长镜头',
    mediaType: 'video',
    taskMode: '首尾帧运镜 · 1080P',
    imageUrl: '/art/fjord-pavilion.jpg',
    prompt:
      '无人机贴水面缓慢向前推进，暮色薄雾笼罩的北欧峡湾悬崖混凝土展馆，室内暖金灯光倒映在潮湿玄武岩露台，变形宽银幕电影镜头缓慢抬升',
    modelId: 'seedance-2-5-director',
    modelName: 'Seedance 2.5 Director',
    dimensions: '1920 × 1080',
    aspectRatio: '16:9',
    durationSec: 6.0,
    fileSize: '28.6 MB · MP4',
    costPoints: 145,
    groupId: 'arch-prism',
    starred: true,
    createdAt: '2026-12-22 00:19',
    author: 'Kurokawa Visuals',
    status: 'completed',
  },
  {
    id: 'ast-903',
    title: '烟熏吹制玻璃机械兰花 · 微距金丝发条',
    mediaType: 'image',
    taskMode: '参考图精修 · 2K',
    imageUrl: '/art/glass-orchid.jpg',
    prompt:
      '暗场微距商业静物摄影，半透明烟熏玻璃吹制的机械兰花花瓣，内部镶嵌精密黄铜齿轮与发光金丝灯芯，悬浮于纯黑空间，极浅景深锐利焦平面',
    modelId: 'flux-1-ultra',
    modelName: 'Flux.1 Pro Ultra',
    dimensions: '2048 × 2048',
    aspectRatio: '1:1',
    fileSize: '6.1 MB · PNG',
    costPoints: 24,
    groupId: 'luxury-product',
    starred: true,
    createdAt: '2026-12-21 23:48',
    author: 'Atelier Solis',
    status: 'completed',
  },
  {
    id: 'ast-904',
    title: '霓虹雨夜古典温室光影走廊 · 镜头呼吸',
    mediaType: 'video',
    taskMode: '多模态参考生视频',
    imageUrl: '/art/studio-showcase.webp',
    prompt:
      '手持电影机稳定器跟随视角，雨夜水珠滑落铸铁玻璃花房穹顶，暖琥珀色钨丝灯与冷青色天光交织，空气中漂浮细腻水雾颗粒',
    modelId: 'kling-2-master',
    modelName: 'Kling 2.0 Master',
    dimensions: '1920 × 1080',
    aspectRatio: '16:9',
    durationSec: 8.0,
    fileSize: '36.2 MB · MP4',
    costPoints: 180,
    groupId: 'editorial-film',
    starred: false,
    createdAt: '2026-12-21 22:55',
    author: 'Mikiko Official',
    status: 'completed',
  },
  {
    id: 'ast-905',
    title: '高定流光丝绸建筑感礼服 · 暗调棚拍',
    mediaType: 'image',
    taskMode: '文生图 · 胶片质感',
    imageUrl: '/art/mode-reference.webp',
    prompt:
      '先锋高级定制时装画册大片，模特身着半透明虹彩欧根纱立领廓形礼服，边缘捕捉琥珀金与冷青色双侧轮廓光，深炭灰天鹅绒背景，徕卡中画幅颗粒',
    modelId: 'flux-1-ultra',
    modelName: 'Flux.1 Pro Ultra',
    dimensions: '2048 × 2560',
    aspectRatio: '4:5',
    fileSize: '7.3 MB · PNG',
    costPoints: 24,
    groupId: 'editorial-film',
    starred: true,
    createdAt: '2026-12-21 21:40',
    author: 'Vespera Editorial',
    status: 'completed',
  },
  {
    id: 'ast-906',
    title: '琥珀香水切面水晶瓶 · 图层光效重绘',
    mediaType: 'image',
    taskMode: '图片编辑 · 局部重绘',
    imageUrl: '/art/capability-edit.webp',
    prompt:
      '保留原瓶身几何切面与烫金标贴，将背景替换为潮湿黑色玄武岩石台并叠加清晨斜射丁达尔焦散光斑，商业广告级布光',
    modelId: 'gpt-image-1-5',
    modelName: 'GPT-Image 1.5 Studio',
    dimensions: '2048 × 2048',
    aspectRatio: '1:1',
    fileSize: '5.8 MB · PNG',
    costPoints: 32,
    groupId: 'luxury-product',
    starred: false,
    createdAt: '2026-12-21 20:14',
    author: 'Maison Verre',
    status: 'completed',
  },
]

export interface CanvasNodeData {
  id: string
  kind: 'prompt' | 'image' | 'layer' | 'video'
  title: string
  subtitle: string
  x: number
  y: number
  width: number
  imageUrl?: string
  promptText?: string
  modelBadge: string
  status: 'ready' | 'rendering' | 'idle'
  meta: string
}

export interface CanvasEdgeData {
  id: string
  from: string
  to: string
  label: string
}

export const INITIAL_CANVAS_NODES: CanvasNodeData[] = [
  {
    id: 'node-prompt-1',
    kind: 'prompt',
    title: '剧本母体变量节点',
    subtitle: 'Prompt Template · 2 变量注入',
    x: 70,
    y: 165,
    width: 270,
    promptText:
      '{{主材质: 黑曜石与琥珀晶体}} 构成的悬浮地标建筑，坐落于 {{环境氛围: 暮色峡湾镜湖}}，变形宽银幕电影光效',
    modelBadge: 'Lexical Token Engine',
    status: 'ready',
    meta: '输出 2 条下游管线',
  },
  {
    id: 'node-img-1',
    kind: 'image',
    title: '首帧主视觉定妆 #A1',
    subtitle: 'Seedream 5.0 Pro · 3840×2160',
    x: 420,
    y: 70,
    width: 290,
    imageUrl: '/art/prism-sculpture.jpg',
    promptText: '黑曜石棱镜雕塑 · 首帧定格关键帧',
    modelBadge: '16:9 · 24 积分',
    status: 'ready',
    meta: '已锁定为视频首帧',
  },
  {
    id: 'node-img-2',
    kind: 'layer',
    title: '尾帧空间落幅 #A2',
    subtitle: 'Flux.1 Pro Ultra · 建筑远景',
    x: 420,
    y: 355,
    width: 290,
    imageUrl: '/art/fjord-pavilion.jpg',
    promptText: '峡湾悬崖美术馆 · 尾帧镜头落点',
    modelBadge: '16:9 · 24 积分',
    status: 'ready',
    meta: '已锁定为视频尾帧',
  },
  {
    id: 'node-vid-1',
    kind: 'video',
    title: '导演运镜合成成片 #V1',
    subtitle: 'Seedance 2.5 Director · 首尾帧插值',
    x: 805,
    y: 175,
    width: 320,
    imageUrl: '/art/fjord-pavilion.jpg',
    promptText: '从湖心黑曜石雕塑缓慢推轨转场至悬崖混凝土展馆，6.0s · 1080P 60fps',
    modelBadge: '6.0s · 145 积分',
    status: 'ready',
    meta: '支持一键导出 MP4 / 继续续写',
  },
]

export const INITIAL_CANVAS_EDGES: CanvasEdgeData[] = [
  { id: 'e-1', from: 'node-prompt-1', to: 'node-img-1', label: '首帧指令' },
  { id: 'e-2', from: 'node-prompt-1', to: 'node-img-2', label: '尾帧指令' },
  { id: 'e-3', from: 'node-img-1', to: 'node-vid-1', label: 'First Frame' },
  { id: 'e-4', from: 'node-img-2', to: 'node-vid-1', label: 'Last Frame' },
]

export interface ApiEndpointSpec {
  id: string
  method: 'POST' | 'GET'
  path: string
  title: string
  summary: string
  requestBody?: string
  responseBody: string
}

export const OPENAPI_ENDPOINTS: ApiEndpointSpec[] = [
  {
    id: 'create-image',
    method: 'POST',
    path: '/api/open/v1/images/generations',
    title: '创建多模态图像生成 / 精修任务',
    summary: '统一兼容 OpenAI Images 格式与 Mikiko 原生抽象路由模型（自动故障降级与积分预扣）。',
    requestBody: `{
  "model": "seedream-5-pro",
  "task_type": "image_edit",
  "prompt": "将产品置于潮湿玄武岩石台，叠加琥珀色丁达尔斜射光束",
  "reference_asset_ids": ["ast_903_orchid"],
  "size": "2048x2048",
  "quality": "ultra"
}`,
    responseBody: `{
  "task_id": "tsk_img_01JFM9X8A7PRISM",
  "status": "succeeded",
  "routed_provider": "volcengine-ark-primary",
  "billed_points": 24,
  "remaining_points": 7157.8,
  "output": [
    {
      "asset_id": "ast_906",
      "url": "https://cdn.mikiko.studio/vault/ast_906_4k.png",
      "width": 2048,
      "height": 2048
    }
  ]
}`,
  },
  {
    id: 'create-video',
    method: 'POST',
    path: '/api/open/v1/videos/generations',
    title: '创建导演级多模态视频任务',
    summary: '支持文生视频、首帧/首尾帧运镜、图片+视频+音频三角色参考合成及 Webhook 状态回调。',
    requestBody: `{
  "model": "seedance-2-5-director",
  "mode": "first_last_frame_to_video",
  "prompt": "低空贴水面平稳推进，薄雾散开显露悬崖混凝土展馆",
  "media_references": [
    { "role": "first_frame", "asset_id": "ast_901" },
    { "role": "last_frame", "asset_id": "ast_902" }
  ],
  "resolution": "1080p",
  "duration_sec": 6
}`,
    responseBody: `{
  "task_id": "tsk_vid_01JFM9Z2K4DIRECTOR",
  "status": "processing",
  "estimated_seconds": 42,
  "reserved_points": 145,
  "events_sse_url": "https://mikiko.studio/api/open/v1/tasks/tsk_vid_01JFM9Z2K4DIRECTOR/events"
}`,
  },
  {
    id: 'get-task',
    method: 'GET',
    path: '/api/open/v1/tasks/{task_id}',
    title: '查询任务实时进度与账单明细',
    summary: '返回任务生命周期阶段、签名媒体产物下载链接、实际扣减积分及失败退费审计信息。',
    responseBody: `{
  "task_id": "tsk_vid_01JFM9Z2K4DIRECTOR",
  "media_type": "video",
  "status": "succeeded",
  "progress": 100,
  "billed_points": 145,
  "duration_ms": 41280,
  "artifact": {
    "asset_id": "ast_902",
    "mp4_url": "https://cdn.mikiko.studio/vault/ast_902_1080p.mp4",
    "poster_url": "https://cdn.mikiko.studio/vault/ast_902_poster.webp"
  }
}`,
  },
]

export const LEGAL_DOCUMENTS: Record<
  'terms' | 'privacy' | 'safety',
  { title: string; updatedAt: string; clauses: { heading: string; body: string }[] }
> = {
  terms: {
    title: 'Mikiko Studio 平台服务协议与商业授权条款',
    updatedAt: '2026 年 12 月修订版',
    clauses: [
      {
        heading: '1. 作品知识产权与全渠道商用归属',
        body: '付费及正式积分账户通过 Mikiko Studio 生成的所有图像、视频与无限画布衍生作品，其完整商业使用权、发行权与改编权均 100% 归创作者或所属企业工作空间所有。',
      },
      {
        heading: '2. 确定性积分计费与失败自动退费保障',
        body: '每次生成任务提交前均提供实时锁定报价（Quote Token）。若因上游模型超时、网络波动或平台内部调度异常导致任务未成功产出，预扣积分将在 3 秒内全额原路退回账户账本。',
      },
      {
        heading: '3. Open API 与 MCP 服务等级承诺（SLA）',
        body: '平台多活模型路由引擎支持主备账号毫秒级自动熔断切换，企业级 API 接入享有 99.9% 月度可用性保障与细粒度密钥配额隔离。',
      },
    ],
  },
  privacy: {
    title: '隐私保护与企业数据零训练承诺',
    updatedAt: '2026 年 12 月修订版',
    clauses: [
      {
        heading: '1. 私有资产库严格隔离，默认不用于模型训练',
        body: '您上传的参考原图、品牌 VI 素材、提示词模板及私有项目生成产物均加密存储于独立对象存储桶中，绝不用于任何基础模型微调或第三方训练（用户主动申请并审核通过发布至公共灵感广场的作品除外）。',
      },
      {
        heading: '2. 签名链接时效控制与彻底销毁',
        body: '所有私有媒体预览均采用短时效 HMAC 签名 URL 访问。当您在资产库或任务历史中执行删除操作后，对象存储源文件及 CDN 边缘缓存将在 15 分钟内物理清除。',
      },
    ],
  },
  safety: {
    title: 'AIGC 内容安全公约与合规溯源说明',
    updatedAt: '2026 年 12 月修订版',
    clauses: [
      {
        heading: '1. 数字内容合成元数据标识（C2PA 兼容）',
        body: '依据生成式人工智能服务合规规范，公开发布或通过 API 分发的合成媒体默认支持非破坏性元数据溯源签名，保障商业传播合规透明。',
      },
      {
        heading: '2. 严禁违规滥用与侵权伪造',
        body: '禁止利用本平台合成未经授权的自然人生物特征深度伪造（Deepfake）、虚假新闻、恶意欺诈及违法违规内容。触发高危安全策略的任务将被实时拦截并记录审计日志。',
      },
    ],
  },
}
