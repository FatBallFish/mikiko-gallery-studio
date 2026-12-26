import { useMemo } from 'react'
import type {
  AdminVideoRateCard,
  AdminVideoRoutePricingConfig,
  RouteModelCandidate,
} from '../../../shared/api-types'
import { Button, InlineFeedback } from '../components'
import { AdminNumberInput } from '../ui/adminPrimitives'
import { FormSection, LedgerField } from './AdminMediaTabs'

type CustomRateSchema = 'bailian_per_second_v1' | 'seedance_token_v1' | 'minimax_h3_second_v1' | 'gasic_per_task_v1'

const roundingOptions = ['1', '5', '10']

const markupPresets: Array<{ label: string; value: string }> = [
  { label: '×1.00 原价', value: '1.0000' },
  { label: '×1.0556（9折→95折）', value: '1.0556' },
  { label: '×1.125（8折→9折）', value: '1.1250' },
  { label: '×1.25（20%毛利）', value: '1.2500' },
  { label: '×1.43（30%毛利）', value: '1.4286' },
  { label: '×1.67（40%毛利）', value: '1.6667' },
]

export function defaultVideoRoutePricingConfig(): AdminVideoRoutePricingConfig {
  return { mode: 'cost_markup', markup_multiplier: '1.00000' }
}

export function normalizeVideoRoutePricingDraft(
  cfg?: AdminVideoRoutePricingConfig | null,
): AdminVideoRoutePricingConfig {
  if (!cfg) return defaultVideoRoutePricingConfig()
  if (cfg.mode === 'custom_rate_card') {
    return {
      mode: 'custom_rate_card',
      markup_multiplier: cfg.markup_multiplier || '1.00000',
      pricing_schema: cfg.pricing_schema || 'bailian_per_second_v1',
      custom_rate_config: cfg.custom_rate_config ? structuredClone(cfg.custom_rate_config) : {},
    }
  }
  return {
    mode: 'cost_markup',
    markup_multiplier: cfg.markup_multiplier || '1.00000',
    pricing_schema: cfg.pricing_schema,
    custom_rate_config: cfg.custom_rate_config ? structuredClone(cfg.custom_rate_config) : undefined,
  }
}

export function videoRoutePricingValidationError(cfg: AdminVideoRoutePricingConfig): string | null {
  if (cfg.mode === 'custom_rate_card') {
    const schema = cfg.pricing_schema
    if (!schema) return '请选择或初始化自定义销售费率结构。'
    const rc = (cfg.custom_rate_config ?? {}) as Record<string, any>
    if (schema === 'gasic_per_task_v1') {
      if (!(Number(rc.per_task_cny) > 0)) return '自定义按次销售单价必须大于 0。'
      return null
    }
    const resolutions = (rc.resolutions ?? {}) as Record<string, Record<string, string>>
    const keys = Object.keys(resolutions)
    if (!keys.length) return '请至少为一个分辨率填写对外销售单价。'
    for (const key of keys) {
      const row = resolutions[key] ?? {}
      if (schema === 'seedance_token_v1') {
        if (!(Number(row.without_input_video_million_tokens_cny) > 0)) {
          return `自定义销售单价缺少 ${key} 的无输入视频百万 Token 售价。`
        }
      } else {
        if (!(Number(row.output_second_cny) > 0)) {
          return `自定义销售单价缺少 ${key} 的每秒输出售价。`
        }
      }
    }
    return null
  }
  const m = Number(cfg.markup_multiplier)
  if (!Number.isFinite(m) || m <= 0 || m > 100) {
    return '售价加成倍率必须在 0 到 100 之间（例如 1.125 表示在成本基础上加价 12.5%）。'
  }
  return null
}

function formatScaledRate(raw: unknown, multiplier: number): string {
  const num = Number(raw)
  if (!Number.isFinite(num) || num <= 0) return ''
  const scaled = num * multiplier
  return Number(scaled.toFixed(5)).toString()
}

export function buildCustomRateConfigFromCandidate(
  rate: AdminVideoRateCard,
  multiplier = 1,
): { pricing_schema: CustomRateSchema; custom_rate_config: Record<string, unknown> } {
  const safeMul = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1
  if (rate.pricing_schema === 'gasic_per_task_v1') {
    return {
      pricing_schema: 'gasic_per_task_v1',
      custom_rate_config: {
        per_task_cny: formatScaledRate(rate.rate_config.per_task_cny, safeMul) || '1.00',
      },
    }
  }
  if (rate.pricing_schema === 'seedance_token_v1') {
    const nextRes: Record<string, { without_input_video_million_tokens_cny: string; with_input_video_million_tokens_cny: string }> = {}
    for (const [res, entry] of Object.entries(rate.rate_config.resolutions ?? {})) {
      const withoutVal = formatScaledRate(entry.without_input_video_million_tokens_cny, safeMul)
      const withVal = formatScaledRate(entry.with_input_video_million_tokens_cny ?? entry.without_input_video_million_tokens_cny, safeMul)
      nextRes[res] = {
        without_input_video_million_tokens_cny: withoutVal,
        with_input_video_million_tokens_cny: withVal || withoutVal,
      }
    }
    return {
      pricing_schema: 'seedance_token_v1',
      custom_rate_config: { resolutions: nextRes },
    }
  }
  if (rate.pricing_schema === 'minimax_h3_second_v1') {
    const nextRes: Record<string, { output_second_cny: string; input_video_second_cny: string }> = {}
    for (const [res, entry] of Object.entries(rate.rate_config.resolutions ?? {})) {
      const outVal = formatScaledRate(entry.output_second_cny, safeMul)
      const inVal = formatScaledRate(entry.input_video_second_cny ?? entry.output_second_cny, safeMul)
      nextRes[res] = {
        output_second_cny: outVal,
        input_video_second_cny: inVal || outVal,
      }
    }
    return {
      pricing_schema: 'minimax_h3_second_v1',
      custom_rate_config: {
        resolutions: nextRes,
        free_image_count: rate.rate_config.free_image_count ?? 5,
        extra_image_cny: formatScaledRate(rate.rate_config.extra_image_cny, safeMul) || '0',
        input_audio_free: true,
      },
    }
  }
  const nextRes: Record<string, { output_second_cny: string; input_video_second_cny: string }> = {}
  for (const [res, entry] of Object.entries(rate.rate_config.resolutions ?? {})) {
    const outVal = formatScaledRate(entry.output_second_cny, safeMul)
    const inVal = formatScaledRate(entry.input_video_second_cny ?? entry.output_second_cny, safeMul)
    nextRes[res] = {
      output_second_cny: outVal,
      input_video_second_cny: inVal || outVal,
    }
  }
  return {
    pricing_schema: 'bailian_per_second_v1',
    custom_rate_config: { resolutions: nextRes },
  }
}

export function RouteVideoPricingFields({
  value,
  minimumTaskPoints,
  roundingStepPoints,
  candidates,
  rateCards,
  mappedResolutions,
  pricingError,
  minPointsError,
  roundingError,
  onChangePricing,
  onChangeMinPoints,
  onChangeRoundingStep,
}: {
  value: AdminVideoRoutePricingConfig
  minimumTaskPoints: string
  roundingStepPoints: string
  candidates: RouteModelCandidate[]
  rateCards: AdminVideoRateCard[]
  mappedResolutions: string[]
  pricingError?: string
  minPointsError?: string
  roundingError?: string
  onChangePricing: (next: AdminVideoRoutePricingConfig) => void
  onChangeMinPoints: (next: string) => void
  onChangeRoundingStep: (next: string) => void
}) {
  const referenceRate = useMemo(() => {
    for (const candidate of candidates) {
      const found = rateCards
        .filter((card) => String(card.account_model_id) === String(candidate.account_model_id))
        .sort((a, b) => b.rate_version - a.rate_version)[0]
      if (found) return found
    }
    return undefined
  }, [candidates, rateCards])

  const currentMultiplier = Number(value.markup_multiplier || 1)
  const impliedMarginPercent =
    Number.isFinite(currentMultiplier) && currentMultiplier > 0
      ? ((1 - 1 / currentMultiplier) * 100).toFixed(1)
      : '0.0'

  const activeSchema = (value.pricing_schema || referenceRate?.pricing_schema || 'bailian_per_second_v1') as CustomRateSchema
  const customConfig = (value.custom_rate_config ?? {}) as Record<string, any>
  const customResolutions = (customConfig.resolutions ?? {}) as Record<string, Record<string, string>>
  const resolutionKeys = useMemo(() => {
    const keys = new Set<string>([
      ...Object.keys(customResolutions),
      ...mappedResolutions.filter(Boolean),
    ])
    if (referenceRate && 'resolutions' in referenceRate.rate_config) {
      Object.keys(referenceRate.rate_config.resolutions ?? {}).forEach((k) => keys.add(k))
    }
    const order = ['480p', '720p', '768p', '1080p', '2k', '4k']
    return Array.from(keys).sort((a, b) => {
      const ia = order.indexOf(a.toLowerCase())
      const ib = order.indexOf(b.toLowerCase())
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b)
    })
  }, [customResolutions, mappedResolutions, referenceRate])

  const switchMode = (nextMode: 'cost_markup' | 'custom_rate_card') => {
    if (nextMode === 'cost_markup') {
      onChangePricing({
        ...value,
        mode: 'cost_markup',
        markup_multiplier: value.markup_multiplier || '1.00000',
      })
      return
    }
    const hasExisting = value.pricing_schema && value.custom_rate_config && Object.keys(value.custom_rate_config).length > 0
    if (hasExisting) {
      onChangePricing({ ...value, mode: 'custom_rate_card' })
      return
    }
    if (referenceRate) {
      const seeded = buildCustomRateConfigFromCandidate(referenceRate, Number(value.markup_multiplier || 1))
      onChangePricing({
        ...value,
        mode: 'custom_rate_card',
        pricing_schema: seeded.pricing_schema,
        custom_rate_config: seeded.custom_rate_config,
      })
      return
    }
    onChangePricing({
      ...value,
      mode: 'custom_rate_card',
      pricing_schema: activeSchema,
      custom_rate_config: activeSchema === 'gasic_per_task_v1' ? { per_task_cny: '1.00' } : { resolutions: {} },
    })
  }

  const updateCustomResolutionField = (resolution: string, field: string, nextVal: string) => {
    const prevRow = customResolutions[resolution] ?? {}
    const nextRow = { ...prevRow, [field]: nextVal }
    if (field === 'output_second_cny' && !prevRow.input_video_second_cny) {
      nextRow.input_video_second_cny = nextVal
    }
    if (field === 'without_input_video_million_tokens_cny' && !prevRow.with_input_video_million_tokens_cny) {
      nextRow.with_input_video_million_tokens_cny = nextVal
    }
    onChangePricing({
      ...value,
      mode: 'custom_rate_card',
      pricing_schema: activeSchema,
      custom_rate_config: {
        ...customConfig,
        resolutions: {
          ...customResolutions,
          [resolution]: nextRow,
        },
      },
    })
  }

  return (
    <FormSection
      index={1}
      title="路由对外售价配置（与上游成本完全分离）"
      description="真实账号里的原生费率仅记录上游进货成本；这里配置向用户收取的最终售价规则，保存后所有时长与分辨率立即生效。"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={`a-btn a-btn--sm ${value.mode !== 'custom_rate_card' ? 'a-btn--primary' : ''}`}
          onClick={() => switchMode('cost_markup')}
        >
          按上游成本倍率加价（推荐）
        </button>
        <button
          type="button"
          className={`a-btn a-btn--sm ${value.mode === 'custom_rate_card' ? 'a-btn--primary' : ''}`}
          onClick={() => switchMode('custom_rate_card')}
        >
          自定义各分辨率销售单价
        </button>
      </div>

      {pricingError ? <InlineFeedback tone="danger" message={pricingError} /> : null}

      {value.mode !== 'custom_rate_card' ? (
        <div className="grid gap-3">
          <div className="a-form__pair">
            <LedgerField
              label="售价加成倍率（× 上游最高成本）"
              hint="例如：进货 8 折卖官方 9 折填 1.125；20% 毛利填 1.25；原价透传填 1.0。对所有 2~45 秒时长与全部清晰度等比生效。"
            >
              <AdminNumberInput
                mode="decimal"
                prefix="×"
                value={value.markup_multiplier ?? '1.00000'}
                onValueChange={(next) =>
                  onChangePricing({
                    ...value,
                    mode: 'cost_markup',
                    markup_multiplier: next,
                  })
                }
                placeholder="1.125"
              />
            </LedgerField>
            <LedgerField
              label="等效毛利率（自动双向换算）"
              hint="填写期望毛利率百分比（0–90%），系统自动换算为上方加成倍率。"
            >
              <AdminNumberInput
                mode="decimal"
                suffix="%"
                value={impliedMarginPercent}
                onValueChange={(pctRaw) => {
                  const pct = Number(pctRaw)
                  if (!Number.isFinite(pct) || pct < 0 || pct >= 99) return
                  const mul = 1 / (1 - pct / 100)
                  onChangePricing({
                    ...value,
                    mode: 'cost_markup',
                    markup_multiplier: mul.toFixed(4),
                  })
                }}
                placeholder="20"
              />
            </LedgerField>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-[var(--a-ink-3)]">常用倍率快捷填入：</span>
            {markupPresets.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className="a-row-btn"
                onClick={() =>
                  onChangePricing({
                    ...value,
                    mode: 'cost_markup',
                    markup_multiplier: preset.value,
                  })
                }
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="a-hint">
              当前销售费率结构：<strong className="text-[var(--a-ink)]">{activeSchema}</strong>（单位：人民币 CNY，按全局汇率实时折算为用户积分）。
            </span>
            {referenceRate ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const seeded = buildCustomRateConfigFromCandidate(referenceRate, Number(value.markup_multiplier || 1))
                  onChangePricing({
                    ...value,
                    mode: 'custom_rate_card',
                    pricing_schema: seeded.pricing_schema,
                    custom_rate_config: seeded.custom_rate_config,
                  })
                }}
              >
                按候选成本 ×{Number(value.markup_multiplier || 1).toFixed(3).replace(/\.?0+$/, '')} 重填销售单价
              </Button>
            ) : null}
          </div>

          {activeSchema === 'gasic_per_task_v1' ? (
            <LedgerField label="单条视频对外售价（CNY / 次）">
              <AdminNumberInput
                mode="decimal"
                prefix="¥"
                value={String(customConfig.per_task_cny ?? '')}
                onValueChange={(next) =>
                  onChangePricing({
                    ...value,
                    mode: 'custom_rate_card',
                    pricing_schema: 'gasic_per_task_v1',
                    custom_rate_config: { per_task_cny: next },
                  })
                }
                placeholder="2.00"
              />
            </LedgerField>
          ) : (
            <div className="cfg-scroll-x">
              <table className="a-table" style={{ minWidth: 560 }}>
                <thead>
                  <tr>
                    <th>分辨率</th>
                    <th className="is-num">
                      {activeSchema === 'seedance_token_v1'
                        ? '对外售价（无输入视频 · CNY/百万 Token）'
                        : '对外售价（输出视频 · CNY/秒）'}
                    </th>
                    <th className="is-num">
                      {activeSchema === 'seedance_token_v1'
                        ? '对外售价（含输入视频 · CNY/百万 Token）'
                        : '对外售价（输入参考视频 · CNY/秒）'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {resolutionKeys.map((res) => {
                    const row = customResolutions[res] ?? {}
                    const primaryField =
                      activeSchema === 'seedance_token_v1'
                        ? 'without_input_video_million_tokens_cny'
                        : 'output_second_cny'
                    const secondaryField =
                      activeSchema === 'seedance_token_v1'
                        ? 'with_input_video_million_tokens_cny'
                        : 'input_video_second_cny'
                    return (
                      <tr key={res}>
                        <td className="a-mono">{res}</td>
                        <td className="is-num">
                          <AdminNumberInput
                            size="sm"
                            mode="decimal"
                            prefix="¥"
                            className="cfg-table-input"
                            value={String(row[primaryField] ?? '')}
                            onValueChange={(next) => updateCustomResolutionField(res, primaryField, next)}
                          />
                        </td>
                        <td className="is-num">
                          <AdminNumberInput
                            size="sm"
                            mode="decimal"
                            prefix="¥"
                            className="cfg-table-input"
                            value={String(row[secondaryField] ?? '')}
                            onValueChange={(next) => updateCustomResolutionField(res, secondaryField, next)}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeSchema === 'minimax_h3_second_v1' ? (
            <div className="a-form__pair">
              <LedgerField label="免费参考图张数（销售规则）">
                <AdminNumberInput
                  mode="integer"
                  value={String(customConfig.free_image_count ?? 5)}
                  onValueChange={(next) =>
                    onChangePricing({
                      ...value,
                      mode: 'custom_rate_card',
                      pricing_schema: 'minimax_h3_second_v1',
                      custom_rate_config: { ...customConfig, free_image_count: Number(next) || 0, input_audio_free: true },
                    })
                  }
                />
              </LedgerField>
              <LedgerField label="超额参考图单价（CNY/张）">
                <AdminNumberInput
                  mode="decimal"
                  prefix="¥"
                  value={String(customConfig.extra_image_cny ?? '0.20')}
                  onValueChange={(next) =>
                    onChangePricing({
                      ...value,
                      mode: 'custom_rate_card',
                      pricing_schema: 'minimax_h3_second_v1',
                      custom_rate_config: { ...customConfig, extra_image_cny: next, input_audio_free: true },
                    })
                  }
                />
              </LedgerField>
            </div>
          ) : null}
        </div>
      )}

      <div className="a-form__pair">
        <LedgerField
          label="最低任务积分（保底门槛）"
          hint="单次视频任务最低扣费下限（推荐填 1）。仅当售价折算积分低于此值时才兜底，请勿用来替代上方的售价加价。"
          error={minPointsError}
        >
          <AdminNumberInput
            mode="decimal"
            value={minimumTaskPoints}
            onValueChange={onChangeMinPoints}
            placeholder="1.00000"
          />
        </LedgerField>
        <LedgerField
          label="积分取整步长"
          hint="最终积分向上取整到该步长的整数倍（例如 1 表示精确到整数积分）。"
          error={roundingError}
        >
          <select
            className="a-select"
            value={roundingStepPoints}
            onChange={(event) => onChangeRoundingStep(event.target.value)}
          >
            {roundingOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </LedgerField>
      </div>
    </FormSection>
  )
}
