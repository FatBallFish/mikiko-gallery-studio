import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  Info,
  Music2,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { cn } from '../../../shared/classnames'
import { OverlayPortal } from '../ui/overlayPortal'
import { triggerStudioMediaDownload } from './studioMediaDownload'

export type StudioLightboxSlide = {
  id: string
  url: string
  posterUrl?: string
  downloadUrl?: string
  title?: string
  subtitle?: string
  mediaType?: 'image' | 'video' | 'audio'
  hasAudioTrack?: boolean
  durationSec?: number
}

/**
 * StudioLightboxModal
 *
 * Brand-new clean-slate Optical Lightbox & Zoom Viewer (#3 图片弹窗组件).
 * - Spring backdrop-blur entrance & exit.
 * - Wheel zoom around center/cursor (`40%` to `400%`), smooth pointer drag-to-pan, double-click 1x/2x toggle.
 * - Built-in multi-slide filmstrip & keyboard navigation (`Esc`, `←`, `→`).
 */
export function StudioLightboxModal({
  open,
  slides,
  initialIndex = 0,
  onClose,
  onOpenInspector,
  onDownload,
}: {
  open: boolean
  slides: StudioLightboxSlide[]
  initialIndex?: number
  onClose: () => void
  onOpenInspector?: (slide: StudioLightboxSlide) => void
  onDownload?: (slide: StudioLightboxSlide) => void
}) {
  const [index, setIndex] = useState(initialIndex)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)

  useEffect(() => {
    if (open) {
      setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, slides.length - 1))))
      setScale(1)
      setOffset({ x: 0, y: 0 })
      setIsDragging(false)
      dragRef.current = null
    }
  }, [initialIndex, open, slides.length])

  const resetView = () => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setIsDragging(false)
    dragRef.current = null
  }

  const activeSlide = slides[index] ?? slides[0]
  const isImageSlide = Boolean(activeSlide && (activeSlide.mediaType === 'image' || !activeSlide.mediaType))

  const clampZoom = (next: number) => Math.min(4, Math.max(0.4, Number(next.toFixed(2))))

  const applyZoomDelta = (delta: number) => {
    setScale((prev) => {
      const next = clampZoom(prev + delta)
      if (next <= 1) setOffset({ x: 0, y: 0 })
      return next
    })
  }

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      } else if (e.key === 'ArrowLeft' && slides.length > 1) {
        e.preventDefault()
        resetView()
        setIndex((prev) => (prev - 1 + slides.length) % slides.length)
      } else if (e.key === 'ArrowRight' && slides.length > 1) {
        e.preventDefault()
        resetView()
        setIndex((prev) => (prev + 1) % slides.length)
      } else if (isImageSlide && (e.key === '+' || e.key === '=')) {
        e.preventDefault()
        applyZoomDelta(0.25)
      } else if (isImageSlide && e.key === '-') {
        e.preventDefault()
        applyZoomDelta(-0.25)
      } else if (isImageSlide && e.key === '0') {
        e.preventDefault()
        resetView()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [isImageSlide, onClose, open, slides.length])

  useEffect(() => {
    if (!open || !isImageSlide) return undefined
    const el = viewportRef.current
    if (!el) return undefined
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault()
      const delta = e.deltaY < 0 ? 0.16 : -0.16
      setScale((prev) => {
        const next = clampZoom(prev + delta)
        if (next <= 1) setOffset({ x: 0, y: 0 })
        return next
      })
    }
    el.addEventListener('wheel', onNativeWheel, { passive: false })
    return () => el.removeEventListener('wheel', onNativeWheel)
  }, [isImageSlide, open, activeSlide?.id])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isImageSlide || e.button !== 0 || scale <= 1) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setIsDragging(true)
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    })
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null
    setIsDragging(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const handleDownload = (slide: StudioLightboxSlide) => {
    if (onDownload) {
      onDownload(slide)
      return
    }
    const href = slide.downloadUrl || slide.url
    if (!href) return
    triggerStudioMediaDownload(href, slide.title || slide.id || 'mikiko-artwork')
  }

  return (
    <OverlayPortal>
      <AnimatePresence>
        {open && activeSlide ? (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="高清作品检视灯箱"
            data-studio-lightbox
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) onClose()
            }}
            className="fixed inset-0 z-[250] flex flex-col justify-between bg-black/90 p-4 backdrop-blur-2xl select-none sm:p-6"
          >
            {/* Top Floating Header */}
            <div className="relative z-20 flex items-center justify-between gap-4">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5 rounded-2xl border border-white/12 bg-[#16181f]/90 px-4 py-2.5 backdrop-blur-xl">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-zinc-100">
                    {activeSlide.title || '高清原片预览'}
                  </div>
                  {activeSlide.subtitle ? (
                    <div className="truncate font-mono text-xs text-zinc-400">
                      {activeSlide.subtitle}
                    </div>
                  ) : null}
                </div>
                {activeSlide.mediaType === 'video' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-zinc-200">
                    {activeSlide.hasAudioTrack === false ? (
                      <>
                        <VolumeX size={13} className="text-zinc-400" />
                        <span>
                          静音原片（模型输出无音轨）
                          {activeSlide.durationSec ? ` · ${activeSlide.durationSec.toFixed(1)}s` : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <Volume2 size={13} className="text-emerald-300" />
                        <span>
                          完整原片播放
                          {activeSlide.durationSec ? ` · ${activeSlide.durationSec.toFixed(1)}s` : ''}
                        </span>
                      </>
                    )}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                aria-label="关闭灯箱"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                <X size={18} />
              </button>
            </div>

            {/* Center Zoomable & Pannable Optical Viewport */}
            <div
              ref={viewportRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onDoubleClick={() => {
                if (!isImageSlide) return
                if (scale > 1.05) resetView()
                else setScale(2)
              }}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && scale <= 1) onClose()
              }}
              className={cn(
                'relative my-2 flex min-h-0 flex-1 items-center justify-center overflow-hidden',
                isImageSlide
                  ? scale > 1
                    ? 'cursor-grab active:cursor-grabbing'
                    : 'cursor-zoom-in'
                  : 'cursor-default',
              )}
            >
              {slides.length > 1 ? (
                <button
                  type="button"
                  aria-label="上一张"
                  onClick={(e) => {
                    e.stopPropagation()
                    resetView()
                    setIndex((prev) => (prev - 1 + slides.length) % slides.length)
                  }}
                  className="absolute left-3 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-xl transition-transform hover:scale-105 hover:bg-black/80"
                >
                  <ChevronLeft size={20} />
                </button>
              ) : null}

              <motion.div
                key={activeSlide.id}
                initial={{ opacity: 0, scale: 0.93, filter: 'blur(10px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                className="flex max-h-full max-w-full items-center justify-center"
              >
                {activeSlide.mediaType === 'video' ? (
                  <video
                    src={activeSlide.url}
                    poster={activeSlide.posterUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    onDoubleClick={(e) => e.stopPropagation()}
                    className="max-h-[78dvh] max-w-[92vw] rounded-2xl border border-white/15 bg-black shadow-2xl"
                  />
                ) : activeSlide.mediaType === 'audio' ? (
                  <div
                    data-lightbox-audio-player
                    onDoubleClick={(e) => e.stopPropagation()}
                    className="flex w-[min(520px,90vw)] flex-col items-center gap-5 rounded-3xl border border-rose-400/25 bg-gradient-to-br from-[#231827] via-[#151822] to-[#0f1118] p-8 shadow-2xl"
                  >
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/35">
                      <Music2 size={30} />
                    </div>
                    <div className="max-w-full text-center">
                      <div className="truncate text-base font-bold text-white">
                        {activeSlide.title || '音频素材试听'}
                      </div>
                      {activeSlide.subtitle ? (
                        <div className="mt-1 font-mono text-xs text-zinc-400">{activeSlide.subtitle}</div>
                      ) : null}
                    </div>
                    <audio
                      src={activeSlide.url}
                      controls
                      autoPlay
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div
                    data-lightbox-zoom-stage
                    data-zoom-scale={String(scale)}
                    style={{
                      transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
                      transformOrigin: 'center center',
                      willChange: 'transform',
                      transition: isDragging
                        ? 'none'
                        : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className="flex items-center justify-center"
                  >
                    <img
                      src={activeSlide.url}
                      alt={activeSlide.title || '高清原图'}
                      draggable={false}
                      onDragStart={(e) => e.preventDefault()}
                      className="max-h-[76dvh] max-w-[90vw] rounded-2xl object-contain shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
                    />
                  </div>
                )}
              </motion.div>

              {slides.length > 1 ? (
                <button
                  type="button"
                  aria-label="下一张"
                  onClick={(e) => {
                    e.stopPropagation()
                    resetView()
                    setIndex((prev) => (prev + 1) % slides.length)
                  }}
                  className="absolute right-3 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-xl transition-transform hover:scale-105 hover:bg-black/80"
                >
                  <ChevronRight size={20} />
                </button>
              ) : null}
            </div>

            {/* Bottom Floating Glass Control Dock + Multi-Slide Filmstrip */}
            <div className="relative z-20 flex flex-col items-center gap-3">
              {slides.length > 1 ? (
                <div className="flex max-w-full items-center gap-2 overflow-x-auto rounded-2xl border border-white/12 bg-white/8 p-1.5 backdrop-blur-xl">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        resetView()
                        setIndex(idx)
                      }}
                      className={cn(
                        'relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border transition-all',
                        idx === index
                          ? 'border-amber-400 ring-2 ring-amber-400/40 scale-105'
                          : 'border-white/15 opacity-60 hover:opacity-100',
                      )}
                    >
                      {s.mediaType === 'audio' ? (
                        <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-rose-300">
                          <Music2 size={16} />
                        </div>
                      ) : s.mediaType === 'video' && !s.posterUrl ? (
                        <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-zinc-300">
                          <Film size={16} />
                        </div>
                      ) : (
                        <img src={s.posterUrl || s.url} alt="" className="h-full w-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-white shadow-2xl backdrop-blur-xl">
                {activeSlide.mediaType === 'image' || !activeSlide.mediaType ? (
                  <>
                    <button
                      type="button"
                      aria-label="缩小"
                      onClick={() => applyZoomDelta(-0.25)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/15"
                    >
                      <ZoomOut size={15} />
                    </button>
                    <span className="min-w-[52px] text-center font-mono text-xs font-semibold tabular-nums">
                      {Math.round(scale * 100)}%
                    </span>
                    <button
                      type="button"
                      aria-label="放大"
                      onClick={() => applyZoomDelta(0.25)}
                      className="flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/15"
                    >
                      <ZoomIn size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="复位缩放"
                      onClick={resetView}
                      className="inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] text-white/80 hover:bg-white/15 hover:text-white"
                    >
                      <RotateCcw size={13} />
                      <span>1:1</span>
                    </button>
                    <span className="mx-1 h-4 w-px bg-white/15" />
                  </>
                ) : null}

                {onOpenInspector ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenInspector(activeSlide)
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-[11px] font-medium text-amber-200 hover:bg-white/15"
                  >
                    <Info size={13} />
                    <span>参数详情</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => handleDownload(activeSlide)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-amber-400 px-3 text-[11px] font-semibold text-zinc-950 hover:bg-amber-300"
                >
                  <Download size={13} />
                  <span>下载原片</span>
                </button>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </OverlayPortal>
  )
}
