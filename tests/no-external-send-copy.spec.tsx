import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToolConfirmCard } from "../src/components/assistant/ToolConfirmCard";
import { createMockApi } from "../src/lib/mockApi";
import { makeEvent, REVIEW_APPROVED } from "./helpers/fixtures";

const FORBIDDEN = [/已发送/, /已通知客户/, /已外发/, /已推送客户/];

test("卡片逐字包含「不会对外发送」提示", () => {
  render(<ToolConfirmCard event={makeEvent()} api={createMockApi().api} />);
  expect(screen.getByTestId("no-send-notice").textContent).toBe(
    "确认后将生成草稿并进入复核队列，不会对外发送",
  );
});

test("卡片与进度卡全文都不出现「已发送 / 已通知客户」这类误导文案", () => {
  const handle = createMockApi({ latencyMs: 5 });
  const { container } = render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);
  const text = container.textContent ?? "";
  for (const pattern of FORBIDDEN) expect(text).not.toMatch(pattern);

  const approved = render(
    <ToolConfirmCard event={makeEvent()} api={createMockApi().api} initialReview={REVIEW_APPROVED} />,
  );
  const approvedText = approved.container.textContent ?? "";
  for (const pattern of FORBIDDEN) expect(approvedText).not.toMatch(pattern);
});

test("影响对象是同源工作台内路由，不指向外部域名", () => {
  render(<ToolConfirmCard event={makeEvent()} api={createMockApi().api} />);
  const href = screen.getByTestId("target-link").getAttribute("href") ?? "";
  expect(href.startsWith("/")).toBe(true);
  expect(href).not.toMatch(/^https?:\/\//);
  expect(href).toBe("/workbench/members/mc-000482");
});

test("参数摘要用中文标签，不出现字段 key 原串", () => {
  render(<ToolConfirmCard event={makeEvent()} api={createMockApi().api} />);
  const summary = screen.getByTestId("param-summary");
  const text = summary.textContent ?? "";
  expect(text).toContain("线索来源");
  expect(text).toContain("预估金额（分）");
  expect(text).not.toContain("lead_source");
  expect(text).not.toContain("estimated_deal_cents");
  // 枚举摘要显示选项中文标签而非原始 value
  expect(screen.getByTestId("summary-value-lead_source").textContent).toBe("会员转介绍");
});

test("确认后卡片刻变为复核进度卡并带复核条目编号", async () => {
  const handle = createMockApi({ latencyMs: 20 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);
  fireEvent.click(screen.getByTestId("confirm-button"));
  await waitFor(() => expect(screen.getByTestId("review-progress-card")).toBeInTheDocument());
  expect(screen.getByTestId("review-id").textContent).toMatch(/^复核条目 RV-2026-\d{4}$/);
  expect(screen.getByTestId("review-status").textContent).toBe("待复核");
  expect(screen.getByTestId("reviewer-role").textContent).toBe("运营复核员");
  expect(screen.getByTestId("open-draft")).toBeInTheDocument();
  expect(handle.countOf("confirm")).toBe(1);
});
