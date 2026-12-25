import React, { useEffect, useId, useRef, useState } from 'react'
import * as SelectPrimitive from '@radix-ui/react-select'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Info, Search, SlidersHorizontal, X } from 'lucide-react'
import { cn } from '../../../shared/classnames'

const EMPTY_VALUE_SENTINEL = '__ADMIN_EMPTY__'

export type AdminSelectOption = {
  value: string
  label: string
  description?: string
  disabled?: boolean
}

export function AdminSelect({
  value,
  onValueChange,
  options,
  placeholder = '请选择...',
  disabled = false,
  size = 'md',
  id,
  ariaLabel,
  ariaDescribedBy,
  ariaInvalid,
  ariaRequired,
  className,
  style,
}: {
  value: string
  onValueChange: (value: string) => void
  options: readonly AdminSelectOption[]
  placeholder?: string
  disabled?: boolean
  size?: 'md' | 'sm'
  id?: string
  ariaLabel?: string
  ariaDescribedBy?: string
  ariaInvalid?: boolean
  ariaRequired?: boolean
  className?: string
  style?: React.CSSProperties
}) {
  const normalizedOptions = options.length
    ? options
    : value
      ? [{ value, label: value }]
      : [{ value: '', label: placeholder, disabled: true }]

  const hasExactMatch = normalizedOptions.some((opt) => opt.value === value)
  const effectiveOptions = !hasExactMatch && value !== ''
    ? [{ value, label: value }, ...normalizedOptions]
    : normalizedOptions

  const mappedValue = value === ''
    ? (effectiveOptions.some((opt) => opt.value === '') ? EMPTY_VALUE_SENTINEL : undefined)
    : value

  return (
    <SelectPrimitive.Root
      value={mappedValue}
      disabled={disabled}
      onValueChange={(next) => {
        onValueChange(next === EMPTY_VALUE_SENTINEL ? '' : next)
      }}
    >
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-required={ariaRequired}
        style={style}
        className={cn(
          'group inline-flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--a-line-2)] bg-[var(--a-surface)] text-left font-medium text-[var(--a-ink)] outline-none transition-all duration-150 hover:border-[var(--a-ink-3)] focus-visible:border-[var(--a-accent)] focus-visible:ring-2 focus-visible:ring-[var(--a-accent-soft)] data-[placeholder]:text-[var(--a-ink-3)] data-[state=open]:border-[var(--a-accent)] data-[state=open]:ring-2 data-[state=open]:ring-[var(--a-accent-soft)] disabled:cursor-not-allowed disabled:opacity-50',
          size === 'sm' ? 'h-[34px] min-h-[34px] px-2.5 text-[12.5px]' : 'h-[38px] min-h-[38px] px-3 text-[13.5px]',
          className,
        )}
      >
        <span className="min-w-0 flex-1 truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown
            className="size-4 shrink-0 text-[var(--a-ink-3)] transition-transform duration-200 group-data-[state=open]:rotate-180"
            aria-hidden="true"
          />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className="a-radix-popover z-[240] max-h-[310px] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-[var(--a-line-2)] bg-[var(--a-surface)] p-1 text-[var(--a-ink)] shadow-[var(--a-shadow-lg)]"
        >
          <SelectPrimitive.Viewport className="max-h-[294px] overflow-y-auto p-0.5">
            {effectiveOptions.map((opt, index) => {
              const itemValue = opt.value === '' ? EMPTY_VALUE_SENTINEL : opt.value
              return (
                <SelectPrimitive.Item
                  key={`${itemValue}-${index}`}
                  value={itemValue}
                  disabled={opt.disabled}
                  className="relative flex cursor-pointer select-none items-center justify-between gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium text-[var(--a-ink-2)] outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-[var(--a-surface-2)] data-[highlighted]:text-[var(--a-ink)] data-[state=checked]:bg-[var(--a-accent-soft)] data-[state=checked]:font-semibold data-[state=checked]:text-[var(--a-accent)]"
                >
                  <div className="min-w-0 flex-1">
                    <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                    {opt.description ? (
                      <div className="mt-0.5 truncate text-[11px] font-normal text-[var(--a-ink-3)]">{opt.description}</div>
                    ) : null}
                  </div>
                  <SelectPrimitive.ItemIndicator>
                    <Check className="size-3.5 shrink-0 text-[var(--a-accent)]" strokeWidth={2.4} aria-hidden="true" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              )
            })}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  )
}

export function sanitizeNumericInput(
  raw: string,
  mode: 'integer' | 'decimal' = 'integer',
  allowNegative = false,
): string {
  if (!raw) return ''
  const halfWidth = raw
    .replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/[。．]/g, mode === 'decimal' ? '.' : '')
    .replace(/[－—–]/g, allowNegative ? '-' : '')

  let out = ''
  let hasDecimal = false
  for (let i = 0; i < halfWidth.length; i += 1) {
    const ch = halfWidth[i]!
    if (ch >= '0' && ch <= '9') {
      out += ch
      continue
    }
    if (allowNegative && ch === '-' && out.length === 0) {
      out += '-'
      continue
    }
    if (mode === 'decimal' && ch === '.' && !hasDecimal) {
      out += out === '' || out === '-' ? '0.' : '.'
      hasDecimal = true
    }
  }
  return out
}

export function AdminNumberInput({
  value,
  onValueChange,
  mode = 'integer',
  allowNegative = false,
  placeholder,
  disabled = false,
  size = 'md',
  prefix,
  suffix,
  id,
  name,
  ariaLabel,
  ariaDescribedBy,
  ariaInvalid,
  onBlur,
  onKeyDown,
  className,
}: {
  value: string | number
  onValueChange: (value: string) => void
  mode?: 'integer' | 'decimal'
  allowNegative?: boolean
  placeholder?: string
  disabled?: boolean
  size?: 'md' | 'sm'
  prefix?: React.ReactNode
  suffix?: React.ReactNode
  id?: string
  name?: string
  ariaLabel?: string
  ariaDescribedBy?: string
  ariaInvalid?: boolean
  onBlur?: React.FocusEventHandler<HTMLInputElement>
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>
  className?: string
}) {
  const stringValue = value === null || value === undefined ? '' : String(value)

  const handleChange = (raw: string) => {
    const sanitized = sanitizeNumericInput(raw, mode, allowNegative)
    onValueChange(sanitized)
  }

  if (!prefix && !suffix) {
    return (
      <input
        id={id}
        name={name}
        type="text"
        inputMode={mode === 'decimal' ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={stringValue}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        onChange={(event) => handleChange(event.target.value)}
        className={cn(
          'a-input a-num',
          size === 'sm' && 'a-input--sm',
          className,
        )}
      />
    )
  }

  return (
    <div
      className={cn(
        'flex w-full items-center gap-1.5 rounded-lg border border-[var(--a-line-2)] bg-[var(--a-surface)] px-2.5 transition-all duration-150 focus-within:border-[var(--a-accent)] focus-within:ring-2 focus-within:ring-[var(--a-accent-soft)]',
        size === 'sm' ? 'h-[34px] min-h-[34px] text-[12.5px]' : 'h-[38px] min-h-[38px] text-[13.5px]',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      {prefix ? <span className="shrink-0 select-none font-mono text-xs text-[var(--a-ink-3)]">{prefix}</span> : null}
      <input
        id={id}
        name={name}
        type="text"
        inputMode={mode === 'decimal' ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={stringValue}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        onChange={(event) => handleChange(event.target.value)}
        className="a-num h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[var(--a-ink)] outline-none placeholder:text-[var(--a-ink-3)]"
      />
      {suffix ? <span className="shrink-0 select-none font-mono text-xs text-[var(--a-ink-3)]">{suffix}</span> : null}
    </div>
  )
}

export function AdminSearchInput({
  value,
  onValueChange,
  onSubmit,
  onClear,
  placeholder = '输入关键词，按回车搜索...',
  disabled = false,
  size = 'md',
  id,
  ariaLabel,
  className,
}: {
  value: string
  onValueChange: (value: string) => void
  onSubmit?: () => void
  onClear?: () => void
  placeholder?: string
  disabled?: boolean
  size?: 'md' | 'sm'
  id?: string
  ariaLabel?: string
  className?: string
}) {
  return (
    <div className={cn('relative flex w-full items-center', className)}>
      <Search
        className="pointer-events-none absolute left-3 size-3.5 text-[var(--a-ink-3)]"
        aria-hidden="true"
      />
      <input
        id={id}
        type="text"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && onSubmit) {
            event.preventDefault()
            onSubmit()
          }
          if (event.key === 'Escape' && value) {
            event.stopPropagation()
            onValueChange('')
            onClear?.()
          }
        }}
        className={cn(
          'a-input',
          size === 'sm' && 'a-input--sm',
          'a-input--with-lead',
          value && !disabled && 'a-input--with-trail',
        )}
      />
      {value && !disabled ? (
        <button
          type="button"
          aria-label="清空搜索词"
          onClick={() => {
            onValueChange('')
            onClear?.()
          }}
          className="absolute right-2 grid size-5 place-items-center rounded-md border-0 bg-transparent p-0 text-[var(--a-ink-3)] transition-colors hover:bg-[var(--a-surface-2)] hover:text-[var(--a-ink)]"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}

export function AdminCollapsibleSection({
  title,
  summary,
  defaultOpen = false,
  children,
  className,
}: {
  title: string
  summary?: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(defaultOpen)
  const contentId = useId()

  return (
    <div
      className={cn(
        'overflow-hidden rounded-xl border border-[var(--a-line)] bg-[var(--a-surface-2)]/55 transition-colors',
        open && 'border-[var(--a-line-2)] bg-[var(--a-surface)]',
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent px-4 py-3 text-left transition-colors hover:bg-[var(--a-surface-2)]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-md border border-[var(--a-line)] bg-[var(--a-surface)] text-[var(--a-ink-2)]">
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[var(--a-ink)]">{title}</div>
            {summary ? <div className="truncate text-xs text-[var(--a-ink-3)]">{summary}</div> : null}
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--a-ink-3)]">
          <span>{open ? '收起' : '展开配置'}</span>
          <ChevronDown
            className={cn('size-4 transition-transform duration-200', open && 'rotate-180')}
            aria-hidden="true"
          />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            id={contentId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="grid gap-4 border-t border-[var(--a-line)] px-4 py-4">
              {children}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

export function AdminTooltip({
  content,
  children,
  side = 'top',
}: {
  content: React.ReactNode
  children: React.ReactElement
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <TooltipPrimitive.Provider delayDuration={160}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={6}
            className="a-radix-popover z-[260] max-w-[260px] rounded-lg border border-[var(--a-line-2)] bg-[var(--a-surface)] px-2.5 py-1.5 text-xs font-medium leading-relaxed text-[var(--a-ink)] shadow-[var(--a-shadow-lg)]"
          >
            {content}
            <TooltipPrimitive.Arrow className="fill-[var(--a-surface)]" width={10} height={5} />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

function flattenText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(flattenText).join('')
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return flattenText(node.props.children)
  return ''
}

function collectSelectOptions(children: React.ReactNode): AdminSelectOption[] {
  const result: AdminSelectOption[] = []
  const visit = (child: React.ReactNode) => {
    if (child === null || child === undefined || typeof child === 'boolean') return
    if (Array.isArray(child)) {
      child.forEach(visit)
      return
    }
    if (!React.isValidElement<{ value?: string | number; disabled?: boolean; children?: React.ReactNode }>(child)) return
    if (child.type === React.Fragment) {
      visit(child.props.children)
      return
    }
    if (child.type === 'option') {
      const label = flattenText(child.props.children)
      const rawVal = child.props.value !== undefined ? String(child.props.value) : label
      result.push({
        value: rawVal,
        label: label || rawVal,
        disabled: Boolean(child.props.disabled),
      })
    }
  }
  React.Children.forEach(children, visit)
  return result
}

type NativeSelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  children?: React.ReactNode
}

export function upgradeNativeSelectElement(
  control: React.ReactNode,
  meta?: {
    id?: string
    ariaLabel?: string
    ariaDescribedBy?: string
    ariaInvalid?: boolean
  },
): { control: React.ReactNode; isSelect: boolean } {
  if (!React.isValidElement<NativeSelectProps>(control) || control.type !== 'select' || control.props.multiple) {
    return { control, isSelect: false }
  }
  const props = control.props
  const options = collectSelectOptions(props.children)
  const rawClass = props.className ?? ''
  const isSmall = rawClass.includes('a-select--sm')
  const cleanedClass = rawClass
    .split(/\s+/)
    .filter((token) => token && token !== 'a-select' && token !== 'a-select--sm')
    .join(' ')

  const currentValue = props.value !== undefined && props.value !== null
    ? String(props.value)
    : props.defaultValue !== undefined && props.defaultValue !== null
      ? String(props.defaultValue)
      : options[0]?.value ?? ''

  return {
    isSelect: true,
    control: (
      <AdminSelect
        id={props.id ?? meta?.id}
        value={currentValue}
        options={options}
        disabled={Boolean(props.disabled)}
        size={isSmall ? 'sm' : 'md'}
        ariaLabel={props['aria-label'] ?? meta?.ariaLabel}
        ariaDescribedBy={props['aria-describedby'] ?? meta?.ariaDescribedBy}
        ariaInvalid={Boolean(props['aria-invalid'] ?? meta?.ariaInvalid)}
        ariaRequired={Boolean(props['aria-required'] ?? props.required)}
        className={cleanedClass || undefined}
        style={props.style}
        onValueChange={(nextValue) => {
          if (!props.onChange) return
          const syntheticEvent = {
            target: { value: nextValue },
            currentTarget: { value: nextValue },
            preventDefault: () => undefined,
            stopPropagation: () => undefined,
          } as unknown as React.ChangeEvent<HTMLSelectElement>
          props.onChange(syntheticEvent)
        }}
      />
    ),
  }
}

export function AdminSwitch({
  checked,
  onCheckedChange,
  disabled = false,
  label,
  description,
  id,
  ariaLabel,
  className,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  label?: React.ReactNode
  description?: React.ReactNode
  id?: string
  ariaLabel?: string
  className?: string
}) {
  const generatedId = useId()
  const switchId = id ?? generatedId

  const switchNode = (
    <SwitchPrimitive.Root
      id={switchId}
      role="switch"
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
      onCheckedChange={onCheckedChange}
      className={cn(
        'relative inline-flex h-[22px] w-[40px] shrink-0 cursor-pointer items-center rounded-full border border-[var(--a-line-2)] bg-[var(--a-surface-3)] p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--a-accent)] disabled:cursor-not-allowed disabled:opacity-45 data-[state=checked]:border-[var(--a-accent)] data-[state=checked]:bg-[var(--a-accent)]',
        !label && className,
      )}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-4 rounded-full bg-white shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-[17px] data-[state=unchecked]:translate-x-0" />
    </SwitchPrimitive.Root>
  )

  if (!label) return switchNode

  return (
    <div className={cn('inline-flex max-w-full items-start gap-2.5', disabled && 'opacity-60', className)}>
      <div className="pt-0.5">{switchNode}</div>
      <div className="grid min-w-0 gap-0.5">
        <label
          htmlFor={switchId}
          className={cn('text-[13px] font-medium leading-snug text-[var(--a-ink)]', !disabled && 'cursor-pointer')}
        >
          {label}
        </label>
        {description ? <span className="text-xs leading-relaxed text-[var(--a-ink-3)]">{description}</span> : null}
      </div>
    </div>
  )
}

export function AdminCheckboxChip({
  checked,
  onCheckedChange,
  label,
  meta,
  disabled = false,
  className,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  label: React.ReactNode
  meta?: React.ReactNode
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'inline-flex min-h-[34px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[12.5px] font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--a-accent)] disabled:cursor-not-allowed disabled:opacity-45',
        checked
          ? 'border-[var(--a-accent)] bg-[var(--a-accent-soft)] text-[var(--a-accent)] shadow-xs'
          : 'border-[var(--a-line-2)] bg-[var(--a-surface)] text-[var(--a-ink-2)] hover:border-[var(--a-ink-3)] hover:bg-[var(--a-surface-2)] hover:text-[var(--a-ink)]',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors',
          checked
            ? 'border-[var(--a-accent)] bg-[var(--a-accent)] text-white'
            : 'border-[var(--a-line-2)] bg-[var(--a-surface)] text-transparent',
        )}
      >
        <Check className="size-3" strokeWidth={2.6} />
      </span>
      <span className="min-w-0 flex-1 leading-snug">{label}</span>
      {meta ? <span className="shrink-0 font-mono text-[11px] text-[var(--a-ink-3)]">{meta}</span> : null}
    </button>
  )
}

export function AdminInfoPopover({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])

  const openImmediately = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setOpen(true)
  }

  const scheduleClose = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setOpen(false), 130)
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen} modal={false}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={text}
          onPointerEnter={openImmediately}
          onMouseEnter={openImmediately}
          onPointerLeave={scheduleClose}
          onMouseLeave={scheduleClose}
          onFocus={openImmediately}
          onBlur={scheduleClose}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setOpen((prev) => !prev)
          }}
          className="inline-grid size-[18px] shrink-0 cursor-help place-items-center rounded-full border-0 bg-transparent p-0 text-[var(--a-ink-3)] transition-colors hover:bg-[var(--a-surface-2)] hover:text-[var(--a-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--a-accent)]"
        >
          <Info className="size-3.5" aria-hidden="true" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          align="center"
          sideOffset={6}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onPointerEnter={openImmediately}
          onMouseEnter={openImmediately}
          onPointerLeave={scheduleClose}
          onMouseLeave={scheduleClose}
          onClick={(event) => event.stopPropagation()}
          className="a-radix-popover z-[250] w-max max-w-[280px] rounded-lg border border-[var(--a-line-2)] bg-[var(--a-surface)] px-3 py-2 text-xs font-normal leading-relaxed text-[var(--a-ink)] shadow-[var(--a-shadow-lg)] outline-none"
        >
          {text}
          <PopoverPrimitive.Arrow className="fill-[var(--a-surface)]" width={10} height={5} />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

export function AdminFormGrid({
  children,
  cols = 2,
  className,
}: {
  children: React.ReactNode
  cols?: 2 | 3
  className?: string
}) {
  return (
    <div
      className={cn(
        'grid items-start gap-4',
        cols === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function AdminInlineActionField({
  label,
  required,
  hint,
  error,
  note,
  control,
  action,
  className,
}: {
  label: string
  required?: boolean
  hint?: string
  error?: string | null
  note?: string
  control: React.ReactNode
  action: React.ReactNode
  className?: string
}) {
  const id = useId()
  const describedBy = [note ? `${id}-note` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
  const styledControl = React.isValidElement<{ id?: string; className?: string; 'aria-label'?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>(control)
    && typeof control.type === 'string'
    && control.type === 'input'
    ? React.cloneElement(control, {
        id: control.props.id ?? id,
        className: cn('a-input', control.props.className),
        'aria-label': control.props['aria-label'] ?? label,
        'aria-describedby': describedBy,
        'aria-invalid': Boolean(error),
      })
    : control

  return (
    <div className={cn('a-field', className)}>
      <span className="a-label">
        <label htmlFor={id} className="cursor-pointer text-[12.5px] font-semibold text-[var(--a-ink-2)]">
          {label}
          {required ? <span className="a-required"> *</span> : null}
        </label>
        {hint ? <AdminInfoPopover text={hint} /> : null}
      </span>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        {styledControl}
        <div className="flex shrink-0 items-center">{action}</div>
      </div>
      {note ? <small id={`${id}-note`} className="a-hint">{note}</small> : null}
      {error ? <em id={`${id}-error`} className="a-field__error">{error}</em> : null}
    </div>
  )
}
