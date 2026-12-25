import React, { useState } from 'react'
import {
  ChartLineUp,
  CheckCircle,
  CreditCard,
  GearSix,
  GitBranch,
  Moon,
  PaperPlaneRight,
  PencilSimple,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Ticket,
  Users,
  WarningCircle,
} from '@phosphor-icons/react'
import { CountUpNumber } from '../components/reactbits'
import { AdminModule, formatCredits } from '../data/mockData'
import { PrismBrandMark } from '../user/LandingAndAuth'
import {
  AdminBadge,
  AdminButton,
  AdminCheckboxChip,
  AdminDataTable,
  AdminDrawer,
  AdminField,
  AdminFormGrid,
  AdminInlineActionField,
  AdminInput,
  AdminSelect,
  AdminSwitch,
} from './AdminPrimitives'

interface ProviderInstanceRow {
  id: string
  code: string
  name: string
  driver: string
  weight: number
  dailyLimitCny: number
  methods: string[]
  enabled: boolean
}

const INITIAL_INSTANCES: ProviderInstanceRow[] = [
  {
    id: 'inst-stripe-hk',
    code: 'stripe_enterprise_hk',
    name: 'Stripe 亚太企业直连通道',
    driver: 'stripe_checkout_v3',
    weight: 80,
    dailyLimitCny: 250000,
    methods: ['Visa / Mastercard', 'Apple Pay', 'Alipay Global'],
    enabled: true,
  },
  {
    id: 'inst-alipay-cn',
    code: 'alipay_openapi_main',
    name: '支付宝当面付与电脑网站主实例',
    driver: 'alipay_rsa2',
    weight: 100,
    dailyLimitCny: 500000,
    methods: ['支付宝扫码', '花呗分期'],
    enabled: true,
  },
  {
    id: 'inst-epay-backup',
    code: 'wechat_native_backup',
    name: '微信支付 Native 灾备通道',
    driver: 'wechatpay_v3',
    weight: 40,
    dailyLimitCny: 100000,
    methods: ['微信扫码'],
    enabled: false,
  },
]

const IMAGE_ROUTES = [
  {
    id: 'rt-img-1',
    alias: 'seedream-5-pro',
    displayName: '即梦 Seedream 5.0 旗舰组',
    candidates: 'volc-ark-01 (主 70%) · volc-ark-02 (备 30%)',
    pixelRange: '262,144 – 16,777,216 px (512² – 4096²)',
    unitPrice: '18 – 36 积分 / 张',
    healthy: true,
  },
  {
    id: 'rt-img-2',
    alias: 'flux-1-ultra',
    displayName: 'Flux.1 Pro Ultra 光学组',
    candidates: 'bfl-direct-eu (主 100%) · fal-backup (熔断接管)',
    pixelRange: '1,048,576 – 14,745,600 px (1024² – 3840²)',
    unitPrice: '24 积分 / 张',
    healthy: true,
  },
  {
    id: 'rt-img-3',
    alias: 'gpt-image-1-5',
    displayName: 'GPT-Image 1.5 图层精修组',
    candidates: 'azure-eastus2-ent (主 100%)',
    pixelRange: '1,048,576 – 2,359,296 px (1024² – 1536×1536)',
    unitPrice: '32 积分 / 张',
    healthy: true,
  },
]

const VIDEO_ROUTES = [
  {
    id: 'rt-vid-1',
    alias: 'seedance-2-5-director',
    displayName: 'Seedance 2.5 首尾帧导演视频组',
    candidates: 'volc-video-cluster-a (主 80%) · volc-video-b (备 20%)',
    pixelRange: '720P / 1080P · 24–60fps (4s–10s)',
    unitPrice: '145 积分 / 6秒',
    healthy: true,
  },
  {
    id: 'rt-vid-2',
    alias: 'kling-2-master',
    displayName: '可灵 Kling 2.0 大师长镜头组',
    candidates: 'kuaishou-ent-01 (主 100%)',
    pixelRange: '720P / 1080P · 30fps (5s–10s)',
    unitPrice: '180 积分 / 8秒',
    healthy: true,
  },
]

export function AdminConsoleView({
  onSwitchToUser,
  onNotify,
}: {
  onSwitchToUser: () => void
  onNotify: (msg: string) => void
}) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [activeModule, setActiveModule] = useState<AdminModule>('cashier')

  // Cashier & Provider Instance Drawer State (Showcases unified 3-section aligned form!)
  const [instances, setInstances] = useState(INITIAL_INSTANCES)
  const [editingInstance, setEditingInstance] =
    useState<ProviderInstanceRow | null>(null)
  const [webhookPayloadOpen, setWebhookPayloadOpen] = useState(false)

  // Routing State (Strictly isolated Image vs Video tabs — zero stale route bleed!)
  const [routeMediaTab, setRouteMediaTab] = useState<'image' | 'video'>('image')
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false)
  const [stackedModelDrawerOpen, setStackedModelDrawerOpen] = useState(false)

  // Redeem Codes State (Accurate `used >= quota -> 已核销` sync!)
  const [redeemCodes, setRedeemCodes] = useState([
    {
      code: 'MKPRISM-2026-VIP88',
      points: 5000,
      used: 1,
      quota: 1,
      batch: '内测导演邀约批次',
    },
    {
      code: 'MKSTUDIO-OPEN-2026',
      points: 1200,
      used: 50,
      quota: 50,
      batch: '官网公测体验批次',
    },
    {
      code: 'MKTEAM-DESIGN-900A',
      points: 10000,
      used: 12,
      quota: 30,
      batch: '合作工作室专享批次',
    },
  ])

  // System Settings State (Interactive SMTP inline button alignment validation demo!)
  const [smtpHost, setSmtpHost] = useState('smtp.feishu.cn')
  const [smtpPort, setSmtpPort] = useState('465')
  const [smtpSecurity, setSmtpSecurity] = useState('ssl_tls')
  const [testRecipient, setTestRecipient] = useState('')
  const [testEmailError, setTestEmailError] = useState<string | null>(
    '请填写有效的测试收件邮箱（注意观察右侧「发送测试邮件」按钮依然与输入框保持完美水平对齐）'
  )
  const [storageDrawerOpen, setStorageDrawerOpen] = useState(false)
  const [storageDriver, setStorageDriver] = useState('s3_r2')
  const [storageDefault, setStorageDefault] = useState(true)

  const navGroups: {
    group: string
    items: { id: AdminModule; label: string; icon: React.ReactNode; badge?: string }[]
  }[] = [
    {
      group: '可观测与总览',
      items: [
        {
          id: 'overview',
          label: '运营总览与运行监控',
          icon: <ChartLineUp size={16} />,
        },
      ],
    },
    {
      group: '商业化与表单重构示范',
      items: [
        {
          id: 'cashier',
          label: '收银台与渠道实例',
          icon: <CreditCard size={16} />,
          badge: '表单示范',
        },
        {
          id: 'users-commerce',
          label: '用户、订单与兑换码',
          icon: <Users size={16} />,
        },
      ],
    },
    {
      group: '模型调度与系统配置',
      items: [
        {
          id: 'routing',
          label: '模型账号与智能路由',
          icon: <GitBranch size={16} />,
        },
        {
          id: 'settings',
          label: '系统与安全设置',
          icon: <GearSix size={16} />,
          badge: '对齐校验',
        },
      ],
    },
  ]

  const redeemedTotal = redeemCodes.filter((c) => c.used >= c.quota).length

  const handleSendTestEmail = () => {
    if (
      !testRecipient.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testRecipient.trim())
    ) {
      setTestEmailError('请输入合法的管理员收件邮箱地址，如 ops@mikiko.studio')
      return
    }
    setTestEmailError(null)
    onNotify(`已成功向 ${testRecipient.trim()} 投递 SMTP 连通性验证邮件`)
  }

  return (
    <div
      className={`${
        theme === 'dark' ? 'admin-theme-dark' : 'admin-theme-light'
      } flex min-h-[100dvh] bg-[var(--adm-bg)] text-[var(--adm-text)] transition-colors duration-200`}
    >
      {/* ====================================================================
       * LEFT SIDEBAR (Clean single admin identity footer, uniform 16px icons)
       * ================================================================== */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[var(--adm-border)] bg-[var(--adm-surface)] p-4 lg:flex">
        <div className="space-y-6">
          <div className="flex items-center justify-between px-2 pt-1">
            {theme === 'dark' ? (
              <PrismBrandMark size="sm" subtitle="TITANIUM OPS LEDGER" />
            ) : (
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 font-bold text-white shadow-sm">
                  M
                </div>
                <div className="leading-none">
                  <div className="text-sm font-bold text-slate-900">
                    Mikiko Console
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-500">
                    TITANIUM OPS LEDGER
                  </div>
                </div>
              </div>
            )}
          </div>

          <nav className="space-y-5">
            {navGroups.map((g) => (
              <div key={g.group} className="space-y-1">
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-[var(--adm-text-muted)]">
                  {g.group}
                </div>
                {g.items.map((item) => {
                  const active = activeModule === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveModule(item.id)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                        active
                          ? 'bg-[var(--adm-accent-soft)] text-[var(--adm-accent)]'
                          : 'text-[var(--adm-text-secondary)] hover:bg-[var(--adm-surface-hover)] hover:text-[var(--adm-text)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <span className="shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge && (
                        <span className="rounded bg-[var(--adm-accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--adm-accent)]">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>
        </div>

        {/* Clean Single-Line Admin Identity Card (Fixes duplicated stacked email bug!) */}
        <div className="space-y-2.5 border-t border-[var(--adm-border)] pt-3">
          <div className="flex items-center justify-between rounded-xl border border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] px-3 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--adm-text)]">
                fatballfish@163.com
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--adm-accent)]">
                SUPER_ADMIN · RBAC 已审计
              </div>
            </div>
            <ShieldCheck size={16} className="shrink-0 text-emerald-500" />
          </div>
          <AdminButton
            variant="secondary"
            className="w-full"
            onClick={onSwitchToUser}
          >
            ← 切回用户端创作平台
          </AdminButton>
        </div>
      </aside>

      {/* ====================================================================
       * MAIN ADMIN WORKSPACE
       * ================================================================== */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Command Header */}
        <header className="sticky top-10 z-30 flex h-14 items-center justify-between gap-4 border-b border-[var(--adm-border)] bg-[var(--adm-surface)]/90 px-6 backdrop-blur-md">
          <div className="flex items-center gap-2 overflow-x-auto lg:hidden">
            {navGroups
              .flatMap((g) => g.items)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveModule(item.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    activeModule === item.id
                      ? 'bg-[var(--adm-accent)] text-white'
                      : 'text-[var(--adm-text-secondary)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
          </div>

          <div className="hidden items-center gap-2 text-xs text-[var(--adm-text-secondary)] lg:flex">
            <span>管理控制台</span>
            <span>/</span>
            <span className="font-semibold text-[var(--adm-text)]">
              {
                navGroups
                  .flatMap((g) => g.items)
                  .find((i) => i.id === activeModule)?.label
              }
            </span>
            <span className="ml-2 rounded-md border border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] px-2 py-0.5 text-[11px]">
              鼠标悬停任意 <strong className="text-[var(--adm-accent)]">ⓘ</strong>{' '}
              图标体验明暗自适应高对比气泡
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <AdminButton
              variant="secondary"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              icon={
                theme === 'dark' ? (
                  <Sun size={15} className="text-amber-400" />
                ) : (
                  <Moon size={15} className="text-blue-600" />
                )
              }
            >
              {theme === 'dark' ? '切换钛白亮色主题' : '切换石墨暗色主题'}
            </AdminButton>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-6">
          {/* ================================================================
           * MODULE 1: OVERVIEW & RUNTIME TELEMETRY
           * ============================================================== */}
          {activeModule === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-bold text-[var(--adm-text)]">
                  运营总览与集群实时遥测
                </h1>
                <p className="mt-1 text-xs text-[var(--adm-text-secondary)]">
                  全站指标统一采用等宽数字（Tabular Nums），智能区分 SSE 长连接流与常规 REST 接口耗时。
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    label: '24h 多模态生成吞吐',
                    val: 18420,
                    suffix: ' 次',
                    delta: '+14.8% 较昨日',
                  },
                  {
                    label: '今日结算算力积分',
                    val: 642800,
                    suffix: ' 积分',
                    delta: '折合 ¥6,428.00',
                  },
                  {
                    label: '主路由一次成功率',
                    val: 99.62,
                    decimals: 2,
                    suffix: '%',
                    delta: '自动故障转移 19 次',
                  },
                  {
                    label: '集群在线 Worker 节点',
                    val: 12,
                    suffix: ' / 12 健康',
                    delta: '队列积压 0 任务',
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-[var(--adm-border)] bg-[var(--adm-surface)] p-4"
                  >
                    <div className="text-xs text-[var(--adm-text-secondary)]">
                      {kpi.label}
                    </div>
                    <div className="mt-2 text-2xl font-bold text-[var(--adm-text)]">
                      <CountUpNumber
                        value={kpi.val}
                        decimals={kpi.decimals ?? 0}
                        suffix={kpi.suffix}
                      />
                    </div>
                    <div className="mt-1.5 text-[11px] text-emerald-500">
                      {kpi.delta}
                    </div>
                  </div>
                ))}
              </div>

              <AdminDataTable
                rowKey={(r) => r.endpoint}
                columns={[
                  {
                    key: 'endpoint',
                    header: '监控端点 / 逻辑节点',
                    width: '36%',
                    render: (r) => (
                      <code className="font-mono text-xs text-[var(--adm-text)]">
                        {r.endpoint}
                      </code>
                    ),
                  },
                  {
                    key: 'type',
                    header: '协议类型',
                    width: '18%',
                    render: (r) => <AdminBadge tone="info">{r.proto}</AdminBadge>,
                  },
                  {
                    key: 'p95',
                    header: 'P95 响应/驻留',
                    width: '18%',
                    render: (r) => (
                      <span className="tabular-nums font-mono text-xs">
                        {r.p95}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: '健康判定（已消除 SSE 误报）',
                    width: '28%',
                    render: (r) => (
                      <AdminBadge tone="success">
                        <CheckCircle size={12} weight="fill" /> {r.status}
                      </AdminBadge>
                    ),
                  },
                ]}
                rows={[
                  {
                    endpoint: 'POST /api/open/v1/images/generations',
                    proto: 'REST 同步网关',
                    p95: '184 ms',
                    status: '健康 · 正常响应',
                  },
                  {
                    endpoint: 'GET /api/agent/video/v1/tasks/events',
                    proto: 'SSE 事件流订阅',
                    p95: '10.00 s (心跳窗口)',
                    status: '长连接流正常（非延迟异常）',
                  },
                  {
                    endpoint: 'node-worker-prod-ap-east-01',
                    proto: 'Go Async Worker',
                    p95: '14 ms (Redis RTT)',
                    status: '并发槽位 18 / 64',
                  },
                ]}
              />
            </div>
          )}

          {/* ================================================================
           * MODULE 2: CASHIER & UNIFIED PROVIDER INSTANCE FORM SHOWCASE
           * ============================================================== */}
          {activeModule === 'cashier' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-[var(--adm-text)]">
                    收银台配置与支付渠道实例
                  </h1>
                  <p className="mt-1 text-xs text-[var(--adm-text-secondary)]">
                    彻底重构旧版 1,938 行混搭页面：点击任意「编辑实例」抽屉查看上下完全统一、并排严格对齐、按钮高对比的标准表单。
                  </p>
                </div>
                <AdminButton
                  variant="primary"
                  icon={<Plus size={15} weight="bold" />}
                  onClick={() =>
                    setEditingInstance({
                      id: `inst-${Date.now()}`,
                      code: 'stripe_us_direct',
                      name: 'Stripe 北美企业收单实例',
                      driver: 'stripe_checkout_v3',
                      weight: 60,
                      dailyLimitCny: 150000,
                      methods: ['Visa / Mastercard', 'Apple Pay'],
                      enabled: true,
                    })
                  }
                >
                  新增支付渠道实例
                </AdminButton>
              </div>

              {/* Clean Registration Bonus Card (Compact Switches instead of stretched 100% checkboxes!) */}
              <div className="rounded-xl border border-[var(--adm-border)] bg-[var(--adm-surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--adm-border)] pb-3.5">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--adm-text)]">
                      新客注册体验金与汇率基准
                    </h2>
                    <p className="text-xs text-[var(--adm-text-secondary)]">
                      所有开关与复选框均为自适应紧凑控件，杜绝被全局 `input` 样式拉伸成整行长条。
                    </p>
                  </div>
                  <div className="flex items-center gap-5">
                    <AdminSwitch
                      checked={true}
                      onChange={() => {}}
                      label="启用注册体验额度"
                    />
                    <AdminSwitch
                      checked={true}
                      onChange={() => {}}
                      label="同设备指纹仅限领一次"
                    />
                  </div>
                </div>

                <AdminFormGrid cols={3}>
                  <AdminField
                    label="基准法币汇率 (1 CNY 兑换积分)"
                    required
                    tooltip="决定充值套餐与自定义金额订单的基准积分折算比例，修改后对新创建订单即时生效。"
                    hint="当前 1 元人民币 = 100 积分（即 1 银币）"
                  >
                    <AdminInput defaultValue="100" />
                  </AdminField>
                  <AdminField
                    label="新客首登赠送积分"
                    required
                    tooltip="新邮箱首次通过验证码自动注册后直接写入积分账本的体验额度。"
                  >
                    <AdminInput defaultValue="200" />
                  </AdminField>
                  <AdminField label="未支付订单自动关单时长">
                    <AdminSelect
                      value="15m"
                      onChange={() => {}}
                      options={[
                        { value: '15m', label: '15 分钟后自动释放' },
                        { value: '30m', label: '30 分钟后自动释放' },
                        { value: '60m', label: '60 分钟后自动释放' },
                      ]}
                    />
                  </AdminField>
                </AdminFormGrid>
              </div>

              <AdminDataTable
                rowKey={(r) => r.id}
                columns={[
                  {
                    key: 'name',
                    header: '渠道实例名称 / 实例代码',
                    width: '28%',
                    render: (r) => (
                      <div>
                        <div className="font-semibold text-[var(--adm-text)]">
                          {r.name}
                        </div>
                        <code className="font-mono text-[11.5px] text-[var(--adm-text-muted)]">
                          {r.code}
                        </code>
                      </div>
                    ),
                  },
                  {
                    key: 'methods',
                    header: '支持支付方式',
                    width: '28%',
                    render: (r) => (
                      <div className="flex flex-wrap gap-1.5">
                        {r.methods.map((m) => (
                          <AdminBadge key={m}>{m}</AdminBadge>
                        ))}
                      </div>
                    ),
                  },
                  {
                    key: 'limit',
                    header: '权重 / 单日限额',
                    width: '20%',
                    render: (r) => (
                      <span className="tabular-nums font-mono text-xs">
                        权重 {r.weight} · ¥{r.dailyLimitCny.toLocaleString('en-US')}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: '启用状态',
                    width: '12%',
                    render: (r) =>
                      r.enabled ? (
                        <AdminBadge tone="success">已启用</AdminBadge>
                      ) : (
                        <AdminBadge tone="neutral">已停用</AdminBadge>
                      ),
                  },
                  {
                    key: 'actions',
                    header: '操作',
                    width: '12%',
                    align: 'right',
                    render: (r) => (
                      <div className="inline-flex items-center gap-1.5">
                        <AdminButton
                          variant="secondary"
                          icon={<PencilSimple size={14} />}
                          onClick={() => setEditingInstance(r)}
                        >
                          编辑实例
                        </AdminButton>
                      </div>
                    ),
                  },
                ]}
                rows={instances}
              />

              {/* Clean Full-Width Expandable Webhook Payload Card (Fixes cramped 220px col-1 bug!) */}
              <div className="rounded-xl border border-[var(--adm-border)] bg-[var(--adm-surface)] p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-xs">
                    <AdminBadge tone="success">已验签处理</AdminBadge>
                    <code className="font-mono text-[var(--adm-text)]">
                      evt_stripe_01JFM9WEBHOOK882
                    </code>
                    <span className="text-[var(--adm-text-muted)]">
                      checkout.session.completed · ¥198.00 → 24,000 积分
                    </span>
                  </div>
                  <AdminButton
                    variant="ghost"
                    onClick={() => setWebhookPayloadOpen((v) => !v)}
                  >
                    {webhookPayloadOpen ? '收起回调报文' : '展开完整 JSON 报文'}
                  </AdminButton>
                </div>
                {webhookPayloadOpen && (
                  <pre className="mt-3 overflow-x-auto rounded-lg border border-[var(--adm-border)] bg-[var(--adm-bg)] p-3.5 font-mono text-xs text-[var(--adm-text-secondary)]">
                    <code>{`{
  "event_id": "evt_stripe_01JFM9WEBHOOK882",
  "provider": "stripe_enterprise_hk",
  "order_no": "ORD2026122200419",
  "amount_cny": 198.00,
  "credited_points": 24000,
  "signature_verified": true
}`}</code>
                  </pre>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
           * MODULE 3: MODEL ACCOUNTS & ISOLATED ROUTING PRICING MATRIX
           * ============================================================== */}
          {activeModule === 'routing' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-[var(--adm-text)]">
                    模型接入账号与智能路由定价矩阵
                  </h1>
                  <p className="mt-1 text-xs text-[var(--adm-text-secondary)]">
                    严格隔离「图像路由」与「视频路由」数据源（切换 Tab 绝不残留异构路由），像素计费区间完整格式化无 `undefined`。
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="inline-flex rounded-lg border border-[var(--adm-border)] bg-[var(--adm-surface)] p-1">
                    {(
                      [
                        { id: 'image', label: '图像路由集群 (3)' },
                        { id: 'video', label: '视频路由集群 (2)' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setRouteMediaTab(t.id)}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                          routeMediaTab === t.id
                            ? 'bg-[var(--adm-accent)] text-white'
                            : 'text-[var(--adm-text-secondary)] hover:text-[var(--adm-text)]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <AdminButton
                    variant="primary"
                    icon={<SlidersHorizontal size={15} />}
                    onClick={() => setAccountDrawerOpen(true)}
                  >
                    配置接入账号与叠层模型
                  </AdminButton>
                </div>
              </div>

              <AdminDataTable
                rowKey={(r) => r.id}
                columns={[
                  {
                    key: 'alias',
                    header: '对外路由标识 / 展示名称',
                    width: '26%',
                    render: (r) => (
                      <div>
                        <div className="font-semibold text-[var(--adm-text)]">
                          {r.displayName}
                        </div>
                        <code className="font-mono text-[11.5px] text-[var(--adm-accent)]">
                          {r.alias}
                        </code>
                      </div>
                    ),
                  },
                  {
                    key: 'candidates',
                    header: '主备上游账号权重调度',
                    width: '30%',
                    render: (r) => (
                      <span className="text-xs text-[var(--adm-text-secondary)]">
                        {r.candidates}
                      </span>
                    ),
                  },
                  {
                    key: 'range',
                    header: '共同支持规格 / 像素范围',
                    width: '24%',
                    render: (r) => (
                      <span className="tabular-nums font-mono text-xs text-[var(--adm-text)]">
                        {r.pixelRange}
                      </span>
                    ),
                  },
                  {
                    key: 'price',
                    header: '阶梯算力单价',
                    width: '20%',
                    align: 'right',
                    render: (r) => (
                      <AdminBadge tone="success">{r.unitPrice}</AdminBadge>
                    ),
                  },
                ]}
                rows={routeMediaTab === 'image' ? IMAGE_ROUTES : VIDEO_ROUTES}
              />
            </div>
          )}

          {/* ================================================================
           * MODULE 4: USERS, ORDERS & ACCURATE REDEEM CODE STATE MACHINE
           * ============================================================== */}
          {activeModule === 'users-commerce' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-[var(--adm-text)]">
                    兑换码批次核销与订单积分账本
                  </h1>
                  <p className="mt-1 text-xs text-[var(--adm-text-secondary)]">
                    修复 `1 / 1` 已满额兑换码仍显示「可用」及 KPI 统计为 0 的状态不一致缺陷，同时消除 5 位冗余小数。
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="rounded-lg border border-[var(--adm-border)] bg-[var(--adm-surface)] px-3.5 py-1.5 text-xs">
                    已全部核销批次：
                    <strong className="ml-1 font-mono text-emerald-500">
                      {redeemedTotal} / {redeemCodes.length}
                    </strong>
                  </div>
                  <AdminButton
                    variant="primary"
                    icon={<Ticket size={15} />}
                    onClick={() => {
                      const code = `MKVIP-2026-${Math.floor(1000 + Math.random() * 9000)}`
                      setRedeemCodes((prev) => [
                        {
                          code,
                          points: 2400,
                          used: 0,
                          quota: 10,
                          batch: '刚刚新建测试批次',
                        },
                        ...prev,
                      ])
                      onNotify(`已签发新兑换码 ${code}（面额 2,400 积分）`)
                    }}
                  >
                    签发新兑换码
                  </AdminButton>
                </div>
              </div>

              <AdminDataTable
                rowKey={(r) => r.code}
                columns={[
                  {
                    key: 'code',
                    header: '兑换码 / 所属批次',
                    width: '34%',
                    render: (r) => (
                      <div>
                        <code className="font-mono text-xs font-semibold text-[var(--adm-text)]">
                          {r.code}
                        </code>
                        <div className="text-[11px] text-[var(--adm-text-muted)]">
                          {r.batch}
                        </div>
                      </div>
                    ),
                  },
                  {
                    key: 'points',
                    header: '单次兑换面额（规范千分位）',
                    width: '24%',
                    render: (r) => (
                      <span className="tabular-nums font-mono text-xs font-semibold text-[var(--adm-accent)]">
                        {formatCredits(r.points)}
                      </span>
                    ),
                  },
                  {
                    key: 'progress',
                    header: '核销进度',
                    width: '22%',
                    render: (r) => (
                      <span className="tabular-nums font-mono text-xs">
                        {r.used} / {r.quota} ({Math.round((r.used / r.quota) * 100)}%)
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    header: '实时联动状态',
                    width: '20%',
                    align: 'right',
                    render: (r) =>
                      r.used >= r.quota ? (
                        <AdminBadge tone="neutral">已全部核销</AdminBadge>
                      ) : (
                        <AdminBadge tone="success">可正常核销</AdminBadge>
                      ),
                  },
                ]}
                rows={redeemCodes}
              />
            </div>
          )}

          {/* ================================================================
           * MODULE 5: SYSTEM SETTINGS (SMTP Inline Button Alignment + Storage Drawer)
           * ============================================================== */}
          {activeModule === 'settings' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-[var(--adm-text)]">
                    系统安全、SMTP 发信与对象存储配置
                  </h1>
                  <p className="mt-1 text-xs text-[var(--adm-text-secondary)]">
                    重点检验：双列并排字段在单侧带有提示/报错时的水平基线锁定，以及「测试收件邮箱 + 发送测试邮件」按钮零错位交互。
                  </p>
                </div>
                <AdminButton
                  variant="secondary"
                  onClick={() => setStorageDrawerOpen(true)}
                >
                  打开对象存储实例抽屉
                </AdminButton>
              </div>

              <div className="rounded-xl border border-[var(--adm-border)] bg-[var(--adm-surface)] p-6 space-y-6">
                <div className="border-b border-[var(--adm-border)] pb-3">
                  <h2 className="text-sm font-semibold text-[var(--adm-text)]">
                    SMTP 事务邮件网关与实时连通性校验
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--adm-text-secondary)]">
                    用于投递用户端 6 位登录动态验证码、账单回执与集群高危告警。
                  </p>
                </div>

                {/* Side-by-side grid where Left has multi-line hint and Right has none — Inputs stay 100% aligned! */}
                <AdminFormGrid cols={2}>
                  <AdminField
                    label="SMTP 服务器主机地址"
                    required
                    tooltip="支持企业邮局域名或内网中继 IP，修改后建议立即在下方执行一次发信探测。"
                    hint="即使本字段下方带有说明文案而右侧端口字段没有，左右两个 36px 输入框依然严丝合缝处在同一水平线！"
                  >
                    <AdminInput
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                    />
                  </AdminField>

                  <AdminField
                    label="服务端口"
                    required
                    tooltip="SSL/TLS 加密通常使用 465 端口，STARTTLS 通常使用 587 端口。"
                  >
                    <AdminInput
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                    />
                  </AdminField>

                  <AdminField label="传输层加密协议">
                    <AdminSelect
                      value={smtpSecurity}
                      onChange={setSmtpSecurity}
                      options={[
                        { value: 'ssl_tls', label: 'SSL / TLS 强制加密 (推荐)' },
                        { value: 'starttls', label: 'STARTTLS 协商升级' },
                      ]}
                    />
                  </AdminField>

                  {/* Inline Input + Action Button: Button NEVER drops down when validation error is shown! */}
                  <AdminInlineActionField
                    label="测试收件邮箱（点击按钮实时验证报错对齐）"
                    tooltip="输入框与右侧按钮被锁定在同一个 36px 水平容器内，校验报错在容器下方独立展开，按钮绝不会下沉错位。"
                    error={testEmailError}
                    input={
                      <AdminInput
                        value={testRecipient}
                        hasError={Boolean(testEmailError)}
                        onChange={(e) => {
                          setTestRecipient(e.target.value)
                          if (testEmailError) setTestEmailError(null)
                        }}
                        placeholder="输入邮箱后点击右侧按钮，或留空点击触发报错"
                      />
                    }
                    action={
                      <AdminButton
                        variant="primary"
                        icon={<PaperPlaneRight size={14} weight="fill" />}
                        onClick={handleSendTestEmail}
                      >
                        发送测试邮件
                      </AdminButton>
                    }
                  />
                </AdminFormGrid>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ====================================================================
       * DRAWER 1: Redesigned 3-Step Payment Provider Instance Drawer
       * Directly contrasts against the broken mixed-style drawer on live!
       * ================================================================== */}
      <AdminDrawer
        open={Boolean(editingInstance)}
        title="编辑支付渠道实例（全抽屉统一标准化表单）"
        subtitle="第一、二、三节统一采用 36px 控件高度、20px 标签行高、紧凑型多选胶囊与高对比主按钮。"
        widthClass="max-w-2xl"
        onClose={() => setEditingInstance(null)}
        footer={
          <>
            <AdminButton
              variant="secondary"
              onClick={() => setEditingInstance(null)}
            >
              取消
            </AdminButton>
            <AdminButton
              variant="primary"
              onClick={() => {
                if (!editingInstance) return
                setInstances((prev) => {
                  const exists = prev.some((x) => x.id === editingInstance.id)
                  return exists
                    ? prev.map((x) =>
                        x.id === editingInstance.id ? editingInstance : x
                      )
                    : [editingInstance, ...prev]
                })
                setEditingInstance(null)
                onNotify('支付渠道实例配置已保存并热更新生效')
              }}
            >
              保存渠道实例
            </AdminButton>
          </>
        }
      >
        {editingInstance && (
          <div className="space-y-6">
            {/* Section 1 */}
            <section className="space-y-4 rounded-xl border border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--adm-text)]">
                  01 · 基础实例标识与驱动协议
                </span>
                <AdminSwitch
                  checked={editingInstance.enabled}
                  onChange={(next) =>
                    setEditingInstance({ ...editingInstance, enabled: next })
                  }
                  label={editingInstance.enabled ? '实例已启用' : '实例已停用'}
                />
              </div>

              <AdminFormGrid cols={2}>
                <AdminField
                  label="实例唯一代码"
                  required
                  tooltip="用于订单流水与 Webhook 路由回调匹配的稳定标识符，仅支持小写字母与下划线。"
                  hint="例如 stripe_enterprise_hk，创建后不可随意变更"
                >
                  <AdminInput
                    value={editingInstance.code}
                    onChange={(e) =>
                      setEditingInstance({
                        ...editingInstance,
                        code: e.target.value,
                      })
                    }
                  />
                </AdminField>

                <AdminField
                  label="后台展示名称"
                  required
                  tooltip="仅在管理台订单明细与监控大盘中显示。"
                >
                  <AdminInput
                    value={editingInstance.name}
                    onChange={(e) =>
                      setEditingInstance({
                        ...editingInstance,
                        name: e.target.value,
                      })
                    }
                  />
                </AdminField>
              </AdminFormGrid>
            </section>

            {/* Section 2 */}
            <section className="space-y-4 rounded-xl border border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] p-4">
              <div className="text-xs font-semibold text-[var(--adm-text)]">
                02 · 负载均衡权重与单日风控限额
              </div>
              <AdminFormGrid cols={2}>
                <AdminField
                  label="支付驱动适配器"
                  tooltip="选择底层收单网关 SDK 协议版本。"
                >
                  <AdminSelect
                    value={editingInstance.driver}
                    onChange={(val) =>
                      setEditingInstance({ ...editingInstance, driver: val })
                    }
                    options={[
                      {
                        value: 'stripe_checkout_v3',
                        label: 'Stripe Checkout v3 (国际卡 / Apple Pay)',
                      },
                      {
                        value: 'alipay_rsa2',
                        label: '支付宝开放平台 RSA2 直连',
                      },
                      {
                        value: 'wechatpay_v3',
                        label: '微信支付 APIv3 原生扫码',
                      },
                    ]}
                  />
                </AdminField>

                <AdminField
                  label="单日收单限额 (CNY)"
                  required
                  tooltip="达到当日累计成功金额后自动平滑切流至同支付方式的备选渠道实例。"
                  hint="填 0 表示不限制单日收单总额"
                >
                  <AdminInput
                    type="number"
                    value={editingInstance.dailyLimitCny}
                    onChange={(e) =>
                      setEditingInstance({
                        ...editingInstance,
                        dailyLimitCny: Number(e.target.value) || 0,
                      })
                    }
                  />
                </AdminField>
              </AdminFormGrid>
            </section>

            {/* Section 3 (Previously mixed legacy <Field> + stretched checkboxes!) */}
            <section className="space-y-4 rounded-xl border border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] p-4">
              <div className="text-xs font-semibold text-[var(--adm-text)]">
                03 · 支持支付方式与签名密钥（统一原语，告别旧版割裂与拉伸）
              </div>

              <AdminField
                label="允许承载的前端收银方式（紧凑型多选胶囊）"
                tooltip="勾选该实例在用户端充值页允许承接的支付方式。"
              >
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {[
                    'Visa / Mastercard',
                    'Apple Pay',
                    'Alipay Global',
                    '支付宝扫码',
                    '花呗分期',
                    '微信扫码',
                  ].map((method) => {
                    const active = editingInstance.methods.includes(method)
                    return (
                      <AdminCheckboxChip
                        key={method}
                        label={method}
                        checked={active}
                        onChange={(next) =>
                          setEditingInstance({
                            ...editingInstance,
                            methods: next
                              ? [...editingInstance.methods, method]
                              : editingInstance.methods.filter(
                                  (m) => m !== method
                                ),
                          })
                        }
                      />
                    )
                  })}
                </div>
              </AdminField>

              <AdminFormGrid cols={2}>
                <AdminField
                  label="网关商户号 / Account ID"
                  required
                  tooltip="上游收单机构分配的商户标识。"
                >
                  <AdminInput defaultValue="acct_1QPrismMikikoHK88" />
                </AdminField>
                <AdminField
                  label="Webhook 验签密钥 (Write-Only)"
                  tooltip="密钥以 AES-GCM 加密入库，留空表示保持现有密钥不变。"
                >
                  <AdminInput
                    type="password"
                    placeholder="whsec_••••••••••••••••••••"
                  />
                </AdminField>
              </AdminFormGrid>
            </section>
          </div>
        )}
      </AdminDrawer>

      {/* ====================================================================
       * DRAWER 2 + STACKED DRAWER: Model Account & Stacked Real Model Pricing
       * ================================================================== */}
      <AdminDrawer
        open={accountDrawerOpen}
        title="火山方舟企业主账号 (volc-ark-01)"
        subtitle="支持在抽屉内无缝唤出第二层「真实模型规格与成本校准」叠层抽屉。"
        onClose={() => setAccountDrawerOpen(false)}
        footer={
          <>
            <AdminButton
              variant="secondary"
              onClick={() => setAccountDrawerOpen(false)}
            >
              关闭
            </AdminButton>
            <AdminButton
              variant="primary"
              onClick={() => {
                setAccountDrawerOpen(false)
                onNotify('上游模型账号参数已更新')
              }}
            >
              保存账号配置
            </AdminButton>
          </>
        }
      >
        <AdminFormGrid cols={2}>
          <AdminField label="供应商协议类型" required>
            <AdminSelect
              value="volc_ark"
              onChange={() => {}}
              options={[
                { value: 'volc_ark', label: '火山方舟 Volcengine Ark v3' },
                { value: 'openai', label: 'OpenAI Enterprise Native' },
              ]}
            />
          </AdminField>
          <AdminField
            label="最大并发槽位 (RPM)"
            tooltip="超过该并发阈值时路由引擎自动按权重溢出至备用账号。"
          >
            <AdminInput defaultValue="240" />
          </AdminField>
        </AdminFormGrid>

        <div className="rounded-xl border border-[var(--adm-border)] bg-[var(--adm-bg-subtle)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[var(--adm-text)]">
                已挂载真实模型：doubao-seedream-5-0-pro
              </div>
              <div className="text-[11px] text-[var(--adm-text-secondary)]">
                支持文生图 · 多参考图编辑 · 图层拆分 | 512² – 4096²
              </div>
            </div>
            <AdminButton
              variant="secondary"
              onClick={() => setStackedModelDrawerOpen(true)}
            >
              配置叠层模型规格 →
            </AdminButton>
          </div>
        </div>
      </AdminDrawer>

      <AdminDrawer
        open={stackedModelDrawerOpen}
        stacked
        widthClass="max-w-lg"
        title="真实模型规格与分辨率倍率校准"
        subtitle="第二层叠层抽屉（按 Esc 逐层优雅退场）。"
        onClose={() => setStackedModelDrawerOpen(false)}
        footer={
          <AdminButton
            variant="primary"
            onClick={() => {
              setStackedModelDrawerOpen(false)
              onNotify('真实模型分辨率与倍率已同步')
            }}
          >
            确认规格校准
          </AdminButton>
        }
      >
        <AdminFormGrid cols={2}>
          <AdminField label="最小允许像素面积" required>
            <AdminInput defaultValue="262144" />
          </AdminField>
          <AdminField label="最大允许像素面积" required>
            <AdminInput defaultValue="16777216" />
          </AdminField>
        </AdminFormGrid>
        <AdminField label="启用任务能力集">
          <div className="flex flex-wrap gap-2">
            <AdminCheckboxChip
              checked={true}
              onChange={() => {}}
              label="光学文生图 (text_to_image)"
            />
            <AdminCheckboxChip
              checked={true}
              onChange={() => {}}
              label="多图融合精修 (image_edit)"
            />
            <AdminCheckboxChip
              checked={true}
              onChange={() => {}}
              label="透明图层拆分 (layer_split)"
            />
          </div>
        </AdminField>
      </AdminDrawer>

      {/* ====================================================================
       * DRAWER 3: Storage Instance Drawer (Aligned Select + Default Switch)
       * ================================================================== */}
      <AdminDrawer
        open={storageDrawerOpen}
        title="编辑对象存储实例（S3 / Cloudflare R2）"
        subtitle="修复旧版单箭头/双箭头混杂以及「启用状态」与「默认实例」左右高低不齐问题。"
        onClose={() => setStorageDrawerOpen(false)}
        footer={
          <>
            <AdminButton
              variant="secondary"
              onClick={() => setStorageDrawerOpen(false)}
            >
              取消
            </AdminButton>
            <AdminButton
              variant="primary"
              onClick={() => {
                setStorageDrawerOpen(false)
                onNotify('存储桶实例配置已更新')
              }}
            >
              保存存储实例
            </AdminButton>
          </>
        }
      >
        <AdminFormGrid cols={2}>
          <AdminField
            label="存储实例代码"
            required
            hint="用于资产记录定位物理存储桶，不可与现有实例重复"
          >
            <AdminInput defaultValue="cloudflare_r2_apac_vault" />
          </AdminField>
          <AdminField label="对象存储协议驱动" required>
            <AdminSelect
              value={storageDriver}
              onChange={setStorageDriver}
              options={[
                { value: 's3_r2', label: 'Cloudflare R2 (S3 兼容签名)' },
                { value: 'aliyun_oss', label: '阿里云 OSS 企业存储' },
                { value: 'aws_s3', label: 'Amazon S3 标准桶' },
              ]}
            />
          </AdminField>
          <AdminField label="实例启用状态">
            <AdminSelect
              value="enabled"
              onChange={() => {}}
              options={[
                { value: 'enabled', label: '正常读写服务中' },
                { value: 'readonly', label: '只读归档（仅允许签名读取）' },
              ]}
            />
          </AdminField>
          <AdminField label="默认写入策略">
            <AdminSwitch
              checked={storageDefault}
              onChange={setStorageDefault}
              label="设为新生成媒体默认主存储桶"
            />
          </AdminField>
        </AdminFormGrid>
      </AdminDrawer>
    </div>
  )
}
