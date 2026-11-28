import { useEffect, useMemo, useState } from "react";
import { Button, MessagePlugin, Tag } from "tdesign-react";
import { ToolConfirmCard } from "./components/assistant/ToolConfirmCard";
import { createMockApi } from "./lib/mockApi";
import { STATE_LABELS } from "./types";
import type { CardState, ParamField, ReviewItem, ToolConfirmationEvent } from "./types";
import pendingFixture from "../mock/confirm-pending.json";
import reviewPending from "../mock/review-pending.json";
import reviewApproved from "../mock/review-approved.json";
import reviewRejected from "../mock/review-rejected.json";

const STATES: CardState[] = ["pending", "reviewing", "approved", "rejected", "expired"] as CardState[];

function readState(): CardState {
  const raw = new URLSearchParams(window.location.search).get("state");
  const hit = STATES.find((item) => item === raw);
  return hit ?? "pending";
}

function shift(base: string, deltaMs: number): string {
  return new Date(Date.parse(base) + deltaMs).toISOString();
}

export default function App() {
  const initial = readState();
  const [state, setState] = useState<CardState>(initial);

  const event = useMemo<ToolConfirmationEvent>(() => {
    const base = pendingFixture as unknown as ToolConfirmationEvent;
    // 待确认演示：卡片刚创建，剩余有效期接近 10 分钟
    if (state === "pending") {
      const created = new Date().toISOString();
      return { ...base, created_at: created, expires_at: shift(created, 10 * 60 * 1000) };
    }
    if (state !== "expired") return base;
    // 过期演示：卡片 11 分钟前创建，10 分钟有效期已过
    const created = shift(new Date().toISOString(), -11 * 60 * 1000);
    return {
      ...base,
      event_id: "evt-91b0d7e4",
      created_at: created,
      expires_at: shift(created, 10 * 60 * 1000),
    };
  }, [state]);

  const initialReview = useMemo<ReviewItem | null>(() => {
    if (state === "reviewing") return reviewPending as ReviewItem;
    if (state === "approved") return reviewApproved as ReviewItem;
    if (state === "rejected") return reviewRejected as ReviewItem;
    return null;
  }, [state]);

  const handle = useMemo(
    () =>
      createMockApi({
        latencyMs: 260,
        fixedStatus: state === "reviewing" ? "pending" : undefined,
      }),
    [state],
  );

  // 计数器需要反映卡片内部触发的调用，用 200ms 心跳刷新
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 200);
    return () => clearInterval(id);
  }, []);

  const goto = (next: CardState) => {
    setState(next);
    const url = new URL(window.location.href);
    url.searchParams.set("state", next);
    window.history.replaceState(null, "", url.toString());
  };

  const schema = (event.params_schema ?? []) as ParamField[];

  return (
    <div className="app-shell">
      <header className="demo-bar">
        <div className="demo-bar__brand">
          员工 AI 助手 · 写操作确认卡
          <Tag theme="primary" variant="light" size="small">
            接口桩演示
          </Tag>
        </div>
        <nav className="demo-bar__states" data-testid="state-switcher">
          {STATES.map((item) => (
            <Button
              key={item}
              size="small"
              variant={item === state ? "base" : "outline"}
              theme={item === state ? "primary" : "default"}
              data-testid={`switch-${item}`}
              onClick={() => goto(item)}
            >
              {STATE_LABELS[item]}
            </Button>
          ))}
        </nav>
      </header>

      <main className="demo-main">
        <div className="demo-chat">
          <p className="demo-chat__hint">助手消息</p>
          <div className="demo-bubble">
            我可以先给「星屿智造」起一份线索初判草稿，需要你确认后我再执行。
          </div>
          <ToolConfirmCard
            key={`${state}-${event.event_id}`}
            event={{ ...event, params_schema: schema }}
            api={handle.api}
            initialReview={initialReview}
            onReject={() => MessagePlugin.info("已取消，未创建草稿")}
            onOpenDraft={(review) => MessagePlugin.success(`打开 ${review.draft_route}`)}
          />
        </div>

        <aside className="demo-side">
          <h2>本卡状态</h2>
          <p data-testid="side-state">{STATE_LABELS[state]}</p>
          <h2>接口调用计数</h2>
          <ul data-testid="call-counter">
            <li data-testid="count-confirm">确认接口：{handle.countOf("confirm")} 次</li>
            <li data-testid="count-reject">取消接口：{handle.countOf("reject")} 次</li>
            <li data-testid="count-review">复核轮询：{handle.countOf("getReview")} 次</li>
          </ul>
          <h2>说明</h2>
          <p className="demo-side__note">
            本页所有会员企业、金额与复核条目均为虚构样本；接口由本地桩提供，不连接后端、不发送任何外部请求。
          </p>
        </aside>
      </main>
    </div>
  );
}
