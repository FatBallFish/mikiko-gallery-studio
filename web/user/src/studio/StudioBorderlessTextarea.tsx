import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react'
import { cn } from '../../../shared/classnames'

type HistoryEntry = {
  text: string
  selectionStart: number
  selectionEnd: number
}

export type StudioBorderlessTextareaHandle = HTMLTextAreaElement & {
  triggerUndo?: () => void
  triggerRedo?: () => void
}

export type StudioBorderlessTextareaProps = Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange'
> & {
  value: string
  onValueChange: (next: string) => void
  minRows?: number
  maxRows?: number
  lineHeightPx?: number
}

/**
 * StudioBorderlessTextarea
 *
 * Clean, borderless, auto-growing multi-line prompt `<textarea>` engineered for both
 * Image/Video Creation Workbench and Infinite Canvas Creation Checklist:
 * 1. Zero focus border / zero yellow box-shadow ring (`studio-borderless-textarea`).
 * 2. Spacious multi-line height (`minRows` default 4, auto-growing smoothly up to `maxRows` default 8).
 * 3. Deterministic built-in Undo (`⌘Z` / `Ctrl+Z`) & Redo (`⌘⇧Z` / `Ctrl+Shift+Z` / `Ctrl+Y`) stack
 *    that survives controlled React re-renders, external preset/polish updates, and isolates keystrokes
 *    from Canvas document-level undo shortcuts.
 */
export const StudioBorderlessTextarea = forwardRef<
  HTMLTextAreaElement,
  StudioBorderlessTextareaProps
>(function StudioBorderlessTextarea(
  {
    value,
    onValueChange,
    minRows = 4,
    maxRows = 8,
    lineHeightPx = 21,
    className,
    onKeyDown,
    ...rest
  },
  forwardedRef,
) {
  const innerRef = useRef<HTMLTextAreaElement | null>(null)
  useImperativeHandle(forwardedRef, () => innerRef.current as HTMLTextAreaElement)

  const pastRef = useRef<HistoryEntry[]>([])
  const futureRef = useRef<HistoryEntry[]>([])
  const currentEntryRef = useRef<HistoryEntry>({
    text: value,
    selectionStart: value.length,
    selectionEnd: value.length,
  })
  const lastEditTimeRef = useRef<number>(0)
  const applyingHistoryRef = useRef<boolean>(false)
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null)

  // Synchronize external programmatic value changes (e.g., AI polish, preset fill, node switch)
  // into the Undo stack so even programmatic edits can be undone with ⌘Z!
  useEffect(() => {
    if (value === currentEntryRef.current.text) return
    if (!applyingHistoryRef.current) {
      pastRef.current = [...pastRef.current.slice(-79), currentEntryRef.current]
      futureRef.current = []
    }
    applyingHistoryRef.current = false
    currentEntryRef.current = {
      text: value,
      selectionStart: value.length,
      selectionEnd: value.length,
    }
    lastEditTimeRef.current = 0
  }, [value])

  // Auto-adjust textarea height smoothly between minRows and maxRows
  useLayoutEffect(() => {
    const el = innerRef.current
    if (!el) return
    const minH = minRows * lineHeightPx + 12
    const maxH = maxRows * lineHeightPx + 12
    el.style.height = 'auto'
    const nextH = Math.max(minH, Math.min(maxH, el.scrollHeight))
    el.style.height = `${nextH}px`

    if (pendingSelectionRef.current) {
      const { start, end } = pendingSelectionRef.current
      pendingSelectionRef.current = null
      try {
        el.setSelectionRange(start, end)
      } catch {
        // ignore if unfocused
      }
    }
  }, [lineHeightPx, maxRows, minRows, value])

  const performUndo = useCallback(() => {
    const prev = pastRef.current[pastRef.current.length - 1]
    if (!prev) return false
    pastRef.current = pastRef.current.slice(0, -1)
    futureRef.current = [currentEntryRef.current, ...futureRef.current.slice(0, 79)]
    currentEntryRef.current = prev
    applyingHistoryRef.current = true
    pendingSelectionRef.current = { start: prev.selectionStart, end: prev.selectionEnd }
    onValueChange(prev.text)
    return true
  }, [onValueChange])

  const performRedo = useCallback(() => {
    const next = futureRef.current[0]
    if (!next) return false
    futureRef.current = futureRef.current.slice(1)
    pastRef.current = [...pastRef.current.slice(-79), currentEntryRef.current]
    currentEntryRef.current = next
    applyingHistoryRef.current = true
    pendingSelectionRef.current = { start: next.selectionStart, end: next.selectionEnd }
    onValueChange(next.text)
    return true
  }, [onValueChange])

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextText = e.target.value
    const selStart = e.target.selectionStart ?? nextText.length
    const selEnd = e.target.selectionEnd ?? nextText.length
    const now = performance.now()
    const deltaLen = Math.abs(nextText.length - currentEntryRef.current.text.length)
    const lastChar = nextText[selStart - 1] ?? ''
    const isBoundaryChar = /[\s，。！？、,.;:!?\n]/.test(lastChar)

    // Coalesce rapid single-character typing bursts (< 450ms), but snapshot immediately on pauses,
    // multi-char paste/delete, or punctuation/whitespace boundaries.
    if (
      now - lastEditTimeRef.current > 450 ||
      deltaLen > 1 ||
      isBoundaryChar ||
      pastRef.current.length === 0
    ) {
      pastRef.current = [...pastRef.current.slice(-79), currentEntryRef.current]
    }
    futureRef.current = []
    lastEditTimeRef.current = now
    currentEntryRef.current = {
      text: nextText,
      selectionStart: selStart,
      selectionEnd: selEnd,
    }
    applyingHistoryRef.current = true
    onValueChange(nextText)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isMod = e.metaKey || e.ctrlKey
    const keyLower = e.key.toLowerCase()

    if (isMod && !e.altKey && keyLower === 'z') {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) {
        performRedo()
      } else {
        performUndo()
      }
      return
    }

    if (e.ctrlKey && !e.metaKey && !e.altKey && keyLower === 'y') {
      e.preventDefault()
      e.stopPropagation()
      performRedo()
      return
    }

    onKeyDown?.(e)
  }

  return (
    <textarea
      {...rest}
      ref={innerRef}
      rows={minRows}
      value={value}
      onChange={handleChange}
      onSelect={(e) => {
        const t = e.currentTarget
        currentEntryRef.current = {
          ...currentEntryRef.current,
          selectionStart: t.selectionStart ?? currentEntryRef.current.selectionStart,
          selectionEnd: t.selectionEnd ?? currentEntryRef.current.selectionEnd,
        }
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        'studio-borderless-textarea block w-full resize-none border-0 bg-transparent text-[13px] leading-[21px] focus:ring-0 focus:outline-none',
        className,
      )}
    />
  )
})
