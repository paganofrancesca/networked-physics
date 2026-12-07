/* Networked Physics — motore dei layout.
 * Solo geometria: riceve nodi, archi e appartenenze gia' registrati e restituisce coordinate.
 * Non crea ne' modifica concetti, archi, assegnazioni, partizioni o metriche; non esegue clustering.
 * Puro (nessun accesso al DOM), deterministico (nessun numero casuale), testabile in Node con d3.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root.d3);
  else root.AtlasLayout = factory(root.d3);
})(typeof self !== 'undefined' ? self : globalThis, function (d3lib) {
  'use strict';
  let d3 = d3lib;
  const GOLD = 2.399963229728653;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const byStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  /* ---------- primitive geometriche ---------- */

  /* disposizione a spirale di Fermat: n punti a densita' uniforme, distanza minima ~ spacing */
  function fermat(n, spacing) {
    const out = [];
    for (let i = 0; i < n; i++) { const r = spacing * Math.sqrt(i + 0.5) * 0.93; const t = i * GOLD; out.push([r * Math.cos(t), r * Math.sin(t)]); }
    return out;
  }

  /* Elimina le sovrapposizioni fra dischi {x,y,r,fixed}. Griglia spaziale: costo ~lineare nel numero di dischi.
     I dischi con fixed=true non si muovono. anchorK riporta ogni disco verso (ax,ay) se presenti. */
  function relaxDisks(items, o) {
    o = Object.assign({ iter: 60, pad: 0, anchorK: 0, tol: 1e-3 }, o || {});
    const n = items.length;
    if (n < 2) return 0;
    let maxR = 0;
    for (const it of items) if (it.r > maxR) maxR = it.r;
    const cell = 2 * maxR + o.pad + 1e-9;
    let worst = 0;
    const dx = new Float64Array(n), dy = new Float64Array(n);
    for (let k = 0; k < o.iter; k++) {
      const grid = new Map();
      for (let i = 0; i < n; i++) {
        const key = Math.floor(items[i].x / cell) + ',' + Math.floor(items[i].y / cell);
        const b = grid.get(key); if (b) b.push(i); else grid.set(key, [i]);
      }
      dx.fill(0); dy.fill(0); worst = 0;
      for (let i = 0; i < n; i++) {
        const a = items[i], cx = Math.floor(a.x / cell), cy = Math.floor(a.y / cell);
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const bucket = grid.get(gx + ',' + gy);
          if (!bucket) continue;
          for (const j of bucket) {
            if (j <= i) continue;
            const b = items[j];
            if (a.fixed && b.fixed) continue;
            let vx = b.x - a.x, vy = b.y - a.y, d = Math.hypot(vx, vy);
            const want = a.r + b.r + o.pad;
            if (d >= want) continue;
            if (d < 1e-9) { const th = ((i * 12.9898 + j * 78.233) % 6.283185); vx = Math.cos(th); vy = Math.sin(th); d = 1; }
            const ov = want - Math.hypot(b.x - a.x, b.y - a.y);
            const ux = vx / d, uy = vy / d;
            if (a.fixed) { dx[j] += ux * ov; dy[j] += uy * ov; }
            else if (b.fixed) { dx[i] -= ux * ov; dy[i] -= uy * ov; }
            else { dx[i] -= ux * ov / 2; dy[i] -= uy * ov / 2; dx[j] += ux * ov / 2; dy[j] += uy * ov / 2; }
            if (ov > worst) worst = ov;
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const it = items[i];
        if (it.fixed) continue;
        let mx = dx[i], my = dy[i];
        const m = Math.hypot(mx, my), cap = it.r * 1.2 + 1e-9;
        if (m > cap) { mx *= cap / m; my *= cap / m; }
        it.x += mx * 0.9; it.y += my * 0.9;
        if (o.anchorK && it.ax !== undefined) { it.x += (it.ax - it.x) * o.anchorK; it.y += (it.ay - it.y) * o.anchorK; }
      }
      if (worst < o.tol) break;
    }
    return worst;
  }

  /* Scaling multidimensionale classico (2 dimensioni) da una matrice di distanze D. Iterazione delle potenze con
     spostamento di Gershgorin: autovettori deterministici. Serve solo come proiezione per il layout. */
  function mds2(D) {
    const n = D.length;
    if (n === 0) return [];
    if (n === 1) return [[0, 0]];
    const B = Array.from({ length: n }, () => new Float64Array(n));
    const rm = new Float64Array(n); let tot = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const d2 = D[i][j] * D[i][j]; rm[i] += d2 / n; tot += d2; }
    tot /= n * n;
    let shift = 0;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) { B[i][j] = -0.5 * (D[i][j] * D[i][j] - rm[i] - rm[j] + tot); s += Math.abs(B[i][j]); }
      if (s > shift) shift = s;
    }
    const mul = (v) => { const w = new Float64Array(n); for (let i = 0; i < n; i++) { let s = shift * v[i]; const Bi = B[i]; for (let j = 0; j < n; j++) s += Bi[j] * v[j]; w[i] = s; } return w; };
    const dot = (a, b) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };
    const eig = (excl) => {
      let v = new Float64Array(n);
      for (let i = 0; i < n; i++) v[i] = Math.sin(1.7 * i + 0.3) + 0.5 * Math.cos(0.71 * i + 1.1);
      const norm = (x) => { const m = Math.sqrt(dot(x, x)) || 1; for (let i = 0; i < n; i++) x[i] /= m; return m; };
      if (excl) { const p = dot(v, excl); for (let i = 0; i < n; i++) v[i] -= p * excl[i]; }
      norm(v);
      for (let it = 0; it < 400; it++) {
        const w = mul(v);
        if (excl) { const p = dot(w, excl); for (let i = 0; i < n; i++) w[i] -= p * excl[i]; }
        if (norm(w) < 1e-12) break;
        v = w;
      }
      return { v, lam: dot(v, mul(v)) - shift };
    };
    const e1 = eig(null), e2 = eig(e1.v);
    const s1 = Math.sqrt(Math.max(e1.lam, 0)), s2 = Math.sqrt(Math.max(e2.lam, 0));
    return Array.from({ length: n }, (_, i) => [e1.v[i] * s1, e2.v[i] * s2]);
  }

  function cosine(a, b) {
    if (!a || !b) return 0;
    let dot = 0, na = 0, nb = 0;
    for (const [k, v] of a) { na += v * v; const w = b.get(k); if (w) dot += v * w; }
    for (const v of b.values()) nb += v * v;
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  }

  function bbox(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  }

  /* Dispone n dischi (raggi radii) vicino a punti guida (anchors), senza sovrapposizioni e con il rapporto
     d'aspetto richiesto: i punti guida sono stirati e scalati, poi i dischi spinti via fino a non toccarsi. */
  function placeDisks(anchors, radii, aspect, o) {
    o = Object.assign({ pad: 0.5, fill: 0.5, iter: 600, anchorK: 0.02, equalize: 0.65 }, o || {});
    const n = anchors.length;
    if (!n) return [];
    let P = anchors.map((a) => [a[0], a[1]]);
    const c = P.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
    P = P.map((p) => [p[0] - c[0], p[1] - c[1]]);
    /* perequazione per rango: pochi punti lontani non devono comprimere tutti gli altri in un angolo.
       Conserva l'ordinamento lungo ogni asse (la distanza resta indicativa, non una misura). */
    if (o.equalize > 0 && n > 3) {
      for (const ax of [0, 1]) {
        const idx = P.map((p, i) => i).sort((i, j) => P[i][ax] - P[j][ax] || i - j);
        const sd = Math.sqrt(P.reduce((v, p) => v + p[ax] * p[ax], 0) / n) || 1;
        const U = new Float64Array(n);
        idx.forEach((i, k) => { U[i] = ((k + 0.5) / n * 2 - 1) * Math.sqrt(3) * sd; });
        for (let i = 0; i < n; i++) P[i][ax] = (1 - o.equalize) * P[i][ax] + o.equalize * U[i];
      }
    }
    let b = bbox(P);
    const area = radii.reduce((s, r) => s + Math.PI * (r + o.pad) * (r + o.pad), 0) / o.fill;
    if (n === 1) return [[0, 0]];
    if (b.w < 1e-9 && b.h < 1e-9) {
      const order = radii.map((r, i) => i).sort((i, j) => radii[j] - radii[i] || i - j);
      const sp = fermat(n, Math.sqrt(area / n / Math.PI) * 1.8);
      order.forEach((idx, k) => { P[idx] = sp[k]; });
    } else {
      const w = Math.max(b.w, b.h * 0.15), h = Math.max(b.h, b.w * 0.15);
      const f = clamp((aspect * h) / w, 0.4, 2.5);
      P = P.map((p) => [p[0] * f, p[1]]);
      const s = Math.sqrt(area / Math.max(w * f * h, 1e-9));
      P = P.map((p) => [p[0] * s, p[1] * s]);
    }
    const items = P.map((p, i) => ({ x: p[0], y: p[1], r: radii[i], ax: p[0], ay: p[1] }));
    relaxDisks(items, { iter: o.iter, pad: o.pad, anchorK: o.anchorK });
    relaxDisks(items, { iter: 300, pad: o.pad, anchorK: 0 });
    /* rapporto d'aspetto finale: si stira l'asse piu' corto (mai si avvicinano i dischi) */
    const ext = bbox(items.flatMap((it) => [[it.x - it.r, it.y - it.r], [it.x + it.r, it.y + it.r]]));
    const cur = ext.w / Math.max(ext.h, 1e-9);
    if (cur < aspect * 0.95) { const f = aspect / cur; for (const it of items) it.x *= f; }
    else if (cur > aspect * 1.05) { const f = cur / aspect; for (const it of items) it.y *= f; }
    return items.map((it) => [it.x, it.y]);
  }

  /* distanza minima fra i punti, al percentile q (0..1): serve a limitare la dimensione dei nodi disegnati */
  function nearestPercentile(pts, q, subset) {
    const n = pts.length;
    if (n < 2) return 1;
    const b = bbox(pts);
    const cell = Math.max(Math.sqrt((Math.max(b.w, 1e-9) * Math.max(b.h, 1e-9)) / n) * 2, 1e-9);
    const grid = new Map();
    pts.forEach((p, i) => { const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); const g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); });
    const nn = [];
    const from = subset || null, m = from ? from.length : n;
    for (let ii = 0; ii < m; ii++) {
      const i = from ? from[ii] : ii;
      const p = pts[i], cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
      let best = Infinity;
      for (let R = 1; R <= 4 && best === Infinity; R++) {
        for (let gx = cx - R; gx <= cx + R; gx++) for (let gy = cy - R; gy <= cy + R; gy++) {
          const g = grid.get(gx + ',' + gy);
          if (g) for (const j of g) if (j !== i) { const d = Math.hypot(pts[j][0] - p[0], pts[j][1] - p[1]); if (d < best) best = d; }
        }
      }
      if (best !== Infinity) nn.push(best);
    }
    nn.sort((a, b2) => a - b2);
    return nn.length ? nn[Math.floor(clamp(q, 0, 1) * (nn.length - 1))] : 1;
  }

  /* ---------- Knowledge Map: territori L3 > regioni L2 > punti L1, un solo sistema di coordinate ---------- */
  /* ctx: { atoms:[{id,l2,l3}], terrVec: Map(l3 -> Map(corso -> peso)), aspect }
     Ogni concetto ha un solo padre (nessuna appartenenza secondaria): le regioni si annidano per costruzione.
     L'area di ogni regione e' proporzionale al numero di concetti L1 che contiene. */
  const TERR_PAL = ['#3F7CAC', '#C26A4A', '#5B9A6F', '#8E6BB5', '#C4A03A', '#4AA3A2', '#B65C8A', '#7A8B4E', '#6C7FB8', '#B58355', '#4E8F8F', '#A85D5D'];
  function knowledgeMap(ctx) {
    const aspect = ctx.aspect || 1.4;
    const fams = new Map();
    for (const a of ctx.atoms) {
      let f = fams.get(a.l2);
      if (!f) { f = { id: a.l2, l3: a.l3, atoms: [] }; fams.set(a.l2, f); }
      f.atoms.push(a.id);
    }
    for (const f of fams.values()) {
      f.atoms.sort(byStr);
      const cs = f.atoms.map((id) => ({ id, r: 1 }));
      d3.packSiblings(cs);
      const e = d3.packEnclose(cs);
      f.atomPos = cs.map((c) => [c.x - e.x, c.y - e.y, c.id]);
      f.r = e.r + 0.6;
    }
    const terr = new Map();
    for (const f of fams.values()) {
      let t = terr.get(f.l3);
      if (!t) { t = { id: f.l3, fams: [], n: 0 }; terr.set(f.l3, t); }
      t.fams.push(f); t.n += f.atoms.length;
    }
    for (const t of terr.values()) {
      t.fams.sort((a, b) => b.r - a.r || byStr(a.id, b.id));
      const cs = t.fams.map((f) => ({ r: f.r + 0.35, f }));
      d3.packSiblings(cs);
      const e = d3.packEnclose(cs);
      t.famPos = cs.map((c) => [c.x - e.x, c.y - e.y, c.f]);
      t.r = e.r + 0.9;
    }
    const tl = [...terr.values()].sort((a, b) => b.n - a.n || byStr(a.id, b.id));
    let anchors;
    if (ctx.terrVec && ctx.terrVec.size) {
      const D = tl.map((ta, i) => tl.map((tb, j) => (i === j ? 0 : 1 - cosine(ctx.terrVec.get(ta.id), ctx.terrVec.get(tb.id)))));
      anchors = mds2(D);
    } else anchors = tl.map(() => [0, 0]);
    const centers = placeDisks(anchors, tl.map((t) => t.r), aspect, { pad: 1.3, fill: 0.55 });
    const atomPos = new Map(), famPos = new Map(), terrPos = new Map();
    tl.forEach((t, i) => {
      t.x = centers[i][0]; t.y = centers[i][1];
      const hullPts = [];
      for (const [fx, fy, f] of t.famPos) {
        f.x = t.x + fx; f.y = t.y + fy;
        famPos.set(f.id, { x: f.x, y: f.y, r: f.r, l3: t.id, n: f.atoms.length });
        for (let k = 0; k < 14; k++) { const th = (2 * Math.PI * k) / 14; hullPts.push([f.x + (f.r + 0.5) * Math.cos(th), f.y + (f.r + 0.5) * Math.sin(th)]); }
        for (const [ax, ay, id] of f.atomPos) atomPos.set(id, [f.x + ax, f.y + ay]);
      }
      terrPos.set(t.id, { x: t.x, y: t.y, r: t.r, n: t.n, hull: convexHull(hullPts) });
    });
    /* colori: coloratura golosa, i territori vicini ricevono tinte diverse */
    const colorOf = new Map();
    for (const t of tl) {
      const used = new Map();
      for (const u of tl) {
        if (u === t || !colorOf.has(u.id)) continue;
        const d = Math.hypot(u.x - t.x, u.y - t.y) - u.r - t.r;
        if (d < Math.max(u.r, t.r) * 0.8 + 3) used.set(colorOf.get(u.id), (used.get(colorOf.get(u.id)) || 0) + 1);
      }
      let best = 0, bu = Infinity;
      for (let c = 0; c < TERR_PAL.length; c++) { const v = used.get(c) || 0; if (v < bu) { bu = v; best = c; } }
      colorOf.set(t.id, best);
    }
    return { atomPos, famPos, terrPos, colorOf, palette: TERR_PAL, order: tl.map((t) => t.id) };
  }

  function convexHull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  /* ---------- Course-centred / Shared Knowledge: costellazioni ---------- */
  /* ctx: { courses:[{id,ciclo}], units:[{id,sector,label}], edges:[[corso,unita]], vec: Map(corso -> Map(chiave -> peso)), aspect }
     opts: { gapScale, spacing, shareOnly }
     - corsi: proiezione 2D (MDS) della somiglianza coseno fra le distribuzioni dei concetti, poi dischi senza sovrapposizioni;
     - unita' esclusive: orbite concentriche locali attorno al proprio corso, ordinate per settore (famiglia);
     - unita' condivise: posizione intermedia fra i corsi incidenti, disposte a spirale e liberate dalle collisioni. */
  function orbit(n, s, r0) {
    const pts = []; let ring = 0, r = r0;
    while (pts.length < n) {
      r = r0 + ring * s * 0.95;
      const cap = Math.max(1, Math.floor((2 * Math.PI * r) / s));
      const m = Math.min(cap, n - pts.length);
      const off = ring * 0.9;
      for (let j = 0; j < m; j++) { const th = off + (2 * Math.PI * j) / m; pts.push([r * Math.cos(th), r * Math.sin(th)]); }
      ring++;
    }
    return { pts, R: (n ? r : r0 * 0.6) + 0.8 * s };
  }
  function constellation(ctx, opts) {
    opts = Object.assign({ gapScale: 1, spacing: 1, shareOnly: false }, opts || {});
    const s = opts.spacing, aspect = ctx.aspect || 1.4;
    const courses = ctx.courses.slice().sort((a, b) => byStr(a.id, b.id));
    const cIdx = new Map(courses.map((c, i) => [c.id, i]));
    const inc = new Map();
    for (const [c, u] of ctx.edges) { if (!cIdx.has(c)) continue; let l = inc.get(u); if (!l) inc.set(u, (l = [])); if (!l.includes(c)) l.push(c); }
    const units = new Map(ctx.units.map((u) => [u.id, u]));
    const excl = new Map(courses.map((c) => [c.id, []]));
    const groups = new Map();
    for (const [u, cs] of inc) {
      if (!units.has(u)) continue;
      cs.sort(byStr);
      if (cs.length === 1) excl.get(cs[0]).push(units.get(u));
      else { const k = cs.join('|'); let g = groups.get(k); if (!g) groups.set(k, (g = { cs, units: [] })); g.units.push(units.get(u)); }
    }
    const pos = new Map();
    const radius = new Map(), orb = new Map();
    for (const c of courses) {
      const list = excl.get(c.id).sort((a, b) => byStr(a.sector || '', b.sector || '') || byStr(a.label || '', b.label || '') || byStr(a.id, b.id));
      const o = orbit(list.length, s, opts.shareOnly ? 1.0 * s : 1.5 * s);
      orb.set(c.id, { list, o }); radius.set(c.id, o.R);
    }
    /* distribuzione dei concetti dei corsi (somiglianza), poi MDS e dischi */
    const D = courses.map((a, i) => courses.map((b, j) => (i === j ? 0 : 1 - cosine(ctx.vec && ctx.vec.get(a.id), ctx.vec && ctx.vec.get(b.id)))));
    const anchors = courses.length > 2 ? mds2(D) : courses.map((c, i) => [i - (courses.length - 1) / 2, 0]);
    const shareCount = new Map();
    const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
    for (const g of groups.values()) for (let i = 0; i < g.cs.length; i++) for (let j = i + 1; j < g.cs.length; j++) { const k = pairKey(g.cs[i], g.cs[j]); shareCount.set(k, (shareCount.get(k) || 0) + g.units.length); }
    const gapOf = (a, b) => { const m = shareCount.get(pairKey(a, b)) || 0; return (m ? 1.9 * Math.sqrt(m) * s + 0.8 * s : 0.9 * s) * opts.gapScale; };
    const radii = courses.map((c) => radius.get(c.id));
    const meanGap = courses.length > 1 ? 1.5 * s * opts.gapScale : 0;
    let P = courses.length === 1 ? [[0, 0]] : placeDisks(anchors, radii.map((r) => r + meanGap / 2), aspect, { pad: 0.3 * s, fill: 0.5, iter: 500, anchorK: 0.02 });
    /* intervalli fra corsi che condividono unita': distanza minima tra i bordi pari al gruppo condiviso */
    if (courses.length > 1) {
      const items = P.map((p, i) => ({ x: p[0], y: p[1], r: radii[i], ax: p[0], ay: p[1] }));
      for (let it = 0; it < 220; it++) {
        for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
          const a = items[i], b = items[j];
          const need = radii[i] + radii[j] + gapOf(courses[i].id, courses[j].id);
          let vx = b.x - a.x, vy = b.y - a.y, d = Math.hypot(vx, vy);
          if (d < 1e-9) { vx = Math.cos(i + j); vy = Math.sin(i + j); d = 1; }
          const m = shareCount.get(pairKey(courses[i].id, courses[j].id)) || 0;
          let f = 0;
          if (d < need) f = (need - d) * 0.5;
          else if (m && d > need * 1.25) f = -(d - need * 1.25) * 0.02 * Math.min(1, m / 4);
          a.x -= (vx / d) * f * 0.5; a.y -= (vy / d) * f * 0.5; b.x += (vx / d) * f * 0.5; b.y += (vy / d) * f * 0.5;
        }
        for (const q of items) { q.x += (q.ax - q.x) * 0.004; q.y += (q.ay - q.y) * 0.004; }
      }
      relaxDisks(items.map((q, i) => Object.assign(q, { r: radii[i] })), { iter: 200, pad: 0.3 * s });
      P = items.map((q) => [q.x, q.y]);
      const ext = bbox(items.flatMap((q) => [[q.x - q.r, q.y - q.r], [q.x + q.r, q.y + q.r]]));
      const cur = ext.w / Math.max(ext.h, 1e-9);
      if (cur < aspect * 0.85) { const f = aspect / cur; P = P.map((p) => [p[0] * f, p[1]]); }
      else if (cur > aspect * 1.15) { const f = cur / aspect; P = P.map((p) => [p[0], p[1] * f]); }
    }
    const centers = new Map();
    courses.forEach((c, i) => { centers.set(c.id, P[i]); pos.set(c.id, [P[i][0], P[i][1]]); });
    for (const c of courses) {
      const { list, o } = orb.get(c.id), [cx, cy] = centers.get(c.id);
      list.forEach((u, i) => pos.set(u.id, [cx + o.pts[i][0], cy + o.pts[i][1]]));
    }
    /* unita' condivise: baricentro dei corsi incidenti (fra i bordi per le coppie), spirale locale */
    const items = [];
    for (const c of courses) { const [x, y] = centers.get(c.id); items.push({ x, y, r: 1.0 * s, fixed: true }); for (const u of orb.get(c.id).list) { const p = pos.get(u.id); items.push({ x: p[0], y: p[1], r: 0.42 * s, fixed: true }); } }
    const movable = [];
    const keys = [...groups.keys()].sort();
    for (const k of keys) {
      const g = groups.get(k);
      let cx, cy;
      if (g.cs.length === 2) {
        const a = centers.get(g.cs[0]), b = centers.get(g.cs[1]);
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const ra = radius.get(g.cs[0]), rb = radius.get(g.cs[1]);
        const t = clamp((ra + (d - ra - rb) / 2) / d, 0.15, 0.85);
        cx = a[0] + (b[0] - a[0]) * t; cy = a[1] + (b[1] - a[1]) * t;
      } else {
        cx = g.cs.reduce((v, c) => v + centers.get(c)[0], 0) / g.cs.length;
        cy = g.cs.reduce((v, c) => v + centers.get(c)[1], 0) / g.cs.length;
      }
      g.units.sort((a, b) => byStr(a.sector || '', b.sector || '') || byStr(a.label || '', b.label || '') || byStr(a.id, b.id));
      const sp = fermat(g.units.length, 1.0 * s);
      g.units.forEach((u, i) => { const it = { x: cx + sp[i][0], y: cy + sp[i][1], r: 0.45 * s, id: u.id, ax: cx + sp[i][0], ay: cy + sp[i][1] }; movable.push(it); items.push(it); });
    }
    if (movable.length) {
      relaxDisks(items, { iter: 160, pad: 0.12 * s, anchorK: 0.015 });
      for (const it of movable) pos.set(it.id, [it.x, it.y]);
    }
    return { pos, centers, radius, shared: movable.length };
  }

  /* ---------- By community ---------- */
  /* ctx: { nodes:[{id,kind,ciclo,label,com}], edges:[[a,b]], aspect }
     Usa la partizione gia' presente (attributo com): nessun nuovo algoritmo di community detection.
     Le comunita' sono dischi sull'intero piano; la vicinanza riflette le connessioni fra comunita'. */
  function communityLayout(ctx) {
    const aspect = ctx.aspect || 1.4;
    const groups = new Map();
    for (const n of ctx.nodes) { const k = n.com === undefined || n.com === null ? -1 : n.com; let g = groups.get(k); if (!g) groups.set(k, (g = [])); g.push(n); }
    const keys = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length || a - b);
    const comOf = new Map(); for (const [k, m] of groups) for (const n of m) comOf.set(n.id, k);
    const w = new Map(), tot = new Map();
    for (const [a, b] of ctx.edges) {
      const ka = comOf.get(a), kb = comOf.get(b);
      if (ka === undefined || kb === undefined) continue;
      tot.set(ka, (tot.get(ka) || 0) + 1); tot.set(kb, (tot.get(kb) || 0) + 1);
      if (ka !== kb) { const k = ka < kb ? ka + '|' + kb : kb + '|' + ka; w.set(k, (w.get(k) || 0) + 1); }
    }
    const S = keys.map((a) => keys.map((b) => {
      if (a === b) return 0;
      const k = a < b ? a + '|' + b : b + '|' + a;
      const v = w.get(k) || 0;
      return v ? v / Math.sqrt((tot.get(a) || 1) * (tot.get(b) || 1)) : 0;
    }));
    let mx = 0; for (const r of S) for (const v of r) if (v > mx) mx = v;
    const D = S.map((r, i) => r.map((v, j) => (i === j ? 0 : 1 - (mx ? v / mx : 0) * 0.9)));
    const anchors = keys.length > 1 ? mds2(D) : [[0, 0]];
    const sp = 1.0;
    const radii = keys.map((k) => sp * Math.sqrt(groups.get(k).length) * 0.62 + 1.4);
    const centers = placeDisks(anchors, radii, aspect, { pad: 1.2, fill: 0.5 });
    const pos = new Map(), regions = [];
    keys.forEach((k, ci) => {
      const m = groups.get(k).slice().sort((a, b) => (a.kind === 'course' ? 0 : 1) - (b.kind === 'course' ? 0 : 1) || byStr(a.ciclo || '', b.ciclo || '') || byStr(a.label || '', b.label || '') || byStr(a.id, b.id));
      const f = fermat(m.length, sp);
      m.forEach((n, i) => pos.set(n.id, [centers[ci][0] + f[i][0], centers[ci][1] + f[i][1]]));
      regions.push({ com: k, x: centers[ci][0], y: centers[ci][1], r: radii[ci], n: m.length });
    });
    return { pos, regions };
  }

  /* ---------- Bipartite e Circular su insiemi filtrati ---------- */
  /* ctx: { courses:[{id,ciclo,label,com}], units:[{id,label,com}], edges:[[corso,unita]], aspect }
     Euristica del baricentro (alternata) per ridurre gli incroci; i concetti, se troppi per una colonna, vanno in griglia. */
  function bipartiteLayout(ctx) {
    const aspect = ctx.aspect || 1.4;
    let cs = ctx.courses.slice().sort((a, b) => byStr(a.ciclo || '', b.ciclo || '') || byStr(a.label || '', b.label || '') || byStr(a.id, b.id));
    let us = ctx.units.slice().sort((a, b) => byStr(a.label || '', b.label || '') || byStr(a.id, b.id));
    const adjC = new Map(), adjU = new Map();
    for (const [c, u] of ctx.edges) { (adjC.get(c) || adjC.set(c, []).get(c)).push(u); (adjU.get(u) || adjU.set(u, []).get(u)).push(c); }
    const sortBy = (list, adj, other) => {
      const idx = new Map(other.map((x, i) => [x.id, i]));
      const key = new Map(list.map((x, i) => { const a = (adj.get(x.id) || []).filter((o) => idx.has(o)); return [x.id, a.length ? a.reduce((s, o) => s + idx.get(o), 0) / a.length : 1e9 + i]; }));
      return list.slice().sort((a, b) => key.get(a.id) - key.get(b.id) || byStr(a.id, b.id));
    };
    for (let it = 0; it < 6; it++) { us = sortBy(us, adjU, cs); cs = sortBy(cs, adjC, us); }
    const pos = new Map();
    const H = 2, W = 2 * aspect;
    cs.forEach((c, i) => pos.set(c.id, [-W / 2, cs.length > 1 ? -H / 2 + (H * i) / (cs.length - 1) : 0]));
    const nU = us.length;
    if (nU <= 120) {
      us.forEach((u, i) => pos.set(u.id, [W / 2, nU > 1 ? -H / 2 + (H * i) / (nU - 1) : 0]));
    } else {
      /* molti concetti: fasce orizzontali allineate ai corsi (ogni concetto sta alla quota media dei corsi che lo trattano) */
      const width = W * 0.7;
      const cell = Math.sqrt((width * H) / nU);
      const rows = Math.max(1, Math.floor(H / cell));
      const cap = Math.ceil((nU / rows) * 1.3);
      const cy = new Map(cs.map((c, i) => [c.id, cs.length > 1 ? -H / 2 + (H * i) / (cs.length - 1) : 0]));
      const ys = us.map((u) => { const v = (adjU.get(u.id) || []).filter((c) => cy.has(c)).map((c) => cy.get(c)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; });
      const order = us.map((u, i) => i).sort((i, j) => ys[i] - ys[j] || i - j);
      const fill = new Array(rows).fill(0), slot = new Map();
      for (const i of order) {
        const r0 = clamp(Math.round(((ys[i] + H / 2) / H) * (rows - 1)), 0, rows - 1);
        let r = r0;
        for (let d = 0; d < rows; d++) {
          const a = r0 - d, b = r0 + d;
          if (a >= 0 && fill[a] < cap) { r = a; break; }
          if (b < rows && fill[b] < cap) { r = b; break; }
        }
        slot.set(us[i].id, [r, fill[r]++]);
      }
      us.forEach((u) => { const [r, c] = slot.get(u.id); pos.set(u.id, [W / 2 - width + (width * c) / Math.max(cap - 1, 1), -H / 2 + (H * r) / Math.max(rows - 1, 1)]); });
    }
    return { pos };
  }
  function circularLayout(ctx) {
    const aspect = ctx.aspect || 1.4;
    const n = ctx.nodes.length, pos = new Map();
    if (!n) return { pos };
    const isC = (x) => x.kind === 'course';
    const cs = ctx.nodes.filter(isC).sort((a, b) => (a.com ?? -1) - (b.com ?? -1) || byStr(a.ciclo || '', b.ciclo || '') || byStr(a.label || '', b.label || '') || byStr(a.id, b.id));
    const us = ctx.nodes.filter((x) => !isC(x)).sort((a, b) => (a.com ?? -1) - (b.com ?? -1) || byStr(a.label || '', b.label || '') || byStr(a.id, b.id));
    /* ogni concetto si colloca all'angolo medio dei corsi che lo trattano: gli archi restano corti e si incrociano meno */
    const ang = new Map(cs.map((c, i) => [c.id, (2 * Math.PI * (i + 0.5)) / Math.max(cs.length, 1)]));
    const adj = new Map();
    for (const [a, b] of ctx.edges) { for (const [c, u] of [[a, b], [b, a]]) if (ang.has(c) && !ang.has(u)) { let l = adj.get(u); if (!l) adj.set(u, (l = [])); l.push(ang.get(c)); } }
    const seq = cs.map((c) => ({ id: c.id, a: ang.get(c.id), t: 0 }));
    us.forEach((u, i) => {
      const l = adj.get(u.id);
      let a;
      if (l && l.length) { const sx = l.reduce((v, t) => v + Math.cos(t), 0), sy = l.reduce((v, t) => v + Math.sin(t), 0); a = Math.atan2(sy, sx); if (a < 0) a += 2 * Math.PI; if (Math.hypot(sx, sy) < 1e-9) a = l[0]; }
      else a = (2 * Math.PI * (i + 0.5)) / Math.max(us.length, 1);
      seq.push({ id: u.id, a, t: 1 });
    });
    seq.sort((p, q) => p.a - q.a || p.t - q.t || byStr(p.id, q.id));
    seq.forEach((e, i) => { const th = (2 * Math.PI * i) / n - Math.PI / 2; pos.set(e.id, [Math.cos(th), Math.sin(th)]); });
    return { pos };
  }

  /* ---------- Topic-centred ---------- */
  /* ctx: { nodes:[{id,kind,com}], edges:[[a,b]], aspect }
     Gli argomenti stanno su una spirale di Fermat ordinata per comunita' (esistente); ogni corso nel baricentro degli argomenti
     che tratta, poi liberato dalle sovrapposizioni con gli altri corsi. Sui sottoinsiemi la spirale si ricalcola solo su quelli visibili. */
  function topicLayout(ctx) {
    const aspect = ctx.aspect || 1.4, pos = new Map();
    const units = ctx.nodes.filter((n) => n.kind !== 'course').sort((a, b) => (a.com ?? -1) - (b.com ?? -1) || byStr(a.id, b.id));
    const courses = ctx.nodes.filter((n) => n.kind === 'course').sort((a, b) => byStr(a.id, b.id));
    const sp = fermat(units.length, 1);
    units.forEach((u, i) => pos.set(u.id, [sp[i][0] * aspect, sp[i][1]]));
    const lk = new Map();
    for (const [a, b] of ctx.edges) { for (const [c, u] of [[a, b], [b, a]]) if (pos.has(u) && !pos.has(c)) { let l = lk.get(c); if (!l) lk.set(c, (l = [])); l.push(u); } }
    const R = units.length ? Math.sqrt(units.length) * 0.93 : 3;
    const items = [];
    units.forEach((u) => { const p = pos.get(u.id); items.push({ x: p[0], y: p[1], r: 0.42, fixed: true }); });
    const mov = [];
    courses.forEach((c, k) => {
      const l = lk.get(c.id) || [];
      let x, y;
      if (l.length) { x = l.reduce((v, id) => v + pos.get(id)[0], 0) / l.length; y = l.reduce((v, id) => v + pos.get(id)[1], 0) / l.length; }
      else { x = aspect * (R + 2.2); y = (k - (courses.length - 1) / 2) * 1.4; }
      const it = { x, y, r: 0.95, ax: x, ay: y, id: c.id };
      mov.push(it); items.push(it);
    });
    if (mov.length) relaxDisks(items, { iter: 220, pad: 0.15, anchorK: 0.02 });
    for (const it of mov) pos.set(it.id, [it.x, it.y]);
    return { pos };
  }

  /* ---------- Force-directed, raffinamento delle posizioni esistenti ---------- */
  /* ctx: { nodes:[{id,kind,x,y}], edges:[[a,b,peso?]], aspect }  — x,y: posizioni di partenza (gia' registrate) */
  function forceLayout(ctx, o) {
    o = Object.assign({ ticks: 260 }, o || {});
    const aspect = ctx.aspect || 1.4;
    const ns = ctx.nodes.map((n) => ({ id: n.id, kind: n.kind, x: n.x * 300, y: n.y * 300 }));
    const idx = new Map(ns.map((n, i) => [n.id, i]));
    const deg = new Float64Array(ns.length);
    const links = [];
    for (const [a, b, w] of ctx.edges) { if (!idx.has(a) || !idx.has(b)) continue; links.push({ source: idx.get(a), target: idx.get(b), w: w || 1 }); deg[idx.get(a)]++; deg[idx.get(b)]++; }
    ns.forEach((n, i) => { n.r = n.kind === 'course' ? 3.2 : 1.35; n.deg = deg[i]; });
    const leaf = (i) => deg[i] <= 1;
    const sim = d3.forceSimulation(ns).stop()
      .force('link', d3.forceLink(links).distance((l) => (leaf(l.source.index !== undefined ? l.source.index : l.source) || leaf(l.target.index !== undefined ? l.target.index : l.target) ? 7 : 26)).strength(0.55))
      .force('charge', d3.forceManyBody().strength((n) => (n.kind === 'course' ? -55 : -6)).theta(0.9).distanceMax(220))
      .force('collide', d3.forceCollide((n) => n.r).strength(0.9).iterations(2))
      .force('x', d3.forceX(0).strength(0.035))
      .force('y', d3.forceY(0).strength(0.035 * aspect));
    for (let k = 0; k < o.ticks; k++) sim.tick();
    const pos = new Map();
    const b = bbox(ns.map((n) => [n.x, n.y]));
    const cur = b.w / Math.max(b.h, 1e-9);
    const fx = cur < aspect * 0.85 ? aspect / cur : 1, fy = cur > aspect * 1.15 ? cur / aspect : 1;
    for (const n of ns) pos.set(n.id, [n.x * fx, n.y * fy]);
    return { pos };
  }

  return { fermat, relaxDisks, mds2, cosine, bbox, placeDisks, nearestPercentile, knowledgeMap, constellation, communityLayout,
    bipartiteLayout, circularLayout, forceLayout, topicLayout, convexHull, TERR_PAL, setD3(x) { d3 = x; } };
});
