import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  Copy,
  Download,
  Film,
  FolderKanban,
  Globe,
  Heart,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Music2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react'
import { pointsText } from '../../../shared/pointsDisplay'
import { cn } from '../../../shared/classnames'
import { copyText } from '../components'
import { OverlayPortal } from '../ui/overlayPortal'
import { PrismSelect } from '../ui/radix-primitives'
import { StudioLightboxModal, type StudioLightboxSlide } from './StudioLightboxModal'
import { triggerStudioMediaDownload } from './studioMediaDownload'

export type StudioInspectorOutputItem = {
  id: string
  mediaType: 'image' | 'video' | 'audio'
  previewUrl?: string
  downloadUrl?: string
  posterUrl?: string
  width?: number
  height?: number
  durationSec?: number
  fileSizeLabel?: string
  formatLabel?: string
}

export type StudioInspectorReferenceItem = {
  id: string
  name: string
  url: string
}

export type StudioInspectorRecord = {
  id: string
  taskId?: string
  assetId?: string
  context?: 'owned' | 'public'
  mediaType: 'image' | 'video' | 'audio'
  title: string
  statusLabel: string
  statusTone?: 'success' | 'running' | 'failed' | 'neutral'
  prompt: string
  modelName?: string
  taskModeLabel?: string
  aspectRatio?: string
  resolutionLabel?: string
  costPoints?: string
  createdAtLabel?: string
  authorName?: string
  projectName?: string
  groupName?: string
  visibilityLabel?: string
  isPublished?: boolean
  liked?: boolean
  likeCount?: number
  favorited?: boolean
  favoriteCount?: number
  outputs: StudioInspectorOutputItem[]
  references?: StudioInspectorReferenceItem[]
  failureReason?: string
}

/**
 * StudioArtworkInspector
 *
 * Brand-new clean-slate Single-Layer Unified Artwork & Task Inspector (#2 图片详情组件).
 *
 * Eliminates the legacy Double-Drawer UX anti-pattern:
 * - Clicking ANY history task, recent card, asset card, or public work opens THIS single unified sheet directly.
 * - Multi-output batch tasks switch outputs right inside the stage's bottom thumbnail strip — NEVER opening a second drawer!
 * - Clicking the main preview image opens `StudioLightboxModal` directly for pixel-level zoom & pan.
 */
const INSPECTOR_WAVE_BARS = [
  0.32, 0.58, 0.44, 0.84, 0.96, 0.64, 0.48, 0.78, 0.95, 0.7, 0.54, 0.88, 0.66, 0.42,
  0.8, 0.92, 0.62, 0.48, 0.86, 0.72, 0.56, 0.94, 0.68, 0.45, 0.76, 0.6, 0.46, 0.34,
]

function InspectorAudioStagePlayer({
  src,
  title,
  formatLabel,
  durationHintSec,
}: {
  src: string
  title: string
  formatLabel?: string
  durationHintSec?: number
}) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [currentSec, setCurrentSec] = useState(0)
  const [durationSec, setDurationSec] = useState(durationHintSec || 0)

  const fmt = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return '00:00'
    const s = Math.floor(sec)
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }

  const ratio = durationSec > 0 ? Math.min(1, Math.max(0, currentSec / durationSec)) : 0

  return (
    <div
      data-inspector-audio-player
      className="flex w-full max-w-lg flex-col justify-between gap-6 rounded-3xl border border-rose-400/25 bg-gradient-to-br from-[#231826] via-[#151822] to-[#10121a] p-6 shadow-2xl"
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        muted={muted}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDurationSec(e.currentTarget.duration)
          }
        }}
        onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setCurrentSec(0)
        }}
      />

      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/35">
            <Music2 size={20} />
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-white">{title}</div>
            <div className="mt-0.5 font-mono text-[11px] text-rose-200/80">
              {formatLabel || 'AUDIO'} · 在线原声试听
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-zinc-300 hover:bg-white/[0.14] hover:text-white"
          title={muted ? '取消静音' : '静音'}
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
      </div>

      <div className="flex h-16 w-full items-center justify-between gap-1 px-1">
        {INSPECTOR_WAVE_BARS.map((bar, idx) => {
          const active = idx / INSPECTOR_WAVE_BARS.length <= ratio
          return (
            <span
              key={idx}
              style={{ height: `${Math.max(18, Math.round(bar * 100))}%` }}
              className={cn(
                'flex-1 rounded-full transition-colors duration-150',
                active
                  ? 'bg-gradient-to-t from-rose-500 to-amber-300 shadow-[0_0_8px_rgba(251,113,133,0.5)]'
                  : 'bg-white/15',
              )}
            />
          )
        })}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          data-inspector-audio-play
          onClick={() => {
            const el = audioRef.current
            if (!el) return
            if (el.paused) void el.play().catch(() => undefined)
            else el.pause()
          }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-rose-400 to-amber-400 text-zinc-950 shadow-lg transition hover:scale-105"
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : (
            <Play size={16} fill="currentColor" className="ml-0.5" />
          )}
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(0.1, durationSec)}
          step={0.05}
          value={Math.min(currentSec, Math.max(0.1, durationSec))}
          onChange={(e) => {
            const v = Number(e.target.value)
            setCurrentSec(v)
            if (audioRef.current) audioRef.current.currentTime = v
          }}
          className="h-1.5 flex-1 cursor-pointer accent-rose-400"
        />

        <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-200">
          {fmt(currentSec)} / {fmt(durationSec)}
        </span>
      </div>
    </div>
  )
}

export function StudioArtworkInspector({
  record,
  initialOutputIndex = 0,
  availableGroups = [],
  onClose,
  onReuseAll,
  onUseAsImageReference,
  onSendToVideoFirstFrame,
  onSendToCanvas,
  onRetryFailed,
  onChangeGroup,
  onRenameTitle,
  onTogglePublish,
  onToggleLike,
  onToggleFavorite,
  onDownload,
  onDelete,
}: {
  record: StudioInspectorRecord | null
  initialOutputIndex?: number
  availableGroups?: string[]
  onClose: () => void
  onReuseAll?: (record: StudioInspectorRecord, activeOutput?: StudioInspectorOutputItem) => void
  onUseAsImageReference?: (record: StudioInspectorRecord, activeOutput?: StudioInspectorOutputItem) => void
  onSendToVideoFirstFrame?: (record: StudioInspectorRecord, activeOutput?: StudioInspectorOutputItem) => void
  onSendToCanvas?: (record: StudioInspectorRecord, activeOutput?: StudioInspectorOutputItem) => void
  onRetryFailed?: (record: StudioInspectorRecord) => void
  onChangeGroup?: (record: StudioInspectorRecord, nextGroup: string) => void | Promise<void>
  onRenameTitle?: (record: StudioInspectorRecord, nextTitle: string) => void | Promise<void>
  onTogglePublish?: (record: StudioInspectorRecord) => void | Promise<void>
  onToggleLike?: (record: StudioInspectorRecord) => void
  onToggleFavorite?: (record: StudioInspectorRecord) => void
  onDownload?: (record: StudioInspectorRecord, activeOutput?: StudioInspectorOutputItem) => void
  onDelete?: (record: StudioInspectorRecord) => void
}) {
  const [outputIdx, setOutputIdx] = useState(initialOutputIndex)
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [copiedId, setCopiedId] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [lightboxState, setLightboxState] = useState<{ slides: StudioLightboxSlide[]; index: number } | null>(null)

  useEffect(() => {
    setOutputIdx(Math.max(0, Math.min(initialOutputIndex, Math.max(0, (record?.outputs.length ?? 1) - 1))))
    setEditingTitle(false)
    setTitleDraft(record?.title ?? '')
  }, [initialOutputIndex, record?.id, record?.outputs.length, record?.title])

  useEffect(() => {
    if (!record || lightboxState) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightboxState, onClose, record])

  const activeOutput = record?.outputs[outputIdx] ?? record?.outputs[0]
  const isPublic = record?.context === 'public'

  const openOutputLightbox = () => {
    if (!record || !record.outputs.length) return
    const slides: StudioLightboxSlide[] = record.outputs
      .filter((o) => Boolean(o.previewUrl || o.downloadUrl))
      .map((o, idx) => ({
        id: o.id || `${record.id}-${idx}`,
        url: o.previewUrl || o.downloadUrl || '',
        downloadUrl: o.downloadUrl || o.previewUrl,
        title: record.title,
        subtitle: [
          record.modelName,
          o.width && o.height ? `${o.width} × ${o.height}` : record.resolutionLabel,
        ]
          .filter(Boolean)
          .join(' · '),
        mediaType: o.mediaType,
      }))
    if (slides.length > 0) {
      setLightboxState({ slides, index: Math.min(outputIdx, slides.length - 1) })
    }
  }

  const handleDownload = () => {
    if (!record) return
    if (onDownload) {
      onDownload(record, activeOutput)
      return
    }
    if (!activeOutput) return
    const url = activeOutput.downloadUrl || activeOutput.previewUrl
    if (!url) return
    triggerStudioMediaDownload(url, record.title || record.id)
  }

  const specs = record
    ? [
        ...(!isPublic && record.modelName ? [{ label: '驱动模型', value: record.modelName }] : []),
        ...(record.taskModeLabel ? [{ label: '创作管线', value: record.taskModeLabel }] : []),
        {
          label: '分辨率规格',
          value:
            activeOutput?.width && activeOutput?.height
              ? `${activeOutput.width} × ${activeOutput.height}`
              : record.resolutionLabel || '自适应',
        },
        { label: '画幅比例', value: record.aspectRatio || '1:1' },
        ...(activeOutput?.formatLabel || activeOutput?.fileSizeLabel
          ? [
              {
                label: record.mediaType === 'video' ? '时长 / 封装' : '格式 / 体积',
                value: [
                  activeOutput.durationSec ? `${activeOutput.durationSec}s` : '',
                  activeOutput.formatLabel,
                  activeOutput.fileSizeLabel,
                ]
                  .filter(Boolean)
                  .join(' · '),
              },
            ]
          : []),
        ...(!isPublic && record.costPoints
          ? [{ label: '消耗积分', value: pointsText(record.costPoints) }]
          : []),
        ...(record.createdAtLabel ? [{ label: '生成时间', value: record.createdAtLabel }] : []),
        ...(isPublic && record.authorName
          ? [{ label: '创作者', value: record.authorName }]
          : !isPublic && record.projectName
            ? [{ label: '所属项目', value: record.projectName }]
            : []),
      ]
    : []

  return (
    <>
      <OverlayPortal>
        <AnimatePresence>
          {record ? (
            <motion.div
              data-studio-artwork-inspector-backdrop
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onMouseDown={onClose}
              className="fixed inset-0 z-[145] grid place-items-center overflow-y-auto bg-black/68 p-3 backdrop-blur-md sm:p-6"
            >
              <motion.section
                role="dialog"
                aria-modal="true"
                aria-label="作品详情检视器"
                data-studio-artwork-inspector
                initial={{ opacity: 0, scale: 0.95, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                onMouseDown={(e) => e.stopPropagation()}
                className="relative grid max-h-[90dvh] w-full max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] text-[var(--u-text)] shadow-[0_28px_90px_rgba(0,0,0,0.5)] lg:grid-cols-12"
              >
                {/* LEFT 7 COLUMNS: IMMERSIVE ARTWORK STAGE + SINGLE-LAYER BATCH FILMSTRIP */}
                <div className="relative flex flex-col justify-between bg-[#090c14] p-4 sm:p-6 lg:col-span-7">
                  {/* Top Stage Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md',
                          record.mediaType === 'video'
                            ? 'border-cyan-400/35 bg-cyan-500/20 text-cyan-200'
                            : record.mediaType === 'audio'
                              ? 'border-rose-400/35 bg-rose-500/20 text-rose-200'
                              : 'border-amber-400/35 bg-amber-500/20 text-amber-200',
                        )}
                      >
                        {record.mediaType === 'video' ? (
                          <Film size={11} />
                        ) : record.mediaType === 'audio' ? (
                          <Music2 size={11} />
                        ) : (
                          <ImageIcon size={11} />
                        )}
                        <span>
                          {record.mediaType === 'video'
                            ? '视频成片'
                            : record.mediaType === 'audio'
                              ? '音频素材'
                              : '光学图像'}
                        </span>
                      </span>

                      <span
                        className={cn(
                          'rounded-full border px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-md',
                          record.statusTone === 'failed'
                            ? 'border-rose-400/35 bg-rose-500/20 text-rose-200'
                            : record.statusTone === 'running'
                              ? 'border-amber-400/35 bg-amber-500/20 text-amber-200'
                              : 'border-emerald-400/30 bg-emerald-500/18 text-emerald-200',
                        )}
                      >
                        {record.statusLabel}
                      </span>
                    </div>

                    {activeOutput?.previewUrl && activeOutput.mediaType === 'image' ? (
                      <button
                        type="button"
                        onClick={openOutputLightbox}
                        aria-label="全屏缩放查看原图"
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-[11px] font-medium text-white backdrop-blur-md transition-colors hover:bg-white/20"
                      >
                        <Maximize2 size={12} />
                        <span>灯箱放大</span>
                      </button>
                    ) : null}
                  </div>

                  {/* Center Artwork Display */}
                  <div className="my-4 flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-2xl">
                    {activeOutput?.mediaType === 'video' && activeOutput.previewUrl ? (
                      <video
                        src={activeOutput.previewUrl}
                        poster={activeOutput.posterUrl}
                        controls
                        playsInline
                        autoPlay
                        loop
                        className="max-h-[56dvh] w-full rounded-xl object-contain"
                      />
                    ) : activeOutput?.mediaType === 'audio' && activeOutput.previewUrl ? (
                      <InspectorAudioStagePlayer
                        src={activeOutput.previewUrl}
                        title={record.title}
                        formatLabel={activeOutput.formatLabel}
                        durationHintSec={activeOutput.durationSec}
                      />
                    ) : activeOutput?.previewUrl ? (
                      <motion.img
                        key={activeOutput.id}
                        initial={{ opacity: 0, scale: 0.97, filter: 'blur(8px)' }}
                        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        src={activeOutput.previewUrl}
                        alt={record.title}
                        onClick={openOutputLightbox}
                        className="max-h-[56dvh] w-auto max-w-full cursor-zoom-in rounded-xl object-contain shadow-2xl"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-2 px-6 text-center text-white/65">
                        <Sparkles size={26} className="text-amber-300/75" />
                        <p className="text-xs font-medium">
                          {record.failureReason || '当前记录暂无可预览的成片画面'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Bottom Stage Bar: Single-Layer Multi-Output Filmstrip OR Public Engagement */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {record.outputs.length > 1 ? (
                      <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-white/12 bg-white/8 p-1.5 backdrop-blur-xl">
                        {record.outputs.map((out, idx) => (
                          <button
                            key={out.id || idx}
                            type="button"
                            onClick={() => setOutputIdx(idx)}
                            className={cn(
                              'relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border transition-all',
                              idx === outputIdx
                                ? 'border-amber-400 ring-2 ring-amber-400/35'
                                : 'border-white/15 opacity-60 hover:opacity-100',
                            )}
                          >
                            {out.mediaType === 'audio' ? (
                              <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-rose-300">
                                <Music2 size={15} />
                              </span>
                            ) : out.mediaType === 'video' && !out.posterUrl ? (
                              <span className="flex h-full w-full items-center justify-center bg-zinc-900 text-cyan-300">
                                <Film size={15} />
                              </span>
                            ) : out.previewUrl || out.posterUrl ? (
                              <img
                                src={out.posterUrl || out.previewUrl}
                                alt={`第 ${idx + 1} 张`}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center font-mono text-[10px] text-white">
                                #{idx + 1}
                              </span>
                            )}
                          </button>
                        ))}
                        <span className="px-2 font-mono text-[11px] text-white/70">
                          {outputIdx + 1} / {record.outputs.length}
                        </span>
                      </div>
                    ) : (
                      <div className="font-mono text-[11px] text-white/45">
                        {record.taskId ? (
                          <button
                            type="button"
                            onClick={() => {
                              void copyText(record.taskId!)
                              setCopiedId(true)
                              window.setTimeout(() => setCopiedId(false), 1400)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-white/10 hover:text-white/80"
                          >
                            <span>ID: {record.taskId.slice(0, 12)}…</span>
                            {copiedId ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                          </button>
                        ) : null}
                      </div>
                    )}

                    {(onToggleLike || onToggleFavorite) ? (
                      <div className="flex items-center gap-1.5">
                        {onToggleLike ? (
                          <button
                            type="button"
                            onClick={() => onToggleLike(record)}
                            className={cn(
                              'inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors',
                              record.liked
                                ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                                : 'border-white/15 bg-white/8 text-white/75 hover:text-white',
                            )}
                          >
                            <Heart size={13} fill={record.liked ? 'currentColor' : 'none'} />
                            <span>{record.likeCount ?? 0}</span>
                          </button>
                        ) : null}
                        {onToggleFavorite ? (
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(record)}
                            className={cn(
                              'inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors',
                              record.favorited
                                ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                                : 'border-white/15 bg-white/8 text-white/75 hover:text-white',
                            )}
                          >
                            <Star size={13} fill={record.favorited ? 'currentColor' : 'none'} />
                            <span>{record.favoriteCount ?? 0}</span>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* RIGHT 5 COLUMNS: PRECISION INSPECTOR & UNIFIED ACTIONS */}
                <div className="flex max-h-[90dvh] flex-col justify-between border-t border-[var(--u-border)] bg-[var(--u-panel)] lg:col-span-5 lg:border-t-0 lg:border-l">
                  {/* Top Title & Close */}
                  <header className="flex items-start justify-between gap-3 border-b border-[var(--u-border)] px-5 py-4">
                    <div className="min-w-0 flex-1">
                      {editingTitle && onRenameTitle ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            if (titleDraft.trim()) {
                              void onRenameTitle(record, titleDraft.trim())
                            }
                            setEditingTitle(false)
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={titleDraft}
                            onChange={(e) => setTitleDraft(e.target.value)}
                            className="h-8 min-w-0 flex-1 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-surface)] px-2.5 text-xs font-semibold text-[var(--u-text)] focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-zinc-950"
                          >
                            保存
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-2">
                          <h2 className="truncate text-base font-bold text-[var(--u-text)]">
                            {record.title}
                          </h2>
                          {!isPublic && onRenameTitle ? (
                            <button
                              type="button"
                              aria-label="重命名作品"
                              onClick={() => {
                                setTitleDraft(record.title)
                                setEditingTitle(true)
                              }}
                              className="rounded-lg p-1 text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
                            >
                              <Pencil size={13} />
                            </button>
                          ) : null}
                        </div>
                      )}
                      {record.visibilityLabel ? (
                        <span className="mt-0.5 inline-block text-[11px] text-[var(--u-muted)]">
                          公开状态：{record.visibilityLabel}
                        </span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      aria-label="关闭详情"
                      onClick={onClose}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] transition-colors hover:text-[var(--u-text)]"
                    >
                      <X size={16} />
                    </button>
                  </header>

                  {/* Scrollable Telemetry & Provenance Body */}
                  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                    {/* Prompt Provenance Card */}
                    <div className="rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--u-text-2)]">
                          创作提示词 (Prompt)
                        </span>
                        {record.prompt ? (
                          <button
                            type="button"
                            onClick={() => {
                              void copyText(record.prompt)
                              setCopiedPrompt(true)
                              window.setTimeout(() => setCopiedPrompt(false), 1500)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--u-accent-text)] transition-colors hover:border-[var(--u-accent-border)]"
                          >
                            {copiedPrompt ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedPrompt ? '已复制' : '复制提示词'}</span>
                          </button>
                        ) : null}
                      </div>
                      <div
                        tabIndex={0}
                        className="mt-2 max-h-36 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-[var(--u-text)] focus:outline-none"
                      >
                        {record.prompt || '未记录提示词'}
                      </div>
                    </div>

                    {/* Reference Images Strip (Uniform 1:1 Tiles) */}
                    {record.references && record.references.length > 0 ? (
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[var(--u-text-2)]">
                          输入参考素材 ({record.references.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {record.references.map((ref, idx) => (
                            <button
                              key={ref.id || idx}
                              type="button"
                              onClick={() =>
                                setLightboxState({
                                  slides: record.references!.map((r, i) => ({
                                    id: r.id || `ref-${i}`,
                                    url: r.url,
                                    title: r.name || `参考素材 #${i + 1}`,
                                  })),
                                  index: idx,
                                })
                              }
                              className="group relative h-14 w-14 overflow-hidden rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)]"
                            >
                              <img
                                src={ref.url}
                                alt={ref.name}
                                className="h-full w-full object-cover transition-transform group-hover:scale-105"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* 2-Column Machined Parameter Grid */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--u-text-2)]">生成参数明细</div>
                      <div className="grid grid-cols-2 gap-2">
                        {specs.map((spec) => (
                          <div
                            key={spec.label}
                            className="rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3 py-2"
                          >
                            <div className="text-[10.5px] text-[var(--u-muted)]">{spec.label}</div>
                            <div
                              title={spec.value}
                              className="mt-0.5 truncate font-mono text-xs font-semibold text-[var(--u-text)]"
                            >
                              {spec.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Asset Group & Publication Management (Owned Assets Only) */}
                    {!isPublic && (onChangeGroup || onTogglePublish) ? (
                      <div className="space-y-2.5 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-3.5">
                        {onChangeGroup ? (
                          <div className="space-y-1.5">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--u-text-2)]">
                              <FolderKanban size={13} className="text-amber-400" />
                              归属资产分组
                            </span>
                            <PrismSelect
                              ariaLabel="归属资产分组"
                              value={record.groupName || '__ungrouped__'}
                              options={[
                                { value: '__ungrouped__', label: '未归类默认组' },
                                ...availableGroups.map((g) => ({ value: g, label: g })),
                              ]}
                              onValueChange={(val) =>
                                void onChangeGroup(record, val === '__ungrouped__' ? '' : val)
                              }
                            />
                          </div>
                        ) : null}

                        {onTogglePublish ? (
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-xs text-[var(--u-muted)]">公开灵感广场投递</span>
                            <button
                              type="button"
                              onClick={() => void onTogglePublish(record)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 text-xs font-medium text-[var(--u-text)] transition-colors hover:border-[var(--u-accent-border)]"
                            >
                              <Globe size={13} className="text-amber-400" />
                              <span>{record.isPublished ? '撤回公开展示' : '申请发布至广场'}</span>
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {/* Unified Action Footer */}
                  <footer className="space-y-2.5 border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {onReuseAll ? (
                        <button
                          type="button"
                          onClick={() => onReuseAll(record, activeOutput)}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 text-xs font-bold text-zinc-950 shadow-sm transition-transform hover:brightness-105 active:scale-[0.98]"
                        >
                          <Wand2 size={14} />
                          <span>一键复用全部参数</span>
                        </button>
                      ) : null}

                      {onRetryFailed && record.statusTone === 'failed' ? (
                        <button
                          type="button"
                          onClick={() => onRetryFailed(record)}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950"
                        >
                          <RotateCcw size={14} />
                          <span>立即重新生成</span>
                        </button>
                      ) : null}

                      {activeOutput?.downloadUrl || activeOutput?.previewUrl ? (
                        <button
                          type="button"
                          onClick={handleDownload}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 text-xs font-semibold text-[var(--u-text)] transition-colors hover:bg-[var(--u-surface-hover)]"
                        >
                          <Download size={13} />
                          <span>下载母片</span>
                        </button>
                      ) : null}
                    </div>

                    {(onUseAsImageReference || onSendToVideoFirstFrame || onSendToCanvas || onDelete) ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {onUseAsImageReference && activeOutput?.mediaType === 'image' ? (
                            <button
                              type="button"
                              onClick={() => onUseAsImageReference(record, activeOutput)}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 text-[11px] font-medium text-[var(--u-text-2)] hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)]"
                            >
                              <ImageIcon size={12} />
                              <span>作为参考图</span>
                            </button>
                          ) : null}

                          {onSendToVideoFirstFrame && activeOutput?.mediaType === 'image' ? (
                            <button
                              type="button"
                              onClick={() => onSendToVideoFirstFrame(record, activeOutput)}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] px-2.5 text-[11px] font-medium text-[var(--u-cyan-text)] hover:brightness-95"
                            >
                              <Film size={12} />
                              <span>作为首帧生视频</span>
                            </button>
                          ) : null}

                          {onSendToCanvas && activeOutput ? (
                            <button
                              type="button"
                              onClick={() => onSendToCanvas(record, activeOutput)}
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 text-[11px] font-medium text-[var(--u-text-2)] hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
                            >
                              <Layers size={12} />
                              <span>推入画布</span>
                            </button>
                          ) : null}
                        </div>

                        {!isPublic && onDelete ? (
                          <button
                            type="button"
                            onClick={() => onDelete(record)}
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 text-[11px] font-medium text-rose-400 transition-colors hover:bg-rose-500/20"
                          >
                            <Trash2 size={12} />
                            <span>删除</span>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </footer>
                </div>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </OverlayPortal>

      {/* Nested Direct Optical Lightbox (Modal -> Fullscreen Zoom, NEVER Drawer-in-Drawer!) */}
      <StudioLightboxModal
        open={Boolean(lightboxState)}
        slides={lightboxState?.slides ?? []}
        initialIndex={lightboxState?.index ?? 0}
        onDownload={
          onDownload && record
            ? (slide) => {
                const matched = record.outputs.find((o) => o.id === slide.id) ?? activeOutput
                onDownload(record, matched)
              }
            : undefined
        }
        onClose={() => setLightboxState(null)}
      />
    </>
  )
}
