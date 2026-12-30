// Runs in the page of one composition. Turns its cards, signs and tables into drawing commands once, in their resting position,
// and keeps the GSAP tweens beside them, so the Blood engine can move them without a browser.
// Same command format and same CSS subset as hyperframes/polska-fframes/tools/recorder.js.
window.bakeOverlay = (compId, compStart) => {
  const V = { RECT: 4, RRECT: 5 }, OP = { FILL: 1, STROKE: 2, TEXT: 3, IMAGE: 4, SAVE: 5, RESTORE: 6, CLIP: 7, LAYER: 8 };
  const strings = [], images = [], eases = {}, clips = [], problems = [];
  const id = (list, v) => { let i = list.indexOf(v); if (i < 0) i = list.push(v) - 1; return i; };
  const real = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), px = (s) => parseFloat(s) || 0;
  const color = (s, a = 1) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) { problems.push("colour " + s); return [0, 0, 0, 0]; } const q = m[1].split(/[ ,/]+/).map(Number); return [q[0] / 255, q[1] / 255, q[2] / 255, (q[3] ?? 1) * a]; };

  /* tweens, then the resting position */
  const tl = window.__timelines[compId], anim = new Map();
  for (const w of tl.getChildren(true, true, false)) {
    if (w.vars.onUpdate) continue; // the map itself
    const { startAt, ease, duration, x, y, scale, scaleX, opacity, clipPath, parent, delay, immediateRender, overwrite, lazy, runBackwards, isFromStart, ...rest } = w.vars;
    if (Object.keys(rest).length) problems.push("tween of " + Object.keys(rest).join(", "));
    if (w.repeat?.() || w.timeScale?.() !== 1) problems.push("repeated or scaled tween");
    const en = String(ease ?? "power1.out"); eases[en] ??= Array.from({ length: 2049 }, (_, i) => gsap.parseEase(en)(i / 2048));
    const cut = (s) => { const m = /^inset\(0 0 ([\d.]+)% 0 round (\d+)px\)$/.exec(s); if (!m) { problems.push("clip " + s); return 0; } return +m[1] / 100; };
    for (const el of w.targets()) {
      if (!anim.has(el)) anim.set(el, []);
      for (const [k, v] of Object.entries({ x, y, scale, scaleX, opacity, clipPath })) if (v !== undefined) {
        const f = startAt?.[k], n = (q) => (k === "clipPath" ? cut(q) : +q);
        anim.get(el).push({ prop: { x: 0, y: 1, scale: 2, scaleX: 3, opacity: 4, clipPath: 5 }[k], start: compStart + w.startTime(), dur: w.duration(), from: f === undefined ? null : n(f), to: n(v), ease: en });
      }
    }
  }
  tl.pause(); for (const w of tl.getChildren(true, true, false)) w.kill();
  gsap.set([...anim.keys()], { clearProps: "transform,opacity,clipPath" });

  /* the walk */
  let ops, mats, toks, nodes;
  const from = () => ops.length, put = (a) => { for (const x of a) ops.push(x); };
  const M = (x = 0, y = 0) => { mats.push(-1); return [1, 0, 0, 1, x, y]; }; // position is filled in by cmd()
  const cmd = (a, at) => { const s = ops.length; put(a); mats[mats.length - 1] = s + at; };
  const box = (x, y, w, h, r) => { r = Math.max(0, Math.min(r, w / 2, h / 2)); return r > 0 ? [-1, 6, V.RRECT, x, y, w, h, r] : [-1, 5, V.RECT, x, y, w, h]; };
  const fill = (c, blur, b, m = M()) => cmd([OP.FILL, 0, ...m, ...c, blur, ...b], 2);
  const clip = (inv, b) => cmd([OP.CLIP, 0, inv, ...M(), ...b], 3);
  const stroke = (w, c, b) => cmd([OP.STROKE, w, 0, 0, 0, ...M(), ...c, 0, ...b], 5);
  const ascent = (st) => { real.font = `${st.fontWeight} ${st.fontSize} Overpass`; return Math.round(real.measureText("x").fontBoundingBoxAscent); };
  const shadows = (s) => s === "none" ? [] : s.split(/,(?![^(]*\))/).map((q) => { const c = /rgba?\([^)]+\)/.exec(q)[0], n = q.replace(c, "").trim().split(/\s+/).map(parseFloat); return { c, x: n[0], y: n[1], b: n[2], sp: n[3] || 0 }; });
  function textLines(n) {
    const r = document.createRange(), t = n.data, q = []; let cur = null;
    for (let i = 0; i < t.length; i++) { r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getClientRects()[0]; if (!b || (b.width === 0 && /\s/.test(t[i]))) continue; if (!cur || Math.abs(b.top - cur.y) > 3) q.push((cur = { x: b.left, y: b.top, t: "" })); cur.t += /\s/.test(t[i]) ? " " : t[i]; }
    return q.filter((l) => l.t.trim()).map((l) => ({ ...l, t: l.t.trimEnd() }));
  }
  let opened = 0, matsAt = 0;
  const flush = () => { if (ops.length > opened) toks.push([0, opened, ops.length, matsAt, mats.length]); opened = ops.length; matsAt = mats.length; };
  function walk(el) {
    const st = getComputedStyle(el); if (st.display === "none" || ["SCRIPT", "STYLE", "TEMPLATE", "AUDIO", "CANVAS"].includes(el.tagName) || +st.opacity <= 0) return;
    if (st.transform !== "none") problems.push("CSS transform on " + el.id);
    const vis = st.visibility !== "hidden", b = el.getBoundingClientRect(), rad = px(st.borderTopLeftRadius), tw = anim.get(el); let depth = 0, node = -1;
    if (tw) {
      flush(); const o = st.transformOrigin.split(" ").map(parseFloat); node = nodes.length;
      const has = (p) => tw.some((w) => w.prop === p); if (has(5) && rad !== 14) problems.push("clip radius " + rad);
      nodes.push({ ox: b.left + o[0], oy: b.top + o[1], box: [b.left, b.top, b.width, b.height, 14], tweens: tw }); toks.push([1, node, 0, 0, 0]);
    }
    if (+st.opacity < 1) { ops.push(OP.LAYER, +st.opacity); depth++; }
    if (st.clipPath !== "none") problems.push("CSS clip-path on " + el.id);
    if (vis && b.width > 0 && b.height > 0 && st.display !== "inline") {
      const full = box(b.left, b.top, b.width, b.height, rad), sh = shadows(st.boxShadow);
      if (sh.length) { ops.push(OP.SAVE); clip(1, full); for (const s of sh) fill(color(s.c), s.b / 2, box(b.left + s.x - s.sp, b.top + s.y - s.sp, b.width + 2 * s.sp, b.height + 2 * s.sp, rad + (rad ? s.sp : 0))); ops.push(OP.RESTORE); }
      const bg = color(st.backgroundColor); if (bg[3] > 0) fill(bg, 0, full);
      if (st.backgroundImage.startsWith("linear-gradient")) { // hard horizontal stripes only
        const cs = [...st.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map((m) => m[0]), stripes = cs.length === 2 ? cs : [cs[0], cs[1], cs[cs.length - 1]]; ops.push(OP.SAVE); clip(0, full); stripes.forEach((c, i) => fill(color(c), 0, box(b.left, b.top + (b.height * i) / stripes.length, b.width, b.height / stripes.length, 0))); ops.push(OP.RESTORE);
      } else if (st.backgroundImage !== "none") problems.push("background " + st.backgroundImage.slice(0, 40));
      const bw = [st.borderTopWidth, st.borderRightWidth, st.borderBottomWidth, st.borderLeftWidth].map(px), bc = color(st.borderTopColor);
      if (bw[0] && bw.every((w) => w === bw[0])) { const w = bw[0]; stroke(w, bc, box(b.left + w / 2, b.top + w / 2, b.width - w, b.height - w, rad - w / 2)); }
      else if (bw[3]) { ops.push(OP.SAVE); clip(0, full); fill(color(st.borderLeftColor), 0, box(b.left, b.top, bw[3], b.height, 0)); ops.push(OP.RESTORE); }
      else if (bw[0]) fill(bc, 0, box(b.left, b.top, b.width, bw[0], 0));
      const ow = st.outlineStyle === "none" ? 0 : px(st.outlineWidth); if (ow) stroke(ow, color(st.outlineColor), box(b.left - ow / 2, b.top - ow / 2, b.width + ow, b.height + ow, rad + ow / 2));
      if (st.overflowX === "hidden" && el.id !== "root" && rad > 0) { ops.push(OP.SAVE); depth++; clip(0, full); }
      if (el.tagName === "IMG") { const W = el.naturalWidth, H = el.naturalHeight; if (!W) problems.push("picture " + el.src); const k = Math.max(b.width / W, b.height / H), w = b.width / k, h = b.height / k; cmd([OP.IMAGE, id(images, decodeURIComponent(new URL(el.src).pathname).slice(1)), (W - w) / 2, (H - h) / 2, w, h, b.left, b.top, b.width, b.height, 1, ...M()], 11); }
    }
    const cut = vis && st.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth ? b.width : 0;
    if (cut) { ops.push(OP.SAVE); depth++; clip(0, box(b.left, b.top, b.width, b.height, 0)); }
    for (const n of el.childNodes) {
      if (n.nodeType === 1) walk(n);
      else if (n.nodeType === 3 && vis && n.data.trim()) {
        const size = px(st.fontSize), ls = px(st.letterSpacing), tn = st.fontVariantNumeric.includes("tabular") ? 1 : 0, c = color(st.color), up = ascent(st), q = textLines(n);
        if (cut) { real.font = `${st.fontWeight} ${st.fontSize} Overpass`; let t = q[0].t; while (t && q[0].x - b.left + real.measureText(t + "\u2026").width > cut) t = t.slice(0, -1); q[0].t = t + "\u2026"; }
        for (const l of q) { const t = (dx, dy, col, bl) => cmd([OP.TEXT, id(strings, l.t), l.x, l.y + up, 0, size, +st.fontWeight, ls, tn, ...M(dx, dy), ...col, 0, bl], 9); for (const s of shadows(st.textShadow).reverse()) t(s.x, s.y, color(s.c), s.b / 2); t(0, 0, c, 0); }
      }
    }
    while (depth--) ops.push(OP.RESTORE);
    if (tw) { flush(); toks.push([2, node, 0, 0, 0]); }
  }
  const root = document.getElementById("root"), dur = +root.dataset.duration;
  const bake = (el, start, end) => { ops = []; mats = []; toks = []; nodes = []; opened = matsAt = 0; walk(el); flush(); clips.push({ start, end, ops, mats, toks: toks.flat(), nodes }); };
  for (const el of root.children) {
    if (["SCRIPT", "STYLE", "CANVAS"].includes(el.tagName)) continue;
    const s = el.dataset.start === undefined ? 0 : +el.dataset.start, d = el.dataset.duration === undefined ? dur : +el.dataset.duration;
    bake(el, compStart + s, compStart + Math.min(dur, s + d));
  }
  const heights = {}; for (const el of document.querySelectorAll("[id^=c][id$=-in]")) heights[el.id.slice(1, -3)] = el.offsetHeight;
  return { strings, images, eases, clips, heights, problems: [...new Set(problems)] };
};
