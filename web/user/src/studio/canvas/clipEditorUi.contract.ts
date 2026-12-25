import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const storyboard = read('./CanvasStoryboardModal.tsx')
const clipModal = read('./CanvasClipEditorModal.tsx')
const clipEngine = read('./clipEditorEngine.ts')
const infiniteCanvas = read('../StudioInfiniteCanvas.tsx')
const assetVault = read('../StudioAssetVault.tsx')
const assetPicker = read('../StudioAssetPickerModal.tsx')
const artworkInspector = read('../StudioArtworkInspector.tsx')
const lightboxModal = read('../StudioLightboxModal.tsx')

// 1. Storyboard Video Audio Toggle (`有声 / 静音`) exposed & wired end-to-end
assert.ok(
  storyboard.includes('data-storyboard-video-audio-toggle') &&
    storyboard.includes('shot_video_audio_mode') &&
    storyboard.includes('selectedVidModelSupportsAudio'),
  'Storyboard modal must expose video audio toggle linked to model audio capability',
)
assert.ok(
  infiniteCanvas.includes('requestedAudioMode') &&
    infiniteCanvas.includes('audio_mode: requestedAudioMode'),
  'InfiniteCanvas storyboard video generator must pass user-selected audio_mode instead of hardcoding silent',
)

// 2. Group-Aware Canvas Tidy ("一键整理") wired on global toolbar
assert.ok(
  infiniteCanvas.includes('data-canvas-tidy-all') &&
    infiniteCanvas.includes('arrangeEntireCanvasGroupAware') &&
    infiniteCanvas.includes('arrangeCanvasDocumentGroupAware'),
  'Global canvas tidy button must invoke group-aware layout arrangement',
)

// 3. Clip Editor strict overflow isolation (zero overlap between left media list and bottom timeline)
assert.ok(
  clipModal.includes('h-screen w-screen flex-col overflow-hidden') &&
    clipModal.includes('data-clip-upper-workspace') &&
    clipModal.includes('min-h-0 flex-1 overflow-hidden') &&
    clipModal.includes('data-clip-media-scroll-list') &&
    clipModal.includes('overflow-y-auto overscroll-contain') &&
    clipModal.includes('data-clip-timeline-dock'),
  'Clip Editor must enforce strict flex/grid min-h-0 overflow isolation so left media list never overlaps bottom timeline',
)

// 4. Media Library Type Classification (全部/视频/图片/音频), Search & Drag-to-Timeline
assert.ok(
  clipModal.includes('data-clip-media-search') &&
    clipModal.includes('data-clip-media-filter') &&
    clipModal.includes('draggable') &&
    clipModal.includes('application/x-mikiko-clip-media'),
  'Media library must provide name search, type filter tabs, and HTML5 drag-to-timeline',
)

// 5. Real-time HTML5 `<canvas>` Preview Compositor for Images, Videos, Overlays & Transitions
assert.ok(
  clipModal.includes('data-clip-preview-canvas') &&
    clipModal.includes('renderTimelineFrameToCanvas') &&
    clipEngine.includes('getActiveVisibleVideoClipsAtTime'),
  'Center monitor must composite images, videos, overlays, and transitions onto HTML5 preview canvas',
)

// 6. Multi-Track Timeline (5 Video + 5 Audio), Trim Handles, Floating Timecode HUD, Split & Transitions, Right Inspector
assert.ok(
  clipEngine.includes('MAX_VIDEO_TRACKS = 5') &&
    clipEngine.includes('MAX_AUDIO_TRACKS = 5') &&
    clipModal.includes('data-clip-add-video-track') &&
    clipModal.includes('data-clip-add-audio-track') &&
    clipModal.includes('data-clip-trim-left') &&
    clipModal.includes('data-clip-trim-right') &&
    clipModal.includes('data-clip-live-time-hud') &&
    clipModal.includes('data-clip-split-btn') &&
    clipModal.includes('data-clip-trim-discard-left') &&
    clipModal.includes('data-clip-trim-discard-right') &&
    clipModal.includes('data-clip-transition-option') &&
    clipModal.includes('data-clip-property-inspector'),
  'Timeline must support 5V+5A tracks, left/right stretch handles, floating time HUD, razor split, discard left/right, transitions, and right property inspector',
)

// 7. Auto-Detected FFmpeg + Zero-Server-Load Browser Hybrid Export (Download + Save to Canvas)
assert.ok(
  clipModal.includes('getCanvasClipExportCapabilities') &&
    clipModal.includes('exportCanvasClipTimeline') &&
    clipModal.includes('runBrowserZeroServerExport') &&
    clipModal.includes('data-clip-export-to-canvas') &&
    clipModal.includes('data-clip-export-download'),
  'Clip Editor must auto-detect FFmpeg MP4 synthesis with browser zero-server-load fallback and support both download and export-to-canvas',
)

// 8. Section 26 Regression Guards:
// 8a. Safe Video First-Frame & Audio Waveform Thumbnails (never passing .mp4/.mp3 into raw `<img>`)
assert.ok(
  clipModal.includes('ClipMediaThumbnail') &&
    clipModal.includes('data-clip-video-thumb') &&
    clipModal.includes('data-clip-audio-thumb') &&
    clipModal.includes('data-clip-library-audio-play') &&
    infiniteCanvas.includes('const thumbUrl = isVid'),
  'Clip Editor & Infinite Canvas must use safe media-aware thumbnails (first-frame <video> for poster-less video, waveform card + audition button for audio)',
)

// 8b. Playhead Cursor Free Backward/Forward Seeking (NO `Math.max(totalDurationMs, targetMs)` lock!)
assert.equal(
  clipModal.includes('Math.max(totalDurationMs, targetMs)'),
  false,
  'Playhead scrub calculation must never lock minimum position to totalDurationMs',
)
assert.ok(
  clipModal.includes('data-clip-playhead-handle'),
  'Global playhead cursor must expose an interactive drag handle to scrub before/across added video clips',
)

// 8c. Backspace / Delete Penetration Isolation (Modal capture-phase isolation + InfiniteCanvas active overlay guard)
assert.ok(
  clipModal.includes("window.addEventListener('keydown', onKeyDown, true)") &&
    clipModal.includes('e.stopImmediatePropagation()') &&
    infiniteCanvas.includes('hasActiveModalOverlay()'),
  'Backspace/Delete inside Clip Editor or overlays must never penetrate to delete the underlying canvas node',
)

// 8d. Timeline Clip Right-Click Context Menu (Delete, Set/Extend Duration, Split, Duplicate, Mute, Transitions)
assert.ok(
  clipModal.includes('data-clip-context-menu') &&
    clipModal.includes('data-clip-ctx-set-duration') &&
    clipModal.includes('data-clip-ctx-extend') &&
    clipModal.includes('data-clip-ctx-delete') &&
    clipModal.includes('data-clip-ctx-duplicate') &&
    clipModal.includes('data-clip-ctx-split'),
  'Timeline clips must provide a right-click context menu with delete, duration extend/preset, split, and duplicate actions',
)

// 8e. Asset Vault, Asset Picker, Artwork Inspector & Lightbox Audio Preview + Inline Playback
assert.ok(
  assetVault.includes('data-vault-audio-play') &&
    assetPicker.includes('data-studio-audio-thumb') &&
    artworkInspector.includes('data-inspector-audio-player') &&
    lightboxModal.includes('data-lightbox-audio-player'),
  'Asset Vault, Picker, Inspector, and Lightbox must render dedicated audio waveform cards and interactive audio players instead of broken <img> frames',
)

console.log('clip editor UI, storyboard audio, and group-aware tidy contract passed')
