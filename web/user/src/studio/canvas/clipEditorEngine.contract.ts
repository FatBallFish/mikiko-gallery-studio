import assert from 'node:assert/strict'
import {
  addTimelineTrack,
  buildClipExportWirePayload,
  clipEffectiveDurationMs,
  clipEndMs,
  computeTimelineTotalDurationMs,
  createClipFromMediaOnTrack,
  filterClipEditorMedia,
  getActiveVisibleVideoClipsAtTime,
  MAX_AUDIO_TRACKS,
  MAX_VIDEO_TRACKS,
  moveTimelineClip,
  normalizeTimelineProject,
  restoreTimelineClipNaturalDuration,
  setTimelineClipDurationMs,
  splitTimelineClipAtPlayhead,
  swapClipOrderOnTrack,
  trimClipDiscardSideAtPlayhead,
  trimTimelineClipEdge,
  duplicateTimelineClipAfter,
  type ClipEditorHydratedMedia,
} from './clipEditorEngine'

// 1. Legacy payload migration + strict DocumentV1 `rejectUnsafeDocument` zero-"url"-key safety
let state = normalizeTimelineProject({
  clips: [
    {
      id: 'legacy_1',
      asset_id: 'asset_img_1',
      title: '开场海报',
      media_type: 'image',
      natural_duration_ms: 4000,
      trim_in_ms: 0,
      trim_out_ms: 4000,
      volume: 1,
    },
    {
      id: 'legacy_2',
      asset_id: 'asset_vid_1',
      title: '镜头 01 视频',
      media_type: 'video',
      natural_duration_ms: 8000,
      trim_in_ms: 1000,
      trim_out_ms: 7000,
      volume: 0.8,
    },
  ],
  audio_clips: [
    {
      id: 'legacy_aud_1',
      asset_id: 'asset_aud_1',
      title: '企业钢琴配乐',
      natural_duration_ms: 15000,
      trim_in_ms: 0,
      trim_out_ms: 10000,
      offset_ms: 500,
      volume: 0.9,
    },
  ],
})

assert.equal(state.video_tracks.length, 1)
assert.equal(state.audio_tracks.length, 1)
assert.equal(state.clips[0].start_ms, 0)
assert.equal(state.clips[1].start_ms, 4000)
assert.equal(state.audio_clips[0].start_ms, 500)
assert.equal(computeTimelineTotalDurationMs(state), 10500)

// 2. Up to 5 Video Tracks & 5 Audio Tracks enforced cleanly
for (let i = 0; i < 6; i += 1) {
  state = addTimelineTrack(state, 'video').next
  state = addTimelineTrack(state, 'audio').next
}
assert.equal(state.video_tracks.length, MAX_VIDEO_TRACKS)
assert.equal(state.audio_tracks.length, MAX_AUDIO_TRACKS)

// 3. Media library classification (all/video/image/audio) & name search
const library: ClipEditorHydratedMedia[] = [
  { assetId: 'a1', title: 'S01 血浆微距视频', mediaType: 'video', durationMs: 5000, previewSrc: '', thumbSrc: '' },
  { assetId: 'a2', title: 'S02 浆站航拍画面', mediaType: 'image', durationMs: 4000, previewSrc: '', thumbSrc: '' },
  { assetId: 'a3', title: '旁白配音轨', mediaType: 'audio', durationMs: 12000, previewSrc: '', thumbSrc: '' },
]
assert.equal(filterClipEditorMedia(library, 'all', '').length, 3)
assert.equal(filterClipEditorMedia(library, 'image', '').length, 1)
assert.equal(filterClipEditorMedia(library, 'video', '微距').length, 1)
assert.equal(filterClipEditorMedia(library, 'audio', '航拍').length, 0)

// 4. Drag-and-drop onto V2 overlay track + image stretch & video trim
const v2TrackId = state.video_tracks[1].id
const dropped = createClipFromMediaOnTrack(state, library[1], v2TrackId, 1500)
state = dropped.next
assert.equal(dropped.placedStartMs, 1500)
state = trimTimelineClipEdge(state, dropped.createdClipId, 'right', 2500) // stretch image from 4s -> 6.5s
const stretchedImg = state.clips.find((c) => c.id === dropped.createdClipId)!
assert.equal(clipEffectiveDurationMs(stretchedImg), 6500)

// 5. Image preview visibility at playhead 2000ms (both V1 base image and V2 overlay image visible in bottom->top order)
const visibleAt2s = getActiveVisibleVideoClipsAtTime(state, 2000)
assert.equal(visibleAt2s.length, 2)
assert.equal(visibleAt2s[0].id, 'legacy_1')
assert.equal(visibleAt2s[1].id, dropped.createdClipId)

// 6. Swap clip order on V1 (`legacy_1` 4s <-> `legacy_2` 6s)
state = swapClipOrderOnTrack(state, 'legacy_2', -1)
const afterSwap1 = state.clips.find((c) => c.id === 'legacy_2')!
const afterSwap2 = state.clips.find((c) => c.id === 'legacy_1')!
assert.equal(afterSwap1.start_ms, 0)
assert.equal(afterSwap2.start_ms, 6000)

// 7. Razor Split (`splitTimelineClipAtPlayhead`) splits 6s video clip at 2500ms into 2.5s + 3.5s
const splitRes = splitTimelineClipAtPlayhead(state, 2500, 'legacy_2')
state = splitRes.next
assert.ok(splitRes.rightClipId)
const leftHalf = state.clips.find((c) => c.id === 'legacy_2')!
const rightHalf = state.clips.find((c) => c.id === splitRes.rightClipId)!
assert.equal(clipEffectiveDurationMs(leftHalf), 2500)
assert.equal(rightHalf.start_ms, 2500)
assert.equal(clipEffectiveDurationMs(rightHalf), 3500)

// 8. Trim-away right side at playhead ("其他部分剪切")
const trimmedSide = trimClipDiscardSideAtPlayhead(state, 4000, 'right', rightHalf.id)
const keptLeft = trimmedSide.clips.find((c) => c.id === rightHalf.id)!
assert.equal(clipEndMs(keptLeft), 4000)

// 9. Cross-track move + verify persisted JSON contains ZERO "url" keys (`rejectUnsafeDocument`)
state = moveTimelineClip(trimmedSide, keptLeft.id, 3000, state.video_tracks[2].id)
const serialized = JSON.stringify(state)
assert.equal(/\"[^\"]*url[^\"]*\"\s*:/i.test(serialized), false, 'Persisted clip editor state must contain zero keys with "url"')

// 10. Right-click context menu duration helpers (`setTimelineClipDurationMs`, `restoreTimelineClipNaturalDuration`, `duplicateTimelineClipAfter`)
state = setTimelineClipDurationMs(state, dropped.createdClipId, 8000)
const extendedImg = state.clips.find((c) => c.id === dropped.createdClipId)!
assert.equal(clipEffectiveDurationMs(extendedImg), 8000)

state = restoreTimelineClipNaturalDuration(state, dropped.createdClipId)
const restoredImg = state.clips.find((c) => c.id === dropped.createdClipId)!
assert.equal(clipEffectiveDurationMs(restoredImg), 4000)

// Video clip duration extension beyond trimmed range & slow-motion extension up to 2x natural duration
const vidAdded = createClipFromMediaOnTrack(state, library[0], state.video_tracks[0].id)
state = setTimelineClipDurationMs(vidAdded.next, vidAdded.createdClipId, 3000)
assert.equal(
  clipEffectiveDurationMs(state.clips.find((c) => c.id === vidAdded.createdClipId)!),
  3000,
)
state = setTimelineClipDurationMs(state, vidAdded.createdClipId, 8000)
assert.equal(
  clipEffectiveDurationMs(state.clips.find((c) => c.id === vidAdded.createdClipId)!),
  8000,
)
state = restoreTimelineClipNaturalDuration(state, vidAdded.createdClipId)
assert.equal(
  clipEffectiveDurationMs(state.clips.find((c) => c.id === vidAdded.createdClipId)!),
  5000,
)

const dupRes = duplicateTimelineClipAfter(state, vidAdded.createdClipId)
state = dupRes.next
assert.ok(dupRes.duplicatedClipId)
const origVid = state.clips.find((c) => c.id === vidAdded.createdClipId)!
const dupVid = state.clips.find((c) => c.id === dupRes.duplicatedClipId)!
assert.ok(dupVid.start_ms >= clipEndMs(origVid))

// Re-check zero-"url"-key safety after context menu operations
assert.equal(
  /\"[^\"]*url[^\"]*\"\s*:/i.test(JSON.stringify(state)),
  false,
  'Persisted clip editor state must contain zero keys with "url" after context menu edits',
)

// 11. Wire export payload
const wire = buildClipExportWirePayload('测试成片', state)
assert.equal(wire.width, 1280)
assert.equal(wire.height, 720)
assert.ok(wire.video_clips.length >= 4)

console.log('multi-track clip editor engine contract passed')
