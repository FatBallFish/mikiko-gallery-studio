import { createReferenceReservations, referenceAdmission, type ReferenceAdmissionPolicy } from '../../../shared/reference-admission'
import { LayerResult } from '../features/creation/LayerResult'
import { NegativePromptControl } from '../features/creation/NegativePromptControl'
import { userNativeImageFields } from '../features/creation/nativeImageUX'
import { NativeImageControls, NativeImageModeControl } from '../features/creation/NativeImageControls'
import { nativeLayerModeUnavailableReason, nativeLayerUnavailableReason } from './workspaceParameters'
import { nativeImageFields, nativeImageDimensions, nativeWorkspaceModel, nativeImageCountLimit, nativeImageReferencePolicy, nativeImageReferenceAccept, nativeImageReferenceFileError, nativeImageValidation, type NativeImageRequestFields } from '../../../shared/native-image'
import { canHideHistoryRecord, canRetryImageHistory } from './historyRecordActions'
import { useHistoryRecordActions } from './HistoryRecordControls'
import { creationReuseEvent } from '../features/media/mediaCreationNavigation'
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { ChevronUp, Copy, Download, Film, Image as ImageIcon, Info, Pencil, RotateCcw } from 'lucide-react'
import type { Capability, CapabilityModelGroup, EstimateRequest, GalleryImage, ImageResult, ImageTask, ImageTaskStatus, ImageTaskType, MediaAsset, ReferenceAsset, UserProfile, VideoTask } from '../../../shared/api-types'
import { cn } from '../../../shared/classnames'
import { ApiError } from '../../../shared/http-client'
import { toTask, userApi } from '../../../shared/user-api'
import { Button, Drawer, EmptyState, ErrorState, ImageDetailModal, InlineCopyButton, LoadingState, Modal, PublicDetailIcon, StatusPill, copyText, taskTypeLabel, useApp, type ImagePreviewPayload } from '../components'
import { userState } from '../ui/classes'
import { rdWorkspace } from '../ui/redesign-classes'
import { OverlayPortal } from '../ui/overlayPortal'
import { RefreshableMediaImage } from '../ui/mediaRefresh'
import { pointsText } from '../../../shared/pointsDisplay'
import { errorMessage } from '../useApiResource'
import { mediaAccess, type MediaResource } from '../mediaAccess'
import { mergeWorkspaceReferenceRefresh, createWorkspaceRestoreGeneration, consumeWorkspaceCreationDraft, normalizeWorkspaceCreationDraft, stageWorkspaceCreationDraft, workspaceCreationDraftFromSnapshot, type WorkspaceCreationDraft } from './workspaceCreationDraft'
import { displayPoints, publicUnavailableReason, WORKSPACE_REFERENCE_REQUIRED_MESSAGE } from './workspaceGenerateReadiness'
import { currentWorkspaceEstimate, workspaceDisplayedResolvedSize, workspaceEstimateKey, type WorkspaceEstimateSnapshot } from './workspaceEstimate'
import { defaultGalleryImportFilter, filterGalleryImportImages, galleryImportOptions, galleryImportSuccessMessage, generatedImageAsGalleryItem, splitGalleryImportSelection, uploadedAssetAsGalleryItem, type GalleryImportFilter, type GalleryImportItem } from './workspaceGalleryImport'
import { WorkspaceStatusRail } from './WorkspaceStatusRail'
import { workspaceTaskCardView, workspaceTaskFailureView } from './workspaceTaskFailure'
import { generationSlots, workspaceBaseResolutionLabel, type WorkspaceProgressNode } from './workspaceTaskProgress'
import { remainingReferenceCapacity, workspaceRequiredReferencesReady } from './workspaceReferenceLimit'
import { createWorkspaceViewModel, matchWorkspaceCapabilityOption, normalizeWorkspaceImageCount, workspaceTaskImageSafetyLimit } from './workspaceViewModel'
import { useCompactWorkspaceViewport, workspaceParametersHidden } from './workspaceResponsive'
import { workspaceSheetDragOffset, workspaceSheetSnap } from './workspaceSheetGesture'
import { mergeWorkspaceTaskRecords, replaceWorkspaceTaskRecords, workspaceTaskHistoryInteraction } from './workspaceTaskHistory'
import { closeWorkspaceStreamGeneration, createWorkspaceStreamGeneration, markWorkspaceStreamHealthy, nextWorkspaceStreamRetry, workspaceStreamEventIsCurrent, workspaceStreamRecoveryIsCurrent, type WorkspaceStreamGeneration } from './workspaceTaskStream'
import { projectWorkspaceImageDetail } from './workspaceImageDetail'
import { referenceImageAccept, referenceImagePolicy, validateReferenceImageFile } from './referenceImageUpload'
import { chooseWorkspaceSizeMode, normalizeWorkspaceCustomSize, normalizeWorkspaceOutputParameters, workspaceBackgroundForFormat, workspaceBackgroundOptions, workspaceCompressionVisible, workspaceCustomRatioSupported, workspaceCustomRatioValid, workspaceCustomSizeSupported, workspaceModelForTask, workspaceOutputOptions, workspacePixelOptions, workspaceRatioOptions, workspaceRatioPixelEstimate, workspaceSizeModeOptions, workspaceSizeParameterError, type WorkspaceSizeMode } from './workspaceParameters'
import { PromptEditorActions, PromptEditorDialog, PromptOptimizationPanel } from './PromptEditorDialog'
import { PromptTemplateEditor, type PromptTemplateEditorHandle } from './PromptTemplateEditor'
import { PromptVariableForm } from './PromptVariableForm'
import { ModelGroupSelect } from './ModelGroupSelect'
import { buildPromptReferenceBindings, buildPromptVariableInputs, expandedPromptCodePointLength, promptVariableValidation, reconcilePromptVariables, renamePromptReference } from './promptTemplateEditorModel'
import { parsePromptTemplate } from './promptTemplateParser'
import { applyOptimizedPrompt, beginPromptOptimization, confirmPromptOptimization, failPromptOptimization, initialPromptOptimizationState, receivePromptEstimate, receivePromptOptimization, undoPromptOptimization } from './workspacePromptOptimization'
import { useProjects } from '../ProjectContext'
import { PrismSelect } from '../ui/radix-primitives'
import { SpotlightCard } from '../ui/reactbits'
import { WorkbenchModeSwitcher, useCreationMode, type UnifiedVideoBridge } from '../features/creation/CreationModeContext'
import { StripPoster, VideoCurrentTaskCard, VideoHistoryCard, isVideoTaskTerminal, videoTaskMetaSummary, videoTaskRailView } from '../features/creation/VideoCreationPanel'
import { MEDIA_ASSETS_CHANGED_EVENT, MEDIA_UPLOAD_COMPLETED_EVENT, type MediaUploadCompletedDetail } from '../features/media/UploadTray'
import { workspaceProjectReadiness, workspaceSubmissionIsCurrent, type WorkspaceProjectSelection } from './workspaceProjectLifecycle'

type OutputTab = 'current' | 'history'
type WorkspacePixelSelection = 'preset' | 'custom'
type RestoreParameters = {
  routeModelCode?: string
  sizeMode?: WorkspaceSizeMode
  baseResolution?: string
  aspectRatio?: string
  pixelSize?: string
  quality?: string
	outputFormat?: string
	background?: string
  outputCompression?: number
  moderation?: string
  imageCount?: number
}
type UploadTarget = 'edit'
type DragUploadState = Record<UploadTarget, boolean>
type SheetDragState = { pointerId: number; startY: number; dragged: boolean }

function baseResolutionOptions(model: CapabilityModelGroup | undefined) {
  return model?.base_resolution?.length ? model.base_resolution : []
}

function isTerminalStatus(status: ImageTaskStatus | string) {
  return ['succeeded', 'partial_failed', 'failed', 'cancelled', 'rejected', 'deleted'].includes(status)
}

function displayTaskPoints(task: ImageTask) {
  return pointsText(task.actual_points ?? task.estimate_points ?? task.estimated_points ?? '0')
}

function formatFileSize(bytes?: number) {
  if (!bytes || bytes <= 0) return ''
  const mb = bytes / (1024 * 1024)
  if (mb >= 1) return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`
  const kb = bytes / 1024
  return `${Math.max(1, Math.round(kb))} KB`
}

function referenceAssetPreviewURL(asset: ReferenceAsset, accessToken?: string | null) {
  const raw = asset.preview_url || asset.download_url || ''
  return raw ? userApi.imageAssetUrl(raw, accessToken) : ''
}

function patchTaskImageAccess(task: ImageTask, imageId: string, url: string, expiresAt?: string) {
  let changed = false
  const results = task.results.map((image) => {
    if (image.id !== imageId) return image
    changed = true
    return { ...image, url, download_url: url, preview_expires_at: expiresAt }
  })
  return changed ? { ...task, results } : task
}

function patchTaskReferenceAccess(task: ImageTask, assetId: string, url: string, expiresAt?: string) {
  let changed = false
  const referenceAssets = task.reference_assets.map((asset) => {
    if (asset.id !== assetId) return asset
    changed = true
    return { ...asset, preview_url: url, download_url: url, preview_expires_at: expiresAt }
  })
  return changed ? { ...task, reference_assets: referenceAssets } : task
}

function workspaceImageFilename(image: Pick<ImageResult, 'id' | 'mime_type'>) {
  const extension = image.mime_type?.split('/')[1]?.replace('jpeg', 'jpg') || 'png'
  return `mikiko-image-${image.id}.${extension}`
}

function startMediaDownload(url: string, filename: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener noreferrer'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function uploadErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.code === 'IMAGE_REFERENCE_TOO_LARGE') {
    const maxBytes = Number(error.details?.max_size_bytes ?? 0)
    const actualBytes = Number(error.details?.actual_size_bytes ?? 0)
    if (maxBytes > 0 && actualBytes > 0) {
      return `单张参考图最大 ${formatFileSize(maxBytes)}，当前文件 ${formatFileSize(actualBytes)}。`
    }
  }
  return errorMessage(error)
}

function generationParameterErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.code === 'IMAGE_CAPABILITY_MISMATCH') {
    const field = String(error.details?.field ?? '')
    const rule = String(error.details?.rule ?? '')
    const label = field === 'width' ? '宽度' : field === 'height' ? '高度' : field === 'aspect_ratio' ? '比例' : field === 'pixel_size' ? '像素尺寸' : '生成参数'
    const minimum = Number(error.details?.min)
    const maximum = Number(error.details?.max)
    if (rule === 'range' && Number.isFinite(minimum) && Number.isFinite(maximum)) return `${label}必须在 ${minimum} 至 ${maximum} 像素之间。`
    if (rule === 'multiple_of_16') return '宽度和高度必须为 16 的倍数。'
    if (rule === 'format') return field === 'aspect_ratio' ? '比例请使用“宽:高”格式，例如 16:9。' : '像素尺寸格式不合法。'
    if (rule === 'max_ratio') return `${label}必须在 1:3 至 3:1 范围内。`
    if (rule === 'pixel_count') return '像素尺寸的总像素数超出平台限制。'
  }
  return errorMessage(error)
}

const workspaceClasses = {
  generatedImage: 'object-contain transition duration-500 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100',
  historyImage: 'size-full object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100',
  outputResultWrap: 'animate-in fade-in zoom-in-95 duration-500 motion-reduce:animate-none',
  slotSkeletonGlow: 'absolute inset-0 -translate-x-full bg-[linear-gradient(90deg,transparent_0%,rgba(var(--accent-rgb),0.16)_48%,transparent_100%)] animate-[shimmer_1.8s_linear_infinite] motion-reduce:animate-none',
  refRemove: 'opacity-100 transition-opacity duration-[var(--motion-fast)] group-focus-within:opacity-100 focus-visible:opacity-100 max-[760px]:opacity-100 [@media(pointer:coarse)]:opacity-100 motion-reduce:transition-none',
  panelSectionFinal: 'max-[760px]:p-3',
}

export function WorkspacePage({ initialTaskId }: { initialTaskId?: string }) {
  const app = useApp()
  const projects = useProjects()
  const creationCtx = useCreationMode()
  const selectedProjectID = projects.selectedProjectID
  const compactViewport = useCompactWorkspaceViewport()

  const [capability, setCapability] = useState<Capability | null>(null)
  const [editRefs, setEditRefs] = useState<Array<ReferenceAsset & { reference_invalid_reason?: string }>>([])
  const restoreGeneration = useRef(createWorkspaceRestoreGeneration()).current
  const [, refreshRestore] = useState(0)
  const restoreContext = useRef({ project: '', user: '', model: '', references: '' })

  const [prompt, setPrompt] = useState('')
  const [promptVariables, setPromptVariables] = useState<Record<string, string>>({})
  const [promptExpanded, setPromptExpanded] = useState(false)
  const [promptOptimization, setPromptOptimization] = useState(initialPromptOptimizationState)
  const [model, setModel] = useState('')
  const [editingReferenceID, setEditingReferenceID] = useState('')
  const [pendingMarks, setPendingMarks] = useState(false)
  const [editedReferenceIDs, setEditedReferenceIDs] = useState<string[]>([])
  const originalReferences = useRef(new Map<string, ReferenceAsset>())
  const [nativeDraft, setNativeDraft] = useState<NativeImageRequestFields>({})
  const [sizeMode, setSizeMode] = useState<WorkspaceSizeMode>('auto')
  const [baseResolution, setBaseResolution] = useState('')
  const [ratio, setRatio] = useState('')
  const [customRatio, setCustomRatio] = useState('')
  const [pixelSize, setPixelSize] = useState('')
  const [pixelSelection, setPixelSelection] = useState<WorkspacePixelSelection>('preset')
  const [customWidth, setCustomWidth] = useState('')
  const [customHeight, setCustomHeight] = useState('')
  const [count, setCount] = useState(1)
  const [quality, setQuality] = useState('auto')
	const [outputFormat, setOutputFormat] = useState('png')
	const [background, setBackground] = useState('')
  const [outputCompression, setOutputCompression] = useState(100)
  const [moderation, setModeration] = useState('auto')
  const [estimateSnapshot, setEstimateSnapshot] = useState<WorkspaceEstimateSnapshot>({ key: '', estimate: null, error: '' })
  const [records, setRecords] = useState<ImageTask[]>([])
  const recordsRef = useRef<ImageTask[]>(records)
  recordsRef.current = records
  const historyActions = useHistoryRecordActions()
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(() => initialTaskId?.trim() || null)
  const selectedTaskIdRef = useRef<string | null>(selectedTaskId)
  const projectSelectionRef = useRef<WorkspaceProjectSelection>({
    projectID: projects.selectedProjectID,
    generation: projects.selectionGeneration,
  })
  const [initialTaskLoading, setInitialTaskLoading] = useState(false)
  const [initialTaskError, setInitialTaskError] = useState('')
  const [initialTaskReloadKey, setInitialTaskReloadKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const referenceUploadsRef = useRef(new Set<AbortController>())

  useEffect(() => {
    setBusy(false)
    return () => {
      referenceUploadsRef.current.forEach((controller) => controller.abort())
      referenceUploadsRef.current.clear()
    }
  }, [selectedProjectID, projects.selectionGeneration])
  const [previewImage, setPreviewImage] = useState<ImagePreviewPayload | null>(null)
  const previewDetailImage: ImageResult | null = previewImage?.detailImage ?? (previewImage ? {
    id: previewImage.alt || 'preview',
    url: previewImage.url,
    download_url: previewImage.downloadUrl,
    width: previewImage.width ?? 0,
    height: previewImage.height ?? 0,
    publish_status: 'private',
    prompt: previewImage.prompt,
    aspect_ratio: previewImage.ratio,
    route_model_code: previewImage.model,
    author_name: app.profile?.display_name,
  } : null)
  const [outputTab, setOutputTab] = useState<OutputTab>('current')
  const [historyTaskDialog, setHistoryTaskDialog] = useState<ImageTask | null>(null)
  const [historyPreviewReturnTarget, setHistoryPreviewReturnTarget] = useState<{ taskId: string; imageId: string } | null>(null)
  const [galleryImportTarget, setGalleryImportTarget] = useState<'edit' | null>(null)
  const [galleryImages, setGalleryImages] = useState<GalleryImportItem[]>([])
  const galleryUploadAssetsRef = useRef(new Map<string, MediaAsset>())
  const [galleryImportLoading, setGalleryImportLoading] = useState(false)
  const [galleryImportBusy, setGalleryImportBusy] = useState(false)
  const [galleryImportFilter, setGalleryImportFilter] = useState<GalleryImportFilter>(defaultGalleryImportFilter)
  const [dragUpload, setDragUpload] = useState<DragUploadState>({ edit: false })
  const [renamingReferenceID, setRenamingReferenceID] = useState<string | null>(null)
  const [renamingReferenceName, setRenamingReferenceName] = useState('')
  const [renamingReferenceBusy, setRenamingReferenceBusy] = useState(false)
  const [parametersExpanded, setParametersExpanded] = useState(false)
  const [sheetDragOffset, setSheetDragOffset] = useState(0)
  const parametersHidden = workspaceParametersHidden(compactViewport, parametersExpanded)
  const [streamRetryKey, setStreamRetryKey] = useState(0)
  const streamRef = useRef<EventSource | null>(null)
  const streamGenerationRef = useRef<WorkspaceStreamGeneration | null>(null)
  const streamTokenRef = useRef<string | null>(null)
  const streamRetryCountRef = useRef(0)
  const streamRecoveryTimerRef = useRef<number | null>(null)
  const streamDisconnectNoticeRef = useRef(false)
  const streamExhaustedNoticeRef = useRef(false)
  const notifyRef = useRef(app.notify)
  const refreshAccountRef = useRef(app.refreshAccount)
  const completedNoticeRef = useRef<Set<string>>(new Set())
  const feedEndRef = useRef<HTMLDivElement | null>(null)
  const compactPromptEditorRef = useRef<PromptTemplateEditorHandle | null>(null)
  const expandedPromptEditorRef = useRef<PromptTemplateEditorHandle | null>(null)
  const pendingPromptAssetInsertRef = useRef<'compact' | 'expanded' | null>(null)
  const restoreParametersRef = useRef<RestoreParameters | null>(null)
  const pendingCreationDraftRef = useRef<WorkspaceCreationDraft | null | undefined>(undefined)
  const sheetDragRef = useRef<SheetDragState | null>(null)
  const suppressSheetClickRef = useRef(false)
  const sheetClickResetRef = useRef<number | null>(null)
  const taskType: ImageTaskType = editRefs.length || nativeDraft.operation === 'layer_decomposition' ? 'image_edit' : 'text_to_image'
  const referenceCount = editRefs.length
  restoreContext.current = { project: `${selectedProjectID}:${projects.selectionGeneration}`, user: app.profile?.id == null ? '' : String(app.profile.id), model, references: editRefs.map((item) => item.id).join(',') }
  restoreGeneration.reconcile(restoreContext.current)
  const pendingRestore = restoreGeneration.pending(restoreContext.current)
  useEffect(() => () => restoreGeneration.cancel(), [restoreGeneration])

  const requiredReferencesReady = workspaceRequiredReferencesReady(taskType, referenceCount)
  const projectReadiness = workspaceProjectReadiness({
    loading: projects.loading,
    error: projects.error,
    selectedProjectID: projects.selectedProjectID,
    selectedProject: projects.selectedProject,
  })
  const projectIDsKey = projects.projects
    .filter((project) => project.status === 'active')
    .map((project) => project.id)
    .sort()
    .join(',')

  notifyRef.current = app.notify

  useEffect(() => {
    setPromptVariables((current) => reconcilePromptVariables(prompt, current))
  }, [prompt])
  refreshAccountRef.current = app.refreshAccount
  projectSelectionRef.current = {
    projectID: projects.selectedProjectID,
    generation: projects.selectionGeneration,
  }

  useEffect(() => {
    selectedTaskIdRef.current = selectedTaskId
  }, [selectedTaskId])

  useEffect(() => {
    setRecords((items) => items.filter((task) => task.project_id === selectedProjectID))
    setHistoryTaskDialog(null)
    setHistoryPreviewReturnTarget(null)
    setPreviewImage(null)
    setGalleryImages([])
    setGalleryImportTarget(null)
  }, [selectedProjectID])

  useEffect(() => {
    if (!historyPreviewReturnTarget || previewImage || historyTaskDialog?.id !== historyPreviewReturnTarget.taskId) return undefined
    const frame = window.requestAnimationFrame(() => {
      const target = Array.from(document.querySelectorAll<HTMLElement>('[data-history-image-id]')).find((element) => (
        element.dataset.historyImageId === historyPreviewReturnTarget.imageId
      ))
      target?.focus()
      setHistoryPreviewReturnTarget((current) => current?.taskId === historyPreviewReturnTarget.taskId && current.imageId === historyPreviewReturnTarget.imageId ? null : current)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [historyPreviewReturnTarget, historyTaskDialog?.id, previewImage])

  // Load capability and refs on mount only (not on mode change)
  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      try {
        const nextCapability = await userApi.getCapabilities()
        if (!mounted) return
        setCapability(nextCapability)
      } catch (err) {
        if (mounted) notifyRef.current('error', errorMessage(err))
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void load()
    return () => { mounted = false }
  }, [])

  useEffect(() => {
    const taskId = initialTaskId?.trim() || ''
    setSelectedTaskId(taskId || null)
    setInitialTaskError('')
    if (!taskId) {
      setInitialTaskLoading(false)
      return undefined
    }
    if (projects.loading) {
      if (!recordsRef.current.some((item) => item.id === taskId)) setInitialTaskLoading(true)
      return undefined
    }
    if (projects.error) {
      setInitialTaskLoading(false)
      setInitialTaskError(projects.error)
      return undefined
    }
    if (!projectIDsKey) {
      setInitialTaskLoading(false)
      setInitialTaskError('没有可用项目，无法打开该任务。')
      return undefined
    }
    let cancelled = false
    const alreadyInRecords = recordsRef.current.some((item) => item.id === taskId)
    // Skip skeleton flash when clicking a task already present in memory!
    if (!alreadyInRecords || initialTaskReloadKey > 0) {
      setInitialTaskLoading(true)
    }
    async function loadInitialTask() {
      try {
        const task = await userApi.getTask(taskId)
        if (cancelled) return
        const taskProject = projects.projects.find((project) => project.status === 'active' && project.id === task.project_id)
        if (!task.project_id || !taskProject) {
          setInitialTaskError('任务所属项目不存在或无权访问。')
          return
        }
        if (projects.selectedProjectID !== task.project_id) projects.selectProject(task.project_id)
        setRecords((items) => mergeWorkspaceTaskRecords(items, task, { limit: 20, preserveIds: [taskId] }))
      } catch (err) {
        if (!cancelled && !alreadyInRecords) setInitialTaskError(errorMessage(err))
      } finally {
        if (!cancelled) setInitialTaskLoading(false)
      }
    }
    void loadInitialTask()
    return () => { cancelled = true }
  }, [initialTaskId, initialTaskReloadKey, projectIDsKey, projects.error, projects.loading])

  useEffect(() => () => {
    if (sheetClickResetRef.current !== null) window.clearTimeout(sheetClickResetRef.current)
    sheetDragRef.current = null
  }, [])

  useEffect(() => {
    const token = app.session?.token
    streamRef.current?.close()
    if (streamRecoveryTimerRef.current !== null) {
      window.clearTimeout(streamRecoveryTimerRef.current)
      streamRecoveryTimerRef.current = null
    }
    if (!token || !projectReadiness.ready) {
      streamGenerationRef.current = null
      streamTokenRef.current = null
      streamRetryCountRef.current = 0
      streamDisconnectNoticeRef.current = false
      streamExhaustedNoticeRef.current = false
      return undefined
    }
    const tokenChanged = streamTokenRef.current !== token
    if (tokenChanged) {
      streamTokenRef.current = token
      streamRetryCountRef.current = 0
      streamDisconnectNoticeRef.current = false
      streamExhaustedNoticeRef.current = false
    }
    const generation = createWorkspaceStreamGeneration(token, selectedProjectID, streamRetryCountRef.current)
    streamGenerationRef.current = generation
    const source = new EventSource(userApi.taskStreamUrl(token, selectedProjectID))
    function markStreamHealthy() {
      if (!workspaceStreamEventIsCurrent(generation, streamGenerationRef.current)) return
      markWorkspaceStreamHealthy(generation)
      streamRetryCountRef.current = 0
      streamDisconnectNoticeRef.current = false
      streamExhaustedNoticeRef.current = false
    }
    source.addEventListener('open', () => { markStreamHealthy() })
    source.addEventListener('history', (event) => {
      if (!workspaceStreamEventIsCurrent(generation, streamGenerationRef.current)) return
      const tasks = (JSON.parse((event as MessageEvent).data).map(toTask) as ImageTask[])
        .filter((task) => task.project_id === selectedProjectID)
      markStreamHealthy()
      setRecords((current) => replaceWorkspaceTaskRecords(current, tasks, {
        limit: 20,
        preserveIds: selectedTaskIdRef.current ? [selectedTaskIdRef.current] : [],
      }))
    })
    source.addEventListener('task', (event) => {
      if (!workspaceStreamEventIsCurrent(generation, streamGenerationRef.current)) return
      const next = toTask(JSON.parse((event as MessageEvent).data))
      markStreamHealthy()
      if (isTerminalStatus(next.status) && next.status === 'succeeded' && !completedNoticeRef.current.has(next.id)) {
        completedNoticeRef.current.add(next.id)
        if (selectedProjectID && next.project_id === selectedProjectID) notifyRef.current('success', '任务已完成，结果已同步到历史资产')
        void refreshAccountRef.current()
      }
      if (!selectedProjectID || next.project_id !== selectedProjectID) return
      setRecords((items) => mergeWorkspaceTaskRecords(items, next, {
        limit: 20,
        preserveIds: selectedTaskIdRef.current ? [selectedTaskIdRef.current] : [],
      }))
    })
    let recovering = false
    async function recoverStream() {
      if (recovering || streamRecoveryTimerRef.current !== null || !workspaceStreamRecoveryIsCurrent(generation, streamGenerationRef.current)) return
      recovering = true
      closeWorkspaceStreamGeneration(generation)
      source.close()
      if (streamRef.current === source) streamRef.current = null
      const decision = nextWorkspaceStreamRetry(generation)
      streamRetryCountRef.current = generation.retryCount
      if (!decision.retry) {
        if (!streamExhaustedNoticeRef.current) {
          streamExhaustedNoticeRef.current = true
          notifyRef.current('error', '任务状态连接恢复失败，请稍后刷新页面查看最新结果。')
        }
        return
      }
      if (!streamDisconnectNoticeRef.current) {
        streamDisconnectNoticeRef.current = true
        notifyRef.current('info', '任务状态连接已断开，正在自动恢复。')
      }
      try {
        const tasks = await userApi.listTasks({ project_id: selectedProjectID })
        if (!workspaceStreamRecoveryIsCurrent(generation, streamGenerationRef.current)) return
        setRecords((current) => replaceWorkspaceTaskRecords(current, tasks, {
          limit: 20,
          preserveIds: selectedTaskIdRef.current ? [selectedTaskIdRef.current] : [],
        }))
        setStreamRetryKey((value) => value + 1)
      } catch {
        if (!workspaceStreamRecoveryIsCurrent(generation, streamGenerationRef.current)) return
        recovering = false
        streamRecoveryTimerRef.current = window.setTimeout(() => {
          streamRecoveryTimerRef.current = null
          void recoverStream()
        }, 400 * decision.attempt)
      }
    }
    source.addEventListener('error', () => { void recoverStream() })
    streamRef.current = source
    return () => {
      if (streamRecoveryTimerRef.current !== null) {
        window.clearTimeout(streamRecoveryTimerRef.current)
        streamRecoveryTimerRef.current = null
      }
      source.close()
      if (streamRef.current === source) streamRef.current = null
      closeWorkspaceStreamGeneration(generation)
      if (workspaceStreamRecoveryIsCurrent(generation, streamGenerationRef.current)) streamGenerationRef.current = null
    }
  }, [app.session?.token, projectReadiness.ready, selectedProjectID, streamRetryKey])

  const shouldScrollToNewTaskRef = useRef(false)
  useEffect(() => {
    if (!shouldScrollToNewTaskRef.current) return
    shouldScrollToNewTaskRef.current = false
    feedEndRef.current?.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [records])

  const applyCreationDraft = useCallback((draft: WorkspaceCreationDraft) => {
    if (!capability) return undefined
    if (reservations.pending().image) { notifyRef.current('warn', '引用正在添加，请等待完成后复用配置。'); return undefined }
    let normalized: ReturnType<typeof normalizeWorkspaceCreationDraft>
    try {
      normalized = normalizeWorkspaceCreationDraft(draft.intent === 'asset-edit' && !draft.route_model_code && admissionLive.current.model ? { ...draft, route_model_code: admissionLive.current.model } : draft, capability)
    } catch (err) {
      pendingCreationDraftRef.current = null
      notifyRef.current('error', errorMessage(err))
      return undefined
    }
    const values = normalized.values
    setNativeDraft(nativeImageFields(draft))
    restoreContext.current = { ...restoreContext.current, model: values.route_model_code }
    const ticket = restoreGeneration.begin({ ...restoreContext.current })
    refreshRestore((value) => value + 1)
    restoreParametersRef.current = {
      routeModelCode: values.route_model_code,
		sizeMode: values.size_mode === 'auto' ? 'auto' : values.size_mode === 'pixel' ? 'pixel' : 'ratio',
      baseResolution: values.base_resolution,
      aspectRatio: values.aspect_ratio,
      pixelSize: values.pixel_size,
      quality: values.quality,
		outputFormat: values.output_format,
		background: values.background,
      outputCompression: values.output_compression,
      moderation: values.moderation,
      imageCount: values.image_count,
    }
    setPrompt(values.prompt)
    setModel(values.route_model_code)
    setSizeMode(values.size_mode === 'auto' ? 'auto' : values.size_mode === 'pixel' ? 'pixel' : 'ratio')
    setBaseResolution(values.base_resolution)
    setRatio(values.aspect_ratio)
    setPixelSize(values.pixel_size)
    setQuality(values.quality)
	setOutputFormat(values.output_format)
	setBackground(values.background)
    setOutputCompression(values.output_compression)
    setModeration(values.moderation)
    setCount(values.image_count)

    async function restoreReferences() {
      const restored = await Promise.all(values.reference_asset_ids.map(async (assetID) => {
        try {
          return await userApi.getReferenceAsset(assetID)
        } catch {
          return null
        }
      }))
      if (!restoreGeneration.current(ticket, restoreContext.current)) {
        restoreGeneration.finish(ticket)
        refreshRestore((value) => value + 1)
        return
      }
      const accessible = restored.filter((asset): asset is ReferenceAsset => Boolean(asset))
      restoreGeneration.finish(ticket)
      refreshRestore((value) => value + 1)
      setEditRefs(accessible)
      const missing = values.reference_asset_ids.length - accessible.length
      const notices = [...normalized.notices]
      if (missing > 0) notices.push(`${missing} 张引用图片已失效或无权访问，未恢复到创作台。`)
      if (values.task_type === 'image_edit' && !accessible.length) notices.push('没有可访问的引用图片，已按文生图配置恢复。')
      notifyRef.current(notices.length ? 'info' : 'success', notices.length ? `已复用配置：${notices.join(' ')}` : '已完整恢复生成配置')
      pendingCreationDraftRef.current = null
    }
    void restoreReferences()
    return () => { restoreGeneration.finish(ticket); refreshRestore((value) => value + 1) }
  }, [capability])

  useEffect(() => {
    if (!capability) return undefined
    if (pendingCreationDraftRef.current === undefined) {
      pendingCreationDraftRef.current = consumeWorkspaceCreationDraft(window.sessionStorage, window.history)
    }
    const draft = pendingCreationDraftRef.current
    if (!draft) return undefined
    return applyCreationDraft(draft)
  }, [applyCreationDraft, capability])

  useEffect(() => {
    const restore = () => {
      const draft = consumeWorkspaceCreationDraft(window.sessionStorage, window.history)
      if (draft) applyCreationDraft(draft)
    }
    window.addEventListener(creationReuseEvent, restore)
    return () => window.removeEventListener(creationReuseEvent, restore)
  }, [applyCreationDraft])

  function reuseTaskConfig(task: ImageTask) {
    try {
      void applyCreationDraft(workspaceCreationDraftFromSnapshot(task))
    } catch (err) {
      app.notify('error', errorMessage(err))
    }
  }

  useEffect(() => {
    if (capability && !model) setModel(capability.model_groups[0]?.code ?? '')
  }, [capability, model])

  const availableModels = useMemo(() => capability?.model_groups ?? [], [capability])
  const rawSelectedModel = useMemo(() => availableModels.find((item) => item.code === model), [availableModels, model])
  const selectedModel = useMemo(() => { const scoped = workspaceModelForTask(rawSelectedModel, taskType); return scoped ? nativeWorkspaceModel(scoped) : undefined }, [rawSelectedModel, taskType])
  const modelSelectionError = !rawSelectedModel ? '所选型号已不可用或无权访问，请手动选择其他型号。'
    : !rawSelectedModel.task_types.includes(taskType) ? '当前型号不支持此创作操作，请移除引用或手动选择支持的型号。' : ''
  const editModel = workspaceModelForTask(rawSelectedModel, 'image_edit')
  const editProfile = editModel?.native_image_profile
  const admissionPolicy: ReferenceAdmissionPolicy<'image'> = {
    limits: { image: nativeDraft.operation === 'layer_decomposition' ? 1 : editModel?.max_reference_image_count == null ? editProfile?.max_reference_images ?? null : Math.min(editModel.max_reference_image_count, editProfile?.max_reference_images ?? Infinity) },
    reason: !rawSelectedModel ? modelSelectionError : !rawSelectedModel.task_types.includes('image_edit') || editProfile && !editProfile.operations.includes(nativeDraft.operation === 'layer_decomposition' ? 'layer_decomposition' : 'edit') ? '当前型号不支持此引用操作，请手动选择支持的型号。' : nativeDraft.operation === 'layer_decomposition' ? nativeLayerModeUnavailableReason(editProfile, editModel?.native_image_layer_pricing_confirmed === true, editModel?.native_image_layer_unavailable_reason) || undefined : undefined,
  }
  const admissionMounted = useRef(true)
  useEffect(() => { admissionMounted.current = true; return () => { admissionMounted.current = false } }, [])
  const reservations = useRef(createReferenceReservations<'image'>()).current
  const admissionLive = useRef({ policy: admissionPolicy, refs: editRefs, model, projectID: selectedProjectID, profile: editProfile, operation: nativeDraft.operation })
  admissionLive.current = { policy: admissionPolicy, refs: editRefs, model, projectID: selectedProjectID, profile: editProfile, operation: nativeDraft.operation }
  const [, setReservationVersion] = useState(0)
  const referenceError = editRefs.find((asset) => asset.reference_invalid_reason)?.reference_invalid_reason || (editRefs.length ? referenceAdmission({ policy: admissionPolicy, current: editRefs, incoming: [], kind: () => 'image' as const, key: (item) => item.id }).reason : '')

	const sizeModes = useMemo(() => workspaceSizeModeOptions(selectedModel), [selectedModel])
  const baseResolutionOptionsForModel = useMemo(() => baseResolutionOptions(selectedModel), [selectedModel])
	const ratios = useMemo(() => workspaceRatioOptions(selectedModel, capability?.aspect_ratios ?? []), [selectedModel, capability])
	const pixelSizes = useMemo(() => workspacePixelOptions(selectedModel, capability?.pixel_sizes ?? []), [selectedModel, capability])
	const outputOptions = useMemo(() => workspaceOutputOptions(selectedModel), [selectedModel])
	const backgroundOptions = useMemo(() => workspaceBackgroundOptions(selectedModel), [selectedModel])
  const imageCountLimit = nativeDraft.operation === 'layer_decomposition' ? 1 : nativeImageCountLimit(selectedModel?.native_image_profile, workspaceTaskImageSafetyLimit)
  const compressionVisible = workspaceCompressionVisible(selectedModel, outputFormat)
  const customSizeSupported = workspaceCustomSizeSupported(selectedModel) && sizeModes.includes('pixel')
	const customSizeNormalization = useMemo(() => selectedModel?.native_image_profile ? nativeImageDimensions(selectedModel.native_image_profile, customWidth, customHeight) : normalizeWorkspaceCustomSize(customWidth, customHeight, selectedModel), [customWidth, customHeight, selectedModel])
  const effectivePixelSize = pixelSelection === 'custom' && customSizeSupported
    ? customSizeNormalization.valid ? customSizeNormalization.size : ''
		: pixelSize
  const customRatioSupported = workspaceCustomRatioSupported(selectedModel) && sizeModes.includes('ratio')
  const effectiveRatio = ratio === 'custom' ? customRatio : ratio
  const sizeParameterError = selectedModel?.native_image_profile && sizeMode === 'pixel' && pixelSelection === 'custom' ? customSizeNormalization.error ?? '' : workspaceSizeParameterError({ sizeMode, pixelSelection, customWidth, customHeight, ratio, customRatio, customRatioSupported, model: selectedModel })
  const ratioPixelEstimate = useMemo(
    () => workspaceRatioPixelEstimate(baseResolution, effectiveRatio, selectedModel?.auto_base_resolution_by_task_type?.[taskType]),
    [baseResolution, effectiveRatio, selectedModel, taskType],
  )

  useEffect(() => {
    if (!capability || !selectedModel) return
    const restoreParameters = restoreParametersRef.current
    const waitingForPreferredModel = Boolean(
      restoreParameters?.routeModelCode
      && availableModels.some((item) => item.code === restoreParameters.routeModelCode)
      && selectedModel?.code !== restoreParameters.routeModelCode,
    )
    if (waitingForPreferredModel) return

    setSizeMode((current) => chooseWorkspaceSizeMode(sizeModes, restoreParameters?.sizeMode, selectedModel.native_image_profile ? undefined : current))
    setBaseResolution((current) => matchWorkspaceCapabilityOption(baseResolutionOptionsForModel, restoreParameters?.baseResolution ?? current) ?? baseResolutionOptionsForModel[0] ?? '')
	const candidateRatio = restoreParameters?.aspectRatio ?? (ratio === 'custom' ? customRatio : ratio)
	if (customRatioSupported && candidateRatio && !ratios.includes(candidateRatio) && workspaceCustomRatioValid(candidateRatio)) {
		setRatio('custom')
		setCustomRatio(candidateRatio)
	} else {
		setRatio(candidateRatio && ratios.includes(candidateRatio) ? candidateRatio : ratios[0] ?? '')
		setCustomRatio('')
	}
    const candidatePixelSize = restoreParameters?.pixelSize ?? effectivePixelSize
    const restoredCustomDimensions = customSizeSupported && candidatePixelSize && !pixelSizes.includes(candidatePixelSize)
      ? parsePixelDimensions(candidatePixelSize)
      : null
    if (restoredCustomDimensions) {
      setPixelSelection('custom')
      setCustomWidth(String(restoredCustomDimensions.width))
      setCustomHeight(String(restoredCustomDimensions.height))
    } else if (selectedModel.native_image_profile && customSizeSupported) {
      setPixelSelection('custom')
      const dimensions = parsePixelDimensions(candidatePixelSize ?? '')
      setCustomWidth(String(dimensions?.width ?? 1024))
      setCustomHeight(String(dimensions?.height ?? 1024))
    } else {
      setPixelSelection('preset')
      setCustomWidth('')
      setCustomHeight('')
    }
    setPixelSize((current) => {
      const target = restoreParameters?.pixelSize ?? current
      return target && pixelSizes.includes(target) ? target : pixelSizes[0] ?? ''
    })
	setQuality((current) => matchWorkspaceCapabilityOption(outputOptions.quality, restoreParameters?.quality ?? current) ?? outputOptions.quality[0] ?? '')
	const nextFormat = matchWorkspaceCapabilityOption(outputOptions.outputFormat, restoreParameters?.outputFormat ?? outputFormat) ?? outputOptions.outputFormat[0] ?? ''
	setOutputFormat(nextFormat)
	setBackground(workspaceBackgroundForFormat(selectedModel, restoreParameters?.background ?? background, nextFormat))
    setOutputCompression((current) => restoreParameters?.outputCompression ?? current ?? 100)
	setModeration((current) => matchWorkspaceCapabilityOption(outputOptions.moderation, restoreParameters?.moderation ?? current) ?? outputOptions.moderation[0] ?? '')
    setCount((current) => Math.min(imageCountLimit, normalizeWorkspaceImageCount(restoreParameters?.imageCount ?? current)))
    restoreParametersRef.current = null
  }, [taskType, capability, selectedModel, availableModels, sizeModes, baseResolutionOptionsForModel, ratios, pixelSizes, outputOptions, customSizeSupported, customRatioSupported, imageCountLimit])

  useEffect(() => {
    if (!selectedModel) return
    const normalized = normalizeWorkspaceOutputParameters(selectedModel, { quality, outputFormat, outputCompression, moderation })
    if (normalized.quality !== quality) setQuality(normalized.quality)
    if (normalized.outputFormat !== outputFormat) setOutputFormat(normalized.outputFormat)
    if (normalized.outputCompression !== outputCompression) setOutputCompression(normalized.outputCompression)
	if (normalized.moderation !== moderation) setModeration(normalized.moderation)
  }, [selectedModel, quality, outputFormat, outputCompression, moderation])

	useEffect(() => {
		const next = workspaceBackgroundForFormat(selectedModel, background, outputFormat)
		if (next !== background) setBackground(next)
	}, [selectedModel, background, outputFormat])

	const sizeParametersReady = sizeMode === 'auto' ? true : sizeMode === 'pixel'
		? Boolean(effectivePixelSize && (pixelSelection === 'custom' ? customSizeSupported && customSizeNormalization.valid : pixelSizes.includes(pixelSize)))
		: Boolean(baseResolution && effectiveRatio && baseResolutionOptionsForModel.includes(baseResolution) && (ratios.includes(effectiveRatio) || customRatioSupported && workspaceCustomRatioValid(effectiveRatio)))

  const workspaceMarkContext = useRef({ projectID: projects.selectedProjectID, userID: app.profile?.id, model, operation: nativeDraft.operation, ids: editRefs.map((item) => item.id) })
  workspaceMarkContext.current = { projectID: projects.selectedProjectID, userID: app.profile?.id, model, operation: nativeDraft.operation, ids: editRefs.map((item) => item.id) }
  const cleanNativeDraft = userNativeImageFields(nativeDraft, selectedModel?.native_image_profile, editRefs.length)
  useEffect(() => {
    if (!selectedModel) return
    const clean = userNativeImageFields(nativeDraft, selectedModel.native_image_profile, editRefs.length)
    if (JSON.stringify(clean) !== JSON.stringify(nativeDraft)) setNativeDraft(clean)
  }, [nativeDraft, selectedModel, editRefs.length])
  const platformReferencePolicy = referenceImagePolicy(capability)
  const referenceFilePolicy = editProfile ? nativeImageReferencePolicy(editProfile, nativeDraft.operation, platformReferencePolicy.maxBytes) : platformReferencePolicy
  const incompatibleReference = editRefs.some((asset) => asset.mime_type && !referenceFilePolicy.allowedMIMETypes.includes(asset.mime_type) || (asset.file_size_bytes ?? 0) > referenceFilePolicy.maxBytes)
  const layerParameterError = nativeDraft.operation === 'layer_decomposition' ? nativeLayerUnavailableReason(selectedModel?.native_image_profile, editRefs.length, selectedModel?.native_image_layer_pricing_confirmed === true, selectedModel?.native_image_layer_unavailable_reason) : ''
  const nativeParameterError = incompatibleReference ? '已有引用格式或大小不受当前型号支持，请移除对应引用或手动选择型号。' : layerParameterError || (pendingMarks ? '请先保存或放弃引用标记' : nativeImageValidation(selectedModel?.native_image_profile, cleanNativeDraft, editRefs.length))
  const parametersReady = Boolean(
    !pendingRestore && !modelSelectionError && !referenceError && !nativeParameterError && !(reservations.pending().image ?? 0) &&
    selectedModel
    && count
	&& sizeModes.includes(sizeMode)
	&& sizeParametersReady
	&& outputOptions.quality.includes(quality)
	&& outputOptions.outputFormat.includes(outputFormat)
	&& outputOptions.moderation.includes(moderation)
	&& (!background || backgroundOptions.includes(background))
	&& (!compressionVisible || (outputCompression >= 1 && outputCompression <= 100))
    && count <= imageCountLimit
    && count >= 1
    && requiredReferencesReady,
  )

  const estimatePayload = useMemo<EstimateRequest>(() => ({
      ...(selectedModel?.native_image_profile ? { ...cleanNativeDraft, ...(nativeDraft.operation === 'layer_decomposition' ? { size_mode: 'auto' } : {}) } : {}),
		task_type: taskType,
		route_model_code: model,
		size_mode: nativeDraft.operation === 'layer_decomposition' && selectedModel?.native_image_profile ? 'auto' : sizeMode,
		...(sizeMode === 'ratio' ? { base_resolution: baseResolution, aspect_ratio: effectiveRatio } : {}),
		...(sizeMode === 'pixel' ? { pixel_size: effectivePixelSize } : {}),
	quality,
	output_format: outputFormat,
	...(background ? { background } : {}),
	output_compression: compressionVisible ? outputCompression : 100,
	moderation,
    image_count: count,
    reference_asset_ids: taskType === 'image_edit' ? editRefs.map((item) => item.id) : [],
  }), [nativeDraft, selectedModel, taskType, model, sizeMode, baseResolution, effectiveRatio, quality, outputFormat, background, compressionVisible, outputCompression, moderation, effectivePixelSize, count, editRefs])
  const estimateKey = useMemo(() => workspaceEstimateKey(estimatePayload), [estimatePayload])
  const currentEstimate = currentWorkspaceEstimate(estimateKey, estimateSnapshot)
  const estimate = currentEstimate.estimate
  const estimateError = currentEstimate.error
  const displayedResolvedSize = workspaceDisplayedResolvedSize(estimateKey, estimateSnapshot, ratioPixelEstimate)

  useEffect(() => {
    if (!capability || !model || !parametersReady) {
      return undefined
    }
    let cancelled = false
    const requestedKey = estimateKey
    const timer = window.setTimeout(async () => {
      try {
        const nextEstimate = await userApi.estimate(estimatePayload)
        if (!cancelled) {
          setEstimateSnapshot({ key: requestedKey, estimate: nextEstimate, error: '' })
        }
      } catch (err) {
        if (!cancelled) {
          const message = generationParameterErrorMessage(err)
          setEstimateSnapshot({ key: requestedKey, estimate: null, error: message })
        }
      }
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [capability, estimateKey, estimatePayload, model, parametersReady])

  const referencePolicy = referenceFilePolicy
  const referenceAccept = editProfile ? nativeImageReferenceAccept(editProfile, nativeDraft.operation) : referenceImageAccept(referencePolicy)
  const maxReferenceUploadBytes = referencePolicy.maxBytes
  const maxReferenceUploadLabel = formatFileSize(maxReferenceUploadBytes)
  const referenceFormatLabel = referencePolicy.allowedFormats.map((format) => format.toUpperCase()).join('、')
  const maxReferenceImages = pendingRestore || admissionPolicy.reason ? 0 : admissionPolicy.limits.image ?? 0
  const editRemainingLimit = Math.max(0, maxReferenceImages - editRefs.length - (reservations.pending().image ?? 0))
  useEffect(() => {
    const pending = new Set<string>()
    const controllers = new Set<AbortController>()
    const selection = { ...projectSelectionRef.current }
    const onMediaUploadCompleted = (event: Event) => {
      const detail = (event as CustomEvent<MediaUploadCompletedDetail>).detail
      if (!detail?.assetID || detail.mediaType !== 'image' || detail.target || detail.projectID !== selectedProjectID || pending.has(detail.assetID)) return
      pending.add(detail.assetID)
      const controller = new AbortController()
      controllers.add(controller)
      void admitReferences([detail.asset], (asset) => asset.id, async () => {
        const reference = await userApi.getReadyMediaReference(detail.asset, selectedProjectID, { signal: controller.signal })
        if (controller.signal.aborted || !workspaceSubmissionIsCurrent(selection, projectSelectionRef.current)) throw new DOMException('操作已取消', 'AbortError')
        return [reference]
      }).catch((error) => {
        if (!controller.signal.aborted && workspaceSubmissionIsCurrent(selection, projectSelectionRef.current)) notifyRef.current('error', uploadErrorMessage(error))
      }).finally(() => { pending.delete(detail.assetID); controllers.delete(controller) })
    }
    window.addEventListener(MEDIA_UPLOAD_COMPLETED_EVENT, onMediaUploadCompleted)
    return () => {
      window.removeEventListener(MEDIA_UPLOAD_COMPLETED_EVENT, onMediaUploadCompleted)
      controllers.forEach((controller) => controller.abort())
    }
  }, [maxReferenceImages, selectedProjectID, projects.selectionGeneration, model, nativeDraft.operation])
  const remainingGalleryImportLimit = editRemainingLimit

  async function admitReferences<T>(incoming: T[], key: ((item: T) => string) | undefined, load: () => Promise<ReferenceAsset[]>) {
    if (restoreGeneration.pending(restoreContext.current)) { app.notify('warn', '正在恢复创作引用，请等待完成后再添加。'); return null }
    const context = admissionLive.current
    const selection = { ...projectSelectionRef.current }
    const request = reservations.reserve<unknown>(context.policy, context.refs, incoming, () => 'image', key ? (item) => typeof item === 'object' && item !== null && 'id' in item ? String(item.id) : key(item as T) : undefined)
    if (!request.ok || request.token === undefined) { app.notify('warn', request.reason); return null }
    setReservationVersion((value) => value + 1)
    try {
      const assets = await load()
      const live = admissionLive.current
      if (!admissionMounted.current || !workspaceSubmissionIsCurrent(selection, projectSelectionRef.current)) return null
      if (context.model !== live.model || context.projectID !== live.projectID || context.operation !== live.operation) { app.notify('warn', '型号、操作或项目已变化，本批引用未添加，请重试。'); return null }
      for (const asset of assets) {
        const formatError = referenceAssetError(asset)
        if (formatError) { app.notify('warn', formatError); return null }
      }
      const result = referenceAdmission({ policy: live.policy, current: live.refs, incoming: assets, reserved: reservations.pending(request.token), kind: () => 'image' as const, key: (item) => item.id })
      if (!result.ok) { app.notify('warn', result.reason); return null }
      admissionLive.current = { ...live, refs: result.merged }
      setEditRefs(result.merged)
      return result.added
    } finally {
      reservations.release(request.token)
      setReservationVersion((value) => value + 1)
    }
  }
  function referenceAssetError(asset: { mime_type?: string; size_bytes?: number; file_size_bytes?: number }) {
    const policy = admissionLive.current.profile ? nativeImageReferencePolicy(admissionLive.current.profile, admissionLive.current.operation, platformReferencePolicy.maxBytes) : referencePolicy
    if (asset.mime_type && !policy.allowedMIMETypes.includes(asset.mime_type)) return '资产图片格式不受当前型号支持，本批未导入。'
    if ((asset.file_size_bytes ?? asset.size_bytes ?? 0) > policy.maxBytes) return '资产图片超过当前型号大小限制，本批未导入。'
    return ''
  }
  const promptTemplateParse = useMemo(() => parsePromptTemplate(prompt), [prompt])
  const promptReferenceBindings = useMemo(() => buildPromptReferenceBindings(prompt, editRefs), [editRefs, prompt])
  const promptVariableState = useMemo(() => promptVariableValidation(prompt, promptVariables), [prompt, promptVariables])
  const promptExpandedLength = useMemo(() => expandedPromptCodePointLength(prompt, promptVariables, promptReferenceBindings.bindings), [prompt, promptReferenceBindings.bindings, promptVariables])
  const promptTemplateIssue = promptTemplateParse.error?.message
    || (promptReferenceBindings.unresolved.length ? `未关联资产：${promptReferenceBindings.unresolved.join('、')}` : '')
    || (promptVariableState.missing.length ? `请填写变量：${promptVariableState.missing.join('、')}` : '')
    || (promptVariableState.tooLong.length ? `变量内容超过长度限制：${promptVariableState.tooLong.join('、')}` : '')
    || (promptExpandedLength > 4000 ? '变量填充后的提示词超过 4000 个字符。' : '')
  const newestTask = records[records.length - 1] ?? null
  const selectedTask = selectedTaskId ? records.find((task) => task.id === selectedTaskId) ?? null : null
  const latestTask = selectedTask ?? newestTask
  const workspaceView = useMemo(() => createWorkspaceViewModel({
    capability,
    taskType,
    referenceCount,
    requiredReferencesReady,
    selectedModelCode: model,
    parametersReady,
    parameterError: sizeParameterError,
    prompt,
    estimatePending: Boolean(capability && model && parametersReady && currentEstimate.pending),
    estimateError,
    estimate,
    busy,
    task: latestTask,
  }), [capability, taskType, referenceCount, requiredReferencesReady, model, parametersReady, sizeParameterError, prompt, estimateError, estimate, busy, latestTask])
  const baseGenerateReadiness = projectReadiness.ready
    ? workspaceView.generate
    : { disabled: true, reason: projectReadiness.reason, showRechargeAction: false }
  const blockingReason = (pendingRestore ? '正在恢复创作引用，请等待完成。' : '') || modelSelectionError || referenceError || nativeParameterError || ((reservations.pending().image ?? 0) > 0 ? '引用正在添加，请等待完成。' : '') || promptTemplateIssue
  const generateReadiness = blockingReason
    ? { disabled: true, reason: blockingReason, showRechargeAction: false }
    : baseGenerateReadiness
  const historyTasks = useMemo(() => (
    [...records].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  ), [records])

  async function refreshWorkspaceImage(imageId: string) {
    const projection = await mediaAccess.preview({ kind: 'image', scope: 'private', id: imageId })
    const refreshedURL = userApi.imageAssetUrl(projection.url, app.session?.token)
    setRecords((tasks) => tasks.map((task) => patchTaskImageAccess(task, imageId, refreshedURL, projection.expires_at)))
    setHistoryTaskDialog((task) => task ? patchTaskImageAccess(task, imageId, refreshedURL, projection.expires_at) : null)
    setPreviewImage((current) => {
      if (current?.mediaResource?.kind !== 'image' || current.mediaResource.id !== imageId) return current
      return {
        ...current,
        url: refreshedURL,
        downloadUrl: refreshedURL,
        mediaExpiresAt: projection.expires_at,
        detailImage: current.detailImage ? { ...current.detailImage, url: refreshedURL, download_url: refreshedURL, preview_expires_at: projection.expires_at } : current.detailImage,
      }
    })
    return refreshedURL
  }

  async function refreshWorkspaceReference(assetId: string) {
    const projection = await mediaAccess.preview({ kind: 'reference', scope: 'private', id: assetId })
    const refreshedURL = userApi.imageAssetUrl(projection.url, app.session?.token)
    setEditRefs((assets) => assets.map((asset) => asset.id === assetId ? { ...asset, preview_url: refreshedURL, download_url: refreshedURL, preview_expires_at: projection.expires_at } : asset))
    setRecords((tasks) => tasks.map((task) => patchTaskReferenceAccess(task, assetId, refreshedURL, projection.expires_at)))
    setHistoryTaskDialog((task) => task ? patchTaskReferenceAccess(task, assetId, refreshedURL, projection.expires_at) : null)
    setPreviewImage((current) => current?.mediaResource?.kind === 'reference' && current.mediaResource.id === assetId
      ? { ...current, url: refreshedURL, downloadUrl: refreshedURL, mediaExpiresAt: projection.expires_at }
      : current)
    return refreshedURL
  }

  async function refreshGalleryImportImage(imageId: string) {
    const projection = await mediaAccess.preview({ kind: 'image', scope: 'private', id: imageId })
    const refreshedURL = userApi.imageAssetUrl(projection.url, app.session?.token)
    setGalleryImages((items) => items.map((image) => image.id === imageId
      ? { ...image, url: refreshedURL, download_url: refreshedURL, preview_expires_at: projection.expires_at }
      : image))
    return refreshedURL
  }

  async function refreshWorkspaceResource(resource: MediaResource) {
    return resource.kind === 'reference'
      ? refreshWorkspaceReference(resource.id)
      : refreshWorkspaceImage(resource.id)
  }

  async function downloadWorkspaceResource(resource: MediaResource, filename: string) {
    try {
      const projection = await mediaAccess.download(resource)
      startMediaDownload(userApi.imageAssetUrl(projection.url, app.session?.token), filename)
    } catch (err) {
      app.notify('error', errorMessage(err))
    }
  }

  async function downloadWorkspaceImage(image: ImageResult) {
    try {
      const projection = await mediaAccess.download({ kind: 'image', scope: 'private', id: image.id })
      startMediaDownload(userApi.imageAssetUrl(projection.url, app.session?.token), workspaceImageFilename(image))
    } catch (err) {
      app.notify('error', errorMessage(err))
    }
  }

  async function openGalleryImport(target: 'edit', promptInsertTarget: 'compact' | 'expanded' | null = null) {
    const remaining = editRemainingLimit
    if (admissionPolicy.reason || remaining <= 0) {
      pendingPromptAssetInsertRef.current = null
      app.notify('warn', admissionPolicy.reason || '当前模型的参考图数量已达上限，请先移除一张。')
      return
    }
    pendingPromptAssetInsertRef.current = promptInsertTarget
    setGalleryImportTarget(target)
    setGalleryImportFilter(defaultGalleryImportFilter)
    setGalleryImportLoading(true)
    try {
      const [generated, uploaded] = await Promise.all([
        userApi.listGalleryImages(1, 100, selectedProjectID).then((items) => items.map(generatedImageAsGalleryItem)),
        userApi.listMediaAssets({ media_type: 'image', source_type: 'local_upload', ...(selectedProjectID ? { project_id: selectedProjectID } : {}), limit: 100, sort_by: 'created_at', sort_order: 'desc' })
          .then(({ items }) => {
            galleryUploadAssetsRef.current = new Map(items.map((asset) => [asset.id, asset]))
            return items.map(uploadedAssetAsGalleryItem)
          })
          .catch(() => [] as GalleryImportItem[]),
      ])
      setGalleryImages([...uploaded, ...generated])
    } catch (err) {
      app.notify('error', errorMessage(err))
    } finally {
      setGalleryImportLoading(false)
    }
  }

  async function confirmGalleryImport(selectedIds: string[]) {
    if (!galleryImportTarget || !selectedIds.length) return
    if (selectedIds.some((id) => { const image = galleryImages.find((item) => item.id === id); return !image || referenceAssetError(image) })) { app.notify('warn', '所选资产格式或大小不符合当前型号要求，本批未导入。'); return }
    const selection = [...new Set(selectedIds)]
    const { galleryIds, uploadIds } = splitGalleryImportSelection(selection, galleryImages)
    setGalleryImportBusy(true)
    try {
      const assets = await admitReferences(selection, (id) => id, async () => {
        const imported: ReferenceAsset[] = []
        // Unified media IDs project to references directly; no alias conversion.
        if (uploadIds.length) {
          imported.push(...await Promise.all(uploadIds.map(async (id) => {
            const asset = galleryUploadAssetsRef.current.get(id) ?? await userApi.getMediaAsset(id)
            return userApi.getReadyMediaReference(asset, selectedProjectID)
          })))
        }
        if (galleryIds.length) imported.push(...await userApi.importReferenceAssetsFromGallery(galleryIds))
        return imported
      })
      if (!assets) return
      const promptInsertTarget = pendingPromptAssetInsertRef.current
      const promptEditorRef = promptInsertTarget === 'expanded' ? expandedPromptEditorRef : promptInsertTarget === 'compact' ? compactPromptEditorRef : null
      for (const asset of assets) {
        const name = asset.name?.trim()
        if (name) promptEditorRef?.current?.insertToken('reference', name)
      }
      pendingPromptAssetInsertRef.current = null
      setGalleryImportTarget(null)
      app.notify('success', galleryImportSuccessMessage(assets.length))
    } catch (err) {
      app.notify('error', errorMessage(err))
    } finally {
      setGalleryImportBusy(false)
    }
  }

  async function uploadReferenceFiles(files: File[], target: UploadTarget) {
    if (!files.length) return
    if (!projectReadiness.ready || !selectedProjectID) {
      app.notify('error', projectReadiness.reason || '请先选择项目再上传参考图。')
      return
    }
    const accepted: File[] = []
    const rejected: string[] = []
    for (const file of files) {
      const nativeError = editProfile ? nativeImageReferenceFileError(file, editProfile, nativeDraft.operation, platformReferencePolicy.maxBytes) : null
      const validation = nativeError !== null ? { ok: !nativeError, message: nativeError } : validateReferenceImageFile(file, referencePolicy)
      if (validation.ok) accepted.push(file)
      else rejected.push(validation.message ?? `${file.name} 不符合图片上传要求。`)
    }
    if (rejected.length) {
      app.notify('warn', rejected.length === 1 ? rejected[0] : `${rejected.length} 个文件不符合上传要求，本批未上传。${rejected[0] ? ` ${rejected[0]}` : ''}`)
    }
    if (rejected.length || !accepted.length) return
    const selection = { ...projectSelectionRef.current }
    const controller = new AbortController()
    referenceUploadsRef.current.add(controller)
    setBusy(true)
    try {
      const uploaded = await admitReferences(accepted, undefined, async () => {
        const results = await Promise.allSettled(accepted.map((file) => userApi.uploadReferenceAsset(file, selectedProjectID, { signal: controller.signal, accessToken: app.session?.token })))
        if (controller.signal.aborted || !workspaceSubmissionIsCurrent(selection, projectSelectionRef.current)) throw new DOMException('操作已取消', 'AbortError')
        const failed = results.find((result) => result.status === 'rejected')
        window.dispatchEvent(new CustomEvent(MEDIA_ASSETS_CHANGED_EVENT, { detail: { projectID: selectedProjectID } }))
        if (failed?.status === 'rejected') throw new Error(`本批参考图未添加，已上传的文件可在资产列表查看。${uploadErrorMessage(failed.reason)}`)
        return results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
      })
      if (uploaded?.length) app.notify('success', `已上传并处理完成 ${uploaded.length} 张参考图`)
    } catch (err) {
      if (!controller.signal.aborted && workspaceSubmissionIsCurrent(selection, projectSelectionRef.current)) app.notify('error', uploadErrorMessage(err))
    } finally {
      referenceUploadsRef.current.delete(controller)
      if (!controller.signal.aborted && workspaceSubmissionIsCurrent(selection, projectSelectionRef.current)) setBusy(false)
    }
  }

  async function uploadReference(event: ChangeEvent<HTMLInputElement>, target: UploadTarget) {
    const files = Array.from(event.target.files ?? [])
    await uploadReferenceFiles(files, target)
    event.target.value = ''
  }

  function handleUploadDrag(target: UploadTarget, active: boolean) {
    setDragUpload((current) => current[target] === active ? current : { ...current, [target]: active })
  }

  function uploadDropBindings(target: UploadTarget) {
    return {
      onDragEnter: (event: React.DragEvent<HTMLElement>) => {
        event.preventDefault()
        handleUploadDrag(target, true)
      },
      onDragOver: (event: React.DragEvent<HTMLElement>) => {
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
        handleUploadDrag(target, true)
      },
      onDragLeave: (event: React.DragEvent<HTMLElement>) => {
        event.preventDefault()
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          handleUploadDrag(target, false)
        }
      },
      onDrop: (event: React.DragEvent<HTMLElement>) => {
        event.preventDefault()
        handleUploadDrag(target, false)
        void uploadReferenceFiles(Array.from(event.dataTransfer.files ?? []), target)
      },
    }
  }

  async function createTask() {
    if (!projectReadiness.ready) {
      app.notify('warn', projectReadiness.reason)
      return
    }
    if (!requiredReferencesReady) {
      app.notify('warn', WORKSPACE_REFERENCE_REQUIRED_MESSAGE)
      return
    }
    if (generateReadiness.disabled) {
      app.notify('warn', generateReadiness.reason)
      return
    }
    const submissionRestoreVersion = restoreGeneration.checkpoint()
    const submissionRestoreContext = JSON.stringify(restoreContext.current)
    const activeTaskType = taskType
    const editSourceAssets = activeTaskType === 'image_edit' ? [...editRefs] : []
    const submissionProject = projectSelectionRef.current
    setBusy(true)
    try {
      const task = await userApi.createTask({
        ...estimatePayload,
        project_id: submissionProject.projectID,
        prompt,
        reference_bindings: promptReferenceBindings.bindings,
        prompt_variables: buildPromptVariableInputs(prompt, promptVariables),
        capability_version: estimate?.capability_version,
        idempotency_key: crypto.randomUUID(),
      })
      if (!workspaceSubmissionIsCurrent(submissionProject, projectSelectionRef.current)) {
        void app.refreshAccount()
        return
      }
      const nextTask = editSourceAssets.length ? { ...task, reference_assets: editSourceAssets } : task
      shouldScrollToNewTaskRef.current = true
      setRecords((items) => mergeWorkspaceTaskRecords(items, nextTask, {
        limit: 20,
        preserveIds: selectedTaskIdRef.current ? [selectedTaskIdRef.current] : [],
      }))
      setSelectedTaskId(nextTask.id)
      creationCtx?.setUnifiedSelection?.({ kind: 'image', id: nextTask.id })
      app.navigate('genpic', { taskId: nextTask.id })
      setParametersExpanded(false)
      if (activeTaskType === 'image_edit') {
        setPrompt('')
        setPromptVariables({})
        setEditRefs([])
      }
      app.notify('info', '任务已进入队列，正在等待实时状态')
      await app.refreshAccount()
    } catch (err) {
      if (!workspaceSubmissionIsCurrent(submissionProject, projectSelectionRef.current)) return
      if (err instanceof ApiError && err.code === 'PROMPT_TEMPLATE_STALE') {
        if (!restoreGeneration.unchanged(submissionRestoreVersion) || JSON.stringify(restoreContext.current) !== submissionRestoreContext) return
        const ticket = restoreGeneration.begin({ ...restoreContext.current })
        refreshRestore((value) => value + 1)
        const source = [...editRefs]
        try {
          const refreshedResults = await Promise.allSettled(source.map((asset) => userApi.getReferenceAsset(asset.id)))
          if (!restoreGeneration.current(ticket, restoreContext.current)) return
          const missing = (reason: unknown) => reason instanceof ApiError && reason.status === 404
          const refreshFailed = refreshedResults.some((result) => result.status === 'rejected')
          setEditRefs((items) => mergeWorkspaceReferenceRefresh(items, source, refreshedResults, missing))
          app.notify(
            'error',
            refreshedResults.some((result) => result.status === 'rejected' && missing(result.reason))
              ? '引用资产名称已变化，部分引用已失效或无权访问，已保留并标记无效。请手动移除失效引用后重新确认创作。'
              : refreshFailed
                ? '引用资产名称已变化，部分资产状态刷新失败。请刷新页面并检查红色标记后重新确认创作。'
                : '引用资产名称已变化，已刷新资产状态。请检查红色标记后重新确认创作。',
          )
        } finally { restoreGeneration.finish(ticket); refreshRestore((value) => value + 1) }
        return
      }
      if (err instanceof ApiError && err.code === 'capability_changed') {
        try {
          const nextCapability = await userApi.getCapabilities()
          setCapability(nextCapability)
          setEstimateSnapshot({ key: '', estimate: null, error: '' })
        } catch (refreshError) {
          setEstimateSnapshot({ key: '', estimate: null, error: errorMessage(refreshError) })
        }
      }
      app.notify('error', generationParameterErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function startPromptOptimization() {
    const value = prompt.trim()
    if (Array.from(value).length < 8) {
      app.notify('warn', '提示词至少需要 8 个字符后才能优化')
      return
    }
    const next = beginPromptOptimization(promptOptimization, value)
    if (next === promptOptimization) return
    setPromptOptimization(next)
    try {
      const estimateResult = await userApi.estimatePromptOptimization(value)
      setPromptOptimization(receivePromptEstimate(next, estimateResult))
    } catch (cause) {
      setPromptOptimization(failPromptOptimization(next, errorMessage(cause)))
    }
  }

  async function confirmOptimization() {
    if (!promptOptimization.estimate) return
    const next = confirmPromptOptimization(promptOptimization)
    setPromptOptimization(next)
    try {
      const result = await userApi.optimizePrompt(next.originalPrompt, promptOptimization.estimate.quote)
      setPromptOptimization(receivePromptOptimization(next, result))
    } catch (cause) {
      setPromptOptimization(failPromptOptimization(next, errorMessage(cause)))
    }
  }

  function applyOptimization() {
    const applied = applyOptimizedPrompt(promptOptimization)
    setPrompt(applied.prompt)
    setPromptOptimization(applied.state)
    app.notify('success', '优化后的提示词已应用')
  }

  function undoOptimization() {
    const undone = undoPromptOptimization(promptOptimization, prompt)
    setPrompt(undone.prompt)
    setPromptOptimization(undone.state)
    app.notify('success', '已恢复优化前的提示词')
  }

  function cancelOptimization() {
    setPromptOptimization(initialPromptOptimizationState())
  }

  async function applyAsEditSource(image: ImageResult) {
    const invalid = referenceAssetError(image)
    if (invalid) { app.notify('warn', invalid); return }
    setBusy(true)
    try {
      const imported = await admitReferences([image], (item) => item.id, () => userApi.importReferenceAssetsFromGallery([image.id]))
      if (imported) app.notify('success', '已加入图片编辑')
    } catch (err) {
      app.notify('error', errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function removeEditAsset(asset: ReferenceAsset) {
    setEditRefs((items) => items.filter((item) => (
      asset.id ? item.id !== asset.id : item.preview_url !== asset.preview_url
    )))
  }

  function beginRenameReference(asset: ReferenceAsset) {
    setRenamingReferenceID(asset.id)
    setRenamingReferenceName(asset.display_name || asset.name)
  }

  async function saveReferenceName(asset: ReferenceAsset) {
    const nextName = renamingReferenceName.trim()
    if (!nextName || nextName === (asset.display_name || asset.name)) {
      setRenamingReferenceID(null)
      return
    }
    setRenamingReferenceBusy(true)
    try {
      const renamed = asset.media_asset_id
        ? await userApi.getMediaAsset(asset.media_asset_id).then((media) => userApi.updateMediaAsset(media, { name: nextName })).then((media) => ({ ...asset, display_name: media.name }))
        : await userApi.renameReferenceAsset(asset.id, nextName)
      setEditRefs((items) => items.map((item) => item.id === asset.id ? renamed : item))
      setPrompt((current) => renamePromptReference(current, asset.name, renamed.name))
      setRenamingReferenceID(null)
      app.notify('success', '资产名称已更新')
      window.dispatchEvent(new Event('mgs:media-assets-changed'))
    } catch (err) {
      app.notify('error', errorMessage(err))
    } finally {
      setRenamingReferenceBusy(false)
    }
  }

  function updateImageCount(value: number) {
    setCount(Math.min(imageCountLimit, normalizeWorkspaceImageCount(value)))
  }

  function selectRecentTask(task: ImageTask) {
    const interaction = workspaceTaskHistoryInteraction({ surface: 'recent', status: task.status, resultCount: task.results.length })
    if (interaction.selectTask) {
      setSelectedTaskId(task.id)
      creationCtx?.setUnifiedSelection?.({ kind: 'image', id: task.id })
    }
    if (interaction.navigateHash) app.navigate('genpic', { taskId: task.id })
    if (interaction.outputTab === 'current') setOutputTab('current')
    setHistoryTaskDialog(null)
    setHistoryPreviewReturnTarget(null)
  }

  async function retryHistoryTask(task: ImageTask) {
    if (!canRetryImageHistory(task.status)) return
    const selection = { ...projectSelectionRef.current }
    await historyActions.run(async () => {
      const retry = await userApi.retryTask(task.id)
      if (projectSelectionRef.current.projectID !== selection.projectID || projectSelectionRef.current.generation !== selection.generation) return
      setRecords((items) => mergeWorkspaceTaskRecords(items, retry, { limit: 21, preserveIds: [task.id] }))
      setSelectedTaskId(retry.id)
      creationCtx?.setUnifiedSelection?.({ kind: 'image', id: retry.id })
      setOutputTab('current')
      app.navigate('genpic', { taskId: retry.id })
      app.notify('success', '已创建新的重试任务，原记录已保留')
      await app.refreshAccount()
    })
  }

  function removeHistoryRecords(ids: string[]) {
    setRecords((items) => items.filter((item) => !ids.includes(item.id)))
    setHistoryTaskDialog((task) => task && ids.includes(task.id) ? null : task)
    if (selectedTaskIdRef.current && ids.includes(selectedTaskIdRef.current)) {
      setSelectedTaskId(null)
      app.navigate('genpic')
    }
  }

  function confirmHideHistoryTask(task: ImageTask) {
    if (!canHideHistoryRecord(task.status)) return
    historyActions.confirm(false, async () => {
      await userApi.hideTaskHistory(task.id)
      removeHistoryRecords([task.id])
      app.notify('success', '历史记录已删除，素材已保留')
    })
  }

  function confirmClearFailedHistory() {
    const projectID = selectedProjectID
    historyActions.confirm(true, async () => {
      const result = await userApi.clearFailedTaskHistory({ project_id: projectID })
      if (projectSelectionRef.current.projectID === projectID) {
        const items = await userApi.listHistoryTasks({ project_id: projectID })
        if (projectSelectionRef.current.projectID === projectID) setRecords(items)
        setHistoryTaskDialog(null)
      }
      app.notify('success', `已清空 ${result.hidden_count} 条失败记录`)
    })
  }

  function openHistoryTaskDialog(task: ImageTask) {
    const interaction = workspaceTaskHistoryInteraction({ surface: 'history', status: task.status, resultCount: task.results.length })
    if (interaction.openDialog) {
      setHistoryPreviewReturnTarget(null)
      setHistoryTaskDialog(task)
    }
  }

  function openHistoryPreview(image: ImagePreviewPayload) {
    if (historyTaskDialog && image.mediaResource?.kind === 'image') {
      setHistoryPreviewReturnTarget({ taskId: historyTaskDialog.id, imageId: image.mediaResource.id })
    }
    setPreviewImage(image)
  }

  function closeHistoryTaskDialog() {
    setHistoryPreviewReturnTarget(null)
    setHistoryTaskDialog(null)
  }

  function handleSheetPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (!compactViewport || (event.pointerType === 'mouse' && event.button !== 0)) return
    sheetDragRef.current = { pointerId: event.pointerId, startY: event.clientY, dragged: false }
    event.currentTarget.setPointerCapture(event.pointerId)
    setSheetDragOffset(0)
  }

  function handleSheetPointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = sheetDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaY = event.clientY - drag.startY
    if (Math.abs(deltaY) > 4) drag.dragged = true
    setSheetDragOffset(workspaceSheetDragOffset(parametersExpanded, deltaY))
  }

  function releaseSheetPointer(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    sheetDragRef.current = null
    setSheetDragOffset(0)
  }

  function handleSheetPointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = sheetDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const deltaY = event.clientY - drag.startY
    if (drag.dragged) {
      suppressSheetClickRef.current = true
      if (sheetClickResetRef.current !== null) window.clearTimeout(sheetClickResetRef.current)
      sheetClickResetRef.current = window.setTimeout(() => {
        suppressSheetClickRef.current = false
        sheetClickResetRef.current = null
      }, 0)
    }
    setParametersExpanded(workspaceSheetSnap(parametersExpanded, deltaY))
    releaseSheetPointer(event)
  }

  function handleSheetPointerCancel(event: React.PointerEvent<HTMLButtonElement>) {
    const drag = sheetDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    releaseSheetPointer(event)
  }

  function toggleParametersExpanded() {
    if (suppressSheetClickRef.current) {
      suppressSheetClickRef.current = false
      return
    }
    setParametersExpanded((expanded) => !expanded)
  }

  const sheetDragStyle = compactViewport && sheetDragOffset !== 0
    ? { transform: `translate3d(0, ${sheetDragOffset}px, 0)`, transition: 'none' }
    : undefined

  const modelControls = (
    <div className="cr-group">
      <div className="cr-group__head">
        <h4 aria-label="模型分组">模型</h4>
        {availableModels.length ? <span>{availableModels.length} 可用</span> : null}
      </div>
      {loading && !capability ? <LoadingState label="正在加载可用模型..." /> : null}
      {!loading && availableModels.length ? (
        <ModelGroupSelect options={model && !rawSelectedModel ? [{ code: model, id: model, name: `${model}（不可用）`, task_types: [], prices: [], supports_reference: false }, ...availableModels] : availableModels} groups={capability?.route_model_groups} value={model} onChange={(code) => {
          restoreContext.current = { ...restoreContext.current, model: code }
          const ticket = restoreGeneration.begin({ ...restoreContext.current })
          setModel(code); setNativeDraft((current) => ({ operation: current.operation === 'layer_decomposition' ? 'layer_decomposition' : undefined })); refreshRestore((value) => value + 1)
          const sourceRefs = [...editRefs]
          void (async () => {
            try {
              const stored = JSON.parse(sessionStorage.getItem(`mgs.reference-marks.${app.profile?.id}.${projects.selectedProjectID}`) ?? 'null')
              const originals = new Map<string, ReferenceAsset>(stored?.originals ?? [])
              const restored = await Promise.all(sourceRefs.map(async (asset) => { const original = originals.get(asset.id); return original ? await userApi.getReferenceAsset(original.id) : asset }))
              if (!restoreGeneration.current(ticket, restoreContext.current)) return
              const replacements = new Map(restored.map((asset, index) => [sourceRefs[index].id, asset]))
              setEditRefs((items) => items.map((asset) => replacements.get(asset.id) ?? asset))
            } catch (reason) { if (restoreGeneration.current(ticket, restoreContext.current)) app.notify('error', errorMessage(reason)) }
            finally { restoreGeneration.finish(ticket); refreshRestore((value) => value + 1) }
          })()
        }} />
      ) : null}
      <NativeImageModeControl profile={editProfile} value={nativeDraft} referenceCount={editRefs.length} layerPriceReady={rawSelectedModel?.task_types.includes('image_edit') === true && editModel?.native_image_layer_pricing_confirmed === true} layerUnavailableReason={editModel?.native_image_layer_unavailable_reason} disabled={busy || pendingRestore} onChange={(next) => { setNativeDraft(next); if (next.operation === 'layer_decomposition') setCount(1) }} />
      {!loading && !availableModels.length ? <EmptyState title="平台模型配置中" detail={publicUnavailableReason(capability?.unavailable_reason)} /> : null}
    </div>
  )

  const referenceControls = (
    <div className="cr-group">
      <div className="cr-group__head">
        <h4>{nativeDraft.operation === 'layer_decomposition' ? '图层拆分来源' : '参考图/图片编辑来源'}</h4>
        <div className="cr-ref-head">
          <span>{nativeDraft.operation === 'layer_decomposition' ? '单张必填 · ' : ''}{editRefs.length} / {maxReferenceImages}</span>
          <button type="button" disabled={busy || editRemainingLimit <= 0} onClick={() => void openGalleryImport('edit')}>从资产导入</button>
        </div>
      </div>
      <div className="u-ref-grid">
        {editRefs.map((asset) => (
          <div key={asset.id || asset.preview_url} className="u-ref-item group">
            <div className="u-ref-thumb">
              <ReferenceAssetPreview
                asset={asset}
                accessToken={app.session?.token}
                onMediaRefresh={() => refreshWorkspaceReference(asset.id)}
                onClick={(url, selectedAsset) => setPreviewImage({
                  url,
                  downloadUrl: url,
                  alt: selectedAsset.display_name || selectedAsset.name || '参考图',
                  source: '原图引用',
                  mediaExpiresAt: selectedAsset.preview_expires_at,
                  mediaResource: { kind: 'reference', scope: 'private', id: selectedAsset.id },
                })}
              />
              {selectedModel?.native_image_profile?.adapter === 'seedream_image' ? <button type="button" className="reference-mark-trigger" disabled={busy} aria-label={`标记参考图 ${asset.name}`} onClick={() => setEditingReferenceID(asset.id)} /> : null}
              {editedReferenceIDs.includes(asset.id) ? <span className="reference-edited-badge">已编辑</span> : null}
              <button type="button" className={workspaceClasses.refRemove} title="移除编辑图片" aria-label={`移除 ${asset.display_name || asset.name || '参考图'}`} onClick={() => removeEditAsset(asset)}><CloseGlyph /></button>
            </div>
            <div className="reference-name-row">
              <span title={asset.reference_invalid_reason || asset.display_name || asset.name}>{asset.display_name || asset.name}</span>
              {asset.reference_invalid_reason ? <small role="status" className="u-meta">{asset.reference_invalid_reason}</small> : null}
              <button type="button" title="重命名资产" aria-label={`重命名资产 ${asset.display_name || asset.name}`} onClick={() => beginRenameReference(asset)}><Pencil size={13} /></button>
            </div>
          </div>
        ))}
        <label
          className={cn('u-refdrop cr-refdrop', dragUpload.edit && 'is-drag')}
          role="button"
          tabIndex={0}
          aria-label="上传参考图"
          aria-disabled={busy || editRemainingLimit <= 0}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            event.currentTarget.querySelector<HTMLInputElement>('input[type="file"]')?.click()
          }}
          {...uploadDropBindings('edit')}
        >
          <input className="hidden" type="file" accept={referenceAccept} multiple={nativeDraft.operation !== 'layer_decomposition'} disabled={busy || editRemainingLimit <= 0} onChange={(event) => uploadReference(event, 'edit')} />
          <UploadGlyph />
          <span>上传</span>
        </label>
        <button type="button" className="u-refdrop cr-refdrop" disabled={busy || editRemainingLimit <= 0} onClick={() => void openGalleryImport('edit')}>
          <ImportGlyph />
          <span>从资产</span>
        </button>
      </div>
      <p className="u-meta">{maxReferenceUploadLabel ? `单张最大 ${maxReferenceUploadLabel} · ` : ''}支持 {referenceFormatLabel}</p>
    </div>
  )

  const promptControls = (
    <div className="cr-group">
      <div className="cr-group__head">
        <h4>提示词</h4>
        <span className="font-mono tabular-nums">{promptExpandedLength} / 4000</span>
      </div>
      <div className="u-prompt-box cr-prompt rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)]">
        <PromptTemplateEditor
          ref={compactPromptEditorRef}
          value={prompt}
          assets={editRefs}
          variables={promptVariables}
          accessToken={app.session?.token}
          disabled={busy || promptExpanded}
          onChange={setPrompt}
          onAddAsset={() => { void openGalleryImport('edit', 'compact') }}
          onPasteFiles={(files) => { void uploadReferenceFiles(files, 'edit') }}
          footerActions={
            <PromptEditorActions
              optimizing={promptOptimization.stage === 'estimating' || promptOptimization.stage === 'optimizing'}
              canUndo={promptOptimization.stage === 'applied'}
              onExpand={() => setPromptExpanded(true)}
              onOptimize={() => void startPromptOptimization()}
              onUndo={undoOptimization}
            />
          }
        />
      </div>
      <NegativePromptControl supported={selectedModel?.native_image_profile?.negative_prompt} value={cleanNativeDraft.native_options?.negative_prompt ?? ''} disabled={busy} onChange={(negative_prompt) => setNativeDraft({ ...cleanNativeDraft, native_options: { ...cleanNativeDraft.native_options, negative_prompt } })} />
      <PromptVariableForm template={prompt} values={promptVariables} disabled={busy} onChange={(name, value) => setPromptVariables((current) => ({ ...current, [name]: value }))} />
      {promptTemplateIssue ? <span className="cr-field-error" role="status">{promptTemplateIssue}</span> : null}
    </div>
  )

  const sizeControls = selectedModel ? (
    <div className="cr-group">
      <div className="cr-group__head">
        <h4>尺寸</h4>
        {sizeMode === 'ratio' && displayedResolvedSize ? <span>{displayedResolvedSize}</span> : null}
      </div>
      <label className="u-label">尺寸模式</label>
      {sizeModes.length > 1 ? (
        <div className="u-segment" role="group" aria-label="尺寸模式">
          {sizeModes.map((value) => (
            <button
              key={value}
              type="button"
              className={cn(sizeMode === value && 'is-active')}
              aria-pressed={sizeMode === value}
              onClick={() => setSizeMode(value)}
            >
              {value === 'auto' ? '自动' : value === 'pixel' ? '按像素' : '按比例'}
            </button>
          ))}
        </div>
      ) : null}

      {sizeMode === 'ratio' && baseResolutionOptionsForModel.length ? (
        <div className="u-field">
          <label className="u-label" htmlFor="workspace-base-resolution">基础分辨率</label>
          <PrismSelect
            id="workspace-base-resolution"
            ariaLabel="基础分辨率"
            value={baseResolution}
            onValueChange={setBaseResolution}
            className="w-full"
            options={baseResolutionOptionsForModel.map((option) => ({ value: option, label: workspaceBaseResolutionLabel(option) }))}
          />
        </div>
      ) : null}

      {sizeMode === 'ratio' && ratios.length ? (
        <div className="u-field">
          <label className="u-label">比例</label>
          <div className="u-ratio-grid">
            {ratios.map((r) => {
              const active = ratio === r
              return (
                <button
                  key={r}
                  type="button"
                  className={cn('u-ratio relative overflow-hidden active:scale-95', active && 'is-active')}
                  aria-pressed={active}
                  onClick={() => setRatio(r)}
                >
                  {active ? (
                    <motion.span
                      layoutId="workspaceRatioHighlight"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="pointer-events-none absolute inset-0 rounded-[11px] border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)]"
                    />
                  ) : null}
                  <i aria-hidden="true" className="relative z-10 transition-transform duration-150" style={ratioIconDimensions(r)} />
                  <span className="relative z-10">{r}</span>
                </button>
              )
            })}
            {customRatioSupported ? (
              <button
                type="button"
                className={cn('u-ratio relative overflow-hidden active:scale-95', ratio === 'custom' && 'is-active')}
                aria-pressed={ratio === 'custom'}
                onClick={() => setRatio('custom')}
              >
                {ratio === 'custom' ? (
                  <motion.span
                    layoutId="workspaceRatioHighlight"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="pointer-events-none absolute inset-0 rounded-[11px] border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)]"
                  />
                ) : null}
                <i aria-hidden="true" className="relative z-10" style={{ width: 18, height: 18 }} />
                <span className="relative z-10">自定义比例</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {sizeMode === 'ratio' && customRatioSupported && ratio === 'custom' ? (
        <label className="u-field" htmlFor="workspace-custom-ratio">
          <span className="u-label">自定义比例</span>
          <input id="workspace-custom-ratio" className="u-input" value={customRatio} placeholder="例如 7:5" onChange={(event) => setCustomRatio(event.target.value)} />
          <span role="status" className={sizeParameterError ? 'cr-field-error' : 'u-meta'}>{sizeParameterError || `预计比例：${customRatio}`}</span>
        </label>
      ) : null}

      {sizeMode === 'ratio' && displayedResolvedSize ? (
        <p className="u-meta" role="status">预计输出尺寸：<strong className="num">{displayedResolvedSize}</strong></p>
      ) : null}

      {sizeMode === 'pixel' && (pixelSizes.length || customSizeSupported) ? (
        <div className="u-field">
          <label className="u-label" htmlFor="workspace-pixel-size">像素尺寸</label>
          <PrismSelect
            id="workspace-pixel-size"
            ariaLabel="像素尺寸"
            value={pixelSelection === 'custom' ? '__custom__' : pixelSize}
            className="w-full"
            options={[
              ...pixelSizes.map((value) => ({ value, label: value })),
              ...(customSizeSupported ? [{ value: '__custom__', label: '自定义尺寸' }] : []),
            ]}
            onValueChange={(val) => {
              if (val === '__custom__') {
                setPixelSelection('custom')
                return
              }
              setPixelSelection('preset')
              setPixelSize(val)
            }}
          />
          {customSizeSupported && pixelSelection === 'custom' ? (
            <div className="cr-custom-size">
              <div className="cr-inline-pair">
                <label className="u-field" htmlFor="workspace-custom-width">
                  <span className="u-label">Width</span>
                  <input id="workspace-custom-width" className="u-input" type="number" inputMode="numeric" min={selectedModel.min_width ?? 16} max={selectedModel.native_image_profile?.max_pixels ?? selectedModel.max_width ?? 3840} step={selectedModel.native_image_profile ? 1 : 16} value={customWidth} onChange={(event) => setCustomWidth(event.target.value)} />
                </label>
                <label className="u-field" htmlFor="workspace-custom-height">
                  <span className="u-label">Height</span>
                  <input id="workspace-custom-height" className="u-input" type="number" inputMode="numeric" min={selectedModel.min_height ?? 16} max={selectedModel.native_image_profile?.max_pixels ?? selectedModel.max_height ?? 3840} step={selectedModel.native_image_profile ? 1 : 16} value={customHeight} onChange={(event) => setCustomHeight(event.target.value)} />
                </label>
              </div>
              <p className="u-meta" role="status">
                {customSizeNormalization.valid ? <>输出尺寸：<strong className="num">{customSizeNormalization.size}</strong></> : <span className="cr-field-error">{sizeParameterError}</span>}
              </p>
              <p className="u-meta">{selectedModel.native_image_profile ? `宽高为正整数，总像素 ${selectedModel.native_image_profile.min_pixels}–${selectedModel.native_image_profile.max_pixels}，最大宽高比 ${selectedModel.native_image_profile.max_aspect_ratio}:1。` : '宽高必须为 16 的倍数，并满足当前模型配置区间、1:3 至 3:1 比例及平台像素上限。'}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  ) : null

  const qualityControls = selectedModel ? (
    <div className="cr-group">
      <div className="cr-group__head"><h4>质量</h4><span>输出与审核</span></div>
      <div className="cr-inline">
        {outputOptions.quality.length ? (
          <div className="u-field">
            <label className="u-label" htmlFor="workspace-quality">质量</label>
            <PrismSelect
              id="workspace-quality"
              ariaLabel="质量"
              value={quality}
              onValueChange={setQuality}
              className="w-full"
              options={outputOptions.quality.map((value) => ({ value, label: value === 'auto' ? '自动' : value }))}
            />
          </div>
        ) : null}
        {outputOptions.outputFormat.length ? (
          <div className="u-field">
            <label className="u-label" htmlFor="workspace-output-format">输出格式</label>
            <PrismSelect
              id="workspace-output-format"
              ariaLabel="输出格式"
              value={outputFormat}
              onValueChange={setOutputFormat}
              className="w-full"
              options={outputOptions.outputFormat.map((value) => ({ value, label: value.toUpperCase() }))}
            />
          </div>
        ) : null}
      </div>
      {backgroundOptions.length ? (
        <div className="u-field">
          <label className="u-label" htmlFor="workspace-background">背景</label>
          <PrismSelect
            id="workspace-background"
            ariaLabel="背景"
            value={background}
            className="w-full"
            options={backgroundOptions.map((value) => ({ value, label: value === 'auto' ? '自动' : value === 'opaque' ? '不透明' : '透明' }))}
            onValueChange={(value) => {
              if (value === 'transparent' && !['png', 'webp'].includes(outputFormat)) {
                setOutputFormat(outputOptions.outputFormat.find((format) => format === 'png' || format === 'webp') ?? outputFormat)
              }
              setBackground(value)
            }}
          />
        </div>
      ) : null}
      {outputOptions.moderation.length > 1 ? (
        <div className="u-field">
          <label className="u-label" htmlFor="workspace-moderation">审核等级</label>
          <PrismSelect
            id="workspace-moderation"
            ariaLabel="审核等级"
            value={moderation}
            onValueChange={setModeration}
            className="w-full"
            options={outputOptions.moderation.map((value) => ({ value, label: value === 'auto' ? '自动' : value }))}
          />
        </div>
      ) : null}
      {compressionVisible ? (
        <div className="u-field">
          <label className="u-label" htmlFor="workspace-output-compression">压缩质量</label>
          <div className="cr-inline-pair" style={{ alignItems: 'center' }}>
            <input id="workspace-output-compression" type="range" min="1" max="100" value={outputCompression} onChange={(event) => setOutputCompression(Number(event.target.value))} />
            <input
              className="u-input num"
              type="number"
              min="1"
              max="100"
              value={outputCompression}
              aria-label="压缩质量数值"
              onChange={(event) => setOutputCompression(Math.max(1, Math.min(100, Number(event.target.value) || 100)))}
            />
          </div>
        </div>
      ) : null}
    </div>
  ) : null

  const countControls = selectedModel ? (
    <div className="cr-group">
      <div className="cr-group__head"><h4>数量</h4><span>上限 {imageCountLimit} 张</span></div>
      <div className="flex items-center justify-between gap-2.5">
        <div className="u-stepper rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] p-0.5">
          <button
            type="button"
            aria-label="减少数量"
            disabled={count <= 1 || nativeDraft.operation === 'layer_decomposition'}
            onClick={() => updateImageCount(count - 1)}
            className="rounded-lg transition-all hover:bg-[var(--u-surface-hover)] active:scale-90"
          >
            −
          </button>
          <input
            type="number"
            min={1}
            max={imageCountLimit}
            value={count || 1}
            aria-label="生成数量"
            disabled={nativeDraft.operation === 'layer_decomposition'}
            onChange={(event) => updateImageCount(Number(event.target.value))}
          />
          <button
            type="button"
            aria-label="增加数量"
            disabled={count >= imageCountLimit || nativeDraft.operation === 'layer_decomposition'}
            onClick={() => updateImageCount(count + 1)}
            className="rounded-lg transition-all hover:bg-[var(--u-surface-hover)] active:scale-90"
          >
            +
          </button>
        </div>
        <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1">
          {[1, 2, 4, 8].filter((value) => value <= imageCountLimit).map((value) => {
            const active = count === value
            return (
              <button
                key={value}
                type="button"
                className={cn(
                  'relative flex h-7 items-center justify-center rounded-lg font-mono text-xs font-semibold transition-colors active:scale-95',
                  active ? 'text-zinc-950' : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                )}
                aria-pressed={active}
                disabled={nativeDraft.operation === 'layer_decomposition'}
                onClick={() => updateImageCount(value)}
              >
                {active ? (
                  <motion.span
                    layoutId="workspaceCountPreset"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="pointer-events-none absolute inset-0 rounded-lg bg-amber-400 shadow-sm"
                  />
                ) : null}
                <span className="relative z-10">{value}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  ) : null

  const isImageMode = !creationCtx || creationCtx.mode === 'image'

  const parameterPanel = (
    <aside className={cn('u-controls is-mode-visible', parametersExpanded && 'is-open', !isImageMode && 'hidden')} aria-label="创作参数" style={sheetDragStyle} data-sheet-dragging={sheetDragOffset !== 0 || undefined}>
      <header className="u-controls__head">
        {compactViewport ? <button
          type="button"
          className="cr-panel-head__toggle"
          aria-expanded={parametersExpanded}
          aria-controls="workspace-parameter-controls"
          data-workspace-sheet-handle="true"
          onClick={toggleParametersExpanded}
          onPointerDown={handleSheetPointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerUp}
          onPointerCancel={handleSheetPointerCancel}
        >
          <span className="cr-panel-head__title">
            <strong>创作参数</strong>
            <span className="u-meta">图片 · {taskType === 'image_edit' ? '参考图生图' : '文生图'}</span>
          </span>
          <ChevronUp className={cn('cr-panel-head__chevron', !parametersExpanded && 'is-collapsed')} size={16} aria-hidden="true" />
        </button> : <div className="cr-panel-head__title"><strong>创作参数</strong><span className="u-meta">图片 · {taskType === 'image_edit' ? '参考图生图' : '文生图'}</span></div>}
        <span className="u-chip u-chip--mono">{workspaceView.estimate.label}</span>
        {compactViewport && !parametersExpanded ? (
          <button
            type="button"
            className="u-btn u-btn--sm u-btn--primary cr-panel-head__cta"
            aria-label="开始创作（移动端）"
            data-workspace-compact-generate="true"
            disabled={generateReadiness.disabled}
            onClick={() => void createTask()}
          >
            开始
          </button>
        ) : null}
      </header>
      <div
        id="workspace-parameter-controls"
        className="u-controls__body"
        aria-hidden={parametersHidden || undefined}
        inert={parametersHidden ? true : undefined}
      >
        <WorkbenchModeSwitcher
          activeMode="image"
          pipelineStatus={nativeDraft.operation === 'layer_decomposition' ? '图层拆分' : taskType === 'image_edit' ? `参考图生图 (${editRefs.length}/${maxReferenceImages})` : '文生图'}
        />
        {modelControls}
        {promptControls}
        {referenceControls}
        {sizeControls}
        {qualityControls}
          <NativeImageControls persistenceKey={`mgs.reference-marks.${app.profile?.id}.${projects.selectedProjectID}`} layerPriceReady={editModel?.native_image_layer_pricing_confirmed === true} layerUnavailableReason={editModel?.native_image_layer_unavailable_reason} accessToken={app.session?.token} profile={editProfile ?? selectedModel?.native_image_profile} value={nativeDraft} onChange={(next) => { setNativeDraft(next); if (next.operation === 'layer_decomposition') setCount(1) }} disabled={busy} references={editRefs} editingReferenceID={editingReferenceID} onEditingReferenceChange={setEditingReferenceID} onPendingChange={setPendingMarks} onEditedChange={setEditedReferenceIDs} onRestoreReference={async (assetID, originalID) => { const original = originalReferences.current.get(originalID) ?? await userApi.getReferenceAsset(originalID); setEditRefs((items) => items.map((item) => item.id === assetID ? original : item)) }} onUploadMarkedReference={async (file, assetID) => {
            const original = editRefs.find((item) => item.id === assetID); if (!original) throw new Error('引用已移除，请重新选择')
            const validation = selectedModel?.native_image_profile ? nativeImageReferenceFileError(file, selectedModel.native_image_profile, nativeDraft.operation, platformReferencePolicy.maxBytes) : ''
            if (validation) throw new Error(validation)
            const uploadContext = JSON.stringify(workspaceMarkContext.current)
            const uploaded = await userApi.uploadReferenceAsset(file, selectedProjectID, { accessToken: app.session?.token })
            if (JSON.stringify(workspaceMarkContext.current) !== uploadContext) throw new Error('引用上下文已变化，已上传资产可从资产库恢复')
            if (!uploaded.id || !['ready', 'ready_original'].includes(uploaded.status)) throw new Error('标记图尚未就绪，请重试')
            originalReferences.current.set(original.id, original)
            setEditRefs((items) => items.map((item) => item.id === assetID ? uploaded : item))
            return uploaded.id
          }} />
          {nativeParameterError ? <p role="alert">{nativeParameterError}</p> : null}
        {countControls}
      </div>
      <div className={cn('u-controls__foot border-t border-[var(--u-border)] bg-[var(--u-bg-alt)]', workspaceClasses.panelSectionFinal)} data-workspace-full-actions="true">
        <div className="u-price-row">
          <span>本次锁定报价 · {count} 张</span>
          <strong className="tabular-nums text-[var(--u-accent-text)]">{workspaceView.estimate.label}</strong>
        </div>
        <p className={cn('u-meta', workspaceView.estimate.state === 'error' && 'cr-inline-error')} role="status">
          {workspaceView.estimate.detail}
          {app.balance ? ` · 可用余额 ${pointsText(app.balance.available_points)}` : ''}
        </p>
        {estimate && !estimate.sufficient ? (
          <div className="u-banner u-banner--danger" role="alert">
            <div>
              积分不足，还差 {displayPoints(estimate.insufficient_points)}。当前可用 {displayPoints(estimate.balance?.available_points)}。
              <div className="cr-estimate-actions">
                <button className="u-btn u-btn--sm u-btn--primary" type="button" onClick={() => app.navigate('checkout')}>去充值</button>
                <button className="u-btn u-btn--sm" type="button" onClick={() => app.navigate('profile')}>兑换积分</button>
              </div>
            </div>
          </div>
        ) : null}
        {generateReadiness.reason && !generateReadiness.showRechargeAction ? (
          <div className={cn('u-banner', !parametersExpanded && 'max-[760px]:hidden')} role="status">{generateReadiness.reason}</div>
        ) : null}
        <button
          className={cn('u-btn u-btn--primary u-btn--lg u-btn--block !rounded-full !bg-gradient-to-r !from-amber-300 !to-amber-500 !font-semibold !text-zinc-950 !shadow-lg !shadow-amber-500/25', !parametersExpanded && 'max-[760px]:hidden')}
          type="button"
          disabled={generateReadiness.disabled}
          onClick={() => void createTask()}
        >
          {busy ? (
            <>
              <span className={userState.spinner} />
              生成中...
            </>
          ) : '开始创作'}
        </button>
      </div>
    </aside>
  )

  const videoBridge = creationCtx?.videoBridge ?? null
  const sharedVideoTasks = videoBridge?.tasks ?? []
  const activeUnifiedVideoTask = useMemo(() => {
    if (!sharedVideoTasks.length) return null
    const sel = creationCtx?.unifiedSelection
    if (sel?.kind === 'video') {
      return sharedVideoTasks.find((t) => t.id === sel.id) ?? null
    }
    if (sel?.kind === 'image') return null
    const topVideo = sharedVideoTasks[0]
    if (!latestTask) return topVideo
    return (topVideo.created_at ?? '') > (latestTask.created_at ?? '') ? topVideo : null
  }, [creationCtx?.unifiedSelection, latestTask, sharedVideoTasks])

  const activeUnifiedKind: 'image' | 'video' = activeUnifiedVideoTask ? 'video' : 'image'
  const activeUnifiedId = activeUnifiedVideoTask ? activeUnifiedVideoTask.id : latestTask?.id
  const totalUnifiedHistoryCount = historyTasks.length + sharedVideoTasks.length

  function reuseTaskConfigAndFocusImage(task: ImageTask) {
    creationCtx?.selectMode('image')
    reuseTaskConfig(task)
  }

  return (
    <div className="u-workbench" data-workspace-layout="creative">
      {compactViewport ? <OverlayPortal>{parameterPanel}</OverlayPortal> : parameterPanel}
      <div ref={creationCtx?.setVideoControlsHost} className="cr-video-controls-slot" />
      {promptExpanded ? (
        <PromptEditorDialog
          promptEditorRef={expandedPromptEditorRef}
          prompt={prompt}
          assets={editRefs}
          variables={promptVariables}
          accessToken={app.session?.token}
          optimization={promptOptimization}
          onPromptChange={setPrompt}
          onVariableChange={(name, value) => setPromptVariables((current) => ({ ...current, [name]: value }))}
          onAddAsset={() => { void openGalleryImport('edit', 'expanded') }}
          onPasteFiles={(files) => { void uploadReferenceFiles(files, 'edit') }}
          onClose={() => { setPromptExpanded(false); window.setTimeout(() => compactPromptEditorRef.current?.focus(), 0) }}
          onOptimize={() => void startPromptOptimization()}
          onConfirm={() => void confirmOptimization()}
          onApply={applyOptimization}
          onCancel={cancelOptimization}
          onUndo={undoOptimization}
          onMediaRefresh={refreshWorkspaceReference}
        />
      ) : null}
      {!promptExpanded && promptOptimization.stage !== 'idle' && promptOptimization.stage !== 'applied' ? (
        <Modal title="优化提示词" onClose={cancelOptimization}>
          <PromptOptimizationPanel state={promptOptimization} onConfirm={() => void confirmOptimization()} onApply={applyOptimization} onCancel={cancelOptimization} />
        </Modal>
      ) : null}
      {renamingReferenceID ? (() => {
        const asset = editRefs.find((item) => item.id === renamingReferenceID)
        if (!asset) return null
        return (
          <Modal title="重命名资产" onClose={() => setRenamingReferenceID(null)}>
            <form className="reference-rename-dialog" onSubmit={(event) => { event.preventDefault(); void saveReferenceName(asset) }}>
              <label htmlFor="reference-rename-input">资产名称</label>
              <input id="reference-rename-input" autoFocus className="u-input" value={renamingReferenceName} maxLength={64} onChange={(event) => setRenamingReferenceName(event.target.value)} />
              <div className="reference-rename-dialog-actions">
                <Button type="button" tone="ghost" disabled={renamingReferenceBusy} onClick={() => setRenamingReferenceID(null)}>取消</Button>
                <Button type="submit" busy={renamingReferenceBusy} disabled={!renamingReferenceName.trim() || renamingReferenceName.trim() === (asset.display_name || asset.name)}>保存</Button>
              </div>
            </form>
          </Modal>
        )
      })() : null}

      <section className="u-canvas" aria-label="创作输出">
        <div className="u-canvas__head">
          <div className="u-segment" role="tablist" aria-label="创作输出">
            <button type="button" role="tab" aria-selected={outputTab === 'current'} className={cn(outputTab === 'current' && 'is-active')} onClick={() => setOutputTab('current')}>当前创作</button>
            <button type="button" role="tab" aria-selected={outputTab === 'history'} className={cn(outputTab === 'history' && 'is-active')} onClick={() => setOutputTab('history')}>
              历史创作{totalUnifiedHistoryCount > 0 ? ` (${totalUnifiedHistoryCount})` : ''}
            </button>
          </div>
          <div className="cr-canvas-actions">
            {activeUnifiedVideoTask && videoBridge ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
                  <Film size={11} />
                  视频任务
                </span>
                <span className="u-chip u-chip--mono cr-task-id" title={activeUnifiedVideoTask.id}>task_{activeUnifiedVideoTask.id.slice(0, 8)}</span>
                <button className="u-btn u-btn--sm" type="button" onClick={() => {
                  void copyText(activeUnifiedVideoTask.id).then(() => app.notify('success', '任务 ID 已复制')).catch(() => app.notify('error', '复制失败'))
                }}>复制</button>
                <button className="u-btn u-btn--sm" type="button" onClick={() => videoBridge.onOpenDetail(activeUnifiedVideoTask)}>打开详情</button>
              </>
            ) : latestTask ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                  <ImageIcon size={11} />
                  图片任务
                </span>
                <span className="u-chip u-chip--mono cr-task-id" title={latestTask.id}>task_{latestTask.id.slice(0, 8)}</span>
                <button className="u-btn u-btn--sm" type="button" onClick={() => {
                  void copyText(latestTask.id).then(() => app.notify('success', '任务 ID 已复制')).catch(() => app.notify('error', '复制失败'))
                }}>复制</button>
                <button className="u-btn u-btn--sm" type="button" onClick={() => {
                  const image = latestTask.results[0]
                  if (image && latestTask.results.length === 1) {
                    setPreviewImage(imagePreviewPayload(image, latestTask, app.profile, app.session?.token))
                    return
                  }
                  setHistoryTaskDialog(latestTask)
                }}>打开详情</button>
              </>
            ) : (
              <span className="u-meta">{projectReadiness.ready ? '图视统一队列已就绪' : projectReadiness.reason}</span>
            )}
          </div>
        </div>

        {initialTaskLoading ? <LoadingState label="正在读取指定任务..." /> : null}
        {initialTaskError ? <ErrorState message={initialTaskError} onRetry={() => setInitialTaskReloadKey((key) => key + 1)} /> : null}

        {latestTask && !activeUnifiedVideoTask ? <div className="cr-sr-only"><WorkspaceStatusRail task={workspaceView.task} startedAt={latestTask.created_at} finishedAt={latestTask.updated_at} /></div> : null}

        {outputTab === 'current' ? (
          <div className="cr-canvas-panel">
            {activeUnifiedVideoTask && videoBridge ? (
              <>
                <StageRail
                  nodes={videoTaskRailView(activeUnifiedVideoTask).rail}
                  trailing={videoTaskMetaSummary(activeUnifiedVideoTask).statusLabel}
                />
                <VideoCurrentTaskCard
                  key={activeUnifiedVideoTask.id}
                  task={activeUnifiedVideoTask}
                  busy={videoBridge.busy || videoBridge.taskActionId === activeUnifiedVideoTask.id}
                  editing={videoBridge.editingAsset}
                  onRetry={() => videoBridge.onRetry(activeUnifiedVideoTask)}
                  onCancel={() => videoBridge.onCancel(activeUnifiedVideoTask)}
                  onDetail={() => videoBridge.onOpenDetail(activeUnifiedVideoTask)}
                  onReuse={() => videoBridge.onReuse(activeUnifiedVideoTask)}
                  onResult={(assetID) => videoBridge.onOpenResult(assetID)}
                  onExtend={(assetID) => videoBridge.onExtendResult(assetID)}
                  onDownload={(assetID) => videoBridge.onDownloadResult(assetID)}
                  onCopyPrompt={() => {
                    void copyText(activeUnifiedVideoTask.prompt_template)
                      .then(() => app.notify('success', '提示词已复制'))
                      .catch(() => app.notify('error', '复制失败'))
                  }}
                />
              </>
            ) : latestTask ? (
              <>
                <LayerResult task={latestTask} accessToken={app.session?.token} />
                <StageRail nodes={workspaceView.task.rail} trailing={`已用 ${formatCompactDuration(taskElapsedMs(latestTask))}`} />
                <GenerationOutput
                  key={latestTask.id}
                  task={latestTask}
                  profile={app.profile}
                  onCopyPrompt={async () => {
                    await copyText(latestTask.prompt)
                    app.notify('success', '提示词已复制')
                  }}
                  onUseReference={applyAsEditSource}
                  onPreviewImage={setPreviewImage}
                  onReuseConfig={reuseTaskConfigAndFocusImage}
                  onOpenDetail={() => setHistoryTaskDialog(latestTask)}
                  historyBusy={historyActions.busy}
                  onRetryTask={(task) => retryHistoryTask(task)}
                  onDeleteTask={(task) => { confirmHideHistoryTask(task); return Promise.resolve() }}
                  accessToken={app.session?.token}
                  onDownloadImage={downloadWorkspaceImage}
                  onImageMediaRefresh={refreshWorkspaceImage}
                  onReferenceMediaRefresh={refreshWorkspaceReference}
                />
              </>
            ) : (
              <div className="u-stage cr-stage--empty">
                <div className="u-empty cr-stage-empty">
                  <span className="u-empty__icon"><SparkleGlyph /></span>
                  <h3>准备就绪</h3>
                  <p>{projectReadiness.ready ? '在左侧设置图片或视频参数并输入提示词，发起的任务都会统一汇入此创作队列。' : projectReadiness.reason}</p>
                </div>
              </div>
            )}
            {(historyTasks.length || sharedVideoTasks.length) ? (
              <RecentHistoryStrip
                tasks={historyTasks}
                videoTasks={sharedVideoTasks}
                activeKind={activeUnifiedKind}
                activeTaskId={activeUnifiedId}
                accessToken={app.session?.token}
                onSelectTask={selectRecentTask}
                onSelectVideoTask={(vTask) => {
                  creationCtx?.setUnifiedSelection?.({ kind: 'video', id: vTask.id })
                  setOutputTab('current')
                }}
                onOpenImageDetail={(task) => {
                  const first = task.results[0]
                  if (first && task.results.length === 1) {
                    setPreviewImage(imagePreviewPayload(first, task, app.profile, app.session?.token))
                  } else {
                    setHistoryTaskDialog(task)
                  }
                }}
                onOpenVideoDetail={(vTask) => videoBridge?.onOpenDetail(vTask)}
                onMediaRefresh={refreshWorkspaceImage}
              />
            ) : null}
          </div>
        ) : (
          <div className="cr-canvas-panel">
            <div className="u-toolbar flex-wrap justify-between">
              <span className="text-xs text-[var(--u-muted)]">图片与视频历史任务按时间线统一归档</span>
              <button
                className="u-btn u-btn--sm"
                type="button"
                disabled={historyActions.busy || Boolean(videoBridge?.busy) || !selectedProjectID}
                onClick={() => {
                  confirmClearFailedHistory()
                }}
              >
                {historyActions.busy ? '处理中...' : '清空失败记录'}
              </button>
            </div>
            <HistoryCreationGrid
              busy={historyActions.busy}
              onRetry={retryHistoryTask}
              onHide={confirmHideHistoryTask}
              tasks={historyTasks}
              videoBridge={videoBridge}
              profile={app.profile}
              accessToken={app.session?.token}
              onPreviewImage={setPreviewImage}
              onOpenTaskDialog={openHistoryTaskDialog}
              onMediaRefresh={refreshWorkspaceImage}
            />
          </div>
        )}
        {historyActions.feedback}
        <div ref={feedEndRef} />

        <ImageDetailModal
          title="图片详情"
          image={previewDetailImage}
          imageUrl={previewImage?.url}
          referenceImages={previewImage?.referenceImages}
          showPublicStats={false}
          onDownload={() => {
            if (!previewImage?.mediaResource) return
            const filename = previewImage.detailImage
              ? workspaceImageFilename(previewImage.detailImage)
              : `mikiko-reference-${previewImage.mediaResource.id}.png`
            void downloadWorkspaceResource(previewImage.mediaResource, filename)
          }}
          onCopyPrompt={async (prompt) => {
            await copyText(prompt)
            app.notify('success', 'Prompt 已复制')
          }}
          actions={previewImage?.creationDraft ? [{
            key: 'reuse',
            label: '复用配置',
            icon: <PublicDetailIcon name="edit" />,
            onClick: () => {
              applyCreationDraft(previewImage.creationDraft!)
              setPreviewImage(null)
              setHistoryTaskDialog(null)
              setHistoryPreviewReturnTarget(null)
              app.navigate('genpic')
            },
          }] : []}
          previewSourceLabel={previewImage?.source || '创作输出'}
          onMediaRefresh={previewImage?.mediaResource ? () => refreshWorkspaceResource(previewImage.mediaResource!) : undefined}
          onClose={() => setPreviewImage(null)}
        />
        {historyTaskDialog && !previewImage ? (
          <HistoryTaskGalleryModal
            task={historyTaskDialog}
            accessToken={app.session?.token}
            onPreviewImage={openHistoryPreview}
            onReuseConfig={(task) => {
              reuseTaskConfigAndFocusImage(task)
              closeHistoryTaskDialog()
            }}
            onImageMediaRefresh={refreshWorkspaceImage}
            onReferenceMediaRefresh={refreshWorkspaceReference}
            onClose={closeHistoryTaskDialog}
          />
        ) : null}
        {galleryImportTarget ? (
          <GalleryImportModal
            images={galleryImages}
            filter={galleryImportFilter}
            loading={galleryImportLoading}
            busy={galleryImportBusy}
            remainingLimit={remainingGalleryImportLimit}
            assetError={referenceAssetError}
            accessToken={app.session?.token}
            onFilterChange={setGalleryImportFilter}
            onConfirm={(ids) => void confirmGalleryImport(ids)}
            onMediaRefresh={refreshGalleryImportImage}
            onClose={() => {
              pendingPromptAssetInsertRef.current = null
              setGalleryImportTarget(null)
            }}
          />
        ) : null}
      </section>
    </div>
  )
}

function StageRail({ nodes, trailing }: { nodes: WorkspaceProgressNode[]; trailing?: string }) {
  if (!nodes.length) return null
  return (
    <div className="u-stage-rail" aria-hidden="true">
      <span>任务阶段</span>
      <div className="u-stage-rail__steps">
        {nodes.map((node) => (
          <span
            key={node.phase}
            className={cn(
              'u-stage-rail__step',
              node.status === 'done' && 'is-done',
              node.status === 'active' && 'is-now',
              node.status === 'failed' && 'is-failed',
            )}
          >
            <i className="u-stage-rail__dot" />
            {node.label}
          </span>
        ))}
      </div>
      {trailing ? <span className="u-meta">{trailing}</span> : null}
    </div>
  )
}

function ratioIconDimensions(ratio: string) {
  const [rawWidth, rawHeight] = ratio.split(':').map(Number)
  if (!(rawWidth > 0) || !(rawHeight > 0)) return { width: 18, height: 18 }
  const longest = Math.max(rawWidth, rawHeight)
  return {
    width: Math.max(10, Math.round((rawWidth / longest) * 26)),
    height: Math.max(10, Math.round((rawHeight / longest) * 26)),
  }
}

function ReferenceAssetPreview({ asset, accessToken, onClick, onMediaRefresh }: { asset: ReferenceAsset; accessToken?: string | null; onClick?: (url: string, asset: ReferenceAsset) => void; onMediaRefresh?: () => string | undefined | void | Promise<string | undefined | void> }) {
  const previewURL = referenceAssetPreviewURL(asset, accessToken)
  if (!previewURL) {
    return <div className="cr-ref-placeholder">无法预览</div>
  }
  if (onClick) {
    return (
      <button className="u-detail__ref" type="button" onClick={() => onClick(previewURL, asset)}>
        <RefreshableMediaImage className="size-full object-cover" src={previewURL} mediaExpiresAt={asset.preview_expires_at} alt={asset.display_name || asset.name || '参考图'} onMediaRefresh={onMediaRefresh} />
      </button>
    )
  }
  return <RefreshableMediaImage src={previewURL} mediaExpiresAt={asset.preview_expires_at} alt={asset.display_name || asset.name || '参考图'} className="size-full object-cover" onMediaRefresh={onMediaRefresh} />
}

function SparkleGlyph() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.7 5.2L19 10l-5.3 1.8L12 17l-1.7-5.2L5 10l5.3-1.8L12 3Z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
    </svg>
  )
}

function UploadGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V4" />
      <path d="m7 9 5-5 5 5" />
      <path d="M20 16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3" />
    </svg>
  )
}

function ImportGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="7" height="7" rx="1.5" />
      <rect x="14" y="4" width="7" height="7" rx="1.5" />
      <rect x="3" y="15" width="7" height="5" rx="1.5" />
      <path d="M17.5 15v5" />
      <path d="M15 17.5h5" />
    </svg>
  )
}

function CloseGlyph() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

function GalleryImportModal({ images, filter, loading, busy, remainingLimit, assetError, accessToken, onFilterChange, onConfirm, onMediaRefresh, onClose }: {
  images: GalleryImportItem[]
  filter: GalleryImportFilter
  loading: boolean
  busy: boolean
  remainingLimit: number
  assetError: (asset: { mime_type?: string; size_bytes?: number; file_size_bytes?: number }) => string
  accessToken?: string | null
  onFilterChange: (filter: GalleryImportFilter) => void
  onConfirm: (ids: string[]) => void
  onMediaRefresh: (imageId: string) => string | undefined | void | Promise<string | undefined | void>
  onClose: () => void
}) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const options = galleryImportOptions(images)
  const rows = filterGalleryImportImages(images, filter)

  function updateFilter(patch: Partial<GalleryImportFilter>) {
    onFilterChange({ ...filter, ...patch })
  }

  function toggle(id: string) {
    setSelectedIds((items) => {
      const next = new Set(items)
      if (next.has(id)) {
        next.delete(id)
        return next
      }
      if (next.size >= remainingLimit || assetError(images.find((image) => image.id === id) ?? {} as GalleryImportItem)) return next
      next.add(id)
      return next
    })
  }

  return (
    <Modal title="从资产导入参考图" onClose={onClose}>
      <div className="u-toolbar cr-import-toolbar">
        <input className="u-input" type="search" value={filter.query} onChange={(event) => updateFilter({ query: event.target.value })} placeholder="搜索名称、提示词、模型、分组" />
        <PrismSelect
          ariaLabel="筛选资产来源"
          value={filter.source}
          onValueChange={(val) => updateFilter({ source: val as GalleryImportFilter['source'] })}
          options={[
            { value: 'all', label: '全部来源' },
            { value: 'uploaded', label: '上传图片' },
            { value: 'generated', label: '生成图片' },
          ]}
        />
        <PrismSelect
          ariaLabel="筛选资产分组"
          value={filter.group}
          onValueChange={(group) => updateFilter({ group })}
          options={[
            { value: 'all', label: '全部分组' },
            ...options.groups.map((item) => ({ value: item, label: item })),
          ]}
        />
        <PrismSelect
          ariaLabel="筛选发布状态"
          value={filter.publishStatus}
          onValueChange={(publishStatus) => updateFilter({ publishStatus })}
          options={[
            { value: 'all', label: '全部状态' },
            ...options.publishStatuses.map((item) => ({ value: item, label: item })),
          ]}
        />
        <PrismSelect
          ariaLabel="筛选模型"
          value={filter.model}
          onValueChange={(model) => updateFilter({ model })}
          options={[
            { value: 'all', label: '全部模型' },
            ...options.models.map((item) => ({ value: item, label: item })),
          ]}
        />
        <PrismSelect
          ariaLabel="筛选画幅比例"
          value={filter.ratio}
          onValueChange={(ratio) => updateFilter({ ratio })}
          options={[
            { value: 'all', label: '全部比例' },
            ...options.ratios.map((item) => ({ value: item, label: item })),
          ]}
        />
      </div>

      {loading ? <LoadingState label="正在读取资产..." /> : null}
      {!loading && !rows.length ? <EmptyState title="没有匹配的资产" detail="换一个搜索词或筛选条件。" /> : null}
      {rows.length ? (
        <div className="u-grid cr-import-grid">
          {rows.map((image) => {
            const selected = selectedIds.has(image.id)
            const disabled = Boolean(assetError(image)) || !selected && selectedIds.size >= remainingLimit
            const imageUrl = image.import_kind === 'uploaded' ? '' : userApi.imageAssetUrl(image.url || image.download_url || '', accessToken)
            return (
              <button
                key={image.id}
                type="button"
                className={cn('u-card cr-import-tile', selected && 'is-selected')}
                disabled={disabled}
                title={assetError(image) || undefined}
                onClick={() => toggle(image.id)}
              >
                <span className="u-card__media">
                  <span className="cr-import-check" aria-hidden="true">{selected ? '✓' : ''}</span>
                  {image.import_kind === 'uploaded' ? (
                    <GalleryUploadThumb assetId={image.id} name={image.name || image.id} accessToken={accessToken} />
                  ) : imageUrl ? (
                    <RefreshableMediaImage
                      src={imageUrl}
                      mediaExpiresAt={image.preview_expires_at}
                      alt={image.prompt || image.id}
                      onMediaRefresh={() => onMediaRefresh(image.id)}
                    />
                  ) : null}
                </span>
                <span className="u-card__body">
                  <span className="u-card__title">{image.prompt || image.id}</span>
                  <span className="u-card__meta">
                    {image.import_kind === 'uploaded' ? (
                      <>
                        <span>本地上传</span>
                        <span>{image.width && image.height ? `${image.width}×${image.height}` : (image.mime_type || '')}</span>
                      </>
                    ) : (
                      <>
                        <span>{image.route_model_code || image.abstract_model || '未知模型'}</span>
                        <span>{image.aspect_ratio || '未知比例'}</span>
                      </>
                    )}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="cr-modal-actions">
        <span className="cr-modal-actions__meta">已选 {selectedIds.size} 张，最多还能选择 {remainingLimit} 张</span>
        <Button tone="ghost" onClick={onClose}>取消</Button>
        <Button busy={busy} disabled={!selectedIds.size || selectedIds.size > remainingLimit || images.some((image) => selectedIds.has(image.id) && assetError(image))} onClick={() => onConfirm(Array.from(selectedIds))}>确定</Button>
      </div>
    </Modal>
  )
}

// Uploaded assets resolve preview URLs lazily through the media access endpoint;
// generated images already carry expiring URLs from the gallery list response.
function GalleryUploadThumb({ assetId, name, accessToken }: { assetId: string; name: string; accessToken?: string | null }) {
  const [url, setUrl] = useState('')
  const [expiresAt, setExpiresAt] = useState<string | undefined>()
  useEffect(() => {
    let alive = true
    void userApi.getMediaAssetAccess(assetId, 'thumbnail').then((access) => {
      if (!alive) return
      setUrl(userApi.mediaAssetUrl(access.url, accessToken))
      setExpiresAt(access.expires_at)
    }).catch(() => {})
    return () => { alive = false }
  }, [assetId, accessToken])
  if (!url) return null
  return (
    <RefreshableMediaImage
      src={url}
      mediaExpiresAt={expiresAt}
      alt={name}
      onMediaRefresh={async () => {
        const access = await userApi.getMediaAssetAccess(assetId, 'preview')
        const refreshed = userApi.mediaAssetUrl(access.url, accessToken)
        setUrl(refreshed)
        setExpiresAt(access.expires_at)
        return refreshed
      }}
    />
  )
}

function formatHistoryTime(value?: string) {
  if (!value) return '未知时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

type UnifiedHistoryItem =
  | { kind: 'image'; id: string; createdAt: string; imageTask: ImageTask }
  | { kind: 'video'; id: string; createdAt: string; videoTask: VideoTask }

function RecentHistoryStrip({
  tasks,
  videoTasks = [],
  activeKind = 'image',
  activeTaskId,
  accessToken,
  onSelectTask,
  onSelectVideoTask,
  onOpenImageDetail,
  onOpenVideoDetail,
  onMediaRefresh,
}: {
  tasks: ImageTask[]
  videoTasks?: VideoTask[]
  activeKind?: 'image' | 'video'
  activeTaskId?: string
  accessToken?: string
  onSelectTask: (task: ImageTask) => void
  onSelectVideoTask?: (task: VideoTask) => void
  onOpenImageDetail?: (task: ImageTask) => void
  onOpenVideoDetail?: (task: VideoTask) => void
  onMediaRefresh: (imageId: string) => string | undefined | void | Promise<string | undefined | void>
}) {
  const merged = useMemo<UnifiedHistoryItem[]>(() => {
    const imgs: UnifiedHistoryItem[] = tasks.map((t) => ({ kind: 'image', id: t.id, createdAt: t.created_at || '', imageTask: t }))
    const vids: UnifiedHistoryItem[] = videoTasks.map((t) => ({ kind: 'video', id: t.id, createdAt: t.created_at || '', videoTask: t }))
    return [...imgs, ...vids].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
  }, [tasks, videoTasks])

  return (
    <section className="cr-history-section" aria-label="最近创作">
      <div className="cr-section-head">
        <h3 className="u-h3">最近创作</h3>
        <span className="u-meta">{tasks.length + videoTasks.length} 条</span>
      </div>
      <div className="u-history-strip">
        {merged.map((entry) => {
          if (entry.kind === 'video') {
            const vTask = entry.videoTask
            const meta = videoTaskMetaSummary(vTask)
            const resultAssetID = vTask.items.find((item) => item.result_asset_id)?.result_asset_id
            const isActive = activeKind === 'video' && vTask.id === activeTaskId
            return (
              <div
                key={`video:${vTask.id}`}
                className={cn('u-history-card cr-history-card group relative transition-all duration-150 hover:-translate-y-0.5', isActive && 'is-active')}
              >
                <button
                  type="button"
                  className="block w-full border-0 bg-transparent p-0 text-left"
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => onSelectVideoTask?.(vTask)}
                >
                  <span className="u-history-card__media relative">
                    {resultAssetID ? <StripPoster assetID={resultAssetID} /> : <span className="cr-history-state">{meta.statusLabel}</span>}
                    <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-cyan-300 backdrop-blur-sm">
                      <Film size={9} />
                      视频
                    </span>
                  </span>
                  <span className="u-history-card__body">
                    <strong className="truncate">{vTask.prompt_template || meta.typeLabel}</strong>
                    <span className="u-meta">{meta.statusLabel} · {formatHistoryTime(vTask.created_at)}</span>
                  </span>
                </button>
                {onOpenVideoDetail ? (
                  <button
                    type="button"
                    title="打开详情抽屉"
                    aria-label="打开视频任务详情"
                    onClick={(event) => {
                      event.stopPropagation()
                      onOpenVideoDetail(vTask)
                    }}
                    className="absolute top-1.5 right-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-black/60 text-white/85 opacity-80 backdrop-blur-sm transition hover:border-cyan-400/60 hover:text-cyan-300 hover:opacity-100"
                  >
                    <Info size={12} />
                  </button>
                ) : null}
              </div>
            )
          }

          const task = entry.imageTask
          const card = workspaceTaskCardView(task)
          const image = task.results[0]
          const isActive = activeKind === 'image' && task.id === activeTaskId
          return (
            <div
              key={`image:${task.id}`}
              className={cn('u-history-card cr-history-card group relative transition-all duration-150 hover:-translate-y-0.5', isActive && 'is-active')}
            >
              <button
                type="button"
                className="block w-full border-0 bg-transparent p-0 text-left"
                aria-current={isActive ? 'true' : undefined}
                onClick={() => onSelectTask(task)}
              >
                <span className="u-history-card__media relative">
                  {image ? (
                    <RefreshableMediaImage className="size-full object-cover" src={userApi.imageAssetUrl(image.url, accessToken)} mediaExpiresAt={image.preview_expires_at} alt="" onMediaRefresh={() => onMediaRefresh(image.id)} />
                  ) : (
                    <span className="cr-history-state">{card.statusLabel}</span>
                  )}
                  <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-200 backdrop-blur-sm">
                    <ImageIcon size={9} />
                    图片
                  </span>
                </span>
                <span className="u-history-card__body">
                  <strong className="truncate">{task.prompt || card.taskTypeLabel}</strong>
                  <span className="u-meta">{card.statusLabel} · {formatHistoryTime(task.created_at)}</span>
                </span>
              </button>
              {onOpenImageDetail ? (
                <button
                  type="button"
                  title="打开详情抽屉"
                  aria-label="打开图片任务详情"
                  onClick={(event) => {
                    event.stopPropagation()
                    onOpenImageDetail(task)
                  }}
                  className="absolute top-1.5 right-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-black/60 text-white/85 opacity-80 backdrop-blur-sm transition hover:border-amber-400/60 hover:text-amber-300 hover:opacity-100"
                >
                  <Info size={12} />
                </button>
              ) : null}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function taskElapsedMs(task: ImageTask) {
  const started = Date.parse(task.created_at || '')
  const ended = Date.parse(task.updated_at || task.created_at || '')
  if (!Number.isFinite(started) || !Number.isFinite(ended)) return 0
  return Math.max(0, ended - started)
}

function formatCompactDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h${minutes > 0 ? `${minutes}m` : ''}`
  if (minutes > 0) return `${minutes}m${seconds}s`
  return `${seconds}s`
}

function HistoryCreationGrid({ busy, onRetry, onHide, tasks, videoBridge, profile, accessToken, onPreviewImage, onOpenTaskDialog, onMediaRefresh }: {
  busy: boolean
  onRetry: (task: ImageTask) => Promise<void>
  onHide: (task: ImageTask) => void
  tasks: ImageTask[]
  videoBridge?: UnifiedVideoBridge | null
  profile?: Pick<UserProfile, 'display_name'> | null
  accessToken?: string | null
  onPreviewImage: (image: ImagePreviewPayload) => void
  onOpenTaskDialog: (task: ImageTask) => void
  onMediaRefresh: (imageId: string) => string | undefined | void | Promise<string | undefined | void>
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all')
  const videoTasks = videoBridge?.tasks ?? []

  const unifiedRows = useMemo<UnifiedHistoryItem[]>(() => {
    const normalized = query.trim().toLowerCase()
    const items: UnifiedHistoryItem[] = []

    if (mediaFilter !== 'video') {
      for (const task of tasks) {
        if (status !== 'all') {
          const matchesStatus = status === 'running' ? !isTerminalStatus(task.status) : task.status === status
          if (!matchesStatus) continue
        }
        if (
          normalized &&
          !task.id.toLowerCase().includes(normalized) &&
          !task.title.toLowerCase().includes(normalized) &&
          !task.prompt.toLowerCase().includes(normalized)
        ) {
          continue
        }
        items.push({ kind: 'image', id: task.id, createdAt: task.created_at || '', imageTask: task })
      }
    }

    if (mediaFilter !== 'image') {
      for (const vTask of videoTasks) {
        if (status !== 'all') {
          const vRunning = !isVideoTaskTerminal(vTask)
          const matchesStatus =
            status === 'running'
              ? vRunning
              : status === 'partial_failed'
                ? vTask.status === 'partial'
                : vTask.status === status
          if (!matchesStatus) continue
        }
        if (
          normalized &&
          !vTask.id.toLowerCase().includes(normalized) &&
          !vTask.prompt_template.toLowerCase().includes(normalized)
        ) {
          continue
        }
        items.push({ kind: 'video', id: vTask.id, createdAt: vTask.created_at || '', videoTask: vTask })
      }
    }

    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [mediaFilter, query, status, tasks, videoTasks])

  if (!tasks.length && !videoTasks.length) {
    return <EmptyState title="暂无历史创作" detail="完成一次图片或视频创作后，任务记录会统一展示在这里。" />
  }
  return (
    <div className="cr-history-panel">
      <div className="u-toolbar flex-wrap" style={{ margin: 0 }}>
        <div className="inline-flex rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-1" role="group" aria-label="按媒体类型筛选">
          {(
            [
              { id: 'all', label: '全部' },
              { id: 'image', label: '图片' },
              { id: 'video', label: '视频' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={mediaFilter === tab.id}
              onClick={() => setMediaFilter(tab.id)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                mediaFilter === tab.id
                  ? 'bg-[var(--u-surface)] font-semibold text-[var(--u-text)] shadow-sm'
                  : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <input className="u-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索提示词或任务 ID" aria-label="搜索历史创作" />
        <PrismSelect
          ariaLabel="按状态筛选"
          value={status}
          onValueChange={setStatus}
          className="min-w-[136px]"
          options={[
            { value: 'all', label: '全部状态' },
            { value: 'succeeded', label: '成功' },
            { value: 'partial_failed', label: '部分完成' },
            { value: 'failed', label: '失败' },
            { value: 'running', label: '进行中' },
          ]}
        />
      </div>
      {unifiedRows.length ? (
        <div className="cr-hist">
          {unifiedRows.map((entry) =>
            entry.kind === 'video' && videoBridge ? (
              <VideoHistoryCard
                key={`video:${entry.videoTask.id}`}
                task={entry.videoTask}
                busy={videoBridge.busy || videoBridge.taskActionId === entry.videoTask.id}
                onRetry={() => videoBridge.onRetry(entry.videoTask)}
                onHide={() => videoBridge.onHide(entry.videoTask)}
                onRefresh={() => videoBridge.onRefresh(entry.videoTask)}
                onDetail={() => videoBridge.onOpenDetail(entry.videoTask)}
                onReuse={() => videoBridge.onReuse(entry.videoTask)}
                onResult={(assetID) => videoBridge.onOpenResult(assetID)}
              />
            ) : entry.kind === 'image' ? (
              <HistoryCreationCard
                key={`image:${entry.imageTask.id}`}
                busy={busy}
                onRetry={onRetry}
                onHide={onHide}
                task={entry.imageTask}
                profile={profile}
                accessToken={accessToken}
                onPreviewImage={onPreviewImage}
                onOpenTaskDialog={onOpenTaskDialog}
                onMediaRefresh={onMediaRefresh}
              />
            ) : null,
          )}
        </div>
      ) : <EmptyState title="没有匹配的创作" detail="换一个搜索词或状态筛选。" />}
    </div>
  )
}

function HistoryCreationCard({ busy, onRetry, onHide, task, profile, accessToken, onPreviewImage, onOpenTaskDialog, onMediaRefresh }: {
  busy: boolean
  onRetry: (task: ImageTask) => Promise<void>
  onHide: (task: ImageTask) => void
  task: ImageTask
  profile?: Pick<UserProfile, 'display_name'> | null
  accessToken?: string | null
  onPreviewImage: (image: ImagePreviewPayload) => void
  onOpenTaskDialog: (task: ImageTask) => void
  onMediaRefresh: (imageId: string) => string | undefined | void | Promise<string | undefined | void>
}) {
  const slots = generationSlots(task)
  const imageSlot = slots.find((slot): slot is Extract<typeof slot, { kind: 'image' }> => slot.kind === 'image')
  const requested = Math.max(Number(task.image_count || 1), task.results.length || 0)
  const running = !isTerminalStatus(task.status)
  const allFailed = isTerminalStatus(task.status) && !task.results.length && task.status !== 'succeeded'
  const partialFailed = task.status === 'partial_failed' || (isTerminalStatus(task.status) && task.results.length > 0 && task.results.length < requested)
  const interaction = workspaceTaskHistoryInteraction({ surface: 'history', status: task.status, resultCount: task.results.length })
  const imageUrl = imageSlot ? userApi.imageAssetUrl(imageSlot.image.url, accessToken) : ''
  const downloadUrl = imageSlot ? userApi.imageAssetUrl(imageSlot.image.download_url ?? imageSlot.image.url, accessToken) : ''
  const openPreview = () => {
    if (interaction.openDialog) {
      onOpenTaskDialog(task)
      return
    }
    if (!interaction.openLightbox || !imageSlot || !imageUrl) return
    onPreviewImage({
      url: imageUrl,
      downloadUrl,
      alt: task.title,
      prompt: imageSlot.image.prompt || task.prompt,
      width: imageSlot.image.width,
      height: imageSlot.image.height,
      ratio: task.aspect_ratio,
      model: imageSlot.image.route_model_code || task.route_model_code || task.model_group,
      source: '历史创作',
      creationDraft: workspaceCreationDraftFromSnapshot(task),
      detailImage: projectWorkspaceImageDetail(imageSlot.image, task, profile),
      mediaResource: { kind: 'image', scope: 'private', id: imageSlot.image.id },
      mediaExpiresAt: imageSlot.image.preview_expires_at,
    })
  }

  return (
    <SpotlightCard>
    <article className="u-card group !border-0 !bg-transparent">
    <button type="button" className="cr-card-button" disabled={!interaction.openDialog && !interaction.openLightbox} onClick={openPreview} aria-label={task.prompt || task.title || '未命名创作'}>
      <span className="u-card__media">
        {imageSlot && imageUrl ? (
          <RefreshableMediaImage className={workspaceClasses.historyImage} src={imageUrl} mediaExpiresAt={imageSlot.image.preview_expires_at} alt={task.title} onMediaRefresh={() => onMediaRefresh(imageSlot.image.id)} />
        ) : running ? (
          <span className="cr-card-state">
            <span className={userState.spinner} />
            <span>生成中</span>
          </span>
        ) : (
          <span className="cr-card-state">
            <strong className="cr-card-flag" style={{ position: 'static' }}>!</strong>
            <span>{task.error_message || task.failure_reason || '生成失败'}</span>
          </span>
        )}
        <span className="u-card__tag">{task.results.length}/{requested} 张</span>
        {partialFailed ? <span className="cr-card-flag">部分失败</span> : null}
      </span>
      <span className="u-card__body">
        <span className="u-card__title">{task.prompt || task.title || '未命名创作'}</span>
        <span className="u-card__meta">
          <span>{formatHistoryTime(task.created_at)}</span>
          <span>{formatCompactDuration(taskElapsedMs(task))}</span>
        </span>
      </span>
    </button>
    <div className="cr-task-actions">
      {canRetryImageHistory(task.status) ? <button className="u-btn u-btn--sm" type="button" disabled={busy} onClick={() => void onRetry(task)}>{busy ? '处理中...' : '重试（新任务）'}</button> : null}
      {canHideHistoryRecord(task.status) ? <button className="u-btn u-btn--sm" type="button" disabled={busy} onClick={() => onHide(task)}>删除记录</button> : null}
    </div>
    </article>
    </SpotlightCard>
  )
}

function HistoryTaskGalleryModal({ task, accessToken, onPreviewImage, onReuseConfig, onImageMediaRefresh, onReferenceMediaRefresh, onClose }: {
  task: ImageTask
  accessToken?: string | null
  onPreviewImage: (image: ImagePreviewPayload) => void
  onReuseConfig?: (task: ImageTask) => void
  onImageMediaRefresh: (imageId: string) => string | undefined | void | Promise<string | undefined | void>
  onReferenceMediaRefresh: (assetId: string) => string | undefined | void | Promise<string | undefined | void>
  onClose: () => void
}) {
  const app = useApp()
  const requested = Math.max(Number(task.image_count || 1), task.results.length || 0)
  const running = !isTerminalStatus(task.status)
  const errorText = task.error_message || task.failure_reason || '本次未产生可用图片'
  const referenceImages = task.reference_assets.map((asset) => ({
    id: asset.id,
    url: referenceAssetPreviewURL(asset, accessToken),
    alt: asset.display_name || asset.name || '原图引用',
    mediaExpiresAt: asset.preview_expires_at,
    onMediaRefresh: asset.id ? () => onReferenceMediaRefresh(asset.id) : undefined,
  })).filter((item) => item.url)

  const parameterTiles = [
    { label: '模型路由', value: task.route_model_name || task.route_model_code || task.model_group || '-' },
    { label: '任务模式', value: taskTypeLabel(task.task_type) },
    { label: '比例 / 尺寸', value: task.size_mode === 'pixel' ? (task.requested_size || task.aspect_ratio || '-') : (task.aspect_ratio || '-') },
    { label: '生成张数', value: `${task.results.length} / ${requested} 张` },
    { label: '输出质量', value: task.quality || task.requested_quality || 'auto' },
    { label: '消耗积分', value: `◈ ${displayTaskPoints(task)}` },
  ]

  return (
    <Drawer open wide title="历史创作详情" onClose={onClose}>
      <div className="u-detail">
        <section className="u-detail__stage-col">
          {referenceImages.length ? (
            <div className="u-detail__refs">
              <span className="u-detail__refs-label">参考来源 ({referenceImages.length})</span>
              {referenceImages.map((item, index) => (
                <button key={item.id} className="u-detail__ref overflow-hidden rounded-xl border border-[var(--u-border-strong)]" type="button" aria-label={`查看参考图 ${index + 1}`} onClick={() => onPreviewImage({
                  url: item.url,
                  downloadUrl: item.url,
                  alt: item.alt,
                  source: '原图引用',
                  mediaExpiresAt: item.mediaExpiresAt,
                  referenceImages,
                })}>
                  <RefreshableMediaImage className="size-full object-cover" src={item.url} mediaExpiresAt={item.mediaExpiresAt} alt={item.alt} onMediaRefresh={item.onMediaRefresh} />
                </button>
              ))}
            </div>
          ) : null}

          {task.results.length ? (
            <div className={cn('cr-history-detail-grid', task.results.length === 1 && 'is-single')}>
              {task.results.map((image, index) => {
                const imageUrl = userApi.imageAssetUrl(image.url, accessToken)
                return (
                  <button
                    key={image.id}
                    type="button"
                    data-history-image-id={image.id}
                    className="u-result cr-history-result group rounded-2xl border border-[var(--u-border)] transition-all hover:border-[var(--u-accent-border)]"
                    aria-label={`查看第 ${index + 1} 张图片详情`}
                    onClick={() => onPreviewImage({
                      url: imageUrl,
                      downloadUrl: userApi.imageAssetUrl(image.download_url ?? image.url, accessToken),
                      alt: image.prompt || `${task.title || '历史创作'} ${index + 1}`,
                      prompt: image.prompt || task.prompt,
                      width: image.width,
                      height: image.height,
                      ratio: task.aspect_ratio,
                      model: image.route_model_code || task.route_model_code || task.model_group,
                      source: '历史创作',
                      creationDraft: workspaceCreationDraftFromSnapshot(task),
                      detailImage: projectWorkspaceImageDetail(image, task, app.profile),
                      mediaResource: { kind: 'image', scope: 'private', id: image.id },
                      mediaExpiresAt: image.preview_expires_at,
                      referenceImages,
                    })}
                  >
                    <RefreshableMediaImage
                      className="cr-history-result__media transition-transform duration-300 group-hover:scale-[1.015]"
                      src={imageUrl}
                      mediaExpiresAt={image.preview_expires_at}
                      alt={image.prompt || `${task.title || '历史创作'} ${index + 1}`}
                      onMediaRefresh={() => onImageMediaRefresh(image.id)}
                    />
                    <span className="u-result__bar">
                      <span className="u-result__ops"><span className="u-chip u-chip--mono">第 {index + 1} 张 · 点击放大</span></span>
                      <span className="u-result__caption">{image.width}×{image.height} · {image.output_format?.toUpperCase() || 'PNG'}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="u-detail__stage rounded-2xl border border-[var(--u-border)]">
              <div className="cr-history-empty">
                {running ? <span className={userState.spinner} aria-hidden="true" /> : <strong className="cr-card-flag" style={{ position: 'static' }}>!</strong>}
                <h3>{running ? '正在生成' : '生成未完成'}</h3>
                <p>{running ? (task.progress_message || '任务正在处理中，结果完成后会出现在这里。') : errorText}</p>
                {running ? <div className="u-progress" style={{ width: 'min(320px, 100%)' }}><span /></div> : null}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={task.status} />
              <span className="u-chip u-chip--mono">{task.results.length}/{requested} 张</span>
              <span className="u-chip u-chip--mono">耗时 {formatCompactDuration(taskElapsedMs(task))}</span>
            </div>
            <span className="u-chip u-chip--mono">{formatHistoryTime(task.created_at)}</span>
          </div>
        </section>

        <section className="u-detail__info">
          <div className="u-detail__info-scroll space-y-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                  <ImageIcon size={11} />
                  图片创作
                </span>
                <span className="u-chip u-chip--mono">{task.route_model_code || task.model_group || '默认模型'}</span>
                <StatusPill status={task.status} />
              </div>
              <h2 className="line-clamp-2 text-base font-bold text-[var(--u-text)]">
                {task.title || task.prompt || '未命名创作'}
              </h2>
              <div className="font-mono text-[11px] text-[var(--u-muted)]">
                创建于 {formatHistoryTime(task.created_at)} · ID {task.id.slice(0, 12)}…
              </div>
            </div>

            <div className="space-y-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--u-muted)]">创作提示词 (Prompt)</span>
                {task.prompt ? (
                  <button
                    type="button"
                    onClick={() => {
                      void copyText(task.prompt).then(() => app.notify('success', '提示词已复制'))
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2 py-1 text-[11px] font-medium text-[var(--u-accent-text)] transition-colors hover:border-[var(--u-accent-border)]"
                  >
                    <Copy size={11} />
                    <span>复制提示词</span>
                  </button>
                ) : null}
              </div>
              <div className="u-prompt !border-0 !bg-transparent !p-0 text-xs leading-relaxed text-[var(--u-text)]" tabIndex={0}>
                {task.prompt || '未记录 Prompt'}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-[var(--u-muted)]">生成参数明细</span>
              <div className="grid grid-cols-2 gap-2">
                {parameterTiles.map((tile) => (
                  <div key={tile.label} className="rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3 py-2.5">
                    <div className="text-[10.5px] text-[var(--u-muted)]">{tile.label}</div>
                    <div className="mt-0.5 truncate font-mono text-xs font-semibold text-[var(--u-text)]" title={String(tile.value)}>
                      {tile.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {!running && !task.results.length && errorText ? (
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs leading-relaxed text-rose-300">
                <div className="font-semibold">诊断信息</div>
                <div className="mt-1 opacity-90">{errorText}</div>
              </div>
            ) : null}
          </div>

          <div className="u-detail__foot flex-wrap gap-2">
            {onReuseConfig ? (
              <button
                type="button"
                onClick={() => onReuseConfig(task)}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 text-xs font-semibold text-zinc-950 shadow-sm transition-transform active:scale-98"
              >
                <RotateCcw size={13} />
                <span>一键复用全部参数</span>
              </button>
            ) : null}
            <InlineCopyButton text={task.id} label="复制任务 ID" />
            <Button tone="ghost" onClick={onClose}>关闭</Button>
          </div>
        </section>
      </div>
    </Drawer>
  )
}

function useLiveTaskElapsedMs(createdAt?: string, updatedAt?: string, active = false) {
  const compute = useCallback(() => {
    const start = Date.parse(createdAt || '')
    if (!Number.isFinite(start)) return 0
    if (!active) {
      const end = Date.parse(updatedAt || createdAt || '')
      return Number.isFinite(end) ? Math.max(0, end - start) : 0
    }
    return Math.max(0, Date.now() - start)
  }, [active, createdAt, updatedAt])

  const [elapsedMs, setElapsedMs] = useState(compute)

  useEffect(() => {
    setElapsedMs(compute())
    if (!active) return undefined
    const timer = window.setInterval(() => {
      setElapsedMs(compute())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [active, compute])

  return elapsedMs
}

function GenerationOutput({ historyBusy, task, profile, onCopyPrompt, onUseReference, onPreviewImage, onRetryTask, onDeleteTask, accessToken, onDownloadImage, onImageMediaRefresh, onReferenceMediaRefresh, onReuseConfig, onOpenDetail }: {
  task: ImageTask
  profile?: Pick<UserProfile, 'display_name'> | null
  onCopyPrompt: () => Promise<void>
  onUseReference: (image: ImageResult) => Promise<void>
  onPreviewImage: (image: ImagePreviewPayload) => void
  historyBusy: boolean
  onRetryTask: (task: ImageTask) => Promise<void>
  onDeleteTask: (task: ImageTask) => Promise<void>
  accessToken?: string
  onDownloadImage: (image: ImageResult) => Promise<void>
  onImageMediaRefresh: (imageId: string) => string | undefined | void | Promise<string | undefined | void>
  onReferenceMediaRefresh: (assetId: string) => string | undefined | void | Promise<string | undefined | void>
  onReuseConfig: (task: ImageTask) => void
  onOpenDetail: () => void
}) {
  const slots = generationSlots(task)
  const isRunning = !isTerminalStatus(task.status)
  const liveElapsedMs = useLiveTaskElapsedMs(task.created_at, task.updated_at, isRunning)
  const stageKey = (task.progress_stage || task.status || '').toLowerCase()
  const stageHeadline =
    stageKey === 'queued' || task.status === 'queued'
      ? '算力节点调度与参数锁定中'
      : stageKey === 'persisting' || stageKey === 'saving'
        ? '高清原片回传与资产持久化中'
        : '多模态张量光栅实时合成中'
  const activeStage = task.progress_message || (task.status === 'queued' ? '任务已进入优先队列，正在分配算力节点' : '正在调用模型推理生成高清画面，请稍候')
  const successSlots = slots.filter((slot): slot is Extract<typeof slot, { kind: 'image' }> => slot.kind === 'image')
  const successImages = successSlots.map((slot) => slot.image)
  const primaryImage = successImages[0] ?? null
  const pendingCount = slots.filter((slot) => slot.kind === 'pending').length
  const failedSlots = slots.filter((slot): slot is Extract<typeof slot, { kind: 'failed' }> => slot.kind === 'failed')
  // Continuous rendering stage: NEVER resets or drops to a fallback spinner after 10s!
  const showActiveSynthesisStage = isRunning && !successImages.length
  const batchSlots = slots.length > 1 ? slots : []
  const requested = Math.max(Number(task.image_count || 1), slots.length)

  return (
    <SpotlightCard innerClassName="p-5">
    <article className={cn('cr-output', workspaceClasses.outputResultWrap)}>
      <div className="cr-output__head">
        <div className="flex items-center gap-2.5">
          <h3 className="u-h3">本批次输出</h3>
          {isRunning ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300 tabular-nums">
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-amber-400" />
              实时渲染 · {formatCompactDuration(liveElapsedMs)}
            </span>
          ) : null}
        </div>
        <span className="u-meta">{requested} 张 · 成功 {successImages.length} · 生成中 {pendingCount}{failedSlots.length ? ` · 失败 ${failedSlots.length}` : ''}</span>
      </div>

      {task.task_type === 'image_edit' && task.reference_assets.length ? (
        <div className="u-detail__refs">
          <span className="u-detail__refs-label">原图引用</span>
          {task.reference_assets.map((asset) => (
            <ReferenceAssetPreview
              key={asset.id || asset.preview_url || asset.download_url}
              asset={asset}
              accessToken={accessToken}
              onMediaRefresh={() => onReferenceMediaRefresh(asset.id)}
              onClick={(url, selectedAsset) => onPreviewImage({
                url,
                downloadUrl: url,
                alt: selectedAsset.name || '原图引用',
                source: '原图引用',
                mediaExpiresAt: selectedAsset.preview_expires_at,
                mediaResource: { kind: 'reference', scope: 'private', id: selectedAsset.id },
              })}
            />
          ))}
        </div>
      ) : null}

      {showActiveSynthesisStage ? (
        <div className="u-stage cr-stage--loading relative overflow-hidden">
          {/* Multi-layer ambient prism glow + optical raster scanline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-amber-400/15 blur-3xl animate-pulse"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="animate-raster-scan pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-transparent via-amber-400/18 to-transparent"
          />

          <div className="relative z-10 mx-auto flex w-full max-w-md flex-col items-center gap-5 px-4 py-6 text-center">
            <div className="relative flex h-24 w-24 items-center justify-center">
              <div className={cn(rdWorkspace.outputRingInner1, 'rounded-full border border-amber-400/35')} />
              <div className={cn(rdWorkspace.outputRingInner2, 'absolute inset-2 rounded-full border border-dashed border-amber-300/45 animate-[spin_9s_linear_infinite]')} />
              <div className="absolute inset-4 rounded-full border border-cyan-300/25 animate-[spin_6s_linear_infinite_reverse]" />
              <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-400/15 text-amber-300 shadow-[0_0_32px_rgba(245,158,11,0.28)]">
                <SparkleGlyph />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface)]/90 px-3 py-1 font-mono text-[11px] text-[var(--u-accent-text)] backdrop-blur-md">
                <span>{task.route_model_name || task.route_model_code || '图像引擎'}</span>
                <span className="opacity-40">·</span>
                <span className="tabular-nums">已耗时 {formatCompactDuration(liveElapsedMs)}</span>
              </div>
              <h4 className={rdWorkspace.outputStage}>{stageHeadline}</h4>
              <p className={rdWorkspace.outputStageText}>{activeStage}</p>
            </div>

            {task.prompt ? (
              <div className="w-full rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)]/75 px-4 py-2.5 text-left backdrop-blur-md">
                <div className="line-clamp-2 text-xs leading-relaxed text-[var(--u-muted)]">
                  “{task.prompt}”
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {primaryImage ? (
            <div className="u-stage">
              <GeneratedImage
                image={primaryImage}
                task={task}
                profile={profile}
                alt={task.title}
                fallbackRatio={task.aspect_ratio}
                accessToken={accessToken}
                onUseReference={onUseReference}
                onPreview={onPreviewImage}
                onDownload={onDownloadImage}
                onMediaRefresh={() => onImageMediaRefresh(primaryImage.id)}
                onCopyPrompt={() => void onCopyPrompt()}
                onReuseConfig={() => onReuseConfig(task)}
                onOpenDetail={onOpenDetail}
              />
            </div>
          ) : failedSlots.length ? (
            <div className="u-stage">
              <div className="cr-stage-message">
                <GenerationSlotFailure title={failedSlots[0].title} reason={failedSlots[0].reason} code={failedSlots[0].code} />
              </div>
            </div>
          ) : isTerminalStatus(task.status) ? (
            <div className="u-stage">
              <div className="cr-stage-message">
                <TaskFailureBlock busy={historyBusy} task={task} onRetry={() => onRetryTask(task)} onDelete={() => onDeleteTask(task)} />
              </div>
            </div>
          ) : (
            <div className="u-stage">
              <GenerationSlotPending label={activeStage} skeleton />
            </div>
          )}

          {batchSlots.length ? (
            <div className="cr-output__batch">
              <div className="u-grid cr-batch-grid">
                {batchSlots.map((slot) => {
                  if (slot.kind === 'image') {
                    return (
                      <GeneratedBatchFigure
                        key={slot.image.id || `image-${slot.index}`}
                        image={slot.image}
                        ordinal={slot.index + 1}
                        task={task}
                        profile={profile}
                        accessToken={accessToken}
                        onPreview={onPreviewImage}
                        onDownload={onDownloadImage}
                        onMediaRefresh={() => onImageMediaRefresh(slot.image.id)}
                      />
                    )
                  }
                  if (slot.kind === 'failed') {
                    return (
                      <div key={`failed-${slot.index}`} className="cr-figure__failure" role="alert">
                        <strong>{slot.title}</strong>
                        <span>{slot.reason}</span>
                      </div>
                    )
                  }
                  return (
                    <div key={`pending-${slot.index}`} className="u-skeleton cr-figure__pending">
                      <span className={workspaceClasses.slotSkeletonGlow} aria-hidden="true" />
                      <span className={userState.spinner} />
                      生成中 #{slot.index + 1}
                    </div>
                  )
                })}
              </div>
            </div>
          ) : null}

          <div className="u-meta cr-output__meta">
            <span>模型: {task.route_model_name || task.route_model_code || task.model_group}</span>
            <span>{task.size_mode === 'pixel' ? `尺寸: ${task.requested_size || task.aspect_ratio}` : `比例: ${task.aspect_ratio}`}</span>
            <span>数量: {task.image_count}</span>
            <span>耗时: {formatCompactDuration(liveElapsedMs)}</span>
            <span>消耗: {displayTaskPoints(task)}</span>
          </div>
        </>
      )}
    </article>
    </SpotlightCard>
  )
}

function GenerationSlotPending({ label, skeleton }: { label: string; skeleton: boolean }) {
  if (skeleton) {
    return (
      <div className="cr-working">
        <span className={userState.spinner} />
        <strong>{label}</strong>
      </div>
    )
  }
  return (
    <div className="cr-working">
      <span className={userState.spinner} />
      <strong>{label}</strong>
    </div>
  )
}

function GenerationSlotFailure({ title, reason, code }: { title: string; reason: string; code?: string }) {
  return (
    <div className="cr-slot-failure" role="alert">
      <strong>{title}</strong>
      <p>{reason}</p>
      {code ? <span className="u-chip u-chip--mono">{code}</span> : null}
    </div>
  )
}

function TaskFailureBlock({ busy, task, onRetry, onDelete }: { busy: boolean; task: ImageTask; onRetry: () => Promise<void>; onDelete: () => Promise<void> }) {
  const view = workspaceTaskFailureView(task)
  return (
    <div className="cr-slot-failure" role="alert">
      <strong>{view.title}</strong>
      <p>{view.reason}</p>
      {view.meta.length ? (
        <dl className="u-facts">
          {view.meta.map((item) => (
            <div className="u-fact" key={item.label}>
              <dt>{item.label}</dt>
              <dd className="inline-flex items-center gap-1">
                {item.value}
                {item.label === '任务ID' ? <InlineCopyButton text={item.value} label="复制任务ID" /> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="cr-task-actions">
        {canRetryImageHistory(task.status) ? <button className="u-btn u-btn--sm u-btn--primary" type="button" disabled={busy} onClick={() => void onRetry()}>{busy ? '提交中...' : '重试（新任务）'}</button> : null}
        <button className="u-btn u-btn--sm" type="button" disabled={busy} onClick={() => void onDelete()}>删除记录</button>
      </div>
    </div>
  )
}

function parsePixelDimensions(input: string) {
  const match = input.match(/^(\d+)x(\d+)$/i)
  if (!match) return null
  return { width: Number(match[1]), height: Number(match[2]) }
}


function imageSizeLabel(image: ImageResult, fallbackRatio?: string) {
  if (image.width && image.height) return `${image.width} × ${image.height}`
  return fallbackRatio || '原始尺寸'
}

function imageQualityLabel(task: ImageTask) {
  return task.quality || task.requested_quality || task.resolved_quality_bucket || 'auto'
}

function imagePreviewPayload(image: ImageResult, task: ImageTask, profile: Pick<UserProfile, 'display_name'> | null | undefined, accessToken?: string): ImagePreviewPayload {
  const imageUrl = userApi.imageAssetUrl(image.url, accessToken)
  return {
    url: imageUrl,
    downloadUrl: imageUrl,
    alt: task.title,
    prompt: image.prompt || task.title,
    width: image.width,
    height: image.height,
    ratio: task.aspect_ratio,
    model: image.route_model_code || image.abstract_model,
    source: '创作输出',
    creationDraft: workspaceCreationDraftFromSnapshot(task),
    detailImage: projectWorkspaceImageDetail(image, task, profile),
    mediaResource: { kind: 'image', scope: 'private', id: image.id },
    mediaExpiresAt: image.preview_expires_at,
  }
}

function GeneratedImage({ image, task, profile, alt, fallbackRatio, accessToken, onUseReference, onPreview, onDownload, onMediaRefresh, onCopyPrompt, onReuseConfig, onOpenDetail }: {
  image: ImageResult
  task: ImageTask
  profile?: Pick<UserProfile, 'display_name'> | null
  alt: string
  fallbackRatio?: string
  accessToken?: string
  onUseReference: (image: ImageResult) => Promise<void>
  onPreview: (image: ImagePreviewPayload) => void
  onDownload: (image: ImageResult) => Promise<void>
  onMediaRefresh: () => string | undefined | void | Promise<string | undefined | void>
  onCopyPrompt: () => void
  onReuseConfig: () => void
  onOpenDetail: () => void
}) {
  const imageUrl = userApi.imageAssetUrl(image.url, accessToken)
  const caption = `#1 · ${imageSizeLabel(image, fallbackRatio)} · ${imageQualityLabel(task)} · ${formatCompactDuration(taskElapsedMs(task))}`
  return (
    <figure className="u-result cr-result cr-result--stage group">
      <button
        type="button"
        className="cr-result__media"
        onClick={() => onPreview(imagePreviewPayload(image, task, profile, accessToken))}
        aria-label="预览生成图片"
      >
        <RefreshableMediaImage className={cn('cr-result__img', workspaceClasses.generatedImage)} src={imageUrl} mediaExpiresAt={image.preview_expires_at} alt={alt} onMediaRefresh={onMediaRefresh} />
      </button>
      <div className="u-result__bar">
        <div className="u-result__ops">
          <button className="u-result__op" type="button" title="复制提示词" aria-label="复制提示词" onClick={onCopyPrompt}><Copy size={15} /></button>
          <button className="u-result__op" type="button" title="复用参数" aria-label="复用参数" onClick={onReuseConfig}><RotateCcw size={15} /></button>
          <button className="u-result__op" type="button" title="编辑" aria-label="编辑图片" onClick={() => void onUseReference(image)}><Pencil size={15} /></button>
          <button className="u-result__op" type="button" title="详情" aria-label="查看任务详情" onClick={onOpenDetail}><Info size={15} /></button>
          <button className="u-result__op" type="button" title="下载" aria-label="下载图片" onClick={() => void onDownload(image)}><Download size={15} /></button>
        </div>
        <span className="u-result__caption">{caption}</span>
      </div>
    </figure>
  )
}

function GeneratedBatchFigure({ image, ordinal, task, profile, accessToken, onPreview, onDownload, onMediaRefresh }: {
  image: ImageResult
  ordinal: number
  task: ImageTask
  profile?: Pick<UserProfile, 'display_name'> | null
  accessToken?: string
  onPreview: (image: ImagePreviewPayload) => void
  onDownload: (image: ImageResult) => Promise<void>
  onMediaRefresh: () => string | undefined | void | Promise<string | undefined | void>
}) {
  const imageUrl = userApi.imageAssetUrl(image.url, accessToken)
  const preview = () => onPreview(imagePreviewPayload(image, task, profile, accessToken))
  return (
    <figure className="cr-figure group">
      <div className="cr-figure__frame">
        <button type="button" className="cr-figure__media" onClick={preview} aria-label={`预览第 ${ordinal} 张图片`}>
          <RefreshableMediaImage className={workspaceClasses.generatedImage} src={imageUrl} mediaExpiresAt={image.preview_expires_at} alt={`${task.title} ${ordinal}`} onMediaRefresh={onMediaRefresh} />
        </button>
        <div className="cr-figure__ops">
          <button className="u-card__op" type="button" title="详情" aria-label="查看图片详情" onClick={preview}><Info size={15} /></button>
          <button className="u-card__op" type="button" title="下载" aria-label="下载图片" onClick={() => void onDownload(image)}><Download size={15} /></button>
        </div>
      </div>
      <figcaption className="cr-figure__cap">
        <span>#{ordinal} · {imageSizeLabel(image, task.aspect_ratio)}</span>
        <span>{formatCompactDuration(taskElapsedMs(task))}</span>
      </figcaption>
    </figure>
  )
}
