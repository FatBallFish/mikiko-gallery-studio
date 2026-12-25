import type { CanvasDocument, CanvasRun, CreativeCanvas } from '../../../../shared/api-types'
import type { CanvasNode, CanvasViewport } from '../../features/canvas/core/types'
import { createCanvasRemoteOperationQueue } from '../../features/canvas/persistence/canvasRemoteReconcile'

const RECOVERY_COORD_LIMIT = 900_000

export function studioCanvasDeepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, idx) => studioCanvasDeepEqual(item, right[idx]))
    )
  }
  const lObj = left as Record<string, unknown>
  const rObj = right as Record<string, unknown>
  const keys = new Set<string>()
  for (const k of Object.keys(lObj)) {
    if (lObj[k] !== undefined) keys.add(k)
  }
  for (const k of Object.keys(rObj)) {
    if (rObj[k] !== undefined) keys.add(k)
  }
  for (const k of keys) {
    if (!studioCanvasDeepEqual(lObj[k], rObj[k])) return false
  }
  return true
}

export function sanitizeStudioCanvasGraph(
  doc: CanvasDocument,
  liveViewport?: CanvasViewport,
): CanvasDocument {
  const seenNodes = new Set<string>()
  const nodes = (doc.nodes ?? []).filter((n) => {
    if (!n?.id || seenNodes.has(n.id)) return false
    seenNodes.add(n.id)
    return true
  })
  const nodeIdSet = new Set(nodes.map((n) => n.id))

  const seenEdges = new Set<string>()
  const edges = (doc.edges ?? []).filter((e) => {
    if (!e?.id || seenEdges.has(e.id)) return false
    if (!nodeIdSet.has(e.source) || !nodeIdSet.has(e.target)) return false
    seenEdges.add(e.id)
    return true
  })

  const seenGroups = new Set<string>()
  const groups = (doc.groups ?? [])
    .filter((g) => {
      if (!g?.id || seenGroups.has(g.id)) return false
      seenGroups.add(g.id)
      return true
    })
    .map((g) => ({
      ...g,
      node_ids: Array.from(new Set((g.node_ids ?? []).filter((id) => nodeIdSet.has(id)))),
    }))
    .filter((g) => g.node_ids.length >= 1)

  return {
    ...doc,
    viewport: { ...(liveViewport ?? doc.viewport) },
    nodes,
    edges,
    groups,
  }
}

export function studioCanvasGraphsEqual(left: CanvasDocument, right: CanvasDocument): boolean {
  const l = sanitizeStudioCanvasGraph(left)
  const r = sanitizeStudioCanvasGraph(right)
  return (
    studioCanvasDeepEqual(l.nodes, r.nodes) &&
    studioCanvasDeepEqual(l.edges, r.edges) &&
    studioCanvasDeepEqual(l.groups ?? [], r.groups ?? [])
  )
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function mergeThreeWayValue(baseVal: unknown, localVal: unknown, remoteVal: unknown, path: string): unknown {
  if (studioCanvasDeepEqual(localVal, baseVal)) return remoteVal
  if (studioCanvasDeepEqual(remoteVal, baseVal) || studioCanvasDeepEqual(localVal, remoteVal)) {
    return localVal
  }

  if (
    ['nodes', 'edges', 'groups'].includes(path) &&
    Array.isArray(baseVal) &&
    Array.isArray(localVal) &&
    Array.isArray(remoteVal)
  ) {
    const toKeyedMap = (items: unknown[]) =>
      new Map(
        items
          .filter((item): item is { id: string } => isPlainRecord(item) && typeof item.id === 'string')
          .map((item) => [item.id, item]),
      )
    const bm = toKeyedMap(baseVal)
    const lm = toKeyedMap(localVal)
    const rm = toKeyedMap(remoteVal)
    const orderedIds = Array.from(new Set([...lm.keys(), ...rm.keys(), ...bm.keys()]))

    const mergedCollection: unknown[] = []
    for (const id of orderedIds) {
      const bItem = bm.get(id)
      const lItem = lm.get(id)
      const rItem = rm.get(id)

      if (studioCanvasDeepEqual(lItem, bItem)) {
        if (rItem !== undefined) mergedCollection.push(rItem)
        continue
      }
      if (studioCanvasDeepEqual(rItem, bItem) || studioCanvasDeepEqual(lItem, rItem)) {
        if (lItem !== undefined) mergedCollection.push(lItem)
        continue
      }
      if (lItem === undefined) {
        // Explicit user deletion in the active editor session wins
        continue
      }
      if (rItem === undefined) {
        mergedCollection.push(lItem)
        continue
      }
      const mergedEntity = mergeThreeWayValue(bItem ?? {}, lItem, rItem, `${path}.${id}`)
      if (mergedEntity !== undefined) mergedCollection.push(mergedEntity)
    }
    return mergedCollection
  }

  if (isPlainRecord(localVal) && isPlainRecord(remoteVal)) {
    const bObj = isPlainRecord(baseVal) ? baseVal : {}
    const keys = Array.from(
      new Set([...Object.keys(bObj), ...Object.keys(localVal), ...Object.keys(remoteVal)]),
    )
    const out: Record<string, unknown> = {}
    for (const key of keys) {
      const childPath = path ? `${path}.${key}` : key
      const mergedChild = mergeThreeWayValue(bObj[key], localVal[key], remoteVal[key], childPath)
      if (mergedChild !== undefined) {
        out[key] = mergedChild
      }
    }
    return out
  }

  // Never drop a newly attached remote media asset_id when local state still had empty/undefined asset_id
  if (path.endsWith('.asset_id') && !localVal && remoteVal) {
    return remoteVal
  }

  // Active local user edits take precedence over competing leaf values
  return localVal
}

export function preserveAttachedAssetsFromReference(
  targetDoc: CanvasDocument,
  ...referenceDocs: Array<CanvasDocument | null | undefined>
): CanvasDocument {
  const attachedById = new Map<string, { type: string; asset_id: string; width?: unknown; height?: unknown }>()
  for (const refDoc of referenceDocs) {
    if (!refDoc?.nodes) continue
    for (const refNode of refDoc.nodes) {
      if (refNode?.id && typeof refNode.asset_id === 'string' && refNode.asset_id.trim()) {
        attachedById.set(refNode.id, {
          type: refNode.type,
          asset_id: refNode.asset_id.trim(),
          width: isPlainRecord(refNode.payload) ? refNode.payload.width : undefined,
          height: isPlainRecord(refNode.payload) ? refNode.payload.height : undefined,
        })
      }
    }
  }
  if (attachedById.size === 0) return targetDoc

  let changed = false
  const nextNodes = (targetDoc.nodes ?? []).map((node) => {
    if (typeof node.asset_id === 'string' && node.asset_id.trim()) return node
    const attached = attachedById.get(node.id)
    if (!attached || attached.type !== node.type) return node
    changed = true
    const prevPayload = isPlainRecord(node.payload) ? node.payload : {}
    const nextPayload: Record<string, unknown> = { ...prevPayload }
    if (nextPayload.width === undefined && attached.width !== undefined) {
      nextPayload.width = attached.width
    }
    if (nextPayload.height === undefined && attached.height !== undefined) {
      nextPayload.height = attached.height
    }
    return {
      ...node,
      asset_id: attached.asset_id,
      payload: nextPayload,
    }
  })

  return changed ? { ...targetDoc, nodes: nextNodes } : targetDoc
}

export function rebaseUndoHistoryWithAttachedAssets(
  snapshots: CanvasDocument[],
  referenceDoc: CanvasDocument,
): CanvasDocument[] {
  let anyChanged = false
  const next = snapshots.map((snap) => {
    const updated = preserveAttachedAssetsFromReference(snap, referenceDoc)
    if (updated !== snap) anyChanged = true
    return updated
  })
  return anyChanged ? next : snapshots
}

export function collectNewlyAttachedRunIds(
  runs: ReadonlyArray<Pick<CanvasRun, 'id' | 'status'>>,
  seenAttachedRunIds: ReadonlySet<string>,
): string[] {
  const newlyAttached: string[] = []
  for (const run of runs) {
    if (run.status === 'attached' && run.id && !seenAttachedRunIds.has(run.id)) {
      newlyAttached.push(run.id)
    }
  }
  return newlyAttached
}

export type TaskExecutionTimingPhase = 'queued' | 'running' | 'saving' | 'cancelling'

export interface TaskExecutionTimingInfo {
  phase: TaskExecutionTimingPhase
  elapsedSeconds: number
  formattedClock: string
  badgeLabel: string
  hintLabel: string
  canCancel: boolean
}

export function formatExecutionClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec))
  const mins = Math.floor(safe / 60)
  const rem = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export function describeTaskExecutionTiming(params: {
  kind: 'image' | 'video'
  status?: string
  progressStage?: string
  createdAt?: string
  startedAt?: string
  nowMs?: number
}): TaskExecutionTimingInfo {
  const now = params.nowMs ?? Date.now()
  const status = (params.status || '').toLowerCase()
  const stage = (params.progressStage || '').toLowerCase()

  const parseMs = (iso?: string): number | null => {
    if (!iso) return null
    const parsed = Date.parse(iso)
    return Number.isFinite(parsed) ? parsed : null
  }

  const createdMs = parseMs(params.createdAt)
  const startedMs = parseMs(params.startedAt)

  if (stage === 'cancel_requested') {
    const anchor = startedMs ?? createdMs ?? now
    const sec = Math.max(0, Math.floor((now - anchor) / 1000))
    const clock = formatExecutionClock(sec)
    return {
      phase: 'cancelling',
      elapsedSeconds: sec,
      formattedClock: clock,
      badgeLabel: `正在取消 · ${clock}`,
      hintLabel: '正在释放排队与上游资源',
      canCancel: false,
    }
  }

  const isQueued =
    status === 'queued' ||
    status === 'pending' ||
    (status === 'submitting' && !startedMs) ||
    (stage === 'queued' && status !== 'running' && status !== 'saving')

  if (isQueued) {
    const anchor = createdMs ?? now
    const sec = Math.max(0, Math.floor((now - anchor) / 1000))
    const clock = formatExecutionClock(sec)
    return {
      phase: 'queued',
      elapsedSeconds: sec,
      formattedClock: clock,
      badgeLabel: `排队中 · ${clock}`,
      hintLabel: '排队时间不占最大生成超时，可随时取消退费',
      canCancel: true,
    }
  }

  if (status === 'saving' || stage === 'persisting' || stage === 'settling' || stage === 'artifact_pending') {
    const anchor = startedMs ?? createdMs ?? now
    const sec = Math.max(0, Math.floor((now - anchor) / 1000))
    const clock = formatExecutionClock(sec)
    return {
      phase: 'saving',
      elapsedSeconds: sec,
      formattedClock: clock,
      badgeLabel: `落盘结算中 · ${clock}`,
      hintLabel: '正在保存高清成片并结算积分',
      canCancel: false,
    }
  }

  // Active execution time strictly measures from `startedAt` (when claimed by worker), excluding queue wait!
  const execAnchor = startedMs ?? createdMs ?? now
  const execSec = Math.max(0, Math.floor((now - execAnchor) / 1000))
  const clock = formatExecutionClock(execSec)
  return {
    phase: 'running',
    elapsedSeconds: execSec,
    formattedClock: clock,
    badgeLabel: `生成中 · ${clock}`,
    hintLabel: params.kind === 'video' ? '视频镜头合成中' : '画面流彩显影中',
    canCancel: params.kind === 'video',
  }
}

export function reconcileStudioCanvasRemoteDocument(params: {
  baseDoc: CanvasDocument
  localDoc: CanvasDocument
  remoteDoc: CanvasDocument
  liveViewport?: CanvasViewport
}): { merged: CanvasDocument; hasUnsavedGraphChanges: boolean } {
  const base = sanitizeStudioCanvasGraph(params.baseDoc)
  const local = sanitizeStudioCanvasGraph(params.localDoc)
  const remote = sanitizeStudioCanvasGraph(params.remoteDoc)

  const rawMerged = mergeThreeWayValue(base, local, remote, '') as CanvasDocument
  const stickyMerged = preserveAttachedAssetsFromReference(rawMerged, base, remote)
  const merged = structuredClone(
    sanitizeStudioCanvasGraph(stickyMerged, params.liveViewport ?? params.localDoc.viewport),
  )
  const hasUnsavedGraphChanges = !studioCanvasGraphsEqual(merged, remote)
  return { merged, hasUnsavedGraphChanges }
}

function clampRecoveryCoord(val: number): number {
  if (!Number.isFinite(val)) return 160
  return Math.max(-RECOVERY_COORD_LIMIT, Math.min(RECOVERY_COORD_LIMIT, Math.round(val)))
}

export function shouldAttemptUnplacedRunRecovery(
  run: Pick<CanvasRun, 'id' | 'status'>,
  attemptedRunIds: ReadonlySet<string>,
): boolean {
  return run.status === 'unplaced' && Boolean(run.id) && !attemptedRunIds.has(run.id)
}

export function computeUnplacedRecoveryPosition(params: {
  runNodeId: string
  doc: CanvasDocument
  getNodeSize: (node: CanvasNode) => { width: number; height: number }
  fallbackCenter: { x: number; y: number }
  indexOffset?: number
}): { x: number; y: number } {
  const offset = params.indexOffset ?? 0
  const sourceNode = params.doc.nodes.find((n) => n.id === params.runNodeId)
  let candidateX: number
  let candidateY: number

  if (sourceNode) {
    const sz = params.getNodeSize(sourceNode)
    candidateX = sourceNode.position.x + Math.max(120, sz.width) + 72
    candidateY = sourceNode.position.y + offset * 64
  } else {
    candidateX = params.fallbackCenter.x + offset * 56
    candidateY = params.fallbackCenter.y + offset * 56
  }

  for (let step = 0; step < 12; step += 1) {
    const x = clampRecoveryCoord(candidateX)
    const y = clampRecoveryCoord(candidateY + step * 64)
    const collides = params.doc.nodes.some(
      (n) => Math.abs(n.position.x - x) < 24 && Math.abs(n.position.y - y) < 24,
    )
    if (!collides) {
      return { x, y }
    }
  }

  return {
    x: clampRecoveryCoord(candidateX),
    y: clampRecoveryCoord(candidateY),
  }
}

export type StudioCanvasSyncState = 'synced' | 'saving' | 'error'

export interface StudioCanvasSyncTransport {
  getCanvas: () => Promise<CreativeCanvas>
  saveDocument: (expectedRevision: number, document: CanvasDocument) => Promise<CreativeCanvas>
}

export interface StudioCanvasSyncCoordinatorConfig {
  initialDoc: CanvasDocument
  initialRevision: number
  debounceMs?: number
  normalizeDoc: (doc: CanvasDocument) => CanvasDocument
  getLiveViewport: () => CanvasViewport
  onMergedDocument: (doc: CanvasDocument) => void
  onSyncStateChange: (state: StudioCanvasSyncState) => void
  onCanvasMetaSaved?: (saved: CreativeCanvas) => void
  transport: StudioCanvasSyncTransport
}

export function createStudioCanvasSyncCoordinator(config: StudioCanvasSyncCoordinatorConfig) {
  const debounceMs = config.debounceMs ?? 600
  const enqueue = createCanvasRemoteOperationQueue()

  let baseDoc: CanvasDocument = structuredClone(
    sanitizeStudioCanvasGraph(config.initialDoc, config.initialDoc.viewport),
  )
  let latestDoc: CanvasDocument = structuredClone(baseDoc)
  let revision = config.initialRevision
  let mutationSeq = 0
  let savedSeq = 0
  let dirty = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let disposed = false

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function scheduleTimer() {
    if (disposed) return
    clearTimer()
    timer = setTimeout(() => {
      timer = null
      void saveNow()
    }, debounceMs)
  }

  function normalizeIncoming(rawDoc: CanvasDocument): CanvasDocument {
    return sanitizeStudioCanvasGraph(config.normalizeDoc(rawDoc), config.getLiveViewport())
  }

  function saveNow(): Promise<boolean> {
    clearTimer()
    return enqueue(async () => {
      if (disposed) return false
      const seqAtStart = mutationSeq
      const stickyLatest = preserveAttachedAssetsFromReference(latestDoc, baseDoc)
      if (stickyLatest !== latestDoc) {
        latestDoc = stickyLatest
        config.onMergedDocument(stickyLatest)
      }
      const submittedDoc = sanitizeStudioCanvasGraph(latestDoc, config.getLiveViewport())

      if (!dirty && seqAtStart === savedSeq && studioCanvasGraphsEqual(submittedDoc, baseDoc)) {
        config.onSyncStateChange('synced')
        return true
      }

      config.onSyncStateChange('saving')
      try {
        const saved = await config.transport.saveDocument(revision, submittedDoc)
        if (disposed) return false
        revision = saved.revision
        baseDoc = structuredClone(submittedDoc)
        savedSeq = Math.max(savedSeq, seqAtStart)
        config.onCanvasMetaSaved?.(saved)

        if (mutationSeq === seqAtStart) {
          dirty = false
          config.onSyncStateChange('synced')
        } else {
          dirty = true
          config.onSyncStateChange('saving')
          scheduleTimer()
        }
        return true
      } catch {
        if (disposed) return false
        try {
          const remote = await config.transport.getCanvas()
          if (disposed) return false
          const remoteNorm = normalizeIncoming(remote.document)
          const seqForRetry = mutationSeq
          const currentLocal = sanitizeStudioCanvasGraph(latestDoc, config.getLiveViewport())
          const { merged } = reconcileStudioCanvasRemoteDocument({
            baseDoc,
            localDoc: currentLocal,
            remoteDoc: remoteNorm,
            liveViewport: config.getLiveViewport(),
          })

          revision = remote.revision
          baseDoc = structuredClone(remoteNorm)
          if (!studioCanvasGraphsEqual(merged, latestDoc)) {
            latestDoc = merged
            config.onMergedDocument(merged)
          } else {
            latestDoc = merged
          }

          const retried = await config.transport.saveDocument(revision, merged)
          if (disposed) return false
          revision = retried.revision
          baseDoc = structuredClone(merged)
          savedSeq = Math.max(savedSeq, seqForRetry)
          config.onCanvasMetaSaved?.(retried)

          if (mutationSeq === seqForRetry) {
            dirty = false
            config.onSyncStateChange('synced')
          } else {
            dirty = true
            config.onSyncStateChange('saving')
            scheduleTimer()
          }
          return true
        } catch {
          if (!disposed) {
            dirty = true
            config.onSyncStateChange('error')
          }
          return false
        }
      }
    })
  }

  async function reconcileFromRemoteNow(
    postProcessMerged?: (merged: CanvasDocument) => { doc: CanvasDocument; mutated: boolean },
  ): Promise<CanvasDocument> {
    const refreshed = await config.transport.getCanvas()
    if (disposed) return latestDoc
    const remoteNorm = normalizeIncoming(refreshed.document)
    const currentLocal = sanitizeStudioCanvasGraph(latestDoc, config.getLiveViewport())
    const { merged, hasUnsavedGraphChanges } = reconcileStudioCanvasRemoteDocument({
      baseDoc,
      localDoc: currentLocal,
      remoteDoc: remoteNorm,
      liveViewport: config.getLiveViewport(),
    })

    revision = refreshed.revision
    baseDoc = structuredClone(remoteNorm)

    const processed = postProcessMerged
      ? postProcessMerged(merged)
      : { doc: merged, mutated: false }
    const finalDoc = sanitizeStudioCanvasGraph(processed.doc, config.getLiveViewport())

    latestDoc = finalDoc
    config.onMergedDocument(finalDoc)

    if (hasUnsavedGraphChanges || processed.mutated) {
      mutationSeq += 1
      dirty = true
      config.onSyncStateChange('saving')
      scheduleTimer()
    } else if (!dirty) {
      savedSeq = mutationSeq
      config.onSyncStateChange('synced')
    }
    return finalDoc
  }

  function reconcileFromRemoteRefresh(
    postProcessMerged?: (merged: CanvasDocument) => { doc: CanvasDocument; mutated: boolean },
  ): Promise<CanvasDocument> {
    return enqueue(() => reconcileFromRemoteNow(postProcessMerged))
  }

  return {
    getLatestDocument: () => latestDoc,
    getBaseDocument: () => baseDoc,
    getRevision: () => revision,
    isDirty: () => dirty,
    resetFromLoadedCanvas(doc: CanvasDocument, loadedRevision: number) {
      clearTimer()
      const clean = structuredClone(sanitizeStudioCanvasGraph(doc, doc.viewport))
      baseDoc = clean
      latestDoc = structuredClone(clean)
      revision = loadedRevision
      mutationSeq = 0
      savedSeq = 0
      dirty = false
    },
    applyLocalDocument(
      nextDoc: CanvasDocument,
      options?: { scheduleRemoteSave?: boolean },
    ): CanvasDocument {
      const sanitized = sanitizeStudioCanvasGraph(nextDoc, nextDoc.viewport)
      latestDoc = sanitized
      if (options?.scheduleRemoteSave !== false) {
        mutationSeq += 1
        dirty = true
        config.onSyncStateChange('saving')
        scheduleTimer()
      }
      return sanitized
    },
    saveNow,
    reconcileFromRemoteRefresh,
    enqueueRemoteOperation: <T>(
      op: (helpers: {
        reconcileFromRemoteNow: typeof reconcileFromRemoteNow
        getLatestDocument: () => CanvasDocument
      }) => Promise<T>,
    ): Promise<T> =>
      enqueue(() =>
        op({
          reconcileFromRemoteNow,
          getLatestDocument: () => latestDoc,
        }),
      ),
    dispose() {
      disposed = true
      clearTimer()
    },
  }
}
