import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AuroraSilkCanvas, DecryptedText } from './reactbits'

const BOOT_STAGES = [
  'INITIALIZING PRISM OPTICAL PIPELINE',
  'MOUNTING SEEDREAM & SEEDANCE MULTIMODAL NODES',
  'CALIBRATING INFINITE CANVAS & DETERMINISTIC LEDGER',
  'MIKIKO STUDIO // READY',
]

export const INTRO_SEEN_KEY = 'mikiko-prism-intro-seen-v1'

export function IntroCurtain({
  open,
  themeMode = 'dark',
  onComplete,
}: {
  open: boolean
  themeMode?: 'dark' | 'light'
  onComplete: () => void
}) {
  const [progress, setProgress] = useState(0)
  const [parting, setParting] = useState(false)

  useEffect(() => {
    if (!open) {
      setProgress(0)
      setParting(false)
      return undefined
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      onComplete()
      return undefined
    }

    let current = 0
    const interval = window.setInterval(() => {
      current = Math.min(100, current + Math.floor(Math.random() * 10) + 6)
      setProgress(current)
      if (current >= 100) {
        window.clearInterval(interval)
        window.setTimeout(() => setParting(true), 200)
        window.setTimeout(() => onComplete(), 960)
      }
    }, 62)

    return () => window.clearInterval(interval)
  }, [open, onComplete])

  const stageIndex = Math.min(
    BOOT_STAGES.length - 1,
    Math.floor((progress / 100) * BOOT_STAGES.length)
  )
  const isLight = themeMode === 'light'

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[140] overflow-hidden pointer-events-auto"
          aria-label="Mikiko Studio 开场加载动画"
        >
          <motion.div
            initial={{ y: '0%' }}
            animate={{ y: parting ? '-102%' : '0%' }}
            transition={{ duration: 0.78, ease: [0.76, 0, 0.24, 1] }}
            className={`absolute inset-x-0 top-0 h-1/2 overflow-hidden border-b ${
              isLight
                ? 'border-amber-500/25 bg-[#F4F6FB]'
                : 'border-amber-400/20 bg-[#05060a]'
            }`}
          >
            <AuroraSilkCanvas intensity={1.15} themeMode={themeMode} />
          </motion.div>

          <motion.div
            initial={{ y: '0%' }}
            animate={{ y: parting ? '102%' : '0%' }}
            transition={{ duration: 0.78, ease: [0.76, 0, 0.24, 1] }}
            className={`absolute inset-x-0 bottom-0 h-1/2 overflow-hidden border-t ${
              isLight
                ? 'border-amber-500/25 bg-[#F4F6FB]'
                : 'border-amber-400/20 bg-[#05060a]'
            }`}
          >
            <AuroraSilkCanvas
              intensity={0.9}
              variant="cyan-prism"
              themeMode={themeMode}
            />
          </motion.div>

          <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{
              scaleX: parting ? 1.2 : Math.max(0.12, progress / 100),
              opacity: parting ? 0 : 1,
            }}
            transition={{ duration: 0.32, ease: 'easeOut' }}
            className="absolute inset-x-0 top-1/2 z-20 h-[1.5px] -translate-y-1/2 bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_28px_rgba(245,158,11,0.9)]"
          />

          <motion.div
            animate={{
              opacity: parting ? 0 : 1,
              scale: parting ? 1.06 : 1,
              filter: parting ? 'blur(10px)' : 'blur(0px)',
            }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-30 flex h-full flex-col items-center justify-between px-6 py-10"
          >
            <div
              className={`flex w-full max-w-6xl items-center justify-between font-mono text-[11px] tracking-wider ${
                isLight ? 'text-slate-500' : 'text-zinc-400'
              }`}
            >
              <span>MIKIKO.STUDIO // MULTIMODAL ENGINE</span>
              <button
                type="button"
                onClick={onComplete}
                className={`rounded-full border px-3.5 py-1 transition-colors ${
                  isLight
                    ? 'border-slate-300 bg-white/85 text-slate-700 hover:border-amber-500 hover:text-slate-950'
                    : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:border-amber-400/40 hover:text-white'
                }`}
              >
                跳过序章 ↗
              </button>
            </div>

            <div className="flex flex-col items-center text-center">
              <div
                className={`relative mb-6 flex h-20 w-20 items-center justify-center rounded-3xl border shadow-[0_0_65px_-10px_rgba(245,158,11,0.4)] ${
                  isLight
                    ? 'border-amber-500/30 bg-white'
                    : 'border-amber-300/25 bg-[#0c0f18]/90'
                }`}
              >
                <svg viewBox="0 0 64 64" className="h-11 w-11" fill="none">
                  <motion.path
                    d="M32 6L56 48H8L32 6Z"
                    stroke="url(#prodIntroGrad)"
                    strokeWidth="2.4"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 1.1, ease: 'easeInOut' }}
                  />
                  <motion.path
                    d="M18 48L32 22L46 48"
                    stroke={isLight ? '#0891B2' : '#22D3EE'}
                    strokeWidth="2"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 1.0, delay: 0.2, ease: 'easeInOut' }}
                  />
                  <defs>
                    <linearGradient id="prodIntroGrad" x1="8" y1="6" x2="56" y2="48">
                      <stop stopColor="#F59E0B" />
                      <stop offset="0.55" stopColor="#D97706" />
                      <stop offset="1" stopColor="#06B6D4" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              <div
                className={`text-3xl font-bold tracking-tight md:text-5xl ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}
              >
                <DecryptedText text="MIKIKO STUDIO" speed={24} />
              </div>
              <p
                className={`mt-3 text-sm ${
                  isLight ? 'text-slate-600' : 'text-zinc-400'
                }`}
              >
                光学级图像生成 · 六模态导演运镜视频 · 无限创意画布
              </p>

              <div className="mt-7 flex items-baseline gap-1.5 font-mono">
                <span
                  className={`tabular-nums text-4xl font-semibold md:text-5xl ${
                    isLight ? 'text-amber-600' : 'text-amber-300'
                  }`}
                >
                  {String(progress).padStart(3, '0')}
                </span>
                <span className="text-sm text-slate-400">%</span>
              </div>
            </div>

            <div className="flex w-full max-w-2xl flex-col items-center gap-2">
              <div
                className={`h-1 w-full overflow-hidden rounded-full ${
                  isLight ? 'bg-slate-200' : 'bg-white/10'
                }`}
              >
                <motion.div
                  style={{ width: `${progress}%` }}
                  className="h-full bg-gradient-to-r from-amber-500 via-amber-400 to-cyan-500"
                />
              </div>
              <div
                className={`font-mono text-[11px] ${
                  isLight ? 'text-slate-500' : 'text-zinc-400'
                }`}
              >
                <DecryptedText
                  text={BOOT_STAGES[stageIndex]}
                  speed={16}
                  triggerKey={stageIndex}
                />
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
