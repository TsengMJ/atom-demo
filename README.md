# Relay — Atoms Demo（ROOT 全栈笔试）

**構想 → 對話對齊 → 實現 → Preview。**  
視覺素材走免費網路圖／影片（或 SVG／程式生成），不再使用 Higgsfield。實現層支援自動重試；每專案 Express 獨立埠，Preview `/backend` 不會互撞。

---

## 笔试提交（结果回收）

| 项 | 链接 |
|---|---|
| **可测试 Demo** | https://atom-demo.youyusi.trade |
| **代码（GitHub，public）** | https://github.com/TsengMJ/atom-demo |
| **笔试文档副本** | 仓库内 [`【请创建副本后使用】ROOT 全栈岗位笔试——XXX.md`](./【请创建副本后使用】ROOT%20全栈岗位笔试——XXX.md)（请再同步飞书并开评论权限发给 HR） |

**建议评测路径：** New project → 输入构想或点 starter → Confirm scope → Preview 可互动；可切 Code／Assets；Share 复制只读链接。

可选邀请码（若线上已配置）：`ROOT-DEMO`。

---

## 实现思路与关键取舍

- **垂直切片优先**：先打通「新建 → 确认范围 → 实现 → Preview」主路径，再叠 ChatGPT 式壳层与访问控制。
- **实现层用 Cursor Agent CLI**：本机已登录即可跑；支持自动重试与 mock，便于离线 UI 演示。
- **持久化**：项目／会话／产物落盘；Share 用 token 只读预览。
- **预览隔离**：每项目独立 backend 埠；blob Preview 与 live Vite 重建可控。
- **刻意不做**：自助注册／OAuth、Publish／stage rail、正式分散式限流——笔试时间内优先「可体验、可交付」。

### 做了／没做

| 做了 | 没做（刻意） |
|------|-------------|
| Confirm gate、Mike／Alex 时间轴、意图判定 | Publish／stage rail |
| 实现自动重试、web／code 媒体计划、Preview／Code／Assets、每专案 backend 埠 | Assets 上传必做；Higgsfield |
| ChatGPT 式 Home／rail／设定、邀请码或帐密入场 | 自助注册／OAuth／SSO |
| Owner／Share 存取、blob Preview 隔离、IP 速率／并发上限 | 正式帐号体系／分散式限流 |

### 若继续投入（优先级）

1. Work-claim／fencing：硬化 confirm／resume／retry／cancel 竞态（见 `specs/004-work-claim-fencing/`）
2. 更稳 Preview：减少 rebuild 风暴、失败可解释性
3. 多人协作与真正帐号体系
4. Publish／部署产物

---

## AI 工具账单（加分项）

主力：**Cursor** 订阅。账单截图如下（Invoices，状态均为 Paid）。

累计已付约：**NT$33,999 + $1,536**（约合 **$200+/月** 量级；含 Ultra／高用量周期，例如单笔 NT$33,009、$200、$192、$60 等）。

![Cursor Invoices](./docs/cursor-invoices.png)

---

## 本地启动

```bash
cp .env.example .env
# 本机已登入 Cursor 时直接呼叫 `agent` CLI（不必配 CURSOR_API_KEY）
# 离线 UI demo 才设 RELAY_MOCK_CURSOR=1；略过下载改 SVG：RELAY_MOCK_MEDIA=1
pnpm install
make up          # 一次启动 web + tunnel；若埠／服务已占用会先停再启
# make down
# make logs
```

- 本机：`https://localhost:3000`（自签凭证；`pnpm dev` 已开 HTTPS）
- 远端：`https://atom-demo.youyusi.trade`（Tunnel；见 `docs/deploy-tunnel.md`）

### 入场凭证（选用）

设定 `RELAY_AUTH_USERS`（JSON 阵列）后启用登入闸门；未设定时维持本机 visitor 模式。

```bash
RELAY_AUTH_USERS='[
  {"id":"u_alice","username":"alice","password":"pass-a","displayName":"Alice"},
  {"id":"u_bob","username":"bob","password":"pass-b","displayName":"Bob"},
  {"id":"u_invite","inviteCode":"ROOT-DEMO","displayName":"Invitee"}
]'
# RELAY_AUTH_SECRET=change-me
# RELAY_AUTH_SALT=change-me
```

- 未登入造访 `/`、`/projects`、`/projects/[id]` → 导向 `/login`
- **Share 例外**：未登入仍可开 `/api/share/:token` 只读预览

### 媒体管线

建置前依 starter 写入 `assets/MEDIA_PLAN.json` 并下载免费静态图；失败则 SVG／程式占位。`GET /api/ops/asset-pipeline` 的 `provider` 为 `web`。

可选：`RELAY_MOCK_FAIL_FIRST=1` 观察自动重试。

## Spec

- `specs/001-atoms-demo-harness/`
- `specs/002-chat-first-vitality/`
- `specs/003-relay-shell-v5/`
