# Feature Specification: Relay 003 — ChatGPT 式殼層（側欄＋Home 對話入口）與工作區不回歸

**Feature Branch**: `003-relay-shell-v5`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "針對 V5 Prototype（ChatGPT 式左側專案欄可縮成 icon rail、Home 中央對話開新專案、User 選單 Settings/Preferences/Appearance、開發頁預設收合側欄＋hover 專案名、白話狀態與下一步、Share toast、情境 chips、記住側欄／panel／寬度等小 effort 大體驗）開始 create-spec。Prototype 已盡量對齊原有前端，但 HTML 裡有些能力僅示意、實際產品已有完整實作——實作時必須一併納入，不可因 Prototype 沒做完就從範圍漏掉。需對照現有程式與對話中的 Prototype 設計。"

**Prototype 參考**: `prototypes/relay-ux-v5.html`（v5.3）

**既有能力基線**: `001-atoms-demo-harness`、`002-chat-first-vitality` 已交付之工作區／對話／建置／Preview／Code／Assets 流程

---

## 背景與產品對齊（研究摘要）

本迭代把 Relay 從「專案卡片 Dashboard → 進入工作區」改為業界主流的 **持續側欄＋中央任務面**：

1. **ChatGPT／Cursor 殼層**：左側 rail 承載歷史工作項；展開顯示名稱，收合為 icon／狀態點並靠 **hover 標籤**補足可讀性；開發時預設收合以把寬度留給對話＋Preview。
2. **Home＝新任務入口**：尚無作用中專案時，中央是品牌＋建議 chips＋composer；送出即建立專案並進入工作區（非先到卡片牆再點進）。
3. **設定以輕量 sheet 出現**：Settings／Preferences／Appearance 以浮層完成，不另開重路由；殼層偏好以**本機**記憶為主。
4. **狀態需「人話＋下一步」**：機器狀態碼（`awaiting_confirm` 等）對使用者不友善；頂欄應顯示白話標籤與可執行下一步。
5. **對外發布採入場閘門**：公布時以邀請碼或預先發放的帳號密碼入場；一組憑證＝一名使用者；登出後回到入場畫面並需重新輸入。
6. **Prototype ≠ 產品完整度**：V5 HTML 為互動稿，大量工作區行為用假資料／計時器模擬。**規格與實作必須以現有 `apps/web` 真實能力為準**，殼層重構時不得刪減或降級既有主路徑。

### Prototype 與實作對齊原則（強制）

| 類別 | 說明 |
|------|------|
| **A. 兩邊皆有（Prototype 有呈現）** | 必須以真實 API／狀態機實作，不可只做靜態 UI |
| **B. 產品已有、Prototype 僅示意或缺漏** | **仍屬本迭代實作範圍的「不回歸」**；驗收時以現有行為為底線 |
| **C. Prototype 新增、產品尚無** | 本迭代的 UX 增量，可測的新需求 |
| **D. Prototype 假資料／Demo 道具** | 規格中標明「對齊真實行為」，禁止把假 URL／假建置計時器當最終契約 |

---

## Clarifications

### Session 2026-12-16

- Q1: 舊「專案卡片」Dashboard？ → **B**：Home 為預設首屏；另保留「全部專案」次要入口／頁面。
- Q2: 側欄「New project」？ → **A**：回到 Home 並聚焦 composer（不立刻建空白專案）。
- Q3: Settings／Preferences 持久化？ → **A**：僅本機（localStorage）。
- Q4: Appearance Dark／System？ → **A**：本迭代完整交付 Light／Dark／System。
- Q5: Sign out／入場？ → **自訂**：對外公布時以**邀請碼或預先發放的帳號＋密碼**入場；僅持有憑證者可使用。**一組帳號密碼＝一名使用者**。Sign out 必須回到入場／登入畫面，要求重新輸入憑證後才能再進 Home／工作區。

---

## User Scenarios & Testing *(mandatory)*

### User Story 0 - 邀請碼／帳密入場與登出回閘門 (Priority: P1)

作為被發放憑證的評審／使用者，我必須先通過入場畫面（邀請碼，或帳號＋密碼）才能使用 Relay；登出後應回到同一類入場畫面並重新驗證。一組帳密對應我自己的專案空間，不得看到其他帳號的專案。

**Why this priority**: 對外發布的門禁；沒有它無法安全分享，Sign out 也無明確落點。

**Independent Test**: 未登入開啟根路徑只見入場畫面；正確憑證進入 Home；Sign out 後再被擋在入場畫面；錯誤憑證不得進入。

**Acceptance Scenarios**:

1. **Given** 使用者未通過入場驗證，**When** 開啟產品根路徑或受保護頁，**Then** 只看到入場／登入畫面（邀請碼與／或帳號密碼），**MUST NOT** 露出側欄專案列表或其他使用者資料。
2. **Given** 有效邀請碼或有效帳號＋密碼，**When** 提交，**Then** 進入已登入殼層（預設 Home），且後續請求以該使用者身份隔離資料。
3. **Given** 無效或空白憑證，**When** 提交，**Then** 顯示可理解錯誤且維持在入場畫面。
4. **Given** 已登入，**When** 選擇 Sign out，**Then** 工作階段結束並回到入場畫面，必須重新輸入憑證才能再進入。
5. **Given** 帳號 A 與帳號 B 各有專案，**When** 以 A 登入，**Then** 側欄與 API 僅見 A 的專案；**MUST NOT** 讀寫 B 的專案。
6. **Given** 分享連結（若產品仍提供只讀分享），**When** 未登入開啟分享，**Then** 行為需明確：要嘛允許既有只讀分享例外，要嘛要求先入場——實作須與現有分享語意一致並在文件說明；預設**不削弱**既有分享讀取若已存在，但寫入／列表仍需登入使用者身份。

---

### User Story 1 - Home 對話入口開新專案 (Priority: P1)

作為已入場的使用者，我打開 Relay 時希望直接看到中央對話與可點建議（而非專案卡片牆當唯一首屏）；輸入或選建議後送出，系統建立新專案並帶我進入該專案工作區，過程有「正在建立專案」的過渡回饋。需要瀏覽全部專案時，仍有次要「全部專案」入口。

**Why this priority**: 這是 V5 殼層的主入口；沒有它，側欄與工作區改造失去敘事起點。

**Independent Test**: 登入後從 Home 送出一句完整建置請求，應出現建立過渡，隨後落在該專案工作區且首則使用者訊息已存在；並能從次要入口打開全部專案列表。

**Acceptance Scenarios**:

1. **Given** 已入場使用者進入產品根路徑，**When** 頁面載入完成，**Then** 預設看到 ChatGPT 式 Home：側欄＋中央品牌／說明／建議 chips／composer；**MUST NOT** 以「專案卡片網格」作為唯一／預設首屏。
2. **Given** 需要總覽，**When** 使用者開啟「全部專案」次要入口，**Then** 可看到專案列表／卡片式總覽並可點進工作區（舊 Dashboard 能力以降級入口保留）。
3. **Given** Home 建議可見，**When** 點選一則 starter，**Then** 完整文案填入 composer 且可編輯；**MUST NOT** 自動送出。
4. **Given** composer 有非空白內容，**When** 送出（Enter 或送出鈕，且偏好允許 Enter 送出），**Then** 顯示「正在建立專案」過渡（含可理解的進度／skeleton），再導向該新專案工作區。
5. **Given** 新專案已建立，**When** 進入工作區，**Then** 使用者剛送出的內容出現在對話中，並進入既有意圖／構想判定流程（不得因殼層改版改回「首則強制＝構想」的舊規則）。
6. **Given** 建立專案失敗，**When** 送出結束，**Then** Home 離開過渡態並顯示可理解錯誤，composer 內容保留以便重試。

---

### User Story 2 - 可展開／收合的專案側欄與 rail hover (Priority: P1)

作為已入場使用者，我希望左側永遠能看到／切換進行中專案；在工作區為了預覽空間可把側欄縮成一排 icon／狀態點，且滑鼠（或鍵盤 focus）停在項目上時能看到**專案名稱**（及可選狀態摘要）。

**Why this priority**: 小螢幕上對話＋Preview 擁擠是明確痛點；收合若無名稱提示會導致「看不懂那一排點」。

**Independent Test**: 在工作區收合側欄後，僅靠 hover／focus 即可讀出任一專案名稱並點進該專案。

**Acceptance Scenarios**:

1. **Given** 任一已登入畫面，**When** 側欄展開，**Then** 列出目前該使用者可見專案（標題、狀態可辨識、相對更新時間或同等 meta），並標示目前作用中專案。
2. **Given** 側欄展開，**When** 點「New project」或同等入口，**Then** **回到 Home 並聚焦 composer**（不立刻建立空白專案）。
3. **Given** 工作區，**When** 側欄收合為 rail，**Then** 寬度明顯縮小（約一欄 icon），對話與 Preview 取得更多水平空間。
4. **Given** rail 模式，**When** 指標或鍵盤 focus 落在某專案項，**Then** 顯示浮動提示，**主文為專案名稱**；可附狀態白話與時間。提示不得被裁切而不可見。
5. **Given** 使用者切換收合狀態，**When** 重新整理頁面，**Then** 收合偏好被記住（本機）。
6. **Given** 窄視窗，**When** 水平空間不足，**Then** 側欄傾向 rail 或同等壓縮，**MUST NOT** 讓三欄同時無法使用主要任務（對話或 Preview 至少其一保持可操作）。

---

### User Story 3 - 工作區殼層不回歸：對話、狀態機與主面板 (Priority: P1)

作為訪客，我在新殼層的工作區內必須仍能完成既有 Demo 主路徑：多角色對話與活動步驟、構想模糊確認、範圍對齊與確認建置、建置中取消、失敗／取消後重試、即時狀態更新、Share、刪除、重新命名，以及 Preview／Code／Assets 全功能。

**Why this priority**: 使用者明確要求「Prototype 沒畫完但產品已有的能力不可在實作時漏掉」；這是評審可用性底線。

**Independent Test**: 用既有 starter 跑完「送出 →（必要時確認構想）→ 對齊 → 確認建置 → Ready → 改 Code Save → 看 Assets」；行為不得劣於改版前。

**Acceptance Scenarios**:

1. **Given** 專案已有訊息，**When** 檢視對話，**Then** 使用者訊息與 Mike／Alex／System 氣泡、活動 steps（含進行中展開）、版本標籤等既有呈現仍可用；即時事件（SSE 或同等）仍更新對話與狀態。
2. **Given** 系統判定構想模糊，**When** 需要使用者表態，**Then** 仍提供「確認以此為構想／先不要」類 CTA，並呼叫既有意圖確認能力。
3. **Given** 狀態為待確認範圍（`awaiting_confirm`），**When** Mike 已準備好對齊問題，**Then** 顯示確認開始建置的引導與主 CTA；使用者亦可在對話輸入確認語意觸發既有流程。
4. **Given** 建置中（`running`／`verifying` 等），**When** 訪客點 Cancel，**Then** 建置可取消且狀態更新為已取消（或產品既有等價狀態）。
5. **Given** `failed` 或 `cancelled`，**When** 點 Retry，**Then** 觸發既有重試並回到進行中狀態。
6. **Given** 頂欄，**When** 點擊專案標題，**Then** 可就地重新命名並持久化；Esc 取消、Enter 提交行為保持可預期。
7. **Given** Ready 專案，**When** 使用 Share，**Then** 複製的是**真實可開啟的分享連結**（既有 share token 機制），並有「已複製」成功回饋（可含連結預覽）；**MUST NOT** 使用 Prototype 假網域冒充成功。
8. **Given** 工作區主面板，**When** 切換 Preview／Code／Assets，**Then**：
   - Preview：Web／Mobile、Reload、空態文案依狀態變化；建置完成後顯示可互動預覽（既有 iframe／app 路徑）。
   - Code：檔案樹、開啟檔案、編輯、Save，Save 後預覽可更新（既有行為）。
   - Assets：類型篩選（all／image／video／audio）、真實資產列表與預覽；空篩選有空態。
9. **Given** 對話與 Preview 之間的分割線，**When** 拖曳調整，**Then** 寬度限制在合理範圍且偏好被記住。
10. **Given** 資產管線就緒狀態可知，**When** 檢視頂欄，**Then** 可顯示 assets ready／not ready 類提示（與既有一致），且不暴露機密。

---

### User Story 4 - 白話狀態、下一步與情境建議 chips (Priority: P1)

作為訪客，我希望頂欄用白話說明專案現況與「下一步做什麼」，並在輸入框上方依狀態看到不同建議 chips（對齊中＝快速回覆對齊點；Ready＝迭代建議；失敗＝重試／簡化方向）。

**Why this priority**: 高 CP 體驗；大幅降低讀狀態碼與不知道下一步的成本。

**Independent Test**: 分別打開 awaiting_confirm／running／ready／failed 專案，頂欄文案與 chips 集合可區分且主 CTA 可點。

**Acceptance Scenarios**:

1. **Given** 各機器狀態，**When** 顯示狀態 pill，**Then** 使用白話（例如「待你確認範圍」「建置中」「已完成」「建置失敗」），原始狀態碼可作輔助（title／除錯）而非唯一文案。
2. **Given** 狀態可見，**When** 閱讀「下一步」列，**Then** 出現對應該狀態的可執行指引（一句話）。
3. **Given** `awaiting_confirm` 且偏好允許 chips，**When** 檢視建議列，**Then** 提供對齊問題的快速回覆 chips，以及可觸發「確認開始建置」的 chip 或同等主按鈕。
4. **Given** `ready`，**When** chips 可見，**Then** 提供迭代向建議；點擊填入 composer 不自動送出。
5. **Given** `failed`，**When** chips 或對話區，**Then** 可快速觸發 Retry 或填入修復方向文案。
6. **Given** 使用者關閉「顯示 suggestion chips」偏好，**When** 進入上述狀態，**Then** chips 隱藏但主 CTA（如確認建置／Retry）仍可從對話或頂欄到達。

---

### User Story 5 - User 選單：Settings／Preferences／Appearance (Priority: P2)

作為已入場使用者，我可從側欄底部帳號區打開選單，進入 Settings、Preferences、Appearance 輕量面板，調整顯示名稱、語言、工作區側欄預設收合、Enter 送出、chips、建置完成自動切 Preview、主題（Light／Dark／System）與密度、預設對話寬度等；儲存後立即生效並存於本機。Sign out 結束工作階段並回到入場畫面。

**Why this priority**: Prototype 已定義資訊架構；對可控體驗重要，但次於主路徑開專案／工作區／入場閘門。

**Independent Test**: 修改「工作區側欄預設收合」與主題後重新整理仍生效；Sign out 後必須重新輸入憑證。

**Acceptance Scenarios**:

1. **Given** 側欄底部使用者區，**When** 點擊，**Then** 出現選單：Settings、Preferences、Appearance、Sign out。
2. **Given** Settings，**When** 檢視，**Then** 可編輯顯示名稱；可顯示目前登入帳號（唯讀）；可選語言；危險操作（如清空全部專案）需二次確認。
3. **Given** Preferences，**When** 切換各開關並儲存，**Then** 影響：工作區預設 rail、Enter 送出、chips 顯示、建置完成是否自動切到 Preview；偏好寫入本機。
4. **Given** Appearance，**When** 選擇 Light／Dark／System，**Then** 主題完整可用且對比可讀；可設定密度與新專案預設對話寬度。
5. **Given** 已登入，**When** 選擇 Sign out，**Then** 結束工作階段並回到入場畫面，需重新輸入邀請碼或帳密才能再進入（見 User Story 0）。

---

### User Story 6 - 失敗／草稿專案的側欄清場與每個專案記住主面板 (Priority: P2)

作為訪客，我希望在展開的側欄對失敗、已取消或空草稿專案快速 Retry／刪除，避免列表堆死專案；並希望每個專案記住我上次看的是 Preview、Code 還是 Assets。

**Why this priority**: 高 CP 維護感；與 Prototype 清場、panel 記憶一致。

**Independent Test**: 將 A 專案停在 Code、B 在 Preview；來回切換仍恢復各自面板；失敗專案可從側欄刪除。

**Acceptance Scenarios**:

1. **Given** 側欄展開且項目為 `failed`／`cancelled`，**When** hover／focus，**Then** 可見 Retry 與刪除快捷；刪除需確認且不可復原提示清楚。
2. **Given** 空草稿或明顯無進展的 draft，**When** hover，**Then** 至少可刪除。
3. **Given** 某專案上次停在 Code，**When** 離開再進入該專案，**Then** 主面板恢復 Code（若尚無記憶則預設 Preview）。
4. **Given** 建置完成且偏好開啟「自動切 Preview」，**When** 當時停在 Code／Assets，**Then** 自動切回 Preview 一次。

---

### User Story 7 - 載入、錯誤、權限與併發邊界 (Priority: P2)

作為訪客，我在慢速網路、操作衝突或開啟不屬於自己的專案時，仍能看到可理解狀態，且不會弄壞其他人的資料。

**Why this priority**: 殼層改版容易引入競態（快速切專案、重複送出）；業界殼層必須處理。

**Independent Test**: 快速連續點兩個專案；慢速下開 Home 送出；開啟無效 id——皆有穩定結果。

**Acceptance Scenarios**:

1. **Given** 專案列表或工作區載入中，**When** 資料尚未就緒，**Then** 顯示 skeleton／忙碌態，避免空白閃爍誤導「沒有專案」。
2. **Given** 訪客快速切換專案，**When** 前一個請求較慢返回，**Then** **MUST NOT** 用過期回應覆寫目前作用中專案的 UI。
3. **Given** 專案不存在或無權限，**When** 導向該 id，**Then** 可理解錯誤並可回到 Home；不得露出其他訪客資料。
4. **Given** 刪除作用中專案，**When** 成功，**Then** 導回 Home 並自側欄移除。
5. **Given** 同一專案重複點擊送出，**When** 系統忙碌，**Then** 送出控制項禁用或合併，避免重複昂貴建置（對齊既有 busy 行為）。

---

## Edge Cases

- 側欄專案數為 0：Home 仍可用；列表顯示空態文案，而非壞掉的 rail。
- 專案標題極長：展開時截斷＋tooltip；rail hover 顯示完整名稱。
- 收合側欄時開啟 User 選單／設定 sheet：選單與 tip 不得被 overflow 裁切。
- IME 組字中按 Enter：不得誤送出（既有規則保留）。
- `verifying`／`Auto-retry #N` 等過渡狀態：白話狀態需有對應或歸入「建置中」類，不得顯示空白 pill。
- 本機偏好損毀／不可寫：功能降級為預設值，不得整頁崩潰。
- Prototype 曾模擬的「2 秒後自動 Ready」：**不得**取代真實建置完成事件。
- 舊書籤若指向舊 Dashboard 路由：應導向新 Home，並另提供「全部專案」次要入口相容總覽需求。
- 工作階段過期或 Cookie 失效：下一次導向受保護頁時回到入場畫面。
- 同一瀏覽器依序登入帳號 A 再換 B：必須看不到 A 的專案列表（身份切換乾淨）。

---

## Requirements *(mandatory)*

### Functional Requirements

#### 入場與身份

- **FR-000**: 系統 MUST 提供入場閘門：支援**邀請碼**與／或**帳號＋密碼**；未通過驗證 MUST NOT 進入 Home／工作區主功能。
- **FR-000a**: 一組帳號密碼 MUST 對應單一使用者資料空間；專案列表與寫入 MUST 按該身份隔離。
- **FR-000b**: Sign out MUST 結束工作階段並回到入場畫面，要求重新輸入憑證。
- **FR-000c**: 無效憑證 MUST 顯示可理解錯誤且不得建立工作階段。

#### 殼層與導覽

- **FR-001**: 系統 MUST 提供持久左側專案側欄（展開列表／收合 rail）與中央主內容區。
- **FR-002**: 已登入根路徑 MUST **預設**呈現 Home 對話入口（建議＋composer），送出後建立專案並進入工作區。
- **FR-002a**: 系統 MUST 提供「全部專案」次要入口／頁面（卡片或列表總覽），不得作為唯一首屏。
- **FR-002b**: 側欄「New project」MUST 回到 Home 並聚焦 composer（不立刻建立空白專案）。
- **FR-003**: 工作區預設 MUST 可將側欄收合為 rail；收合狀態 MUST 可被本機記住。
- **FR-004**: Rail 上專案項 MUST 在 hover／focus 時顯示以**專案名稱**為主的提示。
- **FR-005**: 使用者 MUST 能從側欄在專案間切換，並清楚標示作用中項目。

#### 設定與偏好

- **FR-006**: 使用者 MUST 能從側欄底部開啟 Settings／Preferences／Appearance 面板並儲存偏好。
- **FR-007**: 偏好至少涵蓋：工作區側欄預設收合、Enter 送出、suggestion chips、建置完成自動 Preview、主題（Light／Dark／System）、密度、預設對話寬度、顯示名稱（及語言若提供）；偏好 MUST 持久化於本機。
- **FR-008**: Share 成功 MUST 提供明確回饋，且連結 MUST 為真實分享機制。

#### 狀態與建議

- **FR-009**: 頂欄 MUST 顯示白話狀態與「下一步」指引。
- **FR-010**: Suggestion chips MUST 依專案狀態切換文案集合（對齊／Ready／失敗等），並可被偏好關閉。

#### 既有能力不回歸（產品已有＝本迭代仍必須）

- **FR-011**: 系統 MUST 保留多角色訊息呈現與活動 steps（含即時更新）。
- **FR-012**: 系統 MUST 保留構想意圖確認（模糊構想 CTA）與範圍確認後建置的主路徑。
- **FR-013**: 系統 MUST 保留 Cancel、Retry、刪除專案、重新命名。
- **FR-014**: 系統 MUST 保留 Preview（含裝置切換與 Reload）、Code（檔案樹＋編輯＋Save）、Assets（篩選與真實檔案）。
- **FR-015**: 系統 MUST 保留對話／Preview 分割寬度調整與記憶。
- **FR-016**: 系統 MUST 保留 starter 建議內容與「點選僅填入、使用者送出」行為（Home 與空專案空白態語意一致）。
- **FR-017**: 系統 MUST 保留使用者資料隔離與既有分享讀取模式之安全邊界（分享例外若保留須文件化）。
- **FR-018**: 開新專案過渡態 MUST 在成功或失敗時結束，不得永久卡住。

#### Appearance

- **FR-019**: Appearance MUST 完整提供 Light／Dark／System，且各主題下主要文字與控制項對比可讀。
- **FR-020**: 清空全部專案等危險操作 MUST 二次確認；Sign out 行為以 FR-000b 為準。

### Key Entities

- **入場憑證（AccessCredential）**: 邀請碼，或帳號＋密碼；一組帳密對應一名使用者。
- **使用者工作階段（Session）**: 通過入場後的有效狀態；登出或失效後需重新入場。
- **專案（Project）**: id、標題、狀態、更新時間、分享 token、資產管線就緒與否、所屬使用者。
- **訊息（Message）**: 角色（user／mike／alex／system）、本文、活動步驟資料、時間。
- **殼層偏好（ShellPreferences）**: 側欄收合、主題、chips、Enter 送出、自動 Preview、對話寬度、每專案上次主面板等（本機持久化）。
- **使用者呈現（UserProfile）**: 顯示名稱、登入帳號識別等。

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 持有有效憑證的新使用者，從打開產品（含入場）到送出第一個建置請求，可在 **2 分鐘內**完成（含理解 Home 建議），無需先學習舊 Dashboard。
- **SC-001a**: 未持憑證者 **100%** 無法進入 Home／工作區主功能；Sign out 後 **100%** 需重新入場。
- **SC-002**: 在工作區收合側欄後，使用者能在 **3 秒內**透過 hover／focus 正確辨識並點開目標專案（抽樣≥5 個專案名稱）。
- **SC-003**: 改版後，既有主路徑（建議→對齊→建置→Preview 互動→Code Save→Assets 可見）**100%** 可手動跑通，無功能缺失於 FR-011～FR-017。
- **SC-004**: 狀態為 awaiting_confirm／failed 時，**≥90%** 試用者能在不說明文件的情況下指出「下一步該點哪裡」（白話狀態＋CTA／chips）。
- **SC-005**: Share 後 **100%** 出現成功回饋，且貼上的連結可開啟對應分享內容（非 Prototype 假網域）。
- **SC-006**: 重新整理後，側欄收合狀態與每專案主面板記憶仍正確的比例 **≥95%**（本機偏好可寫前提下）。
- **SC-007**: 快速連續切換專案 10 次，**0 次**出現明顯「顯示成另一個專案內容」的錯位（過期回應覆寫）。
- **SC-008**: 以帳號 A 建立專案後改登帳號 B，B 的側欄 **0** 筆顯示 A 的專案。

---

## Scope Boundaries

### In Scope

- 以 V5 Prototype 為目標體驗的產品殼層（Home、側欄／rail、設定 sheet、狀態白話、情境 chips、過渡與記憶）。
- 將現有工作區能力搬進新殼層並完成不回歸。
- 本機偏好與輕量設定 UX；完整 Light／Dark／System。
- **對外發布用入場閘門**（邀請碼與／或預發帳密）、一憑證一使用者隔離、Sign out 回入場畫面。
- 「全部專案」次要總覽入口。

### Out of Scope

- 重寫 Agent／Cursor 建置管線、Higgsfield 產圖協定本身（沿用 001／002）。
- 自助註冊、OAuth／SSO、忘記密碼流程、計費、多人協作／團隊角色模型（本輪是預發憑證，不是開放註冊產品）。
- 行動 App 原生殼；本迭代以 Web 為準。
- 將 Prototype 的假計時器建置、假 share 網域當作後端契約。

---

## Assumptions

- 營運者會預先發放有限組邀請碼或帳密；憑證清單由部署／設定管理，使用者不能自助註冊。
- 入場通過後，專案歸屬綁定該使用者身份（可延續或取代既有 visitor 隔離模型，但語意上「一帳號一空間」）。
- 殼層偏好僅本機；換裝置不保證同步。
- Home 為預設首屏；「全部專案」為次要入口保留總覽。
- 側欄 New project＝回 Home 聚焦輸入。
- 002 的「Agent 判定構想、starter 點選不自動送出」原則繼續有效。
- 業界預設：收合 rail 必須有名稱揭示；工作區預設收合、Home 預設展開。
- 既有 share 只讀連結若保留，視為入場規則的明確例外並文件化。

---

## Dependencies

- 既有專案 CRUD、訊息、SSE、intent confirm、cancel／retry、files、preview、assets、share API。
- `prototypes/relay-ux-v5.html` 作為 UX 對齊參考（非行為唯一真相）。
- 002 規格中的 starter 集合與空態文案原則。
- 部署時可配置的邀請碼／帳密清單（或同等密鑰來源）。

---

## 附錄：產品已有但 Prototype 未完整實作——實作清單（不回歸）

實作與 QA 時逐項勾選（對應 FR-011～FR-017）：

1. SSE／即時事件更新訊息與狀態（含 auto-retry 提示）
2. 構想模糊：`intent/confirm` 雙 CTA
3. 範圍對齊完成後的「確認開始建置」與對話確認語意
4. Cancel／Retry API 行為與按鈕顯隱
5. 標題就地編輯持久化
6. Share＝真實 `share_token` URL＋成功回饋
7. Preview：真實 preview-html／app、Web／Mobile、Reload、依狀態空態
8. Code：FileTree、讀寫檔、Save 後預覽更新
9. Assets：真實列表、類型篩選、檔案預覽、mock 標示（若有）
10. 對話／Preview 分割線拖曳＋記憶
11. FormattedMessage／活動 steps 時間序與 live 展開邏輯
12. assets pipeline ready 徽章
13. IME 組字不誤送、busy 禁用送出
14. 刪除專案後回到列表／Home
15. 使用者隔離與無權限／不存在專案錯誤處理
16. 入場閘門（邀請碼／帳密）、Sign out 回登入、一帳號一專案空間
