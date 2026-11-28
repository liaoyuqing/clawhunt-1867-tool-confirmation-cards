import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToolConfirmCard } from "../src/components/assistant/ToolConfirmCard";
import { createMockApi } from "../src/lib/mockApi";
import { POLL_INTERVAL_MS, POLL_MAX_ATTEMPTS } from "../src/types";
import { makeEvent } from "./helpers/fixtures";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T09:52:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** 轮询出错时的行为：单次失败不终止轮询，仍会在第 60 次停止并提示去复核页 */
test("轮询单次失败不终止：给出可读提示，仍在第 60 次停止并提示稍后在复核页查看", async () => {
  const handle = createMockApi({ latencyMs: 1, failAfter: 2 });
  render(<ToolConfirmCard event={makeEvent()} api={handle.api} />);

  fireEvent.click(screen.getByTestId("confirm-button"));
  await advance(10);

  // 前 2 次成功、第 3 次起失败：界面给出可读提示，而不是空白或静默
  await advance(POLL_INTERVAL_MS * 4);
  expect(handle.countOf("getReview")).toBeGreaterThanOrEqual(3);
  expect(screen.getByTestId("polling-error").textContent).toContain("复核状态暂时取不到");

  // 失败不终止轮询：仍然走到第 60 次才停
  await advance(POLL_INTERVAL_MS * 59);
  expect(handle.countOf("getReview")).toBe(POLL_MAX_ATTEMPTS);
  expect(screen.getByTestId("polling-note").textContent).toContain("稍后在复核页查看");

  // 停之后不再请求
  await advance(POLL_INTERVAL_MS * 5);
  expect(handle.countOf("getReview")).toBe(POLL_MAX_ATTEMPTS);
});
