import { Button, Tag } from "tdesign-react";
import { REVIEW_STATUS_LABELS } from "../../types";
import type { ReviewItem } from "../../types";

export interface ReviewProgressCardProps {
  review: ReviewItem;
  attempts: number;
  maxAttempts: number;
  exhausted: boolean;
  polling: boolean;
  /** 最近一次轮询失败的原因；不为空时给出可读提示并说明会自动重试 */
  pollingError?: string | null;
  intervalSeconds?: number;
  onOpenDraft?: (review: ReviewItem) => void;
}

const STATUS_THEME: Record<ReviewItem["status"], "warning" | "success" | "danger"> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
};

export function ReviewProgressCard({
  review,
  attempts,
  maxAttempts,
  exhausted,
  polling,
  pollingError = null,
  intervalSeconds = 5,
  onOpenDraft,
}: ReviewProgressCardProps) {
  const state = review.status === "pending" ? "reviewing" : review.status;
  const theme = STATUS_THEME[review.status];

  return (
    <section className="review-card" data-testid="review-progress-card" data-state={state} data-review-id={review.review_id}>
      <header className="review-card__head">
        <div>
          <p className="review-card__eyebrow">复核进度</p>
          <h3 className="review-card__title" data-testid="review-id">
            复核条目 {review.review_id}
          </h3>
        </div>
        <Tag theme={theme} variant="light" data-testid="review-status">
          {REVIEW_STATUS_LABELS[review.status]}
        </Tag>
      </header>

      <dl className="review-card__meta">
        <div>
          <dt>复核人角色</dt>
          <dd data-testid="reviewer-role">{review.reviewer_role}</dd>
        </div>
        <div>
          <dt>草稿编号</dt>
          <dd data-testid="draft-id">{review.draft_id}</dd>
        </div>
        <div>
          <dt>最近更新</dt>
          <dd data-testid="review-updated">{review.updated_at.replace("T", " ").slice(0, 19)}</dd>
        </div>
      </dl>

      {review.status === "rejected" && review.reject_reason ? (
        <p className="review-card__reject" data-testid="reject-reason">
          驳回原因：{review.reject_reason}
        </p>
      ) : null}

      {review.status === "approved" ? (
        <p className="review-card__ok" data-testid="approved-note">
          复核已通过，草稿已进入可编辑状态，仍不会对外发送。
        </p>
      ) : null}

      {review.status === "pending" && pollingError ? (
        <p className="review-card__poll-error" data-testid="polling-error" role="status">
          复核状态暂时取不到（{pollingError}），会在下一轮自动重试；也可以直接打开复核页查看。
        </p>
      ) : null}

      {review.status === "pending" ? (
        <p className="review-card__polling" data-testid="polling-note">
          {exhausted
            ? `已轮询 ${maxAttempts} 次仍未完成复核，请稍后在复核页查看。`
            : `每 ${intervalSeconds} 秒自动刷新复核状态（第 ${attempts}/${maxAttempts} 次）`}
        </p>
      ) : null}

      <footer className="review-card__actions">
        <Button
          theme="primary"
          variant="outline"
          data-testid="open-draft"
          onClick={() => onOpenDraft?.(review)}
          tag="a"
          href={review.draft_route}
        >
          查看草稿
        </Button>
        {polling ? <span className="review-card__live" data-testid="polling-live">状态同步中</span> : null}
      </footer>
    </section>
  );
}
