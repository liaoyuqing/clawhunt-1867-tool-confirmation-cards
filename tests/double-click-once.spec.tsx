import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToolConfirmCard } from "../src/components/assistant/ToolConfirmCard";
import { createMockApi } from "../src/lib/mockApi";
import { makeEvent } from "./helpers/fixtures";
import type { ReviewItem } from "../src/types";

function isBusy(el: HTMLElement | null): boolean {
  if (!el) return true;
  if (el instanceof HTMLButtonElement && el.disabled) return true;
  return el.className.includes("t-is-loading") || el.className.includes("t-is-disabled");
}

test("AC2 连续点击「确认执行」两次只发出 1 个确认请求", async () => {
  const handle = createMockApi({ latencyMs: 40 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);

  const button = screen.getByTestId("confirm-button");
  // 同步连点：两次 click 落在同一个事件循环，第一次请求尚未 settle
  fireEvent.click(button);
  fireEvent.click(button);

  expect(handle.countOf("confirm")).toBe(1);
  await waitFor(() => expect(screen.getByTestId("review-progress-card")).toBeInTheDocument());
  expect(handle.countOf("confirm")).toBe(1);
});

test("AC2 请求进行中按钮处于加载态，加载态内再点仍是 1 个请求", async () => {
  const handle = createMockApi({ latencyMs: 200 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);

  const button = screen.getByTestId("confirm-button");
  expect(isBusy(button)).toBe(false);

  fireEvent.click(button);
  // 点击后同步进入加载态：类名带 t-is-loading、文案变「提交中」
  const busy = screen.getByTestId("confirm-button");
  expect(busy.className).toContain("t-is-loading");
  expect(busy.textContent).toContain("提交中");
  expect(isBusy(busy)).toBe(true);

  fireEvent.click(busy);
  expect(handle.countOf("confirm")).toBe(1);

  await waitFor(() => expect(screen.getByTestId("review-progress-card")).toBeInTheDocument());
  expect(handle.countOf("confirm")).toBe(1);
});

test("AC2 连续点击「取消」只发出 1 个拒绝请求，且确认与取消互斥", async () => {
  const handle = createMockApi({ latencyMs: 40 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);

  const reject = screen.getByTestId("reject-button");
  fireEvent.click(reject);
  fireEvent.click(reject);

  expect(handle.countOf("reject")).toBe(1);
  expect(handle.countOf("confirm")).toBe(0);

  await waitFor(() => expect(screen.getByTestId("cancelled-note")).toBeInTheDocument());
  expect(isBusy(screen.getByTestId("confirm-button"))).toBe(true);
});

test("AC2 已确认待复核的卡片不渲染确认按钮，点了也不会再发请求", async () => {
  const handle = createMockApi({ latencyMs: 10 });
  const review: ReviewItem = {
    review_id: "RV-2026-0418",
    status: "pending",
    reviewer_role: "运营复核员",
    draft_id: "DR-2026-0418",
    draft_route: "/workbench/reviews/RV-2026-0418",
    reject_reason: null,
    updated_at: "2026-11-28T09:53:12.000Z",
  };
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} initialReview={review} />);

  expect(screen.queryByTestId("confirm-button")).toBeNull();
  expect(screen.queryByTestId("reject-button")).toBeNull();
  expect(screen.getByTestId("review-progress-card")).toBeInTheDocument();
  expect(handle.countOf("confirm")).toBe(0);
});
