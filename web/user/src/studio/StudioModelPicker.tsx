import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, ChevronDown, Sparkles } from 'lucide-react'
import type { RouteModelGroupMeta } from '../../../shared/api-types'
import { cn } from '../../../shared/classnames'
import { ModelIcon } from '../ModelIcon'
import { OverlayPortal } from '../ui/overlayPortal'

export type StudioModelOption = {
  code: string
  name: string
  description?: string
  icon_key?: string
  icon_svg?: string
  group_codes?: string[]
  minimum_points?: string
  display_points?: string
  capabilityBadge?: {
    label: string
    tone?: 'emerald' | 'cyan' | 'amber' | 'muted'
  }
}

type GroupedSection = {
  code: string
  name: string
  description?: string
  icon_key?: string
  icon_svg?: string
  models: StudioModelOption[]
}

/**
 * StudioModelPicker
 *
 * Clean-slate multi-platform model group selector with:
 * 1. Smooth spring fade + scale enter & exit transitions via AnimatePresence + OverlayPortal.
 * 2. Two-level group drill-down (e.g. Banana 系列 / GPT 系列 / 千问系列 / CG 系列 / 通义万相系列).
 * 3. STRICTLY FIXED ROW HEIGHT (`56px`, Δheight = 0px on hover!):
 *    - Default: Primary title is vertically centered; subtitle is hidden (`opacity: 0`).
 *    - Hover / Focus: Primary title shifts smoothly upward (`-8px`) while subtitle glides into view (`+8px`),
 *      WITHOUT altering the row's 56px outer height by even 1 pixel — preventing cursor misclicks!
 */
export function StudioModelPicker({
  options,
  groups = [],
  value,
  onChange,
  disabled = false,
  accent = 'amber',
}: {
  options: StudioModelOption[]
  groups?: RouteModelGroupMeta[]
  value: string
  onChange: (code: string) => void
  disabled?: boolean
  accent?: 'amber' | 'cyan'
}) {
  const [open, setOpen] = useState(false)
  const [activeGroupCode, setActiveGroupCode] = useState<string | null>(null)
  const [hoveredCode, setHoveredCode] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [rect, setRect] = useState<{ top: number; left: number; width: number; maxHeight: number }>({
    top: 0,
    left: 0,
    width: 340,
    maxHeight: 380,
  })

  const sections = useMemo<GroupedSection[]>(() => {
    const byCode = new Map(options.map((m) => [m.code, m]))
    const assigned = new Set<string>()
    const result: GroupedSection[] = []

    for (const g of groups) {
      const memberCodes = options
        .filter((o) => o.group_codes?.includes(g.code))
        .map((o) => o.code)
      const models = memberCodes
        .map((c: string) => byCode.get(c))
        .filter((m): m is StudioModelOption => Boolean(m))
      if (models.length > 0) {
        models.forEach((m: StudioModelOption) => assigned.add(m.code))
        result.push({
          code: g.code,
          name: g.name,
          icon_key: g.icon_key,
          icon_svg: g.icon_svg,
          models,
        })
      }
    }

    const ungrouped = options.filter((o) => !assigned.has(o.code))
    if (ungrouped.length > 0) {
      if (result.length === 0) {
        result.push({
          code: '__all__',
          name: '全部可用模型',
          description: '当前已启用路由模型集群',
          models: ungrouped,
        })
      } else {
        result.push({
          code: '__other__',
          name: '其他模型',
          description: '未归入分组的独立路由模型',
          models: ungrouped,
        })
      }
    }
    return result
  }, [groups, options])

  const hasMultipleGroups = sections.length > 1
  const currentModel = useMemo(
    () => options.find((o) => o.code === value) ?? options[0],
    [options, value],
  )
  const currentSection = useMemo(
    () => sections.find((s) => s.models.some((m) => m.code === currentModel?.code)) ?? sections[0],
    [currentModel?.code, sections],
  )

  const updateGeometry = () => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const width = Math.min(Math.max(r.width, 320), vw - 24)
    const left = Math.max(12, Math.min(r.left, vw - width - 12))
    const spaceBelow = vh - r.bottom - 16
    const spaceAbove = r.top - 16
    if (spaceBelow >= 250 || spaceBelow >= spaceAbove) {
      setRect({
        top: r.bottom + 8,
        left,
        width,
        maxHeight: Math.min(400, Math.max(180, spaceBelow)),
      })
    } else {
      const maxH = Math.min(380, Math.max(180, spaceAbove))
      setRect({
        top: Math.max(12, r.top - maxH - 8),
        left,
        width,
        maxHeight: maxH,
      })
    }
  }

  useLayoutEffect(() => {
    if (!open) return
    updateGeometry()
    const onScrollOrResize = () => updateGeometry()
    window.addEventListener('resize', onScrollOrResize)
    document.addEventListener('scroll', onScrollOrResize, true)
    return () => {
      window.removeEventListener('resize', onScrollOrResize)
      document.removeEventListener('scroll', onScrollOrResize, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const toggleMenu = () => {
    if (disabled || !options.length) return
    if (!open) {
      setHoveredCode(null)
      setActiveGroupCode(hasMultipleGroups ? (currentSection?.code ?? null) : (sections[0]?.code ?? null))
    }
    setOpen((v) => !v)
  }

  const activeSection = sections.find((s) => s.code === activeGroupCode) ?? null
  const isCyan = accent === 'cyan'

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || !options.length}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggleMenu}
        className={cn(
          'group flex h-[54px] w-full items-center justify-between gap-3 rounded-2xl border bg-[var(--u-surface)] px-3.5 text-left transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50',
          open
            ? isCyan
              ? 'border-cyan-400/70 ring-2 ring-cyan-400/15'
              : 'border-amber-400/70 ring-2 ring-amber-400/15'
            : 'border-[var(--u-border-strong)] hover:border-[var(--u-accent-border)]',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-text)]">
            {currentModel ? (
              <ModelIcon
                iconKey={currentModel.icon_key}
                iconSvg={currentModel.icon_svg}
                groupIconKey={currentSection?.icon_key}
                groupIconSvg={currentSection?.icon_svg}
                alt={currentModel.name}
                size={18}
              />
            ) : (
              <Sparkles size={16} className="text-amber-400" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <motion.div
              key={currentModel?.code ?? 'empty'}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 460, damping: 32 }}
              className="flex items-center gap-2"
            >
              <span className="truncate text-[13px] font-bold text-[var(--u-text)]">
                {currentModel?.name || '暂无可用模型'}
              </span>
              {currentModel?.capabilityBadge ? (
                <span
                  className={cn(
                    'shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                    currentModel.capabilityBadge.tone === 'amber'
                      ? 'border-amber-400/35 bg-amber-500/12 text-amber-300'
                      : currentModel.capabilityBadge.tone === 'cyan'
                        ? 'border-cyan-400/30 bg-cyan-500/10 text-cyan-300'
                        : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
                  )}
                >
                  {currentModel.capabilityBadge.label}
                </span>
              ) : hasMultipleGroups && currentSection ? (
                <span
                  className={cn(
                    'shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                    isCyan
                      ? 'bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)]'
                      : 'bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]',
                  )}
                >
                  {currentSection.name}
                </span>
              ) : null}
            </motion.div>
          </div>
        </div>

        <ChevronDown
          size={16}
          className={cn(
            'shrink-0 text-[var(--u-muted)] transition-transform duration-200',
            open && 'rotate-180 text-[var(--u-text)]',
          )}
        />
      </button>

      <OverlayPortal>
        <AnimatePresence>
          {open ? (
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-label={hasMultipleGroups && !activeSection ? '选择模型平台分组' : '选择路由模型'}
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.975 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              style={{
                position: 'fixed',
                top: rect.top,
                left: rect.left,
                width: rect.width,
                maxHeight: rect.maxHeight,
                zIndex: 140,
              }}
              className="flex flex-col overflow-hidden rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-2 shadow-[var(--u-popover-shadow)] backdrop-blur-2xl"
            >
              {hasMultipleGroups && !activeSection ? (
                /* LEVEL 1: PLATFORM GROUPS (Strictly Fixed 56px Row Height!) */
                <div className="space-y-1 overflow-y-auto pr-0.5">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--u-muted)]">
                    选择模型系列分组
                  </div>
                  {sections.map((sec) => {
                    const isCurrentGroup = sec.code === currentSection?.code
                    const isHovered = hoveredCode === `group:${sec.code}`
                    const hasDesc = Boolean(sec.description?.trim())
                    return (
                      <button
                        key={sec.code}
                        type="button"
                        onMouseEnter={() => setHoveredCode(`group:${sec.code}`)}
                        onMouseLeave={() => setHoveredCode((c) => (c === `group:${sec.code}` ? null : c))}
                        onFocus={() => setHoveredCode(`group:${sec.code}`)}
                        onBlur={() => setHoveredCode((c) => (c === `group:${sec.code}` ? null : c))}
                        onClick={() => {
                          setHoveredCode(null)
                          setActiveGroupCode(sec.code)
                        }}
                        className={cn(
                          'flex h-[56px] min-h-[56px] max-h-[56px] w-full items-center justify-between gap-3 overflow-hidden rounded-xl border px-3 text-left transition-colors duration-150',
                          isCurrentGroup
                            ? isCyan
                              ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)]'
                              : 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)]'
                            : 'border-transparent hover:bg-[var(--u-surface-hover)]',
                        )}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)]">
                            <ModelIcon iconKey={sec.icon_key} iconSvg={sec.icon_svg} alt={sec.name} size={17} />
                          </span>

                          {/* Fixed-height layered title & hover-reveal subtitle (zero outer height shift!) */}
                          <div className="relative h-10 min-w-0 flex-1 overflow-hidden">
                            <span
                              style={{
                                transform: isHovered && hasDesc ? 'translateY(-8px)' : 'translateY(0px)',
                                transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                              className="absolute inset-x-0 top-1/2 -mt-[9px] block truncate text-[13px] font-bold leading-[18px] text-[var(--u-text)]"
                            >
                              {sec.name}
                            </span>
                            {hasDesc ? (
                              <span
                                style={{
                                  opacity: isHovered ? 1 : 0,
                                  transform: isHovered ? 'translateY(8px)' : 'translateY(14px)',
                                  transition:
                                    'opacity 190ms ease, transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
                                }}
                                className="pointer-events-none absolute inset-x-0 top-1/2 -mt-[6px] block truncate text-[11px] leading-[15px] text-[var(--u-muted)]"
                              >
                                {sec.description}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <span className="shrink-0 rounded-full border border-[var(--u-border)] bg-[var(--u-surface-2)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--u-muted)]">
                          {sec.models.length} 款
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                /* LEVEL 2: MODELS IN SELECTED GROUP (Strictly Fixed 56px Row Height!) */
                <div className="flex min-h-0 flex-1 flex-col">
                  {hasMultipleGroups && activeSection ? (
                    <button
                      type="button"
                      onClick={() => {
                        setHoveredCode(null)
                        setActiveGroupCode(null)
                      }}
                      className="mb-1.5 flex h-9 shrink-0 items-center justify-between rounded-xl bg-[var(--u-surface-2)] px-3 text-xs font-semibold text-[var(--u-text)] transition-colors hover:bg-[var(--u-surface-hover)]"
                    >
                      <span className="flex items-center gap-2">
                        <ArrowLeft size={14} className="text-[var(--u-muted)]" />
                        <ModelIcon
                          iconKey={activeSection.icon_key}
                          iconSvg={activeSection.icon_svg}
                          alt={activeSection.name}
                          size={15}
                        />
                        <span>{activeSection.name}</span>
                      </span>
                      <span className="text-[11px] font-normal text-[var(--u-muted)]">切换分组</span>
                    </button>
                  ) : null}

                  <div className="space-y-1 overflow-y-auto pr-0.5">
                    {(activeSection?.models ?? options).map((m) => {
                      const selected = m.code === currentModel?.code
                      const isHovered = hoveredCode === `model:${m.code}`
                      const subtitle = (m.description || '').trim()
                      const hasSubtitle = Boolean(subtitle)
                      const priceTag = m.display_points || m.minimum_points

                      return (
                        <button
                          key={m.code}
                          type="button"
                          data-studio-model-row={m.code}
                          onMouseEnter={() => setHoveredCode(`model:${m.code}`)}
                          onMouseLeave={() => setHoveredCode((c) => (c === `model:${m.code}` ? null : c))}
                          onFocus={() => setHoveredCode(`model:${m.code}`)}
                          onBlur={() => setHoveredCode((c) => (c === `model:${m.code}` ? null : c))}
                          onClick={() => {
                            onChange(m.code)
                            setOpen(false)
                          }}
                          className={cn(
                            'flex h-[56px] min-h-[56px] max-h-[56px] w-full items-center justify-between gap-2.5 overflow-hidden rounded-xl border px-3 text-left transition-colors duration-150',
                            selected
                              ? isCyan
                                ? 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)]'
                                : 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)]'
                              : 'border-transparent hover:bg-[var(--u-surface-hover)]',
                          )}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--u-border)] bg-[var(--u-surface)]">
                              <ModelIcon
                                iconKey={m.icon_key}
                                iconSvg={m.icon_svg}
                                groupIconKey={activeSection?.icon_key}
                                groupIconSvg={activeSection?.icon_svg}
                                alt={m.name}
                                size={16}
                              />
                            </span>

                            {/* STRICT 40px FIXED TEXT BOX — Primary title centered by default, shifts up on hover while subtitle reveals, ZERO outer height change! */}
                            <div className="relative h-10 min-w-0 flex-1 overflow-hidden">
                              <span
                                data-model-title
                                style={{
                                  transform: isHovered && hasSubtitle ? 'translateY(-8px)' : 'translateY(0px)',
                                  transition: 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
                                }}
                                className="absolute inset-x-0 top-1/2 -mt-[9px] block truncate text-[13px] font-bold leading-[18px] text-[var(--u-text)]"
                              >
                                {m.name}
                              </span>
                              {hasSubtitle ? (
                                <span
                                  data-model-subtitle
                                  style={{
                                    opacity: isHovered ? 1 : 0,
                                    transform: isHovered ? 'translateY(8px)' : 'translateY(14px)',
                                    transition:
                                      'opacity 190ms ease, transform 210ms cubic-bezier(0.22, 1, 0.36, 1)',
                                  }}
                                  className="pointer-events-none absolute inset-x-0 top-1/2 -mt-[6px] block truncate text-[11px] leading-[15px] text-[var(--u-muted)]"
                                >
                                  {subtitle}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {m.capabilityBadge ? (
                              <span
                                className={cn(
                                  'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                  m.capabilityBadge.tone === 'amber'
                                    ? 'border-amber-400/35 bg-amber-500/12 text-amber-300'
                                    : m.capabilityBadge.tone === 'cyan'
                                      ? 'border-cyan-400/30 bg-cyan-500/10 text-cyan-300'
                                      : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
                                )}
                              >
                                {m.capabilityBadge.label}
                              </span>
                            ) : null}
                            {priceTag ? (
                              <span className="rounded-md bg-[var(--u-surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--u-muted)]">
                                {Number(priceTag) > 0 ? `${Number(priceTag).toFixed(1).replace(/\.0$/, '')}分起` : priceTag}
                              </span>
                            ) : null}
                            {selected ? (
                              <Check
                                size={15}
                                className={isCyan ? 'text-[var(--u-cyan-text)]' : 'text-[var(--u-accent-text)]'}
                              />
                            ) : null}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </OverlayPortal>
    </div>
  )
}
