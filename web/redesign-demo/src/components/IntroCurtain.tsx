import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AuroraSilkCanvas, DecryptedText } from './reactbits'

const BOOT_STAGES = [
  'INITIALIZING PRISM OPTICAL PIPELINE',
  'MOUNTING SEEDREAM 5.0 & SEEDANCE 2.5 NODES',
  'CALIBRATING INFINITE CANVAS & DETERMINISTIC LEDGER',
  'MIKIKO GALLERY STUDIO // READY',
]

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
      return
    }

    let current = 0
    const interval = window.setInterval(() => {
      current = Math.min(100, current + Math.floor(Math.random() * 8) + 5)
      setProgress(current)
      if (current >= 100) {
        window.clearInterval(interval)
        window.setTimeout(() => setParting(true), 240)
        window.setTimeout(() => onComplete(), 1050)
      }
    }, 68)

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
        <div className="fixed inset-0 z-[120] overflow-hidden pointer-events-auto">
          {/* Top Shutter */}
          <motion.div
            initial={{ y: '0%' }}
            animate={{ y: parting ? '-102%' : '0%' }}
            transition={{ duration: 0.82, ease: [0.76, 0, 0.24, 1] }}
            className={`absolute inset-x-0 top-0 h-1/2 overflow-hidden border-b ${
              isLight
                ? 'border-amber-500/25 bg-[#F4F6FB]'
                : 'border-amber-400/20 bg-[#05060a]'
            }`}
          >
            <AuroraSilkCanvas intensity={1.15} themeMode={themeMode} />
          </motion.div>

          {/* Bottom Shutter */}
          <motion.div
            initial={{ y: '0%' }}
            animate={{ y: parting ? '102%' : '0%' }}
            transition={{ duration: 0.82, ease: [0.76, 0, 0.24, 1] }}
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

          {/* Horizon Laser Seam */}
          <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{
              scaleX: parting ? 1.2 : Math.max(0.12, progress / 100),
              opacity: parting ? 0 : 1,
            }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="absolute inset-x-0 top-1/2 z-20 h-[1.5px] -translate-y-1/2 bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_28px_rgba(245,158,11,0.9)]"
          />

          {/* Center Core Emblem & Telemetry */}
          <motion.div
            animate={{
              opacity: parting ? 0 : 1,
              scale: parting ? 1.08 : 1,
              filter: parting ? 'blur(12px)' : 'blur(0px)',
            }}
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-30 flex h-full flex-col items-center justify-between px-6 py-10"
          >
            <div
              className={`flex w-full max-w-6xl items-center justify-between text-[11px] font-mono tracking-wider ${
                isLight ? 'text-slate-500' : 'text-zinc-400'
              }`}
            >
              <span>MIKIKO.STUDIO // MULTIMODAL ENGINE</span>
              <button
                type="button"
                onClick={onComplete}
                className={`rounded-full border px-3.5 py-1 transition-colors ${
                  isLight
                    ? 'border-slate-300 bg-white/80 text-slate-700 hover:border-amber-500 hover:text-slate-950'
                    : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:border-amber-400/40 hover:text-white'
                }`}
              >
                跳过开场序章 ↗
              </button>
            </div>

            <div className="flex flex-col items-center text-center">
              <div
                className={`relative mb-7 flex h-24 w-24 items-center justify-center rounded-3xl border shadow-[0_0_70px_-10px_rgba(245,158,11,0.4)] ${
                  isLight
                    ? 'border-amber-500/30 bg-white'
                    : 'border-amber-300/25 bg-[#0c0f18]/90'
                }`}
              >
                <svg
                  viewBox="0 0 64 64"
                  className="h-12 w-12"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <motion.path
                    d="M32 6L56 48H8L32 6Z"
                    stroke="url(#prismGradIntro)"
                    strokeWidth="2.4"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 1.2, ease: 'easeInOut' }}
                  />
                  <motion.path
                    d="M18 48L32 22L46 48"
                    stroke={isLight ? '#0891B2' : '#22D3EE'}
                    strokeWidth="2"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 1.1, delay: 0.25, ease: 'easeInOut' }}
                  />
                  <defs>
                    <linearGradient id="prismGradIntro" x1="8" y1="6" x2="56" y2="48">
                      <stop stopColor="#F59E0B" />
                      <stop offset="0.55" stopColor="#D97706" />
                      <stop offset="1" stopColor="#06B6D4" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              <div
                className={`font-[var(--font-display)] text-3xl font-semibold tracking-tight md:text-5xl ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}
              >
                <DecryptedText text="MIKIKO PRISM STUDIO" speed={24} />
              </div>
              <p
                className={`mt-3 text-sm ${
                  isLight ? 'text-slate-600' : 'text-zinc-400'
                }`}
              >
                新一代电影级图像合成、导演级多模态视频与无限节点画布平台
              </p>

              <div className="mt-8 flex items-baseline gap-2 font-mono">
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
