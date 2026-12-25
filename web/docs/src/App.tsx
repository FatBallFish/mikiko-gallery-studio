import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { ArrowUpRight, BookOpen, Braces, Menu, Moon, Search, Sun, X } from 'lucide-react'
import { guides } from './content/guides'
import { DetailedGuide } from './content/DetailedGuide'
import { DocsSearch } from './components/DocsSearch'
import type { GuideId } from './types'

const ReferencePage = lazy(() => import('./ReferencePage'))
const USER_THEME_STORAGE_KEY = 'pic-gallery-user-theme'

type Route = { kind: 'guide'; id: GuideId } | { kind: 'reference' }
type DocsThemeMode = 'dark' | 'light'

function readInitialTheme(): DocsThemeMode {
  if (typeof window === 'undefined') return 'dark'
  try {
    const raw = window.localStorage.getItem(USER_THEME_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { mode?: string }
      if (parsed.mode === 'light' || parsed.mode === 'dark') return parsed.mode
    }
  } catch {
    // Ignore malformed preference and fall back to dark studio theme.
  }
  return 'dark'
}

function currentRoute(): Route {
  const value = window.location.hash.replace(/^#\/?/, '').split('#')[0]
  if (value === 'reference') return { kind: 'reference' }
  const id = value.replace(/^guide\//, '') as GuideId
  return { kind: 'guide', id: guides.some((guide) => guide.id === id) ? id : 'quickstart' }
}

function resolveConsoleHref(): string {
  if (typeof window === 'undefined') return '../'
  const { protocol, hostname, port } = window.location
  if (port === '5183') return `${protocol}//${hostname}:5181/#/home`
  if (port === '5175') return `${protocol}//${hostname}:5173/#/home`
  return '../'
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => currentRoute())
  const [themeMode, setThemeMode] = useState<DocsThemeMode>(() => readInitialTheme())
  const [searchOpen, setSearchOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [toc, setToc] = useState<Array<{ id: string; label: string; depth: number }>>([])
  const guide = route.kind === 'guide' ? guides.find((item) => item.id === route.id) ?? guides[0] : null
  const groups = useMemo(() => Array.from(new Set(guides.map((item) => item.group))), [])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = themeMode
    document.documentElement.style.colorScheme = themeMode
    try {
      const existingRaw = window.localStorage.getItem(USER_THEME_STORAGE_KEY)
      const existing = existingRaw ? (JSON.parse(existingRaw) as Record<string, unknown>) : {}
      window.localStorage.setItem(USER_THEME_STORAGE_KEY, JSON.stringify({ ...existing, mode: themeMode }))
    } catch {
      // Ignore storage quota errors.
    }
  }, [themeMode])

  useEffect(() => {
    const update = () => {
      setRoute(currentRoute())
      setMobileOpen(false)
    }
    window.addEventListener('hashchange', update)
    if (!window.location.hash) window.location.hash = '/guide/quickstart'
    return () => window.removeEventListener('hashchange', update)
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const isEditing = target?.matches('input, textarea, select, [contenteditable="true"]')
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !isEditing) {
        event.preventDefault()
        setSearchOpen(true)
      }
      if (event.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useLayoutEffect(() => {
    if (!guide) {
      setToc([])
      return
    }
    setToc(
      Array.from(document.querySelectorAll<HTMLElement>('.guide-article h2[id], .guide-article h3[id]')).map((heading) => ({
        id: heading.id,
        label: heading.textContent || heading.id,
        depth: Number(heading.tagName.slice(1)),
      })),
    )
  }, [guide])

  useLayoutEffect(() => {
    if (!guide) return
    const anchor = window.location.hash.split('#')[2]
    if (anchor) {
      try {
        document.getElementById(decodeURIComponent(anchor))?.scrollIntoView({ behavior: 'instant', block: 'start' })
      } catch {
        /* Invalid URL fragment has no target. */
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [guide, route])

  const isDark = themeMode === 'dark'
  const consoleHref = resolveConsoleHref()
  const isReference = route.kind === 'reference'

  return (
    <div className="docs-app" data-theme={themeMode}>
      <header className="docs-topbar">
        <a className="docs-brand" href="#/guide/quickstart" aria-label="Mikiko Studio API 文档首页">
          <span>M</span>
          <strong>Mikiko Studio</strong>
          <small>Developers &amp; OpenAPI</small>
        </a>
        <div className="docs-top-actions">
          <button className="docs-search-trigger" type="button" aria-label="搜索文档" onClick={() => setSearchOpen(true)}>
            <Search size={15} />
            <span>搜索指南、参数或端点…</span>
            <kbd>/</kbd>
          </button>
          <span className="docs-version">v0.2</span>
          <button
            type="button"
            className="docs-theme-toggle"
            aria-label={isDark ? '切换到皓白亮色主题' : '切换到黑曜暗色主题'}
            title={isDark ? '切换到皓白亮色主题' : '切换到黑曜暗色主题'}
            onClick={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <a className="docs-console-link" href={consoleHref}>
            返回工作台
            <ArrowUpRight size={13} />
          </a>
          <button
            className="docs-mobile-toggle"
            type="button"
            aria-label={mobileOpen ? '关闭导航' : '打开导航'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((value) => !value)}
          >
            {mobileOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </header>

      <div className={isReference ? 'docs-layout docs-layout--reference' : 'docs-layout'}>
        <aside className={`docs-sidebar ${mobileOpen ? 'open' : ''}${isReference ? ' docs-sidebar--reference' : ''}`}>
          <nav aria-label="开发者文档">
            {groups.map((group) => (
              <div className="nav-group" key={group}>
                <strong>{group}</strong>
                {guides
                  .filter((item) => item.group === group)
                  .map((item) => (
                    <a key={item.id} href={`#/guide/${item.id}`} aria-current={guide?.id === item.id ? 'page' : undefined}>
                      {item.title}
                    </a>
                  ))}
              </div>
            ))}
            <div className="nav-group">
              <strong>接口契约</strong>
              <a href="#/reference" aria-current={route.kind === 'reference' ? 'page' : undefined}>
                <Braces size={15} />
                OpenAPI 完整接口参考
              </a>
            </div>
          </nav>
        </aside>
        {mobileOpen ? <button className="docs-nav-backdrop" type="button" aria-label="关闭导航" onClick={() => setMobileOpen(false)} /> : null}

        <main className={route.kind === 'reference' ? 'docs-main reference-main' : 'docs-main'} inert={mobileOpen ? true : undefined}>
          {route.kind === 'reference' ? (
            <Suspense fallback={<div className="reference-loading" role="status">正在加载接口参考...</div>}>
              <ReferencePage themeMode={themeMode} />
            </Suspense>
          ) : guide ? (
            <article className="guide-article">
              <div className="guide-heading">
                <span>
                  <BookOpen size={14} />
                  {guide.group}
                </span>
                <h1>{guide.title}</h1>
                <p>{guide.summary}</p>
              </div>
              <div className="guide-content">
                <DetailedGuide source={guide.content} id={guide.id} />
              </div>
              <GuidePager id={guide.id} />
            </article>
          ) : null}
        </main>

        {guide && toc.length ? (
          <aside className="docs-toc" aria-label="本页目录" inert={mobileOpen ? true : undefined}>
            <strong>本页目录</strong>
            {toc.map((item) => (
              <a
                key={item.id}
                className={item.depth === 3 ? 'toc-subheading' : undefined}
                href={`#/guide/${guide.id}#${encodeURIComponent(item.id)}`}
              >
                {item.label}
              </a>
            ))}
          </aside>
        ) : null}
      </div>
      {searchOpen ? <DocsSearch onClose={() => setSearchOpen(false)} /> : null}
    </div>
  )
}

function GuidePager({ id }: { id: GuideId }) {
  const index = guides.findIndex((guide) => guide.id === id)
  const previous = guides[index - 1]
  const next = guides[index + 1]
  return (
    <nav className="guide-pager" aria-label="指南分页">
      {previous ? (
        <a href={`#/guide/${previous.id}`}>
          <small>上一篇</small>
          <strong>{previous.title}</strong>
        </a>
      ) : (
        <span />
      )}
      {next ? (
        <a href={`#/guide/${next.id}`}>
          <small>下一篇</small>
          <strong>{next.title}</strong>
        </a>
      ) : (
        <a href="#/reference">
          <small>继续探索</small>
          <strong>OpenAPI 完整接口参考</strong>
        </a>
      )}
    </nav>
  )
}
