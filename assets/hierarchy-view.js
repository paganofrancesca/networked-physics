/* Networked Physics — Semantic Hierarchy.
 * Rappresentazioni della gerarchia L3 > L2 > L1: albero espandibile, grafo stratificato (con
 * appartenenze secondarie), treemap e sunburst (solo parent primari, nessuna duplicazione).
 * Registrata su AtlasCore come vista "hierarchy".
 */
(() => {
'use strict';
const C = window.AtlasCore;
let H = window.ATLAS_HIERARCHY;
const LVL = { root: '#6b7280', L3: C.COL.L3, L2: C.COL.L2, L1: C.COL.L1 };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const fmt = C.fmt;

const state = { view: 'treemap', focus: H.tree, selected: null, built: false };
let idx = new Map();           // id -> { node, parent }
let secondary = {};
function indexTree() {
  idx = new Map();
  (function index(node, parent) {
    idx.set(node.id, { node, parent: parent ? parent.id : null });
    (node.children || []).forEach((c) => index(c, node));
  })(H.tree, null);
  secondary = H.secondary || {};
}
indexTree();
const labelOf = (id) => (H.labels && H.labels[id]) || (idx.get(id) ? idx.get(id).node.label : id);

function pathTo(id) {
  const out = []; let cur = id;
  while (cur) { const e = idx.get(cur); if (!e) break; out.unshift(e.node); cur = e.parent; }
  return out;
}
function coursesOf(node) {
  return (node.courses || []).map((c) => ({ id: c, label: H.course_labels[c] || c }))
    .sort((a, b) => a.label.localeCompare(b.label, 'it'));
}
function host() { return $('#hview-canvas'); }
function clearHost() { const h = host(); h.innerHTML = ''; return h; }

/* ---------- breadcrumb e info ---------- */
function renderCrumbs() {
  const path = pathTo(state.focus.id);
  const box = $('#hv-crumbs');
  box.innerHTML = path.map((n, i) => `<button data-id="${n.id}" ${i === path.length - 1 ? 'class="cur"' : ''}>${C.esc(n.label)}</button>`)
    .join('<span class="sep">›</span>');
  $$('button', box).forEach((b) => b.addEventListener('click', () => setFocus(idx.get(b.dataset.id).node)));
  $('#hv-up').disabled = !idx.get(state.focus.id).parent;
}

function renderInfo(node) {
  const panel = $('#hinfo');
  if (!node || node.id === 'root') { panel.hidden = true; return; }
  panel.hidden = false;
  const e = idx.get(node.id);
  const parentId = e.parent;
  const sec = secondary[node.id] || [];
  const cs = coursesOf(node);
  const kids = node.children || [];
  const isKnow = !node.children || node.children.length === 0;
  panel.innerHTML = `
    <div class="det-head"><span>${node.level} · ${isKnow ? 'atomic concept' : 'category'}</span></div>
    <h2>${C.esc(node.label)}</h2>
    <div class="kv">
      <span>Parent (primary)</span><span>${parentId && parentId !== 'root' ? `<button data-go="${parentId}">${C.esc(labelOf(parentId))}</button>` : '—'}</span>
      ${sec.length ? `<span>Secondary parents</span><span>${sec.map((s) => `<button data-go="${s}">${C.esc(labelOf(s))}</button>`).join(', ')}</span>` : ''}
      <span>Children</span><span>${fmt(kids.length)}</span>
      <span>Atomic concepts</span><span>${fmt(node.n_atoms)}</span>
      <span>Courses treating descendants</span><span>${fmt(cs.length)}</span>
    </div>
    ${kids.length ? `<h3 class="sec">Children</h3><ul class="lst">${kids.slice(0, 200).map((k) => `<li><button data-go="${k.id}">${C.esc(k.label)}</button> <span class="hint">${fmt(k.n_atoms)}</span></li>`).join('')}</ul>` : ''}
    <h3 class="sec">Courses</h3>
    <ul class="lst">${cs.slice(0, 150).map((c) => `<li><button data-course="${c.id}">${C.esc(c.label)}</button>${window.AtlasScheda ? window.AtlasScheda.btn(c.id) : ''}</li>`).join('') || '<li class="hint">—</li>'}</ul>
    ${cs.length > 150 ? `<p class="hint">… and ${cs.length - 150} more</p>` : ''}
`;
  $$('button[data-go]', panel).forEach((b) => b.addEventListener('click', () => {
    const n = idx.get(b.dataset.go);
    if (n) setFocus(n.node);
  }));
  $$('button[data-course]', panel).forEach((b) => b.addEventListener('click', () => C.focusNode('c:' + b.dataset.course)));
}

function setFocus(node) {
  state.focus = node; state.selected = node;
  render();
}

/* ---------- albero espandibile ---------- */
function renderTree(h) {
  const width = h.clientWidth, height = h.clientHeight;
  const svg = d3.select(h).append('svg').attr('width', width).attr('height', height);
  const g = svg.append('g');
  const zoom = d3.zoom().scaleExtent([0.2, 4]).on('zoom', (ev) => g.attr('transform', ev.transform));
  svg.call(zoom);
  const root = d3.hierarchy(state.focus);
  root.descendants().forEach((d) => { if (d.depth >= 2 && d.children) { d._children = d.children; d.children = null; } });
  const dx = 18, dy = 190;
  const layout = d3.tree().nodeSize([dx, dy]);
  const link = d3.linkHorizontal().x((d) => d.y).y((d) => d.x);
  let first = true;
  function update() {
    layout(root);
    let x0 = Infinity, x1 = -Infinity;
    root.each((d) => { if (d.x < x0) x0 = d.x; if (d.x > x1) x1 = d.x; });
    if (first) { svg.call(zoom.transform, d3.zoomIdentity.translate(70, height / 2 - (x0 + x1) / 2).scale(0.9)); first = false; }
    g.selectAll('*').remove();
    g.append('g').attr('fill', 'none').attr('stroke', 'var(--line)').attr('stroke-width', 1)
      .selectAll('path').data(root.links()).join('path').attr('d', link);
    const node = g.append('g').selectAll('g').data(root.descendants()).join('g')
      .attr('transform', (d) => `translate(${d.y},${d.x})`);
    node.append('circle').attr('r', (d) => (d.depth === 0 ? 5 : d.children || d._children ? 4 : 2.4))
      .attr('fill', (d) => LVL[d.data.level] || LVL.root)
      .attr('stroke', (d) => (d._children ? LVL[d.data.level] : 'none')).attr('stroke-width', 1.5)
      .attr('cursor', 'pointer')
      .on('click', (ev, d) => {
        if (d.children) { d._children = d.children; d.children = null; }
        else if (d._children) { d.children = d._children; d._children = null; }
        state.selected = d.data; update(); renderInfo(d.data);
      });
    node.append('text').attr('dy', '0.32em').attr('x', (d) => (d.children || d._children ? -7 : 7))
      .attr('text-anchor', (d) => (d.children || d._children ? 'end' : 'start'))
      .attr('font-size', (d) => (d.depth <= 1 ? 12 : 10)).attr('fill', 'var(--text)')
      .text((d) => (d.data.label.length > 46 ? d.data.label.slice(0, 44) + '…' : d.data.label));
  }
  update();
}

/* ---------- grafo stratificato: parent sopra, focus al centro, figli sotto; appartenenze secondarie tratteggiate ---------- */
function leafCount(n) {
  if (!n.children || !n.children.length) return 1;
  return n.children.reduce((s, c) => s + leafCount(c), 0);
}
// Ambito visualizzato a partire dal focus: strati L3 / L2 / L1 (con limite sui concetti atomici).
function scopeLayers(f) {
  const atomsOf = (nodes) => nodes.flatMap((n) => (n.children || []).filter((c) => c.level === 'L1' || !c.children || !c.children.length));
  let top = [], mid = [], bot = [];
  if (f.id === H.tree.id || f.level === 'root') { mid = (f.children || []).slice(); }
  else if (f.level === 'L3') { top = [f]; mid = (f.children || []).slice(); bot = atomsOf(mid); }
  else if (f.level === 'L2') { const par = idx.get(f.id).parent; if (par && idx.get(par)) top = [idx.get(par).node]; mid = [f]; bot = atomsOf([f]); }
  else { const topic = idx.get(f.id) && idx.get(f.id).parent; const area = topic && idx.get(topic) && idx.get(topic).parent;
    if (area && idx.get(area)) top = [idx.get(area).node];
    if (topic && idx.get(topic)) mid = [idx.get(topic).node];
    bot = [f]; }
  const totalAtoms = bot.length;
  if (bot.length > 300) bot = bot.slice(0, 300);
  return { top, mid, bot, totalAtoms };
}
// Numero di corsi condivisi tra due nodi (dati: course id presenti sul nodo).
function sharedCourses(a, b) {
  const s = new Set(a.courses || []); let n = 0;
  (b.courses || []).forEach((c) => { if (s.has(c)) n++; });
  return n;
}
// Multilayer: stessi strati, con link gerarchici tra strati e link di co-corso dentro ogni strato.
let mlNote = '';
function renderMultilayer(h) {
  const w = h.clientWidth, ht = h.clientHeight;
  const svg = d3.select(h).append('svg').attr('width', w).attr('height', ht);
  const g = svg.append('g');
  svg.call(d3.zoom().scaleExtent([0.4, 3]).on('zoom', (ev) => g.attr('transform', ev.transform)));
  const { top, mid, bot, totalAtoms } = scopeLayers(state.focus);
  const bands = [top, mid, bot].filter((b) => b.length);
  const nodes = [];
  bands.forEach((arr, bi) => {
    const frac = bands.length === 1 ? 0.45 : 0.2 + (bi * 0.6) / (bands.length - 1);
    const y = ht * frac;
    const perRow = arr === bot ? Math.max(1, Math.floor((w - 60) / 10)) : Math.max(1, Math.floor((w - 60) / 44));
    const rowH = arr === bot ? 12 : 34;
    arr.forEach((n, i) => {
      const r = Math.floor(i / perRow), c = i % perRow;
      const inRow = Math.min(perRow, arr.length - r * perRow);
      nodes.push({ node: n, id: n.id, band: bi, level: n.level, tx: (w / (inRow + 1)) * (c + 1), ty: y + r * rowH,
        r: n.level === 'L1' ? 3.2 : Math.min(16, Math.max(5, 3 + Math.sqrt(leafCount(n)) * 1.1)) });
    });
  });
  const byId = new Map(nodes.map((d) => [d.id, d]));
  // Link gerarchici (strato superiore -> inferiore) e link di co-corso (stesso strato).
  const hier = [];
  nodes.forEach((d) => {
    if (d.band === 0) return;
    const anc = pathTo(d.id).map((n) => n.id).reverse().find((id) => id !== d.id && byId.has(id) && byId.get(id).band < d.band);
    if (anc) hier.push({ source: byId.get(anc), target: d });
  });
  const intra = [];
  const bandSize = bands.map((b) => b.length);
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i], b = nodes[j];
    if (a.band !== b.band || bandSize[a.band] > 60) continue;
    const k = sharedCourses(a.node, b.node);
    if (k > 0) intra.push({ source: a, target: b, k });
  }
  const sim = d3.forceSimulation(nodes)
    .force('x', d3.forceX((d) => d.tx).strength(0.12))
    .force('y', d3.forceY((d) => d.ty).strength(0.9))
    .force('collide', d3.forceCollide((d) => d.r + 3))
    .force('intra', d3.forceLink(intra).strength((l) => Math.min(0.05, 0.01 * l.k)).distance(30))
    .stop();
  sim.tick(260);
  nodes.forEach((d) => { d.x = Math.max(16, Math.min(w - 16, d.x)); d.y = Math.max(16, Math.min(ht - 16, d.y)); });
  const link = (l) => `M${l.source.x},${l.source.y}L${l.target.x},${l.target.y}`;
  g.append('g').attr('fill', 'none').selectAll('path').data(hier).join('path')
    .attr('d', link).attr('stroke', 'var(--line)').attr('stroke-width', 1.2).attr('opacity', 0.7);
  g.append('g').attr('fill', 'none').selectAll('path').data(intra).join('path')
    .attr('d', link).attr('stroke', (l) => LVL[l.source.level] || LVL.root)
    .attr('stroke-width', (l) => Math.min(3, 0.6 + 0.4 * l.k)).attr('opacity', (l) => Math.min(0.7, 0.15 + 0.08 * l.k));
  nodes.forEach((d) => {
    const isFocus = d.id === state.focus.id;
    const grp = g.append('g').attr('cursor', 'pointer')
      .on('click', () => { if (d.level === 'L1') renderInfo(d.node); else setFocus(d.node); });
    grp.append('circle').attr('cx', d.x).attr('cy', d.y).attr('r', d.r)
      .attr('fill', LVL[d.level] || LVL.root).attr('fill-opacity', d.level === 'L1' ? 0.75 : 0.9)
      .attr('stroke', isFocus ? 'var(--text)' : 'none').attr('stroke-width', 2);
    grp.append('title').text(`${d.node.label} · ${d.level}${d.level === 'L1' ? '' : ` · ${fmt(leafCount(d.node))} atomic concepts`}`);
    if (d.level !== 'L1' && bands.length && nodes.filter((n) => n.band === d.band).length <= 14) {
      grp.append('text').attr('x', d.x).attr('y', d.y + d.r + 12).attr('text-anchor', 'middle').attr('font-size', 10)
        .attr('fill', 'var(--text)').text(d.node.label.length > 28 ? d.node.label.slice(0, 26) + '…' : d.node.label);
    }
  });
  bands.forEach((arr, bi) => {
    const first = nodes.find((d) => d.band === bi);
    if (!first) return;
    /* nome dello strato dal livello dei suoi nodi (alla radice lo strato centrale contiene le aree L3) */
    const lvl = arr[0] && ['L1', 'L2', 'L3'].includes(arr[0].level) ? arr[0].level : ['L3', 'L2', 'L1'][[top, mid, bot].indexOf(arr)];
    const names = { L3: 'L3 · areas', L2: 'L2 · topics', L1: 'L1 · atomic concepts' };
    svg.append('text').attr('x', 12).attr('y', first.ty - 14).attr('font-size', 11).attr('font-weight', 600)
      .attr('fill', LVL[lvl]).text(names[lvl]);
  });
  mlNote = 'Each dot is a unit of the level shown' + (intra.length ? '; lines join units that share courses' : '') +
    (bands.length === 1 ? '. Hover a dot for its name, click it to open it.' : '. Click a dot to open it.') +
    (totalAtoms > 300 ? ` Showing 300 of ${fmt(totalAtoms)} atomic concepts.` : '');
}

/* ---------- treemap / sunburst (area = concetti atomici, gerarchia primaria) ---------- */
function renderTreemap(h) {
  const w = h.clientWidth, ht = h.clientHeight;
  const svg = d3.select(h).append('svg').attr('width', w).attr('height', ht);
  const root = d3.hierarchy(state.focus).sum((d) => (d.children && d.children.length ? 0 : 1)).sort((a, b) => b.value - a.value);
  d3.treemap().size([w, ht]).paddingOuter(3).paddingInner(2).round(true)(root);
  const cells = svg.selectAll('g').data(root.children || []).join('g')
    .attr('transform', (d) => `translate(${d.x0},${d.y0})`).attr('cursor', 'pointer')
    .on('click', (ev, d) => { if (d.children) setFocus(d.data); else { state.selected = d.data; renderInfo(d.data); } });
  cells.append('rect').attr('width', (d) => Math.max(0, d.x1 - d.x0)).attr('height', (d) => Math.max(0, d.y1 - d.y0))
    .attr('fill', (d) => LVL[d.data.level]).attr('fill-opacity', (d) => (d.children ? 0.28 : 0.6))
    .attr('stroke', (d) => LVL[d.data.level]).attr('stroke-opacity', 0.6);
  cells.append('title').text((d) => `${d.data.label} · ${d.value} atomic concepts`);
  const fits = (d) => d.x1 - d.x0 > 46 && d.y1 - d.y0 > 16;
  const clip = (d) => { const max = Math.floor((d.x1 - d.x0 - 8) / 6); return d.data.label.length > max ? d.data.label.slice(0, Math.max(1, max - 1)) + '…' : d.data.label; };
  cells.filter(fits).append('text').attr('x', 4).attr('y', 13).attr('font-size', 11).attr('fill', 'var(--text)').text(clip);
  cells.filter((d) => fits(d) && d.y1 - d.y0 > 30).append('text').attr('x', 4).attr('y', 26).attr('font-size', 10)
    .attr('fill', 'var(--muted, #888)').text((d) => `${fmt(d.value)} concepts`);
}

function renderSunburst(h) {
  const w = h.clientWidth, ht = h.clientHeight;
  const R = Math.min(w, ht) / 2 - 16;
  const svg = d3.select(h).append('svg').attr('width', w).attr('height', ht);
  const g = svg.append('g').attr('transform', `translate(${w / 2},${ht / 2})`);
  const root = d3.hierarchy(state.focus).sum((d) => (d.children && d.children.length ? 0 : 1)).sort((a, b) => b.value - a.value);
  d3.partition().size([2 * Math.PI, R])(root);
  const band = R / 3;
  root.each((d) => { d.y0 = d.depth * band; d.y1 = (d.depth + 1) * band; });
  const arc = d3.arc().startAngle((d) => d.x0).endAngle((d) => d.x1)
    .innerRadius((d) => d.y0).outerRadius((d) => Math.max(d.y0, d.y1 - 1));
  g.selectAll('path').data(root.descendants().filter((d) => d.depth > 0 && d.depth <= 2 && d.value > 0)).join('path')
    .attr('d', arc).attr('fill', (d) => LVL[d.data.level]).attr('fill-opacity', (d) => (d.children ? 0.5 : 0.8))
    .attr('stroke', 'var(--bg)').attr('stroke-width', 0.5).attr('cursor', 'pointer')
    .on('click', (ev, d) => { if (d.children) setFocus(d.data); else { state.selected = d.data; renderInfo(d.data); } })
    .append('title').text((d) => `${d.data.label} · ${d.value} atomic concepts`);
  g.append('circle').attr('r', band * 0.9).attr('fill', 'var(--panel)').attr('stroke', 'var(--line)')
    .attr('cursor', 'pointer').on('click', () => { const p = idx.get(state.focus.id).parent; if (p) setFocus(idx.get(p).node); });
  g.append('text').attr('text-anchor', 'middle').attr('dy', '0.35em').attr('font-size', 11).attr('fill', 'var(--text)')
    .text(state.focus.label.length > 22 ? state.focus.label.slice(0, 20) + '…' : state.focus.label);
}

const HINTS = {
  treemap: 'Each block is a group of the level below; its area is the number of atomic concepts it contains. Click a block to open it.',
  sunburst: 'Inner ring: the open group; outer ring: its parts. Click an arc to open it, the centre to go up.',
  tree: 'Click a node to expand or collapse it; click an atomic concept for its details.',
};
function render() {
  const h = clearHost();
  renderCrumbs();
  mlNote = '';
  if (state.view === 'tree') renderTree(h);
  else if (state.view === 'multilayer') renderMultilayer(h);
  else if (state.view === 'treemap') renderTreemap(h);
  else renderSunburst(h);
  $('#hv-hint').textContent = (state.view === 'multilayer' ? mlNote : HINTS[state.view]) + (state.focus.id !== H.tree.id ? ' Use ↑ Up or the path above to go back.' : '');
  renderInfo(state.selected);
  $$('#hv-views button').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
  $('#hv-up').onclick = () => { const p = idx.get(state.focus.id).parent; if (p) setFocus(idx.get(p).node); };
}

function open() {
  if (!state.built) {
    $$('#hv-views button').forEach((b) => b.addEventListener('click', () => { state.view = b.dataset.view; render(); }));
    state.built = true;
  }
  state.focus = H.tree; state.selected = null;
  render();
}

/* gerarchia della metodologia attiva (LLM, Embedding o Hybrid): cambia con il selettore Hierarchy */
function useHierarchy(metodo) {
  const tutte = window.ATLAS_HIERARCHIES || {};
  H = tutte[metodo] || tutte.llm || window.ATLAS_HIERARCHY;
  indexTree();
  state.focus = H.tree; state.selected = null;
}
useHierarchy(C.state.method || 'llm');
C.on('method', (m) => { useHierarchy(m); if (C.state.mode === 'hierarchy') open(); });
C.registerView('hierarchy', { open, close: () => {} });
})();
