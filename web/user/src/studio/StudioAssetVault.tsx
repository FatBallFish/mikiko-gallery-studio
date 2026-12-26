import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  Download,
  Eye,
  Film,
  Folder,
  FolderPlus,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react'
import type { CreativeCanvas, ImageTask, MediaAsset, MediaType } from '../../../shared/api-types'
import { userApi } from '../../../shared/user-api'
import { cn } from '../../../shared/classnames'
import { useApp } from '../components'
import { useProjects } from '../ProjectContext'
import { userHashForRoute } from '../routeState'
import { MEDIA_ASSETS_CHANGED_EVENT, QUEUE_MEDIA_UPLOAD_EVENT } from '../features/media/UploadTray'
import { PrismSelect } from '../ui/radix-primitives'
import { SpotlightCard } from '../ui/reactbits'
import { ExpandableIconActionGroup } from './ExpandableIconActionGroup'
import { StudioArtworkInspector, type StudioInspectorRecord } from './StudioArtworkInspector'
import { StudioAssetThumb } from './StudioAssetPickerModal'

function formatFileSize(bytes?: number) {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '--'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function formatAssetDate(iso?: string) {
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

function visibilityLabelFor(status?: string) {
  if (status === 'approved' || status === 'public') return '已公开'
  if (status === 'pending' || status === 'pending_review' || status === 'reviewing') return '审核中'
  if (status === 'rejected') return '已驳回'
  return '私有保存'
}

/**
 * StudioAssetVault
 *
 * Brand-new clean-slate Historical Artwork & Media Asset Library (#4 历史图片组件).
 * - Persistent Left Group Directory Sidebar (server + local custom groups, capacity gauge, inline group creator).
 * - Responsive SpotlightCard artwork grid with generous spacing, zero `0 秒` static image bug,
 *   and constant-sum `ExpandableIconActionGroup` hover actions.
 * - Opens single-layer `StudioArtworkInspector` directly on click (zero nested double drawers!).
 */
export function StudioAssetVault() {
  const app = useApp()
  const projects = useProjects()
  const token = app.session?.token
  const projectId = projects.selectedProjectID

  const [assets, setAssets] = useState<MediaAsset[]>([])
  const [allProjectAssets, setAllProjectAssets] = useState<MediaAsset[]>([])
  const [serverGroups, setServerGroups] = useState<string[]>([])
  const [localGroups, setLocalGroups] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const [activeGroup, setActiveGroup] = useState<string>('__all__')
  const [mediaFilter, setMediaFilter] = useState<'all' | MediaType>('all')
  const [sortOrder, setSortOrder] = useState('created_at:desc')
  const [searchQuery, setSearchQuery] = useState('')

  const [creatingGroup, setCreatingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [inspectorAsset, setInspectorAsset] = useState<MediaAsset | null>(null)
  const [inspectorRecord, setInspectorRecord] = useState<StudioInspectorRecord | null>(null)
  const [auditioningAssetId, setAuditioningAssetId] = useState<string | null>(null)
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const localGroupKey = projectId ? `mgs:studio-v2-groups:${projectId}` : ''

  useEffect(() => {
    if (!localGroupKey) return
    try {
      const raw = JSON.parse(window.localStorage.getItem(localGroupKey) || '[]')
      if (Array.isArray(raw)) {
        setLocalGroups(raw.filter((g): g is string => typeof g === 'string' && Boolean(g.trim())))
      }
    } catch {
      setLocalGroups([])
    }
  }, [localGroupKey])

  const persistLocalGroup = (name: string) => {
    const clean = name.trim()
    if (!clean || !localGroupKey) return
    setLocalGroups((prev) => {
      const next = Array.from(new Set([...prev, clean])).sort((a, b) => a.localeCompare(b, 'zh-CN'))
      try {
        window.localStorage.setItem(localGroupKey, JSON.stringify(next))
      } catch {
        // ignore quota
      }
      return next
    })
  }

  const loadVault = useCallback(async () => {
    if (!projectId) return
    setLoading(true)
    try {
      const [sortBy, sortDir] = sortOrder.split(':') as [
        'created_at' | 'file_size_bytes' | 'duration_ms',
        'asc' | 'desc',
      ]
      const [filteredPage, overviewPage, fetchedGroups] = await Promise.allSettled([
        userApi.listMediaAssets({
          project_id: projectId,
          media_type: mediaFilter === 'all' ? undefined : mediaFilter,
          group_name:
            activeGroup !== '__all__' && activeGroup !== '__public__' && activeGroup !== '__ungrouped__'
              ? activeGroup
              : undefined,
          visibility_status: activeGroup === '__public__' ? 'public' : 'all',
          keyword: searchQuery.trim() || undefined,
          sort_by: sortBy || 'created_at',
          sort_order: sortDir || 'desc',
          limit: 120,
        }),
        userApi.listMediaAssets({
          project_id: projectId,
          limit: 200,
          sort_by: 'created_at',
          sort_order: 'desc',
        }),
        userApi.listMediaGroups(projectId),
      ])

      if (filteredPage.status === 'fulfilled') {
        let list = filteredPage.value.items.filter((a) => a.project_id === projectId)
        if (activeGroup === '__ungrouped__') {
          list = list.filter((a) => !a.group_name?.trim())
        }
        setAssets(list)
      }
      if (overviewPage.status === 'fulfilled') {
        setAllProjectAssets(overviewPage.value.items.filter((a) => a.project_id === projectId))
      }
      if (fetchedGroups.status === 'fulfilled') {
        setServerGroups(fetchedGroups.value.filter(Boolean))
      }
    } finally {
      setLoading(false)
    }
  }, [activeGroup, mediaFilter, projectId, searchQuery, sortOrder])

  useEffect(() => {
    void loadVault()
  }, [loadVault, refreshTick])

  useEffect(() => {
    const onChanged = () => setRefreshTick((v) => v + 1)
    window.addEventListener(MEDIA_ASSETS_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(MEDIA_ASSETS_CHANGED_EVENT, onChanged)
  }, [])

  const allGroups = useMemo(() => {
    return Array.from(
      new Set([
        ...serverGroups,
        ...localGroups,
        ...allProjectAssets.map((a) => a.group_name).filter((g): g is string => Boolean(g?.trim())),
      ]),
    ).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [allProjectAssets, localGroups, serverGroups])

  const stats = useMemo(() => {
    const src = allProjectAssets.length >= assets.length ? allProjectAssets : assets
    const totalBytes = src.reduce((acc, a) => acc + (a.file_size_bytes || 0), 0)
    const imgCount = src.filter((a) => a.media_type === 'image').length
    const vidCount = src.filter((a) => a.media_type === 'video').length
    const audCount = src.filter((a) => a.media_type === 'audio').length
    const pubCount = src.filter(
      (a) => a.visibility_status === 'approved' || a.visibility_status === 'public',
    ).length
    const ungroupedCount = src.filter((a) => !a.group_name?.trim()).length
    const byGroup: Record<string, number> = {}
    for (const a of src) {
      if (a.group_name?.trim()) {
        byGroup[a.group_name] = (byGroup[a.group_name] ?? 0) + 1
      }
    }
    return {
      total: src.length,
      totalBytes,
      imgCount,
      vidCount,
      audCount,
      pubCount,
      ungroupedCount,
      byGroup,
    }
  }, [allProjectAssets, assets])

  const handleUploadFiles = (files: FileList | null) => {
    if (!files || !files.length || !projectId) return
    window.dispatchEvent(
      new CustomEvent(QUEUE_MEDIA_UPLOAD_EVENT, {
        detail: { files: Array.from(files), projectID: projectId },
      }),
    )
    app.notify('info', `已加入上传队列（${files.length} 个文件）`)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const toggleInlineAudioAudition = async (e: React.MouseEvent, asset: MediaAsset) => {
    e.stopPropagation()
    const currentAudio = auditionAudioRef.current
    if (auditioningAssetId === asset.id && currentAudio) {
      currentAudio.pause()
      setAuditioningAssetId(null)
      return
    }
    if (currentAudio) {
      currentAudio.pause()
    }
    try {
      let srcUrl = ''
      try {
        const contentAcc = await userApi.getMediaAssetAccess(asset.id, 'content')
        srcUrl = userApi.mediaAssetUrl(contentAcc.url, token)
      } catch {
        const prevAcc = await userApi.getMediaAssetAccess(asset.id, 'preview')
        srcUrl = userApi.mediaAssetUrl(prevAcc.url, token)
      }
      if (!srcUrl) return
      const el = new Audio(srcUrl)
      el.onended = () => setAuditioningAssetId(null)
      el.onpause = () => {
        if (auditionAudioRef.current === el && el.ended) setAuditioningAssetId(null)
      }
      auditionAudioRef.current = el
      setAuditioningAssetId(asset.id)
      await el.play()
    } catch {
      setAuditioningAssetId(null)
      app.notify('warn', '音频流暂未就绪，请点击卡片进入详情试听')
    }
  }

  useEffect(() => {
    return () => {
      auditionAudioRef.current?.pause()
      auditionAudioRef.current = null
    }
  }, [])

  const openAssetInspector = async (asset: MediaAsset) => {
    auditionAudioRef.current?.pause()
    setAuditioningAssetId(null)
    setInspectorAsset(asset)
    let previewUrl = ''
    let posterUrl = ''
    let sourceTask: ImageTask | null = null

    const [prevRes, contentRes, postRes, taskRes] = await Promise.allSettled([
      userApi.getMediaAssetAccess(asset.id, 'preview'),
      asset.media_type === 'audio'
        ? userApi.getMediaAssetAccess(asset.id, 'content')
        : Promise.reject(new Error('skip-content')),
      asset.media_type === 'video'
        ? userApi.getMediaAssetAccess(asset.id, 'poster')
        : Promise.reject(new Error('not-video')),
      asset.source_task_kind === 'image' && asset.source_task_id
        ? userApi.getTask(asset.source_task_id)
        : Promise.resolve(null),
    ])

    if (contentRes.status === 'fulfilled') {
      previewUrl = userApi.mediaAssetUrl(contentRes.value.url, token)
    } else if (prevRes.status === 'fulfilled') {
      previewUrl = userApi.mediaAssetUrl(prevRes.value.url, token)
    } else if (asset.media_type === 'image') {
      previewUrl = userApi.mediaAssetContentUrl(asset.id, 'preview', token)
    }
    const downloadUrl = userApi.mediaAssetContentUrl(asset.id, 'download', token)
    if (postRes.status === 'fulfilled') {
      posterUrl = userApi.mediaAssetUrl(postRes.value.url, token)
    }
    if (taskRes.status === 'fulfilled' && taskRes.value) {
      sourceTask = taskRes.value
    }

    const isPublished =
      asset.visibility_status === 'approved' || asset.visibility_status === 'public'
    const normalizedKind: 'image' | 'video' | 'audio' =
      asset.media_type === 'video'
        ? 'video'
        : asset.media_type === 'audio'
          ? 'audio'
          : 'image'

    setInspectorRecord({
      id: asset.id,
      assetId: asset.id,
      taskId: asset.source_task_id,
      context: 'owned',
      mediaType: normalizedKind,
      title: asset.name || '未命名素材',
      statusLabel: '已归档',
      statusTone: 'success',
      prompt: sourceTask?.prompt || '',
      modelName:
        sourceTask?.route_model_name ||
        sourceTask?.route_model_code ||
        (asset.source_type === 'upload' ? '本地上传素材' : '平台生成资产'),
      taskModeLabel:
        asset.source_type === 'upload'
          ? '用户上传'
          : normalizedKind === 'video'
            ? '视频合成'
            : normalizedKind === 'audio'
              ? '音频素材'
              : '光学图像生成',
      aspectRatio:
        normalizedKind === 'audio'
          ? '立体声 / 单声道'
          : sourceTask?.aspect_ratio ||
            (asset.width && asset.height ? `${asset.width}×${asset.height}` : '自适应'),
      resolutionLabel:
        normalizedKind === 'audio'
          ? (asset.audio_codec || asset.container || '原声规格').toUpperCase()
          : asset.width && asset.height
            ? `${asset.width} × ${asset.height}`
            : '原片规格',
      costPoints: sourceTask?.actual_points || sourceTask?.estimate_points,
      createdAtLabel: formatAssetDate(asset.created_at),
      projectName: projects.selectedProject?.name || '默认项目',
      groupName: asset.group_name || '',
      visibilityLabel: visibilityLabelFor(asset.visibility_status),
      isPublished,
      outputs: [
        {
          id: asset.id,
          mediaType: normalizedKind,
          previewUrl,
          downloadUrl,
          posterUrl,
          width: asset.width,
          height: asset.height,
          durationSec:
            (normalizedKind === 'video' || normalizedKind === 'audio') && asset.duration_ms
              ? Number((asset.duration_ms / 1000).toFixed(1))
              : undefined,
          fileSizeLabel: formatFileSize(asset.file_size_bytes),
          formatLabel: (asset.container || asset.mime_type?.split('/')[1] || '').toUpperCase(),
        },
      ],
    })
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleBatchMoveGroup = async (targetGroup: string) => {
    const chosen = assets.filter((a) => selectedIds.has(a.id))
    if (!chosen.length) return
    setBusy(true)
    try {
      await userApi.batchMediaAssets(
        'group',
        chosen.map((a) => ({ id: a.id, version: a.version })),
        { group_name: targetGroup === '__clear__' ? '' : targetGroup },
      )
      if (targetGroup && targetGroup !== '__clear__') persistLocalGroup(targetGroup)
      setSelectedIds(new Set())
      setRefreshTick((v) => v + 1)
      app.notify('success', `已将 ${chosen.length} 项素材归入分组`)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '批量移动分组失败')
    } finally {
      setBusy(false)
    }
  }

  const handleBatchDelete = async () => {
    const chosen = assets.filter((a) => selectedIds.has(a.id))
    if (!chosen.length) return
    setBusy(true)
    try {
      await userApi.batchMediaAssets(
        'delete',
        chosen.map((a) => ({ id: a.id, version: a.version })),
      )
      setSelectedIds(new Set())
      setRefreshTick((v) => v + 1)
      app.notify('success', `已删除 ${chosen.length} 项素材`)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '批量删除失败')
    } finally {
      setBusy(false)
    }
  }

  const handleBatchExportZip = async () => {
    const chosen = assets.filter((a) => selectedIds.has(a.id))
    if (!chosen.length || !projectId) return
    setBusy(true)
    try {
      const created = await userApi.createMediaExport(
        projectId,
        chosen.map((a) => ({ id: a.id, version: a.version })),
      )
      let status = created
      for (
        let i = 0;
        i < 25 && status.job.state !== 'succeeded' && status.job.state !== 'failed';
        i++
      ) {
        await new Promise((r) => setTimeout(r, 900))
        status = await userApi.getMediaExportJob(created.job.id)
      }
      if (status.job.state !== 'succeeded') throw new Error('打包导出超时，请稍后重试')
      const blob = await userApi.downloadMediaExport(created.job.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `mikiko-assets-${Date.now()}.zip`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      app.notify('success', '素材压缩包已开始下载')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '打包导出失败')
    } finally {
      setBusy(false)
    }
  }

  const deleteSingleAsset = async (asset: MediaAsset) => {
    try {
      await userApi.deleteMediaAsset({ id: asset.id, version: asset.version })
      setAssets((prev) => prev.filter((a) => a.id !== asset.id))
      setInspectorRecord(null)
      setInspectorAsset(null)
      setRefreshTick((v) => v + 1)
      app.notify('success', '素材已删除')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '删除素材失败')
    }
  }

  const pushAssetToCanvas = async (
    assetId: string,
    name?: string,
    mediaKind: 'image' | 'video' | 'audio' = 'image',
  ) => {
    if (!projectId) return
    try {
      const canvases = await userApi.listCanvases({ project_id: projectId })
      let target: CreativeCanvas
      if (canvases.length > 0) target = canvases[0]
      else {
        target = await userApi.createCanvas({
          project_id: projectId,
          name: `创意画布 ${new Date().toLocaleDateString('zh-CN')}`,
          template: 'blank',
        })
      }
      const existingNodes = Array.isArray(target.document.nodes) ? target.document.nodes : []
      const nodeType =
        mediaKind === 'video'
          ? ('video_v2' as const)
          : mediaKind === 'audio'
            ? ('audio_v2' as const)
            : ('image_v2' as const)
      const nodeSize =
        mediaKind === 'audio' ? { width: 360, height: 176 } : { width: 569, height: 320 }
      const newNode = {
        id: `node_${crypto.randomUUID().slice(0, 8)}`,
        type: nodeType,
        asset_id: assetId,
        position: { x: 160 + existingNodes.length * 44, y: 150 + existingNodes.length * 30 },
        size: nodeSize,
        payload: { name: name || '资产素材', title: name || '资产素材' },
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

  return (
    <div
      data-studio-asset-vault
      className="grid min-h-[calc(100dvh-88px)] grid-cols-1 gap-5 pb-16 lg:grid-cols-[268px_minmax(0,1fr)]"
    >
      {/* =====================================================================
       * LEFT PERSISTENT GROUP DIRECTORY SIDEBAR
       * =================================================================== */}
      <aside className="flex flex-col justify-between rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-5 shadow-sm lg:max-h-[calc(100dvh-96px)] lg:sticky lg:top-4">
        <div className="space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-sm font-bold text-[var(--u-text)]">资产分组目录</h1>
              <p className="text-[11px] text-[var(--u-muted)]">独立持久分组 · 切换不丢失</p>
            </div>
            <button
              type="button"
              onClick={() => setCreatingGroup((v) => !v)}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2.5 text-xs font-semibold text-[var(--u-accent-text)] transition-transform active:scale-95"
            >
              <FolderPlus size={13} />
              <span>新建</span>
            </button>
          </div>

          <AnimatePresence>
            {creatingGroup ? (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={(e) => {
                  e.preventDefault()
                  const trimmed = newGroupName.trim()
                  if (!trimmed) return
                  persistLocalGroup(trimmed)
                  setActiveGroup(trimmed)
                  setNewGroupName('')
                  setCreatingGroup(false)
                }}
                className="overflow-hidden"
              >
                <div className="flex items-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="输入分组名称…"
                    className="min-w-0 flex-1 bg-transparent px-2 text-xs text-[var(--u-text)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-bold text-zinc-950"
                  >
                    创建
                  </button>
                </div>
              </motion.form>
            ) : null}
          </AnimatePresence>

          <nav aria-label="资产分组导航" className="space-y-1">
            {[
              { id: '__all__', label: '全部项目资产', count: stats.total, Icon: Layers },
              { id: '__public__', label: '已公开灵感作品', count: stats.pubCount, Icon: Globe },
              { id: '__ungrouped__', label: '未归类素材', count: stats.ungroupedCount, Icon: Folder },
            ].map(({ id, label, count, Icon }) => {
              const active = activeGroup === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveGroup(id)}
                  className={cn(
                    'flex h-10 w-full items-center justify-between rounded-xl border px-3 text-left text-xs transition-colors',
                    active
                      ? 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] font-bold text-[var(--u-accent-text)]'
                      : 'border-transparent text-[var(--u-text-2)] hover:bg-[var(--u-surface-hover)]',
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon size={14} className="shrink-0 opacity-80" />
                    <span className="truncate">{label}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">{count}</span>
                </button>
              )
            })}

            {allGroups.length > 0 ? (
              <div className="pt-2">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--u-faint)]">
                  自定义分组 ({allGroups.length})
                </div>
                <div className="space-y-1">
                  {allGroups.map((group) => {
                    const active = activeGroup === group
                    return (
                      <button
                        key={group}
                        type="button"
                        onClick={() => setActiveGroup(group)}
                        className={cn(
                          'flex h-9 w-full items-center justify-between rounded-xl border px-3 text-left text-xs transition-colors',
                          active
                            ? 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] font-bold text-[var(--u-accent-text)]'
                            : 'border-transparent text-[var(--u-text-2)] hover:bg-[var(--u-surface-hover)]',
                        )}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                          <span className="truncate">{group}</span>
                        </span>
                        <span className="font-mono text-[11px] tabular-nums opacity-75">
                          {stats.byGroup[group] ?? 0}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </nav>
        </div>

        {/* Storage & Composition Summary Card */}
        <div className="mt-5 space-y-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-[var(--u-muted)]">
              <HardDrive size={13} className="text-amber-400" />
              项目存储占用
            </span>
            <span className="font-mono font-bold tabular-nums text-[var(--u-text)]">
              {formatFileSize(stats.totalBytes)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[var(--u-faint)]">
            <span>图像 {stats.imgCount} 项</span>
            <span>视频 {stats.vidCount} 项</span>
            <span>音频 {stats.audCount} 项</span>
          </div>
        </div>
      </aside>

      {/* =====================================================================
       * RIGHT MAIN ASSET VAULT
       * =================================================================== */}
      <section className="flex min-w-0 flex-col gap-4 rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-5 shadow-sm sm:p-6">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--u-border)] pb-4">
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--u-faint)]"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索作品名称、关键词或分组…"
              className="h-9 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] pr-3 pl-9 text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-0.5">
              {(
                [
                  { id: 'all' as const, label: '全部类型' },
                  { id: 'image' as const, label: '图像' },
                  { id: 'video' as const, label: '视频' },
                  { id: 'audio' as const, label: '音频' },
                ]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMediaFilter(t.id)}
                  className={cn(
                    'h-8 rounded-lg px-3 text-xs font-semibold transition-colors',
                    mediaFilter === t.id
                      ? 'bg-amber-400 text-zinc-950'
                      : 'text-[var(--u-muted)] hover:text-[var(--u-text)]',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="w-36">
              <PrismSelect
                ariaLabel="资产排序方式"
                value={sortOrder}
                options={[
                  { value: 'created_at:desc', label: '最新创建优先' },
                  { value: 'created_at:asc', label: '最早创建优先' },
                  { value: 'file_size_bytes:desc', label: '文件体积最大' },
                  { value: 'duration_ms:desc', label: '视频时长最长' },
                ]}
                onValueChange={setSortOrder}
              />
            </div>

            <button
              type="button"
              aria-label="刷新资产库"
              onClick={() => setRefreshTick((v) => v + 1)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] text-[var(--u-muted)] hover:text-[var(--u-text)]"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,audio/*"
              multiple
              hidden
              onChange={(e) => handleUploadFiles(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-bold text-zinc-950 shadow-sm hover:bg-amber-300"
            >
              <Upload size={13} />
              <span>上传素材</span>
            </button>
          </div>
        </div>

        {/* Asset Cards Grid */}
        {loading && assets.length === 0 ? (
          <div className="flex h-72 items-center justify-center gap-2 text-xs text-[var(--u-muted)]">
            <Loader2 size={18} className="animate-spin text-amber-400" />
            <span>正在加载项目资产库…</span>
          </div>
        ) : assets.length === 0 ? (
          <div className="flex h-80 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--u-border-strong)] p-8 text-center">
            <Sparkles size={28} className="text-[var(--u-faint)]" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[var(--u-text)]">当前分组或筛选下暂无素材</h3>
              <p className="text-xs text-[var(--u-muted)]">
                你可以直接上传本地图片/视频，或前往创作台生成全新作品。
              </p>
            </div>
            <div className="flex items-center gap-2">
              {activeGroup !== '__all__' || mediaFilter !== 'all' || searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup('__all__')
                    setMediaFilter('all')
                    setSearchQuery('')
                  }}
                  className="h-9 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 text-xs font-semibold text-[var(--u-text)]"
                >
                  重置筛选
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => app.navigate('genpic')}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950"
              >
                <Plus size={13} />
                <span>前往创作台</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {assets.map((asset) => {
              const checked = selectedIds.has(asset.id)
              const isVid = asset.media_type === 'video'
              const isAud = asset.media_type === 'audio'
              const isAuditioning = auditioningAssetId === asset.id
              const durationSec =
                (isVid || isAud) && asset.duration_ms ? (asset.duration_ms / 1000).toFixed(1) : null

              return (
                <SpotlightCard
                  key={asset.id}
                  onClick={() => void openAssetInspector(asset)}
                  spotlightColor={isVid ? 'var(--u-spotlight-cyan)' : 'var(--u-spotlight)'}
                >
                  <article data-studio-asset-card className="flex h-full flex-col justify-between">
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--u-surface-2)]">
                      <StudioAssetThumb
                        asset={asset}
                        token={token}
                        className="transition-transform duration-500 group-hover:scale-105"
                      />

                      {isAud ? (
                        <button
                          type="button"
                          data-vault-audio-play={asset.id}
                          onClick={(e) => void toggleInlineAudioAudition(e, asset)}
                          className="absolute bottom-3 left-3 z-20 inline-flex h-8 items-center gap-1.5 rounded-full bg-rose-400 px-3 text-xs font-bold text-zinc-950 shadow-lg transition hover:scale-105 hover:bg-rose-300"
                          title={isAuditioning ? '暂停试听' : '直接试听音频'}
                        >
                          {isAuditioning ? (
                            <Pause size={12} fill="currentColor" />
                          ) : (
                            <Play size={12} fill="currentColor" />
                          )}
                          <span>{isAuditioning ? '暂停' : '试听'}</span>
                        </button>
                      ) : null}

                      {/* Tactile Selection Checkbox */}
                      <button
                        type="button"
                        aria-label={checked ? `取消勾选 ${asset.name}` : `勾选 ${asset.name}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleSelect(asset.id)
                        }}
                        className={cn(
                          'absolute top-3 left-3 flex h-6 w-6 items-center justify-center rounded-lg border transition-all',
                          checked
                            ? 'border-amber-300 bg-amber-400 text-zinc-950 shadow'
                            : 'border-white/30 bg-black/55 text-transparent opacity-80 hover:border-white group-hover:opacity-100',
                        )}
                      >
                        <Check size={13} strokeWidth={2.5} />
                      </button>

                      {/* Group & Visibility Badges */}
                      <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5">
                        {asset.visibility_status === 'approved' ||
                        asset.visibility_status === 'public' ? (
                          <span className="rounded-full bg-emerald-950/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-md">
                            已公开
                          </span>
                        ) : null}
                        <span className="rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-md">
                          {asset.group_name || '未归类'}
                        </span>
                      </div>

                      {durationSec ? (
                        <span
                          className={cn(
                            'pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold text-zinc-950',
                            isAud ? 'bg-rose-400/90' : 'bg-cyan-400/90',
                          )}
                        >
                          {isAud ? <Music2 size={10} /> : <Film size={10} />}
                          {durationSec}s
                        </span>
                      ) : null}
                    </div>

                    {/* Spacious Footer (`p-4`) + Constant-Sum ExpandableIconActionGroup */}
                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div>
                        <h3 className="truncate text-xs font-bold text-[var(--u-text)]">
                          {asset.name}
                        </h3>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--u-muted)]">
                          <span className="font-mono">
                            {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ''}
                            {formatFileSize(asset.file_size_bytes)}
                          </span>
                          <span>{formatAssetDate(asset.created_at)}</span>
                        </div>
                      </div>

                      <div className="flex w-full items-center justify-end border-t border-[var(--u-border)] pt-3">
                        <ExpandableIconActionGroup
                          className="shrink-0"
                          items={[
                            {
                              key: 'detail',
                              label: '查看详情',
                              icon: <Eye size={14} />,
                              onClick: () => void openAssetInspector(asset),
                            },
                            ...(!isVid && !isAud
                              ? [
                                  {
                                    key: 'ref-img',
                                    label: '生图参考',
                                    icon: <Wand2 size={14} />,
                                    tone: 'accent' as const,
                                    onClick: () => {
                                      window.location.hash = userHashForRoute('genpic', {
                                        media: 'image',
                                        assetId: asset.id,
                                      })
                                    },
                                  },
                                  {
                                    key: 'first-vid',
                                    label: '首帧视频',
                                    icon: <Film size={14} />,
                                    tone: 'cyan' as const,
                                    onClick: () => {
                                      window.location.hash = userHashForRoute('genpic', {
                                        media: 'video',
                                        assetId: asset.id,
                                      })
                                    },
                                  },
                                ]
                              : []),
                            {
                              key: 'delete',
                              label: '删除素材',
                              icon: <Trash2 size={14} />,
                              tone: 'danger',
                              onClick: () => void deleteSingleAsset(asset),
                            },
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
      </section>

      {/* =====================================================================
       * FLOATING GLASS BATCH ACTION BAR
       * =================================================================== */}
      <AnimatePresence>
        {selectedIds.size > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className="fixed inset-x-0 bottom-5 z-50 mx-auto flex w-max max-w-[calc(100vw-24px)] flex-wrap items-center gap-2.5 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] px-4 py-2.5 shadow-2xl backdrop-blur-2xl"
          >
            <span className="text-xs font-bold text-[var(--u-accent-text)]">
              已选 {selectedIds.size} 项
            </span>
            <button
              type="button"
              onClick={() => {
                if (selectedIds.size === assets.length) setSelectedIds(new Set())
                else setSelectedIds(new Set(assets.map((a) => a.id)))
              }}
              className="rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 py-1 text-xs text-[var(--u-text)]"
            >
              {selectedIds.size === assets.length ? '取消全选' : '全选当页'}
            </button>

            {allGroups.length > 0 ? (
              <div className="w-36">
                <PrismSelect
                  ariaLabel="批量移动至分组"
                  value=""
                  placeholder="移入分组…"
                  options={[
                    ...allGroups.map((g) => ({ value: g, label: `归入：${g}` })),
                    { value: '__clear__', label: '移出分组' },
                  ]}
                  onValueChange={(g) => void handleBatchMoveGroup(g)}
                />
              </div>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBatchExportZip()}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 text-xs font-semibold text-[var(--u-text)] hover:border-amber-400"
            >
              <Download size={13} />
              <span>打包下载</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBatchDelete()}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/12 px-3 text-xs font-semibold text-rose-400 hover:bg-rose-500/20"
            >
              <Trash2 size={13} />
              <span>批量删除</span>
            </button>

            <button
              type="button"
              aria-label="清空选择"
              onClick={() => setSelectedIds(new Set())}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--u-muted)] hover:text-[var(--u-text)]"
            >
              <X size={14} />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* =====================================================================
       * SINGLE-LAYER UNIFIED ARTWORK INSPECTOR
       * =================================================================== */}
      <StudioArtworkInspector
        record={inspectorRecord}
        availableGroups={allGroups}
        onClose={() => {
          setInspectorRecord(null)
          setInspectorAsset(null)
        }}
        onRenameTitle={async (_rec, nextTitle) => {
          if (!inspectorAsset) return
          try {
            const updated = await userApi.updateMediaAsset(
              { id: inspectorAsset.id, version: inspectorAsset.version },
              { name: nextTitle },
            )
            setInspectorAsset(updated)
            setInspectorRecord((prev) => (prev ? { ...prev, title: updated.name } : null))
            setRefreshTick((v) => v + 1)
            app.notify('success', '名称已保存')
          } catch (err) {
            app.notify('error', err instanceof Error ? err.message : '重命名失败')
          }
        }}
        onChangeGroup={async (_rec, nextGroup) => {
          if (!inspectorAsset) return
          try {
            const updated = await userApi.updateMediaAsset(
              { id: inspectorAsset.id, version: inspectorAsset.version },
              { group_name: nextGroup },
            )
            if (nextGroup) persistLocalGroup(nextGroup)
            setInspectorAsset(updated)
            setInspectorRecord((prev) => (prev ? { ...prev, groupName: updated.group_name } : null))
            setRefreshTick((v) => v + 1)
            app.notify('success', nextGroup ? `已移入「${nextGroup}」` : '已移出分组')
          } catch (err) {
            app.notify('error', err instanceof Error ? err.message : '修改分组失败')
          }
        }}
        onTogglePublish={
          inspectorAsset?.media_type === 'image'
            ? async (rec) => {
                if (!inspectorAsset || inspectorAsset.media_type !== 'image') return
                try {
                  if (rec.isPublished) {
                    await userApi.cancelImagePublish(inspectorAsset.id)
                    app.notify('success', '已撤回公开展示')
                  } else {
                    await userApi.publishImage(inspectorAsset.id)
                    app.notify('success', '已提交至灵感广场')
                  }
                  setRefreshTick((v) => v + 1)
                  setInspectorRecord(null)
                } catch (err) {
                  app.notify('error', err instanceof Error ? err.message : '公开状态更新失败')
                }
              }
            : undefined
        }
        onUseAsImageReference={(rec) => {
          window.location.hash = userHashForRoute('genpic', {
            media: 'image',
            assetId: rec.assetId || rec.id,
          })
        }}
        onSendToVideoFirstFrame={(rec) => {
          window.location.hash = userHashForRoute('genpic', {
            media: 'video',
            assetId: rec.assetId || rec.id,
          })
        }}
        onSendToCanvas={(rec) => {
          void pushAssetToCanvas(rec.assetId || rec.id, rec.title, rec.mediaType)
        }}
        onDelete={() => {
          if (inspectorAsset) void deleteSingleAsset(inspectorAsset)
        }}
      />
    </div>
  )
}
