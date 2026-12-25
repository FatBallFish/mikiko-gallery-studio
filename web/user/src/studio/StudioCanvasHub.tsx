import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight,
  Copy,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { CreativeCanvas } from '../../../shared/api-types'
import type { CanvasNode } from '../features/canvas/core/types'
import { userApi } from '../../../shared/user-api'
import { useApp } from '../components'
import { ProjectSelector, useProjects } from '../ProjectContext'
import { OverlayPortal } from '../ui/overlayPortal'
import { SpotlightCard } from '../ui/reactbits'
import { ExpandableIconActionGroup } from './ExpandableIconActionGroup'
import { computeFramelessNodeSize, groupColorMeta } from './canvas/canvasEngineMath'

type CanvasTemplate = 'blank' | 'image_exploration' | 'image_to_video'

const STUDIO_CANVAS_TEMPLATES: Array<{
  id: CanvasTemplate
  title: string
  subtitle: string
  badge: string
  accent: 'amber' | 'cyan' | 'emerald'
  Icon: typeof Layers
}> = [
  {
    id: 'blank',
    title: '空白无界画布',
    subtitle: '从零开启无边框创作空间，点击任意节点即唤出影视级创作清单。',
    badge: '自由编排',
    accent: 'emerald',
    Icon: Layers,
  },
  {
    id: 'image_exploration',
    title: '多维图像分镜探索',
    subtitle: '预置多分支视觉探索矩阵，快速对比不同风格、配色与构图方案。',
    badge: '分镜矩阵',
    accent: 'amber',
    Icon: ImageIcon,
  },
  {
    id: 'image_to_video',
    title: '首帧图像转导演镜头',
    subtitle: '预置关键帧生图至下游视频运镜管线，丝滑串联角色设定与动态成片。',
    badge: '影视流水线',
    accent: 'cyan',
    Icon: Film,
  },
]

function formatCanvasDate(iso?: string) {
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

/**
 * CanvasRealThumbnailPreview
 *
 * Dynamically renders a TRUE visual overview of each CreativeCanvas's actual contents:
 * - Hydrates real signed `thumbnail` / `poster` images for media nodes inside the canvas!
 * - If the canvas has 1 completed artwork and <= 2 total nodes: renders a crisp full-bleed cover with node count badge.
 * - If the canvas has a multi-node topology (created or uncreated nodes, edges, groups): renders an authentic
 *   miniature spatial overview positioning actual node artwork images (not fake colored blocks!), Bezier curves,
 *   and group zones proportionally so every canvas is visually unmistakable at a glance!
 */
function CanvasRealThumbnailPreview({
  canvas,
  token,
}: {
  canvas: CreativeCanvas
  token?: string | null
}) {
  const nodes = useMemo(
    () => (Array.isArray(canvas.document?.nodes) ? (canvas.document.nodes as CanvasNode[]) : []),
    [canvas.document?.nodes],
  )
  const edges = useMemo(
    () => (Array.isArray(canvas.document?.edges) ? canvas.document.edges : []),
    [canvas.document?.edges],
  )
  const groups = useMemo(
    () => (Array.isArray(canvas.document?.groups) ? canvas.document.groups : []),
    [canvas.document?.groups],
  )

  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({})

  useEffect(() => {
    const assetNodes = nodes.filter((n) => Boolean(n.asset_id)).slice(0, 8)
    if (!assetNodes.length) return undefined
    let cancelled = false

    for (const n of assetNodes) {
      const aid = n.asset_id!
      const isVid = n.type === 'video_v2' || n.type === 'video'
      void userApi
        .getMediaAssetAccess(aid, isVid ? 'poster' : 'thumbnail')
        .then((proj) => {
          if (!cancelled) {
            setThumbUrls((prev) => ({ ...prev, [aid]: userApi.mediaAssetUrl(proj.url, token) }))
          }
        })
        .catch(async () => {
          if (cancelled || isVid) return
          try {
            const fb = await userApi.getMediaAssetAccess(aid, 'preview')
            if (!cancelled) {
              setThumbUrls((prev) => ({ ...prev, [aid]: userApi.mediaAssetUrl(fb.url, token) }))
            }
          } catch {
            // ignore
          }
        })
    }
    return () => {
      cancelled = true
    }
  }, [nodes, token])

  // Compute spatial overview geometry
  const layout = useMemo(() => {
    if (!nodes.length) return null
    const sized = nodes.map((n) => {
      const draft = (n.payload?.draft as Record<string, unknown> | undefined) ?? {}
      const pw = Number(n.payload?.width ?? 0)
      const ph = Number(n.payload?.height ?? 0)
      const sz = computeFramelessNodeSize({
        nodeType: n.type,
        naturalWidth: pw > 0 && ph > 0 ? pw : undefined,
        naturalHeight: pw > 0 && ph > 0 ? ph : undefined,
        aspectRatio: String(draft.aspect_ratio || '16:9'),
      })
      return { node: n, w: sz.width, h: sz.height }
    })
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const s of sized) {
      minX = Math.min(minX, s.node.position.x)
      minY = Math.min(minY, s.node.position.y)
      maxX = Math.max(maxX, s.node.position.x + s.w)
      maxY = Math.max(maxY, s.node.position.y + s.h)
    }
    const pad = 80
    minX -= pad
    minY -= pad
    maxX += pad
    maxY += pad
    const worldW = Math.max(640, maxX - minX)
    const worldH = Math.max(380, maxY - minY)
    const boxW = 360
    const boxH = 176
    const scale = Math.min(boxW / worldW, boxH / worldH)
    const offsetX = (boxW - worldW * scale) / 2
    const offsetY = (boxH - worldH * scale) / 2
    return { sized, minX, minY, scale, offsetX, offsetY, boxW, boxH }
  }, [nodes])

  const hydratedImages = Object.values(thumbUrls).filter(Boolean)

  // Hero Cover Mode when 1 real artwork dominates a small canvas
  if (hydratedImages.length === 1 && nodes.length <= 2) {
    return (
      <div className="relative h-44 w-full overflow-hidden bg-[#12141a]">
        <img
          src={hydratedImages[0]}
          alt={canvas.name}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />
      </div>
    )
  }

  // Empty Blank Canvas State
  if (!layout || nodes.length === 0) {
    return (
      <div className="relative flex h-44 w-full flex-col items-center justify-center gap-2 overflow-hidden bg-[#13151b]">
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-30">
          <defs>
            <pattern id={`empty-dots-${canvas.id}`} width="16" height="16" patternUnits="userSpaceOnUse">
              <circle cx="1.5" cy="1.5" r="1" fill="#94a3b8" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#empty-dots-${canvas.id})`} />
        </svg>
        <span className="relative z-10 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 font-mono text-[11px] text-zinc-400">
          空白画布 · 点击开启创作
        </span>
      </div>
    )
  }

  // Spatial Mini-Canvas Overview Rendering Real Node Artworks + Bezier Topology!
  return (
    <div className="relative h-44 w-full overflow-hidden bg-[#13151b]">
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-25">
        <defs>
          <pattern id={`hub-dots-${canvas.id}`} width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.9" fill="#94a3b8" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#hub-dots-${canvas.id})`} />
      </svg>

      <svg
        viewBox={`0 0 ${layout.boxW} ${layout.boxH}`}
        preserveAspectRatio="xMidYMid meet"
        className="relative z-10 h-full w-full"
      >
        {/* Group Zones */}
        {groups.map((g) => {
          const members = layout.sized.filter((s) => g.node_ids?.includes(s.node.id))
          if (!members.length) return null
          const gx1 = Math.min(...members.map((m) => m.node.position.x)) - 22
          const gy1 = Math.min(...members.map((m) => m.node.position.y)) - 22
          const gx2 = Math.max(...members.map((m) => m.node.position.x + m.w)) + 22
          const gy2 = Math.max(...members.map((m) => m.node.position.y + m.h)) + 22
          const color = groupColorMeta(g.background)
          return (
            <rect
              key={g.id}
              x={layout.offsetX + (gx1 - layout.minX) * layout.scale}
              y={layout.offsetY + (gy1 - layout.minY) * layout.scale}
              width={Math.max(12, (gx2 - gx1) * layout.scale)}
              height={Math.max(10, (gy2 - gy1) * layout.scale)}
              rx={6}
              fill={color.bg}
              stroke={color.border}
              strokeWidth={1}
            />
          )
        })}

        {/* Edges */}
        {edges.map((e) => {
          const src = layout.sized.find((s) => s.node.id === e.source)
          const dst = layout.sized.find((s) => s.node.id === e.target)
          if (!src || !dst) return null
          const sx = layout.offsetX + (src.node.position.x + src.w - layout.minX) * layout.scale
          const sy = layout.offsetY + (src.node.position.y + src.h / 2 - layout.minY) * layout.scale
          const tx = layout.offsetX + (dst.node.position.x - layout.minX) * layout.scale
          const ty = layout.offsetY + (dst.node.position.y + dst.h / 2 - layout.minY) * layout.scale
          const c = Math.max(14, Math.abs(tx - sx) * 0.45)
          return (
            <path
              key={e.id}
              d={`M ${sx} ${sy} C ${sx + c} ${sy}, ${tx - c} ${ty}, ${tx} ${ty}`}
              fill="none"
              stroke="rgba(226, 232, 240, 0.36)"
              strokeWidth={1.2}
            />
          )
        })}

        {/* Nodes (Actual Artwork Images via SVG <image> or Realistic Frameless Slate Placeholders!) */}
        {layout.sized.map(({ node, w, h }) => {
          const nx = layout.offsetX + (node.position.x - layout.minX) * layout.scale
          const ny = layout.offsetY + (node.position.y - layout.minY) * layout.scale
          const nw = Math.max(16, w * layout.scale)
          const nh = Math.max(12, h * layout.scale)
          const imgUrl = node.asset_id ? thumbUrls[node.asset_id] : ''
          const clipId = `clip-${canvas.id}-${node.id}`

          return (
            <g key={node.id}>
              <defs>
                <clipPath id={clipId}>
                  <rect x={nx} y={ny} width={nw} height={nh} rx={4} />
                </clipPath>
              </defs>
              <rect
                x={nx}
                y={ny}
                width={nw}
                height={nh}
                rx={4}
                fill={node.type === 'note' ? '#1e293b' : '#23262f'}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth={0.8}
              />
              {imgUrl ? (
                <image
                  href={imgUrl}
                  x={nx}
                  y={ny}
                  width={nw}
                  height={nh}
                  preserveAspectRatio="xMidYMid slice"
                  clipPath={`url(#${clipId})`}
                />
              ) : null}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/**
 * StudioCanvasHub
 *
 * Upgraded Infinite Creative Canvas Project List with Real Spatial/Artwork Previews & 1-Click Renaming.
 */
export function StudioCanvasHub({ onOpen }: { onOpen: (canvasId: string) => void }) {
  const app = useApp()
  const projects = useProjects()
  const projectId = projects.selectedProjectID
  const token = app.session?.token

  const [canvases, setCanvases] = useState<CreativeCanvas[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState('')
  const [renameModal, setRenameModal] = useState<{ canvas: CreativeCanvas; value: string } | null>(
    null,
  )

  const loadCanvases = useCallback(async () => {
    if (!projectId) return
    setLoading(true)
    try {
      const list = await userApi.listCanvases({
        project_id: projectId,
        search: query.trim() || undefined,
      })
      setCanvases(list)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '读取画布列表失败')
    } finally {
      setLoading(false)
    }
  }, [app, projectId, query])

  useEffect(() => {
    const t = window.setTimeout(() => void loadCanvases(), 120)
    return () => window.clearTimeout(t)
  }, [loadCanvases])

  const createFromTemplate = async (tpl: CanvasTemplate) => {
    if (!projectId) return
    setBusyKey(`tpl:${tpl}`)
    try {
      const meta = STUDIO_CANVAS_TEMPLATES.find((m) => m.id === tpl)
      const timeTag = new Intl.DateTimeFormat('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date())
      const created = await userApi.createCanvas({
        project_id: projectId,
        name: `${meta?.title || '未命名画布'} (${timeTag})`,
        template: tpl,
      })
      onOpen(created.id)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '创建画布失败')
    } finally {
      setBusyKey('')
    }
  }

  const handleDuplicate = async (item: CreativeCanvas) => {
    setBusyKey(item.id)
    try {
      const copy = await userApi.duplicateCanvas(item.id, { name: `${item.name} (副本)` })
      setCanvases((prev) => [copy, ...prev])
      app.notify('success', '已复制画布副本')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '复制画布失败')
    } finally {
      setBusyKey('')
    }
  }

  const handleDelete = async (item: CreativeCanvas) => {
    if (item.running_task_count > 0) {
      app.notify('warn', '该画布仍有运行中的生成节点，请等待完成后再删除')
      return
    }
    setBusyKey(item.id)
    try {
      await userApi.deleteCanvas(item.id, item.metadata_version)
      setCanvases((prev) => prev.filter((c) => c.id !== item.id))
      app.notify('success', '画布已删除')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '删除画布失败')
    } finally {
      setBusyKey('')
    }
  }

  const submitRename = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!renameModal) return
    const trimmed = renameModal.value.trim()
    if (!trimmed) return
    setBusyKey(renameModal.canvas.id)
    try {
      const updated = await userApi.renameCanvas(
        renameModal.canvas.id,
        trimmed,
        renameModal.canvas.metadata_version,
      )
      setCanvases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      setRenameModal(null)
      app.notify('success', '画布名称已更新')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '重命名画布失败')
    } finally {
      setBusyKey('')
    }
  }

  return (
    <main data-studio-canvas-hub className="space-y-7 pb-10">
      {/* Header & Template Launchers */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-6 shadow-sm sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-16 h-60 w-60 rounded-full bg-emerald-400/10 blur-3xl"
        />
        <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--u-accent-text)]">
              <Sparkles size={11} />
              INFINITE CREATIVE CANVAS
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--u-text)]">
              无限创意画布项目
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-[var(--u-muted)]">
              无边框等比元素编排、影视级风格/配色/构图创作清单、多节点分组流水线与 120fps 丝滑视口。每张画布实时生成真实内容缩略预览。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ProjectSelector />
            <button
              type="button"
              aria-label="刷新画布列表"
              onClick={() => void loadCanvases()}
              className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface)] text-[var(--u-muted)] hover:text-[var(--u-text)]"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              disabled={!projectId || busyKey.startsWith('tpl:')}
              onClick={() => void createFromTemplate('blank')}
              className="inline-flex h-10 items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 text-xs font-bold text-zinc-950 shadow-md shadow-amber-500/20 transition-transform hover:scale-[1.01] active:scale-95 disabled:opacity-50"
            >
              <Plus size={15} />
              <span>新建画布</span>
            </button>
          </div>
        </div>

        <div className="relative z-10 mt-6 grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {STUDIO_CANVAS_TEMPLATES.map((tpl) => {
            const Icon = tpl.Icon
            const isCreating = busyKey === `tpl:${tpl.id}`
            return (
              <SpotlightCard
                key={tpl.id}
                spotlightColor={
                  tpl.accent === 'cyan' ? 'var(--u-spotlight-cyan)' : 'var(--u-spotlight)'
                }
              >
                <button
                  type="button"
                  disabled={!projectId || Boolean(busyKey)}
                  onClick={() => void createFromTemplate(tpl.id)}
                  className="group flex h-full w-full flex-col justify-between gap-4 p-5 text-left disabled:opacity-60"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/12 text-amber-400">
                      {isCreating ? <Loader2 size={18} className="animate-spin" /> : <Icon size={18} />}
                    </span>
                    <span className="rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--u-muted)]">
                      {tpl.badge}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--u-text)]">
                      <span>{tpl.title}</span>
                      <ArrowRight
                        size={14}
                        className="text-[var(--u-muted)] transition-transform group-hover:translate-x-1 group-hover:text-amber-400"
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--u-muted)]">{tpl.subtitle}</p>
                  </div>
                </button>
              </SpotlightCard>
            )
          })}
        </div>
      </section>

      {/* Canvas Projects Grid with Real Spatial / Artwork Thumbnails */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold text-[var(--u-text)]">全部画布项目</h2>
            <span className="rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--u-muted)]">
              {canvases.length} 个项目
            </span>
          </div>

          <div className="relative w-64">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--u-faint)]"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="检索画布名称…"
              className="h-9 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] pr-3 pl-9 text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>

        {loading && canvases.length === 0 ? (
          <div className="flex h-48 items-center justify-center gap-2 text-xs text-[var(--u-muted)]">
            <Loader2 size={16} className="animate-spin text-amber-400" />
            <span>正在读取画布缩略图…</span>
          </div>
        ) : canvases.length === 0 ? (
          <div className="flex h-56 flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-panel)] p-6 text-center">
            <Layers size={28} className="text-[var(--u-faint)]" />
            <div className="space-y-1">
              <div className="text-sm font-bold text-[var(--u-text)]">当前项目还没有创建画布</div>
              <div className="text-xs text-[var(--u-muted)]">点击上方任意模板卡片即可立即开启创作。</div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {canvases.map((item) => {
              const nodes = Array.isArray(item.document?.nodes) ? item.document.nodes : []
              const groups = Array.isArray(item.document?.groups) ? item.document.groups : []
              return (
                <SpotlightCard key={item.id} onClick={() => onOpen(item.id)}>
                  <article data-canvas-project-card className="flex h-full flex-col justify-between">
                    {/* Real Dynamic Spatial / Artwork Thumbnail! */}
                    <div className="relative overflow-hidden">
                      <CanvasRealThumbnailPreview canvas={item} token={token} />

                      <div className="pointer-events-none absolute top-3 right-3 left-3 z-20 flex items-center justify-between">
                        <span className="rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100 backdrop-blur-md">
                          {nodes.length} 元素{groups.length > 0 ? ` · ${groups.length} 分组` : ''}
                        </span>
                        {item.running_task_count > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                            <Loader2 size={10} className="animate-spin" />
                            {item.running_task_count} 生成中
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="truncate text-sm font-bold text-[var(--u-text)]">
                            {item.name}
                          </h3>
                          <button
                            type="button"
                            title="重命名画布"
                            aria-label={`重命名 ${item.name}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setRenameModal({ canvas: item, value: item.name })
                            }}
                            className="shrink-0 rounded-lg p-1 text-[var(--u-muted)] opacity-70 hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)] hover:opacity-100"
                          >
                            <Pencil size={12} />
                          </button>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[var(--u-muted)]">
                          更新于 {formatCanvasDate(item.updated_at || item.created_at)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-[var(--u-border)] pt-3">
                        <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-[var(--u-accent-text)]">
                          进入画布 →
                        </span>

                        <ExpandableIconActionGroup
                          className="shrink-0"
                          items={[
                            {
                              key: 'rename',
                              label: '重命名',
                              icon: <Pencil size={13} />,
                              onClick: () => setRenameModal({ canvas: item, value: item.name }),
                            },
                            {
                              key: 'duplicate',
                              label: '复制副本',
                              icon: <Copy size={13} />,
                              tone: 'accent',
                              onClick: () => void handleDuplicate(item),
                            },
                            {
                              key: 'delete',
                              label: '删除画布',
                              icon: <Trash2 size={13} />,
                              tone: 'danger',
                              onClick: () => void handleDelete(item),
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

      {/* Centered Rename Modal */}
      <OverlayPortal>
        <AnimatePresence>
          {renameModal ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={() => setRenameModal(null)}
              className="fixed inset-0 z-[150] grid place-items-center bg-black/65 p-4 backdrop-blur-md"
            >
              <motion.form
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                onSubmit={(e) => void submitRename(e)}
                onMouseDown={(e) => e.stopPropagation()}
                className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] p-6 text-[var(--u-text)] shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">重命名创意画布</h3>
                  <button
                    type="button"
                    onClick={() => setRenameModal(null)}
                    className="rounded-lg p-1 text-[var(--u-muted)] hover:text-[var(--u-text)]"
                  >
                    <X size={16} />
                  </button>
                </div>
                <input
                  type="text"
                  autoFocus
                  value={renameModal.value}
                  onChange={(e) => setRenameModal({ ...renameModal, value: e.target.value })}
                  className="h-10 w-full rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 text-xs text-[var(--u-text)] focus:border-amber-400 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRenameModal(null)}
                    className="h-9 rounded-xl border border-[var(--u-border)] px-3.5 text-xs text-[var(--u-muted)]"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="h-9 rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950"
                  >
                    保存名称
                  </button>
                </div>
              </motion.form>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </OverlayPortal>
    </main>
  )
}
