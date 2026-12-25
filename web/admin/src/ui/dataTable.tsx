import React, { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '../../../shared/classnames'
import {
  ChevronUpIcon,
  FilterIcon,
} from './listIcons'
import { AdminSelect, upgradeNativeSelectElement } from './adminPrimitives'

/* ------------------------------------------------------------------ *
 * 通用筛选字段配置
 * ------------------------------------------------------------------ */

export type FilterFieldDef = {
  key: string
  label: string
  /** primary 字段常驻显示，非 primary 字段默认折叠，点「高级筛选」展开 */
  primary?: boolean
  /** 输入控件（input/select 等） */
  control: React.ReactNode
  /** 可选最小宽度，默认 180px */
  minWidth?: string
  /** 可选最大宽度，默认 280px，避免字段过宽 */
  maxWidth?: string
}

/* ------------------------------------------------------------------ *
 * 通用列定义
 * ------------------------------------------------------------------ */

export type ColumnDef<T> = {
  key: string
  title: string
  /** 可选列宽提示；表格布局下作为 min-width 使用 */
  width?: string
  align?: 'left' | 'right' | 'center'
  kind?: 'text' | 'number' | 'code'
  /** 单元格渲染 */
  render: (row: T) => React.ReactNode
}

/* ------------------------------------------------------------------ *
 * React Bits 内联胶囊筛选命令栏：a-filters.rb-command-bar
 * ------------------------------------------------------------------ */

export function FilterBar({
  fields,
  actions,
  resultSummary,
  leadingSlot,
  defaultOpen = false,
  onSubmit,
  className,
}: {
  fields: FilterFieldDef[]
  actions?: React.ReactNode
  resultSummary?: React.ReactNode
  leadingSlot?: React.ReactNode
  defaultOpen?: boolean
  onSubmit?: () => void
  className?: string
}) {
  const [open, setOpen] = useState(defaultOpen)
  const primaryFields = fields.filter((field) => field.primary)
  const advancedFields = fields.filter((field) => !field.primary)

  const renderFilterCell = (field: FilterFieldDef) => {
    const upgraded = upgradeNativeSelectElement(field.control, { ariaLabel: field.label })
    if (upgraded.isSelect) {
      return (
        <div
          key={field.key}
          className="a-field rb-filter-cell"
          style={{ minWidth: field.minWidth ?? '164px', maxWidth: field.maxWidth }}
        >
          <span className="rb-filter-cell__label">{field.label}</span>
          {upgraded.control}
        </div>
      )
    }
    return (
      <label
        key={field.key}
        className="a-field rb-filter-cell"
        style={{ minWidth: field.minWidth ?? '164px', maxWidth: field.maxWidth }}
      >
        <span className="rb-filter-cell__label">{field.label}</span>
        {field.control}
      </label>
    )
  }

  return (
    <section
      className={cn('a-filters rb-command-bar', open && 'is-expanded', className)}
      onKeyDown={onSubmit ? (event) => {
        if (event.key !== 'Enter') return
        const target = event.target as HTMLElement | null
        if (target && target.tagName === 'INPUT') {
          event.preventDefault()
          onSubmit()
        }
      } : undefined}
    >
      {leadingSlot ? <div className="rb-command-bar__lead">{leadingSlot}</div> : null}
      <div className="rb-command-bar__main">
        <div className="a-filters__row rb-command-bar__fields">
          {primaryFields.map(renderFilterCell)}
        </div>
        {(resultSummary || advancedFields.length > 0 || actions) ? (
          <div className="a-filters__actions rb-command-bar__actions">
            {resultSummary ? (
              <span className="rb-command-bar__summary" aria-live="polite">
                {resultSummary}
              </span>
            ) : null}
            {advancedFields.length ? (
              <button
                type="button"
                className={cn('a-btn a-btn--sm a-btn--quiet rb-more-filter-btn', open && 'is-active')}
                aria-expanded={open}
                aria-label={open ? '收起高级筛选' : '展开高级筛选'}
                title={open ? '收起高级筛选' : '展开高级筛选'}
                onClick={() => setOpen(!open)}
              >
                {open ? <ChevronUpIcon /> : <FilterIcon />}
                <span>{open ? '收起' : '高级筛选'}</span>
                <em className="rb-more-filter-btn__count">{advancedFields.length}</em>
              </button>
            ) : null}
            {actions}
          </div>
        ) : null}
      </div>

      <AnimatePresence initial={false}>
        {advancedFields.length > 0 && open ? (
          <motion.div
            key="advanced-filters"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            style={{ overflow: 'hidden' }}
          >
            <div className="a-filters__row a-filters__more rb-command-bar__drawer">
              {advancedFields.map(renderFilterCell)}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  )
}

export function FilterToolbar({
  resultSummary,
  ...props
}: React.ComponentProps<typeof FilterBar> & { resultSummary?: React.ReactNode }) {
  return <FilterBar {...props} resultSummary={resultSummary} />
}

/* ------------------------------------------------------------------ *
 * 通用数据表格：a-table-wrap + a-table（100% 静止原地刷新，零闪烁/零高亮条）
 * ------------------------------------------------------------------ */

function resolveColumnWidthStyle(width?: string): React.CSSProperties | undefined {
  if (!width) return undefined
  const minmaxMatch = /^minmax\(\s*([^,]+)\s*,/.exec(width.trim())
  if (minmaxMatch) {
    return { minWidth: minmaxMatch[1]?.trim() }
  }
  return { width, minWidth: width }
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
  className,
  bodyClassName,
  renderAfterRow,
  minWidth = 900,
}: {
  columns: ColumnDef<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  empty?: React.ReactNode
  className?: string
  bodyClassName?: string
  renderAfterRow?: (row: T) => React.ReactNode
  minWidth?: number
  /** Kept for call-site signature compatibility; intentionally causes zero visual flash */
  refreshing?: boolean
}) {
  if (!rows.length && empty) {
    return <div className={className}>{empty}</div>
  }

  return (
    <div className={cn('a-table-wrap rb-table-wrap', className)}>
      <table className={cn('a-table rb-table', bodyClassName)} style={{ minWidth }}>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                style={resolveColumnWidthStyle(col.width)}
                className={cn(
                  col.align === 'right' && 'is-num',
                  col.align === 'center' && 'is-center',
                )}
              >
                {col.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const afterRow = renderAfterRow?.(row)
            return (
              <React.Fragment key={rowKey(row)}>
                <tr>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      style={resolveColumnWidthStyle(col.width)}
                      className={cn(
                        col.align === 'right' && 'is-num',
                        col.align === 'center' && 'is-center',
                        col.kind === 'code' && 'a-mono',
                      )}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
                {afterRow ? (
                  <tr className="a-table__after">
                    <td colSpan={columns.length}>{afterRow}</td>
                  </tr>
                ) : null}
              </React.Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div style={{ display: 'grid', gap: 1 }} role="status" aria-label="正在加载列表数据">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="a-skeleton" style={{ height: 52 }} />
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * 胶囊式现代分页栏：a-pager
 * ------------------------------------------------------------------ */

const pageSizeOptions = [10, 20, 50, 100] as const

export function Pager({
  page,
  pageSize,
  total,
  onChange,
  onPageSizeChange,
}: {
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
  onPageSizeChange?: (size: number) => void
}) {
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, total)
  const hasPrev = page > 1
  const hasNext = page * pageSize < total
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const pageNumbers = Array.from({ length: Math.min(pageCount, 5) }, (_, index) => {
    const first = Math.max(1, Math.min(page - 2, pageCount - 4))
    return first + index
  })

  return (
    <>
      <div className="a-pager__info">
        显示 <b>{start}–{end}</b> / 共 <b>{total}</b> 条
      </div>
      <div className="a-pager__controls">
        <button type="button" className="a-pager__btn" disabled={!hasPrev} aria-label="上一页" onClick={() => onChange(page - 1)}>‹</button>
        {pageNumbers.map((number) => (
          <button
            key={number}
            type="button"
            className={cn('a-pager__btn', number === page && 'is-active')}
            aria-current={number === page ? 'page' : undefined}
            onClick={() => onChange(number)}
          >
            {number}
          </button>
        ))}
        <button type="button" className="a-pager__btn" disabled={!hasNext} aria-label="下一页" onClick={() => onChange(page + 1)}>›</button>
      </div>
      {onPageSizeChange ? (
        <div className="a-pager__size">
          <span>每页</span>
          <AdminSelect
            size="sm"
            className="w-[88px]"
            ariaLabel="每页条数"
            value={String(pageSize)}
            options={pageSizeOptions.map((size) => ({ value: String(size), label: `${size} 条` }))}
            onValueChange={(next) => onPageSizeChange(Number(next))}
          />
        </div>
      ) : <span />}
    </>
  )
}

/* ------------------------------------------------------------------ *
 * 一体化悬浮列表工作台容器：rb-list-deck
 * ------------------------------------------------------------------ */

export function ListPage({
  filters,
  actions,
  resultSummary,
  pagination,
  children,
  className,
}: {
  filters?: React.ReactNode
  actions?: React.ReactNode
  resultSummary?: React.ReactNode
  pagination?: React.ReactNode
  /** Kept for compatibility; produces zero flash */
  refreshing?: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('rb-list-workspace', className)}>
      {filters ? <div className="rb-list-workspace__filters">{filters}</div> : null}
      <section className="a-panel a-panel--flush rb-list-deck">
        {actions || resultSummary ? (
          <header className="a-panel__head rb-list-deck__head">
            <div className="a-panel__head-copy">{resultSummary}</div>
            {actions ? <div className="a-row-actions">{actions}</div> : null}
          </header>
        ) : null}
        <div className="rb-list-deck__body">{children}</div>
        {pagination ? <footer className="a-pager rb-pager">{pagination}</footer> : null}
      </section>
    </div>
  )
}
