import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./LoginPage.tsx', import.meta.url), 'utf8')

for (const required of [
  'PrismBrandMark',
  '/art/glass-orchid.jpg',
  'layoutId="authModePill"',
  '<AnimatePresence mode="wait" initial={false}>',
  '进入 Mikiko 创作空间',
  "tabIndex={mode === 'password' ? 0 : -1}",
  "tabIndex={mode === 'code' ? 0 : -1}",
  'onKeyDown={handleTabKeyDown}',
  "role={intent === 'login' && !passwordSetupToken ? 'tabpanel' : undefined}",
  "aria-labelledby={intent === 'login' && !passwordSetupToken ? activeTabId : undefined}",
  'data-auth-field="email"',
  'data-auth-field="password"',
  'data-auth-field="code"',
  'focusFirstInvalidField',
  'role="alert"',
  "const [passwordSetupToken, setPasswordSetupToken] = useState('')",
  'result.password_setup_required',
  'setPasswordSetupToken(result.password_setup_token)',
  'await userApi.completePasswordSetup(passwordSetupToken, newPassword)',
  'data-auth-field="confirmPassword"',
]) {
  if (!source.includes(required)) throw new Error(`authentication page source contract missing: ${required}`)
}

for (const bannedLegacyAsset of ['/landing/hero-gallery.webp', '/landing/studio-showcase-1280.webp', 'Kurokawa Visuals', '陈墨']) {
  if (source.includes(bannedLegacyAsset)) {
    throw new Error(`login must not serve legacy pre-Demo showcase asset or fabricated testimonial: ${bannedLegacyAsset}`)
  }
}

if (/localStorage\.(?:setItem|getItem)\([^\n]*passwordSetupToken/.test(source)) {
  throw new Error('password setup token must remain in React memory and never enter local storage')
}

const setupBranch = source.indexOf('if (result.password_setup_required)')
const setupReturn = source.indexOf('return', setupBranch)
const profileFetch = source.indexOf('userApi.getProfileWithToken', setupBranch)
if (setupBranch < 0 || setupReturn < 0 || profileFetch < 0 || !(setupBranch < setupReturn && setupReturn < profileFetch)) {
  throw new Error('setup-required login must return before fetching profile or installing a session')
}

if (!source.includes("{intent === 'login' && !passwordSetupToken && showLocalEntry ? (") || !source.includes('role="tablist"')) {
  throw new Error('login mode tabs must only render for the login intent (and only while local login is open)')
}

for (const oidcContract of [
  'oidcAuthorizeHref(targetURLAfterLogin(returnTo, imageId, taskId))',
  'availability.oidcLoginLabel',
  '{!passwordSetupToken && availability.showOIDCLogin ? (',
  '{!passwordSetupToken && availability.showRegistrationEntry ? <p className={loginClasses.footer}>',
]) {
  if (!source.includes(oidcContract)) throw new Error(`authentication page oidc contract missing: ${oidcContract}`)
}

if (source.includes("role={intent === 'login' ? 'tabpanel' : undefined}")) {
  throw new Error('password setup form must not reference a tab that is no longer rendered')
}

if (!/data-auth-field="email"[\s\S]{0,700}disabled=\{busy \|\| sending\}/.test(source)) {
  throw new Error('email input must be disabled while code delivery or form submission is busy')
}

console.log('OK: authentication page Demo fidelity & accessibility contract passed')
