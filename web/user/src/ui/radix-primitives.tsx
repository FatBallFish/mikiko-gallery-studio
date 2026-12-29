import React from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import * as Popover from '@radix-ui/react-popover'
import * as Select from '@radix-ui/react-select'
import * as Switch from '@radix-ui/react-switch'
import * as Tooltip from '@radix-ui/react-tooltip'
import { AnimatePresence, motion } from 'motion/react'
import { CaretDown, Check, X } from '@phosphor-icons/react'

/* ============================================================================
 * Radix UI + Motion Accessible Primitives (`web/user/src/ui/radix-primitives.tsx`)
 * Replaces brittle hand-rolled modals, drawers, selects, switches, and menus.
 * ========================================================================== */

export function PrismSelect({
  id,
  value,
  onValueChange,
  options,
  placeholder = '请选择',
  ariaLabel,
  disabled = false,
  className = '',
}: {
  id?: string
  value: string
  onValueChange: (val: string) => void
  options: { value: string; label: string; disabled?: boolean }[]
  placeholder?: string
  ariaLabel?: string
  disabled?: boolean
  className?: string
}) {
  // Radix Select forbids empty-string item values; map '' <-> '__PRISM_EMPTY__' seamlessly
  const EMPTY_SENTINEL = '__PRISM_EMPTY__'
  const safeVal = value === '' ? EMPTY_SENTINEL : value

  return (
    <Select.Root
      value={safeVal}
      disabled={disabled}
      onValueChange={(v) => onValueChange(v === EMPTY_SENTINEL ? '' : v)}
    >
      <Select.Trigger
        id={id}
        aria-label={ariaLabel}
        className={`group inline-flex h-10 items-center justify-between gap-2 rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-surface)] px-3.5 text-xs font-medium text-[var(--u-text)] transition-all duration-150 hover:border-[var(--u-accent-border)] focus:border-amber-500 focus:outline-none active:scale-[0.99] data-[state=open]:border-[var(--u-accent-border)] data-[state=open]:ring-2 data-[state=open]:ring-amber-500/15 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        <motion.span
          key={safeVal}
          initial={{ opacity: 0.45, y: 3, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 480, damping: 28 }}
          className="min-w-0 truncate"
        >
          <Select.Value placeholder={placeholder} />
        </motion.span>
        <Select.Icon className="shrink-0 text-[var(--u-muted)] transition-transform duration-200 group-data-[state=open]:rotate-180">
          <CaretDown size={13} />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          className="u-prism-select-content z-[110] max-h-72 min-w-[var(--radix-select-trigger-width)] origin-[var(--radix-select-content-transform-origin)] overflow-hidden rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-1.5 text-[var(--u-text)] shadow-[var(--u-popover-shadow)]"
        >
          <Select.Viewport className="space-y-0.5">
            {options.map((opt) => {
              const itemVal = opt.value === '' ? EMPTY_SENTINEL : opt.value
              return (
                <Select.Item
                  key={itemVal}
                  value={itemVal}
                  disabled={opt.disabled}
                  className="relative flex cursor-pointer items-center justify-between rounded-lg py-2 pr-3 pl-7 text-xs text-[var(--u-text)] transition-colors duration-100 select-none outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-[var(--u-surface-hover)] data-[state=checked]:bg-[var(--u-accent-soft)] data-[state=checked]:font-semibold data-[state=checked]:text-[var(--u-accent-text)]"
                >
                  <Select.ItemIndicator className="absolute left-2 inline-flex items-center text-[var(--u-accent-text)]">
                    <Check size={12} weight="bold" />
                  </Select.ItemIndicator>
                  <Select.ItemText>{opt.label}</Select.ItemText>
                </Select.Item>
              )
            })}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  )
}

export function PrismSwitch({
  checked,
  onCheckedChange,
  label,
  disabled,
}: {
  checked: boolean
  onCheckedChange: (next: boolean) => void
  label?: string
  disabled?: boolean
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 select-none">
      <Switch.Root
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className="relative h-5 w-9 shrink-0 rounded-full border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] transition-colors data-[state=checked]:border-amber-500 data-[state=checked]:bg-amber-400"
      >
        <Switch.Thumb className="block h-3.5 w-3.5 translate-x-0.5 rounded-full bg-[var(--u-muted)] shadow transition-transform data-[state=checked]:translate-x-[17px] data-[state=checked]:bg-zinc-950" />
      </Switch.Root>
      {label && <span className="text-xs text-[var(--u-text-2)]">{label}</span>}
    </label>
  )
}

export function PrismTooltip({
  content,
  children,
}: {
  content: string
  children: React.ReactNode
}) {
  return (
    <Tooltip.Provider delayDuration={130}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            sideOffset={6}
            className="z-[130] max-w-xs rounded-xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] px-3 py-1.5 text-xs text-[var(--u-text)] shadow-xl"
          >
            {content}
            <Tooltip.Arrow className="fill-[var(--u-popover)]" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  )
}

export function PrismDialogModal({
  open,
  title,
  onClose,
  dismissible = true,
  className = '',
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  dismissible?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && dismissible) onClose()
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[85] bg-black/65 backdrop-blur-sm"
              />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto p-4">
              <Dialog.Content asChild>
                <motion.section
                  initial={{ opacity: 0, y: 16, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.96 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  aria-label={title}
                  data-focus-layer
                  className={`u-modal is-open pointer-events-auto relative z-[90] my-auto w-[min(560px,94vw)] max-h-[90dvh] overflow-y-auto rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-popover)] p-6 text-[var(--u-text)] shadow-[var(--u-popover-shadow)] focus:outline-none ${className}`}
                >
                  <div className="u-modal__head mb-4 flex items-center justify-between gap-3">
                    <Dialog.Title className="text-base font-bold text-[var(--u-text)]">
                      {title}
                    </Dialog.Title>
                    {dismissible && (
                      <Dialog.Close asChild>
                        <button
                          type="button"
                          aria-label="关闭"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-hover)] text-[var(--u-muted)] transition-colors hover:text-[var(--u-text)]"
                        >
                          <X size={16} />
                        </button>
                      </Dialog.Close>
                    )}
                  </div>
                  {children}
                </motion.section>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  )
}

export function PrismSlideDrawer({
  open,
  title,
  subtitle,
  headerActions,
  side = 'right',
  wide = false,
  className = '',
  onClose,
  children,
}: {
  open: boolean
  title: string
  subtitle?: string
  headerActions?: React.ReactNode
  side?: 'left' | 'right' | 'bottom'
  wide?: boolean
  className?: string
  onClose: () => void
  children: React.ReactNode
}) {
  const initialAnim =
    side === 'left'
      ? { x: '-100%' }
      : side === 'bottom'
        ? { y: '100%' }
        : { x: '100%' }
  const targetAnim = side === 'bottom' ? { y: 0 } : { x: 0 }

  const layoutClasses =
    side === 'left'
      ? `inset-y-0 left-0 h-full ${wide ? 'w-[min(1080px,96vw)]' : 'w-[min(720px,100vw)]'} border-r`
      : side === 'bottom'
        ? 'inset-x-0 bottom-0 max-h-[88dvh] w-full rounded-t-3xl border-t'
        : `inset-y-0 right-0 h-full ${wide ? 'w-[min(1080px,96vw)]' : 'w-[min(720px,100vw)]'} border-l`

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-[85] bg-black/60 backdrop-blur-[2px]"
              />
            </Dialog.Overlay>
            <Dialog.Content asChild>
              <motion.section
                initial={initialAnim}
                animate={targetAnim}
                exit={initialAnim}
                transition={{ type: 'spring', stiffness: 340, damping: 33 }}
                aria-label={title}
                data-focus-layer
                className={`u-drawer is-open fixed z-[90] flex flex-col border-[var(--u-border-strong)] bg-[var(--u-panel)] text-[var(--u-text)] shadow-[var(--u-popover-shadow)] focus:outline-none ${layoutClasses} ${className}`}
              >
                <header className="u-drawer__head flex shrink-0 items-center justify-between gap-3 border-b border-[var(--u-border)] px-6 py-4">
                  <div className="u-drawer__title min-w-0">
                    <Dialog.Title asChild>
                      <strong className="block truncate text-sm font-bold text-[var(--u-text)]">
                        {title}
                      </strong>
                    </Dialog.Title>
                    {subtitle && (
                      <span className="block truncate text-xs text-[var(--u-muted)]">
                        {subtitle}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {headerActions}
                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-label="关闭"
                        className="u-icon-btn inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--u-border)] bg-[var(--u-surface-hover)] text-[var(--u-muted)] hover:text-[var(--u-text)]"
                      >
                        <X size={16} />
                      </button>
                    </Dialog.Close>
                  </div>
                </header>
                <div className="u-drawer__body min-h-0 flex-1 overflow-y-auto">
                  {children}
                </div>
              </motion.section>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  )
}

export { DropdownMenu as RadixDropdownMenu, Popover as RadixPopover }
