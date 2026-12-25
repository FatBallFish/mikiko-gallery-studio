import type { CanvasEdge, CanvasGroup, CanvasNode, CanvasViewport } from '../../features/canvas/core/types'

export const FRAMELESS_SHORT_EDGE = 320
export const FRAMELESS_MAX_LONG_EDGE = 576

export type GroupColorKey =
  | 'slate'
  | 'ruby'
  | 'orange'
  | 'amber'
  | 'emerald'
  | 'cyan'
  | 'blue'
  | 'violet'
  | 'pink'
  | 'quartz'

export const GROUP_COLOR_PRESETS: Array<{
  key: GroupColorKey
  label: string
  swatch: string
  bg: string
  border: string
  headerText: string
}> = [
  {
    key: 'slate',
    label: '石墨灰',
    swatch: '#64748b',
    bg: 'rgba(100, 116, 139, 0.09)',
    border: 'rgba(148, 163, 184, 0.28)',
    headerText: '#94a3b8',
  },
  {
    key: 'ruby',
    label: '绯红',
    swatch: '#f43f5e',
    bg: 'rgba(244, 63, 94, 0.08)',
    border: 'rgba(244, 63, 94, 0.30)',
    headerText: '#fb7185',
  },
  {
    key: 'orange',
    label: '暖橙',
    swatch: '#f97316',
    bg: 'rgba(249, 115, 22, 0.08)',
    border: 'rgba(249, 115, 22, 0.30)',
    headerText: '#fb923c',
  },
  {
    key: 'amber',
    label: '流金琥珀',
    swatch: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.08)',
    border: 'rgba(245, 158, 11, 0.32)',
    headerText: '#fbbf24',
  },
  {
    key: 'emerald',
    label: '翡翠绿',
    swatch: '#10b981',
    bg: 'rgba(16, 185, 129, 0.08)',
    border: 'rgba(16, 185, 129, 0.30)',
    headerText: '#34d399',
  },
  {
    key: 'cyan',
    label: '冰川青',
    swatch: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.08)',
    border: 'rgba(6, 182, 212, 0.32)',
    headerText: '#22d3ee',
  },
  {
    key: 'blue',
    label: '深海蓝',
    swatch: '#3b82f6',
    bg: 'rgba(59, 130, 246, 0.08)',
    border: 'rgba(59, 130, 246, 0.30)',
    headerText: '#60a5fa',
  },
  {
    key: 'violet',
    label: '星云紫',
    swatch: '#8b5cf6',
    bg: 'rgba(139, 92, 246, 0.08)',
    border: 'rgba(139, 92, 246, 0.30)',
    headerText: '#a78bfa',
  },
  {
    key: 'pink',
    label: '霓虹粉',
    swatch: '#ec4899',
    bg: 'rgba(236, 72, 153, 0.08)',
    border: 'rgba(236, 72, 153, 0.30)',
    headerText: '#f472b6',
  },
  {
    key: 'quartz',
    label: '纯净石英',
    swatch: '#e2e8f0',
    bg: 'rgba(226, 232, 240, 0.07)',
    border: 'rgba(226, 232, 240, 0.25)',
    headerText: '#cbd5e1',
  },
]

export function groupColorMeta(backgroundKey?: string) {
  const norm = (backgroundKey ?? '').trim().toLowerCase()
  return (
    GROUP_COLOR_PRESETS.find(
      (c) => c.key === norm || c.swatch.toLowerCase() === norm,
    ) ?? GROUP_COLOR_PRESETS[0]
  )
}

export function clampCanvasZoom(z: number) {
  return Math.min(2.5, Math.max(0.2, Number(z.toFixed(4))))
}

/**
 * LibTV-style Frameless Equal-Scale Aspect-Ratio Normalization:
 * Fixes the short edge to `FRAMELESS_SHORT_EDGE` (320px) and scales the long edge proportionally
 * (clamped at `FRAMELESS_MAX_LONG_EDGE` = 576px so ultra-panoramic 21:9 still harmonizes visually).
 *
 * Examples:
 * - 1:1  -> 320 × 320
 * - 16:9 -> 569 × 320
 * - 9:16 -> 320 × 569
 * - 4:3  -> 427 × 320
 * - 3:4  -> 320 × 427
 */
export function computeFramelessNodeSize(options: {
  nodeType: string
  naturalWidth?: number
  naturalHeight?: number
  aspectRatio?: string
}): { width: number; height: number } {
  if (options.nodeType === 'note') {
    return { width: 280, height: 220 }
  }
  if (options.nodeType === 'script_v2') {
    return { width: 440, height: 308 }
  }
  if (options.nodeType === 'audio_v2' || options.nodeType === 'audio') {
    return { width: 360, height: 176 }
  }
  if (options.nodeType === 'clip_editor_v2') {
    return { width: 456, height: 288 }
  }

  let rw = 16
  let rh = 9

  if (
    options.naturalWidth &&
    options.naturalHeight &&
    options.naturalWidth > 0 &&
    options.naturalHeight > 0
  ) {
    rw = options.naturalWidth
    rh = options.naturalHeight
  } else if (options.aspectRatio) {
    const match = options.aspectRatio.match(/^(\d+(?:\.\d+)?)\s*[:/xX]\s*(\d+(?:\.\d+)?)$/)
    if (match) {
      const a = Number(match[1])
      const b = Number(match[2])
      if (a > 0 && b > 0) {
        rw = a
        rh = b
      }
    }
  } else if (options.nodeType === 'image_v2' || options.nodeType === 'image') {
    // Default uncreated image node uses cinematic 16:9 like LibTV (`622x350` / `569x320`)
    rw = 16
    rh = 9
  }

  const ratio = rw / rh
  if (ratio >= 1) {
    const rawW = Math.round(FRAMELESS_SHORT_EDGE * ratio)
    if (rawW <= FRAMELESS_MAX_LONG_EDGE) {
      return { width: rawW, height: FRAMELESS_SHORT_EDGE }
    }
    return {
      width: FRAMELESS_MAX_LONG_EDGE,
      height: Math.max(200, Math.round(FRAMELESS_MAX_LONG_EDGE / ratio)),
    }
  } else {
    const invRatio = rh / rw
    const rawH = Math.round(FRAMELESS_SHORT_EDGE * invRatio)
    if (rawH <= FRAMELESS_MAX_LONG_EDGE) {
      return { width: FRAMELESS_SHORT_EDGE, height: rawH }
    }
    return {
      width: Math.max(200, Math.round(FRAMELESS_MAX_LONG_EDGE / invRatio)),
      height: FRAMELESS_MAX_LONG_EDGE,
    }
  }
}

export function buildBezierEdgePath(sx: number, sy: number, tx: number, ty: number): string {
  const dx = Math.abs(tx - sx)
  const curvature = Math.max(64, Math.min(220, dx * 0.46))
  return `M ${sx} ${sy} C ${sx + curvature} ${sy}, ${tx - curvature} ${ty}, ${tx} ${ty}`
}

export type WorldBounds = {
  x: number
  y: number
  width: number
  height: number
}

export function computeNodesBoundingBox(
  nodes: CanvasNode[],
  sizeLookup: (n: CanvasNode) => { width: number; height: number },
  padding = 28,
): WorldBounds | null {
  if (!nodes.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const n of nodes) {
    const sz = sizeLookup(n)
    minX = Math.min(minX, n.position.x)
    minY = Math.min(minY, n.position.y - 26) // reserve floating title space
    maxX = Math.max(maxX, n.position.x + sz.width)
    maxY = Math.max(maxY, n.position.y + sz.height)
  }

  return {
    x: Math.round(minX - padding),
    y: Math.round(minY - padding),
    width: Math.round(maxX - minX + padding * 2),
    height: Math.round(maxY - minY + padding * 2),
  }
}

export function computeGroupBounds(
  group: CanvasGroup,
  allNodes: CanvasNode[],
  sizeLookup: (n: CanvasNode) => { width: number; height: number },
): WorldBounds | null {
  const members = allNodes.filter((n) => group.node_ids.includes(n.id))
  return computeNodesBoundingBox(members, sizeLookup, 34)
}

/**
 * Extract natural display title & numeric shot index for stable intra-group ordering.
 */
function nodeDisplayLabel(node: CanvasNode): string {
  const p = (node.payload ?? {}) as Record<string, unknown>
  return String(p.title ?? p.name ?? node.id).trim()
}

function compareNodesNaturally(a: CanvasNode, b: CanvasNode): number {
  const la = nodeDisplayLabel(a)
  const lb = nodeDisplayLabel(b)
  const shotRe = /(?:镜头|第|#|\bS)(\d+)/i
  const ma = la.match(shotRe)
  const mb = lb.match(shotRe)
  if (ma && mb) {
    const diff = Number(ma[1]) - Number(mb[1])
    if (diff !== 0) return diff
  }
  if (la && lb && la !== lb) {
    const cmp = la.localeCompare(lb, 'zh-CN', { numeric: true })
    if (cmp !== 0) return cmp
  }
  return a.position.y - b.position.y || a.position.x - b.position.x
}

function groupPipelineStageRank(label: string): number {
  const s = label.trim().toLowerCase()
  if (/(剧本设定资产|设定资产|角色|场景|道具|资产)/.test(s)) return 10
  if (/(分镜画面|分镜图|画面|首帧)/.test(s)) return 20
  if (/(分镜视频|视频成片|视频)/.test(s)) return 30
  return 40
}

function layoutGridBlock(
  items: CanvasNode[],
  originX: number,
  originY: number,
  cols: number,
  gapX: number,
  gapY: number,
  sizeLookup: (n: CanvasNode) => { width: number; height: number },
  outPositions: Record<string, { x: number; y: number }>,
): { width: number; height: number } {
  if (!items.length) return { width: 0, height: 0 }
  const safeCols = Math.max(1, Math.min(cols, items.length))
  const rowCount = Math.ceil(items.length / safeCols)
  // Precompute max width per column so ragged aspect ratios still align cleanly in columns
  const colWidths = new Array<number>(safeCols).fill(0)
  for (let i = 0; i < items.length; i += 1) {
    const c = i % safeCols
    const sz = sizeLookup(items[i])
    colWidths[c] = Math.max(colWidths[c], sz.width)
  }

  let curY = originY
  let maxRight = originX
  for (let r = 0; r < rowCount; r += 1) {
    const rowItems = items.slice(r * safeCols, (r + 1) * safeCols)
    let curX = originX
    let rowMaxH = 0
    for (let c = 0; c < rowItems.length; c += 1) {
      const n = rowItems[c]
      const sz = sizeLookup(n)
      outPositions[n.id] = { x: Math.round(curX), y: Math.round(curY) }
      maxRight = Math.max(maxRight, curX + sz.width)
      rowMaxH = Math.max(rowMaxH, sz.height)
      curX += colWidths[c] + gapX
    }
    curY += rowMaxH + gapY
  }

  return {
    width: Math.max(0, Math.round(maxRight - originX)),
    height: Math.max(0, Math.round(curY - gapY - originY)),
  }
}

/**
 * Arrange a specific subset of nodes (e.g. a single group or marquee selection) neatly
 * in grid, horizontal row, or vertical column while preserving their top-left anchor.
 */
export function arrangeNodesLayout(
  targetNodes: CanvasNode[],
  mode: 'grid' | 'horizontal' | 'vertical',
  sizeLookup: (n: CanvasNode) => { width: number; height: number },
): Record<string, { x: number; y: number }> {
  if (targetNodes.length <= 1) return {}
  const sorted = [...targetNodes].sort(compareNodesNaturally)
  const anchorX = Math.min(...targetNodes.map((n) => n.position.x))
  const anchorY = Math.min(...targetNodes.map((n) => n.position.y))
  const gapX = 64
  const gapY = 76
  const nextPositions: Record<string, { x: number; y: number }> = {}

  if (mode === 'horizontal') {
    let cursorX = anchorX
    for (const n of sorted) {
      const sz = sizeLookup(n)
      nextPositions[n.id] = { x: Math.round(cursorX), y: Math.round(anchorY) }
      cursorX += sz.width + gapX
    }
    return nextPositions
  }

  if (mode === 'vertical') {
    let cursorY = anchorY
    for (const n of sorted) {
      const sz = sizeLookup(n)
      nextPositions[n.id] = { x: Math.round(anchorX), y: Math.round(cursorY) }
      cursorY += sz.height + gapY
    }
    return nextPositions
  }

  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(sorted.length))))
  layoutGridBlock(sorted, anchorX, anchorY, cols, gapX, gapY, sizeLookup, nextPositions)
  return nextPositions
}

/**
 * Group-Aware Full-Canvas Tidy Layout:
 * - Preserves every `CanvasGroup` as an independent, non-overlapping block sorted by pipeline stage & group title
 *   (e.g. 剧本设定资产 -> 分镜画面 -> 分镜视频 -> 自定义分组按组名排序).
 * - Places upstream guide nodes (`note`, `script_v2`) in a dedicated left guide lane.
 * - Places remaining ungrouped media/tool nodes (`image_v2`, `video_v2`, `audio_v2`, `clip_editor_v2`) cleanly
 *   in their own non-overlapping workspace row below the grouped blocks.
 * - Deduplicates group membership so no node belongs to two overlapping group frames simultaneously.
 */
export function arrangeCanvasDocumentGroupAware(
  allNodes: CanvasNode[],
  allGroups: CanvasGroup[],
  sizeLookup: (n: CanvasNode) => { width: number; height: number },
): {
  positions: Record<string, { x: number; y: number }>
  groups: CanvasGroup[]
} {
  if (allNodes.length === 0) {
    return { positions: {}, groups: allGroups }
  }

  const nodeById = new Map(allNodes.map((n) => [n.id, n]))
  const sortedGroupsInput = [...(allGroups ?? [])].sort((a, b) => {
    const rankDiff = groupPipelineStageRank(a.label || '') - groupPipelineStageRank(b.label || '')
    if (rankDiff !== 0) return rankDiff
    return (a.label || '').localeCompare(b.label || '', 'zh-CN', { numeric: true })
  })

  const claimedNodeIds = new Set<string>()
  const normalizedGroups: Array<{ group: CanvasGroup; members: CanvasNode[] }> = []

  for (const grp of sortedGroupsInput) {
    const uniqueIds: string[] = []
    const members: CanvasNode[] = []
    for (const nid of grp.node_ids ?? []) {
      if (claimedNodeIds.has(nid)) continue
      const found = nodeById.get(nid)
      if (!found) continue
      claimedNodeIds.add(nid)
      uniqueIds.push(nid)
      members.push(found)
    }
    if (members.length > 0) {
      members.sort(compareNodesNaturally)
      normalizedGroups.push({
        group: { ...grp, node_ids: uniqueIds },
        members,
      })
    }
  }

  // If there are zero active groups, fall back to clean type-ordered grid
  const anchorX = Math.round(Math.min(...allNodes.map((n) => n.position.x)))
  const anchorY = Math.round(Math.min(...allNodes.map((n) => n.position.y)))
  const positions: Record<string, { x: number; y: number }> = {}
  const NODE_GAP_X = 64
  const NODE_GAP_Y = 76
  // Extra clearance covering `computeGroupBounds` 34px padding * 2 + floating group header pill
  const GROUP_OUTER_GAP_X = 180
  const GROUP_OUTER_GAP_Y = 180

  const ungrouped = allNodes.filter((n) => !claimedNodeIds.has(n.id))
  const ungroupedUpstream = ungrouped
    .filter((n) => n.type === 'note' || n.type === 'script_v2')
    .sort((a, b) => {
      const rank = (t: string) => (t === 'note' ? 0 : 1)
      return rank(a.type) - rank(b.type) || compareNodesNaturally(a, b)
    })
  const ungroupedMedia = ungrouped
    .filter((n) => n.type !== 'note' && n.type !== 'script_v2')
    .sort((a, b) => {
      const rank = (t: string) =>
        t.startsWith('image')
          ? 1
          : t.startsWith('video')
            ? 2
            : t.startsWith('audio')
              ? 3
              : t === 'clip_editor_v2'
                ? 4
                : 5
      return rank(a.type) - rank(b.type) || compareNodesNaturally(a, b)
    })

  let cursorX = anchorX
  let maxTopRowBottom = anchorY

  // 1. Left Upstream Lane (`note` & `script_v2`)
  if (ungroupedUpstream.length > 0) {
    const block = layoutGridBlock(
      ungroupedUpstream,
      cursorX,
      anchorY,
      1,
      NODE_GAP_X,
      88,
      sizeLookup,
      positions,
    )
    cursorX += block.width + GROUP_OUTER_GAP_X
    maxTopRowBottom = Math.max(maxTopRowBottom, anchorY + block.height)
  }

  const contentStartX = cursorX

  // 2. Grouped Sections: Each group gets its own dedicated non-overlapping block arranged in group-name/pipeline order
  for (const entry of normalizedGroups) {
    const count = entry.members.length
    const cols = count <= 2 ? count : count <= 6 ? 2 : count <= 12 ? 3 : 4
    const block = layoutGridBlock(
      entry.members,
      cursorX,
      anchorY,
      cols,
      NODE_GAP_X,
      NODE_GAP_Y,
      sizeLookup,
      positions,
    )
    cursorX += block.width + GROUP_OUTER_GAP_X
    maxTopRowBottom = Math.max(maxTopRowBottom, anchorY + block.height)
  }

  // 3. Ungrouped Media & Editor Nodes: Placed cleanly in a separate workspace section without touching any group frame
  if (ungroupedMedia.length > 0) {
    const hasTopBlocks = normalizedGroups.length > 0
    const mediaStartX = hasTopBlocks ? contentStartX : cursorX
    const mediaStartY = hasTopBlocks ? maxTopRowBottom + GROUP_OUTER_GAP_Y : anchorY
    const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(ungroupedMedia.length))))
    layoutGridBlock(
      ungroupedMedia,
      mediaStartX,
      mediaStartY,
      cols,
      NODE_GAP_X,
      NODE_GAP_Y,
      sizeLookup,
      positions,
    )
  }

  return {
    positions,
    groups: normalizedGroups.map((x) => x.group),
  }
}

export function cameraForWorldBounds(
  bounds: WorldBounds,
  viewportWidth: number,
  viewportHeight: number,
  maxZoom = 1.65,
): CanvasViewport {
  const safeW = Math.max(320, viewportWidth - 140)
  const safeH = Math.max(240, viewportHeight - 160)
  const zoom = clampCanvasZoom(Math.min(maxZoom, safeW / Math.max(1, bounds.width), safeH / Math.max(1, bounds.height)))
  const cx = bounds.x + bounds.width / 2
  const cy = bounds.y + bounds.height / 2
  return {
    zoom,
    x: Math.round(viewportWidth / 2 - cx * zoom),
    y: Math.round(viewportHeight / 2 - cy * zoom),
  }
}

export function hasTopologicalCycle(edges: CanvasEdge[], sourceId: string, targetId: string): boolean {
  if (sourceId === targetId) return true
  const visited = new Set<string>()
  const stack = [targetId]
  while (stack.length > 0) {
    const curr = stack.pop()!
    if (curr === sourceId) return true
    if (visited.has(curr)) continue
    visited.add(curr)
    for (const e of edges) {
      if (e.source === curr) stack.push(e.target)
    }
  }
  return false
}
