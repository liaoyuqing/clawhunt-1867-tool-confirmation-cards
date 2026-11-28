import type { ConfirmApi, ParamValues, ReviewItem, ReviewStatus } from "../types";

export type MockMethod = "confirm" | "reject" | "getReview";

export interface MockCall {
  method: MockMethod;
  eventId: string;
  at: number;
}

export interface MockApiOptions {
  /** 复核条目在「已确认待复核」状态下保持 pending 的轮询次数，超过后转 approved（用于演示推进） */
  approveAfterPolls?: number;
  /** 第一秒就返回最终态的脚本，供 5 状态演示用 */
  fixedStatus?: ReviewStatus;
  rejectReason?: string;
  /** 接口延迟（毫秒） */
  latencyMs?: number;
  /** 注入时钟，测试里用固定时间 */
  now?: () => number;
}

export interface MockApiHandle {
  api: ConfirmApi;
  calls: MockCall[];
  countOf(method: MockMethod): number;
  reviews: Map<string, ReviewItem>;
}

let reviewSeq = 0;

function makeReview(status: ReviewStatus, rejectReason?: string): ReviewItem {
  reviewSeq += 1;
  const seq = String(reviewSeq).padStart(4, "0");
  return {
    review_id: `RV-2026-${seq}`,
    status,
    reviewer_role: "运营复核员",
    draft_id: `DR-2026-${seq}`,
    draft_route: `/workbench/reviews/RV-2026-${seq}`,
    reject_reason: status === "rejected" ? rejectReason ?? "影响对象与参数不匹配，请核对后重新发起" : null,
    updated_at: new Date(0).toISOString(),
  };
}

/**
 * 本单的接口桩：不连后端、不发任何外部请求。
 * confirm 语义按服务端幂等设计——同一 event_id 已确认时不再创建新复核条目。
 */
export function createMockApi(options: MockApiOptions = {}): MockApiHandle {
  const calls: MockCall[] = [];
  const reviews = new Map<string, ReviewItem>();
  const confirmed = new Map<string, string>();
  const pollCount = new Map<string, number>();
  const latency = options.latencyMs ?? 30;
  const now = options.now ?? (() => Date.now());

  const settle = <T,>(value: T): Promise<T> =>
    new Promise((resolve) => {
      setTimeout(() => resolve(value), latency);
    });

  const api: ConfirmApi = {
    async confirm(eventId: string, _params: ParamValues) {
      calls.push({ method: "confirm", eventId, at: now() });
      const existing = confirmed.get(eventId);
      if (existing) {
        const review = reviews.get(existing);
        if (review) return { review };
      }
      const review = makeReview(options.fixedStatus ?? "pending", options.rejectReason);
      reviews.set(review.review_id, review);
      confirmed.set(eventId, review.review_id);
      return settle({ review });
    },
    async reject(eventId: string) {
      calls.push({ method: "reject", eventId, at: now() });
      return settle({ ok: true } as const);
    },
    async getReview(reviewId: string) {
      calls.push({ method: "getReview", eventId: reviewId, at: now() });
      const review = reviews.get(reviewId);
      if (!review) throw new Error(`unknown review ${reviewId}`);
      const nextCount = (pollCount.get(reviewId) ?? 0) + 1;
      pollCount.set(reviewId, nextCount);
      let status = review.status;
      if (options.fixedStatus) status = options.fixedStatus;
      else if (options.approveAfterPolls && nextCount > options.approveAfterPolls) status = "approved";
      const next: ReviewItem = { ...review, status, updated_at: new Date(now()).toISOString() };
      reviews.set(reviewId, next);
      return settle(next);
    },
  };

  return {
    api,
    calls,
    countOf: (method) => calls.filter((c) => c.method === method).length,
    reviews,
  };
}
