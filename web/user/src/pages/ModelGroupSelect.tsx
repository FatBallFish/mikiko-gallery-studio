import { useEffect, useLayoutEffect, useId, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { OverlayPortal } from '../ui/overlayPortal'
import { ArrowLeft, Check, ChevronDown, ChevronRight } from 'lucide-react'
import type { CapabilityModelGroup, RouteModelGroupMeta } from '../../../shared/api-types'
import { cn } from '../../../shared/classnames'
import { pointsText } from '../../../shared/pointsDisplay'
import { ModelIcon } from '../ModelIcon'

type PickerSection = { group?: RouteModelGroupMeta; models: CapabilityModelGroup[] }

function pointsSubject(raw?: string) {
  if (!raw?.trim()) return '0'
  return pointsText(raw)
}

const UNGROUPED = '__ungrouped__'

export function modelMenuGeometry(trigger: { left: number; top: number; bottom: number; width: number }, viewport: { left: number; top: number; width: number; height: number }) {
  const margin = 8
  const width = Math.min(trigger.width, viewport.width - margin * 2)
  const below = Math.max(0, viewport.top + viewport.height - margin - trigger.bottom - 6)
  const above = Math.max(0, trigger.top - viewport.top - margin - 6)
  const height = Math.min(320, Math.max(below, above))
  const top = below >= height ? trigger.bottom + 6 : trigger.top - 6 - height
  return { left: Math.max(viewport.left + margin, Math.min(trigger.left, viewport.left + viewport.width - width - margin)), top: Math.max(viewport.top + margin, Math.min(top, viewport.top + viewport.height - height - margin)), width, height }
}

// Progressive drill-down model picker. The dropdown is a single full-width
// column: level 1 lists the model groups, tapping one shows level 2 with
// that group's route models and a back row. Selecting always yields a
// concrete route model code. When the dropdown opens with a selection
// already made, it starts on that model's group so one tap adjusts it.
// A model without its own icon inherits the group icon it is listed under.
export function ModelGroupSelect({ options, value, onChange, groups }: {
  options: CapabilityModelGroup[]
  value: string
  onChange: (value: string) => void
  groups?: RouteModelGroupMeta[]
}) {
  const listboxID = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<number | null>(null)
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [level, setLevel] = useState<1 | 2>(1)
  const [activeGroupCode, setActiveGroupCode] = useState<string>(UNGROUPED)
  const [menuGeometry, setMenuGeometry] = useState<ReturnType<typeof modelMenuGeometry> | null>(null)

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current)
  }, [])

  function dismissMenu() {
    if (!open) return
    setOpen(false)
    setClosing(true)
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current)
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setClosing(false)
    }, 150)
  }

  useLayoutEffect(() => {
    if (!open) return
    const viewport = window.visualViewport
    const reposition = () => {
      const trigger = triggerRef.current?.getBoundingClientRect()
      if (!trigger) return
      setMenuGeometry(modelMenuGeometry(trigger, { left: viewport?.offsetLeft ?? 0, top: viewport?.offsetTop ?? 0, width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight }))
    }
    reposition()
    window.addEventListener('resize', reposition)
    document.addEventListener('scroll', reposition, true)
    viewport?.addEventListener('resize', reposition)
    viewport?.addEventListener('scroll', reposition)
    const observer = new ResizeObserver(reposition)
    if (triggerRef.current) observer.observe(triggerRef.current)
    return () => {
      window.removeEventListener('resize', reposition)
      document.removeEventListener('scroll', reposition, true)
      viewport?.removeEventListener('resize', reposition)
      viewport?.removeEventListener('scroll', reposition)
      observer.disconnect()
    }
  }, [open])

  const sections = useMemo<PickerSection[]>(() => {
    const configured = (groups ?? []).filter((group) => options.some((option) => (option.group_codes ?? []).includes(group.code)))
    const used = new Set<string>()
    const result: PickerSection[] = configured.map((group) => {
      const models = options.filter((option) => (option.group_codes ?? []).includes(group.code))
      models.forEach((model) => used.add(model.code))
      return { group, models }
    })
    const loose = options.filter((option) => !used.has(option.code))
    if (loose.length) result.push({ models: loose })
    return result.length ? result : [{ models: options }]
  }, [options, groups])

  const hasGroups = sections.length > 1 || sections.some((section) => section.group)
  const selectedModel = options.find((item) => item.code === value) ?? options[0]
  const selectedSection = sections.find((section) => section.models.some((model) => model.code === selectedModel?.code))
  const selectedGroup = selectedSection?.group
  const activeSection = sections.find((section) => (section.group?.code ?? UNGROUPED) === activeGroupCode) ?? sections[0]

  useEffect(() => {
    if (!open) return undefined
    const frame = window.requestAnimationFrame(() => panelRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open, level])

  function toggleOpen() {
    if (!open) {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current)
        closeTimerRef.current = null
      }
      setClosing(false)
      // Initialize once per opening; refreshed option objects must not undo Back.
      setLevel(selectedSection ? 2 : 1)
      setActiveGroupCode(selectedSection?.group?.code ?? UNGROUPED)
      setOpen(true)
      return
    }
    dismissMenu()
  }

  function showGroups() {
    panelRef.current?.focus()
    setLevel(1)
  }

  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node) || panelRef.current?.contains(event.target as Node)) return
      dismissMenu()
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [open])

  function closeAndFocus() {
    dismissMenu()
    window.setTimeout(() => triggerRef.current?.focus(), 0)
  }

  function select(code: string) {
    onChange(code)
    closeAndFocus()
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      if (level === 2 && hasGroups) {
        event.stopPropagation()
        showGroups()
        return
      }
      closeAndFocus()
    }
  }

  if (!selectedModel) return null
  return (
    <div
      ref={rootRef}
      className={cn('model-group-select', hasGroups && 'is-drilldown')}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null
        if (!rootRef.current?.contains(next) && !panelRef.current?.contains(next)) dismissMenu()
      }}
    >
      <button
        ref={triggerRef}
        id="workspace-model-group"
        type="button"
        className="model-group-select-trigger rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 py-2.5 shadow-sm transition-all duration-150 hover:border-[var(--u-accent-border)] active:scale-[0.99]"
        data-value={value}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={listboxID}
        onClick={toggleOpen}
      >
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-2)]">
          <ModelIcon
            iconKey={selectedModel.icon_key}
            iconSvg={selectedModel.icon_svg}
            groupIconKey={selectedGroup?.icon_key}
            groupIconSvg={selectedGroup?.icon_svg}
            size={20}
            alt=""
            className="model-group-select-trigger-icon"
          />
        </span>
        <motion.span
          key={selectedModel.code}
          initial={{ opacity: 0.55, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 460, damping: 30 }}
          className="model-group-select-copy"
        >
          <strong className="flex items-center gap-2 text-[13px] font-semibold text-[var(--u-text)]">
            <span className="truncate">{selectedModel.name}</span>
            {selectedGroup ? (
              <span className="shrink-0 rounded-md bg-[var(--u-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--u-accent-text)]">
                {selectedGroup.name}
              </span>
            ) : null}
          </strong>
        </motion.span>
        {selectedModel.minimum_points ? <span className="model-group-select-subject rounded-lg border border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--u-accent-text)]" aria-label={`最低消耗 ${pointsSubject(selectedModel.minimum_points)}`}>◈{pointsSubject(selectedModel.minimum_points)}</span> : null}
        <ChevronDown className={cn('model-group-select-chevron shrink-0 text-[var(--u-muted)] transition-transform duration-200', open && 'rotate-180')} size={16} aria-hidden="true" />
      </button>
      {open || closing ? (
        <OverlayPortal><div
          id={listboxID}
          ref={panelRef}
          tabIndex={-1}
          data-state={open ? 'open' : 'closed'}
          className={cn(
            'model-group-select-menu rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-2 text-[var(--u-text)] shadow-[var(--u-popover-shadow)]',
            open ? 'is-opening' : 'is-closing pointer-events-none',
            level === 2 && 'is-level2',
          )}
          style={{ position: 'fixed', zIndex: 80, right: 'auto', ...menuGeometry, visibility: menuGeometry ? 'visible' : 'hidden', overflowY: 'auto' }}
          role="dialog"
          aria-label={hasGroups && level === 1 ? '选择模型分组' : '选择路由模型'}
        >
          {hasGroups ? (
            <div className="model-group-select-page" data-level={level} style={{ height: '100%' }}>
              <div className="model-group-select-level" data-level="1" hidden={level !== 1} inert={level !== 1} aria-hidden={level !== 1}>
                <ul className="model-group-select-list" role="group" aria-label="模型分组">
                  {sections.map((section) => {
                    const key = section.group?.code ?? UNGROUPED
                    const containsSelected = section.models.some((m) => m.code === value)
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          className={cn('model-group-select-row model-group-select-row--group', containsSelected && 'is-active')}
                          onClick={() => {
                            panelRef.current?.focus()
                            setActiveGroupCode(key)
                            setLevel(2)
                          }}
                        >
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--u-border)] bg-[var(--u-surface-2)]">
                            {section.group ? (
                              <ModelIcon iconKey={section.group.icon_key} iconSvg={section.group.icon_svg} size={18} alt="" />
                            ) : (
                              <ModelIcon size={18} alt="" />
                            )}
                          </span>
                          <span className="model-group-select-row-copy is-hover-reveal">
                            <strong>{section.group?.name ?? '其他模型'}</strong>
                            <small>{section.models.map((m) => m.name.split('·')[0].trim()).slice(0, 3).join(' · ') || `${section.models.length} 个可用模型`}</small>
                          </span>
                          <span className="shrink-0 rounded-md border border-[var(--u-border)] bg-[var(--u-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--u-muted)]">
                            {section.models.length}
                          </span>
                          <ChevronRight size={14} className="shrink-0 text-[var(--u-muted)]" aria-hidden="true" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
              <div className="model-group-select-level" data-level="2" hidden={level !== 2} inert={level !== 2} aria-hidden={level !== 2}>
                <button
                  type="button"
                  className="model-group-select-back"
                  onClick={showGroups}
                  aria-label="返回模型分组列表"
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  {activeSection?.group ? (
                    <>
                      <ModelIcon iconKey={activeSection.group.icon_key} iconSvg={activeSection.group.icon_svg} size={16} alt="" />
                      <span>{activeSection.group.name}</span>
                    </>
                  ) : (
                    <span>其他模型</span>
                  )}
                  <span className="ml-auto font-mono text-[10px] font-normal text-[var(--u-muted)]">切换分组</span>
                </button>
                <ul className="model-group-select-list" role="listbox" aria-label="路由模型">
                  {(activeSection?.models ?? []).map((item) => (
                    <li key={item.code}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={item.code === value}
                        className={cn('model-group-select-row model-group-select-row--model', item.code === value && 'is-active')}
                        onClick={() => select(item.code)}
                      >
                        <ModelIcon
                          iconKey={item.icon_key}
                          iconSvg={item.icon_svg}
                          groupIconKey={activeSection?.group?.icon_key}
                          groupIconSvg={activeSection?.group?.icon_svg}
                          size={20}
                          alt=""
                        />
                        <span className={cn('model-group-select-row-copy', item.description?.trim() && 'is-hover-reveal')} title={item.description?.trim() || undefined}>
                          <strong>{item.name}</strong>
                          {item.description?.trim() ? <small>{item.description}</small> : null}
                        </span>
                        {item.minimum_points ? <span className="model-group-select-subject" aria-label={`最低消耗 ${pointsSubject(item.minimum_points)}`}>◈{pointsSubject(item.minimum_points)}</span> : null}
                        <Check className={cn('model-group-select-check', item.code !== value && 'invisible')} size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <ul className="model-group-select-list" role="listbox" aria-label="路由模型">
              {options.map((item) => (
                <li key={item.code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={item.code === value}
                    className={cn('model-group-select-row model-group-select-row--model', item.code === value && 'is-active')}
                    onClick={() => select(item.code)}
                  >
                    <ModelIcon iconKey={item.icon_key} iconSvg={item.icon_svg} size={20} alt="" />
                    <span className={cn('model-group-select-row-copy', item.description?.trim() && 'is-hover-reveal')} title={item.description?.trim() || undefined}>
                      <strong>{item.name}</strong>
                      {item.description?.trim() ? <small>{item.description}</small> : null}
                    </span>
                    {item.minimum_points ? <span className="model-group-select-subject" aria-label={`最低消耗 ${pointsSubject(item.minimum_points)}`}>◈{pointsSubject(item.minimum_points)}</span> : null}
                    <Check className={cn('model-group-select-check', item.code !== value && 'invisible')} size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div></OverlayPortal>
      ) : null}
    </div>
  )
}
