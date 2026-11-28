import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL ?? "http://localhost:4187/";
const OUT = "docs/screenshots";
mkdirSync(OUT, { recursive: true });
const log = [];
const note = (line) => {
  log.push(line);
  console.log(line);
};

const CHROME =
  process.env.CHROME_PATH ??
  `${process.env.USERPROFILE}\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe`;
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
page.on("console", (message) => {
  if (message.type() === "error") note(`console.error: ${message.text()}`);
});
page.on("pageerror", (err) => note(`pageerror: ${err.message}`));

async function shot(name) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  note(`screenshot ${name}.png`);
}

async function openState(state) {
  await page.goto(`${BASE}?state=${state}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(350);
}

// 1 待确认
await openState("pending");
await page.getByTestId("tool-confirm-card").waitFor();
note(`pending data-state=${await page.getByTestId("tool-confirm-card").getAttribute("data-state")}`);
note(`pending buttons confirm=${await page.getByTestId("confirm-button").count()} reject=${await page.getByTestId("reject-button").count()}`);
note(`pending notice=${(await page.getByTestId("no-send-notice").innerText()).trim()}`);
await shot("state-pending");

// 展开参数表单，作为 AC3 的界面证据
await page.getByTestId("toggle-params").click();
await page.waitForTimeout(250);
note(`param rows=${await page.locator("[data-param-type]").count()}`);
note(`enum rows=${await page.locator('[data-param-type="enum"]').count()} integer rows=${await page.locator('[data-param-type="integer"]').count()} date rows=${await page.locator('[data-param-type="date"]').count()}`);
await shot("state-pending-param-form");

// 枚举字段展开下拉：选项集合来自 params_schema
const enumInput = page.getByTestId("param-field-lead_source").locator("input");
await enumInput.click();
await page.waitForTimeout(250);
note(`enum options=${await page.locator(".t-select-option").count()}`);
note(`enum option labels=${(await page.locator(".t-select-option").allInnerTexts()).map((t) => t.trim()).join("/")}`);
await shot("state-pending-enum-dropdown");
await page.keyboard.press("Escape");
await page.waitForTimeout(150);

// 整数拒收小数
const intInput = page.getByTestId("param-field-estimated_deal_cents").locator("input");
await intInput.fill("1.5");
await page.waitForTimeout(200);
note(`integer reject visible=${await page.getByTestId("param-error-estimated_deal_cents").count()}`);
note(`integer error text=${(await page.getByTestId("param-error-estimated_deal_cents").innerText()).trim()}`);
await shot("state-pending-integer-reject");
// 改成一个不同的合法整数，错误提示随之消失、确认按钮恢复可用
await intInput.fill("52000000");
await page.waitForTimeout(250);
note(`integer error cleared=${(await page.locator("[data-testid^=param-error]").count()) === 0}`);
note(`confirm enabled after valid integer=${!(await page.getByTestId("confirm-button").getAttribute("class")).includes("t-is-disabled")}`);

// 连点确认：只发 1 个请求
await page.getByTestId("toggle-params").click();
await page.waitForTimeout(120);
const before = await page.getByTestId("count-confirm").innerText();
note(`confirm counter before double click: ${before.trim()}`);
// 真实连点：一次 dblclick 手势触发两次 click，第二次落在加载态被守卫挡掉
note(`pre-dblclick button class=${await page.getByTestId("confirm-button").getAttribute("class")}`);
note(`pre-dblclick error count=${await page.getByTestId("param-error-estimated_deal_cents").count()}`);
await page.getByTestId("confirm-button").dblclick();
await page.waitForTimeout(1200);
const after = await page.getByTestId("count-confirm").innerText();
note(`confirm counter after double click: ${after.trim()}`);
note(`confirm calls = ${(after.match(/确认接口：(\d+)/) ?? [])[1]}`);
note(`state after double click = ${await page.locator("[data-state]").first().getAttribute("data-state")}`);
await shot("state-pending-after-confirm");

// 2 已确认待复核
await openState("reviewing");
await page.getByTestId("review-progress-card").waitFor();
note(`reviewing data-state=${await page.getByTestId("review-progress-card").getAttribute("data-state")}`);
note(`reviewing id=${(await page.getByTestId("review-id").innerText()).trim()} status=${(await page.getByTestId("review-status").innerText()).trim()}`);
note(`reviewing role=${(await page.getByTestId("reviewer-role").innerText()).trim()}`);
note(`reviewing confirm button present=${await page.getByTestId("confirm-button").count()}`);
await shot("state-reviewing");

// 3 已通过
await openState("approved");
await page.getByTestId("review-progress-card").waitFor();
note(`approved data-state=${await page.getByTestId("review-progress-card").getAttribute("data-state")}`);
note(`approved status=${(await page.getByTestId("review-status").innerText()).trim()}`);
note(`approved draft href=${await page.getByTestId("open-draft").getAttribute("href")}`);
await shot("state-approved");

// 4 已驳回
await openState("rejected");
await page.getByTestId("review-progress-card").waitFor();
note(`rejected data-state=${await page.getByTestId("review-progress-card").getAttribute("data-state")}`);
note(`rejected status=${(await page.getByTestId("review-status").innerText()).trim()}`);
note(`rejected reason=${(await page.getByTestId("reject-reason").innerText()).trim()}`);
await shot("state-rejected");

// 5 已过期
await openState("expired");
await page.getByTestId("tool-confirm-card").waitFor();
note(`expired data-state=${await page.getByTestId("tool-confirm-card").getAttribute("data-state")}`);
note(`expired note=${(await page.getByTestId("expired-note").innerText()).trim()}`);
note(`expired confirm disabled=${await page.getByTestId("confirm-button").getAttribute("class")}`);
await shot("state-expired");

await browser.close();
mkdirSync("docs/checks", { recursive: true });
writeFileSync("docs/checks/ac1-five-states.log", log.join("\n") + "\n", "utf8");
note("wrote docs/checks/ac1-five-states.log");
