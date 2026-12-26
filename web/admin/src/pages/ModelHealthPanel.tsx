import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AdminModelHealthReport,
  ModelHealthBucketCell,
  ModelHealthDimension,
  ModelHealthMediaType,
  ModelHealthSeries,
  ModelHealthStatus,
  ModelHealthWindow,
} from '../../../shared/api-types'
import { adminApi } from '../../../shared/admin-api'
import { cn } from '../../../shared/classnames'
import { Badge, Button, EmptyBlock, InlineFeedback, RefreshIconButton, SegmentedControl } from '../components'
import { AdminSwitch } from '../ui/adminPrimitives'

const WINDOW_OPTIONS: Array<{ value: ModelHealthWindow; label: string; spanMinutes: number }> = [
  { value: '5m', label: '5分', spanMinutes: 5 },
  { value: '15m', label: '15分', spanMinutes: 15 },
  { value: '30m', label: '30分', spanMinutes: 30 },
  { value: '60m', label: '60分', spanMinutes: 60 },
  { value: '6h', label: '6小时', spanMinutes: 360 },
  { value: '24h', label: '近1天', spanMinutes: 1440 },
  { value: '48h', label: '近2天', spanMinutes: 2880 },
  { value: '7d', label: '近7天', spanMinutes: 10080 },
  { value: 'custom', label: '自定义', spanMinutes: 0 },
]

const BUCKET_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: '1 分钟' },
  { value: 5, label: '5 分钟' },
  { value: 10, label: '10 分钟' },
  { value: 30, label: '30 分钟' },
  { value: 60, label: '1 小时' },
]

const DIMENSION_OPTIONS: Array<{ value: ModelHealthDimension; label: string }> = [
  { value: 'account_model', label: '真实账号模型' },
  { value: 'route', label: '路由模型' },
]

const MEDIA_OPTIONS: Array<{ value: ModelHealthMediaType; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
  { value: 'text', label: '文本' },
]

const MAX_BUCKETS = 2880

function defaultDatetimeLocal(offsetMs: number) {
  const date = new Date(Date.now() + offsetMs)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function statusColor(status: ModelHealthStatus): string {
  switch (status) {
    case 'healthy':
      return '#10b981'
    case 'degraded':
      return '#f59e0b'
    case 'critical':
      return '#ef4444'
    default:
      return 'rgba(148, 163, 184, 0.24)'
  }
}

function statusMeta(status: ModelHealthStatus): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  switch (status) {
    case 'healthy':
      return { label: '全部成功', tone: 'success' }
    case 'degraded':
      return { label: '错误 ≤20%', tone: 'warning' }
    case 'critical':
      return { label: '错误 >20%', tone: 'danger' }
    default:
      return { label: '无数据', tone: 'neutral' }
  }
}

function mediaBadgeLabel(mediaType: string) {
  if (mediaType === 'image') return '图'
  if (mediaType === 'video') return '视'
  if (mediaType === 'text') return '文'
  return mediaType
}

function formatSlotRange(startIso: string | undefined, bucketMinutes: number) {
  if (!startIso) return '—'
  const start = new Date(startIso)
  if (Number.isNaN(start.getTime())) return startIso
  const end = new Date(start.getTime() + bucketMinutes * 60_000)
  const fmt = (d: Date) =>
    `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const endTime = `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`
  return `${fmt(start)} ~ ${endTime}`
}

function formatShortTick(iso: string | undefined) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function ModelHealthPanel({ externalWindow }: { externalWindow?: ModelHealthWindow }) {
  const [windowVal, setWindowVal] = useState<ModelHealthWindow>(externalWindow ?? '24h')
  const [bucketMinutes, setBucketMinutes] = useState<number>(30)
  const [dimension, setDimension] = useState<ModelHealthDimension>('account_model')
  const [mediaType, setMediaType] = useState<ModelHealthMediaType>('all')
  const [onlyActive, setOnlyActive] = useState(false)
  const [customFrom, setCustomFrom] = useState(() => defaultDatetimeLocal(-24 * 3600 * 1000))
  const [customTo, setCustomTo] = useState(() => defaultDatetimeLocal(0))
  const [report, setReport] = useState<AdminModelHealthReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seqRef = useRef(0)

  const currentSpanMinutes = useMemo(() => {
    if (windowVal !== 'custom') {
      return WINDOW_OPTIONS.find((opt) => opt.value === windowVal)?.spanMinutes ?? 60
    }
    const f = new Date(customFrom).getTime()
    const t = new Date(customTo).getTime()
    if (!Number.isFinite(f) || !Number.isFinite(t) || t <= f) return 1440
    return Math.ceil((t - f) / 60_000)
  }, [customFrom, customTo, windowVal])

  const validBucketForSpan = useCallback((spanMin: number, preferred: number) => {
    if (Math.ceil(spanMin / preferred) <= MAX_BUCKETS) return preferred
    const fallback = BUCKET_OPTIONS.find((opt) => Math.ceil(spanMin / opt.value) <= MAX_BUCKETS)
    return fallback?.value ?? 60
  }, [])

  const load = useCallback(
    async (opts?: {
      win?: ModelHealthWindow
      bucket?: number
      dim?: ModelHealthDimension
      media?: ModelHealthMediaType
      from?: string
      to?: string
    }) => {
      const seq = ++seqRef.current
      const w = opts?.win ?? windowVal
      const b = opts?.bucket ?? bucketMinutes
      const d = opts?.dim ?? dimension
      const m = opts?.media ?? mediaType
      const cf = opts?.from ?? customFrom
      const ct = opts?.to ?? customTo

      if (w === 'custom') {
        const f = new Date(cf)
        const t = new Date(ct)
        if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime()) || f >= t) {
          setError('自定义时间的开始时间必须早于结束时间。')
          return
        }
      }

      if (report) setRefreshing(true)
      else setLoading(true)
      setError(null)
      try {
        const next = await adminApi.getModelHealth({
          window: w,
          bucket_minutes: b,
          dimension: d,
          media_type: m,
          ...(w === 'custom'
            ? { from: new Date(cf).toISOString(), to: new Date(ct).toISOString() }
            : {}),
        })
        if (seq !== seqRef.current) return
        setReport(next)
      } catch (caught) {
        if (seq !== seqRef.current) return
        setError(caught instanceof Error ? caught.message : '模型健康度载入失败')
      } finally {
        if (seq !== seqRef.current) return
        setLoading(false)
        setRefreshing(false)
      }
    },
    [bucketMinutes, customFrom, customTo, dimension, mediaType, report, windowVal],
  )

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleWindowSelect = (nextWin: ModelHealthWindow) => {
    setWindowVal(nextWin)
    if (nextWin === 'custom') return
    const span = WINDOW_OPTIONS.find((o) => o.value === nextWin)?.spanMinutes ?? 60
    let suggested = bucketMinutes
    if (nextWin === '5m' || nextWin === '15m' || nextWin === '30m' || nextWin === '60m') {
      suggested = Math.min(bucketMinutes, 5)
      if (nextWin === '5m' || nextWin === '15m') suggested = 1
    } else if (nextWin === '6h') {
      suggested = validBucketForSpan(span, bucketMinutes > 30 ? 10 : bucketMinutes)
    } else if (nextWin === '7d') {
      suggested = validBucketForSpan(span, Math.max(bucketMinutes, 60))
    } else {
      suggested = validBucketForSpan(span, bucketMinutes)
    }
    setBucketMinutes(suggested)
    void load({ win: nextWin, bucket: suggested })
  }

  const handleBucketSelect = (nextBucket: number) => {
    setBucketMinutes(nextBucket)
    void load({ bucket: nextBucket })
  }

  const handleDimensionSelect = (nextDim: ModelHealthDimension) => {
    setDimension(nextDim)
    void load({ dim: nextDim })
  }

  const handleMediaSelect = (nextMedia: ModelHealthMediaType) => {
    setMediaType(nextMedia)
    void load({ media: nextMedia })
  }

  const visibleModels = useMemo(() => {
    const list = report?.models ?? []
    if (!onlyActive) return list
    return list.filter((m) => m.total_requests > 0)
  }, [onlyActive, report?.models])

  const summary = report?.summary

  return (
    <section className="a-panel a-panel--pad" aria-label="模型健康度检查" data-admin-model-health>
      <div className="a-section-title" style={{ margin: 0, alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2>模型健康度检查</h2>
          <p>
            基于数据库持久化历史调用聚合（支持跨天 / 自定义区间回溯），单格按错误率实时着色
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <SegmentedControl value={dimension} options={DIMENSION_OPTIONS} onChange={handleDimensionSelect} />
          <SegmentedControl value={mediaType} options={MEDIA_OPTIONS} onChange={handleMediaSelect} />
          <RefreshIconButton label="刷新模型健康度" refreshing={refreshing} onClick={() => void load()} />
        </div>
      </div>

      {/* Range & Granularity Controls */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginTop: 14,
          padding: '10px 12px',
          borderRadius: 10,
          border: '1px solid var(--a-line)',
          background: 'var(--a-surface-2)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span className="a-hint" style={{ fontWeight: 600 }}>监测范围</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {WINDOW_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                data-model-health-window={opt.value}
                onClick={() => handleWindowSelect(opt.value)}
                className={cn(
                  'a-btn a-btn--sm',
                  windowVal === opt.value ? 'a-btn--primary' : 'a-btn--quiet',
                )}
                style={{ minHeight: 28, padding: '0 9px', fontSize: 11.5 }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="a-hint" style={{ fontWeight: 600 }}>时间粒度</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {BUCKET_OPTIONS.map((opt) => {
                const disabled = Math.ceil(currentSpanMinutes / opt.value) > MAX_BUCKETS
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-model-health-bucket={opt.value}
                    disabled={disabled}
                    title={disabled ? '当前时间范围下该粒度格子数过多，请选择更大粒度' : `每格 ${opt.label}`}
                    onClick={() => handleBucketSelect(opt.value)}
                    className={cn(
                      'a-btn a-btn--sm',
                      bucketMinutes === opt.value ? 'a-btn--primary' : 'a-btn--quiet',
                    )}
                    style={{ minHeight: 28, padding: '0 8px', fontSize: 11.5, opacity: disabled ? 0.4 : 1 }}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="inline-flex items-center rounded-lg border border-[var(--a-line)] bg-[var(--a-surface)] px-2.5 py-1">
            <AdminSwitch
              checked={onlyActive}
              onCheckedChange={setOnlyActive}
              label={<span style={{ fontSize: 11.5 }}>仅看有请求</span>}
            />
          </div>
        </div>
      </div>

      {/* Custom Date Range Picker Row */}
      {windowVal === 'custom' ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            marginTop: 10,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px dashed var(--a-line-2)',
            background: 'var(--a-surface)',
          }}
        >
          <span className="a-hint" style={{ fontWeight: 600 }}>自定义区间</span>
          <input
            type="datetime-local"
            className="a-input"
            aria-label="模型健康度开始时间"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            style={{ width: 205, minHeight: 32, fontSize: 12 }}
          />
          <span className="a-hint">至</span>
          <input
            type="datetime-local"
            className="a-input"
            aria-label="模型健康度结束时间"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            style={{ width: 205, minHeight: 32, fontSize: 12 }}
          />
          <Button
            variant="primary"
            size="sm"
            type="button"
            onClick={() => {
              const spanMin = Math.max(1, Math.ceil((new Date(customTo).getTime() - new Date(customFrom).getTime()) / 60_000))
              const safeBucket = validBucketForSpan(spanMin, bucketMinutes)
              if (safeBucket !== bucketMinutes) setBucketMinutes(safeBucket)
              void load({ win: 'custom', bucket: safeBucket, from: customFrom, to: customTo })
            }}
          >
            加载区间数据
          </Button>
          <span className="a-hint">最长支持 31 天持久化历史</span>
        </div>
      ) : null}

      {error ? <div style={{ marginTop: 10 }}><InlineFeedback tone="danger" message={error} /></div> : null}

      {/* Legend & Summary Strip */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginTop: 12,
          paddingBottom: 10,
          borderBottom: '1px solid var(--a-line)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, fontSize: 12 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <i style={{ width: 10, height: 10, borderRadius: 3, background: '#10b981', display: 'inline-block' }} />
            全部成功 (0%)
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <i style={{ width: 10, height: 10, borderRadius: 3, background: '#f59e0b', display: 'inline-block' }} />
            错误率 ≤20%
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <i style={{ width: 10, height: 10, borderRadius: 3, background: '#ef4444', display: 'inline-block' }} />
            错误率 &gt;20%
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <i style={{ width: 10, height: 10, borderRadius: 3, background: 'rgba(148,163,184,0.3)', display: 'inline-block' }} />
            无请求数据
          </span>
        </div>

        {summary ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <Badge tone="neutral">模型 {summary.total_models}</Badge>
            <Badge tone="success">绿 {summary.healthy_models}</Badge>
            <Badge tone="warning">黄 {summary.degraded_models}</Badge>
            <Badge tone="danger">红 {summary.critical_models}</Badge>
            <Badge tone="neutral">无数据 {summary.no_data_models}</Badge>
            <span className="a-mono a-hint">
              总请求 {summary.total_requests} · 失败 {summary.failed_requests} · 整体错误率 {summary.overall_error_rate.toFixed(1)}%
            </span>
          </div>
        ) : null}
      </div>

      {/* Model Health Rows */}
      <div style={{ display: 'grid', gap: 10, marginTop: 12 }} data-model-health-matrix>
        {loading && !report ? (
          <div className="a-hint" style={{ padding: '20px 0', textAlign: 'center' }}>正在聚合模型健康度时间序列…</div>
        ) : !visibleModels.length ? (
          <EmptyBlock
            variant="inline"
            title={onlyActive ? '当前区间暂无产生请求的模型' : '暂无已启用模型'}
            detail={onlyActive ? '关闭「仅看有请求」开关或扩大监测时间范围（如近 1 天 / 近 2 天）查看历史健康度。' : '请先在模型配置中启用至少一个图片、视频或文本模型。'}
          />
        ) : (
          visibleModels.map((series) => (
            <ModelHealthRow
              key={series.key}
              series={series}
              bucketCount={report!.bucket_count}
              bucketMinutes={report!.bucket_minutes}
              bucketStarts={report!.bucket_starts}
              dimension={report!.dimension}
            />
          ))
        )}
      </div>
    </section>
  )
}

function ModelHealthRow({
  series,
  bucketCount,
  bucketMinutes,
  bucketStarts,
  dimension,
}: {
  series: ModelHealthSeries
  bucketCount: number
  bucketMinutes: number
  bucketStarts: string[]
  dimension: ModelHealthDimension
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const cellMap = useMemo(() => {
    const map = new Map<number, ModelHealthBucketCell>()
    for (const c of series.buckets ?? []) map.set(c.index, c)
    return map
  }, [series.buckets])

  const meta = statusMeta(series.status)
  const hoveredCell = hoveredIdx != null ? cellMap.get(hoveredIdx) : undefined
  const hoveredTime = hoveredIdx != null ? formatSlotRange(bucketStarts[hoveredIdx], bucketMinutes) : ''

  return (
    <article
      data-model-health-row={series.key}
      style={{
        display: 'grid',
        gap: 8,
        padding: '11px 14px',
        borderRadius: 10,
        border: '1px solid var(--a-line)',
        background: 'var(--a-surface)',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 700,
              background:
                series.media_type === 'video'
                  ? 'rgba(6, 182, 212, 0.14)'
                  : series.media_type === 'text'
                    ? 'rgba(139, 92, 246, 0.14)'
                    : 'rgba(245, 158, 11, 0.14)',
              color:
                series.media_type === 'video'
                  ? '#0891b2'
                  : series.media_type === 'text'
                    ? '#7c3aed'
                    : '#d97706',
            }}
          >
            {mediaBadgeLabel(series.media_type)}
          </span>
          <strong style={{ fontSize: 13 }}>{series.display_name || series.model_code}</strong>
          <span className="a-tag" style={{ fontFamily: 'var(--font-admin-mono)', fontSize: 11 }}>{series.model_code}</span>
          {dimension === 'account_model' && series.account_name ? (
            <span className="a-hint" style={{ fontSize: 11.5 }}>
              账号：<b>{series.account_name}</b>
              {series.account_id ? ` #${series.account_id}` : ''}
              {series.adapter_type ? ` (${series.adapter_type})` : ''}
            </span>
          ) : null}
          {!series.enabled ? <Badge tone="neutral">已停用/历史</Badge> : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="a-mono" style={{ fontSize: 11.5, color: 'var(--a-ink-2)' }}>
            {series.total_requests > 0
              ? `${series.success_requests}/${series.total_requests} 成功 · 错误率 ${series.error_rate.toFixed(1)}%`
              : '0 次请求'}
          </span>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>
      </div>

      {/* High-Density Canvas Strip (>120 buckets) or Crisp Flex Pill Strip (<=120 buckets) */}
      {bucketCount > 120 ? (
        <HighDensityHealthCanvas
          bucketCount={bucketCount}
          cellMap={cellMap}
          hoveredIdx={hoveredIdx}
          onHover={setHoveredIdx}
        />
      ) : (
        <div
          data-model-health-strip
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.max(1, bucketCount)}, minmax(0, 1fr))`,
            gap: 2,
            height: 22,
            alignItems: 'stretch',
          }}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {Array.from({ length: bucketCount }, (_, idx) => {
            const cell = cellMap.get(idx)
            const st: ModelHealthStatus = cell?.status ?? 'no_data'
            const active = hoveredIdx === idx
            return (
              <div
                key={idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                style={{
                  borderRadius: 3,
                  background: statusColor(st),
                  transform: active ? 'scaleY(1.16)' : undefined,
                  outline: active ? '1.5px solid var(--a-ink)' : undefined,
                  transition: 'transform 100ms ease',
                  cursor: 'pointer',
                }}
              />
            )
          })}
        </div>
      )}

      {/* Footer: Hover Inspector OR Time Axis Ticks */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          minHeight: 18,
          fontSize: 11,
        }}
      >
        {hoveredIdx != null ? (
          <div className="a-mono" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, color: 'var(--a-ink)' }}>
            <span>时段 <b>{hoveredTime}</b></span>
            {hoveredCell && hoveredCell.total > 0 ? (
              <>
                <span>请求 <b>{hoveredCell.total}</b></span>
                <span style={{ color: '#10b981' }}>成功 <b>{hoveredCell.success}</b></span>
                <span style={{ color: hoveredCell.failed > 0 ? '#ef4444' : 'var(--a-ink-3)' }}>失败 <b>{hoveredCell.failed}</b></span>
                <span>错误率 <b>{hoveredCell.error_rate.toFixed(1)}%</b></span>
                {hoveredCell.top_error ? <span className="a-tag">{hoveredCell.top_error}</span> : null}
              </>
            ) : (
              <span className="a-hint">无请求数据</span>
            )}
          </div>
        ) : (
          <>
            <span className="a-mono a-hint">{formatShortTick(bucketStarts[0])}</span>
            <span className="a-mono a-hint">
              共 {bucketCount} 格 · 每格 {bucketMinutes} 分钟
              {series.last_error_code ? ` · 最近错误 ${series.last_error_code}` : ''}
            </span>
            <span className="a-mono a-hint">{formatShortTick(bucketStarts[bucketStarts.length - 1])}</span>
          </>
        )}
      </div>
    </article>
  )
}

function HighDensityHealthCanvas({
  bucketCount,
  cellMap,
  hoveredIdx,
  onHover,
}: {
  bucketCount: number
  cellMap: Map<number, ModelHealthBucketCell>
  hoveredIdx: number | null
  onHover: (idx: number | null) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const width = Math.max(300, Math.round(rect.width))
    const height = 22
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = width * dpr
    canvas.height = height * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, width, height)

    // Base neutral track for no_data slots
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)'
    ctx.fillRect(0, 2, width, height - 4)

    const slotW = width / Math.max(1, bucketCount)
    for (const [idx, cell] of cellMap.entries()) {
      const x = idx * slotW
      const w = Math.max(2, slotW - (slotW > 3 ? 1 : 0))
      ctx.fillStyle = statusColor(cell.status)
      ctx.fillRect(x, 1, w, height - 2)
    }

    if (hoveredIdx != null && hoveredIdx >= 0 && hoveredIdx < bucketCount) {
      const x = hoveredIdx * slotW
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
      ctx.fillRect(Math.max(0, x - 0.5), 0, Math.max(2, slotW), height)
    }
  }, [bucketCount, cellMap, hoveredIdx])

  return (
    <canvas
      ref={canvasRef}
      data-model-health-strip
      style={{ width: '100%', height: 22, borderRadius: 4, display: 'block', cursor: 'crosshair' }}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        const ratio = Math.min(0.9999, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)))
        onHover(Math.floor(ratio * bucketCount))
      }}
      onMouseLeave={() => onHover(null)}
    />
  )
}
