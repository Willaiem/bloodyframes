/* Map engine: the whole frame is a function of time t. Data: film-data.js, tiles: assets/tiles (OSM through OpenFreeMap). */
(function (G) {
  const F = G.FILM;
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, k) => a + (b - a) * k;
  const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const out = (k) => 1 - Math.pow(1 - k, 3);
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const C = { O: [0, 122, 61], N: [255, 178, 0], B: [226, 78, 20], P: [92, 100, 112] };
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const Y1 = «y1», YB = «yb», FB = «fb»;«_a»
  const PLAN = (q) => q.k === "B" || q.k === "P" || q.k === "H" || q.dash || q.wk, PC = (q) => q.k === "B" || q.wk ? C.B : q.k === "H" ? [122, 132, 148] : C.P; // dashed roads: being built, planned, one carriageway being built (H), old plans
  const LB = G.ROAD_LABELS || {}, CL = «cl»; // text and colour of the shield of a road
  const FONT = "Overpass, Arial, sans-serif";

  /* ---------- geometria ---------- */
  const un = (g) => { const o = []; let x = 0, y = 0; for (let i = 0; i < g.length; i += 2) { x += g[i]; y += g[i + 1]; o.push(x / 100, y / 100); } return o; };
  const thin = (p, eps) => { // prosta generalizacja dla małych skal
    const o = [p[0], p[1]]; let lx = p[0], ly = p[1];
    for (let i = 2; i < p.length - 2; i += 2) if (Math.hypot(p[i] - lx, p[i + 1] - ly) > eps) { o.push(p[i], p[i + 1]); lx = p[i]; ly = p[i + 1]; }
    o.push(p[p.length - 2], p[p.length - 1]); return o;
  };
  const trace = (path, p) => { path.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]); };
  const S = F.stops.map((s, i) => {
    const parts = s.g.map(un), lod = parts.map((p) => thin(p, 2.2));
    const cum = parts.map((p) => { const c = [0]; for (let i = 2; i < p.length; i += 2) c.push(c[c.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return c; });
    const len = cum.reduce((a, c) => a + c[c.length - 1], 0);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of parts) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const o = { ...s, i, parts, lod, cum, len, bb: [x0, y0, x1, y1], base: s.k === "J" || s.k === "E" ? [122, 132, 148] : C.O };
    let big = 0; cum.forEach((c, k) => { if (c[c.length - 1] > cum[big][cum[big].length - 1]) big = k; });
    o.mid = at(parts[big], cum[big], cum[big][cum[big].length - 1] * 0.5);
    return o;
  });
  /* the same shots split by road number, for the shields of the summary */
  const SR = S.flatMap((s) => s.own.length < 2 ? [s] : s.own.map(([r, ix]) => { const parts = ix.map((i) => s.parts[i]), cu = ix.map((i) => s.cum[i]), ln = cu.map((q) => q[q.length - 1]), b = ln.indexOf(Math.max(...ln)); return { ...s, r, parts, cum: cu, len: ln.reduce((a, q) => a + q, 0), mid: at(parts[b], cu[b], ln[b] * 0.5) }; }));
  /* końce odcinków i sąsiedzi, z którymi się stykają */
  for (const s of S) {
    s.ends = []; for (const p of s.parts) for (const [x, y] of [[p[0], p[1]], [p[p.length - 2], p[p.length - 1]]]) {
      const nb = []; for (const q of S) {
        if (q === s || x < q.bb[0] - 0.4 || x > q.bb[2] + 0.4 || y < q.bb[1] - 0.4 || y > q.bb[3] + 0.4) continue;
        let hit = false; for (const g of q.parts) { for (let i = 2; i < g.length; i += 2) { const dx = g[i] - g[i - 2], dy = g[i + 1] - g[i - 1], L = dx * dx + dy * dy || 1e-9, k = clamp(((x - g[i - 2]) * dx + (y - g[i - 1]) * dy) / L); if (Math.hypot(x - g[i - 2] - k * dx, y - g[i - 1] - k * dy) < 0.35) { hit = true; break; } } if (hit) break; }
        if (hit) nb.push(q);
      }
      s.ends.push([x, y, nb]);
    }
  }
  function at(p, c, d) { let i = 1; while (i < c.length - 1 && c[i] < d) i++; const k = clamp((d - c[i - 1]) / Math.max(1e-9, c[i] - c[i - 1])); return [lerp(p[2 * i - 2], p[2 * i], k), lerp(p[2 * i - 1], p[2 * i + 1], k)]; }
  const border = F.border.map(un);
  if (G.Path2D) {
    for (const s of S) { s.full = new Path2D(); s.parts.forEach((p) => trace(s.full, p)); s.low = new Path2D(); s.lod.forEach((p) => trace(s.low, p)); }
  }
  /* a shot that visits its pieces one after another: q.legs = [number of pieces, start, end of drawing] */
  for (const q of S) if (q.legs) { let j = 0, u = 0; q.pt = []; q.lk = q.legs.map(([n, a, b]) => { const u0 = u; for (let i = 0; i < n; i++, j++) { u += q.cum[j][q.cum[j].length - 1]; q.pt.push([a, b]); } return [a, b, u0 / q.len, u / q.len]; }); }
  function legK(q, t) { let k = 0; for (const [a, b, u0, u1] of q.lk) if (t >= a) k = lerp(u0, u1, inOut(clamp((t - a) / (b - a)))); return k; }
  function partial(s, k) {
    const P = new Path2D(); let left = s.len * k, head = null;
    for (let j = 0; j < s.parts.length && left > 0; j++) {
      const p = s.parts[j], c = s.cum[j], L = c[c.length - 1];
      if (left >= L) { trace(P, p); head = [p[p.length - 2], p[p.length - 1]]; left -= L; continue; }
      P.moveTo(p[0], p[1]); let i = 1; while (i < c.length && c[i] < left) { P.lineTo(p[2 * i], p[2 * i + 1]); i++; }
      head = at(p, c, left); P.lineTo(head[0], head[1]); left = 0;
    }
    return [P, head];
  }

  /* ---------- kamera (van Wijk, Nuij 2003) ---------- */
  const last0 = F.periods[F.periods.length - 1].end;
  const RHO = F.rho, IZ = «iz», IV = (z) => [F.over[0] - «ivx» / z, F.over[1] + «ivy» / z, z], V0 = IV(IZ * 1.1); // keep the country right of the title card
  const CAM = [[0, 4.2, ...IV(IZ)], [F.intro - 1.6, F.intro, ...F.home], ...F.cam, [F.dual.t1, F.dual.t1 + 2, F.over[0], F.over[1] + 20 / 0.4, 0.4]];
  function between(a, b, k) {
    const w0 = 1920 / a[2], w1 = 1920 / b[2], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    if (d < 1e-3) return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), a[2] * Math.pow(b[2] / a[2], k)];
    const r2 = RHO * RHO, b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d * d) / (2 * w0 * r2 * d), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d * d) / (2 * w1 * r2 * d);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), s = k * (r1 - r0), c0 = Math.cosh(r0);
    const u = (w0 / (r2 * d)) * (c0 * Math.tanh(s + r0) - Math.sinh(r0));
    return [a[0] + u * dx, a[1] + u * dy, 1920 / ((w0 * c0) / Math.cosh(s + r0))];
  }
  function camera(t) {
    let lo = 0, hi = CAM.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (CAM[m][0] <= t) lo = m; else hi = m - 1; }
    const c = CAM[lo], a = lo ? CAM[lo - 1].slice(2) : V0, k = clamp((t - c[0]) / (c[1] - c[0]));
    return k >= 1 ? c.slice(2) : between(a, c.slice(2), inOut(k));
  }

  /* ---------- kafle ---------- */
  const LMIN = 5, LMAX = 11, img = new Map();
  function levels(z) { const l = clamp(Math.floor(z), LMIN, LMAX), k = l >= LMAX ? 0 : smooth(0.12, 0.55, z - l); const o = []; if (k < 1) o.push([l, 1]); if (k > 0) o.push([l + 1, k]); return o; }
  function tilesFor(v) {
    const z = 8 + Math.log2(v[2]), x0 = v[0] - F.focus[0] / v[2] + F.ox, y0 = v[1] - F.focus[1] / v[2] + F.oy, x1 = x0 + 1920 / v[2], y1 = y0 + 1080 / v[2], o = [];
    for (const [l, a] of levels(z)) { const n = F.W / 2 ** l; for (let x = Math.floor(x0 / n); x <= Math.floor(x1 / n); x++) for (let y = Math.floor(y0 / n); y <= Math.floor(y1 / n); y++) o.push([l, x, y, n, a]); }
    return o;
  }
  function load() {
    const L = G.HF_LAZY_TILES ? [] : G.TILES || []; // render równoległy dociąga kafle przez need()
    return Promise.all(L.map((k) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = "assets/tiles/" + k + ".webp"; img.set(k, i); })).concat([
      document.fonts.load("700 20px Overpass", "«_g»"), document.fonts.load("800 20px Overpass", "«_g»"), document.fonts.load("600 20px Overpass", "«_g»")]));
  }

  async function need(a, b) { // tylko kafle widoczne między a i b sekundą
    const have = new Set(G.TILES || []), k = new Set(); for (let t = a; t <= b + 1e-6; t += 1 / 60) for (const [l, x, y] of tilesFor(camera(t))) { const q = `${l}/${x}_${y}`; if (have.has(q)) k.add(q); }
    for (const q of [...img.keys()]) if (!k.has(q)) img.delete(q);
    await Promise.all([...k].filter((q) => !img.has(q)).map(async (q) => { const i = new Image(); i.src = "assets/tiles/" + q + ".webp"; await i.decode(); img.set(q, i); })); return k.size;
  }

  /* ---------- stan ---------- */
  function period(t) { let k = -1; F.periods.forEach((p, i) => { if (t >= p.start) k = i; }); return k; }
  const last = F.periods[F.periods.length - 1];
  const introOut = (s) => { // cofanie sieci w czołówce: ostatnie znikają pierwsze
    const n = S.findIndex((q) => q.k === "B"), k = 1 - s.i / n; return [3.2 + k * 5.6, 3.2 + k * 5.6 + 0.5];
  };
  function netAt(t) {
    if (t < F.intro) { const k = smooth(3.2, 9.2, t); const n = F.stops.findIndex((q) => q.k === "B"); const i = clamp((1 - clamp((t - 3.2) / 5.6)) * n, 0, n - 1); const a = F.stops[Math.floor(i)], b = F.stops[Math.min(n - 1, Math.ceil(i))]; return k >= 1 ? [0, Y1, 0] : [lerp(a.net, b.net, i % 1), a.y, 0]; }
    let a = null, b = null; for (const s of F.stops) { if (s.t0 <= t) b = s; else break; if (b) a = F.stops[F.stops.indexOf(b) - 1]; }
    if (!b) return [0, Y1, 0];
    const k = smooth(b.d0, b.d1, t), p = a ? a.net : 0; return [lerp(p, b.net, k), t < b.t0 + 0.4 && a && a.p === b.p ? a.y : b.y, k];
  }

  const CH = {}; const cardH = (q) => CH[q.id] || (CH[q.id] = (G.document && document.getElementById("c" + q.id + "-in") || {}).offsetHeight || 0); // height of the text card, measured once
  /* ---------- rysowanie ---------- */
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  const lbl = (r) => { const q = LB[r] || [r, "", "M"]; return q[2] === "M" && q[1] ? q[0] + " " + q[1] : q[0]; };
  function shield(c, r, x, y, h, a = 1, k = 1) {
    const txt = lbl(r), bg = CL[(LB[r] || [0, 0, "M"])[2]];
    c.save(); c.globalAlpha *= a; c.translate(x, y); c.scale(k, k); c.font = `800 ${h * 0.72}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "alphabetic";
    const w = Math.max(h * 1.25, c.measureText(txt).width + h * 0.55);
    c.shadowColor = "rgba(15,25,40,.35)"; c.shadowBlur = 8; c.shadowOffsetY = 2; c.fillStyle = "#fff"; rr(c, -w / 2, -h / 2, w, h, h * 0.2); c.fill(); c.shadowColor = "transparent";
    c.fillStyle = bg; rr(c, -w / 2 + h * 0.07, -h / 2 + h * 0.07, w - h * 0.14, h * 0.86, h * 0.15); c.fill();
    c.fillStyle = "#fff"; c.fillText(txt, 0, h * 0.25); c.restore();
  }
  const widthAt = (z) => (z < 6.6 ? 3.4 : z < 11.3 ? 3.4 + ((z - 6.6) / 4.7) * 5.4 : 8.8);

  /* dual carriageways without level crossings that are not motorways: drawn from west to east */
  const DU = F.dual, DL = DU.lines.map(([r, g]) => { const p = un(g), q = { r, parts: [p] }; const cu = [0]; for (let i = 2; i < p.length; i += 2) cu.push(cu[cu.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); q.cum = [cu]; q.len = cu[cu.length - 1]; q.mid = at(p, cu, q.len / 2); q.x = Math.min(p[0], p[p.length - 2]); if (G.Path2D) { q.full = new Path2D(); trace(q.full, p); } return q; });
  const dx0 = Math.min(...DL.map((q) => q.x)), dx1 = Math.max(...DL.map((q) => q.x));
  function dual(c, t, o) {
    const st = DU.stops.find((q) => t >= q[1] && t < q[3]), on = new Set(st ? st[4] : []), hk = st ? smooth(st[2] - 0.5, st[2] + 0.2, t) * (1 - smooth(st[3] - 0.3, st[3], t)) : 0;
    const run = (w, col) => DL.forEach((q, i) => {
      const a = DU.d0 + ((q.x - dx0) / (dx1 - dx0)) * (DU.d1 - DU.d0 - 0.7), k = clamp((t - a) / 0.7); if (k <= 0) return;
      const h = on.has(i) ? hk : 0; c.save(); c.setTransform(o.s, 0, 0, o.s, o.ox, o.oy); c.lineWidth = w(h) / o.s; c.strokeStyle = col(h); c.stroke(k < 1 ? partial(q, k)[0] : q.full); c.restore();
    });
    run((h) => o.W * (1.85 + 1.2 * h), (h) => rgb(mix([255, 255, 255], [16, 34, 70], h), 0.92)); run((h) => o.W * (1.2 + 0.5 * h), (h) => rgb(mix([28, 91, 184], [56, 150, 255], h)));
  }

  function draw(c, t) {
    G.HFMap.at = t; G.HFMap.n = (G.HFMap.n || 0) + 1;
    const v = camera(t), s = v[2], z = 8 + Math.log2(s), ox = F.focus[0] - v[0] * s, oy = F.focus[1] - v[1] * s;
    const X = (x) => x * s + ox, Y = (y) => y * s + oy;
    const pi = period(t), per = pi >= 0 ? F.periods[pi] : null, fin = t >= last.end, outro = t >= F.dual.t1, intro = t < F.intro; // fin: the history is over, chapter on dual carriageways, then the outro
    const over = per ? smooth(per.over + 0.5, per.in, t) * (1 - smooth(per.end - 0.7, per.end, t)) : 0;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = "#f2f0e9"; c.fillRect(0, 0, 1920, 1080);
    c.imageSmoothingQuality = "high";
    for (const [l, x, y, n, a] of tilesFor(v)) {
      const im = img.get(`${l}/${x}_${y}`); if (!im || !im.naturalWidth) continue;
      const px = X(x * n - F.ox), py = Y(y * n - F.oy), w = n * s; c.globalAlpha = a;
      const rx = Math.floor(px), ry = Math.floor(py); c.drawImage(im, rx, ry, Math.ceil(px + w) - rx, Math.ceil(py + w) - ry);
    }
    /* zagranica przygaszona, granica kraju */
    c.globalAlpha = 1; c.beginPath(); c.rect(0, 0, 1920, 1080);
    for (const b of border) { c.moveTo(X(b[0]), Y(b[1])); for (let i = 2; i < b.length; i += 2) c.lineTo(X(b[i]), Y(b[i + 1])); c.closePath(); }
    c.fillStyle = "rgba(238,240,243,.5)"; c.fill("evenodd");

    /* drogi */
    const W = widthAt(z), low = z < 7.8, vx0 = -ox / s, vy0 = -oy / s, vx1 = vx0 + 1920 / s, vy1 = vy0 + 1080 / s, pad = 20 / s;
    const items = [];
    for (const q of S) {
      if (q.np || (q.k === "E" && t > (q.kp ?? q.e) + 0.6)) continue;
      if (q.bb[0] > vx1 + pad || q.bb[2] < vx0 - pad || q.bb[1] > vy1 + pad || q.bb[3] < vy0 - pad) continue;
      let k = 1, hot = 0, al = 1;
      if (intro) { if (q.k === "B" || q.k === "P" || q.k === "U" || q.k === "J" || q.k === "E" || q.k === "H") continue; const [a, b] = introOut(q); k = 1 - clamp((t - a) / (b - a)); if (k <= 0) continue; hot = t > a - 0.25 ? 1 : 0; }
      else if (fin) { hot = 0; }
      else { if (t < q.d0 || false) continue; k = q.d1 > t ? (q.lk ? legK(q, t) : inOut(clamp((t - q.d0) / (q.d1 - q.d0)))) : 1; if (q.p === pi) hot = 1 - (q.k === "E" ? smooth(q.e, q.e + 0.8, t) : smooth(per.end - 0.9, per.end - 0.1, t)); }
      if (q.kp && !fin) al = 1 - smooth(q.kp, q.kp + 0.6, t); // a road under construction stays on the map until it opens
      if (k <= 0.001) continue;
      items.push({ q, k, hot, al });
    }
    c.lineJoin = "round"; c.lineCap = "round";
    const dk = smooth(DU.t0, DU.t0 + 1.2, t) * (1 - smooth(DU.t1, DU.t1 + 1, t));
    if (fin) dual(c, t, { s, ox, oy, W, z, vx0, vy0, vx1, vy1, dk });
    const stroke = (it, w, col, dash, cap) => {
      c.save(); c.setTransform(s, 0, 0, s, ox, oy); c.lineWidth = w / s; c.strokeStyle = col; if (it.al < 1) c.globalAlpha = it.al; if (cap) c.lineCap = cap; if (dash) { c.lineCap = "butt"; c.setLineDash(dash.map((d) => d / s)); }
      if (it.k < 1 && !it.part) [it.part, it.head] = partial(it.q, it.k);
      c.stroke(it.k < 1 ? it.part : low ? it.q.low : it.q.full); c.restore();
    };
    const old = items.filter((i) => i.hot <= 0 || PLAN(i.q)), hot = items.filter((i) => i.hot > 0 && !PLAN(i.q));
    const plan = (i) => PLAN(i.q);
    const D = [W * 2.1, W * 1.5], OW = lerp(1, 1.25, smooth(7.6, 9.4, z));
    for (const i of old) stroke(i, plan(i) ? W * (1.75 + 0.5 * i.hot) : W * (OW + 0.75), plan(i) ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.9)");
    for (const i of old) if (!plan(i)) stroke(i, W * OW, rgb(mix(i.q.base, [150, 160, 172], Math.max(over * 0.45, dk * 0.6))));
    for (const i of old) if (plan(i)) stroke(i, W * (1 + 0.35 * i.hot), rgb(PC(i.q)), D);
    if (over > 0.01) for (const i of hot) stroke(i, W * (4.4 + 1.6 * Math.sin(clamp((t - per.in) / 1.6) * Math.PI)), rgb([255, 190, 30], 0.42 * over * i.hot));
    for (const i of hot) { // obwódka bez zaokrąglenia tam, gdzie odcinek styka się z gotową drogą
      const w = W * lerp(OW + 0.75, 2.25 + 1.0 * over, i.hot), col = rgb(mix([255, 255, 255], [43, 35, 18], i.hot)); stroke(i, w, col, null, "butt"); c.fillStyle = col;
      for (const [k, [x, y, nb]] of i.q.ends.entries()) if ((i.k >= 1 || k % 2 === 0) && !(i.q.pt && !intro && !fin && t < i.q.pt[k >> 1][0]) && !nb.some((q) => (intro ? false : t >= q.d1))) { c.beginPath(); c.arc(X(x), Y(y), w / 2, 0, 7); c.fill(); }
    }
    for (const i of hot) stroke(i, W * lerp(OW, 1.4 + 0.95 * over, i.hot), rgb(mix(i.q.base, i.q.k === "E" && !i.q.good ? [200, 20, 30] : i.q.k === "J" ? [176, 186, 200] : C.N, i.hot)));
    /* czoło rysowanej linii */
    for (const i of items) if (i.k < 1 && i.head && !intro && !(i.q.lk && !i.q.lk.some(([a, b]) => t >= a && t < b))) { const hx = X(i.head[0]), hy = Y(i.head[1]); c.fillStyle = "rgba(255,255,255,.95)"; c.beginPath(); c.arc(hx, hy, W * 1.35, 0, 7); c.fill(); c.fillStyle = PLAN(i.q) ? rgb(PC(i.q)) : "#2b2312"; c.beginPath(); c.arc(hx, hy, W * 0.8, 0, 7); c.fill(); }

    /* warning sign on every event: triangle with an exclamation mark */
    if (!intro && !fin) for (const [wx, wy, w0, w1] of F.warn) if (t > w0 && t < w1 + 0.5) {
      const u = clamp((t - w0) / 0.45), g = t > w1 ? 1 - clamp((t - w1) / 0.35) : 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2), px = X(wx), py = Y(wy);
      if (g <= 0.01) continue;
      c.save(); c.translate(px, py); c.lineJoin = "round"; c.lineCap = "round";
      c.fillStyle = "#fff"; c.strokeStyle = "#101d33"; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 10, 0, 7); c.fill(); c.stroke();
      c.scale(g, g); c.beginPath(); c.moveTo(8, -10); c.lineTo(62, -84); c.lineWidth = 9; c.strokeStyle = "#fff"; c.stroke(); c.lineWidth = 4; c.strokeStyle = "#101d33"; c.stroke();
      c.translate(110, -186); const tri = () => { c.beginPath(); c.moveTo(0, -78); c.lineTo(88, 72); c.lineTo(-88, 72); c.closePath(); };
      c.shadowColor = "rgba(20,32,50,.35)"; c.shadowBlur = 18; c.shadowOffsetY = 5; tri(); c.lineWidth = 34; c.strokeStyle = "#fff"; c.stroke(); c.shadowColor = "transparent";
      tri(); c.lineWidth = 24; c.strokeStyle = "#c8141e"; c.stroke(); c.fillStyle = "#fff"; c.fill();
      c.fillStyle = "#16181d"; c.beginPath(); c.moveTo(-11, -34); c.lineTo(11, -34); c.lineTo(7, 26); c.lineTo(-7, 26); c.closePath(); c.fill(); c.beginPath(); c.arc(0, 45, 10, 0, 7); c.fill();
      c.restore();
    }

    /* bieżący przystanek */
    let cur = null; if (!intro && !fin) for (const q of S) { if (q.t0 <= t) cur = q; else break; }
    const live = cur && per && cur.p === pi && t < per.over + 0.3 ? cur : null; // na planszy rozdziału bez znaczka z poprzedniego okresu
    if (live && !live.np && (live.pt || t >= live.d1 - 0.1)) {
      for (const [n, p] of live.parts.entries()) { const e1 = live.pt ? live.pt[n][1] : live.d1, a = smooth(e1 - 0.1, e1 + 0.2, t); if (a > 0) for (const e of [[p[0], p[1]], [p[p.length - 2], p[p.length - 1]]]) { c.globalAlpha = a; c.fillStyle = "#2b2312"; c.beginPath(); c.arc(X(e[0]), Y(e[1]), W * 1.2, 0, 7); c.fill(); c.fillStyle = "#fff"; c.beginPath(); c.arc(X(e[0]), Y(e[1]), W * 0.72, 0, 7); c.fill(); } }
      c.globalAlpha = 1;
    }

    const dl = fin && !outro ? DU.stops.find((q) => t >= q[1] && t < q[3]) : null;

    /* nazwy miast */
    const ttl = live ? G.STOP_TITLES[live.i] : ""; const UI = «ui», uv = live && per ? smooth(S[per.first].t0, S[per.first].t0 + 0.6, t) * (1 - smooth(per.over - 0.05, per.over + 0.3, t)) : 0; // znak, mapka i zdjęcie zasłaniają nazwy, więc chowam je w całości
    const cH = live ? cardH(live) : 0, kv = live ? smooth(live.t0 + 0.2, live.t0 + 0.6, t) : 0; if (cH) UI.push([24, 920 - cH - 6, 756, 925]); // the text card has its own height in every shot
    const UO = pi === F.periods.length - 1 ? «uolast» : «uo», UN = «un», to = t - F.dual.t1, UT = «ut», UC = «uc»; // UT i UC: tabelki i karta na końcu filmu
    // to samo na podsumowaniu rozdziału i na planszy początkowej
    c.textAlign = "center"; c.textBaseline = "alphabetic"; c.lineJoin = "round";
    for (const [n, lx, ly, sz, zm, m, ps] of F.labels) {
      const a = smooth(zm - 0.28, zm + 0.08, z); if (a <= 0) continue; const x = X(lx), y = Y(ly); if (x < -120 || x > 2040 || y < -30 || y > 1110) continue;
      const on = live && m && ttl.includes(n), q = sz * (on ? 1.12 : 1), lw = n.length * q * 0.56, nx = ps === 2 ? x - 4 : ps === 3 ? x - 11 - lw : x - lw / 2, ny = ps === 1 ? y - 5 : ps > 1 ? y - q / 2 : y - 9 - q;
      let hd = smooth(0, 26, Math.max(nx - 742, ny - 104)) * smooth(4, 26, nx) * smooth(4, 26, 1916 - nx - lw) * smooth(-4, 6, ny) * (1 - smooth(902, 916, ny + q)); if (uv > 0) for (const [bx0, by0, bx1, by1] of UI) hd *= 1 - (by1 === 925 ? uv * kv : uv) * (1 - smooth(0, 26, Math.max(bx0 - nx - lw, nx - bx1, by0 - ny - q - 4, ny - by1))); for (const [k, U] of [[over, UO], [intro ? 1 : 0, UN], [outro ? smooth(0.4, 0.8, to) * (1 - smooth(11.6, 11.9, to)) : 0, UT], [outro ? smooth(11.9, 12.3, to) : 0, UC]]) if (k > 0) for (const [bx0, by0, bx1, by1] of U) hd *= 1 - k * (1 - smooth(0, 12, Math.max(bx0 - nx - lw, nx - bx1, by0 - ny - q - 4, ny - by1))); if (hd <= 0) continue; // nazwa nie wchodzi pod nagłówek z flagą
      c.globalAlpha = a * hd; c.font = `${on ? 800 : 700} ${q}px ${FONT}`; c.lineWidth = on ? 6 : 4.5; c.strokeStyle = "rgba(255,255,255,.92)"; const tx0 = ps === 2 ? x + 11 : ps === 3 ? x - 11 : x, ty0 = ps === 1 ? y + 11 + q * 0.72 : ps > 1 ? y + q * 0.34 : y - 9; c.textAlign = ps === 2 ? "left" : ps === 3 ? "right" : "center"; c.strokeText(n, tx0, ty0); c.fillStyle = on ? "#0d1726" : sz >= 23 ? "#28364a" : "#48566a"; c.fillText(n, tx0, ty0);
      c.beginPath(); c.arc(x, y, sz >= 23 ? 4 : 3, 0, 7); c.fillStyle = "#fff"; c.fill(); c.lineWidth = 2; c.strokeStyle = "#28364a"; c.stroke();
    }
    c.globalAlpha = 1;

    /* blue state road signs */
    if (fin && !outro) {
      if (dl) { const m = DL[dl[5]].mid, k = out(clamp((t - dl[2] + 0.3) / 0.35)); if (k > 0) shield(c, dl[0], X(m[0]), clamp(Y(m[1]) - 42, 60, 900), 42, k, 0.7 + 0.3 * k, "#1c5bb8"); }
      else { const t0 = t >= DU.sum ? DU.sum + 0.9 : DU.d1, best = {}; for (const l of DL) if (/^D\d+$/.test(l.r) && (!best[l.r] || l.len > best[l.r].len)) best[l.r] = l;
        const boxes = []; Object.values(best).sort((a, b) => b.len - a.len).slice(0, 16).forEach((l, n) => { const x = X(l.mid[0]), y = Y(l.mid[1]) - 24; if (boxes.some((b) => Math.abs(b[0] - x) < 70 && Math.abs(b[1] - y) < 34)) return; boxes.push([x, y]); const k = out(clamp((t - t0 - n * 0.05) / 0.35)) * (t < DU.sum ? 1 - smooth(DU.over - 0.1, DU.over + 0.3, t) : 1 - smooth(DU.t1 - 0.4, DU.t1, t)); if (k > 0) shield(c, l.r, x, y, 29, k, 0.6 + 0.4 * k, "#1c5bb8"); }); }
    }

    /* tarcze dróg */
    if (live && !live.np) for (const [r, mx, my, dx, dy, tb] of live.bg) { const k = out(clamp((t - (tb ?? live.d0 + (live.d1 - live.d0) * 0.55)) / 0.35)); if (k > 0) shield(c, r, X(mx) + dx, tb ? Y(my) + dy : clamp(Y(my) + dy, 60, 900), 42, k, 0.7 + 0.3 * k); }
    if (over > 0 || outro) {
      const pool = outro ? SR.filter((q) => q.k !== "E" && q.k !== "B" && q.k !== "P" && q.k !== "J" && q.k !== "H") : SR.filter((q) => q.p === pi && q.k !== "E"), byR = {}, NOSH = new Set(); for (const q of pool) if (!(outro && NOSH.has(q.r)) && (!byR[q.r] || q.len > byR[q.r].len)) byR[q.r] = q;
      let n = 0; const t0 = outro ? F.dual.t1 + 0.8 : per.in + 0.15;
      const boxes = [[20, 10, 730, 108]]; for (const [n2, lx, ly, sz, zm, , ps] of F.labels) if (zm - 0.1 < z) { const w = n2.length * sz * 0.56 + 8; boxes.push([X(lx) - (ps === 2 ? 4 : ps === 3 ? w + 4 : w / 2), Y(ly) - (ps === 1 ? 5 : ps > 1 ? sz / 2 + 3 : 9 + sz), w + (ps > 1 ? 4 : 0), sz + 14]); }
      for (const q of Object.values(byR).sort((a, b) => b.len - a.len)) {
        const x0 = X(q.mid[0]), y0 = Y(q.mid[1]), sw = Math.max(46, 20 + lbl(q.r).length * 13), sh = 32, free = (x, y) => !boxes.some((r) => x + sw / 2 > r[0] && x - sw / 2 < r[0] + r[2] && y + sh / 2 > r[1] && y - sh / 2 < r[1] + r[3]);
        const dist = (x, y, own) => { let m = 1e9; for (const o of pool) if ((o.r === q.r) === own) for (const p of o.parts) for (let i = 0; i < p.length; i += 6) m = Math.min(m, Math.hypot(X(p[i]) - x, Y(p[i + 1]) - y)); return m; };
        const offs = [[0, -27], [0, 27], [38, 0], [-38, 0], [36, -24], [-36, -24], [36, 24], [-36, 24], [0, -46], [0, 46], [60, 0], [-60, 0], [56, -30], [-56, -30], [56, 30], [-56, 30]];
        let best = null, bs = -1e9; for (const [dx, dy] of offs) { const x = x0 + dx, y = y0 + dy; if (!free(x, y)) continue; const sc = Math.min(dist(x, y, false), 70) - dist(x, y, true) - 0.12 * Math.hypot(dx, dy); if (sc > bs) { bs = sc; best = [x, y]; } }
        if (!best) continue;
        boxes.push([best[0] - sw / 2, best[1] - sh / 2, sw, sh]); const k = out(clamp((t - t0 - n * 0.05) / 0.35)); n++;
        if (k > 0) shield(c, q.r, best[0], best[1], 31, k * (outro ? 1 : 1 - smooth(per.end - 0.8, per.end - 0.3, t)), 0.6 + 0.4 * k);
      }
    }
    hud(c, t, { v, s, z, per, pi, over, intro, outro: fin, live, vx0, vy0, vx1, vy1 });
  }

  /* ---------- stałe elementy ekranu ---------- */
  const MM = { x: 1500, y: 40, w: 380, h: 218 }, bx = [1e9, 1e9, -1e9, -1e9];
  for (const b of border) for (let i = 0; i < b.length; i += 2) { bx[0] = Math.min(bx[0], b[i]); bx[1] = Math.min(bx[1], b[i + 1]); bx[2] = Math.max(bx[2], b[i]); bx[3] = Math.max(bx[3], b[i + 1]); }
  const ms = Math.min((MM.w - 40) / (bx[2] - bx[0]), (MM.h - 26) / (bx[3] - bx[1])), mx = MM.x + MM.w / 2 - ((bx[0] + bx[2]) / 2) * ms, my = MM.y + MM.h / 2 - ((bx[1] + bx[3]) / 2) * ms;
  const introPin = (t) => { const n = F.stops.findIndex((q) => q.k === "B"), i = clamp((1 - clamp((t - 3.2) / 5.6)) * n, 0, n - 1), w = (j) => F.stops[clamp(j, 0, n - 1)].y + 0.9; let v = 0; for (let d = -2; d <= 2; d++) v += lerp(w(Math.floor(i) + d), w(Math.floor(i) + d + 1), i % 1) / 5; return lerp(v, i < n / 2 ? Y1 : 2026.9, 1 - smooth(0, 3, Math.min(i, n - 1 - i))); }; // year shown by the counter and the pin while the intro winds back
  const YE = «ye», TL = { x: 78, y: 962, w: 1764, h: 62 }, tx = (y) => TL.x + (y < YB ? ((y - Y1) / (YB - Y1)) * FB : FB + ((y - YB) / (YE - YB)) * (1 - FB)) * TL.w, NMAX = F.target;
  const nf = (n) => { return String(Math.floor(n + 0.49)).replace(/\B(?=(\d{3})+$)/, ","); };
  function card(c, x, y, w, h, a = 0.95) { c.save(); c.shadowColor = "rgba(20,32,50,.22)"; c.shadowBlur = 18; c.shadowOffsetY = 4; c.fillStyle = `rgba(255,255,255,${a})`; rr(c, x, y, w, h, 14); c.fill(); c.restore(); }
  /* krzywa długości sieci: lata faktyczne, potem plan */
  const curve = []; { let p = 0; for (let y = Y1; y <= 2026; y++) { const f = F.tot.find((q) => q[0] === y); if (f) p = f[1]; curve.push([y, p]); } for (const s of F.stops) if (s.k === "B" || s.k === "P") { const l = curve[curve.length - 1]; const y = Math.max(l[0], s.y); if (l[0] === y) l[1] = Math.max(l[1], s.net); else curve.push([y, s.net]); } const l = curve[curve.length - 1]; if (l[0] < YE - 1) curve.push([YE - 1, l[1]]); }
  function hud(c, t, o) {
    const vis = o.intro ? smooth(1.0, 1.8, t) : o.outro ? 1 - smooth(last.end, last.end + 0.6, t) : 1; if (vis <= 0) return;
    /* minimapa */
    const ma = (o.intro ? 0 : smooth(6.85, 7.05, o.z)) * vis;
    if (ma > 0.01) {
      c.save(); c.globalAlpha = ma; card(c, MM.x, MM.y, MM.w, MM.h); rr(c, MM.x, MM.y, MM.w, MM.h, 14); c.clip();
      c.setTransform(ms, 0, 0, ms, mx, my); c.beginPath(); for (const b of border) { c.moveTo(b[0], b[1]); for (let i = 2; i < b.length; i += 2) c.lineTo(b[i], b[i + 1]); c.closePath(); } c.fillStyle = "#e6ebe4"; c.fill(); c.lineWidth = 1.4 / ms; c.strokeStyle = "#a9b4bd"; c.stroke();
      for (const q of S) { if (t < q.d1) break; if (q.k === "E") continue; if (PLAN(q)) { c.lineWidth = 1.6 / ms; c.strokeStyle = rgb(PC(q)); } else { const h = q.p === o.pi; c.lineWidth = (h ? 2.6 : 1.8) / ms; c.strokeStyle = h && q.k !== "J" ? "#e09a00" : rgb(q.base); } c.stroke(q.low); }
      const w = Math.max(22 / ms, o.vx1 - o.vx0), h = Math.max(13 / ms, o.vy1 - o.vy0), cx = (o.vx0 + o.vx1) / 2, cy = (o.vy0 + o.vy1) / 2;
      c.fillStyle = "rgba(200,20,30,.12)"; c.strokeStyle = "#c8141e"; c.lineWidth = 2.6 / ms; c.fillRect(cx - w / 2, cy - h / 2, w, h); c.strokeRect(cx - w / 2, cy - h / 2, w, h); c.restore();
    }
    const [km, yr0] = netAt(t), yr = o.intro ? Math.floor(introPin(t) + 1e-6) : yr0, fut = !o.intro && o.live ? o.live.k === "B" || o.live.k === "P" || o.live.k === "H" || o.pi >= F.periods.length - 1 : yr > 2026 || (o.pi >= F.periods.length - 1 && !o.intro && t >= o.per.over);
    /* rok i licznik */
    const yv = o.intro ? vis * (1 - smooth(9.0, 9.6, t)) : vis * smooth(0, 0.4, t - F.intro - 2.4) * (1 - o.over);
    if (yv > 0.01) {
      const Y0 = o.intro ? 40 : 656; c.save(); c.globalAlpha = yv; card(c, 1500, Y0, 380, 256); c.textAlign = "left"; c.textBaseline = "alphabetic"; c.fillStyle = fut ? "#c2410c" : "#101d33"; c.font = `800 128px ${FONT}`; c.fontVariantNumeric = "tabular-nums"; { const e = F.stops.length - 1, i = o.live ? F.stops.findIndex((q) => q.id === o.live.id) - (t < o.live.t0 + 0.4 ? 1 : 0) : t >= F.stops[e].t0 ? e : -1; const pl = !o.intro && i >= 0 && F.stops[i].nd; /* między dwoma odcinkami bez daty i na końcu zostaje "no date", nie zapasowy rok 2030 */ if (pl) { c.font = `800 84px ${FONT}`; } c.fillText(pl ? "«oneday»" : String(yr), 1524, Y0 + 116 + (pl ? -10 : 4)); }
      c.fillStyle = "#101d33"; c.font = `800 46px ${FONT}`; const n = nf(km); c.fillText(n, 1526, Y0 + 178); const w = c.measureText(n).width; c.font = `700 26px ${FONT}`; c.fillStyle = "#52607a"; c.fillText("km", 1526 + w + 10, Y0 + 178);
      c.font = `600 21px ${FONT}`; c.fillText(fut ? "«cap1»" : "«cap2»", 1526, Y0 + 209); c.fillStyle = "#75603a"; c.fillText(fut ? "«cap3»" : "«cap4»", 1526, Y0 + 236); c.restore();
    }
    /* oś czasu */
    c.save(); c.globalAlpha = vis; card(c, 40, 940, 1840, 112); const by = TL.y + TL.h - 8, hy = (v) => by - (v / NMAX) * (TL.h - 8);
    const YM = F.stops.ym || (F.stops.ym = F.stops.reduce((o, q) => (o.push(Math.max(o[o.length - 1] || 0, q.y)), o), [])), px = (() => { if (o.intro) return introPin(t); let b = null, j = -1; for (const q of F.stops) { if (q.t0 <= t) { b = q; j++; } else break; } if (!b) return Y1; const a = F.stops[j - 1], f = (q, i) => { let n0 = i, n1 = i; while (n0 > 0 && YM[n0 - 1] === YM[i]) n0--; while (n1 < F.stops.length - 1 && YM[n1 + 1] === YM[i]) n1++; return YM[i] + ((i - n0 + 1) / (n1 - n0 + 2)) * 0.95; }; return lerp(a ? f(a, j - 1) : Y1, f(b, j), smooth(b.t0, b.d1, t)); })();
    const shape = (x1) => { c.beginPath(); c.moveTo(tx(Y1), by); let py = by; for (const [y, v] of curve) { const X1 = Math.min(tx(y + 1), x1), X0 = tx(y); if (X0 > x1) break; c.lineTo(X0, py); py = hy(v); c.lineTo(X1, py); } c.lineTo(x1, by); c.closePath(); };
    c.fillStyle = "#e7ebf0"; shape(tx(YE)); c.fill(); c.save(); c.beginPath(); c.rect(tx(Y1), TL.y - 10, tx(px) - tx(Y1), TL.h + 10); c.clip(); c.fillStyle = "#007a3d"; shape(tx(2027)); c.fill(); if (px > 2027) { c.save(); c.beginPath(); c.rect(tx(2027), TL.y - 10, 400, TL.h + 10); c.clip(); c.fillStyle = "#e24e14"; shape(tx(YE)); c.fill(); c.restore(); } c.restore();
    c.strokeStyle = "#9aa6b5"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(TL.x, by); c.lineTo(TL.x + TL.w, by); c.stroke(); c.font = `700 19px ${FONT}`; c.textAlign = "center"; c.fillStyle = "#52607a";
    for (const y of «ticks») { c.beginPath(); c.moveTo(tx(y), by); c.lineTo(tx(y), by + 6); c.stroke(); c.fillText(String(y), tx(y), by + 27); }
    c.strokeStyle = "#c8141e"; c.lineWidth = 3; c.beginPath(); c.moveTo(tx(px), TL.y - 12); c.lineTo(tx(px), by); c.stroke(); c.fillStyle = "#c8141e"; c.beginPath(); c.arc(tx(px), TL.y - 12, 6, 0, 7); c.fill(); c.restore();
  }
  G.HFMap = { draw, load, need, camera, tilesFor, S };
})(typeof window !== "undefined" ? window : globalThis);
