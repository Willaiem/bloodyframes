// node tools/bake.mjs <film folder> <out folder>
// Turns a road film into numbers for the Blood engine: out/film.json. One headless Chrome lays the text cards out once and measures text.
// If nothing changed since the last run, it only compares a hash and leaves Chrome closed.
import path from "node:path"; import { createServer } from "node:http"; import { createHash } from "node:crypto"; import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
const HERE = import.meta.dirname, [filmArg, OUT] = process.argv.slice(2), FILM_DIR = path.resolve(filmArg), t0 = Date.now(), read = (f) => readFileSync(path.join(FILM_DIR, f), "utf8").replace(/\r\n/g, "\n");
const stop = (m) => { console.error("STOP: " + m); process.exit(1); };
const P = createRequire((process.env.PUPPETEER_DIR ?? path.resolve(HERE, "../../hyperframes/austria-autobahnen/tools/node")) + "/")("puppeteer-core");

/* unchanged film: nothing to do */
const h = createHash("sha256"); for (const f of ["bake.mjs", "overlay.js", "../engine/map-engine.template.js"]) h.update(readFileSync(path.join(HERE, f)));
for (const f of ["index.html", ...["film-data.js", "titles.js", "tiles-list.js", "map-engine.js"].map((f) => "assets/" + f), ...readdirSync(path.join(FILM_DIR, "compositions")).sort().map((f) => "compositions/" + f)]) h.update(f).update(read(f));
for (const d of ["assets/fonts", "assets/photos"]) for (const f of readdirSync(path.join(FILM_DIR, d)).sort()) { const s = statSync(path.join(FILM_DIR, d, f)); h.update(`${f} ${s.size} ${s.mtimeMs}`); }
const hash = h.digest("hex"), target = path.join(OUT, "film.json"); mkdirSync(OUT, { recursive: true });
if (existsSync(target) && existsSync(OUT + "/hash") && readFileSync(OUT + "/hash", "utf8") === hash) { console.log("BAKED before, nothing changed"); process.exit(0); }

/* the film's map-engine.js must be the engine that engine/*.blood was written from; only the «values» may differ */
const cfg = {}; {
  const want = readFileSync(path.join(HERE, "../engine/map-engine.template.js"), "utf8").trimEnd().split("\n"), have = read("assets/map-engine.js").trimEnd().split("\n");
  for (let i = 0; i < Math.max(want.length, have.length); i++) {
    const names = [], w = want[i] ?? "", re = w.split(/«(\w+)»/).map((s, j) => (j % 2 ? (names.push(s), "(.*?)") : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
    const m = new RegExp("^" + re + "$").exec(have[i] ?? "");
    if (!m) stop(`assets/map-engine.js line ${i + 1} draws something the Blood engine does not know.\n  film:   ${(have[i] ?? "(no line)").trim().slice(0, 300)}\n  engine: ${w.trim().slice(0, 300)}\nPort the change to engine/*.blood and to engine/map-engine.template.js, or render this film with its own render_fframes.sh.`);
    names.forEach((n, j) => { if (n[0] !== "_") cfg[n] = /^(oneday|cap\d)$/.test(n) ? m[j + 1] : (0, eval)("(" + m[j + 1] + ")"); });
  }
}
globalThis.window = globalThis; for (const f of ["film-data.js", "titles.js", "tiles-list.js"]) (0, eval)(read("assets/" + f));
const F = FILM, LB = globalThis.ROAD_LABELS ?? {}, lbl = (r) => { const q = LB[r] || [r, "", "M"]; return q[2] === "M" && q[1] ? q[0] + " " + q[1] : q[0]; };
if (F.dual.lines.length) stop("this film has the chapter on dual carriageways (FILM.dual.lines), which the Blood engine does not draw yet");

/* one Chrome, one tab per composition */
const TYPES = { ".js": "text/javascript", ".ttf": "font/ttf", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };
const server = createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, "http://x").pathname);
  if (u.startsWith("/comp-")) { r.setHeader("content-type", "text/html; charset=utf-8"); return r.end(`<!doctype html><html lang="en"><head><style>html,body{margin:0}</style><script src="assets/gsap.min.js"></script><script>window.HFMap={load:()=>new Promise(()=>{}),draw(){}}</script></head><body>${read(`compositions/${u.slice(6)}.html`).replace(/^\s*<template>|<\/template>\s*$/g, "")}</body></html>`); }
  const f = path.join(FILM_DIR, u); if (!f.startsWith(FILM_DIR + path.sep) || !existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader("content-type", TYPES[path.extname(f)] ?? "application/octet-stream"); r.end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const comps = [...read("index.html").matchAll(/<div id="([\w-]+)" data-composition-id="[\w-]+" data-composition-src="compositions\/([\w-]+)\.html" data-start="([\d.]+)"/g)].map((m) => ({ id: m[1], src: m[2], start: +m[3] }));
const roads = [...new Set([...Object.keys(LB), ...F.stops.flatMap((s) => [s.r, ...s.bg.map((b) => b[0]), ...s.own.map((o) => o[0])])])]; if (roads.some((r) => /^\d+$/.test(r))) stop("a road is named by digits only, the order of the shields would differ");
const NUMS = Math.ceil(F.target) + 50, nf = (n) => String(n).replace(/\B(?=(\d{3})+$)/, ",");
const br = await P.launch({ executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--hide-scrollbars", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], defaultViewport: { width: 1920, height: 1080 } });
let baked, widths;
try {
  baked = await Promise.all(comps.map(async (c) => {
    const p = await br.newPage(); p.on("pageerror", (e) => console.log("PAGE ERROR", c.id, e.message.slice(0, 300)));
    await p.goto(`http://127.0.0.1:${server.address().port}/comp-${c.src}`, { waitUntil: "load", timeout: 120000 }); await p.evaluate(readFileSync(path.join(HERE, "overlay.js"), "utf8"));
    const r = await p.evaluate(async (id, start) => { await Promise.all([500, 600, 700, 800].map((w) => document.fonts.load(w + " 20px Overpass", "aáčď–"))); await document.fonts.ready; return bakeOverlay(id, start); }, c.src, c.start);
    if (r.problems.length) stop(`composition ${c.id}: ${r.problems.join("; ")}`);
    if (c.src === comps[0].src) widths = await p.evaluate((roads, nums) => { const c = document.createElement("canvas").getContext("2d"), m = (t) => c.measureText(t).width; c.font = "800 100px Overpass"; const r = roads.map((t) => m(t) / 100); c.font = "800 46px Overpass"; return { r, n: nums.map(m) }; }, roads.map(lbl), Array.from({ length: NUMS }, (_, i) => nf(i)));
    return r;
  }));
} finally { await br.close(); server.close(); }

/* one list of texts and pictures */
const strings = [], images = TILES.map((k) => `assets/tiles/${k}.webp`), sid = new Map(), str = (s) => { let i = sid.get(s); if (i === undefined) { i = strings.push(s) - 1; sid.set(s, i); } return i; };
const num0 = 0; for (let i = 0; i < NUMS; i++) strings.push(nf(i)); const year0 = strings.length; for (let y = 1900; y < 2100; y++) strings.push(String(y)); // two blocks addressed by number
const easeNames = [...new Set(baked.flatMap((b) => Object.keys(b.eases)))], easeOf = Object.assign({}, ...baked.map((b) => b.eases)), clips = [];
for (const b of baked) { const im = b.images.map((s) => { let i = images.indexOf(s); return i < 0 ? images.push(s) - 1 : i; }), ts = b.strings.map(str);
  for (const c of b.clips) {
    for (let i = 0; i < c.mats.length; i++) { const p = c.mats[i]; if (c.ops[p - 9] === 3 && isText(c, p)) c.ops[p - 8] = ts[c.ops[p - 8]]; else if (isImage(c, p)) c.ops[p - 10] = im[c.ops[p - 10]]; }
    clips.push({ start: c.start, end: c.end, ops: c.ops, mats: c.mats, toks: c.toks, nodes: c.nodes.map((n) => ({ ox: n.ox, oy: n.oy, bx: n.box, tweens: n.tweens.map((w) => ({ prop: w.prop, start: w.start, dur: w.dur, has_from: w.from !== null, from: w.from ?? 0, to: w.to, ease: easeNames.indexOf(w.ease) })) })) });
  } }
// a matrix sits at a fixed place in every command: walk the commands once to know which is which
function kinds(c) { if (c.kinds) return c.kinds; const k = new Map(), o = c.ops; for (let i = 0; i < o.length; ) { const op = o[i], inline = (j) => j + 2 + o[j + 1]; if (op === 1) { k.set(i + 2, 1); i = inline(i + 13); } else if (op === 2) { k.set(i + 5 + o[i + 4], 2); i = inline(i + 16 + o[i + 4]); } else if (op === 3) { k.set(i + 9, 3); i += 21; } else if (op === 4) { k.set(i + 11, 4); i += 17; } else if (op === 7) { k.set(i + 3, 7); i = inline(i + 9); } else if (op === 8) i += 2; else if (op === 5 || op === 6) i += 1; else throw new Error("command " + op); } return (c.kinds = k); }
function isText(c, p) { return kinds(c).get(p) === 3; } function isImage(c, p) { return kinds(c).get(p) === 4; }

const K = { N: 0, E: 1, J: 2, B: 3, P: 4, H: 5, U: 6 }, heights = Object.assign({}, ...baked.map((b) => b.heights)), rid = (r) => roads.indexOf(r), hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const film = {
  total: F.total, w: F.W, ox: F.ox, oy: F.oy, intro: F.intro, home: F.home, over: F.over, focus: F.focus, rho: F.rho, target: F.target, outro: F.dual.t1, cam: F.cam, warn: F.warn, border: F.border, tot: F.tot,
  tiles: TILES.map((k) => k.split(/[/_]/).map(Number)), num0, year0, widths: widths.n, texts: [cfg.oneday, "km", cfg.cap1, cfg.cap2, cfg.cap3, cfg.cap4].map(str),
  y1: cfg.y1, yb: cfg.yb, ye: cfg.ye, fb: cfg.fb, iz: cfg.iz, ivx: cfg.ivx, ivy: cfg.ivy, ui: cfg.ui, uo: cfg.uo, uolast: cfg.uolast, un: cfg.un, ut: cfg.ut, uc: cfg.uc, ticks: cfg.ticks,
  roads: roads.map((r, i) => ({ text: str(lbl(r)), len: lbl(r).length, width: widths.r[i], color: hex(cfg.cl[(LB[r] || [0, 0, "M"])[2]]) })),
  periods: F.periods.map((p) => ({ start: p.start, over: p.over, inn: p.in, end: p.end, first: p.first })),
  stops: F.stops.map((s, i) => { if (!(s.k in K)) stop("kind of road " + s.k); return { np: !!s.np, nd: !!s.nd, good: !!s.good, dash: !!s.dash, wk: !!s.wk, kp: s.kp || -1, r: rid(s.r), k: K[s.k], y: s.y, p: s.p, net: s.net, t0: s.t0, d0: s.d0, d1: s.d1, e: s.e ?? 0, card: heights[s.id] ?? 0,
    bg: s.bg.map(([r, x, y, dx, dy, tb]) => ({ r: rid(r), v: [x, y, dx, dy], tb: tb ?? -1 })), own: s.own.map(([r, ix]) => ({ r: rid(r), ix })), g: s.g, legs: s.legs ?? [], named: F.labels.flatMap((l, j) => (l[5] && STOP_TITLES[i].includes(l[0]) ? [j] : [])) }; }),
  labels: F.labels.map(([n, x, y, sz, zm, , ps]) => ({ text: str(n), len: n.length, x, y, sz, zm, ps })),
  eases: easeNames.map((n) => easeOf[n]), clips,
};
writeFileSync(target, JSON.stringify(film)); writeFileSync(OUT + "/tables.json", JSON.stringify({ frames: Math.round(F.total * 60), strings, images })); writeFileSync(OUT + "/hash", hash);
console.log(`BAKED ${clips.length} cards, ${strings.length} texts, ${images.length} pictures in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
