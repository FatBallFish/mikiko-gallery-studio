import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const workbench = read('./StudioCreationWorkbench.tsx')
const prompt = read('./StudioPromptComposer.tsx')
const picker = read('./StudioModelPicker.tsx')
const actions = read('./ExpandableIconActionGroup.tsx')
const stage = read('./LiquidAuroraStage.tsx')
const inspector = read('./StudioArtworkInspector.tsx')
const lightbox = read('./StudioLightboxModal.tsx')
const vault = read('./StudioAssetVault.tsx')
const hub = read('./StudioCanvasHub.tsx')
const canvas = read('./StudioInfiniteCanvas.tsx')
const checklist = read('./canvas/CanvasCreationChecklist.tsx')
const toolbars = read('./canvas/CanvasFloatingToolbars.tsx')
const borderlessTextarea = read('./StudioBorderlessTextarea.tsx')
const storyboard = read('./canvas/CanvasStoryboardModal.tsx')
const audioNode = read('./canvas/CanvasAudioNode.tsx')
const clipEditor = read('./canvas/CanvasClipEditorModal.tsx')

// 1. Strict left console / right output stage isolation (no portaled double-controls bug)
assert.ok(workbench.includes('data-studio-left-console') && workbench.includes('data-studio-right-stage'))
assert.ok(!workbench.includes('createPortal('), 'CreationWorkbench must not portal controls into the output stage')
for (const bannedCopy of ['图像光学合成', '导演视频运镜', '立即开始光学创作', '立即渲染导演视频']) {
  assert.ok(!workbench.includes(bannedCopy), `CreationWorkbench must not contain placeholder demo copy: ${bannedCopy}`)
}

// 2. Centered, 100% full-width StudioPromptComposer fullscreen modal (no 50/50 split)
assert.ok(prompt.includes('grid place-items-center'), 'Fullscreen prompt modal must be dead-center in viewport')
assert.ok(prompt.includes('max-w-3xl'), 'Fullscreen prompt modal must provide a spacious full-width writing canvas')
assert.ok(!prompt.includes('240px]'), 'Fullscreen prompt modal must not split 50/50 with a side reference column')

// 3. Fixed 56px row height on StudioModelPicker (zero hover height shift)
assert.ok(picker.includes('h-[56px] min-h-[56px] max-h-[56px]'), 'Model rows must keep a fixed 56px height on hover')

// 4. Constant-sum ExpandableIconActionGroup invariant (zero gap + uniform 36 -> 98 stretch)
assert.ok(actions.includes('gap-0') && actions.includes('isExpanded ? 98 : 36'))

// 5. Iridescent Liquid Chroma & Ripple Shader + Gaussian Blur-to-Sharp Scale-Pop Reveal
assert.ok(stage.includes('IridescentRippleCanvas') && stage.includes('blur(32px)') && stage.includes('1.09, 0.984, 1.0'))

// 6. Single-layer Unified Artwork Inspector + Optical Lightbox (zero nested double-drawers)
assert.ok(inspector.includes('data-studio-artwork-inspector') && inspector.includes('StudioLightboxModal'))
assert.ok(!inspector.includes('ImageDetailModal') && !workbench.includes('HistoryTaskGalleryModal'))
assert.ok(lightbox.includes('data-studio-lightbox'))

// 6b. Lightbox optical zoom stage must stay isolated from Framer Motion entrance `scale: 1`
assert.ok(
  lightbox.includes('data-lightbox-zoom-stage') &&
    lightbox.includes("addEventListener('wheel', onNativeWheel, { passive: false })") &&
    !lightbox.includes('dragRef.current ? \'none\''),
  'StudioLightboxModal must isolate CSS transform zoom/pan on an inner plain element separate from Framer Motion animate scale',
)

// 6c. Asset Vault, Video History, and Canvas must download true original masters via same-origin content endpoint
assert.ok(
  vault.includes("userApi.mediaAssetContentUrl(asset.id, 'download', token)") &&
    !vault.includes('downloadUrl: previewUrl'),
  'StudioAssetVault must download original masters via same-origin mediaAssetContentUrl instead of previewUrl',
)
assert.ok(
  workbench.includes("userApi.mediaAssetContentUrl(assetId, 'download', token)") &&
    !workbench.includes('downloadUrl: previewUrl'),
  'StudioCreationWorkbench video history must download original masters via same-origin mediaAssetContentUrl',
)
assert.ok(
  canvas.includes("userApi.mediaAssetContentUrl(node.asset_id, 'download', token)") &&
    !canvas.includes("a.target = '_blank'"),
  'StudioInfiniteCanvas must download original masters via same-origin mediaAssetContentUrl without opening cross-origin tabs',
)

// 6d. Creation Workbench & Canvas Checklist must derive reference upload gating from describeImageModelReferenceCapability
assert.ok(
  workbench.includes('describeImageModelReferenceCapability(selectedImgModel)') &&
    workbench.includes('allowReferenceControls={imgSupportsRefs}') &&
    prompt.includes('allowReferenceControls = true') &&
    checklist.includes('const canAttachReference = isVideo || currentImgRefCap.supportsReference'),
  'Workbench, PromptComposer, and CanvasCreationChecklist must consistently hide reference upload controls for text-only models',
)

// 7. Clean-slate Asset Vault & LibTV-Grade 120fps Frameless Infinite Creative Canvas
assert.ok(vault.includes('data-studio-asset-vault') && vault.includes('ExpandableIconActionGroup'))
assert.ok(hub.includes('CanvasRealThumbnailPreview'), 'Canvas Hub must render real dynamic spatial/artwork thumbnails')
assert.ok(
  canvas.includes('data-studio-infinite-canvas') &&
    canvas.includes('data-frameless-canvas-engine="120fps"') &&
    canvas.includes('data-frameless-node-header') &&
    canvas.includes('studio-canvas-dot-pattern') &&
    canvas.includes('IridescentRippleCanvas') &&
    canvas.includes('studioEdgePulse') &&
    !canvas.includes('resize_node'),
  'Infinite Canvas must use 120fps SVG pattern + frameless aspect-normalized nodes without leaf resize handles',
)
assert.ok(
  checklist.includes('data-canvas-creation-checklist') &&
    checklist.includes('data-director-preset-modal') &&
    checklist.includes('director_style_id') &&
    checklist.includes('StudioBorderlessTextarea') &&
    prompt.includes('StudioBorderlessTextarea') &&
    borderlessTextarea.includes('studio-borderless-textarea') &&
    canvas.includes('data-wire-connectable-target') &&
    canvas.includes('canConnectCanvasNodes') &&
    canvas.includes('estimateVideo') &&
    storyboard.includes('data-canvas-storyboard-modal') &&
    audioNode.includes('data-canvas-audio-player') &&
    clipEditor.includes('data-canvas-clip-editor-modal') &&
    toolbars.includes('data-completed-node-toolbar') &&
    toolbars.includes('data-group-floating-toolbar'),
)

console.log('clean-slate studio V2 + LibTV frameless 120fps canvas contract passed')
