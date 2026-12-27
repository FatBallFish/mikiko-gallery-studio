import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AtSign,
  Braces,
  Check,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Sparkles,
  Undo2,
  Wand2,
  X,
} from 'lucide-react'
import { pointsText } from '../../../shared/pointsDisplay'
import { userApi } from '../../../shared/user-api'
import { cn } from '../../../shared/classnames'
import { OverlayPortal } from '../ui/overlayPortal'
import { StudioBorderlessTextarea } from './StudioBorderlessTextarea'

export type StudioPromptReferenceItem = {
  id: string
  name: string
  previewUrl?: string
  dimensions?: string
}

const QUICK_STYLE_CHIPS = [
  { label: '电影级丁达尔光', text: '，电影级体积丁达尔光束，细腻明暗层次' },
  { label: '微距晶莹折射', text: '，微距光学镜头，晶莹剔透焦散折射质感' },
  { label: '哈苏中画幅', text: '，哈苏中画幅商业摄影，8K 超清锐利细节' },
  { label: '柔光棚拍静物', text: '，极简高级感柔光影棚布光，纯净背景' },
]

/**
 * Extract template variable names from `{{var}}` or `{{$var}}` tokens.
 */
export function extractStudioPromptVariables(template: string): string[] {
  const names = new Set<string>()
  const regex = /\{\{\s*\$?([a-zA-Z_\u4e00-\u9fa5][\w\u4e00-\u9fa5-]{0,48})\s*\}\}/g
  for (const match of template.matchAll(regex)) {
    const name = match[1]?.trim()
    if (name) names.add(name)
  }
  return Array.from(names)
}

/**
 * Resolve `{{var}}` / `{{$var}}` tokens into final prompt string when needed.
 */
export function resolveStudioPromptText(template: string, variables: Record<string, string>): string {
  return template.replace(
    /\{\{\s*\$?([a-zA-Z_\u4e00-\u9fa5][\w\u4e00-\u9fa5-]{0,48})\s*\}\}/g,
    (full, rawName: string) => {
      const val = variables[rawName?.trim()]?.trim()
      return val || full
    },
  )
}

type PolishState =
  | { phase: 'idle' }
  | { phase: 'loading'; label: string }
  | { phase: 'confirm'; quoteToken: string; estimatedPoints: string; modelName: string }
  | { phase: 'preview'; original: string; polished: string }
  | { phase: 'error'; message: string }

/**
 * StudioPromptComposer
 *
 * Brand-new clean-slate Prompt Composer + Perfectly Centered Full-Width Immersive Modal.
 * - Inline mode: Minimalist single-card composer with `@ 引用素材`, `$ 变量`, `AI 润色`, and fullscreen expand button.
 * - Fullscreen Modal mode:
 *   1) Mathematically dead-center in viewport (`fixed inset-0 grid place-items-center p-4 sm:p-8`).
 *   2) 100% Full-Width Writing Canvas (`max-w-3xl w-full`) — NO 50/50 left-right split!
 *      Reference images sit in a sleek horizontal 1:1 chip filmstrip so the prompt gets 100% of the width.
 */
export function StudioPromptComposer({
  value,
  onChange,
  variables = {},
  onVariableChange,
  references = [],
  allowReferenceControls = true,
  onRequestAddReference,
  onPasteFiles,
  mediaType = 'image',
  routeModelCode,
  placeholder = '描述画面主体、材质光影、构图景别或镜头运动…',
  maxLength = 4000,
  disabled = false,
  accent = 'amber',
}: {
  value: string
  onChange: (next: string) => void
  variables?: Record<string, string>
  onVariableChange?: (name: string, val: string) => void
  references?: StudioPromptReferenceItem[]
  allowReferenceControls?: boolean
  onRequestAddReference?: () => void
  onPasteFiles?: (files: File[]) => void
  mediaType?: 'image' | 'video'
  routeModelCode?: string
  placeholder?: string
  maxLength?: number
  disabled?: boolean
  accent?: 'amber' | 'cyan'
}) {
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const [assetMenuOpen, setAssetMenuOpen] = useState(false)
  const [undoSnapshot, setUndoSnapshot] = useState<string | null>(null)
  const [polish, setPolish] = useState<PolishState>({ phase: 'idle' })
  const inlineTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const modalTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  const detectedVars = useMemo(() => extractStudioPromptVariables(value), [value])
  const isCyan = accent === 'cyan'

  useEffect(() => {
    if (!fullscreenOpen) return undefined
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setFullscreenOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreenOpen])

  const insertTokenAtCursor = (token: string, inModal = false) => {
    const el = inModal ? modalTextareaRef.current : inlineTextareaRef.current
    if (!el) {
      onChange(`${value}${value && !value.endsWith(' ') ? ' ' : ''}${token}`)
      return
    }
    const start = el.selectionStart ?? value.length
    const end = el.selectionEnd ?? value.length
    const next = `${value.slice(0, start)}${token}${value.slice(end)}`
    onChange(next)
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + token.length
      el.setSelectionRange(pos, pos)
    })
  }

  const handleInsertVariable = (inModal = false) => {
    const nextIdx = detectedVars.length + 1
    const varName = `变量${nextIdx}`
    insertTokenAtCursor(`{{$${varName}}}`, inModal)
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!onPasteFiles) return
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
    if (files.length > 0) {
      onPasteFiles(files)
    }
  }

  const startPolish = async () => {
    const trimmed = value.trim()
    if (!trimmed) {
      setPolish({ phase: 'error', message: '请先输入基础画面描述，再使用 AI 润色' })
      return
    }
    setPolish({ phase: 'loading', label: '正在评估润色算力…' })
    try {
      const est = await userApi.estimatePromptOptimization(trimmed, mediaType, routeModelCode)
      const costNum = Number(est.estimated_points ?? 0)
      if (costNum <= 0) {
        setPolish({ phase: 'loading', label: 'AI 正在精修镜头提示词…' })
        const res = await userApi.optimizePrompt(trimmed, est.quote, mediaType, routeModelCode)
        setPolish({ phase: 'preview', original: value, polished: res.optimized_prompt })
      } else {
        setPolish({
          phase: 'confirm',
          quoteToken: est.quote,
          estimatedPoints: est.estimated_points,
          modelName: est.model?.display_name || '导演润色模型',
        })
      }
    } catch (err) {
      setPolish({
        phase: 'error',
        message: err instanceof Error ? err.message : 'AI 润色服务暂不可用',
      })
    }
  }

  const confirmPaidPolish = async () => {
    if (polish.phase !== 'confirm') return
    const trimmed = value.trim()
    const token = polish.quoteToken
    setPolish({ phase: 'loading', label: 'AI 正在精修镜头提示词…' })
    try {
      const res = await userApi.optimizePrompt(trimmed, token, mediaType, routeModelCode)
      setPolish({ phase: 'preview', original: value, polished: res.optimized_prompt })
    } catch (err) {
      setPolish({
        phase: 'error',
        message: err instanceof Error ? err.message : '提示词润色失败',
      })
    }
  }

  const applyPolished = () => {
    if (polish.phase !== 'preview') return
    setUndoSnapshot(polish.original)
    onChange(polish.polished)
    setPolish({ phase: 'idle' })
  }

  const renderPolishBanner = () => {
    if (polish.phase === 'idle') return null
    return (
      <div className="mt-2.5 overflow-hidden rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] p-3 text-xs">
        {polish.phase === 'loading' ? (
          <div className="flex items-center gap-2 font-medium text-[var(--u-accent-text)]">
            <Loader2 size={14} className="animate-spin" />
            <span>{polish.label}</span>
          </div>
        ) : null}

        {polish.phase === 'error' ? (
          <div className="flex items-center justify-between gap-3">
            <span className="text-rose-400">{polish.message}</span>
            <button
              type="button"
              onClick={() => setPolish({ phase: 'idle' })}
              className="shrink-0 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 py-1 text-[11px] text-[var(--u-text)]"
            >
              知道了
            </button>
          </div>
        ) : null}

        {polish.phase === 'confirm' ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <span className="font-semibold text-[var(--u-text)]">{polish.modelName}</span>
              <span className="ml-2 text-[var(--u-muted)]">
                预计消耗 {pointsText(polish.estimatedPoints)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPolish({ phase: 'idle' })}
                className="rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 py-1 text-[11px] text-[var(--u-muted)] hover:text-[var(--u-text)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void confirmPaidPolish()}
                className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-amber-300"
              >
                确认润色
              </button>
            </div>
          </div>
        ) : null}

        {polish.phase === 'preview' ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--u-accent-text)]">
                <Wand2 size={13} />
                AI 润色建议已就绪
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPolish({ phase: 'idle' })}
                  className="rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 py-1 text-[11px] text-[var(--u-muted)] hover:text-[var(--u-text)]"
                >
                  保留原文
                </button>
                <button
                  type="button"
                  onClick={applyPolished}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-amber-300"
                >
                  <Check size={12} />
                  替换应用
                </button>
              </div>
            </div>
            <p className="max-h-32 overflow-y-auto rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] p-2.5 text-xs leading-relaxed text-[var(--u-text)]">
              {polish.polished}
            </p>
          </div>
        ) : null}
      </div>
    )
  }

  const renderVariablesBar = () => {
    if (!detectedVars.length || !onVariableChange) return null
    return (
      <div className="mt-2 grid grid-cols-1 gap-2 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] p-2.5 sm:grid-cols-2">
        {detectedVars.map((varName) => (
          <label key={varName} className="flex items-center gap-2 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 py-1.5">
            <span className="shrink-0 rounded bg-[var(--u-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--u-accent-text)]">
              ${varName}
            </span>
            <input
              type="text"
              disabled={disabled}
              value={variables[varName] ?? ''}
              onChange={(e) => onVariableChange(varName, e.target.value)}
              placeholder={`填写 ${varName} 取值…`}
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--u-text)] placeholder:text-[var(--u-faint)] focus:outline-none"
            />
          </label>
        ))}
      </div>
    )
  }

  return (
    <div data-studio-prompt-composer className="space-y-1.5">
      {/* Header Row */}
      <div className="flex items-center justify-between px-0.5">
        <span className="text-xs font-semibold text-[var(--u-text-2)]">创作提示词</span>
        <span className="font-mono text-[11px] tabular-nums text-[var(--u-faint)]">
          {value.length} / {maxLength}
        </span>
      </div>

      {/* Sleek Single-Surface Composer Card (Zero yellow focus border!) */}
      <div
        className={cn(
          'relative overflow-visible rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] transition-colors duration-200',
          isCyan ? 'hover:border-[var(--u-border-strong)]' : 'hover:border-[var(--u-border-strong)]',
        )}
      >
        <StudioBorderlessTextarea
          ref={inlineTextareaRef}
          minRows={5}
          maxRows={9}
          maxLength={maxLength}
          disabled={disabled}
          value={value}
          onValueChange={onChange}
          onPaste={handlePaste}
          placeholder={placeholder}
          className="px-3.5 pt-3 pb-2 text-[13px] leading-[21px] text-[var(--u-text)] placeholder:text-[var(--u-faint)] disabled:opacity-50"
        />

        {/* Minimalist Bottom Utility Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--u-border)] bg-[var(--u-surface-2)]/65 px-2.5 py-1.5 rounded-b-2xl">
          <div className="relative flex items-center gap-1">
            {/* @ Asset Anchor Button (hidden when active model does not accept reference images) */}
            {allowReferenceControls ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (references.length > 0) {
                    setAssetMenuOpen((v) => !v)
                  } else if (onRequestAddReference) {
                    onRequestAddReference()
                  } else {
                    insertTokenAtCursor('@参考图1 ')
                  }
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--u-muted)] transition-colors hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
              >
                <AtSign size={12} />
                <span>资产</span>
                {references.length > 0 ? (
                  <span className="rounded bg-[var(--u-accent-soft)] px-1 font-mono text-[10px] text-[var(--u-accent-text)]">
                    {references.length}
                  </span>
                ) : null}
              </button>
            ) : null}

            {/* Quick @Asset Popover */}
            <AnimatePresence>
              {allowReferenceControls && assetMenuOpen && references.length > 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute bottom-full left-0 z-40 mb-1.5 w-56 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-1.5 shadow-xl"
                >
                  <div className="px-2 py-1 text-[10px] font-semibold text-[var(--u-muted)]">
                    插入已绑定参考素材锚点
                  </div>
                  {references.map((ref, idx) => (
                    <button
                      key={ref.id}
                      type="button"
                      onClick={() => {
                        insertTokenAtCursor(`{{@${ref.name || `参考图${idx + 1}`}}} `)
                        setAssetMenuOpen(false)
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-[var(--u-text)] hover:bg-[var(--u-surface-hover)]"
                    >
                      {ref.previewUrl ? (
                        <img src={ref.previewUrl} alt="" className="h-6 w-6 shrink-0 rounded object-cover" />
                      ) : (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--u-surface-2)] text-[10px]">
                          @{idx + 1}
                        </span>
                      )}
                      <span className="truncate">{ref.name || `参考图 ${idx + 1}`}</span>
                    </button>
                  ))}
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* $ Variable Quick-Insert */}
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleInsertVariable(false)}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--u-muted)] transition-colors hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
            >
              <Braces size={12} />
              <span>变量</span>
            </button>

            {undoSnapshot !== null ? (
              <button
                type="button"
                onClick={() => {
                  onChange(undoSnapshot)
                  setUndoSnapshot(null)
                }}
                title="撤回润色前的提示词"
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--u-muted)] transition-colors hover:bg-[var(--u-surface-hover)] hover:text-[var(--u-text)]"
              >
                <Undo2 size={12} />
                <span>撤回</span>
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled || polish.phase === 'loading'}
              onClick={() => void startPolish()}
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-all active:scale-95 disabled:opacity-45',
                isCyan
                  ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)] hover:brightness-105'
                  : 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)] hover:brightness-105',
              )}
            >
              <Sparkles size={12} className={polish.phase === 'loading' ? 'animate-spin' : ''} />
              <span>{polish.phase === 'loading' ? '润色中…' : 'AI 润色'}</span>
            </button>

            <button
              type="button"
              aria-label="全屏展开提示词工作台"
              title="全屏展开提示词工作台"
              onClick={() => setFullscreenOpen(true)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] text-[var(--u-muted)] transition-colors hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
            >
              <Maximize2 size={12} />
            </button>
          </div>
        </div>
      </div>

      {renderVariablesBar()}
      {renderPolishBanner()}

      {/* =====================================================================
       * PERFECTLY CENTERED, 100% FULL-WIDTH STUDIO PROMPT MODAL
       * - `fixed inset-0 grid place-items-center` => Mathematically dead-center!
       * - Single full-width writing canvas => Zero 50/50 side-column compression!
       * =================================================================== */}
      <OverlayPortal>
        <AnimatePresence>
          {fullscreenOpen ? (
            <motion.div
              data-studio-prompt-modal-backdrop
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onMouseDown={() => setFullscreenOpen(false)}
              className="fixed inset-0 z-[150] grid place-items-center overflow-y-auto bg-black/65 p-4 backdrop-blur-md sm:p-8"
            >
              <motion.section
                role="dialog"
                aria-modal="true"
                aria-label="沉浸式提示词创作舱"
                data-studio-prompt-modal
                initial={{ opacity: 0, scale: 0.95, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 6 }}
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                onMouseDown={(e) => e.stopPropagation()}
                className="relative flex w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-panel)] text-[var(--u-text)] shadow-2xl"
              >
                {/* Modal Top Header */}
                <header className="flex items-center justify-between gap-4 border-b border-[var(--u-border)] px-6 py-4">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]">
                      <Wand2 size={15} />
                    </span>
                    <div>
                      <h2 className="text-sm font-bold text-[var(--u-text)]">沉浸式提示词创作舱</h2>
                      <p className="text-[11px] text-[var(--u-muted)]">
                        全宽无遮挡书写画布 · 支持变量注入、参考锚点与导演级 AI 润色
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={disabled || polish.phase === 'loading'}
                      onClick={() => void startPolish()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-3 text-xs font-semibold text-[var(--u-accent-text)] transition-all hover:brightness-105"
                    >
                      <Sparkles size={13} />
                      <span>{polish.phase === 'loading' ? 'AI 润色中…' : 'AI 导演润色'}</span>
                    </button>

                    <button
                      type="button"
                      aria-label="退出全屏编辑"
                      onClick={() => setFullscreenOpen(false)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)] transition-colors hover:text-[var(--u-text)]"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </header>

                {/* Full-Width Body (Zero Left/Right Split!) */}
                <div className="space-y-4 p-6">
                  {/* Compact Horizontal Reference Filmstrip (Only occupies a sleek 52px row instead of stealing 50% width!) */}
                  {allowReferenceControls && (references.length > 0 || onRequestAddReference) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--u-border)] bg-[var(--u-surface-2)] px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold text-[var(--u-muted)]">
                          关联参考源 ({references.length})：
                        </span>
                        {references.map((ref, idx) => (
                          <button
                            key={ref.id}
                            type="button"
                            onClick={() => insertTokenAtCursor(`{{@${ref.name || `参考图${idx + 1}`}}} `, true)}
                            title="点击插入 @引用锚点 到光标处"
                            className="group inline-flex items-center gap-2 rounded-xl border border-[var(--u-border)] bg-[var(--u-surface)] py-1 pr-2.5 pl-1 text-xs text-[var(--u-text)] transition-colors hover:border-[var(--u-accent-border)]"
                          >
                            {ref.previewUrl ? (
                              <img
                                src={ref.previewUrl}
                                alt={ref.name}
                                className="h-8 w-8 shrink-0 rounded-lg object-cover"
                              />
                            ) : (
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--u-accent-soft)] font-mono text-[10px] font-bold text-[var(--u-accent-text)]">
                                @{idx + 1}
                              </span>
                            )}
                            <span className="max-w-[120px] truncate font-medium">
                              @{ref.name || `参考图${idx + 1}`}
                            </span>
                          </button>
                        ))}
                        {references.length === 0 ? (
                          <span className="text-[11px] text-[var(--u-faint)]">
                            暂未绑定参考图，可直接纯文本创作或点击右侧导入
                          </span>
                        ) : null}
                      </div>

                      {onRequestAddReference ? (
                        <button
                          type="button"
                          onClick={() => {
                            setFullscreenOpen(false)
                            onRequestAddReference()
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-dashed border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3 text-[11px] font-medium text-[var(--u-text-2)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)]"
                        >
                          <ImagePlus size={13} />
                          <span>添加参考素材</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {/* 100% Full-Width Spacious Textarea (Zero yellow focus border!) */}
                  <div className="rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface)]">
                    <StudioBorderlessTextarea
                      ref={modalTextareaRef}
                      autoFocus
                      minRows={10}
                      maxRows={16}
                      lineHeightPx={26}
                      maxLength={maxLength}
                      disabled={disabled}
                      value={value}
                      onValueChange={onChange}
                      onPaste={handlePaste}
                      placeholder={placeholder}
                      className="p-4 text-sm leading-[26px] text-[var(--u-text)] placeholder:text-[var(--u-faint)]"
                    />

                    {/* Quick Lens & Token Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--u-border)] bg-[var(--u-surface-2)]/60 px-4 py-2.5 rounded-b-2xl">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleInsertVariable(true)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 text-[11px] font-semibold text-[var(--u-text-2)] hover:border-[var(--u-accent-border)] hover:text-[var(--u-accent-text)]"
                        >
                          <Braces size={12} />
                          <span>+ 插入动态变量</span>
                        </button>
                        {QUICK_STYLE_CHIPS.map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => insertTokenAtCursor(chip.text, true)}
                            className="inline-flex h-7 items-center rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2.5 text-[11px] text-[var(--u-muted)] transition-colors hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
                          >
                            + {chip.label}
                          </button>
                        ))}
                      </div>

                      <span className="font-mono text-xs tabular-nums text-[var(--u-muted)]">
                        {value.length} / {maxLength}
                      </span>
                    </div>
                  </div>

                  {renderVariablesBar()}
                  {renderPolishBanner()}
                </div>

                {/* Modal Footer */}
                <footer className="flex items-center justify-between border-t border-[var(--u-border)] bg-[var(--u-bg-alt)] px-6 py-3.5">
                  <span className="text-[11px] text-[var(--u-muted)]">
                    修改实时同步至创作台，按 <kbd className="rounded border border-[var(--u-border)] bg-[var(--u-surface)] px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd> 快速收起
                  </span>
                  <button
                    type="button"
                    onClick={() => setFullscreenOpen(false)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-semibold text-zinc-950 shadow-sm transition-transform hover:bg-amber-300 active:scale-95"
                  >
                    <Minimize2 size={13} />
                    <span>完成编辑</span>
                  </button>
                </footer>
              </motion.section>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </OverlayPortal>
    </div>
  )
}
