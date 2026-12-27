import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Loader2,
  Minus,
  MonitorPlay,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react'
import type {
  Capability,
  CapabilityModelGroup,
  CreativeCanvas,
  ImageResult,
  ImageTask,
  MediaAsset,
  ReferenceAsset,
  VideoCapability,
  VideoInputRole,
  VideoTask,
  VideoTaskType,
} from '../../../shared/api-types'
import { pointsText } from '../../../shared/pointsDisplay'
import { userApi } from '../../../shared/user-api'
import { cn } from '../../../shared/classnames'
import { useApp } from '../components'
import { useProjects } from '../ProjectContext'
import { parseUserHashState, userHashForRoute } from '../routeState'
import { PrismSelect } from '../ui/radix-primitives'
import { SpotlightCard } from '../ui/reactbits'
import { workspaceCreationDraftStorageKey } from '../pages/workspaceCreationDraft'
import { ExpandableIconActionGroup } from './ExpandableIconActionGroup'
import { LiquidAuroraStage } from './LiquidAuroraStage'
import { StudioArtworkInspector, type StudioInspectorRecord } from './StudioArtworkInspector'
import { StudioAssetPickerModal, StudioAssetThumb } from './StudioAssetPickerModal'
import { StudioLightboxModal, type StudioLightboxSlide } from './StudioLightboxModal'
import { triggerStudioMediaDownload } from './studioMediaDownload'
import { StudioModelPicker } from './StudioModelPicker'
import {
  describeImageModelReferenceCapability,
  describeVideoModelReferenceCapability,
} from './canvas/storyboardAssets'
import {
  extractStudioPromptVariables,
  resolveStudioPromptText,
  StudioPromptComposer,
} from './StudioPromptComposer'

/* ============================================================================
 * Helpers & Constants
 * ========================================================================== */

const STANDARD_RATIOS: Array<{ id: string; w: number; h: number }> = [
  { id: '1:1', w: 15, h: 15 },
  { id: '16:9', w: 20, h: 11 },
  { id: '9:16', w: 11, h: 20 },
  { id: '4:3', w: 18, h: 13 },
  { id: '3:4', w: 13, h: 18 },
  { id: '3:2', w: 18, h: 12 },
  { id: '2:3', w: 12, h: 18 },
  { id: '4:5', w: 14, h: 17 },
  { id: '5:4', w: 17, h: 14 },
  { id: '21:9', w: 22, h: 9 },
  { id: '1:4', w: 6, h: 20 },
  { id: '4:1', w: 20, h: 6 },
  { id: '1:8', w: 4, h: 21 },
  { id: '8:1', w: 21, h: 4 },
]

const VIDEO_TASK_MODES: Array<{
  id: VideoTaskType
  label: string
  roles: Array<{ role: VideoInputRole; label: string; media: 'image' | 'video' | 'audio' }>
}> = [
  { id: 'text_to_video', label: '文生视频', roles: [] },
  { id: 'image_to_video', label: '首帧生视频', roles: [{ role: 'first_frame', label: '首帧画面', media: 'image' }] },
  {
    id: 'first_last_frame_to_video',
    label: '首尾帧运镜',
    roles: [
      { role: 'first_frame', label: '起始首帧', media: 'image' },
      { role: 'last_frame', label: '落幅尾帧', media: 'image' },
    ],
  },
  {
    id: 'reference_to_video',
    label: '多模态参考',
    roles: [{ role: 'reference_image', label: '主体参考图', media: 'image' }],
  },
  { id: 'video_edit', label: '视频重绘', roles: [{ role: 'reference_video', label: '源视频片段', media: 'video' }] },
  { id: 'video_extend', label: '视频续写', roles: [{ role: 'reference_video', label: '待续写视频', media: 'video' }] },
]

import { describeTaskExecutionTiming } from './canvas/studioCanvasSync'

type UnifiedCreationItem =
  | { kind: 'image'; id: string; createdAt: string; image: ImageTask }
  | { kind: 'video'; id: string; createdAt: string; video: VideoTask }

function isCancelledStatus(status?: string) {
  return status === 'cancelled' || status === 'canceled'
}

function isImageActive(status?: string) {
  return status === 'queued' || status === 'running'
}

function isImageFailed(status?: string) {
  return status === 'failed' || status === 'rejected' || isCancelledStatus(status)
}

function isVideoActive(status?: string) {
  return (
    status === 'pending' ||
    status === 'queued' ||
    status === 'submitting' ||
    status === 'provider_queued' ||
    status === 'provider_running' ||
    status === 'running' ||
    status === 'saving'
  )
}

function isVideoFailed(status?: string) {
  return status === 'failed' || status === 'rejected' || isCancelledStatus(status)
}

function friendlyErrorText(raw?: string) {
  const text = (raw || '').trim()
  if (!text) return '任务未能完成，冻结积分已自动退回账户'
  if (text.includes('deadline') || text.includes('timeout') || text.includes('UNCERTAIN')) {
    return '上游算力节点响应超时，可切换其他模型或一键重试'
  }
  if (text.includes('status=404') || text.includes('not_found')) {
    return '上游模型通道地址暂不可用，请切换模型后重试'
  }
  return text.length > 64 ? `${text.slice(0, 64)}…` : text
}

function formatShortTime(iso?: string) {
  if (!iso) return ''
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms))
}

function ratioDimensionsBox(ratioId: string) {
  const preset = STANDARD_RATIOS.find((r) => r.id === ratioId)
  if (preset) return { w: preset.w, h: preset.h }
  const m = ratioId.match(/^(\d+):(\d+)$/)
  if (!m) return { w: 15, h: 15 }
  const a = Number(m[1])
  const b = Number(m[2])
  if (!a || !b) return { w: 15, h: 15 }
  const scale = 20 / Math.max(a, b)
  return { w: Math.max(4, Math.round(a * scale)), h: Math.max(4, Math.round(b * scale)) }
}

async function uploadMediaAssetFile(file: File, projectId: string): Promise<MediaAsset> {
  const mediaType = file.type.startsWith('video/')
    ? 'video'
    : file.type.startsWith('audio/')
      ? 'audio'
      : 'image'
  const session = await userApi.initMediaUpload(
    {
      project_id: projectId,
      filename: file.name,
      media_type: mediaType,
      mime_type: file.type || 'image/png',
      size_bytes: file.size,
    },
    crypto.randomUUID(),
  )
  const buf = await file.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buf)
  const checksum = Array.from(new Uint8Array(hashBuffer), (b) => b.toString(16).padStart(2, '0')).join('')
  try {
    const target = await userApi.signMediaUploadPart(session.id, 1, checksum)
    const putRes = await fetch(target.url, { method: 'PUT', body: file, headers: target.headers })
    if (!putRes.ok) throw new Error(`上传失败 (${putRes.status})`)
    const etag = putRes.headers.get('etag')?.replace(/^"|"$/g, '') || checksum
    return await userApi.completeMediaUpload(session.id, [
      { part_number: 1, etag, checksum, size_bytes: file.size },
    ])
  } catch {
    const part = await userApi.uploadMediaProxyPart(session.id, 1, file, checksum)
    return await userApi.completeMediaUpload(session.id, [part])
  }
}

/* ============================================================================
 * VideoMediaLoader — Resolves signed preview & poster URLs for VideoTask
 * ========================================================================== */
function useResolvedVideoUrls(task: VideoTask | null, token?: string | null) {
  const [urls, setUrls] = useState<{ videoUrl: string; posterUrl: string }>({ videoUrl: '', posterUrl: '' })
  const assetId = task?.items?.find((i) => i.result_asset_id)?.result_asset_id

  useEffect(() => {
    if (!assetId) {
      setUrls({ videoUrl: '', posterUrl: '' })
      return undefined
    }
    let cancelled = false
    void Promise.allSettled([
      userApi.getMediaAssetAccess(assetId, 'preview'),
      userApi.getMediaAssetAccess(assetId, 'poster'),
    ]).then(([vidRes, posterRes]) => {
      if (cancelled) return
      setUrls({
        videoUrl: vidRes.status === 'fulfilled' ? userApi.mediaAssetUrl(vidRes.value.url, token) : '',
        posterUrl: posterRes.status === 'fulfilled' ? userApi.mediaAssetUrl(posterRes.value.url, token) : '',
      })
    })
    return () => {
      cancelled = true
    }
  }, [assetId, token])

  return urls
}

function VideoThumbFrame({ assetId, token, alt }: { assetId?: string; token?: string | null; alt: string }) {
  const [poster, setPoster] = useState('')
  useEffect(() => {
    if (!assetId) {
      setPoster('')
      return undefined
    }
    let cancelled = false
    void userApi
      .getMediaAssetAccess(assetId, 'poster')
      .then((p) => {
        if (!cancelled) setPoster(userApi.mediaAssetUrl(p.url, token))
      })
      .catch(() => {
        if (!cancelled) setPoster('')
      })
    return () => {
      cancelled = true
    }
  }, [assetId, token])

  if (!poster) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--u-surface-2)] text-cyan-400/70">
        <Film size={20} />
      </div>
    )
  }
  return <img src={poster} alt={alt} draggable={false} className="h-full w-full object-cover" />
}

/* ============================================================================
 * StudioCreationWorkbench — Brand-New Clean-Slate Unified Workbench (#5)
 * ========================================================================== */
export function StudioCreationWorkbench({
  initialTaskId,
  initialMedia,
}: {
  initialTaskId?: string
  initialMedia?: 'image' | 'video'
}) {
  const app = useApp()
  const projects = useProjects()
  const token = app.session?.token
  const projectId = projects.selectedProjectID

  /* ---------------- 1. Mode & Right-Panel Tab State ---------------- */
  const [mediaMode, setMediaMode] = useState<'image' | 'video'>(initialMedia === 'video' ? 'video' : 'image')
  const [rightTab, setRightTab] = useState<'stage' | 'history'>('stage')
  const [historyFilter, setHistoryFilter] = useState<'all' | 'image' | 'video' | 'failed'>('all')
  const [historySearch, setHistorySearch] = useState('')

  useEffect(() => {
    if (initialMedia === 'image' || initialMedia === 'video') {
      setMediaMode(initialMedia)
    }
  }, [initialMedia])

  const switchLeftMode = (nextMode: 'image' | 'video') => {
    setMediaMode(nextMode)
    const nextHash = `#${userHashForRoute('genpic', {
      media: nextMode,
      taskId: activeSelection?.id,
    })}`
    window.history.replaceState(window.history.state, '', nextHash)
  }

  /* ---------------- 2. Capabilities Loading ---------------- */
  const [imgCap, setImgCap] = useState<Capability | null>(null)
  const [vidCap, setVidCap] = useState<VideoCapability | null>(null)
  const [mediaGroups, setMediaGroups] = useState<string[]>([])

  useEffect(() => {
    let cancelled = false
    void userApi
      .getCapabilities()
      .then((cap) => {
        if (!cancelled) setImgCap(cap)
      })
      .catch(() => undefined)
    if (app.featureFlags.video_creation) {
      void userApi
        .getVideoCapabilities()
        .then((vcap) => {
          if (!cancelled) setVidCap(vcap)
        })
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [app.featureFlags.video_creation])

  useEffect(() => {
    if (!projectId) return undefined
    let cancelled = false
    void userApi
      .listMediaGroups(projectId)
      .then((list) => {
        if (!cancelled) setMediaGroups(list.filter(Boolean))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [projectId])

  /* ---------------- 3. Image Console Form State ---------------- */
  const [imgModelCode, setImgModelCode] = useState('')
  const [imgPrompt, setImgPrompt] = useState('')
  const [imgVars, setImgVars] = useState<Record<string, string>>({})
  const [imgReferences, setImgReferences] = useState<ReferenceAsset[]>([])
  const [imgAspectRatio, setImgAspectRatio] = useState('1:1')
  const [imgResolution, setImgResolution] = useState('1k')
  const [imgQuality, setImgQuality] = useState('auto')
  const [imgFormat, setImgFormat] = useState('png')
  const [imgCount, setImgCount] = useState(1)
  const [imgUploading, setImgUploading] = useState(false)
  const [imgSubmitting, setImgSubmitting] = useState(false)
  const [imgEstimatePoints, setImgEstimatePoints] = useState<string | null>(null)
  const [imgEstimateError, setImgEstimateError] = useState('')
  const imgFileInputRef = useRef<HTMLInputElement | null>(null)

  const selectedImgModel: CapabilityModelGroup | undefined = useMemo(() => {
    const models = imgCap?.model_groups ?? []
    return models.find((m) => m.code === imgModelCode) ?? models[0]
  }, [imgCap?.model_groups, imgModelCode])

  // Sync default image model & clamp capabilities non-destructively when model changes
  useEffect(() => {
    if (!selectedImgModel) return
    if (selectedImgModel.code !== imgModelCode) {
      setImgModelCode(selectedImgModel.code)
    }
    const ratios = selectedImgModel.aspect_ratios?.length
      ? selectedImgModel.aspect_ratios
      : imgCap?.aspect_ratios?.length
        ? imgCap.aspect_ratios
        : ['1:1', '16:9', '9:16', '4:3', '3:4']
    if (!ratios.includes(imgAspectRatio)) {
      setImgAspectRatio(ratios.includes('1:1') ? '1:1' : ratios[0])
    }
    const resolutions = selectedImgModel.base_resolution ?? []
    if (resolutions.length > 0 && !resolutions.includes(imgResolution)) {
      setImgResolution(resolutions[0])
    }
    const qualities = selectedImgModel.qualities ?? []
    if (qualities.length > 0 && !qualities.includes(imgQuality)) {
      setImgQuality(qualities[0])
    }
    const formats = selectedImgModel.output_format ?? []
    if (formats.length > 0 && !formats.includes(imgFormat)) {
      setImgFormat(formats.includes('png') ? 'png' : formats[0])
    }
    const maxCnt = Math.max(1, Math.min(selectedImgModel.max_output_image_count || 4, 6))
    if (imgCount > maxCnt) setImgCount(maxCnt)
  }, [imgAspectRatio, imgCap?.aspect_ratios, imgCount, imgFormat, imgModelCode, imgQuality, imgResolution, selectedImgModel])

  // Consume staged draft from PublicGallery / AssetLibrary OR route `?asset_id=`
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(workspaceCreationDraftStorageKey)
      if (raw) {
        window.sessionStorage.removeItem(workspaceCreationDraftStorageKey)
        const parsed = JSON.parse(raw) as {
          prompt?: string
          route_model_code?: string
          aspect_ratio?: string
          base_resolution?: string
          quality?: string
          output_format?: string
          image_count?: number
          reference_asset_ids?: string[]
        }
        setMediaMode('image')
        if (parsed.prompt) setImgPrompt(parsed.prompt)
        if (parsed.route_model_code) setImgModelCode(parsed.route_model_code)
        if (parsed.aspect_ratio) setImgAspectRatio(parsed.aspect_ratio)
        if (parsed.base_resolution) setImgResolution(parsed.base_resolution)
        if (parsed.quality) setImgQuality(parsed.quality)
        if (parsed.output_format) setImgFormat(parsed.output_format)
        if (parsed.image_count) setImgCount(parsed.image_count)
        if (parsed.reference_asset_ids?.length) {
          void Promise.all(parsed.reference_asset_ids.map((id) => userApi.getReferenceAsset(id).catch(() => null))).then(
            (loaded) => {
              const valid = loaded.filter((x): x is ReferenceAsset => Boolean(x))
              if (valid.length) setImgReferences(valid)
            },
          )
        }
      }
    } catch {
      // ignore invalid session draft
    }

    const hashState = parseUserHashState(window.location.hash)
    if (hashState.assetId && projectId) {
      const targetMedia = hashState.media === 'video' ? 'video' : 'image'
      setMediaMode(targetMedia)
      void userApi
        .getMediaAsset(hashState.assetId)
        .then(async (asset) => {
          if (targetMedia === 'video') {
            setVidTaskType('image_to_video')
            setVidRoleAssets({ first_frame: asset })
          } else {
            const ref = await userApi.getReadyMediaReference(asset, projectId)
            setImgReferences([ref])
          }
        })
        .catch(() => undefined)
    }
  }, [projectId])

  const selectedImgRefCap = useMemo(
    () => describeImageModelReferenceCapability(selectedImgModel),
    [selectedImgModel],
  )
  const imgSupportsRefs = selectedImgRefCap.supportsReference
  const imgMaxRefs = selectedImgRefCap.maxReferenceImages
  const imgTaskType: 'text_to_image' | 'image_edit' =
    imgSupportsRefs && imgReferences.length > 0 && selectedImgModel?.task_types.includes('image_edit')
      ? 'image_edit'
      : 'text_to_image'

  // Clear or trim attached reference images whenever switching to a model with lower/zero reference support
  useEffect(() => {
    if (!selectedImgModel) return
    if (!imgSupportsRefs || imgMaxRefs <= 0) {
      if (imgReferences.length > 0) setImgReferences([])
    } else if (imgReferences.length > imgMaxRefs) {
      setImgReferences((prev) => prev.slice(0, imgMaxRefs))
    }
  }, [imgMaxRefs, imgReferences.length, imgSupportsRefs, selectedImgModel])

  // Live Image Points Quote
  useEffect(() => {
    if (!selectedImgModel || !projectId) {
      setImgEstimatePoints(null)
      return undefined
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      const sizeModes = selectedImgModel.size_modes?.length ? selectedImgModel.size_modes : ['ratio']
      const useRatioMode = sizeModes.includes('ratio')
      const pixelFallback = selectedImgModel.pixel_sizes?.[0]
      const supportedRes = selectedImgModel.base_resolution ?? []
      const resolvedBaseRes = supportedRes.length
        ? supportedRes.includes(imgResolution)
          ? imgResolution
          : supportedRes[0]
        : useRatioMode
          ? imgResolution && imgResolution !== 'auto'
            ? imgResolution
            : '1k'
          : undefined
      void userApi
        .estimate({
          route_model_code: selectedImgModel.code,
          model_group: selectedImgModel.code,
          task_type: imgTaskType,
          ...(selectedImgModel.native_image_profile
            ? { operation: imgTaskType === 'image_edit' ? 'edit' : 'generate' }
            : {}),
          size_mode: useRatioMode ? 'ratio' : pixelFallback ? 'pixel' : 'auto',
          aspect_ratio: useRatioMode ? imgAspectRatio : pixelFallback || imgAspectRatio,
          base_resolution: resolvedBaseRes,
          quality: imgQuality,
          output_format: imgFormat,
          image_count: imgCount,
          reference_asset_ids: imgSupportsRefs ? imgReferences.map((r) => r.id) : [],
        })
        .then((est) => {
          if (!cancelled) {
            setImgEstimatePoints(est.display_points ?? est.estimated_points ?? null)
            setImgEstimateError('')
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setImgEstimatePoints(selectedImgModel.display_points ?? selectedImgModel.minimum_points ?? null)
            setImgEstimateError(err instanceof Error ? err.message : '')
          }
        })
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    imgAspectRatio,
    imgCount,
    imgFormat,
    imgQuality,
    imgReferences,
    imgResolution,
    imgTaskType,
    projectId,
    selectedImgModel,
  ])

  /* ---------------- 4. Video Console Form State ---------------- */
  const [vidModelCode, setVidModelCode] = useState('')
  const [vidTaskType, setVidTaskType] = useState<VideoTaskType>('text_to_video')
  const [vidPrompt, setVidPrompt] = useState('')
  const [vidVars, setVidVars] = useState<Record<string, string>>({})
  const [vidRoleAssets, setVidRoleAssets] = useState<Partial<Record<VideoInputRole, MediaAsset>>>({})
  const [vidAspectRatio, setVidAspectRatio] = useState('16:9')
  const [vidResolution, setVidResolution] = useState('720p')
  const [vidDuration, setVidDuration] = useState(5)
  const [vidAudio, setVidAudio] = useState(false)
  const [vidUploadingRole, setVidUploadingRole] = useState<VideoInputRole | null>(null)
  const [vidSubmitting, setVidSubmitting] = useState(false)
  const [vidQuote, setVidQuote] = useState<{ token: string; points: string } | null>(null)
  const [vidQuoteError, setVidQuoteError] = useState('')
  const vidFileInputRef = useRef<HTMLInputElement | null>(null)
  const pendingVidRoleRef = useRef<VideoInputRole>('first_frame')
  const [vidFileAccept, setVidFileAccept] = useState('image/*,video/*,audio/*')

  const selectedVidModel = useMemo(() => {
    const models = vidCap?.model_groups ?? []
    return models.find((m) => m.code === vidModelCode) ?? models[0]
  }, [vidCap?.model_groups, vidModelCode])

  const activeVidOptions = selectedVidModel?.options_by_task_type[vidTaskType]

  const validVidDurations = useMemo(() => {
    if (!activeVidOptions) return [5, 10]
    const combosForRes = (activeVidOptions.combinations ?? []).filter(
      (c) => c.resolution.toLowerCase() === vidResolution.toLowerCase(),
    )
    if (combosForRes.length > 0) {
      const unique = Array.from(new Set(combosForRes.map((c) => c.duration_seconds))).sort((a, b) => a - b)
      if (unique.length > 0) return unique
    }
    return activeVidOptions.durations?.length
      ? [...activeVidOptions.durations].sort((a, b) => a - b)
      : [5, 10]
  }, [activeVidOptions, vidResolution])

  useEffect(() => {
    if (!selectedVidModel) return
    if (selectedVidModel.code !== vidModelCode) setVidModelCode(selectedVidModel.code)
    if (!selectedVidModel.task_types.includes(vidTaskType)) {
      setVidTaskType(selectedVidModel.defaults.task_type)
      return
    }
    const opts = selectedVidModel.options_by_task_type[vidTaskType]
    if (!opts) return
    if (opts.aspect_ratios.length && !opts.aspect_ratios.includes(vidAspectRatio)) {
      setVidAspectRatio(opts.aspect_ratios[0])
    }
    if (opts.resolutions.length && !opts.resolutions.includes(vidResolution)) {
      setVidResolution(opts.resolutions[0])
    }
    if (validVidDurations.length && !validVidDurations.includes(vidDuration)) {
      const preferred = validVidDurations.includes(5)
        ? 5
        : validVidDurations.includes(6)
          ? 6
          : [...validVidDurations].sort((a, b) => Math.abs(a - vidDuration) - Math.abs(b - vidDuration))[0]!
      setVidDuration(preferred)
    }
    if (!opts.audio_generation && vidAudio) {
      setVidAudio(false)
    }
  }, [
    selectedVidModel,
    validVidDurations,
    vidAspectRatio,
    vidAudio,
    vidDuration,
    vidModelCode,
    vidResolution,
    vidTaskType,
  ])

  const activeVidModeMeta = useMemo(
    () => VIDEO_TASK_MODES.find((m) => m.id === vidTaskType) ?? VIDEO_TASK_MODES[0],
    [vidTaskType],
  )

  const activeVidInputSlots = useMemo<
    Array<{ role: VideoInputRole; label: string; media: 'image' | 'video' | 'audio'; required: boolean }>
  >(() => {
    const capInputs =
      selectedVidModel?.input_capabilities_by_task_type?.[vidTaskType] ?? activeVidOptions?.inputs
    if (capInputs && Object.keys(capInputs).length > 0) {
      const roleMeta: Record<
        VideoInputRole,
        { label: string; media: 'image' | 'video' | 'audio' }
      > = {
        first_frame: {
          label: vidTaskType === 'first_last_frame_to_video' ? '起始首帧' : '首帧画面',
          media: 'image',
        },
        last_frame: { label: '落幅尾帧', media: 'image' },
        reference_video: {
          label:
            vidTaskType === 'video_edit'
              ? '源视频片段'
              : vidTaskType === 'video_extend'
                ? '待续写视频'
                : '参考视频（可选）',
          media: 'video',
        },
        reference_image: {
          label: vidTaskType === 'video_edit' ? '替换元素图（可选）' : '主体参考图',
          media: 'image',
        },
        reference_audio: { label: '参考音频（可选）', media: 'audio' },
      }
      const order: VideoInputRole[] = [
        'first_frame',
        'last_frame',
        'reference_video',
        'reference_image',
        'reference_audio',
      ]
      const dynamicSlots = order
        .filter((r) => Boolean(capInputs[r]) && (capInputs[r]?.max_count ?? 1) > 0)
        .map((r) => ({
          role: r,
          label: roleMeta[r].label,
          media: roleMeta[r].media,
          required: Boolean(capInputs[r]?.required),
        }))
      if (dynamicSlots.length > 0) return dynamicSlots
    }
    return activeVidModeMeta.roles.map((r) => ({ ...r, required: true }))
  }, [
    activeVidModeMeta.roles,
    activeVidOptions?.inputs,
    selectedVidModel?.input_capabilities_by_task_type,
    vidTaskType,
  ])

  // Live Video Quote (`quote_token` required by `createVideoTask`)
  useEffect(() => {
    if (!selectedVidModel || !projectId || !vidPrompt.trim()) {
      setVidQuote(null)
      setVidQuoteError('')
      return undefined
    }
    const missingRequired = activeVidInputSlots.some((r) => r.required && !vidRoleAssets[r.role])
    const needsAtLeastOneRef =
      activeVidInputSlots.length > 0 &&
      !activeVidInputSlots.some((r) => r.required) &&
      !activeVidInputSlots.some((r) => Boolean(vidRoleAssets[r.role]))
    if (missingRequired || needsAtLeastOneRef) {
      setVidQuote(null)
      return undefined
    }
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const inputs = activeVidInputSlots
        .map((r, idx) => {
          const asset = vidRoleAssets[r.role]
          return asset ? { role: r.role, asset_id: asset.id, ordinal: idx } : null
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))

      const varNames = extractStudioPromptVariables(vidPrompt)
      void userApi
        .estimateVideo(
          {
            project_id: projectId,
            route_model_code: selectedVidModel.code,
            task_type: vidTaskType,
            prompt_template: vidPrompt,
            prompt_variables: varNames.map((n) => ({ name: n, value: vidVars[n] ?? '' })),
            reference_bindings: [],
            inputs,
            duration_seconds: vidDuration,
            resolution: vidResolution,
            aspect_ratio: vidAspectRatio,
            audio_mode: vidAudio ? 'generated' : 'silent',
            output_count: 1,
          },
          controller.signal,
        )
        .then((res) => {
          if (controller.signal.aborted) return
          setVidQuote({
            token: res.quote_token,
            points: res.display_points ?? res.estimated_points,
          })
          setVidQuoteError('')
        })
        .catch((err) => {
          if (controller.signal.aborted) return
          setVidQuote(null)
          setVidQuoteError(err instanceof Error ? err.message : '视频报价计算失败')
        })
    }, 260)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [
    activeVidInputSlots,
    projectId,
    selectedVidModel,
    vidAspectRatio,
    vidAudio,
    vidDuration,
    vidPrompt,
    vidResolution,
    vidRoleAssets,
    vidTaskType,
    vidVars,
  ])

  /* ---------------- 5. Unified Image + Video Tasks Stream ---------------- */
  const [imageTasks, setImageTasks] = useState<ImageTask[]>([])
  const [videoTasks, setVideoTasks] = useState<VideoTask[]>([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [activeSelection, setActiveSelection] = useState<{ kind: 'image' | 'video'; id: string } | null>(
    initialTaskId ? { kind: initialMedia === 'video' ? 'video' : 'image', id: initialTaskId } : null,
  )
  const [stageBatchIdx, setStageBatchIdx] = useState(0)
  const hydratedImageTaskDetailIdsRef = useRef<Set<string>>(new Set())

  const upsertImageTask = useCallback((next: ImageTask) => {
    setImageTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === next.id)
      if (idx === -1) return [next, ...prev]
      const copy = [...prev]
      copy[idx] = { ...copy[idx], ...next, results: next.results?.length ? next.results : copy[idx].results }
      return copy
    })
  }, [])

  const upsertVideoTask = useCallback((next: VideoTask) => {
    setVideoTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === next.id)
      if (idx === -1) return [next, ...prev]
      const copy = [...prev]
      copy[idx] = { ...copy[idx], ...next }
      return copy
    })
  }, [])

  const loadAllTasks = useCallback(async () => {
    if (!projectId) return
    hydratedImageTaskDetailIdsRef.current.clear()
    setTasksLoading(true)
    try {
      const [imgRes, vidRes] = await Promise.allSettled([
        userApi.listHistoryTasks({ project_id: projectId }),
        app.featureFlags.video_creation
          ? userApi.listVideoTasks({ project_id: projectId, limit: 30 }).then((r) => r.items)
          : Promise.resolve([] as VideoTask[]),
      ])
      const imgs = imgRes.status === 'fulfilled' ? imgRes.value : []
      const vids = vidRes.status === 'fulfilled' ? vidRes.value : []
      setImageTasks(imgs)
      setVideoTasks(vids)

      setActiveSelection((curr) => {
        if (curr) {
          if (imgs.some((i) => i.id === curr.id)) return { kind: 'image', id: curr.id }
          if (vids.some((v) => v.id === curr.id)) return { kind: 'video', id: curr.id }
        }
        const merged = [
          ...imgs.map((i) => ({ kind: 'image' as const, id: i.id, t: i.created_at || '' })),
          ...vids.map((v) => ({ kind: 'video' as const, id: v.id, t: v.created_at || '' })),
        ].sort((a, b) => b.t.localeCompare(a.t))
        return merged[0] ? { kind: merged[0].kind, id: merged[0].id } : null
      })
    } finally {
      setTasksLoading(false)
    }
  }, [app.featureFlags.video_creation, projectId])

  useEffect(() => {
    void loadAllTasks()
  }, [loadAllTasks])

  // Fetch full detail once for selected succeeded (or deep-linked missing) image task when result URLs are not yet hydrated
  const selectedImageTask =
    activeSelection?.kind === 'image'
      ? imageTasks.find((t) => t.id === activeSelection.id)
      : undefined
  const selectedImageTaskNeedsDetail =
    activeSelection?.kind === 'image' &&
    (!selectedImageTask ||
      (selectedImageTask.status === 'succeeded' &&
        (!selectedImageTask.results?.length || !selectedImageTask.results[0]?.url)))

  useEffect(() => {
    if (activeSelection?.kind !== 'image' || !selectedImageTaskNeedsDetail) return undefined
    const taskId = activeSelection.id
    if (hydratedImageTaskDetailIdsRef.current.has(taskId)) return undefined
    hydratedImageTaskDetailIdsRef.current.add(taskId)

    let cancelled = false
    void userApi
      .getTask(taskId)
      .then((detail) => {
        if (!cancelled) upsertImageTask(detail)
      })
      .catch(() => {
        hydratedImageTaskDetailIdsRef.current.delete(taskId)
      })
    return () => {
      cancelled = true
    }
  }, [activeSelection, selectedImageTaskNeedsDetail, upsertImageTask])

  // Real-time SSE + Active Task Polling (Zero Scroll Jumping!)
  useEffect(() => {
    if (!token || !projectId) return undefined
    let imgSource: EventSource | null = null
    let vidSource: EventSource | null = null

    try {
      imgSource = new EventSource(userApi.taskStreamUrl(token, projectId))
      imgSource.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data) as { id?: string; task_id?: string }
          const tid = payload.id || payload.task_id
          if (tid) {
            void userApi.getTask(tid).then(upsertImageTask).catch(() => undefined)
          }
        } catch {
          // ignore heartbeat
        }
      }
    } catch {
      // fallback to poll below
    }

    if (app.featureFlags.video_creation) {
      try {
        vidSource = new EventSource(userApi.videoTaskStreamUrl(token, projectId))
        vidSource.addEventListener('task', (ev) => {
          try {
            const payload = JSON.parse((ev as MessageEvent).data) as { id?: string }
            if (payload.id) {
              void userApi.getVideoTask(payload.id).then(upsertVideoTask).catch(() => undefined)
            }
          } catch {
            // ignore
          }
        })
      } catch {
        // ignore
      }
    }

    return () => {
      imgSource?.close()
      vidSource?.close()
    }
  }, [app.featureFlags.video_creation, projectId, token, upsertImageTask, upsertVideoTask])

  // Reliable poll while any task is queued/running
  useEffect(() => {
    const runningImgs = imageTasks.filter((t) => isImageActive(t.status))
    const runningVids = videoTasks.filter((t) => isVideoActive(t.status))
    if (runningImgs.length === 0 && runningVids.length === 0) return undefined

    const timer = window.setInterval(() => {
      for (const it of runningImgs) {
        void userApi
          .getTask(it.id)
          .then((detail) => {
            upsertImageTask(detail)
            if (!isImageActive(detail.status)) void app.refreshAccount()
          })
          .catch(() => undefined)
      }
      for (const vt of runningVids) {
        void userApi
          .getVideoTask(vt.id)
          .then((detail) => {
            upsertVideoTask(detail)
            if (!isVideoActive(detail.status)) void app.refreshAccount()
          })
          .catch(() => undefined)
      }
    }, 2800)

    return () => window.clearInterval(timer)
  }, [app, imageTasks, upsertImageTask, upsertVideoTask, videoTasks])

  /* ---------------- 6. Merged Chronological Stream ---------------- */
  const unifiedStream = useMemo<UnifiedCreationItem[]>(() => {
    const imgs: UnifiedCreationItem[] = imageTasks.map((t) => ({
      kind: 'image',
      id: t.id,
      createdAt: t.created_at || '',
      image: t,
    }))
    const vids: UnifiedCreationItem[] = videoTasks.map((t) => ({
      kind: 'video',
      id: t.id,
      createdAt: t.created_at || '',
      video: t,
    }))
    return [...imgs, ...vids].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [imageTasks, videoTasks])

  const filteredHistoryStream = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    return unifiedStream.filter((item) => {
      if (historyFilter === 'image' && item.kind !== 'image') return false
      if (historyFilter === 'video' && item.kind !== 'video') return false
      if (historyFilter === 'failed') {
        const failed =
          item.kind === 'image' ? isImageFailed(item.image.status) : isVideoFailed(item.video.status)
        if (!failed) return false
      }
      if (q) {
        const hay =
          item.kind === 'image'
            ? `${item.image.prompt} ${item.image.title} ${item.image.route_model_name || item.image.route_model_code || ''}`
            : `${item.video.prompt_template || ''} ${item.video.route_model_code || ''}`
        if (!hay.toLowerCase().includes(q)) return false
      }
      return true
    })
  }, [historyFilter, historySearch, unifiedStream])

  const activeItem: UnifiedCreationItem | null = useMemo(() => {
    if (!activeSelection) return unifiedStream[0] ?? null
    return (
      unifiedStream.find((i) => i.kind === activeSelection.kind && i.id === activeSelection.id) ??
      unifiedStream[0] ??
      null
    )
  }, [activeSelection, unifiedStream])

  const activeVideoUrls = useResolvedVideoUrls(
    activeItem?.kind === 'video' ? activeItem.video : null,
    token,
  )

  /* ---------------- 7. Modal States (Asset Picker, Inspector, Lightbox) ---------------- */
  const [assetPickerState, setAssetPickerState] = useState<
    | null
    | { target: 'image_ref' }
    | { target: 'video_role'; role: VideoInputRole; media: 'image' | 'video' | 'audio' }
  >(null)
  const [inspectorRecord, setInspectorRecord] = useState<StudioInspectorRecord | null>(null)
  const [lightboxState, setLightboxState] = useState<{ slides: StudioLightboxSlide[]; index: number } | null>(null)

  /* ---------------- 8. Actions: Upload, Submit, Retry, Reuse, Inspector ---------------- */
  const handleImageFilesUpload = async (files: FileList | File[] | null) => {
    if (!files || !projectId) return
    const list = Array.from(files).slice(0, Math.max(0, imgMaxRefs - imgReferences.length))
    if (!list.length) return
    setImgUploading(true)
    try {
      const uploaded: ReferenceAsset[] = []
      for (const file of list) {
        const ref = await userApi.uploadReferenceAsset(file, projectId, { accessToken: token })
        uploaded.push(ref)
      }
      setImgReferences((prev) => [...prev, ...uploaded].slice(0, imgMaxRefs))
      app.notify('success', `已载入 ${uploaded.length} 张参考图`)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '参考图上传失败')
    } finally {
      setImgUploading(false)
      if (imgFileInputRef.current) imgFileInputRef.current.value = ''
    }
  }

  const handleVideoRoleFileUpload = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file || !projectId) return
    const role = pendingVidRoleRef.current
    setVidUploadingRole(role)
    try {
      const asset = await uploadMediaAssetFile(file, projectId)
      setVidRoleAssets((prev) => ({ ...prev, [role]: asset }))
      app.notify('success', '视频参考素材已上传就绪')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '素材上传失败')
    } finally {
      setVidUploadingRole(null)
      if (vidFileInputRef.current) vidFileInputRef.current.value = ''
    }
  }

  const handleSubmitImage = async () => {
    const finalPrompt = resolveStudioPromptText(imgPrompt, imgVars).trim()
    if (finalPrompt.length < 2) {
      app.notify('warn', '请输入画面创作提示词')
      return
    }
    if (!selectedImgModel || !projectId) return
    setImgSubmitting(true)
    try {
      const sizeModes = selectedImgModel.size_modes?.length ? selectedImgModel.size_modes : ['ratio']
      const useRatioMode = sizeModes.includes('ratio')
      const pixelFallback = selectedImgModel.pixel_sizes?.[0]
      const supportedRes = selectedImgModel.base_resolution ?? []
      const resolvedBaseRes = supportedRes.length
        ? supportedRes.includes(imgResolution)
          ? imgResolution
          : supportedRes[0]
        : useRatioMode
          ? imgResolution && imgResolution !== 'auto'
            ? imgResolution
            : '1k'
          : undefined
      const created = await userApi.createTask({
        project_id: projectId,
        prompt: finalPrompt,
        task_type: imgTaskType,
        ...(selectedImgModel.native_image_profile
          ? { operation: imgTaskType === 'image_edit' ? 'edit' : 'generate' }
          : {}),
        route_model_code: selectedImgModel.code,
        model_group: selectedImgModel.code,
        size_mode: useRatioMode ? 'ratio' : pixelFallback ? 'pixel' : 'auto',
        aspect_ratio: useRatioMode ? imgAspectRatio : pixelFallback || imgAspectRatio,
        base_resolution: resolvedBaseRes,
        quality: imgQuality,
        output_format: imgFormat,
        image_count: imgCount,
        reference_asset_ids: imgSupportsRefs ? imgReferences.map((r) => r.id) : [],
      })
      upsertImageTask(created)
      setActiveSelection({ kind: 'image', id: created.id })
      setStageBatchIdx(0)
      setRightTab('stage')
      window.history.replaceState(
        window.history.state,
        '',
        `#${userHashForRoute('genpic', { media: 'image', taskId: created.id })}`,
      )
      void app.refreshAccount()
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '发起图片创作失败')
    } finally {
      setImgSubmitting(false)
    }
  }

  const handleSubmitVideo = async () => {
    if (!vidPrompt.trim()) {
      app.notify('warn', '请输入视频画面与运镜提示词')
      return
    }
    if (!selectedVidModel || !projectId) return
    const missingRole = activeVidInputSlots.find((r) => r.required && !vidRoleAssets[r.role])
    if (missingRole) {
      app.notify('warn', `请先添加「${missingRole.label}」素材`)
      return
    }
    if (
      activeVidInputSlots.length > 0 &&
      !activeVidInputSlots.some((r) => r.required) &&
      !activeVidInputSlots.some((r) => Boolean(vidRoleAssets[r.role]))
    ) {
      app.notify('warn', '请至少添加一项多模态参考素材（参考图 / 视频 / 音频）')
      return
    }
    if (!vidQuote?.token) {
      app.notify('warn', vidQuoteError || '正在锁定视频算力报价，请稍候片刻')
      return
    }
    setVidSubmitting(true)
    try {
      const inputs = activeVidInputSlots
        .map((r, idx) => {
          const asset = vidRoleAssets[r.role]
          return asset ? { role: r.role, asset_id: asset.id, ordinal: idx } : null
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
      const varNames = extractStudioPromptVariables(vidPrompt)
      const created = await userApi.createVideoTask({
        project_id: projectId,
        route_model_code: selectedVidModel.code,
        task_type: vidTaskType,
        prompt_template: vidPrompt,
        prompt_variables: varNames.map((n) => ({ name: n, value: vidVars[n] ?? '' })),
        reference_bindings: [],
        inputs,
        duration_seconds: vidDuration,
        resolution: vidResolution,
        aspect_ratio: vidAspectRatio,
        audio_mode: vidAudio ? 'generated' : 'silent',
        output_count: 1,
        quote_token: vidQuote.token,
      })
      upsertVideoTask(created)
      setActiveSelection({ kind: 'video', id: created.id })
      setRightTab('stage')
      window.history.replaceState(
        window.history.state,
        '',
        `#${userHashForRoute('genpic', { media: 'video', taskId: created.id })}`,
      )
      void app.refreshAccount()
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '发起视频创作失败')
    } finally {
      setVidSubmitting(false)
    }
  }

  const reuseCreationItem = (item: UnifiedCreationItem) => {
    if (item.kind === 'image') {
      const t = item.image
      setMediaMode('image')
      setImgPrompt(t.prompt || '')
      if (t.route_model_code || t.model_group) {
        setImgModelCode(t.route_model_code || t.model_group)
      }
      if (t.aspect_ratio) setImgAspectRatio(t.aspect_ratio)
      if (t.base_resolution) setImgResolution(t.base_resolution)
      if (t.quality) setImgQuality(t.quality)
      if (t.output_format) setImgFormat(t.output_format)
      if (t.image_count) setImgCount(t.image_count)
      if (t.reference_assets?.length) setImgReferences(t.reference_assets)
      app.notify('success', '已将图片创作参数完整载入左侧工作台')
    } else {
      const v = item.video
      setMediaMode('video')
      if (v.route_model_code) setVidModelCode(v.route_model_code)
      if (v.task_type) setVidTaskType(v.task_type as VideoTaskType)
      setVidPrompt(v.prompt_template || '')
      if (v.aspect_ratio) setVidAspectRatio(v.aspect_ratio)
      if (v.resolution) setVidResolution(v.resolution)
      if (v.duration_seconds) setVidDuration(v.duration_seconds)
      setVidAudio(v.audio_mode === 'generated')
      app.notify('success', '已将视频创作参数完整载入左侧工作台')
    }
    setInspectorRecord(null)
  }

  const [cancellingTaskIds, setCancellingTaskIds] = useState<Set<string>>(() => new Set())
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now())

  useEffect(() => {
    const hasActive =
      imageTasks.some((t) => isImageActive(t.status)) ||
      videoTasks.some((v) => isVideoActive(v.status))
    if (!hasActive) return undefined
    setNowTickMs(Date.now())
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [imageTasks, videoTasks])

  const cancelCreationItem = async (item: UnifiedCreationItem) => {
    const key = `${item.kind}:${item.id}`
    setCancellingTaskIds((prev) => {
      const next = new Set(prev)
      next.add(key)
      return next
    })
    try {
      if (item.kind === 'image') {
        const cancelled = await userApi.cancelTask(item.image.id)
        upsertImageTask(cancelled)
      } else {
        const cancelled = await userApi.cancelVideoTask(item.video.id)
        upsertVideoTask(cancelled)
      }
      void app.refreshAccount()
      app.notify('success', '已取消任务，排队预留积分已原路退回')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '取消任务失败')
    } finally {
      setCancellingTaskIds((prev) => {
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }
  }

  const retryCreationItem = async (item: UnifiedCreationItem) => {
    try {
      if (item.kind === 'image') {
        const retried = await userApi.retryTask(item.image.id)
        upsertImageTask(retried)
        setActiveSelection({ kind: 'image', id: retried.id })
      } else {
        const retried = await userApi.retryVideoTask(item.video.id)
        upsertVideoTask(retried)
        setActiveSelection({ kind: 'video', id: retried.id })
      }
      setRightTab('stage')
      setInspectorRecord(null)
      app.notify('success', '已重新发起生成任务')
      void app.refreshAccount()
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '重试任务失败')
    }
  }

  const deleteHistoryItem = async (item: UnifiedCreationItem) => {
    try {
      if (item.kind === 'image') {
        await userApi.hideTaskHistory(item.image.id)
        setImageTasks((prev) => prev.filter((t) => t.id !== item.image.id))
      } else {
        await userApi.hideVideoTaskHistory(item.video.id)
        setVideoTasks((prev) => prev.filter((t) => t.id !== item.video.id))
      }
      setInspectorRecord(null)
      app.notify('success', '已移除该条创作记录')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '删除记录失败')
    }
  }

  const clearAllFailedHistory = async () => {
    try {
      const [r1, r2] = await Promise.allSettled([
        userApi.clearFailedTaskHistory({ project_id: projectId }),
        app.featureFlags.video_creation
          ? userApi.clearFailedVideoTaskHistory({ project_id: projectId })
          : Promise.resolve({ hidden_count: 0 }),
      ])
      const c1 = r1.status === 'fulfilled' ? r1.value.hidden_count : 0
      const c2 = r2.status === 'fulfilled' ? r2.value.hidden_count : 0
      await loadAllTasks()
      app.notify('success', `已清理 ${c1 + c2} 条未完成记录`)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '清理失败记录出错')
    }
  }

  const openInspectorForItem = async (item: UnifiedCreationItem) => {
    if (item.kind === 'image') {
      let t = item.image
      if (t.status === 'succeeded' && (!t.results?.length || !t.results[0]?.url)) {
        try {
          t = await userApi.getTask(t.id)
          upsertImageTask(t)
        } catch {
          // use cached
        }
      }
      const outputs = (t.results ?? [])
        .filter((r) => Boolean(r.url || r.download_url))
        .map((r: ImageResult) => ({
          id: r.id,
          mediaType: 'image' as const,
          previewUrl: userApi.imageAssetUrl(r.url || r.download_url || '', token),
          downloadUrl: userApi.imageAssetUrl(r.download_url || r.url || '', token),
          width: r.width,
          height: r.height,
          formatLabel: (r.output_format || t.output_format || 'PNG').toUpperCase(),
        }))
      const refs = (t.reference_assets ?? [])
        .filter((ra) => Boolean(ra.preview_url || ra.download_url))
        .map((ra) => ({
          id: ra.id,
          name: ra.display_name || ra.name,
          url: userApi.imageAssetUrl(ra.preview_url || ra.download_url || '', token),
        }))

      setInspectorRecord({
        id: t.id,
        taskId: t.id,
        assetId: outputs[0]?.id,
        context: 'owned',
        mediaType: 'image',
        title: t.title || (t.prompt ? t.prompt.slice(0, 26) : '图片创作任务'),
        statusLabel: isImageActive(t.status) ? '合成中' : isImageFailed(t.status) ? '生成未完成' : '已完成',
        statusTone: isImageActive(t.status) ? 'running' : isImageFailed(t.status) ? 'failed' : 'success',
        prompt: t.prompt || '',
        modelName: t.route_model_name || t.route_model_code || t.abstract_model || t.model_group,
        taskModeLabel: t.task_type === 'image_edit' ? '多参考图融合生图' : '光学文生图',
        aspectRatio: t.aspect_ratio || '1:1',
        resolutionLabel: t.base_resolution?.toUpperCase() || t.requested_size || '自适应',
        costPoints: t.actual_points || t.estimate_points,
        createdAtLabel: formatShortTime(t.created_at),
        projectName: projects.selectedProject?.name || '默认项目',
        outputs,
        references: refs,
        failureReason: friendlyErrorText(t.error_message || t.failure_reason),
      })
    } else {
      const v = item.video
      const assetId = v.items?.find((i) => i.result_asset_id)?.result_asset_id
      let previewUrl = ''
      let posterUrl = ''
      if (assetId) {
        const [pRes, postRes] = await Promise.allSettled([
          userApi.getMediaAssetAccess(assetId, 'preview'),
          userApi.getMediaAssetAccess(assetId, 'poster'),
        ])
        if (pRes.status === 'fulfilled') previewUrl = userApi.mediaAssetUrl(pRes.value.url, token)
        if (postRes.status === 'fulfilled') posterUrl = userApi.mediaAssetUrl(postRes.value.url, token)
      }
      const downloadUrl = assetId
        ? userApi.mediaAssetContentUrl(assetId, 'download', token)
        : previewUrl
      setInspectorRecord({
        id: v.id,
        taskId: v.id,
        assetId,
        context: 'owned',
        mediaType: 'video',
        title: v.prompt_template?.slice(0, 26) || '视频创作任务',
        statusLabel: isVideoActive(v.status) ? '合成中' : isVideoFailed(v.status) ? '未完成' : '已完成',
        statusTone: isVideoActive(v.status) ? 'running' : isVideoFailed(v.status) ? 'failed' : 'success',
        prompt: v.prompt_template || '',
        modelName: v.route_model_code || '视频路由模型',
        taskModeLabel: VIDEO_TASK_MODES.find((m) => m.id === v.task_type)?.label || v.task_type,
        aspectRatio: v.aspect_ratio || '16:9',
        resolutionLabel: (v.resolution || '720P').toUpperCase(),
        costPoints: v.actual_points || v.estimated_points,
        createdAtLabel: formatShortTime(v.created_at),
        projectName: projects.selectedProject?.name || '默认项目',
        outputs:
          previewUrl || downloadUrl
            ? [
                {
                  id: assetId || v.id,
                  mediaType: 'video',
                  previewUrl,
                  downloadUrl,
                  posterUrl,
                  durationSec: v.duration_seconds,
                  formatLabel: 'MP4',
                },
              ]
            : [],
        failureReason: friendlyErrorText(
          v.items?.find((i) => i.error_message)?.error_message || v.progress_message,
        ),
      })
    }
  }

  const pushAssetToCanvas = async (assetId?: string, title?: string) => {
    if (!assetId || !projectId) return
    try {
      const canvases = await userApi.listCanvases({ project_id: projectId })
      let target: CreativeCanvas
      if (canvases.length > 0) {
        target = canvases[0]
      } else {
        target = await userApi.createCanvas({
          project_id: projectId,
          name: `多模态创作画布 ${new Date().toLocaleDateString('zh-CN')}`,
          template: 'blank',
        })
      }
      const existingNodes = Array.isArray(target.document.nodes) ? target.document.nodes : []
      const newNode = {
        id: `node_${crypto.randomUUID().slice(0, 8)}`,
        type: 'image_v2' as const,
        asset_id: assetId,
        position: { x: 140 + existingNodes.length * 48, y: 140 + existingNodes.length * 32 },
        size: { width: 300, height: 240 },
        payload: { name: title || '导入图像' },
      }
      await userApi.saveCanvasDocument(target.id, target.revision, {
        ...target.document,
        schema_version: 1,
        nodes: [...existingNodes, newNode],
      })
      setInspectorRecord(null)
      app.notify('success', `已推入画布「${target.name}」`)
      window.location.hash = userHashForRoute('creative-canvas', { canvasId: target.id })
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '推入画布失败')
    }
  }

  /* ---------------- 9. Derived Active Stage Props ---------------- */
  const imgSupportedRatios = useMemo(() => {
    const raw = selectedImgModel?.aspect_ratios?.length
      ? selectedImgModel.aspect_ratios
      : imgCap?.aspect_ratios?.length
        ? imgCap.aspect_ratios
        : ['1:1', '16:9', '9:16', '4:3', '3:4']
    return raw
  }, [imgCap?.aspect_ratios, selectedImgModel?.aspect_ratios])

  const imgResolutionOptions = useMemo(() => {
    const list = selectedImgModel?.base_resolution ?? []
    return list.map((r) => ({ value: r, label: r.toUpperCase() + ' 超清档位' }))
  }, [selectedImgModel?.base_resolution])

  const imgQualityOptions = useMemo(() => {
    const list = selectedImgModel?.qualities ?? ['auto']
    const labels: Record<string, string> = {
      auto: '自动智能画质',
      high: '高精商业精绘 (High)',
      medium: '标准均衡画质 (Medium)',
      low: '极速草图预览 (Low)',
      hd: '超清细节增强 (HD)',
      standard: '标准画质 (Standard)',
    }
    return list.map((q) => ({ value: q, label: labels[q.toLowerCase()] || q.toUpperCase() }))
  }, [selectedImgModel?.qualities])

  const imgFormatOptions = useMemo(() => {
    const list = selectedImgModel?.output_format?.length
      ? selectedImgModel.output_format
      : ['png', 'jpeg', 'webp']
    return list.map((f: string) => ({ value: f, label: f.toUpperCase() }))
  }, [selectedImgModel?.output_format])

  const maxBatchCount = Math.max(1, Math.min(selectedImgModel?.max_output_image_count || 4, 6))
  const failedCount = unifiedStream.filter((i) =>
    i.kind === 'image' ? isImageFailed(i.image.status) : isVideoFailed(i.video.status),
  ).length

  const activeImageOutputs = useMemo(() => {
    if (activeItem?.kind !== 'image') return []
    return (activeItem.image.results ?? []).filter((r) => Boolean(r.url || r.download_url))
  }, [activeItem])

  const currentStageImage = activeImageOutputs[stageBatchIdx] ?? activeImageOutputs[0]
  const currentStageImageUrl = currentStageImage
    ? userApi.imageAssetUrl(currentStageImage.url || currentStageImage.download_url || '', token)
    : undefined

  return (
    <div
      data-studio-creation-workbench
      className="grid min-h-[calc(100dvh-88px)] w-full grid-cols-1 gap-5 pb-6 lg:grid-cols-[400px_minmax(0,1fr)] xl:grid-cols-[416px_minmax(0,1fr)]"
    >
      {/* =====================================================================
       * LEFT COLUMN: UNIFIED PARAMETER CONSOLE (STRICTLY ISOLATED COLUMN 1!)
       * =================================================================== */}
      <aside
        data-studio-left-console
        className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] shadow-sm lg:max-h-[calc(100dvh-96px)] lg:sticky lg:top-4"
      >
        {/* Top Console Header + Spring Mode Switcher */}
        <div className="border-b border-[var(--u-border)] px-5 pt-4 pb-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-sm font-bold text-[var(--u-text)]">多模态创作参数</h1>
              <p className="text-[11px] text-[var(--u-muted)]">
                {mediaMode === 'image'
                  ? `图片生成 · ${imgTaskType === 'image_edit' ? '多参考图融合' : '文生图'}`
                  : `视频生成 · ${activeVidModeMeta.label}`}
              </p>
            </div>
            <span
              className={cn(
                'rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                mediaMode === 'video'
                  ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                  : 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]',
              )}
            >
              {mediaMode === 'image'
                ? imgEstimatePoints
                  ? pointsText(imgEstimatePoints)
                  : '实时计价'
                : vidQuote?.points
                  ? pointsText(vidQuote.points)
                  : '输入后计价'}
            </span>
          </div>

          {/* Segmented Mode Switcher (ONLY switches Left Form, NEVER affects Right Stage!) */}
          <div
            role="tablist"
            aria-label="创作模态切换"
            className="grid grid-cols-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1"
          >
            {(
              [
                { id: 'image' as const, label: '图片生成', Icon: ImageIcon },
                { id: 'video' as const, label: '视频生成', Icon: Film },
              ]
            ).map(({ id, label, Icon }) => {
              const active = mediaMode === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchLeftMode(id)}
                  className={cn(
                    'relative flex h-9 items-center justify-center gap-2 rounded-xl text-xs font-bold transition-colors',
                    active ? 'text-zinc-950' : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="studioWorkbenchModePill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className={cn(
                        'absolute inset-0 rounded-xl shadow-sm',
                        id === 'video' ? 'bg-cyan-400' : 'bg-amber-400',
                      )}
                    />
                  ) : null}
                  <Icon size={14} className="relative z-10" />
                  <span className="relative z-10">{label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Scrollable Mode-Specific Parameter Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <AnimatePresence mode="wait" initial={false}>
            {mediaMode === 'image' ? (
              <motion.div
                key="image-console-form"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-5"
              >
                {/* 1. Fixed-Height Multi-Platform Model Group Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-xs font-semibold text-[var(--u-text-2)]">生成模型</span>
                    <span className="font-mono text-[11px] text-[var(--u-faint)]">
                      {imgCap?.model_groups.length ?? 0} 款可用
                    </span>
                  </div>
                  <StudioModelPicker
                    options={(imgCap?.model_groups ?? []).map((m) => {
                      const refCap = describeImageModelReferenceCapability(m)
                      return {
                        code: m.code,
                        name: m.name,
                        description: m.description,
                        icon_key: m.icon_key,
                        icon_svg: m.icon_svg,
                        group_codes: m.group_codes,
                        minimum_points: m.minimum_points,
                        display_points: m.display_points,
                        capabilityBadge: {
                          label: refCap.badgeLabel,
                          tone: refCap.tone,
                        },
                      }
                    })}
                    groups={imgCap?.route_model_groups}
                    value={selectedImgModel?.code ?? ''}
                    onChange={setImgModelCode}
                  />
                </div>

                {/* 2. Clean-Slate Prompt Composer + Centered Full-Width Modal */}
                <StudioPromptComposer
                  value={imgPrompt}
                  onChange={setImgPrompt}
                  variables={imgVars}
                  onVariableChange={(k, v) => setImgVars((prev) => ({ ...prev, [k]: v }))}
                  allowReferenceControls={imgSupportsRefs}
                  references={
                    imgSupportsRefs
                      ? imgReferences.map((r) => ({
                          id: r.id,
                          name: r.display_name || r.name,
                          previewUrl: userApi.imageAssetUrl(r.preview_url || r.download_url || '', token),
                        }))
                      : []
                  }
                  onRequestAddReference={
                    imgSupportsRefs ? () => setAssetPickerState({ target: 'image_ref' }) : undefined
                  }
                  onPasteFiles={imgSupportsRefs ? (files) => void handleImageFilesUpload(files) : undefined}
                  mediaType="image"
                  routeModelCode={selectedImgModel?.code}
                />

                {/* 3. Uniform 1:1 Reference Image Upload & Asset Picker */}
                {imgSupportsRefs ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-xs font-semibold text-[var(--u-text-2)]">
                        参考图融合编辑
                      </span>
                      <span className="font-mono text-[11px] text-[var(--u-faint)]">
                        {imgReferences.length} / {imgMaxRefs}
                      </span>
                    </div>

                    <input
                      ref={imgFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      multiple
                      hidden
                      onChange={(e) => void handleImageFilesUpload(e.target.files)}
                    />

                    <div className="grid grid-cols-4 gap-2.5">
                      {imgReferences.map((ref, idx) => {
                        const refUrl = userApi.imageAssetUrl(
                          ref.preview_url || ref.download_url || '',
                          token,
                        )
                        return (
                          <div
                            key={ref.id}
                            data-studio-ref-tile
                            className="group relative aspect-square w-full overflow-hidden rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)]"
                          >
                            <img
                              src={refUrl}
                              alt={ref.display_name || ref.name}
                              onClick={() =>
                                setLightboxState({
                                  slides: imgReferences.map((r) => ({
                                    id: r.id,
                                    url: userApi.imageAssetUrl(r.preview_url || r.download_url || '', token),
                                    title: r.display_name || r.name,
                                  })),
                                  index: idx,
                                })
                              }
                              className="h-full w-full cursor-zoom-in object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <button
                              type="button"
                              aria-label={`移除参考图 ${idx + 1}`}
                              onClick={() =>
                                setImgReferences((prev) => prev.filter((item) => item.id !== ref.id))
                              }
                              className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-rose-500"
                            >
                              <X size={11} />
                            </button>
                          </div>
                        )
                      })}

                      {imgReferences.length < imgMaxRefs ? (
                        <>
                          <button
                            type="button"
                            disabled={imgUploading}
                            onClick={() => imgFileInputRef.current?.click()}
                            className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-surface-2)] text-[var(--u-muted)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)] disabled:opacity-50"
                          >
                            {imgUploading ? (
                              <Loader2 size={16} className="animate-spin text-amber-400" />
                            ) : (
                              <Upload size={16} />
                            )}
                            <span className="text-[11px] font-medium">
                              {imgUploading ? '上传中' : '本地上传'}
                            </span>
                          </button>

                          {imgReferences.length + 1 <= imgMaxRefs ? (
                            <button
                              type="button"
                              onClick={() => setAssetPickerState({ target: 'image_ref' })}
                              className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-surface-2)] text-[var(--u-muted)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)]"
                            >
                              <FolderOpen size={16} />
                              <span className="text-[11px] font-medium">从资产选</span>
                            </button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* 4. Aspect Ratio Radio Cards with Spring Active Border */}
                <div className="space-y-2">
                  <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                    画幅比例
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {imgSupportedRatios.map((ratio) => {
                      const active = imgAspectRatio === ratio
                      const box = ratioDimensionsBox(ratio)
                      return (
                        <motion.button
                          key={ratio}
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => setImgAspectRatio(ratio)}
                          className={cn(
                            'relative flex h-14 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-colors',
                            active
                              ? 'border-transparent text-[var(--u-accent-text)] font-bold'
                              : 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]',
                          )}
                        >
                          {active ? (
                            <motion.span
                              layoutId="studioImageRatioHighlight"
                              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                              className="pointer-events-none absolute inset-0 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)]"
                            />
                          ) : null}
                          <span
                            style={{ width: box.w, height: box.h }}
                            className={cn(
                              'relative z-10 rounded-[3px] border',
                              active ? 'border-amber-400 bg-amber-400/20' : 'border-current opacity-65',
                            )}
                          />
                          <span className="relative z-10 font-mono text-[11px]">{ratio}</span>
                        </motion.button>
                      )
                    })}
                  </div>
                </div>

                {/* 5. Resolution / Quality / Format Animated Dropdowns */}
                <div className="grid grid-cols-2 gap-3">
                  {imgResolutionOptions.length > 0 ? (
                    <div className="space-y-1.5">
                      <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                        输出分辨率
                      </span>
                      <PrismSelect
                        ariaLabel="输出分辨率"
                        value={imgResolution}
                        options={imgResolutionOptions}
                        onValueChange={setImgResolution}
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                        渲染画质
                      </span>
                      <PrismSelect
                        ariaLabel="渲染画质"
                        value={imgQuality}
                        options={imgQualityOptions}
                        onValueChange={setImgQuality}
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                      图片格式
                    </span>
                    <PrismSelect
                      ariaLabel="图片格式"
                      value={imgFormat}
                      options={imgFormatOptions}
                      onValueChange={setImgFormat}
                    />
                  </div>
                </div>

                {/* 6. Output Count Presets & Tactile Stepper */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-xs font-semibold text-[var(--u-text-2)]">生成张数</span>
                    <span className="font-mono text-[11px] text-[var(--u-faint)]">
                      单次上限 {maxBatchCount} 张
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1">
                      {[1, 2, 3, 4]
                        .filter((n) => n <= maxBatchCount)
                        .map((n) => {
                          const active = imgCount === n
                          return (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setImgCount(n)}
                              className={cn(
                                'relative h-8 rounded-lg font-mono text-xs font-bold transition-colors',
                                active
                                  ? 'text-zinc-950'
                                  : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                              )}
                            >
                              {active ? (
                                <motion.span
                                  layoutId="studioImgCountPill"
                                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                                  className="absolute inset-0 rounded-lg bg-amber-400 shadow-sm"
                                />
                              ) : null}
                              <span className="relative z-10">{n} 张</span>
                            </button>
                          )
                        })}
                    </div>

                    <div className="inline-flex h-10 items-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-1">
                      <button
                        type="button"
                        aria-label="减少张数"
                        disabled={imgCount <= 1}
                        onClick={() => setImgCount((c) => Math.max(1, c - 1))}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)] disabled:opacity-35"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-7 text-center font-mono text-xs font-bold tabular-nums text-[var(--u-text)]">
                        {imgCount}
                      </span>
                      <button
                        type="button"
                        aria-label="增加张数"
                        disabled={imgCount >= maxBatchCount}
                        onClick={() => setImgCount((c) => Math.min(maxBatchCount, c + 1))}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)] disabled:opacity-35"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            ) : (
              /* ==============================================================
               * VIDEO MODE FORM (Inside Left Column ONLY!)
               * ============================================================ */
              <motion.div
                key="video-console-form"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-5"
              >
                {/* 1. Video Model Group Picker */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-xs font-semibold text-[var(--u-text-2)]">视频模型</span>
                    <span className="font-mono text-[11px] text-[var(--u-faint)]">
                      {vidCap?.model_groups.length ?? 0} 款可用
                    </span>
                  </div>
                  <StudioModelPicker
                    accent="cyan"
                    options={(vidCap?.model_groups ?? []).map((m) => {
                      const ext = m as { icon_key?: string; icon_svg?: string; group_codes?: string[] }
                      const vCap = describeVideoModelReferenceCapability(m)
                      return {
                        code: m.code,
                        name: m.name,
                        description: m.description,
                        icon_key: ext.icon_key,
                        icon_svg: ext.icon_svg,
                        group_codes: ext.group_codes,
                        minimum_points: m.minimum_points,
                        capabilityBadge: {
                          label: vCap.badgeLabel,
                          tone: vCap.tone,
                        },
                      }
                    })}
                    groups={vidCap?.route_model_groups}
                    value={selectedVidModel?.code ?? ''}
                    onChange={setVidModelCode}
                  />
                </div>

                {/* 2. Video Pipeline Mode Selector */}
                <div className="space-y-2">
                  <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                    视频生成方式
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {VIDEO_TASK_MODES.filter(
                      (m) => !selectedVidModel || selectedVidModel.task_types.includes(m.id),
                    ).map((vm) => {
                      const active = vidTaskType === vm.id
                      return (
                        <button
                          key={vm.id}
                          type="button"
                          onClick={() => setVidTaskType(vm.id)}
                          className={cn(
                            'relative h-9 rounded-xl border text-xs font-semibold transition-colors',
                            active
                              ? 'border-transparent text-[var(--u-cyan-text)]'
                              : 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] hover:text-[var(--u-text)]',
                          )}
                        >
                          {active ? (
                            <motion.span
                              layoutId="studioVidTaskModePill"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="pointer-events-none absolute inset-0 rounded-xl border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)]"
                            />
                          ) : null}
                          <span className="relative z-10">{vm.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 3. Role-Bound Input Slots (First Frame / Last Frame / Multimodal Reference) */}
                {activeVidInputSlots.length > 0 ? (
                  <div className="space-y-2">
                    <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                      驱动画面与多模态参考素材
                    </span>
                    <input
                      ref={vidFileInputRef}
                      type="file"
                      accept={vidFileAccept}
                      hidden
                      onChange={(e) => void handleVideoRoleFileUpload(e.target.files)}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      {activeVidInputSlots.map((slot) => {
                        const bound = vidRoleAssets[slot.role]
                        const uploading = vidUploadingRole === slot.role
                        return (
                          <div
                            key={slot.role}
                            className="relative overflow-hidden rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-2.5"
                          >
                            {bound ? (
                              <div className="flex items-center gap-2.5">
                                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--u-border)]">
                                  <StudioAssetThumb asset={bound} token={token} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-[10px] font-bold text-[var(--u-cyan-text)]">
                                    {slot.label}
                                  </div>
                                  <div className="truncate text-xs font-medium text-[var(--u-text)]">
                                    {bound.name}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVidRoleAssets((prev) => {
                                        const next = { ...prev }
                                        delete next[slot.role]
                                        return next
                                      })
                                    }
                                    className="mt-0.5 text-[10px] text-rose-400 hover:underline"
                                  >
                                    移除素材
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center gap-1.5 py-2 text-center">
                                <span className="text-xs font-semibold text-[var(--u-text-2)]">
                                  {slot.label}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={uploading}
                                    onClick={() => {
                                      pendingVidRoleRef.current = slot.role
                                      const nextAccept =
                                        slot.media === 'video'
                                          ? 'video/*'
                                          : slot.media === 'audio'
                                            ? 'audio/*'
                                            : 'image/*'
                                      setVidFileAccept(nextAccept)
                                      if (vidFileInputRef.current) {
                                        vidFileInputRef.current.accept = nextAccept
                                        vidFileInputRef.current.click()
                                      }
                                    }}
                                    className="rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2 py-1 text-[10px] font-medium text-[var(--u-text)] hover:border-cyan-400"
                                  >
                                    {uploading ? '上传中…' : '上传'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAssetPickerState({
                                        target: 'video_role',
                                        role: slot.role,
                                        media: slot.media,
                                      })
                                    }
                                    className="rounded-lg border border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--u-cyan-text)]"
                                  >
                                    资产库
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ) : null}

                {/* 4. Video Prompt Composer */}
                <StudioPromptComposer
                  accent="cyan"
                  mediaType="video"
                  routeModelCode={selectedVidModel?.code}
                  value={vidPrompt}
                  onChange={setVidPrompt}
                  variables={vidVars}
                  onVariableChange={(k, v) => setVidVars((prev) => ({ ...prev, [k]: v }))}
                  placeholder="描述镜头推拉摇移、主体动作节奏、环境光影演化…"
                />

                {/* 5. Video Aspect Ratio, Resolution & Duration */}
                <div className="space-y-2">
                  <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                    视频画幅
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {(activeVidOptions?.aspect_ratios?.length
                      ? activeVidOptions.aspect_ratios
                      : ['16:9', '9:16', '1:1', '4:3']
                    ).map((ratio) => {
                      const active = vidAspectRatio === ratio
                      return (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => setVidAspectRatio(ratio)}
                          className={cn(
                            'h-9 rounded-xl border font-mono text-xs font-semibold transition-colors',
                            active
                              ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                              : 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] hover:text-[var(--u-text)]',
                          )}
                        >
                          {ratio === 'adaptive' ? '自适应' : ratio}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {validVidDurations.length > 6 ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                        清晰度档位
                      </span>
                      <PrismSelect
                        ariaLabel="视频清晰度"
                        value={vidResolution}
                        options={(activeVidOptions?.resolutions?.length
                          ? activeVidOptions.resolutions
                          : ['720p', '1080p']
                        ).map((r) => ({ value: r, label: r.toUpperCase() }))}
                        onValueChange={setVidResolution}
                      />
                    </div>

                    <div className="space-y-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--u-text-2)]">
                          镜头时长（{validVidDurations[0]}s ~ {validVidDurations[validVidDurations.length - 1]}s 连续调节）
                        </span>
                        <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] px-1.5 py-0.5">
                          <button
                            type="button"
                            aria-label="减少 1 秒"
                            disabled={vidDuration <= (validVidDurations[0] ?? 2)}
                            onClick={() => {
                              const prev = [...validVidDurations]
                                .reverse()
                                .find((d) => d < vidDuration)
                              if (prev !== undefined) setVidDuration(prev)
                            }}
                            className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--u-muted)] hover:bg-[var(--u-surface-2)] hover:text-[var(--u-text)] disabled:opacity-35"
                          >
                            <Minus size={12} />
                          </button>
                          <span className="min-w-[42px] text-center font-mono text-xs font-bold tabular-nums text-[var(--u-cyan-text)]">
                            {vidDuration} 秒
                          </span>
                          <button
                            type="button"
                            aria-label="增加 1 秒"
                            disabled={
                              vidDuration >= (validVidDurations[validVidDurations.length - 1] ?? 45)
                            }
                            onClick={() => {
                              const next = validVidDurations.find((d) => d > vidDuration)
                              if (next !== undefined) setVidDuration(next)
                            }}
                            className="flex h-6 w-6 items-center justify-center rounded-lg text-[var(--u-muted)] hover:bg-[var(--u-surface-2)] hover:text-[var(--u-text)] disabled:opacity-35"
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      </div>

                      <input
                        type="range"
                        aria-label="连续镜头时长滑块"
                        min={validVidDurations[0]}
                        max={validVidDurations[validVidDurations.length - 1]}
                        step={1}
                        value={vidDuration}
                        onChange={(e) => {
                          const raw = Number(e.target.value)
                          const snapped = [...validVidDurations].sort(
                            (a, b) => Math.abs(a - raw) - Math.abs(b - raw),
                          )[0]
                          if (snapped !== undefined) setVidDuration(snapped)
                        }}
                        className="h-1.5 w-full cursor-pointer accent-cyan-400"
                      />

                      <div className="flex flex-wrap items-center gap-1.5">
                        {Array.from(
                          new Set([
                            validVidDurations[0]!,
                            5,
                            10,
                            15,
                            20,
                            30,
                            validVidDurations[validVidDurations.length - 1]!,
                          ]),
                        )
                          .filter((d) => validVidDurations.includes(d))
                          .map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setVidDuration(d)}
                              className={cn(
                                'h-6 rounded-lg border px-2 font-mono text-[11px] font-semibold transition-colors',
                                vidDuration === d
                                  ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                                  : 'border-[var(--u-border)] bg-[var(--u-surface)] text-[var(--u-muted)] hover:text-[var(--u-text)]',
                              )}
                            >
                              {d}s
                            </button>
                          ))}
                      </div>

                      {vidTaskType === 'video_edit' ? (
                        <p className="text-[11px] leading-relaxed text-[var(--u-muted)]">
                          视频重绘输出时长自动保持与源视频一致，此处时长仅用于预冻结积分上限评估。
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                        清晰度档位
                      </span>
                      <PrismSelect
                        ariaLabel="视频清晰度"
                        value={vidResolution}
                        options={(activeVidOptions?.resolutions?.length
                          ? activeVidOptions.resolutions
                          : ['720p', '1080p']
                        ).map((r) => ({ value: r, label: r.toUpperCase() }))}
                        onValueChange={setVidResolution}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <span className="block px-0.5 text-xs font-semibold text-[var(--u-text-2)]">
                        镜头时长
                      </span>
                      <PrismSelect
                        ariaLabel="镜头时长"
                        value={String(vidDuration)}
                        options={validVidDurations.map((d) => ({ value: String(d), label: `${d} 秒` }))}
                        onValueChange={(v) => setVidDuration(Number(v))}
                      />
                    </div>
                  </div>
                )}

                {activeVidOptions?.audio_generation ? (
                  <button
                    type="button"
                    onClick={() => setVidAudio((v) => !v)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs transition-colors',
                      vidAudio
                        ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                        : 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)]',
                    )}
                  >
                    <span className="flex items-center gap-2 font-semibold">
                      {vidAudio ? <Volume2 size={15} /> : <VolumeX size={15} />}
                      <span>同步生成环境音效 / 有声视频</span>
                    </span>
                    <span className="font-mono text-[11px]">{vidAudio ? '已开启' : '静音画面'}</span>
                  </button>
                ) : null}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Sticky Quote & Primary Generate CTA Footer */}
        <div className="border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] px-5 py-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--u-muted)]">
              本次预估消耗：
              <strong
                className={cn(
                  'ml-1 font-mono tabular-nums',
                  mediaMode === 'video' ? 'text-[var(--u-cyan-text)]' : 'text-[var(--u-accent-text)]',
                )}
              >
                {mediaMode === 'image'
                  ? imgEstimatePoints
                    ? pointsText(imgEstimatePoints)
                    : '--'
                  : vidQuote?.points
                    ? pointsText(vidQuote.points)
                    : '--'}
              </strong>
            </span>
            {app.balance ? (
              <span className="font-mono text-[11px] tabular-nums text-[var(--u-muted)]">
                余额 {pointsText(app.balance.available_points)}
              </span>
            ) : null}
          </div>

          {(mediaMode === 'image' && imgEstimateError) || (mediaMode === 'video' && vidQuoteError) ? (
            <p className="text-[11px] text-rose-400">
              {mediaMode === 'image' ? imgEstimateError : vidQuoteError}
            </p>
          ) : null}

          <motion.button
            type="button"
            whileHover={{ scale: 1.008 }}
            whileTap={{ scale: 0.985 }}
            disabled={mediaMode === 'image' ? imgSubmitting : vidSubmitting}
            onClick={() => {
              if (mediaMode === 'image') void handleSubmitImage()
              else void handleSubmitVideo()
            }}
            className={cn(
              'flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-zinc-950 shadow-lg transition-all disabled:cursor-not-allowed disabled:opacity-55',
              mediaMode === 'video'
                ? 'bg-gradient-to-r from-cyan-300 via-cyan-400 to-amber-300 shadow-cyan-500/20'
                : 'bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 shadow-amber-500/25',
            )}
          >
            {(mediaMode === 'image' && imgSubmitting) || (mediaMode === 'video' && vidSubmitting) ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Wand2 size={16} />
            )}
            <span>
              {mediaMode === 'video'
                ? vidSubmitting
                  ? '正在提交视频任务…'
                  : '开始生成视频'
                : imgSubmitting
                  ? '正在提交创作任务…'
                  : '开始创作'}
            </span>
          </motion.button>
        </div>
      </aside>

      {/* =====================================================================
       * RIGHT COLUMN: UNIFIED OUTPUT STAGE, RECENT STRIP & HISTORY TASKS
       * (Stays 100% Unified Across Image & Video Modes — NEVER Replaced by Form!)
       * =================================================================== */}
      <section
        data-studio-right-stage
        className="flex min-w-0 flex-col gap-4 rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-4 shadow-sm sm:p-6"
      >
        {/* Right Stage Top Switcher Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--u-border)] pb-3.5">
          <div className="inline-flex items-center rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1">
            {(
              [
                { id: 'stage' as const, label: '当前创作舞台' },
                { id: 'history' as const, label: `历史创作 (${unifiedStream.length})` },
              ]
            ).map((tab) => {
              const active = rightTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightTab(tab.id)}
                  className={cn(
                    'relative h-8 rounded-xl px-3.5 text-xs font-bold transition-colors',
                    active ? 'text-zinc-950' : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="studioRightStageTabPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-amber-400 shadow-sm"
                    />
                  ) : null}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              )
            })}
          </div>

          {rightTab === 'stage' && activeItem ? (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                  activeItem.kind === 'video'
                    ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                    : 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]',
                )}
              >
                {activeItem.kind === 'video' ? <Film size={11} /> : <ImageIcon size={11} />}
                <span>{activeItem.kind === 'video' ? '视频任务' : '图片任务'}</span>
              </span>

              <button
                type="button"
                onClick={() => reuseCreationItem(activeItem)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] px-3 text-xs font-medium text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
              >
                <RotateCcw size={12} />
                <span>复用参数</span>
              </button>

              <button
                type="button"
                onClick={() => void openInspectorForItem(activeItem)}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 text-xs font-semibold text-[var(--u-text)] transition-colors hover:border-[var(--u-accent-border)]"
              >
                <Eye size={13} />
                <span>作品详情</span>
              </button>
            </div>
          ) : null}

          {rightTab === 'history' ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={13}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--u-faint)]"
                />
                <input
                  type="search"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="搜索提示词或模型…"
                  className="h-8 w-44 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] pr-2.5 pl-8 text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-400 focus:outline-none sm:w-52"
                />
              </div>

              <div className="inline-flex items-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-0.5">
                {(
                  [
                    { id: 'all' as const, label: '全部' },
                    { id: 'image' as const, label: '图片' },
                    { id: 'video' as const, label: '视频' },
                    { id: 'failed' as const, label: '未完成' },
                  ]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHistoryFilter(f.id)}
                    className={cn(
                      'h-7 rounded-lg px-2.5 text-[11px] font-semibold transition-colors',
                      historyFilter === f.id
                        ? 'bg-[var(--u-panel)] text-[var(--u-text)] shadow-sm'
                        : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {failedCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void clearAllFailedHistory()}
                  className="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 text-[11px] font-medium text-rose-400 transition-colors hover:bg-rose-500/20"
                >
                  <Trash2 size={12} />
                  <span>清理未完成 ({failedCount})</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* ===================================================================
         * TAB A: CURRENT CREATION STAGE + ZERO-FLASH RECENT FILMSTRIP
         * ================================================================= */}
        {rightTab === 'stage' ? (
          <div className="flex flex-1 flex-col justify-between gap-5">
            {activeItem ? (
              activeItem.kind === 'image' ? (
                /* IMAGE STAGE */
                (() => {
                  const t = activeItem.image
                  const running = isImageActive(t.status)
                  const cancelled = isCancelledStatus(t.status)
                  const failed = isImageFailed(t.status) && activeImageOutputs.length === 0
                  const imgTiming = running
                    ? describeTaskExecutionTiming({
                        kind: 'image',
                        status: t.status,
                        progressStage: t.progress_stage,
                        createdAt: t.created_at,
                        startedAt: t.started_at,
                        nowMs: nowTickMs,
                      })
                    : null
                  return (
                    <div className="space-y-3">
                      {failed ? (
                        <div className="flex min-h-[360px] flex-col items-center justify-center gap-4 rounded-3xl border border-rose-500/25 bg-gradient-to-br from-rose-500/[0.06] via-transparent to-transparent p-8 text-center">
                          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
                            <AlertCircle size={22} />
                          </span>
                          <div className="max-w-md space-y-1">
                            <h3 className="text-sm font-bold text-[var(--u-text)]">
                              {cancelled ? '本次图像任务已在排队期间取消' : '本次图像生成未能完成'}
                            </h3>
                            <p className="text-xs leading-relaxed text-[var(--u-muted)]">
                              {cancelled
                                ? t.progress_message || '任务已取消，预留积分已全额原路退回账户'
                                : friendlyErrorText(t.error_message || t.failure_reason)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => reuseCreationItem(activeItem)}
                              className="h-9 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-4 text-xs font-semibold text-[var(--u-text)] hover:border-[var(--u-accent-border)]"
                            >
                              载入参数调整
                            </button>
                            <button
                              type="button"
                              onClick={() => void retryCreationItem(activeItem)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950 hover:bg-amber-300"
                            >
                              <RotateCcw size={13} />
                              <span>立即重新生成</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <LiquidAuroraStage
                          taskId={t.id}
                          mediaType="image"
                          status={running ? 'synthesizing' : 'succeeded'}
                          isQueued={imgTiming?.phase === 'queued'}
                          createdAt={t.created_at}
                          startedAt={t.started_at}
                          modelLabel={t.route_model_name || t.route_model_code || t.abstract_model}
                          stageMessage={t.progress_message || '流彩张量光场实时荡漾显影中…'}
                          prompt={t.prompt}
                          aspectRatio={t.aspect_ratio || '1:1'}
                          imageUrl={currentStageImageUrl}
                          alt={t.title || t.prompt || '生成图像'}
                          cancelling={cancellingTaskIds.has(`image:${t.id}`)}
                          onCancel={
                            running && imgTiming?.canCancel
                              ? () => void cancelCreationItem(activeItem)
                              : undefined
                          }
                          onOpenInspector={() => void openInspectorForItem(activeItem)}
                          onOpenLightbox={() => {
                            if (!activeImageOutputs.length) return
                            setLightboxState({
                              slides: activeImageOutputs.map((r) => ({
                                id: r.id,
                                url: userApi.imageAssetUrl(r.url || r.download_url || '', token),
                                downloadUrl: userApi.imageAssetUrl(r.download_url || r.url || '', token),
                                title: t.title || t.prompt?.slice(0, 28),
                                subtitle: `${t.route_model_code || t.model_group} · ${r.width}×${r.height}`,
                              })),
                              index: stageBatchIdx,
                            })
                          }}
                        />
                      )}

                      {/* Batch Filmstrip if Task Produced Multiple Images */}
                      {activeImageOutputs.length > 1 ? (
                        <div className="flex items-center justify-center gap-2">
                          {activeImageOutputs.map((res, idx) => (
                            <button
                              key={res.id}
                              type="button"
                              onClick={() => setStageBatchIdx(idx)}
                              className={cn(
                                'h-14 w-14 overflow-hidden rounded-xl border transition-all',
                                idx === stageBatchIdx
                                  ? 'border-amber-400 ring-2 ring-amber-400/35 scale-105'
                                  : 'border-[var(--u-border)] opacity-65 hover:opacity-100',
                              )}
                            >
                              <img
                                src={userApi.imageAssetUrl(res.url || res.download_url || '', token)}
                                alt={`第 ${idx + 1} 张`}
                                className="h-full w-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {/* Compact Stage Telemetry Footer */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-4 py-2.5 text-xs text-[var(--u-muted)]">
                        <span className="max-w-xl truncate text-[var(--u-text-2)]">
                          {t.prompt || '未记录提示词'}
                        </span>
                        <div className="flex items-center gap-3 font-mono text-[11px]">
                          <span>{t.route_model_name || t.route_model_code || t.model_group}</span>
                          <span>{t.aspect_ratio || '1:1'}</span>
                          <span>{pointsText(t.actual_points || t.estimate_points)}</span>
                        </div>
                      </div>
                    </div>
                  )
                })()
              ) : (
                /* VIDEO STAGE */
                (() => {
                  const v = activeItem.video
                  const running = isVideoActive(v.status)
                  const cancelled = isCancelledStatus(v.status)
                  const failed = isVideoFailed(v.status) && !activeVideoUrls.videoUrl
                  const vidTiming = running
                    ? describeTaskExecutionTiming({
                        kind: 'video',
                        status: v.status,
                        progressStage: v.progress_stage,
                        createdAt: v.created_at,
                        startedAt: v.started_at,
                        nowMs: nowTickMs,
                      })
                    : null
                  return (
                    <div className="space-y-3">
                      {failed ? (
                        <div className="flex min-h-[360px] flex-col items-center justify-center gap-4 rounded-3xl border border-rose-500/25 bg-gradient-to-br from-rose-500/[0.06] via-transparent to-transparent p-8 text-center">
                          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
                            <AlertCircle size={22} />
                          </span>
                          <div className="max-w-md space-y-1">
                            <h3 className="text-sm font-bold text-[var(--u-text)]">
                              {cancelled ? '本次视频任务已取消' : '本次视频镜头合成未完成'}
                            </h3>
                            <p className="text-xs leading-relaxed text-[var(--u-muted)]">
                              {cancelled
                                ? '任务已取消，预留积分已原路退回账户'
                                : friendlyErrorText(
                                    v.items?.find((i) => i.error_message)?.error_message ||
                                      v.progress_message,
                                  )}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => reuseCreationItem(activeItem)}
                              className="h-9 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-4 text-xs font-semibold text-[var(--u-text)]"
                            >
                              载入参数调整
                            </button>
                            <button
                              type="button"
                              onClick={() => void retryCreationItem(activeItem)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-zinc-950"
                            >
                              <RotateCcw size={13} />
                              <span>立即重新生成</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <LiquidAuroraStage
                          taskId={v.id}
                          mediaType="video"
                          status={running ? 'synthesizing' : 'succeeded'}
                          isQueued={vidTiming?.phase === 'queued'}
                          createdAt={v.created_at}
                          startedAt={v.started_at}
                          modelLabel={v.route_model_code}
                          stageMessage={v.progress_message || '流彩时空帧序列实时合成中…'}
                          prompt={v.prompt_template}
                          aspectRatio={v.aspect_ratio || '16:9'}
                          videoUrl={activeVideoUrls.videoUrl}
                          posterUrl={activeVideoUrls.posterUrl}
                          alt={v.prompt_template || '视频成片'}
                          cancelling={cancellingTaskIds.has(`video:${v.id}`)}
                          onCancel={
                            running && vidTiming?.canCancel
                              ? () => void cancelCreationItem(activeItem)
                              : undefined
                          }
                          onOpenInspector={() => void openInspectorForItem(activeItem)}
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-4 py-2.5 text-xs text-[var(--u-muted)]">
                        <span className="max-w-xl truncate text-[var(--u-text-2)]">
                          {v.prompt_template || '未命名视频创作'}
                        </span>
                        <div className="flex items-center gap-3 font-mono text-[11px]">
                          <span>{v.route_model_code}</span>
                          <span>{v.duration_seconds}s · {(v.resolution || '').toUpperCase()}</span>
                          <span>{pointsText(v.actual_points || v.estimated_points)}</span>
                        </div>
                      </div>
                    </div>
                  )
                })()
              )
            ) : (
              /* EMPTY STAGE */
              <div className="flex min-h-[380px] flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]">
                  <Sparkles size={22} />
                </span>
                <h3 className="text-sm font-bold text-[var(--u-text)]">
                  {tasksLoading ? '正在同步创作队列…' : '工作台已就绪，随时开启第一帧创作'}
                </h3>
                <p className="max-w-md text-xs leading-relaxed text-[var(--u-muted)]">
                  在左侧选择模型与提示词，无论是图片生成还是视频生成，实时合成舞台与历史记录都将统一汇聚于此。
                </p>
              </div>
            )}

            {/* ZERO-FLASH UNIFIED RECENT CREATIONS FILMSTRIP */}
            {unifiedStream.length > 0 ? (
              <div className="space-y-2.5 border-t border-[var(--u-border)] pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--u-text)]">最近创作队列</span>
                  <button
                    type="button"
                    onClick={() => setRightTab('history')}
                    className="text-[11px] font-medium text-[var(--u-accent-text)] hover:underline"
                  >
                    查看全部 {unifiedStream.length} 条记录 →
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-6">
                  {unifiedStream.slice(0, 6).map((item) => {
                    const selected =
                      activeItem?.kind === item.kind && activeItem?.id === item.id

                    if (item.kind === 'video') {
                      const v = item.video
                      const vAct = isVideoActive(v.status)
                      const vFail = isVideoFailed(v.status)
                      const vAssetId = v.items?.find((i) => i.result_asset_id)?.result_asset_id
                      return (
                        <div
                          key={`recent:video:${v.id}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            setActiveSelection({ kind: 'video', id: v.id })
                            window.history.replaceState(
                              window.history.state,
                              '',
                              `#${userHashForRoute('genpic', { media: mediaMode, taskId: v.id })}`,
                            )
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              setActiveSelection({ kind: 'video', id: v.id })
                            }
                          }}
                          className={cn(
                            'group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-[var(--u-surface)] transition-all',
                            selected
                              ? 'border-cyan-400 ring-2 ring-cyan-400/30'
                              : 'border-[var(--u-border)] hover:border-[var(--u-border-strong)]',
                          )}
                        >
                          <div className="relative aspect-[16/11] w-full overflow-hidden bg-[var(--u-surface-2)]">
                            {vAssetId ? (
                              <VideoThumbFrame
                                assetId={vAssetId}
                                token={token}
                                alt={v.prompt_template || '视频'}
                              />
                            ) : vAct ? (
                              <div className="flex h-full items-center justify-center">
                                <Loader2 size={18} className="animate-spin text-cyan-400" />
                              </div>
                            ) : (
                              <div className="flex h-full items-center justify-center text-[11px] font-medium text-rose-400/85">
                                {vFail ? '未完成' : '视频'}
                              </div>
                            )}
                            <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-semibold text-cyan-300 backdrop-blur-md">
                              <Film size={9} />
                              视频
                            </span>
                            <button
                              type="button"
                              aria-label="打开视频作品详情"
                              onClick={(e) => {
                                e.stopPropagation()
                                void openInspectorForItem(item)
                              }}
                              className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-black/60 text-white/85 opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-black/85"
                            >
                              <Info size={12} />
                            </button>
                          </div>
                          <div className="p-2">
                            <div className="truncate text-[11px] font-semibold text-[var(--u-text)]">
                              {v.prompt_template || '视频创作'}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between text-[10px] text-[var(--u-muted)]">
                              <span>{vAct ? '合成中' : vFail ? '未完成' : '已完成'}</span>
                              <span>{formatShortTime(v.created_at)}</span>
                            </div>
                          </div>
                        </div>
                      )
                    }

                    const t = item.image
                    const tAct = isImageActive(t.status)
                    const tFail = isImageFailed(t.status)
                    const thumb = t.results?.find((r) => Boolean(r.url || r.download_url))
                    const thumbSrc = thumb
                      ? userApi.imageAssetUrl(thumb.url || thumb.download_url || '', token)
                      : ''
                    return (
                      <div
                        key={`recent:image:${t.id}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setActiveSelection({ kind: 'image', id: t.id })
                          setStageBatchIdx(0)
                          window.history.replaceState(
                            window.history.state,
                            '',
                            `#${userHashForRoute('genpic', { media: mediaMode, taskId: t.id })}`,
                          )
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setActiveSelection({ kind: 'image', id: t.id })
                            setStageBatchIdx(0)
                          }
                        }}
                        className={cn(
                          'group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-[var(--u-surface)] transition-all',
                          selected
                            ? 'border-amber-400 ring-2 ring-amber-400/30'
                            : 'border-[var(--u-border)] hover:border-[var(--u-border-strong)]',
                        )}
                      >
                        <div className="relative aspect-[16/11] w-full overflow-hidden bg-[var(--u-surface-2)]">
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={t.prompt || '图像'}
                              draggable={false}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : tAct ? (
                            <div className="flex h-full items-center justify-center">
                              <Loader2 size={18} className="animate-spin text-amber-400" />
                            </div>
                          ) : (
                            <div className="flex h-full items-center justify-center text-[11px] font-medium text-rose-400/85">
                              {tFail ? '未完成' : '图像'}
                            </div>
                          )}
                          <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-200 backdrop-blur-md">
                            <ImageIcon size={9} />
                            图片
                          </span>
                          <button
                            type="button"
                            aria-label="打开图片作品详情"
                            onClick={(e) => {
                              e.stopPropagation()
                              void openInspectorForItem(item)
                            }}
                            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-black/60 text-white/85 opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 hover:bg-black/85"
                          >
                            <Info size={12} />
                          </button>
                        </div>
                        <div className="p-2">
                          <div className="truncate text-[11px] font-semibold text-[var(--u-text)]">
                            {t.prompt || t.title || '图像创作'}
                          </div>
                          <div className="mt-0.5 flex items-center justify-between text-[10px] text-[var(--u-muted)]">
                            <span>{tAct ? '生成中' : tFail ? '未完成' : '已完成'}</span>
                            <span>{formatShortTime(t.created_at)}</span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          /* ===================================================================
           * TAB B: CLEAN-SLATE HISTORY TASKS GRID (#5 历史任务)
           * - Spacious padding (`p-4`, zero edge-hugging/`贴边`)
           * - Constant-sum `ExpandableIconActionGroup` (icon -> icon+text without focus slip!)
           * - Clicking ANY card opens single `StudioArtworkInspector` directly (zero double-drawer!)
           * ================================================================= */
          <div data-studio-history-grid className="min-h-[420px] flex-1">
            {filteredHistoryStream.length === 0 ? (
              <div className="flex h-72 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--u-border-strong)] text-center text-xs text-[var(--u-muted)]">
                <Sparkles size={24} className="opacity-50" />
                <span>当前筛选条件下暂无历史创作记录</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {filteredHistoryStream.map((item) => {
                  const isVid = item.kind === 'video'
                  const running = isVid
                    ? isVideoActive(item.video.status)
                    : isImageActive(item.image.status)
                  const failed = isVid
                    ? isVideoFailed(item.video.status)
                    : isImageFailed(item.image.status)
                  const cancelled = isVid
                    ? isCancelledStatus(item.video.status)
                    : isCancelledStatus(item.image.status)
                  const cardTiming = running
                    ? describeTaskExecutionTiming({
                        kind: isVid ? 'video' : 'image',
                        status: isVid ? item.video.status : item.image.status,
                        progressStage: isVid
                          ? item.video.progress_stage
                          : item.image.progress_stage,
                        createdAt: isVid ? item.video.created_at : item.image.created_at,
                        startedAt: isVid ? item.video.started_at : item.image.started_at,
                        nowMs: nowTickMs,
                      })
                    : null
                  const isCardCancelling = cancellingTaskIds.has(`${item.kind}:${item.id}`)

                  const titleText = isVid
                    ? item.video.prompt_template || '未命名视频任务'
                    : item.image.prompt || item.image.title || '未命名图片任务'
                  const modelText = isVid
                    ? item.video.route_model_code || '视频模型'
                    : item.image.route_model_name ||
                      item.image.route_model_code ||
                      item.image.model_group
                  const timeText = formatShortTime(item.createdAt)

                  const imgThumb =
                    !isVid
                      ? item.image.results?.find((r) => Boolean(r.url || r.download_url))
                      : undefined
                  const imgThumbUrl = imgThumb
                    ? userApi.imageAssetUrl(imgThumb.url || imgThumb.download_url || '', token)
                    : ''
                  const vidAssetId = isVid
                    ? item.video.items?.find((i) => i.result_asset_id)?.result_asset_id
                    : undefined

                  return (
                    <SpotlightCard
                      key={`history:${item.kind}:${item.id}`}
                      onClick={() => void openInspectorForItem(item)}
                      spotlightColor={isVid ? 'var(--u-spotlight-cyan)' : 'var(--u-spotlight)'}
                    >
                      <article
                        data-studio-history-card
                        className="flex h-full flex-col justify-between"
                      >
                        {/* Media Preview Header */}
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--u-surface-2)]">
                          {isVid ? (
                            vidAssetId ? (
                              <VideoThumbFrame assetId={vidAssetId} token={token} alt={titleText} />
                            ) : running ? (
                              <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center">
                                <Loader2
                                  size={20}
                                  className={cn(
                                    'animate-spin',
                                    cardTiming?.phase === 'queued'
                                      ? 'text-sky-400'
                                      : 'text-cyan-400',
                                  )}
                                />
                                <span className="font-mono text-xs font-medium text-[var(--u-text-2)]">
                                  {cardTiming?.badgeLabel || '视频镜头合成中…'}
                                </span>
                                {cardTiming?.phase === 'queued' ? (
                                  <span className="text-[10.5px] text-[var(--u-muted)]">
                                    排队时间不占生成超时
                                  </span>
                                ) : null}
                                {cardTiming?.canCancel ? (
                                  <button
                                    type="button"
                                    disabled={isCardCancelling}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      void cancelCreationItem(item)
                                    }}
                                    className="mt-0.5 inline-flex h-6.5 items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                                  >
                                    <span>
                                      {isCardCancelling
                                        ? '取消中…'
                                        : cardTiming.phase === 'queued'
                                          ? '取消排队'
                                          : '取消任务'}
                                    </span>
                                  </button>
                                ) : null}
                              </div>
                            ) : (
                              <div className="flex h-full flex-col justify-between bg-gradient-to-br from-rose-500/[0.06] via-transparent to-transparent p-4">
                                <div className="pt-6">
                                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-rose-400">
                                    <AlertCircle size={11} />
                                    {cancelled ? '已取消' : '未完成'}
                                  </span>
                                </div>
                                <p className="line-clamp-2 text-xs leading-relaxed text-[var(--u-muted)]">
                                  {cancelled
                                    ? '任务已取消，预留积分已退回'
                                    : friendlyErrorText(
                                        item.video.items?.find((i) => i.error_message)
                                          ?.error_message || item.video.progress_message,
                                      )}
                                </p>
                              </div>
                            )
                          ) : imgThumbUrl ? (
                            <img
                              src={imgThumbUrl}
                              alt={titleText}
                              draggable={false}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          ) : running ? (
                            <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center">
                              <Loader2
                                size={20}
                                className={cn(
                                  'animate-spin',
                                  cardTiming?.phase === 'queued'
                                    ? 'text-sky-400'
                                    : 'text-amber-400',
                                )}
                              />
                              <span className="font-mono text-xs font-medium text-[var(--u-text-2)]">
                                {cardTiming?.badgeLabel || '画面流彩显影中…'}
                              </span>
                              {cardTiming?.phase === 'queued' ? (
                                <span className="text-[10.5px] text-[var(--u-muted)]">
                                  排队时间不占生成超时
                                </span>
                              ) : null}
                              {cardTiming?.canCancel ? (
                                <button
                                  type="button"
                                  disabled={isCardCancelling}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    void cancelCreationItem(item)
                                  }}
                                  className="mt-0.5 inline-flex h-6.5 items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                                >
                                  <span>{isCardCancelling ? '取消中…' : '取消排队'}</span>
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <div className="flex h-full flex-col justify-between bg-gradient-to-br from-rose-500/[0.06] via-transparent to-transparent p-4">
                              <div className="pt-6">
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-rose-400">
                                  <AlertCircle size={11} />
                                  {cancelled ? '已取消' : '生成未完成'}
                                </span>
                              </div>
                              <p className="line-clamp-2 text-xs leading-relaxed text-[var(--u-muted)]">
                                {cancelled
                                  ? '任务已在排队期间取消，预留积分已退回'
                                  : friendlyErrorText(
                                      item.image.error_message || item.image.failure_reason,
                                    )}
                              </p>
                            </div>
                          )}

                          {/* Top Badges */}
                          <div className="pointer-events-none absolute top-3 right-3 left-3 flex items-center justify-between">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold backdrop-blur-md',
                                isVid
                                  ? 'bg-black/65 text-cyan-300'
                                  : 'bg-black/65 text-amber-200',
                              )}
                            >
                              {isVid ? <Film size={10} /> : <ImageIcon size={10} />}
                              <span>{isVid ? '视频' : '图片'}</span>
                            </span>

                            {!running && !failed ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/75 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-md">
                                <CheckCircle2 size={10} />
                                已完成
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Spacious Card Body & Constant-Sum Expandable Icon Action Footer (`p-4`, never edge-hugging!) */}
                        <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                          <div className="space-y-1">
                            <p className="line-clamp-2 text-xs font-semibold leading-relaxed text-[var(--u-text)]">
                              {titleText}
                            </p>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--u-muted)]">
                              <span className="truncate font-mono">{modelText}</span>
                              <span className="shrink-0">{timeText}</span>
                            </div>
                          </div>

                          <div className="flex w-full items-center justify-end border-t border-[var(--u-border)] pt-3">
                            {/* Compact Icon Buttons -> Stretch Horizontally to Icon+Label on Hover with Mathematical Zero-Focus-Slip! */}
                            <ExpandableIconActionGroup
                              className="shrink-0"
                              items={[
                                {
                                  key: 'stage',
                                  label: '舞台预览',
                                  icon: <MonitorPlay size={14} />,
                                  onClick: () => {
                                    setActiveSelection({ kind: item.kind, id: item.id })
                                    setRightTab('stage')
                                  },
                                },
                                {
                                  key: 'detail',
                                  label: '查看详情',
                                  icon: <Eye size={14} />,
                                  onClick: () => void openInspectorForItem(item),
                                },
                                {
                                  key: 'reuse',
                                  label: '复用参数',
                                  icon: <Wand2 size={14} />,
                                  tone: 'accent',
                                  onClick: () => reuseCreationItem(item),
                                },
                                ...(failed
                                  ? [
                                      {
                                        key: 'retry',
                                        label: '重新生成',
                                        icon: <RotateCcw size={14} />,
                                        tone: 'accent' as const,
                                        onClick: () => void retryCreationItem(item),
                                      },
                                    ]
                                  : []),
                                ...(!running
                                  ? [
                                      {
                                        key: 'delete',
                                        label: '删除记录',
                                        icon: <Trash2 size={14} />,
                                        tone: 'danger' as const,
                                        onClick: () => void deleteHistoryItem(item),
                                      },
                                    ]
                                  : []),
                              ]}
                            />
                          </div>
                        </div>
                      </article>
                    </SpotlightCard>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* =====================================================================
       * MODALS: ASSET PICKER, SINGLE-LAYER UNIFIED INSPECTOR & LIGHTBOX
       * =================================================================== */}
      <StudioAssetPickerModal
        open={Boolean(assetPickerState)}
        projectId={projectId}
        token={token}
        mediaType={
          assetPickerState?.target === 'video_role' ? assetPickerState.media : 'image'
        }
        maxSelect={
          assetPickerState?.target === 'image_ref'
            ? Math.max(1, imgMaxRefs - imgReferences.length)
            : 1
        }
        title={
          assetPickerState?.target === 'video_role'
            ? '选择视频驱动素材'
            : '从资产库导入参考图片'
        }
        onClose={() => setAssetPickerState(null)}
        onConfirm={async (chosen) => {
          if (!projectId || !chosen.length) return
          if (assetPickerState?.target === 'video_role') {
            setVidRoleAssets((prev) => ({ ...prev, [assetPickerState.role]: chosen[0] }))
          } else {
            try {
              const imported = await userApi.importReferenceAssetsFromMedia(
                chosen.map((a) => a.id),
              )
              if (imported.length) {
                setImgReferences((prev) => [...prev, ...imported].slice(0, imgMaxRefs))
              } else {
                const ready = await Promise.all(
                  chosen.map((a) => userApi.getReadyMediaReference(a, projectId)),
                )
                setImgReferences((prev) => [...prev, ...ready].slice(0, imgMaxRefs))
              }
            } catch (err) {
              app.notify('error', err instanceof Error ? err.message : '导入参考图失败')
            }
          }
        }}
      />

      <StudioArtworkInspector
        record={inspectorRecord}
        availableGroups={mediaGroups}
        onClose={() => setInspectorRecord(null)}
        onReuseAll={(rec) => {
          const found = unifiedStream.find((i) => i.id === rec.id)
          if (found) reuseCreationItem(found)
        }}
        onRetryFailed={(rec) => {
          const found = unifiedStream.find((i) => i.id === rec.id)
          if (found) void retryCreationItem(found)
        }}
        onUseAsImageReference={async (rec, out) => {
          const targetAssetId = out?.id || rec.assetId
          if (!targetAssetId || !projectId) return
          try {
            const imported = await userApi.importReferenceAssetsFromMedia([targetAssetId])
            if (imported.length) {
              setMediaMode('image')
              setImgReferences((prev) => [...prev, ...imported].slice(0, imgMaxRefs))
              setInspectorRecord(null)
              app.notify('success', '已载入为参考图')
            }
          } catch {
            try {
              const imported = await userApi.importReferenceAssetsFromGallery([targetAssetId])
              if (imported.length) {
                setMediaMode('image')
                setImgReferences((prev) => [...prev, ...imported].slice(0, imgMaxRefs))
                setInspectorRecord(null)
                app.notify('success', '已载入为参考图')
              }
            } catch (err) {
              app.notify('error', err instanceof Error ? err.message : '无法载入为参考图')
            }
          }
        }}
        onSendToVideoFirstFrame={async (rec, out) => {
          const targetAssetId = out?.id || rec.assetId
          if (!targetAssetId) return
          try {
            const asset = await userApi.getMediaAsset(targetAssetId)
            setMediaMode('video')
            setVidTaskType('image_to_video')
            setVidRoleAssets({ first_frame: asset })
            if (rec.prompt && !vidPrompt.trim()) setVidPrompt(rec.prompt)
            setInspectorRecord(null)
            app.notify('success', '已设为视频起始首帧')
          } catch (err) {
            app.notify('error', err instanceof Error ? err.message : '载入首帧素材失败')
          }
        }}
        onSendToCanvas={(rec, out) => {
          void pushAssetToCanvas(out?.id || rec.assetId, rec.title)
        }}
        onDownload={(rec, out) => {
          const filename = rec.title || out?.id || rec.id
          if (rec.mediaType === 'image' && out?.id) {
            void userApi
              .refreshImageAccess(out.id, 'download')
              .then((acc) => {
                triggerStudioMediaDownload(userApi.imageAssetUrl(acc.url, token), filename)
              })
              .catch(() => {
                triggerStudioMediaDownload(out.downloadUrl || out.previewUrl, filename)
              })
            return
          }
          triggerStudioMediaDownload(out?.downloadUrl || out?.previewUrl, filename)
        }}
        onDelete={(rec) => {
          const found = unifiedStream.find((i) => i.id === rec.id)
          if (found) void deleteHistoryItem(found)
        }}
      />

      <StudioLightboxModal
        open={Boolean(lightboxState)}
        slides={lightboxState?.slides ?? []}
        initialIndex={lightboxState?.index ?? 0}
        onDownload={(slide) => {
          const filename = slide.title || slide.id || 'mikiko-artwork'
          if ((!slide.mediaType || slide.mediaType === 'image') && slide.id) {
            void userApi
              .refreshImageAccess(slide.id, 'download')
              .then((acc) => {
                triggerStudioMediaDownload(userApi.imageAssetUrl(acc.url, token), filename)
              })
              .catch(() => {
                triggerStudioMediaDownload(slide.downloadUrl || slide.url, filename)
              })
            return
          }
          triggerStudioMediaDownload(slide.downloadUrl || slide.url, filename)
        }}
        onClose={() => setLightboxState(null)}
      />
    </div>
  )
}
