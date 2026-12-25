import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Eye, Maximize2, Play, Sparkles, Wand2 } from 'lucide-react'
import { cn } from '../../../shared/classnames'

/**
 * IridescentRippleCanvas
 *
 * 60fps Canvas 2D multi-layered flowing liquid chroma & expanding concentric ripple shader.
 * Renders rich swirling prismatic ribbons (amber gold, violet, cyan, coral) + radiating water/light
 * ripple waves ("流彩渐变 + 荡漾开来的过渡效果") during synthesis and during the cross-dissolve unveil.
 */
export function IridescentRippleCanvas({
  className = '',
  accent = 'amber',
}: {
  className?: string
  accent?: 'amber' | 'cyan'
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let w = 0
    let h = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = canvas.getBoundingClientRect()
      w = Math.max(1, rect.width)
      h = Math.max(1, rect.height)
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const start = performance.now()

    const render = (now: number) => {
      const t = (now - start) * 0.001
      ctx.clearRect(0, 0, w, h)

      // Deep luminous base wash
      const bgGrad = ctx.createLinearGradient(0, 0, w, h)
      if (accent === 'cyan') {
        bgGrad.addColorStop(0, '#07111e')
        bgGrad.addColorStop(0.5, '#0d1829')
        bgGrad.addColorStop(1, '#120d24')
      } else {
        bgGrad.addColorStop(0, '#120d1d')
        bgGrad.addColorStop(0.5, '#191224')
        bgGrad.addColorStop(1, '#0b1622')
      }
      ctx.fillStyle = bgGrad
      ctx.fillRect(0, 0, w, h)

      // 1. Swirling Liquid Chroma Blobs (Screen Additive Blending)
      ctx.globalCompositeOperation = 'screen'
      const maxDim = Math.max(w, h)
      const blobs = [
        {
          x: w * (0.5 + Math.sin(t * 0.95) * 0.28),
          y: h * (0.48 + Math.cos(t * 0.78) * 0.24),
          r: maxDim * 0.62,
          c0: 'rgba(245, 158, 11, 0.52)',
          c1: 'rgba(251, 191, 36, 0.14)',
        },
        {
          x: w * (0.48 + Math.cos(t * 0.84 + 1.4) * 0.3),
          y: h * (0.52 + Math.sin(t * 1.05 + 0.9) * 0.26),
          r: maxDim * 0.58,
          c0: 'rgba(6, 182, 212, 0.48)',
          c1: 'rgba(56, 189, 248, 0.12)',
        },
        {
          x: w * (0.52 + Math.sin(t * 0.72 + 3.1) * 0.26),
          y: h * (0.46 + Math.sin(t * 0.9 + 2.2) * 0.25),
          r: maxDim * 0.54,
          c0: 'rgba(168, 85, 247, 0.44)',
          c1: 'rgba(236, 72, 153, 0.12)',
        },
        {
          x: w * (0.5 + Math.cos(t * 1.25 + 4.2) * 0.2),
          y: h * (0.5 + Math.cos(t * 1.1 + 1.7) * 0.2),
          r: maxDim * 0.42,
          c0: 'rgba(251, 113, 133, 0.38)',
          c1: 'rgba(245, 158, 11, 0.08)',
        },
      ]

      for (const b of blobs) {
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r)
        g.addColorStop(0, b.c0)
        g.addColorStop(0.52, b.c1)
        g.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      }

      // 2. Flowing Iridescent Silk Caustic Waves
      for (let i = 0; i < 5; i++) {
        ctx.beginPath()
        ctx.lineWidth = 1.8 - i * 0.2
        const hueShift = i % 2 === 0 ? '251, 191, 36' : i % 3 === 0 ? '192, 132, 252' : '103, 232, 249'
        ctx.strokeStyle = `rgba(${hueShift}, ${0.26 - i * 0.035})`
        const baseY = h * (0.26 + i * 0.12)
        for (let x = 0; x <= w; x += 14) {
          const y =
            baseY +
            Math.sin(x * 0.006 + t * (1.7 + i * 0.22) + i * 1.1) * 32 +
            Math.cos(x * 0.011 - t * 1.35 + i) * 16
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
      }

      // 3. Expanding Concentric Ripple Rings ("荡漾开来的过渡效果")
      const cx = w * 0.5 + Math.sin(t * 0.6) * (w * 0.04)
      const cy = h * 0.5 + Math.cos(t * 0.5) * (h * 0.04)
      const maxRippleRadius = Math.hypot(w, h) * 0.58
      const ringCount = 4
      for (let rIdx = 0; rIdx < ringCount; rIdx++) {
        const phase = ((t * 0.42 + rIdx / ringCount) % 1)
        const radius = Math.max(8, phase * maxRippleRadius)
        const alpha = Math.sin(phase * Math.PI) * 0.34
        ctx.beginPath()
        ctx.arc(cx, cy, radius, 0, Math.PI * 2)
        ctx.lineWidth = 2.2 * (1 - phase * 0.5)
        ctx.strokeStyle = rIdx % 2 === 0
          ? `rgba(253, 224, 71, ${alpha})`
          : `rgba(103, 232, 249, ${alpha})`
        ctx.stroke()
      }

      ctx.globalCompositeOperation = 'source-over'
      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
    }
  }, [accent])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0 h-full w-full', className)}
    />
  )
}

export function useContinuousElapsedSeconds(createdAt?: string, active = false) {
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    if (!active) return undefined
    const anchor = createdAt ? Date.parse(createdAt) : NaN
    const baseMs = Number.isFinite(anchor) ? anchor : Date.now()
    const tick = () => {
      setElapsedSec(Math.max(1, Math.floor((Date.now() - baseMs) / 1000)))
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [active, createdAt])

  return elapsedSec
}

function formatTimer(sec: number) {
  const mins = Math.floor(sec / 60)
  const rem = sec % 60
  if (mins <= 0) return `${rem}s`
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

/**
 * LiquidAuroraStage
 *
 * Three-Phase Optical Artwork Synthesis & Unveiling Stage:
 * - Phase 1 (`synthesizing`): Swirling iridescent liquid chroma + radiating concentric ripples + live continuous clock.
 * - Phase 2 (`revealing`, triggered automatically when a running task finishes OR when user clicks "重播显影"):
 *   1) Pre-decodes the finished image offscreen so there is zero blank frame.
 *   2) Mounts the image onto the canvas under `blur(32px) saturate(1.38) brightness(1.12)` and `scale(1.09)`
 *      WHILE the iridescent liquid aurora continues rippling on top.
 *   3) Smoothly dissolves out the aurora (`opacity: 1 -> 0` over 950ms) while de-blurring the image to `blur(0px)`
 *      and animating a tactile zoom-breath pop (`1.09 -> 0.985 -> 1.0`) + diagonal specular light sweep!
 * - Phase 3 (`settled`): Crisp artwork with hover quick-actions (Fullscreen Lightbox Zoom, Unified Inspector, Replay Reveal).
 */
export function LiquidAuroraStage({
  taskId,
  mediaType = 'image',
  status,
  isQueued = false,
  createdAt,
  startedAt,
  modelLabel,
  stageMessage,
  prompt,
  aspectRatio = '1:1',
  imageUrl,
  videoUrl,
  posterUrl,
  alt,
  onOpenLightbox,
  onOpenInspector,
  onCancel,
  cancelling = false,
  actionsOverlay,
  className = '',
}: {
  taskId: string
  mediaType?: 'image' | 'video'
  status: 'idle' | 'synthesizing' | 'succeeded' | 'failed'
  isQueued?: boolean
  createdAt?: string
  startedAt?: string
  modelLabel?: string
  stageMessage?: string
  prompt?: string
  aspectRatio?: string
  imageUrl?: string
  videoUrl?: string
  posterUrl?: string
  alt: string
  onOpenLightbox?: () => void
  onOpenInspector?: () => void
  onCancel?: () => void
  cancelling?: boolean
  actionsOverlay?: React.ReactNode
  className?: string
}) {
  const isSynthesizing = status === 'synthesizing'
  const timerAnchorIso = isQueued ? createdAt : startedAt || createdAt
  const elapsedSec = useContinuousElapsedSeconds(timerAnchorIso, isSynthesizing)

  // Track whether this specific taskId was observed in `synthesizing` state during this session
  // so live completions play the full 1.4s Liquid Chroma -> Gaussian Blur -> Scale Breath choreography!
  const seenSynthesizingRef = useRef<Set<string>>(new Set())
  if (isSynthesizing && taskId) {
    seenSynthesizingRef.current.add(taskId)
  }

  const [revealCycle, setRevealCycle] = useState(0)
  const [isRevealing, setIsRevealing] = useState(false)
  const [imageReady, setImageReady] = useState(false)
  const lastRevealedKeyRef = useRef('')

  useEffect(() => {
    const mediaSrc = mediaType === 'video' ? (videoUrl || posterUrl) : imageUrl
    if (status !== 'succeeded' || !mediaSrc) {
      setImageReady(false)
      setIsRevealing(false)
      return undefined
    }

    let cancelled = false
    const key = `${taskId}:${mediaSrc}:${revealCycle}`
    const wasLiveGenerated = seenSynthesizingRef.current.has(taskId) || revealCycle > 0

    if (mediaType === 'image' && imageUrl) {
      const loader = new Image()
      loader.src = imageUrl
      const commit = () => {
        if (cancelled) return
        setImageReady(true)
        if (wasLiveGenerated && lastRevealedKeyRef.current !== key) {
          lastRevealedKeyRef.current = key
          seenSynthesizingRef.current.delete(taskId)
          setIsRevealing(true)
        }
      }
      if (loader.complete) {
        commit()
      } else {
        loader.onload = commit
        loader.onerror = commit
      }
    } else {
      setImageReady(true)
      if (wasLiveGenerated && lastRevealedKeyRef.current !== key) {
        lastRevealedKeyRef.current = key
        seenSynthesizingRef.current.delete(taskId)
        setIsRevealing(true)
      }
    }

    return () => {
      cancelled = true
    }
  }, [imageUrl, mediaType, posterUrl, revealCycle, status, taskId, videoUrl])

  useEffect(() => {
    if (!isRevealing) return undefined
    const timer = window.setTimeout(() => {
      setIsRevealing(false)
    }, 1450)
    return () => window.clearTimeout(timer)
  }, [isRevealing])

  const triggerReplayReveal = (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsRevealing(true)
    setRevealCycle((c) => c + 1)
  }

  const parsedRatio = (() => {
    const match = aspectRatio?.match(/^(\d+)\s*[:/]\s*(\d+)$/)
    if (!match) return '16 / 10'
    const rw = Number(match[1])
    const rh = Number(match[2])
    if (!rw || !rh) return '16 / 10'
    return `${rw} / ${rh}`
  })()

  const showAuroraLayer = isSynthesizing || (status === 'succeeded' && (!imageReady || isRevealing))

  return (
    <div
      data-liquid-aurora-stage
      data-stage-phase={isSynthesizing ? 'synthesizing' : isRevealing ? 'revealing' : status}
      className={cn(
        'group/stage relative flex w-full items-center justify-center overflow-hidden rounded-3xl border border-[var(--u-border-strong)] bg-[var(--u-surface-2)] p-3 sm:p-5',
        className,
      )}
      style={{ minHeight: 380 }}
    >
      <div
        style={{ aspectRatio: parsedRatio }}
        className="relative max-h-[540px] w-full max-w-[720px] overflow-hidden rounded-2xl border border-white/12 bg-[#0a0d16] shadow-2xl"
      >
        {/* UNDERLYING ARTWORK LAYER: Gaussian Blur -> Crystal Sharp + Zoom-Breath Pop */}
        {status === 'succeeded' && imageReady ? (
          mediaType === 'video' && videoUrl ? (
            <motion.div
              key={`vid:${taskId}:${revealCycle}`}
              initial={
                isRevealing
                  ? { opacity: 0.25, scale: 1.08, filter: 'blur(28px) saturate(1.35)' }
                  : { opacity: 0, scale: 1.015, filter: 'blur(6px)' }
              }
              animate={
                isRevealing
                  ? {
                      opacity: [0.25, 0.92, 1],
                      scale: [1.08, 0.985, 1],
                      filter: ['blur(28px) saturate(1.35)', 'blur(6px) saturate(1.12)', 'blur(0px) saturate(1)'],
                    }
                  : { opacity: 1, scale: 1, filter: 'blur(0px) saturate(1)' }
              }
              transition={{
                duration: isRevealing ? 1.35 : 0.32,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="h-full w-full"
            >
              <video
                src={videoUrl}
                poster={posterUrl}
                controls
                playsInline
                autoPlay
                loop
                className="h-full w-full object-contain bg-black"
              />
            </motion.div>
          ) : imageUrl ? (
            <motion.img
              key={`img:${taskId}:${revealCycle}`}
              src={imageUrl}
              alt={alt}
              onClick={onOpenLightbox}
              initial={
                isRevealing
                  ? {
                      opacity: 0.2,
                      scale: 1.09,
                      filter: 'blur(32px) saturate(1.42) brightness(1.14)',
                    }
                  : {
                      opacity: 0,
                      scale: 1.015,
                      filter: 'blur(8px) saturate(1.08) brightness(1.02)',
                    }
              }
              animate={
                isRevealing
                  ? {
                      opacity: [0.2, 0.88, 1],
                      scale: [1.09, 0.984, 1.0],
                      filter: [
                        'blur(32px) saturate(1.42) brightness(1.14)',
                        'blur(7px) saturate(1.15) brightness(1.04)',
                        'blur(0px) saturate(1) brightness(1)',
                      ],
                    }
                  : {
                      opacity: 1,
                      scale: 1,
                      filter: 'blur(0px) saturate(1) brightness(1)',
                    }
              }
              transition={{
                duration: isRevealing ? 1.38 : 0.3,
                times: isRevealing ? [0, 0.72, 1] : undefined,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={cn(
                'h-full w-full object-contain select-none',
                onOpenLightbox && 'cursor-zoom-in',
              )}
            />
          ) : null
        ) : null}

        {/* SPECULAR LIGHT SHEEN SWEEP DURING UNVEIL */}
        <AnimatePresence>
          {isRevealing ? (
            <motion.div
              key={`sheen:${revealCycle}`}
              aria-hidden="true"
              initial={{ x: '-120%', opacity: 0.85 }}
              animate={{ x: '140%', opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-0 z-20 -skew-x-12 bg-gradient-to-r from-transparent via-white/30 to-transparent"
            />
          ) : null}
        </AnimatePresence>

        {/* IRIDESCENT LIQUID CHROMA & RIPPLE OVERLAY (Keeps rippling while smoothly dissolving out over the unblurring image!) */}
        <AnimatePresence>
          {showAuroraLayer ? (
            <motion.div
              key="liquid-chroma-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: isRevealing ? 0 : 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: isRevealing ? 0.95 : 0.45,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
            >
              <IridescentRippleCanvas accent={mediaType === 'video' ? 'cyan' : 'amber'} />

              {/* Center Floating Optical Telemetry HUD (Fades immediately when revealing starts) */}
              {!isRevealing ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                  <motion.div
                    animate={{ scale: [0.97, 1.04, 0.97], opacity: [0.85, 1, 0.85] }}
                    transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                    className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-white/10 text-amber-200 shadow-[0_0_40px_rgba(245,158,11,0.35)] backdrop-blur-xl"
                  >
                    {mediaType === 'video' ? <Play size={22} /> : <Sparkles size={24} />}
                  </motion.div>

                  <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/45 px-3.5 py-1 font-mono text-xs font-semibold text-white shadow-lg backdrop-blur-xl">
                    <span
                      className={cn(
                        'h-2 w-2 animate-ping rounded-full',
                        isQueued ? 'bg-sky-300' : 'bg-amber-300',
                      )}
                    />
                    <span>{modelLabel || '多模态光学引擎'}</span>
                    <span className="text-white/40">·</span>
                    <span className={cn('tabular-nums', isQueued ? 'text-sky-300' : 'text-amber-300')}>
                      {isQueued ? `排队等待 ${formatTimer(elapsedSec)}` : `生成耗时 ${formatTimer(elapsedSec)}`}
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm font-semibold tracking-wide text-white drop-shadow">
                    {isQueued
                      ? '任务已在队列排队等待认领（排队时间不计入最大生成超时）'
                      : stageMessage ||
                        (mediaType === 'video' ? '流彩时空帧序列实时合成中…' : '流彩张量光场实时荡漾显影中…')}
                  </p>

                  {prompt ? (
                    <p className="mt-2 max-w-md line-clamp-2 rounded-xl border border-white/12 bg-black/30 px-3.5 py-2 text-xs leading-relaxed text-white/80 backdrop-blur-md">
                      “{prompt}”
                    </p>
                  ) : null}

                  {onCancel ? (
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={(e) => {
                        e.stopPropagation()
                        onCancel()
                      }}
                      className="pointer-events-auto mt-3.5 inline-flex h-8 items-center gap-1.5 rounded-xl border border-rose-300/35 bg-black/60 px-3.5 text-xs font-semibold text-rose-200 shadow-lg backdrop-blur-xl transition hover:border-rose-300/70 hover:bg-rose-950/70 disabled:opacity-50"
                    >
                      <span>{cancelling ? '正在取消…' : isQueued ? '取消排队（全额退还积分）' : '取消任务'}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>

        {/* FLOATING HOVER QUICK-ACTIONS ON COMPLETED ARTWORK */}
        {status === 'succeeded' && imageReady && !isSynthesizing ? (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-30 flex items-center justify-between gap-2 opacity-0 transition-opacity duration-200 group-hover/stage:opacity-100">
            <button
              type="button"
              onClick={triggerReplayReveal}
              title="重播流彩高斯显影过渡"
              className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/20 bg-black/65 px-3 text-[11px] font-medium text-amber-200 backdrop-blur-xl transition-transform hover:scale-[1.02] hover:bg-black/80 active:scale-95"
            >
              <Wand2 size={12} />
              <span>重播显影</span>
            </button>

            <div className="pointer-events-auto flex items-center gap-1.5">
              {actionsOverlay}
              {onOpenInspector ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenInspector()
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-white/20 bg-black/65 px-3 text-[11px] font-medium text-white backdrop-blur-xl transition-colors hover:bg-black/80"
                >
                  <Eye size={13} />
                  <span>作品详情</span>
                </button>
              ) : null}
              {onOpenLightbox && mediaType === 'image' ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenLightbox()
                  }}
                  aria-label="放大检视原图"
                  title="放大检视原图"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-black/65 text-white backdrop-blur-xl transition-colors hover:bg-black/80"
                >
                  <Maximize2 size={13} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
