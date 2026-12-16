# Cloudflare Tunnel 部署（Mac Mini）

把本機 Relay（`http://127.0.0.1:3000`）用 HTTPS 公開網域給評審連。

本機已安裝：`cloudflared`（Homebrew）。

**目前 Tunnel ID（Dashboard 建立）:** `00438c9f-9737-48cc-9621-2043212e6b4c`  
**Public hostname:** `https://atom-demo.youyusi.trade` → **`https://localhost:3000`**

本機 Next 已用專案自簽憑證提供 HTTPS（`pnpm --filter @relay/web dev`）。  
Cloudflare connector 預設會驗證 origin 憑證；自簽必須在該 Public Hostname 開啟：

**Additional application settings → TLS → No TLS Verify = On**

（訪客仍走公開 HTTPS；此開關只略過「本機自簽」檢查，不是改回 http。）

---

## 路徑 A（建議）：Dashboard 建立的 Tunnel + Token

Dashboard 建的 tunnel 通常用 **connector token**，不必本機 `tunnel login`／手寫 credentials json。

### 1. 在 Dashboard 加 Public Hostname

1. 打開 [Zero Trust → Networks → Tunnels](https://one.dash.cloudflare.com/)
2. 點進你的 tunnel（ID `00438c9f-…`）
3. **Published application routes** / **Public Hostname** → Add：
   - **Subdomain**：例如 `relay`（或你想要的）
   - **Domain**：選你掛在 Cloudflare 的 zone
   - **Service type**：`HTTP`
   - **URL**：`localhost:3000`（或 `127.0.0.1:3000`）
4. Save

記住完整網址，例如 `https://relay.你的網域.com`。

### 2. 拿 Install Token 並在本機跑 connector

同一 tunnel 頁面 → **Configure** / **Install connector**（或建立時那一步）：

會看到類似：

```bash
cloudflared tunnel run --token eyJ...很長一串...
```

在本機執行（**token 勿提交 git、勿貼進 PR**）：

```bash
# 先確認 Relay 已在 3000
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000

cloudflared tunnel run --token '<從 Dashboard 複製的 TOKEN>'
```

看到 connector Connected 後，用瀏覽器開你設的 `https://…` 走 New project → Confirm → Preview。

### 3. 常駐（可選）

```bash
sudo cloudflared service install '<TOKEN>'
sudo launchctl start com.cloudflare.cloudflared
# 或：brew services — 僅在你改用 config.yml 管理時較適用
```

---

## 路徑 B：本機 config.yml（有 credentials 檔時）

若 Dashboard 有下載 `00438c9f-9737-48cc-9621-2043212e6b4c.json`，放到 `~/.cloudflared/`，再寫：

```yaml
# ~/.cloudflared/config.yml
tunnel: 00438c9f-9737-48cc-9621-2043212e6b4c
credentials-file: /Users/<你>/.cloudflared/00438c9f-9737-48cc-9621-2043212e6b4c.json

ingress:
  - hostname: relay.你的網域.com
    service: http://127.0.0.1:3000
  - service: http_status:404
```

```bash
cloudflared tunnel run 00438c9f-9737-48cc-9621-2043212e6b4c
```

---

## 每次對外 checklist

1. Relay 起來：`pnpm --filter @relay/web dev` 或 `./scripts/start-relay.sh`
2. `cloudflared tunnel run --token '…'`（或 service 常駐）
3. 開 HTTPS 網址驗證主路徑

## 臨時連結（沒網域時）

```bash
cloudflared tunnel --url http://127.0.0.1:3000
```

會印 `https://xxxx.trycloudflare.com`（重啟會變）。

## 注意

- Tunnel 只轉發 HTTP；金鑰只留 `.env`。
- 502：多半是本機 3000 沒開，或 Public Hostname 的 service URL 寫錯。
- Token／credentials json 視為秘密，不要進 repo。
