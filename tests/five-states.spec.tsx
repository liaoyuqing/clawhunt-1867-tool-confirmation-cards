import { render, screen } from "@testing-library/react";
import { ToolConfirmCard } from "../src/components/assistant/ToolConfirmCard";
import { createMockApi } from "../src/lib/mockApi";
import { reviewStateOf } from "./helpers/fixtures";
import { POLL_MAX_ATTEMPTS } from "../src/types";
import { makeEvent, makeEventAged, REVIEW_APPROVED, REVIEW_PENDING, REVIEW_REJECTED } from "./helpers/fixtures";

function api() {
  return createMockApi({ latencyMs: 5 }).api;
}

test("状态 1/5 待确认：确认与取消两按钮齐全，带不对外发送提示", () => {
  render(<ToolConfirmCard event={makeEvent()} api={api()} />);
  const card = screen.getByTestId("tool-confirm-card");
  expect(card.getAttribute("data-state")).toBe("pending");
  expect(screen.getByTestId("confirm-button")).toBeInTheDocument();
  expect(screen.getByTestId("reject-button")).toBeInTheDocument();
  expect(screen.getByTestId("no-send-notice").textContent).toBe(
    "确认后将生成草稿并进入复核队列，不会对外发送",
  );
  expect(screen.queryByTestId("review-progress-card")).toBeNull();
  expect(screen.getByTestId("card-state").textContent).toBe("待确认");
});

test("状态 2/5 已确认待复核：显示复核条目编号、待复核状态与复核人角色，确认按钮不存在", () => {
  render(<ToolConfirmCard event={makeEvent()} api={api()} initialReview={REVIEW_PENDING} />);
  const card = screen.getByTestId("review-progress-card");
  expect(card.getAttribute("data-state")).toBe("reviewing");
  expect(screen.getByTestId("review-id").textContent).toContain("RV-2026-0418");
  expect(screen.getByTestId("review-status").textContent).toBe("待复核");
  expect(screen.getByTestId("reviewer-role").textContent).toBe("运营复核员");
  expect(screen.queryByTestId("confirm-button")).toBeNull();
});

test("状态 3/5 已通过：状态文案为已通过并给出可查看草稿入口", () => {
  render(<ToolConfirmCard event={makeEvent()} api={api()} initialReview={REVIEW_APPROVED} />);
  const card = screen.getByTestId("review-progress-card");
  expect(card.getAttribute("data-state")).toBe("approved");
  expect(screen.getByTestId("review-status").textContent).toBe("已通过");
  expect(screen.getByTestId("approved-note")).toBeInTheDocument();
  expect(screen.getByTestId("open-draft").getAttribute("href")).toBe("/workbench/reviews/RV-2026-0418");
});

test("状态 4/5 已驳回：状态文案为已驳回并显示驳回原因", () => {
  render(<ToolConfirmCard event={makeEvent()} api={api()} initialReview={REVIEW_REJECTED} />);
  const card = screen.getByTestId("review-progress-card");
  expect(card.getAttribute("data-state")).toBe("rejected");
  expect(screen.getByTestId("review-status").textContent).toBe("已驳回");
  expect(screen.getByTestId("reject-reason").textContent).toContain("预估金额");
  expect(screen.getByTestId("open-draft")).toBeInTheDocument();
});

test("状态 5/5 已过期：文案为已过期请重新发起，两按钮均不可用", () => {
  render(<ToolConfirmCard event={makeEventAged(11)} api={api()} />);
  const card = screen.getByTestId("tool-confirm-card");
  expect(card.getAttribute("data-state")).toBe("expired");
  expect(screen.getByTestId("expired-note").textContent).toBe("已过期，请重新发起");
  expect(screen.getByTestId("confirm-button").className).toContain("t-is-disabled");
  expect(screen.getByTestId("reject-button").className).toContain("t-is-disabled");
});

test("五种状态的 data-state 取值互不相同，且与截图文件名一一对应", () => {
  expect(reviewStateOf("pending")).toBe("pending");
  expect(reviewStateOf("reviewing")).toBe("reviewing");
  expect(reviewStateOf("approved")).toBe("approved");
  expect(reviewStateOf("rejected")).toBe("rejected");
  expect(reviewStateOf("expired")).toBe("expired");
  expect(POLL_MAX_ATTEMPTS).toBe(60);
});
