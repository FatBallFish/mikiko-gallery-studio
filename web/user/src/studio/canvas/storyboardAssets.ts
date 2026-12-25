import type {
  CapabilityModelGroup,
  ShotAssetBinding,
  StoryboardAsset,
  StoryboardAssetCategory,
  StoryboardShot,
  VideoCapabilityModelGroup,
} from '../../../../shared/api-types'

export type MinimalCanvasNode = {
  id: string
  type: string
  asset_id?: string
}

export type CapabilityBadgeTone = 'emerald' | 'cyan' | 'amber' | 'muted'

export type ImageModelRefCapability = {
  supportsReference: boolean
  maxReferenceImages: number
  badgeLabel: string
  optionSuffix: string
  tone: CapabilityBadgeTone
}

export type VideoModelRefCapability = {
  tier: 'full_multimodal' | 'frame_only' | 'text_only'
  supportsFirstFrame: boolean
  supportsLastFrame: boolean
  supportsMultiAssetRef: boolean
  maxReferenceImages: number
  badgeLabel: string
  optionSuffix: string
  tone: CapabilityBadgeTone
}

export type ResolvedShotAssetRef = {
  scriptAssetId: string
  tagName: string
  category: StoryboardAssetCategory
  description: string
  assetId?: string
  canvasNodeId?: string
  isReady: boolean
}

const AT_MENTION_RE = /@([\p{Script=Han}A-Za-z0-9_·-]{1,24})/gu

export function extractAtTagsFromTexts(...texts: string[]): string[] {
  const seen = new Set<string>()
  for (const t of texts) {
    if (!t) continue
    AT_MENTION_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = AT_MENTION_RE.exec(t)) !== null) {
      const tag = m[1].trim()
      if (tag) seen.add(tag)
    }
  }
  return Array.from(seen)
}

/**
 * Extract all `@资产` tag names referenced by a shot, preventing substring false-matches
 * (e.g. `@移动数据看板` must NOT also pull in `@数据看板` unless `数据看板` appears independently).
 */
export function extractShotReferencedAssetTags(
  shot: Pick<StoryboardShot, 'visual_description' | 'dialogue_voiceover' | 'mentioned_assets'>,
  assets: StoryboardAsset[],
  fallbackBindings?: ShotAssetBinding[],
): string[] {
  const assetByName = new Map<string, StoryboardAsset>()
  for (const a of assets) {
    const clean = a.name.replace(/^@/, '').trim()
    if (clean) assetByName.set(clean, a)
  }
  if (assetByName.size === 0) return []

  const orderedTags: string[] = []
  const tagSet = new Set<string>()
  let maskedVisual = shot.visual_description || ''

  // 1. Explicit `@标签` mentions in visual_description and dialogue_voiceover
  const explicitAt = extractAtTagsFromTexts(
    shot.visual_description || '',
    shot.dialogue_voiceover || '',
  )
  for (const tag of explicitAt) {
    if (!assetByName.has(tag) || tagSet.has(tag)) continue
    tagSet.add(tag)
    orderedTags.push(tag)
    maskedVisual = maskedVisual.split(`@${tag}`).join('\0').split(tag).join('\0')
  }

  // 2. Literal non-`@` mentions in visual_description, matched longest-name-first with span masking
  const candidates = Array.from(assetByName.keys())
    .filter((name) => !tagSet.has(name))
    .sort((a, b) => Array.from(b).length - Array.from(a).length)

  for (const cand of candidates) {
    if (maskedVisual.includes(cand)) {
      tagSet.add(cand)
      orderedTags.push(cand)
      maskedVisual = maskedVisual.split(cand).join('\0')
    }
  }

  // 3. Fallback to explicit `shot.mentioned_assets` or prior `fallbackBindings` only if non-substring-colliding
  const extras = [
    ...(shot.mentioned_assets ?? []).map((x) => x.replace(/^@/, '').trim()),
    ...(fallbackBindings ?? []).map((b) => b.tag_name.replace(/^@/, '').trim()),
  ]
  for (const extra of extras) {
    if (!extra || !assetByName.has(extra) || tagSet.has(extra)) continue
    const isSubstringOfAlreadyMatched = orderedTags.some(
      (existing) => existing.length > extra.length && existing.includes(extra),
    )
    if (!isSubstringOfAlreadyMatched) {
      tagSet.add(extra)
      orderedTags.push(extra)
    }
  }

  return orderedTags
}

/**
 * Live resolution of a shot's `@资产` references against BOTH `script.assets` and current `canvasNodes`.
 * Works even when `shot.final_prompt` was pre-filled in Step 1 BEFORE assets were generated in Step 2!
 */
export function resolveShotLiveAssetBindings(
  shot: Pick<StoryboardShot, 'visual_description' | 'dialogue_voiceover' | 'mentioned_assets'>,
  assets: StoryboardAsset[],
  canvasNodes: MinimalCanvasNode[],
  fallbackBindings?: ShotAssetBinding[],
): ResolvedShotAssetRef[] {
  const assetByName = new Map<string, StoryboardAsset>()
  for (const a of assets) {
    const clean = a.name.replace(/^@/, '').trim()
    if (clean) assetByName.set(clean, a)
  }

  const nodeById = new Map(canvasNodes.map((n) => [n.id, n]))
  const imageNodeByAssetId = new Map<string, MinimalCanvasNode>()
  for (const n of canvasNodes) {
    if (n.asset_id && (n.type === 'image_v2' || n.type === 'image') && !imageNodeByAssetId.has(n.asset_id)) {
      imageNodeByAssetId.set(n.asset_id, n)
    }
  }

  const tags = extractShotReferencedAssetTags(shot, assets, fallbackBindings)
  return tags
    .map((tag): ResolvedShotAssetRef | null => {
      const a = assetByName.get(tag)
      if (!a) return null
      const linkedNode = a.canvas_node_id ? nodeById.get(a.canvas_node_id) : undefined
      const fallbackNode =
        !linkedNode && a.asset_id ? imageNodeByAssetId.get(a.asset_id) : undefined
      const resolvedNode = linkedNode ?? fallbackNode
      const effectiveAssetId = resolvedNode?.asset_id || a.asset_id || undefined
      const effectiveCanvasNodeId = resolvedNode?.id || a.canvas_node_id || undefined
      return {
        scriptAssetId: a.id,
        tagName: a.name.replace(/^@/, '').trim(),
        category: a.category,
        description: a.description || '',
        assetId: effectiveAssetId,
        canvasNodeId: effectiveCanvasNodeId,
        isReady: Boolean(effectiveAssetId),
      }
    })
    .filter((x): x is ResolvedShotAssetRef => Boolean(x))
}

/**
 * Deduplicate ready `@资产` references and cap them to `maxReferenceImages`, returning
 * both the active 1..K references to wire on canvas and the updated `ShotAssetBinding[]` metadata.
 */
export function selectShotReferenceBindingsForLimit(
  resolvedRefs: ResolvedShotAssetRef[],
  maxReferenceImages: number,
): {
  activeRefs: ResolvedShotAssetRef[]
  readyTotalCount: number
  truncatedCount: number
  bindings: ShotAssetBinding[]
} {
  const safeLimit = Math.max(0, Math.floor(maxReferenceImages))
  const seenAssetIds = new Set<string>()
  const activeRefs: ResolvedShotAssetRef[] = []
  let readyTotalCount = 0

  const refIndexByScriptAssetId = new Map<string, number>()
  for (const ref of resolvedRefs) {
    if (!ref.isReady || !ref.assetId) continue
    if (seenAssetIds.has(ref.assetId)) continue
    seenAssetIds.add(ref.assetId)
    readyTotalCount += 1
    if (activeRefs.length < safeLimit) {
      activeRefs.push(ref)
      refIndexByScriptAssetId.set(ref.scriptAssetId, activeRefs.length)
    }
  }

  const bindings: ShotAssetBinding[] = resolvedRefs.map((ref) => ({
    tag_name: ref.tagName,
    category: ref.category,
    reference_idx: refIndexByScriptAssetId.get(ref.scriptAssetId) ?? 0,
    asset_id: ref.assetId,
    canvas_node_id: ref.canvasNodeId,
  }))

  return {
    activeRefs,
    readyTotalCount,
    truncatedCount: Math.max(0, readyTotalCount - activeRefs.length),
    bindings,
  }
}

function categoryZh(category: StoryboardAssetCategory | string): string {
  if (category === 'character') return '角色'
  if (category === 'scene') return '场景'
  return '道具'
}

/**
 * Strip any outdated `资产图锚定` / `参考图1=@...` prefix and prepend an exact 1..K
 * reference anchor header aligned with the actual attached reference edges (`ordinal: 1..K`).
 */
export function buildAnchoredShotPrompt(params: {
  basePrompt: string
  fallbackVisualDescription: string
  shotNumber?: number
  shotSize?: string
  activeRefs: Pick<ResolvedShotAssetRef, 'tagName' | 'category'>[]
}): string {
  let body = (params.basePrompt || '').trim()
  if (!body) {
    const cleanVis = (params.fallbackVisualDescription || '').replace(/@/g, '').trim()
    if (!cleanVis) return ''
    body =
      params.shotNumber && params.shotSize
        ? `第 ${params.shotNumber} 镜（${params.shotSize}）：${cleanVis}`
        : cleanVis
  }

  // Strip any stale anchor prefixes from earlier syntheses so numbering never drifts
  body = body
    .replace(/^【参考图强锚定：[^】]*】\s*/u, '')
    .replace(/^资产(?:与首帧)?图?锚定：[^。]*。\s*/u, '')
    .replace(/^(?:参考图\s*\d+\s*[=：:]\s*@?[^，,。；;]+[，,。；;\s]*)+/u, '')
    .replace(/@([\p{Script=Han}A-Za-z0-9_·-]{1,24})/gu, '$1')
    .trim()

  if (params.activeRefs.length === 0) {
    return body
  }

  const mappingText = params.activeRefs
    .map((r, idx) => `参考图${idx + 1}=${categoryZh(r.category)}「${r.tagName}」`)
    .join('，')

  return `【参考图强锚定：${mappingText}；请严格保持各参考图中对应主体的人物外貌服饰、建筑空间与道具造型一致】${body}`
}

/**
 * Classify an Image Route Model's reference image capability for UI selectors and compatibility warnings.
 */
export function describeImageModelReferenceCapability(
  model: CapabilityModelGroup | undefined | null,
): ImageModelRefCapability {
  if (!model) {
    return {
      supportsReference: false,
      maxReferenceImages: 0,
      badgeLabel: '未选择模型',
      optionSuffix: '',
      tone: 'muted',
    }
  }
  const hasEditTask = Boolean(model.task_types?.includes('image_edit'))
  const editScoped = model.capabilities_by_task_type?.image_edit
  const explicitZero =
    editScoped?.max_reference_image_count === 0 ||
    (editScoped?.max_reference_image_count == null &&
      editScoped?.native_image_profile?.max_reference_images == null &&
      model.max_reference_image_count === 0)
  const rawMax =
    editScoped?.max_reference_image_count ??
    editScoped?.native_image_profile?.max_reference_images ??
    (hasEditTask ? model.max_reference_image_count : 0) ??
    0

  const supportsReference =
    !explicitZero &&
    model.supports_reference !== false &&
    hasEditTask &&
    (rawMax > 0 || editScoped != null || model.supports_reference === true)

  const maxReferenceImages = supportsReference ? (rawMax > 0 ? rawMax : 4) : 0

  if (!supportsReference || maxReferenceImages <= 0) {
    return {
      supportsReference: false,
      maxReferenceImages: 0,
      badgeLabel: '仅文生 · 不传参考图',
      optionSuffix: ' [仅文生图 · 不支持参考图]',
      tone: 'amber',
    }
  }

  return {
    supportsReference: true,
    maxReferenceImages,
    badgeLabel: `参考图 ≤${maxReferenceImages}张`,
    optionSuffix: ` [支持参考图 · 最多${maxReferenceImages}张]`,
    tone: 'emerald',
  }
}

/**
 * Classify a Video Route Model's visual reference capability across 3 distinct tiers:
 * 1. `full_multimodal`: Supports both `image_to_video` (first frame) AND `reference_to_video` (multi-asset direct reference)
 * 2. `frame_only`: Supports `image_to_video` / `first_last_frame_to_video`, but NOT `reference_to_video`
 * 3. `text_only`: Pure `text_to_video`, cannot accept images at all
 */
export function describeVideoModelReferenceCapability(
  model: VideoCapabilityModelGroup | undefined | null,
): VideoModelRefCapability {
  if (!model) {
    return {
      tier: 'text_only',
      supportsFirstFrame: false,
      supportsLastFrame: false,
      supportsMultiAssetRef: false,
      maxReferenceImages: 0,
      badgeLabel: '未选择模型',
      optionSuffix: '',
      tone: 'muted',
    }
  }

  const tasks = model.task_types ?? []
  const supportsFirstFrame =
    tasks.includes('image_to_video') || tasks.includes('first_last_frame_to_video')
  const supportsLastFrame = tasks.includes('first_last_frame_to_video')
  const supportsMultiAssetRef = tasks.includes('reference_to_video')

  const refInputCap =
    model.input_capabilities_by_task_type?.reference_to_video?.reference_image ??
    model.options_by_task_type?.reference_to_video?.inputs?.reference_image
  const maxReferenceImages = supportsMultiAssetRef
    ? Math.max(1, Number(refInputCap?.max_count || 9))
    : 0

  if (supportsFirstFrame && supportsMultiAssetRef) {
    return {
      tier: 'full_multimodal',
      supportsFirstFrame: true,
      supportsLastFrame,
      supportsMultiAssetRef: true,
      maxReferenceImages,
      badgeLabel: `首帧 + 多图参考 ≤${maxReferenceImages}张`,
      optionSuffix: ` [首帧 + 多资产参考 ≤${maxReferenceImages}张]`,
      tone: 'emerald',
    }
  }

  if (supportsFirstFrame) {
    return {
      tier: 'frame_only',
      supportsFirstFrame: true,
      supportsLastFrame,
      supportsMultiAssetRef: false,
      maxReferenceImages: 0,
      badgeLabel: supportsLastFrame ? '仅首尾帧 · 无多图直出' : '仅首帧图 · 无多图直出',
      optionSuffix: supportsLastFrame
        ? ' [仅首尾帧 · 不支持多资产直出]'
        : ' [仅首帧图 · 不支持多资产直出]',
      tone: 'cyan',
    }
  }

  return {
    tier: 'text_only',
    supportsFirstFrame: false,
    supportsLastFrame: false,
    supportsMultiAssetRef: false,
    maxReferenceImages: 0,
    badgeLabel: '仅文生 · 不支持传图',
    optionSuffix: ' [仅文生视频 · 不支持传图]',
    tone: 'amber',
  }
}
