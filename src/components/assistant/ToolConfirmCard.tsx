import { useCallback, useMemo, useRef, useState } from "react";
import { Button, Tag } from "tdesign-react";
import { ParamForm } from "./ParamForm";
import { ReviewProgressCard } from "./ReviewProgressCard";
import { useConfirmationTimer } from "../../hooks/useConfirmationTimer";
import { useReviewPolling } from "../../hooks/useReviewPolling";
import {
  CONFIRM_TTL_MS,
  NO_EXTERNAL_SEND_COPY,
  EXPIRED_COPY,
  POLL_INTERVAL_MS,
  POLL_MAX_ATTEMPTS,
} from "../../types";
import { ConfirmRejectedError } from "../../types";
import type {
  CardState,
  ConfirmApi,
  ParamField,
  ParamValue,
  ParamValues,
  ReviewItem,
  ToolConfirmationEvent,
} from "../../types";

export interface ToolConfirmCardProps {
  event: ToolConfirmationEvent;
  api: ConfirmApi;
  /** 首屏就带复核条目时（刷新恢复 / 演示最终态）直接进进度卡 */
  initialReview?: ReviewItem | null;
  now?: () => number;
  pollIntervalMs?: number;
  pollMaxAttempts?: number;
  onReject?: (event: ToolConfirmationEvent) => void;
  onOpenDraft?: (review: ReviewItem) => void;
}

function formatParam(field: ParamField, raw: ParamValue): string {
  if (raw === null || raw === undefined || raw === "") return "—";
  if (field.type === "enum") {
    const hit = field.options?.find((option) => option.value === raw);
    return hit ? hit.label : String(raw);
  }
  if (field.type === "integer") return String(raw);
  return String(raw);
}

/** 已确认的卡片即便刷新回来也不允许再次确认 */
export function isTerminal(state: CardState): boolean {
  return state !== "pending";
}

export function ToolConfirmCard({
  event,
  api,
  initialReview = null,
  now = Date.now,
  pollIntervalMs = POLL_INTERVAL_MS,
  pollMaxAttempts = POLL_MAX_ATTEMPTS,
  onReject,
  onOpenDraft,
}: ToolConfirmCardProps) {
  const [params, setParams] = useState<ParamValues>(() => ({ ...event.params }));
  const [formOpen, setFormOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [review, setReview] = useState<ReviewItem | null>(initialReview);
  const [submitting, setSubmitting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [serverExpired, setServerExpired] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // 同步守卫：连点两次时第二次在第一次的 await 之前就被挡掉
  const confirmInFlight = useRef(false);
  const rejectInFlight = useRef(false);

  const expiresAt = useMemo(() => {
    const fromEvent = Date.parse(event.expires_at);
    if (Number.isFinite(fromEvent)) return fromEvent;
    return Date.parse(event.created_at) + CONFIRM_TTL_MS;
  }, [event.expires_at, event.created_at]);

  const waiting = review === null && !cancelled;
  const timer = useConfirmationTimer(expiresAt, now, 1000, waiting);
  // 过期判定：客户端倒计时只用于提示，服务端拒绝时以服务端为准（serverExpired）
  const expired = waiting && (timer.expired || serverExpired);

  const polling = useReviewPolling({
    reviewId: review?.review_id ?? null,
    fetchReview: api.getReview,
    enabled: !!review && review.status === "pending",
    intervalMs: pollIntervalMs,
    maxAttempts: pollMaxAttempts,
  });

  // 服务端轮询回来的状态优先，本地初值只用于首屏
  const liveReview = polling.review ?? review;
  const state: CardState = cancelled
    ? "cancelled"
    : liveReview
      ? liveReview.status === "pending"
        ? "reviewing"
        : liveReview.status
      : expired
        ? "expired"
        : "pending";

  const canConfirm = state === "pending" && !submitting && !rejecting;

  const handleConfirm = useCallback(async () => {
    if (confirmInFlight.current) return;
    if (state !== "pending") return;
    if (timer.expired) return;
    confirmInFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await api.confirm(event.event_id, params, event.expires_at);
      setReview(result.review);
    } catch (err) {
      if (err instanceof ConfirmRejectedError && err.code === "expired") {
        // 服务端判定已过期：以服务端为准，直接把卡片置为过期态
        setServerExpired(true);
        setSubmitError(null);
      } else if (err instanceof ConfirmRejectedError && err.code === "already_confirmed") {
        setSubmitError("该操作已被确认过，不会重复执行");
      } else {
        setSubmitError(err instanceof Error ? err.message : "确认失败，请重试");
      }
    } finally {
      confirmInFlight.current = false;
      setSubmitting(false);
    }
  }, [api, event.event_id, params, state, timer.expired]);

  const handleReject = useCallback(async () => {
    if (rejectInFlight.current) return;
    if (state !== "pending") return;
    rejectInFlight.current = true;
    setRejecting(true);
    try {
      await api.reject(event.event_id);
      setCancelled(true);
      onReject?.(event);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "取消失败，请重试");
    } finally {
      rejectInFlight.current = false;
      setRejecting(false);
    }
  }, [api, event.event_id, onReject, state]);

  const invalidFields = Object.keys(errors).filter((key) => errors[key]);

  if (liveReview && liveReview.status !== "pending") {
    return (
      <ReviewProgressCard
        review={liveReview}
        attempts={polling.attempts}
        maxAttempts={pollMaxAttempts}
        exhausted={polling.exhausted}
        polling={false}
        intervalSeconds={Math.round(pollIntervalMs / 1000)}
        onOpenDraft={onOpenDraft}
      />
    );
  }

  if (liveReview && liveReview.status === "pending") {
    return (
      <ReviewProgressCard
        review={liveReview}
        attempts={polling.attempts}
        maxAttempts={pollMaxAttempts}
        exhausted={polling.exhausted}
        polling={polling.polling}
        intervalSeconds={Math.round(pollIntervalMs / 1000)}
        pollingError={polling.error}
        onOpenDraft={onOpenDraft}
      />
    );
  }

  return (
    <section className="confirm-card" data-testid="tool-confirm-card" data-state={state} data-event-id={event.event_id}>
      <header className="confirm-card__head">
        <div>
          <p className="confirm-card__eyebrow">需要你确认的内部写操作</p>
          <h3 className="confirm-card__title" data-testid="tool-label">
            {event.tool_label}
          </h3>
        </div>
        <Tag theme={state === "expired" ? "default" : "warning"} variant="light" data-testid="card-state">
          {state === "expired" ? "已过期" : state === "pending" ? "待确认" : "处理中"}
        </Tag>
      </header>

      <div className="confirm-card__target" data-testid="target-row">
        <span className="confirm-card__target-label">影响对象：</span>
        <a data-testid="target-link" href={event.target.route} className="confirm-card__target-link">
          {event.target.label}
        </a>
      </div>

      <div className="confirm-card__params">
        <p className="confirm-card__subhead">参数摘要</p>
        <dl data-testid="param-summary">
          {event.params_schema.map((field) => (
            <div key={field.key} data-testid={`summary-${field.key}`}>
              <dt>{field.label}</dt>
              <dd data-testid={`summary-value-${field.key}`}>{formatParam(field, params[field.key] ?? null)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <p className="confirm-card__notice" data-testid="no-send-notice">
        {NO_EXTERNAL_SEND_COPY}
      </p>

      {expired ? (
        <p className="confirm-card__expired" data-testid="expired-note" role="status">
          {EXPIRED_COPY}
        </p>
      ) : null}

      {cancelled ? (
        <p className="confirm-card__cancelled" data-testid="cancelled-note" role="status">
          已取消，未创建草稿。如需继续，请让助手重新发起该操作。
        </p>
      ) : null}

      <div className="confirm-card__disclosure">
        <Button
          theme="default"
          variant="text"
          data-testid="toggle-params"
          disabled={state === "expired" || state === "cancelled"}
          onClick={() => setFormOpen((open) => !open)}
        >
          {formOpen ? "收起参数" : "修改参数"}
        </Button>
      </div>

      {formOpen && state !== "expired" ? (
        <div className="confirm-card__form" data-testid="params-panel">
          <ParamForm schema={event.params_schema} value={params} onChange={setParams} errors={errors} onError={(key, message) => setErrors((prev) => {
            const next = { ...prev };
            if (message) next[key] = message;
            else delete next[key];
            return next;
          })} />
        </div>
      ) : null}

      {submitError ? (
        <p className="confirm-card__error" data-testid="submit-error" role="alert">
          {submitError}
        </p>
      ) : null}

      <footer className="confirm-card__actions">
        <Button
          theme="primary"
          data-testid="confirm-button"
          loading={submitting}
          disabled={!canConfirm || expired || invalidFields.length > 0}
          onClick={handleConfirm}
        >
          {submitting ? "提交中" : "确认执行"}
        </Button>
        <Button
          theme="default"
          variant="outline"
          data-testid="reject-button"
          loading={rejecting}
          disabled={state !== "pending" || submitting || rejecting}
          onClick={handleReject}
        >
          取消
        </Button>
        {state === "pending" && !expired ? (
          <span className="confirm-card__ttl" data-testid="ttl">
            剩余 {timer.remainingLabel} 自动失效
          </span>
        ) : null}
      </footer>
    </section>
  );
}
