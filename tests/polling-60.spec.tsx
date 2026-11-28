import { render, renderHook, screen, act } from "@testing-library/react";
import { ReviewProgressCard } from "../src/components/assistant/ReviewProgressCard";
import { useReviewPolling } from "../src/hooks/useReviewPolling";
import { POLL_INTERVAL_MS, POLL_MAX_ATTEMPTS } from "../src/types";
import type { ReviewItem } from "../src/types";

const PENDING: ReviewItem = {
  review_id: "RV-2026-0418",
  status: "pending",
  reviewer_role: "运营复核员",
  draft_id: "DR-2026-0418",
  draft_route: "/workbench/reviews/RV-2026-0418",
  reject_reason: null,
  updated_at: "2026-11-28T09:53:12.000Z",
};

function pendingFetcher() {
  let calls = 0;
  const fetchReview = vi.fn(async () => {
    calls += 1;
    return { ...PENDING, updated_at: new Date(1_000 * calls).toISOString() };
  });
  return { fetchReview, count: () => calls };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

test("AC4 轮询间隔为 5 秒、上限为 60 次（常量即契约）", () => {
  expect(POLL_INTERVAL_MS).toBe(5000);
  expect(POLL_MAX_ATTEMPTS).toBe(60);
});

test("AC4 每推进 5 秒发出 1 次复核状态请求", async () => {
  const { fetchReview, count } = pendingFetcher();
  const { result } = renderHook(() =>
    useReviewPolling({ reviewId: "RV-2026-0418", fetchReview, enabled: true }),
  );

  expect(count()).toBe(0);
  await advance(5000);
  expect(count()).toBe(1);
  await advance(5000);
  expect(count()).toBe(2);
  await advance(10_000);
  expect(count()).toBe(4);
  expect(result.current.attempts).toBe(4);
});

test("AC4 推进到第 60 次后停止：总请求恰为 60，第 61 个 5 秒不再发请求", async () => {
  const { fetchReview, count } = pendingFetcher();
  const { result } = renderHook(() =>
    useReviewPolling({ reviewId: "RV-2026-0418", fetchReview, enabled: true }),
  );

  await advance(5000 * 59);
  expect(count()).toBe(59);
  expect(result.current.exhausted).toBe(false);

  await advance(5000);
  expect(count()).toBe(60);
  expect(result.current.attempts).toBe(60);
  expect(result.current.exhausted).toBe(true);

  // 上限之后无论再推进多久都不再请求
  await advance(5000 * 20);
  expect(count()).toBe(60);
  expect(result.current.exhausted).toBe(true);
});

test("AC4 第 60 次后 hook 置 exhausted 且不再 polling", async () => {
  const { fetchReview } = pendingFetcher();
  const { result } = renderHook(() =>
    useReviewPolling({ reviewId: "RV-2026-0418", fetchReview, enabled: true }),
  );
  await advance(5000 * 60);
  expect(result.current.exhausted).toBe(true);
  expect(result.current.polling).toBe(false);
  expect(result.current.attempts).toBe(60);
  expect(result.current.review?.status).toBe("pending");
  expect(result.current.error).toBeNull();
});

test("AC4 状态变为已通过或已驳回时立即停止轮询", async () => {
  let calls = 0;
  const fetchReview = vi.fn(async () => {
    calls += 1;
    return { ...PENDING, status: calls >= 3 ? ("approved" as const) : ("pending" as const) };
  });
  const { result } = renderHook(() =>
    useReviewPolling({ reviewId: "RV-2026-0418", fetchReview, enabled: true }),
  );

  await advance(5000 * 6);
  expect(calls).toBe(3);
  expect(result.current.review?.status).toBe("approved");
  expect(result.current.polling).toBe(false);

  await advance(5000 * 10);
  expect(calls).toBe(3);
});

test("AC4 卸载后不再发起请求", async () => {
  const { fetchReview, count } = pendingFetcher();
  const { unmount } = renderHook(() =>
    useReviewPolling({ reviewId: "RV-2026-0418", fetchReview, enabled: true }),
  );
  await advance(5000);
  expect(count()).toBe(1);
  unmount();
  await advance(5000 * 10);
  expect(count()).toBe(1);
});

test("AC4 轮询用尽后界面提示「请稍后在复核页查看」", () => {
  const { unmount } = renderHook(() => null);
  unmount();
  render(
    <ReviewProgressCard review={PENDING} attempts={60} maxAttempts={60} exhausted polling={false} />,
  );
  const note = screen.getByTestId("polling-note");
  expect(note.textContent).toContain("已轮询 60 次");
  expect(note.textContent).toContain("请稍后在复核页查看");
});

