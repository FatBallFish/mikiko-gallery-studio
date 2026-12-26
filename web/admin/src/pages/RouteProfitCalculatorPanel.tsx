import React, { useEffect, useMemo, useState } from 'react'
import { Calculator, Lock, Sparkles, TrendingDown, TrendingUp } from 'lucide-react'
import type {
  AdminVideoRateCard,
  AdminVideoRouteConfig,
  AdminVideoRoutePricingConfig,
  ConfigItem,
  ImagePricingConfig,
  ImagePricingOperation,
  ModelAccount,
  ModelAccountModel,
  RouteModel,
  RouteModelCandidate,
  RouteModelPrice,
} from '../../../shared/api-types'
import { adminApi } from '../../../shared/admin-api'
import { cn } from '../../../shared/classnames'
import { Badge, Button } from '../components'
import { AdminNumberInput, AdminSelect } from '../ui/adminPrimitives'
import { extractConfigValue } from './configRows'
import { configValue } from './nativeImageConfig'

export const DEFAULT_GLOBAL_USD_TO_CNY = '6.8'
export const DEFAULT_GLOBAL_CNY_PER_POINT = '0.01'

let cachedGlobalCnyPerPoint: string | null = null
let cachedGlobalUsdToCny: string | null = null

const IMAGE_RES_SPECS: Record<string, { label: string; pixels: number; width: number; height: number }> = {
  '1K': { label: '1K 标准 (1024×1024 · 1.05MP)', pixels: 1024 * 1024, width: 1024, height: 1024 },
  '2K': { label: '2K 高清 (2048×2048 · 4.19MP)', pixels: 2048 * 2048, width: 2048, height: 2048 },
  '4K': { label: '4K 超清 (4096×4096 · 16.78MP)', pixels: 4096 * 4096, width: 4096, height: 4096 },
}

const VIDEO_RES_PIXELS: Record<string, { w: number; h: number; fps: number }> = {
  '480p': { w: 854, h: 480, fps: 24 },
  '720p': { w: 1280, h: 720, fps: 24 },
  '768p': { w: 1366, h: 768, fps: 24 },
  '1080p': { w: 1920, h: 1080, fps: 24 },
  '2k': { w: 2560, h: 1440, fps: 24 },
  '4k': { w: 3840, h: 2160, fps: 24 },
}

function formatMoney(val: number, digits = 4): string {
  if (!Number.isFinite(val)) return '0.0000'
  return val.toFixed(digits)
}

function estimateImageCandidateCostCny({
  model,
  account,
  resolution,
  refImages,
  outputCount,
  usdToCny,
}: {
  model: ModelAccountModel
  account?: ModelAccount
  resolution: string
  refImages: number
  outputCount: number
  usdToCny: number
}): { costCny: number; note: string } {
  const spec = IMAGE_RES_SPECS[resolution] ?? IMAGE_RES_SPECS['1K']!
  const localNative = configValue(model.extra, ['native_image', 'pricing']) as Record<string, unknown> | undefined
  const inheritedNative = configValue(account?.extra, ['native_image', 'pricing']) as Record<string, unknown> | undefined
  const nativePricing = (localNative ?? inheritedNative) as
    | {
        currency?: string
        input_cny?: number
        free_input_images?: number
        output_tiers?: Array<{ name?: string; max_pixels?: number; cny?: number }>
      }
    | undefined

  if (nativePricing && Array.isArray(nativePricing.output_tiers) && nativePricing.output_tiers.length > 0) {
    const sorted = [...nativePricing.output_tiers].sort(
      (a, b) => Number(a.max_pixels ?? Number.MAX_SAFE_INTEGER) - Number(b.max_pixels ?? Number.MAX_SAFE_INTEGER),
    )
    const matched =
      sorted.find((t) => String(t.name ?? '').toUpperCase() === resolution.toUpperCase()) ??
      sorted.find((t) => Number(t.max_pixels ?? 0) >= spec.pixels) ??
      sorted[sorted.length - 1]
    const unitOut = Number(matched?.cny ?? 0)
    const freeIn = Number(nativePricing.free_input_images ?? 0)
    const inRate = Number(nativePricing.input_cny ?? 0)
    const paidRefs = Math.max(0, refImages - freeIn)
    const total = unitOut * outputCount + paidRefs * inRate
    return {
      costCny: total,
      note: `原生档位 ${matched?.name || resolution} ¥${unitOut}/张${paidRefs > 0 ? ` + 超额参考图 ${paidRefs}×¥${inRate}` : ''}`,
    }
  }

  const rawUnit = Number(model.cost_per_image ?? 0)
  const currency = String(model.currency ?? 'CNY').toUpperCase()
  const fx = currency === 'USD' ? usdToCny : 1
  const unitCny = rawUnit * fx
  return {
    costCny: unitCny * outputCount,
    note: currency === 'USD' ? `$${rawUnit}/张 × 汇率 ${usdToCny}` : `¥${rawUnit}/张`,
  }
}

function estimateImageRouteRevenue({
  imagePricing,
  legacyPrices,
  operation,
  resolution,
  refImages,
  outputCount,
  cnyPerPoint,
}: {
  imagePricing?: ImagePricingConfig | null
  legacyPrices: RouteModelPrice[]
  operation: ImagePricingOperation
  resolution: string
  refImages: number
  outputCount: number
  cnyPerPoint: number
}): { points: number; revenueCny: number; sourceLabel: string } {
  const spec = IMAGE_RES_SPECS[resolution] ?? IMAGE_RES_SPECS['1K']!
  const effectiveOperation: ImagePricingOperation = refImages > 0 ? 'edit' : operation

  if (imagePricing && Array.isArray(imagePricing.rules) && imagePricing.rules.length > 0) {
    const rule =
      imagePricing.rules.find((r) => r.operation === effectiveOperation) ??
      imagePricing.rules.find((r) => r.operation === 'generate') ??
      imagePricing.rules[0]
    if (rule) {
      const isPoints = rule.currency === 'points'
      const freeImages = Number.isFinite(rule.input?.free_images) ? Math.max(0, rule.input.free_images) : 0
      const paidRefs = Math.max(0, refImages - freeImages)

      if (rule.mode === 'pixel_token' && rule.pixel_token) {
        const ppt = Math.max(1, Number(rule.pixel_token.pixels_per_token || 256))
        const outTokens = Math.ceil(spec.pixels / ppt) * outputCount
        const inTokens = paidRefs * Math.ceil((1024 * 1024) / ppt)
        const rawAmount =
          (outTokens / 1_000_000) * Number(rule.pixel_token.output_per_million || 0) +
          (inTokens / 1_000_000) * Number(rule.pixel_token.input_per_million || 0)
        const revenueCny = isPoints ? rawAmount * cnyPerPoint : rawAmount
        const points = cnyPerPoint > 0 ? revenueCny / cnyPerPoint : 0
        return {
          points,
          revenueCny,
          sourceLabel: `统一像素 Token 计价 (${outTokens.toLocaleString()} out tokens)`,
        }
      }

      const tiers = rule.output_tiers ?? []
      const sorted = [...tiers].sort(
        (a, b) => Number(a.max_pixels ?? Number.MAX_SAFE_INTEGER) - Number(b.max_pixels ?? Number.MAX_SAFE_INTEGER),
      )
      const matched =
        sorted.find((t) => String(t.base_resolution ?? t.name ?? '').toUpperCase() === resolution.toUpperCase()) ??
        sorted.find((t) => t.max_pixels !== undefined && t.max_pixels >= spec.pixels) ??
        sorted[sorted.length - 1]
      const outUnit = Number(matched?.price ?? 0)
      const inUnit = Number(rule.input?.per_image ?? 0)
      const rawAmount = outUnit * outputCount + paidRefs * inUnit
      const revenueCny = isPoints ? rawAmount * cnyPerPoint : rawAmount
      const points = cnyPerPoint > 0 ? revenueCny / cnyPerPoint : 0
      return {
        points,
        revenueCny,
        sourceLabel: `统一按张售价 (${isPoints ? `${rawAmount.toFixed(2)} 积分` : `¥${rawAmount.toFixed(4)}`})`,
      }
    }
  }

  const taskType = refImages > 0 ? 'image_edit' : 'text_to_image'
  const matchedLegacy =
    legacyPrices.find(
      (p) => p.enabled && p.task_type === taskType && p.base_resolution.toUpperCase() === resolution.toUpperCase(),
    ) ??
    legacyPrices.find((p) => p.enabled && p.base_resolution.toUpperCase() === resolution.toUpperCase()) ??
    legacyPrices.find((p) => p.enabled)

  if (matchedLegacy) {
    const basePts = Number(matchedLegacy.base_points || 0)
    const mult = refImages > 0 ? Number(matchedLegacy.reference_multiplier || 1) : 1
    const points = basePts * mult * outputCount
    return {
      points,
      revenueCny: points * cnyPerPoint,
      sourceLabel: `传统分辨率积分价 (${matchedLegacy.base_resolution} · ${basePts} 积分)`,
    }
  }

  return { points: 0, revenueCny: 0, sourceLabel: '尚未配置有效售价' }
}

function estimateVideoCandidateCostCny({
  rate,
  nativeResolution,
  durationSec,
  refImages,
  inputVideoSec,
}: {
  rate?: AdminVideoRateCard
  nativeResolution: string
  durationSec: number
  refImages: number
  inputVideoSec: number
}): { costCny: number; note: string } {
  if (!rate) return { costCny: 0, note: '未配置原生费率卡' }
  if (rate.pricing_schema === 'gasic_per_task_v1') {
    const perTask = Number(rate.rate_config.per_task_cny || 0)
    return { costCny: perTask, note: `按次固定 ¥${perTask}/条` }
  }
  const resMap = (rate.rate_config as { resolutions?: Record<string, Record<string, string>> }).resolutions ?? {}
  const resKey =
    Object.keys(resMap).find((k) => k.toLowerCase() === nativeResolution.toLowerCase()) ?? Object.keys(resMap)[0] ?? ''
  const entry = resKey ? resMap[resKey] : undefined
  if (!entry) return { costCny: 0, note: `缺少 ${nativeResolution} 档位费率` }

  if (rate.pricing_schema === 'seedance_token_v1') {
    const spec = VIDEO_RES_PIXELS[resKey.toLowerCase()] ?? VIDEO_RES_PIXELS['720p']!
    const tokens = (spec.w * spec.h * spec.fps * durationSec) / 1024
    const ratePerMillion = Number(
      inputVideoSec > 0 && entry.with_input_video_million_tokens_cny
        ? entry.with_input_video_million_tokens_cny
        : entry.without_input_video_million_tokens_cny || 0,
    )
    const cost = (tokens / 1_000_000) * ratePerMillion
    return {
      costCny: cost,
      note: `${resKey} 约 ${(tokens / 1000).toFixed(1)}k Token × ¥${ratePerMillion}/M`,
    }
  }

  const outSec = Number(entry.output_second_cny || 0)
  const inSec = Number(entry.input_video_second_cny || outSec)
  let extraImgCost = 0
  if (rate.pricing_schema === 'minimax_h3_second_v1') {
    const freeCount = Number(rate.rate_config.free_image_count ?? 5)
    const extraRate = Number(rate.rate_config.extra_image_cny ?? 0)
    extraImgCost = Math.max(0, refImages - freeCount) * extraRate
  }
  const cost = durationSec * outSec + inputVideoSec * inSec + extraImgCost
  return {
    costCny: cost,
    note: `${resKey} ${durationSec}s × ¥${outSec}/秒${extraImgCost > 0 ? ` + 超额图 ¥${extraImgCost.toFixed(2)}` : ''}`,
  }
}

export function RouteProfitCalculatorPanel({
  route,
  candidates,
  accountModels,
  modelAccounts,
  imagePricing,
  legacyPrices = [],
  videoConfig,
  videoPricingOverride,
  minimumTaskPointsOverride,
  roundingStepPointsOverride,
  videoMappingsOverride,
  rateCards = [],
  onApplyRecommendedImagePricing,
  onApplyRecommendedVideoMarkup,
}: {
  route?: RouteModel
  mediaType?: 'image' | 'video'
  candidates: RouteModelCandidate[]
  accountModels: ModelAccountModel[]
  modelAccounts: ModelAccount[]
  imagePricing?: ImagePricingConfig | null
  legacyPrices?: RouteModelPrice[]
  videoConfig?: AdminVideoRouteConfig
  videoPricingOverride?: AdminVideoRoutePricingConfig
  minimumTaskPointsOverride?: string
  roundingStepPointsOverride?: string
  videoMappingsOverride?: Array<{ candidateID: string; routeResolution: string; nativeResolution: string }>
  rateCards?: AdminVideoRateCard[]
  onApplyRecommendedImagePricing?: (nextPricing: ImagePricingConfig) => void
  onApplyRecommendedVideoMarkup?: (nextMarkupMultiplier: string) => void
}) {
  const media = route?.media_type === 'video' ? 'video' : 'image'
  const [cnyPerPoint, setCnyPerPoint] = useState<string>(cachedGlobalCnyPerPoint ?? DEFAULT_GLOBAL_CNY_PER_POINT)
  const [usdToCny, setUsdToCny] = useState<string>(cachedGlobalUsdToCny ?? DEFAULT_GLOBAL_USD_TO_CNY)
  const [desiredMarginPercent, setDesiredMarginPercent] = useState<string>('50')

  // Image simulation knobs
  const [imgRes, setImgRes] = useState<string>('1K')
  const [imgRefCount, setImgRefCount] = useState<string>('0')
  const [imgOutCount, setImgOutCount] = useState<string>('1')

  // Video simulation knobs
  const [vidRes, setVidRes] = useState<string>('720p')
  const [vidDuration, setVidDuration] = useState<string>('5')
  const [vidRefImages, setVidRefImages] = useState<string>('0')
  const [vidInputSec, setVidInputSec] = useState<string>('0')

  useEffect(() => {
    let alive = true
    void adminApi
      .listConfig()
      .then((configs: ConfigItem[]) => {
        if (!alive) return
        const pointRow = configs.find(
          (row) => (row.config_category || row.tab) === 'billing_pricing' && (row.config_key || row.key) === 'cny_per_point',
        )
        if (pointRow) {
          const val = extractConfigValue(pointRow)
          if (val !== undefined && Number(val) > 0) {
            cachedGlobalCnyPerPoint = String(val)
            setCnyPerPoint(String(val))
          }
        }
        const usdRow = configs.find(
          (row) => (row.config_category || row.tab) === 'billing_pricing' && (row.config_key || row.key) === 'usd_to_cny',
        )
        if (usdRow) {
          const val = extractConfigValue(usdRow)
          if (val !== undefined && Number(val) > 0) {
            cachedGlobalUsdToCny = String(val)
            setUsdToCny(String(val))
          }
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  const pointRate = Math.max(0.0001, Number(cnyPerPoint) || 0.01)
  const fxRate = Math.max(0.1, Number(usdToCny) || Number(DEFAULT_GLOBAL_USD_TO_CNY))
  const desiredMargin = Math.min(95, Math.max(0, Number(desiredMarginPercent) || 50)) / 100

  const activeCandidates = useMemo(
    () =>
      candidates.flatMap((cand) => {
        const model = accountModels.find((m) => String(m.id) === String(cand.account_model_id))
        const account = modelAccounts.find((a) => String(a.id) === String(model?.account_id))
        if (!model) return []
        const isLive = cand.enabled && model.enabled && account?.status === 'enabled'
        return [{ cand, model, account, isLive }]
      }),
    [accountModels, candidates, modelAccounts],
  )

  const videoResolutionChoices = useMemo(() => {
    if (media !== 'video') return ['720p', '1080p']
    if (videoMappingsOverride?.length) {
      const unique = Array.from(new Set(videoMappingsOverride.map((m) => m.routeResolution).filter(Boolean)))
      if (unique.length) return unique
    }
    const mapped = Object.values(videoConfig?.candidate_parameter_mappings ?? {}).flatMap((m) =>
      Object.keys(m.resolutions ?? {}),
    )
    const unique = Array.from(new Set(mapped))
    return unique.length ? unique : ['480p', '720p', '768p', '1080p', '2k', '4k']
  }, [media, videoConfig?.candidate_parameter_mappings, videoMappingsOverride])

  useEffect(() => {
    if (media === 'video' && !videoResolutionChoices.includes(vidRes)) {
      setVidRes(videoResolutionChoices[0] ?? '720p')
    }
  }, [media, vidRes, videoResolutionChoices])

  const analysis = useMemo(() => {
    const evalRows = activeCandidates.map(({ cand, model, account, isLive }) => {
      if (media === 'image') {
        const est = estimateImageCandidateCostCny({
          model,
          account,
          resolution: imgRes,
          refImages: Number(imgRefCount) || 0,
          outputCount: Math.max(1, Number(imgOutCount) || 1),
          usdToCny: fxRate,
        })
        return {
          id: String(cand.id),
          label: `${account?.name || cand.account_name || '账号'} / ${model.display_name || model.model_code}`,
          isLive,
          costCny: est.costCny,
          note: est.note,
        }
      }

      const rate = rateCards
        .filter((r) => String(r.account_model_id) === String(model.id))
        .sort((a, b) => b.rate_version - a.rate_version)[0]
      const mappedNative =
        videoMappingsOverride?.find(
          (m) => m.candidateID === String(model.id) && m.routeResolution === vidRes,
        )?.nativeResolution ??
        videoConfig?.candidate_parameter_mappings?.[String(model.id)]?.resolutions?.[vidRes] ??
        vidRes
      const est = estimateVideoCandidateCostCny({
        rate,
        nativeResolution: mappedNative,
        durationSec: Math.max(1, Number(vidDuration) || 5),
        refImages: Number(vidRefImages) || 0,
        inputVideoSec: Number(vidInputSec) || 0,
      })
      return {
        id: String(cand.id),
        label: `${account?.name || cand.account_name || '账号'} / ${model.display_name || model.model_code}`,
        isLive,
        costCny: est.costCny,
        note: est.note,
      }
    })

    const liveRows = evalRows.filter((r) => r.isLive)
    const pool = liveRows.length ? liveRows : evalRows
    const maxCostCny = pool.length ? Math.max(...pool.map((r) => r.costCny)) : 0
    const minCostCny = pool.length ? Math.min(...pool.map((r) => r.costCny)) : 0

    let points = 0
    let revenueCny = 0
    let sourceLabel = ''
    let floorTriggered = false

    if (media === 'image') {
      const rev = estimateImageRouteRevenue({
        imagePricing: imagePricing ?? route?.image_pricing,
        legacyPrices,
        operation: (Number(imgRefCount) || 0) > 0 ? 'edit' : 'generate',
        resolution: imgRes,
        refImages: Number(imgRefCount) || 0,
        outputCount: Math.max(1, Number(imgOutCount) || 1),
        cnyPerPoint: pointRate,
      })
      points = rev.points
      revenueCny = rev.revenueCny
      sourceLabel = rev.sourceLabel
    } else {
      const activePricing = videoPricingOverride ?? videoConfig?.pricing_config
      const minPts = Number(minimumTaskPointsOverride ?? videoConfig?.minimum_task_points ?? 0)
      const stepPts = Math.max(1, Number(roundingStepPointsOverride ?? videoConfig?.rounding_step_points ?? 1))
      let sellCny = maxCostCny
      if (activePricing?.mode === 'custom_rate_card' && activePricing.pricing_schema && activePricing.custom_rate_config) {
        const syntheticRate = {
          id: 0,
          account_model_id: 0,
          currency: 'CNY',
          rate_version: 1,
          source_reference: '',
          effective_at: '',
          enabled: true,
          provider_code:
            activePricing.pricing_schema === 'seedance_token_v1'
              ? 'seedance'
              : activePricing.pricing_schema === 'minimax_h3_second_v1'
                ? 'minimax'
                : activePricing.pricing_schema === 'gasic_per_task_v1'
                  ? 'gasic'
                  : 'bailian',
          pricing_schema: activePricing.pricing_schema,
          rate_config: activePricing.custom_rate_config,
        } as unknown as AdminVideoRateCard
        const customEst = estimateVideoCandidateCostCny({
          rate: syntheticRate,
          nativeResolution: vidRes,
          durationSec: Math.max(1, Number(vidDuration) || 5),
          refImages: Number(vidRefImages) || 0,
          inputVideoSec: Number(vidInputSec) || 0,
        })
        sellCny = customEst.costCny
        sourceLabel = `自定义销售单价 (${customEst.note}) · 保底 ${minPts} 积分`
      } else {
        const markup = Number(activePricing?.markup_multiplier || 1)
        const safeMarkup = Number.isFinite(markup) && markup > 0 ? markup : 1
        sellCny = maxCostCny * safeMarkup
        sourceLabel = `成本 ×${Number(safeMarkup.toFixed(4))} 售价折算 · 保底 ${minPts} 积分 (步长 ${stepPts})`
      }
      const rawPts = pointRate > 0 ? sellCny / pointRate : 0
      const ceiledPts = rawPts > 0 ? Math.ceil(rawPts / stepPts) * stepPts : 0
      floorTriggered = minPts > ceiledPts && ceiledPts > 0
      points = Math.max(ceiledPts, minPts)
      revenueCny = points * pointRate
    }

    const netProfitCny = revenueCny - maxCostCny
    const marginPct = revenueCny > 0 ? (netProfitCny / revenueCny) * 100 : maxCostCny > 0 ? -100 : 0
    const recommendedRevenueCny = desiredMargin < 0.99 ? maxCostCny / (1 - desiredMargin) : maxCostCny * 20
    const recommendedPoints = pointRate > 0 ? Math.ceil(recommendedRevenueCny / pointRate) : 0
    const recommendedMarkup = desiredMargin < 0.99 ? 1 / (1 - desiredMargin) : 20

    return {
      evalRows,
      maxCostCny,
      minCostCny,
      points,
      revenueCny,
      sourceLabel,
      floorTriggered,
      netProfitCny,
      marginPct,
      recommendedRevenueCny,
      recommendedPoints,
      recommendedMarkup,
    }
  }, [
    activeCandidates,
    desiredMargin,
    fxRate,
    imagePricing,
    imgOutCount,
    imgRefCount,
    imgRes,
    legacyPrices,
    media,
    minimumTaskPointsOverride,
    pointRate,
    rateCards,
    roundingStepPointsOverride,
    route?.image_pricing,
    vidDuration,
    vidInputSec,
    vidRefImages,
    vidRes,
    videoConfig?.candidate_parameter_mappings,
    videoConfig?.minimum_task_points,
    videoConfig?.pricing_config,
    videoConfig?.rounding_step_points,
    videoMappingsOverride,
    videoPricingOverride,
  ])

  const isLoss = analysis.revenueCny < analysis.maxCostCny - 0.00001
  const isZeroPrice = analysis.revenueCny <= 0 && analysis.maxCostCny > 0

  const handleApplyImageRecommendation = () => {
    if (!onApplyRecommendedImagePricing) return
    const tiers = (['1K', '2K', '4K'] as const).map((res) => {
      const costs = activeCandidates.map(({ model, account }) =>
        estimateImageCandidateCostCny({
          model,
          account,
          resolution: res,
          refImages: 0,
          outputCount: 1,
          usdToCny: fxRate,
        }).costCny,
      )
      const peak = costs.length ? Math.max(...costs) : 0.1
      const targetCny = desiredMargin < 0.99 ? peak / (1 - desiredMargin) : peak * 2
      return {
        name: res,
        max_pixels: IMAGE_RES_SPECS[res]!.pixels,
        price: Math.max(0.01, Number(targetCny.toFixed(4))).toFixed(4),
      }
    })
    // Ensure strictly ascending max_pixels covering candidate max
    const nextConfig: ImagePricingConfig = {
      schema_version: 1,
      rules: [
        {
          operation: 'generate',
          mode: 'per_image',
          currency: 'CNY',
          version: `margin-${Math.round(desiredMargin * 100)}pct-v1`,
          input: { free_images: 0, per_image: '0.0000' },
          output_tiers: tiers,
        },
        {
          operation: 'edit',
          mode: 'per_image',
          currency: 'CNY',
          version: `margin-${Math.round(desiredMargin * 100)}pct-v1`,
          input: { free_images: 2, per_image: '0.0200' },
          output_tiers: tiers,
        },
      ],
    }
    onApplyRecommendedImagePricing(nextConfig)
  }

  return (
    <section className="a-panel a-panel--pad grid gap-4 border-[var(--a-accent-line)]" data-route-profit-calculator>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-grid size-7 place-items-center rounded-lg bg-[var(--a-accent-soft)] text-[var(--a-accent)]">
              <Calculator className="size-4" aria-hidden="true" />
            </span>
            <h3 className="m-0 text-[15px] font-bold text-[var(--a-ink)]">成本换算与实时毛利率计算器</h3>
            <Badge tone={isLoss || isZeroPrice ? 'danger' : analysis.marginPct >= 30 ? 'success' : 'warning'}>
              {isZeroPrice
                ? '待配置售价'
                : isLoss
                  ? `亏损倒挂 ${analysis.marginPct.toFixed(1)}%`
                  : `预估毛利率 +${analysis.marginPct.toFixed(1)}%`}
            </Badge>
          </div>
          <p className="m-0 text-xs text-[var(--a-ink-3)]">
            告别黑盒与外部 Excel：自动汇总当前已绑定真实候选模型的上游成本，结合积分汇率实时校验单次调用盈亏与毛利空间。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" data-readonly-global-rates>
          <span
            className="inline-flex h-[32px] items-center gap-1.5 rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] px-2.5 text-xs"
            title="读取自「系统设置 → 积分换算」，此处只读不可编辑"
          >
            <Lock className="size-3 text-[var(--a-ink-3)]" aria-hidden="true" />
            <span className="text-[var(--a-ink-3)]">积分汇率</span>
            <strong className="a-num font-semibold text-[var(--a-ink)]">¥{cnyPerPoint}/积分</strong>
          </span>
          <span
            className="inline-flex h-[32px] items-center gap-1.5 rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] px-2.5 text-xs"
            title="读取自「系统设置 → 积分换算」，此处只读不可编辑"
          >
            <Lock className="size-3 text-[var(--a-ink-3)]" aria-hidden="true" />
            <span className="text-[var(--a-ink-3)]">USD 汇率</span>
            <strong className="a-num font-semibold text-[var(--a-ink)]">1 USD = ¥{usdToCny}</strong>
          </span>
          <a
            href="#/system-settings?tab=point-conversion"
            className="inline-flex h-[32px] items-center rounded-lg border border-[var(--a-line)] bg-[var(--a-surface)] px-2.5 text-xs font-medium text-[var(--a-accent)] transition-colors hover:border-[var(--a-accent-line)] hover:bg-[var(--a-accent-soft)]"
          >
            系统设置修改
          </a>
        </div>
      </div>

      {/* Interactive Scenario Controls */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--a-line)] bg-[var(--a-surface-2)]/60 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {media === 'image' ? (
          <>
            <div className="a-field">
              <span>试算分辨率档位</span>
              <AdminSelect
                size="sm"
                ariaLabel="试算图片分辨率"
                value={imgRes}
                options={Object.entries(IMAGE_RES_SPECS).map(([k, v]) => ({ value: k, label: v.label }))}
                onValueChange={setImgRes}
              />
            </div>
            <div className="a-field">
              <span>输入参考图张数</span>
              <AdminSelect
                size="sm"
                ariaLabel="试算输入参考图张数"
                value={imgRefCount}
                options={[
                  { value: '0', label: '0 张（纯文生图）' },
                  { value: '1', label: '1 张参考图（图像编辑）' },
                  { value: '2', label: '2 张参考图' },
                  { value: '4', label: '4 张多图融合' },
                ]}
                onValueChange={setImgRefCount}
              />
            </div>
            <div className="a-field">
              <span>单次生成张数</span>
              <AdminSelect
                size="sm"
                ariaLabel="试算生成张数"
                value={imgOutCount}
                options={[
                  { value: '1', label: '1 张' },
                  { value: '2', label: '2 张并发' },
                  { value: '4', label: '4 张并发' },
                ]}
                onValueChange={setImgOutCount}
              />
            </div>
          </>
        ) : (
          <>
            <div className="a-field">
              <span>试算视频分辨率</span>
              <AdminSelect
                size="sm"
                ariaLabel="试算视频分辨率"
                value={vidRes}
                options={videoResolutionChoices.map((r) => ({ value: r, label: r }))}
                onValueChange={setVidRes}
              />
            </div>
            <div className="a-field">
              <span>输出视频时长</span>
              <AdminSelect
                size="sm"
                ariaLabel="试算视频时长"
                value={vidDuration}
                options={[
                  { value: '5', label: '5 秒' },
                  { value: '6', label: '6 秒 (MiniMax 标准)' },
                  { value: '10', label: '10 秒' },
                  { value: '15', label: '15 秒 (长镜头)' },
                ]}
                onValueChange={setVidDuration}
              />
            </div>
            <div className="a-field">
              <span>参考图 / 参考视频</span>
              <div className="grid grid-cols-2 gap-1.5">
                <AdminNumberInput
                  size="sm"
                  mode="integer"
                  suffix="张图"
                  value={vidRefImages}
                  onValueChange={setVidRefImages}
                  ariaLabel="参考图张数"
                />
                <AdminNumberInput
                  size="sm"
                  mode="integer"
                  suffix="秒视频"
                  value={vidInputSec}
                  onValueChange={setVidInputSec}
                  ariaLabel="输入参考视频秒数"
                />
              </div>
            </div>
          </>
        )}

        <div className="a-field">
          <span>目标毛利率反推</span>
          <AdminNumberInput
            size="sm"
            mode="decimal"
            suffix="% 毛利"
            value={desiredMarginPercent}
            onValueChange={setDesiredMarginPercent}
            ariaLabel="期望目标毛利率百分比"
          />
        </div>
      </div>

      {/* 4 Live Financial Breakdown Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="grid gap-1 rounded-xl border border-[var(--a-line)] bg-[var(--a-surface)] p-3.5">
          <span className="text-xs font-medium text-[var(--a-ink-3)]">上游真实成本（最高候选）</span>
          <strong className="a-num text-lg font-bold text-[var(--a-ink)]">
            ¥ {formatMoney(analysis.maxCostCny)}
          </strong>
          <span className="text-[11.5px] text-[var(--a-ink-3)]">
            {analysis.evalRows.length > 1 && analysis.minCostCny !== analysis.maxCostCny
              ? `候选区间 ¥${formatMoney(analysis.minCostCny)} ~ ¥${formatMoney(analysis.maxCostCny)}`
              : analysis.evalRows[0]?.note || '绑定候选模型后自动读取成本'}
          </span>
        </div>

        <div className="grid gap-1 rounded-xl border border-[var(--a-line)] bg-[var(--a-surface)] p-3.5">
          <span className="text-xs font-medium text-[var(--a-ink-3)]">用户实付积分 & 折算营收</span>
          <strong className="a-num text-lg font-bold text-[var(--a-accent)]">
            {analysis.points.toFixed(2)} 积分
            <span className="ml-1.5 text-xs font-medium text-[var(--a-ink-2)]">
              (≈ ¥{formatMoney(analysis.revenueCny)})
            </span>
          </strong>
          <span className="truncate text-[11.5px] text-[var(--a-ink-3)]" title={analysis.sourceLabel}>
            {analysis.sourceLabel}
          </span>
        </div>

        <div
          className={cn(
            'grid gap-1 rounded-xl border p-3.5',
            isLoss || isZeroPrice
              ? 'border-[var(--a-danger)]/35 bg-[var(--a-danger-soft)]'
              : 'border-[var(--a-success)]/30 bg-[var(--a-success-soft)]',
          )}
        >
          <span className="flex items-center justify-between text-xs font-medium text-[var(--a-ink-2)]">
            <span>单次净毛利 & 毛利率</span>
            {isLoss || isZeroPrice ? (
              <TrendingDown className="size-4 text-[var(--a-danger)]" aria-hidden="true" />
            ) : (
              <TrendingUp className="size-4 text-[var(--a-success)]" aria-hidden="true" />
            )}
          </span>
          <strong
            className={cn(
              'a-num text-lg font-bold',
              isLoss || isZeroPrice ? 'text-[var(--a-danger)]' : 'text-[var(--a-success)]',
            )}
          >
            {analysis.netProfitCny >= 0 ? '+' : ''}¥{formatMoney(analysis.netProfitCny)}{' '}
            <span className="text-xs font-semibold">
              ({analysis.marginPct >= 0 ? '+' : ''}
              {analysis.marginPct.toFixed(1)}%)
            </span>
          </strong>
          <span className="text-[11.5px] text-[var(--a-ink-2)]">
            {isZeroPrice
              ? '当前售价为 0，若开放将直接亏损'
              : isLoss
                ? '警告：当前售价低于最高候选成本，存在亏损倒挂！'
                : analysis.marginPct < 15
                  ? '提示：毛利空间较薄（建议保留 ≥30% 覆盖通道损耗）'
                  : '盈利健康：足以覆盖支付手续费与失败重试损耗'}
          </span>
        </div>

        <div className="grid content-between gap-2 rounded-xl border border-[var(--a-accent-line)] bg-[var(--a-accent-soft)]/45 p-3.5">
          <div className="grid gap-0.5">
            <span className="text-xs font-medium text-[var(--a-ink-2)]">
              按 {Math.round(desiredMargin * 100)}% 目标毛利率反推建议价
            </span>
            <strong className="a-num text-base font-bold text-[var(--a-ink)]">
              {media === 'video' ? (
                <>
                  建议倍率 ×{analysis.recommendedMarkup.toFixed(4)}{' '}
                  <span className="text-xs font-normal text-[var(--a-ink-3)]">
                    (本档 ≈ {analysis.recommendedPoints} 积分 / ¥{formatMoney(analysis.recommendedRevenueCny)})
                  </span>
                </>
              ) : (
                <>
                  建议 ≥ {analysis.recommendedPoints} 积分{' '}
                  <span className="text-xs font-normal text-[var(--a-ink-3)]">
                    (¥{formatMoney(analysis.recommendedRevenueCny)})
                  </span>
                </>
              )}
            </strong>
          </div>
          {media === 'image' && onApplyRecommendedImagePricing ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!activeCandidates.length}
              onClick={handleApplyImageRecommendation}
            >
              <Sparkles className="size-3.5" />
              一键生成 1K/2K/4K 建议售价
            </Button>
          ) : media === 'video' && onApplyRecommendedVideoMarkup ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!activeCandidates.length}
              onClick={() => onApplyRecommendedVideoMarkup(analysis.recommendedMarkup.toFixed(4))}
            >
              <Sparkles className="size-3.5" />
              一键应用成本加价倍率 (×{analysis.recommendedMarkup.toFixed(4)})
            </Button>
          ) : (
            <span className="text-[11px] text-[var(--a-ink-3)]">
              在路由报价编辑抽屉中可一键套用该成本加价倍率
            </span>
          )}
          {media === 'video' && analysis.floorTriggered ? (
            <span className="text-[11px] text-[var(--a-warn)]">
              提示：当前最低任务积分高于本档折算价，短片会被强制拉高；建议将最低积分设为 1，改用成本倍率统一定价。
            </span>
          ) : null}
        </div>
      </div>

      {/* Per-candidate cost comparison strip when bound */}
      {analysis.evalRows.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--a-ink-3)]">
          <span className="font-semibold text-[var(--a-ink-2)]">各候选单次成本明细：</span>
          {analysis.evalRows.map((row) => (
            <span
              key={row.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--a-line)] bg-[var(--a-surface)] px-2 py-1"
            >
              <span className={cn('size-1.5 rounded-full', row.isLive ? 'bg-[var(--a-success)]' : 'bg-[var(--a-warn)]')} />
              <span className="font-medium text-[var(--a-ink)]">{row.label}</span>
              <strong className="a-num text-[var(--a-ink-2)]">¥{formatMoney(row.costCny)}</strong>
            </span>
          ))}
        </div>
      ) : null}
    </section>
  )
}
