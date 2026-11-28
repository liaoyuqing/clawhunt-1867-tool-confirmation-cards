import { useCallback, useEffect, useRef, useState } from "react";
import { POLL_INTERVAL_MS, POLL_MAX_ATTEMPTS } from "../types";
import type { ReviewItem } from "../types";

export interface ReviewPollingOptions {
  reviewId: string | null;
  fetchReview: (id: string) => Promise<ReviewItem>;
  enabled: boolean;
  intervalMs?: number;
  maxAttempts?: number;
}

export interface ReviewPolling {
  review: ReviewItem | null;
  attempts: number;
  exhausted: boolean;
  polling: boolean;
  /** 最近一次轮询错误；成功一次即清空。轮询继续，不因单次失败终止 */
  error: string | null;
  /** 累计失败次数，用于诊断 */
  errorCount: number;
}

/**
 * 复核状态轮询：每 5 秒一次，最多 60 次。
 * 达到上限后停止并置 exhausted（界面提示「请稍后在复核页查看」）；
 * 状态一旦离开 pending 也立即停止；卸载后不再发请求。
 */
export function useReviewPolling({
  reviewId,
  fetchReview,
  enabled,
  intervalMs = POLL_INTERVAL_MS,
  maxAttempts = POLL_MAX_ATTEMPTS,
}: ReviewPollingOptions): ReviewPolling {
  const [review, setReview] = useState<ReviewItem | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [exhausted, setExhausted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);

  const attemptsRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aliveRef = useRef(true);
  const doneRef = useRef(false);
  const fetchRef = useRef(fetchReview);
  fetchRef.current = fetchReview;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      clearTimer();
    };
  }, [clearTimer]);

  useEffect(() => {
    if (!enabled || !reviewId) {
      clearTimer();
      return;
    }
    attemptsRef.current = 0;
    doneRef.current = false;
    setAttempts(0);
    setExhausted(false);
    setError(null);
    setErrorCount(0);

    const schedule = () => {
      timerRef.current = setTimeout(tick, intervalMs);
    };

    const tick = async () => {
      if (!aliveRef.current || doneRef.current) return;
      attemptsRef.current += 1;
      const attempt = attemptsRef.current;
      setAttempts(attempt);
      try {
        const next = await fetchRef.current(reviewId);
        if (!aliveRef.current) return;
        setReview(next);
        setError(null);
        if (next.status !== "pending") {
          doneRef.current = true;
          clearTimer();
          return;
        }
      } catch (err) {
        if (!aliveRef.current) return;
        // 单次失败不终止轮询，只记录错误；下一次成功会清空
        setError(err instanceof Error ? err.message : "复核状态获取失败");
        setErrorCount((n) => n + 1);
      }
      if (attempt >= maxAttempts) {
        doneRef.current = true;
        setExhausted(true);
        clearTimer();
        return;
      }
      if (!doneRef.current) schedule();
    };

    schedule();
    return () => {
      clearTimer();
    };
  }, [enabled, reviewId, intervalMs, maxAttempts, clearTimer]);

  const polling = enabled && !!reviewId && !exhausted && !doneRef.current;
  return { review, attempts, exhausted, polling, error, errorCount };
}
