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
