import { readFileSync } from 'node:fs'

const landingSource = readFileSync(new URL('./LandingPage.tsx', import.meta.url), 'utf8')
const motionSource = readFileSync(new URL('../ui/useLandingMotion.ts', import.meta.url), 'utf8')
const appSource = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8')

for (const banned of [
  'mpdhezm8-image',
  'mpdhfj5l-image',
  'reference-mother-v1',
  'ViduClaw',
  'PIC GALLERY Atelier',
  '/landing/hero-gallery.webp',
  '/landing/workspace.webp',
  '/landing/studio-showcase-1280.webp',
  'ATELIER SOLIS',
  'KUROKAWA FILM',
  'Creator 独立创作者',
  'Studio 视觉工作室',
  'role="listitem"',
]) {
  if (landingSource.includes(banned)) throw new Error(`landing source contains banned legacy or fabricated copy: ${banned}`)
}

for (const required of [
  'PrismBrandMark',
  'IntroCurtain',
  'AuroraSilkCanvas',
  'BlurSplitText',
  'TiltedCard',
  'SpotlightCard',
  'MagnetButton',
  'CountUpNumber',
  'useLandingMotion(pageRef)',
  'userApi\n      .listPublicCatalog()',
  'checkoutPurchasablePlans',
  '/art/prism-sculpture.jpg',
  '/art/fjord-pavilion.jpg',
  '/art/glass-orchid.jpg',
  '/art/mode-text.webp',
  'PROMPT TELEMETRY',
  'sec-capabilities',
  'sec-pipeline',
  'sec-developers',
  'sec-pricing',
  'landing-marquee-track',
  'landing-marquee-static',
  'loading="lazy"',
  'decoding="async"',
]) {
  if (!landingSource.includes(required)) throw new Error(`landing source is missing required Demo prototype or motion contract: ${required}`)
}

if (motionSource.includes('filter:')) {
  throw new Error('landing scroll motion must not animate CSS filters')
}
if (!motionSource.includes("overlay: '[data-landing-image-overlay]'")) {
  throw new Error('landing scroll motion must target a separate luminance overlay')
}

if (!appSource.includes("lazy(() => import('./pages/LandingPage'))")) {
  throw new Error('LandingPage must be lazy-loaded from App')
}
if (!appSource.includes('<Suspense')) {
  throw new Error('lazy landing route must render inside Suspense')
}
