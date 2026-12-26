import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { AdminMetric, AdminUser, CallRecord, CallRecordAttempt, ModelAccount, ModelProvider, RouteModel } from '../../../shared/api-types'
import { cn } from '../../../shared/classnames'
import { adminApi } from '../../../shared/admin-api'
import { Copy } from 'lucide-react'
import { AdminTabs, Badge, Button, Drawer, EmptyBlock, ErrorBlock, InlineFeedback, LoadingBlock, MetricStrip, Modal, PageHeader, RefreshIconButton } from '../components'
import { FilterToolbar, ListPage, Pager } from '../ui/dataTable'
import { AdminSearchInput, AdminSelect } from '../ui/adminPrimitives'
import { useBootstrapped } from '../ui/reactbits'
import {
  callRecordCommonErrorCodes,
  callRecordDurationSeconds,
  callRecordFilterCopy,
  callRecordProviderOptions,
  callRecordRepair,
  callRecordRouteModelCode,
  callRecordRouteModelOptions,
  callRecordRows,
  callRecordSourceChannelOptions,
  callRecordStatusOptions,
} from './callRecordRows'
import './list-redesign.css'
import './call-records.css'

type CallRecordFilters = {
  status: string
  errorCode: string
  sourceChannel: string
  provider: string
  routeModel: string
  userQuery: string
  taskId: string
  createdFrom: string
  createdTo: string
}

type AppliedCallRecordFilters = {
  status: string
  errorCode: string
  sourceChannel: string
  provider: string
  routeModel: string
  userId: string
  taskId: string
  createdFrom: string
  createdTo: string
}

type FilterFeedback = {
  tone: 'neutral' | 'danger'
  message: string
}

type DetailTab = 'overview' | 'attempts' | 'billing' | 'raw'

const initialFilters: CallRecordFilters = {
  status: '',
  errorCode: '',
  sourceChannel: '',
  provider: '',
  routeModel: '',
  userQuery: '',
  taskId: '',
  createdFrom: '',
  createdTo: '',
}

const initialAppliedFilters: AppliedCallRecordFilters = {
  status: '',
  errorCode: '',
  sourceChannel: '',
  provider: '',
  routeModel: '',
  userId: '',
  taskId: '',
  createdFrom: '',
  createdTo: '',
}

function isoQueryTime(value: string): string | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined
}

function callRecordQuery(filters: AppliedCallRecordFilters, page: number, pageSize: number): Record<string, string | number | undefined> {
  return {
    page,
    page_size: pageSize,
    status: filters.status || undefined,
    error_code: filters.errorCode || undefined,
    source_channel: filters.sourceChannel || undefined,
    provider: filters.provider || undefined,
    user_id: filters.userId || undefined,
    task_id: filters.taskId || undefined,
    route_model_code: filters.routeModel || undefined,
    created_from: isoQueryTime(filters.createdFrom),
    created_to: isoQueryTime(filters.createdTo),
  }
}

export function CallRecordsPage({ accessToken }: { accessToken?: string | null }) {
  const [rows, setRows] = useState<CallRecord[]>([])
  const [filters, setFilters] = useState<CallRecordFilters>(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState<AppliedCallRecordFilters>(initialAppliedFilters)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filterFeedback, setFilterFeedback] = useState<FilterFeedback | null>(null)
  const [selected, setSelected] = useState<CallRecord | null>(null)
  const [detailTab, setDetailTab] = useState<DetailTab>('overview')
  const [peekUser, setPeekUser] = useState<AdminUser | null>(null)
  const [copyNotice, setCopyNotice] = useState('')
  const [directoryUsers, setDirectoryUsers] = useState<Map<string, AdminUser>>(new Map())
  const [directoryRoutes, setDirectoryRoutes] = useState<Map<string, RouteModel>>(new Map())
  const [directoryAccounts, setDirectoryAccounts] = useState<Map<string, ModelAccount>>(new Map())
  const [providerDirectory, setProviderDirectory] = useState<ModelProvider[]>([])
  const requestGenerationRef = useRef(0)
  const [reloadKey, setReloadKey] = useState(0)
  const displayRows = rows
  const viewRows = useMemo(() => callRecordRows(displayRows), [displayRows])
  const stats = useMemo(() => callRecordStats(displayRows), [displayRows])
  const distributions = useMemo(() => callRecordDistributions(rows, directoryRoutes, directoryAccounts), [directoryAccounts, directoryRoutes, rows])
  const userOptions = useMemo(() => Array.from(directoryUsers.values()), [directoryUsers])
  const routeFilterOptions = useMemo(() => callRecordRouteModelOptions(directoryRoutes.values(), rows), [directoryRoutes, rows])
  const providerFilterOptions = useMemo(() => callRecordProviderOptions(providerDirectory, rows), [providerDirectory, rows])
  const metrics = useMemo<AdminMetric[]>(() => [
    { label: '当前页调用', value: String(stats.tasks), trend: `筛选结果共 ${total} 条`, tone: 'neutral' },
    { label: '成功出图', value: String(stats.images), trend: '当前页成功结果', tone: 'good' },
    { label: '实际积分', value: String(stats.points), trend: '当前页累计扣费', tone: 'neutral' },
    { label: '平均耗时', value: String(stats.averageLatency), trend: '已完成调用', tone: 'neutral' },
  ], [stats, total])

  const load = async () => {
    const requestGeneration = ++requestGenerationRef.current
    const initialLoad = !rows.length
    if (initialLoad) setLoading(true)
    else setRefreshing(true)
    setError(null)
    try {
      const result = await adminApi.listCallRecords(callRecordQuery(appliedFilters, page, pageSize))
      if (requestGeneration !== requestGenerationRef.current) return
      setRows(result.items)
      setTotal(result.total)
    } catch (caught) {
      if (requestGeneration !== requestGenerationRef.current) return
      setError(caught instanceof Error ? caught.message : '调用记录载入失败')
    } finally {
      if (requestGeneration !== requestGenerationRef.current) return
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => { void load() }, [page, appliedFilters, pageSize, reloadKey])

  useEffect(() => {
    let active = true
    void Promise.all([
      adminApi.listUsersPage('', 1, 100).catch(() => null),
      adminApi.listRouteModels({ page: 1, page_size: 500 }).catch(() => null),
      adminApi.listModelProviders({ page: 1, page_size: 100 }).catch(() => null),
      adminApi.listModelAccounts({ page_size: 200 }).catch(() => null),
    ]).then(([userPage, routeRows, providerPage, accountRows]) => {
      if (!active) return
      if (userPage) setDirectoryUsers(new Map(userPage.items.map((user) => [String(user.id), user])))
      if (routeRows) setDirectoryRoutes(new Map(routeRows.map((route) => [route.code, route])))
      if (providerPage) setProviderDirectory(providerPage.items)
      if (accountRows) setDirectoryAccounts(new Map(accountRows.map((acc) => [String(acc.id), acc])))
    })
    return () => { active = false }
  }, [])

  const submitFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void applyFilters()
  }

  const applyFilters = async () => {
    if (filters.createdFrom && filters.createdTo) {
      const from = new Date(filters.createdFrom).getTime()
      const to = new Date(filters.createdTo).getTime()
      if (Number.isFinite(from) && Number.isFinite(to) && from > to) {
        setFilterFeedback({ tone: 'danger', message: '创建时间的开始时间不能晚于结束时间。' })
        return
      }
    }
    const resolvedUser = await resolveUserFilter(filters.userQuery, userOptions)
    if ('error' in resolvedUser) {
      setFilterFeedback({ tone: 'danger', message: resolvedUser.error })
      return
    }
    setFilterFeedback(resolvedUser.message ? { tone: 'neutral', message: resolvedUser.message } : null)
    setPage(1)
    setAppliedFilters({
      status: filters.status,
      errorCode: filters.errorCode,
      sourceChannel: filters.sourceChannel,
      provider: filters.provider,
      routeModel: filters.routeModel,
      userId: resolvedUser.userId,
      taskId: filters.taskId,
      createdFrom: filters.createdFrom,
      createdTo: filters.createdTo,
    })
    setReloadKey((value) => value + 1)
  }

  const resetFilters = () => {
    setFilters(initialFilters)
    setAppliedFilters(initialAppliedFilters)
    setFilterFeedback(null)
    setPage(1)
  }

  const openDetail = (record: CallRecord) => {
    setPeekUser(null)
    setCopyNotice('')
    setDetailTab('overview')
    setSelected(record)
  }

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopyNotice(`${label}已复制`)
    } catch {
      setCopyNotice('复制失败，请手动选择文本。')
    }
  }

  const bootstrapped = useBootstrapped(loading)
  if (!bootstrapped && loading && !rows.length) return <LoadingBlock label="载入图片任务" />
  if (error && !bootstrapped && !rows.length) return <ErrorBlock message={error} onRetry={load} />

  return (
    <section className="a-page-stack">
      <PageHeader
        eyebrow="Image Tasks"
        title="图片任务"
        description="按用户、路由、模型与错误码定位任务。用户列展示名称与邮箱，点击可查看账户摘要；调用链与计费快照在抽屉里展开。"
        secondaryActions={<RefreshIconButton label="刷新图片任务" refreshing={refreshing} onClick={() => void load()} />}
      />
      <MetricStrip metrics={metrics} />
      {filterFeedback ? <InlineFeedback tone={filterFeedback.tone} message={filterFeedback.message} /> : null}
      {copyNotice && !selected ? <InlineFeedback tone="neutral" message={copyNotice} /> : null}
      {error && rows.length ? <InlineFeedback tone="danger" message={error} /> : null}
      {error && !rows.length && bootstrapped ? <InlineFeedback tone="danger" message={error} /> : null}
      <ListPage
        filters={(
          <form onSubmit={submitFilters}>
            <FilterToolbar
              fields={[
                { key: 'userQuery', label: callRecordFilterCopy.userId.label, primary: true, minWidth: '210px', control: <AdminSearchInput value={filters.userQuery} onValueChange={(userQuery) => setFilters((value) => ({ ...value, userQuery }))} placeholder={callRecordFilterCopy.userId.placeholder} /> },
                { key: 'status', label: '任务状态', primary: true, control: <AdminSelect ariaLabel="任务状态" value={filters.status} options={callRecordStatusOptions} onValueChange={(status) => setFilters((value) => ({ ...value, status }))} /> },
                { key: 'routeModel', label: callRecordFilterCopy.routeModel.label, primary: true, minWidth: '200px', control: routeFilterOptions.length ? <AdminSelect ariaLabel={callRecordFilterCopy.routeModel.label} value={filters.routeModel} options={[{ value: '', label: '全部路由' }, ...routeFilterOptions]} onValueChange={(routeModel) => setFilters((value) => ({ ...value, routeModel }))} /> : <AdminSearchInput value={filters.routeModel} onValueChange={(routeModel) => setFilters((value) => ({ ...value, routeModel }))} placeholder="路由模型 code" /> },
                { key: 'sourceChannel', label: '调用入口', primary: true, control: <AdminSelect ariaLabel="调用入口" value={filters.sourceChannel} options={callRecordSourceChannelOptions} onValueChange={(sourceChannel) => setFilters((value) => ({ ...value, sourceChannel }))} /> },
                { key: 'provider', label: callRecordFilterCopy.provider.label, control: providerFilterOptions.length ? <AdminSelect ariaLabel={callRecordFilterCopy.provider.label} value={filters.provider} options={[{ value: '', label: '全部上游渠道' }, ...providerFilterOptions]} onValueChange={(provider) => setFilters((value) => ({ ...value, provider }))} /> : <input className="a-input" value={filters.provider} onChange={(event) => setFilters((value) => ({ ...value, provider: event.target.value }))} placeholder="上游渠道 code" /> },
                { key: 'taskId', label: callRecordFilterCopy.taskId.label, control: <AdminSearchInput value={filters.taskId} onValueChange={(taskId) => setFilters((value) => ({ ...value, taskId }))} placeholder={callRecordFilterCopy.taskId.placeholder} /> },
                { key: 'errorCode', label: callRecordFilterCopy.errorCode.label, control: <input className="a-input" value={filters.errorCode} onChange={(event) => setFilters((value) => ({ ...value, errorCode: event.target.value }))} list="call-record-error-codes" placeholder={callRecordFilterCopy.errorCode.placeholder} /> },
                {
                  key: 'createdAt',
                  label: callRecordFilterCopy.createdAt.label,
                  minWidth: '290px',
                  maxWidth: '390px',
                  control: (
                    <span className="cr-range">
                      <input
                        className="a-input cr-range__input"
                        type="datetime-local"
                        aria-label="创建时间开始"
                        value={filters.createdFrom}
                        max={filters.createdTo || undefined}
                        onChange={(event) => setFilters((value) => ({ ...value, createdFrom: event.target.value }))}
                      />
                      <span className="cr-range__sep" aria-hidden="true">→</span>
                      <input
                        className="a-input cr-range__input"
                        type="datetime-local"
                        aria-label="创建时间结束"
                        value={filters.createdTo}
                        min={filters.createdFrom || undefined}
                        onChange={(event) => setFilters((value) => ({ ...value, createdTo: event.target.value }))}
                      />
                    </span>
                  ),
                },
              ]}
              actions={(
                <>
                  <datalist id="call-record-error-codes">
                    {callRecordCommonErrorCodes.filter(Boolean).map((code) => <option key={code} value={code} />)}
                  </datalist>
                  <Button variant="primary" size="sm" type="submit">查询</Button>
                  <Button variant="ghost" size="sm" type="button" onClick={resetFilters}>重置</Button>
                </>
              )}
              resultSummary={`共 ${total} 条调用 · 当前显示 ${displayRows.length} 条`}
            />
          </form>
        )}
        pagination={rows.length ? <Pager page={page} pageSize={pageSize} total={total} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1) }} /> : undefined}
      >
        {!displayRows.length ? <EmptyBlock variant="inline" title="没有匹配的调用记录" detail="请调整筛选条件或执行生图任务后再查看。" /> : (
          <div className="a-table-wrap">
            <table className="a-table cr-table" style={{ minWidth: 1180 }}>
              <thead>
                <tr>
                  <th className="cr-col-task">任务 / 时间</th>
                  <th>用户</th>
                  <th>路由与模型</th>
                  <th>配置 / 结果</th>
                  <th className="is-num">积分</th>
                  <th className="is-num">耗时</th>
                  <th>状态</th>
                  <th className="is-actions">操作</th>
                </tr>
              </thead>
              <tbody>
                {viewRows.map((row, index) => {
                  const record = displayRows[index]
                  const user = directoryUsers.get(String(record.user_id))
                  const routeCode = callRecordRouteModelCode(record)
                  const route = routeCode ? directoryRoutes.get(routeCode) : undefined
                  return (
                    <tr key={row.id} className={selected?.task_id === record.task_id ? 'is-selected' : undefined} onDoubleClick={() => openDetail(record)}>
                      <td className="cr-col-task">
                        <div className="lr-cell">
                          <button
                            className="cr-task-id"
                            type="button"
                            title={`复制完整任务 ID：${record.task_id}`}
                            aria-label={`复制任务 ID ${record.task_id}`}
                            onClick={() => void copy(record.task_id, '任务 ID')}
                            onDoubleClick={(event) => event.stopPropagation()}
                          >
                            {row.taskLabel}
                          </button>
                          <span>{row.createdAt}</span>
                        </div>
                      </td>
                      <td>
                        {user ? (
                          <button className="a-cell-entity" type="button" onClick={() => setPeekUser(user)}>
                            <span className="a-cell-entity__avatar">{avatarText(user)}</span>
                            <span className="a-cell-entity__copy">
                              <span className="a-cell-entity__name">{user.display_name || user.nickname || user.email}</span>
                              <span className="a-cell-entity__meta">{user.email}</span>
                            </span>
                          </button>
                        ) : (
                          <span className="lr-cell lr-entity-fallback">
                            <strong style={{ fontFamily: 'var(--font-admin-mono)', fontSize: 12 }}>用户 #{record.user_id}</strong>
                            <span>未映射用户</span>
                          </span>
                        )}
                      </td>
                      <td>
                        {(() => {
                          const resolvedAcc = resolveCallRecordAccount(record, directoryAccounts)
                          const modelLabel = record.account_model_display_name || record.upstream_model_code || record.abstract_model || '—'
                          return (
                            <div className="lr-route">
                              <strong className={route ? undefined : 'lr-entity-fallback'}>{route?.name || routeCode || row.routeLabel}</strong>
                              <span>
                                {modelLabel}
                                {record.upstream_model_code && record.upstream_model_code !== modelLabel ? ` (${record.upstream_model_code})` : ''}
                              </span>
                              <div className="lr-chain">
                                <span className="a-tag">{channelLabel(record.source_channel)}</span>
                                <i>→</i>
                                <span className="a-tag" title={resolvedAcc.tooltip}>
                                  {resolvedAcc.name}
                                  {resolvedAcc.id ? ` #${resolvedAcc.id}` : ''}
                                </span>
                              </div>
                            </div>
                          )
                        })()}
                      </td>
                      <td>
                        <div className="lr-cell">
                          <strong style={{ fontWeight: 500 }}>{row.taskDetail}</strong>
                          <span>{record.base_resolution || '—'} · {record.quality || '—'} · {record.requested_output_image_count} 张</span>
                        </div>
                      </td>
                      <td className="is-num">
                        <span className="lr-cell" style={{ justifyItems: 'end' }}>
                          <strong className="lr-num">{emptyDash(record.actual_points)}</strong>
                          <span>估 {emptyDash(record.estimated_points)}</span>
                        </span>
                      </td>
                      <td className="is-num"><span className="cr-duration">{row.durationLabel}</span></td>
                      <td>
                        <div className="lr-stack--sm">
                          <Badge tone={row.statusTone}>{row.statusLabel}</Badge>
                          {record.error_code ? <span className="lr-muted" style={{ fontFamily: 'var(--font-admin-mono)', fontSize: 10.5 }}>{record.error_code}</span> : null}
                        </div>
                      </td>
                      <td className="is-actions">
                        <div className="a-row-actions">
                          <button className="a-row-btn a-row-btn--primary" type="button" onClick={() => openDetail(record)}>详情</button>
                          <button className="a-icon-btn" type="button" style={{ width: 32, height: 32 }} aria-label="复制任务 ID" title="复制任务 ID" onClick={() => void copy(record.task_id, '任务 ID')}><Copy className="size-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </ListPage>

      <div className="a-grid a-grid--3">
        <DistributionCard title="路由模型调用量" rows={distributions.routes} />
        <DistributionCard title="底层账号调用量" rows={distributions.providers} />
        <DistributionCard title="底层模型调用量" rows={distributions.models} />
      </div>

      {selected ? (
        <CallRecordDrawer
          record={selected}
          user={directoryUsers.get(String(selected.user_id))}
          route={directoryRoutes.get(callRecordRouteModelCode(selected))}
          accounts={directoryAccounts}
          tab={detailTab}
          copyNotice={copyNotice}
          onTab={setDetailTab}
          onClose={() => { if (!peekUser) { setSelected(null); setCopyNotice('') } }}
          onPeekUser={setPeekUser}
          onCopy={copy}
          accessToken={accessToken}
        />
      ) : null}

      {peekUser ? (
        <Modal
          title="用户摘要"
          detail={peekUser.email}
          onClose={() => setPeekUser(null)}
          footer={<><button className="a-btn a-btn--sm a-btn--quiet" type="button" onClick={() => setPeekUser(null)}>关闭</button><button className="a-btn a-btn--sm a-btn--primary" type="button" onClick={() => { window.location.hash = '/users' }}>打开用户管理</button></>}
        >
          <dl className="a-kv">
            <div><dt>用户</dt><dd>{peekUser.display_name || peekUser.nickname || peekUser.email}</dd></div>
            <div><dt>邮箱</dt><dd>{peekUser.email}</dd></div>
            <div><dt>状态</dt><dd><Badge tone={peekUser.status === 'disabled' ? 'danger' : peekUser.status === 'pending' ? 'warning' : 'success'}>{userStatusLabel(peekUser.status)}</Badge></dd></div>
            <div><dt>积分余额</dt><dd><span className="lr-num">{peekUser.balance}</span></dd></div>
            <div><dt>所属分组</dt><dd>{peekUser.group || '未分组'}</dd></div>
            <div><dt>最近活跃</dt><dd>{peekUser.last_seen_at?.slice(0, 16).replace('T', ' ') || '—'}</dd></div>
          </dl>
        </Modal>
      ) : null}
    </section>
  )
}

function CallRecordDrawer({
  record,
  user,
  route,
  accounts,
  tab,
  copyNotice,
  onTab,
  onClose,
  onPeekUser,
  onCopy,
  accessToken,
}: {
  record: CallRecord
  user?: AdminUser
  route?: RouteModel
  accounts: Map<string, ModelAccount>
  tab: DetailTab
  copyNotice: string
  onTab: (tab: DetailTab) => void
  onClose: () => void
  onPeekUser: (user: AdminUser) => void
  onCopy: (value: string, label: string) => void
  accessToken?: string | null
}) {
  const row = callRecordRows([record])[0]
  const repair = callRecordRepair(record.error_code)
  const resultImages = row.resultImages
  const previewURL = resultImages[0] ? adminApi.callRecordImageUrl(resultImages[0].id, accessToken) : row.previewURL
  const prompt = row.prompt
  const userLabel = user ? (user.display_name || user.nickname || user.email) : `用户 #${record.user_id}`
  const attempts = record.attempt_count || record.attempts?.length || 0
  const resolvedAcc = resolveCallRecordAccount(record, accounts)
  const resolvedModelName = record.account_model_display_name || record.upstream_model_code || record.abstract_model || '未记录模型'
  const previewEmptyTitle = record.success_output_image_count > 0
    ? '结果文件暂不可访问'
    : record.error_code ? '任务未产生可预览结果' : '暂无可预览结果'
  const previewEmptyDetail = record.success_output_image_count > 0
    ? `该任务有 ${record.success_output_image_count} 张成功输出，但结果文件记录缺失或已被清理。`
    : record.error_code
      ? `任务以 ${record.error_code} 结束，没有生成可预览的输出图。`
      : '任务尚未产生输出图，完成后可在此查看。'
  return (
    <Drawer
      wide
      title="图片任务详情"
      description={`${record.task_id} · ${row.createdAt} · ${channelLabel(record.source_channel)}`}
      headerAside={<Badge tone={row.statusTone}>{row.statusLabel}</Badge>}
      onClose={onClose}
      footer={(
        <>
          <button className="a-btn a-btn--sm" type="button" onClick={() => void onCopy(record.task_id, '任务 ID')}>复制任务 ID</button>
          {repair ? <a className="a-btn a-btn--sm" href={repair.href}>{repair.label}</a> : null}
          <div className="lr-spacer" />
          <button className="a-btn a-btn--sm a-btn--primary" type="button" onClick={onClose}>关闭</button>
        </>
      )}
    >
      {copyNotice ? <InlineFeedback tone="success" message={copyNotice} /> : null}
      <AdminTabs
        ariaLabel="图片任务详情分区"
        className="lr-drawer-tabs"
        value={tab}
        onChange={onTab}
        items={[
          { id: 'overview', label: '概览' },
          { id: 'attempts', label: '调用尝试', badge: record.attempts?.length || undefined },
          { id: 'billing', label: '计费快照' },
          { id: 'raw', label: '原始数据' },
        ]}
      />

      {tab === 'overview' ? (
        <div className="lr-stack">
          {/* Top Execution Chain Summary: Route -> Real Account -> Real Model */}
          <section className="td-exec-chain" aria-label="调用链路概览" data-task-execution-chain>
            <div className="td-exec-node">
              <span className="td-exec-node__label">① 路由模型</span>
              <strong className="td-exec-node__value">{route?.name || row.routeModelCode || row.routeLabel}</strong>
              <div className="td-exec-node__sub">
                <span>{row.routeModelCode || '—'}</span>
                <span>·</span>
                <span>{channelLabel(record.source_channel)}</span>
              </div>
            </div>
            <div className="td-exec-node">
              <span className="td-exec-node__label">② 实际调用账号</span>
              <strong className="td-exec-node__value">{resolvedAcc.name}</strong>
              <div className="td-exec-node__sub">
                {resolvedAcc.adapter ? <span className="a-tag">{resolvedAcc.adapter}</span> : null}
                {resolvedAcc.id ? <span>账号 #{resolvedAcc.id}</span> : <span>未落盘账号 ID</span>}
              </div>
            </div>
            <div className="td-exec-node">
              <span className="td-exec-node__label">③ 实际调用模型</span>
              <strong className="td-exec-node__value">{resolvedModelName}</strong>
              <div className="td-exec-node__sub">
                <span>{record.upstream_model_code || '—'}</span>
                {record.account_model_id ? <span>· 模型 #{record.account_model_id}</span> : null}
              </div>
            </div>
          </section>

          <div className="cr-detail-grid">
            <section className="a-panel a-panel--pad lr-panel-flat cr-preview-panel">
              <div className="td-section__head">
                <span className="td-section__label">结果预览</span>
                <span className="td-section__pill">{record.success_output_image_count} / {record.requested_output_image_count} 张输出</span>
              </div>
              {resultImages.length ? (
                <div className={cn('cr-preview__grid', resultImages.length === 1 && 'is-single')}>
                  {resultImages.map((image, index) => {
                    const url = adminApi.callRecordImageUrl(image.id, accessToken)
                    return (
                      <a key={image.id} className="cr-preview__media" href={url} target="_blank" rel="noreferrer" title="在新窗口打开结果图">
                        <img src={url} alt={`任务 ${record.task_id} 的第 ${index + 1} 张结果`} loading="lazy" />
                      </a>
                    )
                  })}
                </div>
              ) : previewURL ? (
                <a className="cr-preview__media" href={previewURL} target="_blank" rel="noreferrer" title="在新窗口打开结果图">
                  <img src={previewURL} alt={`任务 ${record.task_id} 的结果预览`} />
                </a>
              ) : (
                <div className="cr-preview__placeholder" role="status">
                  <span className="cr-preview__glyph" aria-hidden="true">▧</span>
                  <strong>{previewEmptyTitle}</strong>
                  <p>{previewEmptyDetail}</p>
                </div>
              )}
              <div className="td-param-chips" style={{ marginTop: 12 }}>
                <span className="td-param-chip"><span>状态</span><strong>{row.statusLabel}</strong></span>
                <span className="td-param-chip"><span>分辨率</span><strong>{record.base_resolution || '—'}</strong></span>
                <span className="td-param-chip"><span>画质</span><strong>{record.quality || '—'}</strong></span>
                <span className="td-param-chip"><span>耗时</span><strong>{row.durationLabel}</strong></span>
              </div>
            </section>

            <div className="lr-stack--sm cr-attribution">
              <section className="td-section">
                <div className="td-section__head">
                  <span className="td-section__label">任务归属与入口</span>
                  <span className="td-section__pill">{channelLabel(record.source_channel)}{record.api_key_id ? ` · Key #${record.api_key_id}` : ''}</span>
                </div>
                <div className="cr-user-card" style={{ marginTop: 0 }}>
                  <span className="cr-user-card__avatar">{user ? avatarText(user) : '?'}</span>
                  <div className="cr-user-card__body">
                    <strong>{userLabel}</strong>
                    <span>{user ? user.email : '未映射到用户目录'}</span>
                    <span className="cr-user-card__meta">
                      用户 #{record.user_id}
                      {user ? ` · ${user.group || '未分组'} · ${userStatusLabel(user.status)} · 余额 ${user.balance}` : ''}
                    </span>
                  </div>
                  {user ? <button className="a-row-btn" type="button" onClick={() => onPeekUser(user)}>摘要</button> : null}
                </div>
              </section>

              <section className="td-section">
                <div className="td-section__head">
                  <span className="td-section__label">上游账号与模型映射</span>
                  <span className="td-section__pill">{attempts} 次尝试</span>
                </div>
                <dl className="a-kv cr-attribution__meta" style={{ marginTop: 0 }}>
                  <div><dt>接入账号</dt><dd><strong>{resolvedAcc.name}</strong>{resolvedAcc.adapter ? <span className="a-tag">{resolvedAcc.adapter}</span> : null}{resolvedAcc.id ? <span className="a-hint">#{resolvedAcc.id}</span> : null}</dd></div>
                  <div><dt>真实模型</dt><dd><strong>{resolvedModelName}</strong>{record.upstream_model_code ? <span className="a-tag">{record.upstream_model_code}</span> : null}{record.account_model_id ? <span className="a-hint">#{record.account_model_id}</span> : null}</dd></div>
                  <div><dt>路由模型</dt><dd>{route?.name || row.routeModelCode || row.routeLabel}{row.routeModelCode ? <span className="a-tag">{row.routeModelCode}</span> : null}</dd></div>
                  {record.provider_request_id ? <div><dt>上游请求 ID</dt><dd><span className="a-mono" style={{ fontSize: 11.5 }}>{record.provider_request_id}</span></dd></div> : null}
                </dl>
              </section>

              <section className="td-section">
                <div className="td-section__head">
                  <span className="td-section__label">执行时间线与计费</span>
                  <Badge tone={row.statusTone}>{row.statusLabel}</Badge>
                </div>
                <dl className="a-kv cr-attribution__meta" style={{ marginTop: 0 }}>
                  <div><dt>创建时间</dt><dd>{row.createdAt}</dd></div>
                  <div><dt>执行起止</dt><dd>{row.startedAtLabel} → {row.finishedAtLabel}</dd></div>
                  <div><dt>上游成功</dt><dd>{row.upstreamSucceededAtLabel} · 更新 {row.updatedAtLabel}</dd></div>
                  {record.failure_phase || record.error_code ? (
                    <div><dt>失败诊断</dt><dd>{record.failure_phase ? <span className="a-hint">{failurePhaseLabel(record.failure_phase)}</span> : null}{record.error_code ? <span className="a-tag">{record.error_code}</span> : null}</dd></div>
                  ) : null}
                </dl>
                <div className="cr-billing" aria-label="计费快照" style={{ marginTop: 4 }}>
                  <div><span>预估积分</span><strong>{emptyDash(record.estimated_points)}</strong></div>
                  <div><span>实际扣除</span><strong>{emptyDash(record.actual_points)}</strong></div>
                  <div><span>上游成本</span><strong>¥ {emptyDash(record.provider_cost)}</strong></div>
                  <div><span>毛利</span><strong>{emptyDash(record.gross_margin)}</strong></div>
                </div>
                {record.platform_loss ? <div className="a-banner a-banner--warn cr-billing__loss"><span>!</span><div>该任务标记为平台亏损，详细快照见「计费快照」。</div></div> : null}
              </section>
            </div>
          </div>

          <section className="td-section cr-prompt-section">
            <div className="td-section__head">
              <span className="td-section__label">提示词与生成参数</span>
              <span className="td-section__pill">{row.taskDetail.split(' · ')[0]}</span>
            </div>
            <div className={cn('lr-prompt', !prompt && 'cr-prompt--empty')}>
              {prompt || '该任务没有记录提示词。请结合生成参数、错误码与「原始数据」中的请求快照排查。'}
            </div>
            <div className="td-param-chips">
              <span className="td-param-chip"><span>任务类型</span><strong>{row.taskDetail.split(' · ')[0]}</strong></span>
              <span className="td-param-chip"><span>基础分辨率</span><strong>{record.base_resolution || '—'}</strong></span>
              <span className="td-param-chip"><span>质量档位</span><strong>{record.quality || '—'}</strong></span>
              <span className="td-param-chip"><span>参考图</span><strong>{record.reference_image_count} 张</strong></span>
              <span className="td-param-chip"><span>输出数量</span><strong>{record.success_output_image_count} / {record.requested_output_image_count} 张</strong></span>
              <span className="td-param-chip"><span>调用入口</span><strong>{channelLabel(record.source_channel)}</strong></span>
            </div>
          </section>

          {record.error_code ? (
            <div className="a-banner a-banner--warn">
              <span>!</span>
              <div><strong style={{ fontSize: 13 }}>{record.error_code}</strong><div className="a-hint">{row.failureDetail}</div></div>
            </div>
          ) : (
            <div className="a-banner a-banner--info"><span>i</span><div><strong style={{ fontSize: 13 }}>任务已成功</strong><div className="a-hint">成功输出 {record.success_output_image_count} 张，计费 {emptyDash(record.actual_points)} 积分。</div></div></div>
          )}
        </div>
      ) : null}

      {tab === 'attempts' ? (
        <div className="lr-stack--sm">
          {!record.attempts?.length ? <EmptyBlock variant="inline" title="暂无调用尝试" detail="该任务尚未提交到上游或没有保存尝试明细。" /> : record.attempts.map((attempt, index) => (
            <AttemptCard key={`${attempt.provider || 'provider'}-${index}`} attempt={attempt} accounts={accounts} index={index} last={index === (record.attempts?.length ?? 0) - 1} />
          ))}
        </div>
      ) : null}

      {tab === 'billing' ? (
        <div className="lr-stack">
          <div className="a-metrics lr-metrics-3">
            <div className="a-metric"><div className="a-metric__label">预估积分</div><div className="a-metric__value" style={{ fontSize: 22 }}>{emptyDash(record.estimated_points)}</div></div>
            <div className="a-metric"><div className="a-metric__label">实际扣除</div><div className="a-metric__value" style={{ fontSize: 22 }}>{emptyDash(record.actual_points)}</div></div>
            <div className="a-metric"><div className="a-metric__label">上游成本</div><div className="a-metric__value" style={{ fontSize: 22 }}>¥ {emptyDash(record.provider_cost)}</div></div>
          </div>
          <section className="a-panel a-panel--pad lr-panel-flat">
            <div className="a-section-title" style={{ margin: 0 }}><h2>计费快照</h2><span className="a-hint">历史价格上下文</span></div>
            {record.pricing_snapshot && Object.keys(record.pricing_snapshot).length ? (
              <pre className="lr-json" style={{ marginTop: 10 }}>{stableJson(record.pricing_snapshot)}</pre>
            ) : <p className="a-hint" style={{ marginTop: 10 }}>该历史记录未保存计费快照。</p>}
            <dl className="a-kv" style={{ marginTop: 10 }}>
              <div><dt>毛利</dt><dd>{emptyDash(record.gross_margin)}</dd></div>
              <div><dt>平台亏损</dt><dd>{record.platform_loss ? <Badge tone="danger">是</Badge> : '否'}</dd></div>
            </dl>
          </section>
          <div className="a-banner a-banner--info"><span>i</span><div>计费按任务最终成功输出数量结算，失败尝试不重复扣费。</div></div>
        </div>
      ) : null}

      {tab === 'raw' ? (
        <div className="lr-stack--sm">
          <div className="a-section-title" style={{ margin: 0 }}><h2>请求快照</h2><button className="a-row-btn" type="button" onClick={() => void onCopy(requestSnapshot(record), '请求快照')}>复制 JSON</button></div>
          <pre className="lr-snapshot">{requestSnapshot(record)}</pre>
        </div>
      ) : null}
    </Drawer>
  )
}

function AttemptCard({ attempt, accounts, index, last }: { attempt: CallRecordAttempt; accounts: Map<string, ModelAccount>; index: number; last: boolean }) {
  const accFromDir = attempt.model_account_id ? accounts.get(String(attempt.model_account_id)) : undefined
  const accountName = attempt.model_account_name || accFromDir?.name || attempt.provider || '未知接入账号'
  const adapterLabel = attempt.adapter_type || accFromDir?.adapter_type || attempt.provider || '—'
  const modelLabel = attempt.account_model_display_name || attempt.model_code || '未知模型'
  const errorSummary = [attempt.error_code, attempt.error_message || attempt.error].filter(Boolean).join(' · ')
  return (
    <article className={cn('lr-attempt', last && !errorSummary && 'lr-attempt--active')}>
      <div className="lr-attempt__head">
        <strong>尝试 {index + 1} · {accountName} / {modelLabel}</strong>
        <Badge tone={errorSummary ? 'danger' : 'success'}>{errorSummary ? (attempt.error_code || '失败') : '成功'}</Badge>
      </div>
      <dl className="a-kv">
        <div><dt>接入账号</dt><dd><strong>{accountName}</strong>{attempt.model_account_id ? <span className="a-tag">账号 #{attempt.model_account_id}</span> : null}<span className="a-tag">{adapterLabel}</span></dd></div>
        <div><dt>真实模型</dt><dd><strong>{modelLabel}</strong>{attempt.model_code && attempt.model_code !== modelLabel ? <span className="a-tag">{attempt.model_code}</span> : null}{attempt.account_model_id ? <span className="a-hint">模型 #{attempt.account_model_id}</span> : null}</dd></div>
        <div><dt>开始 / 结束</dt><dd>{formatAttemptTime(attempt.started_at)} → {formatAttemptTime(attempt.finished_at)}</dd></div>
        <div><dt>状态</dt><dd>{attempt.status || '—'}</dd></div>
        {errorSummary ? <div><dt>错误</dt><dd className="lr-neg">{errorSummary}</dd></div> : null}
      </dl>
      {attempt.error_detail && Object.keys(attempt.error_detail).length > 0 ? <pre className="lr-json">{stableJson(attempt.error_detail)}</pre> : null}
    </article>
  )
}

function DistributionCard({ title, rows }: { title: string; rows: DistributionRowModel[] }) {
  return (
    <section className="a-panel a-panel--pad">
      <div className="a-section-title" style={{ margin: 0 }}><h2>{title}</h2><span className="a-hint">当前页</span></div>
      <div className="a-dist" style={{ marginTop: 10 }}>
        {rows.length ? rows.map((row) => (
          <div key={row.label} className="a-dist__row">
            <span className="lr-clip" title={row.label}>{row.label}</span>
            <div className="a-dist__bar"><i style={{ width: `${row.percent}%` }} /></div>
            <b>{row.value}</b>
          </div>
        )) : <p className="a-hint">暂无数据</p>}
      </div>
    </section>
  )
}

type DistributionRowModel = {
  label: string
  value: number
  percent: number
}

function callRecordStats(records: CallRecord[]) {
  const images = records.reduce((sum, record) => sum + (record.success_output_image_count || 0), 0)
  const points = records.reduce((sum, record) => sum + numeric(record.actual_points), 0)
  const durations = records.map(callRecordDurationSeconds).filter((value) => value > 0)
  const average = durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : 0
  return {
    tasks: records.length,
    images,
    points: points ? points.toFixed(5).replace(/\.?0+$/, '') : '0',
    averageLatency: average ? `${average.toFixed(1)}s` : '—',
  }
}

function resolveUserFilter(
  rawQuery: string,
  directory: AdminUser[],
): Promise<{ userId: string; message?: string } | { error: string }> {
  const query = rawQuery.trim()
  if (!query) return Promise.resolve({ userId: '' })
  const numericQuery = /^\d+$/.test(query)
  const localMatches = directory.filter((user) => userMatchesQuery(user, query))
  return adminApi.listUsersPage(query, 1, 50)
    .then((page) => ({ page, failed: false }))
    .catch(() => ({ page: null, failed: true }))
    .then(({ page, failed }) => {
      const merged = mergeDirectoryUsers(localMatches, page?.items ?? [])
        .filter((user) => userMatchesQuery(user, query))
      const exactID = merged.find((user) => String(user.id) === query)
      if (exactID) return { userId: String(exactID.id) }
      if (numericQuery && merged.length === 0) return { userId: query }
      if (merged.length === 1) {
        return { userId: String(merged[0].id), message: `已按匹配用户 #${merged[0].id} ${merged[0].email} 筛选。` }
      }
      const exactEmail = merged.filter((user) => user.email.toLowerCase() === query.toLowerCase())
      if (exactEmail.length === 1) {
        return { userId: String(exactEmail[0].id), message: `已按匹配用户 #${exactEmail[0].id} ${exactEmail[0].email} 筛选。` }
      }
      if (merged.length > 1) {
        return { error: `“${query}”匹配到 ${merged.length} 个用户，请输入完整邮箱或用户 ID。` }
      }
      if (failed) {
        return { error: '用户目录查询失败，无法解析邮箱；请直接输入用户 ID。' }
      }
      return { error: `未找到与“${query}”匹配的用户 ID 或邮箱。` }
    })
}

function mergeDirectoryUsers(...groups: AdminUser[][]): AdminUser[] {
  const users = new Map<string, AdminUser>()
  for (const group of groups) {
    for (const user of group) users.set(String(user.id), user)
  }
  return Array.from(users.values())
}

function userMatchesQuery(user: AdminUser, query: string) {
  const needle = query.toLowerCase()
  return String(user.id).includes(needle) || user.email.toLowerCase().includes(needle)
}

function numeric(value?: string | null) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function emptyDash(value?: string | null) {
  return value && value !== '0' ? value : value === '0' ? '0' : '—'
}

function failurePhaseLabel(phase: string) {
  if (phase === 'preflight') return '预检失败'
  if (phase === 'upstream') return '上游失败'
  if (phase === 'artifact_persistence') return '结果落盘失败'
  return phase
}

function resolveCallRecordAccount(record: CallRecord, accounts: Map<string, ModelAccount>) {
  const id = record.model_account_id ?? record.attempts?.find((a) => a.model_account_id)?.model_account_id ?? null
  const dirAcc = id ? accounts.get(String(id)) : undefined
  const name =
    record.model_account_name ||
    dirAcc?.name ||
    record.attempts?.find((a) => a.model_account_name)?.model_account_name ||
    record.provider ||
    '未记录接入账号'
  const adapter = record.model_account_adapter || dirAcc?.adapter_type || record.provider || ''
  return {
    id,
    name,
    adapter,
    tooltip: `${name}${id ? ` (#${id})` : ''}${adapter ? ` · ${adapter}` : ''}`,
  }
}

function callRecordDistributions(records: CallRecord[], routeDirectory: Map<string, RouteModel>, accounts: Map<string, ModelAccount>) {
  return {
    routes: topDistribution(records.map((record) => {
      const routeName = record.route_model_code ? routeDirectory.get(record.route_model_code)?.name : ''
      return routeName || record.route_model_code || record.abstract_model || '-'
    })),
    providers: topDistribution(records.map((record) => {
      const acc = resolveCallRecordAccount(record, accounts)
      return acc.id ? `${acc.name} (#${acc.id})` : acc.name
    })),
    models: topDistribution(records.map((record) => record.account_model_display_name || record.upstream_model_code || record.provider || '-')),
  }
}

function topDistribution(labels: string[]): DistributionRowModel[] {
  const counts = labels.reduce<Record<string, number>>((acc, label) => {
    acc[label] = (acc[label] ?? 0) + 1
    return acc
  }, {})
  const total = labels.length || 1
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, value]) => ({ label, value, percent: Math.max(1, Math.round((value / total) * 100)) }))
}

function stableJson(value: Record<string, unknown>) {
  return JSON.stringify(value, Object.keys(value).sort(), 2)
}

function requestSnapshot(record: CallRecord) {
  return stableJson({
    task_id: record.task_id,
    user_id: record.user_id,
    api_key_id: record.api_key_id,
    source_channel: record.source_channel,
    task_type: record.task_type,
    status: record.status,
    route_model_code: callRecordRouteModelCode(record),
    account_model_id: record.account_model_id,
    model_account_id: record.model_account_id,
    upstream_model_code: record.upstream_model_code,
    base_resolution: record.base_resolution,
    quality: record.quality,
    requested_output_image_count: record.requested_output_image_count,
    success_output_image_count: record.success_output_image_count,
    reference_image_count: record.reference_image_count,
    error_code: record.error_code,
    created_at: record.created_at,
    updated_at: record.updated_at,
    started_at: record.started_at,
    finished_at: record.finished_at,
    upstream_succeeded_at: record.upstream_succeeded_at,
  })
}

function formatAttemptTime(value?: string | null) {
  if (!value) return '-'
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  if (!match) return value
  return `${match[1]}/${match[2]}/${match[3]} ${match[4]}:${match[5]}`
}

function channelLabel(channel?: string) {
  if (channel === 'web') return '用户 Web'
  if (channel === 'open_api') return 'Open API'
  if (channel === 'openai_compatible') return 'OpenAI 兼容'
  return channel || '未知入口'
}

function userStatusLabel(status?: string) {
  if (status === 'active') return '正常'
  if (status === 'pending') return '待验证'
  if (status === 'disabled') return '禁用'
  if (status === 'closed') return '已关闭'
  return status || '未知状态'
}

function avatarText(user: AdminUser) {
  return (user.display_name || user.nickname || user.email || '?').trim().slice(0, 1).toUpperCase()
}