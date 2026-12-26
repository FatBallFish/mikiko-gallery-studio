import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Copy } from 'lucide-react'
import type { AdminMetric, AdminUser, AdminVideoTaskDetail, AdminVideoTaskSummary, ModelAccount, ModelAccountModel, RouteModel } from '../../../shared/api-types'
import { adminApi } from '../../../shared/admin-api'
import { cn } from '../../../shared/classnames'
import { AdminTabs, Badge, Button, Drawer, EmptyBlock, ErrorBlock, InlineFeedback, LoadingBlock, MetricStrip, Modal, PageHeader, RefreshIconButton } from '../components'
import { FilterToolbar, ListPage } from '../ui/dataTable'
import { AdminNumberInput, AdminSearchInput, AdminSelect } from '../ui/adminPrimitives'
import { useBootstrapped } from '../ui/reactbits'
import { modelAccountMediaType, modelMediaType } from './adminModelMedia'
import './list-redesign.css'
import './call-records.css'

type Filters = { userId: string; taskId: string; providerTaskId: string; projectId: string; routeModelId: string; accountModelId: string; status: string }
type DetailTab = 'overview' | 'results' | 'pricing'
const emptyFilters: Filters = { userId: '', taskId: '', providerTaskId: '', projectId: '', routeModelId: '', accountModelId: '', status: '' }
const PAGE_SIZE = 20
const TERMINAL_STATUSES = ['succeeded', 'failed', 'partial', 'cancelled']

// Cursor pagination walks forward only; the visited cursors double as the
// back stack so 上一页 rewinds to the anchor of the previous page.
export function VideoTasksPage() {
  const [filters, setFilters] = useState(emptyFilters)
  const [applied, setApplied] = useState(emptyFilters)
  const [rows, setRows] = useState<AdminVideoTaskSummary[]>([])
  const [cursorStack, setCursorStack] = useState<string[]>([])
  const [nextCursor, setNextCursor] = useState('')
  const [selectedID, setSelectedID] = useState<string | null>(null)
  const [selected, setSelected] = useState<AdminVideoTaskDetail | null>(null)
  const [selectedError, setSelectedError] = useState<string | null>(null)
  const [detailTab, setDetailTab] = useState<DetailTab>('overview')
  const [peekUser, setPeekUser] = useState<AdminUser | null>(null)
  const [users, setUsers] = useState<Map<string, AdminUser>>(new Map())
  const [routes, setRoutes] = useState<Map<string, RouteModel>>(new Map())
  const [accounts, setAccounts] = useState<Map<string, ModelAccount>>(new Map())
  const [videoRouteList, setVideoRouteList] = useState<RouteModel[]>([])
  const [videoRealModels, setVideoRealModels] = useState<Array<{ id: string; label: string }>>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [pageLoading, setPageLoading] = useState(false)
  const [recovering, setRecovering] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [recoveryError, setRecoveryError] = useState('')
  const [copyNotice, setCopyNotice] = useState('')

  async function load(cursor: string, push: boolean) {
    if (rows.length || pageLoading) setRefreshing(true)
    else setLoading(true)
    setError(null)
    try {
      const page = await adminApi.listAdminVideoTasks({ user_id: applied.userId || undefined, task_id: applied.taskId || undefined, provider_task_id: applied.providerTaskId || undefined, project_id: applied.projectId || undefined, route_model_id: applied.routeModelId || undefined, account_model_id: applied.accountModelId || undefined, status: applied.status || undefined, cursor: cursor || undefined, limit: PAGE_SIZE })
      setRows(page.items)
      setNextCursor(page.next_cursor ?? '')
      setCursorStack((current) => push && cursor ? [...current, cursor] : current)
      if (selectedID) {
        if (page.items.some((row) => row.id === selectedID)) await selectTask(selectedID)
        else closeTask()
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '视频任务载入失败')
    } finally {
      setLoading(false); setRefreshing(false); setPageLoading(false)
    }
  }

  async function selectTask(id: string) {
    setSelectedID(id)
    setSelected(null)
    setSelectedError(null)
    setDetailTab('overview')
    setCopyNotice('')
    setPeekUser(null)
    try {
      setSelected(await adminApi.getAdminVideoTask(id))
    } catch (caught) {
      setSelectedError(caught instanceof Error ? caught.message : '视频任务详情载入失败')
    }
  }

  function closeTask() {
    setSelectedID(null)
    setSelected(null)
    setSelectedError(null)
    setCopyNotice('')
  }

  async function retryArtifact(taskId: string, itemId: string) {
    setRecovering(itemId); setNotice(null); setRecoveryError('')
    try {
      const result = await adminApi.retryAdminVideoArtifact(taskId, itemId)
      if (result.provider_generation_requested === false) setNotice('已重新排队转存，未请求模型重新生成，也不会重复扣费。')
      await selectTask(taskId)
    } catch (caught) { setRecoveryError(caught instanceof Error ? caught.message : '重新转存失败') }
    finally { setRecovering(null) }
  }

  async function retryDerivative(jobId: string) {
    setRecovering(jobId); setNotice(null); setRecoveryError('')
    try {
      const result = await adminApi.retryMediaProcessingJob(jobId)
      if (result.provider_generation_requested === false) setNotice('已重新排队处理派生资源，未请求模型重新生成，也不会重复扣费。')
      if (selected) await selectTask(selected.id)
    } catch (caught) { setRecoveryError(caught instanceof Error ? caught.message : '重新处理失败') }
    finally { setRecovering(null) }
  }

  async function retrySettlement(taskId: string) {
    setRecovering(`settlement:${taskId}`); setNotice(null); setRecoveryError('')
    try {
      const result = await adminApi.retryAdminVideoSettlement(taskId)
      if (result.provider_generation_requested === false) setNotice('已重新排队结算或退回预留积分，未请求模型重新生成，也不会重复扣费。')
      await selectTask(taskId)
    } catch (caught) { setRecoveryError(caught instanceof Error ? caught.message : '重新结算失败') }
    finally { setRecovering(null) }
  }

  useEffect(() => { setCursorStack([]); void load('', false) }, [applied])

  useEffect(() => {
    let active = true
    void Promise.all([
      adminApi.listUsersPage('', 1, 200).catch(() => null),
      adminApi.listRouteModels({ page: 1, page_size: 500 }).catch(() => null),
      adminApi.listModelAccounts({ page_size: 100 }).catch(() => null),
    ]).then(async ([userPage, routeRows, accountRows]) => {
      if (!active) return
      if (userPage) setUsers(new Map(userPage.items.map((user) => [String(user.id), user])))
      if (routeRows) {
        const next = new Map<string, RouteModel>()
        for (const route of routeRows) {
          next.set(String(route.id), route)
          next.set(route.code, route)
        }
        setRoutes(next)
        setVideoRouteList(routeRows.filter((r) => r.media_type === 'video'))
      }
      if (accountRows) {
        setAccounts(new Map(accountRows.map((acc) => [String(acc.id), acc])))
        const vidAccs = accountRows.filter((a) => modelAccountMediaType(a) === 'video')
        const pairs = await Promise.all(
          vidAccs.map(async (acc) => {
            const ms = await adminApi.listModelAccountModels(acc.id).catch(() => [] as ModelAccountModel[])
            return ms
              .filter((m) => modelMediaType(m, acc) === 'video')
              .map((m) => ({
                id: String(m.id),
                label: `${m.display_name || m.model_code} (${acc.name})`,
              }))
          }),
        )
        if (active) setVideoRealModels(pairs.flat())
      }
    })
    return () => { active = false }
  }, [])

  const submit = (event: FormEvent) => { event.preventDefault(); setApplied(filters) }
  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopyNotice(`${label}已复制`)
    } catch {
      setCopyNotice('复制失败，请手动选择文本。')
    }
  }

  const metrics = useMemo<AdminMetric[]>(() => {
    const running = rows.filter((row) => row.status === 'running' || row.status === 'queued' || row.status === 'saving').length
    const attention = rows.filter((row) => row.status === 'failed' || row.status === 'partial').length
    const points = rows.reduce((sum, row) => sum + numeric(row.actual_points), 0)
    return [
      { label: '当前页任务', value: String(rows.length), trend: `${cursorStack.length + 1} 页 · 游标分页`, tone: 'neutral' },
      { label: '执行中', value: String(running), trend: '排队、执行与转存中', tone: running ? 'warn' : 'neutral' },
      { label: '需关注', value: String(attention), trend: '失败与部分成功', tone: attention ? 'bad' : 'good' },
      { label: '实际积分', value: points ? points.toFixed(5).replace(/\.?0+$/, '') : '0', trend: '当前页累计结算', tone: 'neutral' },
    ]
  }, [cursorStack.length, rows])

  const page = cursorStack.length + 1
  const bootstrapped = useBootstrapped(loading)
  if (!bootstrapped && loading) return <LoadingBlock label="载入视频任务" />
  if (error && !bootstrapped && !rows.length) return <ErrorBlock message={error} onRetry={() => void load(cursorStack[cursorStack.length - 1] ?? '', false)} />

  return (
    <section className="a-page-stack">
      <PageHeader
        eyebrow="Video Tasks"
        title="视频任务"
        description="按用户、项目、路由与状态定位视频生成链路；恢复操作只处理转存、派生资源与结算。"
        secondaryActions={<RefreshIconButton label="手动刷新视频任务" refreshing={refreshing} onClick={() => void load(cursorStack[cursorStack.length - 1] ?? '', false)} />}
      />
      <MetricStrip metrics={metrics} />
      {error ? <InlineFeedback tone="danger" message={error} /> : null}
      {notice ? <InlineFeedback tone="success" message={notice} /> : null}
      <ListPage
        filters={(
          <form onSubmit={submit}>
            <FilterToolbar
              fields={[
                { key: 'task', label: '平台任务 ID', primary: true, control: <AdminSearchInput value={filters.taskId} onValueChange={(taskId) => setFilters({ ...filters, taskId })} placeholder="输入 vtask_… 按回车查询" /> },
                { key: 'user', label: '用户 ID', primary: true, control: <AdminNumberInput mode="integer" value={filters.userId} onValueChange={(userId) => setFilters({ ...filters, userId })} placeholder="用户数字 ID" /> },
                {
                  key: 'status',
                  label: '状态',
                  primary: true,
                  control: (
                    <AdminSelect
                      ariaLabel="视频任务状态"
                      value={filters.status}
                      options={[
                        { value: '', label: '全部状态' },
                        { value: 'queued', label: '排队中' },
                        { value: 'running', label: '执行中' },
                        { value: 'saving', label: '转存中' },
                        { value: 'succeeded', label: '成功' },
                        { value: 'failed', label: '失败' },
                        { value: 'partial', label: '部分成功' },
                        { value: 'cancelled', label: '已取消' },
                      ]}
                      onValueChange={(status) => setFilters({ ...filters, status })}
                    />
                  ),
                },
                {
                  key: 'route',
                  label: '路由模型',
                  primary: true,
                  control: videoRouteList.length ? (
                    <AdminSelect
                      ariaLabel="筛选视频路由模型"
                      value={filters.routeModelId}
                      options={[
                        { value: '', label: '全部视频路由' },
                        ...videoRouteList.map((r) => ({ value: String(r.id), label: `${r.name} (${r.code})` })),
                      ]}
                      onValueChange={(routeModelId) => setFilters({ ...filters, routeModelId })}
                    />
                  ) : (
                    <AdminNumberInput mode="integer" value={filters.routeModelId} onValueChange={(routeModelId) => setFilters({ ...filters, routeModelId })} placeholder="路由编号" />
                  ),
                },
                {
                  key: 'model',
                  label: '真实模型',
                  control: videoRealModels.length ? (
                    <AdminSelect
                      ariaLabel="筛选视频真实模型"
                      value={filters.accountModelId}
                      options={[
                        { value: '', label: '全部真实视频模型' },
                        ...videoRealModels.map((m) => ({ value: m.id, label: m.label })),
                      ]}
                      onValueChange={(accountModelId) => setFilters({ ...filters, accountModelId })}
                    />
                  ) : (
                    <AdminNumberInput mode="integer" value={filters.accountModelId} onValueChange={(accountModelId) => setFilters({ ...filters, accountModelId })} placeholder="模型编号" />
                  ),
                },
                { key: 'provider', label: '厂商任务 ID', control: <AdminSearchInput value={filters.providerTaskId} onValueChange={(providerTaskId) => setFilters({ ...filters, providerTaskId })} placeholder="上游厂商侧任务 ID" /> },
                { key: 'project', label: '项目 ID', control: <AdminSearchInput value={filters.projectId} onValueChange={(projectId) => setFilters({ ...filters, projectId })} placeholder="画布或项目 ID" /> },
              ]}
              actions={<><Button variant="primary" size="sm" type="submit">查询</Button><Button variant="ghost" size="sm" type="button" onClick={() => { setFilters(emptyFilters); setApplied(emptyFilters) }}>重置</Button></>}
              resultSummary={`第 ${page} 页 · 当前 ${rows.length} 条`}
            />
          </form>
        )}
      >
        {!rows.length ? <EmptyBlock variant="inline" title="暂无匹配的视频任务" detail="调整筛选条件，或提交视频生成任务后再查看。" /> : (
          <div className="a-table-wrap">
            <table className="a-table" style={{ minWidth: 1120 }}>
              <thead>
                <tr>
                  <th>任务 / 时间</th>
                  <th>用户</th>
                  <th>路由与执行账号</th>
                  <th>状态</th>
                  <th>结算状态</th>
                  <th className="is-num">实际积分</th>
                  <th>创建时间</th>
                  <th className="is-actions">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const user = users.get(String(row.user_id))
                  const route = routes.get(String(row.route_model_id)) ?? routes.get(row.route_model_code)
                  return (
                    <tr key={row.id} className={selectedID === row.id ? 'is-selected' : undefined} onDoubleClick={() => void selectTask(row.id)}>
                      <td>
                        <div className="lr-cell">
                          <strong style={{ fontFamily: 'var(--font-admin-mono)', fontSize: 12 }}>{row.id}</strong>
                          <span>{formatAdminTaskTime(row.created_at)}</span>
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
                        ) : <span className="lr-cell lr-entity-fallback"><strong style={{ fontFamily: 'var(--font-admin-mono)', fontSize: 12 }}>用户 #{row.user_id}</strong><span>未映射用户</span></span>}
                      </td>
                      <td>
                        {(() => {
                          const accName = row.model_account_name || (row.model_account_id ? accounts.get(String(row.model_account_id))?.name : '')
                          const modelLabel = row.upstream_model_display_name || row.upstream_model_code
                          return (
                            <div className="lr-route">
                              <strong className={route ? undefined : 'lr-entity-fallback'}>{route?.name || row.route_model_code || '未映射路由'}</strong>
                              <span>{modelLabel || row.route_model_code || '—'}{row.resolution ? ` · ${row.resolution}` : ''}{row.duration_seconds ? ` · ${row.duration_seconds}s` : ''}</span>
                              <div className="lr-chain">
                                <span className="a-tag">{row.route_model_code || `路由 #${row.route_model_id}`}</span>
                                <i>→</i>
                                <span className="a-tag">
                                  {accName || '待调度账号'}
                                  {row.model_account_id ? ` #${row.model_account_id}` : ''}
                                </span>
                              </div>
                            </div>
                          )
                        })()}
                      </td>
                      <td><Badge tone={videoTaskStatusTone(row.status)}>{videoTaskStatusLabel(row.status)}</Badge></td>
                      <td><Badge tone={settlementStatusTone(row.settlement_status)}>{settlementStatusLabel(row.settlement_status)}</Badge></td>
                      <td className="is-num">{row.actual_points || '0.00000'}</td>
                      <td className="is-muted">{formatAdminTaskTime(row.created_at)}</td>
                      <td className="is-actions">
                        <div className="a-row-actions">
                          <button className="a-row-btn a-row-btn--primary" type="button" onClick={() => void selectTask(row.id)}>详情</button>
                          <button className="a-icon-btn" type="button" style={{ width: 32, height: 32 }} aria-label="复制任务 ID" title="复制任务 ID" onClick={() => void copy(row.id, '任务 ID')}><Copy className="size-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
          </table>
          </div>
        )}
        <footer className="a-pager">
          <div className="a-pager__info">第 <b>{page}</b> 页 · 本页 <b>{rows.length}</b> 条 · 游标分页</div>
          <div className="a-pager__controls">
            <button className="a-pager__btn" type="button" disabled={pageLoading || !cursorStack.length} onClick={() => { const previous = cursorStack[cursorStack.length - 2] ?? ''; setCursorStack((current) => current.slice(0, -1)); setPageLoading(true); void load(previous, false) }}>‹ 上一页</button>
            <button className="a-pager__btn" type="button" disabled={pageLoading || !nextCursor} onClick={() => { setPageLoading(true); void load(nextCursor, true) }}>下一页 ›</button>
          </div>
          <div className="a-pager__size"><span>每页固定 {PAGE_SIZE} 条</span></div>
        </footer>
      </ListPage>

      {selectedID ? (
        <Drawer
          wide
          title="视频任务详情"
          description={`${selectedID}${selected ? ` · ${selected.route_model_code}` : ''}`}
          onClose={() => { if (!peekUser) closeTask() }}
          headerAside={<>{selected ? <Badge tone={videoTaskStatusTone(selected.status)}>{videoTaskStatusLabel(selected.status)}</Badge> : null}{selected ? <Badge tone={settlementStatusTone(selected.settlement_status)}>{settlementStatusLabel(selected.settlement_status)}</Badge> : null}</>}
          footer={(
            <>
              <button className="a-btn a-btn--sm" type="button" onClick={() => void copy(selectedID, '任务 ID')}>复制任务 ID</button>
              {selected && selected.settlement_status !== 'finalized' && TERMINAL_STATUSES.includes(selected.status) ? <button className="a-btn a-btn--sm" type="button" disabled={recovering === `settlement:${selected.id}`} onClick={() => void retrySettlement(selected.id)}>重新结算</button> : null}
              {selected ? <button className="a-btn a-btn--sm" type="button" disabled={!selected.items.some((item) => typeof item.artifact_snapshot?.processing_job_id === 'string')} onClick={() => { const item = selected.items.find((entry) => typeof entry.artifact_snapshot?.processing_job_id === 'string'); if (item) void retryDerivative(String(item.artifact_snapshot.processing_job_id)) }}>重新处理</button> : null}
              <div className="lr-spacer" />
              <button className="a-btn a-btn--sm a-btn--primary" type="button" onClick={closeTask}>关闭</button>
            </>
          )}
        >
          {copyNotice ? <InlineFeedback tone="success" message={copyNotice} /> : null}
          {notice ? <InlineFeedback tone="success" message={notice} /> : null}
          {recoveryError ? <InlineFeedback tone="danger" message={recoveryError} /> : null}
          {selectedError ? <ErrorBlock message={selectedError} onRetry={() => void selectTask(selectedID)} /> : null}
          {!selected && !selectedError ? <LoadingBlock label="载入任务详情" /> : null}
          {selected ? (
            <>
              <AdminTabs
                ariaLabel="视频任务详情分区"
                className="lr-drawer-tabs"
                value={detailTab}
                onChange={setDetailTab}
                items={[
                  { id: 'overview', label: '概览' },
                  { id: 'results', label: '结果与费用', badge: selected.items.length || undefined },
                  { id: 'pricing', label: '路由与定价快照' },
                ]}
              />
              {detailTab === 'overview' ? <VideoOverview detail={selected} route={routes.get(String(selected.route_model_id)) ?? routes.get(selected.route_model_code)} accounts={accounts} user={users.get(String(selected.user_id))} onPeekUser={setPeekUser} /> : null}
              {detailTab === 'results' ? <VideoResults detail={selected} accounts={accounts} recovering={recovering} onRetryArtifact={retryArtifact} onRetryDerivative={retryDerivative} onCopy={copy} /> : null}
              {detailTab === 'pricing' ? <VideoPricing detail={selected} onCopy={copy} /> : null}
            </>
          ) : null}
        </Drawer>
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
            <div><dt>积分余额</dt><dd><span className="lr-num">{peekUser.balance}</span></dd></div>
            <div><dt>所属分组</dt><dd>{peekUser.group || '未分组'}</dd></div>
            <div><dt>最近活跃</dt><dd>{peekUser.last_seen_at?.slice(0, 16).replace('T', ' ') || '—'}</dd></div>
          </dl>
        </Modal>
      ) : null}
    </section>
  )
}

function VideoOverview({ detail, route, accounts, user, onPeekUser }: { detail: AdminVideoTaskDetail; route?: RouteModel; accounts: Map<string, ModelAccount>; user?: AdminUser; onPeekUser: (user: AdminUser) => void }) {
  const firstAttempt = detail.items.flatMap((it) => it.attempts ?? []).find((a) => a.status === 'succeeded') ?? detail.items.flatMap((it) => it.attempts ?? [])[0]
  const accID = detail.model_account_id || firstAttempt?.model_account_id || 0
  const dirAcc = accID ? accounts.get(String(accID)) : undefined
  const accName = detail.model_account_name || firstAttempt?.model_account_name || dirAcc?.name || firstAttempt?.provider_code || '尚未调度到接入账号'
  const accAdapter = detail.model_account_adapter || firstAttempt?.model_account_adapter || dirAcc?.adapter_type || firstAttempt?.provider_code || ''
  const modelName = detail.upstream_model_display_name || firstAttempt?.account_model_display_name || detail.upstream_model_code || firstAttempt?.model_code || '未记录模型'
  const modelCode = detail.upstream_model_code || firstAttempt?.model_code || ''
  const amID = detail.account_model_id || firstAttempt?.account_model_id || 0

  return (
    <div className="lr-stack">
      {/* Top Execution Chain: Route -> Real Account -> Real Video Model */}
      <section className="td-exec-chain" aria-label="视频调用链路概览" data-video-execution-chain>
        <div className="td-exec-node">
          <span className="td-exec-node__label">① 路由模型</span>
          <strong className="td-exec-node__value">{route?.name || detail.route_model_code || '未映射路由'}</strong>
          <div className="td-exec-node__sub">
            <span>{detail.route_model_code || '—'}</span>
            <span>· 路由 #{detail.route_model_id}</span>
          </div>
        </div>
        <div className="td-exec-node">
          <span className="td-exec-node__label">② 实际调用账号</span>
          <strong className="td-exec-node__value">{accName}</strong>
          <div className="td-exec-node__sub">
            {accAdapter ? <span className="a-tag">{accAdapter}</span> : null}
            {accID ? <span>账号 #{accID}</span> : <span>未调度</span>}
          </div>
        </div>
        <div className="td-exec-node">
          <span className="td-exec-node__label">③ 实际调用模型</span>
          <strong className="td-exec-node__value">{modelName}</strong>
          <div className="td-exec-node__sub">
            <span>{modelCode || '—'}</span>
            {amID ? <span>· 模型 #{amID}</span> : null}
          </div>
        </div>
      </section>

      <div className="vt-summary">
        <div><span>预计积分</span><b>{detail.estimated_points}</b></div>
        <div><span>已预留</span><b>{detail.reserved_points}</b></div>
        <div><span>实际积分</span><b>{detail.actual_points === '0.00000' ? '待完成' : detail.actual_points}</b></div>
        <div><span>结算状态</span><b style={{ fontSize: 13, color: 'var(--a-ink)' }}>{settlementStatusLabel(detail.settlement_status)}</b></div>
      </div>

      <div className="lr-detail-grid lr-detail-grid--2">
        <section className="td-section">
          <div className="td-section__head">
            <span className="td-section__label">归属用户与时间线</span>
            <span className="td-section__pill">{detail.source_channel || 'web'}</span>
          </div>
          <dl className="a-kv" style={{ marginTop: 0 }}>
            <div><dt>用户</dt><dd>{user ? (
              <button className="a-cell-entity" type="button" onClick={() => onPeekUser(user)}>
                <span className="a-cell-entity__avatar" style={{ width: 24, height: 24, borderRadius: 6, fontSize: 9 }}>{avatarText(user)}</span>
                <span className="a-cell-entity__copy">
                  <span className="a-cell-entity__name" style={{ fontSize: 12.5 }}>{user.display_name || user.nickname || user.email}</span>
                  <span className="a-cell-entity__meta">{user.email}</span>
                </span>
              </button>
            ) : <span className="lr-entity-fallback">用户 #{detail.user_id}</span>}</dd></div>
            <div><dt>项目 ID</dt><dd><span className="a-mono" style={{ fontSize: 11.5 }}>{detail.project_id || '—'}</span></dd></div>
            <div><dt>创建时间</dt><dd>{formatAdminTaskTime(detail.created_at)}</dd></div>
            <div><dt>执行起止</dt><dd>{formatAdminTaskTime(detail.started_at ?? undefined)} → {formatAdminTaskTime(detail.finished_at ?? undefined)}</dd></div>
            <div><dt>最后更新</dt><dd>{formatAdminTaskTime(detail.updated_at)}</dd></div>
          </dl>
        </section>

        <section className="td-section">
          <div className="td-section__head">
            <span className="td-section__label">执行状态与上游映射</span>
            <Badge tone={videoTaskStatusTone(detail.status)}>{videoTaskStatusLabel(detail.status)}</Badge>
          </div>
          <dl className="a-kv" style={{ marginTop: 0 }}>
            <div><dt>接入账号</dt><dd><strong>{accName}</strong>{accAdapter ? <span className="a-tag">{accAdapter}</span> : null}{accID ? <span className="a-hint">#{accID}</span> : null}</dd></div>
            <div><dt>真实模型</dt><dd><strong>{modelName}</strong>{modelCode ? <span className="a-tag">{modelCode}</span> : null}</dd></div>
            <div><dt>路由模型</dt><dd>{route?.name || detail.route_model_code} <span className="a-tag">{detail.route_model_code}</span></dd></div>
            <div><dt>结算状态</dt><dd><Badge tone={settlementStatusTone(detail.settlement_status)}>{settlementStatusLabel(detail.settlement_status)}</Badge></dd></div>
            <div><dt>产出结果</dt><dd>{detail.items.length} 个视频结果（详情见「结果与费用」）</dd></div>
          </dl>
        </section>
      </div>

      <section className="td-section cr-prompt-section">
        <div className="td-section__head">
          <span className="td-section__label">生成参数与提示词</span>
          <span className="td-section__pill">{videoTaskTypeLabel(detail.task_type)}</span>
        </div>
        <div className="td-param-chips">
          <span className="td-param-chip"><span>任务类型</span><strong>{videoTaskTypeLabel(detail.task_type)}</strong></span>
          <span className="td-param-chip"><span>分辨率</span><strong>{detail.resolution || '—'}</strong></span>
          <span className="td-param-chip"><span>画幅比例</span><strong>{detail.aspect_ratio || '—'}</strong></span>
          <span className="td-param-chip"><span>时长</span><strong>{detail.duration_seconds ? `${detail.duration_seconds}s` : '—'}</strong></span>
          <span className="td-param-chip"><span>音轨</span><strong>{detail.generate_audio ? '有声' : '静音'}</strong></span>
          <span className="td-param-chip"><span>产出</span><strong>{detail.success_output_count ?? 0} / {detail.requested_output_count ?? detail.items.length} 条</strong></span>
        </div>
        <div className={cn('lr-prompt', !detail.prompt && 'cr-prompt--empty')}>
          {detail.prompt || '未记录视频提示词。'}
        </div>
      </section>

      <div className="a-banner a-banner--info"><span>i</span><div><strong style={{ fontSize: 13 }}>恢复操作只处理转存与派生资源</strong><div className="a-hint">重新转存、重新处理、重新结算都不会请求模型重新生成，也不会重复扣费。</div></div></div>
    </div>
  )
}

function VideoResults({ detail, accounts, recovering, onRetryArtifact, onRetryDerivative, onCopy }: {
  detail: AdminVideoTaskDetail
  accounts: Map<string, ModelAccount>
  recovering: string | null
  onRetryArtifact: (taskId: string, itemId: string) => void
  onRetryDerivative: (jobId: string) => void
  onCopy: (value: string, label: string) => void
}) {
  if (!detail.items.length) return <EmptyBlock variant="inline" title="暂无结果" detail="任务尚未生成结果，或结果已被清理。" />
  return (
    <div className="lr-stack--sm">
      {detail.items.map((item) => {
        const failed = item.status === 'failed' || Boolean(item.error_code)
        const attempts = Array.isArray(item.attempts) ? item.attempts : []
        const jobID = typeof item.artifact_snapshot?.processing_job_id === 'string' ? String(item.artifact_snapshot.processing_job_id) : ''
        return (
          <article key={item.id} className={cn('lr-video-result', failed && 'lr-video-result--failed')}>
            <div className="lr-video-result__media">{item.result_asset_id ? `资产 ${item.result_asset_id}` : '暂无转存产物'}</div>
            <div className="lr-video-result__meta">
              <div className="lr-row" style={{ justifyContent: 'space-between' }}>
                <strong>结果 {item.ordinal + 1} · {item.stage}</strong>
                <Badge tone={item.status === 'succeeded' ? 'success' : item.status === 'failed' ? 'danger' : 'warning'}>{videoItemStatusLabel(item.status)}</Badge>
              </div>
              <div className="lr-video-result__row">
                <span className="a-badge">结果费用 {item.actual_points}</span>
                <span className="a-badge">上游成本 {item.provider_cost}</span>
                {item.result_asset_id ? <span className="a-badge">产物 {item.result_asset_id}</span> : null}
              </div>
              <dl className="a-kv">
                <div><dt>结算积分</dt><dd>{item.actual_points} · {detail.settlement_status === 'finalized' ? '已结算' : '待结算'}</dd></div>
                <div><dt>尝试次数</dt><dd>{attempts.length}</dd></div>
                <div><dt>错误</dt><dd className={item.error_code ? 'lr-neg' : undefined}>{item.error_code || item.error_message || '—'}</dd></div>
              </dl>
              {attempts.length ? (
                <div className="lr-stack--sm">
                  {attempts.map((attempt) => {
                    const dirAcc = attempt.model_account_id ? accounts.get(String(attempt.model_account_id)) : undefined
                    const accName = attempt.model_account_name || dirAcc?.name || attempt.provider_code
                    const adapter = attempt.model_account_adapter || dirAcc?.adapter_type || attempt.provider_code
                    const modelLabel = attempt.account_model_display_name || attempt.model_code
                    return (
                      <div key={attempt.id} className="td-section" style={{ padding: 12 }}>
                        <div className="td-section__head">
                          <strong style={{ fontSize: 12.5 }}>尝试 {attempt.attempt_no} · {accName} / {modelLabel}</strong>
                          <Badge tone={attempt.status === 'succeeded' ? 'success' : attempt.status === 'failed' ? 'danger' : 'warning'}>
                            {attempt.status} · provider_cost {attempt.provider_cost}
                          </Badge>
                        </div>
                        <dl className="a-kv" style={{ marginTop: 0 }}>
                          <div><dt>接入账号</dt><dd><strong>{accName}</strong>{adapter ? <span className="a-tag">{adapter}</span> : null}{attempt.model_account_id ? <span className="a-hint">账号 #{attempt.model_account_id}</span> : null}</dd></div>
                          <div><dt>真实模型</dt><dd><strong>{modelLabel}</strong>{attempt.model_code && attempt.model_code !== modelLabel ? <span className="a-tag">{attempt.model_code}</span> : null}{attempt.account_model_id ? <span className="a-hint">模型 #{attempt.account_model_id}</span> : null}</dd></div>
                          {attempt.provider_job_id ? <div><dt>厂商任务 ID</dt><dd><span className="a-mono" style={{ fontSize: 11.5 }}>{attempt.provider_job_id}</span></dd></div> : null}
                          <div><dt>执行时间</dt><dd>{formatAdminTaskTime(attempt.started_at)} → {formatAdminTaskTime(attempt.finished_at)}</dd></div>
                          {attempt.error_code || attempt.error_message ? <div><dt>上游错误</dt><dd className="lr-neg">{[attempt.error_category, attempt.error_code, attempt.error_message].filter(Boolean).join(' · ')}</dd></div> : null}
                        </dl>
                        <pre className="lr-json" style={{ marginTop: 4 }}>usage_normalized {JSON.stringify(attempt.usage_normalized, null, 2)}{`\n`}cost_snapshot {JSON.stringify(attempt.cost_snapshot, null, 2)}</pre>
                      </div>
                    )
                  })}
                </div>
              ) : <p className="a-hint">暂无调用尝试（任务尚未提交到上游或已被取消）。</p>}
              <div className="a-row-actions" style={{ justifyContent: 'flex-start' }}>
                <button className="a-row-btn a-row-btn--primary" type="button" disabled={recovering === item.id} onClick={() => onRetryArtifact(detail.id, item.id)}>重新转存</button>
                {jobID ? <button className="a-row-btn" type="button" disabled={recovering === jobID} onClick={() => onRetryDerivative(jobID)}>重新处理</button> : null}
                {item.result_asset_id ? <button className="a-row-btn" type="button" onClick={() => void onCopy(String(item.result_asset_id), '产物 ID')}>复制产物 ID</button> : null}
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}

function videoTaskTypeLabel(taskType?: string) {
  switch (taskType) {
    case 'text_to_video':
      return '文生视频'
    case 'image_to_video':
      return '首帧图生视频'
    case 'first_last_frame':
    case 'first_last_frame_to_video':
      return '首尾帧生视频'
    case 'reference_to_video':
    case 'reference_video':
      return '多图参考生视频'
    case 'video_edit':
      return '视频编辑'
    default:
      return taskType || '视频生成'
  }
}

function VideoPricing({ detail, onCopy }: { detail: AdminVideoTaskDetail; onCopy: (value: string, label: string) => void }) {
  const pricing = stableJson(detail.pricing_snapshot ?? {})
  const routing = stableJson(detail.routing_snapshot ?? {})
  return (
    <div className="lr-stack--sm">
      <div className="a-section-title" style={{ margin: 0 }}><h2>定价快照</h2><button className="a-row-btn" type="button" onClick={() => void onCopy(pricing, '定价快照')}>复制 JSON</button></div>
      <pre className="lr-snapshot">{pricing}</pre>
      <div className="a-section-title" style={{ margin: 0 }}><h2>路由快照</h2><button className="a-row-btn" type="button" onClick={() => void onCopy(routing, '路由快照')}>复制 JSON</button></div>
      <pre className="lr-snapshot">{routing}</pre>
    </div>
  )
}

function videoTaskStatusLabel(status: string) {
  if (status === 'queued') return '排队中'
  if (status === 'running') return '执行中'
  if (status === 'saving') return '转存中'
  if (status === 'succeeded') return '成功'
  if (status === 'partial') return '部分成功'
  if (status === 'failed') return '失败'
  if (status === 'cancelled' || status === 'canceled') return '已取消'
  return status || '未知状态'
}

function videoTaskStatusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'primary' {
  if (status === 'succeeded') return 'success'
  if (status === 'failed') return 'danger'
  if (status === 'partial') return 'warning'
  if (status === 'running' || status === 'saving') return 'primary'
  if (status === 'queued') return 'warning'
  return 'neutral'
}

function videoItemStatusLabel(status: string) {
  if (status === 'succeeded') return '成功'
  if (status === 'failed') return '失败'
  if (status === 'processing' || status === 'saving') return '转存中'
  if (status === 'queued') return '排队中'
  if (status === 'cancelled' || status === 'canceled') return '已取消'
  return status || '未知状态'
}

function settlementStatusLabel(status: string) {
  if (status === 'reserved') return '已预留'
  if (status === 'settled' || status === 'finalized') return '已结算'
  if (status === 'refund_pending') return '待退款'
  if (status === 'refunded') return '已退回'
  if (status === 'failed') return '结算失败'
  return status || '未知状态'
}

function settlementStatusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' | 'primary' {
  if (status === 'settled' || status === 'finalized' || status === 'refunded') return 'success'
  if (status === 'refund_pending') return 'warning'
  if (status === 'failed') return 'danger'
  if (status === 'reserved') return 'primary'
  return 'neutral'
}

function numeric(value?: string | null) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function stableJson(value: Record<string, unknown>) {
  try {
    return JSON.stringify(value ?? {}, null, 2)
  } catch {
    return '{}'
  }
}

function formatAdminTaskTime(value?: string) {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(date)
}

function avatarText(user: AdminUser) {
  return (user.display_name || user.nickname || user.email || '?').trim().slice(0, 1).toUpperCase()
}