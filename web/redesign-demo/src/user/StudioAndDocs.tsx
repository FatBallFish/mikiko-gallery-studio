import React, { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowCounterClockwise,
  ArrowsOutSimple,
  CaretDown,
  Check,
  Copy,
  DownloadSimple,
  FilmStrip,
  FolderPlus,
  FolderSimple,
  Image as ImageIcon,
  Lightning,
  MagnifyingGlass,
  MagicWand,
  PaperPlaneRight,
  Play,
  Plus,
  Sparkle,
  Star,
  Swatches,
  TerminalWindow,
  Trash,
  VideoCamera,
  X,
} from '@phosphor-icons/react'
import { ElasticSlider, SpotlightCard } from '../components/reactbits'
import {
  AssetGroup,
  formatCredits,
  MODEL_CATALOG,
  OPENAPI_ENDPOINTS,
  StudioAsset,
} from '../data/mockData'

type VideoTaskMode =
  | 'text_to_video'
  | 'image_to_video'
  | 'first_last_frame_to_video'
  | 'reference_to_video'
  | 'video_edit'
  | 'video_extend'

const VIDEO_MODES: {
  id: VideoTaskMode
  label: string
  slots: string[]
}[] = [
  { id: 'text_to_video', label: '文生视频', slots: [] },
  { id: 'image_to_video', label: '首帧生视频', slots: ['首帧定格画面'] },
  {
    id: 'first_last_frame_to_video',
    label: '首尾帧运镜',
    slots: ['首帧起始画面', '尾帧落幅画面'],
  },
  {
    id: 'reference_to_video',
    label: '多模态参考',
    slots: ['角色参考图', '动作参考视频', '节奏参考音频'],
  },
  { id: 'video_edit', label: '视频重绘', slots: ['源视频母片'] },
  { id: 'video_extend', label: '长镜头续写', slots: ['待续写视频片段'] },
]

const ASPECT_RATIOS = [
  { id: '16:9', label: '16:9 宽银幕', w: 22, h: 13 },
  { id: '1:1', label: '1:1 方画幅', w: 16, h: 16 },
  { id: '4:5', label: '4:5 画册竖版', w: 14, h: 18 },
  { id: '9:16', label: '9:16 短片竖屏', w: 12, h: 20 },
  { id: '21:9', label: '21:9 变形电影', w: 24, h: 10 },
]

/* ============================================================================
 * 1. UnifiedMediaDrawer — Dual-Theme Obsidian Dark & Alabaster Quartz Light
 * ========================================================================== */
export function UnifiedMediaDrawer({
  asset,
  groups,
  onClose,
  onReuseParams,
  onSendToVideoFirstFrame,
  onSendToCanvas,
  onChangeGroup,
  onToggleStar,
}: {
  asset: StudioAsset | null
  groups: AssetGroup[]
  onClose: () => void
  onReuseParams: (asset: StudioAsset) => void
  onSendToVideoFirstFrame: (asset: StudioAsset) => void
  onSendToCanvas: (asset: StudioAsset) => void
  onChangeGroup: (assetId: string, groupId: string) => void
  onToggleStar: (assetId: string) => void
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!asset) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [asset, onClose])

  return (
    <AnimatePresence>
      {asset && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-2xl flex-col border-l border-[var(--u-border-strong)] bg-[var(--u-panel)] text-[var(--u-text)] shadow-[var(--u-popover-shadow)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--u-border)] px-6 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    asset.mediaType === 'video'
                      ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                      : 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]'
                  }`}
                >
                  {asset.mediaType === 'video' ? (
                    <>
                      <FilmStrip size={12} /> 视频成片
                    </>
                  ) : (
                    <>
                      <ImageIcon size={12} /> 光学图像
                    </>
                  )}
                </span>
                <h3 className="truncate text-sm font-semibold text-[var(--u-text)]">
                  {asset.title}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleStar(asset.id)}
                  className={`rounded-lg border p-2 transition-colors ${
                    asset.starred
                      ? 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]'
                      : 'border-[var(--u-border)] bg-[var(--u-surface-hover)] text-[var(--u-muted)] hover:text-[var(--u-text)]'
                  }`}
                  title="星标收藏"
                >
                  <Star size={15} weight={asset.starred ? 'fill' : 'regular'} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[var(--u-border)] bg-[var(--u-surface-hover)] p-2 text-[var(--u-muted)] hover:text-[var(--u-text)]"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              <div className="relative overflow-hidden rounded-2xl border border-[var(--u-border)] bg-[#07090e]">
                <img
                  src={asset.imageUrl}
                  alt={asset.title}
                  className="max-h-[340px] w-full object-cover"
                />
                {asset.mediaType === 'video' && (
                  <div className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/75 px-3 py-1 font-mono text-xs text-cyan-300 backdrop-blur-md">
                    <Play size={12} weight="fill" /> {asset.durationSec?.toFixed(1)}s · 24fps
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--u-text-2)]">
                    完整生成提示词（Prompt 溯源）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(asset.prompt)
                      setCopied(true)
                      window.setTimeout(() => setCopied(false), 1600)
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--u-accent-text)] hover:underline"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? '已复制提示词' : '复制提示词'}
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--u-text)]">
                  {asset.prompt}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  { label: '驱动模型', value: asset.modelName },
                  { label: '生成模式', value: asset.taskMode },
                  {
                    label: '分辨率与画幅',
                    value: `${asset.dimensions} (${asset.aspectRatio})`,
                  },
                  {
                    label: asset.mediaType === 'video' ? '视频时长 / 格式' : '文件规格',
                    value:
                      asset.mediaType === 'video'
                        ? `${asset.durationSec?.toFixed(1)} 秒 · ${asset.fileSize}`
                        : asset.fileSize,
                  },
                  {
                    label: '消耗算力',
                    value: formatCredits(asset.costPoints),
                  },
                  { label: '生成时间', value: asset.createdAt },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-3"
                  >
                    <div className="text-[11px] text-[var(--u-faint)]">{m.label}</div>
                    <div className="mt-1 truncate text-xs font-medium text-[var(--u-text)]">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--u-text-2)]">
                  归属资产分组
                </label>
                <div className="relative">
                  <select
                    value={asset.groupId}
                    onChange={(e) => onChangeGroup(asset.id, e.target.value)}
                    style={{
                      WebkitAppearance: 'none',
                      MozAppearance: 'none',
                      appearance: 'none',
                    }}
                    className="block h-10 w-full truncate appearance-none rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] pr-9 pl-3.5 text-xs leading-10 text-[var(--u-text)] focus:border-amber-500 focus:outline-none"
                  >
                    {groups
                      .filter((g) => g.id !== 'all' && g.id !== 'starred')
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                  </select>
                  <CaretDown
                    size={14}
                    className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[var(--u-muted)]"
                  />
                </div>
              </div>
            </div>

            {/* Unified Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] px-6 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onReuseParams(asset)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
                >
                  <ArrowCounterClockwise size={14} weight="bold" />
                  一键复用全部参数
                </button>
                <button
                  type="button"
                  onClick={() => onSendToVideoFirstFrame(asset)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] px-3.5 py-2 text-xs font-medium text-[var(--u-cyan-text)] hover:brightness-95"
                >
                  <VideoCamera size={14} />
                  作为首帧生视频
                </button>
                <button
                  type="button"
                  onClick={() => onSendToCanvas(asset)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 py-2 text-xs text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
                >
                  <ArrowsOutSimple size={14} />
                  推入无限画布
                </button>
              </div>

              <a
                href={asset.imageUrl}
                download={`${asset.id}.jpg`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 py-2 text-xs text-[var(--u-text-2)] hover:text-[var(--u-text)]"
              >
                <DownloadSimple size={14} />
                下载母片
              </a>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/* ============================================================================
 * 2. WorkbenchView — Dual-Theme Unified Image & Video Creation Console
 * ========================================================================== */
export function WorkbenchView({
  assets,
  balancePoints,
  onCreateAsset,
  onSelectAsset,
  prefillAsset,
  clearPrefill,
}: {
  assets: StudioAsset[]
  balancePoints: number
  onCreateAsset: (asset: StudioAsset) => void
  onSelectAsset: (asset: StudioAsset) => void
  prefillAsset: { asset: StudioAsset; forceVideoFirstFrame?: boolean } | null
  clearPrefill: () => void
}) {
  const [mediaMode, setMediaMode] = useState<'image' | 'video'>('image')
  const [selectedModelId, setSelectedModelId] = useState('seedream-5-pro')
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false)

  const [prompt, setPrompt] = useState(
    '{{主材质: 切面黑曜石与琥珀晶体}} 构成的悬浮光学圣殿，暮色峡湾黑镜湖面，金色丁达尔焦散光束，哈苏中画幅 4K 超精细摄影'
  )
  const [aspectRatio, setAspectRatio] = useState('16:9')
  const [resolutionIdx, setResolutionIdx] = useState(1)
  const [batchCount, setBatchCount] = useState(2)
  const [guidance, setGuidance] = useState(7.5)
  const [videoDuration, setVideoDuration] = useState(6)
  const [videoMode, setVideoMode] = useState<VideoTaskMode>(
    'first_last_frame_to_video'
  )
  const [refAssets, setRefAssets] = useState<StudioAsset[]>([])
  const [polishing, setPolishing] = useState(false)
  const [filterTab, setFilterTab] = useState<'all' | 'image' | 'video'>('all')

  useEffect(() => {
    if (!prefillAsset) return
    const { asset, forceVideoFirstFrame } = prefillAsset
    if (forceVideoFirstFrame) {
      setMediaMode('video')
      setSelectedModelId('seedance-2-5-director')
      setVideoMode('image_to_video')
      setRefAssets([asset])
      setPrompt(`${asset.prompt}，镜头缓慢向前推轨并伴随细腻光影呼吸流动`)
    } else {
      setMediaMode(asset.mediaType)
      setSelectedModelId(asset.modelId)
      setPrompt(asset.prompt)
      setAspectRatio(asset.aspectRatio)
    }
    clearPrefill()
  }, [prefillAsset, clearPrefill])

  useEffect(() => {
    if (!modelDropdownOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModelDropdownOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modelDropdownOpen])

  const availableModels = useMemo(
    () => MODEL_CATALOG.filter((m) => m.media === mediaMode),
    [mediaMode]
  )

  const currentModel =
    availableModels.find((m) => m.id === selectedModelId) || availableModels[0]

  const switchMediaMode = (next: 'image' | 'video') => {
    setMediaMode(next)
    setModelDropdownOpen(false)
    const firstModel = MODEL_CATALOG.find((m) => m.media === next)
    if (firstModel) setSelectedModelId(firstModel.id)
  }

  const derivedTaskLabel =
    mediaMode === 'image'
      ? refAssets.length > 0
        ? `多参考图融合精修 (${refAssets.length}/${currentModel.maxRefs})`
        : '光学文生图'
      : VIDEO_MODES.find((m) => m.id === videoMode)?.label || '导演视频'

  const estimatedCost = useMemo(() => {
    const resMultiplier = resolutionIdx === 2 ? 1.5 : resolutionIdx === 1 ? 1.2 : 1
    if (mediaMode === 'image') {
      return Math.round(currentModel.baseCost * resMultiplier * batchCount)
    }
    const durMultiplier = videoDuration / 5
    return Math.round(currentModel.baseCost * resMultiplier * durMultiplier)
  }, [mediaMode, currentModel, resolutionIdx, batchCount, videoDuration])

  const handlePolishPrompt = () => {
    setPolishing(true)
    window.setTimeout(() => {
      setPrompt((prev) =>
        prev.includes('ARRI Alexa')
          ? prev
          : `${prev}，ARRI Alexa 65 电影宽容度，微米级表面磨砂折射与体积雾层次`
      )
      setPolishing(false)
    }, 450)
  }

  const handleGenerate = () => {
    if (!prompt.trim()) return
    const artPool = [
      '/art/prism-sculpture.jpg',
      '/art/fjord-pavilion.jpg',
      '/art/glass-orchid.jpg',
      '/art/studio-showcase.webp',
      '/art/mode-reference.webp',
    ]
    const chosenImg =
      refAssets[0]?.imageUrl ||
      artPool[Math.floor(Math.random() * artPool.length)]

    const newId = `ast-${Date.now().toString().slice(-4)}`
    const newAsset: StudioAsset = {
      id: newId,
      title:
        prompt
          .replace(/\{\{|\}\}/g, '')
          .slice(0, 22)
          .trim() + (mediaMode === 'video' ? ' · 运镜成片' : ' · 光学母片'),
      mediaType: mediaMode,
      taskMode: derivedTaskLabel,
      imageUrl: chosenImg,
      prompt,
      modelId: currentModel.id,
      modelName: currentModel.name,
      dimensions:
        currentModel.resolutions[
          Math.min(resolutionIdx, currentModel.resolutions.length - 1)
        ] || '2048 × 2048',
      aspectRatio,
      durationSec: mediaMode === 'video' ? videoDuration : undefined,
      fileSize: mediaMode === 'video' ? '24.8 MB · MP4' : '6.8 MB · PNG',
      costPoints: estimatedCost,
      groupId: 'arch-prism',
      starred: false,
      createdAt: '刚刚生成',
      author: '893721708@qq.com',
      status: 'queued',
      progress: 4,
    }
    onCreateAsset(newAsset)
  }

  const visibleStream = useMemo(() => {
    if (filterTab === 'all') return assets
    return assets.filter((a) => a.mediaType === filterTab)
  }, [assets, filterTab])

  const activeVideoSlots =
    VIDEO_MODES.find((m) => m.id === videoMode)?.slots || []

  return (
    <div className="grid min-h-[calc(100dvh-104px)] grid-cols-1 lg:grid-cols-12">
      {/* LEFT PARAMETER CONSOLE */}
      <aside className="flex flex-col justify-between border-b border-[var(--u-border)] bg-[var(--u-panel)] lg:col-span-5 lg:border-r lg:border-b-0 xl:col-span-4">
        <div className="space-y-5 overflow-y-auto p-5">
          {/* 1. Mode Switcher */}
          <div className="grid grid-cols-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1">
            {(
              [
                { id: 'image', label: '图像光学合成', icon: ImageIcon },
                { id: 'video', label: '导演视频运镜', icon: VideoCamera },
              ] as const
            ).map((m) => {
              const Icon = m.icon
              const active = mediaMode === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => switchMediaMode(m.id)}
                  className={`relative flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'text-zinc-950'
                      : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="workbenchMediaPill"
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      className={`absolute inset-0 rounded-xl shadow-sm ${
                        m.id === 'video' ? 'bg-cyan-300' : 'bg-amber-400'
                      }`}
                    />
                  )}
                  <Icon size={15} weight="bold" className="relative z-10" />
                  <span className="relative z-10">{m.label}</span>
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3.5 py-2 text-xs">
            <span className="text-[var(--u-muted)]">当前管线状态</span>
            <span
              className={`font-semibold ${
                mediaMode === 'video'
                  ? 'text-[var(--u-cyan-text)]'
                  : 'text-[var(--u-accent-text)]'
              }`}
            >
              {mediaMode === 'image' ? '图像引擎' : '视频引擎'} · {derivedTaskLabel}
            </span>
          </div>

          {/* 2. Solid Opaque Model Selector (Zero Text Bleed in Both Light & Dark!) */}
          <div className="relative space-y-1.5">
            <label className="block text-xs font-medium text-[var(--u-text-2)]">
              路由模型集群
            </label>
            <button
              type="button"
              onClick={() => setModelDropdownOpen((v) => !v)}
              className="flex w-full items-center justify-between rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-4 py-3 text-left transition-colors hover:border-[var(--u-accent-border)]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--u-text)]">
                    {currentModel.name}
                  </span>
                  <span className="rounded-md bg-[var(--u-accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--u-accent-text)]">
                    {currentModel.badge}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[11px] text-[var(--u-muted)]">
                  {currentModel.group} · 均耗时 {currentModel.latency} · 基准{' '}
                  {currentModel.baseCost} 积分
                </div>
              </div>
              <CaretDown
                size={16}
                className={`shrink-0 text-[var(--u-muted)] transition-transform ${
                  modelDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {modelDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.16 }}
                  className="absolute inset-x-0 top-full z-40 mt-2 space-y-1.5 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-2 shadow-[var(--u-popover-shadow)]"
                >
                  {availableModels.map((m) => {
                    const selected = m.id === currentModel.id
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedModelId(m.id)
                          setModelDropdownOpen(false)
                        }}
                        className={`flex w-full items-start justify-between gap-3 rounded-xl p-3 text-left transition-colors ${
                          selected
                            ? 'border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)]'
                            : 'border border-transparent hover:bg-[var(--u-surface-hover)]'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[var(--u-text)]">
                              {m.name}
                            </span>
                            <span className="rounded bg-[var(--u-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--u-text-2)]">
                              {m.badge}
                            </span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-[var(--u-muted)]">
                            {m.summary}
                          </p>
                        </div>
                        <div className="shrink-0 text-right font-mono text-[11px]">
                          <div className="font-semibold text-[var(--u-accent-text)]">
                            {m.baseCost} 积分
                          </div>
                          <div className="text-[var(--u-faint)]">{m.latency}</div>
                        </div>
                      </button>
                    )
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 3. Video 6-Mode OR Image Ref Slots */}
          {mediaMode === 'video' ? (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-[var(--u-text-2)]">
                视频导演模式（6 种运镜管线）
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {VIDEO_MODES.map((vm) => (
                  <button
                    key={vm.id}
                    type="button"
                    onClick={() => setVideoMode(vm.id)}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition-all ${
                      videoMode === vm.id
                        ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)] font-semibold'
                        : 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] hover:text-[var(--u-text)]'
                    }`}
                  >
                    {vm.label}
                  </button>
                ))}
              </div>

              {activeVideoSlots.length > 0 && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {activeVideoSlots.map((slotName, idx) => {
                    const bound = refAssets[idx]
                    return (
                      <button
                        key={slotName}
                        type="button"
                        onClick={() => {
                          if (bound) {
                            setRefAssets((prev) => prev.filter((_, i) => i !== idx))
                          } else {
                            const sample = assets[idx % assets.length]
                            if (sample) setRefAssets((prev) => [...prev, sample])
                          }
                        }}
                        className="group relative flex h-20 items-center gap-2.5 overflow-hidden rounded-xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-2.5 text-left hover:border-[var(--u-cyan-border)]"
                      >
                        {bound ? (
                          <>
                            <img
                              src={bound.imageUrl}
                              alt={bound.title}
                              className="h-14 w-14 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <div className="text-[11px] font-semibold text-[var(--u-cyan-text)]">
                                {slotName}
                              </div>
                              <div className="truncate text-[11px] text-[var(--u-text)]">
                                {bound.title}
                              </div>
                              <div className="text-[10px] text-[var(--u-faint)]">
                                点击移除槽位
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="flex w-full flex-col items-center justify-center text-center">
                            <Plus size={15} className="text-[var(--u-cyan-text)]" />
                            <span className="mt-1 text-[11px] font-medium text-[var(--u-text-2)]">
                              {slotName}
                            </span>
                            <span className="text-[10px] text-[var(--u-faint)]">
                              从资产库载入
                            </span>
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--u-text-2)]">
                  参考图融合槽位（增删绝不重置画幅参数）
                </span>
                <span className="font-mono text-[var(--u-faint)]">
                  {refAssets.length} / {currentModel.maxRefs}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {refAssets.map((ra) => (
                  <div
                    key={ra.id}
                    className="group relative h-14 w-14 overflow-hidden rounded-xl border border-[var(--u-accent-border)]"
                  >
                    <img
                      src={ra.imageUrl}
                      alt={ra.title}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRefAssets((prev) => prev.filter((x) => x.id !== ra.id))
                      }
                      className="absolute inset-0 flex items-center justify-center bg-black/65 opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Trash size={14} className="text-rose-300" />
                    </button>
                  </div>
                ))}
                {refAssets.length < currentModel.maxRefs && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextSample =
                        assets.find((a) => !refAssets.some((r) => r.id === a.id)) ||
                        assets[0]
                      if (nextSample) setRefAssets((prev) => [...prev, nextSample])
                    }}
                    className="flex h-14 items-center gap-2 rounded-xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-surface-2)] px-3.5 text-xs text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)]"
                  >
                    <Plus size={14} />
                    <span>导入资产参考图</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 4. Smart Prompt Composer */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--u-text-2)]">
                创作提示词（支持变量与资产锚点）
              </label>
              <button
                type="button"
                onClick={handlePolishPrompt}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--u-accent-text)] hover:brightness-95"
              >
                <Sparkle
                  size={12}
                  weight="fill"
                  className={polishing ? 'animate-spin' : ''}
                />
                {polishing ? '正在润色镜头词...' : 'AI 导演润色'}
              </button>
            </div>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="描述主体结构、材质光影、镜头焦段或运镜轨迹..."
              className="w-full resize-none rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-3.5 text-xs leading-relaxed text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '+ @首帧雕塑资产', token: ' @黑曜石雕塑 ' },
                { label: '+ {{光影氛围}}', token: ' {{光影: 琥珀丁达尔焦散}} ' },
                { label: '+ 变形宽银幕', token: '，Anamorphic 2.39:1 电影镜头' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setPrompt((p) => `${p}${chip.token}`)}
                  className="rounded-lg border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-1 text-[11px] text-[var(--u-muted)] hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Aspect Ratio & Resolution */}
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-[var(--u-text-2)]">
              画幅比例（切换模式全程锁定保留）
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {ASPECT_RATIOS.map((ar) => {
                const active = aspectRatio === ar.id
                return (
                  <button
                    key={ar.id}
                    type="button"
                    onClick={() => setAspectRatio(ar.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border py-2.5 transition-all ${
                      active
                        ? 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)] font-semibold'
                        : 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] hover:text-[var(--u-text)]'
                    }`}
                  >
                    <span
                      style={{ width: ar.w, height: ar.h }}
                      className={`rounded-[3px] border ${
                        active
                          ? 'border-amber-500 bg-amber-500/20'
                          : 'border-[var(--u-faint)]'
                      }`}
                    />
                    <span className="font-mono text-[11px]">{ar.id}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--u-text-2)]">
                输出清晰度
              </label>
              <div className="relative">
                <select
                  value={resolutionIdx}
                  onChange={(e) => setResolutionIdx(Number(e.target.value))}
                  style={{
                    WebkitAppearance: 'none',
                    MozAppearance: 'none',
                    appearance: 'none',
                  }}
                  className="block h-10 w-full truncate appearance-none rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] pr-8 pl-3 text-xs leading-10 text-[var(--u-text)] focus:border-amber-500 focus:outline-none"
                >
                  {currentModel.resolutions.map((res, idx) => (
                    <option key={res} value={idx}>
                      {res}
                    </option>
                  ))}
                </select>
                <CaretDown
                  size={14}
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[var(--u-muted)]"
                />
              </div>
            </div>

            {mediaMode === 'image' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--u-text-2)]">
                  并发张数
                </label>
                <div className="grid h-10 grid-cols-4 gap-1 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-1">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBatchCount(n)}
                      className={`rounded-lg font-mono text-xs font-semibold ${
                        batchCount === n
                          ? 'bg-amber-400 text-zinc-950'
                          : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[var(--u-text-2)]">
                  镜头时长
                </label>
                <div className="grid h-10 grid-cols-3 gap-1 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-1">
                  {[4, 6, 10].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setVideoDuration(sec)}
                      className={`rounded-lg font-mono text-xs font-semibold ${
                        videoDuration === sec
                          ? 'bg-cyan-400 text-zinc-950'
                          : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 6. ElasticSlider */}
          <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-4">
            <ElasticSlider
              label={
                mediaMode === 'image' ? '提示词遵循强度 (CFG Scale)' : '镜头运动幅度张力'
              }
              value={guidance}
              min={1}
              max={15}
              step={0.5}
              onChange={setGuidance}
            />
          </div>
        </div>

        {/* Sticky Deterministic Quote Footer */}
        <div className="border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-[var(--u-muted)]">
              <span>本次锁定报价</span>
              <span className="tabular-nums font-mono text-sm font-bold text-[var(--u-accent-text)]">
                {formatCredits(estimatedCost)}
              </span>
            </div>
            <div className="text-[var(--u-muted)]">
              可用余额：
              <span className="tabular-nums font-mono font-semibold text-[var(--u-text)]">
                {formatCredits(balancePoints)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            className={`flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-zinc-950 shadow-lg transition-all hover:brightness-105 active:scale-[0.98] ${
              mediaMode === 'video'
                ? 'bg-gradient-to-r from-cyan-300 to-amber-300 shadow-cyan-500/20'
                : 'bg-gradient-to-r from-amber-300 to-amber-500 shadow-amber-500/25'
            }`}
          >
            <MagicWand size={17} weight="bold" />
            <span>
              {mediaMode === 'video' ? '立即渲染导演视频' : '立即开始光学创作'}
            </span>
          </button>
        </div>
      </aside>

      {/* RIGHT CREATION STAGE */}
      <main className="flex flex-col bg-[var(--u-bg)] p-6 lg:col-span-7 xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
          <div>
            <h2 className="font-[var(--font-display)] text-xl font-bold text-[var(--u-text)]">
              实时创作母带流
            </h2>
            <p className="text-xs text-[var(--u-muted)]">
              任务状态流转采用独立局部弹簧显影，后台心跳绝不抢夺当前浏览滚动位置。
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] p-1">
            {(
              [
                { id: 'all', label: `全部创作 (${assets.length})` },
                {
                  id: 'image',
                  label: `图像 (${assets.filter((a) => a.mediaType === 'image').length})`,
                },
                {
                  id: 'video',
                  label: `视频 (${assets.filter((a) => a.mediaType === 'video').length})`,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  filterTab === t.id
                    ? 'bg-[var(--u-accent-soft)] text-[var(--u-accent-text)] font-semibold'
                    : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <AnimatePresence initial={false}>
            {visibleStream.map((item) => {
              const isPending = item.status !== 'completed'
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 20, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                >
                  <SpotlightCard
                    onClick={() => {
                      if (!isPending) onSelectAsset(item)
                    }}
                    spotlightColor={
                      item.mediaType === 'video'
                        ? 'var(--u-spotlight-cyan)'
                        : 'var(--u-spotlight)'
                    }
                  >
                    <div className="flex flex-col">
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#080b12]">
                        <motion.img
                          src={item.imageUrl}
                          alt={item.title}
                          animate={{
                            filter:
                              item.status === 'queued'
                                ? 'blur(22px) brightness(0.45)'
                                : item.status === 'rendering'
                                  ? 'blur(10px) brightness(0.75)'
                                  : 'blur(0px) brightness(1)',
                            scale: isPending ? 1.06 : 1,
                          }}
                          transition={{ duration: 0.65 }}
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />

                        {isPending && (
                          <div className="absolute inset-0 overflow-hidden bg-black/35">
                            <div className="animate-raster-scan h-24 w-full bg-gradient-to-b from-transparent via-amber-300/30 to-transparent" />
                            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                              <span className="inline-flex items-center gap-2 rounded-full border border-amber-300/40 bg-[#0b0e16]/90 px-3.5 py-1.5 font-mono text-xs text-amber-200 shadow-lg">
                                <Lightning
                                  size={14}
                                  weight="fill"
                                  className="animate-pulse text-amber-400"
                                />
                                {item.status === 'queued'
                                  ? '分配主路由 GPU 节点...'
                                  : `光学张量显影中 ${item.progress ?? 48}%`}
                              </span>
                            </div>
                          </div>
                        )}

                        <div className="absolute top-3 left-3 flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md ${
                              item.mediaType === 'video'
                                ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/40'
                                : 'bg-black/65 text-amber-200 border border-white/15'
                            }`}
                          >
                            {item.mediaType === 'video' ? (
                              <>
                                <Play size={11} weight="fill" /> {item.durationSec}s 视频
                              </>
                            ) : (
                              <>
                                <ImageIcon size={11} /> {item.aspectRatio}
                              </>
                            )}
                          </span>
                        </div>

                        <div className="absolute top-3 right-3">
                          <span className="rounded-full border border-white/12 bg-black/65 px-2.5 py-1 font-mono text-[11px] text-zinc-100 backdrop-blur-md">
                            {item.modelName}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate text-sm font-semibold text-[var(--u-text)]">
                            {item.title}
                          </h3>
                          <span className="tabular-nums shrink-0 font-mono text-xs font-semibold text-[var(--u-accent-text)]">
                            {formatCredits(item.costPoints)}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-xs leading-relaxed text-[var(--u-muted)]">
                          {item.prompt}
                        </p>
                        <div className="flex items-center justify-between border-t border-[var(--u-border)] pt-2.5 text-[11px] text-[var(--u-faint)]">
                          <span>
                            {item.taskMode} · {item.dimensions}
                          </span>
                          <span className="font-medium text-[var(--u-accent-text)] group-hover:underline">
                            {isPending ? '实时合成中...' : '查看参数详情 →'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </SpotlightCard>
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      </main>
    </div>
  )
}

/* ============================================================================
 * 3. GalleryView — Dual-Theme Persistent Group Directory & Asset Vault
 * ========================================================================== */
export function GalleryView({
  assets,
  groups,
  onCreateGroup,
  onSelectAsset,
  onBatchMoveGroup,
}: {
  assets: StudioAsset[]
  groups: AssetGroup[]
  onCreateGroup: (name: string) => void
  onSelectAsset: (asset: StudioAsset) => void
  onBatchMoveGroup: (assetIds: string[], targetGroupId: string) => void
}) {
  const [activeGroupId, setActiveGroupId] = useState('all')
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [creatingGroup, setCreatingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (activeGroupId === 'starred' && !a.starred) return false
      if (
        activeGroupId !== 'all' &&
        activeGroupId !== 'starred' &&
        a.groupId !== activeGroupId
      ) {
        return false
      }
      if (mediaFilter !== 'all' && a.mediaType !== mediaFilter) return false
      if (
        search.trim() &&
        !`${a.title} ${a.prompt} ${a.modelName}`
          .toLowerCase()
          .includes(search.trim().toLowerCase())
      ) {
        return false
      }
      return true
    })
  }, [assets, activeGroupId, mediaFilter, search])

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const submitNewGroup = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newGroupName.trim()) return
    onCreateGroup(newGroupName.trim())
    setNewGroupName('')
    setCreatingGroup(false)
  }

  return (
    <div className="grid min-h-[calc(100dvh-104px)] grid-cols-1 lg:grid-cols-12">
      <aside className="border-b border-[var(--u-border)] bg-[var(--u-panel)] p-5 lg:col-span-3 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[var(--u-text)]">
              项目资产分组目录
            </h2>
            <p className="text-[11px] text-[var(--u-faint)]">
              项目全量统计 · 持久独立索引
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreatingGroup((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--u-accent-text)] hover:brightness-95"
          >
            <FolderPlus size={14} />
            新建
          </button>
        </div>

        <AnimatePresence>
          {creatingGroup && (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              onSubmit={submitNewGroup}
              className="mt-3 overflow-hidden"
            >
              <div className="flex gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-1.5">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="输入分组名，如：春季海报"
                  className="flex-1 bg-transparent px-2 text-xs text-[var(--u-text)] focus:outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-zinc-950"
                >
                  创建
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="mt-4 space-y-1">
          {groups.map((group) => {
            const active = activeGroupId === group.id
            const liveCount =
              group.id === 'all'
                ? Math.max(group.totalCount, assets.length)
                : group.id === 'starred'
                  ? assets.filter((a) => a.starred).length + 20
                  : group.totalCount +
                    assets.filter(
                      (a) => a.groupId === group.id && a.createdAt === '刚刚生成'
                    ).length
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setActiveGroupId(group.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition-colors ${
                  active
                    ? 'bg-[var(--u-accent-soft)] text-[var(--u-accent-text)] border border-[var(--u-accent-border)] font-semibold'
                    : 'text-[var(--u-text-2)] hover:bg-[var(--u-surface-hover)] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <span
                    style={{ backgroundColor: group.color }}
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <FolderSimple size={15} className="shrink-0 opacity-75" />
                  <span className="truncate">{group.name}</span>
                </span>
                <span className="tabular-nums font-mono text-[11px] text-[var(--u-muted)]">
                  {liveCount}
                </span>
              </button>
            )
          })}
        </div>

        <div className="mt-6 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--u-muted)]">项目总资产容量</span>
            <span className="tabular-nums font-mono font-medium text-[var(--u-text)]">
              1.42 GB / 20 GB
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--u-border-strong)]">
            <div className="h-full w-[18%] rounded-full bg-gradient-to-r from-amber-500 to-cyan-500" />
          </div>
          <div className="flex justify-between text-[11px] text-[var(--u-faint)]">
            <span>全项目共 118 项母片</span>
            <span>图像 94 · 视频 24</span>
          </div>
        </div>
      </aside>

      <main className="flex flex-col bg-[var(--u-bg)] p-6 lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-6">
          <div className="relative min-w-[240px] max-w-md flex-1">
            <MagnifyingGlass
              size={15}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--u-faint)]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="检索标题、Prompt 关键词或模型名..."
              className="h-10 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] pr-4 pl-9 text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] p-1">
            {(
              [
                { id: 'all', label: '全部类型' },
                { id: 'image', label: '仅看图像' },
                { id: 'video', label: '仅看视频' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMediaFilter(m.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  mediaFilter === m.id
                    ? 'bg-amber-400 text-zinc-950 font-semibold'
                    : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence>
          {selectedIds.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-4 py-2.5 text-xs"
            >
              <span className="font-semibold text-[var(--u-accent-text)]">
                已批量勾选 {selectedIds.length} 项资产
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[var(--u-text-2)]">一键归入分组：</span>
                {groups
                  .filter((g) => !g.system)
                  .map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        onBatchMoveGroup(selectedIds, g.id)
                        setSelectedIds([])
                      }}
                      className="rounded-lg border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-2.5 py-1 text-[var(--u-text)] hover:border-amber-500"
                    >
                      {g.name}
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="ml-2 text-[var(--u-muted)] hover:text-[var(--u-text)]"
                >
                  取消选择
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {filteredAssets.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--u-border-strong)] py-20 text-center">
            <Swatches size={36} className="text-[var(--u-faint)]" />
            <p className="mt-3 text-sm font-medium text-[var(--u-text-2)]">
              当前分组或筛选条件下暂无匹配资产
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveGroupId('all')
                setMediaFilter('all')
                setSearch('')
              }}
              className="mt-4 rounded-full border border-[var(--u-border-strong)] px-4 py-1.5 text-xs font-medium text-[var(--u-accent-text)] hover:bg-[var(--u-surface-hover)]"
            >
              重置筛选条件
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredAssets.map((item) => {
              const checked = selectedIds.includes(item.id)
              const groupObj = groups.find((g) => g.id === item.groupId)
              return (
                <SpotlightCard
                  key={item.id}
                  onClick={() => onSelectAsset(item)}
                >
                  <div className="flex flex-col">
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#090c14]">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <button
                        type="button"
                        onClick={(e) => toggleSelect(item.id, e)}
                        className={`absolute top-3 left-3 flex h-6 w-6 items-center justify-center rounded-lg border transition-all ${
                          checked
                            ? 'border-amber-300 bg-amber-400 text-zinc-950'
                            : 'border-white/30 bg-black/55 text-transparent hover:border-white group-hover:text-white/50'
                        }`}
                      >
                        <Check size={13} weight="bold" />
                      </button>

                      <span className="absolute top-3 right-3 rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 text-[10px] font-medium text-zinc-100 backdrop-blur-md">
                        {groupObj?.name || '未归类'}
                      </span>

                      {item.mediaType === 'video' && (
                        <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-cyan-400/90 px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-950">
                          <Play size={10} weight="fill" /> {item.durationSec?.toFixed(1)}s
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 p-4">
                      <h3 className="truncate text-xs font-semibold text-[var(--u-text)]">
                        {item.title}
                      </h3>
                      <div className="flex items-center justify-between text-[11px] text-[var(--u-muted)]">
                        <span>
                          {item.dimensions} · {item.fileSize}
                        </span>
                        <span className="font-mono text-[var(--u-faint)]">
                          {item.modelName}
                        </span>
                      </div>
                    </div>
                  </div>
                </SpotlightCard>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}

/* ============================================================================
 * 4. DocsView — Dual-Theme Integrated Developer Hub & OpenAPI Sandbox
 * ========================================================================== */
export function DocsView() {
  const [selectedEndpointId, setSelectedEndpointId] = useState(
    OPENAPI_ENDPOINTS[0].id
  )
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
  const [runningApi, setRunningApi] = useState(false)
  const [apiExecuted, setApiExecuted] = useState(true)

  const endpoint =
    OPENAPI_ENDPOINTS.find((e) => e.id === selectedEndpointId) ||
    OPENAPI_ENDPOINTS[0]

  const copyPill = (val: string) => {
    navigator.clipboard?.writeText(val)
    setCopiedUrl(val)
    window.setTimeout(() => setCopiedUrl(null), 1500)
  }

  const triggerTestCall = () => {
    setRunningApi(true)
    setApiExecuted(false)
    window.setTimeout(() => {
      setRunningApi(false)
      setApiExecuted(true)
    }, 360)
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-6 py-10">
      <div className="grid grid-cols-1 gap-6 rounded-3xl border border-[var(--u-border)] bg-[var(--u-panel)] p-7 shadow-sm lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] px-3 py-1 text-xs font-semibold text-[var(--u-cyan-text)]">
            <TerminalWindow size={14} /> OpenAPI 3.1 规范 · 实时交互沙盒
          </span>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--u-text)] sm:text-3xl">
            Mikiko 开发者中心与统一网关参考
          </h1>
          <p className="text-sm leading-relaxed text-[var(--u-muted)]">
            与主站共享同一套视觉与会话上下文。所有接口均支持幂等键（
            <code className="rounded border border-[var(--u-border)] bg-[var(--u-surface-2)] px-1.5 py-0.5 font-mono text-xs text-[var(--u-accent-text)]">
              Idempotency-Key
            </code>
            ）、SSE 实时流式进度订阅以及 Claude / Cursor MCP 工具发现。
          </p>
        </div>

        <div className="flex flex-col justify-center gap-3 lg:col-span-5">
          {[
            { label: 'REST Open API', url: 'https://mikiko.studio/api/open/v1' },
            { label: 'MCP SSE Endpoint', url: 'https://mikiko.studio/api/mcp/sse' },
          ].map((item) => (
            <div
              key={item.url}
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-4 py-3"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--u-faint)]">
                  {item.label}
                </div>
                <code className="block truncate font-mono text-xs font-semibold text-[var(--u-accent-text)]">
                  {item.url}
                </code>
              </div>
              <button
                type="button"
                onClick={() => copyPill(item.url)}
                className="shrink-0 rounded-lg border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-2.5 py-1.5 text-xs text-[var(--u-text-2)] hover:text-[var(--u-text)]"
              >
                {copiedUrl === item.url ? '已复制 ✓' : '复制'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <div className="px-2 pb-1 text-xs font-semibold text-[var(--u-muted)]">
            核心多模态接口目录
          </div>
          {OPENAPI_ENDPOINTS.map((ep) => {
            const active = ep.id === endpoint.id
            return (
              <button
                key={ep.id}
                type="button"
                onClick={() => {
                  setSelectedEndpointId(ep.id)
                  setApiExecuted(true)
                }}
                className={`w-full rounded-2xl border p-4 text-left transition-all ${
                  active
                    ? 'border-[var(--u-accent-border)] bg-[var(--u-panel)] shadow-sm'
                    : 'border-[var(--u-border)] bg-[var(--u-panel)]/60 hover:border-[var(--u-border-strong)]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                      ep.method === 'POST'
                        ? 'bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]'
                        : 'bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                    }`}
                  >
                    {ep.method}
                  </span>
                  <code className="truncate font-mono text-xs text-[var(--u-text-2)]">
                    {ep.path}
                  </code>
                </div>
                <div className="mt-2 text-xs font-semibold text-[var(--u-text)]">
                  {ep.title}
                </div>
              </button>
            )
          })}
        </div>

        <div className="space-y-5 lg:col-span-8">
          <div className="rounded-3xl border border-[var(--u-border)] bg-[var(--u-panel)] p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--u-border)] pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="rounded-md bg-[var(--u-accent-soft)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--u-accent-text)]">
                    {endpoint.method}
                  </span>
                  <code className="font-mono text-sm font-semibold text-[var(--u-text)]">
                    {endpoint.path}
                  </code>
                </div>
                <p className="mt-2 text-xs text-[var(--u-muted)]">
                  {endpoint.summary}
                </p>
              </div>

              <button
                type="button"
                onClick={triggerTestCall}
                className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
              >
                <PaperPlaneRight size={14} weight="fill" />
                {runningApi ? '正在请求沙盒网关...' : '发送在线调试请求'}
              </button>
            </div>

            {endpoint.requestBody && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--u-muted)]">
                  <span>Request Payload (application/json)</span>
                  <span className="font-mono text-[11px] text-[var(--u-faint)]">
                    Bearer mk_live_demo_token
                  </span>
                </div>
                <pre className="overflow-x-auto rounded-2xl border border-[var(--u-border)] bg-[var(--u-code-bg)] p-4 font-mono text-xs leading-6 text-[var(--u-text)]">
                  <code>{endpoint.requestBody}</code>
                </pre>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--u-muted)]">Response Body</span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--u-emerald-text)]">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  200 OK · {runningApi ? '...' : '164 ms'}
                </span>
              </div>
              <pre className="overflow-x-auto rounded-2xl border border-emerald-500/25 bg-[var(--u-code-bg)] p-4 font-mono text-xs leading-6 text-[var(--u-emerald-text)]">
                <code>
                  {apiExecuted
                    ? endpoint.responseBody
                    : '// 正在连接主路由网关并校验配额...'}
                </code>
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
