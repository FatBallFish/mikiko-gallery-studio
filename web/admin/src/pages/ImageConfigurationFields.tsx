import { FormSection, LedgerField } from './AdminMediaTabs'
import { configValue, patchConfig, summarizeConfig, type ConfigObject } from './nativeImageConfig'
import type { NativeImageProfile } from '../../../shared/native-image'

type Props = {
  extra?: ConfigObject
  inherited?: ConfigObject
  adapter: string
  profile?: NativeImageProfile
  compact?: boolean
  scope?: 'account' | 'model'
  onChange: (extra: ConfigObject) => void
}

export function ImageConfigurationFields({ extra, inherited, adapter, profile, compact = false, scope = 'model', onChange }: Props) {
  const native = adapter === 'qwen_image' || adapter === 'seedream_image' || adapter === 'gemini_banana'

  const select = (label: string, path: string[], options: Array<[string, string]>, hint: string) => {
    const value = configValue(extra, path)
    const inheritedValue = configValue(inherited, path)
    const encoded = value === undefined ? '__inherit' : value === null ? '__null' : String(value)
    return (
      <LedgerField
        key={path.join('.')}
        label={label}
        hint={`${hint} 上级配置：${inheritedValue === undefined ? '系统默认' : summarizeConfig(inheritedValue)}。`}
      >
        <select
          className="a-select"
          aria-label={label}
          value={encoded}
          onChange={(event) => {
            const text = event.target.value
            onChange(
              patchConfig(
                extra,
                path,
                text === '__inherit' ? undefined : text === '__null' ? null : text === 'true' ? true : text === 'false' ? false : text,
              ),
            )
          }}
        >
          <option value="__inherit">继承 / 系统默认</option>
          {value === null ? <option value="__null">保留现有 null</option> : null}
          {value !== undefined && value !== null && !options.some(([key]) => key === String(value)) ? (
            <option value={String(value)}>保留现有值：{String(value)}</option>
          ) : null}
          {options.map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      </LedgerField>
    )
  }

  // OpenRouter requires no extra protocol knobs; OpenAI-compatible gateway flags live at account level only
  if (adapter === 'openrouter') return null
  if (!native && scope === 'model') return null
  // Qwen and Seedream have no extra account-level gateway headers beyond Base URL + API Key
  if (native && scope === 'account' && adapter !== 'gemini_banana') return null

  const controls = !native ? (
    <div className="a-form__pair">
      {select(
        '接口协议模式（source_mode）',
        ['source_mode'],
        [
          ['images', '标准 Images API（/v1/images/generations）'],
          ['codex_responses', 'Codex Responses 协议（强制 quality=auto）'],
        ],
        '三态：继承、Images、Codex；绝大多数官方及兼容中转网关保持默认 Images API 即可。',
      )}
      {select(
        '请求携带 response_format',
        ['gpt_image_response_format'],
        [
          ['true', '发送 response_format'],
          ['false', '不发送（适配严格校验的 GPT Image 端点）'],
        ],
        '部分上游网关拒绝 response_format 字段时可设为「不发送」，默认继承自动处理。',
      )}
    </div>
  ) : scope === 'account' && adapter === 'gemini_banana' ? (
    <div className="a-form__pair">
      {select(
        'Banana 网关路径模式',
        ['native_image', 'defaults', 'banana', 'route_mode'],
        [
          ['auto', 'Auto（根据 Base URL 自动识别）'],
          ['antigravity', 'AGY 原生（/antigravity/v1beta）'],
          ['gemini_v1beta', '标准 Gemini（/v1beta）'],
        ],
        '控制请求拼接的 Gemini API 路径：AGY 分组推荐 antigravity；标准 Gemini 网关选 gemini_v1beta。',
      )}
      {select(
        'Banana 密钥鉴权方式',
        ['native_image', 'defaults', 'banana', 'auth_mode'],
        [
          ['x-goog-api-key', 'Header: x-goog-api-key（官方推荐）'],
          ['bearer', 'Header: Authorization Bearer'],
          ['query', 'URL Query: ?key=...'],
        ],
        '控制向上游传递 API Key 的 HTTP 头或查询参数格式，官方与主流网关默认支持 x-goog-api-key。',
      )}
    </div>
  ) : (
    <div className="grid gap-3">
      <p className="a-hint">
        watermark 默认 false：默认关闭厂商官方 AI 生成水印标记，保持生成画面干净。
      </p>
      {adapter === 'qwen_image' ? (
        <>
          <LedgerField
            label="默认固定随机种子（Seed）"
            hint="仅阿里百炼 Qwen 支持（0 ~ 2147483647）；留空表示每次请求随机生成新画面，固定数值可用于复现同一构图。"
          >
            <input
              className="a-input"
              aria-label="可选固定随机种子"
              type="number"
              min="0"
              max="2147483647"
              placeholder="留空默认随机生成"
              value={
                typeof configValue(extra, ['native_image', 'defaults', 'seed']) === 'number'
                  ? String(configValue(extra, ['native_image', 'defaults', 'seed']))
                  : ''
              }
              onChange={(event) =>
                onChange(
                  patchConfig(
                    extra,
                    ['native_image', 'defaults', 'seed'],
                    event.target.value === '' ? undefined : event.target.valueAsNumber,
                  ),
                )
              }
            />
          </LedgerField>
          <div className="a-form__pair">
            {select(
              '百炼官方提示词改写（prompt_extend）',
              ['native_image', 'defaults', 'qwen', 'prompt_extend'],
              [
                ['false', '关闭（保持用户原始提示词）'],
                ['true', '开启（由百炼上游自动扩写）'],
              ],
              '控制百炼服务端是否在生图前自动改写扩充提示词；收费资料未知，系统默认关闭；管理方须核实费用后开启。',
            )}
            {select(
              '百炼多模态思考推理（enable_thinking）',
              ['native_image', 'defaults', 'qwen', 'enable_thinking'],
              [
                ['false', '关闭（标准极速出图）'],
                ['true', '开启（复杂构图深度推理）'],
              ],
              '开启后模型在绘制前进行视觉构图推理；收费资料未知，系统默认关闭；管理方须核实费用后开启。',
            )}
          </div>
        </>
      ) : adapter === 'gemini_banana' ? (
        <div className="a-form__pair">
          <LedgerField
            label="Banana 生成推理模态"
            hint="图文推理（TEXT + IMAGE）允许 Gemini 在绘制前先规划构图细节，复杂指令还原度更高；纯图响应仅返回图片数据。"
          >
            <select
              className="a-select"
              aria-label="Banana 返回模态"
              value={(() => {
                const current = configValue(extra, ['native_image', 'defaults', 'banana', 'response_modalities'])
                if (!Array.isArray(current)) return '__inherit'
                return current.includes('TEXT') ? 'TEXT_IMAGE' : 'IMAGE_ONLY'
              })()}
              onChange={(event) => {
                const mode = event.target.value
                onChange(
                  patchConfig(
                    extra,
                    ['native_image', 'defaults', 'banana', 'response_modalities'],
                    mode === '__inherit' ? undefined : mode === 'IMAGE_ONLY' ? ['IMAGE'] : ['TEXT', 'IMAGE'],
                  ),
                )
              }}
            >
              <option value="__inherit">继承默认（TEXT + IMAGE 图文推理）</option>
              <option value="TEXT_IMAGE">图文推理（TEXT + IMAGE）</option>
              <option value="IMAGE_ONLY">纯图响应（仅 IMAGE）</option>
            </select>
          </LedgerField>
          <LedgerField
            label="Banana 创意采样温度（0.0–2.0）"
            hint="控制生图发散度：越低越严格遵循提示词字面描述，越高创意变化越丰富；留空默认使用官方推荐值 1.0。"
          >
            <input
              className="a-input"
              aria-label="Banana 默认温度"
              type="number"
              min="0"
              max="2"
              step="0.1"
              placeholder="留空默认 1.0"
              value={
                typeof configValue(extra, ['native_image', 'defaults', 'banana', 'temperature']) === 'number'
                  ? String(configValue(extra, ['native_image', 'defaults', 'banana', 'temperature']))
                  : ''
              }
              onChange={(event) =>
                onChange(
                  patchConfig(
                    extra,
                    ['native_image', 'defaults', 'banana', 'temperature'],
                    event.target.value === '' ? undefined : event.target.valueAsNumber,
                  ),
                )
              }
            />
          </LedgerField>
        </div>
      ) : (
        select(
          'Seedream 上游提示词优化模式',
          ['native_image', 'defaults', 'seedream', 'optimize_prompt_mode'],
          [
            ['standard', 'Standard（标准画质优化）'],
            ...(profile?.optimize_prompt_modes?.includes('fast') ? ([['fast', 'Fast（低延迟快速优化，仅 Pro 支持）']] as Array<[string, string]>) : []),
          ],
          '火山方舟服务端内置的提示词增强策略；收费资料未知，系统默认 standard；切换前需核实费用。',
        )
      )}
    </div>
  )

  if (compact) return controls

  return (
    <FormSection title="协议扩展参数" description="保持继承即可使用平台最优默认行为；无需手动维护底层扩展树。">
      {controls}
    </FormSection>
  )
}
