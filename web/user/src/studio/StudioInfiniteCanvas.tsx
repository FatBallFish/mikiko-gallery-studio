import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  BoxSelect,
  ChevronDown,
  Clapperboard,
  Cloud,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Hand,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Music2,
  Plus,
  Redo2,
  Scissors,
  Sparkles,
  StickyNote,
  Undo2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type {
  CanvasDocument,
  CanvasRun,
  Capability,
  CreativeCanvas,
  MediaAsset,
  ShotAssetBinding,
  StoryboardAsset,
  VideoCapability,
  VideoTaskType,
} from '../../../shared/api-types'
import type {
  CanvasEdge,
  CanvasGroup,
  CanvasInputRole,
  CanvasNode,
  CanvasViewport,
} from '../features/canvas/core/types'
import { normalizeCanvasDocument } from '../../../shared/canvas-document'
import {
  uploadUnifiedImage,
  uploadUnifiedMedia,
  waitForReadyAnyMediaAsset,
  waitForReadyMediaAsset,
} from '../../../shared/unified-reference-upload'
import { userApi } from '../../../shared/user-api'
import { cn } from '../../../shared/classnames'
import { useApp } from '../components'
import { useProjects } from '../ProjectContext'
import { IridescentRippleCanvas } from './LiquidAuroraStage'
import { StudioArtworkInspector, type StudioInspectorRecord } from './StudioArtworkInspector'
import { StudioAssetPickerModal } from './StudioAssetPickerModal'
import { StudioLightboxModal, type StudioLightboxSlide } from './StudioLightboxModal'
import { triggerStudioMediaDownload } from './studioMediaDownload'
import {
  arrangeCanvasDocumentGroupAware,
  arrangeNodesLayout,
  buildBezierEdgePath,
  cameraForWorldBounds,
  clampCanvasZoom,
  computeFramelessNodeSize,
  computeGroupBounds,
  computeNodesBoundingBox,
  GROUP_COLOR_PRESETS,
  groupColorMeta,
  hasTopologicalCycle,
  type GroupColorKey,
  type WorldBounds,
} from './canvas/canvasEngineMath'
import {
  buildModelCompatibleDraftPatch,
  buildVideoModelCompatibleDraftPatch,
  CanvasCreationChecklist,
  type UpstreamConnectedRef,
} from './canvas/CanvasCreationChecklist'
import {
  CompletedNodeFloatingToolbar,
  GroupAndMultiSelectFloatingToolbar,
  MULTI_ANGLE_PRESETS,
  NodeContextMenu,
  PortReleaseSpawnMenu,
} from './canvas/CanvasFloatingToolbars'
import {
  CanvasAudioChecklist,
  CanvasAudioElementCard,
  type AudioDraftMode,
} from './canvas/CanvasAudioNode'
import {
  CanvasClipEditorCard,
  CanvasClipEditorModal,
  normalizeTimelineProject,
  type ClipEditorHydratedMedia,
  type TimelineAudioClip,
  type TimelineVideoClip,
} from './canvas/CanvasClipEditorModal'
import { createClipFromMediaOnTrack } from './canvas/clipEditorEngine'
import {
  CanvasStoryboardCard,
  CanvasStoryboardModal,
  normalizeScriptPayload,
  type ScriptNodePayloadData,
  type StoryboardLiveNodeMedia,
} from './canvas/CanvasStoryboardModal'
import {
  buildAnchoredShotPrompt,
  describeImageModelReferenceCapability,
  describeVideoModelReferenceCapability,
  resolveShotLiveAssetBindings,
  selectShotReferenceBindingsForLimit,
} from './canvas/storyboardAssets'
import {
  collectNewlyAttachedRunIds,
  computeUnplacedRecoveryPosition,
  createStudioCanvasSyncCoordinator,
  describeTaskExecutionTiming,
  rebaseUndoHistoryWithAttachedAssets,
  sanitizeStudioCanvasGraph,
  shouldAttemptUnplacedRunRecovery,
} from './canvas/studioCanvasSync'

const ACTIVE_RUN_SET = new Set(['submitting', 'queued', 'running', 'saving'])

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

function isMediaImageNode(n: CanvasNode) {
  return n.type === 'image_v2' || n.type === 'image' || n.type === 'image_generation'
}

function isMediaVideoNode(n: CanvasNode) {
  return n.type === 'video_v2' || n.type === 'video' || n.type === 'video_generation'
}

function isMediaAudioNode(n: CanvasNode) {
  return n.type === 'audio_v2' || n.type === 'audio'
}

type HydratedAssetView = {
  asset?: MediaAsset
  thumbUrl: string
  previewUrl: string
  contentUrl: string
  posterUrl: string
}

type EdgeDomRefs = {
  hit: SVGPathElement | null
  base: SVGPathElement | null
  pulse: SVGPathElement | null
  startDot: SVGCircleElement | null
  endDot: SVGCircleElement | null
}

/**
 * Resolve legal `CanvasInputRole` between two integrated nodes without violating Go backend `ValidateDocument`.
 */
function pickLegalEdgeRole(
  source: CanvasNode,
  target: CanvasNode,
  existingEdges: CanvasEdge[],
): CanvasInputRole | null {
  if (source.type === 'note' && target.type === 'script_v2') {
    return 'script_context'
  }
  if (source.type === 'script_v2' && target.type === 'script_v2') {
    return 'script_context'
  }
  if (
    source.type === 'script_v2' &&
    (target.type === 'image_v2' || target.type === 'video_v2')
  ) {
    return 'script_context'
  }
  if (
    (isMediaImageNode(source) || isMediaVideoNode(source) || isMediaAudioNode(source)) &&
    target.type === 'script_v2'
  ) {
    return 'reference'
  }
  if (
    (isMediaVideoNode(source) || isMediaImageNode(source) || isMediaAudioNode(source)) &&
    target.type === 'clip_editor_v2'
  ) {
    return 'clip_track'
  }
  if (isMediaAudioNode(source) && target.type === 'video_v2') {
    return 'reference_audio'
  }
  if (source.type === 'note' || target.type === 'note') return null
  if (isMediaImageNode(source) && target.type === 'image_v2') {
    return 'reference'
  }
  if (isMediaImageNode(source) && target.type === 'video_v2') {
    const hasFirst = existingEdges.some(
      (e) => e.target === target.id && e.input_role === 'first_frame',
    )
    if (!hasFirst) return 'first_frame'
    const hasLast = existingEdges.some(
      (e) => e.target === target.id && e.input_role === 'last_frame',
    )
    if (!hasLast) return 'last_frame'
    return 'reference_image'
  }
  if (isMediaVideoNode(source) && target.type === 'video_v2') {
    return 'reference_video'
  }
  return null
}

const EDGE_ROLE_LABELS: Record<CanvasInputRole, string> = {
  prompt: '提示词',
  reference: '参考图引用',
  first_frame: '首帧图生视频',
  last_frame: '尾帧引用',
  reference_image: '参考图',
  reference_video: '参考视频',
  reference_audio: '参考音频',
  result: '生成输出',
  script_context: '剧本文本引导',
  clip_track: '载入剪辑轨道',
}

type WireConnectCheck =
  | { ok: true; role: CanvasInputRole; roleLabel: string }
  | { ok: false; reason: string }

/**
 * Evaluate whether dragging a reference wire from `source` onto `target` is legally connectable
 * under both UX semantics and Go backend `ValidateDocument` / `ValidateMutation`.
 */
function canConnectCanvasNodes(
  source: CanvasNode,
  target: CanvasNode,
  allNodes: CanvasNode[],
  existingEdges: CanvasEdge[],
): WireConnectCheck {
  if (source.id === target.id) {
    return { ok: false, reason: '不能将节点连接到自身' }
  }
  const sourceNeedsAsset =
    source.type === 'image_v2' ||
    source.type === 'video_v2' ||
    source.type === 'audio_v2' ||
    source.type === 'audio'
  if (sourceNeedsAsset && !source.asset_id) {
    return { ok: false, reason: '请先完成该上游节点的素材生成或加载，再将其连接至下游组件' }
  }
  const allowedSources = new Set([
    'image_v2',
    'video_v2',
    'audio_v2',
    'audio',
    'note',
    'script_v2',
  ])
  const allowedTargets = new Set([
    'image_v2',
    'video_v2',
    'script_v2',
    'clip_editor_v2',
  ])
  if (!allowedSources.has(source.type)) {
    return { ok: false, reason: '该上游节点不支持新建连线' }
  }
  if (!allowedTargets.has(target.type)) {
    return { ok: false, reason: '该目标组件不支持引用连线输入' }
  }
  if (
    (target.type === 'image_v2' || target.type === 'video_v2') &&
    Boolean(target.asset_id)
  ) {
    return {
      ok: false,
      reason: '目标组件已生成成片，请连入未生成的创作节点或拖至空白处新建节点',
    }
  }
  if (existingEdges.some((ed) => ed.source === source.id && ed.target === target.id)) {
    return { ok: false, reason: '这两个组件之间已存在引用连线' }
  }
  if (hasTopologicalCycle(existingEdges, source.id, target.id)) {
    return { ok: false, reason: '无法创建环形依赖连线' }
  }
  const role = pickLegalEdgeRole(source, target, existingEdges)
  if (!role) {
    return { ok: false, reason: '该两个元素类型不支持建立引用连线' }
  }
  if (source.asset_id && (target.type === 'image_v2' || target.type === 'video_v2')) {
    const nodesById = new Map(allNodes.map((n) => [n.id, n]))
    const dupAssetOnRole = existingEdges.some((ed) => {
      if (ed.target !== target.id || ed.input_role !== role) return false
      const existingSrc = nodesById.get(ed.source)
      return Boolean(existingSrc?.asset_id && existingSrc.asset_id === source.asset_id)
    })
    if (dupAssetOnRole) {
      return { ok: false, reason: '该参考素材已连接至目标组件，无需重复引用' }
    }
  }
  return {
    ok: true,
    role,
    roleLabel: EDGE_ROLE_LABELS[role] || '参考引用',
  }
}

/**
 * StudioInfiniteCanvas — LibTV-Grade Frameless 120fps Infinite Creative Canvas
 *
 * Key Architecture:
 * 1. Frameless Equal-Scale Elements (`computeFramelessNodeSize`: short-edge 320px, max long-edge 576px,
 *    floating inverse-zoom-clamped title header above, rounded-2xl media body below, zero leaf resize handles).
 * 2. Double-Click Smooth Animated Camera Focus onto any element (and toggle back to overview).
 * 3. Node Grouping & Pipeline Zones (`CanvasGroup`: marquee selection, 10 hex color themes, grid/row/col
 *    arrangement, whole-group lockstep 120fps dragging, inline rename, batch group execution).
 * 4. Contextual Floating Menus:
 *    - Completed Element -> `CompletedNodeFloatingToolbar` (`AI 辅助推演`, `元素编辑`, `变高清`, `多角度`, `风格切分`, `转视频`, `详情`, `下载`, `灯箱`, `删除`)
 *    - Uncreated Element -> `CanvasCreationChecklist` (`风格/配色/构图`, `+上传`, `资产参考`, `@1/@2`, 模型与规格矩阵胶囊, `中英润色`, `高级设置`, `⚡积分 · 生成`)
 * 5. 120fps Zero-React-Rerender Gesture Engine:
 *    - GPU `<svg><pattern>` dot-grid (`dotPatternRef` updated via `rAF`, zero full-screen `radial-gradient` CPU repaint).
 *    - Imperative `cameraRef` + `worldLayerRef` + `<canvas>` hardware minimap during pan/wheel-zoom.
 *    - Imperative `nodeElsRef` + `groupElsRef` + `edgeElsRef` `translate3d` & SVG `d` updates during drag,
 *      committing React state once on `pointerup`.
 */
export function StudioInfiniteCanvas({
  canvasID,
  onBack,
}: {
  canvasID: string
  onBack: () => void
}) {
  const app = useApp()
  const appRef = useRef(app)
  appRef.current = app
  const projects = useProjects()
  const token = app.session?.token

  const containerRef = useRef<HTMLDivElement | null>(null)
  const worldLayerRef = useRef<HTMLDivElement | null>(null)
  const dotPatternRef = useRef<SVGPatternElement | null>(null)
  const zoomReadoutRef = useRef<HTMLSpanElement | null>(null)
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const liveWirePathRef = useRef<SVGPathElement | null>(null)

  const nodeElsRef = useRef<Map<string, HTMLDivElement>>(new Map())
  const groupElsRef = useRef<Map<string, HTMLDivElement>>(new Map())
  const edgeElsRef = useRef<Map<string, EdgeDomRefs>>(new Map())

  /* ---------------- 1. Document, History & Cloud Sync State ---------------- */
  const [canvasMeta, setCanvasMeta] = useState<CreativeCanvas | null>(null)
  const [titleInput, setTitleInput] = useState('')
  const [projectCanvases, setProjectCanvases] = useState<CreativeCanvas[]>([])
  const [switcherOpen, setSwitcherOpen] = useState(false)

  const [doc, setDoc] = useState<CanvasDocument>(() =>
    normalizeCanvasDocument({
      viewport: { x: 100, y: 110, zoom: 0.95 },
      nodes: [],
      edges: [],
      groups: [],
    }),
  )
  const [past, setPast] = useState<CanvasDocument[]>([])
  const [future, setFuture] = useState<CanvasDocument[]>([])
  const pastRef = useRef<CanvasDocument[]>([])
  const futureRef = useRef<CanvasDocument[]>([])
  const latestDocRef = useRef(doc)
  const attemptedUnplacedRunIdsRef = useRef<Set<string>>(new Set())
  const seenAttachedRunIdsRef = useRef<Set<string>>(new Set())

  // Live 120fps camera state (mutated imperatively during pan/wheel/animation)
  const cameraRef = useRef<CanvasViewport>({ x: 100, y: 110, zoom: 0.95 })
  const cameraAnimRafRef = useRef<number | null>(null)
  const wheelIdleTimerRef = useRef<number | null>(null)
  const previousOverviewCamRef = useRef<{ nodeId: string; cam: CanvasViewport } | null>(null)
  // Bumped once when pan/zoom settles so screen-space floating menus snap cleanly
  const [cameraEpoch, setCameraEpoch] = useState(0)

  const [loading, setLoading] = useState(true)
  const [syncState, setSyncState] = useState<'synced' | 'saving' | 'error'>('synced')
  const [imgCap, setImgCap] = useState<Capability | null>(null)
  const [vidCap, setVidCap] = useState<VideoCapability | null>(null)
  const [runs, setRuns] = useState<CanvasRun[]>([])
  const [hydratedAssets, setHydratedAssets] = useState<Record<string, HydratedAssetView>>({})
  const hydratedAssetsRef = useRef(hydratedAssets)
  hydratedAssetsRef.current = hydratedAssets

  /* ---------------- 2. Selection, Rail, HUD & Gesture State ---------------- */
  const [cursorMode, setCursorMode] = useState<'pan_select' | 'marquee'>('pan_select')
  const [spaceDown, setSpaceDown] = useState(false)
  const [isGestureActive, setIsGestureActive] = useState(false)

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([])
  const selectedNodeIdsRef = useRef<string[]>([])
  selectedNodeIdsRef.current = selectedNodeIds
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [editingNodeTitleId, setEditingNodeTitleId] = useState<string | null>(null)
  const [editingGroupTitleId, setEditingGroupTitleId] = useState<string | null>(null)

  const [leftPanel, setLeftPanel] = useState<null | 'outline' | 'add' | 'shortcuts'>(null)
  const [showEdges, setShowEdges] = useState(true)
  const [showMinimap, setShowMinimap] = useState(true)
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false)
  const [autoLinkEnabled, setAutoLinkEnabled] = useState(true)

  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(
    null,
  )

  // Port drag & drop-to-spawn menu + Right-click Node Context Menu
  const [portSpawnMenu, setPortSpawnMenu] = useState<{
    screenX: number
    screenY: number
    worldX: number
    worldY: number
    sourceNodeId?: string
    wireStartWorld?: { x: number; y: number }
  } | null>(null)
  const [nodeContextMenu, setNodeContextMenu] = useState<{
    nodeId: string
    screenX: number
    screenY: number
  } | null>(null)

  // Modals: Asset Picker, Lightbox, Unified Inspector, Storyboard Studio, Clip Editor
  const [assetPickerMode, setAssetPickerMode] = useState<
    | null
    | { kind: 'place'; worldX?: number; worldY?: number }
    | { kind: 'reference'; targetNodeId: string }
    | { kind: 'audio_node'; targetNodeId: string }
    | { kind: 'script_asset'; scriptNodeId: string; scriptAssetId: string }
    | { kind: 'clip_editor'; clipEditorNodeId: string }
  >(null)
  const [openStoryboardNodeId, setOpenStoryboardNodeId] = useState<string | null>(null)
  const [openClipEditorNodeId, setOpenClipEditorNodeId] = useState<string | null>(null)
  const [generatingScriptNodeId, setGeneratingScriptNodeId] = useState<string | null>(null)
  const [generatingScriptAssetIds, setGeneratingScriptAssetIds] = useState<Set<string>>(
    () => new Set(),
  )
  const [uploadingAudioNodeId, setUploadingAudioNodeId] = useState<string | null>(null)
  const [lightboxSlides, setLightboxSlides] = useState<{
    slides: StudioLightboxSlide[]
    index: number
  } | null>(null)
  const [inspectorRecord, setInspectorRecord] = useState<StudioInspectorRecord | null>(null)

  // Node Generation & Quote State
  const activeRunNodesSeenRef = useRef<Set<string>>(new Set())
  const notifiedFailedRunIdsRef = useRef<Set<string>>(new Set())
  const [revealingNodeIds, setRevealingNodeIds] = useState<Record<string, boolean>>({})
  const [nodeQuote, setNodeQuote] = useState<{
    nodeId: string
    points: string
    quoteToken?: string
  } | null>(null)
  const [estimatingQuote, setEstimatingQuote] = useState(false)
  const [generatingNodeId, setGeneratingNodeId] = useState<string | null>(null)
  const [cancellingRunIds, setCancellingRunIds] = useState<Set<string>>(() => new Set())
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now())
  const [uploadingRef, setUploadingRef] = useState(false)

  // Live Wire-Drag Magnetic Target Highlight State (lights up hovered connectable node before release)
  const [connectableTarget, setConnectableTarget] = useState<{
    nodeId: string
    roleLabel: string
  } | null>(null)
  const hoveredConnectableRef = useRef<{
    nodeId: string
    role: CanvasInputRole
    roleLabel: string
  } | null>(null)

  /* ---------------- 3. Frameless Equal-Scale Node Size Lookup ---------------- */
  const getNodeFramelessSize = useCallback((node: CanvasNode): { width: number; height: number } => {
    const hydrated = node.asset_id ? hydratedAssetsRef.current[node.asset_id]?.asset : undefined
    const payload = asRecord(node.payload)
    const draft = asRecord(payload.draft)
    const natW = hydrated?.width || Number(payload.width || 0) || undefined
    const natH = hydrated?.height || Number(payload.height || 0) || undefined
    return computeFramelessNodeSize({
      nodeType: node.type,
      naturalWidth: natW,
      naturalHeight: natH,
      aspectRatio: String(draft.aspect_ratio || (isMediaVideoNode(node) ? '16:9' : '16:9')),
    })
  }, [])

  /* ---------------- 4. Hardware 2D Minimap & Imperative Camera Engine ---------------- */
  const drawMinimap = useCallback(() => {
    const cvs = minimapCanvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    const mapW = 176
    const mapH = 112
    if (cvs.width !== mapW * dpr || cvs.height !== mapH * dpr) {
      cvs.width = mapW * dpr
      cvs.height = mapH * dpr
    }
    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, mapW, mapH)

    const currentDoc = latestDocRef.current
    const nodes = currentDoc.nodes
    if (!nodes.length) {
      ctx.restore()
      return
    }

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of nodes) {
      const sz = getNodeFramelessSize(n)
      minX = Math.min(minX, n.position.x)
      minY = Math.min(minY, n.position.y)
      maxX = Math.max(maxX, n.position.x + sz.width)
      maxY = Math.max(maxY, n.position.y + sz.height)
    }
    const pad = 320
    minX -= pad
    minY -= pad
    maxX += pad
    maxY += pad
    const spanW = Math.max(1000, maxX - minX)
    const spanH = Math.max(680, maxY - minY)
    const scale = Math.min(mapW / spanW, mapH / spanH)
    const ox = (mapW - spanW * scale) / 2
    const oy = (mapH - spanH * scale) / 2

    // Groups
    for (const g of currentDoc.groups ?? []) {
      const b = computeGroupBounds(g, nodes, getNodeFramelessSize)
      if (!b) continue
      const meta = groupColorMeta(g.background)
      ctx.fillStyle = meta.bg
      ctx.strokeStyle = meta.border
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(
        ox + (b.x - minX) * scale,
        oy + (b.y - minY) * scale,
        Math.max(8, b.width * scale),
        Math.max(6, b.height * scale),
        3,
      )
      ctx.fill()
      ctx.stroke()
    }

    // Nodes
    for (const n of nodes) {
      const sz = getNodeFramelessSize(n)
      const nx = ox + (n.position.x - minX) * scale
      const ny = oy + (n.position.y - minY) * scale
      const nw = Math.max(6, sz.width * scale)
      const nh = Math.max(5, sz.height * scale)
      ctx.fillStyle = selectedNodeIdsRef.current.includes(n.id)
        ? '#f59e0b'
        : isMediaVideoNode(n)
          ? 'rgba(34, 211, 238, 0.72)'
          : n.asset_id
            ? 'rgba(226, 232, 240, 0.72)'
            : 'rgba(148, 163, 184, 0.42)'
      ctx.beginPath()
      ctx.roundRect(nx, ny, nw, nh, 2)
      ctx.fill()
    }

    // Current Viewport Window Box
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect) {
      const cam = cameraRef.current
      const vx = -cam.x / cam.zoom
      const vy = -cam.y / cam.zoom
      const vw = rect.width / cam.zoom
      const vh = rect.height / cam.zoom
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)'
      ctx.lineWidth = 1.25
      ctx.strokeRect(
        ox + (vx - minX) * scale,
        oy + (vy - minY) * scale,
        vw * scale,
        vh * scale,
      )
    }

    ctx.restore()
  }, [getNodeFramelessSize])

  const applyCameraToDOM = useCallback(
    (cam: CanvasViewport, isMoving = true) => {
      cameraRef.current = cam
      if (worldLayerRef.current) {
        if (isMoving) {
          worldLayerRef.current.style.willChange = 'transform'
          worldLayerRef.current.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.zoom})`
        } else {
          // Dropping 3D compositing promotion & will-change forces Chromium/WebKit to re-rasterize
          // all vector fonts, SVGs, borders, and rounded corners at crisp native DPR * zoom!
          const rx = Math.round(cam.x * 10) / 10
          const ry = Math.round(cam.y * 10) / 10
          worldLayerRef.current.style.willChange = 'auto'
          worldLayerRef.current.style.transform = `translate(${rx}px, ${ry}px) scale(${cam.zoom})`
        }
      }
      if (containerRef.current) {
        containerRef.current.style.setProperty('--canvas-zoom', String(cam.zoom))
      }
      if (dotPatternRef.current) {
        dotPatternRef.current.setAttribute(
          'patternTransform',
          `translate(${cam.x} ${cam.y}) scale(${cam.zoom})`,
        )
      }
      if (zoomReadoutRef.current) {
        zoomReadoutRef.current.textContent = `${Math.round(cam.zoom * 100)}%`
      }
      drawMinimap()
    },
    [drawMinimap],
  )

  const syncCoordinatorEntryRef = useRef<{
    canvasID: string
    coordinator: ReturnType<typeof createStudioCanvasSyncCoordinator>
  } | null>(null)

  const getSyncCoordinator = useCallback(() => {
    if (syncCoordinatorEntryRef.current?.canvasID === canvasID) {
      return syncCoordinatorEntryRef.current.coordinator
    }
    syncCoordinatorEntryRef.current?.coordinator.dispose()
    const coordinator = createStudioCanvasSyncCoordinator({
      initialDoc: latestDocRef.current,
      initialRevision: 1,
      debounceMs: 600,
      normalizeDoc: (raw) => {
        const norm = normalizeCanvasDocument(raw)
        if (!Array.isArray(norm.groups)) norm.groups = []
        return norm
      },
      getLiveViewport: () => ({ ...cameraRef.current }),
      onMergedDocument: (mergedDoc) => {
        latestDocRef.current = mergedDoc
        setDoc(mergedDoc)
        const nextPast = rebaseUndoHistoryWithAttachedAssets(pastRef.current, mergedDoc)
        if (nextPast !== pastRef.current) {
          pastRef.current = nextPast
          setPast(nextPast)
        }
        const nextFuture = rebaseUndoHistoryWithAttachedAssets(futureRef.current, mergedDoc)
        if (nextFuture !== futureRef.current) {
          futureRef.current = nextFuture
          setFuture(nextFuture)
        }
      },
      onSyncStateChange: (nextState) => {
        setSyncState(nextState)
      },
      onCanvasMetaSaved: (saved) => {
        setCanvasMeta(saved)
      },
      transport: {
        getCanvas: () => userApi.getCanvas(canvasID),
        saveDocument: (expectedRev, documentToSave) =>
          userApi.saveCanvasDocument(canvasID, expectedRev, documentToSave),
      },
    })
    syncCoordinatorEntryRef.current = { canvasID, coordinator }
    return coordinator
  }, [canvasID])

  const syncCameraToReactState = useCallback(() => {
    const cam = { ...cameraRef.current }
    applyCameraToDOM(cam, false)
    const next = { ...latestDocRef.current, viewport: cam }
    latestDocRef.current = next
    getSyncCoordinator().applyLocalDocument(next, { scheduleRemoteSave: false })
    setDoc(next)
    setCameraEpoch((c) => c + 1)
  }, [applyCameraToDOM, getSyncCoordinator])

  const animateCameraTo = useCallback(
    (target: CanvasViewport, durationMs = 300) => {
      if (cameraAnimRafRef.current) cancelAnimationFrame(cameraAnimRafRef.current)
      const start = { ...cameraRef.current }
      const t0 = performance.now()

      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / durationMs)
        const ease = 1 - Math.pow(1 - p, 3)
        const curr: CanvasViewport = {
          x: start.x + (target.x - start.x) * ease,
          y: start.y + (target.y - start.y) * ease,
          zoom: clampCanvasZoom(start.zoom + (target.zoom - start.zoom) * ease),
        }
        applyCameraToDOM(curr)
        if (p < 1) {
          cameraAnimRafRef.current = requestAnimationFrame(tick)
        } else {
          cameraAnimRafRef.current = null
          syncCameraToReactState()
        }
      }
      cameraAnimRafRef.current = requestAnimationFrame(tick)
    },
    [applyCameraToDOM, syncCameraToReactState],
  )

  useEffect(() => {
    drawMinimap()
  }, [doc.nodes, doc.groups, selectedNodeIds, showMinimap, drawMinimap])

  // Clear any temporary imperative drag `transform` / `willChange` atomically in the exact commit paint frame!
  useLayoutEffect(() => {
    for (const el of nodeElsRef.current.values()) {
      if (el.style.transform) el.style.transform = ''
      if (el.style.willChange) el.style.willChange = ''
    }
    for (const el of groupElsRef.current.values()) {
      if (el.style.transform) el.style.transform = ''
      if (el.style.willChange) el.style.willChange = ''
    }
  }, [doc.nodes, doc.groups])

  /* ---------------- 5. Load Canvas, Project Siblings, Capabilities & Runs ---------------- */
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void Promise.all([
      userApi.getCanvas(canvasID),
      userApi.getCapabilities().catch(() => null),
      userApi.listCanvasRuns(canvasID, true).catch(() => [] as CanvasRun[]),
    ])
      .then(([loadedCanvas, ic, initialRuns]) => {
        if (cancelled) return
        setCanvasMeta(loadedCanvas)
        setTitleInput(loadedCanvas.name)
        const rawNorm = normalizeCanvasDocument(loadedCanvas.document)
        const normalized = sanitizeStudioCanvasGraph(rawNorm, rawNorm.viewport)
        cameraRef.current = { ...normalized.viewport }
        latestDocRef.current = normalized
        setDoc(normalized)
        getSyncCoordinator().resetFromLoadedCanvas(normalized, loadedCanvas.revision)
        setSyncState('synced')
        attemptedUnplacedRunIdsRef.current = new Set()
        seenAttachedRunIdsRef.current = new Set(
          initialRuns.filter((r) => r.status === 'attached').map((r) => r.id),
        )
        pastRef.current = []
        futureRef.current = []
        setPast([])
        setFuture([])
        if (ic) setImgCap(ic)
        notifiedFailedRunIdsRef.current = new Set(
          initialRuns.filter((r) => r.status === 'failed').map((r) => r.id),
        )
        setRuns(initialRuns)
        if (normalized.nodes.length > 0) {
          setSelectedNodeIds([normalized.nodes[normalized.nodes.length - 1].id])
        } else {
          setSelectedNodeIds([])
        }
        setSelectedGroupId(null)
        requestAnimationFrame(() => applyCameraToDOM(normalized.viewport, false))
      })
      .catch((err) => {
        if (!cancelled) {
          appRef.current.notify('error', err instanceof Error ? err.message : '加载创意画布失败')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [applyCameraToDOM, canvasID, getSyncCoordinator])

  useEffect(() => {
    if (!app.featureFlags.video_creation) return
    let cancelled = false
    void userApi
      .getVideoCapabilities()
      .then((vc) => {
        if (!cancelled && vc) setVidCap(vc)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [app.featureFlags.video_creation, canvasID])

  useEffect(() => {
    if (!projects.selectedProjectID) return
    void userApi
      .listCanvases({ project_id: projects.selectedProjectID })
      .then(setProjectCanvases)
      .catch(() => undefined)
  }, [projects.selectedProjectID, canvasID])

  /* ---------------- 6. Cloud Auto-Save & Undo/Redo ---------------- */
  const saveNow = useCallback(
    async (docToSave?: CanvasDocument) => {
      const coordinator = getSyncCoordinator()
      if (docToSave) {
        const sanitized = coordinator.applyLocalDocument(docToSave, { scheduleRemoteSave: true })
        latestDocRef.current = sanitized
        setDoc(sanitized)
      }
      return coordinator.saveNow()
    },
    [getSyncCoordinator],
  )

  useEffect(
    () => () => {
      syncCoordinatorEntryRef.current?.coordinator.dispose()
      if (cameraAnimRafRef.current) cancelAnimationFrame(cameraAnimRafRef.current)
      if (wheelIdleTimerRef.current) window.clearTimeout(wheelIdleTimerRef.current)
    },
    [],
  )

  const commitDocumentMutation = useCallback(
    (mutator: (prev: CanvasDocument) => CanvasDocument, recordUndo = true) => {
      const prev = latestDocRef.current
      const liveCam = { ...cameraRef.current }
      const rawNext = mutator({ ...prev, viewport: liveCam })
      const next = sanitizeStudioCanvasGraph(rawNext, liveCam)
      if (recordUndo) {
        const nextPast = [...pastRef.current.slice(-29), prev]
        pastRef.current = nextPast
        futureRef.current = []
        setPast(nextPast)
        setFuture([])
      }
      latestDocRef.current = next
      setDoc(next)
      getSyncCoordinator().applyLocalDocument(next, { scheduleRemoteSave: true })
    },
    [getSyncCoordinator],
  )

  const handleUndo = useCallback(() => {
    const currPast = pastRef.current
    if (!currPast.length) return
    const previous = currPast[currPast.length - 1]
    const nextPast = currPast.slice(0, -1)
    const nextFuture = [latestDocRef.current, ...futureRef.current]
    pastRef.current = nextPast
    futureRef.current = nextFuture
    setPast(nextPast)
    setFuture(nextFuture)
    cameraRef.current = { ...previous.viewport }
    latestDocRef.current = previous
    setDoc(previous)
    applyCameraToDOM(previous.viewport, false)
    getSyncCoordinator().applyLocalDocument(previous, { scheduleRemoteSave: true })
  }, [applyCameraToDOM, getSyncCoordinator])

  const handleRedo = useCallback(() => {
    const currFuture = futureRef.current
    if (!currFuture.length) return
    const next = currFuture[0]
    const nextFuture = currFuture.slice(1)
    const nextPast = [...pastRef.current, latestDocRef.current]
    pastRef.current = nextPast
    futureRef.current = nextFuture
    setPast(nextPast)
    setFuture(nextFuture)
    cameraRef.current = { ...next.viewport }
    latestDocRef.current = next
    setDoc(next)
    applyCameraToDOM(next.viewport, false)
    getSyncCoordinator().applyLocalDocument(next, { scheduleRemoteSave: true })
  }, [applyCameraToDOM, getSyncCoordinator])

  const commitCanvasRename = async () => {
    if (!canvasMeta) return
    const trimmed = titleInput.trim()
    if (!trimmed || trimmed === canvasMeta.name) {
      setTitleInput(canvasMeta.name)
      return
    }
    try {
      const updated = await userApi.renameCanvas(
        canvasMeta.id,
        trimmed,
        canvasMeta.metadata_version,
      )
      setCanvasMeta(updated)
      setTitleInput(updated.name)
      setProjectCanvases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      app.notify('success', '画布名称已保存')
    } catch (err) {
      setTitleInput(canvasMeta.name)
      app.notify('error', err instanceof Error ? err.message : '重命名画布失败')
    }
  }

  /* ---------------- 7. Progressive Asset Hydration (Thumbnail First -> Preview) ---------------- */
  const hydratingAssetIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    const referencedIds = new Set<string>()
    for (const n of doc.nodes) {
      if (n.asset_id) referencedIds.add(n.asset_id)
      if (n.type === 'script_v2') {
        const sp = normalizeScriptPayload(asRecord(n.payload))
        for (const a of sp.assets) {
          if (a.asset_id) referencedIds.add(a.asset_id)
        }
      } else if (n.type === 'clip_editor_v2') {
        const p = asRecord(n.payload)
        for (const c of (Array.isArray(p.clips) ? p.clips : []) as TimelineVideoClip[]) {
          if (c.asset_id) referencedIds.add(c.asset_id)
        }
        for (const ac of (Array.isArray(p.audio_clips) ? p.audio_clips : []) as TimelineAudioClip[]) {
          if (ac.asset_id) referencedIds.add(ac.asset_id)
        }
      }
    }
    const assetIds = Array.from(referencedIds).filter(
      (id) => !hydratedAssets[id] && !hydratingAssetIdsRef.current.has(id),
    )
    if (!assetIds.length) return

    for (const aid of assetIds) {
      hydratingAssetIdsRef.current.add(aid)
      void (async () => {
        try {
          for (let attempt = 0; attempt < 10; attempt += 1) {
            const asset = await userApi.getMediaAsset(aid)
            const isVid = asset.media_type === 'video'
            const isAud = asset.media_type === 'audio'

            if (isAud) {
              const [prevRes, contentRes, waveRes] = await Promise.allSettled([
                userApi.getMediaAssetAccess(aid, 'preview'),
                userApi.getMediaAssetAccess(aid, 'content'),
                userApi.getMediaAssetAccess(aid, 'waveform'),
              ])
              const contentUrl =
                contentRes.status === 'fulfilled'
                  ? userApi.mediaAssetUrl(contentRes.value.url, token)
                  : ''
              const previewUrl =
                prevRes.status === 'fulfilled'
                  ? userApi.mediaAssetUrl(prevRes.value.url, token)
                  : contentUrl
              const posterUrl =
                waveRes.status === 'fulfilled'
                  ? userApi.mediaAssetUrl(waveRes.value.url, token)
                  : ''
              if (previewUrl || contentUrl || asset.status === 'failed' || attempt === 9) {
                setHydratedAssets((curr) => ({
                  ...curr,
                  [aid]: {
                    asset,
                    thumbUrl: posterUrl,
                    previewUrl: contentUrl || previewUrl,
                    contentUrl: contentUrl || previewUrl,
                    posterUrl,
                  },
                }))
                break
              }
              await new Promise((r) => window.setTimeout(r, 1000))
              continue
            }

            const [thumbRes, prevRes, contentRes, postRes] = await Promise.allSettled([
              !isVid
                ? userApi.getMediaAssetAccess(aid, 'thumbnail')
                : Promise.reject(new Error('skip')),
              userApi.getMediaAssetAccess(aid, 'preview'),
              userApi.getMediaAssetAccess(aid, 'content'),
              isVid
                ? userApi.getMediaAssetAccess(aid, 'poster')
                : Promise.reject(new Error('skip')),
            ])
            const contentUrl =
              contentRes.status === 'fulfilled'
                ? userApi.mediaAssetUrl(contentRes.value.url, token)
                : ''
            const previewUrl =
              prevRes.status === 'fulfilled'
                ? userApi.mediaAssetUrl(prevRes.value.url, token)
                : contentUrl
            const posterUrl =
              postRes.status === 'fulfilled'
                ? userApi.mediaAssetUrl(postRes.value.url, token)
                : ''
            // Never fall back a video's `thumbUrl` to its `.mp4` `previewUrl`/`contentUrl`,
            // otherwise `<img src={thumbUrl}>` renders a broken-image icon!
            const thumbUrl = isVid
              ? posterUrl
              : thumbRes.status === 'fulfilled'
                ? userApi.mediaAssetUrl(thumbRes.value.url, token)
                : previewUrl || contentUrl

            if (contentUrl || previewUrl || thumbUrl || asset.status === 'failed' || attempt === 9) {
              setHydratedAssets((curr) => ({
                ...curr,
                [aid]: {
                  asset,
                  thumbUrl,
                  previewUrl: previewUrl || contentUrl,
                  contentUrl: contentUrl || previewUrl,
                  posterUrl,
                },
              }))
              break
            }
            // Newly persisted video/image (`ready_original` -> `ready`) may need ~1s before `/access` opens
            await new Promise((r) => window.setTimeout(r, 1200))
          }
        } catch {
          // ignore unavailable asset
        } finally {
          hydratingAssetIdsRef.current.delete(aid)
        }
      })()
    }
  }, [doc.nodes, hydratedAssets, token])

  /* ---------------- 8. Poll Active Canvas Runs & Blur-to-Sharp Reveal ---------------- */
  const activeRunByNodeId = useMemo(() => {
    const m = new Map<string, CanvasRun>()
    for (const r of runs) {
      if (ACTIVE_RUN_SET.has(r.status) && !m.has(r.node_id)) {
        m.set(r.node_id, r)
      }
    }
    return m
  }, [runs])

  const activeRunNodeIdSet = useMemo(() => {
    const s = new Set<string>()
    for (const r of runs) {
      if (ACTIVE_RUN_SET.has(r.status)) {
        s.add(r.node_id)
        activeRunNodesSeenRef.current.add(r.node_id)
      }
    }
    return s
  }, [runs])

  useEffect(() => {
    if (activeRunNodeIdSet.size === 0) return undefined
    setNowTickMs(Date.now())
    const tick = window.setInterval(() => {
      setNowTickMs(Date.now())
    }, 1000)
    return () => window.clearInterval(tick)
  }, [activeRunNodeIdSet.size])

  useEffect(() => {
    const hadActiveAtStart = runs.some((r) => ACTIVE_RUN_SET.has(r.status))
    const hasRecoverableUnplaced = runs.some((r) =>
      shouldAttemptUnplacedRunRecovery(r, attemptedUnplacedRunIdsRef.current),
    )
    if (!hadActiveAtStart && !hasRecoverableUnplaced) return undefined

    let cancelled = false
    let pollBusy = false

    const timer = window.setInterval(async () => {
      if (pollBusy || cancelled) return
      pollBusy = true
      try {
        const updatedRuns = await userApi.listCanvasRuns(canvasID, true)
        if (cancelled) return

        for (const terminalRun of updatedRuns) {
          if (
            (terminalRun.status === 'failed' || terminalRun.status === 'canceled') &&
            activeRunNodesSeenRef.current.has(terminalRun.node_id)
          ) {
            activeRunNodesSeenRef.current.delete(terminalRun.node_id)
          }
          if (
            terminalRun.status === 'failed' &&
            !notifiedFailedRunIdsRef.current.has(terminalRun.id)
          ) {
            notifiedFailedRunIdsRef.current.add(terminalRun.id)
            appRef.current.notify(
              'error',
              terminalRun.error_message || '画布节点生成失败，请检查模型参数或输入素材后重试',
            )
          }
        }

        const newlyAttachedIds = collectNewlyAttachedRunIds(
          updatedRuns,
          seenAttachedRunIdsRef.current,
        )
        for (const attachedId of newlyAttachedIds) {
          seenAttachedRunIdsRef.current.add(attachedId)
        }

        const recoverableUnplaced = updatedRuns.filter((r) =>
          shouldAttemptUnplacedRunRecovery(r, attemptedUnplacedRunIdsRef.current),
        )
        for (const u of recoverableUnplaced) {
          attemptedUnplacedRunIdsRef.current.add(u.id)
        }

        const runsMap = new Map(updatedRuns.map((r) => [r.id, r]))
        const stillActive = updatedRuns.some((r) => ACTIVE_RUN_SET.has(r.status))
        const shouldReconcileDocument =
          newlyAttachedIds.length > 0 ||
          recoverableUnplaced.length > 0 ||
          (hadActiveAtStart && !stillActive)

        if (shouldReconcileDocument) {
          let attachedUnplacedCount = 0
          const completedScriptAssetIds: string[] = []

          const mergedDoc = await getSyncCoordinator().enqueueRemoteOperation(
            async ({ reconcileFromRemoteNow, getLatestDocument }) => {
              if (recoverableUnplaced.length > 0) {
                const rect = containerRef.current?.getBoundingClientRect()
                const cam = cameraRef.current
                const fallbackCenter = {
                  x: rect ? (rect.width * 0.5 - cam.x) / cam.zoom - 160 : 220,
                  y: rect ? (rect.height * 0.5 - cam.y) / cam.zoom - 120 : 180,
                }
                for (const [idx, u] of recoverableUnplaced.entries()) {
                  const recoveryPos = computeUnplacedRecoveryPosition({
                    runNodeId: u.node_id,
                    doc: getLatestDocument(),
                    getNodeSize: getNodeFramelessSize,
                    fallbackCenter,
                    indexOffset: idx,
                  })
                  const attached = await userApi
                    .attachCanvasRun(canvasID, u.id, recoveryPos)
                    .catch(() => null)
                  if (attached) {
                    runsMap.set(attached.id, attached)
                    if (attached.status === 'attached') {
                      seenAttachedRunIdsRef.current.add(attached.id)
                      attachedUnplacedCount += 1
                    }
                  }
                }
              }

              // Reconcile remote document progressively whenever any run newly attached, unplaced run recovered, or batch settled
              if (
                !(
                  newlyAttachedIds.length > 0 ||
                  (hadActiveAtStart && !stillActive) ||
                  attachedUnplacedCount > 0
                )
              ) {
                return getLatestDocument()
              }

              return reconcileFromRemoteNow((candidateDoc) => {
                const nodesById = new Map(candidateDoc.nodes.map((n) => [n.id, n]))
                let scriptAssetsSynced = false
                const nextEdges = [...candidateDoc.edges]
                const nextNodes = candidateDoc.nodes.map((n) => {
                  if (n.type !== 'script_v2') return n
                  const sp = normalizeScriptPayload(asRecord(n.payload))
                  let changed = false
                  const updatedAssets = sp.assets.map((sa) => {
                    if (sa.canvas_node_id) {
                      const linkedNode = nodesById.get(sa.canvas_node_id)
                      if (linkedNode?.asset_id && sa.asset_id !== linkedNode.asset_id) {
                        changed = true
                        scriptAssetsSynced = true
                        completedScriptAssetIds.push(sa.id)
                        const hasWire = nextEdges.some(
                          (ed) => ed.source === linkedNode.id && ed.target === n.id,
                        )
                        if (!hasWire) {
                          nextEdges.push({
                            id: `edge_${crypto.randomUUID().slice(0, 8)}`,
                            source: linkedNode.id,
                            target: n.id,
                            input_role: 'reference',
                            ordinal: nextEdges.filter((ed) => ed.target === n.id).length,
                          })
                        }
                        return { ...sa, asset_id: linkedNode.asset_id }
                      }
                    }
                    return sa
                  })
                  if (!changed) return n
                  return {
                    ...n,
                    payload: {
                      ...asRecord(n.payload),
                      assets: updatedAssets,
                    },
                  }
                })
                return {
                  doc: scriptAssetsSynced
                    ? { ...candidateDoc, nodes: nextNodes, edges: nextEdges }
                    : candidateDoc,
                  mutated: scriptAssetsSynced,
                }
              })
            },
          )

          if (!cancelled) {
            if (completedScriptAssetIds.length > 0) {
              setGeneratingScriptAssetIds((prev) => {
                const nextSet = new Set(prev)
                completedScriptAssetIds.forEach((id) => nextSet.delete(id))
                return nextSet
              })
            }

            for (const n of mergedDoc.nodes) {
              if (n.asset_id && activeRunNodesSeenRef.current.has(n.id)) {
                activeRunNodesSeenRef.current.delete(n.id)
                setRevealingNodeIds((prev) => ({ ...prev, [n.id]: true }))
                window.setTimeout(() => {
                  setRevealingNodeIds((prev) => {
                    const copy = { ...prev }
                    delete copy[n.id]
                    return copy
                  })
                }, 1450)
              }
            }
            void appRef.current.refreshAccount()
          }
        }

        if (!cancelled) {
          const finalRuns = Array.from(runsMap.values())
          setRuns(finalRuns)
          const hasRemainingWork = finalRuns.some(
            (r) =>
              ACTIVE_RUN_SET.has(r.status) ||
              shouldAttemptUnplacedRunRecovery(r, attemptedUnplacedRunIdsRef.current),
          )
          if (!hasRemainingWork) {
            window.clearInterval(timer)
          }
        }
      } catch {
        // ignore transient poll failure
      } finally {
        pollBusy = false
      }
    }, 2400)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [canvasID, getNodeFramelessSize, getSyncCoordinator, runs])

  /* ---------------- 9. Coordinate Math, 120fps Wheel Zoom & Camera Focus ---------------- */
  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    const cam = cameraRef.current
    const sx = clientX - (rect?.left ?? 0)
    const sy = clientY - (rect?.top ?? 0)
    return {
      x: Math.round((sx - cam.x) / cam.zoom),
      y: Math.round((sy - cam.y) / cam.zoom),
    }
  }, [])

  const worldToScreen = useCallback((wx: number, wy: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    const cam = cameraRef.current
    return {
      x: (rect?.left ?? 0) + cam.x + wx * cam.zoom,
      y: (rect?.top ?? 0) + cam.y + wy * cam.zoom,
    }
  }, [])

  const zoomAtScreenCenter = useCallback(
    (nextZoomRaw: number) => {
      const rect = containerRef.current?.getBoundingClientRect()
      const ax = rect ? rect.width / 2 : 640
      const ay = rect ? rect.height / 2 : 400
      const prev = cameraRef.current
      const nextZoom = clampCanvasZoom(nextZoomRaw)
      const ratio = nextZoom / prev.zoom
      animateCameraTo(
        {
          zoom: nextZoom,
          x: ax - (ax - prev.x) * ratio,
          y: ay - (ay - prev.y) * ratio,
        },
        200,
      )
    },
    [animateCameraTo],
  )

  const fitAllNodes = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect()
    const nodes = latestDocRef.current.nodes
    if (!rect || !nodes.length) {
      animateCameraTo({ x: 100, y: 110, zoom: 1 })
      return
    }
    const bounds = computeNodesBoundingBox(nodes, getNodeFramelessSize, 80)
    if (!bounds) return
    animateCameraTo(cameraForWorldBounds(bounds, rect.width, rect.height, 1.25))
  }, [animateCameraTo, getNodeFramelessSize])

  const focusCameraOnBounds = useCallback(
    (bounds: WorldBounds, toggleKey?: string) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      if (toggleKey && previousOverviewCamRef.current?.nodeId === toggleKey) {
        const backCam = previousOverviewCamRef.current.cam
        previousOverviewCamRef.current = null
        animateCameraTo(backCam, 300)
        return
      }
      if (toggleKey) {
        previousOverviewCamRef.current = { nodeId: toggleKey, cam: { ...cameraRef.current } }
      }
      animateCameraTo(cameraForWorldBounds(bounds, rect.width, rect.height, 1.65), 320)
    },
    [animateCameraTo],
  )

  // Non-passive 120fps Trackpad Pinch-to-Zoom, Two-Finger Pan & Mouse Wheel Zoom
  // Note: `loading` MUST be in dependencies so listeners bind as soon as `containerRef` mounts!
  useEffect(() => {
    if (loading) return undefined
    const el = containerRef.current
    if (!el) return undefined

    let gestureBaseZoom = cameraRef.current.zoom

    const scheduleSettle = () => {
      if (wheelIdleTimerRef.current) window.clearTimeout(wheelIdleTimerRef.current)
      wheelIdleTimerRef.current = window.setTimeout(() => {
        syncCameraToReactState()
      }, 120)
    }

    const onWheel = (e: WheelEvent) => {
      const isPinchOrMetaZoom = e.ctrlKey || e.metaKey
      const inHud = Boolean((e.target as HTMLElement | null)?.closest?.('[data-canvas-hud]'))

      // ALWAYS intercept trackpad pinch (`e.ctrlKey`) even over floating HUDs so browser page zoom never triggers!
      if (!isPinchOrMetaZoom && inHud) {
        return
      }
      e.preventDefault()

      if (cameraAnimRafRef.current) {
        cancelAnimationFrame(cameraAnimRafRef.current)
        cameraAnimRafRef.current = null
      }

      const rect = el.getBoundingClientRect()
      const sx = e.clientX - rect.left
      const sy = e.clientY - rect.top
      const prev = cameraRef.current

      if (isPinchOrMetaZoom) {
        const gain = Math.abs(e.deltaY) < 42 ? 0.011 : 0.0028
        const factor = Math.exp(-e.deltaY * gain)
        const nextZoom = clampCanvasZoom(prev.zoom * factor)
        const ratio = nextZoom / prev.zoom
        applyCameraToDOM(
          {
            zoom: nextZoom,
            x: sx - (sx - prev.x) * ratio,
            y: sy - (sy - prev.y) * ratio,
          },
          true,
        )
        scheduleSettle()
        return
      }

      // Two-finger horizontal trackpad drag or Shift+Wheel -> smooth 2D canvas pan
      if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 1)) {
        applyCameraToDOM(
          {
            zoom: prev.zoom,
            x: prev.x - (e.deltaX || e.deltaY),
            y: prev.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY),
          },
          true,
        )
        scheduleSettle()
        return
      }

      // Standard mouse wheel / vertical zoom around cursor
      const factor = Math.exp(-e.deltaY * 0.0019)
      const nextZoom = clampCanvasZoom(prev.zoom * factor)
      const ratio = nextZoom / prev.zoom
      applyCameraToDOM(
        {
          zoom: nextZoom,
          x: sx - (sx - prev.x) * ratio,
          y: sy - (sy - prev.y) * ratio,
        },
        true,
      )
      scheduleSettle()
    }

    type WebKitGestureEvent = Event & {
      scale: number
      clientX: number
      clientY: number
    }
    const onGestureStart = (raw: Event) => {
      raw.preventDefault()
      gestureBaseZoom = cameraRef.current.zoom
    }
    const onGestureChange = (raw: Event) => {
      const e = raw as WebKitGestureEvent
      e.preventDefault()
      if (cameraAnimRafRef.current) {
        cancelAnimationFrame(cameraAnimRafRef.current)
        cameraAnimRafRef.current = null
      }
      const rect = el.getBoundingClientRect()
      const sx = (e.clientX || rect.left + rect.width / 2) - rect.left
      const sy = (e.clientY || rect.top + rect.height / 2) - rect.top
      const prev = cameraRef.current
      const nextZoom = clampCanvasZoom(gestureBaseZoom * (e.scale || 1))
      const ratio = nextZoom / prev.zoom
      applyCameraToDOM(
        {
          zoom: nextZoom,
          x: sx - (sx - prev.x) * ratio,
          y: sy - (sy - prev.y) * ratio,
        },
        true,
      )
      scheduleSettle()
    }
    const onGestureEnd = (raw: Event) => {
      raw.preventDefault()
      scheduleSettle()
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', onGestureStart, { passive: false })
    el.addEventListener('gesturechange', onGestureChange, { passive: false })
    el.addEventListener('gestureend', onGestureEnd, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', onGestureStart)
      el.removeEventListener('gesturechange', onGestureChange)
      el.removeEventListener('gestureend', onGestureEnd)
    }
  }, [applyCameraToDOM, loading, syncCameraToReactState])

  /* ---------------- 10. Spawning Frameless Nodes, Branching & Grouping ---------------- */
  const defaultImgModelCode = imgCap?.model_groups[0]?.code ?? ''
  const defaultVidModelCode = vidCap?.model_groups[0]?.code ?? ''

  const spawnFramelessNode = useCallback(
    (options: {
      kind: 'image_v2' | 'video_v2' | 'audio_v2' | 'script_v2' | 'clip_editor_v2' | 'note'
      worldX: number
      worldY: number
      connectFromId?: string
      title?: string
      promptPreset?: string
      draftOverrides?: Record<string, unknown>
    }) => {
      const newId = `node_${crypto.randomUUID().slice(0, 8)}`
      const defaultVidModel = vidCap?.model_groups.find((m) => m.code === defaultVidModelCode)
      const fromNode = options.connectFromId
        ? latestDocRef.current.nodes.find((n) => n.id === options.connectFromId)
        : undefined
      const canWireSource = Boolean(
        fromNode &&
          (fromNode.asset_id || fromNode.type === 'note' || fromNode.type === 'script_v2'),
      )

      const aspectRatio = String(
        options.draftOverrides?.aspect_ratio ||
          (fromNode
            ? asRecord(fromNode.payload?.draft).aspect_ratio || '16:9'
            : '16:9'),
      )

      const size = computeFramelessNodeSize({
        nodeType: options.kind,
        aspectRatio,
      })

      const newNode: CanvasNode =
        options.kind === 'note'
          ? {
              id: newId,
              type: 'note',
              position: { x: Math.round(options.worldX), y: Math.round(options.worldY) },
              size,
              payload: {
                title: options.title || '灵感便签',
                text: options.promptPreset || '',
              },
            }
          : options.kind === 'script_v2'
            ? {
                id: newId,
                type: 'script_v2',
                position: { x: Math.round(options.worldX), y: Math.round(options.worldY) },
                size,
                payload: {
                  title: options.title || '分镜剧本节点',
                  story_text: options.promptPreset || '',
                  template_id: 'anime-drama',
                  target_shot_count: 4,
                  step: 1,
                  shots: [],
                  assets: [],
                  synthesized_bindings: {},
                },
              }
            : options.kind === 'audio_v2'
              ? {
                  id: newId,
                  type: 'audio_v2',
                  position: { x: Math.round(options.worldX), y: Math.round(options.worldY) },
                  size,
                  payload: {
                    title: options.title || '音频节点',
                    draft: {
                      mode: 'bgm',
                      prompt_template: options.promptPreset || '',
                      duration_seconds: 15,
                      ...options.draftOverrides,
                    },
                  },
                }
              : options.kind === 'clip_editor_v2'
                ? {
                    id: newId,
                    type: 'clip_editor_v2',
                    position: { x: Math.round(options.worldX), y: Math.round(options.worldY) },
                    size,
                    payload: {
                      title: options.title || '在线剪辑器',
                      clips: [],
                      audio_clips: [],
                    },
                  }
                : options.kind === 'video_v2'
            ? {
                id: newId,
                type: 'video_v2',
                position: { x: Math.round(options.worldX), y: Math.round(options.worldY) },
                size,
                payload: {
                  title: options.title || 'Video',
                  draft: {
                    route_model_code: defaultVidModelCode,
                    task_type:
                      canWireSource && defaultVidModel?.task_types.includes('image_to_video')
                        ? 'image_to_video'
                        : (defaultVidModel?.defaults.task_type ?? 'text_to_video'),
                    prompt_template: options.promptPreset ?? '',
                    aspect_ratio: aspectRatio,
                    resolution: defaultVidModel?.defaults.resolution ?? '720p',
                    duration_seconds: defaultVidModel?.defaults.duration_seconds ?? 5,
                    audio_mode: 'silent',
                    output_count: 1,
                    ...options.draftOverrides,
                  },
                },
              }
            : {
                id: newId,
                type: 'image_v2',
                position: { x: Math.round(options.worldX), y: Math.round(options.worldY) },
                size,
                payload: {
                  title: options.title || 'Image',
                  draft: {
                    ...buildModelCompatibleDraftPatch(
                      String(options.draftOverrides?.route_model_code || defaultImgModelCode),
                      imgCap,
                      {
                        aspect_ratio: aspectRatio,
                        base_resolution: imgCap?.model_groups[0]?.base_resolution?.[0] || '1k',
                        quality: 'auto',
                        output_format: 'png',
                      },
                      canWireSource,
                    ),
                    task_type: canWireSource ? 'image_edit' : 'text_to_image',
                    prompt_template: options.promptPreset ?? '',
                    output_image_count: 1,
                    ...options.draftOverrides,
                  },
                },
              }

      commitDocumentMutation((prev) => {
        const nextEdges = [...prev.edges]
        if (fromNode && canWireSource && options.kind !== 'note') {
          const role = pickLegalEdgeRole(fromNode, newNode, nextEdges)
          if (role) {
            nextEdges.push({
              id: `edge_${crypto.randomUUID().slice(0, 8)}`,
              source: fromNode.id,
              target: newId,
              input_role: role,
              ordinal: nextEdges.filter((e) => e.target === newId).length,
            })
          }
        }
        return {
          ...prev,
          nodes: [...prev.nodes, newNode],
          edges: nextEdges,
        }
      })

      setSelectedGroupId(null)
      setSelectedEdgeId(null)
      setSelectedNodeIds([newId])
      setPortSpawnMenu(null)
      return newId
    },
    [
      commitDocumentMutation,
      defaultImgModelCode,
      defaultVidModelCode,
      imgCap?.model_groups,
      vidCap?.model_groups,
    ],
  )

  const deleteSelectedElements = useCallback(() => {
    const activeGroup = selectedGroupId
      ? (latestDocRef.current.groups ?? []).find((g) => g.id === selectedGroupId)
      : null
    const targetNodeIds = activeGroup ? activeGroup.node_ids : selectedNodeIds

    if (!targetNodeIds.length && !selectedEdgeId && !selectedGroupId) return
    const delSet = new Set(targetNodeIds)

    commitDocumentMutation((prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => !delSet.has(n.id)),
      edges: prev.edges.filter(
        (e) => e.id !== selectedEdgeId && !delSet.has(e.source) && !delSet.has(e.target),
      ),
      groups: (prev.groups ?? []).filter((g) => g.id !== selectedGroupId),
    }))
    setSelectedNodeIds([])
    setSelectedGroupId(null)
    setSelectedEdgeId(null)
  }, [commitDocumentMutation, selectedEdgeId, selectedGroupId, selectedNodeIds])

  const createGroupFromSelection = useCallback(() => {
    if (selectedNodeIds.length < 1) return
    const newGroupId = `grp_${crypto.randomUUID().slice(0, 8)}`
    const currentGroups = latestDocRef.current.groups ?? []
    const preset = GROUP_COLOR_PRESETS[(currentGroups.length + 3) % GROUP_COLOR_PRESETS.length]

    commitDocumentMutation((prev) => {
      // Remove selected nodes from any prior group so membership stays clean
      const selSet = new Set(selectedNodeIds)
      const cleaned = (prev.groups ?? [])
        .map((g) => ({ ...g, node_ids: g.node_ids.filter((id) => !selSet.has(id)) }))
        .filter((g) => g.node_ids.length > 0)
      return {
        ...prev,
        groups: [
          ...cleaned,
          {
            id: newGroupId,
            label: `分镜分组 ${String(cleaned.length + 1).padStart(2, '0')}`,
            background: preset.swatch, // 7-char #RRGGBB hex validated by Go backend!
            node_ids: [...selectedNodeIds],
          },
        ],
      }
    })
    setSelectedGroupId(newGroupId)
    app.notify('success', '已创建元素分组，可直接拖拽分组框整体移动')
  }, [app, commitDocumentMutation, selectedNodeIds])

  const ungroupSelectedGroup = useCallback(() => {
    if (!selectedGroupId) return
    const grp = (latestDocRef.current.groups ?? []).find((g) => g.id === selectedGroupId)
    commitDocumentMutation((prev) => ({
      ...prev,
      groups: (prev.groups ?? []).filter((g) => g.id !== selectedGroupId),
    }))
    setSelectedGroupId(null)
    if (grp) setSelectedNodeIds(grp.node_ids)
    app.notify('info', '已解除分组')
  }, [app, commitDocumentMutation, selectedGroupId])

  const changeSelectedGroupColor = useCallback(
    (colorKey: GroupColorKey) => {
      if (!selectedGroupId) return
      const preset = GROUP_COLOR_PRESETS.find((c) => c.key === colorKey) ?? GROUP_COLOR_PRESETS[0]
      commitDocumentMutation((prev) => ({
        ...prev,
        groups: (prev.groups ?? []).map((g) =>
          g.id === selectedGroupId ? { ...g, background: preset.swatch } : g,
        ),
      }))
    },
    [commitDocumentMutation, selectedGroupId],
  )

  const arrangeTargetNodes = useCallback(
    (nodeIds: string[], mode: 'grid' | 'horizontal' | 'vertical') => {
      const targetNodes = latestDocRef.current.nodes.filter((n) => nodeIds.includes(n.id))
      if (targetNodes.length <= 1) return
      const nextPos = arrangeNodesLayout(targetNodes, mode, getNodeFramelessSize)
      commitDocumentMutation((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (nextPos[n.id] ? { ...n, position: nextPos[n.id] } : n)),
      }))
      app.notify('success', '已整齐排布选中元素')
    },
    [app, commitDocumentMutation, getNodeFramelessSize],
  )

  const arrangeEntireCanvasGroupAware = useCallback(() => {
    const currDoc = latestDocRef.current
    if (currDoc.nodes.length <= 1) return
    const result = arrangeCanvasDocumentGroupAware(
      currDoc.nodes,
      currDoc.groups ?? [],
      getNodeFramelessSize,
    )
    const updatedNodes = currDoc.nodes.map((n) =>
      result.positions[n.id] ? { ...n, position: result.positions[n.id] } : n,
    )
    commitDocumentMutation((prev) => {
      const fresh = arrangeCanvasDocumentGroupAware(
        prev.nodes,
        prev.groups ?? [],
        getNodeFramelessSize,
      )
      return {
        ...prev,
        nodes: prev.nodes.map((n) =>
          fresh.positions[n.id] ? { ...n, position: fresh.positions[n.id] } : n,
        ),
        groups: fresh.groups,
      }
    })
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect && rect.width > 120 && rect.height > 120) {
      const bounds = computeNodesBoundingBox(updatedNodes, getNodeFramelessSize, 80)
      if (bounds) {
        animateCameraTo(cameraForWorldBounds(bounds, rect.width, rect.height, 1.15), 320)
      }
    }
    const groupCount = result.groups.length
    app.notify(
      'success',
      groupCount > 0
        ? `已按 ${groupCount} 个分组独立分块整理排布，互不重叠`
        : '已整齐排布画布元素',
    )
  }, [animateCameraTo, app, commitDocumentMutation, getNodeFramelessSize])

  const duplicateNodesOrGroup = useCallback(() => {
    const activeGroup = selectedGroupId
      ? (latestDocRef.current.groups ?? []).find((g) => g.id === selectedGroupId)
      : null
    const sourceIds = activeGroup ? activeGroup.node_ids : selectedNodeIds
    if (!sourceIds.length) return

    const idMap = new Map<string, string>()
    for (const oldId of sourceIds) {
      idMap.set(oldId, `node_${crypto.randomUUID().slice(0, 8)}`)
    }
    const newGroupId = activeGroup ? `grp_${crypto.randomUUID().slice(0, 8)}` : null

    commitDocumentMutation((prev) => {
      const sourceNodes = prev.nodes.filter((n) => idMap.has(n.id))
      const clonedNodes: CanvasNode[] = sourceNodes.map((n) => ({
        ...n,
        id: idMap.get(n.id)!,
        position: { x: n.position.x + 64, y: n.position.y + 64 },
        payload: n.payload ? JSON.parse(JSON.stringify(n.payload)) : undefined,
      }))
      const clonedEdges: CanvasEdge[] = prev.edges
        .filter((e) => idMap.has(e.source) && idMap.has(e.target))
        .map((e) => ({
          ...e,
          id: `edge_${crypto.randomUUID().slice(0, 8)}`,
          source: idMap.get(e.source)!,
          target: idMap.get(e.target)!,
        }))
      const nextGroups = [...(prev.groups ?? [])]
      if (activeGroup && newGroupId) {
        nextGroups.push({
          id: newGroupId,
          label: `${activeGroup.label} (副本)`,
          background: activeGroup.background,
          node_ids: activeGroup.node_ids.map((id) => idMap.get(id)!).filter(Boolean),
        })
      }
      return {
        ...prev,
        nodes: [...prev.nodes, ...clonedNodes],
        edges: [...prev.edges, ...clonedEdges],
        groups: nextGroups,
      }
    })

    if (newGroupId) {
      setSelectedGroupId(newGroupId)
      setSelectedNodeIds(Array.from(idMap.values()))
    } else {
      setSelectedNodeIds(Array.from(idMap.values()))
    }
    app.notify('success', '已创建副本')
  }, [app, commitDocumentMutation, selectedGroupId, selectedNodeIds])

  // Keyboard Shortcuts (`Space` pan, `V`/`M` tool switch, `⌘G` group, `⌘⇧G` ungroup, `Delete`, `⌘Z`/`⌘⇧Z`)
  useEffect(() => {
    const isTypingTarget = (t: EventTarget | null) => {
      const el = t as HTMLElement | null
      return Boolean(
        el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable),
      )
    }
    const hasActiveModalOverlay = () =>
      Boolean(
        openClipEditorNodeId ||
          openStoryboardNodeId ||
          assetPickerMode ||
          lightboxSlides ||
          inspectorRecord ||
          document.querySelector(
            '[role="dialog"], [data-canvas-clip-editor-modal], [data-canvas-storyboard-modal], [data-director-preset-modal], [data-studio-lightbox]',
          ),
      )

    const onKeyDown = (e: KeyboardEvent) => {
      // Prevent Backspace / Delete / Space / Undo shortcuts from penetrating through
      // open modals (such as the Clip Editor or Storyboard) onto the canvas underneath!
      if (hasActiveModalOverlay()) return

      if (e.code === 'Space' && !isTypingTarget(e.target)) {
        setSpaceDown(true)
      }
      if (e.key === 'Escape') {
        setPortSpawnMenu(null)
        setLeftPanel(null)
        setSwitcherOpen(false)
        setZoomMenuOpen(false)
      }
      if (isTypingTarget(e.target)) return

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        deleteSelectedElements()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) handleRedo()
        else handleUndo()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (e.shiftKey) ungroupSelectedGroup()
        else if (selectedNodeIds.length >= 1) createGroupFromSelection()
      } else if (e.key.toLowerCase() === 'v') {
        setCursorMode('pan_select')
      } else if (e.key.toLowerCase() === 'm') {
        setCursorMode('marquee')
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [
    assetPickerMode,
    createGroupFromSelection,
    deleteSelectedElements,
    handleRedo,
    handleUndo,
    inspectorRecord,
    lightboxSlides,
    openClipEditorNodeId,
    openStoryboardNodeId,
    selectedNodeIds.length,
    ungroupSelectedGroup,
  ])

  /* ============================================================================
   * 11. 120FPS ZERO-RE-RENDER POINTER GESTURE ENGINE
   *     (Pan, Marquee, Node/Multi-Node/Whole-Group Drag, Port Wire Drag)
   * ========================================================================== */
  const gestureRef = useRef<
    | null
    | {
        kind: 'pan'
        startX: number
        startY: number
        origCam: CanvasViewport
        moved: boolean
      }
    | {
        kind: 'marquee'
        startWorld: { x: number; y: number }
      }
    | {
        kind: 'drag_nodes'
        startX: number
        startY: number
        draggedIds: Set<string>
        initialPositions: Record<string, { x: number; y: number }>
        fullyDraggedGroupIds: Set<string>
        partiallyTouchedGroupIds: Set<string>
        connectedEdges: CanvasEdge[]
        lastWorldDx: number
        lastWorldDy: number
        moved: boolean
      }
    | {
        kind: 'wire'
        sourceId: string
        startWorld: { x: number; y: number }
        currWorld: { x: number; y: number }
      }
  >(null)

  const pointerRafRef = useRef<number | null>(null)
  const latestPointerRef = useRef<{ clientX: number; clientY: number }>({ clientX: 0, clientY: 0 })

  const startNodesOrGroupDrag = (
    clientX: number,
    clientY: number,
    targetNodeIds: string[],
    pointerTarget?: HTMLElement,
    pointerId?: number,
  ) => {
    const currentDoc = latestDocRef.current
    const draggedIds = new Set(targetNodeIds)
    const initialPositions: Record<string, { x: number; y: number }> = {}
    for (const n of currentDoc.nodes) {
      if (draggedIds.has(n.id)) {
        initialPositions[n.id] = { x: n.position.x, y: n.position.y }
      }
    }

    const fullyDraggedGroupIds = new Set<string>()
    const partiallyTouchedGroupIds = new Set<string>()
    for (const g of currentDoc.groups ?? []) {
      const hitCount = g.node_ids.filter((id) => draggedIds.has(id)).length
      if (hitCount === g.node_ids.length && hitCount > 0) {
        fullyDraggedGroupIds.add(g.id)
      } else if (hitCount > 0) {
        partiallyTouchedGroupIds.add(g.id)
      }
    }

    const connectedEdges = currentDoc.edges.filter(
      (ed) => draggedIds.has(ed.source) || draggedIds.has(ed.target),
    )

    gestureRef.current = {
      kind: 'drag_nodes',
      startX: clientX,
      startY: clientY,
      draggedIds,
      initialPositions,
      fullyDraggedGroupIds,
      partiallyTouchedGroupIds,
      connectedEdges,
      lastWorldDx: 0,
      lastWorldDy: 0,
      moved: false,
    }
    if (pointerTarget && pointerId !== undefined) {
      try {
        pointerTarget.setPointerCapture(pointerId)
      } catch {
        // ignore synthetic events
      }
    }
  }

  const handleBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current?.contains(e.target as Node)) return
    if ((e.target as HTMLElement).closest('[data-canvas-hud]')) return
    setPortSpawnMenu(null)
    setNodeContextMenu(null)
    setZoomMenuOpen(false)
    setSwitcherOpen(false)

    const wantMarquee =
      e.button === 0 && !spaceDown && (cursorMode === 'marquee' || e.shiftKey)

    if (wantMarquee) {
      const w = screenToWorld(e.clientX, e.clientY)
      gestureRef.current = { kind: 'marquee', startWorld: w }
      setMarquee({ x1: w.x, y1: w.y, x2: w.x, y2: w.y })
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // ignore
      }
      return
    }

    if (e.button === 0 || e.button === 1) {
      if (cameraAnimRafRef.current) {
        cancelAnimationFrame(cameraAnimRafRef.current)
        cameraAnimRafRef.current = null
      }
      gestureRef.current = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origCam: { ...cameraRef.current },
        moved: false,
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // ignore
      }
    }
  }

  const resolveWireHoveredCandidateNodeId = useCallback(
    (
      clientX: number,
      clientY: number,
      currWorld: { x: number; y: number },
      sourceId: string,
    ): string | null => {
      const hitStack =
        typeof document.elementsFromPoint === 'function'
          ? document.elementsFromPoint(clientX, clientY)
          : [document.elementFromPoint(clientX, clientY)].filter(Boolean)
      for (const rawEl of hitStack) {
        const el = rawEl as HTMLElement | null
        if (!el) continue
        const portEl = el.closest?.<HTMLElement>('[data-node-input-port]')
        if (portEl?.dataset.nodeInputPort && portEl.dataset.nodeInputPort !== sourceId) {
          return portEl.dataset.nodeInputPort
        }
        const nodeEl = el.closest?.<HTMLElement>('[data-studio-canvas-node]')
        if (nodeEl?.dataset.studioCanvasNode && nodeEl.dataset.studioCanvasNode !== sourceId) {
          return nodeEl.dataset.studioCanvasNode
        }
      }
      // World-space magnetic fallback (+28px left input port capture margin)
      const nodes = latestDocRef.current.nodes
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const n = nodes[i]
        if (n.id === sourceId) continue
        const sz = getNodeFramelessSize(n)
        if (
          currWorld.x >= n.position.x - 28 &&
          currWorld.x <= n.position.x + sz.width + 12 &&
          currWorld.y >= n.position.y - 12 &&
          currWorld.y <= n.position.y + sz.height + 12
        ) {
          return n.id
        }
      }
      return null
    },
    [getNodeFramelessSize],
  )

  const flushPointerFrame = useCallback(() => {
    pointerRafRef.current = null
    const g = gestureRef.current
    if (!g) return
    const { clientX, clientY } = latestPointerRef.current

    if (g.kind === 'pan') {
      const dx = clientX - g.startX
      const dy = clientY - g.startY
      if (!g.moved && Math.hypot(dx, dy) > 3) {
        g.moved = true
        setIsGestureActive(true)
      }
      applyCameraToDOM({
        zoom: g.origCam.zoom,
        x: g.origCam.x + dx,
        y: g.origCam.y + dy,
      })
      return
    }

    if (g.kind === 'marquee') {
      const w = screenToWorld(clientX, clientY)
      setMarquee({ x1: g.startWorld.x, y1: g.startWorld.y, x2: w.x, y2: w.y })
      return
    }

    if (g.kind === 'wire') {
      const curr = screenToWorld(clientX, clientY)
      g.currWorld = curr
      const currentDoc = latestDocRef.current
      const sourceNode = currentDoc.nodes.find((n) => n.id === g.sourceId)
      const candidateId = resolveWireHoveredCandidateNodeId(clientX, clientY, curr, g.sourceId)
      const candidateNode = candidateId
        ? currentDoc.nodes.find((n) => n.id === candidateId)
        : undefined
      const check =
        sourceNode && candidateNode
          ? canConnectCanvasNodes(sourceNode, candidateNode, currentDoc.nodes, currentDoc.edges)
          : null

      let endX = curr.x
      let endY = curr.y

      if (check?.ok && candidateNode) {
        const targetSize = getNodeFramelessSize(candidateNode)
        endX = candidateNode.position.x
        endY = candidateNode.position.y + targetSize.height * 0.5
        if (
          hoveredConnectableRef.current?.nodeId !== candidateNode.id ||
          hoveredConnectableRef.current?.role !== check.role
        ) {
          hoveredConnectableRef.current = {
            nodeId: candidateNode.id,
            role: check.role,
            roleLabel: check.roleLabel,
          }
          setConnectableTarget({ nodeId: candidateNode.id, roleLabel: check.roleLabel })
        }
      } else if (hoveredConnectableRef.current !== null) {
        hoveredConnectableRef.current = null
        setConnectableTarget(null)
      }

      if (liveWirePathRef.current) {
        liveWirePathRef.current.style.display = 'block'
        liveWirePathRef.current.setAttribute(
          'stroke',
          check?.ok ? '#34d399' : 'url(#studioEdgePulse)',
        )
        liveWirePathRef.current.setAttribute('stroke-dasharray', check?.ok ? 'none' : '6 6')
        liveWirePathRef.current.setAttribute('stroke-width', check?.ok ? '3' : '2.4')
        liveWirePathRef.current.setAttribute(
          'd',
          buildBezierEdgePath(g.startWorld.x, g.startWorld.y, endX, endY),
        )
      }
      return
    }

    if (g.kind === 'drag_nodes') {
      const zoom = cameraRef.current.zoom
      const dx = Math.round((clientX - g.startX) / zoom)
      const dy = Math.round((clientY - g.startY) / zoom)
      if (!g.moved && Math.hypot(clientX - g.startX, clientY - g.startY) > 3) {
        g.moved = true
        setIsGestureActive(true)
      }
      g.lastWorldDx = dx
      g.lastWorldDy = dy

      // 1. Imperatively GPU-translate dragged node DOM elements (0 React re-renders!)
      for (const nodeId of g.draggedIds) {
        const el = nodeElsRef.current.get(nodeId)
        if (el) {
          el.style.willChange = 'transform'
          el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`
        }
      }

      // 2. Imperatively GPU-translate whole groups (or resize partial groups)
      for (const grpId of g.fullyDraggedGroupIds) {
        const grpEl = groupElsRef.current.get(grpId)
        if (grpEl) {
          grpEl.style.willChange = 'transform'
          grpEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`
        }
      }
      if (g.partiallyTouchedGroupIds.size > 0) {
        const currentDoc = latestDocRef.current
        const virtualNodes = currentDoc.nodes.map((n) =>
          g.draggedIds.has(n.id)
            ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
            : n,
        )
        for (const grpId of g.partiallyTouchedGroupIds) {
          const grp = (currentDoc.groups ?? []).find((x) => x.id === grpId)
          const grpEl = groupElsRef.current.get(grpId)
          if (grp && grpEl) {
            const b = computeGroupBounds(grp, virtualNodes, getNodeFramelessSize)
            if (b) {
              grpEl.style.left = `${b.x}px`
              grpEl.style.top = `${b.y}px`
              grpEl.style.width = `${b.width}px`
              grpEl.style.height = `${b.height}px`
            }
          }
        }
      }

      // 3. Imperatively update connected SVG Bezier edge paths!
      const nodesById = new Map(latestDocRef.current.nodes.map((n) => [n.id, n]))
      for (const edge of g.connectedEdges) {
        const src = nodesById.get(edge.source)
        const dst = nodesById.get(edge.target)
        const refs = edgeElsRef.current.get(edge.id)
        if (!src || !dst || !refs) continue
        const sSize = getNodeFramelessSize(src)
        const dSize = getNodeFramelessSize(dst)
        const sx = src.position.x + (g.draggedIds.has(src.id) ? dx : 0) + sSize.width
        const sy = src.position.y + (g.draggedIds.has(src.id) ? dy : 0) + sSize.height * 0.5
        const tx = dst.position.x + (g.draggedIds.has(dst.id) ? dx : 0)
        const ty = dst.position.y + (g.draggedIds.has(dst.id) ? dy : 0) + dSize.height * 0.5
        const pathD = buildBezierEdgePath(sx, sy, tx, ty)
        refs.hit?.setAttribute('d', pathD)
        refs.base?.setAttribute('d', pathD)
        refs.pulse?.setAttribute('d', pathD)
        refs.startDot?.setAttribute('cx', String(sx))
        refs.startDot?.setAttribute('cy', String(sy))
        refs.endDot?.setAttribute('cx', String(tx))
        refs.endDot?.setAttribute('cy', String(ty))
      }
    }
  }, [
    applyCameraToDOM,
    getNodeFramelessSize,
    resolveWireHoveredCandidateNodeId,
    screenToWorld,
  ])

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!gestureRef.current) return
    latestPointerRef.current = { clientX: e.clientX, clientY: e.clientY }
    if (pointerRafRef.current === null) {
      pointerRafRef.current = requestAnimationFrame(flushPointerFrame)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerRafRef.current !== null) {
      cancelAnimationFrame(pointerRafRef.current)
      pointerRafRef.current = null
      latestPointerRef.current = { clientX: e.clientX, clientY: e.clientY }
      flushPointerFrame()
    }

    const g = gestureRef.current
    gestureRef.current = null
    setIsGestureActive(false)

    if (!g) return

    if (g.kind === 'wire') {
      const snapped = hoveredConnectableRef.current
      hoveredConnectableRef.current = null
      setConnectableTarget(null)

      if (liveWirePathRef.current) {
        liveWirePathRef.current.style.display = 'none'
        liveWirePathRef.current.setAttribute('stroke', 'url(#studioEdgePulse)')
        liveWirePathRef.current.setAttribute('stroke-dasharray', '6 6')
        liveWirePathRef.current.setAttribute('stroke-width', '2.4')
      }

      const endWorld = screenToWorld(e.clientX, e.clientY)
      const currentDoc = latestDocRef.current
      const sourceNode = currentDoc.nodes.find((n) => n.id === g.sourceId)
      const candidateNodeId =
        snapped?.nodeId ??
        resolveWireHoveredCandidateNodeId(e.clientX, e.clientY, endWorld, g.sourceId)

      if (candidateNodeId && candidateNodeId !== g.sourceId && sourceNode) {
        const targetNode = currentDoc.nodes.find((n) => n.id === candidateNodeId)
        if (targetNode) {
          const check = canConnectCanvasNodes(
            sourceNode,
            targetNode,
            currentDoc.nodes,
            currentDoc.edges,
          )
          if (!check.ok) {
            app.notify('warn', check.reason)
            return
          }
          commitDocumentMutation((prev) => {
            const nextEdges: CanvasEdge[] = [
              ...prev.edges,
              {
                id: `edge_${crypto.randomUUID().slice(0, 8)}`,
                source: g.sourceId,
                target: candidateNodeId,
                input_role: check.role,
                ordinal: prev.edges.filter((x) => x.target === candidateNodeId).length,
              },
            ]
            const nextNodes = prev.nodes.map((n) => {
              if (n.id !== candidateNodeId) return n
              const currPayload = asRecord(n.payload)
              const currDraft = asRecord(currPayload.draft)
              if (n.type === 'image_v2') {
                return {
                  ...n,
                  payload: {
                    ...currPayload,
                    draft: {
                      ...currDraft,
                      task_type: 'image_edit',
                      moderation: String(currDraft.moderation || 'auto'),
                    },
                  },
                }
              }
              if (n.type === 'video_v2') {
                const vidModel = vidCap?.model_groups.find(
                  (m) => m.code === String(currDraft.route_model_code || defaultVidModelCode),
                )
                const nextVidTask =
                  check.role === 'first_frame' && vidModel?.task_types.includes('image_to_video')
                    ? 'image_to_video'
                    : String(currDraft.task_type || 'text_to_video')
                const restDraft: Record<string, unknown> = { ...currDraft, task_type: nextVidTask }
                delete restDraft.quote_token
                return {
                  ...n,
                  payload: {
                    ...currPayload,
                    draft: restDraft,
                  },
                }
              }
              if (n.type === 'clip_editor_v2' && sourceNode.asset_id) {
                const hyd = hydratedAssetsRef.current[sourceNode.asset_id]
                const assetTitle = String(
                  hyd?.asset?.name || sourceNode.payload?.title || '画布素材',
                )
                const dur =
                  hyd?.asset?.duration_ms && hyd.asset.duration_ms > 0
                    ? hyd.asset.duration_ms
                    : isMediaAudioNode(sourceNode)
                      ? 15000
                      : isMediaImageNode(sourceNode)
                        ? 4000
                        : 5000
                let proj = normalizeTimelineProject(currPayload)
                proj = createClipFromMediaOnTrack(proj, {
                  assetId: sourceNode.asset_id,
                  nodeId: sourceNode.id,
                  title: assetTitle,
                  mediaType: isMediaAudioNode(sourceNode)
                    ? 'audio'
                    : isMediaVideoNode(sourceNode)
                      ? 'video'
                      : 'image',
                  durationMs: dur,
                  previewSrc: '',
                  thumbSrc: '',
                }).next
                return {
                  ...n,
                  payload: { ...currPayload, ...proj },
                }
              }
              return n
            })
            return {
              ...prev,
              nodes: nextNodes,
              edges: nextEdges,
            }
          })
          setSelectedGroupId(null)
          setSelectedEdgeId(null)
          setSelectedNodeIds([candidateNodeId])
          app.notify('success', `已建立引用连接（${check.roleLabel}）`)
          return
        }
      }

      // Released wire onto empty space -> pop open `引用该节点生成` spawn menu!
      const sx = Math.min(window.innerWidth - 230, Math.max(16, e.clientX))
      const sy = Math.min(window.innerHeight - 250, Math.max(64, e.clientY))
      setPortSpawnMenu({
        screenX: sx,
        screenY: sy,
        worldX: g.currWorld.x,
        worldY: g.currWorld.y - 120,
        sourceNodeId: g.sourceId,
        wireStartWorld: g.startWorld,
      })
      return
    }

    if (g.kind === 'pan') {
      if (!g.moved) {
        setSelectedNodeIds([])
        setSelectedGroupId(null)
        setSelectedEdgeId(null)
      } else {
        syncCameraToReactState()
      }
      return
    }

    if (g.kind === 'marquee') {
      const endWorld = screenToWorld(e.clientX, e.clientY)
      const minX = Math.min(g.startWorld.x, endWorld.x)
      const maxX = Math.max(g.startWorld.x, endWorld.x)
      const minY = Math.min(g.startWorld.y, endWorld.y)
      const maxY = Math.max(g.startWorld.y, endWorld.y)
      const hit = latestDocRef.current.nodes
        .filter((n) => {
          const sz = getNodeFramelessSize(n)
          return (
            n.position.x + sz.width >= minX &&
            n.position.x <= maxX &&
            n.position.y + sz.height >= minY &&
            n.position.y <= maxY
          )
        })
        .map((n) => n.id)
      setSelectedGroupId(null)
      setSelectedEdgeId(null)
      setSelectedNodeIds(hit)
      setMarquee(null)
      // Automatically return from one-shot marquee mode if nodes were selected
      if (cursorMode === 'marquee' && hit.length > 0) {
        setCursorMode('pan_select')
      }
      return
    }

    if (g.kind === 'drag_nodes') {
      if (g.moved && (g.lastWorldDx !== 0 || g.lastWorldDy !== 0)) {
        const { lastWorldDx: dx, lastWorldDy: dy, initialPositions } = g
        commitDocumentMutation((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => {
            const orig = initialPositions[n.id]
            if (!orig) return n
            return {
              ...n,
              position: { x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) },
            }
          }),
        }))
      }
    }
  }

  /* ---------------- 12. Contextual Selection, Floating Checklist & Node Run ---------------- */
  const activeGroup = useMemo(() => {
    if (!selectedGroupId) return null
    return (doc.groups ?? []).find((g) => g.id === selectedGroupId) ?? null
  }, [doc.groups, selectedGroupId])

  const primarySelectedNode = useMemo(() => {
    if (activeGroup || selectedNodeIds.length !== 1) return null
    return doc.nodes.find((n) => n.id === selectedNodeIds[0]) ?? null
  }, [activeGroup, doc.nodes, selectedNodeIds])

  const selectedNodeDraft = useMemo(
    () => asRecord(primarySelectedNode?.payload?.draft),
    [primarySelectedNode],
  )

  const patchNodeDraft = useCallback(
    (targetId: string, patch: Record<string, unknown>, recordUndo = true) => {
      commitDocumentMutation(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => {
            if (n.id !== targetId) return n
            const currPayload = asRecord(n.payload)
            const currDraft = asRecord(currPayload.draft)
            const mergedDraft = { ...currDraft, ...patch }
            const nextSize =
              patch.aspect_ratio && !n.asset_id
                ? computeFramelessNodeSize({
                    nodeType: n.type,
                    aspectRatio: String(patch.aspect_ratio),
                  })
                : n.size
            return {
              ...n,
              size: nextSize,
              payload: {
                ...currPayload,
                draft: mergedDraft,
              },
            }
          }),
        }),
        recordUndo,
      )
    },
    [commitDocumentMutation],
  )

  // Connected Upstream Reference Thumbnails (`@1`, `@2`) for `CanvasCreationChecklist`
  const upstreamRefsForPrimary = useMemo<UpstreamConnectedRef[]>(() => {
    if (!primarySelectedNode) return []
    return doc.edges
      .filter((e) => e.target === primarySelectedNode.id && e.input_role !== 'result')
      .map((e) => {
        const src = doc.nodes.find((n) => n.id === e.source)
        const hyd = src?.asset_id ? hydratedAssets[src.asset_id] : undefined
        return {
          edgeId: e.id,
          sourceNodeId: e.source,
          label: String(hyd?.asset?.name || src?.payload?.title || '参考素材'),
          thumbUrl: hyd?.thumbUrl || hyd?.posterUrl || hyd?.previewUrl,
        }
      })
  }, [doc.edges, doc.nodes, hydratedAssets, primarySelectedNode])

  // Real-time points calculation for selected uncreated image/video node (EVEN WHEN PROMPT IS EMPTY!)
  const estimateSignature = useMemo(() => {
    if (
      !primarySelectedNode ||
      primarySelectedNode.asset_id ||
      (primarySelectedNode.type !== 'image_v2' && primarySelectedNode.type !== 'video_v2')
    ) {
      return ''
    }
    const connectedInputs = doc.edges
      .filter((e) => e.target === primarySelectedNode.id && e.input_role !== 'result')
      .map((e) => {
        const src = doc.nodes.find((n) => n.id === e.source)
        return `${e.input_role}:${src?.asset_id ?? ''}`
      })
      .join('|')
    return JSON.stringify({
      nodeId: primarySelectedNode.id,
      type: primarySelectedNode.type,
      model: selectedNodeDraft.route_model_code,
      taskType: selectedNodeDraft.task_type,
      sizeMode: selectedNodeDraft.size_mode,
      aspectRatio: selectedNodeDraft.aspect_ratio,
      baseRes: selectedNodeDraft.base_resolution,
      quality: selectedNodeDraft.quality,
      imgCount: selectedNodeDraft.output_image_count,
      vidRes: selectedNodeDraft.resolution,
      duration: selectedNodeDraft.duration_seconds,
      audioMode: selectedNodeDraft.audio_mode,
      vidCount: selectedNodeDraft.output_count,
      connectedInputs,
    })
  }, [doc.edges, doc.nodes, primarySelectedNode, selectedNodeDraft])

  useEffect(() => {
    if (
      !estimateSignature ||
      !primarySelectedNode ||
      primarySelectedNode.asset_id ||
      (primarySelectedNode.type !== 'image_v2' && primarySelectedNode.type !== 'video_v2')
    ) {
      setNodeQuote(null)
      setEstimatingQuote(false)
      return undefined
    }

    let cancelled = false
    const controller = new AbortController()
    const nodeId = primarySelectedNode.id
    const draftSnapshot = selectedNodeDraft
    const isVidNode = primarySelectedNode.type === 'video_v2'
    setEstimatingQuote(true)

    const timer = window.setTimeout(async () => {
      try {
        if (isVidNode && projects.selectedProjectID) {
          // Instant stateless video estimate (works even before prompt is typed or first_frame is wired!)
          const connectedVidInputs = doc.edges
            .filter((e) => e.target === nodeId)
            .flatMap((e, idx) => {
              const src = doc.nodes.find((n) => n.id === e.source)
              if (!src?.asset_id) return []
              if (
                e.input_role !== 'first_frame' &&
                e.input_role !== 'last_frame' &&
                e.input_role !== 'reference_image' &&
                e.input_role !== 'reference_video' &&
                e.input_role !== 'reference_audio'
              ) {
                return []
              }
              return [{ asset_id: src.asset_id, role: e.input_role, ordinal: idx }]
            })
          const hasFirst = connectedVidInputs.some((i) => i.role === 'first_frame')
          const rawTask = String(draftSnapshot.task_type || 'text_to_video') as VideoTaskType
          const effectiveTask: VideoTaskType =
            rawTask === 'image_to_video' && !hasFirst ? 'text_to_video' : rawTask
          const routeModelCode = String(draftSnapshot.route_model_code || defaultVidModelCode)
          const desiredVidCount = Math.max(1, Number(draftSnapshot.output_count || 1))
          const vidModelCap = vidCap?.model_groups.find((m) => m.code === routeModelCode)
          const modelMaxOut = Math.max(1, Number(vidModelCap?.max_output_count ?? 1))
          const singleCallCount = Math.min(desiredVidCount, modelMaxOut)
          const est = await userApi.estimateVideo(
            {
              project_id: projects.selectedProjectID,
              route_model_code: routeModelCode,
              task_type: effectiveTask,
              prompt_template: String(draftSnapshot.prompt_template || '').trim() || 'preview',
              duration_seconds: Number(draftSnapshot.duration_seconds || 5),
              resolution: String(draftSnapshot.resolution || '720p'),
              aspect_ratio: String(draftSnapshot.aspect_ratio || '16:9'),
              audio_mode: draftSnapshot.audio_mode === 'generated' ? 'generated' : 'silent',
              output_count: singleCallCount,
              prompt_variables: [],
              reference_bindings: [],
              inputs: effectiveTask === 'text_to_video' ? [] : connectedVidInputs,
            },
            controller.signal,
          )
          if (!cancelled) {
            const singlePts = Number(est.estimated_points)
            const scaledPoints =
              desiredVidCount > singleCallCount && Number.isFinite(singlePts) && singlePts > 0
                ? String(Math.round(singlePts * (desiredVidCount / singleCallCount) * 100) / 100)
                : est.estimated_points
            setNodeQuote({
              nodeId,
              points: scaledPoints,
              quoteToken: est.quote_token,
            })
          }
          return
        }

        if (!isVidNode) {
          const refAssetIds = doc.edges
            .filter((e) => e.target === nodeId && e.input_role === 'reference')
            .map((e) => doc.nodes.find((n) => n.id === e.source)?.asset_id)
            .filter((id): id is string => Boolean(id))
          const est = await userApi.estimate({
            route_model_code: String(draftSnapshot.route_model_code || defaultImgModelCode),
            task_type: refAssetIds.length > 0 ? 'image_edit' : 'text_to_image',
            size_mode:
              draftSnapshot.size_mode === 'auto' || draftSnapshot.size_mode === 'pixel'
                ? draftSnapshot.size_mode
                : 'ratio',
            aspect_ratio: String(draftSnapshot.aspect_ratio || '16:9'),
            base_resolution: String(draftSnapshot.base_resolution || '1k'),
            quality: String(draftSnapshot.quality || 'auto'),
            image_count: Number(draftSnapshot.output_image_count || 1),
            reference_asset_ids: refAssetIds,
          })
          if (!cancelled) {
            setNodeQuote({
              nodeId,
              points: est.charged_points ?? est.estimated_points ?? est.points,
            })
          }
          return
        }

        if (getSyncCoordinator().isDirty()) {
          await saveNow()
        }
        if (cancelled) return
        const est = await userApi.estimateCanvasNode(canvasID, nodeId, controller.signal)
        if (!cancelled) {
          setNodeQuote({
            nodeId,
            points: est.points,
            quoteToken:
              typeof est.detail?.quote_token === 'string' ? est.detail.quote_token : undefined,
          })
        }
      } catch {
        // Retain fallback model estimate rendered by CanvasCreationChecklist
      } finally {
        if (!cancelled) setEstimatingQuote(false)
      }
    }, 140)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasID, defaultImgModelCode, defaultVidModelCode, estimateSignature, projects.selectedProjectID])

  const executeNodeGeneration = useCallback(
    async (nodeId: string) => {
      const targetNode = latestDocRef.current.nodes.find((n) => n.id === nodeId)
      if (!targetNode || targetNode.asset_id) return
      const draft = asRecord(targetNode.payload?.draft)
      const promptStr = String(draft.prompt_template ?? '').trim()
      if (!promptStr) {
        app.notify('warn', '请先在节点创作清单中填写画面提示词')
        return
      }
      setGeneratingNodeId(nodeId)
      try {
        const ok = await saveNow()
        if (!ok) throw new Error('画布云端同步尚未完成，请重试')

        if (targetNode.type === 'video_v2') {
          const routeCode = String(draft.route_model_code || defaultVidModelCode)
          const modelMaxOut = Math.max(
            1,
            Number(vidCap?.model_groups.find((m) => m.code === routeCode)?.max_output_count ?? 1),
          )
          const desiredVidCount = Math.max(1, Number(draft.output_count || 1))
          const targetVideoIds = [nodeId]

          if (desiredVidCount > modelMaxOut) {
            const extraNodes: CanvasNode[] = []
            const extraEdges: CanvasEdge[] = []
            const srcSize = getNodeFramelessSize(targetNode)
            const inboundEdges = latestDocRef.current.edges.filter((e) => e.target === nodeId)

            for (let k = 1; k < desiredVidCount; k += 1) {
              const cloneId = `node_${crypto.randomUUID().slice(0, 8)}`
              targetVideoIds.push(cloneId)
              extraNodes.push({
                ...targetNode,
                id: cloneId,
                position: {
                  x: targetNode.position.x,
                  y: Math.round(targetNode.position.y + k * (srcSize.height + 56)),
                },
                payload: {
                  ...asRecord(targetNode.payload),
                  title: `${String(targetNode.payload?.title || 'Video')} #${k + 1}`,
                  draft: {
                    ...draft,
                    output_count: 1,
                  },
                },
              })
              inboundEdges.forEach((ed) => {
                extraEdges.push({
                  ...ed,
                  id: `edge_${crypto.randomUUID().slice(0, 8)}`,
                  target: cloneId,
                })
              })
            }

            const splitDoc: CanvasDocument = {
              ...latestDocRef.current,
              nodes: [
                ...latestDocRef.current.nodes.map((n) =>
                  n.id === nodeId
                    ? {
                        ...n,
                        payload: {
                          ...asRecord(n.payload),
                          draft: { ...draft, output_count: 1 },
                        },
                      }
                    : n,
                ),
                ...extraNodes,
              ],
              edges: [...latestDocRef.current.edges, ...extraEdges],
            }
            const savedSplit = await saveNow(splitDoc)
            if (!savedSplit) throw new Error('画布云端同步尚未完成，请重试')
          }

          for (const vidId of targetVideoIds) {
            const est = await userApi.estimateCanvasNode(canvasID, vidId)
            if (typeof est.detail?.quote_token === 'string') {
              const nextDoc: CanvasDocument = {
                ...latestDocRef.current,
                nodes: latestDocRef.current.nodes.map((n) =>
                  n.id === vidId
                    ? {
                        ...n,
                        payload: {
                          ...asRecord(n.payload),
                          draft: {
                            ...asRecord(n.payload?.draft),
                            output_count: Math.min(desiredVidCount, modelMaxOut),
                            quote_token: est.detail!.quote_token,
                          },
                        },
                      }
                    : n,
                ),
              }
              await saveNow(nextDoc)
            }
            const run = await userApi.generateCanvasNode(canvasID, vidId)
            activeRunNodesSeenRef.current.add(vidId)
            setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)])
          }
          app.notify(
            'success',
            targetVideoIds.length > 1
              ? `已并行启动 ${targetVideoIds.length} 条视频流彩合成`
              : '已启动节点流彩合成',
          )
          return
        }

        const run = await userApi.generateCanvasNode(canvasID, nodeId)
        activeRunNodesSeenRef.current.add(nodeId)
        setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)])
        app.notify('success', '已启动节点流彩合成')
      } catch (err) {
        app.notify('error', err instanceof Error ? err.message : '启动节点生成失败')
      } finally {
        setGeneratingNodeId(null)
      }
    },
    [app, canvasID, defaultVidModelCode, getNodeFramelessSize, saveNow, vidCap?.model_groups],
  )

  const launchBatchCanvasNodes = useCallback(
    async (nodeIds: string[]): Promise<{ started: number; failed: number; firstError?: string }> => {
      if (nodeIds.length === 0) return { started: 0, failed: 0 }
      const saved = await saveNow()
      if (!saved) {
        throw new Error('画布云端同步尚未完成，请稍后重试')
      }
      const createdRuns: CanvasRun[] = []
      let failed = 0
      let firstError: string | undefined
      const batchConcurrency = 4
      for (let offset = 0; offset < nodeIds.length; offset += batchConcurrency) {
        const chunk = nodeIds.slice(offset, offset + batchConcurrency)
        const settled = await Promise.allSettled(
          chunk.map((nid) => userApi.generateCanvasNode(canvasID, nid)),
        )
        settled.forEach((res, idx) => {
          const nid = chunk[idx]
          if (res.status === 'fulfilled') {
            activeRunNodesSeenRef.current.add(nid)
            createdRuns.push(res.value)
          } else {
            failed += 1
            if (!firstError) {
              firstError = res.reason instanceof Error ? res.reason.message : '节点提交失败'
            }
          }
        })
      }
      if (createdRuns.length > 0) {
        const createdIdSet = new Set(createdRuns.map((r) => r.id))
        setRuns((prev) => [...createdRuns, ...prev.filter((r) => !createdIdSet.has(r.id))])
        void app.refreshAccount()
      }
      return { started: createdRuns.length, failed, firstError }
    },
    [app, canvasID, saveNow],
  )

  const handleCancelNodeRun = useCallback(
    async (nodeId: string) => {
      const targetRun = activeRunByNodeId.get(nodeId)
      if (!targetRun) return
      setCancellingRunIds((prev) => {
        const next = new Set(prev)
        next.add(targetRun.id)
        return next
      })
      try {
        const updated = await userApi.cancelCanvasRun(canvasID, targetRun.id)
        activeRunNodesSeenRef.current.delete(nodeId)
        setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
        // Also clear script asset generating spinner if this node belonged to a script asset
        const scriptNodes = latestDocRef.current.nodes.filter((n) => n.type === 'script_v2')
        if (scriptNodes.length > 0) {
          const matchedAssetIds: string[] = []
          for (const sn of scriptNodes) {
            const sp = normalizeScriptPayload(asRecord(sn.payload))
            for (const sa of sp.assets) {
              if (sa.canvas_node_id === nodeId) matchedAssetIds.push(sa.id)
            }
          }
          if (matchedAssetIds.length > 0) {
            setGeneratingScriptAssetIds((prev) => {
              const next = new Set(prev)
              matchedAssetIds.forEach((id) => next.delete(id))
              return next
            })
          }
        }
        void app.refreshAccount()
        app.notify('success', '已取消任务，排队预留积分已原路退回')
      } catch (err) {
        app.notify('error', err instanceof Error ? err.message : '取消任务失败')
      } finally {
        setCancellingRunIds((prev) => {
          const next = new Set(prev)
          next.delete(targetRun.id)
          return next
        })
      }
    },
    [activeRunByNodeId, app, canvasID],
  )

  const handleCancelQueuedCanvasRuns = useCallback(
    async (filterNodeIds?: string[]) => {
      const allowedNodes = filterNodeIds?.length ? new Set(filterNodeIds) : null
      const queuedRuns = runs.filter((r) => {
        if (!ACTIVE_RUN_SET.has(r.status)) return false
        if (allowedNodes && !allowedNodes.has(r.node_id)) return false
        const timing = describeTaskExecutionTiming({
          kind: r.task_kind,
          status: r.status,
          progressStage: r.progress_stage,
          createdAt: r.created_at,
          startedAt: r.started_at,
        })
        return timing.phase === 'queued' && timing.canCancel
      })
      if (queuedRuns.length === 0) {
        app.notify('info', '当前没有处于排队等待中的任务')
        return
      }
      setCancellingRunIds((prev) => {
        const next = new Set(prev)
        queuedRuns.forEach((r) => next.add(r.id))
        return next
      })
      try {
        const settled = await Promise.allSettled(
          queuedRuns.map((r) => userApi.cancelCanvasRun(canvasID, r.id)),
        )
        const updatedMap = new Map<string, CanvasRun>()
        let cancelledCount = 0
        settled.forEach((res, idx) => {
          if (res.status === 'fulfilled') {
            updatedMap.set(res.value.id, res.value)
            activeRunNodesSeenRef.current.delete(queuedRuns[idx].node_id)
            cancelledCount += 1
          }
        })
        if (updatedMap.size > 0) {
          setRuns((prev) => prev.map((r) => updatedMap.get(r.id) ?? r))
          setGeneratingScriptAssetIds(new Set())
          void app.refreshAccount()
        }
        app.notify('success', `已取消 ${cancelledCount} 个排队中的任务，预留积分已退回`)
      } finally {
        setCancellingRunIds((prev) => {
          const next = new Set(prev)
          queuedRuns.forEach((r) => next.delete(r.id))
          return next
        })
      }
    },
    [app, canvasID, runs],
  )

  const handleUploadAudioFilesForNode = async (audioNodeId: string, files: FileList | null) => {
    if (!files?.length || !projects.selectedProjectID) return
    const file = files[0]
    setUploadingAudioNodeId(audioNodeId)
    try {
      const uploaded = await uploadUnifiedMedia(file, projects.selectedProjectID, 'audio', userApi, {
        accessToken: token,
      })
      const ready = await waitForReadyAnyMediaAsset(
        uploaded,
        projects.selectedProjectID,
        userApi.getMediaAsset,
        'audio',
      )
      commitDocumentMutation((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === audioNodeId
            ? {
                ...n,
                asset_id: ready.id,
                payload: {
                  ...asRecord(n.payload),
                  title: ready.name || file.name,
                  name: ready.name || file.name,
                  ...(ready.duration_ms ? { duration_ms: ready.duration_ms } : {}),
                },
              }
            : n,
        ),
      }))
      app.notify('success', `音频「${ready.name || file.name}」已载入画布，可直接点击播放`)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '上传音频文件失败')
    } finally {
      setUploadingAudioNodeId(null)
    }
  }

  const updateScriptNodePayload = useCallback(
    (scriptNodeId: string, patch: Partial<ScriptNodePayloadData>) => {
      commitDocumentMutation((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          if (n.id !== scriptNodeId) return n
          const curr = normalizeScriptPayload(asRecord(n.payload))
          return {
            ...n,
            payload: {
              ...asRecord(n.payload),
              ...curr,
              ...patch,
            },
          }
        }),
      }))
    },
    [commitDocumentMutation],
  )

  const handleQuickAiGenerateScriptOnCard = async (scriptNodeId: string) => {
    const scriptNode = latestDocRef.current.nodes.find((n) => n.id === scriptNodeId)
    if (!scriptNode) return
    const sp = normalizeScriptPayload(asRecord(scriptNode.payload))
    const noteTexts = latestDocRef.current.edges
      .filter((e) => e.target === scriptNodeId)
      .map((e) => latestDocRef.current.nodes.find((n) => n.id === e.source))
      .filter((n): n is CanvasNode => Boolean(n && n.type === 'note'))
      .map((n) => String(n.payload?.text ?? '').trim())
      .filter(Boolean)
    if (!sp.story_text.trim() && noteTexts.length === 0) {
      setOpenStoryboardNodeId(scriptNodeId)
      return
    }
    setGeneratingScriptNodeId(scriptNodeId)
    try {
      const res = await userApi.generateStoryboardScript({
        story_text: sp.story_text,
        connected_context: noteTexts.join('\n\n'),
        template_id: sp.template_id,
        target_shot_count: sp.target_shot_count,
      })
      updateScriptNodePayload(scriptNodeId, {
        title: res.title || sp.title,
        shots: res.shots.map((s, i) => ({
          ...s,
          id: s.id || `shot_${i + 1}`,
          shot_number: i + 1,
          final_prompt: s.final_prompt ?? '',
          video_motion_prompt: s.video_motion_prompt ?? '',
        })),
        assets: res.assets.map((a, i) => ({
          ...a,
          id: a.id || `asset_${i + 1}`,
          name: a.name.replace(/^@/, '').trim(),
        })),
      })
      app.notify('success', `已生成 ${res.shots.length} 镜结构化脚本与 ${res.assets.length} 项资产设定`)
      setOpenStoryboardNodeId(scriptNodeId)
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : 'AI 剧本拆解失败')
    } finally {
      setGeneratingScriptNodeId(null)
    }
  }

  const handleBatchGenerateScriptAssetsOnCanvas = async (
    scriptNodeId: string,
    assetsToGen: StoryboardAsset[],
    modelCode: string,
    aspectRatio: string,
  ) => {
    const scriptNode = latestDocRef.current.nodes.find((n) => n.id === scriptNodeId)
    if (!scriptNode || !assetsToGen.length) return
    const sp = normalizeScriptPayload(asRecord(scriptNode.payload))
    const size = computeFramelessNodeSize({ nodeType: 'image_v2', aspectRatio })

    setGeneratingScriptAssetIds((prev) => {
      const next = new Set(prev)
      assetsToGen.forEach((a) => next.add(a.id))
      return next
    })

    const createdNodeIds: string[] = []
    commitDocumentMutation((prev) => {
      const sNode = prev.nodes.find((n) => n.id === scriptNodeId) ?? scriptNode
      const existingAssetsCount = sp.assets.filter((a) => Boolean(a.canvas_node_id)).length
      const newNodes: CanvasNode[] = []
      const nextEdges = [...prev.edges]
      const nodeIdByAssetId = new Map<string, string>()

      assetsToGen.forEach((asset, idx) => {
        const nid = `node_${crypto.randomUUID().slice(0, 8)}`
        createdNodeIds.push(nid)
        nodeIdByAssetId.set(asset.id, nid)
        const catLabel =
          asset.category === 'character' ? '角色' : asset.category === 'scene' ? '场景' : '道具'
        const prompt =
          asset.description.trim() ||
          `${catLabel}设定图：${asset.name}，电影级高精度视觉设定，纯色干净背景，细节丰富`
        newNodes.push({
          id: nid,
          type: 'image_v2',
          position: {
            x: Math.round(sNode.position.x - size.width - 140),
            y: Math.round(sNode.position.y + (existingAssetsCount + idx) * (size.height + 56) - 60),
          },
          size,
          payload: {
            title: `@${asset.name} (${catLabel})`,
            name: asset.name,
            draft: {
              ...buildModelCompatibleDraftPatch(
                modelCode,
                imgCap,
                {
                  aspect_ratio: aspectRatio,
                  base_resolution: '1k',
                  quality: 'auto',
                  output_format: 'png',
                },
                false,
              ),
              task_type: 'text_to_image',
              prompt_template: prompt,
              output_image_count: 1,
            },
          },
        })
      })

      const groupLabel = `剧本设定资产 · ${sp.title}`
      const existingGrp = (prev.groups ?? []).find((g) => g.label === groupLabel)
      const nextGroups = existingGrp
        ? (prev.groups ?? []).map((g) =>
            g.id === existingGrp.id
              ? { ...g, node_ids: Array.from(new Set([...g.node_ids, ...createdNodeIds])) }
              : g,
          )
        : [
            ...(prev.groups ?? []),
            {
              id: `grp_${crypto.randomUUID().slice(0, 8)}`,
              label: groupLabel,
              background: '#8b5cf6',
              node_ids: createdNodeIds,
            },
          ]

      const updatedNodes = prev.nodes.map((n) => {
        if (n.id !== scriptNodeId) return n
        const currSp = normalizeScriptPayload(asRecord(n.payload))
        return {
          ...n,
          payload: {
            ...asRecord(n.payload),
            assets: currSp.assets.map((a) =>
              nodeIdByAssetId.has(a.id)
                ? { ...a, canvas_node_id: nodeIdByAssetId.get(a.id), asset_id: undefined }
                : a,
            ),
          },
        }
      })

      return {
        ...prev,
        nodes: [...updatedNodes, ...newNodes],
        edges: nextEdges,
        groups: nextGroups,
      }
    })

    const batchRes = await launchBatchCanvasNodes(createdNodeIds)
    if (batchRes.failed > 0) {
      setGeneratingScriptAssetIds(new Set())
      app.notify(
        batchRes.started > 0 ? 'warn' : 'error',
        batchRes.started > 0
          ? `已启动 ${batchRes.started} 项设定资产生成（入队等待认领），${batchRes.failed} 项提交失败：${batchRes.firstError || ''}`
          : batchRes.firstError || '启动设定资产生成失败',
      )
    } else if (batchRes.started > 0) {
      app.notify('success', `已提交 ${batchRes.started} 项设定资产至生成队列`)
    }
  }

  const handleBindExistingAssetToScript = (
    scriptNodeId: string,
    scriptAssetId: string,
    mediaAssetId: string,
    existingCanvasNodeId?: string,
  ) => {
    const hyd = hydratedAssetsRef.current[mediaAssetId]
    commitDocumentMutation((prev) => {
      const sNode = prev.nodes.find((n) => n.id === scriptNodeId)
      if (!sNode) return prev
      const currSp = normalizeScriptPayload(asRecord(sNode.payload))
      const targetAsset = currSp.assets.find((a) => a.id === scriptAssetId)
      if (!targetAsset) return prev

      let nodeId = existingCanvasNodeId
      const addedNodes: CanvasNode[] = []
      if (!nodeId || !prev.nodes.some((n) => n.id === nodeId)) {
        const sz = computeFramelessNodeSize({
          nodeType: 'image_v2',
          naturalWidth: hyd?.asset?.width,
          naturalHeight: hyd?.asset?.height,
        })
        nodeId = `node_${crypto.randomUUID().slice(0, 8)}`
        addedNodes.push({
          id: nodeId,
          type: 'image_v2',
          asset_id: mediaAssetId,
          position: {
            x: Math.round(sNode.position.x - sz.width - 140),
            y: Math.round(sNode.position.y),
          },
          size: sz,
          payload: {
            title: `@${targetAsset.name}`,
            name: targetAsset.name,
          },
        })
      }

      const nextEdges = [...prev.edges]
      if (!nextEdges.some((e) => e.source === nodeId && e.target === scriptNodeId)) {
        nextEdges.push({
          id: `edge_${crypto.randomUUID().slice(0, 8)}`,
          source: nodeId!,
          target: scriptNodeId,
          input_role: 'reference',
          ordinal: nextEdges.filter((e) => e.target === scriptNodeId).length,
        })
      }

      const nextNodes = prev.nodes.map((n) => {
        if (n.id !== scriptNodeId) return n
        return {
          ...n,
          payload: {
            ...asRecord(n.payload),
            assets: currSp.assets.map((a) =>
              a.id === scriptAssetId
                ? { ...a, asset_id: mediaAssetId, canvas_node_id: nodeId }
                : a,
            ),
          },
        }
      })

      return {
        ...prev,
        nodes: [...nextNodes, ...addedNodes],
        edges: nextEdges,
      }
    })
    app.notify('success', '资产已绑定至剧本并同步画布引用连线')
  }

  const shotMediaByNodeId = useMemo<Record<string, StoryboardLiveNodeMedia>>(() => {
    const map: Record<string, StoryboardLiveNodeMedia> = {}
    for (const n of doc.nodes) {
      const hyd = n.asset_id ? hydratedAssets[n.asset_id] : undefined
      const activeRun = activeRunByNodeId.get(n.id)
      const timing = activeRun
        ? describeTaskExecutionTiming({
            kind: activeRun.task_kind,
            status: activeRun.status,
            progressStage: activeRun.progress_stage,
            createdAt: activeRun.created_at,
            startedAt: activeRun.started_at,
            nowMs: nowTickMs,
          })
        : undefined
      map[n.id] = {
        nodeId: n.id,
        assetId: n.asset_id,
        thumbUrl: hyd?.thumbUrl || hyd?.posterUrl || hyd?.previewUrl || hyd?.contentUrl,
        fullUrl: hyd?.contentUrl || hyd?.previewUrl || hyd?.thumbUrl,
        posterUrl: hyd?.posterUrl || hyd?.thumbUrl,
        isRunning: activeRunNodeIdSet.has(n.id) || generatingNodeId === n.id,
        runId: activeRun?.id,
        phase: timing?.phase,
        badgeLabel: timing?.badgeLabel,
        hintLabel: timing?.hintLabel,
        canCancel: Boolean(activeRun && timing?.canCancel),
        isCancelling: Boolean(activeRun && cancellingRunIds.has(activeRun.id)),
        hasAudioTrack: Boolean(hyd?.asset?.audio_codec),
        durationSec: hyd?.asset?.duration_ms ? hyd.asset.duration_ms / 1000 : undefined,
        width: hyd?.asset?.width,
        height: hyd?.asset?.height,
      }
    }
    return map
  }, [
    activeRunByNodeId,
    activeRunNodeIdSet,
    cancellingRunIds,
    doc.nodes,
    generatingNodeId,
    hydratedAssets,
    nowTickMs,
  ])

  const handleRunScriptShotsKeyframes = async (
    scriptNodeId: string,
    options: {
      shotIds: string[]
      modelCode: string
      aspectRatio: string
      autoExecute: boolean
      rerunExisting?: boolean
    },
  ): Promise<{ started: number; skipped: number }> => {
    const sNodeInitial = latestDocRef.current.nodes.find((n) => n.id === scriptNodeId)
    if (!sNodeInitial) return { started: 0, skipped: 0 }
    let sp = normalizeScriptPayload(asRecord(sNodeInitial.payload))
    if (!sp.shots.length) {
      app.notify('warn', '请先在剧本中添加或生成分镜列表')
      return { started: 0, skipped: 0 }
    }

    const wantedSet = new Set(options.shotIds)
    const needsSynthesis = sp.shots.some(
      (s) => wantedSet.has(s.id) && s.visual_description.trim() && !s.final_prompt.trim(),
    )
    if (needsSynthesis) {
      const syn = await userApi.synthesizeStoryboardPrompts({
        mode: 'template',
        shots: sp.shots,
        assets: sp.assets,
      })
      const byId = new Map(syn.shots.map((x) => [x.shot_id, x]))
      const nextBindings: Record<string, typeof syn.shots[number]['reference_bindings']> = {
        ...sp.synthesized_bindings,
      }
      const mergedShots = sp.shots.map((shot) => {
        const found = byId.get(shot.id)
        if (!found) return shot
        nextBindings[shot.id] = found.reference_bindings
        return {
          ...shot,
          final_prompt: shot.final_prompt.trim() || found.final_prompt,
          video_motion_prompt: shot.video_motion_prompt.trim() || found.video_motion_prompt,
        }
      })
      sp = { ...sp, shots: mergedShots, synthesized_bindings: nextBindings }
    }

    const targetImgModel =
      imgCap?.model_groups.find((m) => m.code === options.modelCode) ?? imgCap?.model_groups[0]
    const imgModelRefCap = describeImageModelReferenceCapability(targetImgModel)

    const sz = computeFramelessNodeSize({
      nodeType: 'image_v2',
      aspectRatio: options.aspectRatio,
    })
    const runTargetNodeIds: string[] = []
    let skippedCount = 0
    let totalWiredRefs = 0
    let readyAssetsIgnoredByModel = 0

    commitDocumentMutation((prev) => {
      const sNode = prev.nodes.find((n) => n.id === scriptNodeId) ?? sNodeInitial
      const sSize = getNodeFramelessSize(sNode)
      const baseX = Math.round(sNode.position.x + sSize.width + 140)
      let nextNodes = [...prev.nodes]
      const nextEdges = [...prev.edges]
      const groupNodeIds: string[] = []
      let nextAssets = [...sp.assets]
      const nextSynthesizedBindings: Record<string, ShotAssetBinding[]> = {
        ...sp.synthesized_bindings,
      }

      const ensureCanvasNodeForAsset = (
        scriptAssetId: string,
        tagName: string,
        assetId: string,
        preferredNodeId?: string,
      ): CanvasNode => {
        if (preferredNodeId) {
          const found = nextNodes.find((n) => n.id === preferredNodeId)
          if (found) {
            if (!found.asset_id) {
              const patched = { ...found, asset_id: assetId }
              nextNodes = nextNodes.map((n) => (n.id === found.id ? patched : n))
              return patched
            }
            return found
          }
        }
        const byAsset = nextNodes.find((n) => n.type === 'image_v2' && n.asset_id === assetId)
        if (byAsset) {
          nextAssets = nextAssets.map((a) =>
            a.id === scriptAssetId
              ? { ...a, asset_id: assetId, canvas_node_id: byAsset.id }
              : a,
          )
          return byAsset
        }
        const hyd = hydratedAssetsRef.current[assetId]
        const refSize = computeFramelessNodeSize({
          nodeType: 'image_v2',
          naturalWidth: hyd?.asset?.width,
          naturalHeight: hyd?.asset?.height,
        })
        const createdId = `node_${crypto.randomUUID().slice(0, 8)}`
        const createdNode: CanvasNode = {
          id: createdId,
          type: 'image_v2',
          asset_id: assetId,
          position: {
            x: Math.round(sNode.position.x - refSize.width - 140),
            y: Math.round(
              sNode.position.y +
                Math.max(0, nextAssets.findIndex((a) => a.id === scriptAssetId)) *
                  (refSize.height + 48),
            ),
          },
          size: refSize,
          payload: {
            title: `@${tagName}`,
            name: tagName,
          },
        }
        nextNodes.push(createdNode)
        nextAssets = nextAssets.map((a) =>
          a.id === scriptAssetId ? { ...a, asset_id: assetId, canvas_node_id: createdId } : a,
        )
        return createdNode
      }

      const updatedShots = sp.shots.map((shot, idx) => {
        if (!wantedSet.has(shot.id)) {
          if (shot.keyframe_node_id) groupNodeIds.push(shot.keyframe_node_id)
          return shot
        }
        const rawPrompt = (shot.final_prompt || shot.visual_description).trim()
        if (!rawPrompt) {
          skippedCount += 1
          return shot
        }
        const existingNode = shot.keyframe_node_id
          ? nextNodes.find((n) => n.id === shot.keyframe_node_id)
          : undefined
        if (existingNode?.asset_id && !options.rerunExisting) {
          skippedCount += 1
          groupNodeIds.push(existingNode.id)
          return shot
        }

        // Live @asset resolution directly against current script.assets + canvas nodes
        // so Step-2 generated assets are ALWAYS bound even when final_prompt was pre-filled in Step 1!
        const liveResolved = resolveShotLiveAssetBindings(
          shot,
          nextAssets,
          nextNodes,
          sp.synthesized_bindings[shot.id],
        )
        const selectedRefResult = selectShotReferenceBindingsForLimit(
          liveResolved,
          imgModelRefCap.maxReferenceImages,
        )
        if (!imgModelRefCap.supportsReference && selectedRefResult.readyTotalCount > 0) {
          readyAssetsIgnoredByModel += selectedRefResult.readyTotalCount
        }

        const validRefs: CanvasNode[] = []
        const validRefMeta: typeof selectedRefResult.activeRefs = []
        for (const activeRef of selectedRefResult.activeRefs) {
          if (!activeRef.assetId) continue
          const refNode = ensureCanvasNodeForAsset(
            activeRef.scriptAssetId,
            activeRef.tagName,
            activeRef.assetId,
            activeRef.canvasNodeId,
          )
          validRefs.push(refNode)
          validRefMeta.push({ ...activeRef, canvasNodeId: refNode.id, assetId: refNode.asset_id })
        }
        totalWiredRefs += validRefs.length

        nextSynthesizedBindings[shot.id] = selectedRefResult.bindings.map((b) => {
          const matchedMeta = validRefMeta.find((m) => m.tagName === b.tag_name)
          return matchedMeta
            ? { ...b, asset_id: matchedMeta.assetId, canvas_node_id: matchedMeta.canvasNodeId }
            : b
        })

        const anchoredPrompt = buildAnchoredShotPrompt({
          basePrompt: shot.final_prompt,
          fallbackVisualDescription: shot.visual_description,
          shotNumber: shot.shot_number,
          shotSize: shot.shot_size,
          activeRefs: validRefMeta,
        })

        const draftPayload = {
          ...buildModelCompatibleDraftPatch(
            options.modelCode,
            imgCap,
            {
              aspect_ratio: options.aspectRatio,
              base_resolution: '1k',
              quality: 'auto',
              output_format: 'png',
            },
            validRefs.length > 0,
          ),
          task_type: validRefs.length > 0 ? 'image_edit' : 'text_to_image',
          prompt_template: anchoredPrompt,
          output_image_count: 1,
        }

        let nid = existingNode && !existingNode.asset_id ? existingNode.id : ''
        if (nid) {
          nextNodes = nextNodes.map((n) =>
            n.id === nid
              ? {
                  ...n,
                  payload: {
                    ...asRecord(n.payload),
                    title: `${sp.title} · 第 ${shot.shot_number} 镜 (${shot.shot_size})`,
                    draft: draftPayload,
                  },
                }
              : n,
          )
        } else {
          nid = `node_${crypto.randomUUID().slice(0, 8)}`
          nextNodes.push({
            id: nid,
            type: 'image_v2',
            position: {
              x: baseX,
              y: Math.round(sNode.position.y + idx * (sz.height + 64)),
            },
            size: sz,
            payload: {
              title: `${sp.title} · 第 ${shot.shot_number} 镜 (${shot.shot_size})`,
              draft: draftPayload,
            },
          })
        }

        if (!nextEdges.some((e) => e.source === scriptNodeId && e.target === nid)) {
          nextEdges.push({
            id: `edge_${crypto.randomUUID().slice(0, 8)}`,
            source: scriptNodeId,
            target: nid,
            source_handle: shot.id,
            input_role: 'script_context',
            ordinal: 0,
          })
        }
        // Replace any stale reference edges targeting `nid` so ordinal 1..K matches `参考图1..K`!
        for (let ei = nextEdges.length - 1; ei >= 0; ei -= 1) {
          if (nextEdges[ei].target === nid && nextEdges[ei].input_role === 'reference') {
            nextEdges.splice(ei, 1)
          }
        }
        validRefs.forEach((refNode, rIdx) => {
          nextEdges.push({
            id: `edge_${crypto.randomUUID().slice(0, 8)}`,
            source: refNode.id,
            target: nid,
            input_role: 'reference',
            ordinal: rIdx + 1,
          })
        })

        runTargetNodeIds.push(nid)
        groupNodeIds.push(nid)
        return {
          ...shot,
          final_prompt: anchoredPrompt,
          keyframe_node_id: nid,
        }
      })

      const grpLabel = `分镜画面 · ${sp.title}`
      const existingGrp = (prev.groups ?? []).find((g) => g.label === grpLabel)
      const nextGroups: CanvasGroup[] =
        groupNodeIds.length === 0
          ? prev.groups ?? []
          : existingGrp
            ? (prev.groups ?? []).map((g) =>
                g.id === existingGrp.id
                  ? { ...g, node_ids: Array.from(new Set([...g.node_ids, ...groupNodeIds])) }
                  : g,
              )
            : [
                ...(prev.groups ?? []),
                {
                  id: `grp_${crypto.randomUUID().slice(0, 8)}`,
                  label: grpLabel,
                  background: '#f59e0b',
                  node_ids: groupNodeIds,
                },
              ]

      const syncedAssets = nextAssets.map((a) => {
        if (a.asset_id || !a.canvas_node_id) return a
        const cn = nextNodes.find((n) => n.id === a.canvas_node_id)
        return cn?.asset_id ? { ...a, asset_id: cn.asset_id } : a
      })

      nextNodes = nextNodes.map((n) =>
        n.id === scriptNodeId
          ? {
              ...n,
              payload: {
                ...asRecord(n.payload),
                ...sp,
                assets: syncedAssets,
                synthesized_bindings: nextSynthesizedBindings,
                shots: updatedShots,
              },
            }
          : n,
      )

      return {
        ...prev,
        nodes: nextNodes,
        edges: nextEdges,
        groups: nextGroups,
      }
    })

    if (runTargetNodeIds.length === 0) {
      app.notify(
        'info',
        skippedCount > 0
          ? `未发现待生成的分镜图（已跳过 ${skippedCount} 个已生成或空描述镜头）`
          : '没有需要生成的分镜图',
      )
      return { started: 0, skipped: skippedCount }
    }

    if (options.autoExecute) {
      const batchRes = await launchBatchCanvasNodes(runTargetNodeIds)
      if (batchRes.failed > 0) {
        app.notify(
          batchRes.started > 0 ? 'warn' : 'error',
          batchRes.started > 0
            ? `已启动 ${batchRes.started} 镜分镜图（超并发任务已自动进入排队队列），${batchRes.failed} 镜提交失败：${batchRes.firstError || ''}`
            : batchRes.firstError || '批量启动分镜图失败',
        )
      } else {
        const refSummary =
          totalWiredRefs > 0
            ? `（已自动挂载 ${totalWiredRefs} 条 @资产 参考图连线）`
            : readyAssetsIgnoredByModel > 0
              ? '（注意：所选模型不支持参考图，已按纯文字生图）'
              : ''
        app.notify(
          readyAssetsIgnoredByModel > 0 ? 'warn' : 'success',
          `已提交 ${batchRes.started} 镜分镜图至生成队列${refSummary}${skippedCount > 0 ? `，跳过 ${skippedCount} 镜` : ''}`,
        )
      }
      return { started: batchRes.started, skipped: skippedCount }
    } else {
      await saveNow()
      app.notify('success', `已在画布创建 ${runTargetNodeIds.length} 个分镜生图节点`)
    }
    return { started: runTargetNodeIds.length, skipped: skippedCount }
  }

  const handleRunScriptShotsVideos = async (
    scriptNodeId: string,
    options: {
      shotIds: string[]
      mode: 'from_keyframe' | 'direct_text'
      modelCode: string
      resolution: string
      aspectRatio: string
      audioMode?: 'generated' | 'silent'
      autoExecute: boolean
      rerunExisting?: boolean
    },
  ): Promise<{ started: number; skipped: number }> => {
    const sNodeInitial = latestDocRef.current.nodes.find((n) => n.id === scriptNodeId)
    if (!sNodeInitial) return { started: 0, skipped: 0 }
    let sp = normalizeScriptPayload(asRecord(sNodeInitial.payload))
    if (!sp.shots.length) {
      app.notify('warn', '请先在剧本中添加或生成分镜列表')
      return { started: 0, skipped: 0 }
    }

    const wantedSet = new Set(options.shotIds)
    const needsSynthesis = sp.shots.some(
      (s) => wantedSet.has(s.id) && s.visual_description.trim() && !s.video_motion_prompt.trim(),
    )
    if (needsSynthesis) {
      const syn = await userApi.synthesizeStoryboardPrompts({
        mode: 'template',
        shots: sp.shots,
        assets: sp.assets,
      })
      const byId = new Map(syn.shots.map((x) => [x.shot_id, x]))
      const nextBindings: Record<string, typeof syn.shots[number]['reference_bindings']> = {
        ...sp.synthesized_bindings,
      }
      const mergedShots = sp.shots.map((shot) => {
        const found = byId.get(shot.id)
        if (!found) return shot
        nextBindings[shot.id] = found.reference_bindings
        return {
          ...shot,
          final_prompt: shot.final_prompt.trim() || found.final_prompt,
          video_motion_prompt: shot.video_motion_prompt.trim() || found.video_motion_prompt,
        }
      })
      sp = { ...sp, shots: mergedShots, synthesized_bindings: nextBindings }
    }

    const targetVidModel =
      vidCap?.model_groups.find((m) => m.code === options.modelCode) ?? vidCap?.model_groups[0]
    const vidModelRefCap = describeVideoModelReferenceCapability(targetVidModel)
    if (options.mode === 'from_keyframe' && !vidModelRefCap.supportsFirstFrame) {
      app.notify(
        'warn',
        `当前所选视频模型「${targetVidModel?.name || options.modelCode}」仅支持纯文生视频，不支持基于分镜首帧图生视频，请切换支持首帧图的视频模型。`,
      )
      return { started: 0, skipped: options.shotIds.length }
    }

    const sz = computeFramelessNodeSize({
      nodeType: 'video_v2',
      aspectRatio: options.aspectRatio,
    })
    const runTargetNodeIds: string[] = []
    let skippedMissingKeyframe = 0
    let skippedOther = 0
    let totalDirectRefEdges = 0
    let directAssetsUnsupportedCount = 0

    commitDocumentMutation((prev) => {
      const sNode = prev.nodes.find((n) => n.id === scriptNodeId) ?? sNodeInitial
      const sSize = getNodeFramelessSize(sNode)
      const baseX = Math.round(sNode.position.x + sSize.width + 760)
      let nextNodes = [...prev.nodes]
      const nextEdges = [...prev.edges]
      const groupNodeIds: string[] = []
      let nextAssets = [...sp.assets]

      const updatedShots = sp.shots.map((shot, idx) => {
        if (!wantedSet.has(shot.id)) {
          if (shot.video_node_id) groupNodeIds.push(shot.video_node_id)
          return shot
        }

        const keyframeNode = shot.keyframe_node_id
          ? nextNodes.find((n) => n.id === shot.keyframe_node_id && Boolean(n.asset_id))
          : undefined

        if (options.mode === 'from_keyframe' && !keyframeNode?.asset_id) {
          skippedMissingKeyframe += 1
          if (shot.video_node_id) groupNodeIds.push(shot.video_node_id)
          return shot
        }

        const rawPrompt = (shot.video_motion_prompt || shot.visual_description).trim()
        if (!rawPrompt) {
          skippedOther += 1
          return shot
        }

        const existingVidNode = shot.video_node_id
          ? nextNodes.find((n) => n.id === shot.video_node_id)
          : undefined
        if (existingVidNode?.asset_id && !options.rerunExisting) {
          skippedOther += 1
          groupNodeIds.push(existingVidNode.id)
          return shot
        }

        const wantFirstFrame = options.mode === 'from_keyframe' && Boolean(keyframeNode?.asset_id)
        const directRefNodes: CanvasNode[] = []
        let finalVideoPrompt = rawPrompt

        if (!wantFirstFrame && options.mode === 'direct_text') {
          const liveResolved = resolveShotLiveAssetBindings(
            shot,
            nextAssets,
            nextNodes,
            sp.synthesized_bindings[shot.id],
          )
          const selectedRefs = selectShotReferenceBindingsForLimit(
            liveResolved,
            vidModelRefCap.supportsMultiAssetRef ? vidModelRefCap.maxReferenceImages : 0,
          )
          if (!vidModelRefCap.supportsMultiAssetRef && selectedRefs.readyTotalCount > 0) {
            directAssetsUnsupportedCount += selectedRefs.readyTotalCount
          }
          const activeMeta: typeof selectedRefs.activeRefs = []
          for (const activeRef of selectedRefs.activeRefs) {
            if (!activeRef.assetId) continue
            let refNode =
              (activeRef.canvasNodeId
                ? nextNodes.find((n) => n.id === activeRef.canvasNodeId)
                : undefined) ??
              nextNodes.find((n) => n.type === 'image_v2' && n.asset_id === activeRef.assetId)
            if (!refNode) {
              const refSz = computeFramelessNodeSize({ nodeType: 'image_v2' })
              const createdId = `node_${crypto.randomUUID().slice(0, 8)}`
              refNode = {
                id: createdId,
                type: 'image_v2',
                asset_id: activeRef.assetId,
                position: {
                  x: Math.round(sNode.position.x - refSz.width - 140),
                  y: Math.round(sNode.position.y),
                },
                size: refSz,
                payload: { title: `@${activeRef.tagName}`, name: activeRef.tagName },
              }
              nextNodes.push(refNode)
              nextAssets = nextAssets.map((a) =>
                a.id === activeRef.scriptAssetId
                  ? { ...a, asset_id: activeRef.assetId, canvas_node_id: createdId }
                  : a,
              )
            }
            directRefNodes.push(refNode)
            activeMeta.push(activeRef)
          }
          totalDirectRefEdges += directRefNodes.length
          if (activeMeta.length > 0) {
            finalVideoPrompt = buildAnchoredShotPrompt({
              basePrompt: shot.video_motion_prompt,
              fallbackVisualDescription: shot.visual_description,
              shotNumber: shot.shot_number,
              shotSize: shot.shot_size,
              activeRefs: activeMeta,
            })
          }
        }

        const wantDirectMultiRef = !wantFirstFrame && directRefNodes.length > 0
        const requestedAudioMode: 'generated' | 'silent' =
          (options.audioMode ?? sp.shot_video_audio_mode ?? 'generated') === 'silent'
            ? 'silent'
            : 'generated'
        const snappedDraft = {
          ...buildVideoModelCompatibleDraftPatch(
            options.modelCode,
            vidCap,
            {
              task_type: wantFirstFrame
                ? 'image_to_video'
                : wantDirectMultiRef
                  ? 'reference_to_video'
                  : 'text_to_video',
              duration_seconds: shot.duration_sec || 5,
              resolution: options.resolution || '720p',
              aspect_ratio: options.aspectRatio,
              audio_mode: requestedAudioMode,
            },
            wantFirstFrame,
            wantDirectMultiRef,
          ),
          prompt_template: finalVideoPrompt,
          output_count: 1,
        }

        let vidId = existingVidNode && !existingVidNode.asset_id ? existingVidNode.id : ''
        if (vidId) {
          nextNodes = nextNodes.map((n) =>
            n.id === vidId
              ? {
                  ...n,
                  payload: {
                    ...asRecord(n.payload),
                    title: `${sp.title} · 镜头 ${shot.shot_number} 视频`,
                    draft: snappedDraft,
                  },
                }
              : n,
          )
        } else {
          vidId = `node_${crypto.randomUUID().slice(0, 8)}`
          nextNodes.push({
            id: vidId,
            type: 'video_v2',
            position: {
              x: baseX,
              y: Math.round(sNode.position.y + idx * (sz.height + 64)),
            },
            size: sz,
            payload: {
              title: `${sp.title} · 镜头 ${shot.shot_number} 视频`,
              draft: snappedDraft,
            },
          })
        }

        if (!nextEdges.some((e) => e.source === scriptNodeId && e.target === vidId)) {
          nextEdges.push({
            id: `edge_${crypto.randomUUID().slice(0, 8)}`,
            source: scriptNodeId,
            target: vidId,
            source_handle: shot.id,
            input_role: 'script_context',
            ordinal: 0,
          })
        }

        // Clean stale visual edges (`first_frame` / `reference_image`) targeting `vidId` before re-wiring
        for (let ei = nextEdges.length - 1; ei >= 0; ei -= 1) {
          if (
            nextEdges[ei].target === vidId &&
            (nextEdges[ei].input_role === 'first_frame' ||
              nextEdges[ei].input_role === 'reference_image')
          ) {
            nextEdges.splice(ei, 1)
          }
        }

        if (wantFirstFrame && keyframeNode) {
          nextEdges.push({
            id: `edge_${crypto.randomUUID().slice(0, 8)}`,
            source: keyframeNode.id,
            target: vidId,
            input_role: 'first_frame',
            ordinal: 1,
          })
        } else if (wantDirectMultiRef) {
          directRefNodes.forEach((refNode, rIdx) => {
            nextEdges.push({
              id: `edge_${crypto.randomUUID().slice(0, 8)}`,
              source: refNode.id,
              target: vidId,
              input_role: 'reference_image',
              ordinal: rIdx + 1,
            })
          })
        }

        runTargetNodeIds.push(vidId)
        groupNodeIds.push(vidId)
        return { ...shot, video_node_id: vidId }
      })

      const grpLabel = `分镜视频 · ${sp.title}`
      const existingGrp = (prev.groups ?? []).find((g) => g.label === grpLabel)
      const nextGroups: CanvasGroup[] =
        groupNodeIds.length === 0
          ? prev.groups ?? []
          : existingGrp
            ? (prev.groups ?? []).map((g) =>
                g.id === existingGrp.id
                  ? { ...g, node_ids: Array.from(new Set([...g.node_ids, ...groupNodeIds])) }
                  : g,
              )
            : [
                ...(prev.groups ?? []),
                {
                  id: `grp_${crypto.randomUUID().slice(0, 8)}`,
                  label: grpLabel,
                  background: '#06b6d4',
                  node_ids: groupNodeIds,
                },
              ]

      nextNodes = nextNodes.map((n) =>
        n.id === scriptNodeId
          ? {
              ...n,
              payload: {
                ...asRecord(n.payload),
                ...sp,
                assets: nextAssets,
                shots: updatedShots,
              },
            }
          : n,
      )

      return {
        ...prev,
        nodes: nextNodes,
        edges: nextEdges,
        groups: nextGroups,
      }
    })

    const totalSkipped = skippedMissingKeyframe + skippedOther
    if (runTargetNodeIds.length === 0) {
      if (skippedMissingKeyframe > 0) {
        app.notify(
          'warn',
          `当前为「基于分镜图生视频」模式，${skippedMissingKeyframe} 个镜头尚未生成分镜图（已自动跳过）。请先生成分镜图，或切换为「不生分镜图 · 直接生视频」。`,
        )
      } else {
        app.notify('info', '没有需要生成的分镜视频（已完成或提示词为空）')
      }
      return { started: 0, skipped: totalSkipped }
    }

    if (options.autoExecute) {
      const batchRes = await launchBatchCanvasNodes(runTargetNodeIds)
      if (batchRes.failed > 0) {
        app.notify(
          batchRes.started > 0 ? 'warn' : 'error',
          batchRes.started > 0
            ? `已启动 ${batchRes.started} 镜视频合成（超并发任务自动排队），${batchRes.failed} 镜提交失败：${batchRes.firstError || ''}`
            : batchRes.firstError || '批量启动分镜视频失败',
        )
      } else {
        const directNote =
          totalDirectRefEdges > 0
            ? `（已自动挂载 ${totalDirectRefEdges} 条 @资产 多图参考连线）`
            : directAssetsUnsupportedCount > 0
              ? '（注意：所选视频模型不支持多资产直出参考，已按纯文生视频执行）'
              : ''
        app.notify(
          directAssetsUnsupportedCount > 0 ? 'warn' : 'success',
          `已提交 ${batchRes.started} 镜视频至合成队列${directNote}${totalSkipped > 0 ? `，跳过 ${totalSkipped} 镜` : ''}`,
        )
      }
      return { started: batchRes.started, skipped: totalSkipped }
    } else {
      await saveNow()
      app.notify('success', `已在画布创建 ${runTargetNodeIds.length} 个分镜视频节点`)
    }
    return { started: runTargetNodeIds.length, skipped: totalSkipped }
  }

  const handleUploadReferenceFilesForNode = async (targetNodeId: string, files: FileList | null) => {
    if (!files?.length || !projects.selectedProjectID) return
    setUploadingRef(true)
    try {
      const targetNode = latestDocRef.current.nodes.find((n) => n.id === targetNodeId)
      if (!targetNode) return
      let idx = 0
      for (const file of Array.from(files).slice(0, 3)) {
        const uploaded = await uploadUnifiedImage(file, projects.selectedProjectID, userApi, {
          accessToken: token,
        })
        const ready = await waitForReadyMediaAsset(
          uploaded,
          projects.selectedProjectID,
          userApi.getMediaAsset,
        )
        const refSize = computeFramelessNodeSize({
          nodeType: 'image_v2',
          naturalWidth: ready.width,
          naturalHeight: ready.height,
        })
        const refNodeId = `node_${crypto.randomUUID().slice(0, 8)}`
        const refNode: CanvasNode = {
          id: refNodeId,
          type: 'image_v2',
          asset_id: ready.id,
          position: {
            x: Math.round(targetNode.position.x - refSize.width - 96),
            y: Math.round(targetNode.position.y + idx * (refSize.height + 54)),
          },
          size: refSize,
          payload: {
            title: ready.name || file.name,
            name: ready.name || file.name,
            ...(ready.width ? { width: ready.width } : {}),
            ...(ready.height ? { height: ready.height } : {}),
          },
        }
        commitDocumentMutation((prev) => {
          const tNode = prev.nodes.find((n) => n.id === targetNodeId)
          const nextEdges = [...prev.edges]
          if (autoLinkEnabled && tNode) {
            const role = pickLegalEdgeRole(refNode, tNode, nextEdges)
            if (role) {
              nextEdges.push({
                id: `edge_${crypto.randomUUID().slice(0, 8)}`,
                source: refNodeId,
                target: targetNodeId,
                input_role: role,
                ordinal: nextEdges.filter((e) => e.target === targetNodeId).length,
              })
            }
          }
          const updatedNodes = prev.nodes.map((n) => {
            if (n.id !== targetNodeId || !autoLinkEnabled) return n
            const currDraft = asRecord(n.payload?.draft)
            return {
              ...n,
              payload: {
                ...asRecord(n.payload),
                draft: {
                  ...currDraft,
                  task_type: isMediaVideoNode(n) ? 'image_to_video' : 'image_edit',
                },
              },
            }
          })
          return {
            ...prev,
            nodes: [...updatedNodes, refNode],
            edges: nextEdges,
          }
        })
        idx += 1
      }
      app.notify('success', autoLinkEnabled ? '参考图已上传并自动连线' : '参考图已上传至画布')
    } catch (err) {
      app.notify('error', err instanceof Error ? err.message : '上传参考图失败')
    } finally {
      setUploadingRef(false)
    }
  }

  /* ---------------- 13. Screen-Space Anchors for Floating Toolbars ---------------- */
  // Recomputes cleanly whenever selection, node geometry, or camera settles (`cameraEpoch`)
  const primaryNodeScreenAnchor = useMemo(() => {
    void cameraEpoch
    if (!primarySelectedNode || isGestureActive) return null
    const sz = getNodeFramelessSize(primarySelectedNode)
    const topCenter = worldToScreen(
      primarySelectedNode.position.x + sz.width / 2,
      primarySelectedNode.position.y - 26,
    )
    const bottomCenter = worldToScreen(
      primarySelectedNode.position.x + sz.width / 2,
      primarySelectedNode.position.y + sz.height,
    )
    return { topCenter, bottomCenter, size: sz }
  }, [cameraEpoch, getNodeFramelessSize, isGestureActive, primarySelectedNode, worldToScreen])

  const groupOrMultiScreenAnchor = useMemo(() => {
    void cameraEpoch
    if (isGestureActive) return null
    if (activeGroup) {
      const b = computeGroupBounds(activeGroup, doc.nodes, getNodeFramelessSize)
      if (!b) return null
      return worldToScreen(b.x + b.width / 2, b.y)
    }
    if (selectedNodeIds.length >= 2) {
      const members = doc.nodes.filter((n) => selectedNodeIds.includes(n.id))
      const b = computeNodesBoundingBox(members, getNodeFramelessSize, 16)
      if (!b) return null
      return worldToScreen(b.x + b.width / 2, b.y)
    }
    return null
  }, [
    activeGroup,
    cameraEpoch,
    doc.nodes,
    getNodeFramelessSize,
    isGestureActive,
    selectedNodeIds,
    worldToScreen,
  ])

  const runnableNodesInSelection = useMemo(() => {
    const ids = activeGroup ? activeGroup.node_ids : selectedNodeIds
    return doc.nodes.filter(
      (n) =>
        ids.includes(n.id) &&
        !n.asset_id &&
        (n.type === 'image_v2' || n.type === 'video_v2') &&
        Boolean(String(asRecord(n.payload?.draft).prompt_template ?? '').trim()),
    )
  }, [activeGroup, doc.nodes, selectedNodeIds])

  const openNodeInspector = (node: CanvasNode) => {
    const hyd = node.asset_id ? hydratedAssets[node.asset_id] : undefined
    const draft = asRecord(node.payload?.draft)
    const isVid = isMediaVideoNode(node)
    const isAud = isMediaAudioNode(node)
    const mKind: 'video' | 'audio' | 'image' = isAud ? 'audio' : isVid ? 'video' : 'image'
    const sz = getNodeFramelessSize(node)
    const title = String(
      hyd?.asset?.name ||
        node.payload?.title ||
        (isAud ? 'Audio' : isVid ? 'Video' : 'Image'),
    )
    setInspectorRecord({
      id: node.id,
      assetId: node.asset_id,
      context: 'owned',
      mediaType: mKind,
      title,
      statusLabel: node.asset_id ? '已完成' : '待生成',
      statusTone: node.asset_id ? 'success' : 'neutral',
      prompt: String(draft.prompt_template ?? node.payload?.prompt ?? '画布导入资产'),
      modelName: String(
        draft.route_model_code || (isAud ? '音频素材' : isVid ? '视频模型' : '图像模型'),
      ),
      aspectRatio: isAud
        ? '立体声 / 原声'
        : String(draft.aspect_ratio || `${sz.width}:${sz.height}`),
      resolutionLabel: isAud
        ? (hyd?.asset?.audio_codec || hyd?.asset?.container || 'AUDIO').toUpperCase()
        : hyd?.asset?.width
          ? `${hyd.asset.width} × ${hyd.asset.height}`
          : String(draft.base_resolution || draft.resolution || '').toUpperCase(),
      outputs: [
        {
          id: node.asset_id || node.id,
          mediaType: mKind,
          previewUrl: hyd?.contentUrl || hyd?.previewUrl,
          downloadUrl: node.asset_id
            ? userApi.mediaAssetContentUrl(node.asset_id, 'download', token)
            : hyd?.contentUrl || hyd?.previewUrl,
          posterUrl: hyd?.posterUrl,
          width: hyd?.asset?.width,
          height: hyd?.asset?.height,
          durationSec:
            (isVid || isAud) && hyd?.asset?.duration_ms
              ? Number((hyd.asset.duration_ms / 1000).toFixed(1))
              : undefined,
          formatLabel: (
            hyd?.asset?.container ||
            hyd?.asset?.mime_type?.split('/')[1] ||
            ''
          ).toUpperCase(),
        },
      ],
    })
  }

  const openNodeMediaPreview = useCallback(
    (node: CanvasNode) => {
      if (!node.asset_id) return
      const hyd = hydratedAssetsRef.current[node.asset_id]
      const fullUrl = hyd?.contentUrl || hyd?.previewUrl || hyd?.thumbUrl
      if (!fullUrl) return
      const isVid = isMediaVideoNode(node)
      const isAud = isMediaAudioNode(node)
      const mKind: 'video' | 'audio' | 'image' = isAud ? 'audio' : isVid ? 'video' : 'image'
      const draft = asRecord(node.payload?.draft)
      const durSec = hyd?.asset?.duration_ms
        ? hyd.asset.duration_ms / 1000
        : Number(draft.duration_seconds || 5)
      const resStr = isAud
        ? (hyd?.asset?.container || hyd?.asset?.mime_type?.split('/')[1] || 'AUDIO').toUpperCase()
        : hyd?.asset?.width
          ? `${hyd.asset.width} × ${hyd.asset.height}`
          : String(draft.resolution || draft.base_resolution || '').toUpperCase()
      setLightboxSlides({
        slides: [
          {
            id: node.id,
            url: fullUrl,
            posterUrl: isVid ? hyd?.posterUrl : undefined,
            downloadUrl: userApi.mediaAssetContentUrl(node.asset_id, 'download', token),
            title: String(hyd?.asset?.name || node.payload?.title || '画布原片预览'),
            subtitle: resStr || undefined,
            mediaType: mKind,
            hasAudioTrack: isVid ? Boolean(hyd?.asset?.audio_codec) : undefined,
            durationSec: isVid || isAud ? durSec : undefined,
          },
        ],
        index: 0,
      })
    },
    [token],
  )

  const downloadNodeAsset = async (node: CanvasNode) => {
    if (!node.asset_id) return
    const href = userApi.mediaAssetContentUrl(node.asset_id, 'download', token)
    triggerStudioMediaDownload(href, String(node.payload?.title || `mikiko-${node.id}`))
  }

  if (loading) {
    return (
      <div className="grid h-[calc(100dvh-24px)] w-full place-items-center bg-[var(--u-bg)]">
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] px-8 py-6 shadow-xl">
          <Loader2 size={22} className="animate-spin text-amber-400" />
          <span className="text-xs font-semibold text-[var(--u-text-2)]">
            正在载入无边框创意画布…
          </span>
        </div>
      </div>
    )
  }

  const groups = doc.groups ?? []
  const activeRunsCount = activeRunNodeIdSet.size

  return (
    <div
      ref={containerRef}
      data-studio-infinite-canvas
      data-frameless-canvas-engine="120fps"
      style={{ '--canvas-zoom': doc.viewport.zoom } as React.CSSProperties}
      onPointerDown={handleBackgroundPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={(e) => {
        e.preventDefault()
        setNodeContextMenu(null)
        const w = screenToWorld(e.clientX, e.clientY)
        setPortSpawnMenu({
          screenX: Math.min(window.innerWidth - 230, Math.max(16, e.clientX)),
          screenY: Math.min(window.innerHeight - 250, Math.max(64, e.clientY)),
          worldX: w.x,
          worldY: w.y,
        })
      }}
      className={cn(
        'relative h-[calc(100dvh-16px)] min-h-[640px] w-full overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-bg-canvas,var(--u-bg))] select-none',
        cursorMode === 'marquee'
          ? 'cursor-crosshair'
          : spaceDown
            ? 'cursor-grab active:cursor-grabbing'
            : 'cursor-default',
      )}
    >
      {/* =====================================================================
       * 1. GPU-ACCELERATED SVG PATTERN DOT-GRID (Zero CPU Full-Screen Repaint!)
       * =================================================================== */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
      >
        <defs>
          <pattern
            ref={dotPatternRef}
            id="studio-canvas-dot-pattern"
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${doc.viewport.x} ${doc.viewport.y}) scale(${doc.viewport.zoom})`}
          >
            <circle cx="1.5" cy="1.5" r="1.15" fill="var(--u-dot-grid, rgba(148, 163, 184, 0.55))" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#studio-canvas-dot-pattern)" />
      </svg>

      {/* =====================================================================
       * 2. TOP HEADER BAR (Back, Inline Title Rename, Canvas Switcher, Sync, Undo/Redo)
       * =================================================================== */}
      <div
        data-canvas-hud
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none absolute inset-x-4 top-4 z-30 flex flex-wrap items-center justify-between gap-3"
      >
        {/* Top-Left Pill */}
        <div className="pointer-events-auto relative flex items-center gap-2 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/92 px-3 py-1.5 shadow-xl backdrop-blur-2xl">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 text-xs font-semibold text-[var(--u-text)] transition-colors hover:border-amber-400"
          >
            <ArrowLeft size={14} />
            <span>画布列表</span>
          </button>

          <span className="h-4 w-px bg-[var(--u-border)]" />

          {/* Inline Editable Canvas Name */}
          <input
            type="text"
            aria-label="画布标题"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            onBlur={() => void commitCanvasRename()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            className="h-8 w-44 rounded-xl bg-transparent px-2 text-xs font-bold text-[var(--u-text)] transition-colors hover:bg-[var(--u-surface-hover)] focus:bg-[var(--u-surface)] focus:ring-1 focus:ring-amber-400 focus:outline-none sm:w-52"
          />

          {/* Quick Project Canvas Switcher */}
          <button
            type="button"
            title="快速切换画布项目"
            onClick={() => setSwitcherOpen((o) => !o)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
          >
            <ChevronDown size={14} />
          </button>

          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold',
              syncState === 'saving'
                ? 'bg-amber-400/15 text-amber-400'
                : syncState === 'error'
                  ? 'cursor-pointer bg-rose-500/15 text-rose-400'
                  : 'bg-emerald-500/14 text-emerald-400',
            )}
            onClick={() => {
              if (syncState === 'error') void saveNow()
            }}
          >
            {syncState === 'saving' ? (
              <Loader2 size={10} className="animate-spin" />
            ) : (
              <Cloud size={10} />
            )}
            <span>
              {syncState === 'saving' ? '同步中' : syncState === 'error' ? '点击重试' : '已同步'}
            </span>
          </span>

          {/* Quick Canvas Switcher Dropdown */}
          <AnimatePresence>
            {switcherOpen ? (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="absolute top-full left-0 z-50 mt-2 w-72 space-y-1 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-2 shadow-2xl backdrop-blur-2xl"
              >
                <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-[var(--u-muted)]">
                  <span>当前项目画布</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!projects.selectedProjectID) return
                      const created = await userApi.createCanvas({
                        project_id: projects.selectedProjectID,
                        name: `未命名画布 (${projectCanvases.length + 1})`,
                        template: 'blank',
                      })
                      setSwitcherOpen(false)
                      app.navigate('creative-canvas', { canvasId: created.id })
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400/15 px-2 py-0.5 text-[10.5px] font-bold text-amber-400 hover:bg-amber-400/25"
                  >
                    <Plus size={11} />
                    <span>新建</span>
                  </button>
                </div>
                <div className="max-h-60 space-y-0.5 overflow-y-auto">
                  {projectCanvases.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSwitcherOpen(false)
                        if (c.id !== canvasID) {
                          app.navigate('creative-canvas', { canvasId: c.id })
                        }
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                        c.id === canvasID
                          ? 'bg-amber-400/14 font-bold text-[var(--u-accent-text)]'
                          : 'text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]',
                      )}
                    >
                      <span className="truncate">{c.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--u-muted)]">
                        {Array.isArray(c.document?.nodes) ? c.document.nodes.length : 0} 节点
                      </span>
                    </button>
                  ))}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* Top-Right Pill (Active Runs Badge + Undo / Redo) */}
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/92 px-2.5 py-1.5 shadow-xl backdrop-blur-2xl">
          {activeRunsCount > 0 ? (
            <span className="mr-1 inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-400">
              <Loader2 size={12} className="animate-spin" />
              <span>{activeRunsCount} 节点合成中</span>
            </span>
          ) : null}

          <button
            type="button"
            aria-label="撤销 (⌘Z)"
            title="撤销 (⌘Z)"
            disabled={past.length === 0}
            onClick={handleUndo}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)] disabled:opacity-35"
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            aria-label="重做 (⌘⇧Z)"
            title="重做 (⌘⇧Z)"
            disabled={future.length === 0}
            onClick={handleRedo}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)] disabled:opacity-35"
          >
            <Redo2 size={15} />
          </button>
        </div>
      </div>

      {/* =====================================================================
       * 3. LEFT COMPACT VERTICAL ICON RAIL + COLLAPSIBLE OUTLINE DRAWER
       * =================================================================== */}
      <div
        data-canvas-hud
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none absolute top-20 left-4 z-30 flex items-start gap-2.5"
      >
        <div className="pointer-events-auto flex flex-col gap-1.5 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/92 p-1.5 shadow-xl backdrop-blur-2xl">
          <button
            type="button"
            title="添加元素"
            aria-label="添加元素"
            onClick={() => setLeftPanel((p) => (p === 'add' ? null : 'add'))}
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-xl transition-colors',
              leftPanel === 'add'
                ? 'bg-amber-400 text-zinc-950'
                : 'text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]',
            )}
          >
            <Plus size={18} />
          </button>

          <button
            type="button"
            title="节点与分组列表"
            aria-label="节点与分组列表"
            onClick={() => setLeftPanel((p) => (p === 'outline' ? null : 'outline'))}
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-xl transition-colors',
              leftPanel === 'outline'
                ? 'bg-amber-400/20 text-amber-400'
                : 'text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]',
            )}
          >
            <Layers size={17} />
          </button>

          <button
            type="button"
            title="从资产库置入素材"
            aria-label="从资产库置入素材"
            onClick={() => {
              setLeftPanel(null)
              setAssetPickerMode({ kind: 'place' })
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--u-muted)] transition-colors hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
          >
            <FolderOpen size={17} />
          </button>

          <button
            type="button"
            title="操作与快捷键指南"
            aria-label="操作与快捷键指南"
            onClick={() => setLeftPanel((p) => (p === 'shortcuts' ? null : 'shortcuts'))}
            className={cn(
              'flex h-9 w-9 items-center justify-center rounded-xl transition-colors',
              leftPanel === 'shortcuts'
                ? 'bg-amber-400/20 text-amber-400'
                : 'text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]',
            )}
          >
            <HelpCircle size={17} />
          </button>
        </div>

        {/* Left Popout Drawer (`添加元素` / `节点大纲` / `快捷键`) */}
        <AnimatePresence>
          {leftPanel === 'add' ? (
            <motion.div
              initial={{ opacity: 0, x: -8, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -8, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-auto w-52 space-y-1 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/96 p-2 shadow-2xl backdrop-blur-2xl"
            >
              <div className="px-2 py-1 text-[11px] font-semibold text-[var(--u-muted)]">
                添加无边框元素
              </div>
              <button
                type="button"
                onClick={() => {
                  const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2 - 70)
                  spawnFramelessNode({
                    kind: 'image_v2',
                    worldX: c.x - 280,
                    worldY: c.y - 160,
                  })
                  setLeftPanel(null)
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
              >
                <ImageIcon size={15} className="text-amber-400" />
                <span>图片生成元素</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2 - 70)
                  spawnFramelessNode({
                    kind: 'video_v2',
                    worldX: c.x - 280,
                    worldY: c.y - 160,
                  })
                  setLeftPanel(null)
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
              >
                <Film size={15} className="text-cyan-400" />
                <span>视频运镜元素</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2 - 40)
                  spawnFramelessNode({
                    kind: 'script_v2',
                    worldX: c.x - 220,
                    worldY: c.y - 150,
                  })
                  setLeftPanel(null)
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
              >
                <Clapperboard size={15} className="text-violet-400" />
                <span>剧本 / 分镜脚本节点</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2 - 50)
                  spawnFramelessNode({
                    kind: 'audio_v2',
                    worldX: c.x - 180,
                    worldY: c.y - 90,
                  })
                  setLeftPanel(null)
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
              >
                <Music2 size={15} className="text-rose-400" />
                <span>音频播放与创作节点</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2 - 30)
                  spawnFramelessNode({
                    kind: 'clip_editor_v2',
                    worldX: c.x - 228,
                    worldY: c.y - 144,
                  })
                  setLeftPanel(null)
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
              >
                <Scissors size={15} className="text-sky-400" />
                <span>在线剪辑器节点</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const c = screenToWorld(window.innerWidth / 2, window.innerHeight / 2)
                  spawnFramelessNode({
                    kind: 'note',
                    worldX: c.x - 140,
                    worldY: c.y - 110,
                  })
                  setLeftPanel(null)
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
              >
                <StickyNote size={15} className="text-emerald-400" />
                <span>创意灵感便签</span>
              </button>
            </motion.div>
          ) : null}

          {leftPanel === 'outline' ? (
            <motion.div
              initial={{ opacity: 0, x: -8, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -8, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-auto max-h-[62dvh] w-60 space-y-2 overflow-y-auto rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/96 p-2.5 shadow-2xl backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between px-1.5 text-[11px] font-bold text-[var(--u-muted)]">
                <span>画布元素大纲 ({doc.nodes.length})</span>
                <button
                  type="button"
                  onClick={() => setLeftPanel(null)}
                  className="rounded p-0.5 hover:text-[var(--u-text)]"
                >
                  <X size={13} />
                </button>
              </div>

              {groups.length > 0 ? (
                <div className="space-y-1">
                  <div className="px-1.5 font-mono text-[10px] text-[var(--u-faint)]">分组区域</div>
                  {groups.map((grp) => {
                    const meta = groupColorMeta(grp.background)
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => {
                          setSelectedGroupId(grp.id)
                          setSelectedNodeIds(grp.node_ids)
                          const b = computeGroupBounds(grp, doc.nodes, getNodeFramelessSize)
                          if (b) focusCameraOnBounds(b)
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs',
                          selectedGroupId === grp.id
                            ? 'bg-amber-400/15 font-bold text-[var(--u-accent-text)]'
                            : 'text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            style={{ backgroundColor: meta.swatch }}
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                          />
                          <span className="truncate">{grp.label}</span>
                        </span>
                        <span className="font-mono text-[10px] text-[var(--u-muted)]">
                          {grp.node_ids.length}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : null}

              <div className="space-y-0.5">
                <div className="px-1.5 font-mono text-[10px] text-[var(--u-faint)]">全部节点</div>
                {doc.nodes.map((n) => {
                  const isVid = isMediaVideoNode(n)
                  const isNote = n.type === 'note'
                  const hyd = n.asset_id ? hydratedAssets[n.asset_id] : undefined
                  const label = String(
                    hyd?.asset?.name ||
                      n.payload?.title ||
                      (isNote ? '便签' : isVid ? 'Video' : 'Image'),
                  )
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setSelectedGroupId(null)
                        setSelectedNodeIds([n.id])
                        const sz = getNodeFramelessSize(n)
                        focusCameraOnBounds({
                          x: n.position.x - 40,
                          y: n.position.y - 60,
                          width: sz.width + 80,
                          height: sz.height + 180,
                        })
                      }}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors',
                        selectedNodeIds.includes(n.id) && !selectedGroupId
                          ? 'bg-amber-400/15 font-semibold text-[var(--u-accent-text)]'
                          : 'text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]',
                      )}
                    >
                      {isNote ? (
                        <StickyNote size={13} className="shrink-0 text-emerald-400" />
                      ) : isVid ? (
                        <Film size={13} className="shrink-0 text-cyan-400" />
                      ) : (
                        <ImageIcon size={13} className="shrink-0 text-amber-400" />
                      )}
                      <span className="truncate">{label}</span>
                    </button>
                  )
                })}
              </div>
            </motion.div>
          ) : null}

          {leftPanel === 'shortcuts' ? (
            <motion.div
              initial={{ opacity: 0, x: -8, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -8, scale: 0.96 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-auto w-64 space-y-2 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/96 p-3.5 text-xs text-[var(--u-text)] shadow-2xl backdrop-blur-2xl"
            >
              <div className="font-bold">无界画布交互手势</div>
              <div className="space-y-1.5 text-[11px] text-[var(--u-muted)]">
                <div className="flex justify-between">
                  <span>拖拽空白区域</span>
                  <span className="font-mono text-[var(--u-text)]">120fps 平移画布</span>
                </div>
                <div className="flex justify-between">
                  <span>鼠标滚轮 / 触控板</span>
                  <span className="font-mono text-[var(--u-text)]">锚点缩放视口</span>
                </div>
                <div className="flex justify-between">
                  <span>双击任意元素</span>
                  <span className="font-mono text-[var(--u-text)]">聚焦放大 / 还原</span>
                </div>
                <div className="flex justify-between">
                  <span>框选多元素</span>
                  <span className="font-mono text-[var(--u-text)]">M 键或 Shift+拖拽</span>
                </div>
                <div className="flex justify-between">
                  <span>合并打组 / 解组</span>
                  <span className="font-mono text-[var(--u-text)]">⌘G / ⌘⇧G</span>
                </div>
                <div className="flex justify-between">
                  <span>拖拽右侧 + 到空白</span>
                  <span className="font-mono text-[var(--u-text)]">引用派生新节点</span>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* =====================================================================
       * 4. BOTTOM-LEFT COMPACT VIEWPORT HUD + HARDWARE <CANVAS> MINIMAP
       * =================================================================== */}
      <div
        data-canvas-hud
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none absolute bottom-4 left-4 z-30 flex flex-col items-start gap-2.5"
      >
        {/* Hardware 2D Minimap */}
        {showMinimap && doc.nodes.length > 0 ? (
          <div className="pointer-events-auto overflow-hidden rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/88 p-1 shadow-xl backdrop-blur-xl">
            <canvas
              ref={minimapCanvasRef}
              style={{ width: 176, height: 112 }}
              onClick={fitAllNodes}
              title="点击适配全图视口"
              className="block cursor-pointer rounded-xl"
            />
          </div>
        ) : null}

        {/* LibTV-Style Bottom-Left Viewport Pill */}
        <div className="pointer-events-auto relative flex items-center gap-1 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)]/94 px-2 py-1.5 shadow-xl backdrop-blur-2xl">
          {/* Pan/Select vs Marquee Mode */}
          <button
            type="button"
            title="标准拖拽与点选模式 (V)"
            aria-label="标准拖拽与点选模式"
            onClick={() => setCursorMode('pan_select')}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-xl transition-colors',
              cursorMode === 'pan_select'
                ? 'bg-amber-400/20 text-amber-400'
                : 'text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]',
            )}
          >
            <Hand size={15} />
          </button>

          <button
            type="button"
            title="框选打组模式 (M 或按住 Shift 拖拽)"
            aria-label="框选打组模式"
            onClick={() => setCursorMode((m) => (m === 'marquee' ? 'pan_select' : 'marquee'))}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-xl transition-colors',
              cursorMode === 'marquee'
                ? 'bg-amber-400 text-zinc-950'
                : 'text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]',
            )}
          >
            <BoxSelect size={15} />
          </button>

          <span className="mx-0.5 h-4 w-px bg-[var(--u-border)]" />

          {/* Tidy / Auto-Arrange All (Group-Aware) */}
          <button
            type="button"
            data-canvas-tidy-all
            title="按分组与流水线一键整理画布排布（保留分组不重叠）"
            onClick={arrangeEntireCanvasGroupAware}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
          >
            <LayoutGrid size={15} />
          </button>

          {/* Toggle Edge Visibility */}
          <button
            type="button"
            title={showEdges ? '隐藏引用连线' : '显示引用连线'}
            onClick={() => setShowEdges((s) => !s)}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-xl transition-colors',
              showEdges
                ? 'text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]'
                : 'bg-amber-400/15 text-amber-400',
            )}
          >
            {showEdges ? <Eye size={15} /> : <EyeOff size={15} />}
          </button>

          {/* Toggle Minimap */}
          <button
            type="button"
            title="切换小地图显隐"
            onClick={() => setShowMinimap((m) => !m)}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-xl transition-colors',
              showMinimap
                ? 'text-amber-400'
                : 'text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)]',
            )}
          >
            <MapIcon size={15} />
          </button>

          <span className="mx-0.5 h-4 w-px bg-[var(--u-border)]" />

          {/* Zoom Controls */}
          <button
            type="button"
            aria-label="缩小画布"
            onClick={() => zoomAtScreenCenter(cameraRef.current.zoom * 0.82)}
            className="flex h-8 w-7 items-center justify-center rounded-xl text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
          >
            <ZoomOut size={14} />
          </button>

          <button
            type="button"
            onClick={() => setZoomMenuOpen((o) => !o)}
            className="inline-flex h-8 items-center gap-1 rounded-xl px-2 font-mono text-xs font-bold tabular-nums text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
          >
            <span ref={zoomReadoutRef}>{Math.round(doc.viewport.zoom * 100)}%</span>
            <ChevronDown size={11} className="opacity-65" />
          </button>

          <button
            type="button"
            aria-label="放大画布"
            onClick={() => zoomAtScreenCenter(cameraRef.current.zoom * 1.22)}
            className="flex h-8 w-7 items-center justify-center rounded-xl text-[var(--u-muted)] hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
          >
            <ZoomIn size={14} />
          </button>

          <AnimatePresence>
            {zoomMenuOpen ? (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.96 }}
                transition={{ duration: 0.14 }}
                className="absolute bottom-full left-36 z-50 mb-2 w-36 space-y-0.5 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-1.5 text-xs shadow-2xl"
              >
                <button
                  type="button"
                  onClick={() => {
                    setZoomMenuOpen(false)
                    fitAllNodes()
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
                >
                  <span>适合屏幕</span>
                  <Maximize2 size={12} />
                </button>
                {[0.5, 1, 1.5, 2].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => {
                      setZoomMenuOpen(false)
                      zoomAtScreenCenter(z)
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 font-mono text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
                  >
                    <span>{Math.round(z * 100)}%</span>
                  </button>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* =====================================================================
       * 5. 120FPS TRANSFORMED WORLD LAYER (GROUPS -> BEZIER CABLES -> FRAMELESS NODES)
       * =================================================================== */}
      <div
        ref={worldLayerRef}
        data-studio-canvas-world
        style={{
          transform: `translate(${Math.round(doc.viewport.x * 10) / 10}px, ${Math.round(doc.viewport.y * 10) / 10}px) scale(${doc.viewport.zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute top-0 left-0 h-0 w-0"
      >
        {/* 5A. GROUP PIPELINE ZONES (`doc.groups`) */}
        {groups.map((grp) => {
          const bounds = computeGroupBounds(grp, doc.nodes, getNodeFramelessSize)
          if (!bounds) return null
          const color = groupColorMeta(grp.background)
          const isGroupSelected = selectedGroupId === grp.id

          return (
            <div
              key={grp.id}
              data-canvas-group={grp.id}
              ref={(el) => {
                if (el) groupElsRef.current.set(grp.id, el)
                else groupElsRef.current.delete(grp.id)
              }}
              style={{
                left: bounds.x,
                top: bounds.y,
                width: bounds.width,
                height: bounds.height,
                backgroundColor: color.bg,
                borderColor: isGroupSelected ? color.swatch : color.border,
              }}
              onPointerDown={(e) => {
                if (spaceDown || e.button !== 0) return
                e.stopPropagation()
                setPortSpawnMenu(null)
                setSelectedEdgeId(null)
                setSelectedGroupId(grp.id)
                setSelectedNodeIds(grp.node_ids)
                startNodesOrGroupDrag(
                  e.clientX,
                  e.clientY,
                  grp.node_ids,
                  e.currentTarget,
                  e.pointerId,
                )
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                focusCameraOnBounds(bounds, `grp:${grp.id}`)
              }}
              className={cn(
                'absolute rounded-3xl border-2 transition-shadow',
                isGroupSelected && 'shadow-[0_0_0_3px_rgba(245,158,11,0.22)]',
              )}
            >
              {/* Inverse-Zoom-Clamped Group Header Bar */}
              <div
                style={{
                  color: color.headerText,
                  transformOrigin: 'bottom left',
                  transform: 'scale(min(max(calc(1 / var(--canvas-zoom, 1)), 0.85), 1.85))',
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  setEditingGroupTitleId(grp.id)
                }}
                className="absolute -top-7 left-2 flex items-center gap-2"
              >
                {editingGroupTitleId === grp.id ? (
                  <input
                    type="text"
                    autoFocus
                    defaultValue={grp.label}
                    onPointerDown={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      const nextLabel = e.currentTarget.value.trim() || grp.label
                      setEditingGroupTitleId(null)
                      commitDocumentMutation((prev) => ({
                        ...prev,
                        groups: (prev.groups ?? []).map((x) =>
                          x.id === grp.id ? { ...x, label: nextLabel.slice(0, 60) } : x,
                        ),
                      }))
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                    className="h-6 rounded-lg border border-amber-400 bg-[#181a20] px-2 text-xs font-bold text-white focus:outline-none"
                  />
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-0.5 text-xs font-bold">
                    <span
                      style={{ backgroundColor: color.swatch }}
                      className="h-2 w-2 rounded-full"
                    />
                    <span>{grp.label}</span>
                    <span className="font-mono text-[10px] opacity-70">
                      ({grp.node_ids.length})
                    </span>
                  </span>
                )}
              </div>
            </div>
          )
        })}

        {/* 5B. SVG CUBIC BEZIER CONNECTIONS LAYER */}
        {showEdges ? (
          <svg
            style={{
              width: 4096,
              height: 4096,
              maxWidth: 'none',
              maxHeight: 'none',
              overflow: 'visible',
            }}
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
            width={4096}
            height={4096}
          >
            <defs>
              <linearGradient
                id="studioEdgePulse"
                gradientUnits="userSpaceOnUse"
                x1="-1000"
                y1="0"
                x2="3000"
                y2="0"
              >
                <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.98" />
                <stop offset="50%" stopColor="#22D3EE" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.98" />
              </linearGradient>
            </defs>

            {doc.edges.map((edge) => {
              const src = doc.nodes.find((n) => n.id === edge.source)
              const dst = doc.nodes.find((n) => n.id === edge.target)
              if (!src || !dst) return null
              const sSize = getNodeFramelessSize(src)
              const dSize = getNodeFramelessSize(dst)
              const sx = src.position.x + sSize.width
              const sy = src.position.y + sSize.height * 0.5
              const tx = dst.position.x
              const ty = dst.position.y + dSize.height * 0.5
              const pathD = buildBezierEdgePath(sx, sy, tx, ty)

              const isSelectedEdge = selectedEdgeId === edge.id
              const isActiveFlow =
                isSelectedEdge ||
                selectedNodeIds.includes(edge.source) ||
                selectedNodeIds.includes(edge.target) ||
                activeRunNodeIdSet.has(edge.target)

              return (
                <g key={edge.id} className="pointer-events-auto cursor-pointer">
                  <path
                    ref={(el) => {
                      const prev = edgeElsRef.current.get(edge.id) ?? {
                        hit: null,
                        base: null,
                        pulse: null,
                        startDot: null,
                        endDot: null,
                      }
                      prev.hit = el
                      edgeElsRef.current.set(edge.id, prev)
                    }}
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    vectorEffect="non-scaling-stroke"
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedEdgeId(edge.id)
                      setSelectedNodeIds([])
                      setSelectedGroupId(null)
                    }}
                  />
                  <path
                    ref={(el) => {
                      const prev = edgeElsRef.current.get(edge.id) ?? {
                        hit: null,
                        base: null,
                        pulse: null,
                        startDot: null,
                        endDot: null,
                      }
                      prev.base = el
                      edgeElsRef.current.set(edge.id, prev)
                    }}
                    d={pathD}
                    fill="none"
                    stroke={
                      isSelectedEdge
                        ? '#F59E0B'
                        : isActiveFlow
                          ? 'rgba(34, 211, 238, 0.72)'
                          : 'rgba(148, 163, 184, 0.52)'
                    }
                    strokeWidth={isSelectedEdge ? 3 : 2}
                    vectorEffect="non-scaling-stroke"
                  />
                  {isActiveFlow ? (
                    <path
                      ref={(el) => {
                        const prev = edgeElsRef.current.get(edge.id) ?? {
                          hit: null,
                          base: null,
                          pulse: null,
                          startDot: null,
                          endDot: null,
                        }
                        prev.pulse = el
                        edgeElsRef.current.set(edge.id, prev)
                      }}
                      d={pathD}
                      fill="none"
                      stroke="url(#studioEdgePulse)"
                      strokeWidth={2.2}
                      strokeDasharray="7 9"
                      vectorEffect="non-scaling-stroke"
                    >
                      <animate
                        attributeName="stroke-dashoffset"
                        from="32"
                        to="0"
                        dur="1.2s"
                        repeatCount="indefinite"
                      />
                    </path>
                  ) : null}
                  <circle
                    ref={(el) => {
                      const prev = edgeElsRef.current.get(edge.id) ?? {
                        hit: null,
                        base: null,
                        pulse: null,
                        startDot: null,
                        endDot: null,
                      }
                      prev.startDot = el
                      edgeElsRef.current.set(edge.id, prev)
                    }}
                    cx={sx}
                    cy={sy}
                    r={4}
                    fill={isActiveFlow ? '#F59E0B' : 'rgba(203,213,225,0.78)'}
                  />
                  <circle
                    ref={(el) => {
                      const prev = edgeElsRef.current.get(edge.id) ?? {
                        hit: null,
                        base: null,
                        pulse: null,
                        startDot: null,
                        endDot: null,
                      }
                      prev.endDot = el
                      edgeElsRef.current.set(edge.id, prev)
                    }}
                    cx={tx}
                    cy={ty}
                    r={4}
                    fill={isActiveFlow ? '#22D3EE' : 'rgba(203,213,225,0.78)'}
                  />
                </g>
              )
            })}

            {/* Imperative 120fps Live Port-Drag Wire + Tethered Spawn Menu Wire */}
            <path
              ref={liveWirePathRef}
              style={{ display: 'none' }}
              fill="none"
              stroke="url(#studioEdgePulse)"
              strokeWidth={2.4}
              strokeDasharray="6 6"
              vectorEffect="non-scaling-stroke"
            />

            {portSpawnMenu?.wireStartWorld ? (
              <path
                d={buildBezierEdgePath(
                  portSpawnMenu.wireStartWorld.x,
                  portSpawnMenu.wireStartWorld.y,
                  portSpawnMenu.worldX,
                  portSpawnMenu.worldY + 110,
                )}
                fill="none"
                stroke="url(#studioEdgePulse)"
                strokeWidth={2.2}
                strokeDasharray="6 6"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
        ) : null}

        {/* 5C. MARQUEE SELECTION BOX */}
        {marquee ? (
          <div
            style={{
              left: Math.min(marquee.x1, marquee.x2),
              top: Math.min(marquee.y1, marquee.y2),
              width: Math.abs(marquee.x2 - marquee.x1),
              height: Math.abs(marquee.y2 - marquee.y1),
            }}
            className="pointer-events-none absolute rounded-2xl border border-cyan-400 bg-cyan-400/12"
          />
        ) : null}

        {/* 5D. LIBTV-STYLE FRAMELESS EQUAL-SCALE ELEMENTS (`doc.nodes`) */}
        {doc.nodes.map((node) => {
          const isSelected = selectedNodeIds.includes(node.id)
          const { width: nw, height: nh } = getNodeFramelessSize(node)
          const isVid = isMediaVideoNode(node)
          const isNote = node.type === 'note'
          const isRunning = activeRunNodeIdSet.has(node.id) || generatingNodeId === node.id
          const isRevealing = Boolean(revealingNodeIds[node.id])
          const hydrated = node.asset_id ? hydratedAssets[node.asset_id] : undefined
          const draft = asRecord(node.payload?.draft)
          const promptPreview = String(
            draft.prompt_template ?? node.payload?.prompt ?? node.payload?.text ?? '',
          )
          const nodeTitle = String(
            hydrated?.asset?.name ||
              node.payload?.title ||
              node.payload?.name ||
              (isNote ? '灵感便签' : isVid ? 'Video' : 'Image'),
          )
          const dimensionMeta = hydrated?.asset?.width
            ? `${hydrated.asset.width} × ${hydrated.asset.height}`
            : !isNote
              ? String(draft.aspect_ratio || '16:9')
              : ''
          const isWireConnectableTarget = connectableTarget?.nodeId === node.id

          return (
            <div
              key={node.id}
              data-studio-canvas-node={node.id}
              data-frameless-node
              data-wire-connectable-target={isWireConnectableTarget ? 'true' : undefined}
              ref={(el) => {
                if (el) nodeElsRef.current.set(node.id, el)
                else nodeElsRef.current.delete(node.id)
              }}
              style={{
                left: node.position.x,
                top: node.position.y,
                width: nw,
                height: nh,
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setPortSpawnMenu(null)
                setSelectedGroupId(null)
                setSelectedEdgeId(null)
                setSelectedNodeIds([node.id])
                setNodeContextMenu({
                  nodeId: node.id,
                  screenX: Math.min(window.innerWidth - 240, Math.max(16, e.clientX)),
                  screenY: Math.min(window.innerHeight - 310, Math.max(64, e.clientY)),
                })
              }}
              onPointerDown={(e) => {
                if (spaceDown || e.button !== 0) return
                e.stopPropagation()
                setPortSpawnMenu(null)
                setNodeContextMenu(null)
                setSelectedEdgeId(null)
                setSelectedGroupId(null)

                const nextSel = e.shiftKey
                  ? selectedNodeIds.includes(node.id)
                    ? selectedNodeIds.filter((id) => id !== node.id)
                    : [...selectedNodeIds, node.id]
                  : selectedNodeIds.includes(node.id) && selectedNodeIds.length > 1
                    ? selectedNodeIds
                    : [node.id]

                const effectiveSel = nextSel.length ? nextSel : [node.id]
                setSelectedNodeIds(effectiveSel)
                startNodesOrGroupDrag(
                  e.clientX,
                  e.clientY,
                  effectiveSel,
                  e.currentTarget,
                  e.pointerId,
                )
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                if (node.asset_id && (isMediaImageNode(node) || isMediaVideoNode(node))) {
                  openNodeMediaPreview(node)
                  return
                }
                if (node.type === 'script_v2') {
                  setOpenStoryboardNodeId(node.id)
                  return
                }
                if (node.type === 'clip_editor_v2') {
                  setOpenClipEditorNodeId(node.id)
                  return
                }
                focusCameraOnBounds(
                  {
                    x: node.position.x - 36,
                    y: node.position.y - 48,
                    width: nw + 72,
                    height: nh + (node.asset_id ? 80 : 260),
                  },
                  `node:${node.id}`,
                )
              }}
              className="group/node absolute"
            >
              {/* =============================================================
               * FLOATING TOP HEADER (Outside & Above Element — Zero Wrapper Box!)
               * Inverse-zoom-clamped so titles remain legible when zoomed out!
               * =========================================================== */}
              <div
                data-frameless-node-header
                style={{
                  transformOrigin: 'bottom left',
                  transform: 'scale(min(max(calc(1 / var(--canvas-zoom, 1)), 0.85), 1.75))',
                  maxWidth: nw,
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  setEditingNodeTitleId(node.id)
                }}
                className=" absolute -top-6 left-0.5 z-10 flex w-full items-center justify-between gap-2 pr-1"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {isNote ? (
                    <StickyNote size={13} className="shrink-0 text-emerald-400" />
                  ) : node.type === 'script_v2' ? (
                    <Clapperboard size={13} className="shrink-0 text-violet-400" />
                  ) : isMediaAudioNode(node) ? (
                    <Music2 size={13} className="shrink-0 text-rose-400" />
                  ) : node.type === 'clip_editor_v2' ? (
                    <Scissors size={13} className="shrink-0 text-sky-400" />
                  ) : isVid ? (
                    <Film size={13} className="shrink-0 text-cyan-400" />
                  ) : (
                    <ImageIcon size={13} className="shrink-0 text-amber-400" />
                  )}

                  {editingNodeTitleId === node.id ? (
                    <input
                      type="text"
                      autoFocus
                      defaultValue={nodeTitle}
                      onPointerDown={(e) => e.stopPropagation()}
                      onBlur={(e) => {
                        const nextVal = e.currentTarget.value.trim() || nodeTitle
                        setEditingNodeTitleId(null)
                        commitDocumentMutation((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === node.id
                              ? { ...n, payload: { ...asRecord(n.payload), title: nextVal } }
                              : n,
                          ),
                        }))
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                      className="h-5 rounded bg-[#181a20] px-1.5 text-[11px] font-semibold text-white ring-1 ring-amber-400 focus:outline-none"
                    />
                  ) : (
                    <span
                      className={cn(
                        'truncate text-xs font-semibold transition-colors',
                        isSelected
                          ? 'text-[var(--u-text)]'
                          : 'text-[var(--u-muted)] group-hover/node:text-[var(--u-text)]',
                      )}
                    >
                      {nodeTitle}
                    </span>
                  )}
                </div>

                {dimensionMeta ? (
                  <span
                    className={cn(
                      'shrink-0 font-mono text-[10.5px] tabular-nums transition-opacity',
                      isSelected
                        ? 'text-[var(--u-muted)] opacity-100'
                        : 'text-[var(--u-faint)] opacity-0 group-hover/node:opacity-100',
                    )}
                  >
                    {dimensionMeta}
                  </span>
                ) : null}
              </div>

              {/* =============================================================
               * LEFT MAGNETIC INPUT PORT (Generous 44×80px hit-zone!)
               * =========================================================== */}
              {!isNote ? (
                <div
                  data-node-input-port={node.id}
                  title="输入引用端口（拖入上游成片连线）"
                  className="absolute top-1/2 -left-5 z-20 flex h-20 w-10 -translate-y-1/2 items-center justify-center"
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full border shadow-lg transition-all',
                      isWireConnectableTarget
                        ? 'scale-125 border-emerald-200 bg-emerald-400 text-zinc-950 opacity-100 shadow-[0_0_22px_rgba(52,211,153,0.95)]'
                        : cn(
                            'border-white/20 bg-[#1e2128] text-zinc-200',
                            isSelected
                              ? 'scale-100 opacity-100'
                              : 'scale-90 opacity-0 group-hover/node:scale-100 group-hover/node:opacity-100',
                          ),
                    )}
                  >
                    <Plus size={12} />
                  </span>
                </div>
              ) : null}

              {/* =============================================================
               * RIGHT MAGNETIC OUTPUT `+` PORT (Drag to connect or spawn — including Notes into Script!)
               * =========================================================== */}
              {node.type !== 'clip_editor_v2' ? (
                <div
                  data-node-output-port={node.id}
                  title="拖拽连接其他节点，或拖到空白处松开引用该节点生成"
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    if (e.button !== 0) return
                    setPortSpawnMenu(null)
                    const startWorld = {
                      x: node.position.x + nw,
                      y: node.position.y + nh * 0.5,
                    }
                    gestureRef.current = {
                      kind: 'wire',
                      sourceId: node.id,
                      startWorld,
                      currWorld: startWorld,
                    }
                    if (containerRef.current) {
                      try {
                        containerRef.current.setPointerCapture(e.pointerId)
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  className="absolute top-1/2 -right-5 z-20 flex h-20 w-10 -translate-y-1/2 cursor-crosshair items-center justify-center"
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-[#1e2128] text-zinc-100 shadow-lg transition-all hover:scale-115 hover:border-amber-400 hover:bg-amber-400 hover:text-zinc-950',
                      isSelected
                        ? 'scale-100 opacity-100'
                        : 'scale-90 opacity-0 group-hover/node:scale-100 group-hover/node:opacity-100',
                    )}
                  >
                    <Plus size={12} strokeWidth={2.5} />
                  </span>
                </div>
              ) : null}

              {/* =============================================================
               * PURE FRAMELESS ELEMENT BODY (Zero Outer Card Padding / Zero Resize Grip!)
               * =========================================================== */}
              {isNote ? (
                <div
                  className={cn(
                    'h-full w-full overflow-hidden rounded-2xl transition-shadow',
                    isSelected
                      ? 'ring-2 ring-emerald-400 shadow-[0_18px_48px_rgba(0,0,0,0.35)]'
                      : 'ring-1 ring-emerald-400/25 hover:ring-emerald-400/60 shadow-lg',
                  )}
                >
                  <textarea
                    value={String(node.payload?.text ?? '')}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      setSelectedGroupId(null)
                      setSelectedNodeIds([node.id])
                    }}
                    onChange={(e) => {
                      const val = e.target.value
                      commitDocumentMutation(
                        (prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === node.id
                              ? { ...n, payload: { ...asRecord(n.payload), text: val } }
                              : n,
                          ),
                        }),
                        false,
                      )
                    }}
                    placeholder="在此记录分镜脚本、视觉情绪或导演提示备注…"
                    className="h-full w-full resize-none bg-emerald-950/35 p-4 text-xs leading-relaxed text-[var(--u-text)] placeholder:text-[var(--u-muted)] focus:outline-none backdrop-blur-md"
                  />
                </div>
              ) : node.type === 'script_v2' ? (
                <div
                  className={cn(
                    'relative h-full w-full overflow-hidden rounded-2xl transition-all duration-150',
                    isWireConnectableTarget
                      ? 'ring-[3px] ring-emerald-400 shadow-[0_0_46px_rgba(16,185,129,0.72)] scale-[1.012]'
                      : isSelected
                        ? 'ring-2 ring-violet-400 shadow-[0_20px_54px_rgba(139,92,246,0.28)]'
                        : 'ring-1 ring-violet-400/25 group-hover/node:ring-violet-400/50 shadow-xl',
                  )}
                >
                  {isWireConnectableTarget ? (
                    <div
                      data-wire-connectable-badge
                      className="pointer-events-none absolute inset-x-3 top-2.5 z-30 flex items-center justify-center"
                    >
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/70 bg-emerald-400 px-3 py-1 text-[11px] font-bold text-zinc-950 shadow-lg">
                        <Plus size={12} strokeWidth={3} />
                        <span>可引用（{connectableTarget?.roleLabel}）· 松开连接</span>
                      </span>
                    </div>
                  ) : null}
                  {(() => {
                    const cardScript = normalizeScriptPayload(asRecord(node.payload))
                    return (
                      <CanvasStoryboardCard
                        script={cardScript}
                        connectedNoteTexts={doc.edges
                          .filter((e) => e.target === node.id)
                          .map((e) => doc.nodes.find((x) => x.id === e.source))
                          .filter((x): x is CanvasNode => Boolean(x && x.type === 'note'))
                          .map((x) => String(x.payload?.text ?? '').trim())
                          .filter(Boolean)}
                        assetThumbsById={Object.fromEntries(
                          Object.entries(hydratedAssets).map(([k, v]) => [
                            k,
                            v.thumbUrl || v.previewUrl,
                          ]),
                        )}
                        shotMediaByNodeId={shotMediaByNodeId}
                        generatingScript={generatingScriptNodeId === node.id}
                        onOpenModal={(initialStep) => {
                          if (initialStep) {
                            updateScriptNodePayload(node.id, { step: initialStep })
                          }
                          setOpenStoryboardNodeId(node.id)
                        }}
                        onQuickAiGenerate={() => void handleQuickAiGenerateScriptOnCard(node.id)}
                        onRunBatchKeyframes={() =>
                          void handleRunScriptShotsKeyframes(node.id, {
                            shotIds: cardScript.shots.map((s) => s.id),
                            modelCode: cardScript.shot_image_model_code || defaultImgModelCode,
                            aspectRatio: '16:9',
                            autoExecute: true,
                          })
                        }
                        onRunBatchVideos={() =>
                          void handleRunScriptShotsVideos(node.id, {
                            shotIds: cardScript.shots.map((s) => s.id),
                            mode: cardScript.video_chain_mode || 'from_keyframe',
                            modelCode: cardScript.shot_video_model_code || defaultVidModelCode,
                            resolution: cardScript.shot_video_resolution || '720p',
                            aspectRatio: '16:9',
                            audioMode: cardScript.shot_video_audio_mode ?? 'generated',
                            autoExecute: true,
                          })
                        }
                      />
                    )
                  })()}
                </div>
              ) : isMediaAudioNode(node) ? (
                <div
                  className={cn(
                    'relative h-full w-full overflow-hidden rounded-2xl transition-all duration-150',
                    isSelected
                      ? 'ring-2 ring-rose-400 shadow-[0_18px_48px_rgba(244,63,94,0.25)]'
                      : 'ring-1 ring-rose-400/25 group-hover/node:ring-rose-400/50 shadow-xl',
                  )}
                >
                  <CanvasAudioElementCard
                    title={nodeTitle}
                    audioSrc={hydrated?.previewUrl}
                    waveformUrl={hydrated?.posterUrl}
                    formatLabel={
                      hydrated?.asset?.mime_type?.split('/')[1] || hydrated?.asset?.container
                    }
                    durationMs={
                      hydrated?.asset?.duration_ms ||
                      Number(asRecord(node.payload).duration_ms || 0) ||
                      undefined
                    }
                    draftMode={
                      (['tts', 'bgm', 'sfx'].includes(String(draft.mode))
                        ? String(draft.mode)
                        : 'bgm') as AudioDraftMode
                    }
                    promptPreview={String(draft.prompt_template ?? '')}
                    uploading={uploadingAudioNodeId === node.id}
                    onUploadFiles={(files) => void handleUploadAudioFilesForNode(node.id, files)}
                    onOpenAssetLibrary={() =>
                      setAssetPickerMode({ kind: 'audio_node', targetNodeId: node.id })
                    }
                  />
                </div>
              ) : node.type === 'clip_editor_v2' ? (
                <div
                  className={cn(
                    'relative h-full w-full overflow-hidden rounded-2xl transition-all duration-150',
                    isWireConnectableTarget
                      ? 'ring-[3px] ring-emerald-400 shadow-[0_0_46px_rgba(16,185,129,0.72)] scale-[1.012]'
                      : isSelected
                        ? 'ring-2 ring-sky-400 shadow-[0_20px_54px_rgba(56,189,248,0.25)]'
                        : 'ring-1 ring-sky-400/25 group-hover/node:ring-sky-400/50 shadow-xl',
                  )}
                >
                  {isWireConnectableTarget ? (
                    <div
                      data-wire-connectable-badge
                      className="pointer-events-none absolute inset-x-3 top-2.5 z-30 flex items-center justify-center"
                    >
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/70 bg-emerald-400 px-3 py-1 text-[11px] font-bold text-zinc-950 shadow-lg">
                        <Plus size={12} strokeWidth={3} />
                        <span>可引用（{connectableTarget?.roleLabel}）· 松开连接</span>
                      </span>
                    </div>
                  ) : null}
                  {(() => {
                    const normEditor = normalizeTimelineProject(asRecord(node.payload))
                    return (
                      <CanvasClipEditorCard
                        title={nodeTitle}
                        videoClips={normEditor.clips}
                        audioClips={normEditor.audio_clips}
                        videoTrackCount={normEditor.video_tracks.length}
                        audioTrackCount={normEditor.audio_tracks.length}
                        mediaLookup={Object.fromEntries(
                          Object.entries(hydratedAssets).map(([aid, hyd]) => {
                            const mType = (hyd.asset?.media_type ?? 'video') as
                              | 'video'
                              | 'image'
                              | 'audio'
                            return [
                              aid,
                              {
                                assetId: aid,
                                title: String(hyd.asset?.name || '素材'),
                                mediaType: mType,
                                durationMs: hyd.asset?.duration_ms ?? 5000,
                                previewSrc: hyd.contentUrl || hyd.previewUrl,
                                thumbSrc:
                                  mType === 'image'
                                    ? hyd.thumbUrl || hyd.previewUrl || hyd.contentUrl
                                    : hyd.posterUrl || '',
                              },
                            ]
                          }),
                        )}
                        onOpenEditor={() => setOpenClipEditorNodeId(node.id)}
                        onImportConnected={() => {
                          const connectedNodes = doc.edges
                            .filter((e) => e.target === node.id)
                            .map((e) => doc.nodes.find((x) => x.id === e.source))
                            .filter((x): x is CanvasNode => Boolean(x && x.asset_id))
                          if (!connectedNodes.length) {
                            setOpenClipEditorNodeId(node.id)
                            return
                          }
                          commitDocumentMutation((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) => {
                              if (n.id !== node.id) return n
                              const p = asRecord(n.payload)
                              let proj = normalizeTimelineProject(p)
                              for (const src of connectedNodes) {
                                const aid = src.asset_id!
                                const hyd = hydratedAssets[aid]
                                const titleStr = String(
                                  hyd?.asset?.name || src.payload?.title || '镜头素材',
                                )
                                const dur = hyd?.asset?.duration_ms || 5000
                                if (isMediaAudioNode(src)) {
                                  if (!proj.audio_clips.some((x) => x.source_node_id === src.id)) {
                                    proj = createClipFromMediaOnTrack(proj, {
                                      assetId: aid,
                                      nodeId: src.id,
                                      title: titleStr,
                                      mediaType: 'audio',
                                      durationMs: dur,
                                      previewSrc: '',
                                      thumbSrc: '',
                                    }).next
                                  }
                                } else if (!proj.clips.some((x) => x.source_node_id === src.id)) {
                                  proj = createClipFromMediaOnTrack(proj, {
                                    assetId: aid,
                                    nodeId: src.id,
                                    title: titleStr,
                                    mediaType: isMediaVideoNode(src) ? 'video' : 'image',
                                    durationMs: isMediaImageNode(src) ? 4000 : dur,
                                    previewSrc: '',
                                    thumbSrc: '',
                                  }).next
                                }
                              }
                              return {
                                ...n,
                                payload: { ...p, ...proj },
                              }
                            }),
                          }))
                          app.notify('success', '已将所有连线素材同步至多轨剪辑时间轴')
                        }}
                      />
                    )
                  })()}
                </div>
              ) : (
                <div
                  className={cn(
                    'relative h-full w-full overflow-hidden rounded-2xl transition-all duration-150',
                    hydrated?.previewUrl || hydrated?.thumbUrl
                      ? 'bg-[#14161c]'
                      : isWireConnectableTarget
                        ? 'bg-emerald-950/30'
                        : 'bg-[#22252d]',
                    isWireConnectableTarget
                      ? 'ring-[3px] ring-emerald-400 shadow-[0_0_46px_rgba(16,185,129,0.72)] scale-[1.012]'
                      : isSelected
                        ? 'ring-2 ring-cyan-400 shadow-[0_20px_54px_rgba(6,182,212,0.22)]'
                        : 'ring-1 ring-white/10 group-hover/node:ring-white/30 shadow-[0_14px_36px_rgba(0,0,0,0.32)]',
                  )}
                >
                  {isWireConnectableTarget ? (
                    <div
                      data-wire-connectable-badge
                      className="pointer-events-none absolute inset-x-3 top-3 z-30 flex items-center justify-center"
                    >
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/70 bg-emerald-400 px-3 py-1 text-[11px] font-bold text-zinc-950 shadow-[0_8px_24px_rgba(16,185,129,0.6)]">
                        <Plus size={12} strokeWidth={3} />
                        <span>可引用（{connectableTarget?.roleLabel}）· 松开连接</span>
                      </span>
                    </div>
                  ) : null}
                  {/* Completed Media (Full-Duration Video + High-Res Crisp Retina Image!) */}
                  {hydrated?.contentUrl || hydrated?.previewUrl || hydrated?.thumbUrl ? (
                    isVid ? (
                      <div className="group/vid relative h-full w-full">
                        <video
                          src={hydrated.contentUrl || hydrated.previewUrl}
                          poster={hydrated.posterUrl || hydrated.thumbUrl}
                          muted
                          loop
                          playsInline
                          onMouseEnter={(e) => void e.currentTarget.play().catch(() => undefined)}
                          onMouseLeave={(e) => e.currentTarget.pause()}
                          className="h-full w-full object-cover"
                        />
                        <span className="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-lg bg-black/70 px-2 py-0.5 font-mono text-[10.5px] font-medium text-zinc-100 backdrop-blur-md">
                          <Film size={11} className="text-cyan-300" />
                          <span>
                            {hydrated.asset?.duration_ms
                              ? `${(hydrated.asset.duration_ms / 1000).toFixed(1)}s`
                              : `${Number(draft.duration_seconds || 5)}s`}
                          </span>
                          <span className="text-zinc-400">·</span>
                          {hydrated.asset?.audio_codec ? (
                            <Volume2 size={11} className="text-emerald-300" />
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-zinc-300">
                              <VolumeX size={10} />
                              <span>无音轨</span>
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation()
                            openNodeMediaPreview(node)
                          }}
                          title="打开全屏视频预览（支持双击或右键预览）"
                          className="absolute right-2.5 bottom-2.5 inline-flex h-7 items-center gap-1 rounded-lg bg-black/75 px-2.5 text-[11px] font-medium text-zinc-100 opacity-0 backdrop-blur-md transition group-hover/vid:opacity-100 hover:bg-black"
                        >
                          <Maximize2 size={11} />
                          <span>预览</span>
                        </button>
                      </div>
                    ) : (
                      <motion.img
                        src={hydrated.contentUrl || hydrated.previewUrl || hydrated.thumbUrl}
                        alt={nodeTitle}
                        draggable={false}
                        initial={
                          isRevealing
                            ? { scale: 1.08, filter: 'blur(28px) saturate(1.35)' }
                            : false
                        }
                        animate={{ scale: 1, filter: 'blur(0px) saturate(1)' }}
                        transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full w-full object-cover select-none"
                      />
                    )
                  ) : !isRunning ? (
                    /* LibTV-Style Clean Frameless Empty Element Placeholder */
                    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.04] text-zinc-400">
                        {isVid ? <Film size={28} strokeWidth={1.5} /> : <ImageIcon size={28} strokeWidth={1.5} />}
                      </div>

                      {promptPreview ? (
                        <p className="line-clamp-3 max-w-[85%] text-xs leading-relaxed text-zinc-300/85">
                          {promptPreview}
                        </p>
                      ) : isVid ? (
                        <div className="flex flex-col items-center gap-2">
                          <span className="text-xs text-zinc-400">点击下方创作清单配置镜头，或快速尝试：</span>
                          <div className="flex flex-wrap justify-center gap-1.5">
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedNodeIds([node.id])
                                patchNodeDraft(node.id, { task_type: 'image_to_video' })
                                setAssetPickerMode({ kind: 'reference', targetNodeId: node.id })
                              }}
                              className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/12"
                            >
                              首尾帧生视频
                            </button>
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedNodeIds([node.id])
                                patchNodeDraft(node.id, {
                                  task_type: 'text_to_video',
                                  prompt_template:
                                    '无人机穿越晨雾笼罩的北欧黑曜石峡湾，金色阳光刺破云层，电影级平滑推轨镜头',
                                })
                              }}
                              className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/12"
                            >
                              电影运镜示例
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-400/80">
                          {isSelected ? '在下方创作清单输入提示词或选择风格' : '点击元素唤出创作清单'}
                        </span>
                      )}
                    </div>
                  ) : null}

                  {/* Active Generation / Queue Waiting Iridescent Chroma Ripple Overlay */}
                  <AnimatePresence>
                    {isRunning || isRevealing ? (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: isRevealing ? 0 : 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: isRevealing ? 0.9 : 0.3 }}
                        className="pointer-events-none absolute inset-0 overflow-hidden"
                      >
                        <IridescentRippleCanvas accent={isVid ? 'cyan' : 'amber'} />
                        {!isRevealing ? (
                          (() => {
                            const activeNodeRun = activeRunByNodeId.get(node.id)
                            const nodeTiming = activeNodeRun
                              ? describeTaskExecutionTiming({
                                  kind: activeNodeRun.task_kind,
                                  status: activeNodeRun.status,
                                  progressStage: activeNodeRun.progress_stage,
                                  createdAt: activeNodeRun.created_at,
                                  startedAt: activeNodeRun.started_at,
                                  nowMs: nowTickMs,
                                })
                              : null
                            const isNodeQueued = nodeTiming?.phase === 'queued'
                            const isNodeCancelling = Boolean(
                              activeNodeRun && cancellingRunIds.has(activeNodeRun.id),
                            )
                            return (
                              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30 p-3 text-center">
                                <Loader2
                                  size={20}
                                  className={cn(
                                    'animate-spin',
                                    isNodeQueued
                                      ? 'text-sky-300'
                                      : isVid
                                        ? 'text-cyan-300'
                                        : 'text-amber-300',
                                  )}
                                />
                                <span
                                  className={cn(
                                    'rounded-full px-3 py-1 font-mono text-[11px] font-semibold backdrop-blur-md',
                                    isNodeQueued
                                      ? 'border border-sky-300/35 bg-black/75 text-sky-200'
                                      : 'bg-black/65 text-white',
                                  )}
                                >
                                  {nodeTiming ? nodeTiming.badgeLabel : '正在提交队列…'}
                                </span>
                                {isNodeQueued ? (
                                  <span className="text-[10.5px] font-medium text-zinc-200/90 drop-shadow">
                                    等待空闲并发槽位 · 不占生成超时
                                  </span>
                                ) : null}
                                {activeNodeRun && nodeTiming?.canCancel ? (
                                  <button
                                    type="button"
                                    disabled={isNodeCancelling}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      void handleCancelNodeRun(node.id)
                                    }}
                                    className="pointer-events-auto mt-0.5 inline-flex h-6.5 items-center gap-1 rounded-lg border border-rose-300/40 bg-black/75 px-2.5 text-[11px] font-semibold text-rose-200 backdrop-blur-md transition hover:border-rose-300/75 hover:bg-rose-950/80 disabled:opacity-50"
                                  >
                                    <X size={11} />
                                    <span>
                                      {isNodeCancelling
                                        ? '取消中…'
                                        : isNodeQueued
                                          ? '取消排队'
                                          : '取消任务'}
                                    </span>
                                  </button>
                                ) : null}
                              </div>
                            )
                          })()
                        ) : null}
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* =====================================================================
       * 6. CONTEXTUAL FLOATING HUD MENUS
       *    - 6A: Completed Element -> Top Floating Action Pill Bar
       *    - 6B: Uncreated Element -> Bottom Floating Creation Checklist
       *    - 6C: Group / Multi-Select -> Top Group & Arrangement Toolbar
       *    - 6D: Port Release / Right-Click -> Quick Spawn Menu
       * =================================================================== */}

      {/* 6A. Completed Media Element Top Floating Pill Bar */}
      {primarySelectedNode &&
      primarySelectedNode.asset_id &&
      (isMediaImageNode(primarySelectedNode) || isMediaVideoNode(primarySelectedNode)) &&
      primaryNodeScreenAnchor ? (
        <CompletedNodeFloatingToolbar
          screenX={primaryNodeScreenAnchor.topCenter.x}
          screenY={primaryNodeScreenAnchor.topCenter.y}
          mediaType={isMediaVideoNode(primarySelectedNode) ? 'video' : 'image'}
          onAiAssistBranch={() => {
            const basePrompt = String(
              selectedNodeDraft.prompt_template ||
                hydratedAssets[primarySelectedNode.asset_id!]?.asset?.name ||
                '延续上游画面主体与视觉光影风格',
            )
            spawnFramelessNode({
              kind: 'image_v2',
              worldX: primarySelectedNode.position.x + primaryNodeScreenAnchor.size.width + 96,
              worldY: primarySelectedNode.position.y,
              connectFromId: primarySelectedNode.id,
              title: 'AI 推演衍生镜',
              promptPreset: `${basePrompt}，延续人物与美术设定，推进下一幕戏剧化镜头叙事`,
            })
          }}
          onEditElement={() => {
            spawnFramelessNode({
              kind: 'image_v2',
              worldX: primarySelectedNode.position.x + primaryNodeScreenAnchor.size.width + 96,
              worldY: primarySelectedNode.position.y,
              connectFromId: primarySelectedNode.id,
              title: '元素局部重绘',
              promptPreset: '保持原图主体构图不变，精细调整材质细节与主光源氛围：',
            })
          }}
          onUpscaleHd={() => {
            const basePrompt = String(
              selectedNodeDraft.prompt_template || '保持画面所有构图与细节严格一致',
            )
            spawnFramelessNode({
              kind: 'image_v2',
              worldX: primarySelectedNode.position.x + primaryNodeScreenAnchor.size.width + 96,
              worldY: primarySelectedNode.position.y,
              connectFromId: primarySelectedNode.id,
              title: '4K 超清放大',
              promptPreset: `${basePrompt}，4K 超高分辨率细节增强，极致锐利光学纹理`,
              draftOverrides: { base_resolution: '2k', quality: 'high' },
            })
          }}
          onMultiAngle={(suffix, label) => {
            const basePrompt = String(selectedNodeDraft.prompt_template || '参考上游画面主体')
            spawnFramelessNode({
              kind: 'image_v2',
              worldX: primarySelectedNode.position.x + primaryNodeScreenAnchor.size.width + 96,
              worldY: primarySelectedNode.position.y,
              connectFromId: primarySelectedNode.id,
              title: label,
              promptPreset: `${basePrompt}${suffix}`,
            })
          }}
          onGridOrStyleSplit={(suffix, label) => {
            const basePrompt = String(selectedNodeDraft.prompt_template || '参考上游画面主体')
            spawnFramelessNode({
              kind: 'image_v2',
              worldX: primarySelectedNode.position.x + primaryNodeScreenAnchor.size.width + 96,
              worldY: primarySelectedNode.position.y,
              connectFromId: primarySelectedNode.id,
              title: label,
              promptPreset: `${basePrompt}${suffix}`,
            })
          }}
          onToVideoFirstFrame={() => {
            spawnFramelessNode({
              kind: 'video_v2',
              worldX: primarySelectedNode.position.x + primaryNodeScreenAnchor.size.width + 96,
              worldY: primarySelectedNode.position.y,
              connectFromId: primarySelectedNode.id,
              title: '首帧视频运镜',
              promptPreset: '基于首帧画面自然舒展动态运镜，光影柔和流动，主体微动真实流畅',
              draftOverrides: { task_type: 'image_to_video' },
            })
          }}
          onOpenInspector={() => openNodeInspector(primarySelectedNode)}
          onDownload={() => void downloadNodeAsset(primarySelectedNode)}
          onOpenLightbox={() => openNodeMediaPreview(primarySelectedNode)}
          onDelete={deleteSelectedElements}
        />
      ) : null}

      {/* 6B. Uncreated Element Bottom Floating Creation Checklist ("画布提示框") */}
      {primarySelectedNode &&
      !primarySelectedNode.asset_id &&
      (primarySelectedNode.type === 'image_v2' || primarySelectedNode.type === 'video_v2') &&
      !activeRunNodeIdSet.has(primarySelectedNode.id) &&
      primaryNodeScreenAnchor ? (
        <CanvasCreationChecklist
          screenX={primaryNodeScreenAnchor.bottomCenter.x}
          screenY={primaryNodeScreenAnchor.bottomCenter.y}
          nodeId={primarySelectedNode.id}
          mediaType={isMediaVideoNode(primarySelectedNode) ? 'video' : 'image'}
          draft={selectedNodeDraft}
          imgCap={imgCap}
          vidCap={vidCap}
          upstreamRefs={upstreamRefsForPrimary}
          estimatedPoints={
            nodeQuote?.nodeId === primarySelectedNode.id ? nodeQuote.points : null
          }
          estimating={estimatingQuote}
          submitting={generatingNodeId === primarySelectedNode.id}
          uploadingRef={uploadingRef}
          autoLinkEnabled={autoLinkEnabled}
          onToggleAutoLink={() => setAutoLinkEnabled((a) => !a)}
          onPatchDraft={(patch, recordUndo = true) =>
            patchNodeDraft(primarySelectedNode.id, patch, recordUndo)
          }
          onUploadRefFiles={(files) =>
            void handleUploadReferenceFilesForNode(primarySelectedNode.id, files)
          }
          onOpenAssetLibrary={() =>
            setAssetPickerMode({ kind: 'reference', targetNodeId: primarySelectedNode.id })
          }
          onDisconnectRef={(edgeId) => {
            commitDocumentMutation((prev) => {
              const remainingEdges = prev.edges.filter((e) => e.id !== edgeId)
              const hasAnyRemainingRefs = remainingEdges.some(
                (e) => e.target === primarySelectedNode.id && e.input_role !== 'result',
              )
              const hasFirstFrame = remainingEdges.some(
                (e) => e.target === primarySelectedNode.id && e.input_role === 'first_frame',
              )
              const nextNodes = prev.nodes.map((n) => {
                if (n.id !== primarySelectedNode.id) return n
                const currPayload = asRecord(n.payload)
                const currDraft = { ...asRecord(currPayload.draft) }
                if (n.type === 'image_v2') {
                  currDraft.task_type = hasAnyRemainingRefs ? 'image_edit' : 'text_to_image'
                } else if (n.type === 'video_v2') {
                  if (!hasFirstFrame && currDraft.task_type === 'image_to_video') {
                    currDraft.task_type = 'text_to_video'
                  }
                  delete currDraft.quote_token
                }
                return {
                  ...n,
                  payload: {
                    ...currPayload,
                    draft: currDraft,
                  },
                }
              })
              return {
                ...prev,
                nodes: nextNodes,
                edges: remainingEdges,
              }
            })
          }}
          onSubmitGenerate={() => void executeNodeGeneration(primarySelectedNode.id)}
        />
      ) : null}

      {/* 6B-Audio. Uncreated Audio Element Bottom Floating Creation Checklist */}
      {primarySelectedNode &&
      !primarySelectedNode.asset_id &&
      primarySelectedNode.type === 'audio_v2' &&
      primaryNodeScreenAnchor ? (
        <CanvasAudioChecklist
          screenX={primaryNodeScreenAnchor.bottomCenter.x}
          screenY={primaryNodeScreenAnchor.bottomCenter.y}
          nodeId={primarySelectedNode.id}
          draft={selectedNodeDraft}
          uploading={uploadingAudioNodeId === primarySelectedNode.id}
          onPatchDraft={(patch, recordUndo = true) =>
            patchNodeDraft(primarySelectedNode.id, patch, recordUndo)
          }
          onUploadAudioFiles={(files) =>
            void handleUploadAudioFilesForNode(primarySelectedNode.id, files)
          }
          onOpenAssetLibrary={() =>
            setAssetPickerMode({ kind: 'audio_node', targetNodeId: primarySelectedNode.id })
          }
        />
      ) : null}

      {/* 6C. Group OR Multi-Selection Top Floating Toolbar */}
      {(activeGroup || selectedNodeIds.length >= 2) && groupOrMultiScreenAnchor ? (
        <GroupAndMultiSelectFloatingToolbar
          screenX={groupOrMultiScreenAnchor.x}
          screenY={groupOrMultiScreenAnchor.y}
          isGroup={Boolean(activeGroup)}
          currentColorKey={activeGroup ? groupColorMeta(activeGroup.background).key : 'slate'}
          hasRunnableNodes={runnableNodesInSelection.length > 0}
          onCreateGroup={!activeGroup ? createGroupFromSelection : undefined}
          onUngroup={activeGroup ? ungroupSelectedGroup : undefined}
          onChangeColor={activeGroup ? changeSelectedGroupColor : undefined}
          onArrange={(mode) =>
            arrangeTargetNodes(activeGroup ? activeGroup.node_ids : selectedNodeIds, mode)
          }
          onRunAll={
            runnableNodesInSelection.length > 0
              ? () => {
                  void (async () => {
                    for (const n of runnableNodesInSelection) {
                      await executeNodeGeneration(n.id)
                    }
                  })()
                }
              : undefined
          }
          onDuplicate={duplicateNodesOrGroup}
          onDelete={deleteSelectedElements}
        />
      ) : null}

      {/* 6D. Port Drop-to-Spawn / Context Menu (`引用该节点生成`) */}
      <AnimatePresence>
        {portSpawnMenu ? (
          <PortReleaseSpawnMenu
            screenX={portSpawnMenu.screenX}
            screenY={portSpawnMenu.screenY}
            hasSourceConnection={Boolean(portSpawnMenu.sourceNodeId)}
            onSelect={(action) => {
              const { worldX, worldY, sourceNodeId } = portSpawnMenu
              if (action === 'asset_library') {
                setPortSpawnMenu(null)
                setAssetPickerMode({ kind: 'place', worldX, worldY })
                return
              }
              if (action === 'image') {
                spawnFramelessNode({
                  kind: 'image_v2',
                  worldX,
                  worldY,
                  connectFromId: sourceNodeId,
                })
              } else if (action === 'video') {
                spawnFramelessNode({
                  kind: 'video_v2',
                  worldX,
                  worldY,
                  connectFromId: sourceNodeId,
                })
              } else if (action === 'script') {
                spawnFramelessNode({
                  kind: 'script_v2',
                  worldX,
                  worldY,
                  connectFromId: sourceNodeId,
                })
              } else if (action === 'audio') {
                spawnFramelessNode({
                  kind: 'audio_v2',
                  worldX,
                  worldY,
                  connectFromId: sourceNodeId,
                })
              } else if (action === 'clip_editor') {
                spawnFramelessNode({
                  kind: 'clip_editor_v2',
                  worldX,
                  worldY,
                  connectFromId: sourceNodeId,
                })
              } else if (action === 'upscale') {
                spawnFramelessNode({
                  kind: 'image_v2',
                  worldX,
                  worldY,
                  connectFromId: sourceNodeId,
                  title: '4K 超清放大',
                  promptPreset: '保持上游画面构图与细节完全一致，执行超清光学画质增强',
                  draftOverrides: { base_resolution: '2k', quality: 'high' },
                })
              } else if (action === 'multi_angle') {
                const preset = MULTI_ANGLE_PRESETS[0]
                spawnFramelessNode({
                  kind: 'image_v2',
                  worldX,
                  worldY,
                  connectFromId: sourceNodeId,
                  title: preset.label,
                  promptPreset: `参考上游主体${preset.promptSuffix}`,
                })
              } else if (action === 'note') {
                spawnFramelessNode({
                  kind: 'note',
                  worldX,
                  worldY,
                })
              }
            }}
          />
        ) : null}
      </AnimatePresence>

      {/* 6E. Right-Click Element Context Menu (`NodeContextMenu`) */}
      <AnimatePresence>
        {(() => {
          const ctxNode = nodeContextMenu
            ? doc.nodes.find((n) => n.id === nodeContextMenu.nodeId)
            : null
          if (!ctxNode || !nodeContextMenu) return null
          const sz = getNodeFramelessSize(ctxNode)
          const hyd = ctxNode.asset_id ? hydratedAssets[ctxNode.asset_id] : undefined
          const ctxTitle = String(
            hyd?.asset?.name ||
              ctxNode.payload?.title ||
              (ctxNode.type === 'note'
                ? '灵感便签'
                : ctxNode.type === 'script_v2'
                  ? '分镜剧本工作台'
                  : ctxNode.type === 'clip_editor_v2'
                    ? '在线剪辑器'
                    : isMediaVideoNode(ctxNode)
                      ? '视频节点'
                      : '图片节点'),
          )
          const kindLabel =
            ctxNode.type === 'script_v2'
              ? '分镜剧本组件'
              : ctxNode.type === 'clip_editor_v2'
                ? '在线剪辑组件'
                : isMediaAudioNode(ctxNode)
                  ? ctxNode.asset_id
                    ? '音频节点 · 已载入'
                    : '音频节点 · 待载入'
                  : isMediaVideoNode(ctxNode)
                    ? ctxNode.asset_id
                      ? '视频成片 · 可全屏播放'
                      : '视频组件 · 待生成'
                    : ctxNode.type === 'note'
                      ? '文本便签组件'
                      : ctxNode.asset_id
                        ? '图片成片 · 可高清预览'
                        : '图片组件 · 待生成'
          const hasPreviewableMedia = Boolean(
            ctxNode.asset_id && (isMediaImageNode(ctxNode) || isMediaVideoNode(ctxNode)),
          )
          const canBranch = Boolean(
            ctxNode.asset_id || ctxNode.type === 'note' || ctxNode.type === 'script_v2',
          )
          return (
            <NodeContextMenu
              screenX={nodeContextMenu.screenX}
              screenY={nodeContextMenu.screenY}
              nodeTitle={ctxTitle}
              nodeKindLabel={kindLabel}
              hasCompletedAsset={hasPreviewableMedia}
              canOpenWorkbench={
                ctxNode.type === 'script_v2' || ctxNode.type === 'clip_editor_v2'
              }
              canInspect={isMediaImageNode(ctxNode) || isMediaVideoNode(ctxNode)}
              canBranchReference={canBranch}
              onPreview={() => {
                setNodeContextMenu(null)
                openNodeMediaPreview(ctxNode)
              }}
              onOpenWorkbench={() => {
                setNodeContextMenu(null)
                if (ctxNode.type === 'script_v2') setOpenStoryboardNodeId(ctxNode.id)
                if (ctxNode.type === 'clip_editor_v2') setOpenClipEditorNodeId(ctxNode.id)
              }}
              onFocusZoom={() => {
                setNodeContextMenu(null)
                focusCameraOnBounds(
                  {
                    x: ctxNode.position.x - 36,
                    y: ctxNode.position.y - 48,
                    width: sz.width + 72,
                    height: sz.height + (ctxNode.asset_id ? 80 : 260),
                  },
                  `node:${ctxNode.id}`,
                )
              }}
              onInspect={() => {
                setNodeContextMenu(null)
                openNodeInspector(ctxNode)
              }}
              onBranchImage={() => {
                setNodeContextMenu(null)
                spawnFramelessNode({
                  kind: 'image_v2',
                  worldX: ctxNode.position.x + sz.width + 96,
                  worldY: ctxNode.position.y,
                  connectFromId: ctxNode.id,
                })
              }}
              onBranchVideo={() => {
                setNodeContextMenu(null)
                spawnFramelessNode({
                  kind: 'video_v2',
                  worldX: ctxNode.position.x + sz.width + 96,
                  worldY: ctxNode.position.y,
                  connectFromId: ctxNode.id,
                })
              }}
              onDuplicate={() => {
                setNodeContextMenu(null)
                setSelectedNodeIds([ctxNode.id])
                duplicateNodesOrGroup()
              }}
              onDownload={() => {
                setNodeContextMenu(null)
                void downloadNodeAsset(ctxNode)
              }}
              onDelete={() => {
                setNodeContextMenu(null)
                setSelectedNodeIds([ctxNode.id])
                deleteSelectedElements()
              }}
            />
          )
        })()}
      </AnimatePresence>

      {/* =====================================================================
       * 7. ASSET PICKER, UNIFIED SINGLE-LAYER INSPECTOR & FULLSCREEN LIGHTBOX
       * =================================================================== */}
      <StudioAssetPickerModal
        open={Boolean(assetPickerMode)}
        projectId={projects.selectedProjectID}
        token={token}
        mediaType={
          assetPickerMode?.kind === 'reference' || assetPickerMode?.kind === 'script_asset'
            ? 'image'
            : assetPickerMode?.kind === 'audio_node'
              ? 'audio'
              : 'all'
        }
        maxSelect={
          assetPickerMode?.kind === 'audio_node' || assetPickerMode?.kind === 'script_asset'
            ? 1
            : 4
        }
        title={
          assetPickerMode?.kind === 'reference'
            ? '选择参考素材并连接至当前节点'
            : assetPickerMode?.kind === 'audio_node'
              ? '从资产库选择音频文件载入播放器'
              : assetPickerMode?.kind === 'script_asset'
                ? '从资产库选择设定图绑定至剧本变量'
                : assetPickerMode?.kind === 'clip_editor'
                  ? '从资产库导入视频 / 图片 / 音频至剪辑时间轴'
                  : '从资产库置入无边框素材'
        }
        onClose={() => setAssetPickerMode(null)}
        onConfirm={(chosen) => {
          const mode = assetPickerMode
          setAssetPickerMode(null)
          if (!mode || !chosen.length) return

          if (mode.kind === 'audio_node') {
            const picked = chosen[0]
            commitDocumentMutation((prev) => ({
              ...prev,
              nodes: prev.nodes.map((n) =>
                n.id === mode.targetNodeId
                  ? {
                      ...n,
                      asset_id: picked.id,
                      payload: {
                        ...asRecord(n.payload),
                        title: picked.name,
                        name: picked.name,
                        ...(picked.duration_ms ? { duration_ms: picked.duration_ms } : {}),
                      },
                    }
                  : n,
              ),
            }))
            app.notify('success', `已载入音频「${picked.name}」`)
            return
          }

          if (mode.kind === 'script_asset') {
            handleBindExistingAssetToScript(
              mode.scriptNodeId,
              mode.scriptAssetId,
              chosen[0].id,
            )
            return
          }

          if (mode.kind === 'clip_editor') {
            commitDocumentMutation((prev) => ({
              ...prev,
              nodes: prev.nodes.map((n) => {
                if (n.id !== mode.clipEditorNodeId) return n
                const p = asRecord(n.payload)
                let proj = normalizeTimelineProject(p)
                for (const asset of chosen) {
                  const dur =
                    asset.duration_ms && asset.duration_ms > 0
                      ? asset.duration_ms
                      : asset.media_type === 'audio'
                        ? 15000
                        : asset.media_type === 'image'
                          ? 4000
                          : 5000
                  proj = createClipFromMediaOnTrack(proj, {
                    assetId: asset.id,
                    title: asset.name,
                    mediaType:
                      asset.media_type === 'audio'
                        ? 'audio'
                        : asset.media_type === 'video'
                          ? 'video'
                          : 'image',
                    durationMs: dur,
                    previewSrc: '',
                    thumbSrc: '',
                  }).next
                }
                return {
                  ...n,
                  payload: { ...p, ...proj },
                }
              }),
            }))
            app.notify('success', `已将 ${chosen.length} 项素材加入多轨剪辑时间轴`)
            return
          }

          if (mode.kind === 'reference') {
            const targetNode = latestDocRef.current.nodes.find((n) => n.id === mode.targetNodeId)
            if (!targetNode) return
            commitDocumentMutation((prev) => {
              const addedNodes: CanvasNode[] = []
              const nextEdges = [...prev.edges]
              chosen.forEach((asset, idx) => {
                const refNodeType =
                  asset.media_type === 'video'
                    ? 'video_v2'
                    : asset.media_type === 'audio'
                      ? 'audio_v2'
                      : 'image_v2'
                const sz = computeFramelessNodeSize({
                  nodeType: refNodeType,
                  naturalWidth: asset.width,
                  naturalHeight: asset.height,
                })
                const refId = `node_${crypto.randomUUID().slice(0, 8)}`
                const refNode: CanvasNode = {
                  id: refId,
                  type: refNodeType,
                  asset_id: asset.id,
                  position: {
                    x: Math.round(targetNode.position.x - sz.width - 96),
                    y: Math.round(targetNode.position.y + idx * (sz.height + 54)),
                  },
                  size: sz,
                  payload: {
                    title: asset.name,
                    name: asset.name,
                    ...(asset.width ? { width: asset.width } : {}),
                    ...(asset.height ? { height: asset.height } : {}),
                  },
                }
                addedNodes.push(refNode)
                if (autoLinkEnabled) {
                  const check = canConnectCanvasNodes(
                    refNode,
                    targetNode,
                    [...prev.nodes, ...addedNodes],
                    nextEdges,
                  )
                  if (check.ok) {
                    nextEdges.push({
                      id: `edge_${crypto.randomUUID().slice(0, 8)}`,
                      source: refId,
                      target: targetNode.id,
                      input_role: check.role,
                      ordinal: nextEdges.filter((e) => e.target === targetNode.id).length,
                    })
                  }
                }
              })
              const updatedNodes = prev.nodes.map((n) => {
                if (n.id !== targetNode.id || !autoLinkEnabled) return n
                const nextDraft: Record<string, unknown> = {
                  ...asRecord(n.payload?.draft),
                  task_type: isMediaVideoNode(n) ? 'image_to_video' : 'image_edit',
                }
                if (isMediaVideoNode(n)) {
                  delete nextDraft.quote_token
                }
                return {
                  ...n,
                  payload: {
                    ...asRecord(n.payload),
                    draft: nextDraft,
                  },
                }
              })
              return {
                ...prev,
                nodes: [...updatedNodes, ...addedNodes],
                edges: nextEdges,
              }
            })
            app.notify('success', `已引用 ${chosen.length} 项参考素材`)
            return
          }

          const center =
            mode.worldX !== undefined && mode.worldY !== undefined
              ? { x: mode.worldX, y: mode.worldY }
              : screenToWorld(window.innerWidth / 2, window.innerHeight / 2)

          const newIds: string[] = []
          commitDocumentMutation((prev) => {
            let cursorX = center.x - 180
            const added: CanvasNode[] = chosen.map((asset) => {
              const nodeTypeForAsset =
                asset.media_type === 'video'
                  ? 'video_v2'
                  : asset.media_type === 'audio'
                    ? 'audio_v2'
                    : 'image_v2'
              const sz = computeFramelessNodeSize({
                nodeType: nodeTypeForAsset,
                naturalWidth: asset.width,
                naturalHeight: asset.height,
              })
              const id = `node_${crypto.randomUUID().slice(0, 8)}`
              newIds.push(id)
              const nodeObj: CanvasNode = {
                id,
                type: nodeTypeForAsset,
                asset_id: asset.id,
                position: { x: Math.round(cursorX), y: Math.round(center.y - sz.height / 2) },
                size: sz,
                payload: {
                  name: asset.name,
                  title: asset.name,
                  ...(asset.width ? { width: asset.width } : {}),
                  ...(asset.height ? { height: asset.height } : {}),
                },
              }
              cursorX += sz.width + 64
              return nodeObj
            })
            return { ...prev, nodes: [...prev.nodes, ...added] }
          })
          setSelectedGroupId(null)
          setSelectedNodeIds(newIds)
          app.notify('success', `已置入 ${chosen.length} 项无边框元素`)
        }}
      />

      <StudioArtworkInspector
        record={inspectorRecord}
        onClose={() => setInspectorRecord(null)}
        onDownload={() => {
          if (primarySelectedNode) void downloadNodeAsset(primarySelectedNode)
        }}
        onDelete={() => {
          setInspectorRecord(null)
          deleteSelectedElements()
        }}
      />

      {(() => {
        const activeScriptNode = openStoryboardNodeId
          ? doc.nodes.find((n) => n.id === openStoryboardNodeId && n.type === 'script_v2')
          : null
        if (!activeScriptNode) return null
        const sp = normalizeScriptPayload(asRecord(activeScriptNode.payload))
        const noteTexts = doc.edges
          .filter((e) => e.target === activeScriptNode.id)
          .map((e) => doc.nodes.find((x) => x.id === e.source))
          .filter((x): x is CanvasNode => Boolean(x && x.type === 'note'))
          .map((x) => String(x.payload?.text ?? '').trim())
          .filter(Boolean)
        const availImages = doc.nodes
          .filter((n) => isMediaImageNode(n) && Boolean(n.asset_id))
          .map((n) => {
            const hyd = hydratedAssets[n.asset_id!]
            return {
              nodeId: n.id,
              assetId: n.asset_id!,
              title: String(hyd?.asset?.name || n.payload?.title || '画布图片'),
              thumbUrl: hyd?.thumbUrl || hyd?.previewUrl || '',
            }
          })
        return (
          <CanvasStoryboardModal
            open
            scriptNodeId={activeScriptNode.id}
            script={sp}
            connectedNoteTexts={noteTexts}
            imgCap={imgCap}
            vidCap={vidCap}
            availableCanvasImages={availImages}
            assetThumbsById={Object.fromEntries(
              Object.entries(hydratedAssets).map(([k, v]) => [
                k,
                v.thumbUrl || v.previewUrl || v.contentUrl || v.posterUrl,
              ]),
            )}
            assetFullUrlsById={Object.fromEntries(
              Object.entries(hydratedAssets).map(([k, v]) => [
                k,
                v.contentUrl || v.previewUrl || v.thumbUrl,
              ]),
            )}
            shotMediaByNodeId={shotMediaByNodeId}
            generatingAssetIds={generatingScriptAssetIds}
            onClose={() => setOpenStoryboardNodeId(null)}
            onUpdateScript={(patch) => updateScriptNodePayload(activeScriptNode.id, patch)}
            onGenerateSingleAssetOnCanvas={(asset, modelCode, ratio) =>
              handleBatchGenerateScriptAssetsOnCanvas(activeScriptNode.id, [asset], modelCode, ratio)
            }
            onBatchGenerateAssetsOnCanvas={(assetsList, modelCode, ratio) =>
              handleBatchGenerateScriptAssetsOnCanvas(
                activeScriptNode.id,
                assetsList,
                modelCode,
                ratio,
              )
            }
            onBindExistingAssetToScript={(scriptAssetId, mediaAssetId, existingNodeId) =>
              handleBindExistingAssetToScript(
                activeScriptNode.id,
                scriptAssetId,
                mediaAssetId,
                existingNodeId,
              )
            }
            onUploadLocalImageForAsset={async (scriptAssetId, file) => {
              if (!projects.selectedProjectID) return
              const uploaded = await uploadUnifiedImage(file, projects.selectedProjectID, userApi, {
                accessToken: token,
              })
              const ready = await waitForReadyMediaAsset(
                uploaded,
                projects.selectedProjectID,
                userApi.getMediaAsset,
              )
              handleBindExistingAssetToScript(activeScriptNode.id, scriptAssetId, ready.id)
            }}
            onOpenVaultPickerForAsset={(scriptAssetId) =>
              setAssetPickerMode({
                kind: 'script_asset',
                scriptNodeId: activeScriptNode.id,
                scriptAssetId,
              })
            }
            onRunShotsKeyframes={(opts) =>
              handleRunScriptShotsKeyframes(activeScriptNode.id, opts)
            }
            onRunShotsVideos={(opts) => handleRunScriptShotsVideos(activeScriptNode.id, opts)}
            onCancelNodeRun={handleCancelNodeRun}
            onCancelQueuedRuns={handleCancelQueuedCanvasRuns}
            onPreviewMedia={(slide) =>
              setLightboxSlides({
                slides: [
                  {
                    ...slide,
                    downloadUrl:
                      slide.downloadUrl ||
                      (slide.id
                        ? userApi.mediaAssetContentUrl(slide.id, 'download', token)
                        : slide.url),
                  },
                ],
                index: 0,
              })
            }
            onNotify={(tone, msg) => app.notify(tone, msg)}
          />
        )
      })()}

      {(() => {
        const activeEditorNode = openClipEditorNodeId
          ? doc.nodes.find((n) => n.id === openClipEditorNodeId && n.type === 'clip_editor_v2')
          : null
        if (!activeEditorNode) return null
        const p = asRecord(activeEditorNode.payload)
        const availMedia: ClipEditorHydratedMedia[] = doc.nodes
          .filter(
            (n) =>
              Boolean(n.asset_id) &&
              (isMediaVideoNode(n) || isMediaImageNode(n) || isMediaAudioNode(n)),
          )
          .map((n) => {
            const aid = n.asset_id!
            const hyd = hydratedAssets[aid]
            const mType: 'video' | 'image' | 'audio' = isMediaAudioNode(n)
              ? 'audio'
              : isMediaVideoNode(n)
                ? 'video'
                : 'image'
            return {
              assetId: aid,
              nodeId: n.id,
              title: String(n.payload?.title || hyd?.asset?.name || '画布素材'),
              mediaType: mType,
              durationMs:
                hyd?.asset?.duration_ms ||
                (mType === 'audio' ? 15000 : mType === 'image' ? 4000 : 5000),
              previewSrc: hyd?.contentUrl || hyd?.previewUrl || hyd?.thumbUrl || '',
              thumbSrc:
                mType === 'image'
                  ? hyd?.thumbUrl || hyd?.previewUrl || hyd?.contentUrl || ''
                  : hyd?.posterUrl || '',
            }
          })
        const mediaMap: Record<string, ClipEditorHydratedMedia> = Object.fromEntries(
          Object.entries(hydratedAssets).map(([aid, hyd]) => {
            const mType = (hyd.asset?.media_type ?? 'video') as 'video' | 'image' | 'audio'
            return [
              aid,
              {
                assetId: aid,
                title: String(hyd.asset?.name || '媒体素材'),
                mediaType: mType,
                durationMs:
                  hyd.asset?.duration_ms ||
                  (mType === 'audio' ? 15000 : mType === 'image' ? 4000 : 5000),
                previewSrc: hyd.contentUrl || hyd.previewUrl || hyd.thumbUrl,
                thumbSrc:
                  mType === 'image'
                    ? hyd.thumbUrl || hyd.previewUrl || hyd.contentUrl
                    : hyd.posterUrl || '',
              },
            ]
          }),
        )
        return (
          <CanvasClipEditorModal
            open
            canvasId={canvasID ?? undefined}
            title={String(p.title || '在线剪辑器')}
            rawPayload={p}
            availableCanvasMedia={availMedia}
            mediaLookup={mediaMap}
            onClose={() => setOpenClipEditorNodeId(null)}
            onChangeProject={(nextProj, newlyLinkedNodeIds) => {
              commitDocumentMutation((prev) => {
                const nextEdges = [...prev.edges]
                if (newlyLinkedNodeIds?.length) {
                  for (const srcId of newlyLinkedNodeIds) {
                    if (
                      !nextEdges.some(
                        (e) => e.source === srcId && e.target === activeEditorNode.id,
                      )
                    ) {
                      nextEdges.push({
                        id: `edge_${crypto.randomUUID().slice(0, 8)}`,
                        source: srcId,
                        target: activeEditorNode.id,
                        input_role: 'clip_track',
                        ordinal: nextEdges.filter((e) => e.target === activeEditorNode.id).length,
                      })
                    }
                  }
                }
                return {
                  ...prev,
                  edges: nextEdges,
                  nodes: prev.nodes.map((n) =>
                    n.id === activeEditorNode.id
                      ? {
                          ...n,
                          payload: { ...asRecord(n.payload), ...nextProj },
                        }
                      : n,
                  ),
                }
              })
            }}
            onOpenVaultPicker={() =>
              setAssetPickerMode({
                kind: 'clip_editor',
                clipEditorNodeId: activeEditorNode.id,
              })
            }
            onExportedVideoBlob={async (blob, filename, exportMode) => {
              if (exportMode !== 'canvas' || !projects.selectedProjectID) return
              const mimeType = blob.type || (filename.endsWith('.webm') ? 'video/webm' : 'video/mp4')
              const file = new File([blob], filename, { type: mimeType })
              const uploaded = await uploadUnifiedMedia(
                file,
                projects.selectedProjectID,
                'video',
                userApi,
                { accessToken: token },
              )
              const ready = await waitForReadyAnyMediaAsset(
                uploaded,
                projects.selectedProjectID,
                userApi.getMediaAsset,
                'video',
              )
              const editorSize = getNodeFramelessSize(activeEditorNode)
              const vidSize = computeFramelessNodeSize({
                nodeType: 'video_v2',
                naturalWidth: ready.width,
                naturalHeight: ready.height,
                aspectRatio: String(p.aspect_ratio || '16:9'),
              })
              const newVidNodeId = `node_${crypto.randomUUID().slice(0, 8)}`
              commitDocumentMutation((prev) => ({
                ...prev,
                nodes: [
                  ...prev.nodes,
                  {
                    id: newVidNodeId,
                    type: 'video_v2',
                    asset_id: ready.id,
                    position: {
                      x: Math.round(activeEditorNode.position.x + editorSize.width + 96),
                      y: Math.round(activeEditorNode.position.y),
                    },
                    size: vidSize,
                    payload: {
                      title: `${String(p.title || '多轨混剪')} · 导出成片`,
                      name: filename,
                      ...(ready.width ? { width: ready.width } : {}),
                      ...(ready.height ? { height: ready.height } : {}),
                    },
                  },
                ],
                edges: [
                  ...prev.edges,
                  {
                    id: `edge_${crypto.randomUUID().slice(0, 8)}`,
                    source: activeEditorNode.id,
                    target: newVidNodeId,
                    input_role: 'result',
                    ordinal: 0,
                  },
                ],
              }))
              app.notify('success', '已将混剪合成视频导回当前画布并自动建立连线')
            }}
            onNotify={(tone, msg) => app.notify(tone, msg)}
          />
        )
      })()}

      <StudioLightboxModal
        open={Boolean(lightboxSlides)}
        slides={lightboxSlides?.slides ?? []}
        initialIndex={lightboxSlides?.index ?? 0}
        onClose={() => setLightboxSlides(null)}
      />
    </div>
  )
}
