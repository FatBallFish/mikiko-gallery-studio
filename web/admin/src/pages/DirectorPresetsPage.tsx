import React, { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Palette, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import type {
  AdminMetric,
  DirectorPreset,
  DirectorPresetCategory,
} from '../../../shared/api-types'
import { adminApi } from '../../../shared/admin-api'
import { cn } from '../../../shared/classnames'
import {
  AdminTabs,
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
import { FilterToolbar } from '../ui/dataTable'
import { AdminNumberInput, AdminSearchInput, AdminSwitch } from '../ui/adminPrimitives'
import { AdminSpotlightCard, useBootstrapped } from '../ui/reactbits'
import { FormSection, LedgerField, SwitchField } from './AdminMediaTabs'
import './list-redesign.css'

const CATEGORY_TABS: Array<{ id: DirectorPresetCategory; label: string; singular: string; hint: string }> = [
  { id: 'style', label: '风格库', singular: '风格', hint: '镜头质感、胶片渲染与美术风格预设' },
  { id: 'palette', label: '配色库', singular: '配色', hint: '五色卡和谐色阶与冷暖影调预设' },
  { id: 'composition', label: '构图库', singular: '构图', hint: '机位角度、景深层次与几何构图预设' },
]

const DEFAULT_SWATCHES = ['#0c0e14', '#26201a', '#92400e', '#f59e0b', '#fef3c7']

function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取图片文件失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('解析图片格式失败'))
      img.onload = () => {
        const targetW = 480
        const targetH = 296
        const canvas = document.createElement('canvas')
        canvas.width = targetW
        canvas.height = targetH
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('浏览器画布初始化失败'))
          return
        }
        const scale = Math.max(targetW / img.width, targetH / img.height)
        const dw = img.width * scale
        const dh = img.height * scale
        const dx = (targetW - dw) / 2
        const dy = (targetH - dh) / 2
        ctx.drawImage(img, dx, dy, dw, dh)
        resolve(canvas.toDataURL('image/webp', 0.86))
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}

export function DirectorPresetsPage({
  onFeedback,
}: {
  onFeedback: (title: string, detail?: string) => void
}) {
  const [items, setItems] = useState<DirectorPreset[]>([])
  const [version, setVersion] = useState<number>(1)
  const [activeCategory, setActiveCategory] = useState<DirectorPresetCategory>('style')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mutationError, setMutationError] = useState<string | null>(null)

  const [editing, setEditing] = useState<{
    isNew: boolean
    draft: DirectorPreset
  } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DirectorPreset | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await adminApi.getDirectorPresets()
      setItems(Array.isArray(res.items) ? res.items : [])
      setVersion(Number(res.version || 1))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '载入视觉预设库失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const persistNextItems = async (nextItems: DirectorPreset[], successTitle: string) => {
    setSaving(true)
    setMutationError(null)
    try {
      const saved = await adminApi.updateDirectorPresets(version, nextItems)
      setItems(saved.items)
      setVersion(saved.version)
      onFeedback(successTitle, `当前配置版本 v${saved.version}，用户端已实时生效`)
      return true
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : '保存视觉预设失败'
      setMutationError(msg)
      return false
    } finally {
      setSaving(false)
    }
  }

  const metrics = useMemo<AdminMetric[]>(() => {
    const styleCount = items.filter((i) => i.category === 'style').length
    const paletteCount = items.filter((i) => i.category === 'palette').length
    const compCount = items.filter((i) => i.category === 'composition').length
    const enabledCount = items.filter((i) => i.enabled).length
    return [
      {
        label: '风格库',
        value: String(styleCount),
        trend: `${items.filter((i) => i.category === 'style' && i.enabled).length} 项启用中`,
        tone: 'good',
      },
      {
        label: '配色库',
        value: String(paletteCount),
        trend: `${items.filter((i) => i.category === 'palette' && i.enabled).length} 项启用中`,
        tone: 'neutral',
      },
      {
        label: '构图库',
        value: String(compCount),
        trend: `${items.filter((i) => i.category === 'composition' && i.enabled).length} 项启用中`,
        tone: 'neutral',
      },
      {
        label: '全库已上线',
        value: `${enabledCount} / ${items.length}`,
        trend: `版本 v${version} · 请求提交时由后端无感拼接`,
        tone: 'good',
      },
    ]
  }, [items, version])

  const categoryItems = useMemo(
    () => items.filter((item) => item.category === activeCategory),
    [activeCategory, items],
  )

  const filteredItems = useMemo(() => {
    const kw = query.trim().toLowerCase()
    return categoryItems
      .filter(
        (item) =>
          !kw ||
          [item.id, item.name, item.badge, item.description, item.prompt_fragment].some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(kw),
          ),
      )
      .sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id))
  }, [categoryItems, query])

  const currentTabMeta = CATEGORY_TABS.find((t) => t.id === activeCategory) ?? CATEGORY_TABS[0]!

  const openCreateDrawer = () => {
    setMutationError(null)
    const siblingCount = categoryItems.length
    const defaultSample =
      activeCategory === 'palette'
        ? '/api/public/v1/director-presets/samples/palette-obsidian-amber'
        : activeCategory === 'composition'
          ? '/api/public/v1/director-presets/samples/comp-rule-thirds'
          : '/api/public/v1/director-presets/samples/style-cinema-real'
    setEditing({
      isNew: true,
      draft: {
        id: `${activeCategory}-${Date.now().toString(36).slice(-5)}`,
        category: activeCategory,
        name: '',
        badge: '',
        description: '',
        prompt_fragment: '',
        sample_image_url: defaultSample,
        swatches: activeCategory === 'palette' ? [...DEFAULT_SWATCHES] : undefined,
        sort_order: (siblingCount + 1) * 10,
        enabled: true,
      },
    })
  }

  const openEditDrawer = (preset: DirectorPreset) => {
    setMutationError(null)
    setEditing({
      isNew: false,
      draft: {
        ...preset,
        swatches:
          preset.category === 'palette'
            ? preset.swatches?.length === 5
              ? [...preset.swatches]
              : [...DEFAULT_SWATCHES]
            : preset.swatches,
      },
    })
  }

  const handleSaveDrawer = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!editing) return
    const { isNew, draft } = editing
    const trimmedId = draft.id.trim()
    if (!trimmedId || !draft.name.trim() || !draft.prompt_fragment.trim()) {
      setMutationError('请完整填写预设标识 ID、展示名称与提交拼接提示词片段')
      return
    }
    if (isNew && items.some((x) => x.id === trimmedId)) {
      setMutationError(`预设 ID "${trimmedId}" 已存在，请更换唯一标识`)
      return
    }
    const normalizedDraft: DirectorPreset = {
      ...draft,
      id: trimmedId,
      name: draft.name.trim(),
      badge: draft.badge?.trim() || undefined,
      description: draft.description?.trim() || undefined,
      prompt_fragment: draft.prompt_fragment.trim(),
      sample_image_url:
        draft.sample_image_url.trim() ||
        '/api/public/v1/director-presets/samples/style-cinema-real',
      swatches: draft.category === 'palette' ? draft.swatches : undefined,
    }
    const nextList = isNew
      ? [...items, normalizedDraft]
      : items.map((item) => (item.id === normalizedDraft.id ? normalizedDraft : item))

    const ok = await persistNextItems(nextList, isNew ? '已新增视觉预设' : '已更新视觉预设')
    if (ok) {
      setEditing(null)
    }
  }

  const handleToggleEnabled = async (target: DirectorPreset, nextEnabled: boolean) => {
    const nextList = items.map((item) =>
      item.id === target.id ? { ...item, enabled: nextEnabled } : item,
    )
    await persistNextItems(
      nextList,
      nextEnabled ? `已启用「${target.name}」` : `已停用「${target.name}」`,
    )
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const nextList = items.filter((item) => item.id !== deleteTarget.id)
    const ok = await persistNextItems(nextList, `已删除预设「${deleteTarget.name}」`)
    if (ok) setDeleteTarget(null)
  }

  const bootstrapped = useBootstrapped(loading)
  if (!bootstrapped && loading) {
    return <LoadingBlock label="正在载入视觉预设库..." />
  }
  if (error && !bootstrapped && !items.length) {
    return <ErrorBlock message={error} onRetry={() => void load()} />
  }

  return (
    <section className="a-page-stack relative" data-admin-director-presets>
      <PageHeader
        eyebrow="Visual Direction Library"
        title="视觉预设库"
        description="统一管理用户端创作台与无限画布的风格、配色、构图示例样图及隐藏提示词；用户选择后不会污染输入框，仅在提交请求时自动拼接。"
        primaryAction={
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="size-4" />}
            disabled={loading || saving}
            onClick={openCreateDrawer}
          >
            新增{currentTabMeta.singular}预设
          </Button>
        }
        secondaryActions={
          <RefreshIconButton refreshing={loading} onClick={() => void load()} label="刷新预设库" />
        }
      />

      <MetricStrip metrics={metrics} />

      <AdminTabs
        ariaLabel="视觉预设分类切换"
        value={activeCategory}
        onChange={setActiveCategory}
        items={CATEGORY_TABS.map((t) => ({
          id: t.id,
          label: t.label,
          badge: String(items.filter((i) => i.category === t.id).length),
        }))}
      />

      <FilterToolbar
        fields={[
          {
            key: 'query',
            label: `搜索${currentTabMeta.label}`,
            primary: true,
            minWidth: '260px',
            maxWidth: '460px',
            control: (
              <AdminSearchInput
                value={query}
                onValueChange={setQuery}
                placeholder={`输入${currentTabMeta.singular}名称、角标或提示词片段...`}
                ariaLabel={`搜索${currentTabMeta.label}`}
              />
            ),
          },
        ]}
        resultSummary={`${currentTabMeta.hint} · 当前分类共 ${categoryItems.length} 项，显示 ${filteredItems.length} 项`}
      />

      {error ? <InlineFeedback tone="danger" message={error} /> : null}
      {mutationError && !editing ? <InlineFeedback tone="danger" message={mutationError} /> : null}

      {filteredItems.length === 0 ? (
        <EmptyBlock
          title={`当前${currentTabMeta.label}暂无匹配预设`}
          detail="点击右上角新增按钮即可创建带高清示例样图的视觉预设。"
          action={
            <Button variant="primary" size="sm" icon={<Plus className="size-4" />} onClick={openCreateDrawer}>
              新增{currentTabMeta.singular}预设
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((preset) => (
            <AdminSpotlightCard
              key={preset.id}
              tone={preset.enabled ? 'accent' : 'neutral'}
              className={cn('a-panel a-panel--flush group', !preset.enabled && 'opacity-75')}
              innerClassName="p-0 flex flex-col justify-between"
            >
              <article data-director-preset-card={preset.id} className="flex h-full flex-col justify-between">
              <div>
                <div className="relative h-44 w-full overflow-hidden bg-[#0f141e]">
                  <img
                    src={preset.sample_image_url}
                    alt={preset.name}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25" />
                  <div className="absolute top-3 right-3 left-3 flex items-center justify-between gap-2">
                    {preset.badge ? (
                      <span className="rounded-md border border-white/20 bg-black/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur-md">
                        {preset.badge}
                      </span>
                    ) : (
                      <span />
                    )}
                    <Badge tone={preset.enabled ? 'success' : 'neutral'}>
                      {preset.enabled ? '已启用' : '已停用'}
                    </Badge>
                  </div>

                  {preset.swatches && preset.swatches.length > 0 ? (
                    <div className="absolute right-3 bottom-3 left-3 flex h-4 overflow-hidden rounded-md ring-1 ring-white/30">
                      {preset.swatches.map((hex, i) => (
                        <span key={`${hex}-${i}`} style={{ backgroundColor: hex }} className="flex-1" />
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="m-0 truncate text-[15px] font-bold text-[var(--a-ink)]">
                        {preset.name}
                      </h3>
                      <p className="a-mono m-0 mt-0.5 text-[11px] text-[var(--a-ink-3)]">
                        {preset.id} · 排序 #{preset.sort_order}
                      </p>
                    </div>

                    <AdminSwitch
                      checked={preset.enabled}
                      disabled={saving}
                      onCheckedChange={(checked) => void handleToggleEnabled(preset, checked)}
                      ariaLabel={`启用预设 ${preset.name}`}
                    />
                  </div>

                  {preset.description ? (
                    <p className="m-0 text-xs leading-relaxed text-[var(--a-ink-2)]">
                      {preset.description}
                    </p>
                  ) : null}

                  <div className="rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] p-2.5">
                    <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--a-ink-3)]">
                      <Sparkles className="size-3 text-[var(--a-accent)]" aria-hidden="true" />
                      <span>提交时拼接提示词片段</span>
                    </div>
                    <p className="m-0 line-clamp-2 text-xs leading-relaxed text-[var(--a-ink)]">
                      {preset.prompt_fragment}
                    </p>
                  </div>
                </div>
              </div>

              <footer className="flex items-center justify-between gap-2 border-t border-[var(--a-line)] bg-[var(--a-surface-2)]/40 px-4 py-2.5">
                <span className="a-mono text-[11px] text-[var(--a-ink-3)]">
                  {CATEGORY_TABS.find((t) => t.id === preset.category)?.label}
                </span>
                <div className="a-row-actions">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => openEditDrawer(preset)}
                    className="a-row-btn a-row-btn--primary"
                  >
                    <Pencil className="size-3.5" />
                    编辑预设与样图
                  </button>
                  <button
                    type="button"
                    disabled={saving || items.length <= 1}
                    onClick={() => setDeleteTarget(preset)}
                    className="a-row-btn a-row-btn--danger"
                  >
                    <Trash2 className="size-3.5" />
                    删除
                  </button>
                </div>
              </footer>
              </article>
            </AdminSpotlightCard>
          ))}
        </div>
      )}

      {editing ? (
        <Drawer
          wide
          title={
            editing.isNew
              ? `新增${CATEGORY_TABS.find((t) => t.id === editing.draft.category)?.singular ?? '视觉'}预设`
              : `编辑视觉预设 · ${editing.draft.name}`
          }
          description="用户端仅展示预设标题、样图与色卡；下方提示词片段仅在提交生图/生视频请求时由服务端自动拼接。"
          headerAside={
            <Badge tone={editing.draft.enabled ? 'success' : 'neutral'}>
              {editing.draft.enabled ? '上线状态' : '停用状态'}
            </Badge>
          }
          onClose={() => {
            if (!saving) setEditing(null)
          }}
          footer={
            <>
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => setEditing(null)}>
                取消
              </Button>
              <div style={{ flex: 1 }} />
              <Button variant="primary" size="sm" disabled={saving} onClick={() => void handleSaveDrawer()}>
                {saving ? '保存中...' : '保存并同步至用户端'}
              </Button>
            </>
          }
        >
          {mutationError ? <InlineFeedback tone="danger" message={mutationError} /> : null}
          <form className="a-form" onSubmit={(e) => void handleSaveDrawer(e)}>
            <FormSection index={1} title="基础标识与排序" description="预设名称与角标直接呈现在用户端预设选择弹窗的样图卡片上。">
              <div className="a-form__pair">
                <LedgerField label="预设名称" required hint="展示在用户端选择卡片上的主标题。">
                  <input
                    className="a-input"
                    maxLength={40}
                    value={editing.draft.name}
                    onChange={(e) =>
                      setEditing({ ...editing, draft: { ...editing.draft, name: e.target.value } })
                    }
                    placeholder="例如：三分法黄金构图 / 电影级写实"
                  />
                </LedgerField>
                <LedgerField label="唯一标识 ID" required hint="创建后不可修改，仅限字母、数字与连字符。">
                  <input
                    className="a-input"
                    disabled={!editing.isNew}
                    value={editing.draft.id}
                    onChange={(e) =>
                      setEditing({ ...editing, draft: { ...editing.draft, id: e.target.value } })
                    }
                    placeholder="例如：comp-golden-grid"
                    style={{ fontFamily: 'var(--font-admin-mono)' }}
                  />
                </LedgerField>
              </div>

              <div className="a-form__pair">
                <LedgerField label="样图左上角角标" hint="选填，例如镜头型号、画幅特征或流派简称。">
                  <input
                    className="a-input"
                    maxLength={24}
                    value={editing.draft.badge ?? ''}
                    onChange={(e) =>
                      setEditing({ ...editing, draft: { ...editing.draft, badge: e.target.value } })
                    }
                    placeholder="例如：ARRI 65 / 黄金分割"
                  />
                </LedgerField>
                <LedgerField label="排序权重" hint="仅支持整数；数值越小展示越靠前。">
                  <AdminNumberInput
                    mode="integer"
                    value={editing.draft.sort_order}
                    onValueChange={(val) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, sort_order: Number(val || 10) },
                      })
                    }
                  />
                </LedgerField>
              </div>

              <LedgerField label="视觉特征简述" hint="用一句话帮助创作者判断该预设适合的画面题材。">
                <input
                  className="a-input"
                  maxLength={80}
                  value={editing.draft.description ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, description: e.target.value },
                    })
                  }
                  placeholder="例如：经典九宫格视觉交点布局，兼具叙事呼吸感与主体张力"
                />
              </LedgerField>

              <SwitchField
                label="立即在用户端启用该预设"
                checked={editing.draft.enabled}
                onChange={(enabled) =>
                  setEditing({ ...editing, draft: { ...editing.draft, enabled } })
                }
              />
            </FormSection>

            <FormSection index={2} title="提交时自动拼接的提示词片段" description="用户选中该预设时只显示胶囊标签，不会把这段文字塞进用户的提示词输入框。">
              <LedgerField label="提示词增强指令" required>
                <textarea
                  rows={4}
                  maxLength={500}
                  className="a-textarea"
                  value={editing.draft.prompt_fragment}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, prompt_fragment: e.target.value },
                    })
                  }
                  placeholder="例如：电影级黄金三分法构图，主体置于视觉交叉焦点，前景与远景层次分明，自然浅景深引导视线"
                />
              </LedgerField>
            </FormSection>

            {editing.draft.category === 'palette' ? (
              <FormSection index={3} title="五色卡和谐色阶" description="配色库专属：点击色块可直接拾色，实时呈现在样图底部色带。">
                <div className="grid grid-cols-5 gap-2.5">
                  {(editing.draft.swatches ?? DEFAULT_SWATCHES).map((hex, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col items-center gap-1.5 rounded-lg border border-[var(--a-line)] bg-[var(--a-surface-2)] p-2"
                    >
                      <input
                        type="color"
                        aria-label={`色卡第 ${idx + 1} 色`}
                        value={/^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#000000'}
                        onChange={(e) => {
                          const nextSwatches = [...(editing.draft.swatches ?? DEFAULT_SWATCHES)]
                          nextSwatches[idx] = e.target.value
                          setEditing({
                            ...editing,
                            draft: { ...editing.draft, swatches: nextSwatches },
                          })
                        }}
                        className="h-9 w-full cursor-pointer rounded border-0 bg-transparent"
                      />
                      <input
                        type="text"
                        value={hex}
                        onChange={(e) => {
                          const nextSwatches = [...(editing.draft.swatches ?? DEFAULT_SWATCHES)]
                          nextSwatches[idx] = e.target.value
                          setEditing({
                            ...editing,
                            draft: { ...editing.draft, swatches: nextSwatches },
                          })
                        }}
                        className="a-mono w-full border-0 bg-transparent text-center text-xs text-[var(--a-ink)] outline-none"
                      />
                    </div>
                  ))}
                </div>
              </FormSection>
            ) : null}

            <FormSection
              index={editing.draft.category === 'palette' ? 4 : 3}
              title="示例样图预览与上传"
              description="支持直接粘贴图片地址或从本地上传图片（自动压缩裁切为高清 WebP 封面）。"
            >
              <LedgerField label="样图地址 / 本地上传">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <input
                    className="a-input"
                    value={editing.draft.sample_image_url}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, sample_image_url: e.target.value },
                      })
                    }
                    placeholder="/api/public/v1/director-presets/samples/... 或 https://..."
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      e.currentTarget.value = ''
                      if (!file) return
                      try {
                        const dataUrl = await compressImageFileToDataUrl(file)
                        setEditing((curr) =>
                          curr
                            ? { ...curr, draft: { ...curr.draft, sample_image_url: dataUrl } }
                            : null,
                        )
                      } catch (err) {
                        setMutationError(err instanceof Error ? err.message : '处理样图失败')
                      }
                    }}
                  />
                  <Button
                    variant="secondary"
                    size="md"
                    icon={<ImagePlus className="size-4" />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    上传本地样图
                  </Button>
                </div>
              </LedgerField>

              {editing.draft.sample_image_url ? (
                <div className="relative h-44 w-full max-w-[340px] overflow-hidden rounded-xl border border-[var(--a-line-2)] bg-[#0f141e]">
                  <img
                    src={editing.draft.sample_image_url}
                    alt="示例样图实时预览"
                    className="h-full w-full object-cover"
                  />
                  {editing.draft.category === 'palette' && editing.draft.swatches?.length ? (
                    <div className="absolute right-3 bottom-3 left-3 flex h-4 overflow-hidden rounded-md ring-1 ring-white/30">
                      {editing.draft.swatches.map((hex, i) => (
                        <span key={`${hex}-${i}`} style={{ backgroundColor: hex }} className="flex-1" />
                      ))}
                    </div>
                  ) : (
                    <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 text-[11px] text-white backdrop-blur-sm">
                      <Palette className="size-3" />
                      样图卡片实时预览
                    </span>
                  )}
                </div>
              ) : null}
            </FormSection>
          </form>
        </Drawer>
      ) : null}

      {deleteTarget ? (
        <Modal
          title="确认删除视觉预设"
          detail={`${deleteTarget.name} (${deleteTarget.id})`}
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <Button variant="ghost" disabled={saving} onClick={() => setDeleteTarget(null)}>
                取消
              </Button>
              <Button variant="danger" disabled={saving} onClick={() => void handleConfirmDelete()}>
                {saving ? '删除中...' : '确认删除'}
              </Button>
            </>
          }
        >
          <p className="m-0 text-sm leading-6 text-[var(--a-ink-2)]">
            删除后用户端画布与创作台的{CATEGORY_TABS.find((t) => t.id === deleteTarget.category)?.label}弹窗将不再显示该预设；已生成的历史图片与视频不受影响。
          </p>
        </Modal>
      ) : null}
    </section>
  )
}
