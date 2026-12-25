import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Magnet,
  MonitorPlay,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { userApi } from '../../../../shared/user-api'
import { cn } from '../../../../shared/classnames'
import { OverlayPortal } from '../../ui/overlayPortal'
import {
  addTimelineTrack,
  buildClipExportWirePayload,
  CLIP_TRANSITION_PRESETS,
  clipEffectiveDurationMs,
  clipEndMs,
  compactTrackClipsSequentially,
  computeTimelineTotalDurationMs,
  createClipFromMediaOnTrack,
  duplicateTimelineClipAfter,
  filterClipEditorMedia,
  fmtTimecodeMs,
  MAX_AUDIO_TRACKS,
  MAX_VIDEO_TRACKS,
  moveTimelineClip,
  normalizeTimelineProject,
  removeTimelineTrack,
  renderTimelineFrameToCanvas,
  restoreTimelineClipNaturalDuration,
  SEQUENCE_ASPECT_DIMENSIONS,
  setTimelineClipDurationMs,
  snapTimelineTimestampMs,
  splitTimelineClipAtPlayhead,
  swapClipOrderOnTrack,
  swapTwoClipsOnSameTrack,
  trimClipDiscardSideAtPlayhead,
  trimTimelineClipEdge,
  type ClipEditorHydratedMedia,
  type ClipEditorMediaFilterType,
  type ClipTransitionType,
  type SequenceAspectPreset,
  type TimelineAudioClip,
  type TimelineProjectState,
  type TimelineVideoClip,
} from './clipEditorEngine'

export {
  clipEffectiveDurationMs,
  normalizeTimelineProject,
  type ClipEditorHydratedMedia,
  type TimelineAudioClip,
  type TimelineProjectState,
  type TimelineVideoClip,
}

// Module-level fallback reference so HTML5 drag-and-drop across portals works across all browsers
let activeDraggedLibraryMediaRef: ClipEditorHydratedMedia | null = null

function isLikelyNonImageMediaUrl(url: string | undefined): boolean {
  if (!url) return false
  return /\.(mp4|webm|mov|m4v|mp3|wav|m4a|ogg|aac|flac)(\?|#|$)/i.test(url)
}

function withVideoFirstFrameFragment(url: string): string {
  if (!url || url.includes('#t=')) return url
  return `${url}#t=0.05`
}

/**
 * Media-safe thumbnail renderer for Video, Image & Audio items inside the Clip Editor.
 * Never passes `.mp4` / `.mp3` stream URLs into `<img>`; falls back to a muted `<video>` first-frame
 * decoder for poster-less videos and an equalizer waveform card for audio assets.
 */
function ClipMediaThumbnail({
  mediaType,
  thumbSrc,
  previewSrc,
  title,
  className,
  iconSize = 16,
}: {
  mediaType: 'video' | 'image' | 'audio'
  thumbSrc?: string
  previewSrc?: string
  title?: string
  className?: string
  iconSize?: number
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  useEffect(() => {
    setImgFailed(false)
    setVideoFailed(false)
  }, [mediaType, previewSrc, thumbSrc])

  if (mediaType === 'audio') {
    const validWaveThumb =
      thumbSrc && !isLikelyNonImageMediaUrl(thumbSrc) && !imgFailed ? thumbSrc : ''
    if (validWaveThumb) {
      return (
        <img
          src={validWaveThumb}
          alt={title || ''}
          draggable={false}
          onError={() => setImgFailed(true)}
          className={cn('object-cover', className)}
        />
      )
    }
    return (
      <div
        data-clip-audio-thumb
        className={cn(
          'flex items-center justify-center gap-0.5 bg-gradient-to-br from-rose-950/90 via-zinc-900 to-fuchsia-950/80',
          className,
        )}
      >
        {[40, 78, 55, 92, 64, 48, 82].map((pct, idx) => (
          <span
            key={idx}
            style={{ height: `${Math.max(25, Math.round(pct * 0.55))}%` }}
            className="w-0.5 rounded-full bg-rose-300/80"
          />
        ))}
      </div>
    )
  }

  if (mediaType === 'video') {
    const validPoster =
      thumbSrc && !isLikelyNonImageMediaUrl(thumbSrc) && !imgFailed ? thumbSrc : ''
    if (validPoster) {
      return (
        <img
          src={validPoster}
          alt={title || ''}
          draggable={false}
          onError={() => setImgFailed(true)}
          className={cn('object-cover', className)}
        />
      )
    }
    if (previewSrc && !videoFailed) {
      return (
        <video
          data-clip-video-thumb
          src={withVideoFirstFrameFragment(previewSrc)}
          muted
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            try {
              if (e.currentTarget.currentTime === 0) {
                e.currentTarget.currentTime = 0.05
              }
            } catch {
              // ignore seek on partial metadata
            }
          }}
          onError={() => setVideoFailed(true)}
          className={cn('pointer-events-none object-cover', className)}
        />
      )
    }
    return (
      <div className={cn('flex items-center justify-center bg-zinc-900 text-cyan-300', className)}>
        <Film size={iconSize} />
      </div>
    )
  }

  const validImg = thumbSrc || previewSrc || ''
  if (validImg && !isLikelyNonImageMediaUrl(validImg) && !imgFailed) {
    return (
      <img
        src={validImg}
        alt={title || ''}
        draggable={false}
        onError={() => setImgFailed(true)}
        className={cn('object-cover', className)}
      />
    )
  }
  return (
    <div className={cn('flex items-center justify-center bg-zinc-900 text-amber-300', className)}>
      <ImageIcon size={iconSize} />
    </div>
  )
}

/**
 * Compact On-Canvas Card for `clip_editor_v2`
 */
export function CanvasClipEditorCard({
  title,
  videoClips,
  audioClips,
  videoTrackCount = 1,
  audioTrackCount = 1,
  mediaLookup,
  onOpenEditor,
  onImportConnected,
}: {
  title: string
  videoClips: TimelineVideoClip[]
  audioClips: TimelineAudioClip[]
  videoTrackCount?: number
  audioTrackCount?: number
  mediaLookup: Record<string, ClipEditorHydratedMedia>
  onOpenEditor: () => void
  onImportConnected: () => void
}) {
  const totalDurationMs = useMemo(() => {
    let maxEnd = 0
    let legacyCursor = 0
    for (const c of videoClips) {
      const dur = clipEffectiveDurationMs(c)
      const st = typeof c.start_ms === 'number' ? c.start_ms : legacyCursor
      legacyCursor = Math.max(legacyCursor, st + dur)
      maxEnd = Math.max(maxEnd, st + dur)
    }
    for (const a of audioClips) {
      const dur = clipEffectiveDurationMs(a)
      const st = typeof a.start_ms === 'number' ? a.start_ms : 0
      maxEnd = Math.max(maxEnd, st + dur)
    }
    return maxEnd
  }, [audioClips, videoClips])

  const firstVisualClip = videoClips[0] ?? null
  const firstVisualMedia = firstVisualClip ? mediaLookup[firstVisualClip.asset_id] : undefined
  const firstAudioClip = audioClips[0] ?? null
  const firstAudioMedia = firstAudioClip ? mediaLookup[firstAudioClip.asset_id] : undefined

  return (
    <div
      data-canvas-clip-editor-card
      className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#16202a] via-[#171a23] to-[#12141b] p-4"
    >
      {/* Header Badge + Total Time */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
          <Scissors size={12} />
          <span>多轨剪辑台 · {title}</span>
        </span>
        <span className="font-mono text-[11px] text-zinc-300">
          {videoTrackCount}V/{audioTrackCount}A · {videoClips.length} 片段 · {fmtTimecodeMs(totalDurationMs)}
        </span>
      </div>

      {/* Center Mini Visual Preview + Multi-Track Strip */}
      <div className="my-2 flex flex-1 flex-col justify-center gap-2 rounded-xl border border-white/[0.08] bg-black/35 p-2.5">
        {videoClips.length === 0 && audioClips.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1.5 py-4 text-center">
            <Film size={22} className="text-sky-300/75" />
            <p className="text-xs text-zinc-300">
              将视频、分镜图片或音频连入此节点，或打开剪辑台直接拖拽编排导出 MP4
            </p>
          </div>
        ) : (
          <>
            <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-lg bg-zinc-950">
              {firstVisualClip ? (
                <ClipMediaThumbnail
                  mediaType={firstVisualClip.media_type}
                  thumbSrc={firstVisualMedia?.thumbSrc}
                  previewSrc={firstVisualMedia?.previewSrc}
                  title={firstVisualClip.title}
                  iconSize={24}
                  className="h-full w-full opacity-90"
                />
              ) : firstAudioClip ? (
                <ClipMediaThumbnail
                  mediaType="audio"
                  thumbSrc={firstAudioMedia?.thumbSrc}
                  previewSrc={firstAudioMedia?.previewSrc}
                  title={firstAudioClip.title}
                  iconSize={24}
                  className="h-full w-full opacity-90"
                />
              ) : (
                <Film size={24} className="text-sky-300" />
              )}
              <span className="absolute right-2 bottom-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
                5V+5A 多轨 · FFmpeg / 本地双引擎
              </span>
            </div>

            {videoClips.length > 0 ? (
              <div className="flex h-6 w-full gap-1 overflow-hidden rounded-md bg-white/[0.04] p-0.5">
                {videoClips.slice(0, 8).map((c, idx) => {
                  const dur = clipEffectiveDurationMs(c)
                  const weight = Math.max(1, Math.round((dur / Math.max(1000, totalDurationMs)) * 100))
                  return (
                    <div
                      key={c.id}
                      style={{ flexGrow: weight }}
                      className="flex min-w-[28px] items-center truncate rounded bg-sky-500/30 px-1.5 text-[10px] font-medium text-sky-100 ring-1 ring-sky-400/30"
                    >
                      #{idx + 1} {c.title}
                    </div>
                  )
                })}
              </div>
            ) : null}

            {audioClips.length > 0 ? (
              <div className="flex h-4 w-full items-center gap-1 rounded bg-rose-500/20 px-2 text-[10px] text-rose-200 ring-1 ring-rose-400/25">
                <Music2 size={10} />
                <span className="truncate">
                  音轨 ({audioClips.length})：{audioClips.map((a) => a.title).join(' + ')}
                </span>
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center gap-2" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onImportConnected()
          }}
          className="inline-flex h-8 items-center justify-center gap-1 rounded-xl bg-white/[0.07] px-3 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.13]"
        >
          <Plus size={13} className="text-sky-300" />
          <span>同步连线素材</span>
        </button>

        <button
          type="button"
          data-open-clip-editor
          onClick={(e) => {
            e.stopPropagation()
            onOpenEditor()
          }}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-3 text-xs font-bold text-zinc-950 shadow-[0_8px_24px_rgba(56,189,248,0.3)] transition hover:brightness-110"
        >
          <Scissors size={13} />
          <span>打开多轨剪辑台 →</span>
        </button>
      </div>
    </div>
  )
}

type ClipPointerDragState = {
  mode: 'move' | 'trim_left' | 'trim_right'
  clipId: string
  clipKind: 'video' | 'audio'
  clipTitle: string
  originClientX: number
  initialProject: TimelineProjectState
  liveStartMs: number
  liveEndMs: number
  liveTrackName: string
  swapTargetClipId: string | null
  hasMoved?: boolean
}

type ClipContextMenuState = {
  clipId: string
  clipKind: 'video' | 'audio'
  x: number
  y: number
}

/**
 * Full-Screen Production-Grade Multi-Track Online Video, Image & Audio Clip Editor Modal
 */
export function CanvasClipEditorModal({
  open,
  canvasId,
  title,
  rawPayload,
  availableCanvasMedia,
  mediaLookup,
  onClose,
  onChangeProject,
  onOpenVaultPicker,
  onExportedVideoBlob,
  onNotify,
}: {
  open: boolean
  canvasId?: string
  title: string
  rawPayload: Record<string, unknown> | undefined
  availableCanvasMedia: ClipEditorHydratedMedia[]
  mediaLookup: Record<string, ClipEditorHydratedMedia>
  onClose: () => void
  onChangeProject: (
    nextState: TimelineProjectState,
    newlyLinkedNodeIds?: string[],
  ) => void
  onOpenVaultPicker: () => void
  onExportedVideoBlob?: (blob: Blob, filename: string, mode: 'download' | 'canvas') => Promise<void>
  onNotify?: (tone: 'info' | 'success' | 'warn' | 'error', message: string) => void
}) {
  const project = useMemo(() => normalizeTimelineProject(rawPayload), [rawPayload])
  const projectRef = useRef(project)
  projectRef.current = project

  const [mediaFilter, setMediaFilter] = useState<ClipEditorMediaFilterType>('all')
  const [mediaSearch, setMediaSearch] = useState('')
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null)
  const [activeTrackId, setActiveTrackId] = useState<string>('vtrack_1')
  const [playheadMs, setPlayheadMs] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [loopPlayback, setLoopPlayback] = useState(false)
  const [pxPerSec, setPxPerSec] = useState(48)
  const [timelineHeightPx, setTimelineHeightPx] = useState(310)
  const [inspectorTab, setInspectorTab] = useState<'timing' | 'transform' | 'transition' | 'audio'>('timing')

  // Hybrid Export Engine State (`ffmpeg` auto-probed vs `browser` zero-server-load)
  const [ffmpegProbed, setFfmpegProbed] = useState<{
    checked: boolean
    available: boolean
  }>({ checked: false, available: false })
  const [exportEnginePref, setExportEnginePref] = useState<'auto_ffmpeg' | 'browser'>('auto_ffmpeg')
  const [exportingMode, setExportingMode] = useState<'download' | 'canvas' | null>(null)
  const [exportProgressText, setExportProgressText] = useState<string>('')

  // Drag / Drop / Trim HUD & Context Menu state
  const [pointerDrag, setPointerDrag] = useState<ClipPointerDragState | null>(null)
  const [clipContextMenu, setClipContextMenu] = useState<ClipContextMenuState | null>(null)
  const [auditioningAssetId, setAuditioningAssetId] = useState<string | null>(null)
  const libraryAudioRef = useRef<HTMLAudioElement | null>(null)
  const [dropGhost, setDropGhost] = useState<{
    trackId: string
    trackName: string
    startMs: number
    durationMs: number
    title: string
  } | null>(null)

  // Decoded Image Cache & Pooled Video / Audio Decoders for 60fps Canvas Preview
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map())
  const videoDecodersRef = useRef<Map<string, { assetId: string; el: HTMLVideoElement }>>(new Map())
  const audioDecodersRef = useRef<Map<string, { assetId: string; el: HTMLAudioElement }>>(new Map())
  const [mediaRenderTick, setMediaRenderTick] = useState(0)

  const timelineScrollRef = useRef<HTMLDivElement | null>(null)
  const trackRowRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const rafRef = useRef<number | null>(null)
  const lastFrameTimeRef = useRef<number>(0)

  const totalDurationMs = useMemo(() => computeTimelineTotalDurationMs(project), [project])
  const sequenceDims = SEQUENCE_ASPECT_DIMENSIONS[project.aspect_ratio] ?? SEQUENCE_ASPECT_DIMENSIONS['16:9']

  // Probe local/server FFmpeg availability automatically when opened
  useEffect(() => {
    if (!open || !canvasId) return
    let cancelled = false
    userApi
      .getCanvasClipExportCapabilities(canvasId)
      .then((cap) => {
        if (cancelled) return
        setFfmpegProbed({ checked: true, available: Boolean(cap.ffmpeg_available) })
        setExportEnginePref(cap.ffmpeg_available ? 'auto_ffmpeg' : 'browser')
      })
      .catch(() => {
        if (cancelled) return
        setFfmpegProbed({ checked: true, available: false })
        setExportEnginePref('browser')
      })
    return () => {
      cancelled = true
    }
  }, [canvasId, open])

  // Merge `availableCanvasMedia` + any referenced assets from `mediaLookup` so Vault-imported assets also show in library
  const allLibraryMedia = useMemo(() => {
    const byKey = new Map<string, ClipEditorHydratedMedia>()
    for (const item of availableCanvasMedia) {
      byKey.set(`${item.assetId}:${item.nodeId ?? ''}`, item)
    }
    const existingAssetIds = new Set(availableCanvasMedia.map((m) => m.assetId))
    for (const c of project.clips) {
      if (!existingAssetIds.has(c.asset_id) && mediaLookup[c.asset_id]) {
        existingAssetIds.add(c.asset_id)
        byKey.set(`${c.asset_id}:timeline`, mediaLookup[c.asset_id])
      }
    }
    for (const a of project.audio_clips) {
      if (!existingAssetIds.has(a.asset_id) && mediaLookup[a.asset_id]) {
        existingAssetIds.add(a.asset_id)
        byKey.set(`${a.asset_id}:timeline`, mediaLookup[a.asset_id])
      }
    }
    return Array.from(byKey.values())
  }, [availableCanvasMedia, mediaLookup, project.audio_clips, project.clips])

  const mediaCounts = useMemo(() => {
    const counts = { all: allLibraryMedia.length, video: 0, image: 0, audio: 0 }
    for (const m of allLibraryMedia) {
      counts[m.mediaType] += 1
    }
    return counts
  }, [allLibraryMedia])

  const filteredMedia = useMemo(
    () => filterClipEditorMedia(allLibraryMedia, mediaFilter, mediaSearch),
    [allLibraryMedia, mediaFilter, mediaSearch],
  )

  const selectedVideoClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) ?? null,
    [project.clips, selectedClipId],
  )
  const selectedAudioClip = useMemo(
    () => project.audio_clips.find((c) => c.id === selectedClipId) ?? null,
    [project.audio_clips, selectedClipId],
  )

  // Preload & cache `HTMLImageElement`s for every image asset so static images render instantaneously on the center preview canvas
  useEffect(() => {
    if (!open) return
    const allImageIds = new Set<string>()
    for (const item of allLibraryMedia) {
      if (item.mediaType === 'image') allImageIds.add(item.assetId)
    }
    for (const clip of project.clips) {
      if (clip.media_type === 'image') allImageIds.add(clip.asset_id)
    }
    for (const aid of allImageIds) {
      const meta =
        mediaLookup[aid] ?? allLibraryMedia.find((x) => x.assetId === aid)
      const src = meta?.previewSrc || meta?.thumbSrc
      if (!src || isLikelyNonImageMediaUrl(src)) continue
      const existing = imageCacheRef.current.get(aid)
      if (existing && existing.dataset.loadedSrc === src) continue
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.dataset.loadedSrc = src
      img.onload = () => setMediaRenderTick((v) => v + 1)
      img.onerror = () => {
        if (img.crossOrigin) {
          img.removeAttribute('crossorigin')
          img.src = src
        }
      }
      img.src = src
      imageCacheRef.current.set(aid, img)
    }
  }, [allLibraryMedia, mediaLookup, open, project.clips])

  const toggleLibraryAudioAudition = useCallback(
    (assetId: string, previewSrc: string) => {
      if (!previewSrc) return
      if (auditioningAssetId === assetId && libraryAudioRef.current) {
        libraryAudioRef.current.pause()
        setAuditioningAssetId(null)
        return
      }
      setIsPlaying(false)
      if (!libraryAudioRef.current) {
        libraryAudioRef.current = new Audio()
      }
      const aud = libraryAudioRef.current
      aud.pause()
      aud.src = previewSrc
      aud.currentTime = 0
      aud.onended = () => setAuditioningAssetId((curr) => (curr === assetId ? null : curr))
      aud.onerror = () => setAuditioningAssetId((curr) => (curr === assetId ? null : curr))
      setAuditioningAssetId(assetId)
      void aud.play().catch(() => setAuditioningAssetId(null))
    },
    [auditioningAssetId],
  )

  useEffect(() => {
    if (isPlaying && libraryAudioRef.current) {
      libraryAudioRef.current.pause()
      setAuditioningAssetId(null)
    }
  }, [isPlaying])

  // Cleanup pooled video/audio decoders on modal close
  useEffect(() => {
    if (open) return
    setClipContextMenu(null)
    if (libraryAudioRef.current) {
      libraryAudioRef.current.pause()
      libraryAudioRef.current.removeAttribute('src')
    }
    setAuditioningAssetId(null)
    for (const entry of videoDecodersRef.current.values()) {
      entry.el.pause()
      entry.el.removeAttribute('src')
    }
    videoDecodersRef.current.clear()
    for (const entry of audioDecodersRef.current.values()) {
      entry.el.pause()
      entry.el.removeAttribute('src')
    }
    audioDecodersRef.current.clear()
  }, [open])

  // Sync pooled `<video>` (1 per active video track) & `<audio>` elements to `playheadMs`
  useEffect(() => {
    if (!open) return
    const anyAudioSolo = project.audio_tracks.some((t) => t.solo)
    const vTrackMap = new Map(project.video_tracks.map((t) => [t.id, t]))
    const aTrackMap = new Map(project.audio_tracks.map((t) => [t.id, t]))

    const effectiveTime =
      totalDurationMs > 0 && playheadMs >= totalDurationMs
        ? Math.max(0, totalDurationMs - 1)
        : Math.max(0, playheadMs)

    const activeVideoClipIds = new Set<string>()
    for (const clip of project.clips) {
      if (clip.media_type !== 'video') continue
      const tr = vTrackMap.get(clip.track_id)
      if (!tr || tr.hidden) continue
      const end = clipEndMs(clip)
      if (effectiveTime < clip.start_ms || effectiveTime >= end) continue

      const media = mediaLookup[clip.asset_id] ?? allLibraryMedia.find((m) => m.assetId === clip.asset_id)
      if (!media?.previewSrc) continue
      activeVideoClipIds.add(clip.id)

      let decoder = videoDecodersRef.current.get(clip.id)
      if (!decoder || decoder.assetId !== clip.asset_id) {
        if (decoder) {
          decoder.el.pause()
          decoder.el.removeAttribute('src')
        }
        const vid = document.createElement('video')
        vid.crossOrigin = 'anonymous'
        vid.playsInline = true
        vid.preload = 'auto'
        const bump = () => setMediaRenderTick((v) => v + 1)
        const initialSpd = Math.max(0.5, Math.min(2, clip.speed || 1))
        const initialRelMs = Math.max(0, effectiveTime - clip.start_ms)
        const initialTargetSec = Math.max(0.001, (clip.trim_in_ms + initialRelMs * initialSpd) / 1000)
        vid.addEventListener('loadedmetadata', () => {
          try {
            if (vid.readyState < 2 && vid.currentTime === 0) {
              vid.currentTime = initialTargetSec
            }
          } catch {
            // ignore early seek error
          }
          bump()
        })
        vid.addEventListener('loadeddata', bump)
        vid.addEventListener('canplay', bump)
        vid.addEventListener('seeked', bump)
        vid.addEventListener('timeupdate', bump)
        vid.addEventListener('error', () => {
          if (vid.crossOrigin) {
            vid.removeAttribute('crossorigin')
            vid.src = media.previewSrc
            vid.load()
          }
        })
        vid.src = media.previewSrc
        vid.load()
        decoder = { assetId: clip.asset_id, el: vid }
        videoDecodersRef.current.set(clip.id, decoder)
      }

      const vid = decoder.el
      const spd = Math.max(0.5, Math.min(2, clip.speed || 1))
      const relTimelineMs = Math.max(0, effectiveTime - clip.start_ms)
      const targetSec = (clip.trim_in_ms + relTimelineMs * spd) / 1000
      if (Math.abs(vid.playbackRate - spd) > 0.02) {
        vid.playbackRate = spd
      }
      const drift = Math.abs(vid.currentTime - targetSec)
      if (drift > (isPlaying ? 0.35 : 0.04)) {
        try {
          vid.currentTime = targetSec
        } catch {
          // wait for metadata
        }
      }

      const durMs = clipEffectiveDurationMs(clip)
      const remainMs = Math.max(0, durMs - relTimelineMs)
      let fadeGain = 1
      if (clip.fade_in_ms > 0 && relTimelineMs < clip.fade_in_ms) {
        fadeGain *= relTimelineMs / clip.fade_in_ms
      }
      if (clip.fade_out_ms > 0 && remainMs < clip.fade_out_ms) {
        fadeGain *= remainMs / clip.fade_out_ms
      }
      const isMuted = Boolean(clip.muted || tr.muted || anyAudioSolo)
      vid.muted = isMuted
      vid.volume = isMuted ? 0 : Math.max(0, Math.min(1, (clip.volume ?? 1) * fadeGain))

      if (isPlaying && vid.paused) {
        void vid.play().catch(() => undefined)
      } else if (!isPlaying && !vid.paused) {
        vid.pause()
      }
    }

    // Pause inactive video decoders
    for (const [cid, dec] of videoDecodersRef.current.entries()) {
      if (!activeVideoClipIds.has(cid) && !dec.el.paused) {
        dec.el.pause()
      }
    }

    // Sync active multi-track audio clips (`A1`..`A5`)
    const activeAudioIds = new Set<string>()
    for (const aClip of project.audio_clips) {
      const tr = aTrackMap.get(aClip.track_id)
      if (!tr) continue
      const end = clipEndMs(aClip)
      if (effectiveTime < aClip.start_ms || effectiveTime >= end) continue

      const media = mediaLookup[aClip.asset_id] ?? allLibraryMedia.find((m) => m.assetId === aClip.asset_id)
      if (!media?.previewSrc) continue
      activeAudioIds.add(aClip.id)

      let decoder = audioDecodersRef.current.get(aClip.id)
      if (!decoder || decoder.assetId !== aClip.asset_id) {
        if (decoder) {
          decoder.el.pause()
          decoder.el.removeAttribute('src')
        }
        const aud = document.createElement('audio')
        aud.crossOrigin = 'anonymous'
        aud.preload = 'auto'
        aud.src = media.previewSrc
        decoder = { assetId: aClip.asset_id, el: aud }
        audioDecodersRef.current.set(aClip.id, decoder)
      }

      const aud = decoder.el
      const spd = Math.max(0.5, Math.min(2, aClip.speed || 1))
      const relMs = Math.max(0, effectiveTime - aClip.start_ms)
      const targetSec = (aClip.trim_in_ms + relMs * spd) / 1000
      if (Math.abs(aud.playbackRate - spd) > 0.02) {
        aud.playbackRate = spd
      }
      if (Math.abs(aud.currentTime - targetSec) > (isPlaying ? 0.38 : 0.05)) {
        try {
          aud.currentTime = targetSec
        } catch {
          // wait for metadata
        }
      }

      const durMs = clipEffectiveDurationMs(aClip)
      const remainMs = Math.max(0, durMs - relMs)
      let fadeGain = 1
      if (aClip.fade_in_ms > 0 && relMs < aClip.fade_in_ms) {
        fadeGain *= relMs / aClip.fade_in_ms
      }
      if (aClip.fade_out_ms > 0 && remainMs < aClip.fade_out_ms) {
        fadeGain *= remainMs / aClip.fade_out_ms
      }
      const soloMuted = anyAudioSolo && !tr.solo
      const isMuted = Boolean(aClip.muted || tr.muted || soloMuted)
      aud.muted = isMuted
      aud.volume = isMuted ? 0 : Math.max(0, Math.min(1, (aClip.volume ?? 0.9) * fadeGain))

      if (isPlaying && aud.paused) {
        void aud.play().catch(() => undefined)
      } else if (!isPlaying && !aud.paused) {
        aud.pause()
      }
    }

    for (const [aid, dec] of audioDecodersRef.current.entries()) {
      if (!activeAudioIds.has(aid) && !dec.el.paused) {
        dec.el.pause()
      }
    }
  }, [allLibraryMedia, isPlaying, mediaLookup, open, playheadMs, project, totalDurationMs])

  // Render real-time composited `<canvas>` preview frame (Images + Videos + Multi-Track Overlays + Transitions!)
  const paintPreviewCanvas = useCallback(() => {
    const cvs = previewCanvasRef.current
    if (!cvs) return
    if (cvs.width !== sequenceDims.width || cvs.height !== sequenceDims.height) {
      cvs.width = sequenceDims.width
      cvs.height = sequenceDims.height
    }
    const ctx = cvs.getContext('2d')
    if (!ctx) return

    renderTimelineFrameToCanvas({
      ctx,
      width: sequenceDims.width,
      height: sequenceDims.height,
      state: project,
      playheadMs,
      resolveDrawableSource: (clip) => {
        if (clip.media_type === 'image') {
          const img = imageCacheRef.current.get(clip.asset_id)
          if (img && img.complete && img.naturalWidth > 0) {
            return {
              element: img,
              naturalWidth: img.naturalWidth,
              naturalHeight: img.naturalHeight,
            }
          }
          return null
        }
        const dec = videoDecodersRef.current.get(clip.id)
        if (dec && dec.el.readyState >= 2 && dec.el.videoWidth > 0) {
          return {
            element: dec.el,
            naturalWidth: dec.el.videoWidth,
            naturalHeight: dec.el.videoHeight,
          }
        }
        // Poster image fallback while video seeks first frame
        const fallbackImg = imageCacheRef.current.get(clip.asset_id)
        if (fallbackImg && fallbackImg.complete && fallbackImg.naturalWidth > 0) {
          return {
            element: fallbackImg,
            naturalWidth: fallbackImg.naturalWidth,
            naturalHeight: fallbackImg.naturalHeight,
          }
        }
        return null
      },
    })
  }, [playheadMs, project, sequenceDims.height, sequenceDims.width])

  useEffect(() => {
    if (!open) return
    paintPreviewCanvas()
  }, [mediaRenderTick, open, paintPreviewCanvas])

  // Continuous 60fps playhead clock
  useEffect(() => {
    if (!open || !isPlaying || totalDurationMs <= 0) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
      return undefined
    }
    lastFrameTimeRef.current = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastFrameTimeRef.current))
      lastFrameTimeRef.current = now
      setPlayheadMs((prev) => {
        const next = prev + dt
        if (next >= totalDurationMs) {
          if (loopPlayback) return 0
          setIsPlaying(false)
          return totalDurationMs
        }
        return next
      })
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [isPlaying, loopPlayback, open, totalDurationMs])

  // Close clip context menu on outside pointerdown
  useEffect(() => {
    if (!open || !clipContextMenu) return undefined
    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-clip-context-menu]')) return
      setClipContextMenu(null)
    }
    window.addEventListener('pointerdown', onOutsidePointerDown, true)
    return () => window.removeEventListener('pointerdown', onOutsidePointerDown, true)
  }, [clipContextMenu, open])

  // Capture-phase keyboard shortcuts (`Space` Play/Pause, `S` Split, `[` Trim Left, `]` Trim Right,
  // `Backspace/Delete` Remove selected clip ONLY inside Clip Editor — strictly isolated from Infinite Canvas!)
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        if (clipContextMenu) {
          setClipContextMenu(null)
        } else {
          setIsPlaying(false)
          onClose()
        }
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        // Always isolate Backspace/Delete inside the Clip Editor modal so it NEVER penetrates to delete the canvas node
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        if (selectedClipId) {
          onChangeProject({
            ...projectRef.current,
            clips: projectRef.current.clips.filter((c) => c.id !== selectedClipId),
            audio_clips: projectRef.current.audio_clips.filter((c) => c.id !== selectedClipId),
          })
          setSelectedClipId(null)
          setClipContextMenu(null)
          onNotify?.('info', '已从轨道移除选中片段')
        }
        return
      }
      if (e.code === 'Space') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        if (totalDurationMs > 0) {
          setPlayheadMs((p) => (p >= totalDurationMs ? 0 : p))
          setIsPlaying((p) => !p)
        }
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        const res = splitTimelineClipAtPlayhead(projectRef.current, playheadMs, selectedClipId)
        if (res.rightClipId) {
          onChangeProject(res.next)
          setSelectedClipId(res.rightClipId)
          onNotify?.('success', '已在播放头处将片段一分为二')
        }
      } else if (e.key === '[') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        const next = trimClipDiscardSideAtPlayhead(projectRef.current, playheadMs, 'left', selectedClipId)
        if (next !== projectRef.current) {
          onChangeProject(next)
          onNotify?.('info', '已切除播放头左侧片段')
        }
      } else if (e.key === ']') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        const next = trimClipDiscardSideAtPlayhead(projectRef.current, playheadMs, 'right', selectedClipId)
        if (next !== projectRef.current) {
          onChangeProject(next)
          onNotify?.('info', '已切除播放头右侧片段')
        }
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [clipContextMenu, onChangeProject, onClose, onNotify, open, playheadMs, selectedClipId, totalDurationMs])

  // Pointer drag / trim interaction across timeline tracks with live floating timecode HUD
  useEffect(() => {
    if (!pointerDrag) return undefined
    const snapThresholdMs = Math.round((8 / pxPerSec) * 1000)

    const onPointerMove = (e: PointerEvent) => {
      const dxPx = e.clientX - pointerDrag.originClientX
      const deltaMs = Math.round((dxPx / pxPerSec) * 1000)
      const init = pointerDrag.initialProject

      if (pointerDrag.mode === 'trim_left' || pointerDrag.mode === 'trim_right') {
        const edge = pointerDrag.mode === 'trim_left' ? 'left' : 'right'
        const updated = trimTimelineClipEdge(init, pointerDrag.clipId, edge, deltaMs)
        const vFound = updated.clips.find((c) => c.id === pointerDrag.clipId)
        const aFound = updated.audio_clips.find((c) => c.id === pointerDrag.clipId)
        const item = vFound ?? aFound
        if (item) {
          onChangeProject(updated)
          setPointerDrag((prev) =>
            prev
              ? {
                  ...prev,
                  liveStartMs: item.start_ms,
                  liveEndMs: clipEndMs(item),
                }
              : null,
          )
        }
        return
      }

      // Move clip horizontally + allow vertical track switch across compatible tracks
      const origV = init.clips.find((c) => c.id === pointerDrag.clipId)
      const origA = init.audio_clips.find((c) => c.id === pointerDrag.clipId)
      const orig = origV ?? origA
      if (!orig) return

      let targetTrackId = orig.track_id
      let targetTrackName = pointerDrag.liveTrackName
      const candidateTracks =
        pointerDrag.clipKind === 'video' ? init.video_tracks : init.audio_tracks
      for (const tr of candidateTracks) {
        if (tr.locked) continue
        const rowEl = trackRowRefs.current.get(tr.id)
        if (!rowEl) continue
        const rect = rowEl.getBoundingClientRect()
        if (e.clientY >= rect.top && e.clientY <= rect.bottom) {
          targetTrackId = tr.id
          targetTrackName = tr.name
          break
        }
      }

      const dur = clipEffectiveDurationMs(orig)
      const snapTargets = [0, playheadMs]
      if (pointerDrag.clipKind === 'video') {
        for (const s of init.clips) {
          if (s.id === orig.id) continue
          snapTargets.push(s.start_ms, clipEndMs(s))
        }
      } else {
        for (const s of init.audio_clips) {
          if (s.id === orig.id) continue
          snapTargets.push(s.start_ms, clipEndMs(s))
        }
      }

      const snappedStart = snapTimelineTimestampMs(
        orig.start_ms + deltaMs,
        dur,
        snapTargets,
        snapThresholdMs,
      )

      // Check if user is holding Alt/Shift or hovering over the center 40% of a sibling clip on the same track for quick order swap
      let hoverSwapClipId: string | null = null
      if (pointerDrag.clipKind === 'video' && targetTrackId === orig.track_id && e.altKey) {
        const centerMs = snappedStart + dur / 2
        const hit = init.clips.find(
          (s) =>
            s.id !== orig.id &&
            s.track_id === targetTrackId &&
            centerMs >= s.start_ms &&
            centerMs <= clipEndMs(s),
        )
        if (hit) hoverSwapClipId = hit.id
      }

      if (!pointerDrag.hasMoved && Math.abs(dxPx) < 4 && targetTrackId === orig.track_id) {
        return
      }

      const updated = moveTimelineClip(init, pointerDrag.clipId, snappedStart, targetTrackId)
      onChangeProject(updated)
      setPointerDrag((prev) =>
        prev
          ? {
              ...prev,
              liveStartMs: snappedStart,
              liveEndMs: snappedStart + dur,
              liveTrackName: targetTrackName,
              swapTargetClipId: hoverSwapClipId,
              hasMoved: true,
            }
          : null,
      )
    }

    const onPointerUp = (upEvent: PointerEvent) => {
      if (pointerDrag.swapTargetClipId) {
        const swapped = swapTwoClipsOnSameTrack(
          pointerDrag.initialProject,
          pointerDrag.clipId,
          pointerDrag.swapTargetClipId,
        )
        onChangeProject(swapped)
        onNotify?.('success', '已交换两个镜头片段顺序')
      } else if (
        pointerDrag.mode === 'move' &&
        !pointerDrag.hasMoved &&
        Math.abs(upEvent.clientX - pointerDrag.originClientX) < 4
      ) {
        // Clicking anywhere on an added clip without dragging moves the playhead cursor directly to that point!
        const scroller = timelineScrollRef.current
        if (scroller) {
          const rect = scroller.getBoundingClientRect()
          const relX = Math.max(0, upEvent.clientX - rect.left + scroller.scrollLeft)
          const targetMs = Math.round((relX / pxPerSec) * 1000)
          const maxSpanMs = Math.max(20, Math.ceil(totalDurationMs / 1000) + 8) * 1000
          setIsPlaying(false)
          setPlayheadMs(Math.max(0, Math.min(targetMs, maxSpanMs)))
        }
      }
      setPointerDrag(null)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [onChangeProject, onNotify, playheadMs, pointerDrag, pxPerSec, totalDurationMs])

  const updateSelectedVideoClip = (patch: Partial<TimelineVideoClip>) => {
    if (!selectedVideoClip) return
    onChangeProject({
      ...project,
      clips: project.clips.map((c) => (c.id === selectedVideoClip.id ? { ...c, ...patch } : c)),
    })
  }

  const updateSelectedAudioClip = (patch: Partial<TimelineAudioClip>) => {
    if (!selectedAudioClip) return
    onChangeProject({
      ...project,
      audio_clips: project.audio_clips.map((c) =>
        c.id === selectedAudioClip.id ? { ...c, ...patch } : c,
      ),
    })
  }

  const handleQuickAddMedia = (item: ClipEditorHydratedMedia) => {
    const preferredTrack =
      item.mediaType === 'audio'
        ? project.audio_tracks.find((t) => t.id === activeTrackId)?.id ?? project.audio_tracks[0]?.id
        : project.video_tracks.find((t) => t.id === activeTrackId)?.id ?? project.video_tracks[0]?.id
    const res = createClipFromMediaOnTrack(project, item, preferredTrack)
    onChangeProject(res.next, item.nodeId ? [item.nodeId] : undefined)
    setSelectedClipId(res.createdClipId)
    setPlayheadMs(res.placedStartMs)
    setIsPlaying(false)
  }

  const handleSplitClick = () => {
    const res = splitTimelineClipAtPlayhead(project, playheadMs, selectedClipId)
    if (!res.rightClipId) {
      onNotify?.('warn', '请将播放头移至需要切分的片段中间位置（首尾至少保留 0.3 秒）')
      return
    }
    onChangeProject(res.next)
    setSelectedClipId(res.rightClipId)
    onNotify?.('success', '已将片段一分为二，可继续删除、移位或添加转场')
  }

  const handleDiscardSideClick = (side: 'left' | 'right') => {
    const next = trimClipDiscardSideAtPlayhead(project, playheadMs, side, selectedClipId)
    if (next === project) {
      onNotify?.('warn', '请将播放头停在需要裁剪切除的片段内部位置')
      return
    }
    onChangeProject(next)
    onNotify?.('success', side === 'left' ? '已切除播放头左半段内容' : '已切除播放头右半段内容')
  }

  /**
   * Zero-Server-Load Browser Export Fallback (Canvas 2D + WebAudio Multi-Track Mixer)
   */
  const runBrowserZeroServerExport = useCallback(async (): Promise<{
    blob: Blob
    ext: 'mp4' | 'webm'
  }> => {
    const totalMs = computeTimelineTotalDurationMs(project)
    if (totalMs <= 0) throw new Error('时间轴为空，请先拖入素材')

    const cvs = document.createElement('canvas')
    cvs.width = sequenceDims.width
    cvs.height = sequenceDims.height
    const ctx = cvs.getContext('2d')
    if (!ctx) throw new Error('当前浏览器不支持 Canvas 2D 合成')

    const mimeCandidates = [
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm',
    ]
    const supportedMime =
      mimeCandidates.find(
        (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
      ) || 'video/webm'

    const fps = project.fps || 24
    const videoStream = cvs.captureStream(fps)

    // Mix unmuted video audio + multi-track audio via WebAudio API (zero server CPU/RAM!)
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const audioCtx = AudioCtx ? new AudioCtx() : null
    const audioDest = audioCtx ? audioCtx.createMediaStreamDestination() : null
    if (audioCtx && audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => undefined)
    }

    const anyAudioSolo = project.audio_tracks.some((t) => t.solo)
    const vTrackMap = new Map(project.video_tracks.map((t) => [t.id, t]))
    const aTrackMap = new Map(project.audio_tracks.map((t) => [t.id, t]))

    // Prepare isolated export media elements
    const exportVideos = new Map<string, HTMLVideoElement>()
    for (const vc of project.clips) {
      if (vc.media_type !== 'video') continue
      const tr = vTrackMap.get(vc.track_id)
      if (!tr || tr.hidden) continue
      const meta = mediaLookup[vc.asset_id] ?? allLibraryMedia.find((m) => m.assetId === vc.asset_id)
      if (!meta?.previewSrc) continue
      const v = document.createElement('video')
      v.crossOrigin = 'anonymous'
      v.playsInline = true
      v.preload = 'auto'
      v.src = meta.previewSrc
      await new Promise<void>((res) => {
        v.onloadeddata = () => res()
        v.onerror = () => res()
      })
      const isMuted = Boolean(vc.muted || tr.muted || anyAudioSolo)
      if (audioCtx && audioDest && !isMuted && vc.volume > 0.005) {
        try {
          const srcNode = audioCtx.createMediaElementSource(v)
          const gain = audioCtx.createGain()
          gain.gain.value = Math.max(0, Math.min(2, vc.volume))
          srcNode.connect(gain)
          gain.connect(audioDest)
        } catch {
          v.muted = true
        }
      } else {
        v.muted = true
      }
      exportVideos.set(vc.id, v)
    }

    const exportAudios = new Map<string, HTMLAudioElement>()
    for (const ac of project.audio_clips) {
      const tr = aTrackMap.get(ac.track_id)
      if (!tr) continue
      const isMuted = Boolean(ac.muted || tr.muted || (anyAudioSolo && !tr.solo))
      if (isMuted || ac.volume <= 0.005) continue
      const meta = mediaLookup[ac.asset_id] ?? allLibraryMedia.find((m) => m.assetId === ac.asset_id)
      if (!meta?.previewSrc) continue
      const a = document.createElement('audio')
      a.crossOrigin = 'anonymous'
      a.preload = 'auto'
      a.src = meta.previewSrc
      await new Promise<void>((res) => {
        a.onloadeddata = () => res()
        a.onerror = () => res()
      })
      if (audioCtx && audioDest) {
        try {
          const srcNode = audioCtx.createMediaElementSource(a)
          const gain = audioCtx.createGain()
          gain.gain.value = Math.max(0, Math.min(2, ac.volume))
          srcNode.connect(gain)
          gain.connect(audioDest)
        } catch {
          // ignore
        }
      }
      exportAudios.set(ac.id, a)
    }

    const combinedTracks = [
      ...videoStream.getVideoTracks(),
      ...(audioDest ? audioDest.stream.getAudioTracks() : []),
    ]
    const combinedStream = new MediaStream(combinedTracks)
    const chunks: BlobPart[] = []
    const recorder = new MediaRecorder(combinedStream, {
      mimeType: supportedMime,
      videoBitsPerSecond: 6_000_000,
    })
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data)
    }
    const stopped = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: supportedMime }))
    })

    recorder.start(200)
    const startedAt = performance.now()
    const frameStepMs = Math.round(1000 / fps)

    try {
      while (true) {
        const elapsed = performance.now() - startedAt
        if (elapsed >= totalMs) break
        setExportProgressText(
          `浏览器本地合成中 ${Math.min(99, Math.round((elapsed / totalMs) * 100))}%`,
        )

        for (const vc of project.clips) {
          const v = exportVideos.get(vc.id)
          if (!v) continue
          const end = clipEndMs(vc)
          if (elapsed >= vc.start_ms && elapsed < end) {
            const spd = Math.max(0.5, Math.min(2, vc.speed || 1))
            v.playbackRate = spd
            const targetSec = (vc.trim_in_ms + (elapsed - vc.start_ms) * spd) / 1000
            if (Math.abs(v.currentTime - targetSec) > 0.35) {
              v.currentTime = targetSec
            }
            if (v.paused) void v.play().catch(() => undefined)
          } else if (!v.paused) {
            v.pause()
          }
        }

        for (const ac of project.audio_clips) {
          const a = exportAudios.get(ac.id)
          if (!a) continue
          const end = clipEndMs(ac)
          if (elapsed >= ac.start_ms && elapsed < end) {
            const spd = Math.max(0.5, Math.min(2, ac.speed || 1))
            a.playbackRate = spd
            const targetSec = (ac.trim_in_ms + (elapsed - ac.start_ms) * spd) / 1000
            if (Math.abs(a.currentTime - targetSec) > 0.35) {
              a.currentTime = targetSec
            }
            if (a.paused) void a.play().catch(() => undefined)
          } else if (!a.paused) {
            a.pause()
          }
        }

        renderTimelineFrameToCanvas({
          ctx,
          width: sequenceDims.width,
          height: sequenceDims.height,
          state: project,
          playheadMs: elapsed,
          resolveDrawableSource: (clip) => {
            if (clip.media_type === 'image') {
              const img = imageCacheRef.current.get(clip.asset_id)
              if (img && img.complete && img.naturalWidth > 0) {
                return { element: img, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight }
              }
              return null
            }
            const v = exportVideos.get(clip.id)
            if (v && v.videoWidth > 0) {
              return { element: v, naturalWidth: v.videoWidth, naturalHeight: v.videoHeight }
            }
            return null
          },
        })

        await new Promise((r) => window.setTimeout(r, frameStepMs))
      }
    } finally {
      for (const v of exportVideos.values()) v.pause()
      for (const a of exportAudios.values()) a.pause()
      if (recorder.state !== 'inactive') recorder.stop()
      if (audioCtx) void audioCtx.close().catch(() => undefined)
    }

    const blob = await stopped
    const ext = supportedMime.includes('mp4') ? 'mp4' : 'webm'
    return { blob, ext }
  }, [allLibraryMedia, mediaLookup, project, sequenceDims.height, sequenceDims.width])

  /**
   * Hybrid Export Dispatcher:
   * - Uses auto-detected FFmpeg H.264+AAC MP4 synthesis when available & selected (`auto_ffmpeg`),
   *   gracefully falling back to Zero-Server-Load Browser WebAudio+Canvas synthesis if FFmpeg is absent!
   */
  const handleExportComposite = useCallback(
    async (mode: 'download' | 'canvas') => {
      if (project.clips.length === 0 || exportingMode) return
      setIsPlaying(false)
      setExportingMode(mode)
      setExportProgressText('正在准备多轨合成参数…')
      try {
        let finalBlob: Blob | null = null
        let ext: 'mp4' | 'webm' = 'mp4'

        const useFFmpeg =
          exportEnginePref === 'auto_ffmpeg' && Boolean(canvasId) && ffmpegProbed.available
        if (useFFmpeg && canvasId) {
          try {
            setExportProgressText('正在调用 FFmpeg 极速合成 H.264 + AAC MP4…')
            const wirePayload = buildClipExportWirePayload(title || '多轨混剪成片', project)
            finalBlob = await userApi.exportCanvasClipTimeline(canvasId, wirePayload)
            ext = 'mp4'
          } catch (ffErr) {
            onNotify?.(
              'warn',
              `FFmpeg 合成不可用（${ffErr instanceof Error ? ffErr.message : '已自动降级'}），正在切换浏览器本地零损耗引擎合成…`,
            )
            finalBlob = null
          }
        }

        if (!finalBlob) {
          const browserRes = await runBrowserZeroServerExport()
          finalBlob = browserRes.blob
          ext = browserRes.ext
        }

        const safeTitle = (title || '多轨混剪成片').replace(/[\\/:*?"<>|]/g, '_')
        const filename = `${safeTitle}-${Date.now().toString(36)}.${ext}`

        if (mode === 'download' || !onExportedVideoBlob) {
          const dlUrl = URL.createObjectURL(finalBlob)
          const a = document.createElement('a')
          a.href = dlUrl
          a.download = filename
          a.click()
          window.setTimeout(() => URL.revokeObjectURL(dlUrl), 8000)
          onNotify?.('success', `成片导出完成（${filename}）`)
        } else if (onExportedVideoBlob) {
          setExportProgressText('正在将合成成片置入当前画布…')
          await onExportedVideoBlob(finalBlob, filename, 'canvas')
        }
      } catch (err) {
        onNotify?.('error', err instanceof Error ? err.message : '导出合成视频失败')
      } finally {
        setExportingMode(null)
        setExportProgressText('')
      }
    },
    [
      canvasId,
      exportEnginePref,
      exportingMode,
      ffmpegProbed.available,
      onExportedVideoBlob,
      onNotify,
      project,
      runBrowserZeroServerExport,
      title,
    ],
  )

  if (!open) return null

  const rulerSpanSec = Math.max(20, Math.ceil(totalDurationMs / 1000) + 8)
  const timelineContentWidthPx = Math.max(960, Math.round(rulerSpanSec * pxPerSec))

  const scrubTimelineClientX = (clientX: number) => {
    const scroller = timelineScrollRef.current
    if (!scroller) return
    const rect = scroller.getBoundingClientRect()
    const relX = Math.max(0, clientX - rect.left + scroller.scrollLeft)
    const targetMs = Math.round((relX / pxPerSec) * 1000)
    setIsPlaying(false)
    setPlayheadMs(Math.max(0, Math.min(targetMs, rulerSpanSec * 1000)))
  }

  const openClipContextMenuAt = (
    e: React.MouseEvent,
    clipId: string,
    clipKind: 'video' | 'audio',
    trackId: string,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    setSelectedClipId(clipId)
    setActiveTrackId(trackId)
    const menuW = 256
    const menuH = 388
    const safeX = Math.max(12, Math.min(e.clientX, window.innerWidth - menuW - 12))
    const safeY = Math.max(12, Math.min(e.clientY, window.innerHeight - menuH - 12))
    setClipContextMenu({
      clipId,
      clipKind,
      x: safeX,
      y: safeY,
    })
  }

  const contextMenuVideoClip = clipContextMenu
    ? project.clips.find((c) => c.id === clipContextMenu.clipId) ?? null
    : null
  const contextMenuAudioClip = clipContextMenu
    ? project.audio_clips.find((c) => c.id === clipContextMenu.clipId) ?? null
    : null
  const contextMenuClip = contextMenuVideoClip ?? contextMenuAudioClip

  return (
    <OverlayPortal>
      <div
        data-canvas-clip-editor-modal
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed inset-0 z-[130] flex h-screen w-screen flex-col overflow-hidden bg-[#090b10] text-zinc-100 select-none"
      >
        {/* ================= TOP BAR (`h-14 shrink-0`) ================= */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-[#11141d] px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/35">
              <Scissors size={16} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-bold text-white">{title} · 在线多轨非线性剪辑台</h2>
                <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 font-mono text-[10.5px] text-zinc-300">
                  {project.video_tracks.length}V + {project.audio_tracks.length}A · {sequenceDims.width}×{sequenceDims.height} · {project.fps}fps
                </span>
              </div>
              <p className="truncate text-[11px] text-zinc-400">
                支持拖拽素材入轨、左右拉伸裁剪、浮动时间码、播放头分割 (S)、7 种转场与 FFmpeg/本地双引擎导出
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {/* Hybrid Export Engine Selector */}
            <div className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-black/35 px-2.5 py-1 xl:flex">
              <Cpu size={13} className={ffmpegProbed.available ? 'text-emerald-300' : 'text-sky-300'} />
              <select
                aria-label="合成导出引擎"
                data-clip-export-engine-select
                value={ffmpegProbed.available ? exportEnginePref : 'browser'}
                onChange={(e) =>
                  setExportEnginePref(e.target.value === 'browser' ? 'browser' : 'auto_ffmpeg')
                }
                className="bg-transparent text-[11.5px] font-medium text-zinc-200 focus:outline-none"
              >
                {ffmpegProbed.available ? (
                  <option value="auto_ffmpeg" className="bg-[#161923]">
                    智能优先：本地/服务端 FFmpeg 极速无损 MP4 (已就绪)
                  </option>
                ) : null}
                <option value="browser" className="bg-[#161923]">
                  浏览器本地合成 (0 服务器损耗{!ffmpegProbed.available ? ' · 自动启用' : ''})
                </option>
              </select>
            </div>

            {onExportedVideoBlob ? (
              <button
                type="button"
                data-clip-export-to-canvas
                disabled={project.clips.length === 0 || Boolean(exportingMode)}
                onClick={() => void handleExportComposite('canvas')}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3.5 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/25 disabled:opacity-40"
              >
                {exportingMode === 'canvas' ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <MonitorPlay size={13} />
                )}
                <span>{exportingMode === 'canvas' ? exportProgressText || '导回画布中…' : '导出并置入画布'}</span>
              </button>
            ) : null}

            <button
              type="button"
              data-clip-export-download
              disabled={project.clips.length === 0 || Boolean(exportingMode)}
              onClick={() => void handleExportComposite('download')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-400 to-cyan-300 px-4 text-xs font-bold text-zinc-950 shadow-lg transition hover:brightness-110 disabled:opacity-45"
            >
              {exportingMode === 'download' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              <span>
                {exportingMode === 'download' ? exportProgressText || '正在合成 MP4…' : '导出 MP4 到本地'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsPlaying(false)
                onClose()
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-zinc-300 hover:bg-white/[0.14] hover:text-white"
              aria-label="关闭剪辑器"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* ================= UPPER 3-COLUMN WORKSPACE (`min-h-0 flex-1 overflow-hidden`) ================= */}
        <div
          data-clip-upper-workspace
          className="grid min-h-0 flex-1 overflow-hidden grid-cols-[310px_minmax(0,1fr)_330px]"
        >
          {/* ---------- 1. LEFT PANEL: Scrollable Media Library with Type Tabs, Search & Drag ---------- */}
          <aside
            data-clip-media-library
            className="flex h-full min-h-0 flex-col overflow-hidden border-r border-white/10 bg-[#10131b]"
          >
            <div className="shrink-0 space-y-2.5 border-b border-white/[0.07] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-100">
                  素材资源库 ({allLibraryMedia.length})
                </span>
                <button
                  type="button"
                  onClick={onOpenVaultPicker}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/25 bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
                >
                  <FolderOpen size={11} />
                  <span>从资产库导入</span>
                </button>
              </div>

              {/* Name Search Input */}
              <div className="relative flex items-center">
                <Search size={13} className="pointer-events-none absolute left-2.5 text-zinc-400" />
                <input
                  type="text"
                  data-clip-media-search
                  value={mediaSearch}
                  onChange={(e) => setMediaSearch(e.target.value)}
                  placeholder="搜索素材名称…"
                  className="h-8 w-full rounded-lg border border-white/10 bg-black/35 pr-7 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400/50 focus:outline-none"
                />
                {mediaSearch ? (
                  <button
                    type="button"
                    onClick={() => setMediaSearch('')}
                    className="absolute right-2 text-zinc-400 hover:text-zinc-200"
                  >
                    <X size={12} />
                  </button>
                ) : null}
              </div>

              {/* Type Classification Tabs: 全部 / 视频 / 图片 / 音频 */}
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-black/35 p-1">
                {(
                  [
                    { id: 'all', label: '全部', count: mediaCounts.all },
                    { id: 'video', label: '视频', count: mediaCounts.video },
                    { id: 'image', label: '图片', count: mediaCounts.image },
                    { id: 'audio', label: '音频', count: mediaCounts.audio },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    data-clip-media-filter={tab.id}
                    onClick={() => setMediaFilter(tab.id)}
                    className={cn(
                      'flex h-7 items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition',
                      mediaFilter === tab.id
                        ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/35'
                        : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] opacity-75">{tab.count}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Strictly Bounded Vertical Scroll Container (`min-h-0 flex-1 overflow-y-auto overscroll-contain`) */}
            <div
              data-clip-media-scroll-list
              className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3"
            >
              {filteredMedia.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-zinc-400">
                  {allLibraryMedia.length === 0
                    ? '当前画布暂无已生成的视频/图片/音频，可点击右上角「从资产库导入」添加素材。'
                    : '没有匹配的素材，请切换分类或清空搜索词。'}
                </div>
              ) : (
                filteredMedia.map((item) => (
                  <div
                    key={`${item.assetId}-${item.nodeId ?? ''}`}
                    draggable
                    data-clip-library-item={item.assetId}
                    onDragStart={(e) => {
                      activeDraggedLibraryMediaRef = item
                      e.dataTransfer.effectAllowed = 'copy'
                      try {
                        e.dataTransfer.setData('application/x-mikiko-clip-media', JSON.stringify(item))
                        e.dataTransfer.setData('text/plain', item.title)
                      } catch {
                        // ignore restricted dataTransfer environments
                      }
                    }}
                    onDragEnd={() => {
                      activeDraggedLibraryMediaRef = null
                      setDropGhost(null)
                    }}
                    className="group flex cursor-grab items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2 transition hover:border-sky-400/45 hover:bg-white/[0.06] active:cursor-grabbing"
                    title="可直接拖拽到下方时间轴任意兼容轨道，或点击右侧「+」追加"
                  >
                    <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-zinc-900">
                      <ClipMediaThumbnail
                        mediaType={item.mediaType}
                        thumbSrc={item.thumbSrc}
                        previewSrc={item.previewSrc}
                        title={item.title}
                        iconSize={16}
                        className="h-full w-full"
                      />
                      <span
                        className={cn(
                          'absolute bottom-0.5 left-0.5 rounded px-1 font-mono text-[9px] font-semibold',
                          item.mediaType === 'audio'
                            ? 'bg-rose-950/90 text-rose-200'
                            : item.mediaType === 'video'
                              ? 'bg-cyan-950/90 text-cyan-200'
                              : 'bg-amber-950/90 text-amber-200',
                        )}
                      >
                        {item.mediaType === 'audio'
                          ? 'AUDIO'
                          : item.mediaType === 'video'
                            ? 'VIDEO'
                            : 'IMG'}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-zinc-100">
                        {item.title}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] text-zinc-400">
                        <span>
                          {fmtTimecodeMs(
                            item.mediaType === 'image'
                              ? 4000
                              : item.durationMs || 5000,
                          )}
                        </span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-[10px] text-sky-300/80 opacity-0 transition group-hover:opacity-100">
                          拖入轨道
                        </span>
                      </div>
                    </div>

                    {item.mediaType === 'audio' && item.previewSrc ? (
                      <button
                        type="button"
                        data-clip-library-audio-play={item.assetId}
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleLibraryAudioAudition(item.assetId, item.previewSrc)
                        }}
                        className={cn(
                          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 transition',
                          auditioningAssetId === item.assetId
                            ? 'bg-rose-500 text-white ring-rose-300'
                            : 'bg-rose-500/20 text-rose-200 ring-rose-400/30 hover:bg-rose-500/35',
                        )}
                        title={auditioningAssetId === item.assetId ? '暂停试听音频' : '点击试听音频'}
                      >
                        {auditioningAssetId === item.assetId ? (
                          <Pause size={12} fill="currentColor" />
                        ) : (
                          <Play size={12} fill="currentColor" className="ml-0.5" />
                        )}
                      </button>
                    ) : null}

                    <button
                      type="button"
                      data-clip-add-media={item.assetId}
                      onClick={() => handleQuickAddMedia(item)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/30 transition hover:bg-sky-400 hover:text-zinc-950"
                      title="追加到当前激活轨道并跳转预览"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* ---------- 2. CENTER PANEL: Real-Time HTML5 `<canvas>` Multi-Track Preview Monitor ---------- */}
          <main className="flex h-full min-h-0 flex-col items-center justify-between overflow-hidden bg-[#07090e] px-5 py-3">
            {/* Sequence Aspect Ratio & FPS Header */}
            <div className="flex w-full max-w-4xl shrink-0 items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-zinc-400">画幅比例：</span>
                {(['16:9', '9:16', '1:1', '4:3'] as SequenceAspectPreset[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => onChangeProject({ ...project, aspect_ratio: ar })}
                    className={cn(
                      'rounded-lg border px-2 py-0.5 font-mono text-[11px] transition',
                      project.aspect_ratio === ar
                        ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                        : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {ar}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-zinc-400">帧率：</span>
                {[24, 30].map((fpsVal) => (
                  <button
                    key={fpsVal}
                    type="button"
                    onClick={() => onChangeProject({ ...project, fps: fpsVal })}
                    className={cn(
                      'rounded-lg border px-2 py-0.5 font-mono text-[11px] transition',
                      project.fps === fpsVal
                        ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                        : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {fpsVal} FPS
                  </button>
                ))}
              </div>
            </div>

            {/* Center Compositor Stage (`min-h-0 flex-1`) */}
            <div className="relative my-2 flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
              <div
                style={{
                  aspectRatio: `${sequenceDims.width} / ${sequenceDims.height}`,
                }}
                className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-[#090b10] shadow-[0_20px_70px_rgba(0,0,0,0.85)]"
              >
                <canvas
                  ref={previewCanvasRef}
                  data-clip-preview-canvas
                  width={sequenceDims.width}
                  height={sequenceDims.height}
                  className="h-full w-full object-contain"
                />

                {project.clips.length === 0 ? (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-zinc-500">
                    <Film size={32} strokeWidth={1.4} />
                    <span className="text-xs">
                      将左侧的图片、视频或音频直接拖入下方时间轴，即可在此实时合成预览画面与转场
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Transport Controls */}
            <div className="flex w-full max-w-4xl shrink-0 items-center gap-2.5 rounded-2xl border border-white/10 bg-[#121621] px-4 py-2">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false)
                  setPlayheadMs(0)
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 hover:bg-white/10 hover:text-white"
                title="回到开头 (00:00)"
              >
                <RotateCcw size={14} />
              </button>

              <button
                type="button"
                data-clip-editor-play
                disabled={totalDurationMs <= 0}
                onClick={() => {
                  if (playheadMs >= totalDurationMs) setPlayheadMs(0)
                  setIsPlaying((p) => !p)
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-400 text-zinc-950 shadow-md transition hover:scale-105 disabled:opacity-40"
                title="播放 / 暂停 (Space)"
              >
                {isPlaying ? (
                  <Pause size={15} fill="currentColor" />
                ) : (
                  <Play size={15} fill="currentColor" className="ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setLoopPlayback((v) => !v)}
                className={cn(
                  'rounded-lg border px-2 py-1 text-[11px] font-medium transition',
                  loopPlayback
                    ? 'border-sky-400/40 bg-sky-500/20 text-sky-200'
                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200',
                )}
                title="循环播放预览"
              >
                循环
              </button>

              <input
                type="range"
                min={0}
                max={Math.max(100, totalDurationMs)}
                step={20}
                value={Math.min(playheadMs, Math.max(100, totalDurationMs))}
                onChange={(e) => {
                  setIsPlaying(false)
                  setPlayheadMs(Number(e.target.value))
                }}
                className="h-1.5 flex-1 cursor-pointer accent-sky-400"
              />

              <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-200">
                {fmtTimecodeMs(playheadMs)} / {fmtTimecodeMs(totalDurationMs)}
              </span>
            </div>
          </main>

          {/* ---------- 3. RIGHT PANEL: Property Inspector (`min-h-0 flex-1 overflow-y-auto`) ---------- */}
          <aside
            data-clip-property-inspector
            className="flex h-full min-h-0 flex-col overflow-hidden border-l border-white/10 bg-[#10131b]"
          >
            <div className="shrink-0 border-b border-white/[0.07] px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                  <Sliders size={13} className="text-sky-300" />
                  <span>
                    {selectedVideoClip
                      ? selectedVideoClip.media_type === 'image'
                        ? '图片片段属性'
                        : '视频片段属性'
                      : selectedAudioClip
                        ? '音频片段属性'
                        : '序列与导出概览'}
                  </span>
                </span>
                {selectedVideoClip || selectedAudioClip ? (
                  <button
                    type="button"
                    onClick={() => setSelectedClipId(null)}
                    className="text-[11px] text-zinc-400 hover:text-zinc-200"
                  >
                    取消选中
                  </button>
                ) : null}
              </div>

              {selectedVideoClip ? (
                <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-lg bg-black/35 p-1">
                  {(
                    [
                      { id: 'timing', label: '时间变速' },
                      { id: 'transform', label: '画面调色' },
                      { id: 'transition', label: '转场特效' },
                      { id: 'audio', label: '声音淡变' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-clip-inspector-tab={t.id}
                      onClick={() => setInspectorTab(t.id)}
                      className={cn(
                        'h-7 rounded-md text-[11px] font-semibold transition',
                        inspectorTab === t.id
                          ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/35'
                          : 'text-zinc-400 hover:text-zinc-200',
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-xs">
              {selectedVideoClip ? (
                <>
                  {/* Selected Clip Summary Card */}
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="truncate font-semibold text-white">{selectedVideoClip.title}</div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-zinc-400">
                      <span>
                        {fmtTimecodeMs(selectedVideoClip.start_ms)} →{' '}
                        {fmtTimecodeMs(clipEndMs(selectedVideoClip))}
                      </span>
                      <span className="text-sky-300">
                        时长 {(clipEffectiveDurationMs(selectedVideoClip) / 1000).toFixed(1)}s
                      </span>
                    </div>
                  </div>

                  {inspectorTab === 'timing' ? (
                    <div className="space-y-3.5">
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">时间轴起点 (秒)</span>
                          <span className="font-mono text-sky-300">
                            {(selectedVideoClip.start_ms / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={300}
                          step={0.1}
                          value={Number((selectedVideoClip.start_ms / 1000).toFixed(1))}
                          onChange={(e) =>
                            updateSelectedVideoClip({
                              start_ms: Math.max(0, Math.round(Number(e.target.value || 0) * 1000)),
                            })
                          }
                          className="h-8 w-full rounded-lg border border-white/12 bg-black/40 px-2.5 font-mono text-xs text-white focus:outline-none"
                        />
                      </label>

                      {selectedVideoClip.media_type === 'image' ? (
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">图片展示持续时长 (秒)</span>
                            <span className="font-mono text-sky-300">
                              {(clipEffectiveDurationMs(selectedVideoClip) / 1000).toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="number"
                            min={0.5}
                            max={120}
                            step={0.5}
                            value={Number((clipEffectiveDurationMs(selectedVideoClip) / 1000).toFixed(1))}
                            onChange={(e) => {
                              const nextMs = Math.max(
                                300,
                                Math.min(120_000, Math.round(Number(e.target.value || 4) * 1000)),
                              )
                              updateSelectedVideoClip({
                                trim_in_ms: 0,
                                trim_out_ms: nextMs,
                                natural_duration_ms: Math.max(selectedVideoClip.natural_duration_ms, nextMs),
                              })
                            }}
                            className="h-8 w-full rounded-lg border border-white/12 bg-black/40 px-2.5 font-mono text-xs text-white focus:outline-none"
                          />
                        </label>
                      ) : (
                        <>
                          <label className="block space-y-1">
                            <div className="flex justify-between">
                              <span className="text-zinc-300">源视频入点 (In)</span>
                              <span className="font-mono text-sky-300">
                                {fmtTimecodeMs(selectedVideoClip.trim_in_ms)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={Math.max(0, selectedVideoClip.trim_out_ms - 300)}
                              step={100}
                              value={selectedVideoClip.trim_in_ms}
                              onChange={(e) =>
                                updateSelectedVideoClip({ trim_in_ms: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400"
                            />
                          </label>

                          <label className="block space-y-1">
                            <div className="flex justify-between">
                              <span className="text-zinc-300">源视频出点 (Out)</span>
                              <span className="font-mono text-sky-300">
                                {fmtTimecodeMs(selectedVideoClip.trim_out_ms)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={selectedVideoClip.trim_in_ms + 300}
                              max={selectedVideoClip.natural_duration_ms}
                              step={100}
                              value={selectedVideoClip.trim_out_ms}
                              onChange={(e) =>
                                updateSelectedVideoClip({ trim_out_ms: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400"
                            />
                          </label>

                          <div className="space-y-1.5">
                            <div className="flex justify-between">
                              <span className="text-zinc-300">播放倍速</span>
                              <span className="font-mono text-sky-300">{selectedVideoClip.speed}x</span>
                            </div>
                            <div className="grid grid-cols-6 gap-1">
                              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((spd) => (
                                <button
                                  key={spd}
                                  type="button"
                                  onClick={() => updateSelectedVideoClip({ speed: spd })}
                                  className={cn(
                                    'h-7 rounded-md border font-mono text-[11px] transition',
                                    selectedVideoClip.speed === spd
                                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                                      : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200',
                                  )}
                                >
                                  {spd}x
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onChangeProject(swapClipOrderOnTrack(project, selectedVideoClip.id, -1))}
                          className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12]"
                        >
                          <ArrowLeft size={12} />
                          <span>前移交换</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeProject(swapClipOrderOnTrack(project, selectedVideoClip.id, 1))}
                          className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12]"
                        >
                          <span>后移交换</span>
                          <ArrowRight size={12} />
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {inspectorTab === 'transform' ? (
                    <div className="space-y-3.5">
                      <div className="space-y-1.5">
                        <span className="text-zinc-300">填充模式</span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              { id: 'contain', label: '完整适应 (Contain)' },
                              { id: 'cover', label: '铺满裁剪 (Cover)' },
                            ] as const
                          ).map((fm) => (
                            <button
                              key={fm.id}
                              type="button"
                              onClick={() => updateSelectedVideoClip({ fit_mode: fm.id })}
                              className={cn(
                                'h-7 rounded-lg border text-[11px] font-medium transition',
                                selectedVideoClip.fit_mode === fm.id
                                  ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200',
                              )}
                            >
                              {fm.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">画面缩放</span>
                          <span className="font-mono text-sky-300">
                            {Math.round(selectedVideoClip.scale * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2.5}
                          step={0.05}
                          value={selectedVideoClip.scale}
                          onChange={(e) => updateSelectedVideoClip({ scale: Number(e.target.value) })}
                          className="w-full accent-sky-400"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">水平偏移 X</span>
                            <span className="font-mono text-zinc-400">{selectedVideoClip.pos_x}%</span>
                          </div>
                          <input
                            type="range"
                            min={-100}
                            max={100}
                            step={2}
                            value={selectedVideoClip.pos_x}
                            onChange={(e) => updateSelectedVideoClip({ pos_x: Number(e.target.value) })}
                            className="w-full accent-sky-400"
                          />
                        </label>
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">垂直偏移 Y</span>
                            <span className="font-mono text-zinc-400">{selectedVideoClip.pos_y}%</span>
                          </div>
                          <input
                            type="range"
                            min={-100}
                            max={100}
                            step={2}
                            value={selectedVideoClip.pos_y}
                            onChange={(e) => updateSelectedVideoClip({ pos_y: Number(e.target.value) })}
                            className="w-full accent-sky-400"
                          />
                        </label>
                      </div>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">不透明度</span>
                          <span className="font-mono text-sky-300">
                            {Math.round(selectedVideoClip.opacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={selectedVideoClip.opacity}
                          onChange={(e) => updateSelectedVideoClip({ opacity: Number(e.target.value) })}
                          className="w-full accent-sky-400"
                        />
                      </label>

                      <div className="space-y-2.5 border-t border-white/[0.07] pt-2.5">
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">亮度</span>
                            <span className="font-mono text-zinc-400">
                              {Math.round(selectedVideoClip.brightness * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-0.4}
                            max={0.4}
                            step={0.02}
                            value={selectedVideoClip.brightness}
                            onChange={(e) =>
                              updateSelectedVideoClip({ brightness: Number(e.target.value) })
                            }
                            className="w-full accent-amber-400"
                          />
                        </label>

                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">对比度</span>
                            <span className="font-mono text-zinc-400">
                              {Math.round(selectedVideoClip.contrast * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={1.6}
                            step={0.05}
                            value={selectedVideoClip.contrast}
                            onChange={(e) =>
                              updateSelectedVideoClip({ contrast: Number(e.target.value) })
                            }
                            className="w-full accent-amber-400"
                          />
                        </label>

                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">饱和度</span>
                            <span className="font-mono text-zinc-400">
                              {Math.round(selectedVideoClip.saturation * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1.8}
                            step={0.05}
                            value={selectedVideoClip.saturation}
                            onChange={(e) =>
                              updateSelectedVideoClip({ saturation: Number(e.target.value) })
                            }
                            className="w-full accent-amber-400"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedVideoClip({
                              scale: 1,
                              pos_x: 0,
                              pos_y: 0,
                              opacity: 1,
                              brightness: 0,
                              contrast: 1,
                              saturation: 1,
                            })
                          }
                          className="h-7 w-full rounded-lg border border-white/10 bg-white/[0.04] text-[11px] text-zinc-300 hover:bg-white/[0.1]"
                        >
                          重置画面构图与色彩
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {inspectorTab === 'transition' ? (
                    <div className="space-y-3.5">
                      <div className="space-y-1.5">
                        <span className="text-zinc-300">片段入场转场效果</span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {CLIP_TRANSITION_PRESETS.map((tr) => (
                            <button
                              key={tr.id}
                              type="button"
                              data-clip-transition-option={tr.id}
                              onClick={() =>
                                updateSelectedVideoClip({
                                  transition_type: tr.id as ClipTransitionType,
                                })
                              }
                              className={cn(
                                'flex flex-col items-start rounded-xl border p-2 text-left transition',
                                selectedVideoClip.transition_type === tr.id
                                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                                  : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]',
                              )}
                            >
                              <span className="text-[11.5px] font-semibold">{tr.label}</span>
                              <span className="text-[10px] text-zinc-400">{tr.desc}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {selectedVideoClip.transition_type !== 'none' ? (
                        <label className="block space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-300">转场持续时长</span>
                            <span className="font-mono text-sky-300">
                              {(selectedVideoClip.transition_duration_ms / 1000).toFixed(1)}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={200}
                            max={2000}
                            step={100}
                            value={selectedVideoClip.transition_duration_ms}
                            onChange={(e) =>
                              updateSelectedVideoClip({
                                transition_duration_ms: Number(e.target.value),
                              })
                            }
                            className="w-full accent-sky-400"
                          />
                        </label>
                      ) : null}
                    </div>
                  ) : null}

                  {inspectorTab === 'audio' ? (
                    <div className="space-y-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-300">片段静音</span>
                        <button
                          type="button"
                          onClick={() => updateSelectedVideoClip({ muted: !selectedVideoClip.muted })}
                          className={cn(
                            'inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold',
                            selectedVideoClip.muted
                              ? 'border-rose-400/40 bg-rose-500/20 text-rose-200'
                              : 'border-white/10 bg-white/[0.04] text-zinc-300',
                          )}
                        >
                          {selectedVideoClip.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                          <span>{selectedVideoClip.muted ? '已静音' : '正常发声'}</span>
                        </button>
                      </div>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">音量增益</span>
                          <span className="font-mono text-amber-300">
                            {Math.round(selectedVideoClip.volume * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={0.05}
                          value={selectedVideoClip.volume}
                          onChange={(e) => updateSelectedVideoClip({ volume: Number(e.target.value) })}
                          className="w-full accent-amber-400"
                        />
                      </label>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">画面/声音淡入</span>
                          <span className="font-mono text-zinc-400">
                            {(selectedVideoClip.fade_in_ms / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3000}
                          step={100}
                          value={selectedVideoClip.fade_in_ms}
                          onChange={(e) =>
                            updateSelectedVideoClip({ fade_in_ms: Number(e.target.value) })
                          }
                          className="w-full accent-sky-400"
                        />
                      </label>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">画面/声音淡出</span>
                          <span className="font-mono text-zinc-400">
                            {(selectedVideoClip.fade_out_ms / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3000}
                          step={100}
                          value={selectedVideoClip.fade_out_ms}
                          onChange={(e) =>
                            updateSelectedVideoClip({ fade_out_ms: Number(e.target.value) })
                          }
                          className="w-full accent-sky-400"
                        />
                      </label>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      onChangeProject({
                        ...project,
                        clips: project.clips.filter((c) => c.id !== selectedVideoClip.id),
                      })
                      setSelectedClipId(null)
                    }}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl bg-rose-500/15 font-semibold text-rose-300 hover:bg-rose-500/25"
                  >
                    <Trash2 size={13} />
                    <span>移除此片段 (Delete)</span>
                  </button>
                </>
              ) : selectedAudioClip ? (
                <div className="space-y-3.5">
                  <div className="rounded-xl border border-rose-400/20 bg-rose-500/10 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="truncate font-semibold text-rose-100">{selectedAudioClip.title}</div>
                      {mediaLookup[selectedAudioClip.asset_id]?.previewSrc ? (
                        <button
                          type="button"
                          data-clip-inspector-audio-play
                          onClick={() =>
                            toggleLibraryAudioAudition(
                              selectedAudioClip.asset_id,
                              mediaLookup[selectedAudioClip.asset_id]?.previewSrc || '',
                            )
                          }
                          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-rose-500/25 px-2 text-[11px] font-semibold text-rose-100 ring-1 ring-rose-400/35 hover:bg-rose-500/40"
                        >
                          {auditioningAssetId === selectedAudioClip.asset_id ? (
                            <>
                              <Pause size={10} fill="currentColor" />
                              <span>暂停</span>
                            </>
                          ) : (
                            <>
                              <Play size={10} fill="currentColor" />
                              <span>试听</span>
                            </>
                          )}
                        </button>
                      ) : null}
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-rose-200/80">
                      <span>
                        {fmtTimecodeMs(selectedAudioClip.start_ms)} →{' '}
                        {fmtTimecodeMs(clipEndMs(selectedAudioClip))}
                      </span>
                      <span>{(clipEffectiveDurationMs(selectedAudioClip) / 1000).toFixed(1)}s</span>
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-300">音轨起点 (秒)</span>
                      <span className="font-mono text-rose-300">
                        {(selectedAudioClip.start_ms / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      step={0.1}
                      value={Number((selectedAudioClip.start_ms / 1000).toFixed(1))}
                      onChange={(e) =>
                        updateSelectedAudioClip({
                          start_ms: Math.max(0, Math.round(Number(e.target.value || 0) * 1000)),
                        })
                      }
                      className="h-8 w-full rounded-lg border border-white/12 bg-black/40 px-2.5 font-mono text-xs text-white focus:outline-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-300">音量增益</span>
                      <span className="font-mono text-rose-300">
                        {Math.round(selectedAudioClip.volume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.05}
                      value={selectedAudioClip.volume}
                      onChange={(e) => updateSelectedAudioClip({ volume: Number(e.target.value) })}
                      className="w-full accent-rose-400"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-300">音频淡入</span>
                      <span className="font-mono text-zinc-400">
                        {(selectedAudioClip.fade_in_ms / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3000}
                      step={100}
                      value={selectedAudioClip.fade_in_ms}
                      onChange={(e) => updateSelectedAudioClip({ fade_in_ms: Number(e.target.value) })}
                      className="w-full accent-rose-400"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between">
                      <span className="text-zinc-300">音频淡出</span>
                      <span className="font-mono text-zinc-400">
                        {(selectedAudioClip.fade_out_ms / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={3000}
                      step={100}
                      value={selectedAudioClip.fade_out_ms}
                      onChange={(e) => updateSelectedAudioClip({ fade_out_ms: Number(e.target.value) })}
                      className="w-full accent-rose-400"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onChangeProject(swapClipOrderOnTrack(project, selectedAudioClip.id, -1))}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12]"
                    >
                      <ArrowLeft size={12} />
                      <span>前移交换</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeProject(swapClipOrderOnTrack(project, selectedAudioClip.id, 1))}
                      className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.12]"
                    >
                      <span>后移交换</span>
                      <ArrowRight size={12} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onChangeProject({
                        ...project,
                        audio_clips: project.audio_clips.filter((c) => c.id !== selectedAudioClip.id),
                      })
                      setSelectedClipId(null)
                    }}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl bg-rose-500/15 font-semibold text-rose-300 hover:bg-rose-500/25"
                  >
                    <Trash2 size={13} />
                    <span>移除此音频片段</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 text-zinc-400">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-zinc-300">
                    <div className="font-semibold text-white">操作指南与快捷键</div>
                    <ul className="mt-2 space-y-1.5 text-[11.5px] leading-relaxed text-zinc-400">
                      <li>• 拖拽左侧素材卡片可直接放置到下方任意视频轨 / 音频轨</li>
                      <li>• 拖拽片段左右白色手柄可拉伸或缩短持续时间</li>
                      <li>• 按住 <kbd className="rounded bg-white/10 px-1 text-zinc-200">Alt</kbd> 拖到同轨另一片段上松开可直接交换顺序</li>
                      <li>• <kbd className="rounded bg-white/10 px-1 text-zinc-200">Space</kbd> 播放/暂停 · <kbd className="rounded bg-white/10 px-1 text-zinc-200">S</kbd> 分割一分为二 · <kbd className="rounded bg-white/10 px-1 text-zinc-200">[</kbd> / <kbd className="rounded bg-white/10 px-1 text-zinc-200">]</kbd> 切除左右半段</li>
                    </ul>
                  </div>
                  <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-3 text-[11.5px] text-emerald-100">
                    <div className="font-semibold">
                      {ffmpegProbed.available
                        ? '⚡ 已检测到可用 FFmpeg 引擎'
                        : '🖥 浏览器本地合成引擎已就绪'}
                    </div>
                    <p className="mt-1 text-emerald-200/80">
                      {ffmpegProbed.available
                        ? '导出时将优先通过单并发流式 FFmpeg 极速合成标准 H.264 + AAC MP4（极低内存占用），也可随时在顶部切换为浏览器本地零服务器损耗模式。'
                        : '当前环境未安装 FFmpeg，已自动切换浏览器本地 Canvas + WebAudio 多轨合成，零服务器算力消耗。'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* ================= BOTTOM MULTI-TRACK TIMELINE DOCK (`shrink-0 overflow-hidden relative z-20`) ================= */}
        <footer
          data-clip-timeline-dock
          style={{ height: timelineHeightPx }}
          className="relative z-20 flex shrink-0 flex-col overflow-hidden border-t border-white/12 bg-[#11141d]"
        >
          {/* Top Resize Splitter Handle */}
          <div
            onPointerDown={(e) => {
              const startY = e.clientY
              const startH = timelineHeightPx
              const onMove = (ev: PointerEvent) => {
                const nextH = Math.max(230, Math.min(460, startH + (startY - ev.clientY)))
                setTimelineHeightPx(nextH)
              }
              const onUp = () => {
                window.removeEventListener('pointermove', onMove)
                window.removeEventListener('pointerup', onUp)
              }
              window.addEventListener('pointermove', onMove)
              window.addEventListener('pointerup', onUp)
            }}
            className="h-1.5 w-full shrink-0 cursor-ns-resize bg-white/[0.03] transition hover:bg-sky-400/40"
            title="上下拖拽调整时间轴高度"
          />

          {/* Timeline Action Toolbar */}
          <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#151925] px-4 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-clip-add-video-track
                disabled={project.video_tracks.length >= MAX_VIDEO_TRACKS}
                onClick={() => {
                  const res = addTimelineTrack(project, 'video')
                  if (res.addedTrackId) {
                    onChangeProject(res.next)
                    setActiveTrackId(res.addedTrackId)
                  }
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/12 px-2.5 text-[11.5px] font-semibold text-sky-200 hover:bg-sky-500/22 disabled:opacity-40"
              >
                <Plus size={12} />
                <span>视频轨 ({project.video_tracks.length}/{MAX_VIDEO_TRACKS})</span>
              </button>

              <button
                type="button"
                data-clip-add-audio-track
                disabled={project.audio_tracks.length >= MAX_AUDIO_TRACKS}
                onClick={() => {
                  const res = addTimelineTrack(project, 'audio')
                  if (res.addedTrackId) {
                    onChangeProject(res.next)
                    setActiveTrackId(res.addedTrackId)
                  }
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/12 px-2.5 text-[11.5px] font-semibold text-rose-200 hover:bg-rose-500/22 disabled:opacity-40"
              >
                <Plus size={12} />
                <span>音频轨 ({project.audio_tracks.length}/{MAX_AUDIO_TRACKS})</span>
              </button>

              <span className="mx-1 h-4 w-px bg-white/10" />

              <button
                type="button"
                data-clip-split-btn
                onClick={handleSplitClick}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/12 px-2.5 text-[11.5px] font-semibold text-amber-200 hover:bg-amber-500/22"
                title="在当前播放头处将片段一分为二 (快捷键 S)"
              >
                <Scissors size={12} />
                <span>分割一分为二 (S)</span>
              </button>

              <button
                type="button"
                data-clip-trim-discard-left
                onClick={() => handleDiscardSideClick('left')}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] text-zinc-200 hover:bg-white/[0.1]"
                title="切除当前片段在播放头左侧的部分 (快捷键 [)"
              >
                <span>切除左半段</span>
              </button>

              <button
                type="button"
                data-clip-trim-discard-right
                onClick={() => handleDiscardSideClick('right')}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] text-zinc-200 hover:bg-white/[0.1]"
                title="切除当前片段在播放头右侧的部分 (快捷键 ])"
              >
                <span>切除右半段</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onChangeProject(compactTrackClipsSequentially(project))
                  onNotify?.('info', '已将各视频轨片段按顺序磁吸紧凑对齐')
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] text-zinc-200 hover:bg-white/[0.1]"
                title="消除轨内空隙紧凑对齐"
              >
                <Magnet size={12} className="text-sky-300" />
                <span>磁吸紧凑对齐</span>
              </button>
            </div>

            {/* Live Floating Drag / Drop Timecode HUD + Timeline Zoom */}
            <div className="flex items-center gap-3">
              {pointerDrag ? (
                <div
                  data-clip-live-time-hud
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-amber-400/20 px-3 py-0.5 font-mono text-[11px] font-bold text-amber-100 shadow-lg"
                >
                  <span>{pointerDrag.liveTrackName}</span>
                  <span>·</span>
                  <span>
                    {fmtTimecodeMs(pointerDrag.liveStartMs)} → {fmtTimecodeMs(pointerDrag.liveEndMs)}
                  </span>
                  <span className="text-amber-300">
                    (时长 {((pointerDrag.liveEndMs - pointerDrag.liveStartMs) / 1000).toFixed(1)}s)
                  </span>
                  {pointerDrag.swapTargetClipId ? (
                    <span className="rounded bg-amber-300 px-1 text-[10px] text-zinc-950">松开交换顺序</span>
                  ) : null}
                </div>
              ) : dropGhost ? (
                <div
                  data-clip-drop-time-hud
                  className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/50 bg-sky-500/20 px-3 py-0.5 font-mono text-[11px] font-bold text-sky-100"
                >
                  <span>放置至 {dropGhost.trackName}</span>
                  <span>·</span>
                  <span>
                    {fmtTimecodeMs(dropGhost.startMs)} →{' '}
                    {fmtTimecodeMs(dropGhost.startMs + dropGhost.durationMs)}
                  </span>
                </div>
              ) : null}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPxPerSec((z) => Math.max(18, z - 10))}
                  className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                  title="缩小时间轴刻度"
                >
                  <ZoomOut size={13} />
                </button>
                <input
                  type="range"
                  min={18}
                  max={130}
                  step={4}
                  value={pxPerSec}
                  onChange={(e) => setPxPerSec(Number(e.target.value))}
                  className="h-1 w-20 accent-sky-400"
                />
                <button
                  type="button"
                  onClick={() => setPxPerSec((z) => Math.min(130, z + 10))}
                  className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                  title="放大时间轴刻度"
                >
                  <ZoomIn size={13} />
                </button>
              </div>
            </div>
          </div>

          {/* Multi-Track Scrollable Workspace */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Sticky Track Headers Column */}
            <div className="flex w-44 shrink-0 flex-col overflow-y-auto border-r border-white/10 bg-[#131722]">
              <div className="flex h-7 shrink-0 items-center border-b border-white/10 px-3 font-mono text-[10.5px] text-zinc-400">
                轨道列表 (上层覆盖下层)
              </div>

              {/* Render Video Tracks top-down (V_N down to V1 so upper overlay tracks appear on top visually!) */}
              {[...project.video_tracks].reverse().map((track) => {
                const isActive = activeTrackId === track.id
                return (
                  <div
                    key={track.id}
                    onClick={() => setActiveTrackId(track.id)}
                    className={cn(
                      'flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] px-2.5 text-xs transition',
                      isActive ? 'bg-sky-500/12 text-sky-100' : 'text-zinc-300 hover:bg-white/[0.03]',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Layers size={12} className="shrink-0 text-sky-300" />
                      <span className="truncate text-[11.5px] font-semibold">{track.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onChangeProject({
                            ...project,
                            video_tracks: project.video_tracks.map((t) =>
                              t.id === track.id ? { ...t, hidden: !t.hidden } : t,
                            ),
                          })
                        }}
                        className={cn(
                          'rounded p-1 hover:bg-white/10',
                          track.hidden ? 'text-amber-400' : 'text-zinc-400',
                        )}
                        title={track.hidden ? '显示该视频轨' : '隐藏该视频轨'}
                      >
                        {track.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onChangeProject({
                            ...project,
                            video_tracks: project.video_tracks.map((t) =>
                              t.id === track.id ? { ...t, muted: !t.muted } : t,
                            ),
                          })
                        }}
                        className={cn(
                          'rounded p-1 hover:bg-white/10',
                          track.muted ? 'text-rose-400' : 'text-zinc-400',
                        )}
                        title={track.muted ? '取消静音' : '轨道静音'}
                      >
                        {track.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onChangeProject({
                            ...project,
                            video_tracks: project.video_tracks.map((t) =>
                              t.id === track.id ? { ...t, locked: !t.locked } : t,
                            ),
                          })
                        }}
                        className={cn(
                          'rounded p-1 hover:bg-white/10',
                          track.locked ? 'text-amber-300' : 'text-zinc-500',
                        )}
                        title={track.locked ? '解锁轨道' : '锁定轨道'}
                      >
                        {track.locked ? <Lock size={11} /> : <Unlock size={11} />}
                      </button>
                      {project.video_tracks.length > 1 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onChangeProject(removeTimelineTrack(project, track.id))
                          }}
                          className="rounded p-1 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-300"
                          title="删除此视频轨"
                        >
                          <Trash2 size={11} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                )
              })}

              {/* Render Audio Tracks A1..A5 */}
              {project.audio_tracks.map((track) => {
                const isActive = activeTrackId === track.id
                return (
                  <div
                    key={track.id}
                    onClick={() => setActiveTrackId(track.id)}
                    className={cn(
                      'flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] px-2.5 text-xs transition',
                      isActive ? 'bg-rose-500/12 text-rose-100' : 'text-zinc-300 hover:bg-white/[0.03]',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Music2 size={12} className="shrink-0 text-rose-300" />
                      <span className="truncate text-[11.5px] font-semibold">{track.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onChangeProject({
                            ...project,
                            audio_tracks: project.audio_tracks.map((t) =>
                              t.id === track.id ? { ...t, solo: !t.solo } : t,
                            ),
                          })
                        }}
                        className={cn(
                          'rounded px-1 py-0.5 font-mono text-[10px] font-bold',
                          track.solo
                            ? 'bg-amber-400 text-zinc-950'
                            : 'text-zinc-400 hover:bg-white/10',
                        )}
                        title="独奏监听 (Solo)"
                      >
                        S
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onChangeProject({
                            ...project,
                            audio_tracks: project.audio_tracks.map((t) =>
                              t.id === track.id ? { ...t, muted: !t.muted } : t,
                            ),
                          })
                        }}
                        className={cn(
                          'rounded p-1 hover:bg-white/10',
                          track.muted ? 'text-rose-400' : 'text-zinc-400',
                        )}
                        title={track.muted ? '取消静音' : '轨道静音'}
                      >
                        {track.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onChangeProject({
                            ...project,
                            audio_tracks: project.audio_tracks.map((t) =>
                              t.id === track.id ? { ...t, locked: !t.locked } : t,
                            ),
                          })
                        }}
                        className={cn(
                          'rounded p-1 hover:bg-white/10',
                          track.locked ? 'text-amber-300' : 'text-zinc-500',
                        )}
                        title={track.locked ? '解锁轨道' : '锁定轨道'}
                      >
                        {track.locked ? <Lock size={11} /> : <Unlock size={11} />}
                      </button>
                      {project.audio_tracks.length > 1 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onChangeProject(removeTimelineTrack(project, track.id))
                          }}
                          className="rounded p-1 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-300"
                          title="删除此音频轨"
                        >
                          <Trash2 size={11} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Scrollable Timeline Ruler + Track Lanes */}
            <div
              ref={timelineScrollRef}
              className="relative min-h-0 flex-1 overflow-auto bg-[#0c0e15]"
            >
              <div
                style={{ width: timelineContentWidthPx }}
                className="relative min-h-full"
              >
                {/* Timecode Ruler (`h-7`) */}
                <div
                  data-clip-timeline-ruler
                  onPointerDown={(e) => {
                    scrubTimelineClientX(e.clientX)
                    const onMove = (ev: PointerEvent) => scrubTimelineClientX(ev.clientX)
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove)
                      window.removeEventListener('pointerup', onUp)
                    }
                    window.addEventListener('pointermove', onMove)
                    window.addEventListener('pointerup', onUp)
                  }}
                  className="sticky top-0 z-20 flex h-7 cursor-pointer items-end border-b border-white/12 bg-[#141824]"
                >
                  {Array.from({ length: rulerSpanSec + 1 }).map((_, sec) => {
                    const showLabel = pxPerSec >= 34 || sec % 2 === 0
                    return (
                      <div
                        key={sec}
                        style={{ left: sec * pxPerSec }}
                        className="pointer-events-none absolute bottom-0 flex flex-col items-start"
                      >
                        {showLabel ? (
                          <span className="mb-0.5 pl-1 font-mono text-[10px] text-zinc-400">
                            {fmtTimecodeMs(sec * 1000, false)}
                          </span>
                        ) : null}
                        <span className="h-2 w-px bg-white/25" />
                      </div>
                    )
                  })}
                </div>

                {/* Video Track Lanes (top-down matching headers) */}
                {[...project.video_tracks].reverse().map((track) => {
                  const trackClips = project.clips.filter((c) => c.track_id === track.id)
                  return (
                    <div
                      key={track.id}
                      ref={(el) => {
                        if (el) trackRowRefs.current.set(track.id, el)
                        else trackRowRefs.current.delete(track.id)
                      }}
                      data-clip-track-lane={track.id}
                      onClick={(e) => {
                        if (e.target === e.currentTarget) {
                          setActiveTrackId(track.id)
                          scrubTimelineClientX(e.clientX)
                        }
                      }}
                      onDragOver={(e) => {
                        if (track.locked) return
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'copy'
                        const scroller = timelineScrollRef.current
                        if (!scroller) return
                        const rect = scroller.getBoundingClientRect()
                        const relX = Math.max(0, e.clientX - rect.left + scroller.scrollLeft)
                        const dropMs = Math.round((relX / pxPerSec) * 1000)
                        const dragged = activeDraggedLibraryMediaRef
                        const dur =
                          dragged?.mediaType === 'image'
                            ? 4000
                            : dragged?.durationMs || 5000
                        setDropGhost({
                          trackId: track.id,
                          trackName: track.name,
                          startMs: dropMs,
                          durationMs: dur,
                          title: dragged?.title || '新片段',
                        })
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget === e.target) setDropGhost(null)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDropGhost(null)
                        if (track.locked) return
                        let item = activeDraggedLibraryMediaRef
                        if (!item) {
                          try {
                            const raw = e.dataTransfer.getData('application/x-mikiko-clip-media')
                            if (raw) item = JSON.parse(raw) as ClipEditorHydratedMedia
                          } catch {
                            item = null
                          }
                        }
                        if (!item) return
                        if (item.mediaType === 'audio') {
                          onNotify?.('info', '音频素材已自动置入下方音频轨道')
                        }
                        const scroller = timelineScrollRef.current
                        const rect = scroller?.getBoundingClientRect()
                        const relX = rect
                          ? Math.max(0, e.clientX - rect.left + (scroller?.scrollLeft ?? 0))
                          : 0
                        const dropMs = Math.round((relX / pxPerSec) * 1000)
                        const res = createClipFromMediaOnTrack(project, item, track.id, dropMs)
                        onChangeProject(res.next, item.nodeId ? [item.nodeId] : undefined)
                        setSelectedClipId(res.createdClipId)
                        setActiveTrackId(track.id)
                        setPlayheadMs(res.placedStartMs)
                      }}
                      className={cn(
                        'relative h-14 border-b border-white/[0.06] transition',
                        activeTrackId === track.id ? 'bg-sky-500/[0.04]' : 'bg-transparent',
                        track.hidden && 'opacity-45',
                      )}
                    >
                      {trackClips.length === 0 && !dropGhost ? (
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[11px] text-zinc-600">
                          将左侧视频或图片拖放到此轨道任意时间位置…
                        </span>
                      ) : null}

                      {dropGhost && dropGhost.trackId === track.id ? (
                        <div
                          style={{
                            left: (dropGhost.startMs / 1000) * pxPerSec,
                            width: Math.max(36, (dropGhost.durationMs / 1000) * pxPerSec),
                          }}
                          className="pointer-events-none absolute top-1.5 bottom-1.5 z-10 flex items-center rounded-lg border-2 border-dashed border-sky-300 bg-sky-400/20 px-2 text-[10.5px] font-semibold text-sky-100"
                        >
                          <span className="truncate">{dropGhost.title}</span>
                        </div>
                      ) : null}

                      {trackClips.map((clip) => {
                        const durMs = clipEffectiveDurationMs(clip)
                        const leftPx = (clip.start_ms / 1000) * pxPerSec
                        const widthPx = Math.max(32, (durMs / 1000) * pxPerSec)
                        const isSel = selectedClipId === clip.id
                        const media = mediaLookup[clip.asset_id]
                        const transLabel =
                          clip.transition_type !== 'none'
                            ? CLIP_TRANSITION_PRESETS.find((x) => x.id === clip.transition_type)?.label
                            : null

                        return (
                          <div
                            key={clip.id}
                            data-timeline-clip={clip.id}
                            style={{ left: leftPx, width: widthPx }}
                            onContextMenu={(e) =>
                              openClipContextMenuAt(e, clip.id, 'video', track.id)
                            }
                            onPointerDown={(e) => {
                              if (e.button !== 0) return
                              e.stopPropagation()
                              setClipContextMenu(null)
                              setSelectedClipId(clip.id)
                              setActiveTrackId(track.id)
                              if (track.locked) return
                              setPointerDrag({
                                mode: 'move',
                                clipId: clip.id,
                                clipKind: 'video',
                                clipTitle: clip.title,
                                originClientX: e.clientX,
                                initialProject: project,
                                liveStartMs: clip.start_ms,
                                liveEndMs: clip.start_ms + durMs,
                                liveTrackName: track.name,
                                swapTargetClipId: null,
                                hasMoved: false,
                              })
                            }}
                            className={cn(
                              'group/clip absolute top-1.5 bottom-1.5 flex cursor-grab items-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-left transition-shadow active:cursor-grabbing',
                              clip.media_type === 'image'
                                ? isSel
                                  ? 'bg-amber-500/35 ring-2 ring-amber-300 shadow-lg'
                                  : 'bg-amber-500/20 ring-1 ring-amber-400/35 hover:bg-amber-500/28'
                                : isSel
                                  ? 'bg-sky-500/35 ring-2 ring-sky-300 shadow-lg'
                                  : 'bg-sky-500/20 ring-1 ring-sky-400/35 hover:bg-sky-500/28',
                            )}
                          >
                            {/* Left Trim Handle */}
                            <div
                              data-clip-trim-left={clip.id}
                              onPointerDown={(e) => {
                                if (e.button !== 0) return
                                e.stopPropagation()
                                setClipContextMenu(null)
                                setSelectedClipId(clip.id)
                                if (track.locked) return
                                setPointerDrag({
                                  mode: 'trim_left',
                                  clipId: clip.id,
                                  clipKind: 'video',
                                  clipTitle: clip.title,
                                  originClientX: e.clientX,
                                  initialProject: project,
                                  liveStartMs: clip.start_ms,
                                  liveEndMs: clip.start_ms + durMs,
                                  liveTrackName: track.name,
                                  swapTargetClipId: null,
                                })
                              }}
                              className="absolute inset-y-0 left-0 z-10 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/15 opacity-75 transition hover:bg-white/40 group-hover/clip:opacity-100"
                              title="拖拽调整片段起点 / 入点"
                            >
                              <span className="h-4 w-0.5 rounded bg-white/90" />
                            </div>

                            {media?.thumbSrc || media?.previewSrc ? (
                              <ClipMediaThumbnail
                                mediaType={clip.media_type}
                                thumbSrc={media?.thumbSrc}
                                previewSrc={media?.previewSrc}
                                title={clip.title}
                                iconSize={13}
                                className="h-7 w-10 shrink-0 rounded"
                              />
                            ) : null}

                            <div className="min-w-0 flex-1 pr-1">
                              <div className="flex items-center gap-1 truncate text-[11px] font-bold text-white">
                                {transLabel ? (
                                  <span className="shrink-0 rounded bg-purple-400/30 px-1 text-[9.5px] text-purple-100">
                                    ✦ {transLabel}
                                  </span>
                                ) : null}
                                <span className="truncate">{clip.title}</span>
                              </div>
                              <div className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-200/85">
                                <span>{(durMs / 1000).toFixed(1)}s</span>
                                {clip.speed !== 1 ? <span>· {clip.speed}x</span> : null}
                                {clip.muted ? <VolumeX size={10} className="text-rose-300" /> : null}
                              </div>
                            </div>

                            {/* Right Stretch / Trim Handle */}
                            <div
                              data-clip-trim-right={clip.id}
                              onPointerDown={(e) => {
                                if (e.button !== 0) return
                                e.stopPropagation()
                                setClipContextMenu(null)
                                setSelectedClipId(clip.id)
                                if (track.locked) return
                                setPointerDrag({
                                  mode: 'trim_right',
                                  clipId: clip.id,
                                  clipKind: 'video',
                                  clipTitle: clip.title,
                                  originClientX: e.clientX,
                                  initialProject: project,
                                  liveStartMs: clip.start_ms,
                                  liveEndMs: clip.start_ms + durMs,
                                  liveTrackName: track.name,
                                  swapTargetClipId: null,
                                })
                              }}
                              className="absolute inset-y-0 right-0 z-10 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/15 opacity-75 transition hover:bg-white/40 group-hover/clip:opacity-100"
                              title="拖拽拉伸或缩短持续时间"
                            >
                              <span className="h-4 w-0.5 rounded bg-white/90" />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}

                {/* Audio Track Lanes A1..A5 */}
                {project.audio_tracks.map((track) => {
                  const trackAudios = project.audio_clips.filter((c) => c.track_id === track.id)
                  return (
                    <div
                      key={track.id}
                      ref={(el) => {
                        if (el) trackRowRefs.current.set(track.id, el)
                        else trackRowRefs.current.delete(track.id)
                      }}
                      data-clip-track-lane={track.id}
                      onClick={(e) => {
                        if (e.target === e.currentTarget) {
                          setActiveTrackId(track.id)
                          scrubTimelineClientX(e.clientX)
                        }
                      }}
                      onDragOver={(e) => {
                        if (track.locked) return
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'copy'
                        const scroller = timelineScrollRef.current
                        if (!scroller) return
                        const rect = scroller.getBoundingClientRect()
                        const relX = Math.max(0, e.clientX - rect.left + scroller.scrollLeft)
                        const dropMs = Math.round((relX / pxPerSec) * 1000)
                        const dragged = activeDraggedLibraryMediaRef
                        setDropGhost({
                          trackId: track.id,
                          trackName: track.name,
                          startMs: dropMs,
                          durationMs: dragged?.durationMs || 12_000,
                          title: dragged?.title || '新音频',
                        })
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget === e.target) setDropGhost(null)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        setDropGhost(null)
                        if (track.locked) return
                        let item = activeDraggedLibraryMediaRef
                        if (!item) {
                          try {
                            const raw = e.dataTransfer.getData('application/x-mikiko-clip-media')
                            if (raw) item = JSON.parse(raw) as ClipEditorHydratedMedia
                          } catch {
                            item = null
                          }
                        }
                        if (!item || item.mediaType === 'image') return
                        const scroller = timelineScrollRef.current
                        const rect = scroller?.getBoundingClientRect()
                        const relX = rect
                          ? Math.max(0, e.clientX - rect.left + (scroller?.scrollLeft ?? 0))
                          : 0
                        const dropMs = Math.round((relX / pxPerSec) * 1000)
                        const res = createClipFromMediaOnTrack(project, item, track.id, dropMs)
                        onChangeProject(res.next, item.nodeId ? [item.nodeId] : undefined)
                        setSelectedClipId(res.createdClipId)
                        setActiveTrackId(track.id)
                      }}
                      className={cn(
                        'relative h-12 border-b border-white/[0.06] transition',
                        activeTrackId === track.id ? 'bg-rose-500/[0.04]' : 'bg-transparent',
                      )}
                    >
                      {trackAudios.length === 0 && !dropGhost ? (
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[11px] text-zinc-600">
                          将音频或配乐拖入此音轨混音…
                        </span>
                      ) : null}

                      {dropGhost && dropGhost.trackId === track.id ? (
                        <div
                          style={{
                            left: (dropGhost.startMs / 1000) * pxPerSec,
                            width: Math.max(36, (dropGhost.durationMs / 1000) * pxPerSec),
                          }}
                          className="pointer-events-none absolute top-1.5 bottom-1.5 z-10 flex items-center rounded-lg border-2 border-dashed border-rose-300 bg-rose-400/20 px-2 text-[10.5px] font-semibold text-rose-100"
                        >
                          <span className="truncate">{dropGhost.title}</span>
                        </div>
                      ) : null}

                      {trackAudios.map((ac) => {
                        const durMs = clipEffectiveDurationMs(ac)
                        const leftPx = (ac.start_ms / 1000) * pxPerSec
                        const widthPx = Math.max(36, (durMs / 1000) * pxPerSec)
                        const isSel = selectedClipId === ac.id

                        return (
                          <div
                            key={ac.id}
                            data-timeline-clip={ac.id}
                            style={{ left: leftPx, width: widthPx }}
                            onContextMenu={(e) =>
                              openClipContextMenuAt(e, ac.id, 'audio', track.id)
                            }
                            onPointerDown={(e) => {
                              if (e.button !== 0) return
                              e.stopPropagation()
                              setClipContextMenu(null)
                              setSelectedClipId(ac.id)
                              setActiveTrackId(track.id)
                              if (track.locked) return
                              setPointerDrag({
                                mode: 'move',
                                clipId: ac.id,
                                clipKind: 'audio',
                                clipTitle: ac.title,
                                originClientX: e.clientX,
                                initialProject: project,
                                liveStartMs: ac.start_ms,
                                liveEndMs: ac.start_ms + durMs,
                                liveTrackName: track.name,
                                swapTargetClipId: null,
                                hasMoved: false,
                              })
                            }}
                            className={cn(
                              'group/clip absolute top-1.5 bottom-1.5 flex cursor-grab items-center gap-1.5 overflow-hidden rounded-lg px-2.5 text-xs transition-shadow active:cursor-grabbing',
                              isSel
                                ? 'bg-rose-500/35 ring-2 ring-rose-300 shadow-lg'
                                : 'bg-rose-500/20 ring-1 ring-rose-400/35 hover:bg-rose-500/28',
                            )}
                          >
                            <div
                              data-clip-trim-left={ac.id}
                              onPointerDown={(e) => {
                                if (e.button !== 0) return
                                e.stopPropagation()
                                setClipContextMenu(null)
                                setSelectedClipId(ac.id)
                                if (track.locked) return
                                setPointerDrag({
                                  mode: 'trim_left',
                                  clipId: ac.id,
                                  clipKind: 'audio',
                                  clipTitle: ac.title,
                                  originClientX: e.clientX,
                                  initialProject: project,
                                  liveStartMs: ac.start_ms,
                                  liveEndMs: ac.start_ms + durMs,
                                  liveTrackName: track.name,
                                  swapTargetClipId: null,
                                })
                              }}
                              className="absolute inset-y-0 left-0 z-10 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/15 hover:bg-white/40"
                            >
                              <span className="h-3.5 w-0.5 rounded bg-white/90" />
                            </div>

                            <Music2 size={12} className="shrink-0 text-rose-200" />
                            <span className="truncate text-[11px] font-semibold text-rose-50">
                              {ac.title}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-rose-200/80">
                              {(durMs / 1000).toFixed(1)}s
                            </span>
                            {ac.muted ? <VolumeX size={10} className="shrink-0 text-rose-300" /> : null}

                            <div
                              data-clip-trim-right={ac.id}
                              onPointerDown={(e) => {
                                if (e.button !== 0) return
                                e.stopPropagation()
                                setClipContextMenu(null)
                                setSelectedClipId(ac.id)
                                if (track.locked) return
                                setPointerDrag({
                                  mode: 'trim_right',
                                  clipId: ac.id,
                                  clipKind: 'audio',
                                  clipTitle: ac.title,
                                  originClientX: e.clientX,
                                  initialProject: project,
                                  liveStartMs: ac.start_ms,
                                  liveEndMs: ac.start_ms + durMs,
                                  liveTrackName: track.name,
                                  swapTargetClipId: null,
                                })
                              }}
                              className="absolute inset-y-0 right-0 z-10 flex w-2.5 cursor-ew-resize items-center justify-center bg-white/15 hover:bg-white/40"
                            >
                              <span className="h-3.5 w-0.5 rounded bg-white/90" />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                })}

                {/* Global Interactive Playhead Cursor Line + Draggable Head */}
                <div
                  style={{ left: (playheadMs / 1000) * pxPerSec }}
                  className="pointer-events-none absolute inset-y-0 z-30 w-0.5 bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]"
                >
                  <div
                    data-clip-playhead-handle
                    title="左右拖拽播放头光标调整当前播放位置"
                    onPointerDown={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      scrubTimelineClientX(e.clientX)
                      const onMove = (ev: PointerEvent) => scrubTimelineClientX(ev.clientX)
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove)
                        window.removeEventListener('pointerup', onUp)
                      }
                      window.addEventListener('pointermove', onMove)
                      window.addEventListener('pointerup', onUp)
                    }}
                    className="pointer-events-auto absolute top-0 -left-[9px] flex h-7 w-5 cursor-ew-resize items-start justify-center pt-0.5"
                  >
                    <div className="h-3.5 w-3.5 rotate-45 rounded-xs bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.95)] ring-1 ring-zinc-950/60" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </footer>

        {/* ================= TIMELINE CLIP RIGHT-CLICK CONTEXT MENU ================= */}
        {clipContextMenu && contextMenuClip ? (
          <div
            data-clip-context-menu
            style={{ left: clipContextMenu.x, top: clipContextMenu.y }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[160] w-64 rounded-2xl border border-white/15 bg-[#141824]/98 p-2 text-xs text-zinc-100 shadow-[0_20px_60px_rgba(0,0,0,0.85)] backdrop-blur-xl"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-2 pb-1.5">
              <span className="truncate font-semibold text-white">{contextMenuClip.title}</span>
              <span className="shrink-0 font-mono text-[10.5px] text-sky-300">
                {(clipEffectiveDurationMs(contextMenuClip) / 1000).toFixed(1)}s
              </span>
            </div>

            {/* Quick Duration / Extend Section */}
            <div className="mt-1.5 space-y-1.5 border-b border-white/[0.08] px-1.5 pb-2">
              <div className="text-[10.5px] font-medium text-zinc-400">快捷时长 / 延长到指定秒数</div>
              <div className="grid grid-cols-5 gap-1">
                {[2, 3, 5, 8, 10].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    data-clip-ctx-set-duration={sec}
                    onClick={() => {
                      const next = setTimelineClipDurationMs(project, contextMenuClip.id, sec * 1000)
                      onChangeProject(next)
                      setClipContextMenu(null)
                      onNotify?.('success', `已将片段时长调整为 ${sec} 秒`)
                    }}
                    className="h-6 rounded-md border border-white/10 bg-white/[0.05] font-mono text-[10.5px] font-semibold text-zinc-200 transition hover:border-sky-400/50 hover:bg-sky-500/20 hover:text-sky-100"
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[1, 2, 5].map((addSec) => (
                  <button
                    key={addSec}
                    type="button"
                    data-clip-ctx-extend={addSec}
                    onClick={() => {
                      const targetMs = clipEffectiveDurationMs(contextMenuClip) + addSec * 1000
                      const next = setTimelineClipDurationMs(project, contextMenuClip.id, targetMs)
                      onChangeProject(next)
                      setClipContextMenu(null)
                      onNotify?.('success', `已延长片段 +${addSec} 秒`)
                    }}
                    className="h-6 rounded-md border border-sky-400/25 bg-sky-500/12 font-mono text-[10.5px] font-semibold text-sky-200 transition hover:bg-sky-500/25"
                  >
                    +{addSec}s
                  </button>
                ))}
                <button
                  type="button"
                  data-clip-ctx-restore-duration
                  onClick={() => {
                    onChangeProject(restoreTimelineClipNaturalDuration(project, contextMenuClip.id))
                    setClipContextMenu(null)
                    onNotify?.('info', '已恢复片段默认时长与原速')
                  }}
                  className="h-6 rounded-md border border-white/10 bg-white/[0.05] text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.12]"
                >
                  原长
                </button>
              </div>
            </div>

            {/* Playhead, Split & Trim Actions */}
            <div className="mt-1 space-y-0.5 border-b border-white/[0.08] pb-1">
              <button
                type="button"
                data-clip-ctx-jump-start
                onClick={() => {
                  setIsPlaying(false)
                  setPlayheadMs(contextMenuClip.start_ms)
                  setClipContextMenu(null)
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-zinc-200 hover:bg-white/[0.08]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <RotateCcw size={12} className="text-cyan-300" />
                  <span>光标跳至此片段开头</span>
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  {fmtTimecodeMs(contextMenuClip.start_ms, false)}
                </span>
              </button>

              <button
                type="button"
                data-clip-ctx-split
                onClick={() => {
                  const res = splitTimelineClipAtPlayhead(project, playheadMs, contextMenuClip.id)
                  setClipContextMenu(null)
                  if (!res.rightClipId) {
                    onNotify?.('warn', '请先将播放头停在此片段中间位置再分割')
                    return
                  }
                  onChangeProject(res.next)
                  setSelectedClipId(res.rightClipId)
                  onNotify?.('success', '已在播放头处将片段一分为二')
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-zinc-200 hover:bg-white/[0.08]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Scissors size={12} className="text-amber-300" />
                  <span>在播放头处分割一分为二</span>
                </span>
                <kbd className="rounded bg-white/10 px-1 font-mono text-[10px] text-zinc-400">S</kbd>
              </button>

              <div className="grid grid-cols-2 gap-1 px-1 pt-0.5">
                <button
                  type="button"
                  data-clip-ctx-discard-left
                  onClick={() => {
                    const next = trimClipDiscardSideAtPlayhead(project, playheadMs, 'left', contextMenuClip.id)
                    setClipContextMenu(null)
                    if (next === project) {
                      onNotify?.('warn', '请先将播放头停在此片段内部位置')
                      return
                    }
                    onChangeProject(next)
                    onNotify?.('info', '已切除播放头左半段')
                  }}
                  className="rounded-md bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.1]"
                >
                  切除左半段 ([)
                </button>
                <button
                  type="button"
                  data-clip-ctx-discard-right
                  onClick={() => {
                    const next = trimClipDiscardSideAtPlayhead(project, playheadMs, 'right', contextMenuClip.id)
                    setClipContextMenu(null)
                    if (next === project) {
                      onNotify?.('warn', '请先将播放头停在此片段内部位置')
                      return
                    }
                    onChangeProject(next)
                    onNotify?.('info', '已切除播放头右半段')
                  }}
                  className="rounded-md bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.1]"
                >
                  切除右半段 (])
                </button>
              </div>
            </div>

            {/* Duplicate, Order Swap, Quick Transition & Mute */}
            <div className="mt-1 space-y-0.5 border-b border-white/[0.08] pb-1">
              <button
                type="button"
                data-clip-ctx-duplicate
                onClick={() => {
                  const res = duplicateTimelineClipAfter(project, contextMenuClip.id)
                  setClipContextMenu(null)
                  if (res.duplicatedClipId) {
                    onChangeProject(res.next)
                    setSelectedClipId(res.duplicatedClipId)
                    onNotify?.('success', '已复制片段并追加在后方')
                  }
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-zinc-200 hover:bg-white/[0.08]"
              >
                <Copy size={12} className="text-sky-300" />
                <span>复制片段并追加在后方</span>
              </button>

              <div className="grid grid-cols-2 gap-1 px-1">
                <button
                  type="button"
                  data-clip-ctx-swap-prev
                  onClick={() => {
                    onChangeProject(swapClipOrderOnTrack(project, contextMenuClip.id, -1))
                    setClipContextMenu(null)
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-md bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.1]"
                >
                  <ArrowLeft size={11} />
                  <span>前移交换</span>
                </button>
                <button
                  type="button"
                  data-clip-ctx-swap-next
                  onClick={() => {
                    onChangeProject(swapClipOrderOnTrack(project, contextMenuClip.id, 1))
                    setClipContextMenu(null)
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-md bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/[0.1]"
                >
                  <span>后移交换</span>
                  <ArrowRight size={11} />
                </button>
              </div>

              {contextMenuVideoClip ? (
                <div className="grid grid-cols-4 gap-1 px-1 pt-1">
                  {(
                    [
                      { id: 'none', label: '无转场' },
                      { id: 'dissolve', label: '叠化' },
                      { id: 'fade_black', label: '黑场' },
                      { id: 'zoom', label: '缩放' },
                    ] as const
                  ).map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      data-clip-ctx-transition={tr.id}
                      onClick={() => {
                        onChangeProject({
                          ...project,
                          clips: project.clips.map((c) =>
                            c.id === contextMenuVideoClip.id
                              ? { ...c, transition_type: tr.id as ClipTransitionType }
                              : c,
                          ),
                        })
                        setClipContextMenu(null)
                      }}
                      className={cn(
                        'rounded-md py-1 text-[10.5px] font-medium transition',
                        contextMenuVideoClip.transition_type === tr.id
                          ? 'bg-purple-500/30 text-purple-100 ring-1 ring-purple-400/50'
                          : 'bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1]',
                      )}
                    >
                      {tr.label}
                    </button>
                  ))}
                </div>
              ) : null}

              <button
                type="button"
                data-clip-ctx-toggle-mute
                onClick={() => {
                  if (contextMenuVideoClip) {
                    onChangeProject({
                      ...project,
                      clips: project.clips.map((c) =>
                        c.id === contextMenuVideoClip.id ? { ...c, muted: !c.muted } : c,
                      ),
                    })
                  } else if (contextMenuAudioClip) {
                    onChangeProject({
                      ...project,
                      audio_clips: project.audio_clips.map((c) =>
                        c.id === contextMenuAudioClip.id ? { ...c, muted: !c.muted } : c,
                      ),
                    })
                  }
                  setClipContextMenu(null)
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-zinc-200 hover:bg-white/[0.08]"
              >
                {contextMenuClip.muted ? (
                  <>
                    <Volume2 size={12} className="text-emerald-300" />
                    <span>取消静音</span>
                  </>
                ) : (
                  <>
                    <VolumeX size={12} className="text-rose-300" />
                    <span>将此片段静音</span>
                  </>
                )}
              </button>
            </div>

            {/* Delete Clip */}
            <button
              type="button"
              data-clip-ctx-delete
              onClick={() => {
                onChangeProject({
                  ...project,
                  clips: project.clips.filter((c) => c.id !== contextMenuClip.id),
                  audio_clips: project.audio_clips.filter((c) => c.id !== contextMenuClip.id),
                })
                if (selectedClipId === contextMenuClip.id) setSelectedClipId(null)
                setClipContextMenu(null)
                onNotify?.('info', '已从轨道删除片段')
              }}
              className="mt-1 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left font-semibold text-rose-300 hover:bg-rose-500/20"
            >
              <span className="inline-flex items-center gap-1.5">
                <Trash2 size={12} />
                <span>删除此片段</span>
              </span>
              <kbd className="rounded bg-rose-500/20 px-1 font-mono text-[10px] text-rose-200">
                Backspace
              </kbd>
            </button>
          </div>
        ) : null}
      </div>
    </OverlayPortal>
  )
}
