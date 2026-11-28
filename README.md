# 写操作确认卡与复核进度卡（clawhunt-1867）

员工 AI 助手的前端界面闭环：把 `tool_confirmation_required` 事件渲染成一张确认卡片，用户确认后转为复核进度卡。
React 18 + TypeScript 5.7 + TDesign 1.19 + Vite 5；接口全部由本地桩提供，**不连后端、不发任何外部请求**。

## 一、这一单做了什么

| 能力 | 落点 |
| --- | --- |
| 确认卡片：操作名称、影响对象（工作台内跳转链接）、参数中文摘要、不对外发送提示、确认执行/取消 | `src/components/assistant/ToolConfirmCard.tsx` |
| 按 `params_schema` 自动生成的参数表单，只支持 string / enum / integer / date 四种类型 | `src/components/assistant/ParamForm.tsx` |
| 10 分钟未处理自动失效，显示「已过期，请重新发起」 | `src/hooks/useConfirmationTimer.ts` |
| 确认后转为复核进度卡：复核条目编号、状态、复核人角色、查看草稿 | `src/components/assistant/ReviewProgressCard.tsx` |
| 复核状态轮询：5 秒一次、最多 60 次 | `src/hooks/useReviewPolling.ts` |
| 确认/拒绝接口的幂等桩 + 5 种状态演示数据 | `src/lib/mockApi.ts`、`mock/*.json` |
| 9 张界面截图（含 5 种状态各一张） | `docs/screenshots/` |

## 二、依赖与运行环境

**依赖什么**

- Node.js 18 以上（实测 v26.13.1），npm 11（实测 11.20.0）
- 运行时依赖：react 18.3.1、react-dom 18.3.1、tdesign-react 1.19.0、tdesign-icons-react 0.4.0
- 开发依赖：vite 5.4.21、vitest 2.1.8、typescript 5.7.2、@testing-library/react 16.1.0、jsdom 25.0.1、playwright 1.65.1（仅截图脚本用）
- 截图脚本需要一个本机 Chromium；脚本默认读 `%USERPROFILE%\AppData\Local\ms-playwright\chromium-1255\chrome-win64\chrome.exe`，可用环境变量 `CHROME_PATH` 覆盖

**不需要什么**

- 不需要后端服务、数据库、Redis、模型网关，也不读任何环境变量里的密钥
- 不需要联网：`npm install` 之后所有测试与截图都在本机跑完
- 本单按需求「接口先用 mock」实现，S2-WB（工作台前端框架）与 S5-GW（模型网关与 AI 复核队列）都是桩

**怎么跑起来（逐条命令与预期输出）**

```bash
npm install
# 预期：added N packages，退出码 0

npm run dev
# 预期：VITE v5.4.21  ready，输出一行 Local 地址（端口 5187）
# 浏览器打开该地址，?state=pending|reviewing|approved|rejected|expired 可切 5 种状态

npm test
# 预期：Test Files  7 passed (7) / Tests  38 passed (38)，退出码 0

npm run typecheck
# 预期：无输出，退出码 0

npm run build
# 预期：✓ built in ~28s，dist/assets/index-*.js 约 471 kB（gzip 148 kB），退出码 0
```

**复跑截图**（需要先 `npm run build` 并让 `npm run preview` 起来）

```bash
npm run build
npm run preview          # 预期退出码 0，预览地址端口 4187
# 另开一个终端：
npm run shots            # 预期逐行打印 data-state / 计数 / 截图文件名，最后写 docs/checks/ac1-five-states.log
```

## 三、接口对接点（给集成方）

本单不实现后端，确认/拒绝/复核查询三个接口按下面的契约留桩，接真实服务时只替换 `src/lib/mockApi.ts`：

| 方法 | 语义 | 请求 | 响应 |
| --- | --- | --- | --- |
| `confirm(eventId, params, expiresAt)` | 确认执行，生成草稿并进入复核队列 | 事件 id + 参数 + 事件自带的 expires_at | `{ review: { review_id, status: "pending", reviewer_role, draft_id, draft_route, updated_at } }` |
| `reject(eventId)` | 取消，不创建草稿 | 事件 id | `{ ok: true }` |
| `getReview(reviewId)` | 轮询复核状态 | 复核条目编号 | `{ review_id, status: "pending" \| "approved" \| "rejected", reviewer_role, reject_reason?, updated_at }` |

对接约定：

- `confirm` 必须服务端幂等：同一 `event_id` 重复提交只返回同一条复核条目，不新建。前端已用同步守卫 + 加载态双重防重（AC2）。
- `tool_confirmation_required` 事件字段见 `src/types.ts` 的 `ToolConfirmationEvent`：`event_id`、`tool_name`、`tool_label`、`target`、`params_schema`、`params`、`created_at`、`expires_at`、`confirmed`。
- `expires_at` 由服务端随事件下发；前端倒计时只用于提示，**过期判定以服务端为准**：服务端按 `expires_at` 拒绝（`code=expired`），前端收到即把卡片置为过期态，客户端时钟被拨动也不影响结果。
- 轮询单次失败不终止：记录错误并在界面提示「会在下一轮自动重试」，仍走到第 60 次才停。
- 复核条目状态只认 `pending / approved / rejected` 三值；前端把 `pending` 展示为「待复核」。
- `params_schema` 若出现 string / enum / integer / date 之外的类型，前端降级为只读文本展示，不崩溃（向前兼容）。

## 四、验收标准逐条对照

| AC | 要求 | 怎么验 | 证据 |
| --- | --- | --- | --- |
| 1 | 5 种状态各有一张截图 | `npm run shots`，逐状态截图 | `docs/screenshots/state-{pending,reviewing,approved,rejected,expired}.png` + `docs/checks/ac1-five-states.log` |
| 2 | 快速连点「确认执行」两次只发出 1 个请求（组件测试） | `npx vitest run tests/double-click-once.spec.tsx` | `tests/double-click-once.spec.tsx`（4 用例）+ `docs/checks/ac2-double-click.log` |
| 3 | 枚举字段渲染为下拉框、整数字段拒绝小数（组件测试） | `npx vitest run tests/param-types.spec.tsx` | `tests/param-types.spec.tsx`（7 用例）+ `docs/checks/ac3-param-types.log` |
| 4 | 轮询到第 60 次后停止并提示稍后在复核页查看（单元测试） | `npx vitest run tests/polling-60.spec.tsx tests/polling-error.spec.tsx` | `tests/polling-60.spec.tsx`（7 用例）+ `tests/polling-error.spec.tsx`（1 用例）+ `docs/checks/ac4-polling-60.log` |
| 加固 | 过期以服务端 `expires_at` 为准、同一 `event_id` 幂等 | `npx vitest run tests/expire-10min.spec.tsx` | `tests/expire-10min.spec.tsx`（8 用例）+ 该文件同 log |

## 五、实测数字

| 项 | 值 | 来源 |
| --- | --- | --- |
| 测试文件数 | 7 | `docs/checks/02-vitest.log` |
| 测试用例数 | 38 全通过 | 同上 |
| TypeScript 类型检查 | `tsc --noEmit` 退出码 0 | `docs/checks/03-tsc.log` |
| 生产构建 | 退出码 0，js 471.63 kB / gzip 148.10 kB，css 164.69 kB | `docs/checks/04-vite-build.log` |
| 截图数量 | 9 张（5 种状态 + 参数表单 3 张 + 连点后 1 张） | `docs/screenshots/screenshots.txt` |
| 源码规模 | src 10 个文件 1144 行；tests 7 个用例文件 700+ 行 | `find` + `wc -l` |

## 六、目录结构

```
src/
  App.tsx                        5 种状态演示壳（?state= 切换）+ 接口调用计数
  main.tsx                       入口
  types.ts                       事件/复核/参数类型与常量（10 分钟、5 秒、60 次）
  styles.css                     卡片与表单样式
  components/assistant/
    ToolConfirmCard.tsx          确认卡：防重、过期、参数摘要、展开表单
    ParamForm.tsx                按 params_schema 生成表单（4 种类型 + 未知类型降级）
    ReviewProgressCard.tsx       复核进度卡
  hooks/
    useConfirmationTimer.ts      10 分钟有效期倒计时
    useReviewPolling.ts          5 秒 × 60 次轮询
  lib/
    mockApi.ts                   确认/拒绝/查询三接口的幂等桩
tests/                           7 个用例文件 38 个用例
mock/                            5 种状态的演示数据
docs/checks/                     测试与构建原始日志、逐条 AC 证据
docs/screenshots/                9 张截图 + 清单
tools/screenshots.mjs            Playwright 截图脚本
```

## 七、数据与合规

- 页面上的会员企业、金额、复核条目、复核人全部是虚构样本（如「会员企业 482 · 星屿智造（虚构样本）」），不含任何真实个人信息或企业信息，交付物中不出现客户名称。
- 金额字段 `estimated_deal_cents` 以「分」存整数，表单拒收小数，与统一技术约定一致。
- 无第三方数据 SDK，无外部埋点，不向境外发送任何数据。
- 仓库内不含任何凭证；配置只从环境变量读取的做法在本单不涉及（纯前端 + 本地桩）。
