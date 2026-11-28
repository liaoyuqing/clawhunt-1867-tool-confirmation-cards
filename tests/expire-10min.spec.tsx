import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToolConfirmCard } from "../src/components/assistant/ToolConfirmCard";
import { createMockApi } from "../src/lib/mockApi";
import { CONFIRM_TTL_MS } from "../src/types";
import { makeEvent, makeEventAged } from "./helpers/fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T09:52:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

test("10 分钟有效期常量", () => {
  expect(CONFIRM_TTL_MS).toBe(600_000);
});

test("9 分 59 秒仍在待确认，10 分整变为已过期（边界）", () => {
  const handle = createMockApi({ latencyMs: 10 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);

  expect(screen.getByTestId("tool-confirm-card").getAttribute("data-state")).toBe("pending");

  tick(9 * 60_000 + 59_000);
  expect(screen.queryByTestId("expired-note")).toBeNull();
  expect(screen.getByTestId("confirm-button").className).not.toContain("t-is-disabled");
  expect(screen.getByTestId("ttl").textContent).toContain("00:01");

  tick(1000);
  expect(screen.getByTestId("expired-note").textContent).toBe("已过期，请重新发起");
  expect(screen.getByTestId("tool-confirm-card").getAttribute("data-state")).toBe("expired");
  expect(screen.getByTestId("confirm-button").className).toContain("t-is-disabled");
  expect(screen.getByTestId("reject-button").className).toContain("t-is-disabled");
});

test("过期后点击确认不发起任何请求", () => {
  const handle = createMockApi({ latencyMs: 10 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);
  tick(600_000);

  fireEvent.click(screen.getByTestId("confirm-button"));
  fireEvent.click(screen.getByTestId("confirm-button"));
  expect(handle.countOf("confirm")).toBe(0);
  expect(screen.queryByTestId("review-progress-card")).toBeNull();
});

test("有效期从卡片创建时间起算：已创建 9 分钟的卡片只剩 1 分钟", () => {
  const handle = createMockApi({ latencyMs: 10 });
  render(<ToolConfirmCard event={makeEventAged(9)} api={handle.api} />);

  expect(screen.getByTestId("ttl").textContent).toContain("01:00");
  tick(59_000);
  expect(screen.queryByTestId("expired-note")).toBeNull();
  tick(1000);
  expect(screen.getByTestId("expired-note")).toBeInTheDocument();
});

test("过期后「修改参数」不可展开", () => {
  const handle = createMockApi({ latencyMs: 10 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);
  fireEvent.click(screen.getByTestId("toggle-params"));
  expect(screen.getByTestId("params-panel")).toBeInTheDocument();

  tick(600_000);
  expect(screen.queryByTestId("params-panel")).toBeNull();
  fireEvent.click(screen.getByTestId("toggle-params"));
  expect(screen.queryByTestId("params-panel")).toBeNull();
});

test("服务端按事件的 expires_at 判定过期：客户端时钟被拨回也无法确认", async () => {
  // 服务端时钟固定在 +11 分钟；客户端时钟被拨回到卡片创建时刻
  const serverNow = Date.parse("2026-11-28T10:03:00.000Z");
  const handle = createMockApi({ latencyMs: 5, now: () => serverNow });
  const event = makeEvent();
  render(<ToolConfirmCard event={event} api={handle.api} />);

  fireEvent.click(screen.getByTestId("confirm-button"));
  await act(async () => {
    await Promise.resolve();
  });

  expect(handle.countOf("confirm")).toBe(1);
  expect(screen.queryByTestId("review-progress-card")).toBeNull();
  expect(screen.getByTestId("tool-confirm-card").getAttribute("data-state")).toBe("expired");
  expect(screen.getByTestId("expired-note").textContent).toBe("已过期，请重新发起");
});

test("服务端拒绝过期确认时不产生复核条目（不会走到复核卡）", async () => {
  const serverNow = Date.parse("2026-11-28T10:02:30.000Z");
  const handle = createMockApi({ latencyMs: 5, now: () => serverNow });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);

  fireEvent.click(screen.getByTestId("confirm-button"));
  await act(async () => {
    await Promise.resolve();
  });

  expect(handle.reviews.size).toBe(0);
});

test("同一事件重复确认被服务端幂等扣住：只生成 1 条复核条目", async () => {
  const handle = createMockApi({ latencyMs: 5 });
  const event = makeEvent();
  render(<ToolConfirmCard event={event} api={handle.api} />);

  fireEvent.click(screen.getByTestId("confirm-button"));
  await act(async () => {
    await Promise.resolve();
  });

  // 直接对同一 event_id 再确认一次（模拟重放），服务端返回原复核条目
  const again = await handle.api.confirm(event.event_id, {}, event.expires_at);
  expect(handle.reviews.size).toBe(1);
  expect(again.review.review_id).toBe([...handle.reviews.keys()][0]);
});
