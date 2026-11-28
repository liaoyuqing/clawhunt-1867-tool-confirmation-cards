export type ParamType = "string" | "enum" | "integer" | "date";

export interface ParamOption {
  value: string;
  label: string;
}

export interface ParamField {
  key: string;
  /** 中文标签，直接用于参数摘要与表单标签 */
  label: string;
  type: ParamType;
  required?: boolean;
  options?: ParamOption[];
  min?: number;
  max?: number;
  hint?: string;
}

export type ParamValue = string | number | null;

export type ParamValues = Record<string, ParamValue>;

/** 工具调用影响的工作台对象，带同源跳转路由 */
export interface ToolTarget {
  kind: "member_company" | "lead" | "opportunity" | "review_item";
  id: string;
  label: string;
  route: string;
}

/** 后端下发的 tool_confirmation_required 事件（本单以 mock 覆盖） */
export interface ToolConfirmationEvent {
  event_id: string;
  tool_name: string;
  /** 人类可读的操作名称，如「发起线索初判」 */
  tool_label: string;
  target: ToolTarget;
  params_schema: ParamField[];
  params: ParamValues;
  created_at: string;
  expires_at: string;
  /** 服务端已确认过的卡片不允许再次确认 */
  confirmed?: boolean;
}

export type ReviewStatus = "pending" | "approved" | "rejected";

export interface ReviewItem {
  review_id: string;
  status: ReviewStatus;
  reviewer_role: string;
  draft_id: string;
  draft_route: string;
  reject_reason?: string | null;
  updated_at: string;
}

export interface ConfirmResult {
  review: ReviewItem;
}

/** 服务端拒绝确认的原因码：卡片已过期 / 已被确认过 / 事件不存在 */
export type ConfirmErrorCode = "expired" | "already_confirmed" | "not_found";

export class ConfirmRejectedError extends Error {
  readonly code: ConfirmErrorCode;
  constructor(code: ConfirmErrorCode, message: string) {
    super(message);
    this.name = "ConfirmRejectedError";
    this.code = code;
  }
}

export interface ConfirmApi {
  /**
   * 过期与否以服务端为准：客户端时钟偏移时，服务端仍按事件的 expires_at 拒绝。
   * event 的 expires_at 是唯一事实源（服务端下发），前端不自行推算有效期。
   */
  confirm(eventId: string, params: ParamValues, expiresAt: string): Promise<ConfirmResult>;
  reject(eventId: string): Promise<{ ok: true }>;
  getReview(reviewId: string): Promise<ReviewItem>;
}

export type CardState = "pending" | "reviewing" | "approved" | "rejected" | "expired" | "cancelled";

export const STATE_LABELS: Record<CardState, string> = {
  pending: "待确认",
  reviewing: "已确认待复核",
  approved: "已通过",
  rejected: "已驳回",
  expired: "已过期",
  cancelled: "已取消",
};

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pending: "待复核",
  approved: "已通过",
  rejected: "已驳回",
};

/** 10 分钟未处理自动失效 */
export const CONFIRM_TTL_MS = 10 * 60 * 1000;
/** 复核状态轮询：5 秒一次，最多 60 次 */
export const POLL_INTERVAL_MS = 5000;
export const POLL_MAX_ATTEMPTS = 60;

export const NO_EXTERNAL_SEND_COPY =
  "确认后将生成草稿并进入复核队列，不会对外发送";
export const EXPIRED_COPY = "已过期，请重新发起";
