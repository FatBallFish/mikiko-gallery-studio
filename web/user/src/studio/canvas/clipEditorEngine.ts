/**
 * Multi-Track Online Non-Linear Clip Editor Engine (`clip_editor_v2`)
 *
 * SAFETY INVARIANT (`rejectUnsafeDocument` in `internal/service/canvas/service.go`):
 * Never use any JSON property key containing the substring "url" (case-insensitive)
 * inside persisted timeline tracks, clips, or settings!
 */

export const MAX_VIDEO_TRACKS = 5
export const MAX_AUDIO_TRACKS = 5
export const MIN_CLIP_DURATION_MS = 300
export const MAX_IMAGE_DURATION_MS = 120_000

export type ClipTransitionType =
  | 'none'
  | 'dissolve'
  | 'fade_black'
  | 'flash_white'
  | 'wipe_left'
  | 'slide_left'
  | 'zoom'

export const CLIP_TRANSITION_PRESETS: Array<{
  id: ClipTransitionType
  label: string
  desc: string
}> = [
  { id: 'none', label: '无转场', desc: '硬切直连' },
  { id: 'dissolve', label: '叠化溶解', desc: '柔和透明度渐变过渡' },
  { id: 'fade_black', label: '黑场渐隐', desc: '电影感暗场渐入' },
  { id: 'flash_white', label: '白场闪白', desc: '高能闪白节奏切镜' },
  { id: 'wipe_left', label: '向左擦除', desc: '横向滑屏擦除揭示' },
  { id: 'slide_left', label: '平滑推镜', desc: '右侧滑入推镜转场' },
  { id: 'zoom', label: '动感缩放', desc: '微距推近融合入场' },
]

export type SequenceAspectPreset = '16:9' | '9:16' | '1:1' | '4:3'

export const SEQUENCE_ASPECT_DIMENSIONS: Record<
  SequenceAspectPreset,
  { width: number; height: number; label: string }
> = {
  '16:9': { width: 1280, height: 720, label: '16:9 横屏宽银幕' },
  '9:16': { width: 720, height: 1280, label: '9:16 竖屏短视频' },
  '1:1': { width: 1080, height: 1080, label: '1:1 方形画幅' },
  '4:3': { width: 960, height: 720, label: '4:3 经典画幅' },
}

export type TimelineTrack = {
  id: string
  kind: 'video' | 'audio'
  name: string
  muted: boolean
  hidden: boolean
  locked: boolean
  solo: boolean
}

export type TimelineVideoClip = {
  id: string
  track_id: string
  asset_id: string
  source_node_id?: string
  title: string
  media_type: 'video' | 'image'
  start_ms: number
  natural_duration_ms: number
  trim_in_ms: number
  trim_out_ms: number
  speed: number
  volume: number
  muted: boolean
  opacity: number
  scale: number
  pos_x: number
  pos_y: number
  fit_mode: 'contain' | 'cover'
  brightness: number
  contrast: number
  saturation: number
  fade_in_ms: number
  fade_out_ms: number
  transition_type: ClipTransitionType
  transition_duration_ms: number
}

export type TimelineAudioClip = {
  id: string
  track_id: string
  asset_id: string
  source_node_id?: string
  title: string
  start_ms: number
  natural_duration_ms: number
  trim_in_ms: number
  trim_out_ms: number
  speed: number
  volume: number
  muted: boolean
  fade_in_ms: number
  fade_out_ms: number
}

export type TimelineProjectState = {
  aspect_ratio: SequenceAspectPreset
  fps: number
  video_tracks: TimelineTrack[]
  audio_tracks: TimelineTrack[]
  clips: TimelineVideoClip[]
  audio_clips: TimelineAudioClip[]
}

export type ClipEditorMediaFilterType = 'all' | 'video' | 'image' | 'audio'

export type ClipEditorHydratedMedia = {
  assetId: string
  nodeId?: string
  title: string
  mediaType: 'video' | 'image' | 'audio'
  durationMs: number
  previewSrc: string
  thumbSrc: string
}

function makeUid(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${raw}`
}

export function fmtTimecodeMs(ms: number, showHundredths = true): string {
  const clamped = Math.max(0, Math.round(ms))
  const totalSec = Math.floor(clamped / 1000)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  if (!showHundredths) {
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  const tenths = Math.floor((clamped % 1000) / 100)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`
}

export function clipEffectiveDurationMs(clip: {
  trim_in_ms: number
  trim_out_ms: number
  speed?: number
}): number {
  const spd = Math.max(0.25, Math.min(4, Number(clip.speed || 1)))
  const rawSpan = Math.max(MIN_CLIP_DURATION_MS, (clip.trim_out_ms || 0) - (clip.trim_in_ms || 0))
  return Math.max(MIN_CLIP_DURATION_MS, Math.round(rawSpan / spd))
}

export function clipEndMs(clip: {
  start_ms: number
  trim_in_ms: number
  trim_out_ms: number
  speed?: number
}): number {
  return Math.max(0, Math.round(clip.start_ms || 0)) + clipEffectiveDurationMs(clip)
}

export function computeTimelineTotalDurationMs(state: {
  clips: TimelineVideoClip[]
  audio_clips: TimelineAudioClip[]
}): number {
  let maxEnd = 0
  for (const vc of state.clips) {
    maxEnd = Math.max(maxEnd, clipEndMs(vc))
  }
  for (const ac of state.audio_clips) {
    maxEnd = Math.max(maxEnd, clipEndMs(ac))
  }
  return maxEnd
}

/**
 * Losslessly normalizes persisted `clip_editor_v2` `node.payload` (including legacy 2-track payloads)
 * into a multi-track `TimelineProjectState` with default 1 Video Track (`vtrack_1`) and 1 Audio Track (`atrack_1`).
 */
export function normalizeTimelineProject(rawPayload: Record<string, unknown> | undefined): TimelineProjectState {
  const p = rawPayload ?? {}
  const rawAspect = String(p.aspect_ratio || '16:9')
  const aspect_ratio: SequenceAspectPreset =
    rawAspect === '9:16' || rawAspect === '1:1' || rawAspect === '4:3' ? rawAspect : '16:9'
  const fps = Number(p.fps) === 30 ? 30 : 24

  const rawVTracks = Array.isArray(p.video_tracks) ? (p.video_tracks as Partial<TimelineTrack>[]) : []
  const video_tracks: TimelineTrack[] =
    rawVTracks.length > 0
      ? rawVTracks.slice(0, MAX_VIDEO_TRACKS).map((t, idx) => ({
          id: String(t.id || `vtrack_${idx + 1}`),
          kind: 'video',
          name: String(t.name || `V${idx + 1}`),
          muted: Boolean(t.muted),
          hidden: Boolean(t.hidden),
          locked: Boolean(t.locked),
          solo: Boolean(t.solo),
        }))
      : [{ id: 'vtrack_1', kind: 'video', name: 'V1 主视频轨', muted: false, hidden: false, locked: false, solo: false }]

  const rawATracks = Array.isArray(p.audio_tracks) ? (p.audio_tracks as Partial<TimelineTrack>[]) : []
  const audio_tracks: TimelineTrack[] =
    rawATracks.length > 0
      ? rawATracks.slice(0, MAX_AUDIO_TRACKS).map((t, idx) => ({
          id: String(t.id || `atrack_${idx + 1}`),
          kind: 'audio',
          name: String(t.name || `A${idx + 1}`),
          muted: Boolean(t.muted),
          hidden: false,
          locked: Boolean(t.locked),
          solo: Boolean(t.solo),
        }))
      : [{ id: 'atrack_1', kind: 'audio', name: 'A1 配乐/旁白', muted: false, hidden: false, locked: false, solo: false }]

  const validVTrackIds = new Set(video_tracks.map((t) => t.id))
  const validATrackIds = new Set(audio_tracks.map((t) => t.id))
  const defaultVTrackId = video_tracks[0].id
  const defaultATrackId = audio_tracks[0].id

  const rawClips = Array.isArray(p.clips) ? (p.clips as Array<Record<string, unknown>>) : []
  let legacyCursorMs = 0
  const clips: TimelineVideoClip[] = rawClips
    .filter((c) => c && typeof c.asset_id === 'string' && c.asset_id.trim())
    .map((c, idx) => {
      const mType: 'video' | 'image' = c.media_type === 'image' ? 'image' : 'video'
      const natDur = Math.max(
        MIN_CLIP_DURATION_MS,
        Number(c.natural_duration_ms) || (mType === 'image' ? 4000 : 5000),
      )
      const trimIn = Math.max(0, Number(c.trim_in_ms) || 0)
      const trimOut = Math.max(trimIn + MIN_CLIP_DURATION_MS, Number(c.trim_out_ms) || natDur)
      const speed = Math.max(0.5, Math.min(2.0, Number(c.speed) || 1))
      const effDur = clipEffectiveDurationMs({ trim_in_ms: trimIn, trim_out_ms: trimOut, speed })
      const hasExplicitStart = typeof c.start_ms === 'number' && !Number.isNaN(c.start_ms)
      const startMs = hasExplicitStart ? Math.max(0, Math.round(c.start_ms as number)) : legacyCursorMs
      legacyCursorMs = Math.max(legacyCursorMs, startMs + effDur)

      const requestedTrack = String(c.track_id || defaultVTrackId)
      const track_id = validVTrackIds.has(requestedTrack) ? requestedTrack : defaultVTrackId
      const rawTrans = String(c.transition_type || 'none') as ClipTransitionType
      const transition_type: ClipTransitionType = CLIP_TRANSITION_PRESETS.some((x) => x.id === rawTrans)
        ? rawTrans
        : 'none'

      return {
        id: String(c.id || `vclip_${idx + 1}`),
        track_id,
        asset_id: String(c.asset_id),
        ...(c.source_node_id ? { source_node_id: String(c.source_node_id) } : {}),
        title: String(c.title || `片段 ${idx + 1}`),
        media_type: mType,
        start_ms: startMs,
        natural_duration_ms: mType === 'image' ? Math.max(natDur, trimOut) : natDur,
        trim_in_ms: trimIn,
        trim_out_ms: trimOut,
        speed,
        volume: typeof c.volume === 'number' ? Math.max(0, Math.min(2, c.volume)) : 1,
        muted: Boolean(c.muted),
        opacity: typeof c.opacity === 'number' ? Math.max(0, Math.min(1, c.opacity)) : 1,
        scale: typeof c.scale === 'number' ? Math.max(0.2, Math.min(2.5, c.scale)) : 1,
        pos_x: typeof c.pos_x === 'number' ? Math.max(-100, Math.min(100, c.pos_x)) : 0,
        pos_y: typeof c.pos_y === 'number' ? Math.max(-100, Math.min(100, c.pos_y)) : 0,
        fit_mode: c.fit_mode === 'cover' ? 'cover' : 'contain',
        brightness: typeof c.brightness === 'number' ? Math.max(-0.5, Math.min(0.5, c.brightness)) : 0,
        contrast: typeof c.contrast === 'number' ? Math.max(0.5, Math.min(1.8, c.contrast)) : 1,
        saturation: typeof c.saturation === 'number' ? Math.max(0, Math.min(2, c.saturation)) : 1,
        fade_in_ms: Math.max(0, Math.round(Number(c.fade_in_ms) || 0)),
        fade_out_ms: Math.max(0, Math.round(Number(c.fade_out_ms) || 0)),
        transition_type,
        transition_duration_ms: Math.max(
          200,
          Math.min(2000, Math.round(Number(c.transition_duration_ms) || 500)),
        ),
      }
    })

  const rawAClips = Array.isArray(p.audio_clips) ? (p.audio_clips as Array<Record<string, unknown>>) : []
  let legacyAudioCursorMs = 0
  const audio_clips: TimelineAudioClip[] = rawAClips
    .filter((a) => a && typeof a.asset_id === 'string' && a.asset_id.trim())
    .map((a, idx) => {
      const natDur = Math.max(MIN_CLIP_DURATION_MS, Number(a.natural_duration_ms) || 15000)
      const trimIn = Math.max(0, Number(a.trim_in_ms) || 0)
      const trimOut = Math.max(trimIn + MIN_CLIP_DURATION_MS, Number(a.trim_out_ms) || natDur)
      const speed = Math.max(0.5, Math.min(2.0, Number(a.speed) || 1))
      const effDur = clipEffectiveDurationMs({ trim_in_ms: trimIn, trim_out_ms: trimOut, speed })
      const startMs =
        typeof a.start_ms === 'number' && !Number.isNaN(a.start_ms)
          ? Math.max(0, Math.round(a.start_ms))
          : typeof a.offset_ms === 'number' && !Number.isNaN(a.offset_ms)
            ? Math.max(0, Math.round(a.offset_ms))
            : legacyAudioCursorMs
      legacyAudioCursorMs = Math.max(legacyAudioCursorMs, startMs + effDur)

      const requestedTrack = String(a.track_id || defaultATrackId)
      const track_id = validATrackIds.has(requestedTrack) ? requestedTrack : defaultATrackId
      return {
        id: String(a.id || `aclip_${idx + 1}`),
        track_id,
        asset_id: String(a.asset_id),
        ...(a.source_node_id ? { source_node_id: String(a.source_node_id) } : {}),
        title: String(a.title || `音频 ${idx + 1}`),
        start_ms: startMs,
        natural_duration_ms: natDur,
        trim_in_ms: trimIn,
        trim_out_ms: trimOut,
        speed,
        volume: typeof a.volume === 'number' ? Math.max(0, Math.min(2, a.volume)) : 0.85,
        muted: Boolean(a.muted),
        fade_in_ms: Math.max(0, Math.round(Number(a.fade_in_ms) || 0)),
        fade_out_ms: Math.max(0, Math.round(Number(a.fade_out_ms) || 0)),
      }
    })

  return {
    aspect_ratio,
    fps,
    video_tracks,
    audio_tracks,
    clips,
    audio_clips,
  }
}

export function filterClipEditorMedia(
  items: ClipEditorHydratedMedia[],
  filterType: ClipEditorMediaFilterType,
  searchQuery: string,
): ClipEditorHydratedMedia[] {
  const q = searchQuery.trim().toLowerCase()
  return items.filter((item) => {
    if (filterType !== 'all' && item.mediaType !== filterType) return false
    if (q && !item.title.toLowerCase().includes(q)) return false
    return true
  })
}

export function addTimelineTrack(
  state: TimelineProjectState,
  kind: 'video' | 'audio',
): { next: TimelineProjectState; addedTrackId: string | null } {
  if (kind === 'video') {
    if (state.video_tracks.length >= MAX_VIDEO_TRACKS) {
      return { next: state, addedTrackId: null }
    }
    const idx = state.video_tracks.length + 1
    const track: TimelineTrack = {
      id: makeUid(`vtrack_${idx}`),
      kind: 'video',
      name: `V${idx} 画面叠层轨`,
      muted: false,
      hidden: false,
      locked: false,
      solo: false,
    }
    return {
      next: { ...state, video_tracks: [...state.video_tracks, track] },
      addedTrackId: track.id,
    }
  }
  if (state.audio_tracks.length >= MAX_AUDIO_TRACKS) {
    return { next: state, addedTrackId: null }
  }
  const idx = state.audio_tracks.length + 1
  const track: TimelineTrack = {
    id: makeUid(`atrack_${idx}`),
    kind: 'audio',
    name: `A${idx} 音频混音轨`,
    muted: false,
    hidden: false,
    locked: false,
    solo: false,
  }
  return {
    next: { ...state, audio_tracks: [...state.audio_tracks, track] },
    addedTrackId: track.id,
  }
}

export function removeTimelineTrack(
  state: TimelineProjectState,
  trackId: string,
): TimelineProjectState {
  if (state.video_tracks.some((t) => t.id === trackId)) {
    if (state.video_tracks.length <= 1) return state
    return {
      ...state,
      video_tracks: state.video_tracks.filter((t) => t.id !== trackId),
      clips: state.clips.filter((c) => c.track_id !== trackId),
    }
  }
  if (state.audio_tracks.some((t) => t.id === trackId)) {
    if (state.audio_tracks.length <= 1) return state
    return {
      ...state,
      audio_tracks: state.audio_tracks.filter((t) => t.id !== trackId),
      audio_clips: state.audio_clips.filter((c) => c.track_id !== trackId),
    }
  }
  return state
}

/**
 * Finds a non-overlapping `start_ms` on `trackId` at or after `desiredStartMs`
 * so dropped clips never collide destructively on top of existing clips on the same track.
 */
export function resolveNonOverlappingStartMs(
  siblings: Array<{ id: string; start_ms: number; trim_in_ms: number; trim_out_ms: number; speed?: number }>,
  desiredStartMs: number,
  newDurationMs: number,
  ignoreClipId?: string,
): number {
  const sorted = siblings
    .filter((s) => s.id !== ignoreClipId)
    .map((s) => ({ start: s.start_ms, end: clipEndMs(s) }))
    .sort((a, b) => a.start - b.start)

  let candidate = Math.max(0, Math.round(desiredStartMs))
  for (const seg of sorted) {
    if (candidate + newDurationMs <= seg.start) {
      break
    }
    if (candidate < seg.end && candidate + newDurationMs > seg.start) {
      candidate = seg.end
    }
  }
  return candidate
}

export function createClipFromMediaOnTrack(
  state: TimelineProjectState,
  item: ClipEditorHydratedMedia,
  targetTrackId?: string,
  dropStartMs?: number,
): {
  next: TimelineProjectState
  createdClipId: string
  placedStartMs: number
} {
  const wantsAudioTrack =
    item.mediaType === 'audio' ||
    (targetTrackId ? state.audio_tracks.some((t) => t.id === targetTrackId) : false)

  if (wantsAudioTrack) {
    const track =
      state.audio_tracks.find((t) => t.id === targetTrackId && !t.locked) ??
      state.audio_tracks.find((t) => !t.locked) ??
      state.audio_tracks[0]
    const siblings = state.audio_clips.filter((c) => c.track_id === track.id)
    const dur = item.durationMs > 0 ? item.durationMs : 12_000
    const tailEnd = siblings.reduce((m, c) => Math.max(m, clipEndMs(c)), 0)
    const start_ms =
      typeof dropStartMs === 'number'
        ? resolveNonOverlappingStartMs(siblings, dropStartMs, dur)
        : tailEnd
    const created: TimelineAudioClip = {
      id: makeUid('aclip'),
      track_id: track.id,
      asset_id: item.assetId,
      ...(item.nodeId ? { source_node_id: item.nodeId } : {}),
      title: item.title,
      start_ms,
      natural_duration_ms: dur,
      trim_in_ms: 0,
      trim_out_ms: dur,
      speed: 1,
      volume: 0.9,
      muted: false,
      fade_in_ms: 0,
      fade_out_ms: 0,
    }
    return {
      next: { ...state, audio_clips: [...state.audio_clips, created] },
      createdClipId: created.id,
      placedStartMs: start_ms,
    }
  }

  const track =
    state.video_tracks.find((t) => t.id === targetTrackId && !t.locked) ??
    state.video_tracks.find((t) => !t.locked) ??
    state.video_tracks[0]
  const siblings = state.clips.filter((c) => c.track_id === track.id)
  const dur =
    item.mediaType === 'image' ? 4000 : item.durationMs > 0 ? item.durationMs : 5000
  const tailEnd = siblings.reduce((m, c) => Math.max(m, clipEndMs(c)), 0)
  const start_ms =
    typeof dropStartMs === 'number'
      ? resolveNonOverlappingStartMs(siblings, dropStartMs, dur)
      : tailEnd

  const created: TimelineVideoClip = {
    id: makeUid('vclip'),
    track_id: track.id,
    asset_id: item.assetId,
    ...(item.nodeId ? { source_node_id: item.nodeId } : {}),
    title: item.title,
    media_type: item.mediaType === 'image' ? 'image' : 'video',
    start_ms,
    natural_duration_ms: item.mediaType === 'image' ? MAX_IMAGE_DURATION_MS : dur,
    trim_in_ms: 0,
    trim_out_ms: dur,
    speed: 1,
    volume: 1,
    muted: false,
    opacity: 1,
    scale: 1,
    pos_x: 0,
    pos_y: 0,
    fit_mode: 'contain',
    brightness: 0,
    contrast: 1,
    saturation: 1,
    fade_in_ms: 0,
    fade_out_ms: 0,
    transition_type: 'none',
    transition_duration_ms: 500,
  }
  return {
    next: { ...state, clips: [...state.clips, created] },
    createdClipId: created.id,
    placedStartMs: start_ms,
  }
}

export function trimTimelineClipEdge(
  state: TimelineProjectState,
  clipId: string,
  edge: 'left' | 'right',
  deltaTimelineMs: number,
): TimelineProjectState {
  const vClip = state.clips.find((c) => c.id === clipId)
  if (vClip) {
    const track = state.video_tracks.find((t) => t.id === vClip.track_id)
    if (track?.locked) return state
    const spd = Math.max(0.5, Math.min(2, vClip.speed || 1))
    const currDur = clipEffectiveDurationMs(vClip)
    if (edge === 'left') {
      if (vClip.media_type === 'image') {
        const maxShrink = currDur - MIN_CLIP_DURATION_MS
        const clampedDelta = Math.max(-vClip.start_ms, Math.min(maxShrink, Math.round(deltaTimelineMs)))
        const nextDur = Math.min(MAX_IMAGE_DURATION_MS, currDur - clampedDelta)
        return {
          ...state,
          clips: state.clips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  start_ms: vClip.start_ms + (currDur - nextDur),
                  trim_in_ms: 0,
                  trim_out_ms: nextDur,
                  natural_duration_ms: Math.max(c.natural_duration_ms, nextDur),
                }
              : c,
          ),
        }
      }
      const maxExtendLeftTimeline = Math.min(vClip.start_ms, Math.round(vClip.trim_in_ms / spd))
      const maxShrinkLeftTimeline = currDur - MIN_CLIP_DURATION_MS
      const clampedDelta = Math.max(
        -maxExtendLeftTimeline,
        Math.min(maxShrinkLeftTimeline, Math.round(deltaTimelineMs)),
      )
      const nextTrimIn = Math.max(
        0,
        Math.min(vClip.trim_out_ms - MIN_CLIP_DURATION_MS, Math.round(vClip.trim_in_ms + clampedDelta * spd)),
      )
      const nextDur = clipEffectiveDurationMs({ ...vClip, trim_in_ms: nextTrimIn })
      const nextStart = Math.max(0, vClip.start_ms + (currDur - nextDur))
      return {
        ...state,
        clips: state.clips.map((c) =>
          c.id === clipId ? { ...c, start_ms: nextStart, trim_in_ms: nextTrimIn } : c,
        ),
      }
    } else {
      // Right edge stretch / shrink
      if (vClip.media_type === 'image') {
        const nextDur = Math.max(
          MIN_CLIP_DURATION_MS,
          Math.min(MAX_IMAGE_DURATION_MS, Math.round(currDur + deltaTimelineMs)),
        )
        return {
          ...state,
          clips: state.clips.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  trim_in_ms: 0,
                  trim_out_ms: nextDur,
                  natural_duration_ms: Math.max(c.natural_duration_ms, nextDur),
                }
              : c,
          ),
        }
      }
      const maxTrimOut = Math.max(vClip.trim_in_ms + MIN_CLIP_DURATION_MS, vClip.natural_duration_ms)
      const nextTrimOut = Math.max(
        vClip.trim_in_ms + Math.round(MIN_CLIP_DURATION_MS * spd),
        Math.min(maxTrimOut, Math.round(vClip.trim_out_ms + deltaTimelineMs * spd)),
      )
      return {
        ...state,
        clips: state.clips.map((c) => (c.id === clipId ? { ...c, trim_out_ms: nextTrimOut } : c)),
      }
    }
  }

  const aClip = state.audio_clips.find((c) => c.id === clipId)
  if (aClip) {
    const track = state.audio_tracks.find((t) => t.id === aClip.track_id)
    if (track?.locked) return state
    const spd = Math.max(0.5, Math.min(2, aClip.speed || 1))
    const currDur = clipEffectiveDurationMs(aClip)
    if (edge === 'left') {
      const maxExtendLeftTimeline = Math.min(aClip.start_ms, Math.round(aClip.trim_in_ms / spd))
      const maxShrinkLeftTimeline = currDur - MIN_CLIP_DURATION_MS
      const clampedDelta = Math.max(
        -maxExtendLeftTimeline,
        Math.min(maxShrinkLeftTimeline, Math.round(deltaTimelineMs)),
      )
      const nextTrimIn = Math.max(
        0,
        Math.min(aClip.trim_out_ms - MIN_CLIP_DURATION_MS, Math.round(aClip.trim_in_ms + clampedDelta * spd)),
      )
      const nextDur = clipEffectiveDurationMs({ ...aClip, trim_in_ms: nextTrimIn })
      const nextStart = Math.max(0, aClip.start_ms + (currDur - nextDur))
      return {
        ...state,
        audio_clips: state.audio_clips.map((c) =>
          c.id === clipId ? { ...c, start_ms: nextStart, trim_in_ms: nextTrimIn } : c,
        ),
      }
    }
    const maxTrimOut = Math.max(aClip.trim_in_ms + MIN_CLIP_DURATION_MS, aClip.natural_duration_ms)
    const nextTrimOut = Math.max(
      aClip.trim_in_ms + Math.round(MIN_CLIP_DURATION_MS * spd),
      Math.min(maxTrimOut, Math.round(aClip.trim_out_ms + deltaTimelineMs * spd)),
    )
    return {
      ...state,
      audio_clips: state.audio_clips.map((c) => (c.id === clipId ? { ...c, trim_out_ms: nextTrimOut } : c)),
    }
  }

  return state
}

export function snapTimelineTimestampMs(
  rawStartMs: number,
  clipDurationMs: number,
  snapTargetsMs: number[],
  snapThresholdMs: number,
): number {
  const clamped = Math.max(0, Math.round(rawStartMs))
  let best = clamped
  let bestDist = snapThresholdMs + 1
  for (const target of snapTargetsMs) {
    const dStart = Math.abs(clamped - target)
    if (dStart < bestDist) {
      bestDist = dStart
      best = target
    }
    const dEnd = Math.abs(clamped + clipDurationMs - target)
    if (dEnd < bestDist && target - clipDurationMs >= 0) {
      bestDist = dEnd
      best = target - clipDurationMs
    }
  }
  return Math.max(0, Math.round(best))
}

export function moveTimelineClip(
  state: TimelineProjectState,
  clipId: string,
  nextStartMs: number,
  nextTrackId?: string,
): TimelineProjectState {
  const vClip = state.clips.find((c) => c.id === clipId)
  if (vClip) {
    const targetTrack =
      (nextTrackId ? state.video_tracks.find((t) => t.id === nextTrackId) : undefined) ??
      state.video_tracks.find((t) => t.id === vClip.track_id)
    if (!targetTrack || targetTrack.locked) return state
    return {
      ...state,
      clips: state.clips.map((c) =>
        c.id === clipId
          ? { ...c, track_id: targetTrack.id, start_ms: Math.max(0, Math.round(nextStartMs)) }
          : c,
      ),
    }
  }
  const aClip = state.audio_clips.find((c) => c.id === clipId)
  if (aClip) {
    const targetTrack =
      (nextTrackId ? state.audio_tracks.find((t) => t.id === nextTrackId) : undefined) ??
      state.audio_tracks.find((t) => t.id === aClip.track_id)
    if (!targetTrack || targetTrack.locked) return state
    return {
      ...state,
      audio_clips: state.audio_clips.map((c) =>
        c.id === clipId
          ? { ...c, track_id: targetTrack.id, start_ms: Math.max(0, Math.round(nextStartMs)) }
          : c,
      ),
    }
  }
  return state
}

/**
 * Swaps a clip with its immediate previous (`dir = -1`) or next (`dir = 1`) neighbor on the same track,
 * cleanly exchanging their timeline slots without overlap.
 */
export function swapClipOrderOnTrack(
  state: TimelineProjectState,
  clipId: string,
  dir: -1 | 1,
): TimelineProjectState {
  const vClip = state.clips.find((c) => c.id === clipId)
  if (vClip) {
    const trackClips = state.clips
      .filter((c) => c.track_id === vClip.track_id)
      .sort((a, b) => a.start_ms - b.start_ms || a.id.localeCompare(b.id))
    const idx = trackClips.findIndex((c) => c.id === clipId)
    const neighborIdx = idx + dir
    if (idx < 0 || neighborIdx < 0 || neighborIdx >= trackClips.length) return state
    const firstIdx = Math.min(idx, neighborIdx)
    const secondIdx = Math.max(idx, neighborIdx)
    const first = trackClips[firstIdx]
    const second = trackClips[secondIdx]
    const gap = Math.max(0, second.start_ms - clipEndMs(first))
    const secondNewStart = first.start_ms
    const firstNewStart = secondNewStart + clipEffectiveDurationMs(second) + gap
    return {
      ...state,
      clips: state.clips.map((c) => {
        if (c.id === second.id) return { ...c, start_ms: secondNewStart }
        if (c.id === first.id) return { ...c, start_ms: firstNewStart }
        return c
      }),
    }
  }

  const aClip = state.audio_clips.find((c) => c.id === clipId)
  if (aClip) {
    const trackClips = state.audio_clips
      .filter((c) => c.track_id === aClip.track_id)
      .sort((a, b) => a.start_ms - b.start_ms || a.id.localeCompare(b.id))
    const idx = trackClips.findIndex((c) => c.id === clipId)
    const neighborIdx = idx + dir
    if (idx < 0 || neighborIdx < 0 || neighborIdx >= trackClips.length) return state
    const first = trackClips[Math.min(idx, neighborIdx)]
    const second = trackClips[Math.max(idx, neighborIdx)]
    const gap = Math.max(0, second.start_ms - clipEndMs(first))
    const secondNewStart = first.start_ms
    const firstNewStart = secondNewStart + clipEffectiveDurationMs(second) + gap
    return {
      ...state,
      audio_clips: state.audio_clips.map((c) => {
        if (c.id === second.id) return { ...c, start_ms: secondNewStart }
        if (c.id === first.id) return { ...c, start_ms: firstNewStart }
        return c
      }),
    }
  }
  return state
}

/**
 * Swaps two arbitrary clips (`clipAId` & `clipBId`) on the same track during drag-reorder.
 */
export function swapTwoClipsOnSameTrack(
  state: TimelineProjectState,
  clipAId: string,
  clipBId: string,
): TimelineProjectState {
  if (clipAId === clipBId) return state
  const a = state.clips.find((c) => c.id === clipAId)
  const b = state.clips.find((c) => c.id === clipBId)
  if (a && b && a.track_id === b.track_id) {
    const trackClips = state.clips
      .filter((c) => c.track_id === a.track_id)
      .sort((x, y) => x.start_ms - y.start_ms)
    const ia = trackClips.findIndex((c) => c.id === clipAId)
    const ib = trackClips.findIndex((c) => c.id === clipBId)
    if (ia < 0 || ib < 0) return state
    const reordered = [...trackClips]
    ;[reordered[ia], reordered[ib]] = [reordered[ib], reordered[ia]]
    let cursor = Math.min(...trackClips.map((c) => c.start_ms))
    const nextStartById = new Map<string, number>()
    for (const item of reordered) {
      nextStartById.set(item.id, cursor)
      cursor += clipEffectiveDurationMs(item)
    }
    return {
      ...state,
      clips: state.clips.map((c) =>
        nextStartById.has(c.id) ? { ...c, start_ms: nextStartById.get(c.id)! } : c,
      ),
    }
  }
  return state
}

export function compactTrackClipsSequentially(
  state: TimelineProjectState,
  trackId?: string,
): TimelineProjectState {
  const targetVTracks = trackId
    ? state.video_tracks.filter((t) => t.id === trackId && !t.locked)
    : state.video_tracks.filter((t) => !t.locked)
  const nextStartMap = new Map<string, number>()
  for (const vt of targetVTracks) {
    const sorted = state.clips
      .filter((c) => c.track_id === vt.id)
      .sort((a, b) => a.start_ms - b.start_ms)
    let cursor = 0
    for (const c of sorted) {
      nextStartMap.set(c.id, cursor)
      cursor += clipEffectiveDurationMs(c)
    }
  }
  return {
    ...state,
    clips: state.clips.map((c) =>
      nextStartMap.has(c.id) ? { ...c, start_ms: nextStartMap.get(c.id)! } : c,
    ),
  }
}

/**
 * Razor Split (`S` shortcut / "分割一分为二"):
 * Splits the target clip (or topmost unlocked clip covering `playheadMs`) cleanly into two independent clips.
 */
export function splitTimelineClipAtPlayhead(
  state: TimelineProjectState,
  playheadMs: number,
  preferredClipId?: string | null,
): { next: TimelineProjectState; rightClipId: string | null } {
  const findSplittableVideo = (): TimelineVideoClip | undefined => {
    if (preferredClipId) {
      const sel = state.clips.find((c) => c.id === preferredClipId)
      if (
        sel &&
        playheadMs >= sel.start_ms + MIN_CLIP_DURATION_MS &&
        playheadMs <= clipEndMs(sel) - MIN_CLIP_DURATION_MS
      ) {
        return sel
      }
    }
    return [...state.clips]
      .reverse()
      .find(
        (c) =>
          playheadMs >= c.start_ms + MIN_CLIP_DURATION_MS &&
          playheadMs <= clipEndMs(c) - MIN_CLIP_DURATION_MS,
      )
  }

  const vTarget = findSplittableVideo()
  if (vTarget) {
    const track = state.video_tracks.find((t) => t.id === vTarget.track_id)
    if (track?.locked) return { next: state, rightClipId: null }
    const offsetTimelineMs = Math.round(playheadMs - vTarget.start_ms)
    const spd = Math.max(0.5, Math.min(2, vTarget.speed || 1))
    const rightId = makeUid('vclip')
    if (vTarget.media_type === 'image') {
      const totalDur = clipEffectiveDurationMs(vTarget)
      const rightDur = totalDur - offsetTimelineMs
      const leftClip: TimelineVideoClip = {
        ...vTarget,
        trim_in_ms: 0,
        trim_out_ms: offsetTimelineMs,
        fade_out_ms: 0,
      }
      const rightClip: TimelineVideoClip = {
        ...vTarget,
        id: rightId,
        start_ms: vTarget.start_ms + offsetTimelineMs,
        trim_in_ms: 0,
        trim_out_ms: rightDur,
        fade_in_ms: 0,
        transition_type: 'none',
      }
      const idx = state.clips.findIndex((c) => c.id === vTarget.id)
      const nextClips = [...state.clips]
      nextClips.splice(idx, 1, leftClip, rightClip)
      return { next: { ...state, clips: nextClips }, rightClipId: rightId }
    }
    const splitSourceMs = vTarget.trim_in_ms + Math.round(offsetTimelineMs * spd)
    const leftClip: TimelineVideoClip = {
      ...vTarget,
      trim_out_ms: splitSourceMs,
      fade_out_ms: 0,
    }
    const rightClip: TimelineVideoClip = {
      ...vTarget,
      id: rightId,
      start_ms: vTarget.start_ms + offsetTimelineMs,
      trim_in_ms: splitSourceMs,
      fade_in_ms: 0,
      transition_type: 'none',
    }
    const idx = state.clips.findIndex((c) => c.id === vTarget.id)
    const nextClips = [...state.clips]
    nextClips.splice(idx, 1, leftClip, rightClip)
    return { next: { ...state, clips: nextClips }, rightClipId: rightId }
  }

  // Also support splitting selected audio clip at playhead
  const aTarget = preferredClipId
    ? state.audio_clips.find(
        (c) =>
          c.id === preferredClipId &&
          playheadMs >= c.start_ms + MIN_CLIP_DURATION_MS &&
          playheadMs <= clipEndMs(c) - MIN_CLIP_DURATION_MS,
      )
    : undefined
  if (aTarget) {
    const track = state.audio_tracks.find((t) => t.id === aTarget.track_id)
    if (track?.locked) return { next: state, rightClipId: null }
    const offsetTimelineMs = Math.round(playheadMs - aTarget.start_ms)
    const spd = Math.max(0.5, Math.min(2, aTarget.speed || 1))
    const splitSourceMs = aTarget.trim_in_ms + Math.round(offsetTimelineMs * spd)
    const rightId = makeUid('aclip')
    const leftClip: TimelineAudioClip = { ...aTarget, trim_out_ms: splitSourceMs, fade_out_ms: 0 }
    const rightClip: TimelineAudioClip = {
      ...aTarget,
      id: rightId,
      start_ms: aTarget.start_ms + offsetTimelineMs,
      trim_in_ms: splitSourceMs,
      fade_in_ms: 0,
    }
    const idx = state.audio_clips.findIndex((c) => c.id === aTarget.id)
    const nextAud = [...state.audio_clips]
    nextAud.splice(idx, 1, leftClip, rightClip)
    return { next: { ...state, audio_clips: nextAud }, rightClipId: rightId }
  }

  return { next: state, rightClipId: null }
}

/**
 * Trim Away Left or Right of Playhead ("切除左半段 / 切除右半段")
 */
export function trimClipDiscardSideAtPlayhead(
  state: TimelineProjectState,
  playheadMs: number,
  discardSide: 'left' | 'right',
  clipId?: string | null,
): TimelineProjectState {
  const splitRes = splitTimelineClipAtPlayhead(state, playheadMs, clipId)
  if (!splitRes.rightClipId) return state
  if (discardSide === 'right') {
    return {
      ...splitRes.next,
      clips: splitRes.next.clips.filter((c) => c.id !== splitRes.rightClipId),
      audio_clips: splitRes.next.audio_clips.filter((c) => c.id !== splitRes.rightClipId),
    }
  }
  // Discard left half: remove the left sibling that ends right at `playheadMs`
  const rightV = splitRes.next.clips.find((c) => c.id === splitRes.rightClipId)
  if (rightV) {
    const leftSibling = splitRes.next.clips.find(
      (c) =>
        c.id !== rightV.id &&
        c.track_id === rightV.track_id &&
        Math.abs(clipEndMs(c) - rightV.start_ms) <= 5,
    )
    if (leftSibling) {
      return {
        ...splitRes.next,
        clips: splitRes.next.clips.filter((c) => c.id !== leftSibling.id),
      }
    }
  }
  const rightA = splitRes.next.audio_clips.find((c) => c.id === splitRes.rightClipId)
  if (rightA) {
    const leftSibling = splitRes.next.audio_clips.find(
      (c) =>
        c.id !== rightA.id &&
        c.track_id === rightA.track_id &&
        Math.abs(clipEndMs(c) - rightA.start_ms) <= 5,
    )
    if (leftSibling) {
      return {
        ...splitRes.next,
        audio_clips: splitRes.next.audio_clips.filter((c) => c.id !== leftSibling.id),
      }
    }
  }
  return splitRes.next
}

/**
 * Sets or extends a timeline clip's effective duration to `targetDurationMs` (used by right-click
 * context menu actions like "设为 3s / 5s / 8s" and "延长 +1s / +2s / +5s").
 * - For `image` clips: adjusts `trim_out_ms` (and expands `natural_duration_ms` up to `MAX_IMAGE_DURATION_MS`).
 * - For `video` / `audio` clips: adjusts `trim_out_ms` / `trim_in_ms` within `natural_duration_ms` first;
 *   if `targetDurationMs` exceeds full natural duration at current speed, smoothly lowers `speed` (down to `0.5x`)
 *   so AI clips can be extended up to 2x their natural length.
 */
export function setTimelineClipDurationMs(
  state: TimelineProjectState,
  clipId: string,
  targetDurationMs: number,
): TimelineProjectState {
  const desiredMs = Math.max(MIN_CLIP_DURATION_MS, Math.round(targetDurationMs))

  const vClip = state.clips.find((c) => c.id === clipId)
  if (vClip) {
    const track = state.video_tracks.find((t) => t.id === vClip.track_id)
    if (track?.locked) return state
    if (vClip.media_type === 'image') {
      const nextDur = Math.min(MAX_IMAGE_DURATION_MS, desiredMs)
      return {
        ...state,
        clips: state.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                speed: 1,
                trim_in_ms: 0,
                trim_out_ms: nextDur,
                natural_duration_ms: Math.max(c.natural_duration_ms, nextDur),
              }
            : c,
        ),
      }
    }

    const natDur = Math.max(MIN_CLIP_DURATION_MS, vClip.natural_duration_ms)
    const currSpd = Math.max(0.5, Math.min(2, vClip.speed || 1))
    const neededSpan = Math.max(MIN_CLIP_DURATION_MS, Math.round(desiredMs * currSpd))
    if (vClip.trim_in_ms + neededSpan <= natDur) {
      return {
        ...state,
        clips: state.clips.map((c) =>
          c.id === clipId ? { ...c, trim_out_ms: vClip.trim_in_ms + neededSpan } : c,
        ),
      }
    }
    if (neededSpan <= natDur) {
      return {
        ...state,
        clips: state.clips.map((c) =>
          c.id === clipId
            ? { ...c, trim_in_ms: Math.max(0, natDur - neededSpan), trim_out_ms: natDur }
            : c,
        ),
      }
    }
    const nextSpd = Math.max(0.5, Math.min(2, Number((natDur / desiredMs).toFixed(4))))
    return {
      ...state,
      clips: state.clips.map((c) =>
        c.id === clipId
          ? { ...c, trim_in_ms: 0, trim_out_ms: natDur, speed: nextSpd }
          : c,
      ),
    }
  }

  const aClip = state.audio_clips.find((c) => c.id === clipId)
  if (aClip) {
    const track = state.audio_tracks.find((t) => t.id === aClip.track_id)
    if (track?.locked) return state
    const natDur = Math.max(MIN_CLIP_DURATION_MS, aClip.natural_duration_ms)
    const currSpd = Math.max(0.5, Math.min(2, aClip.speed || 1))
    const neededSpan = Math.max(MIN_CLIP_DURATION_MS, Math.round(desiredMs * currSpd))
    if (aClip.trim_in_ms + neededSpan <= natDur) {
      return {
        ...state,
        audio_clips: state.audio_clips.map((c) =>
          c.id === clipId ? { ...c, trim_out_ms: aClip.trim_in_ms + neededSpan } : c,
        ),
      }
    }
    if (neededSpan <= natDur) {
      return {
        ...state,
        audio_clips: state.audio_clips.map((c) =>
          c.id === clipId
            ? { ...c, trim_in_ms: Math.max(0, natDur - neededSpan), trim_out_ms: natDur }
            : c,
        ),
      }
    }
    const nextSpd = Math.max(0.5, Math.min(2, Number((natDur / desiredMs).toFixed(4))))
    return {
      ...state,
      audio_clips: state.audio_clips.map((c) =>
        c.id === clipId
          ? { ...c, trim_in_ms: 0, trim_out_ms: natDur, speed: nextSpd }
          : c,
      ),
    }
  }

  return state
}

export function restoreTimelineClipNaturalDuration(
  state: TimelineProjectState,
  clipId: string,
): TimelineProjectState {
  const vClip = state.clips.find((c) => c.id === clipId)
  if (vClip) {
    const track = state.video_tracks.find((t) => t.id === vClip.track_id)
    if (track?.locked) return state
    const defaultDur = vClip.media_type === 'image' ? 4000 : Math.max(MIN_CLIP_DURATION_MS, vClip.natural_duration_ms)
    return {
      ...state,
      clips: state.clips.map((c) =>
        c.id === clipId ? { ...c, trim_in_ms: 0, trim_out_ms: defaultDur, speed: 1 } : c,
      ),
    }
  }
  const aClip = state.audio_clips.find((c) => c.id === clipId)
  if (aClip) {
    const track = state.audio_tracks.find((t) => t.id === aClip.track_id)
    if (track?.locked) return state
    const defaultDur = Math.max(MIN_CLIP_DURATION_MS, aClip.natural_duration_ms)
    return {
      ...state,
      audio_clips: state.audio_clips.map((c) =>
        c.id === clipId ? { ...c, trim_in_ms: 0, trim_out_ms: defaultDur, speed: 1 } : c,
      ),
    }
  }
  return state
}

export function duplicateTimelineClipAfter(
  state: TimelineProjectState,
  clipId: string,
): { next: TimelineProjectState; duplicatedClipId: string | null } {
  const vClip = state.clips.find((c) => c.id === clipId)
  if (vClip) {
    const track = state.video_tracks.find((t) => t.id === vClip.track_id)
    if (track?.locked) return { next: state, duplicatedClipId: null }
    const siblings = state.clips.filter((c) => c.track_id === vClip.track_id)
    const dur = clipEffectiveDurationMs(vClip)
    const nextStart = resolveNonOverlappingStartMs(siblings, clipEndMs(vClip), dur)
    const copyId = makeUid('vclip')
    const cloned: TimelineVideoClip = {
      ...vClip,
      id: copyId,
      start_ms: nextStart,
    }
    return {
      next: { ...state, clips: [...state.clips, cloned] },
      duplicatedClipId: copyId,
    }
  }

  const aClip = state.audio_clips.find((c) => c.id === clipId)
  if (aClip) {
    const track = state.audio_tracks.find((t) => t.id === aClip.track_id)
    if (track?.locked) return { next: state, duplicatedClipId: null }
    const siblings = state.audio_clips.filter((c) => c.track_id === aClip.track_id)
    const dur = clipEffectiveDurationMs(aClip)
    const nextStart = resolveNonOverlappingStartMs(siblings, clipEndMs(aClip), dur)
    const copyId = makeUid('aclip')
    const cloned: TimelineAudioClip = {
      ...aClip,
      id: copyId,
      start_ms: nextStart,
    }
    return {
      next: { ...state, audio_clips: [...state.audio_clips, cloned] },
      duplicatedClipId: copyId,
    }
  }

  return { next: state, duplicatedClipId: null }
}

/**
 * Returns active visible video/image clips at `playheadMs`, ordered bottom-to-top (`V1` -> `V5`) for compositing.
 */
export function getActiveVisibleVideoClipsAtTime(
  state: TimelineProjectState,
  playheadMs: number,
): TimelineVideoClip[] {
  const trackOrder = new Map<string, number>()
  state.video_tracks.forEach((t, idx) => {
    if (!t.hidden) trackOrder.set(t.id, idx)
  })
  const totalDur = computeTimelineTotalDurationMs(state)
  const clampedTime =
    totalDur > 0 && playheadMs >= totalDur ? Math.max(0, totalDur - 1) : Math.max(0, playheadMs)

  return state.clips
    .filter((c) => {
      if (!trackOrder.has(c.track_id)) return false
      const end = clipEndMs(c)
      return clampedTime >= c.start_ms && clampedTime < end
    })
    .sort(
      (a, b) =>
        (trackOrder.get(a.track_id) ?? 0) - (trackOrder.get(b.track_id) ?? 0) ||
        a.start_ms - b.start_ms,
    )
}

/**
 * Draws a single composited frame of all active video & image tracks (`V1`..`V5`) at `playheadMs`
 * onto a 2D `<canvas>` context, including scale, offset, fit_mode, brightness/contrast/saturation,
 * fade-in/out, and 7 built-in transitions!
 */
export function renderTimelineFrameToCanvas(options: {
  ctx: CanvasRenderingContext2D
  width: number
  height: number
  state: TimelineProjectState
  playheadMs: number
  resolveDrawableSource: (
    clip: TimelineVideoClip,
  ) =>
    | {
        element: CanvasImageSource
        naturalWidth: number
        naturalHeight: number
      }
    | null
    | undefined
}): void {
  const { ctx, width, height, state, playheadMs, resolveDrawableSource } = options
  ctx.save()
  ctx.fillStyle = '#090b10'
  ctx.fillRect(0, 0, width, height)

  const activeClips = getActiveVisibleVideoClipsAtTime(state, playheadMs)
  for (const clip of activeClips) {
    const drawable = resolveDrawableSource(clip)
    if (!drawable || drawable.naturalWidth <= 0 || drawable.naturalHeight <= 0) continue

    const durMs = clipEffectiveDurationMs(clip)
    const elapsedMs = Math.max(0, Math.min(durMs, playheadMs - clip.start_ms))
    const remainMs = Math.max(0, durMs - elapsedMs)

    let alpha = Math.max(0, Math.min(1, clip.opacity ?? 1))
    if (clip.fade_in_ms > 0 && elapsedMs < clip.fade_in_ms) {
      alpha *= Math.max(0, elapsedMs / clip.fade_in_ms)
    }
    if (clip.fade_out_ms > 0 && remainMs < clip.fade_out_ms) {
      alpha *= Math.max(0, remainMs / clip.fade_out_ms)
    }

    const transDur = Math.max(150, Math.min(durMs * 0.85, clip.transition_duration_ms || 500))
    const inTrans = clip.transition_type !== 'none' && elapsedMs < transDur
    const transProgress = inTrans ? Math.max(0, Math.min(1, elapsedMs / transDur)) : 1
    // Smooth cubic ease-out for silky visual transitions
    const eased = 1 - Math.pow(1 - transProgress, 3)

    let extraScale = 1
    let extraOffsetX = 0
    let wipeClipWidth: number | null = null
    let overlayTint: { color: string; alpha: number } | null = null

    if (inTrans) {
      switch (clip.transition_type) {
        case 'dissolve':
          alpha *= eased
          break
        case 'fade_black':
          overlayTint = { color: '#000000', alpha: 1 - eased }
          break
        case 'flash_white':
          overlayTint = { color: '#ffffff', alpha: (1 - eased) * 0.92 }
          break
        case 'wipe_left':
          wipeClipWidth = Math.max(1, width * eased)
          break
        case 'slide_left':
          extraOffsetX = (1 - eased) * width
          break
        case 'zoom':
          alpha *= Math.min(1, eased * 1.25)
          extraScale = 1.22 - 0.22 * eased
          break
      }
    }

    ctx.save()
    if (wipeClipWidth !== null) {
      ctx.beginPath()
      ctx.rect(0, 0, wipeClipWidth, height)
      ctx.clip()
    }

    ctx.globalAlpha = Math.max(0, Math.min(1, alpha))

    const brightPct = Math.round((1 + (clip.brightness || 0)) * 100)
    const contrastPct = Math.round((clip.contrast ?? 1) * 100)
    const satPct = Math.round((clip.saturation ?? 1) * 100)
    if (brightPct !== 100 || contrastPct !== 100 || satPct !== 100) {
      ctx.filter = `brightness(${brightPct}%) contrast(${contrastPct}%) saturate(${satPct}%)`
    } else {
      ctx.filter = 'none'
    }

    const userScale = Math.max(0.2, Math.min(3, (clip.scale || 1) * extraScale))
    const boxW = width * userScale
    const boxH = height * userScale
    const fitRatio =
      clip.fit_mode === 'cover'
        ? Math.max(boxW / drawable.naturalWidth, boxH / drawable.naturalHeight)
        : Math.min(boxW / drawable.naturalWidth, boxH / drawable.naturalHeight)
    const drawW = drawable.naturalWidth * fitRatio
    const drawH = drawable.naturalHeight * fitRatio
    const offsetX = ((clip.pos_x || 0) / 100) * (width * 0.5) + extraOffsetX
    const offsetY = ((clip.pos_y || 0) / 100) * (height * 0.5)
    const dx = (width - drawW) / 2 + offsetX
    const dy = (height - drawH) / 2 + offsetY

    if (clip.fit_mode === 'cover' && userScale < 1) {
      ctx.beginPath()
      ctx.rect((width - boxW) / 2 + offsetX, (height - boxH) / 2 + offsetY, boxW, boxH)
      ctx.clip()
    }

    ctx.drawImage(drawable.element, dx, dy, drawW, drawH)

    if (overlayTint && overlayTint.alpha > 0.01) {
      ctx.filter = 'none'
      ctx.globalAlpha = overlayTint.alpha
      ctx.fillStyle = overlayTint.color
      ctx.fillRect(0, 0, width, height)
    }

    ctx.restore()
  }

  ctx.restore()
}

export function buildClipExportWirePayload(title: string, state: TimelineProjectState) {
  const dims = SEQUENCE_ASPECT_DIMENSIONS[state.aspect_ratio] ?? SEQUENCE_ASPECT_DIMENSIONS['16:9']
  const vTrackOrder = new Map<string, number>()
  const vTrackMap = new Map<string, TimelineTrack>()
  state.video_tracks.forEach((t, idx) => {
    vTrackOrder.set(t.id, idx)
    vTrackMap.set(t.id, t)
  })

  const aTrackOrder = new Map<string, number>()
  const aTrackMap = new Map<string, TimelineTrack>()
  const anyAudioSolo = state.audio_tracks.some((t) => t.solo)
  state.audio_tracks.forEach((t, idx) => {
    aTrackOrder.set(t.id, idx)
    aTrackMap.set(t.id, t)
  })

  const video_clips = state.clips
    .filter((c) => {
      const tr = vTrackMap.get(c.track_id)
      return tr && !tr.hidden
    })
    .map((c) => {
      const tr = vTrackMap.get(c.track_id)
      return {
        id: c.id,
        asset_id: c.asset_id,
        media_type: c.media_type,
        track_order: vTrackOrder.get(c.track_id) ?? 0,
        start_ms: c.start_ms,
        duration_ms: clipEffectiveDurationMs(c),
        trim_in_ms: c.trim_in_ms,
        trim_out_ms: c.trim_out_ms,
        speed: c.speed,
        volume: c.volume,
        muted: Boolean(c.muted || tr?.muted || anyAudioSolo),
        opacity: c.opacity,
        scale: c.scale,
        pos_x: c.pos_x,
        pos_y: c.pos_y,
        fit_mode: c.fit_mode,
        brightness: c.brightness,
        contrast: c.contrast,
        saturation: c.saturation,
        fade_in_ms: c.fade_in_ms,
        fade_out_ms: c.fade_out_ms,
        transition_type: c.transition_type,
        transition_duration_ms: c.transition_duration_ms,
      }
    })

  const audio_clips = state.audio_clips.map((a) => {
    const tr = aTrackMap.get(a.track_id)
    const soloMuted = anyAudioSolo && !tr?.solo
    return {
      id: a.id,
      asset_id: a.asset_id,
      track_order: aTrackOrder.get(a.track_id) ?? 0,
      start_ms: a.start_ms,
      duration_ms: clipEffectiveDurationMs(a),
      trim_in_ms: a.trim_in_ms,
      trim_out_ms: a.trim_out_ms,
      speed: a.speed,
      volume: a.volume,
      muted: Boolean(a.muted || tr?.muted || soloMuted),
      fade_in_ms: a.fade_in_ms,
      fade_out_ms: a.fade_out_ms,
    }
  })

  return {
    title,
    width: dims.width,
    height: dims.height,
    fps: state.fps || 24,
    duration_ms: computeTimelineTotalDurationMs(state),
    video_clips,
    audio_clips,
  }
}
