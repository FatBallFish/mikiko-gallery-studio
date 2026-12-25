import { readFileSync } from 'node:fs'

// Design-system CSS contract for Mikiko Unified Architecture:
// User Portal: Obsidian Prism (Dark) & Alabaster Quartz (Light)
// Admin Portal: Titanium Command Ledger (Light & Graphite Dark)
// Enforces `@layer base` isolation so Tailwind v4 `@layer utilities` always win.

const root = new URL('../../../', import.meta.url)
const baseCss = readFileSync(new URL('web/shared/base.css', root), 'utf8')
const tokensCss = readFileSync(new URL('web/shared/redesign-theme.css', root), 'utf8')
const userCss = readFileSync(new URL('web/user/src/redesign.css', root), 'utf8')
const userBridge = readFileSync(new URL('web/user/src/redesign-bridge.css', root), 'utf8')
const adminCss = readFileSync(new URL('web/admin/src/redesign.css', root), 'utf8')
const adminBridge = readFileSync(new URL('web/admin/src/redesign-bridge.css', root), 'utf8')
const userStyles = readFileSync(new URL('web/user/src/styles.css', root), 'utf8')

function block(source, marker) {
  const markerIndex = source.indexOf(marker)
  if (markerIndex === -1) throw new Error(`missing CSS block: ${marker}`)
  const opening = source.indexOf('{', markerIndex + marker.length)
  if (opening === -1) throw new Error(`missing opening brace: ${marker}`)

  let depth = 0
  for (let index = opening; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') depth -= 1
    if (depth === 0) return source.slice(opening + 1, index)
  }
  throw new Error(`missing closing brace: ${marker}`)
}

function declarations(source) {
  const result = new Map()
  for (const match of source.matchAll(/(?:^|[;\n])\s*(--[\w-]+|color-scheme)\s*:\s*([^;]+);/g)) {
    result.set(match[1], match[2].trim())
  }
  return result
}

function expectValue(values, name, expected, scope) {
  const actual = values.get(name)
  if (actual !== expected) throw new Error(`${scope} ${name}: expected ${expected}, received ${actual ?? 'missing'}`)
}

function expectContains(source, needle, scope) {
  if (!source.includes(needle)) throw new Error(`${scope} is missing ${needle}`)
}

// Guardrail: base resets MUST live inside `@layer base`
expectContains(baseCss, '@layer base', 'shared base.css')
expectContains(tokensCss, '@layer base', 'shared redesign-theme.css')

const sharedRoot = declarations(block(tokensCss, ':root'))
for (const [name, expected] of Object.entries({
  '--r-xs': '6px',
  '--r-sm': '10px',
  '--r-md': '14px',
  '--r-lg': '20px',
  '--r-xl': '28px',
  '--t-fast': '140ms',
  '--t-base': '220ms',
  '--t-slow': '420ms',
})) expectValue(sharedRoot, name, expected, 'shared design tokens')

const userDark = declarations(block(tokensCss, '[data-site="user"]'))
for (const [name, expected] of Object.entries({
  '--bg': '#06070b',
  '--ink': '#f4f5f8',
  '--accent': '#f59e0b',
  '--u-bg': '#06070b',
  '--u-text': '#f4f5f8',
  '--rail-w': '92px',
  '--top-h': '72px',
  '--content-max': '1640px',
})) expectValue(userDark, name, expected, 'user Obsidian Prism dark theme')

const userLight = declarations(block(tokensCss, '[data-site="user"][data-theme="light"]'))
for (const [name, expected] of Object.entries({
  '--bg': '#f4f6fb',
  '--ink': '#0f172a',
  '--accent': '#d97706',
  '--u-bg': '#f4f6fb',
  '--u-text': '#0f172a',
})) expectValue(userLight, name, expected, 'user Alabaster Quartz light theme')

const adminRoot = declarations(block(tokensCss, '[data-site="admin"]'))
for (const [name, expected] of Object.entries({
  '--a-bg': '#f3f5f9',
  '--a-surface': '#ffffff',
  '--a-ink': '#0f172a',
  '--a-accent': '#2563eb',
  '--a-side-w': '248px',
  '--a-top-h': '64px',
})) expectValue(adminRoot, name, expected, 'admin Titanium Ledger light tokens')

const adminDark = declarations(block(tokensCss, '[data-site="admin"][data-theme="dark"]'))
for (const name of ['--a-bg', '--a-surface', '--a-ink', '--a-accent', '--a-line']) {
  if (!adminDark.has(name)) throw new Error(`admin dark theme is missing ${name}`)
}

for (const needle of [
  '.u-rail',
  'width: var(--rail-w)',
  '.u-topbar',
  'height: var(--top-h)',
  '.u-detail',
  '.u-drawer',
  '.u-segment',
  '.u-card',
  '.u-empty',
]) expectContains(userCss, needle, 'user component CSS')

for (const needle of [
  '.a-side',
  'width: var(--a-side-w)',
  '.a-top',
  'height: var(--a-top-h)',
  '.a-filters',
  '.a-table',
  '.a-pager',
  '.a-drawer',
  '.a-form__section',
  '.a-multiselect',
]) expectContains(adminCss, needle, 'admin component CSS')

for (const [name, expected] of Object.entries({
  '--fg': 'var(--ink)',
  '--muted': 'var(--ink-2)',
  '--dim': 'var(--ink-3)',
  '--border': 'var(--line)',
  '--surface-solid': 'var(--bg-elev)',
})) expectValue(declarations(block(userBridge, "html[data-site='user']")), name, expected, 'user alias bridge')

for (const [name, expected] of Object.entries({
  '--bg': 'var(--a-bg)',
  '--surface': 'var(--a-surface)',
  '--fg': 'var(--a-ink)',
  '--border': 'var(--a-line)',
  '--accent': 'var(--a-accent)',
})) expectValue(declarations(block(adminBridge, "html[data-site='admin']")), name, expected, 'admin alias bridge')

for (const needle of ['Space Grotesk', 'Plus Jakarta Sans', 'JetBrains Mono', 'Noto Sans SC']) {
  expectContains(tokensCss + userCss + userBridge + userStyles, needle, 'user font stack')
}

for (const width of ['1180px', '980px', '760px', '480px']) {
  expectContains(userCss, `max-width: ${width}`, 'user responsive CSS')
}

if (!/\.u-detail__stage\s*>\s*img,[\s\S]*?position:\s*absolute;[\s\S]*?object-fit:\s*contain;/.test(userCss)) {
  throw new Error('media detail stage must absolute-fit media with object-fit: contain')
}

if (!/\.a-table-wrap\s*\{[^}]*overflow-x:\s*auto;/.test(adminCss)) {
  throw new Error('admin tables must own their horizontal scroll container')
}

console.log('OK: unified design-system CSS contract passed')
