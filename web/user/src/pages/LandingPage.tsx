import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowUpRight,
  Check,
  Code,
  Compass,
  Copy,
  Cube,
  FilmStrip,
  Lightning,
  List,
  MagicWand,
  Moon,
  Play,
  ShieldCheck,
  Sparkle,
  Stack,
  Sun,
  TerminalWindow,
  X,
} from '@phosphor-icons/react'
import type { CashierOptions, CashierPlan } from '../../../shared/api-types'
import { pointsExchangeRules } from '../../../shared/pointsDisplay'
import { userApi } from '../../../shared/user-api'
import { PrismBrandMark, siteBrand } from '../brand'
import { useApp } from '../components'
import { openDocsEntry } from '../docsUrl'
import { IntroCurtain, INTRO_SEEN_KEY } from '../ui/IntroCurtain'
import {
  AuroraSilkCanvas,
  BlurSplitText,
  CountUpNumber,
  MagnetButton,
  SpotlightCard,
  StarBorderPill,
  TiltedCard,
} from '../ui/reactbits'
import { useLandingMotion } from '../ui/useLandingMotion'
import { cnyPerPointLabel } from './checkoutCustomAmount'
import { checkoutMoney, checkoutPoints } from './checkoutOrderState'
import { checkoutPlanValidityLabel, checkoutPurchasablePlans } from './checkoutPlans'
import { landingAssetUrl } from './landingContent'

type PublicCatalogModel = {
  code: string
  name: string
  media_type: 'image' | 'video'
  description?: string
  minimum_points?: string
}

const PIPELINE_STEPS = [
  {
    step: '01',
    title: '结构化提示词与参考资产编排',
    desc: '内置 Lexical 模板编辑器，支持通过 {{$动态变量}} 与 {{@参考资产}} 锚定角色设定、构图材质与镜头语言，支持 AI 一键导演级提示词润色。',
    tag: 'Lexical Token Composer',
    image: '/art/mode-text.webp',
    metrics: ['支持多参考图与多模态素材绑定', '提示词在线润色与一键撤销'],
  },
  {
    step: '02',
    title: '多引擎路由生图与无损参数保持',
    desc: '统一抽象模型路由层屏蔽不同上游协议差异，增删参考图或切换关联模式时保留当前画幅与清晰度偏好，支持图层拆分与高清直出。',
    tag: 'Unified Image Synthesis',
    image: '/art/glass-orchid.jpg',
    metrics: ['提交前实时校验模型能力边界', '生成前锁定确定性积分预估'],
  },
  {
    step: '03',
    title: '六模态导演级视频运镜生成',
    desc: '覆盖文生视频、首帧生视频、首尾帧平滑转场、图/视/音多模态参考、视频编辑与长镜头延长，SSE 实时推送任务流转进度。',
    tag: '6-Mode Video Pipeline',
    image: '/art/fjord-pavilion.jpg',
    metrics: ['六种视频生成模式同一操作台切换', '上游异常失败自动全额释放预留积分'],
  },
  {
    step: '04',
    title: '无限节点画布与 Open API / MCP 接入',
    desc: '在无限画布中将图片、视频与参考节点自由连线推演；同时支持 OpenAI 兼容图像接口、原生异步接口与 MCP 协议接入业务系统。',
    tag: 'Infinite Graph & OpenAPI',
    image: '/art/prism-sculpture.jpg',
    metrics: ['项目级空间隔离与持久化分组目录', '支持 AK/SK 配额治理与 OAuth PKCE'],
  },
] as const

type LegalKey = 'terms' | 'privacy' | 'safety'

const LEGAL_DOCUMENTS: Record<
  LegalKey,
  { title: string; updatedAt: string; clauses: Array<{ heading: string; body: string }> }
> = {
  terms: {
    title: `${siteBrand.name} 服务协议与授权说明`,
    updatedAt: '平台现行服务条款',
    clauses: [
      {
        heading: '1. 服务范围与账户凭证安全',
        body: '平台向注册用户提供图像生成、参考图编辑、多模态视频生成、无限创意画布、项目级资产管理及开发者 API 服务。请妥善保管登录凭证与 API 密钥。',
      },
      {
        heading: '2. 积分预估、预留与退回机制',
        body: '任务提交前依据所选路由模型、分辨率、时长与输出数量计算预估消耗并执行额度预留；任务成功后按实际产出结算，若上游生成失败自动全额退回预留积分。',
      },
      {
        heading: '3. 合规创作与生成成果使用',
        body: '用户基于合法提示词及自有授权参考素材生成的视觉资产归用户支配使用；禁止利用平台制作侵犯他人合法权益或违反法律法规的内容。',
      },
    ],
  },
  privacy: {
    title: '隐私保护与私有资产隔离说明',
    updatedAt: '数据安全规范',
    clauses: [
      {
        heading: '1. 项目级私有存储与签名访问',
        body: '您上传的参考素材及生成的图像、视频默认归属于对应私有项目空间，通过带时效签名的受控链接访问，未经您主动提交公开审核不会进入灵感公开广场。',
      },
      {
        heading: '2. 密钥脱敏与权限边界',
        body: '账户密码经单向哈希存储；开发者密钥（SK）仅在创建或重置时明文展示一次，支持按作用域、RPM 速率与积分上限精细管控。',
      },
    ],
  },
  safety: {
    title: 'AIGC 内容安全与平台治理说明',
    updatedAt: '内容合规规范',
    clauses: [
      {
        heading: '1. 公开作品审核机制',
        body: '用户申请发布至灵感广场的图像与视频作品须经后台审核通过后方可公开展示，且用户可随时撤回公开状态或删除自有资产。',
      },
      {
        heading: '2. 全链路任务与账单可追溯',
        body: '每次生成任务、预留冻结、核销扣费与异常退费均生成唯一可审计流水记录，可在个人中心与订单记录中随时核对。',
      },
    ],
  },
}

export function LandingPage() {
  const app = useApp()
  const pageRef = useRef<HTMLElement>(null)
  const isDark = app.themePreference.mode === 'dark'
  const themeMode: 'dark' | 'light' = isDark ? 'dark' : 'light'

  const [showIntro, setShowIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    try {
      return !window.sessionStorage.getItem(INTRO_SEEN_KEY)
    } catch {
      return false
    }
  })
  const [heroIndex, setHeroIndex] = useState(0)
  const [activeStep, setActiveStep] = useState(0)
  const [codeTab, setCodeTab] = useState<'curl' | 'sdk' | 'mcp'>('curl')
  const [copiedCode, setCopiedCode] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [legalKey, setLegalKey] = useState<LegalKey | null>(null)

  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogPlans, setCatalogPlans] = useState<CashierPlan[]>([])
  const [customAmount, setCustomAmount] = useState<CashierOptions['custom_amount'] | null>(null)
  const [catalogModels, setCatalogModels] = useState<PublicCatalogModel[]>([])

  useLandingMotion(pageRef)

  useEffect(() => {
    let alive = true
    userApi
      .listPublicCatalog()
      .then((res) => {
        if (!alive) return
        setCatalogPlans(checkoutPurchasablePlans(res.plans ?? []))
        setCustomAmount(res.custom_amount ?? null)
        setCatalogModels(res.models ?? [])
      })
      .catch(() => {
        // Keep clean empty fallback if catalog endpoint is temporarily unreachable.
      })
      .finally(() => {
        if (alive) setCatalogLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const imageModels = useMemo(
    () => catalogModels.filter((m) => m.media_type === 'image'),
    [catalogModels],
  )
  const videoModels = useMemo(
    () => catalogModels.filter((m) => m.media_type === 'video'),
    [catalogModels],
  )

  const heroShowcases = useMemo(
    () => [
      {
        id: 'prism',
        badge: `${imageModels[0]?.name || '光学图像路由'} · 高清文生图`,
        title: '暮色黑曜石双色棱镜悬浮雕塑',
        prompt:
          '巨型切面黑曜石与琥珀双色玻璃建筑雕塑悬浮于暮色镜湖之上，金色焦散光束穿透暗晶折射水面，中画幅建筑摄影质感',
        image: '/art/prism-sculpture.jpg',
        meta: `16:9 画幅 · ${imageModels[0]?.code || 'image_generation'}`,
      },
      {
        id: 'fjord',
        badge: `${videoModels[0]?.name || '多模态视频路由'} · 导演运镜`,
        title: '北欧峡湾悬崖混凝土美术馆长镜头',
        prompt:
          '镜头贴水面平稳推进，薄雾散开显露悬崖粗野主义展馆，室内暖金灯光倒映潮湿玄武岩露台，宽银幕电影镜头',
        image: '/art/fjord-pavilion.jpg',
        meta: `16:9 视频 · ${videoModels[0]?.code || 'video_generation'}`,
      },
      {
        id: 'orchid',
        badge: `${imageModels[1]?.name || imageModels[0]?.name || '参考图精修路由'} · 微距静物`,
        title: '烟熏吹制玻璃机械兰花与金丝发条',
        prompt:
          '暗场商业静物微距，半透明烟熏玻璃花瓣内嵌精密黄铜齿轮与发光金丝灯芯，浅景深锐利焦平面',
        image: '/art/glass-orchid.jpg',
        meta: `1:1 方画幅 · ${imageModels[1]?.code || imageModels[0]?.code || 'image_edit'}`,
      },
    ],
    [imageModels, videoModels],
  )

  const marqueeCapabilities = useMemo(() => {
    const modelItems = catalogModels.map((m) => ({
      name: m.name,
      tag: m.media_type === 'video' ? 'VIDEO' : 'IMAGE',
    }))
    const protocolItems = [
      { name: 'OpenAI Images API 兼容', tag: 'COMPAT' },
      { name: '原生异步生图 / 视频任务流', tag: 'SSE' },
      { name: '无限节点创意画布', tag: 'CANVAS' },
      { name: 'Claude / Cursor MCP 协议', tag: 'MCP' },
    ]
    return modelItems.length > 0 ? [...modelItems, ...protocolItems] : protocolItems
  }, [catalogModels])

  const activeHero = heroShowcases[heroIndex] ?? heroShowcases[0]
  const prismSculptureUrl = landingAssetUrl(import.meta.env.BASE_URL, '/art/prism-sculpture.jpg')
  const fjordPavilionUrl = landingAssetUrl(import.meta.env.BASE_URL, '/art/fjord-pavilion.jpg')

  const goWorkbench = () => app.navigate(app.isAuthenticated ? 'genpic' : 'login', { returnTo: 'genpic' })
  const goCanvas = () => app.navigate(app.isAuthenticated ? 'creative-canvas' : 'login', { returnTo: 'creative-canvas' })
  const goAssets = () => app.navigate(app.isAuthenticated ? 'gallery' : 'login', { returnTo: 'gallery' })
  const goCheckout = () => app.navigate(app.isAuthenticated ? 'checkout' : 'login', { returnTo: 'checkout' })
  const goApiKeys = () => app.navigate(app.isAuthenticated ? 'api-keys' : 'login', { returnTo: 'api-keys' })
  const toggleTheme = () => void app.setThemePreference({ mode: isDark ? 'light' : 'dark' })

  const finishIntro = () => {
    setShowIntro(false)
    try {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, '1')
    } catch {
      // Ignore private browsing sessionStorage restrictions.
    }
  }

  const replayIntro = () => {
    setMobileMenuOpen(false)
    setShowIntro(true)
  }

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false)
    const el = document.getElementById(id)
    if (el) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    }
  }

  const sampleImageModel = imageModels[0]?.code || 'nano-banana-2'
  const apiOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://mikiko.studio'

  const codeSnippets: Record<'curl' | 'sdk' | 'mcp', string> = {
    curl: `curl -X POST ${apiOrigin}/v1/images/generations \\
  -H "Authorization: Bearer $MIKIKO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${sampleImageModel}",
    "prompt": "半透明烟熏玻璃机械兰花，内部黄铜齿轮与发光金丝",
    "size": "1024x1024",
    "n": 1
  }'`,
    sdk: `import OpenAI from 'openai'

const client = new OpenAI({
  apiKey: process.env.MIKIKO_API_KEY,
  baseURL: '${apiOrigin}/v1',
})

const result = await client.images.generate({
  model: '${sampleImageModel}',
  prompt: '暮色黑曜石双色棱镜悬浮雕塑，金色焦散光束穿透暗晶',
  size: '1024x1024',
})`,
    mcp: `{
  "mcpServers": {
    "mikiko-studio": {
      "url": "${apiOrigin}/mcp",
      "headers": {
        "Authorization": "Bearer $MIKIKO_OAUTH_OR_API_TOKEN"
      }
    }
  }
}`,
  }

  const handleCopyCode = () => {
    void navigator.clipboard?.writeText(codeSnippets[codeTab])
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1800)
  }

  const customAmountEnabled = Boolean(customAmount?.enabled)
  const hasAnyPlanCard = catalogPlans.length > 0 || customAmountEnabled

  return (
    <main
      ref={pageRef}
      className="relative min-h-[100dvh] overflow-x-clip bg-[var(--u-bg)] text-[var(--u-text)] transition-colors duration-300"
    >
      <style>{`
        @media (prefers-reduced-motion: reduce) {
          .landing-marquee-track { display: none !important; }
          .landing-marquee-static { display: flex !important; }
        }
      `}</style>

      <IntroCurtain open={showIntro} themeMode={themeMode} onComplete={finishIntro} />

      {/* Floating Island Glass Header */}
      <header className="sticky top-0 z-40 px-4 pt-4">
        <nav
          aria-label="企业官网主导航"
          className="mx-auto flex h-16 max-w-7xl items-center justify-between rounded-full border border-[var(--u-border-strong)] bg-[var(--u-glass)] px-5 shadow-[var(--u-shadow)] backdrop-blur-xl"
        >
          <div className="flex items-center gap-7">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label={`${siteBrand.name} 首页`}
              className="text-left"
            >
              <PrismBrandMark />
            </button>

            <div className="hidden items-center gap-5 text-sm text-[var(--u-text-2)] xl:flex">
              <button
                type="button"
                onClick={() => scrollToSection('sec-capabilities')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                视觉引擎
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('sec-pipeline')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                创作工作流
              </button>
              <button
                type="button"
                onClick={goCanvas}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                无限画布
              </button>
              <button
                type="button"
                onClick={() => app.navigate('public-gallery')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                灵感广场
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('sec-developers')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                Open API &amp; MCP
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('sec-pricing')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                积分套餐
              </button>
              <button
                type="button"
                onClick={() => openDocsEntry('home')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                文档中心
              </button>
            </div>
          </div>

          <div className="hidden items-center gap-2.5 md:flex">
            <button
              type="button"
              onClick={toggleTheme}
              title="切换用户端黑曜石暗色 / 皓白石英亮色"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-border)] bg-[var(--u-surface-hover)] px-3 py-2 text-xs font-medium text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
            >
              {themeMode === 'dark' ? (
                <>
                  <Sun size={14} className="text-amber-400" />
                  <span>皓白亮色</span>
                </>
              ) : (
                <>
                  <Moon size={14} className="text-amber-600" />
                  <span>黑曜暗色</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={replayIntro}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-border)] bg-[var(--u-surface-hover)] px-3 py-2 text-xs text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)]"
            >
              <Sparkle size={13} weight="fill" className="text-amber-500" />
              序章
            </button>
            <button
              type="button"
              onClick={() => app.navigate(app.isAuthenticated ? 'home' : 'login')}
              className="rounded-full px-3.5 py-2 text-sm font-medium text-[var(--u-text-2)] transition-colors hover:text-[var(--u-text)]"
            >
              {app.isAuthenticated ? '控制台总览' : '登录'}
            </button>
            <MagnetButton
              onClick={goWorkbench}
              icon={<ArrowUpRight size={15} weight="bold" />}
            >
              立即开启创作
            </MagnetButton>
          </div>

          <button
            type="button"
            aria-label={mobileMenuOpen ? '关闭导航菜单' : '打开导航菜单'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] text-[var(--u-text)] md:hidden"
          >
            {mobileMenuOpen ? <X size={18} /> : <List size={18} />}
          </button>
        </nav>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.22 }}
              className="mx-auto mt-2 max-w-7xl rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-5 shadow-2xl backdrop-blur-2xl md:hidden"
            >
              <div className="flex flex-col gap-2.5 text-sm text-[var(--u-text)]">
                <button
                  type="button"
                  onClick={() => scrollToSection('sec-capabilities')}
                  className="rounded-xl px-3 py-2 text-left hover:bg-[var(--u-surface-hover)]"
                >
                  视觉引擎能力
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('sec-pipeline')}
                  className="rounded-xl px-3 py-2 text-left hover:bg-[var(--u-surface-hover)]"
                >
                  多模态工作流
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('sec-pricing')}
                  className="rounded-xl px-3 py-2 text-left hover:bg-[var(--u-surface-hover)]"
                >
                  积分充值套餐
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false)
                    app.navigate('public-gallery')
                  }}
                  className="rounded-xl px-3 py-2 text-left hover:bg-[var(--u-surface-hover)]"
                >
                  灵感公开广场
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false)
                    openDocsEntry('home')
                  }}
                  className="rounded-xl px-3 py-2 text-left hover:bg-[var(--u-surface-hover)]"
                >
                  开发者文档与 API
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="rounded-xl px-3 py-2 text-left text-[var(--u-accent-text)] hover:bg-[var(--u-surface-hover)]"
                >
                  切换为{themeMode === 'dark' ? '皓白石英亮色主题' : '黑曜石暗色主题'}
                </button>
                <div className="my-1 h-px bg-[var(--u-border)]" />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      app.navigate(app.isAuthenticated ? 'home' : 'login')
                    }}
                    className="flex-1 rounded-full border border-[var(--u-border-strong)] py-2.5 text-center font-medium text-[var(--u-text)]"
                  >
                    {app.isAuthenticated ? '控制台总览' : '登录 / 注册'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      goWorkbench()
                    }}
                    className="flex-1 rounded-full bg-amber-400 py-2.5 text-center font-semibold text-zinc-950"
                  >
                    立即开启创作
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* ====================================================================
       * SECTION 1: Asymmetric Interactive Split Hero
       * ================================================================== */}
      <section className="relative flex min-h-[calc(100dvh-88px)] items-center overflow-hidden px-6 pt-10 pb-16">
        <AuroraSilkCanvas intensity={1.05} themeMode={themeMode} />

        <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="space-y-7 lg:col-span-6">
            <StarBorderPill>
              <Sparkle size={13} weight="fill" className="text-amber-500" />
              <span>
                {catalogModels.length > 0
                  ? `已在线接入 ${catalogModels.map((m) => m.name).slice(0, 3).join(' · ')}${catalogModels.length > 3 ? ` 等 ${catalogModels.length} 款路由模型` : ''}`
                  : '多模态图像合成 · 六模态视频运镜 · 无限节点画布'}
              </span>
            </StarBorderPill>

            <h1 className="font-[var(--font-display)] text-4xl leading-[1.12] font-bold tracking-tight text-[var(--u-text)] sm:text-5xl xl:text-[56px]">
              <BlurSplitText
                themeMode={themeMode}
                segments={[
                  { text: '把每一次想象，' },
                  { text: '雕琢成电影级视觉母片', accent: true },
                ]}
              />
            </h1>

            <p className="max-w-[54ch] text-base leading-relaxed text-[var(--u-text-2)] sm:text-lg">
              集光学级生图、六模态首尾帧运镜视频、无限节点画布与企业级智能模型路由于一体的新一代多模态创作平台。
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <MagnetButton
                onClick={goWorkbench}
                icon={<ArrowUpRight size={16} weight="bold" />}
              >
                立即开启创作
              </MagnetButton>
              <MagnetButton
                variant="obsidian"
                onClick={goCanvas}
                icon={<Compass size={16} />}
              >
                探索无限画布
              </MagnetButton>
            </div>
          </div>

          {/* Right Interactive Live Prompt Showcase Pod */}
          <div className="lg:col-span-6">
            <TiltedCard maxTilt={5}>
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#080a10]">
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activeHero.id}
                    src={landingAssetUrl(import.meta.env.BASE_URL, activeHero.image)}
                    alt={activeHero.title}
                    initial={{ opacity: 0, scale: 1.06, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full object-cover"
                  />
                </AnimatePresence>

                <div className="absolute inset-0 bg-gradient-to-t from-[#07090f] via-[#07090f]/45 to-transparent" />

                <div className="absolute top-4 left-4 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0a0d15]/85 px-3 py-1 text-xs font-medium text-amber-300 backdrop-blur-md">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    {activeHero.badge}
                  </span>
                </div>

                <div className="absolute inset-x-4 bottom-4 space-y-3">
                  <div className="rounded-2xl border border-white/15 bg-[#0b0e17]/88 p-3.5 backdrop-blur-xl">
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-zinc-400">
                      <span>PROMPT TELEMETRY</span>
                      <span className="text-cyan-300">{activeHero.meta}</span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-100">
                      “{activeHero.prompt}”
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {heroShowcases.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setHeroIndex(idx)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition-all ${
                          idx === heroIndex
                            ? 'border-amber-400/70 bg-amber-400/20 text-white shadow-[0_0_20px_rgba(245,158,11,0.25)]'
                            : 'border-white/12 bg-[#0b0e17]/80 text-zinc-300 hover:border-white/30 hover:text-white'
                        }`}
                      >
                        <div className="truncate font-medium">{item.title}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </TiltedCard>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * SECTION 2: Real Online Models & Protocol Capabilities Marquee
       * ================================================================== */}
      <section className="overflow-hidden border-y border-[var(--u-border)] bg-[var(--u-bg-alt)] py-6">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-col items-center justify-between gap-6 md:flex-row">
            <span className="shrink-0 text-xs font-medium text-[var(--u-muted)]">
              当前平台已在线挂载的真实模型与标准协议
            </span>
            <div className="relative w-full overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
              <div className="landing-marquee-track animate-marquee flex w-max items-center gap-10">
                {[...marqueeCapabilities, ...marqueeCapabilities].map((cap, i) => (
                  <div
                    key={`${cap.name}-${i}`}
                    className="inline-flex items-center gap-2 text-[var(--u-text-2)] transition-colors hover:text-[var(--u-text)]"
                  >
                    <span className="rounded-md border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--u-accent-text)]">
                      {cap.tag}
                    </span>
                    <span className="font-[var(--font-display)] text-sm font-semibold">
                      {cap.name}
                    </span>
                  </div>
                ))}
              </div>
              <div
                className="landing-marquee-static flex-wrap items-center gap-5"
                style={{ display: 'none' }}
              >
                {marqueeCapabilities.map((cap) => (
                  <div
                    key={cap.name}
                    className="inline-flex items-center gap-2 text-[var(--u-text-2)]"
                  >
                    <span className="rounded border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--u-accent-text)]">
                      {cap.tag}
                    </span>
                    <span className="font-[var(--font-display)] text-xs font-semibold">
                      {cap.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * SECTION 3: 5-Cell Asymmetric Capabilities Bento
       * ================================================================== */}
      <section
        id="sec-capabilities"
        className="mx-auto max-w-7xl scroll-mt-28 px-6 py-28"
      >
        <div className="max-w-2xl space-y-4">
          <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--u-text)] sm:text-4xl">
            五大核心视觉引擎，告别碎片化工具拼接
          </h2>
          <p className="text-base leading-relaxed text-[var(--u-muted)]">
            每一块创作面板均与后台模型能力契约实时同步：无损参数保持、前置积分估价、多模态节点连线，让创作闭环自然顺畅。
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <SpotlightCard className="lg:col-span-7" onClick={goWorkbench}>
            <div className="relative flex min-h-[360px] flex-col justify-end overflow-hidden bg-[#090c13] p-7">
              <img
                src={prismSculptureUrl}
                alt="光学图像生成与参考图编辑"
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090f] via-[#07090f]/82 to-transparent" />
              <div className="relative z-10 space-y-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1 text-xs font-medium text-amber-300">
                  <MagicWand size={14} /> 原生光学合成与多参考图融合
                </span>
                <h3 className="text-2xl font-bold text-white">
                  从文本构图到多参考图一致性编辑
                </h3>
                <p className="max-w-xl text-sm leading-relaxed text-zinc-200">
                  按模型能力动态开放比例、分辨率档位、透明通道与参考图上限；增删参考图全程保留已选画幅与清晰度设置。
                </p>
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard
            className="lg:col-span-5"
            spotlightColor="var(--u-spotlight-cyan)"
            onClick={goWorkbench}
          >
            <div className="relative flex min-h-[360px] flex-col justify-end overflow-hidden bg-[#090c13] p-7">
              <img
                src={fjordPavilionUrl}
                alt="多模态视频运镜生成"
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090f] via-[#07090f]/85 to-transparent" />
              <div className="relative z-10 space-y-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-400/15 px-2.5 py-1 text-xs font-medium text-cyan-300">
                  <FilmStrip size={14} /> 六模态导演运镜引擎
                </span>
                <h3 className="text-2xl font-bold text-white">
                  首尾帧平滑转场与音视频协同参考
                </h3>
                <p className="text-sm leading-relaxed text-zinc-200">
                  同一面板覆盖文生视频、首帧生视频、首尾帧运镜、图/视/音多模态参考、视频编辑与视频延长。
                </p>
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard className="lg:col-span-4" onClick={goCanvas}>
            <div className="flex h-full min-h-[260px] flex-col justify-between p-7">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]">
                <Stack size={22} />
              </div>
              <div className="mt-6 space-y-2">
                <h3 className="text-xl font-semibold text-[var(--u-text)]">
                  无限节点创意画布
                </h3>
                <p className="text-sm leading-relaxed text-[var(--u-muted)]">
                  将图片节点、视频节点与参考素材可视化连线编排，选中节点直接唤出浮动创作台，结果自动沉淀并实时云端保存。
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--u-accent-text)]">
                进入无限画布 <ArrowUpRight size={14} />
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard
            className="lg:col-span-4"
            spotlightColor="var(--u-spotlight-cyan)"
            onClick={goAssets}
          >
            <div className="flex h-full min-h-[260px] flex-col justify-between p-7">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]">
                <Cube size={22} />
              </div>
              <div className="mt-6 space-y-2">
                <h3 className="text-xl font-semibold text-[var(--u-text)]">
                  项目隔离与持久化分组资产库
                </h3>
                <p className="text-sm leading-relaxed text-[var(--u-muted)]">
                  独立项目空间与左侧持久化分组目录树，支持框选与批量归档、公开作品申请及参数溯源详情抽屉一键回填工作台。
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--u-cyan-text)]">
                浏览资产金库 <ArrowUpRight size={14} />
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard className="lg:col-span-4">
            <div className="flex h-full min-h-[260px] flex-col justify-between p-7">
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-500/30 bg-[var(--u-emerald-soft)] text-[var(--u-emerald-text)]">
                  <Lightning size={22} />
                </div>
                <span className="font-mono text-xs font-semibold text-[var(--u-emerald-text)]">
                  ATOMIC LEDGER
                </span>
              </div>
              <div className="mt-6 space-y-2">
                <h3 className="text-xl font-semibold text-[var(--u-text)]">
                  前置锁定估价与失败自动退费
                </h3>
                <p className="text-sm leading-relaxed text-[var(--u-muted)]">
                  提交前实时计算积分报价与预留上限，多上游账号按权重调度与故障转移；生成失败自动全额释放预留额度，账单流水全程可查。
                </p>
              </div>
              <div className="mt-5 flex items-center gap-4 border-t border-[var(--u-border)] pt-4 font-mono text-xs text-[var(--u-text-2)]">
                <span>前置能力校验</span>
                <span>·</span>
                <span className="text-[var(--u-emerald-text)]">失败全额退回</span>
              </div>
            </div>
          </SpotlightCard>
        </div>
      </section>

      {/* ====================================================================
       * SECTION 4: Interactive 4-Stage Multimodal Workflow Stage
       * ================================================================== */}
      <section
        id="sec-pipeline"
        className="scroll-mt-28 border-y border-[var(--u-border)] bg-[var(--u-bg-alt)] py-28"
      >
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl space-y-4">
            <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--u-text)] sm:text-4xl">
              从灵感到成片归档的四步闭环管线
            </h2>
            <p className="text-base text-[var(--u-muted)]">
              点击任一阶段，查看提示词编排、图像生成、视频运镜与画布/API 交付如何无缝衔接。
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              {PIPELINE_STEPS.map((item, idx) => {
                const active = idx === activeStep
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    className={`w-full rounded-2xl border p-5 text-left transition-all duration-300 ${
                      active
                        ? 'border-[var(--u-accent-border)] bg-[var(--u-surface)] shadow-[0_16px_40px_-15px_rgba(245,158,11,0.2)]'
                        : 'border-[var(--u-border)] bg-[var(--u-surface)]/50 hover:border-[var(--u-border-strong)] hover:bg-[var(--u-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-mono text-xs font-semibold ${
                          active ? 'text-[var(--u-accent-text)]' : 'text-[var(--u-faint)]'
                        }`}
                      >
                        STAGE {item.step} // {item.tag}
                      </span>
                      {active ? (
                        <span className="h-2 w-2 rounded-full bg-amber-500 shadow-[0_0_10px_#f59e0b]" />
                      ) : null}
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-[var(--u-text)]">
                      {item.title}
                    </h3>
                    {active ? (
                      <motion.p
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mt-2 text-sm leading-relaxed text-[var(--u-muted)]"
                      >
                        {item.desc}
                      </motion.p>
                    ) : null}
                  </button>
                )
              })}
            </div>

            <div className="lg:col-span-7">
              <div className="bezel-shell">
                <div className="bezel-core relative overflow-hidden">
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#080a10]">
                    <AnimatePresence mode="wait">
                      <motion.img
                        key={PIPELINE_STEPS[activeStep].step}
                        src={landingAssetUrl(import.meta.env.BASE_URL, PIPELINE_STEPS[activeStep].image)}
                        alt={PIPELINE_STEPS[activeStep].title}
                        initial={{ opacity: 0, scale: 1.05 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full w-full object-cover"
                      />
                    </AnimatePresence>
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d14] via-[#0b0d14]/40 to-transparent" />
                    <div className="absolute inset-x-6 bottom-6 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap gap-2">
                        {PIPELINE_STEPS[activeStep].metrics.map((m) => (
                          <span
                            key={m}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0b0e17]/90 px-3.5 py-1.5 text-xs text-zinc-100 backdrop-blur-md"
                          >
                            <Check size={13} className="text-amber-400" />
                            {m}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={goWorkbench}
                        className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 transition-transform hover:scale-105"
                      >
                        实操体验 <Play size={12} weight="fill" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * SECTION 5: Enterprise Open API & MCP Native Ecosystem
       * ================================================================== */}
      <section
        id="sec-developers"
        className="mx-auto max-w-7xl scroll-mt-28 px-6 py-28"
      >
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <StarBorderPill>
              <TerminalWindow size={14} className="text-[var(--u-cyan-text)]" />
              <span>OpenAI 兼容接口 · 原生 MCP Server</span>
            </StarBorderPill>
            <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--u-text)] sm:text-4xl">
              一套密钥，统一调度平台生图与视频路由
            </h2>
            <p className="text-base leading-relaxed text-[var(--u-muted)]">
              无需在业务代码中分别对接多家上游的异构鉴权与计费。通过平台签发的 API 密钥或 OAuth PKCE 授权，即可直接调用 OpenAI 兼容端点、异步任务流或挂载至 Claude / Cursor MCP 客户端。
            </p>

            <div className="grid grid-cols-3 gap-4 pt-2">
              <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)] p-4">
                <div className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-text)]">
                  {catalogModels.length > 0 ? (
                    <CountUpNumber value={catalogModels.length} />
                  ) : (
                    '多引擎'
                  )}
                </div>
                <div className="mt-1 text-xs text-[var(--u-muted)]">在线路由模型</div>
              </div>
              <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)] p-4">
                <div className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-accent-text)]">
                  <CountUpNumber value={6} />
                </div>
                <div className="mt-1 text-xs text-[var(--u-muted)]">视频生成模式</div>
              </div>
              <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)] p-4">
                <div className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-cyan-text)]">
                  MCP
                </div>
                <div className="mt-1 text-xs text-[var(--u-muted)]">Agent 原生协议</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <MagnetButton
                variant="obsidian"
                onClick={() => openDocsEntry('home')}
                icon={<Code size={15} />}
              >
                阅读接入文档
              </MagnetButton>
              <button
                type="button"
                onClick={goApiKeys}
                className="rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
              >
                管理 API 密钥
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="bezel-shell">
              <div className="bezel-core overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--u-border)] bg-[var(--u-code-header)] px-5 py-3">
                  <div className="flex items-center gap-2">
                    {(['curl', 'sdk', 'mcp'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setCodeTab(tab)}
                        className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                          codeTab === tab
                            ? 'border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]'
                            : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                        }`}
                      >
                        {tab === 'curl'
                          ? 'OpenAI 兼容 cURL'
                          : tab === 'sdk'
                            ? 'OpenAI Node SDK'
                            : 'Claude / Cursor MCP'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 py-1 text-xs text-[var(--u-text-2)] hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
                  >
                    {copiedCode ? (
                      <>
                        <Check size={13} className="text-emerald-500" />
                        <span className="text-[var(--u-emerald-text)]">已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} />
                        <span>复制代码</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto bg-[var(--u-code-bg)] p-6 font-mono text-xs leading-6 text-[var(--u-text)]">
                  <code>{codeSnippets[codeTab]}</code>
                </pre>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
       * SECTION 6: Real Backend-Driven Recharge Packages (`/api/public/v1/catalog`)
       * ================================================================== */}
      <section
        id="sec-pricing"
        className="scroll-mt-28 border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] py-28"
      >
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--u-text)] sm:text-4xl">
                实时积分套餐，按量透明结算
              </h2>
              <p className="text-base text-[var(--u-muted)]">
                以下套餐与汇率实时同步自管理后台收银台配置（{pointsExchangeRules.join(' · ')}），生成失败 100% 自动退回预冻结积分。
              </p>
            </div>
            <button
              type="button"
              onClick={goCheckout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-4 py-2 text-xs font-semibold text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
            >
              前往积分收银台 <ArrowUpRight size={14} />
            </button>
          </div>

          {catalogLoading ? (
            <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-72 animate-pulse rounded-3xl border border-[var(--u-border)] bg-[var(--u-surface)] p-7"
                />
              ))}
            </div>
          ) : !hasAnyPlanCard ? (
            <div className="mt-12 rounded-3xl border border-[var(--u-border)] bg-[var(--u-surface)] p-10 text-center">
              <p className="text-base font-semibold text-[var(--u-text)]">
                当前暂未上架自助购买套餐
              </p>
              <p className="mt-2 text-sm text-[var(--u-muted)]">
                您仍可登录工作台使用体验额度或通过兑换码充值积分。
              </p>
              <button
                type="button"
                onClick={goCheckout}
                className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-6 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
              >
                进入收银台 / 兑换积分 <ArrowUpRight size={14} />
              </button>
            </div>
          ) : (
            <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {catalogPlans.map((plan, index) => {
                const basePts = Number(plan.points || 0)
                const bonusPts = Number(plan.bonus_points || 0)
                const totalPts = basePts + bonusPts
                const validity = checkoutPlanValidityLabel(plan)
                const featured =
                  catalogPlans.length > 1 ? index === catalogPlans.length - 1 : index === 0
                return (
                  <div
                    key={plan.plan_code}
                    className={`flex flex-col justify-between rounded-3xl border p-7 transition-all ${
                      featured
                        ? 'border-[var(--u-accent-border)] bg-[var(--u-surface)] shadow-[0_24px_60px_-15px_rgba(245,158,11,0.2)] ring-1 ring-amber-400/25'
                        : 'border-[var(--u-border)] bg-[var(--u-surface)] shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-semibold text-[var(--u-text)]">
                          {plan.plan_name}
                        </h3>
                        {bonusPts > 0 ? (
                          <span className="rounded-full bg-[var(--u-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--u-accent-text)]">
                            赠 {checkoutPoints(String(bonusPts))} 积分
                          </span>
                        ) : featured ? (
                          <span className="rounded-full bg-[var(--u-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--u-accent-text)]">
                            热门方案
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-5 flex items-baseline gap-2">
                        <span className="tabular-nums font-[var(--font-display)] text-4xl font-bold text-[var(--u-text)]">
                          {checkoutMoney(plan.price_cny)}
                        </span>
                        <span className="text-xs text-[var(--u-muted)]">
                          / 到账 {checkoutPoints(String(totalPts))} 积分
                        </span>
                      </div>

                      {plan.description ? (
                        <p className="mt-3 text-sm leading-relaxed text-[var(--u-muted)]">
                          {plan.description}
                        </p>
                      ) : null}

                      <ul className="mt-6 space-y-3 border-t border-[var(--u-border)] pt-6 text-sm text-[var(--u-text-2)]">
                        <li className="flex items-start gap-2.5">
                          <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-amber-500" />
                          <span>
                            基础面额 {checkoutPoints(String(basePts))} 积分
                            {bonusPts > 0 ? `，额外赠送 ${checkoutPoints(String(bonusPts))} 积分` : ''}
                          </span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-amber-500" />
                          <span>积分有效期：{validity}</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-amber-500" />
                          <span>通用全站在线生图、视频生成、提示词润色与 OpenAPI 调用</span>
                        </li>
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={goCheckout}
                      className={`mt-8 w-full rounded-full py-3 text-sm font-semibold transition-all ${
                        featured
                          ? 'bg-amber-400 text-zinc-950 shadow-sm hover:bg-amber-300'
                          : 'border border-[var(--u-border-strong)] bg-[var(--u-surface-hover)] text-[var(--u-text)] hover:border-[var(--u-accent-border)]'
                      }`}
                    >
                      选购此积分包
                    </button>
                  </div>
                )
              })}

              {customAmountEnabled && customAmount ? (
                <div className="flex flex-col justify-between rounded-3xl border border-[var(--u-cyan-border)] bg-[var(--u-surface)] p-7 shadow-sm">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-semibold text-[var(--u-text)]">
                        自定义金额灵活充值
                      </h3>
                      <span className="rounded-full bg-[var(--u-cyan-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--u-cyan-text)]">
                        按需直充
                      </span>
                    </div>

                    <div className="mt-5 flex items-baseline gap-2">
                      <span className="tabular-nums font-[var(--font-display)] text-3xl font-bold text-[var(--u-text)]">
                        {checkoutMoney(customAmount.min_amount_cny)} – {checkoutMoney(customAmount.max_amount_cny)}
                      </span>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed text-[var(--u-muted)]">
                      支持在限额区间内输入任意充值金额，支付完成后实时换算并写入账户积分余额。
                    </p>

                    <ul className="mt-6 space-y-3 border-t border-[var(--u-border)] pt-6 text-sm text-[var(--u-text-2)]">
                      <li className="flex items-start gap-2.5">
                        <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-cyan-500" />
                        <span>折算单价：{cnyPerPointLabel(customAmount.cny_per_point)}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-cyan-500" />
                        <span>同时支持在收银台使用积分兑换码核销入账</span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={goCheckout}
                    className="mt-8 w-full rounded-full border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] py-3 text-sm font-semibold text-[var(--u-cyan-text)] transition-all hover:brightness-95"
                  >
                    自定义金额充值
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </section>

      {/* ====================================================================
       * SECTION 7: Normative Multi-Column Enterprise Footer
       * ================================================================== */}
      <footer className="border-t border-[var(--u-border)] bg-[var(--u-panel)] pt-16 pb-12 text-sm text-[var(--u-muted)]">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-4 lg:col-span-2">
              <PrismBrandMark subtitle="PRISM MULTIMODAL STUDIO" />
              <p className="max-w-sm text-xs leading-relaxed text-[var(--u-muted)]">
                Mikiko Studio 为创作者、视觉团队与开发者提供统一的图像生成、多模态视频创作、无限节点画布及标准 API 接入体验。
              </p>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-[var(--u-emerald-soft)] px-3 py-1 text-xs font-medium text-[var(--u-emerald-text)]">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                多模态生成网关与任务流服务在线
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--u-text)]">
                核心创作模块
              </h4>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <button type="button" onClick={goWorkbench} className="hover:text-[var(--u-text)]">
                    图像与视频生成工作台
                  </button>
                </li>
                <li>
                  <button type="button" onClick={goCanvas} className="hover:text-[var(--u-text)]">
                    无限节点创意画布
                  </button>
                </li>
                <li>
                  <button type="button" onClick={goAssets} className="hover:text-[var(--u-text)]">
                    项目分组资产金库
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => app.navigate('public-gallery')}
                    className="hover:text-[var(--u-text)]"
                  >
                    灵感公开作品广场
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--u-text)]">
                开发者与生态
              </h4>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => openDocsEntry('footer')}
                    className="hover:text-[var(--u-text)]"
                  >
                    快速接入指南（Quickstart）
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openDocsEntry('footer')}
                    className="hover:text-[var(--u-text)]"
                  >
                    OpenAPI 3.1 接口参考
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openDocsEntry('footer')}
                    className="hover:text-[var(--u-text)]"
                  >
                    Claude / Cursor MCP 配置
                  </button>
                </li>
                <li>
                  <button type="button" onClick={goApiKeys} className="hover:text-[var(--u-text)]">
                    API 密钥与配额管理
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--u-text)]">
                政策条款与说明
              </h4>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalKey('terms')}
                    className="hover:text-[var(--u-accent-text)]"
                  >
                    平台服务协议与授权说明
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalKey('privacy')}
                    className="hover:text-[var(--u-accent-text)]"
                  >
                    隐私保护与资产隔离说明
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalKey('safety')}
                    className="hover:text-[var(--u-accent-text)]"
                  >
                    AIGC 内容安全与治理说明
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-[var(--u-border)] pt-8 text-xs text-[var(--u-faint)] sm:flex-row">
            <span>© 2026 Mikiko Studio. All rights reserved.</span>
            <div className="flex items-center gap-5">
              <button type="button" onClick={() => setLegalKey('terms')} className="hover:text-[var(--u-text)]">
                服务协议
              </button>
              <span>·</span>
              <button type="button" onClick={() => setLegalKey('privacy')} className="hover:text-[var(--u-text)]">
                隐私政策
              </button>
              <span>·</span>
              <button type="button" onClick={() => setLegalKey('safety')} className="hover:text-[var(--u-text)]">
                安全合规说明
              </button>
            </div>
          </div>
        </div>
      </footer>

      <AnimatePresence>
        {legalKey && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLegalKey(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={LEGAL_DOCUMENTS[legalKey].title}
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-7 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--u-accent-text)]">
                    <ShieldCheck size={15} /> {LEGAL_DOCUMENTS[legalKey].updatedAt}
                  </span>
                  <h3 className="mt-1 text-xl font-bold text-[var(--u-text)]">
                    {LEGAL_DOCUMENTS[legalKey].title}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label="关闭条款弹窗"
                  onClick={() => setLegalKey(null)}
                  className="rounded-full border border-[var(--u-border)] bg-[var(--u-surface-hover)] p-2 text-[var(--u-muted)] hover:text-[var(--u-text)]"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="mt-6 space-y-4">
                {LEGAL_DOCUMENTS[legalKey].clauses.map((c) => (
                  <div
                    key={c.heading}
                    className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-4"
                  >
                    <h4 className="text-sm font-semibold text-[var(--u-text)]">
                      {c.heading}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--u-muted)]">
                      {c.body}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setLegalKey(null)}
                  className="rounded-full bg-amber-400 px-5 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
                >
                  我已阅读并知悉
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  )
}

export default LandingPage
