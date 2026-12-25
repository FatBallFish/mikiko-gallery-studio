import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Coins,
  Film,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react'
import type { ImageResult, ImageTask, MediaAccessProjection, VideoTask } from '../../../shared/api-types'
import { publicMediaApi } from '../../../shared/public-media-api'
import { openApi } from '../../../shared/open-api'
import { userApi } from '../../../shared/user-api'
import { PublicVideoCard } from '../features/media/PublicVideoGallery'
import { Button, EmptyState, ErrorState, GalleryImageFrame, useApp } from '../components'
import { StudioArtworkInspector } from '../studio/StudioArtworkInspector'
import { SpotlightCard } from '../ui/reactbits'
import { useProjects } from '../ProjectContext'
import { useApiResource } from '../useApiResource'
import { mediaAccess } from '../mediaAccess'
import { userHashForRoute } from '../routeState'
import { galleryImageAspect } from './galleryExperience'
import {
  homeAccountReadinessView,
  homeContinuationView,
  homeGalleryCardView,
  homeModelReadinessView,
  homePublicDetailImage,
  homeRecentResult,
  homeRecentTaskView,
  newestHomeTask,
} from './homeGalleryModel'

const homeClasses = {
  gallery: 'u-grid u-grid--gallery',
}

const recentActionLabels = {
  create: '前往创作台',
  continue: '查看实时进度',
  retry: '在创作台重试',
  inspect: '查看生成结果',
} as const

type UnifiedRecentCreation =
  | { kind: 'image'; id: string; createdAt: string; imageTask: ImageTask }
  | { kind: 'video'; id: string; createdAt: string; videoTask: VideoTask }

function isFailedTaskStatus(status?: string) {
  return status === 'failed' || status === 'rejected' || status === 'cancelled'
}

function isRunningTaskStatus(status?: string) {
  return status === 'queued' || status === 'running' || status === 'pending' || status === 'submitting' || status === 'provider_queued' || status === 'provider_running' || status === 'saving'
}

function friendlyFailureSummary(raw?: string) {
  const text = (raw || '').trim()
  if (!text) return '任务未完成，预留积分已自动退回'
  if (text.includes('人工对账') || text.includes('UNCERTAIN') || text.includes('deadline')) {
    return '上游算力响应超时，可切换模型或重新发起'
  }
  if (text.includes('status=404') || text.includes('not_found')) {
    return '上游模型路由暂不可达，已恢复重连'
  }
  return text.length > 42 ? `${text.slice(0, 42)}…` : text
}

function formatShortRelativeTime(iso?: string) {
  if (!iso) return ''
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed) / 1000))
  if (diffSec < 60) return '刚刚'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`
  return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(parsed))
}

export function HomePage() {
  const app = useApp()
  const projects = useProjects()
  const balance = useApiResource(() => userApi.getBalance(), [])
  const capabilities = useApiResource(() => userApi.getCapabilities(), [])
  const tasks = useApiResource(() => userApi.listTasks(), [])
  const videoTasks = useApiResource(
    () =>
      app.featureFlags.video_creation && projects.selectedProjectID
        ? userApi.listVideoTasks({ project_id: projects.selectedProjectID, limit: 12 }).then((res) => res.items)
        : Promise.resolve([]),
    [app.featureFlags.video_creation, projects.selectedProjectID],
  )
  const publicGallery = useApiResource(() => publicMediaApi.list(1, 6, { sort: 'hot', accessToken: null }), [])
  const [selectedImage, setSelectedImage] = useState<ImageResult | null>(null)
  const [publicImageAccess, setPublicImageAccess] = useState<Record<string, MediaAccessProjection>>({})
  const [privateThumbAccess, setPrivateThumbAccess] = useState<Record<string, MediaAccessProjection>>({})
  const publicDetailRequestRef = useRef(0)

  const latestTask = useMemo(() => newestHomeTask(tasks.data ?? []), [tasks.data])
  const continuation = useMemo(() => homeContinuationView(tasks.data ?? []), [tasks.data])
  const [recentTask, setRecentTask] = useState<typeof latestTask | null>(null)
  const [recentError, setRecentError] = useState('')
  const [recentReload, setRecentReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0
    setRecentTask(null)
    setRecentError('')
    async function load() {
      if (!latestTask) return
      try {
        const detail = await userApi.getTask(latestTask.id)
        if (cancelled) return
        setRecentTask(detail)
        setRecentError('')
        if ((detail.status === 'running' || detail.status === 'queued') && ++attempts < 60) {
          timer = setTimeout(() => void load(), 4000)
        }
      } catch (error) {
        if (!cancelled) setRecentError(error instanceof Error ? error.message : '最近任务读取失败')
      }
    }
    void load()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [latestTask?.id, latestTask?.status, recentReload])

  const resolvedTask = recentTask?.id === latestTask?.id ? recentTask : latestTask
  const recentResult = homeRecentResult(resolvedTask)
  const recent = homeRecentTaskView(resolvedTask, tasks.loading)
  const account = homeAccountReadinessView(balance.data)
  const models = homeModelReadinessView(capabilities.data, capabilities.loading)
  const curated = useMemo(() => publicGallery.data?.items ?? [], [publicGallery.data?.items])

  const unifiedRecentList = useMemo<UnifiedRecentCreation[]>(() => {
    const imgItems: UnifiedRecentCreation[] = (tasks.data ?? []).map((item) => ({
      kind: 'image',
      id: item.id,
      createdAt: item.created_at || '',
      imageTask: item.id === resolvedTask?.id && resolvedTask ? resolvedTask : item,
    }))
    const vidItems: UnifiedRecentCreation[] = (videoTasks.data ?? []).map((item) => ({
      kind: 'video',
      id: item.id,
      createdAt: item.created_at || '',
      videoTask: item,
    }))
    return [...imgItems, ...vidItems]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 4)
  }, [resolvedTask, tasks.data, videoTasks.data])

  async function refreshPrivateImage(imageId: string) {
    const projection = await mediaAccess.preview({ kind: 'image', scope: 'private', id: imageId })
    setPrivateThumbAccess((prev) => ({ ...prev, [imageId]: projection }))
    return userApi.imageAssetUrl(projection.url, app.session?.token)
  }

  async function openImage(image: ImageResult) {
    const access = publicImageAccess[image.id]
    const resolvedImage = access
      ? { ...image, url: access.url, download_url: access.url, preview_expires_at: access.expires_at }
      : image
    const source = resolvedImage.url || resolvedImage.download_url
    if (!source) return
    const request = publicDetailRequestRef.current + 1
    publicDetailRequestRef.current = request
    const summary = homePublicDetailImage(resolvedImage)
    setSelectedImage({ ...summary, prompt: undefined })
    try {
      const detail = await openApi.getPublicGalleryImage(image.id, { accessToken: app.session?.token })
      if (publicDetailRequestRef.current !== request) return
      if (!detail.prompt?.trim()) throw new Error('完整 Prompt 暂时无法读取，请稍后再试。')
      setSelectedImage({
        ...summary,
        ...detail,
        url: access?.url || detail.url || summary.url,
        download_url: access?.url || detail.download_url || summary.download_url,
        preview_expires_at: access?.expires_at || detail.preview_expires_at || summary.preview_expires_at,
        prompt: detail.prompt,
      })
    } catch (error) {
      if (publicDetailRequestRef.current !== request) return
      app.notify('error', error instanceof Error ? error.message : '完整 Prompt 读取失败')
    }
  }

  async function refreshPublicImage(imageId: string) {
    const projection = await mediaAccess.preview({ kind: 'image', scope: 'public', id: imageId })
    setPublicImageAccess((current) => ({ ...current, [imageId]: projection }))
    setSelectedImage((current) =>
      current?.id === imageId
        ? { ...current, url: projection.url, download_url: projection.url, preview_expires_at: projection.expires_at }
        : current,
    )
    return projection.url
  }

  async function downloadPublicImage(image: ImageResult) {
    try {
      const projection = await mediaAccess.download({ kind: 'image', scope: 'public', id: image.id })
      const link = document.createElement('a')
      link.href = projection.url
      link.download = `mikiko-${image.id}`
      link.rel = 'noopener noreferrer'
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch (error) {
      app.notify('error', error instanceof Error ? error.message : '下载地址刷新失败')
    }
  }

  const configuredGroupNames = useMemo(() => {
    const groups = capabilities.data?.route_model_groups ?? []
    if (groups.length) return groups.map((g) => g.name.replace(/系列$/, '')).slice(0, 4).join(' · ')
    return '多平台旗舰集群'
  }, [capabilities.data?.route_model_groups])

  const totalHistoryCount = (tasks.data?.length ?? 0) + (videoTasks.data?.length ?? 0)

  function openCreationMode(media: 'image' | 'video', taskId?: string) {
    window.location.hash = userHashForRoute('genpic', { media, taskId })
  }

  return (
    <main className="space-y-8 pb-8">
      {/* 1. Compact Studio Command Header + Telemetry Pills */}
      <section
        aria-labelledby="home-studio-hub-title"
        className="relative overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-6 shadow-sm sm:p-7"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-cyan-400/8 blur-3xl"
        />

        <div className="relative z-10 flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--u-accent-text)]">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                MIKIKO STUDIO WORKSPACE
              </span>
              {projects.selectedProject ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-0.5 text-[11px] text-[var(--u-muted)]">
                  项目：{projects.selectedProject.name}
                </span>
              ) : null}
            </div>
            <h1 id="home-studio-hub-title" className="text-2xl font-bold tracking-tight text-[var(--u-text)] sm:text-[26px]">
              欢迎回来，{app.profile?.display_name || '创作者'}
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-[var(--u-muted)] sm:text-[13px]">
              图片生成与视频生成现已融合为同一套多模态创作流。选择下方工作台直接开启创作，或随时从最近记录无缝接续。
            </p>
          </div>

          {/* Real-time Account & Engine Telemetry Strip */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3.5 py-2">
              <Sparkles size={15} className="text-amber-400" />
              <div>
                <div className="text-[10px] text-[var(--u-muted)]">算力模型通道</div>
                <div className="text-xs font-semibold text-[var(--u-text)]">{models.value}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => app.navigate('checkout')}
              className="flex items-center gap-2.5 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3.5 py-2 text-left transition-colors hover:border-[var(--u-accent-border)]"
            >
              <Coins size={15} className="text-amber-400" />
              <div>
                <div className="text-[10px] text-[var(--u-muted)]">可用积分 / 体验额度</div>
                <div className="font-mono text-xs font-semibold text-[var(--u-text)] tabular-nums">
                  {balance.loading ? '读取中…' : `${account.availableValue} · 体验 ${account.trialValue}`}
                </div>
              </div>
            </button>

            {continuation.taskId ? (
              <button
                type="button"
                onClick={() => app.navigate(continuation.route, { taskId: continuation.taskId })}
                className="inline-flex h-10 items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 text-xs font-semibold text-zinc-950 shadow-md shadow-amber-500/20 transition-transform hover:scale-[1.01] active:scale-[0.98]"
              >
                <span>{continuation.label}</span>
                <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => app.navigate('genpic')}
                className="inline-flex h-10 items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 text-xs font-semibold text-zinc-950 shadow-md shadow-amber-500/20 transition-transform hover:scale-[1.01] active:scale-[0.98]"
              >
                <span>新建创作</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>

        {/* 2. Three Purposeful Studio Launch Cards */}
        <div className="relative z-10 mt-6 grid grid-cols-1 gap-3.5 md:grid-cols-3">
          <SpotlightCard>
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => openCreationMode('image')}
              className="group flex h-full w-full flex-col justify-between gap-4 rounded-2xl p-5 text-left"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/12 text-amber-400">
                  <Wand2 size={19} />
                </span>
                <span className="rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--u-muted)]">
                  {configuredGroupNames}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--u-text)]">
                  <span>图片生成工作台</span>
                  <ArrowRight size={14} className="text-[var(--u-muted)] transition-transform group-hover:translate-x-1 group-hover:text-amber-400" />
                </div>
                <p className="text-xs leading-relaxed text-[var(--u-muted)]">
                  支持文生图、多参考图融合编辑、1K–4K 分辨率与全画幅比例调控。
                </p>
              </div>
            </motion.button>
          </SpotlightCard>

          <SpotlightCard spotlightColor="var(--u-spotlight-cyan)">
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => openCreationMode('video')}
              className="group flex h-full w-full flex-col justify-between gap-4 rounded-2xl p-5 text-left"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/12 text-cyan-400">
                  <Film size={19} />
                </span>
                <span className="rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--u-muted)]">
                  图视统一队列
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--u-text)]">
                  <span>视频生成工作台</span>
                  <ArrowRight size={14} className="text-[var(--u-muted)] transition-transform group-hover:translate-x-1 group-hover:text-cyan-400" />
                </div>
                <p className="text-xs leading-relaxed text-[var(--u-muted)]">
                  支持文生视频、首帧/首尾帧驱动与有声镜头合成，与图像共享输出流。
                </p>
              </div>
            </motion.button>
          </SpotlightCard>

          <SpotlightCard>
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => app.navigate('creative-canvas')}
              className="group flex h-full w-full flex-col justify-between gap-4 rounded-2xl p-5 text-left"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-400/12 text-emerald-400">
                  <Layers size={19} />
                </span>
                <span className="rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--u-muted)]">
                  节点流编排
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--u-text)]">
                  <span>无限创意画布</span>
                  <ArrowRight size={14} className="text-[var(--u-muted)] transition-transform group-hover:translate-x-1 group-hover:text-emerald-400" />
                </div>
                <p className="text-xs leading-relaxed text-[var(--u-muted)]">
                  在无界视口中自由排布参考素材、提示词变量与连续多轮生成分支。
                </p>
              </div>
            </motion.button>
          </SpotlightCard>
        </div>
      </section>

      {(capabilities.error || balance.error || tasks.error || recentError) ? (
        <ErrorState
          message={capabilities.error || balance.error || tasks.error || recentError || '首页状态读取失败'}
          onRetry={() =>
            void Promise.all([
              capabilities.reload(),
              balance.reload(),
              tasks.reload(),
              Promise.resolve(setRecentReload((value) => value + 1)),
            ])
          }
        />
      ) : null}

      {/* 3. Unified Recent Creations Filmstrip (Clean Succeeded, Running, & Dignified Failed Cards) */}
      <section aria-labelledby="home-recent-strip-title" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 id="home-recent-strip-title" className="text-base font-bold text-[var(--u-text)]">
              最近创作动态
            </h2>
            <span className="rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--u-muted)]">
              {tasks.loading ? '同步中…' : `共 ${totalHistoryCount} 条记录`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {recent.action !== 'none' && latestTask ? (
              <button
                type="button"
                onClick={() => app.navigate('genpic', { taskId: latestTask?.id })}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 text-xs font-medium text-[var(--u-text)] transition-colors hover:border-[var(--u-accent-border)]"
              >
                <span>{recentActionLabels[recent.action]}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => app.navigate('gallery')}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-border)] bg-transparent px-3 text-xs text-[var(--u-muted)] transition-colors hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
            >
              <FolderKanban size={13} />
              <span>历史资产库</span>
            </button>
          </div>
        </div>

        {unifiedRecentList.length > 0 ? (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {unifiedRecentList.map((entry) => {
              if (entry.kind === 'video') {
                const vTask = entry.videoTask
                const vFailed = isFailedTaskStatus(vTask.status)
                const vRunning = isRunningTaskStatus(vTask.status)
                const firstResultAssetId = vTask.items?.find((item) => item.result_asset_id)?.result_asset_id
                const vFailureText = vTask.items?.find((item) => item.error_message)?.error_message || vTask.progress_message
                return (
                  <div
                    key={`video:${vTask.id}`}
                    onClick={() => openCreationMode('video', vTask.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openCreationMode('video', vTask.id)
                      }
                    }}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--u-border)] bg-[var(--u-panel)] transition-all hover:-translate-y-0.5 hover:border-[var(--u-border-strong)] hover:shadow-md"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--u-surface-2)]">
                      {firstResultAssetId ? (
                        <HomeVideoPoster
                          assetId={firstResultAssetId}
                          token={app.session?.token}
                          alt={vTask.prompt_template || '视频创作'}
                        />
                      ) : vRunning ? (
                        <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                          <Loader2 size={20} className="animate-spin text-cyan-400" />
                          <span className="text-[11px] font-medium text-[var(--u-text-2)]">视频镜头合成中…</span>
                        </div>
                      ) : vFailed ? (
                        <div className="flex h-full flex-col justify-between bg-gradient-to-br from-rose-500/[0.06] via-transparent to-transparent p-3.5">
                          <div className="flex items-center justify-between pt-5">
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-400">
                              <AlertCircle size={11} />
                              未完成
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--u-accent-text)] opacity-85 group-hover:opacity-100">
                              <RotateCcw size={11} />
                              重新发起
                            </span>
                          </div>
                          <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--u-muted)]">
                            {friendlyFailureSummary(vFailureText)}
                          </p>
                        </div>
                      ) : (
                        <div className="flex h-full items-center justify-center text-[var(--u-muted)]">
                          <Film size={22} />
                        </div>
                      )}
                      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-medium text-cyan-300 backdrop-blur-md">
                        <Film size={10} />
                        视频
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-1.5 p-3.5">
                      <div className="line-clamp-1 text-xs font-semibold text-[var(--u-text)]">
                        {vTask.prompt_template || '未命名视频创作'}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[var(--u-muted)]">
                        <span className="truncate font-mono">{vTask.route_model_code || '视频模型'}</span>
                        <span className="shrink-0">{formatShortRelativeTime(vTask.created_at)}</span>
                      </div>
                    </div>
                  </div>
                )
              }

              const imgTask = entry.imageTask
              const usableImg = imgTask.id === resolvedTask?.id ? recentResult : homeRecentResult(imgTask)
              const imgAccess = usableImg ? privateThumbAccess[usableImg.id] : undefined
              const rawImgUrl = imgAccess?.url || usableImg?.url || usableImg?.download_url || ''
              const resolvedImgSrc = rawImgUrl ? userApi.imageAssetUrl(rawImgUrl, app.session?.token) : undefined
              const imgFailed = isFailedTaskStatus(imgTask.status) && !usableImg
              const imgRunning = isRunningTaskStatus(imgTask.status) && !usableImg

              return (
                <div
                  key={`image:${imgTask.id}`}
                  onClick={() => app.navigate('genpic', { taskId: imgTask.id })}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      app.navigate('genpic', { taskId: imgTask.id })
                    }
                  }}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--u-border)] bg-[var(--u-panel)] transition-all hover:-translate-y-0.5 hover:border-[var(--u-border-strong)] hover:shadow-md"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--u-surface-2)]">
                    {usableImg && resolvedImgSrc ? (
                      <GalleryImageFrame
                        src={resolvedImgSrc}
                        mediaExpiresAt={imgAccess?.expires_at ?? usableImg.preview_expires_at}
                        alt={imgTask.prompt || imgTask.title || '最近图像'}
                        aspectRatio="16 / 10"
                        onOpen={() => app.navigate('genpic', { taskId: imgTask.id })}
                        onMediaRefresh={() => refreshPrivateImage(usableImg.id)}
                        className="h-full w-full rounded-none border-0"
                      />
                    ) : imgRunning ? (
                      <div className="relative flex h-full flex-col items-center justify-center gap-2 overflow-hidden px-4 text-center">
                        <div
                          aria-hidden="true"
                          className="animate-raster-scan pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-transparent via-amber-400/15 to-transparent"
                        />
                        <Loader2 size={20} className="animate-spin text-amber-400" />
                        <span className="text-[11px] font-medium text-[var(--u-text-2)]">
                          {imgTask.progress_message || '正在渲染画面…'}
                        </span>
                      </div>
                    ) : imgFailed ? (
                      <div className="flex h-full flex-col justify-between bg-gradient-to-br from-rose-500/[0.06] via-amber-500/[0.03] to-transparent p-3.5">
                        <div className="flex items-center justify-between pt-5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-400">
                            <AlertCircle size={11} />
                            生成未完成
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--u-text-2)] transition-colors group-hover:border-[var(--u-accent-border)] group-hover:text-[var(--u-accent-text)]">
                            <RotateCcw size={10} />
                            点击重试
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--u-muted)]">
                          {friendlyFailureSummary(imgTask.error_message || imgTask.failure_reason)}
                        </p>
                      </div>
                    ) : (
                      <div className="flex h-full items-center justify-center text-[var(--u-muted)]">
                        <ImageIcon size={22} />
                      </div>
                    )}

                    <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/55 px-2 py-0.5 text-[10px] font-medium text-amber-200 backdrop-blur-md">
                        <ImageIcon size={10} />
                        图片
                      </span>
                      {usableImg ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-950/75 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 backdrop-blur-md">
                          <CheckCircle2 size={10} />
                          已完成
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-1.5 p-3.5">
                    <div className="line-clamp-1 text-xs font-semibold text-[var(--u-text)]">
                      {imgTask.prompt || imgTask.title || '未命名图像创作'}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--u-muted)]">
                      <span className="truncate font-mono">
                        {imgTask.route_model_name || imgTask.route_model_code || imgTask.abstract_model || '图像路由'}
                      </span>
                      <span className="shrink-0">{formatShortRelativeTime(imgTask.created_at)}</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : !tasks.loading ? (
          <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-surface-2)] px-6 py-5 sm:flex-row">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]">
                <Sparkles size={17} />
              </span>
              <div>
                <div className="text-xs font-semibold text-[var(--u-text)]">还没有创作记录</div>
                <div className="text-[11px] text-[var(--u-muted)]">发起第一张图像或视频任务后，实时进度与成片都会汇总在这里。</div>
              </div>
            </div>
            <Button onClick={() => app.navigate('genpic')}>前往工作台创作</Button>
          </div>
        ) : null}
      </section>

      {/* 4. Curated Public Inspiration Gallery */}
      <section aria-labelledby="home-inspiration-title" className="space-y-4 pt-2">
        <div className="u-section-head" style={{ marginBottom: 0 }}>
          <div style={{ display: 'grid', gap: 4 }}>
            <span className="u-eyebrow">Curated Inspiration</span>
            <h2 id="home-inspiration-title" className="u-h2">精选灵感广场</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="u-meta">浏览社区公开高分作品与复刻参数</span>
            <Button tone="ghost" onClick={() => app.navigate('public-gallery')}>浏览全部广场</Button>
          </div>
        </div>

        {publicGallery.loading && !curated.length ? <HomeGallerySkeleton /> : null}
        {publicGallery.error && !curated.length ? (
          <ErrorState message={publicGallery.error} onRetry={() => void publicGallery.reload()} />
        ) : null}
        {!publicGallery.loading && !publicGallery.error && !curated.length ? (
          <EmptyState icon={<ImageIcon size={26} strokeWidth={1.5} />} title="暂无精选作品" detail="公开广场还没有审核通过的作品。" />
        ) : null}
        {curated.length ? (
          <div className={homeClasses.gallery}>
            {curated.map((item) => {
              if (item.media_type === 'video') return <PublicVideoCard key={`video:${item.id}`} video={item.video} />
              const image = item.image
              const card = homeGalleryCardView(image)
              const access = publicImageAccess[image.id]
              const src = access?.url || image.url || image.download_url
              return (
                <SpotlightCard key={`image:${image.id}`}>
                  <article className="u-card group !border-0 !bg-transparent h-full">
                    <div className="u-card__media">
                      <GalleryImageFrame
                        src={src ? userApi.imageAssetUrl(src, null) : undefined}
                        mediaExpiresAt={publicImageAccess[image.id]?.expires_at ?? image.preview_expires_at}
                        alt={card.title}
                        width={image.width}
                        height={image.height}
                        aspectRatio={galleryImageAspect({ width: image.width, height: image.height, aspectRatio: image.aspect_ratio })}
                        onOpen={() => void openImage(image)}
                        onMediaRefresh={() => refreshPublicImage(image.id)}
                        className="h-full w-full rounded-none border-0"
                      />
                      <span className="u-card__tag">
                        <ImageIcon size={11} strokeWidth={1.6} aria-hidden="true" />
                        图片
                      </span>
                    </div>
                    <div className="u-card__body">
                      <div className="u-card__title">{card.title}</div>
                      <div className="u-card__meta">
                        <span>{card.meta}</span>
                        <span>{image.width && image.height ? `${image.width}×${image.height}` : ''}</span>
                      </div>
                    </div>
                  </article>
                </SpotlightCard>
              )
            })}
          </div>
        ) : null}
      </section>

      <StudioArtworkInspector
        record={
          selectedImage
            ? {
                id: selectedImage.id,
                context: 'public',
                mediaType: 'image',
                title: selectedImage.name || '精选灵感作品',
                statusLabel: '精选公开',
                statusTone: 'success',
                prompt: selectedImage.prompt || selectedImage.prompt_excerpt || '',
                aspectRatio: selectedImage.aspect_ratio || '1:1',
                resolutionLabel:
                  selectedImage.width && selectedImage.height
                    ? `${selectedImage.width} × ${selectedImage.height}`
                    : '高清原片',
                authorName: selectedImage.author_name || '社区创作者',
                outputs: [
                  {
                    id: selectedImage.id,
                    mediaType: 'image',
                    previewUrl:
                      selectedImage.url || selectedImage.download_url
                        ? userApi.imageAssetUrl(
                            selectedImage.url || selectedImage.download_url || '',
                            null,
                          )
                        : undefined,
                    downloadUrl:
                      selectedImage.download_url || selectedImage.url
                        ? userApi.imageAssetUrl(
                            selectedImage.download_url || selectedImage.url || '',
                            null,
                          )
                        : undefined,
                    width: selectedImage.width,
                    height: selectedImage.height,
                  },
                ],
              }
            : null
        }
        onDownload={() => {
          if (selectedImage) void downloadPublicImage(selectedImage)
        }}
        onClose={() => {
          publicDetailRequestRef.current += 1
          setSelectedImage(null)
        }}
      />
    </main>
  )
}

function HomeVideoPoster({ assetId, token, alt }: { assetId: string; token?: string | null; alt: string }) {
  const [posterUrl, setPosterUrl] = useState('')
  useEffect(() => {
    let cancelled = false
    void userApi
      .getMediaAssetAccess(assetId, 'poster')
      .then((projection) => {
        if (!cancelled) setPosterUrl(userApi.mediaAssetUrl(projection.url, token))
      })
      .catch(() => {
        if (!cancelled) setPosterUrl('')
      })
    return () => {
      cancelled = true
    }
  }, [assetId, token])

  if (!posterUrl) {
    return (
      <div className="flex h-full items-center justify-center text-[var(--u-muted)]">
        <Film size={22} />
      </div>
    )
  }
  return (
    <img
      src={posterUrl}
      alt={alt}
      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
    />
  )
}

function HomeGallerySkeleton() {
  return (
    <div className={homeClasses.gallery} aria-label="正在读取精选作品">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="pg-skeleton aspect-[4/3] rounded-2xl" />
      ))}
    </div>
  )
}
