import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { FolderCog, Plus, Upload } from 'lucide-react'
import type { RouteModel, RouteModelGroupRecord, RouteModelMediaType } from '../../../shared/api-types'
import { adminApi } from '../../../shared/admin-api'
import { builtinModelIcons, defaultIconKey, modelIconSrc, siteIcon } from '../../../shared/modelIcons'
import { cn } from '../../../shared/classnames'
import { Badge, Button, Drawer, InlineFeedback, Modal } from '../components'
import { FormSection, LedgerField, SwitchField } from './AdminMediaTabs'
import { AdminCheckboxChip, AdminCollapsibleSection, AdminNumberInput } from '../ui/adminPrimitives'

// Shared icon picker: built-in vendor grid (incl. the site fallback), plus
// an SVG upload that stores the document inline. Empty selection + no upload
// means the user web renders the site favicon.
export function ModelIconPicker({ iconKey, iconSvg, onChange }: {
  iconKey: string
  iconSvg: string
  onChange: (next: { iconKey: string; iconSvg: string }) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploadError, setUploadError] = useState('')
  async function readFile(file: File) {
    setUploadError('')
    if (file.size > 64 * 1024) {
      setUploadError('SVG 超过 64KB 上限')
      return
    }
    const text = await file.text()
    if (!text.trim().toLowerCase().startsWith('<svg')) {
      setUploadError('文件不是 SVG 文档')
      return
    }
    onChange({ iconKey: '', iconSvg: text })
  }
  const effective = iconSvg ? 'custom' : iconKey || defaultIconKey
  return (
    <div className="rt-icon-picker">
      <div className="rt-icon-picker__grid">
        {[siteIcon, ...builtinModelIcons].map((item) => (
          <button
            key={item.key}
            type="button"
            title={item.label}
            aria-label={item.label}
            aria-pressed={effective === item.key && !iconSvg}
            className={cn('rt-icon-option', effective === item.key && !iconSvg && 'is-selected')}
            onClick={() => onChange({ iconKey: item.key === defaultIconKey ? '' : item.key, iconSvg: '' })}
          >
            <img src={modelIconSrc(item.key)} alt="" width={22} height={22} />
          </button>
        ))}
        <button
          type="button"
          title="上传自定义 SVG 图标"
          aria-label="上传自定义 SVG 图标"
          aria-pressed={Boolean(iconSvg)}
          className={cn('rt-icon-upload', iconSvg && 'is-selected')}
          onClick={() => fileRef.current?.click()}
        >
          <Upload aria-hidden="true" />
        </button>
        <input ref={fileRef} type="file" accept=".svg,image/svg+xml" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readFile(file); event.target.value = '' }} />
        {iconSvg ? (
          <button type="button" className="rt-icon-clear" onClick={() => onChange({ iconKey: '', iconSvg: '' })}>清除上传图标</button>
        ) : null}
      </div>
      {uploadError ? <p className="rt-icon-error">{uploadError}</p> : null}
    </div>
  )
}

type GroupDraft = {
  row?: RouteModelGroupRecord
  code: string
  codeTouched?: boolean
  name: string
  description: string
  sortOrder: number
  enabled: boolean
  iconKey: string
  iconSvg: string
  memberIDs: string[]
}

function slugifyGroupCode(name: string, media: RouteModelMediaType): string {
  const ascii = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (ascii.length >= 2) return `${ascii}-${media}-group`.slice(0, 48)
  return `${media}-group-${String(Date.now()).slice(-4)}`
}

function blankGroup(_media: RouteModelMediaType): GroupDraft {
  return { code: '', codeTouched: false, name: '', description: '', sortOrder: 10, enabled: true, iconKey: '', iconSvg: '', memberIDs: [] }
}

function editGroup(row: RouteModelGroupRecord): GroupDraft {
  return { row, code: row.code, codeTouched: true, name: row.name, description: row.description, sortOrder: row.sort_order, enabled: row.enabled, iconKey: row.icon_key ?? '', iconSvg: row.icon_svg ?? '', memberIDs: (row.route_model_ids ?? []).map(String) }
}

export function RouteModelGroupsPanel({
  media,
  routes,
  activeGroupFilter = 'all',
  onGroupFilterChange,
  onGroupsLoaded,
  onFeedback,
  onChanged,
}: {
  media: RouteModelMediaType
  routes: RouteModel[]
  activeGroupFilter?: string
  onGroupFilterChange?: (groupId: string) => void
  onGroupsLoaded?: (groups: RouteModelGroupRecord[]) => void
  onFeedback: (title: string, detail?: string) => void
  onChanged: () => void
}) {
  const [groups, setGroups] = useState<RouteModelGroupRecord[]>([])
  const [managerOpen, setManagerOpen] = useState(false)
  const [draft, setDraft] = useState<GroupDraft | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<RouteModelGroupRecord | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pillGroupId = useId()

  const load = async () => {
    try {
      const list = await adminApi.listRouteModelGroups(media)
      setGroups(list)
      onGroupsLoaded?.(list)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '分组载入失败')
    }
  }
  useEffect(() => { void load() }, [media])

  const groupedRouteIds = useMemo(() => {
    const ids = new Set<string>()
    groups.forEach((group) => (group.route_model_ids ?? []).forEach((id) => ids.add(String(id))))
    return ids
  }, [groups])

  const ungroupedCount = useMemo(
    () => routes.filter((route) => !groupedRouteIds.has(String(route.id))).length,
    [groupedRouteIds, routes],
  )

  async function save() {
    if (!draft) return
    setBusy(true)
    setError('')
    try {
      const payload = {
        code: draft.code.trim(),
        name: draft.name.trim(),
        description: draft.description,
        media_type: media,
        icon_key: draft.iconKey,
        icon_svg: draft.iconSvg,
        sort_order: draft.sortOrder,
        enabled: draft.enabled,
        route_model_ids: draft.memberIDs.map(Number),
      }
      if (draft.row) await adminApi.updateRouteModelGroup(draft.row.id, payload)
      else await adminApi.createRouteModelGroup(payload)
      setDraft(null)
      await load()
      onChanged()
      onFeedback(draft.row ? '分组已更新' : '分组已创建', payload.name)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!deleteTarget) return
    setBusy(true)
    setError('')
    try {
      const removedId = String(deleteTarget.id)
      await adminApi.deleteRouteModelGroup(deleteTarget.id)
      setDeleteTarget(null)
      if (activeGroupFilter === removedId) onGroupFilterChange?.('all')
      await load()
      onChanged()
      onFeedback('分组已删除', deleteTarget.name)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '删除失败')
    } finally {
      setBusy(false)
    }
  }

  const groupDirty = draft ? groupDirtyCount(draft) : 0
  const groupErrors = draft ? groupValidation(draft) : {}

  return (
    <>
      <div className="rt-group-bar" role="region" aria-label="用户端展示分组筛选">
        <div className="rt-group-pills" role="tablist" aria-label="按模型分组过滤路由">
          <button
            type="button"
            role="tab"
            aria-selected={activeGroupFilter === 'all'}
            className={cn('rt-group-pill', activeGroupFilter === 'all' && 'is-active')}
            onClick={() => onGroupFilterChange?.('all')}
          >
            {activeGroupFilter === 'all' ? (
              <motion.span
                layoutId={`rt-group-pill-${pillGroupId}`}
                className="rt-group-pill__bg"
                transition={{ type: 'spring', stiffness: 440, damping: 34 }}
              />
            ) : null}
            <span className="rt-group-pill__label">全部路由</span>
            <em className="rt-group-pill__count">{routes.length}</em>
          </button>

          {groups.map((group) => {
            const id = String(group.id)
            const active = activeGroupFilter === id
            const memberCount = (group.route_model_ids ?? []).filter((rid) =>
              routes.some((r) => String(r.id) === String(rid)),
            ).length
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                className={cn('rt-group-pill', active && 'is-active', !group.enabled && 'is-muted')}
                onClick={() => onGroupFilterChange?.(id)}
              >
                {active ? (
                  <motion.span
                    layoutId={`rt-group-pill-${pillGroupId}`}
                    className="rt-group-pill__bg"
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                  />
                ) : null}
                <img
                  src={modelIconSrc(group.icon_key, group.icon_svg)}
                  alt=""
                  width={15}
                  height={15}
                  className="rt-group-pill__icon"
                />
                <span className="rt-group-pill__label">{group.name || group.code}</span>
                <em className="rt-group-pill__count">{memberCount}</em>
              </button>
            )
          })}

          {ungroupedCount > 0 && groups.length > 0 ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeGroupFilter === 'ungrouped'}
              className={cn('rt-group-pill', activeGroupFilter === 'ungrouped' && 'is-active')}
              onClick={() => onGroupFilterChange?.('ungrouped')}
            >
              {activeGroupFilter === 'ungrouped' ? (
                <motion.span
                  layoutId={`rt-group-pill-${pillGroupId}`}
                  className="rt-group-pill__bg"
                  transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                />
              ) : null}
              <span className="rt-group-pill__label">未归组</span>
              <em className="rt-group-pill__count">{ungroupedCount}</em>
            </button>
          ) : null}
        </div>

        <div className="rt-group-bar__actions">
          <button
            type="button"
            className="a-row-btn"
            onClick={() => { setError(''); setDraft(blankGroup(media)) }}
          >
            <Plus className="size-3.5" />
            <span>新建分组</span>
          </button>
          <button
            type="button"
            className="a-row-btn"
            onClick={() => setManagerOpen(true)}
          >
            <FolderCog className="size-3.5" />
            <span>管理分组 ({groups.length})</span>
          </button>
        </div>
      </div>

      {error && !draft && !managerOpen ? <InlineFeedback tone="danger" message={error} /> : null}

      {managerOpen ? (
        <Drawer
          title="用户端模型展示分组管理"
          description="分组用于在用户端创作台和无限画布的模型选择器中按品牌/系列归类展示虚拟路由模型。"
          onClose={() => setManagerOpen(false)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setManagerOpen(false)}>关闭</Button>
              <div style={{ flex: 1 }} />
              <Button variant="primary" size="sm" onClick={() => { setError(''); setDraft(blankGroup(media)) }}>
                <Plus className="size-4" />
                新建展示分组
              </Button>
            </>
          }
        >
          {error && !draft ? <InlineFeedback tone="danger" message={error} /> : null}
          <div className="rt-group-list">
            {groups.map((group) => (
              <div key={String(group.id)} className="rt-group-row">
                <span className="rt-group-icon"><img src={modelIconSrc(group.icon_key, group.icon_svg)} alt="" width={20} height={20} /></span>
                <div className="a-cell-stack">
                  <strong>{group.name || group.code}</strong>
                  <span>{group.code}{group.description ? ` · ${group.description}` : ''}</span>
                </div>
                <span className="a-hint">{(group.route_model_ids ?? []).length} 条路由</span>
                <Badge tone={group.enabled ? 'success' : 'neutral'}>{group.enabled ? '启用' : '停用'}</Badge>
                <div className="a-row-actions">
                  <button className="a-row-btn" type="button" onClick={() => { setError(''); setDraft(editGroup(group)) }}>编辑</button>
                  <button className="a-row-btn a-row-btn--danger" type="button" disabled={busy} onClick={() => { setError(''); setDeleteTarget(group) }} aria-label={`删除分组 ${group.name}`}>删除</button>
                </div>
              </div>
            ))}
            {!groups.length ? <div className="cfg-empty-inline">暂无模型分组；用户端将平铺展示所有路由模型。</div> : null}
          </div>
        </Drawer>
      ) : null}

      {draft ? (
        <Drawer
          stacked={managerOpen}
          title={draft.row ? '编辑模型展示分组' : '新建模型展示分组'}
          description="填写分组名称、选取品牌图标并勾选归属路由即可完成配置。"
          onClose={() => { setDraft(null); setError('') }}
          footer={<>
            <span className={cn('a-badge', Object.keys(groupErrors).length ? 'a-badge--bad' : groupDirty ? 'a-badge--warn' : 'a-badge--ok')}><i />{Object.keys(groupErrors).length ? `${Object.keys(groupErrors).length} 项校验未通过` : groupDirty ? `${groupDirty} 项未保存` : '未修改'}</span>
            <div style={{ flex: 1 }} />
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setDraft(null)}>取消</Button>
            <Button variant="primary" size="sm" disabled={busy || Object.keys(groupErrors).length > 0} onClick={() => void save()}>{busy ? '保存中...' : draft.row ? '保存分组' : '创建分组'}</Button>
          </>}
        >
          {error ? <InlineFeedback tone="danger" message={error} /> : null}
          <form className="a-form" onSubmit={(event) => event.preventDefault()}>
            <FormSection index={1} title="分组名称与图标">
              <LedgerField label="分组名称" required error={groupErrors.name}>
                <input
                  className="a-input"
                  value={draft.name}
                  onChange={(event) => {
                    const name = event.target.value
                    setDraft({
                      ...draft,
                      name,
                      code: !draft.row && !draft.codeTouched ? slugifyGroupCode(name, media) : draft.code,
                    })
                  }}
                  placeholder="例如：Banana 系列 / OpenAI 图像"
                />
              </LedgerField>
              <LedgerField label="分组图标" hint="显示在用户端模型选择器分组标签旁。">
                <ModelIconPicker iconKey={draft.iconKey} iconSvg={draft.iconSvg} onChange={(next) => setDraft({ ...draft, ...next })} />
              </LedgerField>
              <SwitchField label="启用该分组" checked={draft.enabled} onChange={(enabled) => setDraft({ ...draft, enabled })} />
            </FormSection>

            <FormSection index={2} title="勾选包含的路由模型" description="可多选；一个虚拟路由模型可归属一个或多个展示分组。">
              <div className="flex max-h-[260px] flex-wrap gap-2 overflow-y-auto rounded-lg border border-[var(--a-line)] bg-[var(--a-surface)] p-2.5">
                {routes.length ? routes.map((route) => (
                  <AdminCheckboxChip
                    key={String(route.id)}
                    checked={draft.memberIDs.includes(String(route.id))}
                    label={route.name}
                    meta={route.code}
                    onCheckedChange={(checked) => setDraft({ ...draft, memberIDs: checked ? [...draft.memberIDs, String(route.id)] : draft.memberIDs.filter((id) => id !== String(route.id)) })}
                  />
                )) : <div className="a-hint">当前媒体类型暂无路由模型</div>}
              </div>
            </FormSection>

            <FormSection index={3} title="高级标识与排序（默认已自动生成）">
              <AdminCollapsibleSection
                title="展开修改分组代码、排序值与备注说明"
                summary={`代码 ${draft.code || '待生成'} · 排序 ${draft.sortOrder}`}
                defaultOpen={Boolean(groupErrors.code || groupErrors.sortOrder)}
              >
                <div className="a-form__pair">
                  <LedgerField label="分组代码" required error={groupErrors.code} hint="创建后固定作为分组标识。">
                    <input
                      className="a-input"
                      value={draft.code}
                      disabled={Boolean(draft.row)}
                      onChange={(event) => setDraft({ ...draft, code: event.target.value, codeTouched: true })}
                      placeholder="例如：banana-group"
                      style={{ fontFamily: 'var(--font-admin-mono)' }}
                    />
                  </LedgerField>
                  <LedgerField label="排序值" error={groupErrors.sortOrder} hint="数值越小展示越靠前。">
                    <AdminNumberInput mode="integer" value={draft.sortOrder} onValueChange={(next) => setDraft({ ...draft, sortOrder: Number(next || 0) })} />
                  </LedgerField>
                </div>
                <LedgerField label="分组说明（选填）">
                  <input className="a-input" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="仅用于后台备注说明" />
                </LedgerField>
              </AdminCollapsibleSection>
            </FormSection>
          </form>
        </Drawer>
      ) : null}

      {deleteTarget ? (
        <Modal
          title="删除模型分组"
          detail={`${deleteTarget.name} · ${deleteTarget.code}`}
          onClose={() => { if (!busy) setDeleteTarget(null) }}
          footer={<><Button variant="ghost" disabled={busy} onClick={() => setDeleteTarget(null)}>取消</Button><Button variant="danger" disabled={busy} onClick={() => void remove()}>{busy ? '删除中...' : '确认删除'}</Button></>}
        >
          <p className="m-0 text-sm leading-6 text-[var(--a-ink-2)]">删除分组不会删除路由模型本身；原属该分组的路由将自动回到未归组列表。</p>
        </Modal>
      ) : null}
    </>
  )
}

function groupValidation(draft: GroupDraft): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!draft.code.trim()) errors.code = '请填写分组代码。'
  if (!draft.name.trim()) errors.name = '请填写分组名称。'
  if (!Number.isFinite(draft.sortOrder)) errors.sortOrder = '排序值必须是数字。'
  return errors
}

function groupDirtyCount(draft: GroupDraft): number {
  if (!draft.row) return draft.code || draft.name || draft.description || draft.memberIDs.length || draft.iconKey || draft.iconSvg ? 1 : 0
  return JSON.stringify({
    code: draft.code, name: draft.name, description: draft.description, sortOrder: draft.sortOrder,
    enabled: draft.enabled, iconKey: draft.iconKey, iconSvg: draft.iconSvg, memberIDs: draft.memberIDs,
  }) === JSON.stringify({
    code: draft.row.code, name: draft.row.name, description: draft.row.description, sortOrder: draft.row.sort_order,
    enabled: draft.row.enabled, iconKey: draft.row.icon_key ?? '', iconSvg: draft.row.icon_svg ?? '', memberIDs: (draft.row.route_model_ids ?? []).map(String),
  }) ? 0 : 1
}
