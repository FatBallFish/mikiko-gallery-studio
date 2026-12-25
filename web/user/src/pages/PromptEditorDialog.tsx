import { Maximize2, Sparkles, Undo2 } from 'lucide-react'
import { pointsText } from '../../../shared/pointsDisplay'
import type { ReferenceAsset } from '../../../shared/api-types'
import { cn } from '../../../shared/classnames'
import { userApi } from '../../../shared/user-api'
import { Button, Modal } from '../components'
import { RefreshableMediaImage } from '../ui/mediaRefresh'
import { promptGuideLabel, type PromptOptimizationState } from './workspacePromptOptimization'
import { PromptTemplateEditor, type PromptTemplateEditorHandle } from './PromptTemplateEditor'
import { PromptVariableForm } from './PromptVariableForm'

export function PromptEditorActions({ optimizing, canUndo, onExpand, onOptimize, onUndo }: {
  optimizing: boolean
  canUndo: boolean
  onExpand?: () => void
  onOptimize: () => void
  onUndo: () => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      {canUndo ? (
        <button
          type="button"
          title="撤销提示词优化"
          aria-label="撤销提示词优化"
          onClick={onUndo}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] px-2 text-[11px] font-medium text-[var(--u-muted)] transition-colors hover:border-[var(--u-accent-border)] hover:text-[var(--u-text)]"
        >
          <Undo2 size={12} />
          <span>撤回</span>
        </button>
      ) : null}
      <button
        type="button"
        title="优化提示词"
        aria-label="优化提示词"
        disabled={optimizing}
        onClick={onOptimize}
        className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--u-accent-text)] transition-all hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <Sparkles size={12} />
        <span>{optimizing ? '润色中…' : 'AI 润色'}</span>
      </button>
      {onExpand ? (
        <button
          type="button"
          title="展开提示词编辑器"
          aria-label="展开提示词编辑器"
          onClick={onExpand}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)] text-[var(--u-muted)] transition-colors hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]"
        >
          <Maximize2 size={13} />
        </button>
      ) : null}
    </div>
  )
}

export function PromptEditorDialog({ promptEditorRef, prompt, assets, variables, accessToken, optimization, onPromptChange, onVariableChange, onAddAsset, onPasteFiles, onClose, onOptimize, onConfirm, onApply, onCancel, onUndo, onMediaRefresh }: {
  promptEditorRef?: React.Ref<PromptTemplateEditorHandle>
  prompt: string
  assets: ReferenceAsset[]
  variables: Readonly<Record<string, string>>
  accessToken?: string | null
  optimization: PromptOptimizationState
  onPromptChange: (prompt: string) => void
  onVariableChange: (name: string, value: string) => void
  onAddAsset: () => void
  onPasteFiles?: (files: File[]) => void | Promise<void>
  onClose: () => void
  onOptimize: () => void
  onConfirm: () => void
  onApply: () => void
  onCancel: () => void
  onUndo: () => void
  onMediaRefresh?: (assetId: string) => string | undefined | void | Promise<string | undefined | void>
}) {
  const busy = optimization.stage === 'estimating' || optimization.stage === 'optimizing'
  return <Modal title="提示词编辑器" onClose={onClose} className="max-[600px]:h-[calc(100dvh-3rem)] max-[600px]:max-h-[calc(100dvh-3rem)] max-[600px]:w-[calc(100vw-3rem)] max-[600px]:rounded-lg max-[600px]:p-4">
    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_240px]">
      <div className="min-w-0">
        <div className="mb-2 flex items-center justify-between gap-3"><span className="text-sm font-bold">提示词</span><PromptEditorActions optimizing={busy} canUndo={optimization.stage === 'applied'} onOptimize={onOptimize} onUndo={onUndo} /></div>
        <PromptTemplateEditor ref={promptEditorRef} value={prompt} assets={assets} variables={variables} accessToken={accessToken} disabled={busy} autoFocus expanded onChange={onPromptChange} onAddAsset={onAddAsset} onPasteFiles={onPasteFiles} />
        <PromptVariableForm template={prompt} values={variables} disabled={busy} onChange={onVariableChange} />
        {optimization.stage !== 'idle' && optimization.stage !== 'applied' ? <PromptOptimizationPanel state={optimization} onConfirm={onConfirm} onApply={onApply} onCancel={onCancel} /> : null}
      </div>
      <aside className="min-w-0 border-l border-[var(--border)] pl-5 max-lg:border-l-0 max-lg:border-t max-lg:pl-0 max-lg:pt-4">
        <h3 className="m-0 text-sm">图片编辑来源</h3>
        <p className="m-0 mt-1 text-xs text-[var(--muted)]">这些图片仅用于当前图片任务，不会发送给文本模型。</p>
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-1">
          {assets.map((asset) => { const src = userApi.imageAssetUrl(asset.preview_url || asset.download_url || '', accessToken); return <div key={asset.id || src} className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-2 rounded-md border border-[var(--border)] p-2"><div className="size-[52px] overflow-hidden rounded bg-[var(--bg)]">{src ? <RefreshableMediaImage className="size-full object-cover" src={src} mediaExpiresAt={asset.preview_expires_at} alt="" onMediaRefresh={asset.id && onMediaRefresh ? () => onMediaRefresh(asset.id) : undefined} /> : null}</div><div className="min-w-0"><strong className="block truncate text-xs">{asset.display_name || asset.name || '编辑图片'}</strong><span className="block truncate text-[11px] text-[var(--muted)]">{asset.width && asset.height ? `${asset.width} × ${asset.height}` : asset.mime_type || '图片'}</span></div></div> })}
          {!assets.length ? <div className="col-span-full rounded-md border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--muted)]">当前没有图片编辑来源</div> : null}
        </div>
      </aside>
    </div>
  </Modal>
}

export function PromptOptimizationPanel({ state, onConfirm, onApply, onCancel }: {
  state: PromptOptimizationState
  onConfirm: () => void
  onApply: () => void
  onCancel: () => void
}) {
  if (state.stage === 'estimating' || state.stage === 'optimizing') return <div className="mt-4 rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">{state.stage === 'estimating' ? '正在计算预估费用...' : '正在优化提示词...'}</div>
  if (state.stage === 'error') return <div className="mt-4 rounded-md border border-[var(--accent-coral)] p-4"><p className="m-0 text-sm text-[var(--accent-coral)]">{state.error}</p><div className="mt-3 flex justify-end"><Button tone="ghost" onClick={onCancel}>关闭</Button></div></div>
  if (state.stage === 'confirming' && state.estimate) {
    const guideLabel = promptGuideLabel(state.estimate.guide)
    return <div className="mt-4 rounded-md border border-[var(--border)] bg-[var(--surface)] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><strong className="block text-sm">确认优化提示词</strong><span className="text-xs text-[var(--muted)]">{state.estimate.model.display_name} · 预计 {pointsText(state.estimate.estimated_points)}</span>{guideLabel ? <span className="mt-0.5 block text-xs text-[var(--accent)]">已装载模型专属优化提示词（{guideLabel}）</span> : null}</div><div className="flex gap-2"><Button tone="ghost" onClick={onCancel}>取消</Button><Button onClick={onConfirm}>确认优化</Button></div></div></div>
  }
  if (state.stage === 'comparing' && state.result) {
    const guideLabel = promptGuideLabel(state.result.guide ?? state.estimate?.guide)
    return <div className="mt-4 border-t border-[var(--border)] pt-4">{guideLabel ? <p className="mb-3 mt-0 text-xs text-[var(--accent)]">已装载模型专属优化提示词（{guideLabel}）</p> : null}<div className="grid gap-3 md:grid-cols-2"><PromptCompare label="原提示词" value={state.originalPrompt} /><PromptCompare label="优化后" value={state.result.optimized_prompt} accent /></div><div className="mt-3 flex justify-end gap-2"><Button tone="ghost" onClick={onCancel}>保留原文</Button><Button onClick={onApply}>应用优化</Button></div></div>
  }
  return null
}

function PromptCompare({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return <div className={cn('rounded-md border p-3', accent ? 'border-[var(--accent)] bg-[color-mix(in_oklch,var(--accent)_8%,transparent)]' : 'border-[var(--border)]')}><strong className="mb-2 block text-xs">{label}</strong><p className="m-0 max-h-44 overflow-auto whitespace-pre-wrap text-sm leading-6">{value}</p></div>
}

function IconAction({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" className="grid size-8 place-items-center rounded border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45" title={label} aria-label={label} disabled={disabled} onClick={onClick}>{children}</button>
}
