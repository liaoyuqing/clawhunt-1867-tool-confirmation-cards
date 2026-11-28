import { useMemo, useState } from "react";
import { DatePicker, Input, Select } from "tdesign-react";
import type { ParamField, ParamValue, ParamValues } from "../../types";

export interface ParamFormProps {
  schema: ParamField[];
  value: ParamValues;
  onChange: (next: ParamValues) => void;
  /** 只读态用于已确认/已过期卡片 */
  readOnly?: boolean;
  /** 整数越界、日期非法等错误，按字段 key 归集 */
  errors?: Record<string, string>;
  onError?: (key: string, message: string | null) => void;
}

const INTEGER_PATTERN = /^-?\d+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function toDateText(value: unknown): string {
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return "";
}

/** 整数字段拒收小数、指数与空串以外的非数字输入 */
export function isIntegerText(text: string): boolean {
  return INTEGER_PATTERN.test(text.trim());
}

/** 日期字段必须是 YYYY-MM-DD 且能对应真实日历日 */
export function isDateText(text: string): boolean {
  if (!DATE_PATTERN.test(text.trim())) return false;
  const [y, m, d] = text.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function asText(value: ParamValue): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

export function ParamForm({ schema, value, onChange, readOnly = false, errors = {}, onError }: ParamFormProps) {
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const reportError = (key: string, message: string | null) => {
    setLocalErrors((prev) => {
      const next = { ...prev };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
    onError?.(key, message);
  };
  const allErrors: Record<string, string> = { ...localErrors, ...errors };
  const integerDrafts = useMemo(() => {
    const map: Record<string, string> = {};
    for (const field of schema) {
      if (field.type === "integer") map[field.key] = asText(value[field.key] ?? "");
    }
    return map;
  }, [schema, value]);
  const [drafts, setDrafts] = useState<Record<string, string>>(integerDrafts);

  const commit = (key: string, next: ParamValue) => {
    onChange({ ...value, [key]: next });
  };

  const handleInteger = (field: ParamField, raw: string) => {
    const text = raw ?? "";
    if (text.trim() === "") {
      setDrafts((prev) => ({ ...prev, [field.key]: "" }));
      commit(field.key, null);
      reportError(field.key, field.required ? `${field.label}不能为空` : null);
      return;
    }
    if (!isIntegerText(text)) {
      // 小数、字母、空格等一律拒收：草稿值不前进，原值保持不变
      reportError(field.key, `${field.label}只能填整数，不能填小数`);
      return;
    }
    setDrafts((prev) => ({ ...prev, [field.key]: text }));
    reportError(field.key, null);
    const num = Number(text);
    if (field.min !== undefined && num < field.min) {
      reportError(field.key, `${field.label}不能小于 ${field.min}`);
    } else if (field.max !== undefined && num > field.max) {
      reportError(field.key, `${field.label}不能大于 ${field.max}`);
    }
    commit(field.key, num);
  };

  if (schema.length === 0) {
    return <p className="param-form__empty">该操作没有可修改的参数</p>;
  }

  return (
    <form className="param-form" data-testid="param-form" onSubmit={(e) => e.preventDefault()}>
      {schema.map((field) => {
        const fieldError = allErrors[field.key];
        const labelId = `param-label-${field.key}`;
        return (
          <div
            className="param-form__row"
            key={field.key}
            data-testid={`param-field-${field.key}`}
            data-param-type={field.type}
            data-param-key={field.key}
          >
            <label className="param-form__label" id={labelId}>
              {field.label}
              {field.required ? <span className="param-form__required">*</span> : null}
            </label>

            {field.type === "enum" ? (
              <div className="param-form__control">
                <Select
                  data-testid={`param-enum-${field.key}`}
                  aria-labelledby={labelId}
                  options={(field.options ?? []).map((option) => ({ label: option.label, value: option.value }))}
                  value={(value[field.key] as string) ?? undefined}
                  disabled={readOnly}
                  onChange={(next) => commit(field.key, (next as string) ?? null)}
                />
              </div>
            ) : null}

            {field.type === "integer" ? (
              <div className="param-form__control">
                <Input
                  data-testid={`param-integer-${field.key}`}
                  value={drafts[field.key] ?? ""}
                  disabled={readOnly}
                  status={fieldError ? "error" : undefined}
                  onChange={(next) => handleInteger(field, String(next ?? ""))}
                />
              </div>
            ) : null}

            {field.type === "date" ? (
              <div className="param-form__control" data-testid={`param-date-${field.key}`}>
                <DatePicker
                  aria-labelledby={labelId}
                  value={(value[field.key] as string) ?? undefined}
                  disabled={readOnly}
                  onChange={(next) => {
                    const text = toDateText(next);
                    if (text && !isDateText(text)) {
                      reportError(field.key, `${field.label}请填有效日期`);
                      return;
                    }
                    reportError(field.key, null);
                    commit(field.key, text || null);
                  }}
                />
              </div>
            ) : null}

            {field.type === "string" ? (
              <div className="param-form__control">
                <Input
                  data-testid={`param-string-${field.key}`}
                  value={asText(value[field.key])}
                  disabled={readOnly}
                  status={fieldError ? "error" : undefined}
                  onChange={(next) => commit(field.key, String(next ?? ""))}
                />
              </div>
            ) : null}

            {field.type !== "string" && field.type !== "enum" && field.type !== "integer" && field.type !== "date" ? (
              // 未知类型（服务端将来扩展）降级为只读展示，不崩溃
              <div className="param-form__control">
                <span data-testid={`param-unknown-${field.key}`} className="param-form__unknown">
                  {asText(value[field.key]) || "—"}
                </span>
              </div>
            ) : null}

            {fieldError ? (
              <p className="param-form__error" data-testid={`param-error-${field.key}`} role="alert">
                {fieldError}
              </p>
            ) : null}
            {!fieldError && field.hint ? <p className="param-form__hint">{field.hint}</p> : null}
          </div>
        );
      })}
    </form>
  );
}
