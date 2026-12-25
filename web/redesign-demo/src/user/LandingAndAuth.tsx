import React, { useState } from 'react'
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
  LockKey,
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
import {
  AuroraSilkCanvas,
  BlurSplitText,
  CountUpNumber,
  MagnetButton,
  SpotlightCard,
  StarBorderPill,
  TiltedCard,
} from '../components/reactbits'
import { LEGAL_DOCUMENTS, UserRoute } from '../data/mockData'

/* ============================================================================
 * Unified Brand Mark — Adaptive across Obsidian Dark & Alabaster Quartz Light!
 * ========================================================================== */
export function PrismBrandMark({
  size = 'md',
  subtitle,
  forceDark = false,
}: {
  size?: 'sm' | 'md' | 'lg'
  subtitle?: string
  forceDark?: boolean
}) {
  const box =
    size === 'sm'
      ? 'h-8 w-8 rounded-xl'
      : size === 'lg'
        ? 'h-11 w-11 rounded-2xl'
        : 'h-9 w-9 rounded-xl'
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`relative flex ${box} items-center justify-center border border-amber-400/35 bg-gradient-to-br from-[#161a26] to-[#0a0c12] shadow-[0_0_20px_-4px_rgba(245,158,11,0.4)]`}
      >
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none">
          <path
            d="M16 4L28 25H4L16 4Z"
            stroke="url(#mikikoBrandGrad)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M10 25L16 13.5L22 25" stroke="#22D3EE" strokeWidth="1.8" />
          <defs>
            <linearGradient id="mikikoBrandGrad" x1="4" y1="4" x2="28" y2="25">
              <stop stopColor="#FDE68A" />
              <stop offset="0.6" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#22D3EE" />
            </linearGradient>
          </defs>
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={`font-[var(--font-display)] text-[15px] font-semibold tracking-tight ${
            forceDark ? 'text-white' : 'text-[var(--u-text)]'
          }`}
        >
          Mikiko{' '}
          <span className={forceDark ? 'text-amber-300' : 'text-[var(--u-accent-text)]'}>
            Studio
          </span>
        </span>
        {subtitle && (
          <span
            className={`mt-1 font-mono text-[10px] ${
              forceDark ? 'text-zinc-400' : 'text-[var(--u-faint)]'
            }`}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  )
}

const HERO_SHOWCASES = [
  {
    id: 'prism',
    badge: 'Seedream 5.0 Pro · 4K 光学直出',
    title: '暮色黑曜石双色棱镜悬浮雕塑',
    prompt:
      '巨型切面黑曜石与琥珀双色玻璃建筑雕塑悬浮于暮色镜湖之上，金色焦散光束穿透暗晶折射水面，哈苏中画幅 f/2.8',
    image: '/art/prism-sculpture.jpg',
    meta: '3840 × 2160 · 耗时 6.2s · 24 积分',
  },
  {
    id: 'fjord',
    badge: 'Seedance 2.5 Director · 首尾帧电影运镜',
    title: '北欧峡湾悬崖混凝土美术馆长镜头',
    prompt:
      '无人机贴水面平稳推进，薄雾散开显露悬崖粗野主义展馆，室内暖金灯光倒映潮湿玄武岩露台，变形宽银幕 60fps',
    image: '/art/fjord-pavilion.jpg',
    meta: '1080P 60fps · 6.0s 视频 · 145 积分',
  },
  {
    id: 'orchid',
    badge: 'Flux.1 Pro Ultra · 微距商业静物',
    title: '烟熏吹制玻璃机械兰花与金丝发条',
    prompt:
      '暗场高奢商业静物微距，半透明烟熏玻璃花瓣内嵌精密黄铜齿轮与发光金丝灯芯，极浅景深锐利焦平面',
    image: '/art/glass-orchid.jpg',
    meta: '2048 × 2048 · 耗时 7.8s · 24 积分',
  },
]

const PIPELINE_STEPS = [
  {
    step: '01',
    title: '结构化提示词与资产编排',
    desc: '内置 Lexical 模板语法，直接通过 {{动态变量}} 与 @私有资产 锚定角色设定、材质色板与镜头语言，一次编写批量裂变。',
    tag: 'Lexical Token Composer',
    image: '/art/mode-text.webp',
    metrics: ['支持多达 5 张多角色参考融合', 'AI 导演级镜头语言一键润色'],
  },
  {
    step: '02',
    title: '多引擎路由生图与图层级精修',
    desc: '聚合 Seedream 5.0、Flux.1 Ultra、GPT-Image 1.5 等旗舰模型，切换参考图绝不丢失画幅参数，支持透明通道与局部无损重绘。',
    tag: 'Non-Destructive Optical Synth',
    image: '/art/glass-orchid.jpg',
    metrics: ['毫秒级主备通道自动故障转移', '确定性实时积分预估（零闪烁）'],
  },
  {
    step: '03',
    title: '六模态导演级视频运镜生成',
    desc: '从文生视频、首帧定格、首尾帧平滑转场，到图片+视频+音频三模态协同参考与长镜头无损续写，精准掌控每一帧运动张力。',
    tag: '6-Mode Cinema Motion',
    image: '/art/fjord-pavilion.jpg',
    metrics: ['1080P 60fps 电影帧率直出', '失败 3 秒全额自动退回预扣积分'],
  },
  {
    step: '04',
    title: '无限节点画布与企业级 API / MCP 交付',
    desc: '在无限画布中将剧本、分镜图、视频节点自由连线推演；同时通过一条 OpenAI 兼容接口或 MCP 协议无缝接入你的业务流水线。',
    tag: 'Infinite Graph & MCP Native',
    image: '/art/prism-sculpture.jpg',
    metrics: ['Claude / Cursor 原生 MCP 即插即用', '细粒度项目资产分组与密钥配额'],
  },
]

const PARTNER_STUDIOS = [
  { name: 'ATELIER SOLIS', glyph: '◆' },
  { name: 'KUROKAWA FILM', glyph: '▲' },
  { name: 'LINNEA ARCH', glyph: '◉' },
  { name: 'MAISON VERRE', glyph: '❖' },
  { name: 'VESPERA LABS', glyph: '✦' },
  { name: 'PRISMA GAMES', glyph: '⬡' },
  { name: 'NORDIC FRAME', glyph: '▣' },
]

/* ============================================================================
 * 1. Enterprise Art-Direction Official Website (`LandingView` — Dual Theme!)
 * ========================================================================== */
export function LandingView({
  themeMode,
  onToggleTheme,
  onNavigate,
  onReplayIntro,
}: {
  themeMode: 'dark' | 'light'
  onToggleTheme: () => void
  onNavigate: (route: UserRoute) => void
  onReplayIntro: () => void
}) {
  const [heroIndex, setHeroIndex] = useState(0)
  const [activeStep, setActiveStep] = useState(0)
  const [codeTab, setCodeTab] = useState<'curl' | 'sdk' | 'mcp'>('sdk')
  const [copiedCode, setCopiedCode] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [legalKey, setLegalKey] = useState<'terms' | 'privacy' | 'safety' | null>(null)

  const activeHero = HERO_SHOWCASES[heroIndex]

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false)
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const codeSnippets: Record<'curl' | 'sdk' | 'mcp', string> = {
    sdk: `import { MikikoClient } from '@mikiko/sdk'

const studio = new MikikoClient({ apiKey: process.env.MIKIKO_KEY })

// 自动智能路由主备集群 + 确定性积分计费
const shot = await studio.videos.generate({
  model: 'seedance-2-5-director',
  mode: 'first_last_frame_to_video',
  prompt: '贴黑曜石镜湖推进，金色焦散光束穿透暮雾',
  firstFrameAssetId: 'ast_901',
  lastFrameAssetId: 'ast_902',
  resolution: '1080p',
})`,
    curl: `curl -X POST https://mikiko.studio/api/open/v1/images/generations \\
  -H "Authorization: Bearer mk_live_98a7f6c2e4..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "seedream-5-pro",
    "prompt": "半透明烟熏玻璃机械兰花，内部黄铜齿轮与发光金丝",
    "size": "2048x2048",
    "quality": "ultra"
  }'`,
    mcp: `{
  "mcpServers": {
    "mikiko-prism-studio": {
      "url": "https://mikiko.studio/api/mcp/sse",
      "headers": {
        "Authorization": "Bearer mk_live_oauth_pkce_token"
      }
    }
  }
}`,
  }

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(codeSnippets[codeTab])
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1800)
  }

  return (
    <div className="relative min-h-[100dvh] bg-[var(--u-bg)] text-[var(--u-text)] transition-colors duration-300">
      {/* Floating Island Glass Header */}
      <header className="sticky top-10 z-40 px-4 pt-4">
        <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between rounded-full border border-[var(--u-border-strong)] bg-[var(--u-glass)] px-5 shadow-[var(--u-shadow)] backdrop-blur-xl">
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="text-left"
            >
              <PrismBrandMark />
            </button>

            <div className="hidden items-center gap-6 text-sm text-[var(--u-text-2)] lg:flex">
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
                onClick={() => onNavigate('canvas')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                无限画布
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('sec-developers')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                Open API & MCP
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('sec-pricing')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                算力方案
              </button>
              <button
                type="button"
                onClick={() => onNavigate('docs')}
                className="transition-colors hover:text-[var(--u-text)]"
              >
                文档中心
              </button>
            </div>
          </div>

          <div className="hidden items-center gap-2.5 md:flex">
            <button
              type="button"
              onClick={onToggleTheme}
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
              onClick={onReplayIntro}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-border)] bg-[var(--u-surface-hover)] px-3 py-2 text-xs text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)]"
            >
              <Sparkle size={13} weight="fill" className="text-amber-500" />
              序章
            </button>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="rounded-full px-3.5 py-2 text-sm font-medium text-[var(--u-text-2)] transition-colors hover:text-[var(--u-text)]"
            >
              登录
            </button>
            <MagnetButton
              onClick={() => onNavigate('workbench')}
              icon={<ArrowUpRight size={15} weight="bold" />}
            >
              立即开启创作
            </MagnetButton>
          </div>

          {/* Mobile Hamburger Trigger */}
          <button
            type="button"
            aria-label="打开导航菜单"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] text-[var(--u-text)] md:hidden"
          >
            {mobileMenuOpen ? <X size={18} /> : <List size={18} />}
          </button>
        </nav>

        {/* Mobile Glass Navigation Sheet */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.22 }}
              className="mx-auto mt-2 max-w-7xl rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-5 shadow-2xl backdrop-blur-2xl md:hidden"
            >
              <div className="flex flex-col gap-3 text-sm text-[var(--u-text)]">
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
                  onClick={() => {
                    setMobileMenuOpen(false)
                    onNavigate('docs')
                  }}
                  className="rounded-xl px-3 py-2 text-left hover:bg-[var(--u-surface-hover)]"
                >
                  开发者文档与 API
                </button>
                <button
                  type="button"
                  onClick={onToggleTheme}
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
                      onNavigate('login')
                    }}
                    className="flex-1 rounded-full border border-[var(--u-border-strong)] py-2.5 text-center font-medium text-[var(--u-text)]"
                  >
                    登录 / 注册
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      onNavigate('workbench')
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
      <section className="relative flex min-h-[calc(100dvh-104px)] items-center overflow-hidden px-6 pt-10 pb-16">
        <AuroraSilkCanvas intensity={1.05} themeMode={themeMode} />

        <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="space-y-7 lg:col-span-6">
            <StarBorderPill>
              <Sparkle size={13} weight="fill" className="text-amber-500" />
              <span>Seedream 5.0 Pro 与 Seedance 2.5 导演引擎现已全量上线</span>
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
                onClick={() => onNavigate('workbench')}
                icon={<ArrowUpRight size={16} weight="bold" />}
              >
                立即开启创作
              </MagnetButton>
              <MagnetButton
                variant="obsidian"
                onClick={() => onNavigate('canvas')}
                icon={<Compass size={16} />}
              >
                探索无限画布
              </MagnetButton>
            </div>
          </div>

          {/* Right Interactive Live Prompt Showcase Pod (Photo surface keeps dark cinema scrim for crisp overlay legibility!) */}
          <div className="lg:col-span-6">
            <TiltedCard maxTilt={5}>
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#080a10]">
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activeHero.id}
                    src={activeHero.image}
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
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                      <span>PROMPT TELEMETRY</span>
                      <span className="text-cyan-300">{activeHero.meta}</span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-zinc-100">
                      “{activeHero.prompt}”
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {HERO_SHOWCASES.map((item, idx) => (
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
       * SECTION 2: Trusted Studio Marquee Strip
       * ================================================================== */}
      <section className="border-y border-[var(--u-border)] bg-[var(--u-bg-alt)] py-7 overflow-hidden">
        <div className="mx-auto max-w-7xl px-6">
          <div className="flex flex-col items-center justify-between gap-6 md:flex-row">
            <span className="shrink-0 text-xs font-medium text-[var(--u-muted)]">
              深受全球视觉工作室与 AIGC 研发团队信赖
            </span>
            <div className="relative w-full overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
              <div className="animate-marquee flex w-max items-center gap-12">
                {[...PARTNER_STUDIOS, ...PARTNER_STUDIOS].map((studio, i) => (
                  <div
                    key={`${studio.name}-${i}`}
                    className="inline-flex items-center gap-2.5 text-[var(--u-muted)] transition-colors hover:text-[var(--u-text)]"
                  >
                    <span className="text-amber-500">{studio.glyph}</span>
                    <span className="font-[var(--font-display)] text-sm font-semibold tracking-wider">
                      {studio.name}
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
        className="scroll-mt-28 mx-auto max-w-7xl px-6 py-28"
      >
        <div className="max-w-2xl space-y-4">
          <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--u-text)] sm:text-4xl">
            五大核心视觉引擎，告别碎片化工具拼接
          </h2>
          <p className="text-base leading-relaxed text-[var(--u-muted)]">
            每一块创作面板均经过精密重构：无损参数保持、确定性毫秒报价、多模态自由连线，让灵感流转毫无阻滞。
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cell 1 (Photographic card — always uses dark cinema scrim for crisp white copy over artwork) */}
          <SpotlightCard
            className="lg:col-span-7"
            onClick={() => onNavigate('workbench')}
          >
            <div className="relative flex min-h-[360px] flex-col justify-end overflow-hidden bg-[#090c13] p-7">
              <img
                src="/art/prism-sculpture.jpg"
                alt="4K 光学图像生成"
                className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090f] via-[#07090f]/82 to-transparent" />
              <div className="relative z-10 space-y-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1 text-xs font-medium text-amber-300">
                  <MagicWand size={14} /> 4K 原生光学合成与参考图融合
                </span>
                <h3 className="text-2xl font-bold text-white">
                  从一句描述到多参考图角色一致性精修
                </h3>
                <p className="max-w-xl text-sm leading-relaxed text-zinc-200">
                  聚合 Seedream 5.0 Pro、Flux.1 Ultra 与 GPT-Image 1.5。支持最多 5 张资产图叠加、局部遮罩重绘与图层拆分，增删参考图全程保留已选画幅与画质参数。
                </p>
              </div>
            </div>
          </SpotlightCard>

          {/* Cell 2 (Photographic card) */}
          <SpotlightCard
            className="lg:col-span-5"
            spotlightColor="var(--u-spotlight-cyan)"
            onClick={() => onNavigate('workbench')}
          >
            <div className="relative flex min-h-[360px] flex-col justify-end overflow-hidden bg-[#090c13] p-7">
              <img
                src="/art/fjord-pavilion.jpg"
                alt="导演级多模态视频生成"
                className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090f] via-[#07090f]/85 to-transparent" />
              <div className="relative z-10 space-y-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-400/15 px-2.5 py-1 text-xs font-medium text-cyan-300">
                  <FilmStrip size={14} /> 六模态导演运镜引擎
                </span>
                <h3 className="text-2xl font-bold text-white">
                  首尾帧平滑插值与音视频协同参考
                </h3>
                <p className="text-sm leading-relaxed text-zinc-200">
                  涵盖文生视频、首帧生视频、首尾帧运镜、图/视/音三角色参考、视频风格重绘与长镜头续写。
                </p>
              </div>
            </div>
          </SpotlightCard>

          {/* Cell 3 (Surface card — adapts seamlessly to Alabaster Quartz Light / Obsidian Dark!) */}
          <SpotlightCard
            className="lg:col-span-4"
            onClick={() => onNavigate('canvas')}
          >
            <div className="flex h-full min-h-[260px] flex-col justify-between p-7">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]">
                <Stack size={22} />
              </div>
              <div className="mt-6 space-y-2">
                <h3 className="text-xl font-semibold text-[var(--u-text)]">
                  零遮挡无限创意画布
                </h3>
                <p className="text-sm leading-relaxed text-[var(--u-muted)]">
                  将提示词变量、参考图与视频节点可视化连线推演。中心锚定缩放、独立 HUD 屏幕菜单与自适应灵动 Dock，彻底告别控件打架。
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--u-accent-text)]">
                进入画布试玩 <ArrowUpRight size={14} />
              </div>
            </div>
          </SpotlightCard>

          {/* Cell 4 */}
          <SpotlightCard
            className="lg:col-span-4"
            spotlightColor="var(--u-spotlight-cyan)"
            onClick={() => onNavigate('gallery')}
          >
            <div className="flex h-full min-h-[260px] flex-col justify-between p-7">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]">
                <Cube size={22} />
              </div>
              <div className="mt-6 space-y-2">
                <h3 className="text-xl font-semibold text-[var(--u-text)]">
                  一级持久化分组资产金库
                </h3>
                <p className="text-sm leading-relaxed text-[var(--u-muted)]">
                  独立项目与多级分组目录树，支持批量归档、星标精选及图像/视频一体化的参数溯源详情抽屉，一键回填创作台。
                </p>
              </div>
              <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--u-cyan-text)]">
                浏览资产金库 <ArrowUpRight size={14} />
              </div>
            </div>
          </SpotlightCard>

          {/* Cell 5 */}
          <SpotlightCard className="lg:col-span-4">
            <div className="flex h-full min-h-[260px] flex-col justify-between p-7">
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-500/30 bg-[var(--u-emerald-soft)] text-[var(--u-emerald-text)]">
                  <Lightning size={22} />
                </div>
                <span className="font-mono text-xs font-semibold text-[var(--u-emerald-text)]">
                  99.94% SLA
                </span>
              </div>
              <div className="mt-6 space-y-2">
                <h3 className="text-xl font-semibold text-[var(--u-text)]">
                  确定性积分账本与毫秒容灾
                </h3>
                <p className="text-sm leading-relaxed text-[var(--u-muted)]">
                  生成前锁定精确积分报价，多通道健康探测自动绕过拥塞节点；任何上游异常 3 秒内自动全额退费，账目清晰可审计。
                </p>
              </div>
              <div className="mt-5 flex items-center gap-4 border-t border-[var(--u-border)] pt-4 font-mono text-xs text-[var(--u-text-2)]">
                <span>
                  平均首包 <strong className="text-[var(--u-text)]">180ms</strong>
                </span>
                <span>·</span>
                <span>
                  自动退费{' '}
                  <strong className="text-[var(--u-emerald-text)]">100%</strong>
                </span>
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
              从灵感到商业成片的四步闭环管线
            </h2>
            <p className="text-base text-[var(--u-muted)]">
              点击任一阶段，预览各个创作环节在重构后如何丝滑衔接。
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
                      {active && (
                        <span className="h-2 w-2 rounded-full bg-amber-500 shadow-[0_0_10px_#f59e0b]" />
                      )}
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-[var(--u-text)]">
                      {item.title}
                    </h3>
                    {active && (
                      <motion.p
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mt-2 text-sm leading-relaxed text-[var(--u-muted)]"
                      >
                        {item.desc}
                      </motion.p>
                    )}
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
                        src={PIPELINE_STEPS[activeStep].image}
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
                        onClick={() => onNavigate('workbench')}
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
        className="scroll-mt-28 mx-auto max-w-7xl px-6 py-28"
      >
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <StarBorderPill>
              <TerminalWindow size={14} className="text-[var(--u-cyan-text)]" />
              <span>OpenAI 兼容接口 · 原生 MCP Server</span>
            </StarBorderPill>
            <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--u-text)] sm:text-4xl">
              一套密钥，调度全球顶尖生图与视频集群
            </h2>
            <p className="text-base leading-relaxed text-[var(--u-muted)]">
              无需分别维护火山方舟、OpenAI、Flux 或可灵的异构鉴权与限流对账。通过统一抽象路由模型与 OAuth PKCE 授权，2 分钟内将多模态生成能力接入业务应用或 Claude / Cursor 智能体。
            </p>

            <div className="grid grid-cols-3 gap-4 pt-2">
              <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)] p-4">
                <div className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-text)]">
                  <CountUpNumber value={18} suffix="+" />
                </div>
                <div className="mt-1 text-xs text-[var(--u-muted)]">旗舰路由模型</div>
              </div>
              <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)] p-4">
                <div className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-accent-text)]">
                  <CountUpNumber value={99.9} decimals={1} suffix="%" />
                </div>
                <div className="mt-1 text-xs text-[var(--u-muted)]">主备自动容灾</div>
              </div>
              <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)] p-4">
                <div className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-cyan-text)]">
                  MCP
                </div>
                <div className="mt-1 text-xs text-[var(--u-muted)]">Agent 零代码挂载</div>
              </div>
            </div>

            <div className="pt-2">
              <MagnetButton
                variant="obsidian"
                onClick={() => onNavigate('docs')}
                icon={<Code size={15} />}
              >
                阅读接入文档
              </MagnetButton>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="bezel-shell">
              <div className="bezel-core overflow-hidden">
                <div className="flex items-center justify-between border-b border-[var(--u-border)] bg-[var(--u-code-header)] px-5 py-3">
                  <div className="flex items-center gap-2">
                    {(['sdk', 'curl', 'mcp'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setCodeTab(tab)}
                        className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                          codeTab === tab
                            ? 'bg-[var(--u-accent-soft)] text-[var(--u-accent-text)] border border-[var(--u-accent-border)]'
                            : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                        }`}
                      >
                        {tab === 'sdk'
                          ? 'TypeScript SDK'
                          : tab === 'curl'
                            ? 'Open API cURL'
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
       * SECTION 6: Transparent Compute Pricing Tiers
       * ================================================================== */}
      <section
        id="sec-pricing"
        className="scroll-mt-28 border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] py-28"
      >
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl space-y-3">
            <h2 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-[var(--u-text)] sm:text-4xl">
              透明阶梯算力，按量精准扣减
            </h2>
            <p className="text-base text-[var(--u-muted)]">
              100 积分 = 1 银币（约 ¥1.00 基准算力），所有套餐积分永不过期，生成失败 100% 秒级退回。
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                name: 'Creator 独立创作者',
                price: '¥39',
                unit: '/ 4,200 积分包',
                desc: '适合个人设计师日常概念草图、电商海报与高清精修试错。',
                featured: false,
                perks: [
                  '约可生成 175 张 Seedream 5.0 4K 大片',
                  '支持无限创意画布与 10GB 私有资产库',
                  '全部 6 种导演级视频生成模式解锁',
                  '生成作品享有完整个人及商业授权',
                ],
              },
              {
                name: 'Studio 视觉工作室',
                price: '¥198',
                unit: '/ 24,000 积分包（赠 20%）',
                desc: '适合广告创意团队、短剧分镜制作与高频多模态工作流生产。',
                featured: true,
                perks: [
                  '约可生成 1,000 张 4K 图像或 165 条高清视频',
                  '高优先级专属推理队列（高峰期零排队）',
                  '多项目空间隔离与持久化分组资产库',
                  '支持创建 20 组独立配额 Open API 密钥',
                ],
              },
              {
                name: 'Enterprise 企业集群',
                price: '定制',
                unit: '/ 专属并发与私有池',
                desc: '面向业务级 AIGC 产品集成、自动化流水线与高安全合规团队。',
                featured: false,
                perks: [
                  '自定义主备模型路由策略与专属并发池',
                  '企业 OIDC / SSO 单点登录与细粒度审计',
                  '独立对象存储桶挂载（S3 / OSS / COS）',
                  '99.9% SLA 保障与专属架构师技术支持',
                ],
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-3xl border p-7 transition-all ${
                  plan.featured
                    ? 'border-[var(--u-accent-border)] bg-[var(--u-surface)] shadow-[0_24px_60px_-15px_rgba(245,158,11,0.2)] ring-1 ring-amber-400/25'
                    : 'border-[var(--u-border)] bg-[var(--u-surface)] shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-[var(--u-text)]">
                      {plan.name}
                    </h3>
                    {plan.featured && (
                      <span className="rounded-full bg-[var(--u-accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--u-accent-text)]">
                        主力推荐
                      </span>
                    )}
                  </div>
                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="tabular-nums font-[var(--font-display)] text-4xl font-bold text-[var(--u-text)]">
                      {plan.price}
                    </span>
                    <span className="text-xs text-[var(--u-muted)]">{plan.unit}</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--u-muted)]">
                    {plan.desc}
                  </p>
                  <ul className="mt-6 space-y-3 border-t border-[var(--u-border)] pt-6 text-sm text-[var(--u-text-2)]">
                    {plan.perks.map((perk) => (
                      <li key={perk} className="flex items-start gap-2.5">
                        <Check
                          size={16}
                          weight="bold"
                          className="mt-0.5 shrink-0 text-amber-500"
                        />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className={`mt-8 w-full rounded-full py-3 text-sm font-semibold transition-all ${
                    plan.featured
                      ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300 shadow-sm'
                      : 'border border-[var(--u-border-strong)] bg-[var(--u-surface-hover)] text-[var(--u-text)] hover:border-[var(--u-accent-border)]'
                  }`}
                >
                  立即开通方案
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ====================================================================
       * SECTION 7: Normative Multi-Column Enterprise Footer
       * ================================================================== */}
      <footer className="border-t border-[var(--u-border)] bg-[var(--u-panel)] pt-16 pb-12 text-sm text-[var(--u-muted)]">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-4 lg:col-span-2">
              <PrismBrandMark subtitle="PRISM MULTIMODAL ENGINE" />
              <p className="max-w-sm text-xs leading-relaxed text-[var(--u-muted)]">
                Mikiko Gallery Studio 致力于为视觉艺术家、导演团队与 AI 开发者提供兼具美学质感与工业级确定性的图像及视频生成基础设施。
              </p>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-[var(--u-emerald-soft)] px-3 py-1 text-xs font-medium text-[var(--u-emerald-text)]">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                全集群主备模型节点运行正常 · P95 182ms
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--u-text)]">
                核心产品矩阵
              </h4>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('workbench')}
                    className="hover:text-[var(--u-text)]"
                  >
                    光学图像生成操作台
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('workbench')}
                    className="hover:text-[var(--u-text)]"
                  >
                    导演级多模态视频工作台
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('canvas')}
                    className="hover:text-[var(--u-text)]"
                  >
                    无限节点创意画布
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('gallery')}
                    className="hover:text-[var(--u-text)]"
                  >
                    项目分组资产金库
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
                    onClick={() => onNavigate('docs')}
                    className="hover:text-[var(--u-text)]"
                  >
                    快速接入指南（Quickstart）
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('docs')}
                    className="hover:text-[var(--u-text)]"
                  >
                    OpenAPI 在线交互沙盒
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('docs')}
                    className="hover:text-[var(--u-text)]"
                  >
                    Claude / Cursor MCP 配置
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate('login')}
                    className="hover:text-[var(--u-text)]"
                  >
                    API 密钥与配额控制台
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--u-text)]">
                政策条款与合规
              </h4>
              <ul className="space-y-2.5 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalKey('terms')}
                    className="hover:text-[var(--u-accent-text)]"
                  >
                    平台服务协议与商业授权
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalKey('privacy')}
                    className="hover:text-[var(--u-accent-text)]"
                  >
                    隐私保护与零训练承诺
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalKey('safety')}
                    className="hover:text-[var(--u-accent-text)]"
                  >
                    AIGC 内容安全与溯源公约
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-[var(--u-border)] pt-8 text-xs text-[var(--u-faint)] sm:flex-row">
            <span>© 2026 Mikiko Gallery Studio. All rights reserved.</span>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setLegalKey('terms')}
                className="hover:text-[var(--u-text)]"
              >
                服务协议
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setLegalKey('privacy')}
                className="hover:text-[var(--u-text)]"
              >
                隐私政策
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => setLegalKey('safety')}
                className="hover:text-[var(--u-text)]"
              >
                安全合规说明
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Interactive Legal & Policy Modal */}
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
    </div>
  )
}

/* ============================================================================
 * 2. Silky Unified Auth Portal (`AuthView` — Dual Theme!)
 * ========================================================================== */
export function AuthView({
  themeMode,
  onAuthenticated,
  onBackToLanding,
}: {
  themeMode: 'dark' | 'light'
  onAuthenticated: () => void
  onBackToLanding: () => void
}) {
  const [authMode, setAuthMode] = useState<'otp' | 'password'>('otp')
  const [email, setEmail] = useState('893721708@qq.com')
  const [code, setCode] = useState('684920')
  const [password, setPassword] = useState('mikiko2026!')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [otpSent, setOtpSent] = useState(false)

  const validateAndSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('请输入有效的电子邮箱地址（例如 creator@studio.com）')
      return
    }
    if (authMode === 'password' && password.length < 8) {
      setError('安全策略要求密码长度至少为 8 个字符')
      return
    }
    if (authMode === 'otp' && code.trim().length < 6) {
      setError('请输入 6 位邮箱动态验证码')
      return
    }
    setError(null)
    setSubmitting(true)
    window.setTimeout(() => {
      setSubmitting(false)
      onAuthenticated()
    }, 520)
  }

  return (
    <div className="relative grid min-h-[calc(100dvh-40px)] grid-cols-1 bg-[var(--u-bg)] text-[var(--u-text)] lg:grid-cols-12">
      {/* Left Ambient Shader & Featured Artwork Showcase */}
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-[var(--u-border)] bg-[var(--u-bg-alt)] p-10 lg:flex lg:col-span-7">
        <AuroraSilkCanvas intensity={1.1} themeMode={themeMode} />

        <div className="relative z-10 flex items-center justify-between">
          <button type="button" onClick={onBackToLanding}>
            <PrismBrandMark subtitle="CREATIVE IDENTITY VAULT" />
          </button>
          <button
            type="button"
            onClick={onBackToLanding}
            className="rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-4 py-1.5 text-xs text-[var(--u-text-2)] hover:text-[var(--u-text)]"
          >
            ← 返回企业官网
          </button>
        </div>

        <div className="relative z-10 my-auto max-w-xl space-y-6">
          <div className="overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] shadow-[var(--u-shadow)]">
            <img
              src="/art/glass-orchid.jpg"
              alt="Mikiko Studio Featured Piece"
              className="aspect-[16/10] w-full object-cover"
            />
            <div className="flex items-center justify-between px-5 py-3.5 text-xs">
              <span className="font-medium text-[var(--u-text)]">
                《烟熏吹制玻璃机械兰花》 · Flux.1 Pro Ultra
              </span>
              <span className="font-mono font-semibold text-[var(--u-accent-text)]">
                2048 × 2048 · RAW
              </span>
            </div>
          </div>

          <blockquote className="space-y-2">
            <p className="text-lg font-medium leading-relaxed text-[var(--u-text)]">
              “重构后的无限画布与多模态工作台把我们短片团队的分镜定妆耗时缩短了三分之二。”
            </p>
            <footer className="text-xs text-[var(--u-muted)]">
              陈墨 · Kurokawa Visuals 视觉艺术总监
            </footer>
          </blockquote>
        </div>

        <div className="relative z-10 flex items-center gap-6 text-xs text-[var(--u-faint)]">
          <span>AES-256 私有资产加密</span>
          <span>·</span>
          <span>Access + Refresh 无感静默续期</span>
          <span>·</span>
          <span>企业 OIDC SSO 就绪</span>
        </div>
      </div>

      {/* Right Form Column (Adaptive Dark & Light — Mobile brand mark always passes AAA contrast!) */}
      <div className="flex flex-col justify-center bg-[var(--u-panel)] px-6 py-12 sm:px-12 lg:col-span-5">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <PrismBrandMark />
            <button
              type="button"
              onClick={onBackToLanding}
              className="rounded-full border border-[var(--u-border-strong)] px-3 py-1.5 text-xs text-[var(--u-text-2)]"
            >
              返回官网
            </button>
          </div>

          <div className="space-y-2">
            <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-text)] sm:text-3xl">
              进入 Mikiko 创作空间
            </h1>
            <p className="text-sm text-[var(--u-muted)]">
              未注册邮箱通过验证码验证后将自动创建账户并赠送新客体验积分。
            </p>
          </div>

          <div className="mt-7 grid grid-cols-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1">
            {(
              [
                { id: 'otp', label: '验证码免密登录 / 注册' },
                { id: 'password', label: '账号密码登录' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAuthMode(tab.id)
                  setError(null)
                }}
                className={`relative rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                  authMode === tab.id
                    ? 'text-zinc-950'
                    : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                }`}
              >
                {authMode === tab.id && (
                  <motion.span
                    layoutId="authModePill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-amber-400 shadow-sm"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            ))}
          </div>

          <form onSubmit={validateAndSubmit} className="mt-6 space-y-5" noValidate>
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[var(--u-text-2)]">
                工作或个人邮箱
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (error) setError(null)
                }}
                placeholder="name@studio.com"
                className="h-11 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 text-sm text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-500 focus:outline-none"
              />
            </div>

            <AnimatePresence mode="wait">
              {authMode === 'otp' ? (
                <motion.div
                  key="otp-field"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-2"
                >
                  <label className="block text-xs font-medium text-[var(--u-text-2)]">
                    6 位动态验证码
                  </label>
                  <div className="flex gap-2.5">
                    <input
                      type="text"
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value)
                        if (error) setError(null)
                      }}
                      placeholder="输入 6 位数字"
                      className="h-11 flex-1 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 font-mono text-sm tracking-widest text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          !email.trim() ||
                          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
                        ) {
                          setError('请先输入有效的电子邮箱地址，再获取动态验证码')
                          return
                        }
                        setError(null)
                        setOtpSent(true)
                      }}
                      className="h-11 shrink-0 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-4 text-xs font-semibold text-[var(--u-accent-text)] hover:brightness-95"
                    >
                      {otpSent ? '已发送 (58s)' : '获取验证码'}
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="pwd-field"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-[var(--u-text-2)]">
                      账户密码（统一最少 8 位字符）
                    </label>
                    <button
                      type="button"
                      onClick={() => setAuthMode('otp')}
                      className="text-xs font-medium text-[var(--u-accent-text)] hover:underline"
                    >
                      忘记密码？用验证码登录
                    </button>
                  </div>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (error) setError(null)
                    }}
                    placeholder="至少 8 位字母、数字或符号"
                    className="h-11 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 text-sm text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-500 focus:outline-none"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-500"
              >
                {error}
              </motion.div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-sm font-semibold text-zinc-950 shadow-[0_12px_28px_-8px_rgba(245,158,11,0.5)] transition-all hover:brightness-105 active:scale-[0.99]"
            >
              <LockKey size={16} weight="bold" />
              <span>{submitting ? '正在验证并同步工作空间...' : '进入创作工作台'}</span>
            </button>
          </form>

          <div className="my-6 flex items-center gap-3 text-xs text-[var(--u-faint)]">
            <div className="h-px flex-1 bg-[var(--u-border)]" />
            <span>或通过企业统一身份认证</span>
            <div className="h-px flex-1 bg-[var(--u-border)]" />
          </div>

          <button
            type="button"
            onClick={onAuthenticated}
            className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)] text-xs font-medium text-[var(--u-text)] transition-colors hover:border-[var(--u-cyan-border)] hover:bg-[var(--u-surface-hover)]"
          >
            <ShieldCheck size={16} className="text-[var(--u-cyan-text)]" />
            <span>使用 Mikiko ID / 企业 OIDC 单点登录</span>
          </button>
        </div>
      </div>
    </div>
  )
}
