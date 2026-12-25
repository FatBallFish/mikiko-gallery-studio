// @ts-nocheck
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { sanitizeNumericInput } from './ui/adminPrimitives'
import { routeImageCapabilities } from './pages/routeImagePricing'
import { RouteProfitCalculatorPanel, DEFAULT_GLOBAL_USD_TO_CNY } from './pages/RouteProfitCalculatorPanel'
import {
  buildTaskAspectRatiosForModel,
  getImageAdapterProfile,
  getVideoAdapterProfile,
  resolveImageModelCapabilityRules,
  resolveVideoModelCapabilityRules,
} from './pages/providerCapabilityProfiles'

// 1. Strict numeric input sanitization blocks Chinese characters, letters, and invalid symbols
assert.equal(sanitizeNumericInput('权重abc100中文', 'integer'), '100')
assert.equal(sanitizeNumericInput('１２３.４５元abc', 'decimal'), '123.45')
assert.equal(sanitizeNumericInput('12.34.56', 'decimal'), '12.3456')
assert.equal(sanitizeNumericInput('-50', 'integer', false), '50')
assert.equal(sanitizeNumericInput('-50', 'integer', true), '-50')

// 2. Radix Dialog & Popover architecture prevents outside-click on open dropdowns from closing parent Drawers
const componentsSource = readFileSync(new URL('./components.tsx', import.meta.url), 'utf8')
assert.ok(componentsSource.includes("@radix-ui/react-dialog"), 'Drawer and Modal must use @radix-ui/react-dialog DismissableLayer')
assert.ok(componentsSource.includes('DialogPrimitive.Root'), 'Drawer and Modal must mount DialogPrimitive.Root')
assert.ok(!componentsSource.includes('className="a-layer" role="presentation" onMouseDown={onClose}'), 'hand-rolled mousedown outside-click dismissal must be removed')

const mediaTabsSource = readFileSync(new URL('./pages/AdminMediaTabs.tsx', import.meta.url), 'utf8')
assert.ok(mediaTabsSource.includes('@radix-ui/react-popover'), 'MultiSelect must use @radix-ui/react-popover')

// 3. Video Route Models tab crash regression: null base_resolution & undefined task_types must never throw
const nullResVideoModel = {
  id: 99,
  account_id: 6,
  enabled: true,
  model_code: 'happywan-prime',
  task_types: null,
  base_resolution: null,
  extra: { media_type: 'video' },
}
const videoAccount = { id: 6, status: 'enabled', adapter_type: 'bailian', extra: { media_type: 'video' } }
const safeCaps = routeImageCapabilities([{ account_model_id: 99, enabled: true }], [nullResVideoModel], [videoAccount])
assert.deepEqual(safeCaps.resolutions, [])

const routingSource = readFileSync(new URL('./pages/RoutingPage.tsx', import.meta.url), 'utf8')
assert.ok(routingSource.includes("route.media_type === 'image' ? routeImageCapabilities("), 'RoutingPage must guard routeImageCapabilities by media_type === image')
assert.ok(routingSource.includes('<RouteProfitCalculatorPanel'), 'RoutingPage must embed RouteProfitCalculatorPanel')

// 4. Provider capability adaptation profiles
const bananaProfile = getImageAdapterProfile('gemini_banana')
assert.equal(bananaProfile.supportsBackgroundParam, false)
assert.equal(bananaProfile.supportsModerationParam, false)
assert.equal(bananaProfile.supportsPixelBounds, false)

const openaiProfile = getImageAdapterProfile('openai_compatible')
assert.equal(openaiProfile.supportsBackgroundParam, true)
assert.equal(openaiProfile.supportsModerationParam, true)
assert.ok(openaiProfile.presets.some((p) => p.code === 'gpt-image-1.5'))

const bailianVideo = getVideoAdapterProfile('bailian')
assert.equal(bailianVideo.presets.length, 23, 'Bailian must expose all 23 official video presets across HappyWan + Wan 3.0/2.7/2.6/2.5/2.2/2.1')
const happywanPrime = bailianVideo.presets.find((p) => p.code === 'happywan-prime')
assert.ok(happywanPrime, 'happywan-prime preset must exist')
assert.equal(happywanPrime.durationMode, 'range')
assert.equal(happywanPrime.durationMin, 2)
assert.equal(happywanPrime.durationMax, 45)
assert.ok(happywanPrime.resolutions.includes('4k'))
assert.ok(happywanPrime.taskTypes.includes('video_edit') && happywanPrime.taskTypes.includes('video_extend'))

const happywanStd = bailianVideo.presets.find((p) => p.code === 'happywan')
assert.ok(happywanStd, 'happywan preset must exist')
assert.equal(happywanStd.durationMode, 'range')
assert.equal(happywanStd.durationMin, 2)
assert.equal(happywanStd.durationMax, 45)
assert.ok(!happywanStd.resolutions.includes('4k'), 'happywan standard must not include 4k')
assert.ok(happywanStd.taskTypes.includes('video_edit') && happywanStd.taskTypes.includes('video_extend'))

for (const code of ['happywan-prime-us', 'wan3.0-video-prime', 'wan3.0-video', 'wan2.7-t2v', 'wan2.7-i2v', 'wan2.7-r2v', 'wan2.7-videoedit', 'wan2.6-t2v', 'wan2.6-i2v-flash', 'wan2.2-kf2v-flash']) {
  assert.ok(bailianVideo.presets.some((p) => p.code === code), `Bailian catalog must include ${code}`)
}
const wan26Flash = bailianVideo.presets.find((p) => p.code === 'wan2.6-i2v-flash')
assert.deepEqual(wan26Flash.resolutions, ['720p', '1080p'], 'wan2.6-i2v-flash only supports 720P/1080P')

const seedanceVideo = getVideoAdapterProfile('seedance')
assert.equal(seedanceVideo.presets.length, 10, 'Seedance must expose all 10 official models across 2.6 / 2.5 / 2.0 / 1.5 / 1.0')
const seedance26 = seedanceVideo.presets.find((p) => p.code === 'doubao-seedance-2-6-261215')
assert.ok(seedance26)
assert.equal(seedance26.durationMode, 'range')
assert.equal(seedance26.durationMin, 4)
assert.equal(seedance26.durationMax, 30)
assert.deepEqual(seedance26.resolutions, ['720p', '1080p', '4k'])
assert.ok(seedance26.taskTypes.includes('video_edit') && seedance26.taskTypes.includes('video_extend'))

const seedance20Fast = seedanceVideo.presets.find((p) => p.code === 'doubao-seedance-2-0-fast-260128')
assert.deepEqual(seedance20Fast.resolutions, ['480p', '720p'], 'Seedance 2.0 Fast only supports 480p/720p')
assert.ok(seedanceVideo.presets.some((p) => p.code === 'doubao-seedance-2-6-flash-261215'))
assert.ok(seedanceVideo.presets.some((p) => p.code === 'doubao-seedance-2-0-mini-260615'))

const minimaxVideo = getVideoAdapterProfile('minimax')
assert.equal(minimaxVideo.presets.length, 11, 'MiniMax must expose all 11 official V2 H3 & V1 Hailuo/01 models')
const mmH3 = minimaxVideo.presets.find((p) => p.code === 'MiniMax-H3')
assert.deepEqual(mmH3.resolutions, ['768p', '2k'], 'MiniMax-H3 official V2 only supports 768P and 2K')
assert.equal(mmH3.durationMin, 4)
assert.equal(mmH3.durationMax, 15)
assert.ok(mmH3.taskTypes.includes('reference_to_video'))

const mmH3Max = minimaxVideo.presets.find((p) => p.code === 'MiniMax-H3-Max')
assert.deepEqual(mmH3Max.resolutions, ['480p', '768p'], 'MiniMax-H3-Max official V2 only supports 480P and 768P')
assert.equal(mmH3Max.durationMin, 5, 'MiniMax-H3-Max minimum duration is 5s (no 4s)')
assert.equal(mmH3Max.durationMax, 15)

const mmH3LiteRatios = buildTaskAspectRatiosForModel('minimax', 'MiniMax-H3-Lite', 'reference_to_video', ['16:9', 'adaptive'])
assert.ok(!mmH3LiteRatios.includes('adaptive'), 'MiniMax-H3-Lite reference_to_video must reject adaptive ratio')

const hailuo23 = minimaxVideo.presets.find((p) => p.code === 'MiniMax-Hailuo-2.3')
assert.deepEqual(hailuo23.resolutionDurations, { '768p': [6, 10], '1080p': [6] })
for (const code of ['MiniMax-H3-Highspeed', 'MiniMax-H3-Lite', 'MiniMax-Hailuo-2.3-Fast', 'T2V-01-Director', 'I2V-01-Director', 'I2V-01-live', 'S2V-01']) {
  assert.ok(minimaxVideo.presets.some((p) => p.code === code), `MiniMax catalog must include ${code}`)
}

// 5. Real-time Cost & Gross Profit Margin Calculator renders accurately for both Image and Video routes
const imageCalcHtml = renderToStaticMarkup(
  createElement(RouteProfitCalculatorPanel, {
    route: { id: 1, code: 'banana-pro', name: 'Banana Pro', media_type: 'image', visibility: 'public', enabled: true, sort_order: 10 },
    candidates: [{ id: 1, route_model_id: 1, account_model_id: 101, priority: 1, weight: 100, fallback_order: 1, enabled: true }],
    accountModels: [
      {
        id: 101,
        account_id: 1,
        model_code: 'gemini-nano-banana-3',
        display_name: 'Banana 3',
        enabled: true,
        cost_per_image: '0.09500',
        currency: 'CNY',
        extra: {
          native_image: {
            pricing: {
              currency: 'CNY',
              input_cny: 0,
              free_input_images: 14,
              output_tiers: [{ name: '1K', max_pixels: 1572864, cny: 0.095 }],
            },
          },
        },
      },
    ],
    modelAccounts: [{ id: 1, name: 'AGY Banana', adapter_type: 'gemini_banana', status: 'enabled' }],
    imagePricing: {
      schema_version: 1,
      rules: [
        {
          operation: 'generate',
          mode: 'per_image',
          currency: 'CNY',
          version: 'v1',
          input: { free_images: 2, per_image: '0' },
          output_tiers: [{ name: '1K', max_pixels: 1572864, price: '0.2000' }],
        },
      ],
    },
  }),
)
assert.ok(imageCalcHtml.includes('成本换算与实时毛利率计算器'))
assert.ok(imageCalcHtml.includes('0.0950'), 'must display upstream CNY cost 0.0950')
assert.ok(imageCalcHtml.includes('+52.5%'), 'must compute exact +52.5% gross margin for ¥0.20 revenue vs ¥0.095 cost')

const videoCalcHtml = renderToStaticMarkup(
  createElement(RouteProfitCalculatorPanel, {
    route: { id: 2, code: 'happywan-prime', name: 'HappyWan Prime', media_type: 'video', visibility: 'public', enabled: true, sort_order: 10 },
    candidates: [{ id: 2, route_model_id: 2, account_model_id: 16, priority: 1, weight: 100, fallback_order: 1, enabled: true }],
    accountModels: [{ id: 16, account_id: 6, model_code: 'happywan-prime', display_name: 'HappyWan Prime', enabled: true }],
    modelAccounts: [{ id: 6, name: '阿里百炼', adapter_type: 'bailian', status: 'enabled' }],
    videoConfig: {
      route_model_id: 2,
      config_version: 'v1',
      minimum_task_points: '400.00000',
      rounding_step_points: 10,
      max_output_count: 1,
      enabled: true,
      candidate_parameter_mappings: { '16': { resolutions: { '720p': '720p' } } },
      defaults: { resolution: '720p', duration_seconds: 5 },
    },
    rateCards: [
      {
        account_model_id: 16,
        provider_code: 'bailian',
        rate_version: 1,
        currency: 'CNY',
        enabled: true,
        pricing_schema: 'bailian_per_second_v1',
        rate_config: { resolutions: { '720p': { output_second_cny: '0.60000', input_video_second_cny: '0.60000' } } },
      },
    ],
  }),
)
assert.ok(videoCalcHtml.includes('3.0000'), 'must compute 5s * ¥0.60/s = ¥3.0000 upstream video cost')
assert.ok(videoCalcHtml.includes('400.00 积分'), 'must apply minimum_task_points = 400 points (¥4.00)')
assert.ok(videoCalcHtml.includes('+25.0%'), 'must compute +25.0% gross margin for ¥4.00 revenue vs ¥3.00 cost')


// 6. Zero-flash motionless filtering: no refresh highlight bars or layout-jumping "正在刷新" banners
const dataTableSource = readFileSync(new URL('./ui/dataTable.tsx', import.meta.url), 'utf8')
assert.ok(!dataTableSource.includes('a-refresh-bar'), 'DataTable and ListPage must not flash a-refresh-bar')
assert.ok(!dataTableSource.includes('个筛选条件'), 'FilterBar must remove legacy "X 个筛选条件" footer strip')
assert.ok(dataTableSource.includes('rb-command-bar'), 'FilterBar must use the inline React Bits command bar')
assert.ok(dataTableSource.includes('rb-list-workspace'), 'ListPage must fuse filters and table into rb-list-workspace')

for (const listPageFile of [
  './pages/UsersPage.tsx',
  './pages/OrdersPage.tsx',
  './pages/RedeemPage.tsx',
  './pages/PackagesPage.tsx',
  './pages/SystemUsersPage.tsx',
  './pages/MonitoringPage.tsx',
  './pages/CallRecordsPage.tsx',
  './pages/VideoTasksPage.tsx',
  './pages/AuditPage.tsx',
  './pages/UserGroupsPage.tsx',
  './pages/ReviewPage.tsx',
  './pages/DirectorPresetsPage.tsx',
]) {
  const src = readFileSync(new URL(listPageFile, import.meta.url), 'utf8')
  assert.ok(!src.includes('a-refresh-bar'), `${listPageFile} must not render a flashing refresh bar`)
  assert.ok(!src.includes('message="正在刷新'), `${listPageFile} must not insert layout-jumping refresh banners`)
}

// 7. React Bits component integration in MetricStrip & PageHeader
assert.ok(componentsSource.includes('AdminSpotlightCard'), 'MetricStrip must render React Bits AdminSpotlightCard')
assert.ok(componentsSource.includes('AdminAnimatedValue'), 'MetricStrip must render React Bits AdminAnimatedValue')
assert.ok(componentsSource.includes('AdminStarPill'), 'PageHeader must render React Bits AdminStarPill')
assert.ok(componentsSource.includes('AdminBlurHeading'), 'PageHeader must render React Bits AdminBlurHeading')

// 8. Cashier config single-screen purification (no legacy methods/instances/orders/events tabs leaked)
const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8')
assert.ok(appSource.includes("allowedTabs={['overview']}"), 'App.tsx must mount #/cashier-config with allowedTabs={[overview]} only')
const cashierSource = readFileSync(new URL('./pages/CashierPage.tsx', import.meta.url), 'utf8')
assert.ok(!cashierSource.includes("['overview', 'methods', 'instances', 'orders', 'events'].includes(tab.id)"), 'CashierPage must strictly honor allowedTabs without leaking legacy tabs')

// 9. Elimination of reflected 配置摘要 & ConfigTree in ImageConfigurationFields
const imgCfgSource = readFileSync(new URL('./pages/ImageConfigurationFields.tsx', import.meta.url), 'utf8')
assert.ok(!imgCfgSource.includes('配置摘要'), 'ImageConfigurationFields must remove 配置摘要')
assert.ok(!imgCfgSource.includes('查看保留的扩展字段'), 'ImageConfigurationFields must remove + ConfigTree reflection')

// 10. Clean Routing workbench: Group capsule bar + 2-tab focused inspector
const groupsPanelSource = readFileSync(new URL('./pages/RouteModelGroupsPanel.tsx', import.meta.url), 'utf8')
assert.ok(groupsPanelSource.includes('rt-group-bar'), 'RouteModelGroupsPanel must render compact group filter capsule bar')
assert.ok(routingSource.includes("id: 'candidates'") && routingSource.includes("id: 'pricing'"), 'RouteDetailWorkspace must split candidates and pricing/profit calculator into focused tabs')

// 11. Filter search input icon/placeholder overlap fix via unlayered modifiers
const primitivesSource = readFileSync(new URL('./ui/adminPrimitives.tsx', import.meta.url), 'utf8')
const redesignCssSource = readFileSync(new URL('./redesign.css', import.meta.url), 'utf8')
assert.ok(primitivesSource.includes("'a-input--with-lead'") && primitivesSource.includes("'a-input--with-trail'"), 'AdminSearchInput must use unlayered padding modifiers')
assert.ok(redesignCssSource.includes('.a-input--with-lead') && redesignCssSource.includes('padding-left: 36px'), 'redesign.css must reserve 36px leading icon clearance')

// 12. Pruned & differentiated model capability rules across vendors and models
const videoPanelSource = readFileSync(new URL('./pages/VideoProviderAccountsPanel.tsx', import.meta.url), 'utf8')
assert.ok(!videoPanelSource.includes('label="能力验证状态"'), 'VideoProviderAccountsPanel must remove manual 能力验证状态 field')
assert.ok(videoPanelSource.includes('modelDraft.durationMode === "range"'), 'VideoProviderAccountsPanel must support continuous integer range durations')
assert.ok(videoPanelSource.includes('resolution_durations'), 'VideoProviderAccountsPanel must persist resolution_durations constraints')

const wanT2vRules = resolveVideoModelCapabilityRules('bailian', 'wan2.6-t2v', ['text_to_video'])
assert.deepEqual(wanT2vRules.supportedTaskTypes, ['text_to_video'])
assert.equal(wanT2vRules.hasImageInputs, false)
assert.equal(wanT2vRules.hasVideoInputs, false)
assert.equal(wanT2vRules.supportsNativeBatchN, false)

const hailuoV1Rules = resolveVideoModelCapabilityRules('minimax', 'MiniMax-Hailuo-2.3', ['text_to_video', 'image_to_video'])
assert.equal(hailuoV1Rules.supportsAudioGeneration, false)
assert.equal(hailuoV1Rules.hasImageInputs, true)
assert.equal(hailuoV1Rules.hasMultiImageReferencePricing, false)

const minimaxH3Rules = resolveVideoModelCapabilityRules('minimax', 'MiniMax-H3', ['reference_to_video'])
assert.equal(minimaxH3Rules.supportsAudioGeneration, true)
assert.equal(minimaxH3Rules.hasMultiImageReferencePricing, true)
assert.ok(minimaxH3Rules.resolutionOptions.includes('2k'))

const seedreamRules = resolveImageModelCapabilityRules('seedream_image', 'doubao-seedream-5-0-pro-260628', ['text_to_image'])
assert.equal(seedreamRules.supportsBatchOutput, false)
assert.equal(seedreamRules.lockSingleSizeMode, true)
assert.equal(seedreamRules.supportsReferenceImages, false)

const relayFluxRules = resolveImageModelCapabilityRules('openai_compatible', 'flux-1.1-pro', ['text_to_image'])
assert.equal(relayFluxRules.supportsBackgroundParam, false)
assert.equal(relayFluxRules.supportsModerationParam, false)
assert.equal(relayFluxRules.supportsBatchOutput, false)

const bananaFlash31Rules = resolveImageModelCapabilityRules('gemini_banana', 'gemini-3.1-flash-image', ['text_to_image', 'image_edit'])
assert.equal(bananaFlash31Rules.supportsReferenceImages, true)
assert.equal(bananaFlash31Rules.maxReferenceImagesCap, 14)
assert.ok(bananaFlash31Rules.ratioOptions.includes('1:8'))

for (const codexModel of ['gpt-image-2', 'gpt-image-2-zx', 'gpt-image-2.5-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst']) {
  const codexRules = resolveImageModelCapabilityRules('openai_compatible', codexModel, ['text_to_image', 'image_edit'])
  assert.deepEqual(codexRules.allowedSizeModes, ['auto', 'ratio', 'pixel'], `Codex ${codexModel} must preserve ratio mode`)
  assert.ok(codexRules.ratioOptions.includes('21:9'), `Codex ${codexModel} must include 21:9 ratio`)
}
const wan27ProRules = resolveImageModelCapabilityRules('qwen_image', 'wan2.7-image-pro', ['text_to_image', 'image_edit'])
assert.equal(wan27ProRules.maxNativeOutputCount, 4)
assert.equal(wan27ProRules.maxReferenceImagesCap, 6)

// 13. Text Agent built-in scenario 1:1 code alignment & strict JSON schema prompts
const textAgentSource = readFileSync(new URL('./pages/TextAgentRoutingPanel.tsx', import.meta.url), 'utf8')
for (const builtinCode of [
  "'script_storyboard'",
  "'script_asset_extractor'",
  "'shot_prompt_synthesizer'",
  "'prompt_polish'",
  "'prompt_translate'",
  "'image_title'",
]) {
  assert.ok(textAgentSource.includes(`code: ${builtinCode}`), `TextAgentRoutingPanel must align built-in code ${builtinCode}`)
}
for (const staleCode of ["'storyboard_split'", "'storyboard_assets'", "'storyboard_shot_prompts'", "'artwork_title'"]) {
  assert.ok(!textAgentSource.includes(staleCode), `TextAgentRoutingPanel must not retain mismatched code ${staleCode}`)
}
for (const schemaKey of ['"shot_size"', '"dialogue_voiceover"', '"sound_effects"', '"video_motion_prompt"', '"final_prompt"']) {
  assert.ok(textAgentSource.includes(schemaKey), `TextAgentRoutingPanel JSON prompt must lock exact backend parser key ${schemaKey}`)
}

// 14. Global USD exchange rate default 6.8 & read-only global rates in RouteProfitCalculatorPanel
assert.equal(DEFAULT_GLOBAL_USD_TO_CNY, '6.8')
const calcSource = readFileSync(new URL('./pages/RouteProfitCalculatorPanel.tsx', import.meta.url), 'utf8')
assert.ok(!calcSource.includes('7.25'), 'RouteProfitCalculatorPanel must replace 7.25 with 6.8')
assert.ok(!calcSource.includes('ariaLabel="单积分折算人民币"') && !calcSource.includes('ariaLabel="美元兑人民币参考汇率"'), 'RouteProfitCalculatorPanel must not render editable rate inputs')

const usdImageCalcHtml = renderToStaticMarkup(
  createElement(RouteProfitCalculatorPanel, {
    route: { id: 3, code: 'gpt-image-pro', name: 'GPT Image Pro', media_type: 'image', visibility: 'public', enabled: true, sort_order: 10 },
    candidates: [{ id: 3, route_model_id: 3, account_model_id: 102, priority: 1, weight: 100, fallback_order: 1, enabled: true }],
    accountModels: [
      {
        id: 102,
        account_id: 2,
        model_code: 'gpt-image-1.5',
        display_name: 'GPT Image 1.5',
        enabled: true,
        cost_per_image: '0.04000',
        currency: 'USD',
      },
    ],
    modelAccounts: [{ id: 2, name: 'OpenAI', adapter_type: 'openai_compatible', status: 'enabled' }],
  }),
)
assert.ok(usdImageCalcHtml.includes('1 USD = ¥6.8'), 'must render read-only 1 USD = ¥6.8 badge')
assert.ok(usdImageCalcHtml.includes('0.2720'), 'must convert $0.04 * 6.8 = ¥0.2720 upstream cost')
