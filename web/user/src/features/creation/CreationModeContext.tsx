import React, { createContext, useContext } from 'react'
import { motion } from 'motion/react'
import { Image as ImageIcon, VideoCamera } from '@phosphor-icons/react'
import type { VideoTask } from '../../../../shared/api-types'
import type { CreationMediaMode } from './videoDraft'

export interface UnifiedVideoBridge {
  tasks: VideoTask[]
  busy: boolean
  editingAsset: boolean
  taskActionId: string
  onRetry: (task: VideoTask) => void
  onHide: (task: VideoTask) => void
  onClearFailed: () => void
  onCancel: (task: VideoTask) => void
  onRefresh: (task: VideoTask) => void
  onOpenDetail: (task: VideoTask) => void
  onReuse: (task: VideoTask) => void
  onOpenResult: (assetId: string) => void
  onExtendResult: (assetId: string) => void
  onDownloadResult: (assetId: string) => void
}

export type UnifiedTaskSelection = { kind: 'image' | 'video'; id: string } | null

export interface CreationModeContextValue {
  mode: CreationMediaMode
  videoCreationEnabled: boolean
  selectMode: (next: CreationMediaMode) => void
  videoControlsHost?: HTMLDivElement | null
  setVideoControlsHost?: (el: HTMLDivElement | null) => void
  videoBridge?: UnifiedVideoBridge | null
  registerVideoBridge?: (bridge: UnifiedVideoBridge | null) => void
  unifiedSelection?: UnifiedTaskSelection
  setUnifiedSelection?: (selection: UnifiedTaskSelection) => void
}

export const CreationModeContext = createContext<CreationModeContextValue | null>(null)

export function useCreationMode() {
  return useContext(CreationModeContext)
}

export function WorkbenchModeSwitcher({
  activeMode,
  pipelineStatus,
}: {
  activeMode: CreationMediaMode
  pipelineStatus: string
}) {
  const ctx = useCreationMode()
  const videoEnabled = ctx?.videoCreationEnabled ?? activeMode === 'video'

  return (
    <div className="space-y-2.5 pb-1">
      {ctx && videoEnabled ? (
        <div
          role="group"
          aria-label="创作类型"
          className="grid grid-cols-2 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-1"
        >
          {(
            [
              { id: 'image', label: '图片生成', icon: ImageIcon },
              { id: 'video', label: '视频生成', icon: VideoCamera },
            ] as const
          ).map((item) => {
            const Icon = item.icon
            const active = ctx.mode === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => ctx.selectMode(item.id)}
                className={`relative flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'text-zinc-950'
                    : 'text-[var(--u-muted)] hover:text-[var(--u-text)]'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="workbenchMediaPill"
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                    className={`pointer-events-none absolute inset-0 rounded-xl shadow-sm ${
                      item.id === 'video' ? 'bg-cyan-300' : 'bg-amber-400'
                    }`}
                  />
                ) : null}
                <Icon size={15} weight="bold" className="relative z-10" />
                <span className="relative z-10">{item.label}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="flex items-center justify-between rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3 py-1.5 text-[11px]">
        <span className="text-[var(--u-muted)]">当前模式</span>
        <span
          className={`font-medium ${
            activeMode === 'video'
              ? 'text-[var(--u-cyan-text)]'
              : 'text-[var(--u-accent-text)]'
          }`}
        >
          {activeMode === 'image' ? '图片' : '视频'} · {pipelineStatus}
        </span>
      </div>
    </div>
  )
}
