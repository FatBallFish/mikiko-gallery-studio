import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  AtSign,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  Film,
  FolderOpen,
  GripVertical,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  MapPin,
  Maximize2,
  Package,
  Play,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react'
import type {
  Capability,
  ScriptPromptTemplate,
  ShotAssetBinding,
  StoryboardAsset,
  StoryboardAssetCategory,
  StoryboardShot,
  VideoCapability,
} from '../../../../shared/api-types'
import { pointsText } from '../../../../shared/pointsDisplay'
import { userApi } from '../../../../shared/user-api'
import { cn } from '../../../../shared/classnames'
import { OverlayPortal } from '../../ui/overlayPortal'
import type { StudioLightboxSlide } from '../StudioLightboxModal'
import {
  describeImageModelReferenceCapability,
  describeVideoModelReferenceCapability,
  resolveShotLiveAssetBindings,
  selectShotReferenceBindingsForLimit,
} from './storyboardAssets'

export const STANDARD_SHOT_SIZES = [
  '大远景',
  '远景',
  '全景',
  '中远景',
  '中景',
  '中近景',
  '近景',
  '半身景',
  '头肩景',
  '全身景',
  '特写',
  '大特写',
]

const CAMERA_MOVEMENT_PRESETS = [
  '推镜',
  '拉镜',
  '摇镜',
  '移镜',
  '跟镜',
  '环绕推进',
  '俯拍',
  '仰拍',
  '固定镜头',
]

const DEFAULT_SCRIPT_TEMPLATES: ScriptPromptTemplate[] = [
  {
    id: 'cinema-narrative',
    name: '电影级叙事短片',
    badge: '电影叙事',
    description: '景别节奏递进、戏剧性光比与沉浸声画调度',
    directive: '',
  },
  {
    id: 'anime-drama',
    name: '国风/日系精品漫剧',
    badge: '精品漫剧',
    description: '高张力角色亮相、情绪特写、台词对白与动态运镜',
    directive: '',
  },
  {
    id: 'scifi-suspense',
    name: '科幻悬疑大片',
    badge: '科幻工业',
    description: '宏大奇观场景建立、冷暖体积光与精密道具特写',
    directive: '',
  },
  {
    id: 'luxury-commercial',
    name: '品牌视觉广告 TVC',
    badge: '商业视觉',
    description: '微距材质特写、丝滑环绕运镜与克制留白构图',
    directive: '',
  },
]

/**
 * Persisted data inside `script_v2` `node.payload` (ZERO "url" property names!).
 */
export type ScriptNodePayloadData = {
  title: string
  story_text: string
  template_id: string
  target_shot_count: number
  step: 1 | 2
  shots: StoryboardShot[]
  assets: StoryboardAsset[]
  synthesized_bindings: Record<string, ShotAssetBinding[]>
  asset_model_code?: string
  asset_aspect_ratio?: string
  shot_image_model_code?: string
  shot_video_model_code?: string
  shot_video_resolution?: string
  shot_video_audio_mode?: 'generated' | 'silent'
  video_chain_mode?: 'from_keyframe' | 'direct_text'
}

export function normalizeScriptPayload(
  raw: Record<string, unknown> | undefined,
): ScriptNodePayloadData {
  const r = raw ?? {}
  const shots = Array.isArray(r.shots)
    ? (r.shots as StoryboardShot[]).map((s, idx) => ({
        id: String(s.id || `shot_${idx + 1}`),
        shot_number: idx + 1,
        duration_sec: Number(s.duration_sec || 5),
        visual_description: String(s.visual_description ?? ''),
        shot_size: String(s.shot_size || '中景'),
        lighting_mood: String(s.lighting_mood ?? ''),
        dialogue_voiceover: String(s.dialogue_voiceover ?? ''),
        sound_effects: String(s.sound_effects ?? ''),
        camera_movement: String(s.camera_movement || '推镜'),
        final_prompt: String(s.final_prompt ?? ''),
        video_motion_prompt: String(s.video_motion_prompt ?? ''),
        mentioned_assets: Array.isArray(s.mentioned_assets) ? s.mentioned_assets : undefined,
        keyframe_node_id: s.keyframe_node_id ? String(s.keyframe_node_id) : undefined,
        video_node_id: s.video_node_id ? String(s.video_node_id) : undefined,
      }))
    : []

  const assets = Array.isArray(r.assets)
    ? (r.assets as StoryboardAsset[]).map((a, idx) => ({
        id: String(a.id || `asset_${idx + 1}`),
        name: String(a.name ?? '').replace(/^@/, '').trim(),
        category: (['character', 'scene', 'prop'].includes(String(a.category))
          ? String(a.category)
          : 'character') as StoryboardAssetCategory,
        description: String(a.description ?? ''),
        asset_id: a.asset_id ? String(a.asset_id) : undefined,
        canvas_node_id: a.canvas_node_id ? String(a.canvas_node_id) : undefined,
      }))
    : []

  const stepNum = Number(r.step || 1)
  return {
    title: String(r.title || '分镜剧本工作台'),
    story_text: String(r.story_text ?? ''),
    template_id: String(r.template_id || 'anime-drama'),
    target_shot_count: Math.min(30, Math.max(2, Number(r.target_shot_count || 4))),
    step: stepNum === 2 ? 2 : 1,
    shots,
    assets,
    synthesized_bindings:
      r.synthesized_bindings && typeof r.synthesized_bindings === 'object'
        ? (r.synthesized_bindings as Record<string, ShotAssetBinding[]>)
        : {},
    asset_model_code: r.asset_model_code ? String(r.asset_model_code) : undefined,
    asset_aspect_ratio: r.asset_aspect_ratio ? String(r.asset_aspect_ratio) : '1:1',
    shot_image_model_code: r.shot_image_model_code ? String(r.shot_image_model_code) : undefined,
    shot_video_model_code: r.shot_video_model_code ? String(r.shot_video_model_code) : undefined,
    shot_video_resolution: r.shot_video_resolution ? String(r.shot_video_resolution) : '720p',
    shot_video_audio_mode: r.shot_video_audio_mode === 'silent' ? 'silent' : 'generated',
    video_chain_mode: r.video_chain_mode === 'direct_text' ? 'direct_text' : 'from_keyframe',
  }
}

export function extractAtMentionsFromText(...texts: string[]): string[] {
  const seen = new Set<string>()
  const re = /@([\p{Script=Han}A-Za-z0-9_·-]{1,24})/gu
  for (const t of texts) {
    let m: RegExpExecArray | null
    re.lastIndex = 0
    while ((m = re.exec(t)) !== null) {
      const tag = m[1].trim()
      if (tag) seen.add(tag)
    }
  }
  return Array.from(seen)
}

function renderHighlightedAtTokens(text: string) {
  if (!text) return <span className="text-zinc-500">未填写</span>
  const parts = text.split(/(@[\p{Script=Han}A-Za-z0-9_·-]{1,24})/gu)
  return parts.map((part, idx) =>
    part.startsWith('@') && part.length > 1 ? (
      <span
        key={idx}
        className="mx-0.5 inline-flex items-center rounded bg-white/[0.09] px-1.5 py-0.2 font-medium text-zinc-100 ring-1 ring-white/15"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  )
}

export function exportStoryboardCsv(script: ScriptNodePayloadData) {
  const headers = [
    '镜号',
    '时长(秒)',
    '景别',
    '画面描述',
    '光影氛围',
    '对白旁白',
    '音效',
    '运镜',
    '最终分镜生图提示词',
    '最终视频运动提示词',
  ]
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const rows = script.shots.map((s) =>
    [
      s.shot_number,
      s.duration_sec,
      s.shot_size,
      s.visual_description,
      s.lighting_mood,
      s.dialogue_voiceover,
      s.sound_effects,
      s.camera_movement,
      s.final_prompt,
      s.video_motion_prompt,
    ]
      .map(esc)
      .join(','),
  )
  const csv = `\uFEFF${headers.map(esc).join(',')}\n${rows.join('\n')}`
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const dl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = dl
  a.download = `${script.title || '分镜脚本'}.csv`
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(dl), 4000)
}

export type StoryboardLiveNodeMedia = {
  nodeId: string
  assetId?: string
  thumbUrl?: string
  fullUrl?: string
  posterUrl?: string
  isRunning: boolean
  runId?: string
  phase?: 'queued' | 'running' | 'saving' | 'cancelling'
  badgeLabel?: string
  hintLabel?: string
  canCancel?: boolean
  isCancelling?: boolean
  hasAudioTrack?: boolean
  durationSec?: number
  width?: number
  height?: number
}

/**
 * Compact On-Canvas Card for `script_v2` ("剧本 / 脚本节点")
 * Restrained obsidian-graphite palette, crisp vector icons, live progress indicators.
 */
export function CanvasStoryboardCard({
  script,
  connectedNoteTexts,
  assetThumbsById,
  shotMediaByNodeId = {},
  generatingScript,
  onOpenModal,
  onQuickAiGenerate,
  onRunBatchKeyframes,
  onRunBatchVideos,
}: {
  script: ScriptNodePayloadData
  connectedNoteTexts: string[]
  assetThumbsById: Record<string, string>
  shotMediaByNodeId?: Record<string, StoryboardLiveNodeMedia>
  generatingScript: boolean
  onOpenModal: (initialStep?: 1 | 2) => void
  onQuickAiGenerate: () => void
  onRunBatchKeyframes: () => void
  onRunBatchVideos: () => void
}) {
  const readyAssetCount = script.assets.filter((a) => Boolean(a.asset_id)).length
  const readyKeyframeCount = script.shots.filter(
    (s) => s.keyframe_node_id && Boolean(shotMediaByNodeId[s.keyframe_node_id]?.assetId),
  ).length
  const readyVideoCount = script.shots.filter(
    (s) => s.video_node_id && Boolean(shotMediaByNodeId[s.video_node_id]?.assetId),
  ).length

  return (
    <div
      data-canvas-storyboard-card
      className="flex h-full w-full flex-col justify-between bg-[#15171d] p-4"
    >
      {/* Top Header & Progress Strip */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-xs font-semibold text-zinc-100">
            <Clapperboard size={13} className="text-zinc-300" />
            <span className="max-w-[200px] truncate">{script.title}</span>
          </span>
          {connectedNoteTexts.length > 0 ? (
            <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-300">
              已接入 {connectedNoteTexts.length} 条文本
            </span>
          ) : null}
        </div>

        <div
          className="grid grid-cols-3 gap-1.5 text-[11px]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onOpenModal(1)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 font-medium text-zinc-200 transition hover:bg-white/[0.08]"
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                script.shots.length > 0 ? 'bg-emerald-400' : 'bg-zinc-500',
              )}
            />
            <span>分镜 {script.shots.length}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal(2)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 font-medium text-zinc-200 transition hover:bg-white/[0.08]"
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                script.assets.length > 0 && readyAssetCount === script.assets.length
                  ? 'bg-emerald-400'
                  : 'bg-zinc-500',
              )}
            />
            <span>
              资产 {readyAssetCount}/{script.assets.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onOpenModal(1)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1 font-medium text-zinc-200 transition hover:bg-white/[0.08]"
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                readyVideoCount > 0 || readyKeyframeCount > 0 ? 'bg-emerald-400' : 'bg-zinc-500',
              )}
            />
            <span>
              成片 {readyKeyframeCount}图/{readyVideoCount}片
            </span>
          </button>
        </div>
      </div>

      {/* Center Shot Preview or Quick Start */}
      <div className="my-2.5 flex-1 overflow-hidden rounded-xl border border-white/[0.07] bg-[#101217] p-2.5">
        {script.shots.length === 0 ? (
          <div className="flex h-full flex-col justify-between gap-2">
            <p className="line-clamp-3 text-xs leading-relaxed text-zinc-400">
              {connectedNoteTexts.length > 0
                ? `已引入关联便签：「${connectedNoteTexts[0].slice(0, 66)}…」可一键拆解分镜或打开全宽分镜总表。`
                : script.story_text.trim()
                  ? script.story_text
                  : '支持接入画布文本便签，在全宽分镜工作台内完成分镜拆解、@资产准备、提示词合成与批量生图/生视频。'}
            </p>
            <div className="flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                disabled={generatingScript}
                onClick={(e) => {
                  e.stopPropagation()
                  if (connectedNoteTexts.length > 0 || script.story_text.trim()) {
                    onQuickAiGenerate()
                  } else {
                    onOpenModal(1)
                  }
                }}
                className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 text-xs font-semibold text-zinc-100 hover:bg-white/[0.14]"
              >
                {generatingScript ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Wand2 size={12} className="text-zinc-200" />
                )}
                <span>{generatingScript ? '正在拆解分镜…' : 'AI 拆解分镜'}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenModal(1)
                }}
                className="inline-flex h-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-zinc-300 hover:bg-white/[0.08]"
              >
                手动编写
              </button>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col justify-between gap-1.5">
            <div className="space-y-1">
              {script.shots.slice(0, 2).map((shot) => {
                const kf = shot.keyframe_node_id
                  ? shotMediaByNodeId[shot.keyframe_node_id]
                  : undefined
                return (
                  <div
                    key={shot.id}
                    className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1 text-xs"
                  >
                    {kf?.thumbUrl ? (
                      <img
                        src={kf.thumbUrl}
                        alt=""
                        className="h-5 w-8 shrink-0 rounded object-cover ring-1 ring-white/15"
                      />
                    ) : null}
                    <span className="shrink-0 rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-zinc-200">
                      #{shot.shot_number} · {shot.shot_size} · {shot.duration_sec}s
                    </span>
                    <p className="line-clamp-1 text-zinc-300">
                      {renderHighlightedAtTokens(shot.visual_description)}
                    </p>
                  </div>
                )
              })}
            </div>

            {script.assets.length > 0 ? (
              <div className="flex items-center gap-1.5 overflow-hidden pt-0.5">
                {script.assets.slice(0, 5).map((a) => {
                  const thumb = a.asset_id ? assetThumbsById[a.asset_id] : ''
                  return (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] py-0.5 pr-2 pl-1 text-[10.5px] text-zinc-300"
                    >
                      {thumb ? (
                        <img src={thumb} alt={a.name} className="h-4 w-4 rounded object-cover" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-zinc-500" />
                      )}
                      <span className="max-w-[58px] truncate">@{a.name}</span>
                    </span>
                  )
                })}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          data-open-storyboard-modal
          onClick={(e) => {
            e.stopPropagation()
            onOpenModal()
          }}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-3 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          <BookOpen size={13} />
          <span>打开脚本工作台</span>
        </button>

        {script.shots.length > 0 ? (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onRunBatchKeyframes()
              }}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.12]"
              title="批量生成全部分镜图并同步画布"
            >
              <ImageIcon size={12} />
              <span>生分镜图</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onRunBatchVideos()
              }}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-2.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.12]"
              title="批量生成分镜视频并同步画布"
            >
              <Film size={12} />
              <span>生视频</span>
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}

export type CanvasAvailableImageOption = {
  nodeId: string
  assetId: string
  title: string
  thumbUrl: string
}

/**
 * Full-Viewport-Width Unified Storyboard & Script Production Studio (`脚本节点工作台`)
 *
 * Key Upgrades:
 * - 100% full-screen width (`w-full px-5 lg:px-8 2xl:px-10`) responsive from laptop to 32" 21:9 ultrawide.
 * - Restrained dark graphite aesthetic (`13.5px–14px` legible typography, zero rainbow clutter, zero emojis, zero black-on-gradient icons).
 * - Dedicated Floating "AI 剧本分镜生成器" overlay drawer accessible from any scroll position.
 * - View Switcher (`全宽表格视图` / `双栏·三栏大屏卡片视图`) + Pagination + Status Filters for dozens of shots.
 * - Native Drag-and-Drop reordering (`GripVertical` handle) + direct `#N` position jump.
 * - Unified shot workflow: prompt synthesis + batch/single keyframe execution + chained `分镜图 -> 分镜视频` (or direct `跳过分镜图直出视频`) + live finished media slots with click-to-preview Lightbox!
 */
export function CanvasStoryboardModal({
  open,
  scriptNodeId,
  script,
  connectedNoteTexts,
  imgCap,
  vidCap,
  availableCanvasImages,
  assetThumbsById,
  assetFullUrlsById = {},
  shotMediaByNodeId = {},
  generatingAssetIds,
  onClose,
  onUpdateScript,
  onGenerateSingleAssetOnCanvas,
  onBatchGenerateAssetsOnCanvas,
  onBindExistingAssetToScript,
  onUploadLocalImageForAsset,
  onOpenVaultPickerForAsset,
  onRunShotsKeyframes,
  onRunShotsVideos,
  onCancelNodeRun,
  onCancelQueuedRuns,
  onPreviewMedia,
  onNotify,
}: {
  open: boolean
  scriptNodeId: string
  script: ScriptNodePayloadData
  connectedNoteTexts: string[]
  imgCap: Capability | null
  vidCap: VideoCapability | null
  availableCanvasImages: CanvasAvailableImageOption[]
  assetThumbsById: Record<string, string>
  assetFullUrlsById?: Record<string, string>
  shotMediaByNodeId?: Record<string, StoryboardLiveNodeMedia>
  generatingAssetIds: Set<string>
  onClose: () => void
  onUpdateScript: (patch: Partial<ScriptNodePayloadData>) => void
  onGenerateSingleAssetOnCanvas: (
    asset: StoryboardAsset,
    modelCode: string,
    aspectRatio: string,
  ) => Promise<void>
  onBatchGenerateAssetsOnCanvas: (
    assets: StoryboardAsset[],
    modelCode: string,
    aspectRatio: string,
  ) => Promise<void>
  onBindExistingAssetToScript: (
    scriptAssetId: string,
    mediaAssetId: string,
    existingCanvasNodeId?: string,
  ) => void
  onUploadLocalImageForAsset: (scriptAssetId: string, file: File) => Promise<void>
  onOpenVaultPickerForAsset: (scriptAssetId: string) => void
  onRunShotsKeyframes: (options: {
    shotIds: string[]
    modelCode: string
    aspectRatio: string
    autoExecute: boolean
    rerunExisting?: boolean
  }) => Promise<{ started: number; skipped: number }>
  onRunShotsVideos: (options: {
    shotIds: string[]
    mode: 'from_keyframe' | 'direct_text'
    modelCode: string
    resolution: string
    aspectRatio: string
    audioMode?: 'generated' | 'silent'
    autoExecute: boolean
    rerunExisting?: boolean
  }) => Promise<{ started: number; skipped: number }>
  onCancelNodeRun?: (nodeId: string) => Promise<void>
  onCancelQueuedRuns?: (nodeIds?: string[]) => Promise<void>
  onPreviewMedia: (slide: StudioLightboxSlide) => void
  onNotify: (tone: 'info' | 'success' | 'warn' | 'error', message: string) => void
}) {
  void scriptNodeId
  const [templates, setTemplates] = useState<ScriptPromptTemplate[]>(DEFAULT_SCRIPT_TEMPLATES)
  const [aiGeneratorOpen, setAiGeneratorOpen] = useState(() => script.shots.length === 0)
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table')
  const [statusFilter, setStatusFilter] = useState<'all' | 'need_img' | 'need_vid' | 'done'>('all')
  const [pageSize, setPageSize] = useState<number>(12)
  const [page, setPage] = useState<number>(1)

  const [generatingAi, setGeneratingAi] = useState(false)
  const [extractingAssets, setExtractingAssets] = useState(false)
  const [synthesizingMode, setSynthesizingMode] = useState<null | 'ai' | 'template'>(null)
  const [synthesizingShotId, setSynthesizingShotId] = useState<string | null>(null)
  const [runningBatchKind, setRunningBatchKind] = useState<null | 'image' | 'video'>(null)
  const [rerunExisting, setRerunExisting] = useState(false)

  const [activeMentionShotId, setActiveMentionShotId] = useState<string | null>(null)
  const [canvasBindAssetTargetId, setCanvasBindAssetTargetId] = useState<string | null>(null)
  const [draggedShotId, setDraggedShotId] = useState<string | null>(null)
  const [dragOverShotId, setDragOverShotId] = useState<string | null>(null)

  const localUploadTargetRef = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    void userApi
      .getPublicTextAgents()
      .then((res) => {
        if (Array.isArray(res.script_templates) && res.script_templates.length > 0) {
          setTemplates(res.script_templates)
        }
      })
      .catch(() => undefined)
  }, [open])

  useEffect(() => {
    if (script.shots.length === 0) {
      setAiGeneratorOpen(true)
    }
  }, [script.shots.length])

  const defaultImgModel = imgCap?.model_groups[0]?.code ?? ''
  const defaultVidModel = vidCap?.model_groups[0]?.code ?? ''
  const assetModelCode = script.asset_model_code || defaultImgModel
  const assetAspectRatio = script.asset_aspect_ratio || '1:1'
  const shotImgModelCode = script.shot_image_model_code || defaultImgModel
  const shotVidModelCode = script.shot_video_model_code || defaultVidModel
  const shotVidResolution = script.shot_video_resolution || '720p'
  const shotVidAudioPref = script.shot_video_audio_mode ?? 'generated'
  const videoChainMode = script.video_chain_mode || 'from_keyframe'

  const selectedShotImgModel = useMemo(
    () => imgCap?.model_groups.find((m) => m.code === shotImgModelCode) ?? imgCap?.model_groups[0],
    [shotImgModelCode, imgCap?.model_groups],
  )
  const shotImgRefCap = useMemo(
    () => describeImageModelReferenceCapability(selectedShotImgModel),
    [selectedShotImgModel],
  )

  const selectedShotVidModel = useMemo(
    () => vidCap?.model_groups.find((m) => m.code === shotVidModelCode) ?? vidCap?.model_groups[0],
    [shotVidModelCode, vidCap?.model_groups],
  )
  const shotVidRefCap = useMemo(
    () => describeVideoModelReferenceCapability(selectedShotVidModel),
    [selectedShotVidModel],
  )

  const virtualCanvasNodesForBindings = useMemo(() => {
    const map = new Map<string, { id: string; type: 'image_v2'; asset_id?: string }>()
    for (const img of availableCanvasImages) {
      map.set(img.nodeId, { id: img.nodeId, type: 'image_v2', asset_id: img.assetId })
    }
    for (const [nid, media] of Object.entries(shotMediaByNodeId)) {
      if (media?.assetId && !map.has(nid)) {
        map.set(nid, { id: nid, type: 'image_v2', asset_id: media.assetId })
      }
    }
    for (const a of script.assets) {
      if (a.canvas_node_id && !map.has(a.canvas_node_id)) {
        const liveMedia = shotMediaByNodeId[a.canvas_node_id]
        map.set(a.canvas_node_id, {
          id: a.canvas_node_id,
          type: 'image_v2',
          asset_id: liveMedia?.assetId || a.asset_id,
        })
      }
    }
    return Array.from(map.values())
  }, [availableCanvasImages, script.assets, shotMediaByNodeId])

  const supportedVidDurations = useMemo(() => {
    const tType =
      videoChainMode === 'from_keyframe'
        ? 'image_to_video'
        : shotVidRefCap.supportsMultiAssetRef
          ? 'reference_to_video'
          : 'text_to_video'
    const durs =
      selectedShotVidModel?.options_by_task_type?.[tType]?.durations ??
      selectedShotVidModel?.options_by_task_type?.text_to_video?.durations
    return durs?.length ? durs : [5, 10]
  }, [selectedShotVidModel, shotVidRefCap.supportsMultiAssetRef, videoChainMode])

  const supportedVidResolutions = useMemo(() => {
    const tType =
      videoChainMode === 'from_keyframe'
        ? 'image_to_video'
        : shotVidRefCap.supportsMultiAssetRef
          ? 'reference_to_video'
          : 'text_to_video'
    const res =
      selectedShotVidModel?.options_by_task_type?.[tType]?.resolutions ??
      selectedShotVidModel?.options_by_task_type?.text_to_video?.resolutions
    return res?.length ? res : ['720p', '1080p']
  }, [selectedShotVidModel, shotVidRefCap.supportsMultiAssetRef, videoChainMode])

  const selectedVidModelSupportsAudio = useMemo(() => {
    if (!selectedShotVidModel) return true
    if (selectedShotVidModel.defaults?.generate_audio) return true
    const optsMap = selectedShotVidModel.options_by_task_type ?? {}
    for (const opt of Object.values(optsMap)) {
      if (!opt) continue
      if (opt.audio_generation) return true
      if (opt.combinations?.some((c) => c.audio_mode === 'generated')) return true
    }
    return false
  }, [selectedShotVidModel])

  const effectiveShotVidAudioMode: 'generated' | 'silent' =
    selectedVidModelSupportsAudio && shotVidAudioPref === 'generated' ? 'generated' : 'silent'

  // Sync any newly typed `@变量` into `script.assets` without overwriting existing entries
  const syncLocalMentionsIntoAssets = (shotsList: StoryboardShot[]) => {
    const allTexts: string[] = []
    for (const s of shotsList) {
      allTexts.push(s.visual_description, s.dialogue_voiceover)
    }
    const tags = extractAtMentionsFromText(...allTexts)
    const existingNames = new Set(script.assets.map((a) => a.name))
    const added: StoryboardAsset[] = []
    for (const tag of tags) {
      if (!existingNames.has(tag)) {
        existingNames.add(tag)
        added.push({
          id: `asset_${crypto.randomUUID().slice(0, 6)}`,
          name: tag,
          category: 'character',
          description: `${tag}，高清影视概念设定图，造型特征清晰，光影细节丰富`,
        })
      }
    }
    return added.length > 0 ? [...script.assets, ...added] : script.assets
  }

  /* ---------------- Shot Editing, Drag-and-Drop Reorder & Pagination ---------------- */
  const updateShots = (nextRaw: StoryboardShot[]) => {
    const reindexed = nextRaw.map((s, i) => ({ ...s, shot_number: i + 1 }))
    const nextAssets = syncLocalMentionsIntoAssets(reindexed)
    onUpdateScript({ shots: reindexed, assets: nextAssets })
  }

  const updateSingleShot = (shotId: string, patch: Partial<StoryboardShot>) => {
    const next = script.shots.map((s) => (s.id === shotId ? { ...s, ...patch } : s))
    onUpdateScript({ shots: next })
  }

  const reorderShotByIds = (fromShotId: string, toShotId: string) => {
    if (fromShotId === toShotId) return
    const fromIdx = script.shots.findIndex((s) => s.id === fromShotId)
    const toIdx = script.shots.findIndex((s) => s.id === toShotId)
    if (fromIdx < 0 || toIdx < 0) return
    const copy = [...script.shots]
    const [moved] = copy.splice(fromIdx, 1)
    copy.splice(toIdx, 0, moved)
    updateShots(copy)
  }

  const moveShotToPosition = (shotId: string, targetOneBasedIndex: number) => {
    const fromIdx = script.shots.findIndex((s) => s.id === shotId)
    if (fromIdx < 0) return
    const clampedIdx = Math.max(0, Math.min(script.shots.length - 1, targetOneBasedIndex - 1))
    if (fromIdx === clampedIdx) return
    const copy = [...script.shots]
    const [moved] = copy.splice(fromIdx, 1)
    copy.splice(clampedIdx, 0, moved)
    updateShots(copy)
  }

  const insertShotBelow = (index: number) => {
    const newShot: StoryboardShot = {
      id: `shot_${crypto.randomUUID().slice(0, 6)}`,
      shot_number: index + 2,
      duration_sec: supportedVidDurations[0] ?? 5,
      visual_description: '',
      shot_size: '中景',
      lighting_mood: '电影自然戏剧光比',
      dialogue_voiceover: '',
      sound_effects: '',
      camera_movement: '推镜',
      final_prompt: '',
      video_motion_prompt: '',
    }
    const copy = [...script.shots]
    copy.splice(index + 1, 0, newShot)
    updateShots(copy)
  }

  const deleteShot = (shotId: string) => {
    updateShots(script.shots.filter((s) => s.id !== shotId))
  }

  /* ---------------- AI Storyboard Generation & Prompt Synthesis ---------------- */
  const handleAiGenerateStoryboard = async () => {
    const combinedConnected = connectedNoteTexts.join('\n\n').trim()
    if (!script.story_text.trim() && !combinedConnected) {
      onNotify('warn', '请输入剧本故事大纲，或先将画布文本便签连入剧本节点')
      return
    }
    setGeneratingAi(true)
    try {
      const res = await userApi.generateStoryboardScript({
        story_text: script.story_text,
        connected_context: combinedConnected,
        template_id: script.template_id,
        target_shot_count: script.target_shot_count,
      })
      const existingByName = new Map(script.assets.map((a) => [a.name, a]))
      const mergedAssets: StoryboardAsset[] = res.assets.map((a, idx) => {
        const cleanName = a.name.replace(/^@/, '').trim()
        const prev = existingByName.get(cleanName)
        return {
          id: prev?.id || a.id || `asset_${idx + 1}`,
          name: cleanName,
          category: a.category,
          description: a.description || prev?.description || '',
          asset_id: prev?.asset_id,
          canvas_node_id: prev?.canvas_node_id,
        }
      })
      const nextShots = res.shots.map((s, idx) => {
        const rawDur = Number(s.duration_sec || 5)
        const snappedDur =
          [...supportedVidDurations].sort(
            (a, b) => Math.abs(a - rawDur) - Math.abs(b - rawDur) || a - b,
          )[0] ?? 5
        return {
          ...s,
          id: s.id || `shot_${idx + 1}`,
          shot_number: idx + 1,
          duration_sec: snappedDur,
          final_prompt: s.final_prompt ?? '',
          video_motion_prompt: s.video_motion_prompt ?? '',
        }
      })
      onUpdateScript({
        title: res.title || script.title,
        shots: nextShots,
        assets: mergedAssets,
        step: 1,
      })
      setPage(1)
      setAiGeneratorOpen(false)
      onNotify(
        'success',
        `已拆解 ${res.shots.length} 个分镜头与 ${mergedAssets.length} 项 @资产设定（${res.model_code}）`,
      )
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'AI 分镜脚本生成失败')
    } finally {
      setGeneratingAi(false)
    }
  }

  const handleOpenAssetsTab = async () => {
    const mergedLocal = syncLocalMentionsIntoAssets(script.shots)
    onUpdateScript({ step: 2, assets: mergedLocal })
    if (script.shots.length > 0 && mergedLocal.length === 0) {
      setExtractingAssets(true)
      try {
        const res = await userApi.extractStoryboardAssets({
          shots: script.shots,
          existing_assets: mergedLocal,
        })
        onUpdateScript({ step: 2, assets: res.assets })
      } catch {
        // keep local extracted assets
      } finally {
        setExtractingAssets(false)
      }
    }
  }

  const handleSynthesizePrompts = async (mode: 'ai' | 'template', targetShotId?: string) => {
    const validShots = script.shots.filter((s) =>
      targetShotId ? s.id === targetShotId : Boolean(s.visual_description.trim()),
    )
    const skippedCount = targetShotId ? 0 : script.shots.length - validShots.length
    if (validShots.length === 0) {
      onNotify('warn', '没有包含画面描述的有效分镜，已跳过合成')
      return
    }
    if (targetShotId) setSynthesizingShotId(targetShotId)
    else setSynthesizingMode(mode)

    try {
      const res = await userApi.synthesizeStoryboardPrompts({
        mode,
        shots: validShots,
        assets: script.assets,
      })
      const byId = new Map(res.shots.map((s) => [s.shot_id, s]))
      const nextBindings: Record<string, ShotAssetBinding[]> = {
        ...script.synthesized_bindings,
      }
      const nextShots = script.shots.map((shot) => {
        const syn = byId.get(shot.id)
        if (!syn) return shot
        nextBindings[shot.id] = syn.reference_bindings
        return {
          ...shot,
          final_prompt: syn.final_prompt,
          video_motion_prompt: syn.video_motion_prompt,
        }
      })
      onUpdateScript({
        shots: nextShots,
        synthesized_bindings: nextBindings,
      })
      const skipSuffix = skippedCount > 0 ? `（自动跳过 ${skippedCount} 个空描述镜头）` : ''
      onNotify(
        'success',
        targetShotId
          ? '已合成该镜头的画面与视频运镜提示词'
          : mode === 'ai'
            ? `已完成 ${validShots.length} 镜 AI 复合提示词合成${skipSuffix}`
            : `已极速合成 ${validShots.length} 镜提示词与资产绑定${skipSuffix}`,
      )
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '合成镜头提示词失败')
    } finally {
      setSynthesizingShotId(null)
      setSynthesizingMode(null)
    }
  }

  /* ---------------- Filtering, Pagination & Summary Stats ---------------- */
  const filteredShots = useMemo(() => {
    return script.shots.filter((shot) => {
      const kfDone = Boolean(
        shot.keyframe_node_id && shotMediaByNodeId[shot.keyframe_node_id]?.assetId,
      )
      const vidDone = Boolean(
        shot.video_node_id && shotMediaByNodeId[shot.video_node_id]?.assetId,
      )
      if (statusFilter === 'need_img') return !kfDone
      if (statusFilter === 'need_vid') return kfDone && !vidDone
      if (statusFilter === 'done') return vidDone
      return true
    })
  }, [script.shots, shotMediaByNodeId, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredShots.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pagedShots = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredShots.slice(start, start + pageSize)
  }, [filteredShots, pageSize, safePage])

  const ungeneratedAssets = script.assets.filter((a) => {
    const liveNodeAsset = a.canvas_node_id ? shotMediaByNodeId[a.canvas_node_id]?.assetId : undefined
    return !(a.asset_id || liveNodeAsset)
  })
  const readyAssetsCount = script.assets.length - ungeneratedAssets.length
  const readyKeyframeTotal = script.shots.filter(
    (s) => s.keyframe_node_id && Boolean(shotMediaByNodeId[s.keyframe_node_id]?.assetId),
  ).length
  const readyVideoTotal = script.shots.filter(
    (s) => s.video_node_id && Boolean(shotMediaByNodeId[s.video_node_id]?.assetId),
  ).length

  if (!open) return null

  const renderShotReferenceBindings = (shot: StoryboardShot) => {
    const resolved = resolveShotLiveAssetBindings(
      shot,
      script.assets,
      virtualCanvasNodesForBindings,
      script.synthesized_bindings[shot.id],
    )
    if (resolved.length === 0) return null
    const { bindings } = selectShotReferenceBindingsForLimit(
      resolved,
      shotImgRefCap.maxReferenceImages,
    )

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {bindings.map((b, bi) => {
          const thumb = b.asset_id ? assetThumbsById[b.asset_id] : ''
          const isReadyButNotPassed = Boolean(b.asset_id) && b.reference_idx === 0
          return (
            <span
              key={`${b.tag_name}-${bi}`}
              title={
                b.reference_idx > 0
                  ? `已就绪，生图时将作为参考图 ${b.reference_idx} 自动连线传入`
                  : isReadyButNotPassed
                    ? !shotImgRefCap.supportsReference
                      ? '当前所选生图模型不支持传参考图，该资产仅以文字描述参与生成'
                      : `超出当前生图模型单镜参考图上限（最多 ${shotImgRefCap.maxReferenceImages} 张），该资产以文字描述参与生成`
                    : '该 @资产 尚未生成设定图，当前仅以文字描述参与生成'
              }
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md border py-0.5 pr-2 pl-1 text-xs',
                b.reference_idx > 0
                  ? 'border-emerald-400/25 bg-emerald-500/[0.08] text-zinc-100'
                  : isReadyButNotPassed
                    ? 'border-amber-400/25 bg-amber-500/[0.08] text-amber-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300',
              )}
            >
              {thumb ? (
                <img
                  src={thumb}
                  alt={b.tag_name}
                  className="h-4 w-4 shrink-0 rounded object-cover ring-1 ring-white/15"
                />
              ) : (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded bg-white/[0.08] px-1 font-mono text-[10px] font-semibold text-zinc-300">
                  {b.reference_idx > 0 ? String(b.reference_idx).padStart(2, '0') : 'TXT'}
                </span>
              )}
              <span>
                {b.reference_idx > 0
                  ? `参考图 ${b.reference_idx} · `
                  : isReadyButNotPassed
                    ? '仅文字 · '
                    : ''}
                @{b.tag_name}
              </span>
            </span>
          )
        })}
      </div>
    )
  }

  const renderShotFinishedMediaSlots = (shot: StoryboardShot) => {
    const kfMedia = shot.keyframe_node_id ? shotMediaByNodeId[shot.keyframe_node_id] : undefined
    const vidMedia = shot.video_node_id ? shotMediaByNodeId[shot.video_node_id] : undefined
    const kfReady = Boolean(kfMedia?.assetId && (kfMedia.thumbUrl || kfMedia.fullUrl))
    const vidReady = Boolean(vidMedia?.assetId && (vidMedia.fullUrl || vidMedia.thumbUrl))

    return (
      <div className="grid grid-cols-2 gap-2.5">
        {/* Slot A: 分镜画面成品 */}
        <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-[#111318]">
          <div className="relative aspect-video w-full overflow-hidden bg-black/50">
            {kfMedia?.isRunning ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-zinc-300">
                <Loader2
                  size={18}
                  className={cn(
                    'animate-spin',
                    kfMedia.phase === 'queued' ? 'text-sky-300' : 'text-zinc-200',
                  )}
                />
                <span
                  className={cn(
                    'font-mono text-xs font-medium',
                    kfMedia.phase === 'queued' ? 'text-sky-200' : 'text-zinc-200',
                  )}
                >
                  {kfMedia.badgeLabel || '分镜图生成中…'}
                </span>
                {kfMedia.phase === 'queued' ? (
                  <span className="text-[10.5px] text-zinc-400">排队时间不占超时</span>
                ) : null}
                {kfMedia.canCancel && shot.keyframe_node_id && onCancelNodeRun ? (
                  <button
                    type="button"
                    disabled={kfMedia.isCancelling}
                    onClick={() => void onCancelNodeRun(shot.keyframe_node_id!)}
                    className="mt-0.5 inline-flex h-6 items-center gap-1 rounded-md border border-rose-400/35 bg-rose-950/60 px-2 text-[11px] font-medium text-rose-200 hover:bg-rose-900/70 disabled:opacity-50"
                  >
                    <X size={10} />
                    <span>{kfMedia.isCancelling ? '取消中…' : '取消排队'}</span>
                  </button>
                ) : null}
              </div>
            ) : kfReady ? (
              <button
                type="button"
                data-storyboard-preview-keyframe={shot.shot_number}
                onClick={() =>
                  onPreviewMedia({
                    id: kfMedia!.assetId!,
                    url: kfMedia!.fullUrl || kfMedia!.thumbUrl!,
                    title: `${script.title} · 第 ${shot.shot_number} 镜分镜图`,
                    subtitle: `${shot.shot_size} · ${kfMedia?.width ? `${kfMedia.width}×${kfMedia.height}` : '高清分镜图'}`,
                    mediaType: 'image',
                  })
                }
                className="group relative h-full w-full text-left"
                title="点击放大预览分镜原图"
              >
                <img
                  src={kfMedia!.thumbUrl || kfMedia!.fullUrl}
                  alt={`第 ${shot.shot_number} 镜分镜图`}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-1 text-[11px] font-medium text-zinc-100 opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
                  <Maximize2 size={11} />
                  <span>预览</span>
                </span>
              </button>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-zinc-500">
                <ImageIcon size={18} strokeWidth={1.5} />
                <span className="text-xs">待生成分镜图</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.06] px-2.5 py-1.5">
            <span className="text-xs text-zinc-400">分镜图</span>
            <button
              type="button"
              disabled={Boolean(kfMedia?.isRunning) || !shot.visual_description.trim()}
              onClick={() =>
                void onRunShotsKeyframes({
                  shotIds: [shot.id],
                  modelCode: shotImgModelCode,
                  aspectRatio: '16:9',
                  autoExecute: true,
                  rerunExisting: true,
                })
              }
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] disabled:opacity-40"
            >
              {kfReady ? <RefreshCw size={11} /> : <ImageIcon size={11} />}
              <span>{kfReady ? '重生' : '生成'}</span>
            </button>
          </div>
        </div>

        {/* Slot B: 分镜视频成品 */}
        <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-[#111318]">
          <div className="relative aspect-video w-full overflow-hidden bg-black/50">
            {vidMedia?.isRunning ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-zinc-300">
                <Loader2
                  size={18}
                  className={cn(
                    'animate-spin',
                    vidMedia.phase === 'queued' ? 'text-sky-300' : 'text-cyan-300',
                  )}
                />
                <span
                  className={cn(
                    'font-mono text-xs font-medium',
                    vidMedia.phase === 'queued' ? 'text-sky-200' : 'text-zinc-200',
                  )}
                >
                  {vidMedia.badgeLabel || '视频合成中…'}
                </span>
                {vidMedia.phase === 'queued' ? (
                  <span className="text-[10.5px] text-zinc-400">排队时间不占超时</span>
                ) : null}
                {vidMedia.canCancel && shot.video_node_id && onCancelNodeRun ? (
                  <button
                    type="button"
                    disabled={vidMedia.isCancelling}
                    onClick={() => void onCancelNodeRun(shot.video_node_id!)}
                    className="mt-0.5 inline-flex h-6 items-center gap-1 rounded-md border border-rose-400/35 bg-rose-950/60 px-2 text-[11px] font-medium text-rose-200 hover:bg-rose-900/70 disabled:opacity-50"
                  >
                    <X size={10} />
                    <span>
                      {vidMedia.isCancelling
                        ? '取消中…'
                        : vidMedia.phase === 'queued'
                          ? '取消排队'
                          : '取消任务'}
                    </span>
                  </button>
                ) : null}
              </div>
            ) : vidReady ? (
              <button
                type="button"
                data-storyboard-preview-video={shot.shot_number}
                onClick={() =>
                  onPreviewMedia({
                    id: vidMedia!.assetId!,
                    url: vidMedia!.fullUrl || vidMedia!.thumbUrl!,
                    posterUrl: vidMedia!.posterUrl || kfMedia?.thumbUrl,
                    title: `${script.title} · 第 ${shot.shot_number} 镜视频`,
                    subtitle: `${shot.shot_size} · ${shot.camera_movement}`,
                    mediaType: 'video',
                    hasAudioTrack: vidMedia!.hasAudioTrack,
                    durationSec: vidMedia!.durationSec || shot.duration_sec,
                  })
                }
                className="group relative h-full w-full text-left"
                title="点击全屏播放分镜原片视频"
              >
                {vidMedia!.posterUrl || kfMedia?.thumbUrl ? (
                  <img
                    src={vidMedia!.posterUrl || kfMedia?.thumbUrl}
                    alt=""
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <video
                    src={vidMedia!.fullUrl || vidMedia!.thumbUrl}
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                )}
                <span className="absolute inset-0 flex items-center justify-center bg-black/30 transition group-hover:bg-black/45">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-zinc-950 shadow-lg">
                    <Play size={14} fill="currentColor" className="ml-0.5" />
                  </span>
                </span>
                <span className="absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10.5px] text-zinc-200">
                  {(vidMedia!.durationSec || shot.duration_sec).toFixed(0)}s
                </span>
              </button>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-zinc-500">
                <Film size={18} strokeWidth={1.5} />
                <span className="text-xs">
                  {videoChainMode === 'from_keyframe' && !kfReady ? '需先出分镜图' : '待生成视频'}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.06] px-2.5 py-1.5">
            <span className="truncate text-xs text-zinc-400">
              {videoChainMode === 'from_keyframe' ? '图生视频' : '直出视频'}
            </span>
            <button
              type="button"
              disabled={
                Boolean(vidMedia?.isRunning) ||
                (videoChainMode === 'from_keyframe' ? !kfReady : !shot.visual_description.trim())
              }
              onClick={() =>
                void onRunShotsVideos({
                  shotIds: [shot.id],
                  mode: videoChainMode,
                  modelCode: shotVidModelCode,
                  resolution: shotVidResolution,
                  aspectRatio: '16:9',
                  audioMode: effectiveShotVidAudioMode,
                  autoExecute: true,
                  rerunExisting: true,
                })
              }
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 text-xs font-medium text-zinc-100 hover:bg-white/[0.12] disabled:opacity-40"
              title={
                videoChainMode === 'from_keyframe' && !kfReady
                  ? '当前为「基于分镜图生视频」模式，请先生成该镜分镜图，或在顶部切换为「直接生视频」'
                  : '生成本镜视频并自动连线至画布'
              }
            >
              {vidReady ? <RefreshCw size={11} /> : <Film size={11} />}
              <span>{vidReady ? '重生' : '生视频'}</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <OverlayPortal>
      <div
        data-canvas-storyboard-modal
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed inset-0 z-[190] flex flex-col bg-[#0e1014] text-zinc-100"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            const targetId = localUploadTargetRef.current
            if (file && targetId) {
              void onUploadLocalImageForAsset(targetId, file)
            }
            e.currentTarget.value = ''
          }}
        />

        {/* =================================================================
         * FULL-WIDTH TOP HEADER BAR (Restrained Graphite Palette, Zero Clutter)
         * =============================================================== */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] bg-[#13151b] px-5 py-3.5 lg:px-8 2xl:px-10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] text-zinc-200">
              <Clapperboard size={18} />
            </div>
            <div className="flex flex-col">
              <input
                type="text"
                value={script.title}
                onChange={(e) => onUpdateScript({ title: e.target.value })}
                aria-label="剧本标题"
                className="w-64 rounded-lg bg-transparent px-1.5 py-0.5 text-base font-semibold text-zinc-100 hover:bg-white/[0.05] focus:bg-white/[0.07] focus:outline-none sm:w-80"
              />
              <span className="px-1.5 text-xs text-zinc-400">
                共 {script.shots.length} 镜 · 已就绪资产 {readyAssetsCount}/{script.assets.length} ·
                分镜图 {readyKeyframeTotal}/{script.shots.length} · 视频 {readyVideoTotal}/
                {script.shots.length}
              </span>
            </div>
          </div>

          {/* 2 Unified Workspace Tabs */}
          <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e1014] p-1">
            <button
              type="button"
              data-storyboard-step-tab="1"
              onClick={() => onUpdateScript({ step: 1 })}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[13px] font-semibold transition',
                script.step === 1
                  ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100',
              )}
            >
              <span>1. 分镜与投产总表</span>
              <span
                className={cn(
                  'rounded px-1.5 py-0.2 font-mono text-xs',
                  script.step === 1 ? 'bg-zinc-950/12 text-zinc-900' : 'bg-white/[0.06] text-zinc-300',
                )}
              >
                {script.shots.length}
              </span>
            </button>

            <button
              type="button"
              data-storyboard-step-tab="2"
              data-storyboard-next-to-assets
              onClick={() => void handleOpenAssetsTab()}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-lg px-4 text-[13px] font-semibold transition',
                script.step === 2
                  ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100',
              )}
            >
              <span>2. 准备 @资产设定</span>
              <span
                className={cn(
                  'rounded px-1.5 py-0.2 font-mono text-xs',
                  script.step === 2 ? 'bg-zinc-950/12 text-zinc-900' : 'bg-white/[0.06] text-zinc-300',
                )}
              >
                {readyAssetsCount}/{script.assets.length}
              </span>
            </button>
          </div>

          {/* Right Global Actions: Floating AI Script Generator Toggle + CSV Export + Close */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-toggle-ai-script-generator
              onClick={() => setAiGeneratorOpen((o) => !o)}
              className={cn(
                'inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-[13px] font-semibold transition',
                aiGeneratorOpen
                  ? 'border-zinc-200 bg-zinc-100 text-zinc-950 shadow-md'
                  : 'border-white/14 bg-white/[0.07] text-zinc-100 hover:bg-white/[0.13]',
              )}
            >
              <Wand2 size={14} />
              <span>AI 剧本分镜生成器</span>
            </button>

            <button
              type="button"
              disabled={script.shots.length === 0}
              onClick={() => exportStoryboardCsv(script)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[13px] text-zinc-200 hover:bg-white/[0.09] disabled:opacity-40"
            >
              <Download size={14} />
              <span>导出表格</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭脚本工作台"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white"
            >
              <X size={17} />
            </button>
          </div>
        </header>

        {/* =================================================================
         * ELEVATED FLOATING AI SCRIPT GENERATOR OVERLAY PANEL
         * Completely detached from shot cards; reachable at any scroll depth!
         * =============================================================== */}
        {aiGeneratorOpen ? (
          <aside
            data-floating-ai-script-generator
            className="fixed top-[72px] right-6 z-40 w-[min(600px,calc(100vw-32px))] rounded-2xl border border-white/16 bg-[#181b22]/96 p-5 shadow-[0_32px_90px_rgba(0,0,0,0.82)] backdrop-blur-2xl"
          >
            <div className="mb-3.5 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-base font-semibold text-zinc-100">
                  <Wand2 size={16} className="text-zinc-200" />
                  <span>AI 剧本分镜生成器</span>
                </div>
                <p className="mt-0.5 text-[13px] text-zinc-400">
                  输入故事大纲或读取画布关联便签，自动生成结构化分镜头、@资产设定与初始提示词。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiGeneratorOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
              >
                <X size={16} />
              </button>
            </div>

            {connectedNoteTexts.length > 0 ? (
              <div className="mb-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-zinc-200">
                <span className="font-semibold text-zinc-100">
                  已接入画布文本便签 ({connectedNoteTexts.length})：
                </span>
                <span className="line-clamp-2 text-zinc-300">
                  {connectedNoteTexts.join(' / ')}
                </span>
              </div>
            ) : null}

            <div className="mb-3 space-y-1.5">
              <div className="text-xs font-medium text-zinc-400">叙事题材模板</div>
              <div className="grid grid-cols-2 gap-2">
                {templates.map((tpl) => {
                  const active = script.template_id === tpl.id
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onUpdateScript({ template_id: tpl.id })}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-left transition',
                        active
                          ? 'border-zinc-200 bg-white/[0.1] text-zinc-100'
                          : 'border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:bg-white/[0.06]',
                      )}
                    >
                      <div className="flex items-center justify-between text-[13px] font-semibold">
                        <span>{tpl.name}</span>
                        <span className="text-[11px] font-normal text-zinc-400">{tpl.badge}</span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">{tpl.description}</p>
                    </button>
                  )
                })}
              </div>
            </div>

            <textarea
              rows={4}
              value={script.story_text}
              onChange={(e) => onUpdateScript({ story_text: e.target.value })}
              placeholder="在此输入剧情梗概、角色关系、场景氛围与镜头要求（若已连入画布便签，也可直接点击生成）…"
              className="studio-borderless-textarea mb-3.5 w-full rounded-xl border border-white/10 bg-[#101217] p-3.5 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-[13px] text-zinc-300">
                <span>目标镜头数</span>
                <select
                  value={script.target_shot_count}
                  onChange={(e) =>
                    onUpdateScript({ target_shot_count: Number(e.target.value) || 4 })
                  }
                  className="h-9 rounded-xl border border-white/12 bg-[#101217] px-3 text-[13px] text-zinc-100 focus:outline-none"
                >
                  {[3, 4, 6, 8, 12, 16, 20, 24, 30].map((cnt) => (
                    <option key={cnt} value={cnt} className="bg-[#181b22]">
                      {cnt} 个分镜头
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                data-storyboard-ai-generate
                disabled={generatingAi}
                onClick={() => void handleAiGenerateStoryboard()}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-zinc-100 px-5 text-[13px] font-semibold text-zinc-950 shadow-lg transition hover:bg-white disabled:opacity-50"
              >
                {generatingAi ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Wand2 size={15} />
                )}
                <span>{generatingAi ? '正在拆解分镜与资产…' : '生成结构化分镜脚本'}</span>
              </button>
            </div>
          </aside>
        ) : null}

        {/* =================================================================
         * TAB 1: FULL-WIDTH UNIFIED SHOT WORKBENCH (Table / 2-3 Col Grid + Batch Execution)
         * =============================================================== */}
        {script.step === 1 ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Sticky Full-Width Production Action & View Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#12141a] px-5 py-3 lg:px-8 2xl:px-10">
              {/* Left: View Switcher + Filter Pills + Add Shot */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-white/10 bg-[#0e1014] p-0.5">
                  <button
                    type="button"
                    data-storyboard-view="table"
                    onClick={() => setViewMode('table')}
                    className={cn(
                      'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition',
                      viewMode === 'table'
                        ? 'bg-white/[0.12] text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    <Table2 size={14} />
                    <span>全宽总表</span>
                  </button>
                  <button
                    type="button"
                    data-storyboard-view="grid"
                    onClick={() => setViewMode('grid')}
                    className={cn(
                      'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition',
                      viewMode === 'grid'
                        ? 'bg-white/[0.12] text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    <LayoutGrid size={14} />
                    <span>多栏卡片</span>
                  </button>
                </div>

                <div className="hidden h-5 w-px bg-white/10 sm:block" />

                {(
                  [
                    { id: 'all', label: `全部 (${script.shots.length})` },
                    {
                      id: 'need_img',
                      label: `待生图 (${script.shots.length - readyKeyframeTotal})`,
                    },
                    {
                      id: 'need_vid',
                      label: `已出图待生视频 (${Math.max(0, readyKeyframeTotal - readyVideoTotal)})`,
                    },
                    { id: 'done', label: `已出视频 (${readyVideoTotal})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(f.id)
                      setPage(1)
                    }}
                    className={cn(
                      'h-8 rounded-lg border px-2.5 text-xs font-medium transition',
                      statusFilter === f.id
                        ? 'border-white/25 bg-white/[0.1] text-zinc-100'
                        : 'border-white/[0.06] bg-white/[0.02] text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {f.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => insertShotBelow(script.shots.length - 1)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-3 text-[13px] font-medium text-zinc-100 hover:bg-white/[0.11]"
                >
                  <Plus size={14} />
                  <span>新增镜头</span>
                </button>
              </div>

              {/* Right: Unified Batch Pipeline Controls (Synthesize -> Keyframes -> Chained/Direct Videos) */}
              <div className="flex flex-wrap items-center gap-2">
                {/* 1. Prompt Synthesis */}
                <button
                  type="button"
                  data-storyboard-synthesize-template
                  disabled={Boolean(synthesizingMode) || script.shots.length === 0}
                  onClick={() => void handleSynthesizePrompts('template')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.11] disabled:opacity-40"
                  title="零延迟将 @资产设定、景别、光影与运镜合并为标准提示词（自动跳过空镜头）"
                >
                  {synthesizingMode === 'template' ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Layers size={13} className="text-zinc-300" />
                  )}
                  <span>极速合成提示词</span>
                </button>

                <button
                  type="button"
                  data-storyboard-synthesize-ai
                  disabled={Boolean(synthesizingMode) || script.shots.length === 0}
                  onClick={() => void handleSynthesizePrompts('ai')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/16 bg-white/[0.09] px-3 text-xs font-semibold text-zinc-100 hover:bg-white/[0.15] disabled:opacity-40"
                >
                  {synthesizingMode === 'ai' ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Wand2 size={13} className="text-zinc-100" />
                  )}
                  <span>
                    {synthesizingMode === 'ai' ? 'AI 合成中…' : 'AI 合成全部镜头提示词'}
                  </span>
                </button>

                <span className="hidden h-5 w-px bg-white/10 xl:block" />

                {/* 2. Batch Keyframe Image Execution */}
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e1014] p-1">
                  <select
                    aria-label="分镜生图模型"
                    value={shotImgModelCode}
                    onChange={(e) => onUpdateScript({ shot_image_model_code: e.target.value })}
                    className="h-7 max-w-[200px] rounded-lg bg-transparent px-2 text-xs text-zinc-200 focus:outline-none"
                  >
                    {(imgCap?.model_groups ?? []).map((m) => {
                      const mCap = describeImageModelReferenceCapability(m)
                      return (
                        <option key={m.code} value={m.code} className="bg-[#181b22]">
                          {m.name}
                          {mCap.optionSuffix}
                        </option>
                      )
                    })}
                  </select>
                  <span
                    className={cn(
                      'hidden shrink-0 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium 2xl:inline-flex',
                      shotImgRefCap.tone === 'amber'
                        ? 'border-amber-400/35 bg-amber-500/12 text-amber-200'
                        : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200',
                    )}
                    title={
                      shotImgRefCap.supportsReference
                        ? `该模型支持自动传入已生成的 @资产 参考图（单镜最多 ${shotImgRefCap.maxReferenceImages} 张）`
                        : '该模型仅支持纯文字生图，不支持传入 @资产 参考图'
                    }
                  >
                    {shotImgRefCap.badgeLabel}
                  </span>
                  <button
                    type="button"
                    data-storyboard-spawn-keyframes
                    disabled={script.shots.length === 0 || Boolean(runningBatchKind)}
                    onClick={async () => {
                      setRunningBatchKind('image')
                      try {
                        await onRunShotsKeyframes({
                          shotIds: script.shots.map((s) => s.id),
                          modelCode: shotImgModelCode,
                          aspectRatio: '16:9',
                          autoExecute: true,
                          rerunExisting,
                        })
                      } finally {
                        setRunningBatchKind(null)
                      }
                    }}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-white/[0.1] px-3 text-xs font-semibold text-zinc-100 hover:bg-white/[0.18] disabled:opacity-40"
                  >
                    {runningBatchKind === 'image' ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <ImageIcon size={12} />
                    )}
                    <span>批量生成分镜图</span>
                  </button>
                </div>

                {/* 3. Batch Video Execution (Chained From Keyframe OR Direct Multi-Asset / Text-to-Video!) */}
                <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-white/12 bg-[#0e1014] p-1">
                  <select
                    aria-label="视频衔接工作流模式"
                    data-storyboard-video-mode
                    value={videoChainMode}
                    onChange={(e) =>
                      onUpdateScript({
                        video_chain_mode:
                          e.target.value === 'direct_text' ? 'direct_text' : 'from_keyframe',
                      })
                    }
                    className="h-7 rounded-lg bg-white/[0.06] px-2 text-xs font-medium text-zinc-100 focus:outline-none"
                  >
                    <option value="from_keyframe" className="bg-[#181b22]">
                      基于已出分镜图生视频（首帧锚定）
                    </option>
                    <option value="direct_text" className="bg-[#181b22]">
                      不生分镜图 · 直接生视频（支持多图模型自动传 @资产）
                    </option>
                  </select>

                  <select
                    aria-label="分镜视频模型"
                    value={shotVidModelCode}
                    onChange={(e) => onUpdateScript({ shot_video_model_code: e.target.value })}
                    className="h-7 max-w-[220px] rounded-lg bg-transparent px-2 text-xs text-zinc-200 focus:outline-none"
                  >
                    {(vidCap?.model_groups ?? []).map((m) => {
                      const vCap = describeVideoModelReferenceCapability(m)
                      return (
                        <option key={m.code} value={m.code} className="bg-[#181b22]">
                          {m.name}
                          {vCap.optionSuffix}
                        </option>
                      )
                    })}
                  </select>
                  <span
                    className={cn(
                      'hidden shrink-0 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium 2xl:inline-flex',
                      shotVidRefCap.tone === 'amber'
                        ? 'border-amber-400/35 bg-amber-500/12 text-amber-200'
                        : shotVidRefCap.tone === 'cyan'
                          ? 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200'
                          : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200',
                    )}
                    title={
                      shotVidRefCap.tier === 'full_multimodal'
                        ? `该视频模型既支持分镜首帧图生视频，也支持在直出视频模式下直接传入多张 @资产 参考图（最多 ${shotVidRefCap.maxReferenceImages} 张）`
                        : shotVidRefCap.tier === 'frame_only'
                          ? '该视频模型仅支持分镜首帧图生视频，不支持在「直接生视频」模式下传入多张 @资产 参考图'
                          : '该视频模型仅支持纯文生视频，不支持传入任何参考图片'
                    }
                  >
                    {shotVidRefCap.badgeLabel}
                  </span>

                  <select
                    aria-label="分镜视频分辨率"
                    value={shotVidResolution}
                    onChange={(e) => onUpdateScript({ shot_video_resolution: e.target.value })}
                    className="h-7 rounded-lg bg-transparent px-1.5 font-mono text-xs text-zinc-200 focus:outline-none"
                  >
                    {supportedVidResolutions.map((res) => (
                      <option key={res} value={res.toLowerCase()} className="bg-[#181b22]">
                        {res.toUpperCase()}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-storyboard-video-audio-toggle
                    disabled={!selectedVidModelSupportsAudio}
                    onClick={() =>
                      onUpdateScript({
                        shot_video_audio_mode:
                          effectiveShotVidAudioMode === 'generated' ? 'silent' : 'generated',
                      })
                    }
                    title={
                      !selectedVidModelSupportsAudio
                        ? `当前模型「${selectedShotVidModel?.name || shotVidModelCode}」不支持原生音效/配音，将以静音模式生成`
                        : effectiveShotVidAudioMode === 'generated'
                          ? '当前已开启：生成带原生音效/配音的视频（点击可切换为静音）'
                          : '当前为静音视频（点击可开启生成带声音的视频）'
                    }
                    className={cn(
                      'inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45',
                      effectiveShotVidAudioMode === 'generated'
                        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                        : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200',
                    )}
                  >
                    {effectiveShotVidAudioMode === 'generated' ? (
                      <Volume2 size={12} className="text-emerald-300" />
                    ) : (
                      <VolumeX size={12} className="text-zinc-400" />
                    )}
                    <span>{effectiveShotVidAudioMode === 'generated' ? '有声' : '静音'}</span>
                  </button>

                  <button
                    type="button"
                    data-storyboard-spawn-videos
                    disabled={script.shots.length === 0 || Boolean(runningBatchKind)}
                    onClick={async () => {
                      setRunningBatchKind('video')
                      try {
                        await onRunShotsVideos({
                          shotIds: script.shots.map((s) => s.id),
                          mode: videoChainMode,
                          modelCode: shotVidModelCode,
                          resolution: shotVidResolution,
                          aspectRatio: '16:9',
                          audioMode: effectiveShotVidAudioMode,
                          autoExecute: true,
                          rerunExisting,
                        })
                      } finally {
                        setRunningBatchKind(null)
                      }
                    }}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-zinc-100 px-3 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-40"
                  >
                    {runningBatchKind === 'video' ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Film size={12} />
                    )}
                    <span>
                      批量生成视频
                      {selectedShotVidModel?.minimum_points
                        ? ` (${pointsText(selectedShotVidModel.minimum_points)}/镜起)`
                        : ''}
                    </span>
                  </button>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 pl-1 text-xs text-zinc-400">
                  <input
                    type="checkbox"
                    checked={rerunExisting}
                    onChange={(e) => setRerunExisting(e.target.checked)}
                    className="accent-zinc-200"
                  />
                  <span>含已生成重跑</span>
                </label>

                {(() => {
                  const shotNodeIds: string[] = []
                  for (const s of script.shots) {
                    if (s.keyframe_node_id) shotNodeIds.push(s.keyframe_node_id)
                    if (s.video_node_id) shotNodeIds.push(s.video_node_id)
                  }
                  let runningCnt = 0
                  let queuedCnt = 0
                  for (const nid of shotNodeIds) {
                    const m = shotMediaByNodeId[nid]
                    if (!m?.isRunning) continue
                    if (m.phase === 'queued') queuedCnt += 1
                    else runningCnt += 1
                  }
                  if (runningCnt === 0 && queuedCnt === 0) return null
                  return (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-1 text-xs text-sky-100">
                      <Loader2 size={12} className="animate-spin text-sky-300" />
                      <span className="font-mono">
                        执行中 {runningCnt} · 排队等待 {queuedCnt}
                      </span>
                      {queuedCnt > 0 && onCancelQueuedRuns ? (
                        <button
                          type="button"
                          onClick={() => void onCancelQueuedRuns(shotNodeIds)}
                          className="inline-flex h-6 items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-950/70 px-2 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/80"
                          title="取消全部尚在排队等待中的分镜任务并退还积分"
                        >
                          <X size={11} />
                          <span>取消排队 ({queuedCnt})</span>
                        </button>
                      ) : null}
                    </div>
                  )
                })()}
              </div>
            </div>

            {/* Contextual Model Reference-Image Compatibility Notice */}
            {(() => {
              const notices: string[] = []
              if (readyAssetsCount > 0 && !shotImgRefCap.supportsReference) {
                notices.push(
                  `当前分镜生图模型「${selectedShotImgModel?.name || shotImgModelCode}」不支持传入参考图，生图时不会带入已生成的 @资产 图片（仅按文字描述生图）；建议切换标注「支持参考图」的模型。`,
                )
              }
              if (videoChainMode === 'from_keyframe' && !shotVidRefCap.supportsFirstFrame) {
                notices.push(
                  `当前分镜视频模型「${selectedShotVidModel?.name || shotVidModelCode}」仅支持纯文生视频，不支持基于分镜首帧图生视频，请切换支持「首帧」的视频模型。`,
                )
              } else if (
                videoChainMode === 'direct_text' &&
                readyAssetsCount > 0 &&
                !shotVidRefCap.supportsMultiAssetRef
              ) {
                notices.push(
                  `当前视频模型「${selectedShotVidModel?.name || shotVidModelCode}」仅支持单张首帧图、不支持多资产参考直出视频；在「不生分镜图 · 直接生视频」模式下不会带入 @资产 图。如需带入 @资产 图，请改选标注「首帧 + 多资产参考」的模型（如 HappyWan / Seedance 2.x / MiniMax H3），或切换为「基于已出分镜图生视频」。`,
                )
              }
              if (notices.length === 0) return null
              return (
                <div className="flex flex-col gap-1 border-b border-amber-400/20 bg-amber-500/[0.08] px-5 py-2.5 text-xs text-amber-100 lg:px-8 2xl:px-10">
                  {notices.map((msg, ni) => (
                    <div key={ni} className="flex items-start gap-2">
                      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-300" />
                      <span>{msg}</span>
                    </div>
                  ))}
                </div>
              )
            })()}

            {/* Main Scrollable Full-Width Workspace */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 lg:px-8 2xl:px-10">
              {script.shots.length === 0 ? (
                <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-[#13151b] p-10 text-center">
                  <Clapperboard size={34} strokeWidth={1.4} className="mb-3 text-zinc-400" />
                  <h3 className="text-base font-semibold text-zinc-100">当前脚本暂无分镜镜头</h3>
                  <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-zinc-400">
                    点击右上角「AI 剧本分镜生成器」由大模型一键拆解完整分镜头，或直接手动创建第一条镜头。
                  </p>
                  <div className="mt-5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setAiGeneratorOpen(true)}
                      className="inline-flex h-10 items-center gap-2 rounded-xl bg-zinc-100 px-5 text-sm font-semibold text-zinc-950 hover:bg-white"
                    >
                      <Wand2 size={15} />
                      <span>唤出 AI 剧本分镜生成器</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => insertShotBelow(-1)}
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/14 bg-white/[0.05] px-5 text-sm font-medium text-zinc-200 hover:bg-white/[0.1]"
                    >
                      <Plus size={15} />
                      <span>手动新建第 1 镜</span>
                    </button>
                  </div>
                </div>
              ) : viewMode === 'table' ? (
                /* =============================================================
                 * VIEW A: FULL-VIEWPORT-WIDTH PRODUCTION STORYBOARD TABLE
                 * =========================================================== */
                <div className="w-full overflow-x-auto rounded-2xl border border-white/10 bg-[#14161c]">
                  <table className="w-full min-w-[1220px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-white/[0.08] bg-[#181b22] text-[13px] font-semibold text-zinc-300">
                        <th className="w-[126px] px-4 py-3.5">镜号 / 拖拽排序</th>
                        <th className="w-[240px] px-4 py-3.5">规格 · 景别 · 运镜 · 光影音效</th>
                        <th className="min-w-[300px] px-4 py-3.5">
                          画面描述 & 对白旁白（@资产引用）
                        </th>
                        <th className="min-w-[300px] px-4 py-3.5">
                          合成提示词（画面 & 视频运动）
                        </th>
                        <th className="w-[330px] px-4 py-3.5">分镜成品预览 & 执行</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.07]">
                      {pagedShots.map((shot) => {
                        const globalIdx = script.shots.findIndex((x) => x.id === shot.id)
                        const isDragOver = dragOverShotId === shot.id && draggedShotId !== shot.id
                        return (
                          <tr
                            key={shot.id}
                            data-storyboard-shot-card={shot.shot_number}
                            draggable
                            onDragStart={(e) => {
                              setDraggedShotId(shot.id)
                              e.dataTransfer.effectAllowed = 'move'
                              e.dataTransfer.setData('text/plain', shot.id)
                            }}
                            onDragOver={(e) => {
                              e.preventDefault()
                              if (dragOverShotId !== shot.id) setDragOverShotId(shot.id)
                            }}
                            onDragLeave={() => {
                              if (dragOverShotId === shot.id) setDragOverShotId(null)
                            }}
                            onDrop={(e) => {
                              e.preventDefault()
                              const fromId = draggedShotId || e.dataTransfer.getData('text/plain')
                              setDraggedShotId(null)
                              setDragOverShotId(null)
                              if (fromId) reorderShotByIds(fromId, shot.id)
                            }}
                            onDragEnd={() => {
                              setDraggedShotId(null)
                              setDragOverShotId(null)
                            }}
                            className={cn(
                              'align-top transition-colors hover:bg-white/[0.015]',
                              draggedShotId === shot.id && 'opacity-45',
                              isDragOver && 'bg-white/[0.06] outline outline-2 outline-zinc-300',
                            )}
                          >
                            {/* Col 1: Drag Handle, Shot #, Position Jump, Insert, Delete */}
                            <td className="px-4 py-4">
                              <div className="flex flex-col gap-2.5">
                                <div className="flex items-center gap-2">
                                  <span
                                    title="按住上下拖拽调整镜头顺序"
                                    className="cursor-grab rounded-lg p-1 text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200 active:cursor-grabbing"
                                  >
                                    <GripVertical size={16} />
                                  </span>
                                  <span className="font-mono text-base font-bold text-zinc-100">
                                    #{String(shot.shot_number).padStart(2, '0')}
                                  </span>
                                </div>

                                <label className="space-y-1 text-xs text-zinc-400">
                                  <span>移至位置</span>
                                  <select
                                    aria-label={`移动第 ${shot.shot_number} 镜位置`}
                                    value={shot.shot_number}
                                    onChange={(e) =>
                                      moveShotToPosition(shot.id, Number(e.target.value))
                                    }
                                    className="h-8 w-full rounded-lg border border-white/10 bg-[#101217] px-2 font-mono text-xs text-zinc-200 focus:outline-none"
                                  >
                                    {script.shots.map((opt) => (
                                      <option
                                        key={opt.id}
                                        value={opt.shot_number}
                                        className="bg-[#181b22]"
                                      >
                                        第 {opt.shot_number} 镜
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <div className="flex items-center gap-1 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => insertShotBelow(globalIdx)}
                                    title="在此镜头下方插入新镜头"
                                    className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs text-zinc-300 hover:bg-white/[0.1]"
                                  >
                                    <Plus size={12} />
                                    <span>插入</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteShot(shot.id)}
                                    title="删除该镜头"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            </td>

                            {/* Col 2: Duration, Shot Size, Camera Movement, Lighting, Sound */}
                            <td className="space-y-2.5 px-4 py-4">
                              <div className="grid grid-cols-2 gap-2">
                                <label className="space-y-1">
                                  <span className="text-xs text-zinc-400">时长 (秒)</span>
                                  <select
                                    value={
                                      supportedVidDurations.includes(shot.duration_sec)
                                        ? shot.duration_sec
                                        : supportedVidDurations[0]
                                    }
                                    onChange={(e) =>
                                      updateSingleShot(shot.id, {
                                        duration_sec: Number(e.target.value) || 5,
                                      })
                                    }
                                    className="h-9 w-full rounded-lg border border-white/10 bg-[#101217] px-2.5 font-mono text-[13px] text-zinc-100 focus:outline-none"
                                  >
                                    {supportedVidDurations.map((d) => (
                                      <option key={d} value={d} className="bg-[#181b22]">
                                        {d} 秒
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label className="space-y-1">
                                  <span className="text-xs text-zinc-400">景别</span>
                                  <select
                                    value={shot.shot_size}
                                    onChange={(e) =>
                                      updateSingleShot(shot.id, { shot_size: e.target.value })
                                    }
                                    className="h-9 w-full rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13px] text-zinc-100 focus:outline-none"
                                  >
                                    {STANDARD_SHOT_SIZES.map((sz) => (
                                      <option key={sz} value={sz} className="bg-[#181b22]">
                                        {sz}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              </div>

                              <label className="block space-y-1">
                                <span className="text-xs text-zinc-400">镜头运镜</span>
                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    value={shot.camera_movement}
                                    onChange={(e) =>
                                      updateSingleShot(shot.id, {
                                        camera_movement: e.target.value,
                                      })
                                    }
                                    className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13px] text-zinc-100 focus:outline-none"
                                  />
                                  <select
                                    aria-label="快捷选择运镜"
                                    value=""
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        updateSingleShot(shot.id, {
                                          camera_movement: e.target.value,
                                        })
                                      }
                                    }}
                                    className="h-9 w-20 rounded-lg border border-white/10 bg-[#101217] px-1.5 text-xs text-zinc-300 focus:outline-none"
                                  >
                                    <option value="">预设</option>
                                    {CAMERA_MOVEMENT_PRESETS.map((mv) => (
                                      <option key={mv} value={mv} className="bg-[#181b22]">
                                        {mv}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </label>

                              <label className="block space-y-1">
                                <span className="text-xs text-zinc-400">光影氛围</span>
                                <input
                                  type="text"
                                  value={shot.lighting_mood}
                                  onChange={(e) =>
                                    updateSingleShot(shot.id, { lighting_mood: e.target.value })
                                  }
                                  placeholder="如：冷蓝雨夜配暖灯侧逆光"
                                  className="h-9 w-full rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                                />
                              </label>

                              <label className="block space-y-1">
                                <span className="text-xs text-zinc-400">音效设计</span>
                                <input
                                  type="text"
                                  value={shot.sound_effects}
                                  onChange={(e) =>
                                    updateSingleShot(shot.id, { sound_effects: e.target.value })
                                  }
                                  placeholder="如：屋檐滴水声、低沉弦乐"
                                  className="h-9 w-full rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                                />
                              </label>
                            </td>

                            {/* Col 3: Visual Description (@Variables) & Dialogue/Voiceover */}
                            <td className="space-y-2.5 px-4 py-4">
                              <div className="relative space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-medium text-zinc-400">
                                    画面描述（输入 @ 引用角色/场景/道具）
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveMentionShotId((cur) =>
                                        cur === shot.id ? null : shot.id,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-xs text-zinc-200 hover:bg-white/[0.1]"
                                  >
                                    <AtSign size={11} />
                                    <span>插入 @变量</span>
                                  </button>
                                </div>

                                {activeMentionShotId === shot.id ? (
                                  <div className="absolute top-7 right-0 z-20 w-64 rounded-xl border border-white/16 bg-[#1b1e26] p-2.5 shadow-2xl">
                                    <div className="mb-1.5 text-xs text-zinc-400">
                                      点击插入已识别的 @资产变量：
                                    </div>
                                    {script.assets.length === 0 ? (
                                      <p className="text-xs text-zinc-400">
                                        直接在描述中输入 <code>@名称</code> 即可自动创建资产变量
                                      </p>
                                    ) : (
                                      <div className="flex flex-wrap gap-1.5">
                                        {script.assets.map((a) => (
                                          <button
                                            key={a.id}
                                            type="button"
                                            onClick={() => {
                                              updateSingleShot(shot.id, {
                                                visual_description:
                                                  `${shot.visual_description} @${a.name} `.trimStart(),
                                              })
                                              setActiveMentionShotId(null)
                                            }}
                                            className="rounded-lg border border-white/12 bg-white/[0.06] px-2 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-100 hover:text-zinc-950"
                                          >
                                            @{a.name}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ) : null}

                                <textarea
                                  rows={5}
                                  value={shot.visual_description}
                                  onChange={(e) => {
                                    const val = e.target.value
                                    updateSingleShot(shot.id, { visual_description: val })
                                    if (val.endsWith('@') && script.assets.length > 0) {
                                      setActiveMentionShotId(shot.id)
                                    }
                                  }}
                                  placeholder="描述本镜人物动作、景深构图与环境细节，使用 @名称 关联资产…"
                                  className="studio-borderless-textarea w-full rounded-xl border border-white/10 bg-[#101217] p-3 text-[13.5px] leading-relaxed text-zinc-100 placeholder:text-zinc-500"
                                />
                              </div>

                              <label className="block space-y-1">
                                <span className="text-xs text-zinc-400">对白 / 旁白</span>
                                <input
                                  type="text"
                                  value={shot.dialogue_voiceover}
                                  onChange={(e) =>
                                    updateSingleShot(shot.id, {
                                      dialogue_voiceover: e.target.value,
                                    })
                                  }
                                  placeholder="如：@林默：星轨动了。"
                                  className="h-9 w-full rounded-lg border border-white/10 bg-[#101217] px-3 text-[13.5px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                                />
                              </label>

                              {renderShotReferenceBindings(shot)}
                            </td>

                            {/* Col 4: Unified Composite Prompts (Image Final Prompt + Video Motion Prompt) */}
                            <td className="space-y-2.5 px-4 py-4">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium text-zinc-400">
                                  分镜画面提示词（最终生图 Prompt）
                                </span>
                                <button
                                  type="button"
                                  disabled={
                                    synthesizingShotId === shot.id ||
                                    !shot.visual_description.trim()
                                  }
                                  onClick={() => void handleSynthesizePrompts('template', shot.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-xs text-zinc-200 hover:bg-white/[0.1] disabled:opacity-40"
                                >
                                  {synthesizingShotId === shot.id ? (
                                    <Loader2 size={11} className="animate-spin" />
                                  ) : (
                                    <RefreshCw size={11} />
                                  )}
                                  <span>单镜刷新合成</span>
                                </button>
                              </div>

                              <textarea
                                rows={3}
                                value={shot.final_prompt}
                                onChange={(e) =>
                                  updateSingleShot(shot.id, { final_prompt: e.target.value })
                                }
                                placeholder="生图最终提示词（关联 @资产后点击合成提示词自动生成，也可直接修改）…"
                                className="studio-borderless-textarea w-full rounded-xl border border-white/10 bg-[#101217] p-3 text-[13px] leading-relaxed text-zinc-100 placeholder:text-zinc-500"
                              />

                              <label className="block space-y-1">
                                <span className="text-xs font-medium text-zinc-400">
                                  视频运动提示词（生视频 Prompt）
                                </span>
                                <textarea
                                  rows={3}
                                  value={shot.video_motion_prompt}
                                  onChange={(e) =>
                                    updateSingleShot(shot.id, {
                                      video_motion_prompt: e.target.value,
                                    })
                                  }
                                  placeholder="视频运镜与动态调度提示词…"
                                  className="studio-borderless-textarea w-full rounded-xl border border-white/10 bg-[#101217] p-3 text-[13px] leading-relaxed text-zinc-100 placeholder:text-zinc-500"
                                />
                              </label>
                            </td>

                            {/* Col 5: Live Finished Keyframe & Video Preview Slots + Single-Shot Run */}
                            <td className="px-4 py-4">{renderShotFinishedMediaSlots(shot)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* =============================================================
                 * VIEW B: RESPONSIVE 2-COLUMN / ULTRAWIDE 3-COLUMN CARD GRID
                 * =========================================================== */
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:grid-cols-3">
                  {pagedShots.map((shot) => {
                    const globalIdx = script.shots.findIndex((x) => x.id === shot.id)
                    const isDragOver = dragOverShotId === shot.id && draggedShotId !== shot.id
                    return (
                      <article
                        key={shot.id}
                        data-storyboard-shot-card={shot.shot_number}
                        draggable
                        onDragStart={(e) => {
                          setDraggedShotId(shot.id)
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', shot.id)
                        }}
                        onDragOver={(e) => {
                          e.preventDefault()
                          if (dragOverShotId !== shot.id) setDragOverShotId(shot.id)
                        }}
                        onDragLeave={() => {
                          if (dragOverShotId === shot.id) setDragOverShotId(null)
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          const fromId = draggedShotId || e.dataTransfer.getData('text/plain')
                          setDraggedShotId(null)
                          setDragOverShotId(null)
                          if (fromId) reorderShotByIds(fromId, shot.id)
                        }}
                        onDragEnd={() => {
                          setDraggedShotId(null)
                          setDragOverShotId(null)
                        }}
                        className={cn(
                          'flex flex-col justify-between gap-3.5 rounded-2xl border border-white/10 bg-[#14161c] p-4 transition',
                          draggedShotId === shot.id && 'opacity-45',
                          isDragOver && 'border-zinc-200 ring-2 ring-zinc-200/40',
                        )}
                      >
                        {/* Card Top Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                          <div className="flex items-center gap-2">
                            <span
                              title="拖拽调整镜头顺序"
                              className="cursor-grab rounded-lg p-1 text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200 active:cursor-grabbing"
                            >
                              <GripVertical size={16} />
                            </span>
                            <span className="font-mono text-base font-bold text-zinc-100">
                              #{String(shot.shot_number).padStart(2, '0')}
                            </span>

                            <select
                              value={
                                supportedVidDurations.includes(shot.duration_sec)
                                  ? shot.duration_sec
                                  : supportedVidDurations[0]
                              }
                              onChange={(e) =>
                                updateSingleShot(shot.id, {
                                  duration_sec: Number(e.target.value) || 5,
                                })
                              }
                              className="h-8 rounded-lg border border-white/10 bg-[#101217] px-2 font-mono text-xs text-zinc-200 focus:outline-none"
                            >
                              {supportedVidDurations.map((d) => (
                                <option key={d} value={d} className="bg-[#181b22]">
                                  {d}s
                                </option>
                              ))}
                            </select>

                            <select
                              value={shot.shot_size}
                              onChange={(e) =>
                                updateSingleShot(shot.id, { shot_size: e.target.value })
                              }
                              className="h-8 rounded-lg border border-white/10 bg-[#101217] px-2 text-xs text-zinc-200 focus:outline-none"
                            >
                              {STANDARD_SHOT_SIZES.map((sz) => (
                                <option key={sz} value={sz} className="bg-[#181b22]">
                                  {sz}
                                </option>
                              ))}
                            </select>

                            <select
                              value={shot.camera_movement}
                              onChange={(e) =>
                                updateSingleShot(shot.id, { camera_movement: e.target.value })
                              }
                              className="h-8 rounded-lg border border-white/10 bg-[#101217] px-2 text-xs text-zinc-200 focus:outline-none"
                            >
                              {CAMERA_MOVEMENT_PRESETS.map((mv) => (
                                <option key={mv} value={mv} className="bg-[#181b22]">
                                  {mv}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-center gap-1">
                            <select
                              aria-label="移至镜号"
                              value={shot.shot_number}
                              onChange={(e) =>
                                moveShotToPosition(shot.id, Number(e.target.value))
                              }
                              className="h-7 rounded-lg border border-white/10 bg-[#101217] px-1.5 font-mono text-xs text-zinc-300 focus:outline-none"
                            >
                              {script.shots.map((opt) => (
                                <option
                                  key={opt.id}
                                  value={opt.shot_number}
                                  className="bg-[#181b22]"
                                >
                                  移至 #{opt.shot_number}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => insertShotBelow(globalIdx)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs text-zinc-300 hover:bg-white/[0.1]"
                            >
                              <Plus size={12} />
                              <span>插入</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteShot(shot.id)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {/* Finished Keyframe & Video Preview Slots */}
                        {renderShotFinishedMediaSlots(shot)}

                        {/* Description & Fields */}
                        <div className="space-y-2.5">
                          <textarea
                            rows={3}
                            value={shot.visual_description}
                            onChange={(e) =>
                              updateSingleShot(shot.id, { visual_description: e.target.value })
                            }
                            placeholder="画面描述（支持 @角色 / @场景 / @道具）…"
                            className="studio-borderless-textarea w-full rounded-xl border border-white/10 bg-[#101217] p-3 text-[13.5px] leading-relaxed text-zinc-100 placeholder:text-zinc-500"
                          />

                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={shot.lighting_mood}
                              onChange={(e) =>
                                updateSingleShot(shot.id, { lighting_mood: e.target.value })
                              }
                              placeholder="光影氛围"
                              className="h-8.5 rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                            />
                            <input
                              type="text"
                              value={shot.sound_effects}
                              onChange={(e) =>
                                updateSingleShot(shot.id, { sound_effects: e.target.value })
                              }
                              placeholder="音效设计"
                              className="h-8.5 rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                            />
                          </div>

                          <input
                            type="text"
                            value={shot.dialogue_voiceover}
                            onChange={(e) =>
                              updateSingleShot(shot.id, { dialogue_voiceover: e.target.value })
                            }
                            placeholder="对白 / 旁白"
                            className="h-8.5 w-full rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                          />

                          {renderShotReferenceBindings(shot)}

                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between text-xs text-zinc-400">
                              <span>最终合成提示词（画面 / 视频）</span>
                              <button
                                type="button"
                                onClick={() => void handleSynthesizePrompts('template', shot.id)}
                                className="text-zinc-300 hover:text-white"
                              >
                                刷新合成
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={shot.final_prompt}
                              onChange={(e) =>
                                updateSingleShot(shot.id, { final_prompt: e.target.value })
                              }
                              placeholder="分镜画面最终提示词…"
                              className="studio-borderless-textarea w-full rounded-xl border border-white/10 bg-[#101217] p-2.5 text-[12.5px] leading-relaxed text-zinc-200 placeholder:text-zinc-500"
                            />
                            <textarea
                              rows={2}
                              value={shot.video_motion_prompt}
                              onChange={(e) =>
                                updateSingleShot(shot.id, { video_motion_prompt: e.target.value })
                              }
                              placeholder="视频运动提示词…"
                              className="studio-borderless-textarea w-full rounded-xl border border-white/10 bg-[#101217] p-2.5 text-[12.5px] leading-relaxed text-zinc-200 placeholder:text-zinc-500"
                            />
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Bottom Full-Width Pagination & Quick Status Footer */}
            {filteredShots.length > 0 ? (
              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#13151b] px-5 py-3 lg:px-8 2xl:px-10">
                <div className="flex items-center gap-3 text-[13px] text-zinc-400">
                  <span>
                    显示第 {(safePage - 1) * pageSize + 1}–
                    {Math.min(filteredShots.length, safePage * pageSize)} 镜（共{' '}
                    {filteredShots.length} 镜）
                  </span>
                  <select
                    aria-label="每页展示镜头数"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value) || 12)
                      setPage(1)
                    }}
                    className="h-8 rounded-lg border border-white/10 bg-[#0e1014] px-2.5 text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value={8}>8 镜 / 页</option>
                    <option value={12}>12 镜 / 页</option>
                    <option value={24}>24 镜 / 页</option>
                    <option value={100}>全部展示</option>
                  </select>
                </div>

                {totalPages > 1 ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-zinc-200 hover:bg-white/[0.1] disabled:opacity-35"
                    >
                      <ChevronLeft size={14} />
                      <span>上一页</span>
                    </button>
                    <span className="px-2 font-mono text-xs text-zinc-300">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-zinc-200 hover:bg-white/[0.1] disabled:opacity-35"
                    >
                      <span>下一页</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                ) : null}
              </footer>
            ) : null}
          </div>
        ) : null}

        {/* =================================================================
         * TAB 2: FULL-WIDTH `@` ASSET PREPARATION & LIGHTBOX PREVIEW
         * =============================================================== */}
        {script.step === 2 ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 lg:px-8 2xl:px-10">
            <div className="w-full space-y-6">
              {/* Top Batch Asset Generation Bar */}
              <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#14161c] p-5">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-zinc-100">
                    @资源变量设定与一键生成（角色 · 场景 · 道具）
                  </h3>
                  <p className="text-[13px] text-zinc-400">
                    生成的设定图会自动同步到画布并建立指向本剧本的引用连线；点击任意已生成图片可打开全屏大图预览。
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={assetModelCode}
                    onChange={(e) => onUpdateScript({ asset_model_code: e.target.value })}
                    className="h-9 rounded-xl border border-white/12 bg-[#0e1014] px-3 text-[13px] text-zinc-100 focus:outline-none"
                  >
                    {(imgCap?.model_groups ?? []).map((m) => (
                      <option key={m.code} value={m.code} className="bg-[#181b22]">
                        {m.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={assetAspectRatio}
                    onChange={(e) => onUpdateScript({ asset_aspect_ratio: e.target.value })}
                    className="h-9 rounded-xl border border-white/12 bg-[#0e1014] px-3 font-mono text-[13px] text-zinc-100 focus:outline-none"
                  >
                    {['1:1', '16:9', '9:16', '3:4', '4:3'].map((r) => (
                      <option key={r} value={r} className="bg-[#181b22]">
                        {r}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    data-storyboard-batch-generate-assets
                    disabled={ungeneratedAssets.length === 0 || extractingAssets}
                    onClick={() =>
                      void onBatchGenerateAssetsOnCanvas(
                        ungeneratedAssets,
                        assetModelCode,
                        assetAspectRatio,
                      )
                    }
                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-zinc-100 px-4 text-[13px] font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-40"
                  >
                    <ImageIcon size={14} />
                    <span>一键生成全部待生成资产 ({ungeneratedAssets.length})</span>
                  </button>

                  {(() => {
                    const assetNodeIds = script.assets
                      .map((a) => a.canvas_node_id)
                      .filter((x): x is string => Boolean(x))
                    const queuedAssetNodes = assetNodeIds.filter(
                      (nid) => shotMediaByNodeId[nid]?.isRunning && shotMediaByNodeId[nid]?.phase === 'queued',
                    )
                    if (queuedAssetNodes.length === 0 || !onCancelQueuedRuns) return null
                    return (
                      <button
                        type="button"
                        onClick={() => void onCancelQueuedRuns(assetNodeIds)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-950/60 px-3.5 text-[13px] font-semibold text-rose-200 hover:bg-rose-900/75"
                      >
                        <X size={13} />
                        <span>取消排队资产 ({queuedAssetNodes.length})</span>
                      </button>
                    )
                  })()}
                </div>
              </section>

              {/* Categorized Full-Width Grids: 1. 角色, 2. 场景, 3. 道具 */}
              {(
                [
                  { key: 'character', title: '角色设定', icon: User },
                  { key: 'scene', title: '场景设定', icon: MapPin },
                  { key: 'prop', title: '道具设定', icon: Package },
                ] as const
              ).map((cat) => {
                const items = script.assets.filter((a) => a.category === cat.key)
                const CatIcon = cat.icon
                return (
                  <section key={cat.key} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                        <CatIcon size={15} className="text-zinc-300" />
                        <span>
                          {cat.title} ({items.length})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const newAsset: StoryboardAsset = {
                            id: `asset_${crypto.randomUUID().slice(0, 6)}`,
                            name: `新${cat.title.slice(0, 2)}${items.length + 1}`,
                            category: cat.key,
                            description: '',
                          }
                          onUpdateScript({ assets: [...script.assets, newAsset] })
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs text-zinc-200 hover:bg-white/[0.1]"
                      >
                        <Plus size={13} />
                        <span>新增{cat.title.slice(0, 2)}</span>
                      </button>
                    </div>

                    {items.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-5 text-[13px] text-zinc-500">
                        暂无{cat.title}（在分镜描述中输入 <code>@名称</code> 将自动识别，或点击右上角手动新增）。
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                        {items.map((asset) => {
                          const thumb = asset.asset_id ? assetThumbsById[asset.asset_id] : ''
                          const fullUrl = asset.asset_id
                            ? assetFullUrlsById[asset.asset_id] || thumb
                            : ''
                          const assetLiveMedia = asset.canvas_node_id
                            ? shotMediaByNodeId[asset.canvas_node_id]
                            : undefined
                          const isGenerating =
                            generatingAssetIds.has(asset.id) || Boolean(assetLiveMedia?.isRunning)
                          return (
                            <div
                              key={asset.id}
                              data-storyboard-asset-card={asset.name}
                              className="flex flex-col justify-between gap-3.5 rounded-2xl border border-white/10 bg-[#14161c] p-4"
                            >
                              {/* Preview Area (Clickable Fullscreen Lightbox when generated!) */}
                              <div className="relative h-48 w-full overflow-hidden rounded-xl border border-white/[0.07] bg-[#0e1014]">
                                {thumb ? (
                                  <button
                                    type="button"
                                    data-storyboard-preview-asset={asset.name}
                                    onClick={() =>
                                      onPreviewMedia({
                                        id: asset.asset_id!,
                                        url: fullUrl || thumb,
                                        title: `@${asset.name}（${cat.title}）`,
                                        subtitle: asset.description,
                                        mediaType: 'image',
                                      })
                                    }
                                    className="group relative h-full w-full text-left"
                                    title="点击查看大图预览"
                                  >
                                    <img
                                      src={thumb}
                                      alt={asset.name}
                                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                                    />
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 transition group-hover:bg-black/35">
                                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-black/80 px-3 py-1.5 text-xs font-medium text-zinc-100 opacity-0 backdrop-blur-md transition group-hover:opacity-100">
                                        <Maximize2 size={13} />
                                        <span>点击预览大图</span>
                                      </span>
                                    </span>
                                  </button>
                                ) : (
                                  <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center text-zinc-500">
                                    {isGenerating ? (
                                      <>
                                        <Loader2
                                          size={22}
                                          className={cn(
                                            'animate-spin',
                                            assetLiveMedia?.phase === 'queued'
                                              ? 'text-sky-300'
                                              : 'text-zinc-200',
                                          )}
                                        />
                                        <span
                                          className={cn(
                                            'font-mono text-xs',
                                            assetLiveMedia?.phase === 'queued'
                                              ? 'text-sky-200'
                                              : 'text-zinc-300',
                                          )}
                                        >
                                          {assetLiveMedia?.badgeLabel || '正在画布生成并自动连线…'}
                                        </span>
                                        {assetLiveMedia?.phase === 'queued' ? (
                                          <span className="text-[11px] text-zinc-400">
                                            排队等待中 · 不占生成超时
                                          </span>
                                        ) : null}
                                        {assetLiveMedia?.canCancel &&
                                        asset.canvas_node_id &&
                                        onCancelNodeRun ? (
                                          <button
                                            type="button"
                                            disabled={assetLiveMedia.isCancelling}
                                            onClick={() =>
                                              void onCancelNodeRun(asset.canvas_node_id!)
                                            }
                                            className="mt-0.5 inline-flex h-6.5 items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-950/65 px-2.5 text-[11px] font-medium text-rose-200 hover:bg-rose-900/75 disabled:opacity-50"
                                          >
                                            <X size={11} />
                                            <span>
                                              {assetLiveMedia.isCancelling ? '取消中…' : '取消排队'}
                                            </span>
                                          </button>
                                        ) : null}
                                      </>
                                    ) : (
                                      <>
                                        <ImageIcon size={24} strokeWidth={1.4} />
                                        <span className="text-xs">待生成设定图</span>
                                      </>
                                    )}
                                  </div>
                                )}

                                <span
                                  className={cn(
                                    'pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium backdrop-blur-md',
                                    asset.asset_id
                                      ? 'bg-black/75 text-emerald-300 ring-1 ring-emerald-400/30'
                                      : assetLiveMedia?.phase === 'queued'
                                        ? 'bg-black/75 text-sky-200 ring-1 ring-sky-400/30'
                                        : 'bg-black/70 text-zinc-300 ring-1 ring-white/15',
                                  )}
                                >
                                  {asset.asset_id ? <CheckCircle2 size={12} /> : null}
                                  <span>
                                    {asset.asset_id
                                      ? '已同步画布并连线'
                                      : assetLiveMedia?.phase === 'queued'
                                        ? '排队等待中'
                                        : isGenerating
                                          ? '生成中'
                                          : '待生成'}
                                  </span>
                                </span>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateScript({
                                      assets: script.assets.filter((x) => x.id !== asset.id),
                                    })
                                  }
                                  title="移除此资产变量"
                                  className="absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/65 text-zinc-400 hover:text-rose-300"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>

                              {/* Editable Name, Category & Description */}
                              <div className="space-y-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-sm font-bold text-zinc-300">
                                    @
                                  </span>
                                  <input
                                    type="text"
                                    value={asset.name}
                                    onChange={(e) =>
                                      onUpdateScript({
                                        assets: script.assets.map((x) =>
                                          x.id === asset.id
                                            ? {
                                                ...x,
                                                name: e.target.value.replace(/^@/, '').trim(),
                                              }
                                            : x,
                                        ),
                                      })
                                    }
                                    className="h-8.5 flex-1 rounded-lg border border-white/10 bg-[#101217] px-2.5 text-[13.5px] font-semibold text-zinc-100 focus:outline-none"
                                  />
                                  <select
                                    value={asset.category}
                                    onChange={(e) =>
                                      onUpdateScript({
                                        assets: script.assets.map((x) =>
                                          x.id === asset.id
                                            ? {
                                                ...x,
                                                category: e.target
                                                  .value as StoryboardAssetCategory,
                                              }
                                            : x,
                                        ),
                                      })
                                    }
                                    className="h-8.5 rounded-lg border border-white/10 bg-[#101217] px-2 text-xs text-zinc-200 focus:outline-none"
                                  >
                                    <option value="character" className="bg-[#181b22]">
                                      角色
                                    </option>
                                    <option value="scene" className="bg-[#181b22]">
                                      场景
                                    </option>
                                    <option value="prop" className="bg-[#181b22]">
                                      道具
                                    </option>
                                  </select>
                                </div>

                                <textarea
                                  rows={3}
                                  value={asset.description}
                                  onChange={(e) =>
                                    onUpdateScript({
                                      assets: script.assets.map((x) =>
                                        x.id === asset.id
                                          ? { ...x, description: e.target.value }
                                          : x,
                                      ),
                                    })
                                  }
                                  placeholder={`输入${cat.title}的外观、服装材质、光影特征描述…`}
                                  className="studio-borderless-textarea w-full rounded-xl border border-white/10 bg-[#101217] p-2.5 text-[13px] leading-relaxed text-zinc-200 placeholder:text-zinc-500"
                                />
                              </div>

                              {/* Asset Generation & Binding Actions */}
                              <div className="space-y-2">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    data-generate-single-asset={asset.name}
                                    disabled={isGenerating}
                                    onClick={() =>
                                      void onGenerateSingleAssetOnCanvas(
                                        asset,
                                        assetModelCode,
                                        assetAspectRatio,
                                      )
                                    }
                                    className="inline-flex h-8.5 flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-3 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-45"
                                  >
                                    {isGenerating ? (
                                      <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                      <ImageIcon size={13} />
                                    )}
                                    <span>{asset.asset_id ? '重新生成设定' : '一键生成'}</span>
                                  </button>

                                  {thumb ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onPreviewMedia({
                                          id: asset.asset_id!,
                                          url: fullUrl || thumb,
                                          title: `@${asset.name}（${cat.title}）`,
                                          subtitle: asset.description,
                                          mediaType: 'image',
                                        })
                                      }
                                      className="inline-flex h-8.5 items-center gap-1 rounded-xl border border-white/12 bg-white/[0.06] px-3 text-xs text-zinc-100 hover:bg-white/[0.12]"
                                    >
                                      <Maximize2 size={12} />
                                      <span>预览</span>
                                    </button>
                                  ) : null}
                                </div>

                                <div className="grid grid-cols-3 gap-1.5 text-xs">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCanvasBindAssetTargetId((cur) =>
                                        cur === asset.id ? null : asset.id,
                                      )
                                    }
                                    className="inline-flex h-7.5 items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white"
                                  >
                                    <Layers size={11} />
                                    <span>画布图片</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenVaultPickerForAsset(asset.id)}
                                    className="inline-flex h-7.5 items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white"
                                  >
                                    <FolderOpen size={11} />
                                    <span>资产库</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      localUploadTargetRef.current = asset.id
                                      fileInputRef.current?.click()
                                    }}
                                    className="inline-flex h-7.5 items-center justify-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white"
                                  >
                                    <Upload size={11} />
                                    <span>本地上传</span>
                                  </button>
                                </div>

                                {canvasBindAssetTargetId === asset.id ? (
                                  <div className="mt-1 max-h-40 overflow-y-auto rounded-xl border border-white/15 bg-[#1b1e26] p-2">
                                    {availableCanvasImages.length === 0 ? (
                                      <p className="text-xs text-zinc-400">
                                        当前画布暂无已生成的图片节点
                                      </p>
                                    ) : (
                                      <div className="space-y-1">
                                        {availableCanvasImages.map((imgOpt) => (
                                          <button
                                            key={imgOpt.nodeId}
                                            type="button"
                                            onClick={() => {
                                              onBindExistingAssetToScript(
                                                asset.id,
                                                imgOpt.assetId,
                                                imgOpt.nodeId,
                                              )
                                              setCanvasBindAssetTargetId(null)
                                            }}
                                            className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left text-xs text-zinc-200 hover:bg-white/10"
                                          >
                                            {imgOpt.thumbUrl ? (
                                              <img
                                                src={imgOpt.thumbUrl}
                                                alt=""
                                                className="h-7 w-7 rounded object-cover"
                                              />
                                            ) : null}
                                            <span className="truncate">{imgOpt.title}</span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </section>
                )
              })}

              <div className="flex items-center justify-end pt-2">
                <button
                  type="button"
                  onClick={() => onUpdateScript({ step: 1 })}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-zinc-100 px-5 text-[13px] font-semibold text-zinc-950 hover:bg-white"
                >
                  <span>完成资产准备，返回分镜总表投产 →</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </OverlayPortal>
  )
}
