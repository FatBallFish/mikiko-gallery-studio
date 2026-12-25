import React, { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { AdminTabs } from "../components";
import { AdminCheckboxChip, AdminInfoPopover, AdminSwitch, upgradeNativeSelectElement } from "../ui/adminPrimitives";
import { cn } from "../../../shared/classnames";
import {
  adminModelMediaHref,
  adminModelMediaTabFromHash,
  adminModelMediaTabs,
  type AdminModelMediaRoute,
  type AdminModelMediaTab,
} from "./adminModelMedia";

export function useAdminModelMediaTab() {
  const [media, setMedia] = useState<AdminModelMediaTab>(() =>
    adminModelMediaTabFromHash(window.location.hash),
  );
  useEffect(() => {
    const update = () =>
      setMedia(adminModelMediaTabFromHash(window.location.hash));
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return media;
}

export type AdminMediaAccountCounts = Partial<
  Record<AdminModelMediaTab, number>
>;

export function AdminMediaTabs({
  route,
  value,
  counts,
}: {
  route: AdminModelMediaRoute;
  value: AdminModelMediaTab;
  counts?: AdminMediaAccountCounts;
}) {
  const items = adminModelMediaTabs.map((item) => ({
    ...item,
    badge:
      route === "access-accounts" && counts?.[item.id] !== undefined
        ? String(counts[item.id])
        : undefined,
  }));
  return (
    <AdminTabs
      ariaLabel="模型配置媒体类型"
      items={items}
      value={value}
      onChange={(next) => {
        if (next === value) return;
        window.location.hash = adminModelMediaHref(route, next).slice(1);
      }}
    />
  );
}

/* ------------------------------------------------------------------ *
 * Shared configuration form primitives.
 * These live next to the media tabs so every config page composes the
 * same single-column ledger, multi-select and sticky save bar.
 * ------------------------------------------------------------------ */

export type LedgerOption = string | { value: string; label: string };

function optionValue(option: LedgerOption) {
  return typeof option === "string" ? option : option.value;
}

function optionLabel(option: LedgerOption) {
  return typeof option === "string" ? option : option.label;
}

export function LedgerField({
  label,
  hint,
  error,
  required,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const controlId = React.isValidElement<{ id?: string }>(children) && children.props.id ? children.props.id : id;
  const upgraded = upgradeNativeSelectElement(children, {
    id: controlId,
    ariaLabel: label,
    ariaDescribedBy: describedBy,
    ariaInvalid: Boolean(error),
  });
  const control = upgraded.isSelect
    ? upgraded.control
    : React.isValidElement<{ id?: string; 'aria-label'?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type)
      ? React.cloneElement(children, { id: controlId, 'aria-label': children.props['aria-label'] ?? label, 'aria-describedby': describedBy, 'aria-invalid': Boolean(error) })
      : children;
  const isDirectFormInput = upgraded.isSelect || (React.isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type));
  return (
    <div className="a-field">
      <span className="a-label">
        {isDirectFormInput ? (
          <label htmlFor={controlId} id={`${id}-label`} className="cursor-pointer text-[12.5px] font-semibold text-[var(--a-ink-2)]">
            {label}
            {required ? <span className="a-required"> *</span> : null}
          </label>
        ) : (
          <span id={`${id}-label`} className="text-[12.5px] font-semibold text-[var(--a-ink-2)]">
            {label}
            {required ? <span className="a-required"> *</span> : null}
          </span>
        )}
        {hint ? <AdminInfoPopover text={hint} /> : null}
      </span>
      {control}
      {hint ? <small id={`${id}-hint`} className="a-hint">{hint}</small> : null}
      {error ? <em id={`${id}-error`} className="a-field__error">{error}</em> : null}
    </div>
  );
}

export function FormSection({
  index,
  title,
  description,
  children,
  aside,
  group,
}: {
  index?: number;
  title: string;
  description?: string;
  children: ReactNode;
  aside?: ReactNode;
  group?: string;
}) {
  return (
    <section className="a-form__section" data-security-editor-group={group}>
      <div className="a-form__head">
        <h3>
          {index ? <span className="a-form__num">{index}</span> : null}
          {title}
        </h3>
        {description ? <p>{description}</p> : null}
        {aside}
      </div>
      {children}
    </section>
  );
}

export function MultiSelect({
  values,
  options,
  onChange,
  placeholder = "选择或添加值",
  customPlaceholder = "自定义值",
  disabled = false,
  allowCustom = true,
  ariaLabel,
  normalize = (value: string) => value.trim(),
}: {
  values: string[];
  options: LedgerOption[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  customPlaceholder?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  ariaLabel?: string;
  normalize?: (value: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const entries = useMemo(() => {
    const declared = options.map((option) => ({
      value: optionValue(option),
      label: optionLabel(option),
    }));
    const declaredValues = new Set(
      declared.map((option) => option.value.toLowerCase()),
    );
    const customValues = values.filter(
      (value) => !declaredValues.has(value.toLowerCase()),
    );
    return [
      ...declared,
      ...customValues.map((value) => ({ value, label: value })),
    ];
  }, [options, values]);
  const labels = useMemo(
    () =>
      new Map(
        entries.map((entry) => [entry.value.toLowerCase(), entry.label]),
      ),
    [entries],
  );

  const addValue = () => {
    const value = normalize(custom);
    if (!value) return;
    if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) {
      onChange([...values, value]);
    }
    setCustom("");
  };

  const toggle = (value: string, checked: boolean) => {
    if (checked) {
      if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) {
        onChange([...values, value]);
      }
      return;
    }
    onChange(
      values.filter((item) => item.toLowerCase() !== value.toLowerCase()),
    );
  };

  const summary = values.length
    ? values.map((value) => labels.get(value.toLowerCase()) ?? value).join("、")
    : placeholder;

  const panelContent = (
    <>
      <div className="a-multiselect__options">
        {entries.map((option, index) => {
          const checked = values.some(
            (value) => value.toLowerCase() === option.value.toLowerCase(),
          );
          return (
            <button
              key={`${option.value}-${index}`}
              type="button"
              role="checkbox"
              aria-checked={checked}
              disabled={disabled}
              onClick={() => toggle(option.value, !checked)}
              className={cn(
                "flex min-h-[32px] items-center gap-2 rounded-md border-0 px-2 py-1 text-left text-[12.5px] font-medium transition-colors",
                checked
                  ? "bg-[var(--a-accent-soft)] text-[var(--a-accent)]"
                  : "bg-transparent text-[var(--a-ink-2)] hover:bg-[var(--a-surface-2)] hover:text-[var(--a-ink)]",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-3.5 shrink-0 place-items-center rounded-[4px] border transition-colors",
                  checked
                    ? "border-[var(--a-accent)] bg-[var(--a-accent)] text-white"
                    : "border-[var(--a-line-2)] bg-[var(--a-surface)] text-transparent",
                )}
              >
                <Check className="size-2.5" strokeWidth={2.8} />
              </span>
              <span className="min-w-0 flex-1 truncate"><span>{option.label}</span></span>
            </button>
          );
        })}
      </div>
      {allowCustom ? (
        <div className="a-multiselect__custom">
          <input
            className="a-input"
            value={custom}
            disabled={disabled}
            placeholder={customPlaceholder}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addValue();
            }}
          />
          <button
            className="a-btn a-btn--sm"
            type="button"
            disabled={disabled || !custom.trim()}
            onClick={addValue}
          >
            添加
          </button>
        </div>
      ) : null}
    </>
  );

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <div className={cn("a-multiselect", open && "is-open")}>
        <PopoverPrimitive.Trigger asChild>
          <button
            className="a-multiselect__control"
            type="button"
            aria-label={ariaLabel}
            aria-expanded={open}
            disabled={disabled}
          >
            <span className={cn("a-multiselect__value", !values.length && "text-[var(--a-ink-3)]")}>
              {summary}
            </span>
            <ChevronDown aria-hidden="true" />
          </button>
        </PopoverPrimitive.Trigger>
        {typeof document === "undefined" ? (
          <div className="a-multiselect__panel" role="group">
            {panelContent}
          </div>
        ) : (
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content
              side="bottom"
              align="start"
              sideOffset={6}
              className="a-radix-popover z-[235] grid w-[var(--radix-popover-trigger-width)] min-w-[260px] gap-2 rounded-xl border border-[var(--a-line-2)] bg-[var(--a-surface)] p-2.5 text-[var(--a-ink)] shadow-[var(--a-shadow-lg)] outline-none"
            >
              {panelContent}
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        )}
      </div>
    </PopoverPrimitive.Root>
  );
}

export function MultiSelectField({
  label,
  values,
  options,
  onChange,
  hint,
  error,
  required,
  placeholder,
  customPlaceholder,
  disabled,
  allowCustom,
  ariaLabel,
  normalize,
}: {
  label: string;
  values: string[];
  options: LedgerOption[];
  onChange: (values: string[]) => void;
  hint?: string;
  error?: string | null;
  required?: boolean;
  placeholder?: string;
  customPlaceholder?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  ariaLabel?: string;
  normalize?: (value: string) => string;
}) {
  return (
    <LedgerField label={label} hint={hint} error={error} required={required}>
      <MultiSelect
        values={values}
        options={options}
        onChange={onChange}
        placeholder={placeholder}
        customPlaceholder={customPlaceholder}
        disabled={disabled}
        allowCustom={allowCustom}
        ariaLabel={ariaLabel ?? label}
        normalize={normalize}
      />
    </LedgerField>
  );
}

export function ChecklistField({
  label,
  values,
  options,
  onChange,
  hint,
  error,
  disabled = false,
}: {
  label: string;
  values: string[];
  options: LedgerOption[];
  onChange: (values: string[]) => void;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
}) {
  return (
    <LedgerField label={label} hint={hint} error={error}>
      <div className="flex flex-wrap gap-2 rounded-lg border border-[var(--a-line)] bg-[var(--a-surface)] p-2.5">
        {options.map((option) => {
          const value = optionValue(option);
          return (
            <AdminCheckboxChip
              key={value}
              checked={values.includes(value)}
              disabled={disabled}
              label={optionLabel(option)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? [...values, value]
                    : values.filter((item) => item !== value),
                )
              }
            />
          );
        })}
      </div>
    </LedgerField>
  );
}

export function SwitchField({
  label,
  checked,
  onChange,
  hint,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <div className="a-field">
      <AdminSwitch
        checked={checked}
        disabled={disabled}
        label={label}
        description={hint}
        onCheckedChange={onChange}
      />
    </div>
  );
}

export function FormSaveBar({
  dirtyCount,
  errorCount,
  busy = false,
  note,
  onReset,
  onSave,
  saveLabel = "保存",
  resetLabel = "恢复",
  saveDisabled = false,
  extraActions,
}: {
  dirtyCount: number;
  errorCount: number;
  busy?: boolean;
  note?: string;
  onReset?: () => void;
  onSave: () => void;
  saveLabel?: string;
  resetLabel?: string;
  saveDisabled?: boolean;
  extraActions?: ReactNode;
}) {
  const stateLabel = errorCount
    ? `${errorCount} 项校验未通过`
    : dirtyCount
      ? `${dirtyCount} 项未保存`
      : "未修改";
  const tone = errorCount ? "a-badge--bad" : dirtyCount ? "a-badge--warn" : "a-badge--ok";
  return (
    <div className="a-form__actions">
      <div className="cfg-savebar-status">
        <span className={cn("a-badge", tone)}>
          <i />
          {stateLabel}
        </span>
        {note ? <span className="a-hint">{note}</span> : null}
      </div>
      <div className="a-row-actions">
        {extraActions}
        {onReset ? (
          <button
            className="a-btn a-btn--sm a-btn--quiet"
            type="button"
            disabled={busy || (!dirtyCount && !errorCount)}
            onClick={onReset}
          >
            {resetLabel}
          </button>
        ) : null}
        <button
          className="a-btn a-btn--sm a-btn--primary"
          type="button"
          disabled={busy || saveDisabled || errorCount > 0}
          onClick={onSave}
        >
          {busy ? "处理中..." : saveLabel}
        </button>
      </div>
    </div>
  );
}

export function FormStatusBanner({
  dirtyCount,
  errorCount,
  busy = false,
  note,
}: {
  dirtyCount: number;
  errorCount: number;
  busy?: boolean;
  note?: string;
}) {
  const text = busy
    ? "正在提交配置，请保持页面打开。"
    : errorCount
      ? `有 ${errorCount} 项校验未通过，修正后才能保存。`
      : dirtyCount
        ? `有 ${dirtyCount} 项未保存修改。`
        : "当前表单与已保存配置一致。";
  return (
    <div className="cfg-form-status" role="status">
      <span className={cn("a-badge", errorCount ? "a-badge--bad" : dirtyCount ? "a-badge--warn" : "a-badge--ok")}>
        <i />
        {text}
      </span>
      {note ? <span className="a-hint">{note}</span> : null}
    </div>
  );
}