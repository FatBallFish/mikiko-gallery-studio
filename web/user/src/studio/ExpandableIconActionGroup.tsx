import React, { useState } from 'react'
import { cn } from '../../../shared/classnames'

export type ExpandableActionItem = {
  key: string
  label: string
  icon: React.ReactNode
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void
  tone?: 'default' | 'accent' | 'cyan' | 'danger'
  disabled?: boolean
}

/**
 * ExpandableIconActionGroup
 *
 * Compact icon buttons that smoothly stretch horizontally into "Icon + Label" on hover.
 *
 * Mathematical Hit-Target Stability Invariant:
 * 1. Adjacent outer `<button>` hit-boxes have ZERO gap (`gap-0`) and use a `2px` inner visual pill
 *    margin so buttons look cleanly spaced while having zero hover dead-zone between neighbors.
 * 2. Every button shares an identical collapsed width (`36px`) and identical expanded width (`98px`).
 *    Therefore, for ANY transition from button `i` to button `j` (left-to-right OR right-to-left),
 *    button `j`'s expanded interval `[x_j, x_j + 98]` is a strict mathematical superset of its
 *    pre-hover interval `[x_j_prev, x_j_prev + 36]`. The mouse cursor NEVER loses focus or lands on
 *    an unintended sibling button during expansion/collapse.
 */
export function ExpandableIconActionGroup({
  items,
  className = '',
  align = 'right',
}: {
  items: ExpandableActionItem[]
  className?: string
  align?: 'left' | 'right'
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null)

  if (!items.length) return null

  const toneStyles: Record<NonNullable<ExpandableActionItem['tone']>, { idle: string; active: string }> = {
    default: {
      idle: 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)]',
      active: 'border-[var(--u-border-strong)] bg-[var(--u-surface-hover)] text-[var(--u-text)] shadow-sm',
    },
    accent: {
      idle: 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-accent-text)]',
      active: 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)] shadow-sm',
    },
    cyan: {
      idle: 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-cyan-text)]',
      active: 'border-[var(--u-cyan-border)] bg-[var(--u-cyan-soft)] text-[var(--u-cyan-text)] shadow-sm',
    },
    danger: {
      idle: 'border-[var(--u-border)] bg-[var(--u-surface-2)] text-[var(--u-muted)]',
      active: 'border-rose-500/35 bg-rose-500/12 text-rose-400 shadow-sm',
    },
  }

  return (
    <div
      onMouseLeave={() => setActiveKey(null)}
      className={cn(
        'inline-flex items-center gap-0 select-none',
        align === 'right' ? 'justify-end' : 'justify-start',
        className,
      )}
    >
      {items.map((item) => {
        const isExpanded = activeKey === item.key && !item.disabled
        const tone = toneStyles[item.tone ?? 'default']
        return (
          <button
            key={item.key}
            type="button"
            disabled={item.disabled}
            aria-label={item.label}
            title={item.label}
            onMouseEnter={() => {
              if (!item.disabled) setActiveKey(item.key)
            }}
            onFocus={() => {
              if (!item.disabled) setActiveKey(item.key)
            }}
            onBlur={() => {
              setActiveKey((prev) => (prev === item.key ? null : prev))
            }}
            onClick={(e) => {
              e.stopPropagation()
              if (!item.disabled) item.onClick(e)
            }}
            style={{
              width: isExpanded ? 98 : 36,
              transition: 'width 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="group/exp relative flex h-9 shrink-0 items-center justify-center bg-transparent p-0.5 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span
              className={cn(
                'flex h-8 w-full items-center justify-center overflow-hidden rounded-xl border px-2 transition-colors duration-200',
                isExpanded ? tone.active : tone.idle,
              )}
            >
              <span className="flex shrink-0 items-center justify-center">{item.icon}</span>
              <span
                style={{
                  maxWidth: isExpanded ? 64 : 0,
                  opacity: isExpanded ? 1 : 0,
                  marginLeft: isExpanded ? 5 : 0,
                  transition:
                    'max-width 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 170ms ease, margin-left 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="overflow-hidden whitespace-nowrap text-[11px] font-semibold tracking-tight"
              >
                {item.label}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
