import type {
  CapabilityModelGroup,
  ShotAssetBinding,
  StoryboardAsset,
  StoryboardShot,
  VideoCapabilityModelGroup,
} from '../../../../shared/api-types'
import {
  buildAnchoredShotPrompt,
  describeImageModelReferenceCapability,
  describeVideoModelReferenceCapability,
  resolveShotLiveAssetBindings,
  selectShotReferenceBindingsForLimit,
  type MinimalCanvasNode,
} from './storyboardAssets'

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`storyboardAssets.contract FAILED: ${msg}`)
}

// 1. Live resolution MUST pick up newly generated Step-2 @assets even when `synthesized_bindings`
//    is stale (`reference_idx: 0`, no `asset_id` / `canvas_node_id`) and `final_prompt` is pre-filled,
//    AND must NOT false-match `@数据看板` inside `@移动数据看板`!
{
  const assets: StoryboardAsset[] = [
    {
      id: 'a1',
      name: '献浆员',
      category: 'character',
      description: '整洁休闲成年人',
      asset_id: '11111111-1111-1111-1111-111111111111',
      canvas_node_id: 'node_donor',
    },
    {
      id: 'a2',
      name: '数据看板',
      category: 'prop',
      description: '大屏BI仪表盘',
      asset_id: '22222222-2222-2222-2222-222222222222',
      canvas_node_id: 'node_big_board',
    },
    {
      id: 'a3',
      name: '移动数据看板',
      category: 'prop',
      description: '手机移动端实时看板',
      canvas_node_id: 'node_mobile_board',
    },
  ]

  const canvasNodes: MinimalCanvasNode[] = [
    { id: 'node_donor', type: 'image_v2', asset_id: '11111111-1111-1111-1111-111111111111' },
    { id: 'node_big_board', type: 'image_v2', asset_id: '22222222-2222-2222-2222-222222222222' },
    // `node_mobile_board` got its `asset_id` attached on canvas even before `a3.asset_id` synced
    { id: 'node_mobile_board', type: 'image_v2', asset_id: '33333333-3333-3333-3333-333333333333' },
  ]

  const stalePreStep2Bindings: ShotAssetBinding[] = [
    { tag_name: '献浆员', category: 'character', reference_idx: 0 },
    { tag_name: '移动数据看板', category: 'prop', reference_idx: 0 },
    { tag_name: '数据看板', category: 'prop', reference_idx: 0 },
  ]

  const shot: StoryboardShot = {
    id: 'shot_9',
    shot_number: 9,
    duration_sec: 8,
    shot_size: '近景',
    lighting_mood: '自然窗光',
    dialogue_voiceover: '',
    sound_effects: '',
    camera_movement: '跟随移动',
    visual_description: '@献浆员 拇指轻点手机预约；管理者边走边看手机上的 @移动数据看板。',
    final_prompt: '近景镜头，一名献浆员轻点手机完成预约，管理者查看移动数据看板。',
    video_motion_prompt: '',
  }

  const resolved = resolveShotLiveAssetBindings(shot, assets, canvasNodes, stalePreStep2Bindings)
  assert(resolved.length === 2, `expected exactly 2 matched assets (no 数据看板 collision), got ${resolved.length}`)
  assert(resolved[0].tagName === '献浆员' && resolved[0].isReady, 'first ref must be ready @献浆员')
  assert(
    resolved[1].tagName === '移动数据看板' &&
      resolved[1].assetId === '33333333-3333-3333-3333-333333333333',
    'second ref must resolve live asset_id from canvas node',
  )

  const selected = selectShotReferenceBindingsForLimit(resolved, 4)
  assert(selected.activeRefs.length === 2 && selected.truncatedCount === 0, 'both ready refs selected')
  assert(
    selected.bindings[0].reference_idx === 1 && selected.bindings[1].reference_idx === 2,
    'bindings must carry live reference_idx 1 and 2',
  )

  const anchored = buildAnchoredShotPrompt({
    basePrompt: '参考图1=@旧资产。' + shot.final_prompt,
    fallbackVisualDescription: shot.visual_description,
    shotNumber: 9,
    shotSize: '近景',
    activeRefs: selected.activeRefs,
  })
  assert(
    anchored.startsWith('【参考图强锚定：参考图1=角色「献浆员」，参考图2=道具「移动数据看板」'),
    `expected exact 1..2 anchor header, got: ${anchored}`,
  )
  assert(!anchored.includes('旧资产'), 'stale anchor prefix must be stripped')
}

// 2. Reference limit capping (e.g. Qwen Image 3.0 max 3 refs on a 4-asset shot)
{
  const fourRefs = [1, 2, 3, 4].map((i) => ({
    scriptAssetId: `a${i}`,
    tagName: `资产${i}`,
    category: 'prop' as const,
    description: '',
    assetId: `00000000-0000-0000-0000-00000000000${i}`,
    canvasNodeId: `n${i}`,
    isReady: true,
  }))
  const sel3 = selectShotReferenceBindingsForLimit(fourRefs, 3)
  assert(sel3.activeRefs.length === 3 && sel3.truncatedCount === 1, 'must cap at 3 and report 1 truncated')
  assert(sel3.bindings[3].reference_idx === 0, '4th truncated asset must have reference_idx=0')

  const sel0 = selectShotReferenceBindingsForLimit(fourRefs, 0)
  assert(sel0.activeRefs.length === 0 && sel0.truncatedCount === 4, 'text-only model must cap at 0 refs')
}

// 3. Image & Video Model Reference Capability Classification
{
  const bananaModel = {
    id: '1',
    code: 'nano-banana-2',
    name: 'Nano Banana 2',
    task_types: ['text_to_image', 'image_edit'],
    max_reference_image_count: 4,
    supports_reference: true,
    prices: [],
  } as CapabilityModelGroup
  const bananaCap = describeImageModelReferenceCapability(bananaModel)
  assert(bananaCap.supportsReference && bananaCap.maxReferenceImages === 4, 'banana supports 4 refs')

  const textOnlyImg = {
    id: '2',
    code: 'pure-t2i',
    name: 'Pure T2I',
    task_types: ['text_to_image'],
    max_reference_image_count: 0,
    supports_reference: false,
    prices: [],
  } as CapabilityModelGroup
  const t2iCap = describeImageModelReferenceCapability(textOnlyImg)
  assert(!t2iCap.supportsReference && t2iCap.maxReferenceImages === 0 && t2iCap.tone === 'amber', 'pure t2i flagged')

  const happyWan = {
    code: 'happywan-prime',
    name: 'HappyWan Prime',
    minimum_points: '10',
    max_output_count: 1,
    task_types: ['text_to_video', 'image_to_video', 'reference_to_video'],
    defaults: { task_type: 'text_to_video', duration_seconds: 5, resolution: '720p', aspect_ratio: '16:9', generate_audio: true },
    input_capabilities_by_task_type: {
      reference_to_video: {
        reference_image: { required: false, max_count: 50, media_types: ['image'], formats: ['png'] },
      },
    },
    options_by_task_type: {},
  } as VideoCapabilityModelGroup
  const hwCap = describeVideoModelReferenceCapability(happyWan)
  assert(hwCap.tier === 'full_multimodal' && hwCap.maxReferenceImages === 50, 'happywan tier=full_multimodal 50')

  const wan26 = {
    code: 'wan-video',
    name: 'Wan 2.6',
    minimum_points: '10',
    max_output_count: 1,
    task_types: ['text_to_video', 'image_to_video'],
    defaults: { task_type: 'text_to_video', duration_seconds: 5, resolution: '720p', aspect_ratio: '16:9', generate_audio: false },
    options_by_task_type: {},
  } as VideoCapabilityModelGroup
  const w26Cap = describeVideoModelReferenceCapability(wan26)
  assert(w26Cap.tier === 'frame_only' && !w26Cap.supportsMultiAssetRef, 'wan 2.6 tier=frame_only')
}

console.log('PASS: storyboardAssets.contract.ts')
