import assert from 'node:assert/strict'
import type { CanvasGroup, CanvasNode } from '../../features/canvas/core/types'
import {
  arrangeCanvasDocumentGroupAware,
  computeFramelessNodeSize,
  computeGroupBounds,
  type WorldBounds,
} from './canvasEngineMath'

function intersects(a: WorldBounds, b: WorldBounds): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  )
}

const nodes: CanvasNode[] = [
  { id: 'note_1', type: 'note', position: { x: 800, y: 600 }, size: { width: 280, height: 220 }, payload: { title: '故事大纲' } },
  { id: 'script_1', type: 'script_v2', position: { x: 400, y: 500 }, size: { width: 440, height: 308 }, payload: { title: '血浆站宣导视频' } },
]

const assetIds: string[] = []
const kfIds: string[] = []
const vidIds: string[] = []

// Intentionally start all 3 storyboard groups piled at identical overlapping coordinates!
for (let i = 1; i <= 8; i += 1) {
  const id = `asset_${i}`
  assetIds.push(id)
  nodes.push({
    id,
    type: 'image_v2',
    position: { x: 300, y: 300 },
    size: computeFramelessNodeSize({ nodeType: 'image_v2', aspectRatio: '1:1' }),
    payload: { title: `@角色设定 ${i}` },
  })
}

for (let i = 1; i <= 20; i += 1) {
  const kid = `kf_${i}`
  const vid = `vid_${i}`
  kfIds.push(kid)
  vidIds.push(vid)
  nodes.push({
    id: kid,
    type: 'image_v2',
    position: { x: 300, y: 300 },
    size: computeFramelessNodeSize({ nodeType: 'image_v2', aspectRatio: '16:9' }),
    payload: { title: `宣导片 · 镜头 ${21 - i} 画面` }, // intentionally reversed to test natural shot ordering
  })
  nodes.push({
    id: vid,
    type: 'video_v2',
    position: { x: 300, y: 300 },
    size: computeFramelessNodeSize({ nodeType: 'video_v2', aspectRatio: '16:9' }),
    payload: { title: `宣导片 · 镜头 ${21 - i} 视频` },
  })
}

// Add ungrouped clip editor & loose image
nodes.push({
  id: 'editor_1',
  type: 'clip_editor_v2',
  position: { x: 300, y: 300 },
  size: computeFramelessNodeSize({ nodeType: 'clip_editor_v2' }),
  payload: { title: '成片混剪台' },
})
nodes.push({
  id: 'loose_img',
  type: 'image_v2',
  position: { x: 300, y: 300 },
  size: computeFramelessNodeSize({ nodeType: 'image_v2', aspectRatio: '9:16' }),
  payload: { title: '竖版海报素材' },
})

const groups: CanvasGroup[] = [
  { id: 'g_vid', label: '分镜视频 · 宣导片', background: '#06b6d4', node_ids: vidIds },
  { id: 'g_asset', label: '剧本设定资产 · 宣导片', background: '#8b5cf6', node_ids: assetIds },
  { id: 'g_kf', label: '分镜画面 · 宣导片', background: '#f59e0b', node_ids: kfIds },
]

const sizeOf = (n: CanvasNode) => n.size ?? { width: 320, height: 320 }
const arranged = arrangeCanvasDocumentGroupAware(nodes, groups, sizeOf)
const afterNodes = nodes.map((n) =>
  arranged.positions[n.id] ? { ...n, position: arranged.positions[n.id] } : n,
)

// 1. Pipeline order: 剧本设定资产 (leftmost group) -> 分镜画面 -> 分镜视频 (rightmost group)
const groupBounds = arranged.groups.map((g) => ({
  group: g,
  bounds: computeGroupBounds(g, afterNodes, sizeOf)!,
}))
assert.equal(groupBounds.length, 3)
assert.ok(groupBounds[0].group.label.includes('剧本设定资产'))
assert.ok(groupBounds[1].group.label.includes('分镜画面'))
assert.ok(groupBounds[2].group.label.includes('分镜视频'))
assert.ok(groupBounds[0].bounds.x < groupBounds[1].bounds.x)
assert.ok(groupBounds[1].bounds.x < groupBounds[2].bounds.x)

// 2. Zero overlap between any two group outer frames
for (let i = 0; i < groupBounds.length; i += 1) {
  for (let j = i + 1; j < groupBounds.length; j += 1) {
    assert.equal(
      intersects(groupBounds[i].bounds, groupBounds[j].bounds),
      false,
      `Group "${groupBounds[i].group.label}" overlapped "${groupBounds[j].group.label}"`,
    )
  }
}

// 3. Zero overlap between any two individual nodes (including 26px floating title header)
for (let i = 0; i < afterNodes.length; i += 1) {
  const ni = afterNodes[i]
  const si = sizeOf(ni)
  const bi: WorldBounds = { x: ni.position.x, y: ni.position.y - 26, width: si.width, height: si.height + 26 }
  for (let j = i + 1; j < afterNodes.length; j += 1) {
    const nj = afterNodes[j]
    const sj = sizeOf(nj)
    const bj: WorldBounds = { x: nj.position.x, y: nj.position.y - 26, width: sj.width, height: sj.height + 26 }
    assert.equal(intersects(bi, bj), false, `Node ${ni.id} overlapped ${nj.id}`)
  }
}

// 4. Natural numeric shot ordering inside keyframe group: Shot 1 (`kf_20`) precedes Shot 2 (`kf_19`)
const shot1 = afterNodes.find((n) => n.id === 'kf_20')!
const shot2 = afterNodes.find((n) => n.id === 'kf_19')!
assert.ok(
  shot1.position.y < shot2.position.y ||
    (shot1.position.y === shot2.position.y && shot1.position.x < shot2.position.x),
  'Shot 1 must be placed before Shot 2 inside its group',
)

console.log('group-aware canvas auto-arrange contract passed')
