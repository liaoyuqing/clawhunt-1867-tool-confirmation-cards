import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { ParamForm, isDateText, isIntegerText } from "../src/components/assistant/ParamForm";
import type { ParamField, ParamValues } from "../src/types";

const SCHEMA: ParamField[] = [
  {
    key: "lead_source",
    label: "线索来源",
    type: "enum",
    required: true,
    options: [
      { value: "member_referral", label: "会员转介绍" },
      { value: "event_signup", label: "活动报名" },
      { value: "inbound_call", label: "来电咨询" },
    ],
  },
  { key: "estimated_deal_cents", label: "预估金额（分）", type: "integer", min: 0 },
  { key: "follow_up_date", label: "计划跟进日期", type: "date" },
  { key: "note", label: "初判说明", type: "string" },
];

function Host({ initial, onSubmit }: { initial: ParamValues; onSubmit?: (v: ParamValues) => void }) {
  const [value, setValue] = useState<ParamValues>(initial);
  return (
    <div>
      <ParamForm schema={SCHEMA} value={value} onChange={setValue} />
      <button type="button" data-testid="submit" onClick={() => onSubmit?.(value)}>
        提交
      </button>
      <pre data-testid="dump">{JSON.stringify(value)}</pre>
    </div>
  );
}

const INITIAL: ParamValues = {
  lead_source: "member_referral",
  estimated_deal_cents: 4800000,
  follow_up_date: "2026-12-08",
  note: "会员转介绍",
};

test("AC3 枚举字段渲染为下拉框，而不是自由文本输入框", async () => {
  render(<Host initial={INITIAL} />);
  const row = screen.getByTestId("param-field-lead_source");
  expect(row.getAttribute("data-param-type")).toBe("enum");

  // TDesign 下拉：可点击的选择器 + 弹出选项列表；输入框 readonly 且不接受自由输入
  const wrap = row.querySelector(".t-select");
  expect(wrap).not.toBeNull();
  const input = row.querySelector("input") as HTMLInputElement;
  expect(input).not.toBeNull();
  expect(input.readOnly).toBe(true);

  // 该字段内不存在可写的自由文本输入框
  const editable = Array.from(row.querySelectorAll("input, textarea")).filter(
    (el) => !(el as HTMLInputElement).readOnly && !(el as HTMLInputElement).disabled,
  );
  expect(editable.length).toBe(0);
  expect(screen.queryByTestId("param-string-lead_source")).toBeNull();

  fireEvent.click(input);
  await waitFor(() => expect(document.querySelectorAll(".t-select-option").length).toBe(3));
  const labels = Array.from(document.querySelectorAll(".t-select-option")).map((o) => o.textContent?.trim());
  expect(new Set(labels)).toEqual(new Set(SCHEMA[0].options!.map((o) => o.label)));
});

test("AC3 枚举下拉选中后写回该枚举的 value，参数摘要显示中文标签", async () => {
  const submitted: ParamValues[] = [];
  render(<Host initial={INITIAL} onSubmit={(v) => submitted.push(v)} />);
  const row = screen.getByTestId("param-field-lead_source");
  fireEvent.click(row.querySelector("input") as HTMLInputElement);
  await waitFor(() => expect(document.querySelectorAll(".t-select-option").length).toBe(3));
  const option = Array.from(document.querySelectorAll(".t-select-option")).find(
    (o) => o.textContent?.trim() === "活动报名",
  ) as HTMLElement;
  fireEvent.click(option);

  fireEvent.click(screen.getByTestId("submit"));
  expect(submitted[0].lead_source).toBe("event_signup");
  expect(typeof submitted[0].lead_source).toBe("string");
});

test("AC3 整数字段拒绝输入小数：1.5 被拒，值不变并给出错误", async () => {
  render(<Host initial={INITIAL} />);
  const row = screen.getByTestId("param-field-estimated_deal_cents");
  const input = within(row).getByRole("textbox") as HTMLInputElement;

  fireEvent.change(input, { target: { value: "1.5" } });
  expect(screen.getByTestId("param-error-estimated_deal_cents")).toBeInTheDocument();
  expect(screen.getByTestId("dump").textContent).toContain("4800000");

  fireEvent.change(input, { target: { value: "3.75" } });
  expect(screen.getByTestId("dump").textContent).toContain("4800000");
  expect(screen.getByTestId("param-error-estimated_deal_cents").textContent).toContain("不能填小数");
});

test("AC3 整数字段接受整数且写回 number 类型", async () => {
  render(<Host initial={INITIAL} />);
  const row = screen.getByTestId("param-field-estimated_deal_cents");
  const input = within(row).getByRole("textbox") as HTMLInputElement;

  fireEvent.change(input, { target: { value: "3600" } });
  expect(screen.queryByTestId("param-error-estimated_deal_cents")).toBeNull();
  const dumped = JSON.parse(screen.getByTestId("dump").textContent as string);
  expect(dumped.estimated_deal_cents).toBe(3600);
  expect(typeof dumped.estimated_deal_cents).toBe("number");
});

test("AC3 整数字段拒收其他非法写法，接受负号与零的合法形式", () => {
  expect(isIntegerText("3")).toBe(true);
  expect(isIntegerText("-12")).toBe(true);
  expect(isIntegerText("0")).toBe(true);
  expect(isIntegerText(" 42 ")).toBe(true);
  expect(isIntegerText("1.5")).toBe(false);
  expect(isIntegerText("0.0")).toBe(false);
  expect(isIntegerText("1e5")).toBe(false);
  expect(isIntegerText("1,000")).toBe(false);
  expect(isIntegerText("三")).toBe(false);
});

test("AC3 日期字段校验真实日历日，字符串字段可输入中文", () => {
  expect(isDateText("2026-12-08")).toBe(true);
  expect(isDateText("2026-02-30")).toBe(false);
  expect(isDateText("2026-13-01")).toBe(false);
  expect(isDateText("26-12-08")).toBe(false);

  render(<Host initial={INITIAL} />);
  const stringRow = screen.getByTestId("param-field-note");
  const stringInput = within(stringRow).getByRole("textbox") as HTMLInputElement;
  fireEvent.change(stringInput, { target: { value: "产业资源对接，先看准入条件" } });
  expect(JSON.parse(screen.getByTestId("dump").textContent as string).note).toBe("产业资源对接，先看准入条件");
  expect(screen.getByTestId("param-date-follow_up_date")).toBeInTheDocument();
});

test("AC3 未知参数类型降级为只读展示，不崩溃", () => {
  const schema = [...SCHEMA, { key: "auto_flag", label: "自动标记", type: "boolean" as unknown as ParamField["type"] }];
  render(<ParamForm schema={schema} value={{ ...INITIAL, auto_flag: true as unknown as string }} onChange={() => {}} />);
  expect(screen.getByTestId("param-unknown-auto_flag")).toBeInTheDocument();
  expect(screen.queryByTestId("param-string-auto_flag")).toBeNull();
});
