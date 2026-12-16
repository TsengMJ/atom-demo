import { detectIdeaKind } from "./clarify";
import { viteReactScaffold } from "./vite-react-scaffold";
import { nodeBackendScaffold } from "./node-backend-scaffold";

/**
 * Rich category-aware starting skeleton for A/B variant `scaffold`.
 * Agents should replace copy / wire data — not strip down to a form card.
 */
export function richProductScaffold(params: {
  idea: string;
  projectId: string;
  title?: string;
}): Record<string, string> {
  const base = viteReactScaffold(params);
  const backend = nodeBackendScaffold(params);
  const kind = detectIdeaKind(params.idea);
  const title = (params.title || params.idea.slice(0, 40) || "Product").replace(/"/g, '\\"');
  const titleJson = JSON.stringify(title);
  const ideaJson = JSON.stringify(params.idea.replace(/\n/g, " ").trim());

  const app =
    kind === "ecommerce"
      ? richEcommerceApp(titleJson, ideaJson)
      : kind === "portfolio"
        ? richPortfolioApp(titleJson, ideaJson)
        : kind === "booking"
          ? richBookingApp(titleJson, ideaJson)
          : richLandingApp(titleJson, ideaJson);

  const preview =
    kind === "ecommerce"
      ? richPreviewShell(title, "store")
      : kind === "portfolio"
        ? richPreviewShell(title, "portfolio")
        : kind === "booking"
          ? richPreviewShell(title, "booking")
          : richPreviewShell(title, "landing");

  return {
    ...base,
    ...backend,
    "frontend/src/App.tsx": app,
    "frontend/src/styles.css": richStyles(),
    "preview.html": preview,
    "backend/src/server.mjs": richBackendServer(titleJson, ideaJson, kind),
  };
}

function richStyles(): string {
  return `@import url("https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;700&family=Outfit:wght@400;500;600;700&display=swap");
:root {
  --ink: #12110f;
  --muted: #5c574e;
  --paper: #f3efe6;
  --card: #fffcf7;
  --line: rgba(18, 17, 15, 0.12);
  --accent: #0f3d2e;
  --accent-2: #c45c26;
  color: var(--ink);
  background: var(--paper);
  font-family: Outfit, ui-sans-serif, system-ui, sans-serif;
  line-height: 1.5;
}
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; }
h1, h2, h3 { font-family: Fraunces, Georgia, serif; letter-spacing: -0.02em; }
a { color: inherit; }
button, input, textarea, select { font: inherit; }
.site-nav {
  display: flex; justify-content: space-between; align-items: center;
  padding: 18px 6vw; position: sticky; top: 0; z-index: 10;
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  backdrop-filter: blur(10px); border-bottom: 1px solid var(--line);
}
.site-nav a { margin-left: 18px; font-size: 14px; text-decoration: none; opacity: 0.8; }
.hero {
  min-height: 78vh; display: grid; align-items: end;
  padding: 8vh 6vw 10vh; position: relative; overflow: hidden;
  color: #fff; background: #1a1916;
}
.hero img, .hero video {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; opacity: 0.55;
}
.hero .veil {
  position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(0,0,0,.25), rgba(0,0,0,.72));
}
.hero .copy { position: relative; max-width: 40rem; }
.hero h1 { font-size: clamp(2.4rem, 6vw, 4.2rem); margin: 0 0 12px; }
.hero p { margin: 0 0 22px; font-size: 1.05rem; opacity: 0.92; }
.btn {
  display: inline-flex; align-items: center; gap: 8px;
  border: 0; border-radius: 999px; padding: 12px 18px;
  background: var(--accent-2); color: #fff; font-weight: 600; cursor: pointer;
}
.btn.secondary { background: transparent; border: 1px solid rgba(255,255,255,.55); }
.section { padding: 72px 6vw; }
.section h2 { font-size: clamp(1.6rem, 3vw, 2.2rem); margin: 0 0 10px; }
.section .lead { color: var(--muted); max-width: 36rem; margin: 0 0 28px; }
.grid-3 { display: grid; gap: 18px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.card {
  background: var(--card); border: 1px solid var(--line); border-radius: 18px;
  padding: 18px; overflow: hidden;
}
.card img { width: 100%; height: 160px; object-fit: cover; border-radius: 12px; display: block; margin-bottom: 12px; }
.proof {
  display: flex; flex-wrap: wrap; gap: 28px; padding: 28px 6vw;
  border-block: 1px solid var(--line); background: #ebe4d6;
}
.proof strong { display: block; font-size: 1.5rem; font-family: Fraunces, Georgia, serif; }
.form-panel {
  display: grid; gap: 12px; max-width: 420px;
  background: var(--card); border: 1px solid var(--line);
  border-radius: 18px; padding: 20px;
}
.form-panel input, .form-panel textarea, .form-panel select {
  width: 100%; padding: 11px 12px; border-radius: 12px; border: 1px solid var(--line);
  background: #fff;
}
.site-footer { padding: 40px 6vw 56px; color: var(--muted); font-size: 14px; border-top: 1px solid var(--line); }
.msg { font-size: 13px; color: var(--muted); min-height: 1.2em; }
.msg.ok { color: var(--accent); }
.msg.err { color: #9b1c1c; }
@keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
.hero .copy, .card { animation: rise .7s ease both; }
@media (prefers-reduced-motion: reduce) {
  .hero .copy, .card { animation: none; }
}
`;
}

function richLandingApp(titleJson: string, ideaJson: string): string {
  return `import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "./lib/api";

const TITLE = ${titleJson};
const IDEA = ${ideaJson};

type Lead = { id: string; text: string; createdAt: string; payload?: Record<string, string> };

function asset(name: string) {
  return \`\${import.meta.env.BASE_URL}assets/\${name}\`;
}

export default function App() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [leads, setLeads] = useState<Lead[]>([]);
  const [msg, setMsg] = useState<{ kind: "ok" | "err" | ""; text: string }>({ kind: "", text: "" });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const remote = await apiFetch<{ items?: Lead[] }>("api/items");
        if (!cancelled) setLeads(remote.items || []);
      } catch {
        /* backend may still boot */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setMsg({ kind: "err", text: "請填姓名與電話" });
      return;
    }
    setMsg({ kind: "", text: "" });
    try {
      const item = await apiFetch<Lead>("api/items", {
        method: "POST",
        body: JSON.stringify({ text: \`\${name} · \${phone}\`, name, phone, note, kind: "lead" }),
      });
      setLeads((prev) => [item, ...prev]);
      setName(""); setPhone(""); setNote("");
      setMsg({ kind: "ok", text: "已收到，我們會盡快聯絡你。" });
    } catch {
      setMsg({ kind: "err", text: "送出失敗，請稍後再試。" });
    }
  }

  return (
    <div>
      <header className="site-nav">
        <strong>{TITLE}</strong>
        <nav>
          <a href="#services">服務</a>
          <a href="#fleet">精選</a>
          <a href="#cta">諮詢</a>
        </nav>
      </header>

      <section className="hero">
        <img src={asset("hero.jpg")} alt="" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
        <div className="veil" />
        <div className="copy">
          <h1>{TITLE}</h1>
          <p>{IDEA}</p>
          <a className="btn" href="#cta">預約諮詢</a>
          {" "}
          <a className="btn secondary" href="#services">了解服務</a>
        </div>
      </section>

      <div className="proof">
        <div><strong>12+</strong><span>年服務經驗</span></div>
        <div><strong>2.4k</strong><span>滿意車主</span></div>
        <div><strong>48h</strong><span>內專人回覆</span></div>
      </div>

      <section className="section" id="services">
        <h2>三大服務</h2>
        <p className="lead">對齊真實車商落地頁的資訊密度：清楚賣點，而不是三張空白卡。</p>
        <div className="grid-3">
          {[
            ["新車選配", "依預算與用途推薦車款與配備。"],
            ["認證中古", "履歷透明、重點檢查後再交付。"],
            ["保養維修", "原廠零件與預約進廠時段。"],
          ].map(([t, d]) => (
            <article className="card" key={t}>
              <h3 style={{ marginTop: 0 }}>{t}</h3>
              <p style={{ color: "var(--muted)", marginBottom: 0 }}>{d}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section" id="fleet" style={{ paddingTop: 0 }}>
        <h2>精選車款</h2>
        <p className="lead">影像來自 assets／；點選可帶入諮詢偏好。</p>
        <div className="grid-3">
          {["fleet-1.jpg", "fleet-2.jpg", "fleet-3.jpg"].map((f, i) => (
            <button
              key={f}
              type="button"
              className="card"
              style={{ textAlign: "left", cursor: "pointer" }}
              onClick={() => setNote((n) => n || \`想了解車款 #\${i + 1}\`)}
            >
              <img src={asset(f)} alt="" />
              <strong>示範車款 {i + 1}</strong>
            </button>
          ))}
        </div>
      </section>

      <section className="section" id="cta">
        <h2>賞車／諮詢</h2>
        <p className="lead">送出後寫入後端；下方可再查看名單（示範用）。</p>
        <form className="form-panel" onSubmit={(e) => void submit(e)}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="姓名" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="電話" />
          <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="需求／偏好車款" rows={3} />
          <button className="btn" type="submit">送出諮詢</button>
          <p className={\`msg \${msg.kind}\`}>{msg.text || (loading ? "載入既有名單…" : " ")}</p>
        </form>
        <ul style={{ marginTop: 20, paddingLeft: 18, color: "var(--muted)" }}>
          {leads.length === 0 && !loading ? <li>尚無諮詢（空狀態）</li> : null}
          {leads.map((l) => (
            <li key={l.id}>{l.text}</li>
          ))}
        </ul>
      </section>

      <footer className="site-footer">
        <div>{TITLE} · 示範產品頁</div>
        <div>營業時間 10:00–20:00 · 諮詢僅作產品示範</div>
      </footer>
    </div>
  );
}
`;
}

function richEcommerceApp(titleJson: string, ideaJson: string): string {
  return `import { useEffect, useState } from "react";
import { apiFetch } from "./lib/api";
const TITLE = ${titleJson};
const IDEA = ${ideaJson};
type Item = { id: string; text: string; createdAt: string };
function asset(name: string) { return \`\${import.meta.env.BASE_URL}assets/\${name}\`; }
export default function App() {
  const [cart, setCart] = useState<Item[]>([]);
  const [msg, setMsg] = useState("");
  useEffect(() => { void apiFetch<{ items?: Item[] }>("api/items").then((r) => setCart(r.items || [])).catch(() => undefined); }, []);
  async function add(name: string, price: number) {
    try {
      const item = await apiFetch<Item>("api/items", { method: "POST", body: JSON.stringify({ text: \`\${name} · $\${price}\`, name, price, kind: "cart" }) });
      setCart((c) => [item, ...c]);
      setMsg("已加入購物車");
    } catch { setMsg("加入失敗"); }
  }
  const products = [
    { name: "旗艦機 A", price: 899, img: "product-1.jpg" },
    { name: "旗艦機 B", price: 799, img: "product-2.jpg" },
    { name: "配件組", price: 129, img: "product-3.jpg" },
  ];
  return (
    <div>
      <header className="site-nav"><strong>{TITLE}</strong><nav><a href="#products">商品</a><a href="#cart">購物車</a></nav></header>
      <section className="hero"><img src={asset("hero.jpg")} alt="" /><div className="veil" /><div className="copy"><h1>{TITLE}</h1><p>{IDEA}</p><a className="btn" href="#products">選購</a></div></section>
      <section className="section" id="products"><h2>商品</h2><div className="grid-3">{products.map((p) => (<article className="card" key={p.name}><img src={asset(p.img)} alt="" /><strong>{p.name}</strong><div>$ {p.price}</div><button className="btn" type="button" onClick={() => void add(p.name, p.price)}>加入購物車</button></article>))}</div></section>
      <section className="section" id="cart"><h2>購物車／訂單</h2><p className="msg ok">{msg}</p><ul>{cart.length ? cart.map((c) => <li key={c.id}>{c.text}</li>) : <li>購物車是空的</li>}</ul></section>
      <footer className="site-footer">{TITLE}</footer>
    </div>
  );
}
`;
}

function richPortfolioApp(titleJson: string, ideaJson: string): string {
  return `import { useEffect, useState } from "react";
import { apiFetch } from "./lib/api";
const TITLE = ${titleJson};
const IDEA = ${ideaJson};
type Item = { id: string; text: string; createdAt: string };
function asset(name: string) { return \`\${import.meta.env.BASE_URL}assets/\${name}\`; }
export default function App() {
  const [works, setWorks] = useState<Item[]>([]);
  const [title, setTitle] = useState("");
  useEffect(() => { void apiFetch<{ items?: Item[] }>("api/items").then((r) => setWorks(r.items || [])).catch(() => undefined); }, []);
  async function add() {
    if (!title.trim()) return;
    const item = await apiFetch<Item>("api/items", { method: "POST", body: JSON.stringify({ text: title, kind: "work" }) });
    setWorks((w) => [item, ...w]); setTitle("");
  }
  return (
    <div>
      <header className="site-nav"><strong>{TITLE}</strong><nav><a href="#work">作品</a><a href="#about">關於</a></nav></header>
      <section className="hero"><img src={asset("hero.jpg")} alt="" /><div className="veil" /><div className="copy"><h1>{TITLE}</h1><p>{IDEA}</p></div></section>
      <section className="section" id="work"><h2>作品牆</h2><div className="grid-3">{["work-1.jpg","work-2.jpg","work-3.jpg"].map((f,i)=>(<article className="card" key={f}><img src={asset(f)} alt="" /><strong>作品 {i+1}</strong></article>))}</div>
        <div className="form-panel" style={{marginTop:24}}><input value={title} onChange={(e)=>setTitle(e.target.value)} placeholder="新增作品標題"/><button className="btn" type="button" onClick={()=>void add()}>新增</button></div>
        <ul>{works.map(w=> <li key={w.id}>{w.text}</li>)}</ul>
      </section>
      <section className="section" id="about"><h2>關於</h2><p className="lead">簡介與聯絡可在此延伸。</p></section>
      <footer className="site-footer">{TITLE}</footer>
    </div>
  );
}
`;
}

function richBookingApp(titleJson: string, ideaJson: string): string {
  return `import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "./lib/api";
const TITLE = ${titleJson};
const IDEA = ${ideaJson};
type Item = { id: string; text: string; createdAt: string };
function asset(name: string) { return \`\${import.meta.env.BASE_URL}assets/\${name}\`; }
export default function App() {
  const [rows, setRows] = useState<Item[]>([]);
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { void apiFetch<{ items?: Item[] }>("api/items").then((r) => setRows(r.items || [])).catch(() => undefined); }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !when.trim()) { setMsg("請填姓名與時段"); return; }
    const item = await apiFetch<Item>("api/items", { method: "POST", body: JSON.stringify({ text: \`\${name} @ \${when}\`, name, when, kind: "booking" }) });
    setRows((r) => [item, ...r]); setMsg("預約已送出"); setName(""); setWhen("");
  }
  return (
    <div>
      <header className="site-nav"><strong>{TITLE}</strong><nav><a href="#book">預約</a></nav></header>
      <section className="hero"><img src={asset("hero.jpg")} alt="" /><div className="veil" /><div className="copy"><h1>{TITLE}</h1><p>{IDEA}</p><a className="btn" href="#book">立即預約</a></div></section>
      <section className="section" id="book"><h2>預約</h2>
        <form className="form-panel" onSubmit={(e)=>void submit(e)}>
          <input value={name} onChange={(e)=>setName(e.target.value)} placeholder="姓名"/>
          <input value={when} onChange={(e)=>setWhen(e.target.value)} placeholder="希望時段"/>
          <button className="btn" type="submit">送出</button>
          <p className="msg">{msg}</p>
        </form>
        <ul>{rows.length ? rows.map(r=> <li key={r.id}>{r.text}</li>) : <li>尚無預約</li>}</ul>
      </section>
      <footer className="site-footer">{TITLE}</footer>
    </div>
  );
}
`;
}

function richPreviewShell(title: string, kind: string): string {
  const safe = title.replace(/</g, "");
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${safe}</title>
<style>
@import url("https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,700&family=Outfit:wght@400;600&display=swap");
body{margin:0;font-family:Outfit,system-ui,sans-serif;background:#f3efe6;color:#12110f}
.hero{min-height:70vh;display:grid;align-items:end;padding:8vh 6vw;background:#1a1916;color:#fff;position:relative;overflow:hidden}
.hero img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.5}
.hero .veil{position:absolute;inset:0;background:linear-gradient(180deg,transparent,rgba(0,0,0,.75))}
.hero .copy{position:relative;max-width:36rem}
h1{font-family:Fraunces,Georgia,serif;font-size:clamp(2rem,5vw,3.4rem);margin:0 0 10px}
.section{padding:48px 6vw}.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
.card{background:#fffcf7;border:1px solid rgba(0,0,0,.1);border-radius:16px;padding:16px}
</style></head><body>
<section class="hero"><img src="assets/hero.jpg" alt=""/><div class="veil"></div><div class="copy"><h1>${safe}</h1><p>Rich ${kind} prototype — replace with idea-specific copy; keep density.</p></div></section>
<section class="section"><div class="grid"><div class="card">區塊一</div><div class="card">區塊二</div><div class="card">區塊三</div></div></section>
</body></html>`;
}

function richBackendServer(titleJson: string, ideaJson: string, kind: string): string {
  return `import express from "express";
import cors from "cors";
import { loadDb, saveDb } from "./store.mjs";

const PORT = Number(process.env.PORT || process.env.RELAY_BACKEND_PORT || 8787);
const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "relay-product-api", kind: ${JSON.stringify(kind)} });
});

app.get("/api/meta", (_req, res) => {
  const db = loadDb();
  res.json({ ...db.meta, title: ${titleJson}, idea: ${ideaJson} });
});

app.get("/api/items", (_req, res) => {
  const db = loadDb();
  res.json({ items: db.items, updatedAt: db.updatedAt });
});

app.post("/api/items", (req, res) => {
  const text = String(req.body?.text || req.body?.title || "").trim();
  if (!text) return res.status(400).json({ error: "text_required" });
  const db = loadDb();
  const item = {
    id: \`i_\${Date.now().toString(36)}\`,
    text,
    createdAt: new Date().toISOString(),
    ...(req.body && typeof req.body === "object" ? { payload: req.body } : {}),
  };
  db.items.unshift(item);
  saveDb(db);
  res.status(201).json(item);
});

app.delete("/api/items/:id", (req, res) => {
  const db = loadDb();
  const before = db.items.length;
  db.items = db.items.filter((x) => x.id !== req.params.id);
  saveDb(db);
  res.json({ ok: true, removed: before - db.items.length });
});

app.listen(PORT, () => {
  console.log(\`Product API on http://127.0.0.1:\${PORT}\`);
});
`;
}
