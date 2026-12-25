import React, { useEffect, useRef, useState } from 'react'
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from 'motion/react'
import { cn } from '../../../shared/classnames'

/* ============================================================================
 * Admin Portal React Bits Suite (`web/admin/src/ui/reactbits.tsx`)
 * Adaptive across Titanium Quartz (Light) and Obsidian Graphite (Dark).
 * All styling hooks use `.rb-*` classes in `redesign.css` to stay 100% free
 * of visual-drift utility classes while delivering tactile micro-interactions.
 * ========================================================================== */

export type SpotlightTone = 'neutral' | 'good' | 'warn' | 'bad' | 'danger' | 'accent'

const TONE_CLASS: Record<SpotlightTone, string> = {
  neutral: 'rb-spotlight--neutral',
  good: 'rb-spotlight--good',
  warn: 'rb-spotlight--warn',
  bad: 'rb-spotlight--bad',
  danger: 'rb-spotlight--bad',
  accent: 'rb-spotlight--accent',
}

/**
 * React Bits SpotlightCard + Double-Bezel Machined Bento Surface.
 * Tracks cursor position with zero React re-renders via MotionValues.
 */
export function AdminSpotlightCard({
  children,
  tone = 'neutral',
  className,
  innerClassName,
  href,
  onClick,
  ariaLabel,
}: {
  children: React.ReactNode
  tone?: SpotlightTone
  className?: string
  innerClassName?: string
  href?: string
  onClick?: () => void
  ariaLabel?: string
}) {
  const mouseX = useMotionValue(-320)
  const mouseY = useMotionValue(-320)

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    mouseX.set(event.clientX - rect.left)
    mouseY.set(event.clientY - rect.top)
  }

  const handlePointerLeave = () => {
    mouseX.set(-320)
    mouseY.set(-320)
  }

  const spotlightBg = useMotionTemplate`radial-gradient(340px circle at ${mouseX}px ${mouseY}px, var(--rb-spot-color), transparent 72%)`

  const content = (
    <div className={cn('rb-spotlight__core', innerClassName)}>
      <span className="rb-spotlight__edge" aria-hidden="true" />
      <motion.span
        aria-hidden="true"
        style={{ background: spotlightBg }}
        className="rb-spotlight__glow"
      />
      <div className="rb-spotlight__body">{children}</div>
    </div>
  )

  if (href) {
    return (
      <a
        href={href}
        aria-label={ariaLabel}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={cn('rb-spotlight rb-spotlight--interactive', TONE_CLASS[tone], className)}
      >
        {content}
      </a>
    )
  }

  return (
    <div
      onClick={onClick}
      aria-label={ariaLabel}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn(
        'rb-spotlight',
        onClick && 'rb-spotlight--interactive',
        TONE_CLASS[tone],
        className,
      )}
    >
      {content}
    </div>
  )
}

type ParsedNumericText = {
  prefix: string
  target: number
  decimals: number
  useGrouping: boolean
  suffix: string
}

function parseSingleNumber(raw: string): ParsedNumericText | null {
  const trimmed = raw.trim()
  // Skip ratios/ranges like "3 / 5", "2026-12-24", or multi-number strings
  if (!trimmed || /[\/–—:-].*\d/.test(trimmed)) return null
  const match = /^([^0-9+-]*?)([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(.*)$/.exec(trimmed)
  if (!match) return null
  const [, prefix, numText, suffix] = match
  // If suffix still contains another digit, do not animate as a single scalar
  if (/\d/.test(suffix)) return null
  const clean = numText.replace(/,/g, '')
  const target = Number(clean)
  if (!Number.isFinite(target)) return null
  const dotIndex = clean.indexOf('.')
  const decimals = dotIndex >= 0 ? clean.length - dotIndex - 1 : 0
  const useGrouping = numText.includes(',')
  return { prefix, target, decimals, useGrouping, suffix }
}

function formatParsedNumber(parsed: ParsedNumericText, current: number): string {
  const rounded = parsed.decimals === 0 ? Math.round(current) : current
  const formatted = rounded.toLocaleString('en-US', {
    useGrouping: parsed.useGrouping,
    minimumFractionDigits: parsed.decimals,
    maximumFractionDigits: parsed.decimals,
  })
  return `${parsed.prefix}${formatted}${parsed.suffix}`
}

/**
 * React Bits CountUp / Spring Ticker that smoothly interpolates metric numbers
 * in place when filter results update — zero flash, SSR-exact initial render.
 */
export function AdminAnimatedValue({
  value,
  className,
}: {
  value: string
  className?: string
}) {
  const parsed = parseSingleNumber(value)
  const motionVal = useMotionValue(parsed ? parsed.target : 0)
  const springVal = useSpring(motionVal, { stiffness: 170, damping: 24, mass: 0.6 })
  const [display, setDisplay] = useState(value)
  const prevRawRef = useRef(value)

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(value)
      prevRawRef.current = value
      return undefined
    }
    const nextParsed = parseSingleNumber(value)
    if (!nextParsed) {
      setDisplay(value)
      prevRawRef.current = value
      return undefined
    }
    if (prevRawRef.current === value) {
      setDisplay(value)
      return undefined
    }
    prevRawRef.current = value
    motionVal.set(nextParsed.target)
    const unsubscribe = springVal.on('change', (latest) => {
      setDisplay(formatParsedNumber(nextParsed, latest))
    })
    return unsubscribe
  }, [value, motionVal, springVal])

  return <span className={cn('rb-animated-num', className)}>{parsed ? display : value}</span>
}

/**
 * React Bits StarBorder Kicker Pill — subtle rotating prism border badge for page headers.
 */
export function AdminStarPill({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span className={cn('rb-star-pill', className)}>
      <span className="rb-star-pill__spin" aria-hidden="true" />
      <span className="rb-star-pill__inner">
        <i className="rb-star-pill__dot" aria-hidden="true" />
        <span>{children}</span>
      </span>
    </span>
  )
}

/**
 * React Bits BlurText Reveal for page headings.
 */
export function AdminBlurHeading({
  title,
  className,
}: {
  title: string
  className?: string
}) {
  return (
    <motion.h1
      key={title}
      initial={{ opacity: 0.72, y: 4, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {title}
    </motion.h1>
  )
}

/**
 * Tracks whether a page has completed its initial bootstrap fetch at least once.
 * Guarantees subsequent filter/search/page queries NEVER unmount the page or
 * flash a LoadingBlock even when the previous query returned 0 rows.
 */
export function useBootstrapped(loading: boolean): boolean {
  const [bootstrapped, setBootstrapped] = useState(!loading)
  useEffect(() => {
    if (!loading && !bootstrapped) {
      setBootstrapped(true)
    }
  }, [loading, bootstrapped])
  return bootstrapped
}
