/* Networked Physics — Course Comparison.
 * Confronto tra insegnamenti selezionati: concetti esclusivi e condivisi a tutte le risoluzioni,
 * Venn per due insegnamenti, UpSet per più insegnamenti, tabelle dei concetti condivisi, profilo
 * di similarità attraverso le scale. Tutti i valori sono calcolati dai dati (analytics).
 */
(() => {
'use strict';
const C = window.AtlasCore;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const an = () => C.analytics();

const st = { sel: [], built: false, lvl: 'L1' };
const MAXSEL = 6;

function units(c, lvl) { return new Set(Object.keys(an().levels[lvl].membership[c] || {})); }
function jacc(A, B) { const u = new Set([...A, ...B]); let i = 0; for (const x of A) if (B.has(x)) i++; return u.size ? i / u.size : 0; }
function cos(A, B) { let i = 0; for (const x of A) if (B.has(x)) i++; return A.size && B.size ? i / Math.sqrt(A.size * B.size) : 0; }

function pairStats(a, b, lvl) {
  const A = units(a, lvl), B = units(b, lvl);
  const shared = [...A].filter((x) => B.has(x));
  return {
    onlyA: A.size - shared.length, onlyB: B.size - shared.length, shared: shared.length, sharedUnits: shared,
    jaccard: jacc(A, B), cosine: cos(A, B), sizeA: A.size, sizeB: B.size,
  };
}

function kpiBar(label, v, color) {
  return `<div class="cbar"><span class="cbl">${label}</span><span class="cbv">${C.pct(v)}</span>
    <div class="cbt"><i style="width:${(v * 100).toFixed(1)}%;background:${color}"></i></div></div>`;
}

function venn(a, b, lvl) {
  const s = pairStats(a, b, lvl);
  const W = 260, Hh = 170, ra = 62, rb = 62;
  const scale = Math.max(s.sizeA, s.sizeB, 1);
  const rA = Math.max(14, ra * Math.sqrt(s.sizeA / scale)), rB = Math.max(14, rb * Math.sqrt(s.sizeB / scale));
  /* intersezione nulla: cerchi disgiunti (distanza > rA + rB); altrimenti sovrapposizione crescente con Jaccard */
  const d = s.shared === 0 ? rA + rB + 10
    : Math.max(Math.abs(rA - rB) + 6, Math.min(rA + rB - 8, (rA + rB) * (1 - 0.55 * s.jaccard) - 6));
  const cxA = W / 2 - d / 2, cxB = W / 2 + d / 2, cy = Hh / 2;
  return `<svg viewBox="0 0 ${W} ${Hh}" class="venn" aria-label="Venn ${lvl}">
    <circle cx="${cxA}" cy="${cy}" r="${rA}" fill="${C.COL.tri}" fill-opacity="0.25" stroke="${C.COL.tri}"/>
    <circle cx="${cxB}" cy="${cy}" r="${rB}" fill="${C.COL.mag}" fill-opacity="0.25" stroke="${C.COL.mag}"/>
    <text x="${cxA - rA / 2}" y="${cy + 4}" text-anchor="middle" font-size="12" fill="var(--text)">${s.onlyA}</text>
    <text x="${(cxA + cxB) / 2}" y="${s.shared === 0 ? cy + Math.max(rA, rB) + 14 : cy + 4}" text-anchor="middle" font-size="12" fill="var(--text)">${s.shared === 0 ? '0 shared' : s.shared}</text>
    <text x="${cxB + rB / 2}" y="${cy + 4}" text-anchor="middle" font-size="12" fill="var(--text)">${s.onlyB}</text>
  </svg>`;
}

function upset(lvl) {
  const sets = st.sel.map((c) => ({ c, u: units(c, lvl) }));
  const all = new Set(sets.flatMap((s) => [...s.u]));
  const sig = new Map();
  for (const u of all) {
    const key = sets.filter((s) => s.u.has(u)).map((s) => s.c).sort().join('|');
    if (!sig.has(key)) sig.set(key, []);
    sig.get(key).push(u);
  }
  const rows = [...sig.entries()].map(([k, us]) => ({ members: k.split('|'), n: us.length, units: us }))
    .sort((x, y) => y.n - x.n).slice(0, 20);
  const W = 640, rowH = 16, barW = 180, colW = 16;
  const H1 = 130, H2 = rows.length * rowH + 20 + sets.length * rowH;
  const maxN = Math.max(1, ...rows.map((r) => r.n));
  const maxSet = Math.max(1, ...sets.map((s) => s.u.size));
  let svg = `<svg viewBox="0 0 ${W} ${H1 + H2 + 20}" class="upset" width="100%">`;
  rows.forEach((r, i) => {
    const x = 220 + i * colW;
    svg += `<rect x="${x}" y="${H1 - r.n / maxN * (H1 - 20)}" width="${colW - 4}" height="${r.n / maxN * (H1 - 20)}" fill="var(--lvl, #148B8B)"/>`;
    svg += `<text x="${x + (colW - 4) / 2}" y="${H1 - r.n / maxN * (H1 - 20) - 3}" text-anchor="middle" font-size="9" fill="var(--text)">${r.n}</text>`;
    sets.forEach((s, j) => {
      const y = H1 + 10 + j * rowH;
      const on = r.members.includes(s.c);
      svg += `<circle cx="${x + (colW - 4) / 2}" cy="${y + rowH * 0.5 + 6}" r="${on ? 4 : 2}" fill="${on ? 'var(--text)' : 'var(--line)'}"/>`;
      if (on && j < sets.length - 1) {
        const onIdx = sets.map((ss, jj) => (r.members.includes(ss.c) ? jj : -1)).filter((v) => v >= 0);
        if (onIdx.length > 1) svg += `<line x1="${x + (colW - 4) / 2}" x2="${x + (colW - 4) / 2}" y1="${H1 + 10 + onIdx[0] * rowH + rowH * 0.5 + 6}" y2="${H1 + 10 + onIdx[onIdx.length - 1] * rowH + rowH * 0.5 + 6}" stroke="var(--text)" stroke-width="1.5"/>`;
      }
    });
  });
  sets.forEach((s, j) => {
    const y = H1 + 10 + j * rowH;
    const w = (s.u.size / maxSet) * 150;
    svg += `<rect x="${220 - 10 - w}" y="${y + 2}" width="${w}" height="${rowH - 6}" fill="${s.c && an().courses[s.c].ciclo === 'Triennale' ? C.COL.tri : C.COL.mag}"/>`;
    svg += `<text x="${220 - 14 - w}" y="${y + rowH / 2 + 2}" text-anchor="end" font-size="10" fill="var(--text)">${C.esc(an().courses[s.c].label.slice(0, 40))} · ${s.u.size}</text>`;
  });
  svg += '</svg>';
  return svg;
}

function profile(a, b) {
  const pts = C.LVL_KEYS.map((k) => ({ k, v: pairStats(a, b, k).jaccard, ready: C.infoOf(k).status === 'ready' }));
  const W = 260, Hh = 120, P = 28;
  const x = (i) => P + i * ((W - 2 * P) / 2);
  const y = (v) => Hh - 18 - v * (Hh - 36);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.v)}`).join('');
  return `<svg viewBox="0 0 ${W} ${Hh}" class="profile">
    <line x1="${P}" y1="${y(0)}" x2="${W - P}" y2="${y(0)}" stroke="var(--line)"/>
    <path d="${path}" fill="none" stroke="var(--text)" stroke-width="1.6"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="4" fill="${C.LVL_COL[p.k]}"/>
      <text x="${x(i)}" y="${y(p.v) - 8}" text-anchor="middle" font-size="10" fill="var(--text)">${C.pct(p.v)}</text>
      <text x="${x(i)}" y="${Hh - 4}" text-anchor="middle" font-size="10" fill="var(--text)">${p.k}${p.ready ? '' : ' (draft)'}</text>`).join('')}
  </svg>`;
}


/* ---------- 3 o 4 corsi: stessa grafica del confronto a due ---------- */
const SET_COL = ['#2b6cb0', '#d65a46', '#2a9d8f', '#e9a23b', '#8e5ea2', '#6b7b8c'];
const setCol = (i) => SET_COL[i % SET_COL.length];
const short = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
/* Diagrammi di Venn classici (non in scala): 3 cerchi, 4 ellissi. Le coordinate sono normalizzate in [-1, 1]; il centro di ogni regione e' calcolato campionando una griglia. */
const SHAPES = {
  3: { scale: 125, list: [{ cx: 0, cy: -0.27, rx: 0.5, ry: 0.5, th: 0 }, { cx: -0.3, cy: 0.2, rx: 0.5, ry: 0.5, th: 0 }, { cx: 0.3, cy: 0.2, rx: 0.5, ry: 0.5, th: 0 }] },
  4: { scale: 140, list: [
    { cx: -0.1616, cy: 0.1052, rx: 0.62, ry: 0.30, th: 0.5069 }, { cx: -0.0625, cy: -0.1182, rx: 0.62, ry: 0.30, th: 0.5629 },
    { cx: 0.0625, cy: -0.1182, rx: 0.62, ry: 0.30, th: -0.5629 }, { cx: 0.1616, cy: 0.1052, rx: 0.62, ry: 0.30, th: -0.5069 }] },
};
const inShape = (e, x, y) => { const c = Math.cos(e.th), sn = Math.sin(e.th), dx = x - e.cx, dy = y - e.cy; const u = dx * c + dy * sn, v = -dx * sn + dy * c; return (u / e.rx) ** 2 + (v / e.ry) ** 2 <= 1; };
const regionCache = {};
function regionsOf(n) {
  if (regionCache[n]) return regionCache[n];
  const sh = SHAPES[n].list, G = 150, acc = new Map();
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
    const x = -1 + 2 * (i + 0.5) / G, y = -1 + 2 * (j + 0.5) / G;
    const sig = sh.map((e) => (inShape(e, x, y) ? '1' : '0')).join('');
    if (!sig.includes('1')) continue;
    if (!acc.has(sig)) acc.set(sig, []);
    acc.get(sig).push([x, y]);
  }
  const out = new Map();
  for (const [sig, pts] of acc) {
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let best = pts[0], bd = Infinity;   /* il punto della regione piu' vicino al baricentro: l'etichetta cade sempre dentro la regione */
    for (const p of pts) { const d = (p[0] - mx) ** 2 + (p[1] - my) ** 2; if (d < bd) { bd = d; best = p; } }
    out.set(sig, best);
  }
  regionCache[n] = out; return out;
}
function regionCounts(ids, lvl) {
  const U = ids.map((c) => units(c, lvl)), cnt = new Map();
  for (const u of new Set(U.flatMap((x) => [...x]))) { const sig = U.map((x) => (x.has(u) ? '1' : '0')).join(''); cnt.set(sig, (cnt.get(sig) || 0) + 1); }
  return { cnt, U };
}
function vennN(ids, lvl) {
  const n = ids.length, W = 300, Hh = 224, cx0 = W / 2, cy0 = 112, sc = SHAPES[n].scale;
  const { cnt } = regionCounts(ids, lvl), reg = regionsOf(n);
  let svg = `<svg viewBox="0 0 ${W} ${Hh}" class="venn" aria-label="Venn ${lvl}">`;
  SHAPES[n].list.forEach((e, i) => {
    const X = cx0 + e.cx * sc, Y = cy0 + e.cy * sc;
    svg += `<ellipse cx="${X}" cy="${Y}" rx="${e.rx * sc}" ry="${e.ry * sc}" transform="rotate(${(e.th * 180 / Math.PI).toFixed(2)} ${X} ${Y})" fill="${setCol(i)}" fill-opacity="0.2" stroke="${setCol(i)}" stroke-width="1.5"/>`;
  });
  const all = '1'.repeat(n);
  for (const [sig, p] of reg) {
    const v = cnt.get(sig) || 0;
    svg += `<text x="${(cx0 + p[0] * sc).toFixed(1)}" y="${(cy0 + p[1] * sc + 4).toFixed(1)}" text-anchor="middle" font-size="${sig === all ? 13 : 11}" ${sig === all ? 'font-weight="700"' : ''} fill="var(--text)" ${v ? '' : 'opacity="0.35"'}>${v}</text>`;
  }
  return svg + '</svg>';
}
function groupStatsN(ids, lvl) {
  const { cnt, U } = regionCounts(ids, lvl), n = ids.length;
  const pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push({ i, j, jac: jacc(U[i], U[j]), cos: cos(U[i], U[j]) });
  let union = 0, inAll = 0, only = 0;
  for (const [sig, v] of cnt) { union += v; const k = sig.split('1').length - 1; if (k === n) inAll += v; if (k === 1) only += v; }
  return { U, pairs, union, inAll, only, meanJ: pairs.reduce((a, p) => a + p.jac, 0) / (pairs.length || 1), meanC: pairs.reduce((a, p) => a + p.cos, 0) / (pairs.length || 1) };
}
function cardN(ids, lvl) {
  const A = an(), S = groupStatsN(ids, lvl), n = ids.length, gen = C.genOf(lvl);
  const nm = (i) => A.courses[ids[i]].label;
  return `<div class="card"><div class="ck" style="color:${C.lvlCol(lvl)}">${C.esc(C.levelShort(lvl))}</div>
    ${n <= 4 ? vennN(ids, lvl) : '<p class="hint">Venn diagram for up to 4 courses; see the intersections below.</p>'}
    <div class="cmp-leg">${ids.map((c, i) => `<span title="${C.esc(nm(i))}"><i style="background:${setCol(i)}"></i>${C.esc(short(nm(i), 26))} · ${S.U[i].size}</span>`).join('')}</div>
    <div class="kv"><span>In all ${n} courses</span><span>${S.inAll}</span><span>In one course only</span><span>${S.only}</span>
      <span>All ${C.esc(C.unitNoun(gen, 2))} together</span><span>${S.union}</span></div>
    ${kpiBar('Jaccard (mean of pairs)', S.meanJ, C.LVL_COL[lvl])}${kpiBar('Cosine (mean of pairs)', S.meanC, C.LVL_COL[lvl])}
    <table class="cmp-pairs"><tbody>${S.pairs.map((p) => `<tr title="${C.esc(nm(p.i) + ' × ' + nm(p.j))}"><td><i style="background:${setCol(p.i)}"></i><i style="background:${setCol(p.j)}"></i> ${C.esc(short(nm(p.i), 12))} × ${C.esc(short(nm(p.j), 12))}</td><td>${C.pct(p.jac)}</td></tr>`).join('')}</tbody></table></div>`;
}
function profileN(ids) {
  const keys = C.LVL_KEYS;
  const S = keys.map((k) => groupStatsN(ids, k));
  const series = [];
  if (ids.length <= 4) S[0].pairs.forEach((p, q) => series.push({ name: `${short(an().courses[ids[p.i]].label, 14)} × ${short(an().courses[ids[p.j]].label, 14)}`, col: SET_COL[q % SET_COL.length], v: S.map((x) => x.pairs[q].jac) }));
  series.push({ name: 'mean of pairs', col: 'var(--text)', w: 2.4, v: S.map((x) => x.meanJ) });
  const W = 300, Hh = 150, P = 34, mx = Math.max(0.05, ...series.flatMap((x) => x.v));
  const x = (i) => P + i * ((W - 2 * P) / Math.max(1, keys.length - 1)), y = (v) => Hh - 22 - (v / mx) * (Hh - 44);
  const svg = `<svg viewBox="0 0 ${W} ${Hh}" class="profile"><line x1="${P}" y1="${y(0)}" x2="${W - P}" y2="${y(0)}" stroke="var(--line)"/>
    ${series.map((se) => `<path d="${se.v.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')}" fill="none" stroke="${se.col}" stroke-width="${se.w || 1.4}"/>${se.v.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="${se.w ? 4 : 3}" fill="${se.col}"/>`).join('')}`).join('')}
    ${series[series.length - 1].v.map((v, i) => `<text x="${x(i)}" y="${y(v) - 8}" text-anchor="middle" font-size="10" fill="var(--text)">${C.pct(v)}</text>`).join('')}
    ${keys.map((k, i) => `<text x="${x(i)}" y="${Hh - 4}" text-anchor="middle" font-size="10" fill="var(--text)">${k}${C.infoOf(k).status === 'ready' ? '' : ' (draft)'}</text>`).join('')}</svg>`;
  return `<div>${svg}<div class="cmp-leg">${series.map((se) => `<span><i style="background:${se.col}"></i>${C.esc(se.name)}</span>`).join('')}</div></div>`;
}

/* ---------- network centrato sui corsi ----------
   Ogni corso e' un nodo grande; i suoi concetti gli stanno attorno. Un concetto trattato da piu' corsi si dispone fra i corsi che lo contengono
   (al centro se e' in tutti). Posizioni calcolate con una simulazione a forze, eseguita una volta sola (nessuna animazione). */
function courseNet(ids, lvl) {
  const A = an(), n = ids.length, W = 900, Hh = 560, ccx = W / 2, ccy = Hh / 2;
  const R = n === 2 ? 210 : 175;
  const hubs = ids.map((c, i) => {
    const ang = n === 2 ? (i ? 0 : Math.PI) : -Math.PI / 2 + i * 2 * Math.PI / n;
    return { id: 'H:' + c, hub: true, i, c, x: ccx + R * Math.cos(ang), y: ccy + R * Math.sin(ang), ux: Math.cos(ang), uy: Math.sin(ang) };
  });
  hubs.forEach((h) => { h.fx = h.x; h.fy = h.y; });
  const U = ids.map((c) => units(c, lvl)), all = new Set(U.flatMap((x) => [...x]));
  const nodes = [];
  for (const u of [...all].sort()) {
    const mem = U.map((x, i) => (x.has(u) ? i : -1)).filter((i) => i >= 0);
    let tx, ty;
    if (mem.length === 1) { const h = hubs[mem[0]]; tx = h.x + h.ux * 75; ty = h.y + h.uy * 75; }
    else { tx = mem.reduce((a, i) => a + hubs[i].x, 0) / mem.length; ty = mem.reduce((a, i) => a + hubs[i].y, 0) / mem.length; }
    /* parte vicino al bersaglio con un piccolo scarto deterministico, cosi' il risultato e' ripetibile */
    const k = nodes.length;
    nodes.push({ id: u, u, mem, tx, ty, x: tx + ((k * 37) % 17 - 8), y: ty + ((k * 53) % 19 - 9) });
  }
  const sim = d3.forceSimulation([...hubs, ...nodes]).stop()
    .force('x', d3.forceX((d) => (d.hub ? d.x : d.tx)).strength((d) => (d.hub ? 0 : 0.13)))
    .force('y', d3.forceY((d) => (d.hub ? d.y : d.ty)).strength((d) => (d.hub ? 0 : 0.13)))
    .force('charge', d3.forceManyBody().strength((d) => (d.hub ? 0 : -7)))
    .force('collide', d3.forceCollide((d) => (d.hub ? 26 : 5.5)).iterations(2));
  for (let t = 0; t < 320; t++) sim.tick();
  const shared = nodes.filter((d) => d.mem.length > 1);
  const lab = shared.length <= 30;
  let svg = `<svg viewBox="0 0 ${W} ${Hh}" class="cnet" aria-label="Course-centred network">`;
  for (const d of nodes) for (const i of d.mem) svg += `<line x1="${d.x.toFixed(1)}" y1="${d.y.toFixed(1)}" x2="${hubs[i].x.toFixed(1)}" y2="${hubs[i].y.toFixed(1)}" stroke="${setCol(i)}" stroke-opacity="${d.mem.length > 1 ? 0.45 : 0.18}" stroke-width="${d.mem.length > 1 ? 1.1 : 0.7}"/>`;
  for (const d of nodes) {
    const lbl = C.unitLabel(lvl, d.u), who = d.mem.map((i) => A.courses[ids[i]].label).join(' · ');
    svg += `<circle class="cn-node" data-go="${C.esc(d.u)}" cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${d.mem.length > 1 ? 4.8 + d.mem.length * 0.6 : 3.6}" fill="${d.mem.length > 1 ? 'var(--text)' : setCol(d.mem[0])}" stroke="var(--panel)" stroke-width="1" cursor="pointer"><title>${C.esc(lbl)}\n${C.esc(who)}</title></circle>`;
    if (d.mem.length > 1 && lab) svg += `<text x="${(d.x + 8).toFixed(1)}" y="${(d.y + 3).toFixed(1)}" font-size="9.5" fill="var(--text)" style="paint-order:stroke;stroke:var(--panel);stroke-width:3px" pointer-events="none">${C.esc(short(lbl, 30))}</text>`;
  }
  hubs.forEach((h) => {
    svg += `<circle cx="${h.x.toFixed(1)}" cy="${h.y.toFixed(1)}" r="17" fill="${setCol(h.i)}" stroke="var(--panel)" stroke-width="2"><title>${C.esc(A.courses[h.c].label)}</title></circle>
      <text x="${h.x.toFixed(1)}" y="${(h.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff" pointer-events="none">${h.i + 1}</text>`;
  });
  svg += '</svg>';
  const cntOnly = nodes.length - shared.length;
  return `${svg}<div class="cmp-leg">${ids.map((c, i) => `<span><i style="background:${setCol(i)}"></i><b>${i + 1}</b> ${C.esc(A.courses[c].label)} · ${U[i].size}</span>`).join('')}<span><i style="background:var(--text)"></i>shared by 2+ courses · ${shared.length}</span><span class="hint">exclusive ${cntOnly}</span></div>`;
}

function sharedTable(lvl) {
  const A = an();
  const membersOf = (u) => st.sel.filter((c) => units(c, lvl).has(u));
  const all = new Set(st.sel.flatMap((c) => [...units(c, lvl)]));
  const rows = [...all].map((u) => ({ u, who: membersOf(u) })).filter((r) => r.who.length >= 2)
    .sort((x, y) => y.who.length - x.who.length || C.unitLabel(lvl, x.u).localeCompare(C.unitLabel(lvl, y.u), 'it'));
  if (!rows.length) return '<p class="hint">No shared units at this level.</p>';
  const gen = C.genOf(lvl);
  /* a L2/L3: quanti concetti L1 dell'unita' sono trattati da almeno due dei corsi (0 = stessa famiglia, concetti diversi) */
  const sameIn = (u) => {
    const cnt = new Map();
    for (const c of st.sel) for (const a of A.courses[c].atoms) if (C.unitOfAtom(a, gen) === u) cnt.set(a, (cnt.get(a) || 0) + 1);
    return [...cnt.values()].filter((v) => v >= 2).length;
  };
  return `<table class="ms"><thead><tr><th>${C.esc(C.unitNoun(gen, 1))}</th><th>Shared by</th>${gen === 'L1' ? '' : '<th>Shared L1 concepts</th>'}</tr></thead><tbody>
    ${rows.slice(0, 200).map((r) => `<tr><td><button data-go="${C.esc(r.u)}">${C.esc(C.unitLabel(lvl, r.u))}</button></td>
      <td>${r.who.map((c) => C.esc(A.courses[c].label)).join(', ')}</td>${gen === 'L1' ? '' : `<td>${sameIn(r.u) || '0 · same family only'}</td>`}</tr>`).join('')}</tbody></table>
    ${rows.length > 200 ? `<p class="hint">… ${rows.length - 200} more</p>` : ''}`;
}

function exclusiveSection(lvl) {
  const A = an();
  const rows = st.sel.map((c) => {
    const others = new Set(st.sel.filter((x) => x !== c).flatMap((x) => [...units(x, lvl)]));
    const own = [...units(c, lvl)].filter((u) => !others.has(u));
    return { c, own };
  });
  return rows.map((r) => `<div class="excl"><h4>${C.esc(A.courses[r.c].label)} <span class="hint">· exclusive ${r.own.length}</span></h4>
    <ul class="lst">${r.own.slice(0, 60).map((u) => `<li><button data-go="${C.esc(u)}">${C.esc(C.unitLabel(lvl, u))}</button></li>`).join('') || '<li class="hint">—</li>'}</ul></div>`).join('');
}

function render() {
  const A = an();
  const body = $('#cmp-body');
  $('#cmp-chips').innerHTML = st.sel.map((c) => `<span class="chip" style="border-color:${A.courses[c].ciclo === 'Triennale' ? C.COL.tri : C.COL.mag}">
    ${C.esc(A.courses[c].label)}${window.AtlasScheda ? window.AtlasScheda.btn(c) : ''} <button data-rm="${c}" aria-label="Remove">×</button></span>`).join('');
  $$('#cmp-chips [data-rm]').forEach((b) => b.addEventListener('click', () => { st.sel = st.sel.filter((x) => x !== b.dataset.rm); render(); }));
  const addSel = $('#cmp-add');
  const avail = Object.keys(A.courses).filter((c) => !st.sel.includes(c))
    .sort((a, b) => A.courses[a].label.localeCompare(A.courses[b].label, 'it'));
  addSel.innerHTML = '<option value="">+ add course…</option>' + avail.map((c) => `<option value="${c}">${C.esc(A.courses[c].label)}</option>`).join('');
  if (st.sel.length < 2) {
    body.innerHTML = '<p class="hint vpad">Select at least two courses (chips above, the list, or a cell in the Similarity Matrix).</p>';
    return;
  }
  const pairMode = st.sel.length === 2;
  const [a, b] = st.sel;
  let html = window.AtlasScheda && window.AtlasScheda.has(a) && window.AtlasScheda.has(b)
    ? `<p class="vpad">${window.AtlasScheda.pairBtn(a, b, st.sel.length > 2 ? 'First two sheets (PDF)' : 'Both sheets (PDF)')} <span class="hint">Course sheets side by side. Shift-click on a PDF icon loads the second sheet.</span></p>` : '';
  const lvlSeg = `<h3 class="sec">Level</h3><div class="seg" id="cmp-lvl">${C.LVL_KEYS.map((k) => `<button data-level="${k}" class="${k === st.lvl ? 'on' : ''}">${k}</button>`).join('')}</div>`;
  const netSec = `<h3 class="sec">Course-centred network (${C.esc(C.levelShort(st.lvl))})</h3>
    <p class="hint">Each large node is a course; its ${C.esc(C.unitNoun(C.genOf(st.lvl), 2))} sit around it. Dark nodes are shared and lie between the courses that contain them. Click a node to find it in the network.</p>
    <div id="cmp-cnet">${courseNet(st.sel, st.lvl)}</div>`;
  if (pairMode) {
    html += '<h3 class="sec">Similarity across scales</h3><div class="grid3">';
    for (const k of C.LVL_KEYS) {
      const s = pairStats(a, b, k);
      html += `<div class="card"><div class="ck" style="color:${C.lvlCol(k)}">${C.esc(C.levelShort(k))}</div>
        ${venn(a, b, k)}
        <div class="kv"><span>Only ${A.courses[a].label.slice(0, 22)}</span><span>${s.onlyA}</span>
          <span>Shared ${C.esc(C.unitNoun(C.genOf(k), 2))}</span><span>${s.shared}</span><span>Only ${A.courses[b].label.slice(0, 22)}</span><span>${s.onlyB}</span>
          ${C.genOf(k) === 'L1' ? '' : `<span>Shared L1 concepts</span><span>${C.pairBreakdown(a, b, C.genOf(k)).sameAtoms.length}</span>`}</div>
        ${kpiBar('Jaccard', s.jaccard, C.LVL_COL[k])}${kpiBar('Cosine', s.cosine, C.LVL_COL[k])}</div>`;
    }
    html += '</div>';
    html += `<h3 class="sec">Similarity profile</h3><div class="grid2"><div>${profile(a, b)}</div>
      <p class="hint">Jaccard between the two courses at each resolution. Values are computed from the data; the draft levels are provisional.</p></div>`;
    html += lvlSeg + netSec;
  } else {
    html += `<h3 class="sec">Similarity across scales · ${st.sel.length} courses</h3><div class="grid3">${C.LVL_KEYS.map((k) => cardN(st.sel, k)).join('')}</div>`;
    html += `<h3 class="sec">Similarity profile</h3><div class="grid2">${profileN(st.sel)}<p class="hint">Jaccard of each pair of courses at each resolution, and their mean. Venn diagrams are schematic (areas not to scale): the numbers are the units in each region. Values are computed from the data; the draft levels are provisional.</p></div>`;
    html += lvlSeg;
    html += `<h3 class="sec">Intersections (${st.lvl})</h3>${upset(st.lvl)}`;
    html += netSec;
  }
  html += `<h3 class="sec">Shared ${C.esc(C.unitNoun(C.genOf(st.lvl), 2))} (${C.esc(C.levelShort(st.lvl))})</h3>${sharedTable(st.lvl)}`;
  html += `<h3 class="sec">Exclusive ${C.esc(C.unitNoun(C.genOf(st.lvl), 2))}</h3><div class="grid${st.sel.length > 2 ? 3 : 2}">${exclusiveSection(st.lvl)}</div>`;
  body.innerHTML = html;
  $$('#cmp-lvl button', body).forEach((btn) => btn.addEventListener('click', () => { st.lvl = btn.dataset.level; render(); }));
  $$('#cmp-body [data-go]', body).forEach((btn) => btn.addEventListener('click', () => C.focusNode(btn.dataset.go)));
}

function csv() {
  const A = an();
  const rows = [['level', 'course_a', 'course_b', 'only_a', 'only_b', 'shared_units', 'shared_l1_concepts', 'jaccard', 'cosine']];
  if (st.sel.length >= 2) {
    for (const k of C.LVL_KEYS) {
      for (let i = 0; i < st.sel.length; i++) for (let j = i + 1; j < st.sel.length; j++) {
        const s = pairStats(st.sel[i], st.sel[j], k);
        rows.push([k, A.courses[st.sel[i]].label, A.courses[st.sel[j]].label, s.onlyA, s.onlyB, s.shared,
          C.pairBreakdown(st.sel[i], st.sel[j], C.genOf(k)).sameAtoms.length, s.jaccard.toFixed(5), s.cosine.toFixed(5)]);
      }
    }
  }
  C.downloadText('course-comparison.csv', C.csv(rows), 'text/csv');
}

function setSel(ids) {
  st.sel = ids.slice(0, MAXSEL);
  render();
}

function build() {
  $('#cmp-add').addEventListener('change', (e) => { if (e.target.value && st.sel.length < MAXSEL) setSel([...st.sel, e.target.value]); });
  $('#cmp-clear').addEventListener('click', () => setSel([]));
  $('#cmp-net').addEventListener('click', async () => {
    if (st.sel.length < 2) return;
    C.setMode('network');
    if (C.state.level !== st.lvl && C.LVL_KEYS.includes(st.lvl)) await C.setLevel(st.lvl);
    C.state.selAll = true;
    C.setSelection(st.sel);
  });
  $('#cmp-csv').addEventListener('click', csv);
  st.built = true;
}

C.on('compare', (ids) => setSel(ids));
C.registerView('compare', {
  open() { if (!st.built) build(); render(); },
  close() {},
});
C.on('level', () => { if (!C.LVL_KEYS.includes(st.lvl)) st.lvl = C.LVL_KEYS[0]; if (C.state.mode === 'compare') render(); });
})();
