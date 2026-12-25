import { Component, useEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react'
import { ApiReferenceReact } from '@scalar/api-reference-react'
import '@scalar/api-reference-react/style.css'
import { openapiReference } from './openapiManifest'

class ReferenceBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('OpenAPI reference failed', error, info) }
  render() {
    if (this.state.failed) {
      return this.props.fallback ?? (
        <div className="reference-error" role="alert">
          <h2>接口参考未能加载</h2>
          <p>{openapiReference.fallbackMessage}</p>
          <button type="button" onClick={() => window.location.reload()}>重新加载</button>
        </div>
      )
    }
    return this.props.children
  }
}

type EndpointSummary = {
  method: string
  path: string
  summary: string
}

function resolveOpenApiCandidates(): string[] {
  const candidates: string[] = []
  const baseUrl = import.meta.env.BASE_URL || './'
  const relativeClean = openapiReference.url.replace(/^\.\//, '')

  if (typeof window !== 'undefined') {
    const pathname = window.location.pathname
    const normalizedDir = pathname.endsWith('/')
      ? pathname
      : pathname.endsWith('/docs')
        ? `${pathname}/`
        : pathname.slice(0, pathname.lastIndexOf('/') + 1)
    candidates.push(new URL(relativeClean, `${window.location.origin}${normalizedDir}`).href)
    if (!baseUrl.startsWith('.')) {
      const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
      candidates.push(new URL(relativeClean, `${window.location.origin}${normalizedBase}`).href)
    }
    candidates.push(new URL(openapiReference.url, window.location.href).href)
  }
  return Array.from(new Set(candidates))
}

function extractEndpointsFromYaml(yamlText: string): EndpointSummary[] {
  const lines = yamlText.split(/\r?\n/)
  const results: EndpointSummary[] = []
  let inPaths = false
  let currentPath = ''
  let currentMethod = ''

  for (const line of lines) {
    if (/^paths:\s*$/.test(line)) {
      inPaths = true
      continue
    }
    if (inPaths && /^[a-zA-Z0-9_-]+:\s*$/.test(line)) {
      break
    }
    if (!inPaths) continue

    const pathMatch = /^  (\/[^\s:]+):\s*$/.exec(line)
    if (pathMatch) {
      currentPath = pathMatch[1] ?? ''
      currentMethod = ''
      continue
    }
    const methodMatch = /^    (get|post|put|patch|delete|options|head):\s*$/i.exec(line)
    if (methodMatch && currentPath) {
      currentMethod = (methodMatch[1] ?? 'GET').toUpperCase()
      results.push({ method: currentMethod, path: currentPath, summary: '' })
      continue
    }
    const summaryMatch = /^      summary:\s*(.+)$/.exec(line)
    if (summaryMatch && currentMethod && results.length > 0) {
      const last = results[results.length - 1]
      if (last && !last.summary) {
        last.summary = (summaryMatch[1] ?? '').trim().replace(/^['"]|['"]$/g, '')
      }
    }
  }
  return results
}

export default function ReferencePage({ themeMode = 'dark' }: { themeMode?: 'dark' | 'light' }) {
  const [specState, setSpecState] = useState<{
    status: 'loading' | 'ready' | 'error'
    yamlText: string
    resolvedUrl: string
  }>({ status: 'loading', yamlText: '', resolvedUrl: '' })

  useEffect(() => {
    let cancelled = false
    const candidates = resolveOpenApiCandidates()

    async function loadSpec() {
      for (const candidate of candidates) {
        try {
          const response = await fetch(candidate, { credentials: 'same-origin' })
          if (!response.ok) continue
          const text = await response.text()
          const trimmed = text.trimStart()
          // Guard against SPA HTML fallback masking missing trailing-slash paths
          if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
            continue
          }
          if (!trimmed.includes('openapi:')) continue
          if (!cancelled) {
            setSpecState({ status: 'ready', yamlText: text, resolvedUrl: candidate })
          }
          return
        } catch {
          // Try next candidate URL
        }
      }
      if (!cancelled) {
        setSpecState({ status: 'error', yamlText: '', resolvedUrl: candidates[0] ?? '' })
      }
    }

    void loadSpec()
    return () => {
      cancelled = true
    }
  }, [])

  const endpoints = useMemo(
    () => (specState.yamlText ? extractEndpointsFromYaml(specState.yamlText) : []),
    [specState.yamlText],
  )
  const specVersion = useMemo(() => {
    const match = /^openapi:\s*['"]?([0-9]+\.[0-9]+(?:\.[0-9]+)?)['"]?/m.exec(specState.yamlText)
    return match?.[1] ?? '3.1.0'
  }, [specState.yamlText])

  if (specState.status === 'loading') {
    return (
      <div className="reference-loading" role="status">
        <div className="reference-loading-card">
          <span className="reference-pulse-dot" aria-hidden="true" />
          <div>
            <strong>正在载入 OpenAPI 契约规范…</strong>
            <p>正在解析图像任务、视频任务、OpenAI 兼容端点与 MCP 协议定义</p>
          </div>
        </div>
      </div>
    )
  }

  if (specState.status === 'error') {
    return (
      <div className="reference-error" role="alert">
        <h2>接口参考未能加载</h2>
        <p>{openapiReference.fallbackMessage}</p>
        <button type="button" onClick={() => window.location.reload()}>重新加载</button>
      </div>
    )
  }

  const fallbackTable = (
    <div className="reference-fallback-shell">
      <div className="reference-banner">
        <div>
          <span className="reference-eyebrow">OPENAPI {specVersion} SPECIFICATION</span>
          <h1>Mikiko Studio 开发者接口清单</h1>
          <p>共解析 {endpoints.length} 个标准公开端点，支持原生异步任务、OpenAI 兼容协议与 MCP OAuth 接入。</p>
        </div>
        {specState.resolvedUrl ? (
          <a className="docs-console-link" href={specState.resolvedUrl} target="_blank" rel="noreferrer">
            下载 openapi.yaml
          </a>
        ) : null}
      </div>
      <div className="reference-endpoint-list">
        {endpoints.map((ep) => (
          <div key={`${ep.method}-${ep.path}`} className="reference-endpoint-row">
            <span className={`reference-method reference-method--${ep.method.toLowerCase()}`}>{ep.method}</span>
            <code>{ep.path}</code>
            <span>{ep.summary || '标准平台接口'}</span>
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div className="reference-container">
      <div className="reference-strip">
        <div className="reference-strip__meta">
          <a className="reference-back-link" href="#/guide/quickstart">
            ← 返回开发指南
          </a>
          <span className="reference-badge">OpenAPI {specVersion}</span>
          <span>已就绪 · {endpoints.length} 个公开端点</span>
        </div>
        {specState.resolvedUrl ? (
          <a className="reference-raw-link" href={specState.resolvedUrl} target="_blank" rel="noreferrer">
            查看原始 YAML 契约
          </a>
        ) : null}
      </div>
      <ReferenceBoundary fallback={fallbackTable}>
        <div className={`scalar-host ${themeMode === 'dark' ? 'dark-mode' : 'light-mode'}`}>
          <ApiReferenceReact
            configuration={{
              content: specState.yamlText,
              darkMode: themeMode === 'dark',
              hideDarkModeToggle: true,
              layout: 'modern',
              hideClientButton: true,
              hideModels: false,
              defaultHttpClient: { targetKey: 'shell', clientKey: 'curl' },
            }}
          />
        </div>
      </ReferenceBoundary>
    </div>
  )
}
