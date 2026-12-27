import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Camera,
  Check,
  ChevronDown,
  FolderOpen,
  Image as ImageIcon,
  Languages,
  Loader2,
  Palette,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react'
import type {
  Capability,
  DirectorPreset,
  DirectorPresetCategory,
  VideoCapability,
  VideoTaskType,
} from '../../../../shared/api-types'
import { pointsText } from '../../../../shared/pointsDisplay'
import { userApi } from '../../../../shared/user-api'
import { cn } from '../../../../shared/classnames'
import { ModelIcon } from '../../ModelIcon'
import { OverlayPortal } from '../../ui/overlayPortal'
import { StudioBorderlessTextarea } from '../StudioBorderlessTextarea'
import {
  describeImageModelReferenceCapability,
  describeVideoModelReferenceCapability,
} from './storyboardAssets'

/* ============================================================================
 * Fallback Built-In Presets (Hydrated in Real Time from `/api/public/v1/director-presets`)
 * ========================================================================== */
const FALLBACK_DIRECTOR_PRESETS: DirectorPreset[] = [
  {
    id: 'cinema-real',
    category: 'style',
    name: '电影级写实',
    badge: 'ARRI 65',
    description: '宽银幕电影胶片光比与真实皮肤材质细节',
    prompt_fragment: '电影级真实摄影质感，ARRI Alexa 65 宽容度，自然戏剧化布光，细腻材质与真实景深纹理',
    sample_image_url: '/api/public/v1/director-presets/samples/style-cinema-real',
    sort_order: 10,
    enabled: true,
  },
  {
    id: 'studio-product',
    category: 'style',
    name: '高奢商业静物',
    badge: '哈苏微距',
    description: '通透折射焦散与柔光棚拍高奢质感',
    prompt_fragment: '高奢商业静物棚拍，哈苏中画幅微距光学镜头，精准高光焦散与丝滑暗部过渡',
    sample_image_url: '/api/public/v1/director-presets/samples/style-studio-product',
    sort_order: 20,
    enabled: true,
  },
  {
    id: 'obsidian-amber',
    category: 'palette',
    name: '黑曜流金',
    badge: '暗调暖金',
    description: '深邃黑曜石暗部衬托琥珀金高光',
    prompt_fragment: '黑曜石深邃暗调配暖金琥珀高光电影配色，明暗对比深沉华丽',
    sample_image_url: '/api/public/v1/director-presets/samples/palette-obsidian-amber',
    swatches: ['#0c0e14', '#26201a', '#92400e', '#f59e0b', '#fef3c7'],
    sort_order: 10,
    enabled: true,
  },
  {
    id: 'rule-thirds',
    category: 'composition',
    name: '三分法构图',
    badge: '黄金交点',
    description: '主体置于九宫格黄金交点，留白自然舒展',
    prompt_fragment: '严谨三分法黄金交点构图，主次关系均衡，画面留白富有叙事呼吸感',
    sample_image_url: '/api/public/v1/director-presets/samples/comp-rule-thirds',
    sort_order: 10,
    enabled: true,
  },
]

const QUICK_INSPIRATION_PROMPTS = [
  '切面黑曜石棱镜悬浮于暗色镜面湖泊之上，夕阳金色丁达尔光束穿透水雾折射出彩虹焦散',
  '未来主义极简白色悬浮美术馆坐落于北欧峡湾悬崖，晨雾缭绕，冷暖室内外灯光交织',
  '微距镜头下的半透明水晶兰花，花瓣内部流淌着琥珀与冰青色星云微光，极致通透锐利',
]

export type UpstreamConnectedRef = {
  edgeId: string
  sourceNodeId: string
  label: string
  thumbUrl?: string
  inputRole?: string
}

const CATEGORY_META: Array<{
  id: DirectorPresetCategory
  field: 'director_style_id' | 'director_palette_id' | 'director_comp_id'
  label: string
  title: string
}> = [
  { id: 'style', field: 'director_style_id', label: '风格', title: '风格库' },
  { id: 'palette', field: 'director_palette_id', label: '配色', title: '配色库' },
  { id: 'composition', field: 'director_comp_id', label: '构图', title: '构图库' },
]

/**
 * Sanitize image draft fields whenever switching `route_model_code` so capabilities
 * (`quality`, `base_resolution`, `output_format`, `size_mode`, `moderation`) never mismatch!
 */
export function buildModelCompatibleDraftPatch(
  nextModelCode: string,
  imgCap: Capability | null,
  currentDraft: Record<string, unknown>,
  hasUpstreamRefs: boolean,
): Record<string, unknown> {
  const target = imgCap?.model_groups.find((m) => m.code === nextModelCode)
  if (!target) {
    return { route_model_code: nextModelCode, moderation: 'auto' }
  }

  const taskType = hasUpstreamRefs ? 'image_edit' : 'text_to_image'
  const taskCap = target.capabilities_by_task_type?.[taskType]

  const allowedQualities = taskCap?.quality?.length
    ? taskCap.quality
    : target.qualities?.length
      ? target.qualities
      : ['auto']
  const currQuality = String(currentDraft.quality || 'auto')
  const nextQuality = allowedQualities.includes(currQuality) ? currQuality : allowedQualities[0] || 'auto'

  const allowedRes = taskCap?.base_resolution?.length
    ? taskCap.base_resolution
    : target.base_resolution?.length
      ? target.base_resolution
      : ['1k']
  const currRes = String(currentDraft.base_resolution || '1k').toLowerCase()
  const nextRes = allowedRes.map((r) => r.toLowerCase()).includes(currRes)
    ? currRes
    : (allowedRes[0] || '1k').toLowerCase()

  const allowedFormats = taskCap?.output_format?.length
    ? taskCap.output_format
    : target.output_format?.length
      ? target.output_format
      : ['png']
  const currFmt = String(currentDraft.output_format || 'png').toLowerCase()
  const nextFmt = allowedFormats.map((f) => f.toLowerCase()).includes(currFmt)
    ? currFmt
    : (allowedFormats[0] || 'png').toLowerCase()

  const allowedSizeModes = taskCap?.size_modes?.length
    ? taskCap.size_modes
    : target.size_modes?.length
      ? target.size_modes
      : ['ratio']

  const allowedRatios = target.aspect_ratios ?? []
  const supportsRatio = allowedSizeModes.includes('ratio') && allowedRatios.length > 0
  const currRatio = String(currentDraft.aspect_ratio || '16:9')
  const nextRatio = supportsRatio
    ? allowedRatios.includes(currRatio)
      ? currRatio
      : allowedRatios[0] || '16:9'
    : ''

  return {
    route_model_code: nextModelCode,
    quality: nextQuality,
    base_resolution: nextRes,
    output_format: nextFmt,
    moderation: 'auto',
    size_mode: supportsRatio ? 'ratio' : 'auto',
    aspect_ratio: nextRatio,
  }
}

export function buildVideoModelCompatibleDraftPatch(
  nextModelCode: string,
  vidCap: VideoCapability | null,
  currentDraft: Record<string, unknown>,
  hasFirstFrame: boolean,
  hasReferenceImages = false,
): Record<string, unknown> {
  const target =
    vidCap?.model_groups.find((m) => m.code === nextModelCode) ?? vidCap?.model_groups[0]
  if (!target) {
    return {
      route_model_code: nextModelCode,
      duration_seconds: Number(currentDraft.duration_seconds || 5) >= 8 ? 10 : 5,
      resolution: String(currentDraft.resolution || '720p').toLowerCase(),
      aspect_ratio: String(currentDraft.aspect_ratio || '16:9'),
      audio_mode: 'silent',
    }
  }

  let effectiveTask: VideoTaskType =
    hasFirstFrame && target.task_types.includes('image_to_video')
      ? 'image_to_video'
      : hasReferenceImages && !hasFirstFrame && target.task_types.includes('reference_to_video')
        ? 'reference_to_video'
        : (String(currentDraft.task_type || target.defaults.task_type || 'text_to_video') as VideoTaskType)
  if (!hasFirstFrame && effectiveTask === 'image_to_video') {
    effectiveTask =
      hasReferenceImages && target.task_types.includes('reference_to_video')
        ? 'reference_to_video'
        : 'text_to_video'
  }
  if (!hasReferenceImages && !hasFirstFrame && effectiveTask === 'reference_to_video') {
    effectiveTask = 'text_to_video'
  }
  if (!target.task_types.includes(effectiveTask)) {
    effectiveTask = target.task_types[0] || 'text_to_video'
  }

  const opts = target.options_by_task_type?.[effectiveTask]
  const combos = opts?.combinations ?? []
  const reqDur = Number(currentDraft.duration_seconds || target.defaults.duration_seconds || 5)
  const reqRes = String(currentDraft.resolution || target.defaults.resolution || '720p').toLowerCase()
  const reqRatio = String(currentDraft.aspect_ratio || target.defaults.aspect_ratio || '16:9')
  const reqAudio = currentDraft.audio_mode === 'generated' ? 'generated' : 'silent'

  if (combos.length === 0) {
    const allowedDurs = opts?.durations?.length ? opts.durations : [5, 10]
    const bestDur = [...allowedDurs].sort((a, b) => Math.abs(a - reqDur) - Math.abs(b - reqDur) || a - b)[0] ?? 5
    const allowedRes = opts?.resolutions?.length ? opts.resolutions : ['720p', '1080p']
    const bestRes = allowedRes.find((r) => r.toLowerCase() === reqRes) ?? allowedRes[0] ?? '720p'
    const allowedRatios = opts?.aspect_ratios?.length ? opts.aspect_ratios : ['16:9', '9:16', '1:1']
    const bestRatio = allowedRatios.includes(reqRatio) ? reqRatio : allowedRatios[0] ?? '16:9'
    const bestAudio = opts?.audio_generation ? reqAudio : 'silent'
    return {
      route_model_code: target.code,
      task_type: effectiveTask,
      duration_seconds: bestDur,
      resolution: bestRes,
      aspect_ratio: bestRatio,
      audio_mode: bestAudio,
    }
  }

  let best = combos[0]
  let bestScore = -1e9
  for (const c of combos) {
    let score = 0
    if (c.aspect_ratio === reqRatio) score += 10000
    if (c.resolution.toLowerCase() === reqRes) score += 5000
    if (c.audio_mode === reqAudio) score += 2000
    score -= Math.abs(c.duration_seconds - reqDur) * 100
    score -= c.duration_seconds
    if (score > bestScore) {
      bestScore = score
      best = c
    }
  }

  return {
    route_model_code: target.code,
    task_type: effectiveTask,
    duration_seconds: best.duration_seconds,
    resolution: best.resolution,
    aspect_ratio: best.aspect_ratio,
    audio_mode: best.audio_mode,
  }
}

/**
 * CanvasCreationChecklist
 *
 * LibTV-style floating Creation Prompt Box ("创作清单") anchored below an uncreated Image or Video element:
 * - Visual Direction (`风格` · `配色` · `构图`) opens a live gallery modal with Sample Preview Images (`示例样图`)
 *   configured in the Admin Portal (`#/director-presets`).
 * - Selecting `风格` / `配色` / `构图` ONLY sets structured option IDs — NEVER polluting the user's prompt textarea!
 *   Prompt fragments are assembled cleanly by the backend at submission time.
 * - Uses `StudioBorderlessTextarea` (`minRows=4`, `maxRows=8`, zero yellow focus border, full `⌘Z` / `⌘⇧Z` Undo/Redo).
 */
export function CanvasCreationChecklist({
  screenX,
  screenY,
  nodeId,
  mediaType,
  draft,
  imgCap,
  vidCap,
  upstreamRefs,
  estimatedPoints,
  estimating,
  submitting,
  uploadingRef,
  autoLinkEnabled,
  onToggleAutoLink,
  onPatchDraft,
  onUploadRefFiles,
  onOpenAssetLibrary,
  onDisconnectRef,
  onSubmitGenerate,
}: {
  screenX: number
  screenY: number
  nodeId: string
  mediaType: 'image' | 'video'
  draft: Record<string, unknown>
  imgCap: Capability | null
  vidCap: VideoCapability | null
  upstreamRefs: UpstreamConnectedRef[]
  estimatedPoints: string | null
  estimating: boolean
  submitting: boolean
  uploadingRef: boolean
  autoLinkEnabled: boolean
  onToggleAutoLink: () => void
  onPatchDraft: (patch: Record<string, unknown>, recordCanvasUndo?: boolean) => void
  onUploadRefFiles: (files: FileList | null) => void
  onOpenAssetLibrary: () => void
  onDisconnectRef: (edgeId: string) => void
  onSubmitGenerate: () => void
}) {
  const [activePopover, setActivePopover] = useState<null | 'model' | 'specs' | 'advanced'>(null)
  const [libraryModalCategory, setLibraryModalCategory] = useState<DirectorPresetCategory | null>(
    null,
  )
  const [librarySearch, setLibrarySearch] = useState('')
  const [presets, setPresets] = useState<DirectorPreset[]>(FALLBACK_DIRECTOR_PRESETS)
  const [loadingPresets, setLoadingPresets] = useState(false)
  const [polishing, setPolishing] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const refreshLivePresets = useCallback(async () => {
    setLoadingPresets(true)
    try {
      const live = await userApi.listDirectorPresets()
      if (live.length > 0) {
        setPresets(live)
      }
    } catch {
      // retain cached presets if offline
    } finally {
      setLoadingPresets(false)
    }
  }, [])

  useEffect(() => {
    void refreshLivePresets()
  }, [refreshLivePresets])

  useEffect(() => {
    setActivePopover(null)
  }, [nodeId])

  const openPresetLibrary = (cat: DirectorPresetCategory) => {
    setActivePopover(null)
    setLibrarySearch('')
    setLibraryModalCategory(cat)
    void refreshLivePresets()
  }

  const selectedStyleId = String(draft.director_style_id ?? '')
  const selectedPaletteId = String(draft.director_palette_id ?? '')
  const selectedCompId = String(draft.director_comp_id ?? '')

  const activeStyle = presets.find((s) => s.category === 'style' && s.id === selectedStyleId)
  const activePalette = presets.find((p) => p.category === 'palette' && p.id === selectedPaletteId)
  const activeComp = presets.find((c) => c.category === 'composition' && c.id === selectedCompId)

  const promptText = String(draft.prompt_template ?? '')

  // Models & Capabilities
  const isVideo = mediaType === 'video'
  const imgModels = imgCap?.model_groups ?? []
  const vidModels = vidCap?.model_groups ?? []

  const currentModelCode = String(
    draft.route_model_code || (isVideo ? vidModels[0]?.code : imgModels[0]?.code) || '',
  )
  const currentImgModel = imgModels.find((m) => m.code === currentModelCode) ?? imgModels[0]
  const currentVidModel = vidModels.find((m) => m.code === currentModelCode) ?? vidModels[0]
  const currentImgRefCap = useMemo(
    () => describeImageModelReferenceCapability(currentImgModel),
    [currentImgModel],
  )
  const canAttachReference = isVideo || currentImgRefCap.supportsReference

  const aspectRatio = String(draft.aspect_ratio || '16:9')
  const resolution = String(
    isVideo ? draft.resolution || '720p' : draft.base_resolution || '1k',
  )
  const quality = String(draft.quality || 'auto')
  const count = Number(isVideo ? draft.output_count ?? 1 : draft.output_image_count ?? 1)
  const durationSec = Number(draft.duration_seconds ?? 5)
  const vidTaskType = String(draft.task_type || 'text_to_video') as VideoTaskType
  const outputFormat = String(draft.output_format || 'png')
  const generateAudio = draft.audio_mode === 'generated'

  const fallbackEstimatedPoints = useMemo(() => {
    const safeCount = Math.max(1, count)
    if (isVideo) {
      const base = Number(currentVidModel?.minimum_points ?? 0)
      if (!Number.isFinite(base) || base <= 0) return null
      const resFactor =
        resolution.toLowerCase() === '1080p'
          ? 2
          : resolution.toLowerCase() === '4k'
            ? 3.5
            : 1
      const durFactor = Math.max(0.6, durationSec / 5)
      const audioFactor = generateAudio ? 1.25 : 1
      return (base * resFactor * durFactor * audioFactor * safeCount).toFixed(5)
    }
    const prices = currentImgModel?.prices ?? []
    const matchedPrice =
      prices.find(
        (p) =>
          p.base_resolution?.toLowerCase() === resolution.toLowerCase() ||
          p.quality?.toLowerCase() === quality.toLowerCase(),
      ) ?? prices[0]
    const unit = Number(
      matchedPrice?.charged_points ??
        matchedPrice?.display_points ??
        currentImgModel?.display_points ??
        currentImgModel?.minimum_points ??
        0,
    )
    if (!Number.isFinite(unit) || unit <= 0) return null
    return (unit * safeCount).toFixed(5)
  }, [
    count,
    currentImgModel,
    currentVidModel,
    durationSec,
    generateAudio,
    isVideo,
    quality,
    resolution,
  ])

  const effectiveEstimatedPoints = estimatedPoints || fallbackEstimatedPoints

  const supportedQualities = useMemo(() => {
    const qs = currentImgModel?.qualities ?? ['auto']
    return qs.includes('high') ? ['auto', 'high'] : ['auto']
  }, [currentImgModel])

  const supportedResolutions = useMemo(() => {
    const res = currentImgModel?.base_resolution?.filter((r) => r !== 'auto') ?? []
    return res.length > 0 ? res : ['1k', '2k']
  }, [currentImgModel])

  const supportedOutputFormats = useMemo(() => {
    const fmts = currentImgModel?.output_format ?? []
    return fmts.length > 0 ? fmts : ['png', 'jpeg']
  }, [currentImgModel])

  const supportedRatios = useMemo(() => {
    if (isVideo) {
      const opts = currentVidModel?.options_by_task_type[vidTaskType]
      return opts?.aspect_ratios?.length ? opts.aspect_ratios : ['16:9', '9:16', '1:1', '4:3']
    }
    return currentImgModel?.aspect_ratios?.length
      ? currentImgModel.aspect_ratios
      : ['16:9', '1:1', '9:16', '4:3', '3:4', '3:2', '2:3']
  }, [currentImgModel, currentVidModel, isVideo, vidTaskType])

  const validVidDurationsForRes = useCallback(
    (targetRes: string) => {
      const opts = currentVidModel?.options_by_task_type?.[vidTaskType]
      if (!opts) return [5, 10]
      const combosForRes = (opts.combinations ?? []).filter(
        (c) => c.resolution.toLowerCase() === targetRes.toLowerCase(),
      )
      if (combosForRes.length > 0) {
        const unique = Array.from(new Set(combosForRes.map((c) => c.duration_seconds))).sort(
          (a, b) => a - b,
        )
        if (unique.length > 0) return unique
      }
      return opts.durations?.length ? [...opts.durations].sort((a, b) => a - b) : [5, 10]
    },
    [currentVidModel, vidTaskType],
  )

  const validVidDurations = useMemo(
    () => validVidDurationsForRes(resolution),
    [resolution, validVidDurationsForRes],
  )

  // Select or clear a visual preset WITHOUT touching `prompt_template`!
  const selectOrTogglePreset = (
    field: 'director_style_id' | 'director_palette_id' | 'director_comp_id',
    presetId: string,
  ) => {
    const currentId = String(draft[field] ?? '')
    onPatchDraft({ [field]: currentId === presetId ? '' : presetId }, true)
  }

  const handleTranslateOrPolish = async () => {
    const trimmed = promptText.trim()
    if (!trimmed || polishing) return
    setPolishing(true)
    try {
      const est = await userApi.estimatePromptOptimization(trimmed, mediaType, currentModelCode)
      const res = await userApi.optimizePrompt(trimmed, est.quote, mediaType, currentModelCode)
      if (res.optimized_prompt) {
        onPatchDraft({ prompt_template: res.optimized_prompt }, true)
      }
    } catch {
      if (!trimmed.includes('电影光影')) {
        onPatchDraft(
          {
            prompt_template: `${trimmed}，超精细电影级光影质感，层次分明，大师级构图`,
          },
          true,
        )
      }
    } finally {
      setPolishing(false)
    }
  }

  const boxWidth = 560
  const clampedLeft = Math.max(
    boxWidth / 2 + 16,
    Math.min(window.innerWidth - boxWidth / 2 - 16, screenX),
  )
  const clampedTop = Math.max(92, Math.min(window.innerHeight - 330, screenY + 14))

  const specsSummaryText = isVideo
    ? `${aspectRatio === 'adaptive' ? '自适应' : aspectRatio} · ${resolution.toUpperCase()} · ${durationSec}s · ${count}个`
    : `${aspectRatio || '自动'} · ${quality === 'high' ? 'Pro' : '标准'} · ${resolution.toUpperCase()} · ${count}张`

  const modalFilteredPresets = useMemo(() => {
    if (!libraryModalCategory) return []
    const kw = librarySearch.trim().toLowerCase()
    return presets
      .filter((p) => p.category === libraryModalCategory && p.enabled)
      .filter(
        (p) =>
          !kw ||
          [p.name, p.badge, p.description].some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(kw),
          ),
      )
  }, [libraryModalCategory, librarySearch, presets])

  const activeModalMeta = CATEGORY_META.find((c) => c.id === libraryModalCategory)

  return (
    <>
      <div
        data-canvas-hud
        data-canvas-creation-checklist
        style={{
          left: clampedLeft,
          top: clampedTop,
          width: `min(${boxWidth}px, calc(100vw - 28px))`,
          transform: 'translateX(-50%)',
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed z-40 space-y-2 text-xs text-zinc-100 select-none"
      >
        {/* =====================================================================
         * ROW 1: 影视指导 3-CARD STRIP (`风格` · `配色` · `构图`)
         *        Displays selected option cleanly WITHOUT writing into prompt box!
         * =================================================================== */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/14 bg-[#181a20]/96 p-1.5 shadow-xl backdrop-blur-2xl">
          {/* 1. 风格 */}
          <button
            type="button"
            data-director-pill="style"
            onClick={() => openPresetLibrary('style')}
            className={cn(
              'flex h-10 items-center justify-between gap-1.5 rounded-xl border px-2.5 text-left transition-colors',
              activeStyle
                ? 'border-amber-400/50 bg-amber-400/12 text-amber-200'
                : 'border-white/8 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {activeStyle?.sample_image_url ? (
                <img
                  src={activeStyle.sample_image_url}
                  alt={activeStyle.name}
                  className="h-6 w-6 shrink-0 rounded-lg object-cover ring-1 ring-amber-400/40"
                />
              ) : (
                <Sparkles size={14} className="shrink-0 text-amber-400" />
              )}
              <span className="truncate font-semibold">
                {activeStyle ? activeStyle.name : '风格'}
              </span>
            </span>
            {activeStyle ? (
              <span
                role="button"
                tabIndex={0}
                aria-label="清除已选风格"
                onClick={(e) => {
                  e.stopPropagation()
                  onPatchDraft({ director_style_id: '' }, true)
                }}
                className="shrink-0 rounded-md p-0.5 hover:bg-white/15"
              >
                <X size={11} />
              </span>
            ) : (
              <ChevronDown size={12} className="shrink-0 opacity-60" />
            )}
          </button>

          {/* 2. 配色 */}
          <button
            type="button"
            data-director-pill="palette"
            onClick={() => openPresetLibrary('palette')}
            className={cn(
              'flex h-10 items-center justify-between gap-1.5 rounded-xl border px-2.5 text-left transition-colors',
              activePalette
                ? 'border-cyan-400/50 bg-cyan-400/12 text-cyan-200'
                : 'border-white/8 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {activePalette?.swatches?.length ? (
                <span className="flex shrink-0 -space-x-1">
                  {activePalette.swatches.slice(1, 4).map((hex, i) => (
                    <span
                      key={`${hex}-${i}`}
                      style={{ backgroundColor: hex }}
                      className="h-3.5 w-3.5 rounded-full ring-1 ring-black/60"
                    />
                  ))}
                </span>
              ) : (
                <Palette size={14} className="shrink-0 text-cyan-400" />
              )}
              <span className="truncate font-semibold">
                {activePalette ? activePalette.name : '配色'}
              </span>
            </span>
            {activePalette ? (
              <span
                role="button"
                tabIndex={0}
                aria-label="清除已选配色"
                onClick={(e) => {
                  e.stopPropagation()
                  onPatchDraft({ director_palette_id: '' }, true)
                }}
                className="shrink-0 rounded-md p-0.5 hover:bg-white/15"
              >
                <X size={11} />
              </span>
            ) : (
              <ChevronDown size={12} className="shrink-0 opacity-60" />
            )}
          </button>

          {/* 3. 构图 */}
          <button
            type="button"
            data-director-pill="composition"
            onClick={() => openPresetLibrary('composition')}
            className={cn(
              'flex h-10 items-center justify-between gap-1.5 rounded-xl border px-2.5 text-left transition-colors',
              activeComp
                ? 'border-purple-400/50 bg-purple-400/12 text-purple-200'
                : 'border-white/8 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              {activeComp?.sample_image_url ? (
                <img
                  src={activeComp.sample_image_url}
                  alt={activeComp.name}
                  className="h-6 w-6 shrink-0 rounded-lg object-cover ring-1 ring-purple-400/40"
                />
              ) : (
                <Camera size={14} className="shrink-0 text-purple-400" />
              )}
              <span className="truncate font-semibold">
                {activeComp ? activeComp.name : '构图'}
              </span>
            </span>
            {activeComp ? (
              <span
                role="button"
                tabIndex={0}
                aria-label="清除已选构图"
                onClick={(e) => {
                  e.stopPropagation()
                  onPatchDraft({ director_comp_id: '' }, true)
                }}
                className="shrink-0 rounded-md p-0.5 hover:bg-white/15"
              >
                <X size={11} />
              </span>
            ) : (
              <ChevronDown size={12} className="shrink-0 opacity-60" />
            )}
          </button>
        </div>

        {/* =====================================================================
         * MAIN PROMPT & PARAMETER CONSOLE BOX
         * =================================================================== */}
        <div className="space-y-3 rounded-2xl border border-white/15 bg-[#181a20]/96 p-3.5 shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
          {/* Reference Upload & Preset Chips Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {canAttachReference ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      onUploadRefFiles(e.target.files)
                      e.currentTarget.value = ''
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingRef}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-white/12"
                  >
                    {uploadingRef ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Upload size={12} />
                    )}
                    <span>+ 上传</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenAssetLibrary}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 text-[11px] font-medium text-zinc-200 hover:bg-white/12"
                  >
                    <FolderOpen size={12} />
                    <span>画布/资产参考</span>
                  </button>
                </>
              ) : (
                <span className="inline-flex h-7 items-center rounded-lg border border-amber-400/20 bg-amber-400/10 px-2.5 text-[11px] font-medium text-amber-200/90">
                  当前模型仅支持文生图（不接受参考图）
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  const pick =
                    QUICK_INSPIRATION_PROMPTS[
                      Math.floor(Math.random() * QUICK_INSPIRATION_PROMPTS.length)
                    ]
                  onPatchDraft({ prompt_template: pick }, true)
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 text-[11px] font-medium text-zinc-300 hover:bg-white/12 hover:text-white"
              >
                <Wand2 size={12} className="text-amber-300" />
                <span>预设提示词</span>
              </button>
            </div>

            <span className="font-mono text-[10.5px] text-zinc-500">
              {promptText.length} / 2000
            </span>
          </div>

          {/* Connected Upstream Reference Thumbnails (`参考图 1..4`) */}
          {upstreamRefs.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {upstreamRefs.map((ref, idx) => (
                <div
                  key={ref.edgeId}
                  className="group relative inline-flex h-10 max-w-[200px] items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] pr-2 pl-1.5 transition-colors hover:border-white/25 hover:bg-white/[0.07]"
                >
                  {ref.thumbUrl ? (
                    <img
                      src={ref.thumbUrl}
                      alt={ref.label}
                      className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-white/15"
                    />
                  ) : (
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.07] font-mono text-[11px] font-semibold text-zinc-200">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                  )}
                  <div className="min-w-0 leading-tight">
                    <div className="font-mono text-[10px] font-semibold text-zinc-400">
                      参考图 {idx + 1}
                    </div>
                    <div className="truncate text-xs font-medium text-zinc-200">{ref.label}</div>
                  </div>
                  <button
                    type="button"
                    title="断开此参考连线"
                    onClick={() => onDisconnectRef(ref.edgeId)}
                    className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/12 hover:text-zinc-100"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* Clean Borderless Multi-Line Prompt Textarea (4–8 rows + Full ⌘Z / ⌘⇧Z Undo/Redo!) */}
          <StudioBorderlessTextarea
            aria-label="画布节点创作提示词"
            minRows={4}
            maxRows={8}
            maxLength={2000}
            value={promptText}
            onValueChange={(next) => onPatchDraft({ prompt_template: next }, false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                onSubmitGenerate()
              }
            }}
            placeholder="描述画面主体与故事细节（支持 ⌘Z 撤销 / ⌘⇧Z 还原；上方已选风格/配色/构图将在提交时自动拼接）…"
            className="px-0.5 py-1 text-[13px] leading-[21px] text-zinc-100 placeholder:text-zinc-500 select-text"
          />

          {/* Bottom Integrated Parameter Pills + Optimize + Advanced + Credits CTA */}
          <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
            {/* LEFT: Model Selector Pill + Spec Matrix Pill */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-canvas-model-pill
                onClick={() => setActivePopover((p) => (p === 'model' ? null : 'model'))}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-2.5 text-xs font-semibold text-zinc-100 hover:bg-white/12"
              >
                <ModelIcon
                  iconKey={isVideo ? undefined : currentImgModel?.icon_key}
                  iconSvg={isVideo ? undefined : currentImgModel?.icon_svg}
                  alt="model"
                  size={14}
                />
                <span className="max-w-[136px] truncate">
                  {isVideo
                    ? currentVidModel?.name || '视频模型'
                    : currentImgModel?.name?.split('·')[0]?.trim() || '图像模型'}
                </span>
                <ChevronDown size={12} className="opacity-65" />
              </button>

              <button
                type="button"
                data-canvas-specs-pill
                onClick={() => setActivePopover((p) => (p === 'specs' ? null : 'specs'))}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] px-2.5 font-mono text-[11px] font-medium text-zinc-200 hover:bg-white/12"
              >
                <span>{specsSummaryText}</span>
                <ChevronDown size={12} className="opacity-65" />
              </button>
            </div>

            {/* RIGHT: Translate/Polish + Advanced Settings + Credits & Generate CTA */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                title="提示词中英润色与镜头增强"
                disabled={polishing || !promptText.trim()}
                onClick={() => void handleTranslateOrPolish()}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/12 hover:text-amber-300 disabled:opacity-40"
              >
                {polishing ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Languages size={14} />
                )}
              </button>

              <button
                type="button"
                title="高级设置"
                onClick={() => setActivePopover((p) => (p === 'advanced' ? null : 'advanced'))}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-xl border transition-colors',
                  activePopover === 'advanced'
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                    : 'border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/12 hover:text-white',
                )}
              >
                <SlidersHorizontal size={14} />
              </button>

              <button
                type="button"
                data-canvas-generate-btn
                data-canvas-generate-submit
                disabled={submitting || !promptText.trim()}
                onClick={onSubmitGenerate}
                title={
                  !promptText.trim()
                    ? '填写提示词后即可按当前预估积分发起生成'
                    : '按当前参数与预估积分发起生成'
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-zinc-950 shadow-md transition-transform hover:bg-amber-300 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Zap size={13} className="fill-zinc-950" />
                )}
                <span className="font-mono tabular-nums">
                  {submitting
                    ? '生成中'
                    : estimating && !effectiveEstimatedPoints
                      ? '计价中…'
                      : effectiveEstimatedPoints
                        ? `${pointsText(effectiveEstimatedPoints).replace(/\s*积分$/, '')} · 生成`
                        : '立即生成'}
                </span>
              </button>
            </div>

            {/* =================================================================
             * FLOATING SUB-POPOVERS (Model / Specs Matrix / Advanced)
             * =============================================================== */}
            <AnimatePresence>
              {activePopover === 'model' ? (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute bottom-full left-0 z-50 mb-2.5 max-h-64 w-76 space-y-1 overflow-y-auto rounded-2xl border border-white/15 bg-[#1b1d24] p-2 shadow-2xl"
                >
                  <div className="px-2 py-1 text-[10.5px] font-semibold text-zinc-400">
                    选择驱动模型
                  </div>
                  {(isVideo ? vidModels : imgModels).map((m) => {
                    const selected = m.code === currentModelCode
                    const refCap = isVideo
                      ? describeVideoModelReferenceCapability(
                          vidModels.find((vm) => vm.code === m.code),
                        )
                      : describeImageModelReferenceCapability(
                          imgModels.find((im) => im.code === m.code),
                        )
                    const hasFirstFrameEdge =
                      upstreamRefs.some((r) => r.inputRole === 'first_frame') ||
                      (upstreamRefs.length > 0 &&
                        !upstreamRefs.some(
                          (r) => r.inputRole === 'reference' || r.inputRole === 'reference_image',
                        ) &&
                        draft.task_type !== 'reference_to_video')
                    const hasMultiRefEdge =
                      upstreamRefs.some(
                        (r) => r.inputRole === 'reference' || r.inputRole === 'reference_image',
                      ) ||
                      (upstreamRefs.length > 0 && draft.task_type === 'reference_to_video')
                    const refUnsupportedWarning =
                      upstreamRefs.length > 0 &&
                      (isVideo
                        ? (hasFirstFrameEdge && !('supportsFirstFrame' in refCap && refCap.supportsFirstFrame)) ||
                          (hasMultiRefEdge && !hasFirstFrameEdge && !('supportsMultiAssetRef' in refCap && refCap.supportsMultiAssetRef))
                        : !('supportsReference' in refCap && refCap.supportsReference))

                    return (
                      <button
                        key={m.code}
                        type="button"
                        onClick={() => {
                          if (isVideo) {
                            onPatchDraft(
                              buildVideoModelCompatibleDraftPatch(
                                m.code,
                                vidCap,
                                draft,
                                hasFirstFrameEdge || (upstreamRefs.length > 0 && !hasMultiRefEdge),
                                hasMultiRefEdge,
                              ),
                              true,
                            )
                          } else {
                            onPatchDraft(
                              buildModelCompatibleDraftPatch(
                                m.code,
                                imgCap,
                                draft,
                                upstreamRefs.length > 0,
                              ),
                              true,
                            )
                          }
                          setActivePopover(null)
                        }}
                        className={cn(
                          'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors',
                          selected
                            ? 'bg-amber-400/15 text-amber-200'
                            : 'text-zinc-200 hover:bg-white/8',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold">{m.name}</span>
                            <span
                              className={cn(
                                'shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-medium',
                                refUnsupportedWarning || refCap.tone === 'amber'
                                  ? 'border border-amber-400/30 bg-amber-500/12 text-amber-200'
                                  : refCap.tone === 'cyan'
                                    ? 'border border-cyan-400/25 bg-cyan-500/10 text-cyan-200'
                                    : 'border border-emerald-400/25 bg-emerald-500/10 text-emerald-200',
                              )}
                            >
                              {refCap.badgeLabel}
                            </span>
                          </div>
                          {m.description ? (
                            <div className="mt-0.5 truncate text-[10.5px] text-zinc-400">
                              {m.description}
                            </div>
                          ) : null}
                        </div>
                        {selected ? <Check size={14} className="shrink-0 text-amber-400" /> : null}
                      </button>
                    )
                  })}
                </motion.div>
              ) : null}

              {activePopover === 'specs' ? (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute bottom-full left-12 z-50 mb-2.5 w-80 space-y-3 rounded-2xl border border-white/15 bg-[#1b1d24] p-3.5 shadow-2xl"
                >
                  {!isVideo ? (
                    <>
                      {/* 图片质量 */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-zinc-400">图片质量</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {supportedQualities.map((qId) => (
                            <button
                              key={qId}
                              type="button"
                              onClick={() => onPatchDraft({ quality: qId }, true)}
                              className={cn(
                                'h-8 rounded-xl border text-xs font-semibold',
                                quality === qId
                                  ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300',
                              )}
                            >
                              {qId === 'high' ? 'Pro 高精' : '标准均衡'}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 清晰度 */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-zinc-400">清晰度规格</div>
                        <div
                          className={cn(
                            'grid gap-1.5',
                            supportedResolutions.length >= 3 ? 'grid-cols-3' : 'grid-cols-2',
                          )}
                        >
                          {supportedResolutions.map((res) => (
                            <button
                              key={res}
                              type="button"
                              onClick={() => onPatchDraft({ base_resolution: res.toLowerCase() }, true)}
                              className={cn(
                                'h-8 rounded-xl border font-mono text-xs font-semibold',
                                resolution.toLowerCase() === res.toLowerCase()
                                  ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300',
                              )}
                            >
                              {res.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  ) : validVidDurations.length > 6 ? (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-zinc-400">清晰度规格</div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            currentVidModel?.options_by_task_type?.[vidTaskType]?.resolutions
                              ?.length
                              ? currentVidModel.options_by_task_type[vidTaskType]!.resolutions
                              : ['720p', '1080p']
                          ).map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => {
                                const nextRes = r.toLowerCase()
                                const allowedDurs = validVidDurationsForRes(nextRes)
                                const nextDur = allowedDurs.includes(durationSec)
                                  ? durationSec
                                  : allowedDurs.includes(5)
                                    ? 5
                                    : allowedDurs[0] ?? 5
                                onPatchDraft(
                                  { resolution: nextRes, duration_seconds: nextDur },
                                  true,
                                )
                              }}
                              className={cn(
                                'h-8 rounded-xl border font-mono text-[11px] font-semibold',
                                resolution.toLowerCase() === r.toLowerCase()
                                  ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300',
                              )}
                            >
                              {r.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-zinc-400">
                            镜头时长 ({validVidDurations[0]}s~
                            {validVidDurations[validVidDurations.length - 1]}s)
                          </span>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={durationSec <= (validVidDurations[0] ?? 2)}
                              onClick={() => {
                                const prev = [...validVidDurations]
                                  .reverse()
                                  .find((d) => d < durationSec)
                                if (prev !== undefined)
                                  onPatchDraft({ duration_seconds: prev }, true)
                              }}
                              className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] font-mono text-xs text-zinc-300 hover:bg-white/10 disabled:opacity-35"
                            >
                              -
                            </button>
                            <span className="min-w-[38px] text-center font-mono text-xs font-bold text-cyan-300">
                              {durationSec}s
                            </span>
                            <button
                              type="button"
                              disabled={
                                durationSec >=
                                (validVidDurations[validVidDurations.length - 1] ?? 45)
                              }
                              onClick={() => {
                                const next = validVidDurations.find((d) => d > durationSec)
                                if (next !== undefined)
                                  onPatchDraft({ duration_seconds: next }, true)
                              }}
                              className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] font-mono text-xs text-zinc-300 hover:bg-white/10 disabled:opacity-35"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <input
                          type="range"
                          min={validVidDurations[0]}
                          max={validVidDurations[validVidDurations.length - 1]}
                          step={1}
                          value={durationSec}
                          onChange={(e) => {
                            const raw = Number(e.target.value)
                            const snapped = [...validVidDurations].sort(
                              (a, b) => Math.abs(a - raw) - Math.abs(b - raw),
                            )[0]
                            if (snapped !== undefined) {
                              onPatchDraft({ duration_seconds: snapped }, true)
                            }
                          }}
                          className="h-1.5 w-full cursor-pointer accent-cyan-400"
                        />

                        <div className="flex flex-wrap gap-1">
                          {Array.from(
                            new Set([
                              validVidDurations[0]!,
                              5,
                              10,
                              15,
                              30,
                              validVidDurations[validVidDurations.length - 1]!,
                            ]),
                          )
                            .filter((d) => validVidDurations.includes(d))
                            .map((d) => (
                              <button
                                key={d}
                                type="button"
                                onClick={() => onPatchDraft({ duration_seconds: d }, true)}
                                className={cn(
                                  'h-6 rounded-lg border px-2 font-mono text-[10.5px] font-semibold',
                                  durationSec === d
                                    ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                                    : 'border-white/10 bg-white/[0.04] text-zinc-300',
                                )}
                              >
                                {d}s
                              </button>
                            ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-zinc-400">清晰度</div>
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            currentVidModel?.options_by_task_type?.[vidTaskType]?.resolutions
                              ?.length
                              ? currentVidModel.options_by_task_type[vidTaskType]!.resolutions
                              : ['720p', '1080p']
                          ).map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => {
                                const nextRes = r.toLowerCase()
                                const allowedDurs = validVidDurationsForRes(nextRes)
                                const nextDur = allowedDurs.includes(durationSec)
                                  ? durationSec
                                  : allowedDurs.includes(6)
                                    ? 6
                                    : allowedDurs[0] ?? 5
                                onPatchDraft(
                                  { resolution: nextRes, duration_seconds: nextDur },
                                  true,
                                )
                              }}
                              className={cn(
                                'h-8 rounded-xl border font-mono text-[11px] font-semibold',
                                resolution.toLowerCase() === r.toLowerCase()
                                  ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300',
                              )}
                            >
                              {r.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-zinc-400">镜头时长</div>
                        <div className="grid grid-cols-2 gap-1">
                          {validVidDurations.map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => onPatchDraft({ duration_seconds: d }, true)}
                              className={cn(
                                'h-8 rounded-xl border font-mono text-[11px] font-semibold',
                                durationSec === d
                                  ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                                  : 'border-white/10 bg-white/[0.04] text-zinc-300',
                              )}
                            >
                              {d}s
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 画幅比例 */}
                  {(isVideo || (currentImgModel?.aspect_ratios?.length ?? 0) > 0) ? (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-zinc-400">画幅比例</div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {supportedRatios.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              onPatchDraft(
                                isVideo
                                  ? { aspect_ratio: r }
                                  : { size_mode: 'ratio', aspect_ratio: r },
                                true,
                              )
                            }
                            className={cn(
                              'h-8 rounded-xl border font-mono text-[11px] font-semibold transition-colors',
                              aspectRatio === r
                                ? isVideo
                                  ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                                  : 'border-amber-400 bg-amber-400/15 text-amber-200'
                                : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
                            )}
                          >
                            {r === 'adaptive' ? '自适应' : r}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* 生成数量 */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-400">
                      {isVideo ? '生成视频条数' : '单次生成张数'}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(isVideo ? [1, 2] : [1, 2, 3, 4]).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            onPatchDraft(
                              isVideo ? { output_count: n } : { output_image_count: n },
                              true,
                            )
                          }
                          className={cn(
                            'h-8 rounded-xl border font-mono text-xs font-semibold',
                            count === n
                              ? isVideo
                                ? 'border-cyan-400 bg-cyan-400/15 text-cyan-200'
                                : 'border-amber-400 bg-amber-400/15 text-amber-200'
                              : 'border-white/10 bg-white/[0.04] text-zinc-300',
                          )}
                        >
                          {n} {isVideo ? '条' : '张'}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              ) : null}

              {activePopover === 'advanced' ? (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 bottom-full z-50 mb-2.5 w-64 space-y-3 rounded-2xl border border-white/15 bg-[#1b1d24] p-3.5 shadow-2xl"
                >
                  <div className="text-[11px] font-semibold text-zinc-400">高级生成设置</div>

                  {!isVideo ? (
                    <div className="space-y-1.5">
                      <div className="text-[10.5px] text-zinc-400">输出文件格式</div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {supportedOutputFormats.map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => onPatchDraft({ output_format: fmt }, true)}
                            className={cn(
                              'h-7 rounded-lg border font-mono text-[11px] uppercase',
                              outputFormat.toLowerCase() === fmt.toLowerCase()
                                ? 'border-amber-400 bg-amber-400/15 text-amber-200 font-bold'
                                : 'border-white/10 bg-white/[0.04] text-zinc-300',
                            )}
                          >
                            {fmt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : currentVidModel?.options_by_task_type?.[vidTaskType]?.audio_generation ? (
                    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                      <span className="flex items-center gap-2 text-xs text-zinc-200">
                        <Volume2 size={13} className="text-cyan-400" />
                        <span>AI 同步环境音效</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={generateAudio}
                        onChange={(e) =>
                          onPatchDraft(
                            {
                              audio_mode: e.target.checked ? 'generated' : 'silent',
                              generate_audio: e.target.checked,
                            },
                            true,
                          )
                        }
                        className="accent-cyan-400"
                      />
                    </label>
                  ) : (
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-400">
                      当前视频模型仅输出无音轨静音原片（可在画布连入音频节点并在剪辑器中合成配乐）
                    </div>
                  )}

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-zinc-200">
                        智能自动引用连线 (AutoLink)
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        上传或导入参考图时自动建立连线
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoLinkEnabled}
                      onChange={onToggleAutoLink}
                      className="accent-amber-400"
                    />
                  </label>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* =====================================================================
       * LIBTV-STYLE VISUAL DIRECTION PRESET GALLERY MODAL (`风格库` / `配色库` / `构图库`)
       * - Live fetched from Admin-configured backend library
       * - Displays Sample Preview Image (`示例样图`) + 5-color Swatches for every option
       * - Selecting an option NEVER writes into the user's prompt input!
       * =================================================================== */}
      <OverlayPortal>
        <AnimatePresence>
          {libraryModalCategory && activeModalMeta ? (
            <motion.div
              data-director-preset-modal
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={() => setLibraryModalCategory(null)}
              className="fixed inset-0 z-[165] grid place-items-center bg-black/70 p-4 backdrop-blur-md"
            >
              <motion.section
                role="dialog"
                aria-modal="true"
                aria-label="影视视觉预设库"
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className="flex max-h-[82dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#16181f] text-zinc-100 shadow-[0_32px_90px_rgba(0,0,0,0.75)]"
              >
                {/* Header & Category Tabs */}
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
                  <div className="flex items-center gap-2">
                    {CATEGORY_META.map((cat) => {
                      const active = cat.id === libraryModalCategory
                      const currentFieldVal = String(draft[cat.field] ?? '')
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setLibraryModalCategory(cat.id)}
                          className={cn(
                            'inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition-colors',
                            active
                              ? 'bg-amber-400 text-zinc-950 shadow'
                              : 'bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white',
                          )}
                        >
                          <span>{cat.title}</span>
                          {currentFieldVal ? (
                            <span
                              className={cn(
                                'h-2 w-2 rounded-full',
                                active ? 'bg-zinc-950' : 'bg-amber-400',
                              )}
                            />
                          ) : null}
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative w-52">
                      <Search
                        size={13}
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500"
                      />
                      <input
                        type="search"
                        value={librarySearch}
                        onChange={(e) => setLibrarySearch(e.target.value)}
                        placeholder={`搜索${activeModalMeta.title}…`}
                        className="studio-borderless-textarea h-8 w-full rounded-xl border border-white/12 bg-white/[0.05] pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500"
                      />
                    </div>

                    <button
                      type="button"
                      title="同步最新后台预设"
                      onClick={() => void refreshLivePresets()}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white"
                    >
                      <RefreshCw size={13} className={loadingPresets ? 'animate-spin' : ''} />
                    </button>

                    <button
                      type="button"
                      aria-label="关闭视觉预设库"
                      onClick={() => setLibraryModalCategory(null)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/10 hover:text-white"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </header>

                {/* Grid of Visual Sample Cards */}
                <div className="min-h-[280px] flex-1 overflow-y-auto p-6">
                  <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
                    {modalFilteredPresets.map((item) => {
                      const currentSelectedId = String(draft[activeModalMeta.field] ?? '')
                      const isSelected = currentSelectedId === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-preset-option={item.id}
                          onClick={() => {
                            selectOrTogglePreset(activeModalMeta.field, item.id)
                            setLibraryModalCategory(null)
                          }}
                          className={cn(
                            'group relative flex flex-col overflow-hidden rounded-2xl border text-left transition-all',
                            isSelected
                              ? 'border-amber-400 bg-amber-400/12 ring-2 ring-amber-400/35'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]',
                          )}
                        >
                          {/* Sample Artwork Image */}
                          <div className="relative h-32 w-full overflow-hidden bg-[#0e1118]">
                            <img
                              src={item.sample_image_url}
                              alt={item.name}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20" />

                            {item.badge ? (
                              <span className="absolute top-2 left-2 rounded-md border border-white/15 bg-black/65 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-200 backdrop-blur-md">
                                {item.badge}
                              </span>
                            ) : null}

                            {isSelected ? (
                              <span className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-zinc-950 shadow-lg">
                                <Check size={13} strokeWidth={2.8} />
                              </span>
                            ) : null}

                            {/* 5-Color Swatch Strip for Palettes */}
                            {item.swatches && item.swatches.length > 0 ? (
                              <div className="absolute right-2 bottom-2 left-2 flex h-3.5 overflow-hidden rounded-md ring-1 ring-white/25">
                                {item.swatches.map((hex, i) => (
                                  <span
                                    key={`${hex}-${i}`}
                                    style={{ backgroundColor: hex }}
                                    className="flex-1"
                                  />
                                ))}
                              </div>
                            ) : null}
                          </div>

                          <div className="space-y-1 p-3">
                            <div className="truncate text-xs font-bold text-zinc-100">
                              {item.name}
                            </div>
                            {item.description ? (
                              <p className="line-clamp-2 text-[11px] leading-snug text-zinc-400">
                                {item.description}
                              </p>
                            ) : null}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Footer Notice & Clear Current Category */}
                <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#12141a] px-6 py-3">
                  <span className="text-[11px] text-zinc-400">
                    选中的风格、配色与构图仅作为独立选项挂载，在提交生成请求时自动拼接至模型提示词，不会改动您的输入框文本。
                  </span>
                  {String(draft[activeModalMeta.field] ?? '') ? (
                    <button
                      type="button"
                      onClick={() => {
                        onPatchDraft({ [activeModalMeta.field]: '' }, true)
                        setLibraryModalCategory(null)
                      }}
                      className="h-8 rounded-xl border border-white/12 bg-white/[0.05] px-3 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"
                    >
                      清除已选{activeModalMeta.label}
                    </button>
                  ) : null}
                </footer>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </OverlayPortal>
    </>
  )
}
