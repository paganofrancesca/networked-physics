/* Networked Physics — Curriculum Flow.
 * Flusso Triennale → unità di conoscenza → Magistrale. Lo spessore di ogni collegamento è il numero
 * di concetti atomici distinti del corso che ricadono nell'unità (definizione esplicita).
 * Una sovrapposizione tematica non è un prerequisito né un percorso effettivamente seguito.
 */
(() => {
'use strict';
const C = window.AtlasCore;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const an = () => C.analytics();

const st = { all: false, built: false };

function build(lvl) {
  const A = an();
  const M = A.levels[lvl].membership;
  const tri = A.course_order.filter((c) => A.courses[c].ciclo === 'Triennale');
  const mag = A.course_order.filter((c) => A.courses[c].ciclo === 'Magistrale');
  const triUnits = new Set(), magUnits = new Set();
  for (const c of tri) for (const u of Object.keys(M[c] || {})) triUnits.add(u);
  for (const c of mag) for (const u of Object.keys(M[c] || {})) magUnits.add(u);
  const units = [...(st.all ? new Set([...triUnits, ...magUnits]) : [...triUnits].filter((u) => magUnits.has(u)))]
    .sort((a, b) => C.unitLabel(lvl, a).localeCompare(C.unitLabel(lvl, b), 'it'));
  const uset = new Set(units);
  const left = [], right = [], links = [];
  for (const c of tri) for (const u of Object.keys(M[c] || {})) {
    if (uset.has(u)) links.push({ src: c, dst: u, side: 'L', w: M[c][u].length, atoms: M[c][u] });
  }
  for (const c of mag) for (const u of Object.keys(M[c] || {})) {
    if (uset.has(u)) links.push({ src: u, dst: c, side: 'R', w: M[c][u].length, atoms: M[c][u] });
  }
  const sumBy = (key, pred) => { const m = new Map(); for (const l of links) if (pred(l)) m.set(l[key], (m.get(l[key]) || 0) + l.w); return m; };
  const lSum = sumBy('src', (l) => l.side === 'L');
  const rSum = sumBy('dst', (l) => l.side === 'R');
  const uIn = sumBy('dst', (l) => l.side === 'L');
  const uOut = sumBy('src', (l) => l.side === 'R');
  for (const c of tri) if (lSum.has(c)) left.push({ id: c, total: lSum.get(c), label: A.courses[c].label });
  for (const c of mag) if (rSum.has(c)) right.push({ id: c, total: rSum.get(c), label: A.courses[c].label });
  const mids = units.map((u) => ({ id: u, inT: uIn.get(u) || 0, outT: uOut.get(u) || 0, label: C.unitLabel(lvl, u) }))
    .filter((u) => u.inT + u.outT > 0)
    .map((u) => ({ ...u, total: Math.max(u.inT, u.outT) }));
  return { lvl, left, right, mids, links, tri: tri.length, mag: mag.length };
}

function draw() {
  const lvl = C.state.level;
  const host = $('#flow-canvas');
  host.innerHTML = '';
  const data = build(lvl);
  const W = host.clientWidth, Hh = host.clientHeight;
  /* ogni nodo ha almeno lo spazio di una riga di testo (MIN_SLOT): con molte unita' (All units) il diagramma
     diventa piu' alto della vista e si scorre, invece di sovrapporre le etichette; nessuna unita' o arco viene tolto */
  const gap = 3, top = 30, bottom = 16, MIN_SLOT = 12;
  const nMax = Math.max(data.left.length, data.mids.length, data.right.length, 1);
  const totMax = Math.max(
    data.left.reduce((s, n) => s + n.total, 0), data.mids.reduce((s, n) => s + n.total, 0),
    data.right.reduce((s, n) => s + n.total, 0), 1);
  /* in All units la scala non si comprime fino a rendere invisibili i collegamenti: almeno 2 px per concetto */
  const k = Math.max(st.all ? 2 : 0.02, (Hh - top - bottom - gap * (nMax - 1)) / totMax);
  const place = (arr) => { let acc = top; arr.forEach((n) => { n.y = acc; n.h = n.total * k; acc += Math.max(n.h, MIN_SLOT) + gap; }); return acc; };
  const colH = Math.max(place(data.left), place(data.right), place(data.mids));
  const H = Math.max(Hh, colH + bottom);
  /* margini dalle etichette dei corsi (circa 5,6 px per carattere a 10 px), entro un terzo della larghezza */
  const cw = (arr) => Math.min(W * 0.3, 16 + 5.6 * Math.max(8, ...arr.map((n) => Math.min(42, n.label.length))));
  const xL = cw(data.left), xR = W - cw(data.right), xM = (xL + xR) / 2 - 60, nodeW = 12;
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', H);
  const g = svg.append('g');
  /* la rotella scorre il diagramma (piu' alto della vista in All units); Ctrl/⌘ + rotella o trascinamento per zoom e spostamento */
  svg.call(d3.zoom().scaleExtent([0.5, 4]).filter((ev) => (ev.type !== 'wheel' || ev.ctrlKey || ev.metaKey) && !ev.button).on('zoom', (ev) => g.attr('transform', ev.transform)));
  const cursor = new Map();
  for (const n of [...data.left, ...data.right, ...data.mids]) cursor.set(n.id, { in: n.y, out: n.y });
  // ribbon
  const ribbon = (x0, y0, h, x1, y1) => {
    const xm = (x0 + x1) / 2;
    return `M${x0},${y0} C${xm},${y0} ${xm},${y1} ${x1},${y1} L${x1},${y1 + h} C${xm},${y1 + h} ${xm},${y0 + h} ${x0},${y0 + h} Z`;
  };
  const srcOff = new Map(), dstOff = new Map();
  const leftLinks = data.links.filter((l) => l.side === 'L');
  const rightLinks = data.links.filter((l) => l.side === 'R');
  const linkG = g.append('g');
  const paths = [];
  for (const l of leftLinks) {
    const s = data.left.find((n) => n.id === l.src), m = data.mids.find((n) => n.id === l.dst);
    if (!s || !m) continue;
    const so = srcOff.get(s.id) || s.y, mo = dstOff.get(l.dst + '|in') || m.y;
    const h = l.w * k;
    paths.push({ d: ribbon(xL + nodeW, so, h, xM, mo), l, c: C.COL.tri });
    srcOff.set(s.id, so + h); dstOff.set(l.dst + '|in', mo + h);
  }
  for (const l of rightLinks) {
    const m = data.mids.find((n) => n.id === l.src), e = data.right.find((n) => n.id === l.dst);
    if (!m || !e) continue;
    const mo = dstOff.get(l.src + '|out') || m.y, eo = srcOff.get('R|' + l.dst) || e.y;
    const h = l.w * k;
    paths.push({ d: ribbon(xM + nodeW, mo, h, xR, eo), l, c: C.COL.mag });
    dstOff.set(l.src + '|out', mo + h); srcOff.set('R|' + l.dst, eo + h);
  }
  linkG.selectAll('path').data(paths).join('path').attr('d', (p) => p.d).attr('fill', (p) => p.c)
    .attr('fill-opacity', 0.28).attr('stroke', 'none')
    .on('mouseenter', function () { d3.select(this).attr('fill-opacity', 0.6); })
    .on('mouseleave', function () { d3.select(this).attr('fill-opacity', 0.28); })
    .append('title').text((p) => `${p.l.w} atomic concepts`);
  const nodeG = (arr, x, fill, onclick) => {
    const sel = g.append('g').selectAll('g').data(arr).join('g').attr('cursor', 'pointer').on('click', (ev, n) => onclick(n));
    sel.append('rect').attr('x', x).attr('y', (n) => n.y).attr('width', nodeW).attr('height', (n) => Math.max(1.5, n.h)).attr('fill', fill).attr('rx', 2);
    sel.append('text').attr('x', (x === xL ? x - 6 : x + nodeW + 6)).attr('y', (n) => n.y + Math.max(1.5, n.h) / 2 + 4)
      .attr('text-anchor', x === xL ? 'end' : 'start').attr('font-size', 10).attr('fill', 'var(--text)')
      .attr('stroke', 'var(--bg)').attr('stroke-width', 3).attr('paint-order', 'stroke')
      .text((n) => (n.label.length > 42 ? n.label.slice(0, 40) + '…' : n.label))
      .append('title').text((n) => `${n.label} · ${n.total} atomic concepts`);
  };
  nodeG(data.left, xL, C.COL.tri, (n) => C.focusNode(n.id));
  nodeG(data.right, xR, C.COL.mag, (n) => C.focusNode(n.id));
  nodeG(data.mids, xM, C.lvlCol(lvl), (n) => C.focusNode(n.id));
  svg.append('text').attr('x', xL).attr('y', 18).attr('text-anchor', 'middle').attr('font-size', 12).attr('fill', C.COL.tri).text('Triennale');
  svg.append('text').attr('x', xM).attr('y', 18).attr('text-anchor', 'middle').attr('font-size', 12).attr('fill', C.lvlCol(lvl)).text(C.levelShort(lvl));
  svg.append('text').attr('x', xR).attr('y', 18).attr('text-anchor', 'middle').attr('font-size', 12).attr('fill', C.COL.mag).text('Magistrale');
  $('#flow-note').textContent = `${data.mids.length} ${st.all ? 'units' : 'shared Triennale–Magistrale units'} · ${data.left.length} Triennale and ${data.right.length} Magistrale courses · link width = distinct atomic concepts. Thematic overlap is not a prerequisite nor a followed path.`;
  st.last = data;
}

function csv() {
  const d = st.last;
  if (!d) return;
  const rows = [['side', 'course_or_unit_source', 'destination', 'atomic_concepts', 'atoms']];
  const A = an();
  for (const l of d.links) {
    if (l.side === 'L') rows.push(['T→unit', A.courses[l.src].label, C.unitLabel(d.lvl, l.dst), l.w, l.atoms.join(' ')]);
    else rows.push(['unit→M', C.unitLabel(d.lvl, l.src), A.courses[l.dst].label, l.w, l.atoms.join(' ')]);
  }
  C.downloadText(`curriculum-flow-${d.lvl}.csv`, C.csv(rows), 'text/csv');
}

function refreshButtons() {
  $$('#flow-level button').forEach((b) => {
    b.classList.toggle('on', b.dataset.level === C.state.level);
    b.disabled = false;
  });
  $('#flow-all').checked = st.all;
}

function build_() {
  /* click sui livelli: delegato in atlas.js */
  $('#flow-all').addEventListener('change', (e) => { st.all = e.target.checked; draw(); });
  $('#flow-csv').addEventListener('click', csv);
  $('#flow-svg').addEventListener('click', () => { const s = $('#flow-canvas svg'); if (s) C.downloadSVG(s, 'curriculum-flow.svg'); });
  st.built = true;
}

C.registerView('flow', {
  open() { if (!st.built) build_(); refreshButtons(); draw(); },
  close() {},
});
C.on('level', () => { if (C.state.mode === 'flow') { refreshButtons(); draw(); } });
window.addEventListener('resize', () => { if (C.state.mode === 'flow') draw(); });
})();
