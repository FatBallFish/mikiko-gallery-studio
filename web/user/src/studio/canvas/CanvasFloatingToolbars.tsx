import React, { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Camera,
  ChevronDown,
  Clapperboard,
  Columns3,
  Copy,
  Download,
  Eye,
  Film,
  FolderPlus,
  Grid2X2,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Maximize2,
  Palette,
  Play,
  Rows3,
  Scissors,
  Sparkles,
  StickyNote,
  Trash2,
  Ungroup,
  Wand2,
  ZoomIn,
} from 'lucide-react'
import { cn } from '../../../../shared/classnames'
import { GROUP_COLOR_PRESETS, type GroupColorKey } from './canvasEngineMath'

export const MULTI_ANGLE_PRESETS = [
  { id: 'three-view', label: '标准角色三视图', promptSuffix: '，保持主体一致，生成正视图、侧视图、背视图标准设定三视图，纯净中性背景' },
  { id: 'low-hero', label: '低机位仰视特写', promptSuffix: '，保持主体与服装材质一致，切换为低机位广角仰拍英雄视角，戏剧化体积光' },
  { id: 'bird-eye', label: '高空俯视鸟瞰', promptSuffix: '，保持场景与主体一致，切换为高空俯视鸟瞰全景镜头，展现空间纵深' },
  { id: 'macro-side', label: '侧面近景浅景深', promptSuffix: '，保持主体一致，45度侧面电影近景特写，85mm大光圈浅景深虚化' },
  { id: 'over-shoulder', label: '过肩电影叙事镜头', promptSuffix: '，保持主体与环境一致，切换为电影过肩叙事构图，自然景深层次' },
]

export const SPLIT_STYLE_PRESETS = [
  { id: 'grid-2x2', label: '四宫格连续分镜 (2×2)', promptSuffix: '，扩展为 2×2 四宫格连续电影分镜画面，展现动作与情绪递进，色调统一' },
  { id: 'grid-3x3', label: '九宫格多表情设定 (3×3)', promptSuffix: '，生成 3×3 九宫格不同微表情与姿态设定表，保持人物五官与服饰严格一致' },
  { id: 'style-cyber', label: '赛博霓虹光影转绘', promptSuffix: '，保留构图结构，重绘为高对比赛博朋克霓虹雨夜质感，青橙冷暖反射' },
  { id: 'style-film', label: '柯达 35mm 胶片质感', promptSuffix: '，保留主体构图，转换为 Kodak Portra 400 35mm 电影胶片颗粒与暖调色彩' },
  { id: 'style-anime', label: '新海诚动画电影风', promptSuffix: '，保留画面构图，转绘为高精细日系剧场版动画美术风格，通透云层与光斑' },
]

/**
 * 1. CompletedNodeFloatingToolbar
 *
 * LibTV-style crisp horizontal action pill bar floating directly above a selected completed Image or Video node.
 * Rendered in screen-space HUD coordinates so font & icon sizes remain 100% constant at any canvas zoom!
 */
export function CompletedNodeFloatingToolbar({
  screenX,
  screenY,
  mediaType,
  onAiAssistBranch,
  onEditElement,
  onUpscaleHd,
  onMultiAngle,
  onGridOrStyleSplit,
  onToVideoFirstFrame,
  onOpenInspector,
  onDownload,
  onOpenLightbox,
  onDelete,
}: {
  screenX: number
  screenY: number
  mediaType: 'image' | 'video'
  onAiAssistBranch: () => void
  onEditElement: () => void
  onUpscaleHd: () => void
  onMultiAngle: (promptSuffix: string, label: string) => void
  onGridOrStyleSplit: (promptSuffix: string, label: string) => void
  onToVideoFirstFrame: () => void
  onOpenInspector: () => void
  onDownload: () => void
  onOpenLightbox: () => void
  onDelete: () => void
}) {
  const [openMenu, setOpenMenu] = useState<null | 'angle' | 'split'>(null)

  const clampedLeft = Math.max(24, Math.min(window.innerWidth - 24, screenX))
  const clampedTop = Math.max(64, screenY - 14)

  return (
    <div
      data-canvas-hud
      data-completed-node-toolbar
      style={{
        left: clampedLeft,
        top: clampedTop,
        transform: 'translate(-50%, -100%)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed z-40 flex items-center gap-1 rounded-2xl border border-white/15 bg-[#181a20]/95 px-2 py-1.5 text-xs text-zinc-100 shadow-[0_16px_44px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
    >
      {/* 1. Agent / AI 辅助创作 */}
      <button
        type="button"
        onClick={onAiAssistBranch}
        className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 font-semibold text-cyan-300 transition-colors hover:bg-white/10"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-tr from-emerald-300 via-cyan-400 to-blue-500 shadow-[0_0_10px_#22d3ee]" />
        <span>AI 辅助推演</span>
      </button>

      <span className="h-4 w-px bg-white/12" />

      {mediaType === 'image' ? (
        <>
          {/* 2. 元素编辑 */}
          <button
            type="button"
            onClick={onEditElement}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 font-medium text-zinc-100 transition-colors hover:bg-white/10"
          >
            <Wand2 size={13} className="text-amber-300" />
            <span>元素编辑</span>
          </button>

          {/* 3. 变高清 */}
          <button
            type="button"
            onClick={onUpscaleHd}
            className="inline-flex h-8 items-center gap-1 rounded-xl px-2.5 font-medium text-zinc-100 transition-colors hover:bg-white/10"
          >
            <Sparkles size={13} className="text-amber-300" />
            <span>变高清</span>
          </button>

          {/* 4. 多角度 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'angle' ? null : 'angle'))}
              className={cn(
                'inline-flex h-8 items-center gap-1 rounded-xl px-2.5 font-medium transition-colors hover:bg-white/10',
                openMenu === 'angle' ? 'bg-white/12 text-amber-300' : 'text-zinc-100',
              )}
            >
              <Camera size={13} />
              <span>多角度</span>
              <ChevronDown size={12} className="opacity-70" />
            </button>

            <AnimatePresence>
              {openMenu === 'angle' ? (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute top-full left-0 z-50 mt-2 w-48 rounded-2xl border border-white/15 bg-[#1b1d24] p-1.5 shadow-2xl"
                >
                  {MULTI_ANGLE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null)
                        onMultiAngle(p.promptSuffix, p.label)
                      }}
                      className="flex w-full items-center rounded-xl px-3 py-2 text-left text-xs text-zinc-200 hover:bg-white/10 hover:text-white"
                    >
                      {p.label}
                    </button>
                  ))}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {/* 5. 宫格 / 风格切分 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'split' ? null : 'split'))}
              className={cn(
                'inline-flex h-8 items-center gap-1 rounded-xl px-2.5 font-medium transition-colors hover:bg-white/10',
                openMenu === 'split' ? 'bg-white/12 text-amber-300' : 'text-zinc-100',
              )}
            >
              <Grid2X2 size={13} />
              <span>风格切分</span>
              <ChevronDown size={12} className="opacity-70" />
            </button>

            <AnimatePresence>
              {openMenu === 'split' ? (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute top-full left-0 z-50 mt-2 w-52 rounded-2xl border border-white/15 bg-[#1b1d24] p-1.5 shadow-2xl"
                >
                  {SPLIT_STYLE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setOpenMenu(null)
                        onGridOrStyleSplit(p.promptSuffix, p.label)
                      }}
                      className="flex w-full items-center rounded-xl px-3 py-2 text-left text-xs text-zinc-200 hover:bg-white/10 hover:text-white"
                    >
                      {p.label}
                    </button>
                  ))}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {/* 6. 转视频 */}
          <button
            type="button"
            onClick={onToVideoFirstFrame}
            className="inline-flex h-8 items-center gap-1 rounded-xl px-2.5 font-medium text-cyan-300 transition-colors hover:bg-white/10"
          >
            <Film size={13} />
            <span>转视频</span>
          </button>

          <span className="h-4 w-px bg-white/12" />
        </>
      ) : null}

      {/* Right Action Cluster: 预览 · 详情 · 下载 · 删除 */}
      <button
        type="button"
        data-toolbar-open-preview
        title="全屏高清预览（播放完整视频与声音）"
        aria-label="全屏高清预览"
        onClick={onOpenLightbox}
        className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-white/[0.08] px-2.5 font-semibold text-zinc-100 hover:bg-white/15"
      >
        <Maximize2 size={13} />
        <span>预览</span>
      </button>
      <button
        type="button"
        title="查看生成参数详情"
        aria-label="查看生成参数详情"
        onClick={onOpenInspector}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white"
      >
        <Eye size={14} />
      </button>
      <button
        type="button"
        title="下载原片"
        aria-label="下载原片"
        onClick={onDownload}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white"
      >
        <Download size={14} />
      </button>
      <button
        type="button"
        title="删除节点"
        aria-label="删除节点"
        onClick={onDelete}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
      >
        <Trash2 size={14} />
      </button>
    </div>
  )
}

/**
 * 2. GroupAndMultiSelectFloatingToolbar
 *
 * LibTV-style floating toolbar above a selected Group OR multi-node marquee selection.
 * Supports: 10-color palette picker, Grid / Horizontal / Vertical arrangement, Batch Run, Group / Ungroup, Duplicate, Delete.
 */
export function GroupAndMultiSelectFloatingToolbar({
  screenX,
  screenY,
  isGroup,
  currentColorKey = 'slate',
  hasRunnableNodes,
  onCreateGroup,
  onUngroup,
  onChangeColor,
  onArrange,
  onRunAll,
  onDuplicate,
  onDelete,
}: {
  screenX: number
  screenY: number
  isGroup: boolean
  currentColorKey?: string
  hasRunnableNodes: boolean
  onCreateGroup?: () => void
  onUngroup?: () => void
  onChangeColor?: (color: GroupColorKey) => void
  onArrange: (mode: 'grid' | 'horizontal' | 'vertical') => void
  onRunAll?: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const [menu, setMenu] = useState<null | 'color' | 'arrange'>(null)
  const clampedLeft = Math.max(24, Math.min(window.innerWidth - 24, screenX))
  const clampedTop = Math.max(64, screenY - 14)

  const activeColor =
    GROUP_COLOR_PRESETS.find((c) => c.key === currentColorKey) ?? GROUP_COLOR_PRESETS[0]

  return (
    <div
      data-canvas-hud
      data-group-floating-toolbar
      style={{
        left: clampedLeft,
        top: clampedTop,
        transform: 'translate(-50%, -100%)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed z-40 flex items-center gap-1 rounded-2xl border border-white/15 bg-[#181a20]/95 px-2.5 py-1.5 text-xs text-zinc-100 shadow-[0_16px_44px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
    >
      {/* Color Swatch Picker (For Groups) */}
      {isGroup && onChangeColor ? (
        <div className="relative">
          <button
            type="button"
            title="分组主题颜色"
            onClick={() => setMenu((m) => (m === 'color' ? null : 'color'))}
            className="flex h-8 items-center gap-1.5 rounded-xl px-2 hover:bg-white/10"
          >
            <span
              style={{ backgroundColor: activeColor.swatch }}
              className="h-3.5 w-3.5 rounded-full ring-2 ring-white/25"
            />
            <Palette size={13} className="text-zinc-300" />
          </button>

          <AnimatePresence>
            {menu === 'color' ? (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.95 }}
                transition={{ duration: 0.14 }}
                className="absolute top-full left-0 z-50 mt-2 grid w-44 grid-cols-5 gap-2 rounded-2xl border border-white/15 bg-[#1b1d24] p-3 shadow-2xl"
              >
                {GROUP_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    title={preset.label}
                    onClick={() => {
                      onChangeColor(preset.key)
                      setMenu(null)
                    }}
                    style={{ backgroundColor: preset.swatch }}
                    className={cn(
                      'h-5 w-5 rounded-full transition-transform hover:scale-115',
                      preset.key === currentColorKey && 'ring-2 ring-white ring-offset-2 ring-offset-[#1b1d24]',
                    )}
                  />
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      ) : null}

      {/* Arrangement Dropdown (`宫格排列` / `水平排列` / `垂直排列`) */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setMenu((m) => (m === 'arrange' ? null : 'arrange'))}
          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 font-medium hover:bg-white/10"
        >
          <LayoutGrid size={13} />
          <span>宫格排列</span>
          <ChevronDown size={12} className="opacity-70" />
        </button>

        <AnimatePresence>
          {menu === 'arrange' ? (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.95 }}
              transition={{ duration: 0.14 }}
              className="absolute top-full left-0 z-50 mt-2 w-36 rounded-2xl border border-white/15 bg-[#1b1d24] p-1.5 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => {
                  setMenu(null)
                  onArrange('grid')
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-zinc-200 hover:bg-white/10"
              >
                <LayoutGrid size={13} />
                <span>宫格整齐排列</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenu(null)
                  onArrange('horizontal')
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-zinc-200 hover:bg-white/10"
              >
                <Columns3 size={13} />
                <span>水平流水线排列</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenu(null)
                  onArrange('vertical')
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-zinc-200 hover:bg-white/10"
              >
                <Rows3 size={13} />
                <span>垂直纵列排列</span>
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Run Entire Group */}
      {hasRunnableNodes && onRunAll ? (
        <button
          type="button"
          onClick={onRunAll}
          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-amber-400/15 px-2.5 font-semibold text-amber-300 hover:bg-amber-400/25"
        >
          <Play size={12} fill="currentColor" />
          <span>整组执行</span>
        </button>
      ) : null}

      {/* Create Group OR Ungroup */}
      {!isGroup && onCreateGroup ? (
        <button
          type="button"
          onClick={onCreateGroup}
          className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-white/12 px-3 font-semibold text-white hover:bg-white/20"
        >
          <FolderPlus size={13} className="text-amber-300" />
          <span>打组</span>
        </button>
      ) : null}

      {isGroup && onUngroup ? (
        <button
          type="button"
          onClick={onUngroup}
          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 font-medium text-zinc-200 hover:bg-white/10"
        >
          <Ungroup size={13} />
          <span>解组</span>
        </button>
      ) : null}

      <span className="h-4 w-px bg-white/12" />

      <button
        type="button"
        title="创建副本"
        onClick={onDuplicate}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-300 hover:bg-white/10 hover:text-white"
      >
        <Copy size={13} />
      </button>
      <button
        type="button"
        title="删除"
        onClick={onDelete}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-rose-400 hover:bg-rose-500/20"
      >
        <Trash2 size={13} />
      </button>
    </div>
  )
}

/**
 * 3. PortReleaseSpawnMenu (`引用该节点生成`)
 *
 * Appears right at the drop cursor when dragging from a node's `+` port onto empty space.
 */
export function PortReleaseSpawnMenu({
  screenX,
  screenY,
  hasSourceConnection,
  onSelect,
}: {
  screenX: number
  screenY: number
  hasSourceConnection: boolean
  onSelect: (
    action:
      | 'image'
      | 'video'
      | 'script'
      | 'audio'
      | 'clip_editor'
      | 'upscale'
      | 'multi_angle'
      | 'note'
      | 'asset_library',
  ) => void
}) {
  return (
    <motion.div
      data-canvas-hud
      data-port-spawn-menu
      initial={{ opacity: 0, scale: 0.94, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.14 }}
      style={{ left: screenX, top: screenY }}
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed z-50 w-52 rounded-2xl border border-white/15 bg-[#181a20]/96 p-2 text-xs text-zinc-100 shadow-[0_20px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
    >
      <div className="px-2.5 py-1.5 text-[11px] font-semibold text-zinc-400">
        {hasSourceConnection ? '引用该节点生成' : '添加画布元素'}
      </div>

      <button
        type="button"
        onClick={() => onSelect('image')}
        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
      >
        <ImageIcon size={15} className="text-amber-400" />
        <span>图片生成节点</span>
      </button>

      <button
        type="button"
        onClick={() => onSelect('video')}
        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
      >
        <Film size={15} className="text-cyan-400" />
        <span>视频运镜节点</span>
      </button>

      <button
        type="button"
        onClick={() => onSelect('script')}
        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
      >
        <Sparkles size={15} className="text-violet-400" />
        <span>剧本 / 分镜脚本节点</span>
      </button>

      <button
        type="button"
        onClick={() => onSelect('audio')}
        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
      >
        <Rows3 size={15} className="text-rose-400" />
        <span>音频播放与创作节点</span>
      </button>

      <button
        type="button"
        onClick={() => onSelect('clip_editor')}
        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
      >
        <Columns3 size={15} className="text-sky-400" />
        <span>在线剪辑器节点</span>
      </button>

      {hasSourceConnection ? (
        <>
          <button
            type="button"
            onClick={() => onSelect('upscale')}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
          >
            <Sparkles size={15} className="text-amber-300" />
            <span>高清放大节点 (2K/4K)</span>
          </button>
          <button
            type="button"
            onClick={() => onSelect('multi_angle')}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
          >
            <Camera size={15} className="text-purple-400" />
            <span>角色三视图 / 多角度</span>
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => onSelect('asset_library')}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
        >
          <FolderPlus size={15} className="text-amber-300" />
          <span>从资产库置入素材</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onSelect('note')}
        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-100 hover:bg-white/10"
      >
        <StickyNote size={15} className="text-emerald-400" />
        <span>文本 / 灵感便签</span>
      </button>
    </motion.div>
  )
}

/**
 * 4. NodeContextMenu (`右键选中元素的专属操作菜单`)
 *
 * Appears when right-clicking directly on an existing Canvas Node (instead of the blank-canvas spawn menu).
 */
export function NodeContextMenu({
  screenX,
  screenY,
  nodeTitle,
  nodeKindLabel,
  hasCompletedAsset,
  canOpenWorkbench,
  canInspect,
  canBranchReference,
  onPreview,
  onOpenWorkbench,
  onFocusZoom,
  onInspect,
  onBranchImage,
  onBranchVideo,
  onDuplicate,
  onDownload,
  onDelete,
}: {
  screenX: number
  screenY: number
  nodeTitle: string
  nodeKindLabel: string
  hasCompletedAsset: boolean
  canOpenWorkbench?: boolean
  canInspect?: boolean
  canBranchReference?: boolean
  onPreview?: () => void
  onOpenWorkbench?: () => void
  onFocusZoom: () => void
  onInspect?: () => void
  onBranchImage?: () => void
  onBranchVideo?: () => void
  onDuplicate: () => void
  onDownload?: () => void
  onDelete: () => void
}) {
  return (
    <motion.div
      data-canvas-hud
      data-node-context-menu
      initial={{ opacity: 0, scale: 0.95, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.13 }}
      style={{ left: screenX, top: screenY }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="pointer-events-auto fixed z-50 w-56 rounded-2xl border border-white/15 bg-[#16181f]/98 p-2 text-xs text-zinc-100 shadow-[0_22px_64px_rgba(0,0,0,0.72)] backdrop-blur-2xl"
    >
      <div className="mb-1 border-b border-white/[0.08] px-2.5 pb-2 pt-1">
        <div className="truncate text-xs font-semibold text-zinc-100">{nodeTitle}</div>
        <div className="text-[11px] text-zinc-400">{nodeKindLabel}</div>
      </div>

      {hasCompletedAsset && onPreview ? (
        <button
          type="button"
          data-context-preview
          onClick={onPreview}
          className="flex w-full items-center gap-2.5 rounded-xl bg-white/[0.07] px-2.5 py-2 text-left font-semibold text-white hover:bg-white/14"
        >
          <Maximize2 size={14} className="text-zinc-200" />
          <span>全屏高清预览</span>
        </button>
      ) : null}

      {canOpenWorkbench && onOpenWorkbench ? (
        <button
          type="button"
          onClick={onOpenWorkbench}
          className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl bg-white/[0.07] px-2.5 py-2 text-left font-semibold text-white hover:bg-white/14"
        >
          {nodeKindLabel.includes('剪辑') ? (
            <Scissors size={14} className="text-sky-300" />
          ) : (
            <Clapperboard size={14} className="text-zinc-200" />
          )}
          <span>打开工作台</span>
        </button>
      ) : null}

      <button
        type="button"
        data-context-focus
        onClick={onFocusZoom}
        className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-200 hover:bg-white/10"
      >
        <ZoomIn size={14} className="text-zinc-400" />
        <span>聚焦放大至组件</span>
      </button>

      {canInspect && onInspect ? (
        <button
          type="button"
          onClick={onInspect}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-200 hover:bg-white/10"
        >
          <Info size={14} className="text-zinc-400" />
          <span>查看生成参数详情</span>
        </button>
      ) : null}

      {canBranchReference && (onBranchImage || onBranchVideo) ? (
        <div className="my-1 border-t border-white/[0.08] pt-1">
          {onBranchImage ? (
            <button
              type="button"
              onClick={onBranchImage}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-200 hover:bg-white/10"
            >
              <ImageIcon size={14} className="text-amber-300" />
              <span>引用该组件 → 生成图片</span>
            </button>
          ) : null}
          {onBranchVideo ? (
            <button
              type="button"
              onClick={onBranchVideo}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-200 hover:bg-white/10"
            >
              <Film size={14} className="text-cyan-300" />
              <span>引用该组件 → 生成视频</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-1 border-t border-white/[0.08] pt-1">
        <button
          type="button"
          onClick={onDuplicate}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-200 hover:bg-white/10"
        >
          <Copy size={14} className="text-zinc-400" />
          <span>创建副本</span>
        </button>

        {hasCompletedAsset && onDownload ? (
          <button
            type="button"
            onClick={onDownload}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-200 hover:bg-white/10"
          >
            <Download size={14} className="text-zinc-400" />
            <span>下载原文件</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onDelete}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-zinc-400 hover:bg-rose-500/18 hover:text-rose-300"
        >
          <Trash2 size={14} />
          <span>删除组件</span>
        </button>
      </div>
    </motion.div>
  )
}
