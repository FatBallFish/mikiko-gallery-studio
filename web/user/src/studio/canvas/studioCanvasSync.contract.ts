import type { CanvasDocument, CreativeCanvas } from '../../../../shared/api-types'
import {
  collectNewlyAttachedRunIds,
  computeUnplacedRecoveryPosition,
  createStudioCanvasSyncCoordinator,
  describeTaskExecutionTiming,
  rebaseUndoHistoryWithAttachedAssets,
  reconcileStudioCanvasRemoteDocument,
  shouldAttemptUnplacedRunRecovery,
} from './studioCanvasSync'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Contract assertion failed: ${message}`)
  }
}

function makeBaseCanvasDoc(): CanvasDocument {
  return {
    schema_version: 1,
    viewport: { x: 120, y: 90, zoom: 1 },
    nodes: [
      {
        id: 'node_video_1',
        type: 'video_v2',
        position: { x: 100, y: 100 },
        size: { width: 320, height: 180 },
        payload: {
          title: '分镜视频 01',
          draft: {
            route_model_code: 'happywan',
            task_type: 'text_to_video',
            prompt_template: '霓虹雨夜街头镜头推进',
            duration_seconds: 5,
            resolution: '720p',
            aspect_ratio: '16:9',
            audio_mode: 'silent',
            output_count: 1,
          },
        },
      },
      {
        id: 'node_image_running',
        type: 'image_v2',
        position: { x: 520, y: 100 },
        size: { width: 320, height: 320 },
        payload: {
          title: '角色设定图',
          draft: {
            route_model_code: 'banana-pro',
            prompt_template: '赛博朋克女主角半身像',
            aspect_ratio: '1:1',
          },
        },
      },
    ],
    edges: [],
    groups: [
      {
        id: 'group_1',
        label: '第一场',
        background: 'amber',
        node_ids: ['node_video_1', 'node_image_running'],
      },
    ],
  }
}

function cloneDoc<T>(val: T): T {
  return structuredClone(val)
}

async function testThreeWayMergePreservesRapidParamsAndPositionWhileAcceptingRemoteAsset(): Promise<void> {
  const baseDoc = makeBaseCanvasDoc()

  // User rapidly tweaked duration (5 -> 10 -> 15 -> 30), resolution (720p -> 1080p -> 4k),
  // and dragged node_video_1 across 3 positions ((100,100) -> (240,160) -> (420,260)).
  const localDoc = cloneDoc(baseDoc)
  localDoc.nodes[0].position = { x: 420, y: 260 }
  localDoc.nodes[0].payload = {
    ...localDoc.nodes[0].payload,
    draft: {
      ...(localDoc.nodes[0].payload?.draft as Record<string, unknown>),
      duration_seconds: 30,
      resolution: '4k',
      audio_mode: 'generated',
    },
  }
  // User also dragged node_image_running while its generation was running on backend
  localDoc.nodes[1].position = { x: 860, y: 260 }

  // Meanwhile, backend finished generating node_image_running (attaching asset_id & natural size)
  // AND still holds the OLD parameters/positions for node_video_1 & node_image_running!
  const remoteDoc = cloneDoc(baseDoc)
  remoteDoc.nodes[1].asset_id = 'b647f0c6-d51a-50a7-a26e-2e7dcf32d536'
  remoteDoc.nodes[1].payload = {
    ...remoteDoc.nodes[1].payload,
    width: 1024,
    height: 1024,
  }

  const liveCamera = { x: -180, y: 45, zoom: 1.25 }
  const { merged, hasUnsavedGraphChanges } = reconcileStudioCanvasRemoteDocument({
    baseDoc,
    localDoc,
    remoteDoc,
    liveViewport: liveCamera,
  })

  const mergedVideo = merged.nodes.find((n) => n.id === 'node_video_1')!
  const mergedVideoDraft = (mergedVideo.payload?.draft ?? {}) as Record<string, unknown>
  assert(mergedVideo.position.x === 420 && mergedVideo.position.y === 260, 'video node position must not roll back')
  assert(mergedVideoDraft.duration_seconds === 30, 'rapid duration edit must not roll back to 5')
  assert(mergedVideoDraft.resolution === '4k', 'rapid resolution edit must not roll back to 720p')
  assert(mergedVideoDraft.audio_mode === 'generated', 'rapid audio_mode edit must not roll back')

  const mergedImage = merged.nodes.find((n) => n.id === 'node_image_running')!
  assert(
    mergedImage.asset_id === 'b647f0c6-d51a-50a7-a26e-2e7dcf32d536',
    'remote completed asset_id must be merged onto running node',
  )
  assert(
    mergedImage.position.x === 860 && mergedImage.position.y === 260,
    'dragged position of running node must not snap back when asset attaches',
  )
  assert(mergedImage.payload?.width === 1024, 'remote natural dimensions must be preserved')
  assert(
    merged.viewport.x === -180 && merged.viewport.zoom === 1.25,
    'live camera viewport must never snap during background reconciliation',
  )
  assert(hasUnsavedGraphChanges === true, 'merged doc has unsaved local edits relative to remoteDoc')
}

async function testSerializedCoordinatorPreventsInFlightSaveAndPollRollback(): Promise<void> {
  let serverRevision = 10
  let serverDoc = makeBaseCanvasDoc()
  const saveLog: Array<{ expectedRevision: number; duration: number; posX: number }> = []
  let uiDoc = cloneDoc(serverDoc)
  let syncState: 'synced' | 'saving' | 'error' = 'synced'

  // Controllable gate to pause the first PUT in-flight while user clicks 3 more times + poll fires
  let releaseFirstSave!: () => void
  const firstSaveGate = new Promise<void>((resolve) => {
    releaseFirstSave = resolve
  })
  let saveCallCount = 0

  const coordinator = createStudioCanvasSyncCoordinator({
    initialDoc: uiDoc,
    initialRevision: serverRevision,
    debounceMs: 25,
    normalizeDoc: (d) => cloneDoc(d),
    getLiveViewport: () => uiDoc.viewport,
    onMergedDocument: (next) => {
      uiDoc = next
    },
    onSyncStateChange: (next) => {
      syncState = next
    },
    transport: {
      getCanvas: async (): Promise<CreativeCanvas> => ({
        id: 'canvas_test_1',
        project_id: 'proj_1',
        name: '测试画布',
        revision: serverRevision,
        metadata_version: 1,
        document: cloneDoc(serverDoc),
        node_count: serverDoc.nodes.length,
        edge_count: serverDoc.edges.length,
        running_task_count: 0,
        failed_task_count: 0,
        status: 'active',
        created_at: '2026-12-24T00:00:00Z',
        updated_at: '2026-12-24T00:00:00Z',
      }),
      saveDocument: async (expectedRevision, docToSave): Promise<CreativeCanvas> => {
        saveCallCount += 1
        const currentCall = saveCallCount
        if (currentCall === 1) {
          await firstSaveGate
        }
        if (expectedRevision !== serverRevision) {
          throw new Error('409 revision conflict')
        }
        serverRevision += 1
        serverDoc = cloneDoc(docToSave)
        const vDraft = (docToSave.nodes[0].payload?.draft ?? {}) as Record<string, unknown>
        saveLog.push({
          expectedRevision,
          duration: Number(vDraft.duration_seconds),
          posX: docToSave.nodes[0].position.x,
        })
        return {
          id: 'canvas_test_1',
          project_id: 'proj_1',
          name: '测试画布',
          revision: serverRevision,
          metadata_version: 1,
          document: cloneDoc(serverDoc),
          node_count: serverDoc.nodes.length,
          edge_count: serverDoc.edges.length,
          running_task_count: 0,
          failed_task_count: 0,
          status: 'active',
          created_at: '2026-12-24T00:00:00Z',
          updated_at: '2026-12-24T00:00:00Z',
        }
      },
    },
  })

  // Step 1: Click #1 sets duration = 10s, and quote estimation triggers immediate saveNow() (in-flight!)
  const applyVideoPatch = (duration: number, resolution: string, posX: number) => {
    const next = cloneDoc(coordinator.getLatestDocument())
    next.nodes[0].position = { x: posX, y: 180 }
    next.nodes[0].payload = {
      ...next.nodes[0].payload,
      draft: {
        ...(next.nodes[0].payload?.draft as Record<string, unknown>),
        duration_seconds: duration,
        resolution,
      },
    }
    uiDoc = next
    coordinator.applyLocalDocument(next)
  }

  applyVideoPatch(10, '720p', 160)
  const firstSavePromise = coordinator.saveNow()

  // Step 2: While PUT #1 is still in flight, user rapidly performs Clicks #2, #3, #4 and drags node!
  applyVideoPatch(15, '1080p', 240)
  applyVideoPatch(25, '1080p', 330)
  applyVideoPatch(40, '4k', 480)

  // Step 3: Meanwhile, a background run finishes on the server (bumping serverRevision 10 -> 11
  // and attaching asset_id to node_image_running) AND triggers reconcileFromRemoteRefresh()!
  const refreshPromise = coordinator.reconcileFromRemoteRefresh()

  // Release PUT #1: note that if server bumped revision concurrently, coordinator must 3-way merge & retry cleanly
  serverRevision = 11
  serverDoc = cloneDoc(serverDoc)
  serverDoc.nodes[1].asset_id = 'a1b2c3d4-1111-2222-3333-444455556666'
  releaseFirstSave()

  await Promise.all([firstSavePromise, refreshPromise])
  // Wait for any follow-up debounced save scheduled for mutations made during PUT #1
  await new Promise((r) => setTimeout(r, 70))
  await coordinator.saveNow()

  const finalUiVideo = uiDoc.nodes.find((n) => n.id === 'node_video_1')!
  const finalUiDraft = (finalUiVideo.payload?.draft ?? {}) as Record<string, unknown>
  const finalServerVideo = serverDoc.nodes.find((n) => n.id === 'node_video_1')!
  const finalServerDraft = (finalServerVideo.payload?.draft ?? {}) as Record<string, unknown>

  assert(finalUiDraft.duration_seconds === 40, `expected UI duration 40, got ${String(finalUiDraft.duration_seconds)}`)
  assert(finalUiDraft.resolution === '4k', `expected UI resolution 4k, got ${String(finalUiDraft.resolution)}`)
  assert(finalUiVideo.position.x === 480, `expected UI posX 480, got ${finalUiVideo.position.x}`)
  assert(
    uiDoc.nodes.find((n) => n.id === 'node_image_running')?.asset_id ===
      'a1b2c3d4-1111-2222-3333-444455556666',
    'completed remote asset_id must remain attached in UI',
  )
  assert(finalServerDraft.duration_seconds === 40, 'server must converge to latest duration 40')
  assert(finalServerDraft.resolution === '4k', 'server must converge to latest resolution 4k')
  assert(finalServerVideo.position.x === 480, 'server must converge to latest dragged position 480')
  assert(
    serverDoc.nodes.find((n) => n.id === 'node_image_running')?.asset_id ===
      'a1b2c3d4-1111-2222-3333-444455556666',
    '409 retry must not clobber remote completed asset_id on server',
  )
  assert(syncState === 'synced', `expected final syncState synced, got ${syncState}`)
  assert(saveLog.length >= 1, 'at least one save must have committed to server')
}

function testUnplacedRunRecoveryCoordinatesAndSingleAttemptGuard(): void {
  const doc = makeBaseCanvasDoc()
  const attempted = new Set<string>()

  assert(
    shouldAttemptUnplacedRunRecovery({ id: 'run_unplaced_1', status: 'unplaced' }, attempted) === true,
    'fresh unplaced run should be attempted once',
  )
  attempted.add('run_unplaced_1')
  assert(
    shouldAttemptUnplacedRunRecovery({ id: 'run_unplaced_1', status: 'unplaced' }, attempted) === false,
    'already attempted unplaced run must not trigger infinite 2.4s poll loop',
  )

  // Recovery near existing source node
  const nearSource = computeUnplacedRecoveryPosition({
    runNodeId: 'node_video_1',
    doc,
    getNodeSize: (n) => n.size,
    fallbackCenter: { x: 300, y: 300 },
  })
  assert(
    Number.isFinite(nearSource.x) &&
      Number.isFinite(nearSource.y) &&
      Math.abs(nearSource.x) <= 900_000 &&
      Math.abs(nearSource.y) <= 900_000,
    'recovery position near source must be finite and within backend ±1,000,000 bounds',
  )
  assert(nearSource.x === 100 + 320 + 72, 'recovery position should sit to the right of source node')

  // Recovery when original source node was deleted & camera is at extreme coordinates
  const clampedFallback = computeUnplacedRecoveryPosition({
    runNodeId: 'node_deleted_99',
    doc,
    getNodeSize: (n) => n.size,
    fallbackCenter: { x: 2_500_000, y: -3_200_000 },
  })
  assert(clampedFallback.x === 900_000 && clampedFallback.y === -900_000, 'extreme coordinates must clamp safely')
}

async function testUndoDuringBatchNeverWipesAttachedAssetsAndQueueTimingExcludesWait(): Promise<void> {
  const preBatchSnapshot = makeBaseCanvasDoc()
  // User dragged node_video_1 before Shots 1..8 finished, pushing preBatchSnapshot onto pastRef
  const afterDrag = cloneDoc(preBatchSnapshot)
  afterDrag.nodes[0].position = { x: 300, y: 200 }

  // Meanwhile backend progressively attached asset_id to node_image_running
  const remoteWithAsset = cloneDoc(afterDrag)
  remoteWithAsset.nodes[1].asset_id = 'shot-1-asset-uuid'
  remoteWithAsset.nodes[1].payload = { ...remoteWithAsset.nodes[1].payload, width: 1280, height: 720 }

  // 1) Rebasing past history snapshots preserves newly attached asset_id when user presses Cmd+Z
  const rebasedPast = rebaseUndoHistoryWithAttachedAssets([preBatchSnapshot], remoteWithAsset)
  assert(
    rebasedPast[0].nodes[1].asset_id === 'shot-1-asset-uuid',
    'undo snapshot must rebase attached asset_id so Cmd+Z never wipes completed batch shots',
  )
  assert(
    rebasedPast[0].nodes[0].position.x === 100,
    'undo snapshot must still revert the dragged position back to 100',
  )

  // 2) Even if stale localDoc had asset_id: undefined while both baseDoc and remoteDoc had asset_id set,
  // reconcileStudioCanvasRemoteDocument must NEVER allow localDoc to erase an attached asset_id!
  const { merged } = reconcileStudioCanvasRemoteDocument({
    baseDoc: remoteWithAsset,
    localDoc: preBatchSnapshot,
    remoteDoc: remoteWithAsset,
  })
  assert(
    merged.nodes[1].asset_id === 'shot-1-asset-uuid',
    'sticky asset_id guard must preserve attached asset_id even when baseDoc === remoteDoc',
  )

  // 3) Progressive run reconciliation triggers as soon as ANY sibling run attaches while others are still queued/running
  const seen = new Set<string>(['old_run'])
  const newlyAttached = collectNewlyAttachedRunIds(
    [
      { id: 'old_run', status: 'attached' },
      { id: 'shot_1_run', status: 'attached' },
      { id: 'shot_5_run', status: 'queued' },
    ],
    seen,
  )
  assert(
    newlyAttached.length === 1 && newlyAttached[0] === 'shot_1_run',
    'newly attached batch runs must reconcile progressively while sibling runs remain queued',
  )

  // 4) Queue wait time is tracked while queued and excluded once execution starts (`started_at`)
  const nowMs = Date.parse('2026-12-25T00:31:20Z')
  const queuedTiming = describeTaskExecutionTiming({
    kind: 'image',
    status: 'queued',
    progressStage: 'queued',
    createdAt: '2026-12-25T00:30:05Z',
    nowMs,
  })
  assert(
    queuedTiming.phase === 'queued' && queuedTiming.elapsedSeconds === 75 && queuedTiming.formattedClock === '01:15' && queuedTiming.canCancel,
    `expected 01:15 queued timer with cancel enabled, got ${JSON.stringify(queuedTiming)}`,
  )

  const runningTiming = describeTaskExecutionTiming({
    kind: 'image',
    status: 'running',
    progressStage: 'provider',
    createdAt: '2026-12-25T00:30:05Z',
    startedAt: '2026-12-25T00:31:12Z',
    nowMs,
  })
  assert(
    runningTiming.phase === 'running' && runningTiming.elapsedSeconds === 8 && runningTiming.formattedClock === '00:08',
    `expected running timer to exclude 67s queue wait and show 00:08, got ${JSON.stringify(runningTiming)}`,
  )
}

async function main(): Promise<void> {
  await testThreeWayMergePreservesRapidParamsAndPositionWhileAcceptingRemoteAsset()
  await testSerializedCoordinatorPreventsInFlightSaveAndPollRollback()
  testUnplacedRunRecoveryCoordinatesAndSingleAttemptGuard()
  await testUndoDuringBatchNeverWipesAttachedAssetsAndQueueTimingExcludesWait()
  console.log('PASS: studioCanvasSync.contract.ts')
}

void main().catch((err) => {
  console.error(err)
  throw err
})
