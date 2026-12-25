import { ImageConfigurationFields } from './ImageConfigurationFields'
import { configValue, effectiveNativeProfile, nativeConfigurationErrors, patchConfig, switchNativePreset } from './nativeImageConfig'
import { NativeImagePricingFields } from './NativeImagePricingFields'
import { nativeImagePresets, nativeImageProfile, type NativeImagePricing } from '../../../shared/native-image'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ModelAccount, ModelAccountModel, ModelAccountTestImageResult } from '../../../shared/api-types'
import { adminApi } from '../../../shared/admin-api'
import { cn } from '../../../shared/classnames'
import { Image as ImageIcon, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  Drawer,
  EmptyBlock,
  ErrorBlock,
  InlineFeedback,
  LoadingBlock,
  MetricStrip,
  Modal,
  PageHeader,
  RefreshIconButton,
} from '../components'
import { DataTable, FilterToolbar, ListPage, type ColumnDef } from '../ui/dataTable'
import { AdminCheckboxChip, AdminCollapsibleSection, AdminNumberInput, AdminSearchInput, AdminSelect, sanitizeNumericInput } from '../ui/adminPrimitives'
import { useBootstrapped } from '../ui/reactbits'
import { adminTaskTypeLabel, adminTaskTypeOptions } from './adminTaskTypes'
import { getImageAdapterProfile, resolveImageModelCapabilityRules } from './providerCapabilityProfiles'
import { modelLifecycleErrorMessage } from './adminModelLifecycle'
import {
  credentialsStatusLabel,
  modelAccountStatusLabel,
  modelAccountStatusTone,
  providerAdapterLabel,
  providerAuthLabel,
} from './providerModelRows'
import { createLatestListRequestGuard } from './listRefresh'
import { AdminMediaTabs, ChecklistField, FormSection, LedgerField, MultiSelectField, SwitchField, useAdminModelMediaTab, type AdminMediaAccountCounts } from './AdminMediaTabs'
import { modelAccountMediaType, modelMediaType } from './adminModelMedia'
import { TextModelsPage } from './TextModelsPage'
import { VideoProviderAccountsPanel } from './VideoProviderAccountsPanel'
import './config-redesign.css'

type AccountDraft = { id?: string | number; name: string; adapterType: string; authType: string; baseUrl: string; apiKey: string; priority: string; weight: string; concurrencyLimit: string; timeoutMS: string; status: string; sourceMode: string; extra?: Record<string, unknown> }
type ModelDraft = { account: ModelAccount; row?: ModelAccountModel; modelCode: string; displayName: string; taskTypes: string[]; base_resolution: string[]; quality: string[]; maxReferenceImageCount: string; maxImageCount: string; sizeModes: string[]; supportedRatios: string[]; supportsCustomRatio: boolean; supportedPixelSizes: string[]; supportsCustomSize: boolean; minWidth: string; maxWidth: string; minHeight: string; maxHeight: string; supportedBackgrounds: string[]; outputFormat: string[]; supportsOutputCompression: boolean; moderation: string[]; costPerImage: string; currency: string; enabled: boolean; extra?: Record<string, unknown>; extraError?: string }
type TestImageDialog = { account: ModelAccount; modelId: string; prompt: string; sourceMode: string; sizeMode: string; requestedSize: string; baseResolution: string; quality: string; outputFormat: string; background: string; outputCompression: string; moderation: string; aspectRatio: string; result?: ModelAccountTestImageResult; error?: string }
type DeleteTarget = { kind: 'account'; account: ModelAccount } | { kind: 'model'; account: ModelAccount; model: ModelAccountModel }

const baseResolutionOptions = ['1K', '2K', '4K']
const qualityOptions = ['auto', 'low', 'medium', 'high']
const outputFormatOptions = ['png', 'jpeg', 'webp']
const backgroundOptions = ['auto', 'opaque', 'transparent']
const moderationOptions = ['auto', 'low']
const sizeModeOptions = [
  { value: 'auto', label: '自动尺寸' },
  { value: 'ratio', label: '按比例' },
  { value: 'pixel', label: '按像素' },
]
const defaultRatios = ['1:1', '16:9', '9:16', '4:3', '3:4']
const defaultPixelSizes = ['1024x1024', '1536x1024', '1024x1536', '1280x720', '720x1280', '1024x768', '768x1024']
const nativeAdapterTypes = ['qwen_image', 'seedream_image', 'gemini_banana']
const blankAccount: AccountDraft = { name: '', adapterType: 'openai_compatible', authType: 'api_key', baseUrl: '', apiKey: '', priority: '1', weight: '100', concurrencyLimit: '5', timeoutMS: '120000', status: 'enabled', sourceMode: 'images' }
const defaultTestPrompt = 'A small product photo of a ceramic coffee cup on a clean desk'
const accountPrimaryActionLabel = '模型配置'

export function ProviderModelsPage({ accessToken, onFeedback = () => undefined }: { accessToken?: string; onFeedback?: (title: string, detail?: string) => void }) {
  const media = useAdminModelMediaTab()
  const [mediaCounts, setMediaCounts] = useState<AdminMediaAccountCounts | undefined>(undefined)
  const refreshMediaCounts = useCallback(async () => {
    const [accountResult, textResult] = await Promise.allSettled([
      adminApi.listModelAccounts({ page_size: 100 }),
      adminApi.listTextModelAccounts(),
    ])
    if (accountResult.status !== 'fulfilled') return
    const counts: AdminMediaAccountCounts = { image: 0, video: 0, audio: 0, text: 0 }
    for (const account of accountResult.value) {
      const mediaType = modelAccountMediaType(account)
      counts[mediaType] = (counts[mediaType] ?? 0) + 1
    }
    if (textResult.status === 'fulfilled') counts.text = (counts.text ?? 0) + textResult.value.length
    setMediaCounts(counts)
  }, [])
  useEffect(() => { void refreshMediaCounts() }, [media, refreshMediaCounts])
  if (media === 'image') return <ImageProviderModelsPanel accessToken={accessToken} onFeedback={onFeedback} counts={mediaCounts} onAccountsChanged={refreshMediaCounts} />
  if (media === 'video') return <VideoProviderAccountsPanel onFeedback={onFeedback} counts={mediaCounts} onAccountsChanged={refreshMediaCounts} />
  return (
    <section className="a-page-stack">
      <PageHeader
        eyebrow="Provider Accounts"
        title="接入账号"
        description="图片与视频账号分开维护。账号只负责连接、调度与密钥；真实模型的任务类型和能力参数在模型配置抽屉中维护。"
      />
      <AdminMediaTabs route="access-accounts" value={media} counts={mediaCounts} />
      {media === 'audio' ? (
        <EmptyBlock title="音频接入暂未开放" detail="音频模型运行时接入后，可在此维护账号、真实模型与厂商原生费率。" />
      ) : (
        <TextModelsPage onFeedback={onFeedback} onAccountsChanged={refreshMediaCounts} />
      )}
    </section>
  )
}

function ImageProviderModelsPanel({ accessToken, onFeedback, counts, onAccountsChanged }: { accessToken?: string; onFeedback: (title: string, detail?: string) => void; counts?: AdminMediaAccountCounts; onAccountsChanged?: () => void }) {
  const [accounts, setAccounts] = useState<ModelAccount[]>([])
  const [modelsByAccount, setModelsByAccount] = useState<Record<string, ModelAccountModel[]>>({})
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [accountDialog, setAccountDialog] = useState<AccountDraft | null>(null)
  const [modelAccountId, setModelAccountId] = useState('')
  const [modelDialog, setModelDialog] = useState<ModelDraft | null>(null)
  const [testDialog, setTestDialog] = useState<TestImageDialog | null>(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [mutationError, setMutationError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [deleting, setDeleting] = useState(false)
  const requestGuard = useRef(createLatestListRequestGuard()).current

  const load = async (preferredAccountId?: string) => {
    const request = requestGuard.begin()
    setLoading(true)
    setError(null)
    try {
      const nextAccounts = await adminApi.listModelAccounts({ page_size: 100 })
      const imageAccounts = nextAccounts.filter((account) => modelAccountMediaType(account) === 'image')
      const modelPairs = await Promise.all(imageAccounts.map(async (account) => {
        const accountModels = await adminApi.listModelAccountModels(account.id)
        return [String(account.id), accountModels.filter((model) => modelMediaType(model, account) === 'image')] as const
      }))
      if (!requestGuard.isCurrent(request)) return
      const nextModels = Object.fromEntries(modelPairs)
      setAccounts(imageAccounts)
      setModelsByAccount(nextModels)
      setModelAccountId((current) => {
        const preferred = preferredAccountId || current
        return imageAccounts.some((account) => String(account.id) === preferred) ? preferred : ''
      })
    } catch (caught) {
      if (!requestGuard.isCurrent(request)) return
      setError(caught instanceof Error ? caught.message : '模型接入载入失败')
    } finally {
      if (!requestGuard.isCurrent(request)) return
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    return () => requestGuard.invalidate()
  }, [])

  const filteredAccounts = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return accounts
    return accounts.filter((account) => [
      account.name,
      account.adapter_type,
      account.auth_type,
      account.base_url,
      account.status,
    ].some((value) => String(value ?? '').toLowerCase().includes(keyword)))
  }, [accounts, query])

  const modelAccount = accounts.find((account) => String(account.id) === modelAccountId)
  const modelAccountModels = modelAccount ? modelsByAccount[String(modelAccount.id)] ?? [] : []
  const allModels = Object.values(modelsByAccount).flat()
  const pendingModels = allModels.filter((model) => modelNeedsAttention(model))
  const enabledAccounts = accounts.filter((account) => account.status === 'enabled').length
  const errorAccounts = accounts.filter((account) => account.status === 'error').length
  const adapterCount = new Set(accounts.map((account) => account.adapter_type)).size
  const selectedTestModel = testDialog
    ? (modelsByAccount[String(testDialog.account.id)] ?? []).find((model) => String(model.id) === testDialog.modelId)
    : undefined
  const selectedTestSizeModes = testModelSizeModes(selectedTestModel)
  const selectedTestQualities = testModelOptions(selectedTestModel?.quality, ['auto'])
  const selectedTestFormats = testModelOptions(selectedTestModel?.output_format, ['png'])
    .filter((format) => testDialog?.background !== 'transparent' || format === 'png' || format === 'webp')
  const selectedTestBackgrounds = testModelOptions(selectedTestModel?.supported_backgrounds, [])
  const selectedTestModeration = testModelOptions(selectedTestModel?.moderation, ['auto'])
  const testActualParams = testDialog?.result ? Object.entries(testDialog.result.actual_params ?? {}) : []
  const accountValidation = accountDialog ? validateAccountDraft(accountDialog) : {}
  const existingAccount = accountDialog?.id ? accounts.find((account) => String(account.id) === String(accountDialog.id)) : undefined
  const accountDirty = accountDialog ? accountDraftDirtyCount(accountDialog, existingAccount) : 0
  const modelValidation = modelDialog ? validateModelDraft(modelDialog) : {}
  const modelDirty = modelDialog ? modelDraftDirtyCount(modelDialog) : 0
  const activeImageRules = modelDialog
    ? resolveImageModelCapabilityRules(modelDialog.account.adapter_type, modelDialog.modelCode, modelDialog.taskTypes)
    : null
  const testImageRules = testDialog && selectedTestModel
    ? resolveImageModelCapabilityRules(testDialog.account.adapter_type, selectedTestModel.model_code, selectedTestModel.task_types ?? [])
    : null

  async function saveAccount() {
    if (!accountDialog) return
    setSaving(true)
    setMutationError(null)
    try {
      const payload = {
        name: accountDialog.name,
        adapter_type: accountDialog.adapterType,
        auth_type: accountDialog.authType,
        base_url: accountDialog.baseUrl,
        credentials: accountDialog.apiKey ? { api_key: accountDialog.apiKey } : undefined,
        priority: Number(accountDialog.priority),
        weight: Number(accountDialog.weight),
        concurrency_limit: Number(accountDialog.concurrencyLimit),
        timeout_ms: Number(accountDialog.timeoutMS),
        status: accountDialog.status,
        extra: { ...accountDialog.extra, media_type: 'image' },
      }
      const creating = !accountDialog.id
      const saved = accountDialog.id ? await adminApi.updateModelAccount(accountDialog.id, payload) : await adminApi.createModelAccount(payload)
      setAccountDialog(null)
      await load(String(saved.id))
      if (creating) setModelAccountId(String(saved.id))
      onAccountsChanged?.()
      onFeedback(creating ? '图片账号已创建' : '图片账号已保存', saved.name)
    } catch (caught) {
      setMutationError(caught instanceof Error ? caught.message : '模型账号保存失败')
    } finally {
      setSaving(false)
    }
  }

  async function saveModel() {
    if (!modelDialog || modelDialog.extraError) return
    setSaving(true)
    setMutationError(null)
    try {
      const payload = modelPayload(modelDialog)
      if (modelDialog.row) await adminApi.updateModelAccountModel(modelDialog.account.id, modelDialog.row.id, payload)
      else await adminApi.createModelAccountModel(modelDialog.account.id, payload)
      setModelDialog(null)
      await load(String(modelDialog.account.id))
      onFeedback('图片真实模型已保存', `${modelDialog.account.name} · ${modelDialog.displayName || modelDialog.modelCode}`)
    } catch (caught) {
      setMutationError(caught instanceof Error ? caught.message : '真实模型保存失败')
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    setMutationError(null)
    try {
      if (deleteTarget.kind === 'account') await adminApi.deleteModelAccount(deleteTarget.account.id)
      else await adminApi.deleteModelAccountModel(deleteTarget.account.id, deleteTarget.model.id)
      const label = deleteTarget.kind === 'account' ? deleteTarget.account.name : deleteTarget.model.model_code
      if (deleteTarget.kind === 'model' && String(deleteTarget.account.id) === modelAccountId && modelAccountModels.length <= 1) setModelAccountId('')
      setDeleteTarget(null)
      await load()
      if (deleteTarget.kind === 'account') onAccountsChanged?.()
      onFeedback('模型配置已删除', label)
    } catch (caught) {
      setMutationError(modelLifecycleErrorMessage(caught, '删除模型配置失败'))
    } finally {
      setDeleting(false)
    }
  }

  const openAccountDialog = (draft: AccountDraft) => {
    setMutationError(null)
    setAccountDialog(draft)
  }

  const openModelDialog = (draft: ModelDraft) => {
    setMutationError(null)
    setModelDialog(draft)
  }

  const closeAccountDialog = () => {
    setMutationError(null)
    setAccountDialog(null)
  }

  const closeModelDialog = () => {
    setMutationError(null)
    setModelDialog(null)
  }

  async function runTestImage() {
    if (!testDialog) return
    setTesting(true)
    setTestDialog({ ...testDialog, error: undefined, result: undefined })
    try {
      const result = await adminApi.testModelAccountImage(testDialog.account.id, {
        model_id: Number(testDialog.modelId),
        prompt: testDialog.prompt,
        source_mode: testDialog.sourceMode,
        size_mode: testDialog.sizeMode,
        ...(testDialog.sizeMode === 'pixel' ? { requested_size: testDialog.requestedSize } : {}),
        ...(testDialog.sizeMode === 'ratio' ? { base_resolution: testDialog.baseResolution, aspect_ratio: testDialog.aspectRatio } : {}),
        quality: testDialog.quality,
        output_format: testDialog.outputFormat,
        background: testDialog.background || undefined,
        output_compression: Number(testDialog.outputCompression),
        moderation: testDialog.moderation,
      })
      setTestDialog((current) => current ? { ...current, result } : current)
    } catch (caught) {
      setTestDialog((current) => current ? { ...current, error: caught instanceof Error ? caught.message : '测试出图失败' } : current)
    } finally {
      setTesting(false)
    }
  }

  const bootstrapped = useBootstrapped(loading)
  if (!bootstrapped && loading) return <LoadingBlock label="载入模型接入" />
  if (error && !bootstrapped && !accounts.length) return <ErrorBlock message={error} onRetry={load} />

  const summaryMetrics = [
    { label: '图片账号', value: String(accounts.length), trend: `${enabledAccounts} 启用 · ${errorAccounts} 异常`, tone: errorAccounts ? 'warn' as const : 'good' as const },
    { label: '图片真实模型', value: String(allModels.length), trend: `覆盖 ${adapterCount} 种接入协议`, tone: 'neutral' as const },
    { label: '已启用模型', value: String(allModels.filter((model) => model.enabled).length), trend: '可直接绑定至路由候选', tone: 'good' as const },
    { label: '待完善', value: String(pendingModels.length), trend: pendingModels.length ? '缺基础分辨率或尺寸规格' : '模型规格全部就绪', tone: pendingModels.length ? 'bad' as const : 'good' as const },
  ]

  return (
    <section className="a-page-stack">
      <PageHeader
        eyebrow="Provider Accounts"
        title="接入账号"
        description="极简两步接入：① 填写网关与密钥创建账号 → ② 选择官方型号预设一键保存模型与成本，冗余底层字段已自动收敛。"
        primaryAction={<Button variant="primary" size="sm" onClick={() => openAccountDialog({ ...blankAccount, baseUrl: getImageAdapterProfile(blankAccount.adapterType).defaultBaseUrl })}>添加图片账号</Button>}
        secondaryActions={<RefreshIconButton label="刷新接入账号" refreshing={loading} onClick={() => void load()} />}
      />
      <AdminMediaTabs route="access-accounts" value="image" counts={counts} />
      {error ? <InlineFeedback tone="danger" message={`接入账号刷新失败：${error}`} /> : null}

      <MetricStrip metrics={summaryMetrics} />

      {!accounts.length ? (
        <section className="a-panel a-panel--pad">
          <EmptyBlock title="暂无模型接入账号" detail="创建账号后再添加真实上游模型。" action={<Button variant="primary" size="sm" onClick={() => openAccountDialog({ ...blankAccount, baseUrl: getImageAdapterProfile(blankAccount.adapterType).defaultBaseUrl })}>添加图片账号</Button>} />
        </section>
      ) : (
        <ListPage
          filters={(
            <FilterToolbar
              fields={[{
                key: 'query',
                label: '搜索账号',
                primary: true,
                minWidth: '240px',
                maxWidth: '420px',
                control: (
                  <AdminSearchInput
                    value={query}
                    onValueChange={setQuery}
                    placeholder="输入账号名称 / 适配器 / Base URL..."
                    ariaLabel="搜索图片接入账号"
                  />
                ),
              }]}
              resultSummary={`共 ${accounts.length} 个图片账号 · 当前显示 ${filteredAccounts.length} 个`}
            />
          )}
        >
          <DataTable
            className="cfg-account-table"
            minWidth={980}
            columns={accountColumns({
              modelsByAccount,
              onEdit: (account) => openAccountDialog(editAccountDraft(account)),
              onConfigureModels: (account) => setModelAccountId(String(account.id)),
              onTest: (account) => setTestDialog(newTestImageDialog(account, modelsByAccount[String(account.id)] ?? [])),
              onDelete: (account) => { setMutationError(null); setDeleteTarget({ kind: 'account', account }) },
            })}
            rows={filteredAccounts}
            rowKey={(account) => account.id}
            empty={<EmptyBlock variant="inline" title="未找到接入账号" detail="换一个账号名称、适配器或 Base URL 关键词再试。" />}
          />
        </ListPage>
      )}

      {accountDialog ? (
        <Drawer
          wide
          title={accountDialog.id ? '编辑图片接入账号' : '新增图片接入账号'}
          description={`${accountDialog.name || '新账号'} · ${accountDialog.id ? `${modelsByAccount[String(accountDialog.id)]?.length ?? 0} 个图片真实模型` : '填写连接与调度参数'}`}
          headerAside={<span className={cn('a-badge', accountStatusTone(accountDialog.status))}><i />{modelAccountStatusLabel(accountDialog.status)}</span>}
          onClose={closeAccountDialog}
          footer={<>
            <span className={cn('a-badge', Object.keys(accountValidation).length ? 'a-badge--bad' : accountDirty ? 'a-badge--warn' : 'a-badge--ok')}><i />{Object.keys(accountValidation).length ? `${Object.keys(accountValidation).length} 项校验未通过` : accountDirty ? `${accountDirty} 项未保存` : '未修改'}</span>
            <div style={{ flex: 1 }} />
            {existingAccount ? <Button variant="danger" size="sm" disabled={saving} onClick={() => { setMutationError(null); setDeleteTarget({ kind: 'account', account: existingAccount }) }}>删除账号</Button> : null}
            <Button variant="ghost" size="sm" disabled={saving} onClick={closeAccountDialog}>取消</Button>
            <Button variant="primary" size="sm" disabled={saving || Object.keys(accountValidation).length > 0} onClick={() => void saveAccount()}>{saving ? '保存中...' : '保存账号'}</Button>
          </>}
        >
          {mutationError ? <InlineFeedback tone="danger" message={mutationError} /> : null}
          <form className="a-form" onSubmit={(event) => event.preventDefault()}>
            <FormSection index={1} title="核心连接与密钥" description="必填项已精简为名称、接入平台、网关地址与密钥；其余调度参数默认最优。">
              <div className="a-form__pair">
                <LedgerField label="账号名称" required error={accountValidation.name}>
                  <input className="a-input" value={accountDialog.name} placeholder="例如：OpenAI 主力生图账号" onChange={(event) => setAccountDialog({ ...accountDialog, name: event.target.value })} />
                </LedgerField>
                <LedgerField label="接入方式">
                  <AdminSelect
                    ariaLabel="接入方式"
                    value={accountDialog.adapterType}
                    options={[
                      { value: 'openai_compatible', label: 'OpenAI 兼容接口（含 Codex）' },
                      { value: 'gemini_banana', label: 'Gemini Banana 原生图片' },
                      { value: 'qwen_image', label: '阿里百炼 Qwen / 万相原生图片' },
                      { value: 'seedream_image', label: '火山方舟 Seedream 原生图片' },
                      { value: 'openrouter', label: 'OpenRouter 聚合网关' },
                    ]}
                    onValueChange={(nextAdapter) => {
                      const prevDefault = getImageAdapterProfile(accountDialog.adapterType).defaultBaseUrl
                      const nextDefault = getImageAdapterProfile(nextAdapter).defaultBaseUrl
                      const shouldReplaceUrl = !accountDialog.id && (!accountDialog.baseUrl.trim() || accountDialog.baseUrl.trim() === prevDefault)
                      setAccountDialog({
                        ...accountDialog,
                        adapterType: nextAdapter,
                        baseUrl: shouldReplaceUrl ? nextDefault : accountDialog.baseUrl,
                      })
                    }}
                  />
                </LedgerField>
              </div>
              <LedgerField label="Base URL" required error={accountValidation.baseUrl} hint={getImageAdapterProfile(accountDialog.adapterType).baseUrlHint}>
                <input
                  className="a-input"
                  value={accountDialog.baseUrl}
                  onChange={(event) => setAccountDialog({ ...accountDialog, baseUrl: event.target.value })}
                  placeholder={getImageAdapterProfile(accountDialog.adapterType).defaultBaseUrl}
                  style={{ fontFamily: 'var(--font-admin-mono)', fontSize: 12.5 }}
                />
              </LedgerField>
              <LedgerField label="API Key" hint={accountDialog.id ? '密钥只写不读，留空表示保持现有密钥不变。' : '首次创建账号时请填写上游 API Key。'}>
                <input
                  className="a-input"
                  type="password"
                  value={accountDialog.apiKey}
                  onChange={(event) => setAccountDialog({ ...accountDialog, apiKey: event.target.value })}
                  placeholder={accountDialog.id ? '已配置 · 留空保持不变' : 'sk-...'}
                />
              </LedgerField>
              <SwitchField
                label="启用该账号"
                checked={accountDialog.status === 'enabled'}
                onChange={(checked) => setAccountDialog({ ...accountDialog, status: checked ? 'enabled' : 'disabled' })}
                hint="启用后立即可作为路由候选；停用后不再接收新生成请求。"
              />
            </FormSection>

            <FormSection index={2} title="高级调度与协议微调（可选）" description="常规场景无需展开，系统已自动套用最优调度权重与协议默认项。">
              <AdminCollapsibleSection
                title="高级调度并发与协议参数（默认已最优）"
                summary={`优先级 ${accountDialog.priority || '1'} · 权重 ${accountDialog.weight || '100'} · 并发 ${accountDialog.concurrencyLimit || '5'} · 超时 ${Math.round(Number(accountDialog.timeoutMS || 120000) / 1000)}s`}
                defaultOpen={Boolean(accountValidation.priority || accountValidation.weight || accountValidation.concurrencyLimit || accountValidation.timeoutMS)}
              >
                <div className="a-form__pair">
                  <LedgerField label="优先级" hint="仅允许非负整数；数值越小越优先作为主力候选。" error={accountValidation.priority}>
                    <AdminNumberInput mode="integer" value={accountDialog.priority} onValueChange={(priority) => setAccountDialog({ ...accountDialog, priority })} />
                  </LedgerField>
                  <LedgerField label="权重" hint="仅允许非负整数；同优先级内按权重比例分配流量。" error={accountValidation.weight}>
                    <AdminNumberInput mode="integer" value={accountDialog.weight} onValueChange={(weight) => setAccountDialog({ ...accountDialog, weight })} />
                  </LedgerField>
                </div>
                <div className="a-form__pair">
                  <LedgerField label="并发上限" hint="同一时刻允许向该账号并发投递的最大生图请求数。" error={accountValidation.concurrencyLimit}>
                    <AdminNumberInput mode="integer" value={accountDialog.concurrencyLimit} onValueChange={(concurrencyLimit) => setAccountDialog({ ...accountDialog, concurrencyLimit })} />
                  </LedgerField>
                  <LedgerField label="超时（毫秒）" hint="单次请求上游生图接口的 HTTP 超时阈值，建议 120000ms（2 分钟）。" error={accountValidation.timeoutMS}>
                    <AdminNumberInput mode="integer" suffix="ms" value={accountDialog.timeoutMS} onValueChange={(timeoutMS) => setAccountDialog({ ...accountDialog, timeoutMS })} />
                  </LedgerField>
                </div>
                <ImageConfigurationFields compact scope="account" extra={accountDialog.extra} adapter={accountDialog.adapterType} onChange={(extra) => setAccountDialog({ ...accountDialog, extra })} />
              </AdminCollapsibleSection>
            </FormSection>
          </form>
        </Drawer>
      ) : null}

      {modelAccount ? (
        <Drawer
          wide
          title="图片模型配置"
          description={`${modelAccount.name} · ${modelAccountModels.length} 个图片真实模型 · ${providerAdapterLabel(modelAccount.adapter_type)}`}
          headerAside={<span className={cn('a-badge', modelAccount.status === 'enabled' ? 'a-badge--ok' : 'a-badge--warn')}><i />{modelAccount.status === 'enabled' ? '账号启用中' : '账号未启用'}</span>}
          onClose={() => { if (modelDialog) return; setModelAccountId(''); closeModelDialog() }}
          footer={<>
            <Button variant="ghost" size="sm" onClick={() => { setModelAccountId(''); closeModelDialog() }}>关闭</Button>
            <div style={{ flex: 1 }} />
            <Button variant="primary" size="sm" onClick={() => openModelDialog(newModelDraft(modelAccount))}>添加图片模型</Button>
          </>}
        >
          <div className="aa-summary">
            <div><span>图片模型</span><strong>{modelAccountModels.length} 个</strong></div>
            <div><span>已启用</span><strong>{modelAccountModels.filter((model) => model.enabled).length} 个</strong></div>
            <div><span>任务类型</span><strong>文生图 / 图片编辑</strong></div>
            <div><span>待完善</span><strong>{modelAccountModels.filter(modelNeedsAttention).length} 个</strong></div>
          </div>
          <div className="a-section-title" style={{ marginBottom: 0 }}>
            <div>
              <h3 style={{ fontSize: 15 }}>图片真实模型</h3>
              <p>能力字段包含基础分辨率、质量、尺寸模式、比例、像素尺寸、背景、压缩、输出格式与审核。</p>
            </div>
          </div>
          {!modelAccountModels.length ? (
            <div className="aa-empty"><strong>暂无图片真实模型</strong><p>为当前账号添加可请求的上游模型代码、能力与成本。</p><Button variant="primary" size="sm" onClick={() => openModelDialog(newModelDraft(modelAccount))}>添加图片模型</Button></div>
          ) : (
            <div className="aa-model-grid">
              {modelAccountModels.map((model) => (
                <article key={String(model.id)} className="aa-model">
                  <div className="aa-model__copy">
                    <strong>{model.display_name || model.model_code} <span className={cn('a-badge', model.enabled ? 'a-badge--ok' : 'a-badge--warn')} style={{ marginLeft: 6 }}><i />{model.enabled ? '可用' : '停用'}</span></strong>
                    <span>{model.model_code} · {model.task_types.map(adminTaskTypeLabel).join(' / ') || '未配置任务类型'} · {normalizeBaseResolution(model.base_resolution).join('–') || '未配置基础分辨率'}</span>
                    <div className="aa-model__tags">
                      {model.quality?.length ? <span className="a-badge">质量 {model.quality.join('/')}</span> : null}
                      {model.supported_ratios?.length ? <span className="a-badge">比例 {model.supported_ratios.join('/')}</span> : null}
                      {model.output_format?.length ? <span className="a-badge">输出 {model.output_format.join('/')}</span> : null}
                      {!nativeAdapterTypes.includes(modelAccount.adapter_type) && model.cost_per_image ? <span className="a-badge">{model.cost_per_image} {model.currency}</span> : null}
                      {modelNeedsAttention(model) ? <span className="a-badge a-badge--warn"><i />待完善</span> : null}
                    </div>
                  </div>
                  <div className="aa-model__actions">
                    <button className="a-row-btn a-row-btn--primary" type="button" onClick={() => openModelDialog(editModelDraft(modelAccount, model))}>编辑</button>
                    <button className="a-row-btn" type="button" onClick={() => setTestDialog(newTestImageDialog(modelAccount, [model]))}>测试</button>
                    <button className="a-row-btn a-row-btn--danger" type="button" aria-label={`删除真实模型 ${model.model_code}`} onClick={() => { setMutationError(null); setDeleteTarget({ kind: 'model', account: modelAccount, model }) }}>删除</button>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="a-banner a-banner--info">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></svg>
            <div><strong style={{ fontSize: 13 }}>图片模型能力会参与路由与估价校验</strong><div className="a-hint">任务类型、基础分辨率、质量、尺寸模式、比例、像素尺寸、背景、压缩与输出格式缺失时，对应能力会被阻断。</div></div>
          </div>
        </Drawer>
      ) : null}

      {modelDialog ? (
        <Drawer
          stacked={Boolean(modelAccount)}
          wide
          title="图片真实模型配置"
          description={`${modelDialog.account.name} · ${modelDialog.displayName || '新增图片模型'}${modelDialog.modelCode ? ` · ${modelDialog.modelCode}` : ''}`}
          headerAside={<span className={cn('a-badge', modelDialog.enabled ? 'a-badge--ok' : 'a-badge--warn')}><i />{modelDialog.enabled ? '可用' : '停用'}</span>}
          onClose={closeModelDialog}
          footer={<>
            <span className={cn('a-badge', Object.keys(modelValidation).length ? 'a-badge--bad' : modelDirty ? 'a-badge--warn' : 'a-badge--ok')}><i />{Object.keys(modelValidation).length ? `${Object.keys(modelValidation).length} 项校验未通过` : modelDirty ? `${modelDirty} 项未保存` : '未修改'}</span>
            <div style={{ flex: 1 }} />
            <Button variant="ghost" size="sm" disabled={saving} onClick={closeModelDialog}>取消</Button>
            <Button variant="primary" size="sm" disabled={saving || Boolean(modelDialog.extraError) || Object.keys(modelValidation).length > 0} onClick={() => void saveModel()}>{saving ? '保存中...' : '保存模型'}</Button>
          </>}
        >
          {mutationError ? <InlineFeedback tone="danger" message={mutationError} /> : null}
          <div className="a-banner a-banner--info">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.5h.01" /></svg>
            <div>
              <strong style={{ fontSize: 13 }}>{getImageAdapterProfile(modelDialog.account.adapter_type).label} · 能力自适应过滤已生效</strong>
              <div className="a-hint">{getImageAdapterProfile(modelDialog.account.adapter_type).capabilityBanner}</div>
            </div>
          </div>
          <form className="a-form" onSubmit={(event) => event.preventDefault()}>
            <FormSection index={1} title="模型标识" description="已根据所属账号类型提供官方推荐预设，一键自动填充最佳能力组合。">
              {nativeAdapterTypes.includes(modelDialog.account.adapter_type) ? <LedgerField label="精确型号预设" hint="切换精确型号将自动填入对应官方能力规格与参考人民币成本档位（支持千问 Qwen、通义万相 Wan 2.7/2.6、即梦 Seedream 5.0 与 Gemini Banana 全系）。"><AdminSelect ariaLabel="精确型号预设" value={String((modelDialog.extra?.native_image as Record<string, unknown> | undefined)?.model ?? '')} options={[{ value: '', label: '选择型号（Endpoint ID 可随后填写）' }, ...nativeImagePresets.filter((code) => nativeImageProfile(code)?.adapter === modelDialog.account.adapter_type).map((code) => ({ value: code, label: code }))]} onValueChange={(selectedCode) => {
                const profile = nativeImageProfile(selectedCode)
                if (!profile) return
                const switchedExtra = switchNativePreset(modelDialog.extra, profile)
                const defaultNativePricing = defaultNativePricingForProfile(profile)
                const nextNative = {
                  ...(configValue(switchedExtra, ['native_image']) as Record<string, unknown> | undefined),
                  ...(defaultNativePricing ? { pricing: defaultNativePricing } : {}),
                }
                const supports4K = profile.size_modes.includes('4K')
                const supportsEdit = profile.operations.includes('edit')
                setModelDialog({
                  ...modelDialog,
                  modelCode: profile.model,
                  displayName: profile.model,
                  taskTypes: supportsEdit ? ['text_to_image', 'image_edit'] : ['text_to_image'],
                  base_resolution: supports4K ? ['1K', '2K', '4K'] : ['1K', '2K'],
                  maxReferenceImageCount: String(profile.max_reference_images),
                  maxImageCount: String(profile.max_output_images),
                  sizeModes: profile.adapter === 'gemini_banana' ? ['ratio'] : profile.adapter === 'qwen_image' ? ['auto', 'pixel'] : ['pixel'],
                  supportedRatios: profile.aspect_ratios ?? (profile.adapter === 'gemini_banana' ? ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '4:5', '5:4', '21:9'] : modelDialog.supportedRatios),
                  supportedPixelSizes: profile.adapter === 'qwen_image' ? ['1024x1024', '1536x1024', '1024x1536', '2048x2048'] : ['1024x1024', '1536x1536', '2048x2048'],
                  supportsCustomSize: profile.adapter !== 'gemini_banana',
                  minWidth: '16',
                  minHeight: '16',
                  maxWidth: '3840',
                  maxHeight: '3840',
                  supportedBackgrounds: [],
                  moderation: [],
                  quality: ['auto'],
                  outputFormat: profile.output_formats,
                  currency: 'CNY',
                  enabled: true,
                  extra: { ...modelDialog.extra, native_image: nextNative },
                })
              }} /></LedgerField> : getImageAdapterProfile(modelDialog.account.adapter_type).presets.length ? (
                <LedgerField label="官方常用型号一键预设" hint="选择后自动填充该型号所支持的尺寸模式、输出格式、背景、审核与参考成本。">
                  <AdminSelect
                    ariaLabel="官方常用型号一键预设"
                    value={getImageAdapterProfile(modelDialog.account.adapter_type).presets.some((p) => p.code === modelDialog.modelCode) ? modelDialog.modelCode : ''}
                    placeholder="选择预设型号一键填入（也可在下方手动输入任意模型代码）..."
                    options={getImageAdapterProfile(modelDialog.account.adapter_type).presets.map((preset) => ({
                      value: preset.code,
                      label: `${preset.displayName} (${preset.code})`,
                      description: preset.description,
                    }))}
                    onValueChange={(code) => {
                      const preset = getImageAdapterProfile(modelDialog.account.adapter_type).presets.find((p) => p.code === code)
                      if (!preset) return
                      setModelDialog({
                        ...modelDialog,
                        modelCode: preset.code,
                        displayName: preset.displayName,
                        taskTypes: preset.taskTypes,
                        base_resolution: preset.baseResolution,
                        sizeModes: preset.sizeModes,
                        supportedRatios: preset.supportedRatios,
                        supportedPixelSizes: preset.supportedPixelSizes,
                        supportsCustomRatio: preset.supportsCustomRatio,
                        supportsCustomSize: preset.supportsCustomSize,
                        quality: preset.quality,
                        outputFormat: preset.outputFormat,
                        supportedBackgrounds: preset.supportedBackgrounds,
                        supportsOutputCompression: preset.supportsOutputCompression,
                        moderation: preset.moderation,
                        maxImageCount: preset.maxImageCount,
                        maxReferenceImageCount: preset.maxReferenceImageCount,
                        costPerImage: preset.costPerImage,
                        currency: preset.currency,
                        enabled: true,
                      })
                    }}
                  />
                </LedgerField>
              ) : null}
              <div className="a-form__pair">
                <LedgerField label="模型代码" required hint="请求上游生图接口时发送的精确 model 标识（如 gpt-image-1.5、gemini-3.1-flash-image、qwen-image-3.0）。" error={modelValidation.modelCode}>
                  <input className="a-input" value={modelDialog.modelCode} onChange={(event) => setModelDialog({ ...modelDialog, modelCode: event.target.value })} placeholder="gpt-image-1.5" style={{ fontFamily: 'var(--font-admin-mono)' }} />
                </LedgerField>
                <LedgerField label="展示名称" hint="管理后台与路由候选列表中展示的易读名称，不影响上游 API 请求。" error={modelValidation.displayName}>
                  <input className="a-input" value={modelDialog.displayName} placeholder="用户或路由候选可见的友好名称" onChange={(event) => setModelDialog({ ...modelDialog, displayName: event.target.value })} />
                </LedgerField>
              </div>
              {activeImageRules?.modelCapabilityNote ? (
                <div className="rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] px-3 py-2 text-xs text-[var(--a-ink-2)]">
                  {activeImageRules.modelCapabilityNote}
                </div>
              ) : null}
              <LedgerField label="任务类型" required hint="勾选该模型支持的生图模式；未勾选「图片编辑」时将自动隐藏参考图数量配置。" error={modelValidation.taskTypes}>
                <div className="flex flex-wrap gap-2 rounded-lg border border-[var(--a-line)] bg-[var(--a-surface)] p-2.5">
                  {adminTaskTypeOptions.map((option) => (
                    <AdminCheckboxChip
                      key={option.value}
                      checked={modelDialog.taskTypes.includes(option.value)}
                      label={option.label}
                      meta={option.value}
                      onCheckedChange={(checked) => setModelDialog({ ...modelDialog, taskTypes: checked ? [...modelDialog.taskTypes, option.value] : modelDialog.taskTypes.filter((item) => item !== option.value) })}
                    />
                  ))}
                </div>
              </LedgerField>
              <SwitchField label="启用该模型" checked={modelDialog.enabled} onChange={(enabled) => setModelDialog({ ...modelDialog, enabled })} hint="开启后可绑定至图片路由候选参与线上流量调度。" />
            </FormSection>

            {nativeAdapterTypes.includes(modelDialog.account.adapter_type) ? <FormSection index={2} title="厂商原生成本（用于路由毛利率实时核算）" description="选择上方精确型号预设后自动填齐参考人民币成本；销售积分价统一在路由模型页配置。">
              {(['pricing'] as const).map((field) => {
                const local = configValue(modelDialog.extra, ['native_image', field])
                const inherited = configValue(modelDialog.account.extra, ['native_image', field])
                const profile = effectiveNativeProfile(modelDialog.extra, modelDialog.account.extra, modelDialog.modelCode)
                return <div key={field}>
                  <NativeImagePricingFields label="厂商原生成本" value={(local === undefined ? inherited : local) as NativeImagePricing | undefined} model={profile?.model ?? ''} profile={profile} enabled={modelDialog.enabled} onChange={(value) => setModelDialog({ ...modelDialog, extra: patchConfig(modelDialog.extra, ['native_image', field], value) })} />
                  {local !== undefined ? <button type="button" className="a-btn a-btn--sm" onClick={() => { if (window.confirm('移除本模型价格覆盖并继承账号价格？')) setModelDialog({ ...modelDialog, extra: patchConfig(modelDialog.extra, ['native_image', field], undefined) }) }}>恢复价格继承</button> : null}
                </div>
              })}
              {modelValidation.native ? <p className="a-field__error" role="alert">{modelValidation.native}</p> : null}
            </FormSection> : <FormSection index={2} title="上游单图成本（用于路由毛利率实时核算）" description="选择官方型号预设后自动填入参考成本，也可按实际采购折扣微调。">
              <div className="a-form__pair">
                <LedgerField label="单图成本" hint="上游接口每生成 1 张图片的采购成本单价；若为美元计价，路由成本计算器将自动按系统设置的美元汇率折算为人民币。" error={modelValidation.costPerImage}><AdminNumberInput mode="decimal" value={modelDialog.costPerImage} onValueChange={(costPerImage) => setModelDialog({ ...modelDialog, costPerImage })} /></LedgerField>
                <LedgerField label="币种" hint="与上游账单一致的结算币种（CNY 人民币或 USD 美元）。" error={modelValidation.currency}>
                  <AdminSelect
                    ariaLabel="成本币种"
                    value={modelDialog.currency}
                    options={[
                      { value: 'CNY', label: 'CNY（人民币 ¥）' },
                      { value: 'USD', label: 'USD（美元 $）' },
                    ]}
                    onValueChange={(currency) => setModelDialog({ ...modelDialog, currency })}
                  />
                </LedgerField>
              </div>
            </FormSection>}

            <FormSection index={3} title="模型能力规格与协议微调（可选）" description="已按所属平台与具体型号自动过滤不支持的参数，常规接入保持预设即可。">
              <AdminCollapsibleSection
                title="展开微调分辨率、画幅比例、输出格式与配额上限"
                summary={`分辨率 ${modelDialog.base_resolution.join('/') || '未设'} · 尺寸 ${(activeImageRules?.lockSingleSizeMode ? activeImageRules.allowedSizeModes : modelDialog.sizeModes).map(sizeModeLabel).join('/')} · 格式 ${modelDialog.outputFormat.join('/')}${activeImageRules?.supportsReferenceImages ? ` · 参考图 ≤ ${modelDialog.maxReferenceImageCount} 张` : ''}`}
                defaultOpen={Boolean(modelValidation.base_resolution || modelValidation.supportedRatios || modelValidation.supportedPixelSizes || modelValidation.minWidth || modelValidation.maxWidth || modelValidation.minHeight || modelValidation.maxHeight || modelValidation.maxImageCount || modelValidation.maxReferenceImageCount)}
              >
                <MultiSelectField label="基础分辨率" values={modelDialog.base_resolution} options={baseResolutionOptions} onChange={(base_resolution) => setModelDialog({ ...modelDialog, base_resolution })} customPlaceholder="自定义分辨率，如 8K" hint="模型支持的清晰度档位（1K / 2K / 4K），用于匹配路由模型的阶梯积分定价与尺寸换算。" error={modelValidation.base_resolution} />
                {activeImageRules?.supportsQualityParam ? (
                  <MultiSelectField
                    label="质量参数"
                    hint="上游接口原生支持的画质档位（如 GPT Image 的 auto/low/medium/high 或 DALL·E 3 的 standard/hd）。"
                    values={modelDialog.quality}
                    options={activeImageRules.qualityOptions}
                    onChange={(quality) => setModelDialog({ ...modelDialog, quality })}
                    customPlaceholder="自定义质量值"
                    normalize={normalizeLowerEnum}
                  />
                ) : null}
                {!activeImageRules?.lockSingleSizeMode ? (
                  <ChecklistField
                    label="尺寸模式"
                    hint="控制用户端通过「自动尺寸」「画幅比例」还是「精确像素宽高」指定画面尺寸。"
                    values={modelDialog.sizeModes}
                    options={sizeModeOptions.filter((opt) => (activeImageRules?.allowedSizeModes ?? ['auto', 'ratio', 'pixel']).includes(opt.value as 'auto' | 'ratio' | 'pixel'))}
                    onChange={(sizeModes) => setModelDialog(toggleSizeModes(modelDialog, sizeModes))}
                  />
                ) : null}
                {(activeImageRules?.lockSingleSizeMode ? activeImageRules.allowedSizeModes : modelDialog.sizeModes).includes('ratio') ? (
                  <>
                    <MultiSelectField
                      label="支持比例"
                      hint="用户端可选的画面宽高比（如 1:1、16:9、9:16；Banana 3.1 Flash 额外支持 1:4 / 4:1 / 1:8 / 8:1 扩展条幅）。"
                      values={modelDialog.supportedRatios}
                      options={activeImageRules?.ratioOptions ?? defaultRatios}
                      onChange={(supportedRatios) => setModelDialog({ ...modelDialog, supportedRatios })}
                      customPlaceholder="自定义比例，如 3:2"
                      normalize={normalizeRatio}
                      error={modelValidation.supportedRatios}
                    />
                    {activeImageRules?.supportsCustomRatioToggle ? (
                      <SwitchField label="允许用户自定义比例" checked={modelDialog.supportsCustomRatio} onChange={(supportsCustomRatio) => setModelDialog({ ...modelDialog, supportsCustomRatio })} hint="开启后允许用户在预设比例芯片之外输入自定义宽高比。" />
                    ) : null}
                  </>
                ) : null}
                {(activeImageRules?.lockSingleSizeMode ? activeImageRules.allowedSizeModes : modelDialog.sizeModes).includes('pixel') && activeImageRules?.supportsPixelBounds ? (
                  <>
                    <MultiSelectField
                      label="支持像素尺寸"
                      hint="按像素模式下用户端可直接选择的标准宽高分辨率（如 1024x1024、1536x1024、2048x2048）。"
                      values={modelDialog.supportedPixelSizes}
                      options={defaultPixelSizes}
                      onChange={(supportedPixelSizes) => setModelDialog({ ...modelDialog, supportedPixelSizes })}
                      customPlaceholder="自定义像素，如 2048x2048"
                      normalize={normalizePixelSize}
                      error={modelValidation.supportedPixelSizes}
                    />
                    {activeImageRules.supportsCustomSizeToggle ? (
                      <>
                        <SwitchField label="允许用户自定义尺寸" checked={modelDialog.supportsCustomSize} onChange={(supportsCustomSize) => setModelDialog({ ...modelDialog, supportsCustomSize })} hint="启用后，用户可自由输入满足下方像素边界的宽高数值（仅支持任意分辨率的模型如 Qwen / Seedream 建议开启）。" />
                        {modelDialog.supportsCustomSize ? (
                          <>
                            <div className="a-form__pair">
                              <LedgerField label="最小宽度" hint="自定义像素宽度的最小允许值（px）。" error={modelValidation.minWidth}><AdminNumberInput mode="integer" suffix="px" value={modelDialog.minWidth} onValueChange={(minWidth) => setModelDialog({ ...modelDialog, minWidth })} /></LedgerField>
                              <LedgerField label="最大宽度" hint="自定义像素宽度的最大允许值（px，不超过 3840）。" error={modelValidation.maxWidth}><AdminNumberInput mode="integer" suffix="px" value={modelDialog.maxWidth} onValueChange={(maxWidth) => setModelDialog({ ...modelDialog, maxWidth })} /></LedgerField>
                            </div>
                            <div className="a-form__pair">
                              <LedgerField label="最小高度" hint="自定义像素高度的最小允许值（px）。" error={modelValidation.minHeight}><AdminNumberInput mode="integer" suffix="px" value={modelDialog.minHeight} onValueChange={(minHeight) => setModelDialog({ ...modelDialog, minHeight })} /></LedgerField>
                              <LedgerField label="最大高度" hint="自定义像素高度的最大允许值（px，不超过 3840）。" error={modelValidation.maxHeight}><AdminNumberInput mode="integer" suffix="px" value={modelDialog.maxHeight} onValueChange={(maxHeight) => setModelDialog({ ...modelDialog, maxHeight })} /></LedgerField>
                            </div>
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </>
                ) : null}
                {activeImageRules && activeImageRules.outputFormatOptions.length > 1 ? (
                  <MultiSelectField
                    label="输出格式"
                    hint="上游模型原生支持返回的图片编码格式（透明背景仅在 PNG / WebP 下生效）。"
                    values={modelDialog.outputFormat}
                    options={activeImageRules.outputFormatOptions}
                    onChange={(outputFormat) => setModelDialog({ ...modelDialog, outputFormat })}
                    customPlaceholder="自定义格式"
                    normalize={normalizeLowerEnum}
                  />
                ) : null}
                {activeImageRules?.supportsBackgroundParam ? (
                  <MultiSelectField label="支持背景" values={modelDialog.supportedBackgrounds} options={backgroundOptions} onChange={(supportedBackgrounds) => setModelDialog({ ...modelDialog, supportedBackgrounds })} customPlaceholder="自定义背景值" normalize={normalizeLowerEnum} hint="仅 OpenAI GPT Image 原生支持 transparent 透明图层背景。" />
                ) : null}
                {activeImageRules?.supportsCompressionToggle ? (
                  <SwitchField label="支持输出压缩质量" checked={modelDialog.supportsOutputCompression} onChange={(supportsOutputCompression) => setModelDialog({ ...modelDialog, supportsOutputCompression })} hint="开启后在 JPEG / WebP 输出格式下开放 1–100 图像有损压缩比调节。" />
                ) : null}
                {activeImageRules?.supportsModerationParam ? (
                  <MultiSelectField label="审核等级" values={modelDialog.moderation} options={moderationOptions} onChange={(moderation) => setModelDialog({ ...modelDialog, moderation })} customPlaceholder="自定义审核等级" normalize={normalizeLowerEnum} hint="OpenAI 官方审核策略（auto / low）；若所接入的第三方兼容中转网关不支持 moderation 字段，请清空此项即可避免报错。" />
                ) : null}
                {activeImageRules?.supportsBatchOutput || activeImageRules?.supportsReferenceImages ? (
                  <div className="a-form__pair">
                    {activeImageRules.supportsBatchOutput ? (
                      <LedgerField
                        label="单次请求最大出图数（n）"
                        hint={`上游单次 API 请求原生允许并发生成的图片张数（当前型号上限 ${activeImageRules.maxNativeOutputCount} 张）；用户请求超出时由平台自动拆批执行。`}
                        error={modelValidation.maxImageCount}
                      >
                        <input className="a-input a-num" type="text" inputMode="numeric" min="1" max="10" value={modelDialog.maxImageCount} onChange={(event) => setModelDialog({ ...modelDialog, maxImageCount: sanitizeNumericInput(event.target.value, 'integer') })} />
                      </LedgerField>
                    ) : null}
                    {activeImageRules.supportsReferenceImages ? (
                      <LedgerField
                        label="最大参考图张数"
                        hint={`图像编辑或垫图生图时单次最多可上传的参考图数量（当前型号建议上限 ${activeImageRules.maxReferenceImagesCap} 张）。`}
                        error={modelValidation.maxReferenceImageCount}
                      >
                        <AdminNumberInput mode="integer" value={modelDialog.maxReferenceImageCount} onValueChange={(maxReferenceImageCount) => setModelDialog({ ...modelDialog, maxReferenceImageCount })} />
                      </LedgerField>
                    ) : null}
                  </div>
                ) : null}
                <ImageConfigurationFields compact scope="model" extra={modelDialog.extra} inherited={modelDialog.account.extra} adapter={modelDialog.account.adapter_type} profile={effectiveNativeProfile(modelDialog.extra, modelDialog.account.extra, modelDialog.modelCode)} onChange={(extra) => setModelDialog({ ...modelDialog, extra })} />
              </AdminCollapsibleSection>
            </FormSection>
          </form>
        </Drawer>
      ) : null}

      {testDialog ? (
        <Drawer
          title="测试图片模型"
          description={`${testDialog.account.name} · 使用真实账号发起一次上游请求`}
          onClose={() => setTestDialog(null)}
          footer={<><Button variant="ghost" size="sm" disabled={testing} onClick={() => setTestDialog(null)}>关闭</Button><div style={{ flex: 1 }} /><Button variant="primary" size="sm" disabled={testing || !testDialog.modelId || !testDialog.prompt.trim()} onClick={() => void runTestImage()}>{testing ? '测试中...' : '开始测试'}</Button></>}
        >
          <form className="a-form" onSubmit={(event) => event.preventDefault()}>
            <FormSection title="测试参数" description="测试不会创建用户任务，也不会扣减积分。">
              <LedgerField label="测试模型"><select className="a-select" value={testDialog.modelId} onChange={(event) => { const selected = (modelsByAccount[String(testDialog.account.id)] ?? []).find((model) => String(model.id) === event.target.value); if (selected) setTestDialog(rebuildTestImageDialog(testDialog, selected)) }}>{(modelsByAccount[String(testDialog.account.id)] ?? []).filter((model) => model.enabled).map((model) => <option key={String(model.id)} value={String(model.id)}>{model.display_name || model.model_code}</option>)}</select></LedgerField>
              {!nativeAdapterTypes.includes(testDialog.account.adapter_type) ? <LedgerField label="来源模式"><select className="a-select" value={testDialog.sourceMode} onChange={(event) => setTestDialog({ ...testDialog, sourceMode: event.target.value, result: undefined, error: undefined })}><option value="images">Images API</option><option value="codex_responses">Codex Responses</option></select></LedgerField> : null}
              <LedgerField label="尺寸模式"><select className="a-select" value={testDialog.sizeMode} onChange={(event) => setTestDialog({ ...testDialog, sizeMode: event.target.value, result: undefined, error: undefined })}>{selectedTestSizeModes.map((option) => <option key={option} value={option}>{sizeModeLabel(option)}</option>)}</select></LedgerField>
              {testDialog.sizeMode === 'ratio' ? <div className="a-form__pair"><LedgerField label="比例">{selectedTestModel?.supports_custom_ratio ? <><input className="a-input" list="test-model-ratios" value={testDialog.aspectRatio} onChange={(event) => setTestDialog({ ...testDialog, aspectRatio: event.target.value, result: undefined, error: undefined })} /><datalist id="test-model-ratios">{(effectiveNativeProfile(selectedTestModel?.extra, testDialog.account.extra, selectedTestModel?.model_code ?? '')?.aspect_ratios ?? selectedTestModel?.supported_ratios ?? []).map((option) => <option key={option} value={option} />)}</datalist></> : <AdminSelect ariaLabel="测试比例" value={testDialog.aspectRatio} options={(effectiveNativeProfile(selectedTestModel?.extra, testDialog.account.extra, selectedTestModel?.model_code ?? '')?.aspect_ratios ?? selectedTestModel?.supported_ratios ?? []).map((option) => ({ value: option, label: option }))} onValueChange={(next) => setTestDialog({ ...testDialog, aspectRatio: next, result: undefined, error: undefined })} />}</LedgerField><LedgerField label="基础分辨率"><select className="a-select" value={testDialog.baseResolution} onChange={(event) => setTestDialog({ ...testDialog, baseResolution: event.target.value, result: undefined, error: undefined })}>{normalizeBaseResolution(effectiveNativeProfile(selectedTestModel?.extra, testDialog.account.extra, selectedTestModel?.model_code ?? '')?.aspect_ratios?.length ? effectiveNativeProfile(selectedTestModel?.extra, testDialog.account.extra, selectedTestModel?.model_code ?? '')?.size_modes : selectedTestModel?.base_resolution ?? []).map((option) => <option key={option} value={option}>{option}</option>)}</select></LedgerField></div> : testDialog.sizeMode === 'pixel' ? <LedgerField label="像素尺寸">{selectedTestModel?.supports_custom_size ? <><input className="a-input" list="test-model-pixel-sizes" value={testDialog.requestedSize} onChange={(event) => setTestDialog({ ...testDialog, requestedSize: event.target.value, result: undefined, error: undefined })} /><datalist id="test-model-pixel-sizes">{(selectedTestModel?.supported_pixel_sizes ?? []).map((option) => <option key={option} value={option} />)}</datalist></> : <AdminSelect ariaLabel="测试像素尺寸" value={testDialog.requestedSize} options={(selectedTestModel?.supported_pixel_sizes ?? []).map((option) => ({ value: option, label: option }))} onValueChange={(next) => setTestDialog({ ...testDialog, requestedSize: next, result: undefined, error: undefined })} />}</LedgerField> : null}
              <div className="a-form__pair">
                {testImageRules?.supportsQualityParam ? <LedgerField label="质量参数"><select className="a-select" value={testDialog.quality} onChange={(event) => setTestDialog({ ...testDialog, quality: event.target.value, result: undefined, error: undefined })}>{selectedTestQualities.map((option) => <option key={option} value={option}>{option}</option>)}</select></LedgerField> : null}
                <LedgerField label="输出格式"><select className="a-select" value={testDialog.outputFormat} onChange={(event) => setTestDialog({ ...testDialog, outputFormat: event.target.value, result: undefined, error: undefined })}>{selectedTestFormats.map((option) => <option key={option} value={option}>{option}</option>)}</select></LedgerField>
              </div>
              {testImageRules?.supportsBackgroundParam || (selectedTestModel?.supports_output_compression && (testDialog.outputFormat === 'jpeg' || testDialog.outputFormat === 'webp')) ? (
                <div className="a-form__pair">
                  {testImageRules?.supportsBackgroundParam ? <LedgerField label="背景"><select className="a-select" value={testDialog.background} onChange={(event) => setTestDialog(changeTestImageBackground(testDialog, event.target.value, selectedTestFormats))}><option value="">不传</option>{selectedTestBackgrounds.map((option) => <option key={option} value={option}>{option}</option>)}</select></LedgerField> : null}
                  {selectedTestModel?.supports_output_compression && (testDialog.outputFormat === 'jpeg' || testDialog.outputFormat === 'webp') ? <LedgerField label="压缩质量"><input className="a-input" type="number" min="1" max="100" value={testDialog.outputCompression} onChange={(event) => setTestDialog({ ...testDialog, outputCompression: event.target.value, result: undefined, error: undefined })} /></LedgerField> : null}
                </div>
              ) : null}
              {testImageRules?.supportsModerationParam && selectedTestModel?.moderation?.length ? (
                <LedgerField label="审核等级"><select className="a-select" value={testDialog.moderation} onChange={(event) => setTestDialog({ ...testDialog, moderation: event.target.value, result: undefined, error: undefined })}>{selectedTestModeration.map((option) => <option key={option} value={option}>{option}</option>)}</select></LedgerField>
              ) : null}
              <LedgerField label="提示词"><textarea className="a-textarea" value={testDialog.prompt} onChange={(event) => setTestDialog({ ...testDialog, prompt: event.target.value, result: undefined, error: undefined })} rows={4} /></LedgerField>
            </FormSection>
            {testing ? (
              <section className="cfg-test-media" aria-live="polite" aria-busy="true">
                <div className="a-skeleton cfg-test-media__frame" />
                <div className="cfg-test-media__status">
                  <div className="cfg-test-progress" role="progressbar" aria-label="正在生成测试图片"><i /></div>
                  <strong>正在请求真实上游模型...</strong>
                  <span className="a-hint">这通常需要数秒，完成后会在此显示图片结果。</span>
                </div>
              </section>
            ) : testDialog.error ? (
              <InlineFeedback tone="danger" message={testDialog.error} />
            ) : testDialog.result ? (
              <section className="cfg-test-media">
                {testDialog.result.image_url ? (
                  <img className="cfg-test-media__image" src={adminApi.modelAccountTestImageUrl(testDialog.result.image_url, accessToken)} alt="测试图片结果" />
                ) : (
                  <div className="cfg-test-media__missing">上游未返回图片结果</div>
                )}
                <div className="cfg-test-meta">
                  <Badge tone="success">{testDialog.result.status}</Badge>
                  <Badge>{testDialog.result.width ?? 0} × {testDialog.result.height ?? 0}</Badge>
                  <Badge>{testDialog.result.elapsed_ms} ms</Badge>
                  {testDialog.result.provider_request_id ? <Badge>请求 {testDialog.result.provider_request_id}</Badge> : null}
                </div>
                {testActualParams.length ? (
                  <div className="cfg-test-params">
                    {testActualParams.map(([key, value]) => <span key={key} className="a-badge">{key}: {value}</span>)}
                  </div>
                ) : null}
              </section>
            ) : (
              <section className="cfg-test-media__idle">
                <ImageIcon aria-hidden="true" />
                <strong>尚无测试结果</strong>
                <span className="a-hint">填写参数后开始测试，图片会显示在这里。</span>
              </section>
            )}
          </form>
        </Drawer>
      ) : null}

      {deleteTarget ? (
        <Modal
          title={deleteTarget.kind === 'account' ? '删除接入账号' : '删除真实模型'}
          detail={deleteTarget.kind === 'account' ? deleteTarget.account.name : `${deleteTarget.account.name} / ${deleteTarget.model.model_code}`}
          onClose={() => { if (!deleting) setDeleteTarget(null) }}
          footer={<><Button variant="ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>取消</Button><Button variant="danger" disabled={deleting} onClick={() => void confirmDelete()}>{deleting ? '删除中...' : '确认删除'}</Button></>}
        >
          {mutationError ? <InlineFeedback tone="danger" message={mutationError} /> : null}
          <p className="m-0 text-sm leading-6 text-[var(--a-ink-2)]">删除后该配置不再参与新请求，历史任务仍按已保存的模型快照展示。</p>
        </Modal>
      ) : null}
    </section>
  )
}

function accountColumns({ modelsByAccount, onEdit, onConfigureModels, onTest, onDelete }: {
  modelsByAccount: Record<string, ModelAccountModel[]>
  onEdit: (account: ModelAccount) => void
  onConfigureModels: (account: ModelAccount) => void
  onTest: (account: ModelAccount) => void
  onDelete: (account: ModelAccount) => void
}): ColumnDef<ModelAccount>[] {
  void providerAuthLabel
  return [
    {
      key: 'account',
      title: '账号名称',
      width: 'minmax(200px,1.8fr)',
      render: (account) => (
        <span className="cfg-account-cell">
          <span className="cfg-account-cell__logo">{account.name.slice(0, 1).toUpperCase()}</span>
          <span className="a-cell-stack">
            <strong>{account.name}</strong>
          </span>
        </span>
      ),
    },
    {
      key: 'adapter',
      title: '接入方式',
      width: 'minmax(140px,1fr)',
      render: (account) => <Badge tone="primary">{providerAdapterLabel(account.adapter_type)}</Badge>,
    },
    {
      key: 'baseUrl',
      title: 'Base URL',
      width: 'minmax(210px,1.9fr)',
      kind: 'code',
      render: (account) => <code className="a-mono text-[11.5px]" title={account.base_url}>{account.base_url}</code>,
    },
    {
      key: 'credentials',
      title: '密钥',
      width: 'minmax(100px,.8fr)',
      render: (account) => <Badge tone={account.credentials_status?.has_api_key ? 'success' : 'danger'}>{credentialsStatusLabel(account.credentials_status?.has_api_key)}</Badge>,
    },
    {
      key: 'models',
      title: '已配模型',
      width: 'minmax(90px,.7fr)',
      align: 'right',
      kind: 'number',
      render: (account) => <span className="a-num font-semibold">{modelsByAccount[String(account.id)]?.length ?? 0} 个</span>,
    },
    {
      key: 'status',
      title: '状态',
      width: 'minmax(86px,.6fr)',
      render: (account) => <Badge tone={modelAccountStatusTone(account.status)}>{modelAccountStatusLabel(account.status)}</Badge>,
    },
    {
      key: 'actions',
      title: '操作',
      width: 'minmax(220px,1.4fr)',
      align: 'right',
      render: (account) => (
        <span className="a-row-actions">
          <button className="a-row-btn" type="button" onClick={() => onEdit(account)}>编辑</button>
          <button className="a-row-btn a-row-btn--primary" type="button" onClick={() => onConfigureModels(account)}>{accountPrimaryActionLabel}</button>
          <button className="a-row-btn" type="button" onClick={() => onTest(account)}>测试</button>
          <button className="a-icon-btn" style={{ width: 32, height: 32 }} type="button" aria-label={`删除账号 ${account.name}`} title="删除账号" onClick={() => onDelete(account)}><Trash2 className="size-4" /></button>
        </span>
      ),
    },
  ]
}

function accountsSecondaryLabel(account: ModelAccount) {
  if (account.status === 'error') return '异常 · 查看账号配置'
  if (account.status === 'disabled') return '停用'
  return account.extra?.source_mode === 'codex_responses' ? 'Codex Responses' : '主账号'
}

function accountStatusTone(status: string) {
  if (status === 'enabled') return 'a-badge--ok'
  if (status === 'error') return 'a-badge--bad'
  return 'a-badge--warn'
}

function editAccountDraft(row: ModelAccount): AccountDraft {
  return { id: row.id, name: row.name, adapterType: row.adapter_type, authType: row.auth_type, baseUrl: row.base_url, apiKey: '', priority: String(row.priority), weight: String(row.weight), concurrencyLimit: String(row.concurrency_limit), timeoutMS: String(row.timeout_ms), status: row.status, sourceMode: sourceModeFromExtra(row.extra), extra: row.extra }
}

function newModelDraft(account: ModelAccount): ModelDraft {
  const profile = getImageAdapterProfile(account.adapter_type)
  const initialSizeModes = profile.allowedSizeModes.includes('ratio') ? ['ratio'] : [profile.allowedSizeModes[0] ?? 'pixel']
  return {
    account,
    modelCode: '',
    displayName: '',
    taskTypes: ['text_to_image'],
    base_resolution: ['1K', '2K'],
    quality: ['auto'],
    maxReferenceImageCount: '5',
    maxImageCount: '1',
    sizeModes: initialSizeModes,
    supportedRatios: defaultRatios,
    supportsCustomRatio: false,
    supportedPixelSizes: defaultPixelSizes,
    supportsCustomSize: false,
    minWidth: '512',
    maxWidth: '3840',
    minHeight: '512',
    maxHeight: '3840',
    supportedBackgrounds: profile.supportsBackgroundParam ? ['auto'] : [],
    outputFormat: ['png'],
    supportsOutputCompression: false,
    moderation: profile.supportsModerationParam ? ['auto'] : [],
    costPerImage: '0.00000',
    currency: nativeAdapterTypes.includes(account.adapter_type) ? 'CNY' : 'USD',
    enabled: false,
  }
}

function editModelDraft(account: ModelAccount, row: ModelAccountModel): ModelDraft {
  return { account, row, extra: row.extra, modelCode: row.model_code, displayName: row.display_name, taskTypes: row.task_types, base_resolution: normalizeBaseResolution(row.base_resolution), quality: normalizeLowerEnums(row.quality ?? ['auto']), maxReferenceImageCount: String(row.max_reference_image_count ?? 5), maxImageCount: String(row.max_image_count ?? 1), sizeModes: row.size_modes?.length ? row.size_modes : ['ratio'], supportedRatios: row.supported_ratios?.length ? row.supported_ratios : defaultRatios, supportsCustomRatio: Boolean(row.supports_custom_ratio), supportedPixelSizes: row.supported_pixel_sizes?.length ? row.supported_pixel_sizes : defaultPixelSizes, supportsCustomSize: Boolean(row.supports_custom_size), minWidth: String(row.min_width ?? 512), maxWidth: String(row.max_width ?? 3840), minHeight: String(row.min_height ?? 512), maxHeight: String(row.max_height ?? 3840), supportedBackgrounds: normalizeLowerEnums(row.supported_backgrounds ?? []), outputFormat: normalizeLowerEnums(row.output_format ?? ['png']), supportsOutputCompression: Boolean(row.supports_output_compression), moderation: normalizeLowerEnums(row.moderation ?? ['auto']), costPerImage: row.cost_per_image, currency: row.currency, enabled: row.enabled }
}

function modelPayload(rawDraft: ModelDraft) {
  const rules = resolveImageModelCapabilityRules(rawDraft.account.adapter_type, rawDraft.modelCode, rawDraft.taskTypes)
  const effectiveSizeModes = rules.lockSingleSizeMode
    ? [...rules.allowedSizeModes]
    : rawDraft.sizeModes.filter((m) => rules.allowedSizeModes.includes(m as 'auto' | 'ratio' | 'pixel'))
  const normalizedSizeModes = effectiveSizeModes.length ? effectiveSizeModes : [rules.allowedSizeModes[0] ?? 'auto']
  const effectiveOutputFormats = rules.outputFormatOptions.length === 1
    ? [...rules.outputFormatOptions]
    : rawDraft.outputFormat.length
      ? rawDraft.outputFormat
      : [rules.outputFormatOptions[0] ?? 'png']
  const draft: ModelDraft = {
    ...rawDraft,
    sizeModes: normalizedSizeModes,
    outputFormat: effectiveOutputFormats,
    quality: rules.supportsQualityParam ? rawDraft.quality : ['auto'],
    supportsCustomRatio: rules.supportsCustomRatioToggle && normalizedSizeModes.includes('ratio') ? rawDraft.supportsCustomRatio : false,
    supportedBackgrounds: rules.supportsBackgroundParam ? rawDraft.supportedBackgrounds : [],
    supportsCustomSize: rules.supportsCustomSizeToggle && normalizedSizeModes.includes('pixel') ? rawDraft.supportsCustomSize : false,
    supportsOutputCompression: rules.supportsCompressionToggle ? rawDraft.supportsOutputCompression : false,
    moderation: rules.supportsModerationParam ? rawDraft.moderation : [],
    maxImageCount: rules.supportsBatchOutput
      ? String(Math.min(rules.maxNativeOutputCount, Math.max(1, Number(rawDraft.maxImageCount) || 1)))
      : '1',
    maxReferenceImageCount: rules.supportsReferenceImages
      ? String(Math.min(rules.maxReferenceImagesCap, Math.max(0, Number(rawDraft.maxReferenceImageCount) || 0)))
      : '0',
  }
  const extra: Record<string, unknown> = { ...draft.extra, media_type: 'image' }
  return {
    extra,
    model_code: draft.modelCode,
    display_name: draft.displayName,
    task_types: draft.taskTypes,
    base_resolution: draft.base_resolution,
    quality: draft.quality,
    max_reference_image_count: Number(draft.maxReferenceImageCount),
    max_image_count: Number(draft.maxImageCount),
    size_modes: draft.sizeModes,
    supported_ratios: draft.supportedRatios,
    supported_pixel_sizes: draft.supportedPixelSizes,
    supports_custom_ratio: draft.supportsCustomRatio,
    supported_backgrounds: draft.supportedBackgrounds,
    supports_custom_size: draft.supportsCustomSize,
    min_width: Number(draft.minWidth),
    max_width: Number(draft.maxWidth),
    min_height: Number(draft.minHeight),
    max_height: Number(draft.maxHeight),
    output_format: draft.outputFormat,
    supports_output_compression: draft.supportsOutputCompression,
    moderation: draft.moderation,
    cost_per_image: draft.costPerImage,
    currency: draft.currency,
    enabled: draft.enabled,
  }
}

function newTestImageDialog(account: ModelAccount, models: ModelAccountModel[]): TestImageDialog {
  const enabledModels = models.filter((model) => model.enabled)
  const selected = enabledModels.find((model) => model.model_code === 'gpt-image-2') ?? enabledModels[0] ?? models[0]
  return buildTestImageDialog(account, selected, defaultTestPrompt, sourceModeFromExtra(account.extra))
}

function rebuildTestImageDialog(current: TestImageDialog, selected: ModelAccountModel): TestImageDialog {
  return buildTestImageDialog(current.account, selected, current.prompt, current.sourceMode)
}

function buildTestImageDialog(account: ModelAccount, selected: ModelAccountModel | undefined, prompt: string, sourceMode: string): TestImageDialog {
  const modes = selected?.size_modes ?? []
  const sizeMode = modes.includes('auto') ? 'auto' : modes.includes('ratio') ? 'ratio' : 'pixel'
  const background = selected?.supported_backgrounds?.[0] ?? ''
  const configuredFormats = normalizeLowerEnums(selected?.output_format ?? ['png'])
  const outputFormat = background === 'transparent'
    ? configuredFormats.find((format) => format === 'png' || format === 'webp') ?? 'png'
    : configuredFormats[0] ?? 'png'
  return { account, modelId: selected ? String(selected.id) : '', prompt, sourceMode, sizeMode, requestedSize: selected?.supported_pixel_sizes?.[0] ?? '1024x1024', baseResolution: normalizeBaseResolution(selected?.base_resolution ?? ['1K'])[0] ?? '1K', quality: selected?.quality?.[0] ?? 'auto', outputFormat, background, outputCompression: String(selected?.output_compression ?? 100), moderation: selected?.moderation?.[0] ?? 'auto', aspectRatio: selected?.supported_ratios?.[0] ?? '1:1' }
}

function testModelSizeModes(model?: ModelAccountModel) {
  const modes = (model?.size_modes ?? []).filter((mode) => mode === 'auto' || mode === 'ratio' || mode === 'pixel')
  return modes.length ? modes : ['ratio']
}

function testModelOptions(values: string[] | undefined, fallback: string[]) {
  const options = normalizeLowerEnums(values ?? [])
  return options.length ? options : fallback
}

function sizeModeLabel(mode: string) {
  if (mode === 'auto') return '自动'
  if (mode === 'pixel') return '按像素'
  return '按比例'
}

function changeTestImageBackground(dialog: TestImageDialog, background: string, availableFormats: string[]): TestImageDialog {
  const outputFormat = background === 'transparent' && dialog.outputFormat !== 'png' && dialog.outputFormat !== 'webp'
    ? availableFormats.find((format) => format === 'png' || format === 'webp') ?? 'png'
    : dialog.outputFormat
  return { ...dialog, background, outputFormat, result: undefined, error: undefined }
}

function toggleSizeModes(draft: ModelDraft, next: string[]): ModelDraft {
  const sizeModes = next.length ? next : ['auto']
  return {
    ...draft,
    sizeModes,
    supportsCustomSize: sizeModes.includes('pixel') ? draft.supportsCustomSize : false,
    supportsCustomRatio: sizeModes.includes('ratio') ? draft.supportsCustomRatio : false,
  }
}

function validateAccountDraft(draft: AccountDraft): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!draft.name.trim()) errors.name = '请填写账号名称。'
  if (!draft.baseUrl.trim()) errors.baseUrl = '请填写 Base URL。'
  else if (!/^https?:\/\//i.test(draft.baseUrl.trim())) errors.baseUrl = 'Base URL 必须以 http:// 或 https:// 开头。'
  if (!Number.isFinite(Number(draft.priority)) || Number(draft.priority) < 0) errors.priority = '优先级必须是非负整数。'
  if (!Number.isFinite(Number(draft.weight)) || Number(draft.weight) < 0) errors.weight = '权重必须是非负整数。'
  if (!Number.isInteger(Number(draft.concurrencyLimit)) || Number(draft.concurrencyLimit) < 1) errors.concurrencyLimit = '并发上限必须大于 0。'
  if (!Number.isInteger(Number(draft.timeoutMS)) || Number(draft.timeoutMS) < 1000) errors.timeoutMS = '超时至少为 1000 毫秒。'
  return errors
}

function accountDraftDirtyCount(draft: AccountDraft, existing?: ModelAccount): number {
  const baseline = existing ? editAccountDraft(existing) : blankAccount
  const fields: Array<[string, string]> = [
    ['name', draft.name], ['adapterType', draft.adapterType], ['authType', draft.authType], ['baseUrl', draft.baseUrl],
    ['priority', draft.priority], ['weight', draft.weight], ['concurrencyLimit', draft.concurrencyLimit], ['timeoutMS', draft.timeoutMS],
    ['status', draft.status], ['sourceMode', draft.sourceMode],
  ]
  let count = fields.filter(([key, value]) => String((baseline as unknown as Record<string, unknown>)[key] ?? '') !== String(value)).length
  if (JSON.stringify(draft.extra) !== JSON.stringify(baseline.extra)) count += 1
  if (draft.apiKey) count += 1
  return count
}

function validateModelDraft(draft: ModelDraft): Record<string, string> {
  const rules = resolveImageModelCapabilityRules(draft.account.adapter_type, draft.modelCode, draft.taskTypes)
  const effectiveModes = rules.lockSingleSizeMode ? rules.allowedSizeModes : draft.sizeModes
  const errors: Record<string, string> = {}
  if (!draft.modelCode.trim()) errors.modelCode = '请填写模型代码。'
  if (!draft.taskTypes.length) errors.taskTypes = '至少选择一种图片任务类型。'
  if (!draft.base_resolution.length) errors.base_resolution = '至少配置一个基础分辨率。'
  if (effectiveModes.includes('ratio') && !draft.supportedRatios.length) errors.supportedRatios = '按比例模式至少需要一种比例。'
  if (effectiveModes.includes('pixel') && rules.supportsPixelBounds && !draft.supportedPixelSizes.length) errors.supportedPixelSizes = '按像素模式至少需要一个像素尺寸。'
  if (effectiveModes.includes('pixel') && rules.supportsCustomSizeToggle && draft.supportsCustomSize) {
    if (Number(draft.minWidth) < 16 || Number(draft.minWidth) > Number(draft.maxWidth)) errors.minWidth = '最小宽度需大于等于 16 且不超过最大宽度。'
    if (Number(draft.maxWidth) > 3840) errors.maxWidth = '最大宽度不能超过 3840。'
    if (Number(draft.minHeight) < 16 || Number(draft.minHeight) > Number(draft.maxHeight)) errors.minHeight = '最小高度需大于等于 16 且不超过最大高度。'
    if (Number(draft.maxHeight) > 3840) errors.maxHeight = '最大高度不能超过 3840。'
  }
  if (rules.supportsBatchOutput && (!Number.isInteger(Number(draft.maxImageCount)) || Number(draft.maxImageCount) < 1)) errors.maxImageCount = '最大出图数至少为 1。'
  if (rules.supportsReferenceImages && (!Number.isInteger(Number(draft.maxReferenceImageCount)) || Number(draft.maxReferenceImageCount) < 0)) errors.maxReferenceImageCount = '最大参考图不能为负数。'
  if (!nativeAdapterTypes.includes(draft.account.adapter_type) && (!Number.isFinite(Number(draft.costPerImage)) || Number(draft.costPerImage) < 0)) errors.costPerImage = '单图成本必须是非负数字。'
  if (!draft.currency.trim()) errors.currency = '请填写币种。'
  if (nativeAdapterTypes.includes(draft.account.adapter_type)) {
    const nativeErrors = nativeConfigurationErrors(draft.extra, draft.account.extra, draft.modelCode, draft.enabled)
    if (nativeErrors.length) errors.native = nativeErrors.join(' ')
  }
  return errors
}

function modelDraftDirtyCount(draft: ModelDraft): number {
  if (!draft.row) return modelPayload(draft).model_code ? 1 : 0
  const baseline = editModelDraft(draft.account, draft.row)
  return JSON.stringify(modelPayload(draft)) === JSON.stringify(modelPayload(baseline)) ? 0 : 1
}

function modelNeedsAttention(model: ModelAccountModel) {
  const hasBaseResolution = normalizeBaseResolution(model.base_resolution).length > 0
  const hasRatio = !model.size_modes?.includes('ratio') || Boolean(model.supported_ratios?.length)
  const hasPixel = !model.size_modes?.includes('pixel') || Boolean(model.supported_pixel_sizes?.length)
  return !hasBaseResolution || !hasRatio || !hasPixel
}

function normalizeBaseResolution(values?: string[] | null) {
  return (values ?? []).map(normalizeBaseResolutionValue).filter(Boolean)
}

function normalizeBaseResolutionValue(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (trimmed.toLowerCase() === 'auto') return ''
  return trimmed.toUpperCase()
}

function normalizeLowerEnum(value: string) {
  return value.trim().toLowerCase()
}

function normalizeLowerEnums(values: string[]) {
  return values.map(normalizeLowerEnum).filter(Boolean)
}

function defaultNativePricingForProfile(profile: ReturnType<typeof nativeImageProfile>): NativeImagePricing | undefined {
  if (!profile) return undefined
  if (profile.adapter === 'gemini_banana') {
    return {
      currency: 'CNY',
      model: profile.model,
      version: profile.version,
      input_cny: 0,
      free_input_images: 14,
      layer_pricing_confirmed: false,
      output_tiers: profile.model === 'gemini-nano-banana-3'
        ? [{ name: '1K', max_pixels: 1572864, cny: 0.095 }, { name: '2K', max_pixels: 4500000, cny: 0.153 }, { name: '4K', max_pixels: 17203200, cny: 0.267 }]
        : [{ name: '1K', max_pixels: 1572864, cny: 0.064 }, { name: '2K', max_pixels: 4500000, cny: 0.095 }, { name: '4K', max_pixels: 17203200, cny: 0.143 }],
    }
  }
  if (profile.adapter === 'seedream_image') {
    const isPro = profile.model.includes('-pro-')
    const tiers = isPro
      ? [{ name: '1K', max_pixels: 2610000, cny: 0.3 }, { name: '2K', max_pixels: profile.max_pixels, cny: 0.6 }]
      : [{ name: '2K', max_pixels: profile.max_pixels, cny: 0.12 }]
    return {
      currency: 'CNY',
      model: profile.model,
      version: profile.version,
      input_cny: isPro ? 0.02 : 0,
      free_input_images: isPro ? 1 : 0,
      layer_pricing_confirmed: true,
      layer_base_cny: isPro ? 0.3 : 0.12,
      layer_tiers: tiers,
      output_tiers: tiers,
    }
  }
  if (profile.model === 'wan2.7-image-pro') {
    return {
      currency: 'CNY',
      model: profile.model,
      version: profile.version,
      input_cny: 0,
      free_input_images: profile.max_reference_images,
      layer_pricing_confirmed: false,
      output_tiers: [
        { name: '1K', max_pixels: 1638400, cny: 0.25 },
        { name: '2K', max_pixels: 4194304, cny: 0.45 },
        { name: '4K', max_pixels: profile.max_pixels, cny: 0.8 },
      ],
    }
  }
  if (profile.model === 'qwen-image-3.0-pro') {
    return {
      currency: 'CNY',
      model: profile.model,
      version: profile.version,
      input_cny: 0.02,
      free_input_images: 0,
      layer_pricing_confirmed: false,
      output_tiers: [
        { name: '1K', max_pixels: 2250000, cny: 0.25 },
        { name: '2K', max_pixels: profile.max_pixels, cny: 0.5 },
      ],
    }
  }
  const unitCny =
    profile.model === 'qwen-image-2.1-turbo' || profile.model === 'qwen-image-2.0'
      ? 0.1
      : profile.model === 'qwen-image-3.0' || profile.model.startsWith('wan2.6-')
        ? 0.18
        : 0.25
  return {
    currency: 'CNY',
    model: profile.model,
    version: profile.version,
    input_cny: profile.model === 'qwen-image-3.0' ? 0.02 : 0,
    free_input_images: 0,
    layer_pricing_confirmed: false,
    output_tiers: [{ name: '2K', max_pixels: profile.max_pixels, cny: unitCny }],
  }
}

function normalizeRatio(value: string) {
  const parts = value.trim().split(':').map((item) => Number(item))
  if (parts.length !== 2 || parts.some((item) => !Number.isFinite(item) || item <= 0)) return ''
  const w = Math.round(parts[0])
  const h = Math.round(parts[1])
  if ((w === 21 && h === 9) || (w === 9 && h === 21)) return `${w}:${h}`
  const divisor = gcd(w, h)
  return `${w / divisor}:${h / divisor}`
}

function normalizePixelSize(value: string) {
  const parts = value.trim().toLowerCase().replace('×', 'x').split('x').map((item) => Number(item))
  if (parts.length !== 2 || parts.some((item) => !Number.isInteger(item) || item <= 0)) return ''
  return `${parts[0]}x${parts[1]}`
}

function gcd(a: number, b: number): number {
  let left = Math.abs(Math.round(a))
  let right = Math.abs(Math.round(b))
  while (right) {
    const next = left % right
    left = right
    right = next
  }
  return left || 1
}

function sourceModeFromExtra(extra?: Record<string, unknown>) {
  const mode = String(extra?.source_mode ?? '').trim()
  if (mode === 'codex_responses') return 'codex_responses'
  if (extra?.gpt_image_2_codex_source === true) return 'codex_responses'
  return 'images'
}
