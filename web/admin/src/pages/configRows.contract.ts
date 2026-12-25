import type { ConfigItem } from '../../../shared/api-types'
import { configFieldMeta, configRowAllowed, configValidateValue, forbiddenGeneralConfigCategories, generalConfigCategories, pointConversionConfigKeys } from './configRows'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

assert(generalConfigCategories.includes('site'), '通用配置必须预留站点基础类目')
assert(!generalConfigCategories.includes('docs' as never), '已废弃的开发文档标题和路径不能继续出现在通用配置')
assert(generalConfigCategories.includes('public_gallery'), '通用配置必须包含公开内容类目')
assert(generalConfigCategories.includes('features' as never), '通用配置必须包含多媒体功能开关类目')
assert(!generalConfigCategories.includes('auth_security' as never), '认证安全不能出现在通用配置')
assert(!generalConfigCategories.includes('generation_limits' as never), '生成限制不能出现在通用配置')
assert(!generalConfigCategories.includes('moderation' as never), '内容审核不能出现在通用配置')
assert(!generalConfigCategories.includes('payments' as never), '支付配置不能出现在通用配置')
assert(forbiddenGeneralConfigCategories.includes('auth_security'), '高风险类目禁止清单必须包含认证安全')

assert(configFieldMeta('title').label === 'title', '通用配置不能保留已废弃的文档标题字段元数据')
assert(configFieldMeta('base_path').label === 'base_path', '通用配置不能保留已废弃的文档路径字段元数据')
assert(configFieldMeta('video_creation').type === 'boolean', '视频快捷创作必须使用布尔开关')
assert(configFieldMeta('creative_canvas').type === 'boolean', '创意画布必须使用布尔开关')
assert(configFieldMeta('media_upload').type === 'boolean', '本地媒体上传必须使用布尔开关')
assert(configFieldMeta('usd_to_cny').label.includes('美元'), '积分换算必须包含美元兑人民币汇率元数据')
assert(configValidateValue('usd_to_cny', '6.8') === null, '合法美元汇率 6.8 应通过校验')
assert(configValidateValue('usd_to_cny', '0') !== null, '0 美元汇率应被拦截')

const imageBatchLimit = configFieldMeta('max_image_count')
assert(imageBatchLimit.hint.includes('上游请求'), '最大出图数必须说明它限制的是单次上游请求容量')
assert(!imageBatchLimit.hint.includes('生成任务最多'), '最大出图数不能再描述为任务总图片数限制')

const billingRows = [
  { config_category: 'billing_pricing', config_key: 'cny_per_point' },
  { config_category: 'billing_pricing', config_key: 'usd_to_cny' },
  { config_category: 'billing_pricing', config_key: 'task_multipliers' },
  { config_category: 'billing_pricing', config_key: 'reference_image_extra' },
  { config_category: 'payments', config_key: 'provider_instances' },
] as ConfigItem[]
const pointConversionRows = billingRows.filter((row) => configRowAllowed(row, ['billing_pricing'], pointConversionConfigKeys))
assert(pointConversionRows.length === 2 && pointConversionRows.some((r) => r.config_key === 'cny_per_point') && pointConversionRows.some((r) => r.config_key === 'usd_to_cny'), '积分换算视图只能暴露 billing_pricing/cny_per_point 与 billing_pricing/usd_to_cny')
assert(!configRowAllowed(billingRows[4], ['billing_pricing'], pointConversionConfigKeys), '积分换算视图不能暴露 payments 配置')
