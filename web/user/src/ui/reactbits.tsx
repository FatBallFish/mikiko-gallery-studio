import React, { useEffect, useRef, useState } from 'react'
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react'

/* ============================================================================
 * Production React Bits Component Suite (`web/user/src/ui/reactbits.tsx`)
 * Supports both Obsidian Prism (Dark) and Alabaster Quartz (Light) themes.
 * ========================================================================== */

export function AuroraSilkCanvas({
  className = '',
  intensity = 1,
  variant = 'obsidian-amber',
  themeMode = 'dark',
}: {
  className?: string
  intensity?: number
  variant?: 'obsidian-amber' | 'cyan-prism'
  themeMode?: 'dark' | 'light'
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pointerRef = useRef({ x: 0.5, y: 0.38 })

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined
    }
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    let rafId = 0
    let width = 0
    let height = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = canvas.getBoundingClientRect()
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      canvas.width = width * dpr
      canvas.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      pointerRef.current.x = (e.clientX - rect.left) / rect.width
      pointerRef.current.y = (e.clientY - rect.top) / rect.height
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    const start = performance.now()
    const isLight = themeMode === 'light'

    const render = (now: number) => {
      const t = (now - start) * 0.00055
      ctx.clearRect(0, 0, width, height)

      const px = pointerRef.current.x * width
      const py = pointerRef.current.y * height

      const orbs =
        variant === 'obsidian-amber'
          ? [
              {
                x:
                  width * (0.28 + Math.sin(t * 1.1) * 0.14) +
                  (px - width * 0.5) * 0.12,
                y:
                  height * (0.32 + Math.cos(t * 0.9) * 0.12) +
                  (py - height * 0.5) * 0.1,
                r: Math.max(width, height) * 0.48,
                color: isLight
                  ? `rgba(245, 158, 11, ${0.14 * intensity})`
                  : `rgba(245, 158, 11, ${0.18 * intensity})`,
              },
              {
                x: width * (0.74 + Math.cos(t * 0.8) * 0.13),
                y: height * (0.26 + Math.sin(t * 1.2) * 0.14),
                r: Math.max(width, height) * 0.44,
                color: isLight
                  ? `rgba(14, 165, 233, ${0.12 * intensity})`
                  : `rgba(34, 211, 238, ${0.11 * intensity})`,
              },
              {
                x: width * (0.52 + Math.sin(t * 0.7 + 2) * 0.18),
                y: height * (0.72 + Math.cos(t * 1.05) * 0.1),
                r: Math.max(width, height) * 0.5,
                color: isLight
                  ? `rgba(251, 146, 60, ${0.11 * intensity})`
                  : `rgba(217, 119, 6, ${0.13 * intensity})`,
              },
            ]
          : [
              {
                x: width * (0.34 + Math.sin(t) * 0.14),
                y: height * (0.36 + Math.cos(t * 0.85) * 0.14),
                r: Math.max(width, height) * 0.5,
                color: isLight
                  ? `rgba(14, 165, 233, ${0.14 * intensity})`
                  : `rgba(34, 211, 238, ${0.18 * intensity})`,
              },
              {
                x: width * (0.68 + Math.cos(t * 1.1) * 0.12),
                y: height * (0.54 + Math.sin(t * 0.9) * 0.12),
                r: Math.max(width, height) * 0.45,
                color: isLight
                  ? `rgba(245, 158, 11, ${0.12 * intensity})`
                  : `rgba(245, 158, 11, ${0.14 * intensity})`,
              },
            ]

      ctx.globalCompositeOperation = isLight ? 'source-over' : 'screen'
      for (const orb of orbs) {
        const grad = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r)
        grad.addColorStop(0, orb.color)
        grad.addColorStop(0.55, orb.color.replace(/[\d.]+\)$/, '0.03)'))
        grad.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, width, height)
      }

      ctx.lineWidth = isLight ? 1.25 : 1.1
      for (let i = 0; i < 4; i++) {
        ctx.beginPath()
        const alpha = (isLight ? 0.14 - i * 0.025 : 0.075 - i * 0.014) * intensity
        ctx.strokeStyle =
          i % 2 === 0
            ? isLight
              ? `rgba(217, 119, 6, ${alpha})`
              : `rgba(251, 191, 36, ${alpha})`
            : isLight
              ? `rgba(14, 116, 144, ${alpha})`
              : `rgba(103, 232, 249, ${alpha})`
        const baseY = height * (0.32 + i * 0.11)
        for (let x = 0; x <= width; x += 18) {
          const wave =
            Math.sin(x * 0.0045 + t * (1.5 + i * 0.25) + i) * 28 +
            Math.cos(x * 0.009 - t * 1.1) * 14
          const y = baseY + wave
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
    }
  }, [intensity, variant, themeMode])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  )
}

const CIPHER_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789◈✦∆∑'

export function DecryptedText({
  text,
  speed = 28,
  className = '',
  triggerKey,
}: {
  text: string
  speed?: number
  className?: string
  triggerKey?: string | number
}) {
  const [display, setDisplay] = useState(text)

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(text)
      return undefined
    }
    let iteration = 0
    const timer = window.setInterval(() => {
      setDisplay(
        text
          .split('')
          .map((char, idx) => {
            if (char === ' ' || char === '·' || char === '/') return char
            if (idx < iteration) return text[idx]
            return CIPHER_GLYPHS[Math.floor(Math.random() * CIPHER_GLYPHS.length)]
          })
          .join('')
      )
      iteration += 0.65
      if (iteration >= text.length) {
        window.clearInterval(timer)
        setDisplay(text)
      }
    }, speed)
    return () => window.clearInterval(timer)
  }, [text, speed, triggerKey])

  return <span className={className}>{display}</span>
}

export function BlurSplitText({
  segments,
  className = '',
  delayOffset = 0,
  themeMode = 'dark',
}: {
  segments: { text: string; accent?: boolean }[]
  className?: string
  delayOffset?: number
  themeMode?: 'dark' | 'light'
}) {
  return (
    <span
      className={`inline-flex flex-wrap items-baseline gap-x-3 gap-y-1 ${className}`}
    >
      {segments.map((seg, index) => (
        <motion.span
          key={`${seg.text}-${index}`}
          initial={{ opacity: 0, y: 18, filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{
            duration: 0.64,
            delay: delayOffset + index * 0.08,
            ease: [0.22, 1, 0.36, 1],
          }}
          className={
            seg.accent
              ? themeMode === 'light'
                ? 'bg-gradient-to-r from-amber-600 via-amber-500 to-cyan-600 bg-clip-text text-transparent'
                : 'bg-gradient-to-r from-amber-200 via-amber-400 to-cyan-300 bg-clip-text text-transparent'
              : ''
          }
        >
          {seg.text}
        </motion.span>
      ))}
    </span>
  )
}

export function SpotlightCard({
  children,
  className = '',
  innerClassName = '',
  spotlightColor = 'var(--u-spotlight, rgba(245, 158, 11, 0.15))',
  onClick,
}: {
  children: React.ReactNode
  className?: string
  innerClassName?: string
  spotlightColor?: string
  onClick?: () => void
}) {
  const mouseX = useMotionValue(-400)
  const mouseY = useMotionValue(-400)

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    mouseX.set(e.clientX - rect.left)
    mouseY.set(e.clientY - rect.top)
  }

  const spotlightBg = useMotionTemplate`radial-gradient(420px circle at ${mouseX}px ${mouseY}px, ${spotlightColor}, transparent 75%)`

  return (
    <div
      onPointerMove={handlePointerMove}
      onClick={onClick}
      className={`bezel-shell group relative transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        onClick ? 'cursor-pointer active:scale-[0.99]' : ''
      } ${className}`}
    >
      <div
        className={`bezel-core relative h-full w-full overflow-hidden ${innerClassName}`}
      >
        <motion.div
          aria-hidden="true"
          style={{ background: spotlightBg }}
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        />
        <div className="relative z-10 h-full">{children}</div>
      </div>
    </div>
  )
}

export function TiltedCard({
  children,
  className = '',
  maxTilt = 6,
}: {
  children: React.ReactNode
  className?: string
  maxTilt?: number
}) {
  const x = useMotionValue(0.5)
  const y = useMotionValue(0.5)

  const rotateX = useSpring(useTransform(y, [0, 1], [maxTilt, -maxTilt]), {
    stiffness: 180,
    damping: 22,
  })
  const rotateY = useSpring(useTransform(x, [0, 1], [-maxTilt, maxTilt]), {
    stiffness: 180,
    damping: 22,
  })
  const glareX = useTransform(x, [0, 1], ['0%', '100%'])
  const glareY = useTransform(y, [0, 1], ['0%', '100%'])
  const glareBg = useMotionTemplate`radial-gradient(360px circle at ${glareX} ${glareY}, rgba(255,255,255,0.16), transparent 70%)`

  return (
    <div style={{ perspective: 1200 }} className={className}>
      <motion.div
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          x.set((e.clientX - rect.left) / rect.width)
          y.set((e.clientY - rect.top) / rect.height)
        }}
        onPointerLeave={() => {
          x.set(0.5)
          y.set(0.5)
        }}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="bezel-shell group relative"
      >
        <div className="bezel-core relative overflow-hidden">
          {children}
          <motion.div
            aria-hidden="true"
            style={{ background: glareBg }}
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          />
        </div>
      </motion.div>
    </div>
  )
}

export function MagnetButton({
  children,
  icon,
  onClick,
  variant = 'primary',
  className = '',
  type = 'button',
  disabled = false,
}: {
  children: React.ReactNode
  icon?: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'obsidian'
  className?: string
  type?: 'button' | 'submit'
  disabled?: boolean
}) {
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 220, damping: 18 })
  const sy = useSpring(my, { stiffness: 220, damping: 18 })

  const styles =
    variant === 'primary'
      ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-zinc-950 font-semibold shadow-[0_10px_30px_-8px_rgba(245,158,11,0.5)] hover:brightness-105'
      : variant === 'obsidian'
        ? 'bg-[var(--u-surface)] text-[var(--u-text)] border border-[var(--u-border-strong)] hover:border-[var(--u-accent-border)] hover:bg-[var(--u-surface-hover)] shadow-sm'
        : 'bg-[var(--u-surface-hover)] text-[var(--u-text)] border border-[var(--u-border)] hover:border-[var(--u-border-strong)]'

  return (
    <motion.button
      type={type}
      disabled={disabled}
      style={{ x: sx, y: sy }}
      onPointerMove={(e) => {
        if (disabled) return
        const rect = e.currentTarget.getBoundingClientRect()
        mx.set((e.clientX - (rect.left + rect.width / 2)) * 0.16)
        my.set((e.clientY - (rect.top + rect.height / 2)) * 0.22)
      }}
      onPointerLeave={() => {
        mx.set(0)
        my.set(0)
      }}
      onClick={onClick}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      className={`group inline-flex items-center gap-3 rounded-full whitespace-nowrap transition-colors duration-300 ${
        icon ? 'py-2 pr-2 pl-5' : 'px-6 py-3'
      } text-sm ${styles} ${className}`}
    >
      <span>{children}</span>
      {icon && (
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
            variant === 'primary'
              ? 'bg-zinc-950/15 text-zinc-950'
              : 'bg-[var(--u-accent-soft)] text-[var(--u-accent-text)]'
          }`}
        >
          {icon}
        </span>
      )}
    </motion.button>
  )
}

export function StarBorderPill({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={`relative inline-flex overflow-hidden rounded-full p-[1px] shadow-sm ${className}`}
    >
      <span
        aria-hidden="true"
        className="animate-prism-spin absolute inset-[-140%] bg-[conic-gradient(from_90deg_at_50%_50%,transparent_0%,#f59e0b_25%,#06b6d4_50%,transparent_75%)] opacity-80"
      />
      <span className="relative inline-flex items-center gap-2 rounded-full bg-[var(--u-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--u-accent-text)] backdrop-blur-md">
        {children}
      </span>
    </div>
  )
}

export interface DockItem {
  id: string
  label: string
  icon: React.ReactNode
  active?: boolean
  disabled?: boolean
  badge?: string
  onClick: () => void
}

function DockButton({
  item,
  mouseX,
}: {
  item: DockItem
  mouseX: ReturnType<typeof useMotionValue<number>>
}) {
  const ref = useRef<HTMLButtonElement | null>(null)
  const [hovered, setHovered] = useState(false)

  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 }
    return val - bounds.x - bounds.width / 2
  })

  const sizeSync = useTransform(distance, [-110, 0, 110], [38, 50, 38])
  const size = useSpring(sizeSync, { mass: 0.12, stiffness: 220, damping: 16 })

  return (
    <div className="relative flex flex-col items-center">
      {hovered && (
        <motion.div
          initial={{ opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="pointer-events-none absolute -top-9 rounded-lg border border-[var(--u-border-strong)] bg-[var(--u-popover)] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[var(--u-text)] shadow-xl"
        >
          {item.label}
        </motion.div>
      )}
      <motion.button
        ref={ref}
        type="button"
        title={item.label}
        aria-label={item.label}
        disabled={item.disabled}
        style={{ width: size, height: size }}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onClick={item.onClick}
        whileTap={item.disabled ? undefined : { scale: 0.92 }}
        className={`relative flex items-center justify-center rounded-xl border transition-colors ${
          item.active
            ? 'border-[var(--u-accent-border)] bg-[var(--u-accent-soft)] text-[var(--u-accent-text)] shadow-[0_0_18px_rgba(245,158,11,0.18)]'
            : 'border-[var(--u-border)] bg-[var(--u-surface-hover)] text-[var(--u-text-2)] hover:border-[var(--u-border-strong)] hover:text-[var(--u-text)]'
        }`}
      >
        {item.icon}
        {item.badge && (
          <span className="absolute -top-1 -right-1 rounded-full bg-amber-400 px-1.5 font-mono text-[9px] font-bold text-zinc-950">
            {item.badge}
          </span>
        )}
      </motion.button>
    </div>
  )
}

export function FloatingDock({
  items,
  className = '',
}: {
  items: DockItem[]
  className?: string
}) {
  const mouseX = useMotionValue(Infinity)
  return (
    <motion.div
      onPointerMove={(e) => mouseX.set(e.clientX)}
      onPointerLeave={() => mouseX.set(Infinity)}
      className={`inline-flex h-[52px] items-end gap-1.5 rounded-2xl border border-[var(--u-border-strong)] bg-[var(--u-glass)] px-2.5 pb-1.5 shadow-[var(--u-popover-shadow)] backdrop-blur-xl ${className}`}
    >
      {items.map((item) => (
        <DockButton key={item.id} item={item} mouseX={mouseX} />
      ))}
    </motion.div>
  )
}

export function CountUpNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
}: {
  value: number
  decimals?: number
  prefix?: string
  suffix?: string
  className?: string
}) {
  const mv = useMotionValue(0)
  const spring = useSpring(mv, { stiffness: 90, damping: 20 })
  const [rendered, setRendered] = useState(() =>
    value.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  )

  useEffect(() => {
    mv.set(value)
  }, [value, mv])

  useEffect(() => {
    const unsub = spring.on('change', (latest) => {
      setRendered(
        latest.toLocaleString('en-US', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      )
    })
    return unsub
  }, [spring, decimals])

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {rendered}
      {suffix}
    </span>
  )
}
