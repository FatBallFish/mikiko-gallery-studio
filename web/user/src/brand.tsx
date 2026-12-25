import { useId } from 'react'
import { userShell } from './ui/classes'

const mikikoLogoUrl = new URL('./assets/mikiko-mark.svg', import.meta.url).href

export const siteBrand = {
  name: 'Mikiko Studio',
  logoUrl: mikikoLogoUrl,
} as const

export function BrandMark({ withText = false, inverse = false }: { withText?: boolean; inverse?: boolean }) {
  return (
    <span className={userShell.brandMark}>
      <img className={userShell.brandLogo} src={siteBrand.logoUrl} alt={siteBrand.name} />
      {withText ? <span className={`${userShell.brandName} ${inverse ? 'text-white max-[980px]:text-[var(--ink)]' : 'text-[var(--ink)]'}`}>{siteBrand.name}</span> : null}
    </span>
  )
}

export function PrismBrandMark({
  size = 'md',
  subtitle,
  forceDark = false,
  withWordmark = true,
}: {
  size?: 'sm' | 'md' | 'lg'
  subtitle?: string
  forceDark?: boolean
  withWordmark?: boolean
}) {
  const gradId = useId()
  const box =
    size === 'sm'
      ? 'h-8 w-8 rounded-xl'
      : size === 'lg'
        ? 'h-11 w-11 rounded-2xl'
        : 'h-9 w-9 rounded-xl'
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`relative flex ${box} items-center justify-center border border-amber-400/35 bg-gradient-to-br from-[#161a26] to-[#0a0c12] shadow-[0_0_20px_-4px_rgba(245,158,11,0.4)]`}
      >
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M16 4L28 25H4L16 4Z"
            stroke={`url(#${gradId})`}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M10 25L16 13.5L22 25" stroke="#22D3EE" strokeWidth="1.8" />
          <defs>
            <linearGradient id={gradId} x1="4" y1="4" x2="28" y2="25">
              <stop stopColor="#FDE68A" />
              <stop offset="0.6" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#22D3EE" />
            </linearGradient>
          </defs>
        </svg>
      </div>
      {withWordmark ? (
        <div className="flex flex-col leading-none">
          <span
            className={`font-[var(--font-display)] text-[15px] font-semibold tracking-tight ${
              forceDark ? 'text-white' : 'text-[var(--u-text)]'
            }`}
          >
            Mikiko{' '}
            <span className={forceDark ? 'text-amber-300' : 'text-[var(--u-accent-text)]'}>
              Studio
            </span>
          </span>
          {subtitle ? (
            <span
              className={`mt-1 font-mono text-[10px] ${
                forceDark ? 'text-zinc-400' : 'text-[var(--u-faint)]'
              }`}
            >
              {subtitle}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
