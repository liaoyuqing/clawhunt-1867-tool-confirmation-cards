import pending from "../../mock/confirm-pending.json";
import reviewPending from "../../mock/review-pending.json";
import reviewApproved from "../../mock/review-approved.json";
import reviewRejected from "../../mock/review-rejected.json";
import type { ReviewItem, ToolConfirmationEvent } from "../../src/types";

/** 固定基准时刻：2026-11-28T09:52:00Z */
export const BASE_TS = Date.parse("2026-11-28T09:52:00.000Z");

export function makeEvent(overrides: Partial<ToolConfirmationEvent> = {}): ToolConfirmationEvent {
  return { ...(pending as unknown as ToolConfirmationEvent), ...overrides };
}

/**
 * 已创建 minutesAgo 分钟的待确认卡片（有效期 10 分钟）。
 * 基准取当前时钟，配合 vi.setSystemTime 使用。
 */
export function makeEventAged(minutesAgo: number, overrides: Partial<ToolConfirmationEvent> = {}): ToolConfirmationEvent {
  const created = Date.now() - minutesAgo * 60_000;
  return makeEvent({
    created_at: new Date(created).toISOString(),
    expires_at: new Date(created + 10 * 60_000).toISOString(),
    ...overrides,
  });
}

export const REVIEW_PENDING = reviewPending as unknown as ReviewItem;
export const REVIEW_APPROVED = reviewApproved as unknown as ReviewItem;
export const REVIEW_REJECTED = reviewRejected as unknown as ReviewItem;

/** 状态名即截图文件名后缀：state-{pending|reviewing|approved|rejected|expired}.png */
export function reviewStateOf(state: string): string {
  const allowed = ["pending", "reviewing", "approved", "rejected", "expired"];
  if (!allowed.includes(state)) throw new Error(`unknown card state ${state}`);
  return state;
}
