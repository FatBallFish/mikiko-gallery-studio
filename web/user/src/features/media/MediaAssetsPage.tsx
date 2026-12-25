import { continueMediaCreation, mediaDownloadFilename } from './mediaCreationNavigation'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ExternalLink,
  Folder,
  FolderInput,
  FolderPlus,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type { ImageResult, MediaAsset, MediaBatchAction, MediaType, Project, PublishStatus } from '../../../../shared/api-types'
import { userApi } from '../../../../shared/user-api'
import { cn } from '../../../../shared/classnames'
import { useProjects } from '../../ProjectContext'
import { EmptyState, ErrorState, GalleryFilterToolbar, ImageDetailModal, Modal, copyText, imageRatioLabel, useApp, type ImageDetailAction } from '../../components'
import { userHashForRoute } from '../../routeState'
import { MediaAssetCard, formatBytes } from './MediaAssetCard'
import { MediaGroupSelectionDialog } from './MediaGroupSelectionDialog'
import { VideoPublicationControls } from './VideoPublicationControls'
import { ImagePublicationControls, PublicationControls } from './PublicationControls'
import { videoPublicationApi } from './videoPublicationApi'
import { MediaPreviewDialog } from './MediaPreviewDialog'
import {
  buildMediaAssetQuery,
  mediaCreationActions,
  mediaMarqueeSelection,
  mediaSelectionDragDistance,
  mediaSelectionRectangle,
  reconcileBatchSelection,
  shouldSuppressMediaCardAction,
  type MediaSelectionPoint,
  type MediaSelectionRect,
} from './mediaExperience'
import { MEDIA_ASSETS_CHANGED_EVENT } from './UploadTray'
import { pollGalleryExportJob } from '../../pages/galleryBatchActions'
import { OverlayPortal } from '../../ui/overlayPortal'
import { PrismSelect } from '../../ui/radix-primitives'
import './media-redesign.css'

type FilterState = {
  mediaType: '' | MediaType
  sourceType: string
  groupName: string
  status: string
  visibilityStatus: NonNullable<import('../../../../shared/api-types').MediaAssetFilters['visibility_status']>
  keyword: string
  sort: string
}

const initialFilters: FilterState = { mediaType: '', sourceType: '', groupName: '', status: '', visibilityStatus: 'all', keyword: '', sort: 'created_at:desc' }

function publishStatusForAsset(value: string): PublishStatus {
  if (value === 'public' || value === 'approved') return 'public'
  if (value === 'pending' || value === 'pending_review' || value === 'reviewing') return 'pending_review'
  if (value === 'offline') return 'unpublished'
  if (value === 'rejected' || value === 'unpublished') return value
  return 'private'
}

function mediaAssetAsImageResult(asset: MediaAsset, imageURL: string, project?: Project | null): ImageResult {
  return {
    id: asset.id,
    name: asset.name,
    project_id: asset.project_id,
    project: project ? { id: project.id, name: project.name, is_default: project.is_default } : undefined,
    url: imageURL,
    download_url: imageURL,
    mime_type: asset.mime_type,
    file_size_bytes: asset.file_size_bytes,
    width: asset.width ?? 0,
    height: asset.height ?? 0,
    publish_status: publishStatusForAsset(asset.visibility_status),
    visibility_status: publishStatusForAsset(asset.visibility_status),
    aspect_ratio: asset.width && asset.height ? imageRatioLabel(asset.width, asset.height) : undefined,
    output_format: asset.container || asset.mime_type.split('/')[1]?.toUpperCase(),
    created_at: asset.created_at,
    prompt: '',
  }
}

export function MediaAssetsPage() {
  const app = useApp()
  const projects = useProjects()
  const [filters, setFilters] = useState(initialFilters)
  const [items, setItems] = useState<MediaAsset[]>([])
  const [nextCursor, setNextCursor] = useState('')
  const [selected, setSelected] = useState(new Set<string>())
  const [preview, setPreview] = useState<MediaAsset | null>(null)
  const [mediaPreview, setMediaPreview] = useState<MediaAsset | null>(null)
  const [detailURL, setDetailURL] = useState('')
  const [detailBusy, setDetailBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [groupTarget, setGroupTarget] = useState<MediaAsset | 'batch' | null>(null)
  const [targetProjectID, setTargetProjectID] = useState('')
  const [serverGroups, setServerGroups] = useState<string[]>([])
  const [localGroups, setLocalGroups] = useState<string[]>([])
  const [projectAllAssets, setProjectAllAssets] = useState<MediaAsset[]>([])
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [inlineCreatingGroup, setInlineCreatingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [renameTarget, setRenameTarget] = useState<{ asset: MediaAsset; name: string } | null>(null)
  const requestVersion = useRef(0)
  const selectionSurfaceRef = useRef<HTMLDivElement | null>(null)
  const suppressCardActionUntilRef = useRef(0)
  const marqueeFrameRef = useRef<number | null>(null)
  const marqueeDragRef = useRef<{ pointerID: number; start: MediaSelectionPoint; current: MediaSelectionPoint; additive: boolean; dragged: boolean; captureTarget: HTMLElement } | null>(null)
  const [marquee, setMarquee] = useState<MediaSelectionRect | null>(null)

  useEffect(() => () => {
    if (marqueeFrameRef.current !== null) window.cancelAnimationFrame(marqueeFrameRef.current)
  }, [])

  useEffect(() => {
    requestVersion.current += 1
    setItems([])
    setNextCursor('')
    setSelected(new Set())
    setPreview(null)
    setMediaPreview(null)
    setGroupTarget(null)
    setTargetProjectID('')
  }, [projects.selectedProjectID])

  const load = useCallback(async (append = false) => {
    if (!projects.selectedProjectID) return
    const version = ++requestVersion.current
    setLoading(true)
    setError('')
    try {
      const request = buildMediaAssetQuery(projects.selectedProjectID, filters, append ? nextCursor : undefined)
      const page = await userApi.listMediaAssets(request)
      if (version !== requestVersion.current) return
      const scopedItems = page.items.filter((item) => item.project_id === projects.selectedProjectID)
      setItems((current) => append ? [...current, ...scopedItems.filter((item) => !current.some((existing) => existing.id === item.id))] : scopedItems)
      setNextCursor(page.next_cursor ?? '')
      if (!append) setSelected(new Set())
    } catch (caught) {
      if (version !== requestVersion.current) return
      setError(caught instanceof Error ? caught.message : '资产加载失败')
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }, [filters, nextCursor, projects.selectedProjectID])

  useEffect(() => { void load(false) }, [projects.selectedProjectID, filters.mediaType, filters.sourceType, filters.groupName, filters.status, filters.visibilityStatus, filters.keyword, filters.sort, refreshKey])

  useEffect(() => {
    if (!projects.selectedProjectID) {
      setServerGroups([])
      setLocalGroups([])
      return undefined
    }
    const storageKey = `mgs:persistent-media-groups:${projects.selectedProjectID}`
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]') as unknown
      if (Array.isArray(saved)) {
        setLocalGroups(saved.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())))
      } else {
        setLocalGroups([])
      }
    } catch {
      setLocalGroups([])
    }
    let alive = true
    void userApi.listMediaGroups(projects.selectedProjectID).then((fetched) => {
      if (alive) setServerGroups(fetched.filter(Boolean))
    }).catch(() => undefined)
    void userApi.listMediaAssets({ project_id: projects.selectedProjectID, limit: 200, sort_by: 'created_at', sort_order: 'desc' }).then((page) => {
      if (alive) setProjectAllAssets(page.items.filter((item) => item.project_id === projects.selectedProjectID))
    }).catch(() => undefined)
    return () => { alive = false }
  }, [projects.selectedProjectID, refreshKey])
  useEffect(() => {
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<{ projectID?: string }>).detail
      if (!detail?.projectID || detail.projectID === projects.selectedProjectID) setRefreshKey((value) => value + 1)
    }
    window.addEventListener(MEDIA_ASSETS_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(MEDIA_ASSETS_CHANGED_EVENT, refresh)
  }, [projects.selectedProjectID])

  useEffect(() => {
    if (!preview || preview.media_type !== 'image') {
      setDetailURL('')
      return undefined
    }
    let alive = true
    setDetailURL('')
    const assetID = preview.id
    const loadPreview = async () => {
      try {
        const access = await userApi.getMediaAssetAccess(assetID, 'preview')
        if (alive) setDetailURL(userApi.mediaAssetUrl(access.url, app.session?.token))
      } catch (caught) {
        try {
          const access = await userApi.getMediaAssetAccess(assetID, 'thumbnail')
          if (alive) setDetailURL(userApi.mediaAssetUrl(access.url, app.session?.token))
        } catch {
          if (alive) {
            setDetailURL('')
            app.notify('error', caught instanceof Error ? caught.message : '媒体预览加载失败')
          }
        }
      }
    }
    void loadPreview()
    return () => { alive = false }
  }, [preview?.id, preview?.version, preview?.media_type, app.session?.token])

  const groups = useMemo(
    () => Array.from(new Set([
      ...serverGroups,
      ...localGroups,
      ...projectAllAssets.map((item) => item.group_name).filter(Boolean),
      ...items.map((item) => item.group_name).filter(Boolean),
    ])).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [items, localGroups, projectAllAssets, serverGroups],
  )

  const overviewSource = projectAllAssets.length >= items.length ? projectAllAssets : items
  const projectSummary = useMemo(() => {
    const images = overviewSource.filter((item) => item.media_type === 'image').length
    const videos = overviewSource.filter((item) => item.media_type === 'video').length
    const storage = overviewSource.reduce((sum, item) => sum + (Number.isFinite(item.file_size_bytes) ? item.file_size_bytes : 0), 0)
    const countsByGroup: Record<string, number> = {}
    for (const item of overviewSource) {
      if (item.group_name) countsByGroup[item.group_name] = (countsByGroup[item.group_name] ?? 0) + 1
    }
    return { total: overviewSource.length, images, videos, storage, countsByGroup }
  }, [overviewSource])

  const registerPersistentGroup = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed || !projects.selectedProjectID) return
    setLocalGroups((current) => {
      const next = Array.from(new Set([...current, trimmed])).sort()
      try {
        window.localStorage.setItem(`mgs:persistent-media-groups:${projects.selectedProjectID}`, JSON.stringify(next))
      } catch {
        // Ignore storage quota issues.
      }
      return next
    })
  }
  const selectedItems = useMemo(() => items.filter((item) => selected.has(item.id)), [items, selected])
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id))
  const stats = useMemo(() => {
    const images = items.filter((item) => item.media_type === 'image').length
    const videos = items.filter((item) => item.media_type === 'video').length
    const storage = items.reduce((sum, item) => sum + (Number.isFinite(item.file_size_bytes) ? item.file_size_bytes : 0), 0)
    return { total: items.length, images, videos, storage }
  }, [items])
  const detailImage = useMemo(() => preview ? mediaAssetAsImageResult(preview, detailURL, projects.selectedProject) : null, [preview, detailURL, projects.selectedProject])

  const toggle = (asset: MediaAsset) => setSelected((current) => {
    const next = new Set(current)
    if (next.has(asset.id)) next.delete(asset.id)
    else next.add(asset.id)
    return next
  })
  const selectAll = () => setSelected(new Set(items.map((item) => item.id)))
  const invert = () => setSelected(new Set(items.filter((item) => !selected.has(item.id)).map((item) => item.id)))

  const consumeSuppressedCardAction = () => {
    return shouldSuppressMediaCardAction(suppressCardActionUntilRef.current, performance.now())
  }
  const selectCard = (asset: MediaAsset) => {
    if (!consumeSuppressedCardAction()) toggle(asset)
  }
  const openCard = (asset: MediaAsset) => {
    if (consumeSuppressedCardAction()) return
    if (asset.media_type === 'image') setPreview(asset)
    else setMediaPreview(asset)
  }

  const beginMarqueeSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('[data-media-selection-control]')) return
    const point = { x: event.clientX, y: event.clientY }
    marqueeDragRef.current = {
      pointerID: event.pointerId,
      start: point,
      current: point,
      additive: event.metaKey || event.ctrlKey || event.shiftKey,
      dragged: false,
      captureTarget: target,
    }
    target.setPointerCapture(event.pointerId)
  }

  const moveMarqueeSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = marqueeDragRef.current
    if (!drag || drag.pointerID !== event.pointerId) return
    drag.current = { x: event.clientX, y: event.clientY }
    if (!drag.dragged) {
      if (mediaSelectionDragDistance(drag.start, drag.current) < 6) return
      drag.dragged = true
    }
    event.preventDefault()
    if (marqueeFrameRef.current !== null) return
    marqueeFrameRef.current = window.requestAnimationFrame(() => {
      marqueeFrameRef.current = null
      const current = marqueeDragRef.current
      if (!current?.dragged) return
      setMarquee(mediaSelectionRectangle(current.start, current.current))
      const scrollHost = document.querySelector('.u-main')
      if (current.current.y < 56) {
        scrollHost?.scrollBy({ top: -14 })
        window.scrollBy({ top: -14 })
      } else if (current.current.y > window.innerHeight - 56) {
        scrollHost?.scrollBy({ top: 14 })
        window.scrollBy({ top: 14 })
      }
    })
  }

  const finishMarqueeSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = marqueeDragRef.current
    if (!drag || drag.pointerID !== event.pointerId) return
    if (drag.dragged) {
      const rectangle = mediaSelectionRectangle(drag.start, drag.current)
      const candidates = Array.from(selectionSurfaceRef.current?.querySelectorAll<HTMLElement>('[data-media-asset-id]') ?? []).map((element) => {
        const bounds = element.getBoundingClientRect()
        return { id: element.dataset.mediaAssetId ?? '', rect: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom } }
      }).filter((item) => item.id)
      setSelected((current) => mediaMarqueeSelection(current, candidates, rectangle, drag.additive))
      suppressCardActionUntilRef.current = performance.now() + 250
    }
    if (drag.captureTarget.hasPointerCapture(event.pointerId)) drag.captureTarget.releasePointerCapture(event.pointerId)
    marqueeDragRef.current = null
    setMarquee(null)
  }

  const cancelMarqueeSelection = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = marqueeDragRef.current
    if (!drag || drag.pointerID !== event.pointerId) return
    if (drag.captureTarget.hasPointerCapture(event.pointerId)) drag.captureTarget.releasePointerCapture(event.pointerId)
    marqueeDragRef.current = null
    setMarquee(null)
  }

  const loseMarqueeCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (marqueeDragRef.current?.pointerID !== event.pointerId) return
    marqueeDragRef.current = null
    setMarquee(null)
  }

  const batch = async (action: MediaBatchAction, options?: { group_name?: string; target_project_id?: string }) => {
    if (!selectedItems.length) return
    if (action === 'delete' && !window.confirm(`删除选中的 ${selectedItems.length} 项资产？`)) return
    setBusy(true)
    try {
      if (action === 'download') {
        const created = await userApi.createMediaExport(projects.selectedProjectID, selectedItems)
        app.notify('info', '正在后台打包所选资产')
        const ready = await pollGalleryExportJob(created, userApi.getMediaExportJob)
        const archive = await userApi.downloadMediaExport(ready.job.id)
        const url = URL.createObjectURL(archive)
        const link = document.createElement('a')
        link.href = url
        link.download = 'media-assets.zip'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 0)
        setSelected(new Set())
        app.notify('success', `已打包 ${selectedItems.length} 项资产`)
        return
      }
      const chunks = Array.from({ length: Math.ceil(selectedItems.length / 100) }, (_, index) => selectedItems.slice(index * 100, (index + 1) * 100))
      const responses = []
      for (const chunk of chunks) responses.push(await userApi.batchMediaAssets(action, chunk, options))
      const result = { items: responses.flatMap((response) => response.items) }
      setSelected((current) => reconcileBatchSelection(current, result.items))
      if (action === 'delete') {
        const succeeded = new Set(result.items.filter((item) => item.status === 'succeeded').map((item) => item.id))
        setItems((current) => current.filter((item) => !succeeded.has(item.id)))
      } else if (action === 'group' || action === 'transfer-project') {
        const updates = new Map(result.items.flatMap((item) => item.asset ? [[item.id, item.asset] as const] : []))
        setItems((current) => current.flatMap((item) => {
          const updated = updates.get(item.id)
          if (action === 'transfer-project' && updated) return []
          return [updated ?? item]
        }))
      }
      const failed = result.items.filter((item) => item.status !== 'succeeded').length
      app.notify(failed ? failed < result.items.length ? 'warn' : 'error' : 'success', failed ? `${result.items.length - failed} 项成功，${failed} 项失败` : `已处理 ${result.items.length} 项资产`)
    } catch (caught) {
      app.notify('error', caught instanceof Error ? caught.message : '批量操作失败')
    } finally { setBusy(false) }
  }

  const groupSelected = () => setGroupTarget('batch')
  const publishSelected = async () => {
    const images = selectedItems.filter((item) => item.media_type === 'image' && item.legacy_image_id && item.status === 'ready')
    const videos = selectedItems.filter((item) => item.media_type === 'video' && item.status === 'ready')
    if (!images.length && !videos.length) { app.notify('warn', '请选择关联历史图片记录的就绪图片或就绪视频'); return }
    setBusy(true)
    try {
      const succeededMediaIDs = new Set<string>()
      let failed = 0
      if (images.length) {
        const result = await userApi.batchPublishGalleryImages(images.map((item) => item.legacy_image_id!), projects.selectedProjectID, true)
        images.filter((item) => result.succeeded.some((entry) => entry.id === item.legacy_image_id)).forEach((item) => succeededMediaIDs.add(item.id))
        failed += result.failed.length
      }
      for (const video of videos) {
        try { await videoPublicationApi.submit(video.id); succeededMediaIDs.add(video.id) } catch { failed += 1 }
      }
      setSelected((current) => new Set(Array.from(current).filter((id) => !succeededMediaIDs.has(id))))
      setRefreshKey((value) => value + 1)
      const skipped = selectedItems.length - images.length - videos.length
      const unsuccessful = failed + skipped
      app.notify(unsuccessful ? succeededMediaIDs.size ? 'warn' : 'error' : 'success', unsuccessful ? `${succeededMediaIDs.size} 项已提交，${failed} 项失败，${skipped} 项不支持公开；未成功项保留选择` : '已提交公开审核')
    } catch (caught) { app.notify('error', caught instanceof Error ? caught.message : '公开失败') } finally { setBusy(false) }
  }
  const continueCreation = (options: Parameters<typeof userHashForRoute>[1]) => {
    void continueMediaCreation(options ?? {}).catch((error) => app.notify('error', error instanceof Error ? error.message : '无法继续创作'))
  }

  const removeAssetLocally = (asset: MediaAsset) => {
    setItems((current) => current.filter((item) => item.id !== asset.id))
    setSelected((current) => {
      if (!current.has(asset.id)) return current
      const next = new Set(current)
      next.delete(asset.id)
      return next
    })
  }
  const applyAssetPatch = (asset: MediaAsset) => {
    if (asset.project_id !== projects.selectedProjectID) {
      removeAssetLocally(asset)
      return false
    }
    setItems((current) => current.map((item) => item.id === asset.id ? asset : item))
    return true
  }
  const patchAsset = (asset: MediaAsset) => {
    if (applyAssetPatch(asset)) setPreview(asset)
    else { setPreview(null); setMediaPreview(null) }
  }
  const patchMediaPreviewAsset = (asset: MediaAsset) => {
    if (applyAssetPatch(asset)) setMediaPreview(asset)
    else { setPreview(null); setMediaPreview(null) }
  }
  const openFullPreview = (asset: MediaAsset) => {
    setPreview(null)
    setMediaPreview(asset)
  }
  const renameAsset = (asset: MediaAsset) => {
    setRenameTarget({ asset, name: asset.name })
  }
  const submitRenameAsset = async () => {
    if (!renameTarget) return
    const name = renameTarget.name.trim()
    if (!name || name === renameTarget.asset.name) {
      setRenameTarget(null)
      return
    }
    setDetailBusy(true)
    try {
      patchAsset(await userApi.updateMediaAsset(renameTarget.asset, { name }))
      setRenameTarget(null)
    } catch (caught) {
      app.notify('error', caught instanceof Error ? caught.message : '重命名失败')
    } finally {
      setDetailBusy(false)
    }
  }
  const groupAsset = (asset: MediaAsset) => setGroupTarget(asset)
  const removeAsset = async (asset: MediaAsset) => {
    if (!window.confirm(`删除“${asset.name}”？对象文件将由后台异步清理。`)) return
    setDetailBusy(true)
    try {
      await userApi.deleteMediaAsset(asset)
      removeAssetLocally(asset)
      setPreview(null)
      setMediaPreview(null)
    } catch (caught) { app.notify('error', caught instanceof Error ? caught.message : '删除失败') }
    finally { setDetailBusy(false) }
  }
  const downloadAsset = async (asset: MediaAsset) => {
    try {
      const projection = await userApi.getMediaAssetAccess(asset.id, 'download')
      const link = document.createElement('a')
      link.href = userApi.mediaAssetUrl(projection.url, app.session?.token)
      link.download = mediaDownloadFilename(asset)
      link.rel = 'noopener'
      link.click()
    } catch (caught) { app.notify('error', caught instanceof Error ? caught.message : '下载失败') }
  }

  const detailActions = useMemo<ImageDetailAction[]>(() => {
    if (!preview) return []
    const actions: ImageDetailAction[] = mediaCreationActions(preview).map((action) => ({
      key: action.label,
      label: action.label,
      icon: <ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />,
      onClick: () => { setPreview(null); continueCreation(action.options) },
      disabled: detailBusy,
    }))
    actions.push(
      { key: 'rename', label: '重命名', icon: <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />, onClick: () => void renameAsset(preview), disabled: detailBusy },
      { key: 'group', label: '设置分组', icon: <FolderInput size={14} strokeWidth={1.5} aria-hidden="true" />, onClick: () => void groupAsset(preview), disabled: detailBusy },
      { key: 'more', label: '更多操作', icon: <MoreHorizontal size={14} strokeWidth={1.5} aria-hidden="true" />, onClick: () => openFullPreview(preview), disabled: detailBusy },
      { key: 'delete', label: '删除资产', icon: <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />, onClick: () => void removeAsset(preview), disabled: detailBusy },
    )
    return actions
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, detailBusy])

  const groupDotColors = ['#f59e0b', '#22d3ee', '#34d399', '#a78bfa', '#fb7185', '#38bdf8']

  return (
    <main className="media-library space-y-6">
      <header className="u-page-head !mb-2">
        <div className="u-page-head__copy">
          <span className="u-eyebrow">Asset Vault</span>
          <h1 className="u-h1">持久化分组资产图库</h1>
          <p className="u-sub">左侧独立维护项目级持久化分组目录，切换任意分组绝不丢失同级目录；右侧支持桌面拖拽框选、一键归组与图片/视频统一详情抽屉。</p>
        </div>
        <div className="u-page-head__actions">
          {app.featureFlags.media_upload ? (
            <button className="u-btn u-btn--primary u-btn--sm" type="button" onClick={() => window.dispatchEvent(new Event('mgs:open-media-upload'))}>
              <Upload size={16} strokeWidth={1.6} aria-hidden="true" />上传本地母片
            </button>
          ) : null}
          <button className="u-btn u-btn--sm" type="button" aria-label="刷新资产" onClick={() => setRefreshKey((value) => value + 1)}>
            <RefreshCw size={16} strokeWidth={1.6} className={cn(loading && 'animate-spin')} aria-hidden="true" />刷新
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* LEFT PERSISTENT GROUP DIRECTORY SIDEBAR (1:1 Demo GalleryView) */}
        <aside
          aria-label="资产持久化分组"
          className="rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-5 shadow-[var(--u-shadow)] lg:sticky lg:top-[88px] lg:col-span-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--u-text)]">项目资产分组目录</h2>
              <p className="text-[11px] text-[var(--u-faint)]">
                {projects.selectedProject?.name ?? '当前项目'} · 持久独立索引
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNewGroupName('')
                setInlineCreatingGroup((v) => !v)
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--u-accent-text)] transition-all hover:brightness-95"
            >
              <FolderPlus size={14} aria-hidden="true" />
              新建
            </button>
          </div>

          <AnimatePresence>
            {inlineCreatingGroup ? (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={(event) => {
                  event.preventDefault()
                  const trimmed = newGroupName.trim()
                  if (!trimmed) return
                  registerPersistentGroup(trimmed)
                  setFilters((current) => ({ ...current, groupName: trimmed }))
                  setNewGroupName('')
                  setInlineCreatingGroup(false)
                  app.notify('success', `已创建并切换至分组「${trimmed}」`)
                }}
                className="mt-3 overflow-hidden"
              >
                <div className="flex gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-1.5">
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={(event) => setNewGroupName(event.target.value)}
                    placeholder="输入分组名，如：春季海报"
                    maxLength={40}
                    autoFocus
                    className="min-w-0 flex-1 bg-transparent px-2 text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!newGroupName.trim()}
                    className="shrink-0 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-zinc-950 disabled:opacity-45"
                  >
                    创建
                  </button>
                </div>
              </motion.form>
            ) : null}
          </AnimatePresence>

          <div className="mt-4 space-y-1">
            <button
              type="button"
              onClick={() => setFilters((current) => ({ ...current, groupName: '' }))}
              className={cn(
                'flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors',
                !filters.groupName
                  ? 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] font-semibold text-[var(--u-accent-text)]'
                  : 'border-transparent text-[var(--u-text-2)] hover:bg-[var(--u-surface-hover)]',
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5 truncate">
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                <Folder size={15} className="shrink-0 opacity-80" aria-hidden="true" />
                <span className="truncate">全部项目资产</span>
              </span>
              <span className="tabular-nums font-mono text-[11px] text-[var(--u-muted)]">
                {projectSummary.total}
              </span>
            </button>

            {groups.map((group, idx) => {
              const active = filters.groupName === group
              const count = projectSummary.countsByGroup[group] ?? 0
              const dotColor = groupDotColors[idx % groupDotColors.length]
              return (
                <button
                  key={group}
                  type="button"
                  onClick={() => setFilters((current) => ({ ...current, groupName: current.groupName === group ? '' : group }))}
                  className={cn(
                    'flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors',
                    active
                      ? 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] font-semibold text-[var(--u-accent-text)]'
                      : 'border-transparent text-[var(--u-text-2)] hover:bg-[var(--u-surface-hover)]',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5 truncate">
                    <span style={{ backgroundColor: dotColor }} className="h-2 w-2 shrink-0 rounded-full" />
                    <Folder size={15} className="shrink-0 opacity-80" aria-hidden="true" />
                    <span className="truncate">{group}</span>
                  </span>
                  <span className="tabular-nums font-mono text-[11px] text-[var(--u-muted)]">
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="mt-5 space-y-2.5 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--u-muted)]">项目已加载占用</span>
              <span className="tabular-nums font-mono font-semibold text-[var(--u-text)]">
                {loading && !overviewSource.length ? '—' : formatBytes(projectSummary.storage)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--u-border-strong)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-cyan-500 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(8, Math.round((projectSummary.total / 50) * 100)))}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-[var(--u-faint)]">
              <span>共 {projectSummary.total} 项母片</span>
              <span>图像 {projectSummary.images} · 视频 {projectSummary.videos}</span>
            </div>
          </div>
        </aside>

        {/* RIGHT 9-COLUMN ASSET STAGE */}
        <div className="min-w-0 space-y-4 lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-3.5 shadow-sm">
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">搜索名称、提示词或任务 ID</span>
              <Search size={15} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--u-faint)]" aria-hidden="true" />
              <input
                type="search"
                value={filters.keyword}
                onChange={(event) => setFilters((current) => ({ ...current, keyword: event.target.value }))}
                placeholder="检索标题、Prompt 关键词或任务 ID..."
                className="h-10 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] pr-4 pl-9 text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-500 focus:outline-none"
              />
            </label>

            <div role="group" aria-label="媒体类型筛选" className="flex items-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-1">
              {(
                [
                  { id: '' as const, label: '全部类型' },
                  { id: 'image' as const, label: '仅看图像' },
                  { id: 'video' as const, label: '仅看视频' },
                  { id: 'audio' as const, label: '音频' },
                ]
              ).map((tab) => {
                const active = filters.mediaType === tab.id
                return (
                  <button
                    key={tab.id || 'all'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilters((current) => ({ ...current, mediaType: tab.id }))}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                      active
                        ? 'bg-amber-400 font-semibold text-zinc-950 shadow-sm'
                        : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                    )}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <PrismSelect
                ariaLabel="来源"
                value={filters.sourceType}
                onValueChange={(val) => setFilters((current) => ({ ...current, sourceType: val }))}
                options={[
                  { value: '', label: '全部来源' },
                  { value: 'generated', label: '平台生成' },
                  { value: 'local_upload', label: '本地上传' },
                ]}
              />
              <PrismSelect
                ariaLabel="状态"
                value={filters.status}
                onValueChange={(val) => setFilters((current) => ({ ...current, status: val }))}
                options={[
                  { value: '', label: '全部状态' },
                  { value: 'ready', label: '就绪' },
                  { value: 'processing', label: '处理中' },
                  { value: 'failed', label: '失败' },
                ]}
              />
              <PrismSelect
                ariaLabel="公开状态"
                value={filters.visibilityStatus}
                onValueChange={(val) => setFilters((current) => ({ ...current, visibilityStatus: val as FilterState['visibilityStatus'] }))}
                options={[
                  { value: 'all', label: '全部公开状态' },
                  { value: 'private', label: '私有' },
                  { value: 'pending', label: '待审核' },
                  { value: 'public', label: '已公开' },
                  { value: 'rejected', label: '未通过' },
                  { value: 'offline', label: '已下架' },
                ]}
              />
              <PrismSelect
                ariaLabel="排序"
                value={filters.sort}
                onValueChange={(val) => setFilters((current) => ({ ...current, sort: val }))}
                options={[
                  { value: 'created_at:desc', label: '最新优先' },
                  { value: 'created_at:asc', label: '最早优先' },
                  { value: 'name:asc', label: '名称 A-Z' },
                  { value: 'file_size_bytes:desc', label: '文件由大到小' },
                  { value: 'duration_ms:desc', label: '时长由长到短' },
                ]}
              />
              <button className="u-btn u-btn--sm u-btn--quiet" type="button" onClick={() => setFilters(initialFilters)}>重置</button>
            </div>
          </div>

          <AnimatePresence>
            {selected.size > 0 && groups.length > 0 ? (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-4 py-2.5 text-xs"
              >
                <span className="font-semibold text-[var(--u-accent-text)]">
                  已批量勾选 {selected.size} 项资产（当前展示 {stats.total} 项）
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[var(--u-text-2)]">一键归入分组：</span>
                  {groups.slice(0, 6).map((g) => (
                    <button
                      key={g}
                      type="button"
                      disabled={busy}
                      onClick={() => void batch('group', { group_name: g })}
                      className="rounded-lg border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-2.5 py-1 text-xs font-medium text-[var(--u-text)] transition-colors hover:border-amber-500"
                    >
                      {g}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={groupSelected}
                    className="rounded-lg border border-dashed border-[var(--u-accent-border)] px-2.5 py-1 text-xs font-semibold text-[var(--u-accent-text)]"
                  >
                    更多分组…
                  </button>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {error && !items.length ? <ErrorState message={error} onRetry={() => void load(false)} /> : null}
          {error && items.length ? (
            <div className="u-banner u-banner--danger" role="alert">
              <span>{error}</span>
              <button className="u-btn u-btn--sm u-btn--quiet" type="button" onClick={() => void load(false)}>重试</button>
            </div>
          ) : null}

          {loading && !items.length ? (
            <div className="u-grid u-grid--gallery" aria-hidden="true">
              {Array.from({ length: 6 }).map((_, index) => (
                <div className="u-card media-skeleton-card" key={index}>
                  <div className="u-skeleton media-skeleton-media" />
                  <div className="u-card__body">
                    <div className="u-skeleton media-skeleton-line" />
                    <div className="u-skeleton media-skeleton-line is-short" />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {!loading && !error && !items.length ? (
            <EmptyState
              icon={<ImageIcon size={24} strokeWidth={1.5} aria-hidden="true" />}
              title={filters.groupName || filters.keyword || filters.mediaType ? '当前分组或筛选条件下暂无匹配资产' : '当前项目暂无资产'}
              detail={filters.groupName || filters.keyword || filters.mediaType ? '可切换左侧其他分组或重置筛选条件，同级持久化分组目录始终保留。' : '上传文件或从创作任务生成资产后，会在这里统一管理图片、视频与音频。'}
              action={
                filters.groupName || filters.keyword || filters.mediaType ? (
                  <button className="u-btn u-btn--sm" type="button" onClick={() => setFilters(initialFilters)}>重置筛选条件</button>
                ) : app.featureFlags.media_upload ? (
                  <button className="u-btn u-btn--primary u-btn--sm" type="button" onClick={() => window.dispatchEvent(new Event('mgs:open-media-upload'))}>上传本地母片</button>
                ) : undefined
              }
            />
          ) : null}

          <div
            ref={selectionSurfaceRef}
            className="media-assets-selection-surface"
            onPointerDown={beginMarqueeSelection}
            onPointerMove={moveMarqueeSelection}
            onPointerUp={finishMarqueeSelection}
            onPointerCancel={cancelMarqueeSelection}
            onLostPointerCapture={loseMarqueeCapture}
          >
            <section className="u-grid u-grid--gallery" aria-busy={loading} aria-label="资产列表">
              {items.map((asset) => (
                <MediaAssetCard
                  key={asset.id}
                  asset={asset}
                  selected={selected.has(asset.id)}
                  selectionMode={selected.size > 0}
                  onSelect={selectCard}
                  onOpen={openCard}
                  onRetry={(item) => void userApi.retryMediaAssetProcessing(item.id).then(patchAsset).catch((caught) => app.notify('error', caught instanceof Error ? caught.message : '重试处理失败'))}
                  footer={asset.media_type === 'image' ? <ImagePublicationControls asset={asset} onChanged={() => setRefreshKey((value) => value + 1)} /> : asset.media_type === 'video' && asset.status === 'ready' ? <VideoPublicationControls key={`${asset.id}:${asset.visibility_status}`} assetID={asset.id} onChanged={() => setRefreshKey((value) => value + 1)} /> : asset.media_type === 'video' ? <PublicationControls mediaType="video" initialStatus={asset.visibility_status} restriction="视频处理完成后才可申请公开。" change={async () => ({ status: asset.visibility_status })} onChanged={() => undefined} /> : undefined}
                />
              ))}
            </section>
          </div>

          {nextCursor && !loading ? (
            <div className="media-library__more">
              <button className="u-btn u-btn--sm" type="button" onClick={() => void load(true)}>加载更多</button>
            </div>
          ) : null}
          {loading && items.length ? <p className="u-meta" role="status">正在加载更多资产</p> : null}
        </div>
      </div>

      {selected.size ? (
        <OverlayPortal>
          <aside className="gl-bulk is-open" role="region" aria-label="批量操作">
            <span className="gl-bulk__count">已选 <b>{selected.size}</b> 项</span>
            <button className="u-btn u-btn--sm u-btn--quiet" type="button" onClick={allSelected ? () => setSelected(new Set()) : selectAll}>{allSelected ? '取消全选' : '全选'}</button>
            <button className="u-btn u-btn--sm u-btn--quiet" type="button" onClick={invert}>反选</button>
            <button className="u-btn u-btn--sm" type="button" disabled={busy} onClick={() => void batch('download')}>下载</button>
            <button className="u-btn u-btn--sm" type="button" disabled={busy} onClick={groupSelected}>分组</button>
            <PrismSelect
              ariaLabel="目标项目"
              value={targetProjectID}
              onValueChange={setTargetProjectID}
              placeholder="转移到项目"
              className="h-8 min-w-[132px]"
              options={[
                { value: '', label: '转移到项目' },
                ...projects.projects.filter((project) => project.id !== projects.selectedProjectID).map((project) => ({ value: project.id, label: project.name })),
              ]}
            />
            <button className="u-btn u-btn--sm" type="button" disabled={busy || !targetProjectID} onClick={() => void batch('transfer-project', { target_project_id: targetProjectID })}>转移</button>
            <button className="u-btn u-btn--sm" type="button" disabled={busy || !selectedItems.some((item) => item.media_type === 'image' || item.media_type === 'video' && item.status === 'ready')} onClick={() => void publishSelected()}>公开</button>
            <button className="u-btn u-btn--sm u-btn--danger" type="button" disabled={busy} onClick={() => void batch('delete')}>删除</button>
            <button className="u-icon-btn u-icon-btn--plain" type="button" aria-label="取消选择" onClick={() => setSelected(new Set())}><X size={16} strokeWidth={1.6} aria-hidden="true" /></button>
          </aside>
        </OverlayPortal>
      ) : null}

      {marquee ? <OverlayPortal><div className="media-selection-marquee" style={{ left: marquee.left, top: marquee.top, width: marquee.right - marquee.left, height: marquee.bottom - marquee.top }} aria-hidden="true" /></OverlayPortal> : null}

      {preview && detailImage ? (
        <ImageDetailModal
          title={preview.name}
          image={detailImage}
          imageUrl={detailURL || undefined}
          showPublicStats={false}
          onDownload={() => void downloadAsset(preview)}
          onCopyPrompt={(prompt) => { if (prompt) void copyText(prompt) }}
          actions={detailActions}
          previewSourceLabel="资产库"
          onMediaRefresh={preview ? async () => {
            const access = await userApi.getMediaAssetAccess(preview.id, 'preview')
            const authenticatedURL = userApi.mediaAssetUrl(access.url, app.session?.token)
            setDetailURL(authenticatedURL)
            return authenticatedURL
          } : undefined}
          onClose={() => setPreview(null)}
        />
      ) : null}

      {groupTarget ? <MediaGroupSelectionDialog existingGroups={groups} projectId={projects.selectedProjectID} value={groupTarget === 'batch' ? '' : groupTarget.group_name} onClose={() => setGroupTarget(null)} onSelect={async (groupName) => {
        if (groupName.trim()) registerPersistentGroup(groupName)
        if (groupTarget === 'batch') await batch('group', { group_name: groupName })
        else patchAsset(await userApi.updateMediaAsset(groupTarget, { group_name: groupName }))
      }} /> : null}

      {createGroupOpen ? (
        <Modal title="新建资产分组" onClose={() => setCreateGroupOpen(false)}>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              const trimmed = newGroupName.trim()
              if (!trimmed) return
              registerPersistentGroup(trimmed)
              setFilters((current) => ({ ...current, groupName: trimmed }))
              setCreateGroupOpen(false)
              app.notify('success', `已创建并切换至分组「${trimmed}」`)
            }}
          >
            <label className="u-field">
              <span className="u-label">分组名称</span>
              <input
                className="u-input"
                autoFocus
                maxLength={40}
                placeholder="例如：电商主图 / 角色设定 / 分镜母带"
                value={newGroupName}
                onChange={(event) => setNewGroupName(event.target.value)}
              />
            </label>
            <p className="u-meta">新建分组会持久保留在分组导航栏中，您可随时将单张或批量资产归入该分组。</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="u-btn u-btn--sm u-btn--quiet" onClick={() => setCreateGroupOpen(false)}>
                取消
              </button>
              <button type="submit" className="u-btn u-btn--sm u-btn--primary" disabled={!newGroupName.trim()}>
                创建分组
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {renameTarget ? (
        <Modal title="重命名资产" onClose={() => setRenameTarget(null)}>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void submitRenameAsset()
            }}
          >
            <label className="u-field">
              <span className="u-label">资产名称</span>
              <input
                className="u-input"
                autoFocus
                maxLength={80}
                value={renameTarget.name}
                onChange={(event) => setRenameTarget((current) => current ? { ...current, name: event.target.value } : null)}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="u-btn u-btn--sm u-btn--quiet" onClick={() => setRenameTarget(null)}>
                取消
              </button>
              <button type="submit" className="u-btn u-btn--sm u-btn--primary" disabled={detailBusy || !renameTarget.name.trim()}>
                保存
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {mediaPreview ? (
        <MediaPreviewDialog
          asset={mediaPreview}
          projects={projects.projects}
          creationActions={mediaCreationActions(mediaPreview)}
          onClose={() => setMediaPreview(null)}
          onChanged={patchMediaPreviewAsset}
          onDeleted={(asset) => { removeAssetLocally(asset); setMediaPreview(null) }}
          onContinue={(options) => { setMediaPreview(null); continueCreation(options) }}
        />
      ) : null}
    </main>
  )
}