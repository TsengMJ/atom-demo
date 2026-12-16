# A/B quality report

- Idea: 幫我做一個賣車／車商服務 Landing Page：hero、三個服務賣點、可提交賞車諮詢的 CTA；名單要能留存。
- Base: https://127.0.0.1:3000
- When: 2026-12-16T13:21:51.020Z
- Clarify answer (fixed): 品牌深綠＋暖橘、社會證明、車款圖、姓名電話留言、可再查看名單 →「確認開始建置」

## Heuristic score (0–20)

| Variant | Status | Total /20 | Research | Structure | Media | Persist | Polish | Gate pass | projectId |
|---------|--------|-----------|----------|-----------|-------|---------|--------|-----------|-----------|
| control | ready | **20** | 4 | 5 | 4 | 4 | 3 | yes | `01M9ZE6K02FBWCQT7YKCPAHP7X` |
| gate | ready | **20** | 4 | 5 | 4 | 4 | 3 | yes | `01M9ZEHD39WGKXM3PR0P0CA4YZ` |
| scope | ready | **20** | 4 | 5 | 4 | 4 | 3 | yes | `01M9ZEZMF0KNW1SR06FKNX485S` |
| scaffold | ready | **20** | 4 | 5 | 4 | 4 | 3 | yes | `01M9ZFG2KPVC60AEP88EFFAQ1G` |
| process | ready | **20** | 4 | 5 | 4 | 4 | 3 | yes | `01M9ZFWTYHRR40NSZ8C25C7MGY` |

Heuristic is **saturated** on this landing idea (all arms max). Historical pre-research landing scored **16/20** with **research=0** (`output/ab-quality/historical-landing.json`) — so the research prompt alone already moved the baseline.

## Secondary metrics (what actually differed)

| Variant | App.tsx B | styles B | research B | preview.html B | sections | video | custom fonts | research URLs | gate remediated |
|---------|-----------|----------|------------|----------------|----------|-------|--------------|---------------|-----------------|
| **scope** | **13217** | **10315** | 3187 | **21549** | 5 | yes | **yes** | 4 | no |
| control | 11450 | 8855 | 3105 | 17012 | 4 | yes | no | 4 | — |
| process | 9966 | 8638 | **3561** | 19620 | 4 | yes | no | **5** | — |
| gate | 10556 | 8366 | 3139 | 17168 | 5 | yes | no | 4 | **no** (already passed) |
| scaffold | **8224** | 8301 | 3200 | 15937 | 5 | yes | yes (from seed) | 4 | — |

`scope.md` Build under **scope** arm listed thick shippable bullets (首屏／導覽／≥3 內容區／影像／狀態／頁尾／社會證明／名單可查) — visibly denser than control’s shorter MVP list.

## Verdict by lever

| Lever | Helped? | Evidence |
|-------|---------|----------|
| **1. gate** | **弱／未觸發** | 本輪 control 已滿分流，gate 未跑 remediation；成品略小於 control。對「已夠好」的 run 無增益；對 research=0 的歷史案才可能有用。 |
| **2. scope** | **有，最明顯** | 最大 App／CSS／preview；有自訂字體；scope Build 最完整。 |
| **3. scaffold** | **不明顯／可能負向** | App 最小；雖有骨架字體與 5 sections，整體碼量與 preview 都低於 control — 像停在「改骨架」而非加厚。 |
| **4. process** | **部分有** | research 最長、URL 最多、preview 第二大；最終 React App 沒贏過 scope／control（時間可能仍偏 wave1）。 |

## Recommendation

1. **採納 scope 加厚**（預設 Build／對齊問題改「上線完整度」）— 本實驗唯一清晰正增益。  
2. **保留 research-first**（歷史 vs 本輪 control 已證明）。  
3. **gate** 可留作安全網，但門檻要再抬高（否則常不觸發）；或改「未過則不標 ready」。  
4. **scaffold** 不要直接當預設起點；若要用，改成「參考樣板／禁止簡化」並強制加厚，或只提供 CSS／區塊註解而非完整可跑薄 App。  
5. **process** 可保留「先厚 preview」指示；若要穩贏，需更硬的 wave1 驗收（例如 preview 字節／區塊數）再進 React。

## Artifacts

- Per-arm JSON: `output/ab-quality/{control,gate,scope,scaffold,process}.json`
- Run log: `output/ab-quality/run.log`
- Scorer: `scripts/ab-quality-score.mjs`
- Runner: `scripts/ab-quality-run.mjs`
- Variant flag: `POST /api/projects` body `{ "abVariant": "scope" }` → `project.ab_variant`
