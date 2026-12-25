import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowsInSimple,
  FilmStrip,
  HandGrabbing,
  Image as ImageIcon,
  Lightning,
  MagicWand,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Plus,
  Sparkle,
  Stack,
  TextT,
  X,
} from '@phosphor-icons/react'
import { DockItem, FloatingDock } from '../components/reactbits'
import {
  CanvasEdgeData,
  CanvasNodeData,
  formatCredits,
  INITIAL_CANVAS_EDGES,
  INITIAL_CANVAS_NODES,
} from '../data/mockData'

export function InfiniteCanvasView() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [nodes, setNodes] = useState<CanvasNodeData[]>(INITIAL_CANVAS_NODES)
  const [edges, setEdges] = useState<CanvasEdgeData[]>(INITIAL_CANVAS_EDGES)

  const [viewport, setViewport] = useState({ x: 40, y: 40, zoom: 0.92 })
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('node-vid-1')
  const [consolePrompt, setConsolePrompt] = useState(
    '延续峡湾悬崖美术馆尾帧光影，镜头向右环绕揭示黑曜石水上剧场，琥珀晚霞反射水面'
  )

  const [hudMenu, setHudMenu] = useState<{
    screenX: number
    screenY: number
    worldX: number
    worldY: number
  } | null>(null)

  const dragStateRef = useRef<
    | { mode: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | {
        mode: 'node'
        nodeId: string
        startX: number
        startY: number
        origX: number
        origY: number
      }
    | null
  >(null)

  const zoomAroundPoint = (
    nextZoomRaw: number,
    anchorScreenX?: number,
    anchorScreenY?: number
  ) => {
    const rect = containerRef.current?.getBoundingClientRect()
    const cx = anchorScreenX ?? (rect ? rect.width / 2 : 600)
    const cy = anchorScreenY ?? (rect ? rect.height / 2 : 400)

    setViewport((prev) => {
      const nextZoom = Math.min(2.4, Math.max(0.25, Number(nextZoomRaw.toFixed(2))))
      const scaleRatio = nextZoom / prev.zoom
      return {
        zoom: nextZoom,
        x: cx - (cx - prev.x) * scaleRatio,
        y: cy - (cy - prev.y) * scaleRatio,
      }
    })
  }

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cursorX = e.clientX - rect.left
      const cursorY = e.clientY - rect.top
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
        const delta = -e.deltaY * 0.0012
        setViewport((prev) => {
          const nextZoom = Math.min(2.4, Math.max(0.25, prev.zoom * (1 + delta)))
          const ratio = nextZoom / prev.zoom
          return {
            zoom: nextZoom,
            x: cursorX - (cursorX - prev.x) * ratio,
            y: cursorY - (cursorY - prev.y) * ratio,
          }
        })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    setHudMenu(null)
    dragStateRef.current = {
      mode: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origX: viewport.x,
      origY: viewport.y,
    }
  }

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    node: CanvasNodeData
  ) => {
    e.stopPropagation()
    if (e.button !== 0) return
    setSelectedNodeId(node.id)
    setHudMenu(null)
    dragStateRef.current = {
      mode: 'node',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current
    if (!st) return
    const dx = e.clientX - st.startX
    const dy = e.clientY - st.startY
    if (st.mode === 'pan') {
      setViewport((prev) => ({ ...prev, x: st.origX + dx, y: st.origY + dy }))
    } else {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === st.nodeId
            ? {
                ...n,
                x: Math.round(st.origX + dx / viewport.zoom),
                y: Math.round(st.origY + dy / viewport.zoom),
              }
            : n
        )
      )
    }
  }

  const handlePointerUp = () => {
    dragStateRef.current = null
  }

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const sx = Math.min(rect.width - 230, Math.max(16, e.clientX - rect.left))
    const sy = Math.min(rect.height - 240, Math.max(16, e.clientY - rect.top))
    const wx = Math.round((sx - viewport.x) / viewport.zoom)
    const wy = Math.round((sy - viewport.y) / viewport.zoom)
    setHudMenu({ screenX: sx, screenY: sy, worldX: wx, worldY: wy })
  }

  const spawnNode = (
    kind: CanvasNodeData['kind'],
    worldX: number,
    worldY: number,
    fromNodeId?: string | null
  ) => {
    const id = `node-${Date.now().toString().slice(-4)}`
    const presets: Record<
      CanvasNodeData['kind'],
      Omit<CanvasNodeData, 'id' | 'x' | 'y'>
    > = {
      prompt: {
        kind: 'prompt',
        title: '新增剧本变量节点',
        subtitle: 'Lexical 变量模板',
        width: 270,
        promptText: '{{镜头景别: 特写微距}} · 烟熏玻璃花瓣折射暖金焦散光斑',
        modelBadge: 'Template Node',
        status: 'ready',
        meta: '可连接任意下游图像/视频节点',
      },
      image: {
        kind: 'image',
        title: '衍生关键帧节点 #' + id.slice(-2),
        subtitle: 'Seedream 5.0 Pro · 4K',
        width: 290,
        imageUrl: '/art/glass-orchid.jpg',
        promptText: consolePrompt,
        modelBadge: '16:9 · 24 积分',
        status: 'rendering',
        meta: '正在进行光学渲染...',
      },
      layer: {
        kind: 'layer',
        title: '图层拆分遮罩节点',
        subtitle: 'GPT-Image 1.5 · 透明通道',
        width: 280,
        imageUrl: '/art/capability-edit.webp',
        promptText: '前景主体分离 + 深度法线图层提取',
        modelBadge: 'RGBA Layer · 32 积分',
        status: 'ready',
        meta: '已分离 3 个独立图层',
      },
      video: {
        kind: 'video',
        title: '续写长镜头节点 #' + id.slice(-2),
        subtitle: 'Seedance 2.5 Director · 1080P',
        width: 310,
        imageUrl: '/art/prism-sculpture.jpg',
        promptText: consolePrompt,
        modelBadge: '6.0s · 145 积分',
        status: 'rendering',
        meta: '正在插值动态帧...',
      },
    }

    const newNode: CanvasNodeData = {
      id,
      x: worldX,
      y: worldY,
      ...presets[kind],
    }

    setNodes((prev) => [...prev, newNode])
    if (fromNodeId) {
      setEdges((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          from: fromNodeId,
          to: id,
          label: kind === 'video' ? '续写管线' : '衍生分支',
        },
      ])
    }
    setSelectedNodeId(id)
    setHudMenu(null)

    if (newNode.status === 'rendering') {
      window.setTimeout(() => {
        setNodes((prev) =>
          prev.map((n) =>
            n.id === id
              ? { ...n, status: 'ready', meta: '刚刚渲染完成 · 可继续连线' }
              : n
          )
        )
      }, 1500)
    }
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null

  const dockItems: DockItem[] = [
    {
      id: 'add-image',
      label: '新建光学图像节点',
      icon: <ImageIcon size={18} />,
      onClick: () =>
        spawnNode(
          'image',
          (selectedNode?.x ?? 380) + 340,
          selectedNode?.y ?? 160,
          selectedNode?.id
        ),
    },
    {
      id: 'add-video',
      label: '新建导演视频节点',
      icon: <FilmStrip size={18} />,
      badge: '60fps',
      onClick: () =>
        spawnNode(
          'video',
          (selectedNode?.x ?? 420) + 360,
          (selectedNode?.y ?? 160) + 40,
          selectedNode?.id
        ),
    },
    {
      id: 'add-prompt',
      label: '新建变量模板节点',
      icon: <TextT size={18} />,
      onClick: () => spawnNode('prompt', 110, 430),
    },
    {
      id: 'zoom-out',
      label: '中心缩小 (-)',
      icon: <MagnifyingGlassMinus size={18} />,
      onClick: () => zoomAroundPoint(viewport.zoom * 0.82),
    },
    {
      id: 'zoom-reset',
      label: `当前 ${Math.round(viewport.zoom * 100)}% (点击复位)`,
      icon: <ArrowsInSimple size={18} />,
      active: Math.abs(viewport.zoom - 1) < 0.08,
      onClick: () => setViewport({ x: 40, y: 40, zoom: 0.95 }),
    },
    {
      id: 'zoom-in',
      label: '中心放大 (+)',
      icon: <MagnifyingGlassPlus size={18} />,
      onClick: () => zoomAroundPoint(viewport.zoom * 1.22),
    },
  ]

  return (
    <div
      ref={containerRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={handleContextMenu}
      className="relative h-[calc(100dvh-104px)] w-full overflow-hidden bg-[var(--u-bg-canvas)] select-none cursor-grab active:cursor-grabbing transition-colors duration-300"
    >
      {/* Adaptive Parametric Dot Matrix Background */}
      <div
        aria-hidden="true"
        style={{
          backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          backgroundSize: `${28 * viewport.zoom}px ${28 * viewport.zoom}px`,
          backgroundImage: `radial-gradient(var(--u-dot-grid) 1.1px, transparent 1.1px)`,
        }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Top-Left HUD Status Bar */}
      <div className="pointer-events-none absolute top-4 left-4 z-20 flex flex-wrap items-center gap-2.5">
        <div className="pointer-events-auto inline-flex items-center gap-2.5 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-glass)] px-4 py-2 text-xs shadow-lg backdrop-blur-xl">
          <Stack size={15} className="text-amber-500" />
          <span className="font-semibold text-[var(--u-text)]">
            北欧峡湾短片 · 多模态主分镜画布
          </span>
          <span className="rounded-md bg-[var(--u-emerald-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--u-emerald-text)]">
            已自动云端同步
          </span>
        </div>

        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-2xl border border-[var(--u-border)] bg-[var(--u-glass)] px-3.5 py-2 text-[11px] text-[var(--u-text-2)] shadow-sm backdrop-blur-xl">
          <HandGrabbing size={13} className="text-[var(--u-accent-text)]" />
          <span>拖拽平移 · 滚轮/按钮中心锚定缩放 · 右键任意处唤出屏幕级节点菜单</span>
          <span className="ml-1 rounded bg-[var(--u-accent-soft)] px-1.5 py-0.5 font-mono font-semibold text-[var(--u-accent-text)]">
            {Math.round(viewport.zoom * 100)}%
          </span>
        </div>
      </div>

      {/* SCALED WORLD LAYER */}
      <div
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute top-0 left-0 h-[2400px] w-[2400px]"
      >
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id="edgePulseGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          {edges.map((edge) => {
            const fromNode = nodes.find((n) => n.id === edge.from)
            const toNode = nodes.find((n) => n.id === edge.to)
            if (!fromNode || !toNode) return null
            const sx = fromNode.x + fromNode.width
            const sy = fromNode.y + 110
            const tx = toNode.x
            const ty = toNode.y + 110
            const c1x = sx + Math.max(70, (tx - sx) * 0.45)
            const c2x = tx - Math.max(70, (tx - sx) * 0.45)
            const d = `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}`
            return (
              <g key={edge.id}>
                <path
                  d={d}
                  fill="none"
                  stroke="var(--u-edge-base)"
                  strokeWidth="2.5"
                />
                <path
                  d={d}
                  fill="none"
                  stroke="url(#edgePulseGrad)"
                  strokeWidth="2"
                  strokeDasharray="7 7"
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    from="28"
                    to="0"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                </path>
                <circle cx={sx} cy={sy} r="4.5" fill="#F59E0B" />
                <circle cx={tx} cy={ty} r="4.5" fill="#06B6D4" />
              </g>
            )
          })}
        </svg>

        {nodes.map((node) => {
          const isSelected = node.id === selectedNodeId
          return (
            <motion.div
              key={node.id}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 26 }}
              onPointerDown={(e) => handleNodePointerDown(e, node)}
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
              }}
              className={`absolute cursor-pointer rounded-2xl border bg-[var(--u-panel)] p-3 shadow-[var(--u-shadow)] transition-shadow ${
                isSelected
                  ? 'border-amber-500 ring-2 ring-amber-400/30'
                  : 'border-[var(--u-border-strong)] hover:border-amber-400/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[var(--u-text)]">
                    {node.title}
                  </div>
                  <div className="truncate text-[10px] text-[var(--u-muted)]">
                    {node.subtitle}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    node.kind === 'video'
                      ? 'bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                      : 'bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]'
                  }`}
                >
                  {node.modelBadge}
                </span>
              </div>

              {node.imageUrl ? (
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--u-border)] bg-[#080a10]">
                  <img
                    src={node.imageUrl}
                    alt={node.title}
                    draggable={false}
                    className={`h-full w-full object-cover transition-all duration-700 ${
                      node.status === 'rendering'
                        ? 'blur-md scale-105 brightness-75'
                        : ''
                    }`}
                  />
                  {node.status === 'rendering' && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/80 px-3 py-1 font-mono text-[11px] text-amber-300">
                        <Lightning size={12} className="animate-pulse" />
                        节点渲染中...
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-3 text-xs leading-relaxed text-[var(--u-text)]">
                  {node.promptText}
                </div>
              )}

              <div className="mt-2.5 flex items-center justify-between text-[10px] text-[var(--u-muted)]">
                <span>{node.meta}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    spawnNode(
                      node.kind === 'video' ? 'video' : 'image',
                      node.x + node.width + 85,
                      node.y + 30,
                      node.id
                    )
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--u-accent-soft)] px-2 py-0.5 font-semibold text-[var(--u-accent-text)] hover:bg-amber-400 hover:text-zinc-950"
                >
                  <Plus size={10} weight="bold" /> 分支
                </button>
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* SCREEN-SPACE HUD CONTEXT MENU */}
      <AnimatePresence>
        {hudMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.14 }}
            style={{ left: hudMenu.screenX, top: hudMenu.screenY }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute z-40 w-56 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-2 shadow-[var(--u-popover-shadow)]"
          >
            <div className="px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--u-faint)]">
              添加画布节点 (屏幕恒定字号)
            </div>
            {[
              {
                kind: 'image' as const,
                label: '新建 4K 光学图像节点',
                icon: <ImageIcon size={15} className="text-amber-500" />,
              },
              {
                kind: 'video' as const,
                label: '新建导演运镜视频节点',
                icon: <FilmStrip size={15} className="text-cyan-500" />,
              },
              {
                kind: 'layer' as const,
                label: '新建透明图层拆分节点',
                icon: <Stack size={15} className="text-emerald-500" />,
              },
              {
                kind: 'prompt' as const,
                label: '新建提示词变量母体',
                icon: <TextT size={15} className="text-purple-500" />,
              },
            ].map((opt) => (
              <button
                key={opt.kind}
                type="button"
                onClick={() =>
                  spawnNode(opt.kind, hudMenu.worldX, hudMenu.worldY, selectedNodeId)
                }
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* COLLISION-FREE BOTTOM HUD */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex flex-col items-center gap-3 px-4"
      >
        <div className="pointer-events-auto">
          <FloatingDock items={dockItems} />
        </div>

        <AnimatePresence>
          {selectedNode && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 340, damping: 28 }}
              className="pointer-events-auto flex w-full max-w-4xl flex-col gap-3 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-3.5 shadow-[var(--u-popover-shadow)] backdrop-blur-2xl sm:flex-row sm:items-center"
            >
              <div className="flex shrink-0 items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--u-accent-text)]">
                  <Sparkle size={13} weight="fill" />
                  基于「{selectedNode.title}」推演
                </span>
              </div>

              <input
                type="text"
                value={consolePrompt}
                onChange={(e) => setConsolePrompt(e.target.value)}
                className="h-10 flex-1 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] px-3.5 text-xs text-[var(--u-text)] focus:border-amber-500 focus:outline-none"
                placeholder="输入下游分支节点的画面变化或镜头运动指令..."
              />

              <div className="flex shrink-0 items-center justify-end gap-2">
                <span className="tabular-nums px-2 font-mono text-xs text-[var(--u-muted)]">
                  预估{' '}
                  <strong className="text-[var(--u-accent-text)]">
                    {formatCredits(24)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    spawnNode(
                      'image',
                      selectedNode.x + selectedNode.width + 85,
                      selectedNode.y + 20,
                      selectedNode.id
                    )
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
                >
                  <MagicWand size={14} weight="bold" />
                  生成下游节点
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-hover)] text-[var(--u-muted)] hover:text-[var(--u-text)]"
                  title="收起节点控制台"
                >
                  <X size={15} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
