import { useEffect, useState } from "react";

export interface ConfirmationTimer {
  expired: boolean;
  remainingMs: number;
  remainingLabel: string;
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

/**
 * 从卡片创建时间起算的 10 分钟有效期，边界取「已到期」。
 * tickMs 可注入，测试里配合假时钟使用。
 */
export function useConfirmationTimer(
  expiresAt: number,
  now: () => number = Date.now,
  tickMs = 1000,
  enabled = true,
): ConfirmationTimer {
  const [remainingMs, setRemainingMs] = useState(() => expiresAt - now());

  useEffect(() => {
    setRemainingMs(expiresAt - now());
    if (!enabled) return;
    const id = setInterval(() => {
      const next = expiresAt - now();
      setRemainingMs(next);
      if (next <= 0) clearInterval(id);
    }, tickMs);
    return () => clearInterval(id);
  }, [expiresAt, now, tickMs, enabled]);

  const expired = remainingMs <= 0;
  return { expired, remainingMs: Math.max(0, remainingMs), remainingLabel: formatRemaining(remainingMs) };
}
