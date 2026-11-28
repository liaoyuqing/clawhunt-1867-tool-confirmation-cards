import { ConfirmRejectedError } from "../types";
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
  /** 注入时钟，测试里用固定时间；服务端时钟与本函数一致，与浏览器时钟无关 */
  now?: () => number;
  /** 复核查询连续失败多少次后返回错误（演练错误分支） */
  failAfter?: number;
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
 *
 * 关键安全语义（与真实服务端一致）：
 * 1. 幂等——同一 event_id 重复确认只返回同一条复核条目，绝不重复执行工具；
 * 2. 过期以**服务端时钟**判定，客户端时钟偏移不影响结果，过期请求一律拒绝；
 * 3. 过期判定发生在确认入口，而不是只靠前端禁用按钮。
 */
export function createMockApi(options: MockApiOptions = {}): MockApiHandle {
  const calls: MockCall[] = [];
  const reviews = new Map<string, ReviewItem>();
  const confirmed = new Map<string, string>();
  const pollCount = new Map<string, number>();
  const latency = options.latencyMs ?? 30;
  const now = options.now ?? (() => Date.now());

  const settle = <T,>(value: T, delay = latency): Promise<T> =>
    new Promise((resolve, reject) => {
      setTimeout(() => {
        if (value instanceof Error) reject(value);
        else resolve(value);
      }, delay);
    });

  const api: ConfirmApi = {
    async confirm(eventId: string, _params: ParamValues, expiresAt: string) {
      calls.push({ method: "confirm", eventId, at: now() });

      // 幂等：已确认过的事件直接返回原复核条目，不新建、不重复执行
      const existing = confirmed.get(eventId);
      if (existing) {
        const review = reviews.get(existing);
        if (review) return { review };
      }

      // 服务端按事件自带的过期时间拒绝，与浏览器时钟无关
      const deadline = Date.parse(expiresAt);
      if (!Number.isFinite(deadline)) {
        throw new ConfirmRejectedError("not_found", "事件缺少有效期，无法确认");
      }
      if (now() >= deadline) {
        throw new ConfirmRejectedError("expired", "已过期，请重新发起");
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
      if (!review) throw new ConfirmRejectedError("not_found", `unknown review ${reviewId}`);
      const nextCount = (pollCount.get(reviewId) ?? 0) + 1;
      pollCount.set(reviewId, nextCount);
      if (options.failAfter !== undefined && nextCount > options.failAfter) {
        throw new Error("复核状态服务暂时不可用");
      }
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
