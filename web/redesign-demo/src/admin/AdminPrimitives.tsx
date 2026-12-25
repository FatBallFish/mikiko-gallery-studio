import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CaretDown, Check, Info, X } from '@phosphor-icons/react'

/* ============================================================================
 * 1. AdminInfoPopover — Solves all 4 `FieldHint` bugs:
 *    - Crisp Phosphor SVG `<Info />` (never raw `'i'` character)
 *    - `type="button"` + `stopPropagation` (never triggers parent `<label>` focus)
 *    - 120ms hover intent delay + AnimatePresence spring motion + pointer arrow
 *    - Scoped `--adm-popover-bg` / `--adm-popover-text` (high contrast in BOTH Light & Dark!)
 * ========================================================================== */
export function AdminInfoPopover({ content }: { content: string }) {
  const [open, setOpen] = useState(false)
  const timerRef = useRef<number | null>(null)

  const handleEnter = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setOpen(true), 120)
  }

  const handleLeave = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setOpen(false), 90)
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  return (
    <span
      className="relative inline-flex items-center"
      onPointerEnter={handleEnter}
      onPointerLeave={handleLeave}
    >
      <button
        type="button"
        aria-label={content}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--adm-text-muted)] transition-colors hover:bg-[var(--adm-accent-soft)] hover:text-[var(--adm-accent)] focus:outline-none"
      >
        <Info size={13.5} weight="bold" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="tooltip"
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 3, scale: 0.96 }}
            transition={{ duration: 0.14 }}
            className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-60 -translate-x-1/2 rounded-xl border border-[var(--adm-popover-border)] bg-[var(--adm-popover-bg)] px-3 py-2 text-xs leading-relaxed font-normal text-[var(--adm-popover-text)] shadow-xl"
          >
            {content}
            <span
              aria-hidden="true"
              className="absolute top-full left-1/2 -mt-[5px] h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b border-[var(--adm-popover-border)] bg-[var(--adm-popover-bg)]"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </span>
  )
}

/* ============================================================================
 * 2. AdminFormGrid & AdminField — Pixel-Perfect Side-by-Side Alignment
 *    - Locked `h-5` (20px) label row so presence/absence of InfoPopover never shifts height
 *    - Locked `h-9` (36px) control row
 *    - `flex flex-col justify-start` inside `items-start` grid:
 *      Even when Column A has an error/hint below and Column B does not,
 *      both `36px` inputs remain 100% horizontally aligned!
 * ========================================================================== */
export function AdminFormGrid({
  children,
  cols = 2,
}: {
  children: React.ReactNode
  cols?: 1 | 2 | 3
}) {
  const gridCols =
    cols === 1
      ? 'grid-cols-1'
      : cols === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2'
  return <div className={`grid ${gridCols} items-start gap-x-4 gap-y-4`}>{children}</div>
}

export function AdminField({
  label,
  required,
  tooltip,
  hint,
  error,
  children,
  className = '',
}: {
  label: string
  required?: boolean
  tooltip?: string
  hint?: string
  error?: string | null
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={`flex min-w-0 flex-col justify-start gap-1.5 ${className}`}>
      <div className="flex h-5 items-center gap-1.5">
        <label className="truncate text-[12.5px] font-medium text-[var(--adm-text)]">
          {label}
          {required && <span className="ml-0.5 text-rose-500">*</span>}
        </label>
        {tooltip && <AdminInfoPopover content={tooltip} />}
      </div>

      {/* Control wrapper */}
      <div className="min-w-0">{children}</div>

      {/* Bottom message slot — never stretches sibling column's input! */}
      {error ? (
        <p className="text-[11.5px] leading-snug font-medium text-rose-500">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11.5px] leading-snug text-[var(--adm-text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/* ============================================================================
 * 3. AdminInlineActionField — Input + Action Button Row
 *    Directly fixes the SMTP "测试收件邮箱 + 发送测试邮件" bug where validation error
 *    pushed the button down below the input!
 * ========================================================================== */
export function AdminInlineActionField({
  label,
  tooltip,
  hint,
  error,
  input,
  action,
}: {
  label: string
  tooltip?: string
  hint?: string
  error?: string | null
  input: React.ReactNode
  action: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col justify-start gap-1.5">
      <div className="flex h-5 items-center gap-1.5">
        <label className="truncate text-[12.5px] font-medium text-[var(--adm-text)]">
          {label}
        </label>
        {tooltip && <AdminInfoPopover content={tooltip} />}
      </div>

      {/* Input and Button share a locked 36px horizontal row */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{input}</div>
        <div className="shrink-0">{action}</div>
      </div>

      {error ? (
        <p className="text-[11.5px] leading-snug font-medium text-rose-500">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11.5px] leading-snug text-[var(--adm-text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/* ============================================================================
 * 4. Standardized 36px Controls (Input, Select, Switch, CheckboxChip, Button)
 * ========================================================================== */
export function AdminInput({
  hasError,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { hasError?: boolean }) {
  return (
    <input
      {...props}
      className={`block h-9 w-full rounded-lg border bg-[var(--adm-input-bg)] px-3 text-[13px] leading-9 text-[var(--adm-text)] placeholder:text-[var(--adm-text-muted)] transition-colors focus:outline-none ${
        hasError
          ? 'border-rose-500 focus:border-rose-500'
          : 'border-[var(--adm-border)] focus:border-[var(--adm-accent)]'
      } ${className}`}
    />
  )
}

export function AdminSelect({
  options,
  value,
  onChange,
  className = '',
}: {
  options: { value: string; label: string }[]
  value: string
  onChange: (val: string) => void
  className?: string
}) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none' }}
        className="block h-9 w-full truncate appearance-none rounded-lg border border-[var(--adm-border)] bg-[var(--adm-input-bg)] py-0 pr-8 pl-3 text-[13px] leading-9 text-[var(--adm-text)] transition-colors focus:border-[var(--adm-accent)] focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <CaretDown
        size={13.5}
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--adm-text-muted)]"
      />
    </div>
  )
}

export function AdminSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex h-9 w-auto items-center gap-2.5 text-left"
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[var(--adm-accent)]' : 'bg-slate-500/35'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </span>
      {label && (
        <span className="text-[13px] text-[var(--adm-text)]">{label}</span>
      )}
    </button>
  )
}

export function AdminCheckboxChip({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`inline-flex h-8 w-auto items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
        checked
          ? 'border-[var(--adm-accent)] bg-[var(--adm-accent-soft)] text-[var(--adm-accent)]'
          : 'border-[var(--adm-border)] bg-[var(--adm-input-bg)] text-[var(--adm-text-secondary)] hover:border-[var(--adm-border-strong)]'
      }`}
    >
      <span
        className={`flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border ${
          checked
            ? 'border-[var(--adm-accent)] bg-[var(--adm-accent)] text-white'
            : 'border-[var(--adm-border-strong)]'
        }`}
      >
        {checked && <Check size={10} weight="bold" />}
      </span>
      <span>{label}</span>
    </button>
  )
}

export function AdminButton({
  children,
  variant = 'secondary',
  onClick,
  icon,
  type = 'button',
  className = '',
}: {
  children: React.ReactNode
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  onClick?: () => void
  icon?: React.ReactNode
  type?: 'button' | 'submit'
  className?: string
}) {
  // Guaranteed explicit text colors — never defeated by unlayered CSS!
  const variantClasses =
    variant === 'primary'
      ? 'bg-[var(--adm-accent)] hover:bg-[var(--adm-accent-hover)] text-white border-transparent shadow-sm'
      : variant === 'danger'
        ? 'bg-rose-500/12 hover:bg-rose-500/20 text-rose-500 border-rose-500/30'
        : variant === 'ghost'
          ? 'bg-transparent hover:bg-[var(--adm-surface-hover)] text-[var(--adm-text-secondary)] border-transparent'
          : 'bg-[var(--adm-surface)] hover:bg-[var(--adm-surface-hover)] text-[var(--adm-text)] border-[var(--adm-border)]'

  return (
    <button
      type={type}
      onClick={onClick}
      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3.5 text-[13px] font-medium whitespace-nowrap transition-all active:scale-[0.98] ${variantClasses} ${className}`}
    >
      {icon}
      <span>{children}</span>
    </button>
  )
}

export function AdminBadge({
  tone = 'neutral',
  children,
}: {
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral'
  children: React.ReactNode
}) {
  const map = {
    success: 'bg-emerald-500/12 text-emerald-500 border-emerald-500/25',
    warning: 'bg-amber-500/12 text-amber-500 border-amber-500/25',
    danger: 'bg-rose-500/12 text-rose-500 border-rose-500/25',
    info: 'bg-blue-500/12 text-blue-500 border-blue-500/25',
    neutral:
      'bg-slate-500/10 text-[var(--adm-text-secondary)] border-[var(--adm-border)]',
  }
  return (
    <span
      className={`inline-flex w-auto items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap ${map[tone]}`}
    >
      {children}
    </span>
  )
}

/* ============================================================================
 * 5. AdminDataTable — Honors Column Widths & Non-Wrapping Single-Row Pagination
 *    Fixes:
 *    - `col.width` ignored in old `DataTable`
 *    - `每\n页` vertical text wrap & 900px full-width page-size `<select>`
 * ========================================================================== */
export interface AdminColumn<T> {
  key: string
  header: string
  width?: string
  align?: 'left' | 'right'
  render: (row: T) => React.ReactNode
}

export function AdminDataTable<T>({
  columns,
  rows,
  rowKey,
  totalCount,
}: {
  columns: AdminColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  totalCount?: number
}) {
  const [pageSize, setPageSize] = useState('20')

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--adm-border)] bg-[var(--adm-surface)]">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] text-[12px] font-medium text-[var(--adm-text-secondary)]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={`px-4 py-2.5 whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--adm-border)]">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="transition-colors hover:bg-[var(--adm-surface-hover)]"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 align-middle text-[var(--adm-text)] ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Compact Non-Wrapping Pagination Footer (Zero `每\n页` wrap, locked 84px select!) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] px-4 py-2.5 text-xs text-[var(--adm-text-secondary)]">
        <span className="tabular-nums whitespace-nowrap">
          共 <strong className="text-[var(--adm-text)]">{totalCount ?? rows.length}</strong> 条记录
        </span>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <span>每页显示</span>
            <AdminSelect
              value={pageSize}
              onChange={setPageSize}
              className="w-[82px]"
              options={[
                { value: '10', label: '10 条' },
                { value: '20', label: '20 条' },
                { value: '50', label: '50 条' },
              ]}
            />
          </div>

          <div className="flex items-center gap-1 whitespace-nowrap">
            <button
              type="button"
              className="rounded-md border border-[var(--adm-border)] bg-[var(--adm-surface)] px-2.5 py-1 text-xs hover:bg-[var(--adm-surface-hover)]"
            >
              上一页
            </button>
            <span className="tabular-nums px-2 font-mono">1 / 1</span>
            <button
              type="button"
              className="rounded-md border border-[var(--adm-border)] bg-[var(--adm-surface)] px-2.5 py-1 text-xs hover:bg-[var(--adm-surface-hover)]"
            >
              下一页
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ============================================================================
 * 6. AdminDrawer — Spring Slide-Over Drawer (Supports Stacked 2nd Layer!)
 * ========================================================================== */
export function AdminDrawer({
  open,
  title,
  subtitle,
  widthClass = 'max-w-xl',
  stacked = false,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  subtitle?: string
  widthClass?: string
  stacked?: boolean
  onClose: () => void
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className={`fixed inset-0 ${
            stacked ? 'z-[65]' : 'z-50'
          } flex justify-end bg-black/55 backdrop-blur-[2px]`}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 350, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className={`flex h-full w-full ${widthClass} flex-col border-l border-[var(--adm-border)] bg-[var(--adm-surface)] text-[var(--adm-text)] shadow-2xl`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--adm-border)] px-6 py-4">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--adm-text)]">
                  {title}
                </h3>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-[var(--adm-text-secondary)]">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--adm-border)] p-1.5 text-[var(--adm-text-secondary)] hover:bg-[var(--adm-surface-hover)] hover:text-[var(--adm-text)]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">{children}</div>

            {footer && (
              <div className="flex items-center justify-end gap-2.5 border-t border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] px-6 py-3.5">
                {footer}
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
