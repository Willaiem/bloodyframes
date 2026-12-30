// node tools/dev/gold.mjs <film folder> <out folder>   Development only: asks Chrome for the layout, styles and text widths that the Blood engine must reach.
import path from "node:path"; import { createServer } from "node:http"; import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs"; import P from "puppeteer-core";
const [film, out] = process.argv.slice(2), F = path.resolve(film); mkdirSync(out, { recursive: true });
const T = { ".js": "text/javascript", ".html": "text/html", ".ttf": "font/ttf", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const s = createServer((q, r) => { const u = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (u.startsWith("/comp-")) { r.setHeader("content-type", "text/html; charset=utf-8"); return r.end(`<!doctype html><html lang="en"><head><style>html,body{margin:0}</style><script src="assets/gsap.min.js"></script><script>window.HFMap={load:()=>new Promise(()=>{}),draw(){}}</script></head><body>${readFileSync(path.join(F, "compositions", u.slice(6)), "utf8").replace(/<\/?template>/g, "")}</body></html>`); }
  const f = path.join(F, u); if (!existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader("content-type", T[path.extname(f)] ?? "application/octet-stream"); r.end(readFileSync(f)); });
await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
const br = await P.launch({ executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--hide-scrollbars"], defaultViewport: { width: 1920, height: 1080 } });
const texts = new Map();
for (const c of readdirSync(path.join(F, "compositions")).filter((x) => x.endsWith(".html"))) {
  const p = await br.newPage(); await p.goto(`http://127.0.0.1:${s.address().port}/comp-${c}`, { waitUntil: "load" }); await p.evaluate(() => document.fonts.ready);
  const r = await p.evaluate(() => {
    for (const tl of Object.values(window.__timelines ?? {})) { tl.pause(); for (const w of tl.getChildren(true, true, false)) { const t = w.targets().filter((x) => x.nodeType); w.kill(); if (t.length) gsap.set(t, { clearProps: "all" }); } }
    const K = ["display","position","visibility","opacity","color","backgroundColor","backgroundImage","fontSize","fontWeight","fontStyle","lineHeight","letterSpacing","textAlign","textWrap","whiteSpace","textOverflow","overflowX","fontVariantNumeric","textShadow","boxShadow","borderTopWidth","borderRightWidth","borderBottomWidth","borderLeftWidth","borderTopColor","borderLeftColor","borderTopLeftRadius","outlineStyle","outlineWidth","outlineColor","paddingTop","paddingRight","paddingBottom","paddingLeft","marginTop","marginRight","marginBottom","marginLeft","transformOrigin","objectFit","zIndex","flexGrow","flexShrink","flexBasis","flexDirection","alignItems","justifyContent","columnGap","rowGap","minWidth"];
    const els = [], root = document.getElementById("root"), all = [root, ...root.querySelectorAll("*")], ix = new Map(all.map((e, i) => [e, i])), n4 = (v) => +v.toFixed(4);
    for (const e of all) { const st = getComputedStyle(e), b = e.getBoundingClientRect(), text = [];
      for (const [k, n] of [...e.childNodes].entries()) if (n.nodeType === 3 && n.data.trim()) { const g = document.createRange(), q = []; let cur;
        for (let i = 0; i < n.data.length; i++) { g.setStart(n, i); g.setEnd(n, i + 1); const z = g.getClientRects()[0]; if (!z || (z.width === 0 && /\s/.test(n.data[i]))) continue; if (!cur || Math.abs(z.top - cur.y) > 3) q.push((cur = { x: n4(z.left), y: n4(z.top), h: n4(z.height), r: 0, t: "" })); cur.t += n.data[i]; cur.r = n4(z.right); }
        text.push({ child: k, lines: q }); }
      els.push({ i: ix.get(e), parent: ix.get(e.parentElement) ?? -1, tag: e.tagName, id: e.id, cls: e.className, rect: [b.left, b.top, b.width, b.height].map(n4), offsetHeight: e.offsetHeight, scrollWidth: e.scrollWidth, clientWidth: e.clientWidth, style: Object.fromEntries(K.map((k) => [k, st[k]])), text }); }
    return els; });
  writeFileSync(path.join(out, c.replace(".html", ".json")), JSON.stringify(r));
  for (const e of r) for (const t of e.text) for (const l of t.lines) { const k = [l.t, parseFloat(e.style.fontSize), +e.style.fontWeight, parseFloat(e.style.letterSpacing) || 0, e.style.fontVariantNumeric.includes("tabular") ? 1 : 0]; texts.set(JSON.stringify(k), k); }
  await p.close();
}
const p = await br.newPage(); await p.goto(`http://127.0.0.1:${s.address().port}/comp-p01.html`, { waitUntil: "load" }); await p.evaluate(() => document.fonts.ready);
const m = await p.evaluate((L) => { const c = document.createElement("canvas").getContext("2d"), o = [];
  for (const [t, size, w, ls, tn] of L) { const e = document.createElement("span"); e.style.cssText = `position:absolute;white-space:pre;font:${w} ${size}px Overpass;letter-spacing:${ls}px;font-variant-numeric:${tn ? "tabular-nums" : "normal"}`; e.textContent = t; document.body.append(e); c.font = `${w} ${size}px Overpass`; const q = c.measureText(t), b = e.getBoundingClientRect();
    o.push({ text: t, size, weight: w, spacing: ls, tabular: tn, dom: b.width, height: b.height, canvas: q.width, ascent: q.fontBoundingBoxAscent, descent: q.fontBoundingBoxDescent }); e.remove(); }
  for (const w of [500, 600, 700, 800]) for (const size of [15, 25, 30.24, 42]) for (let ch = 32; ch < 0x180; ch++) { const t = String.fromCharCode(ch); c.font = `${w} ${size}px Overpass`; o.push({ text: t, size, weight: w, spacing: 0, tabular: 0, canvas: c.measureText(t).width }); }
  return o; }, [...texts.values()]);
writeFileSync(path.join(out, "text.json"), JSON.stringify(m)); console.log(m.length, "texts"); await br.close(); s.close();
