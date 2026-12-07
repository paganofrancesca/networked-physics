/* Networked Physics — Community Explorer.
 * Comunità rilevate con Louvain sulla rete bipartita (corsi + conoscenza) oppure sulla proiezione
 * monopartita degli insegnamenti. Riepilogo, ponti, connessioni tra comunità, confronto tra livelli.
 * Colori: Triennale/Magistrale restano invariati sui nodi insegnamento; le comunità sono bolle.
 */
(() => {
'use strict';
const C = window.AtlasCore;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const an = () => C.analytics();
const COM_COL = (k) => C.COM_PAL[k % C.COM_PAL.length];

const st = { proj: 'bip', built: false, sel: null, data: null, lvl: null };
// Titolo automatico della comunità (data/community_titles.js), ricavato dalle aree e dai topic più rappresentati.
function commTitle(id) { return C.commTitleFor(C.state.level, st.proj, id); }

async function load() {
  const lvl = C.state.level;
  const A = an();
  if (st.lvl === lvl && st.data && st.data.proj === st.proj) return st.data;
  let members = [], edges = [];
  /* Tutto (numero, colori, filtri, modularita', ponti, connessioni, CSV) si riferisce alla partizione mostrata:
     bipartito = attributo com dei nodi del livello; proiezione = partizione dell'analitica (mono.com). */
  let modularity, qNote;
  if (st.proj === 'mono') {
    const M = A.levels[lvl].mono;
    edges = M.edges.map(([i, j, s]) => ({ s: A.course_order[i], t: A.course_order[j], w: s }));
    const ps = C.partitionStats(A.course_order.map((c) => ({ id: c, com: M.com[c] })), edges);
    const hasPc = M.pc && Object.keys(M.pc).length;
    members = A.course_order.map((c) => ({ id: c, kind: 'course', com: M.com[c], label: A.courses[c].label,
      ciclo: A.courses[c].ciclo, pc: hasPc ? M.pc[c] : ps.pc[c] }));
    modularity = M.modularity; qNote = 'weighted by shared units, as computed with the partition';
  } else {
    const doc = await C.ensureLevel(lvl);
    edges = doc.edges.map((e) => ({ s: e.s, t: e.t, w: e.n_atoms }));
    const ps = C.partitionStats(doc.nodes, doc.edges);
    members = doc.nodes.map((n) => ({ id: n.id, kind: n.type === 'course' ? 'course' : 'knowledge', com: n.com,
      label: n.label, ciclo: n.ciclo, pc: ps.pc[n.id] }));
    modularity = ps.modularity; qNote = 'recomputed from the displayed partition and the binary links';
  }
  const comIds = [...new Set(members.map((m) => m.com).filter((c) => c >= 0))].sort((a, b) => a - b);
  const communities = comIds.map((k) => {
    const ms = members.filter((m) => m.com === k);
    return { id: k, members: ms, courses: ms.filter((m) => m.kind === 'course'), know: ms.filter((m) => m.kind === 'knowledge') };
  }).sort((a, b) => b.members.length - a.members.length);
  const comOf = new Map(members.map((m) => [m.id, m.com]));
  const inter = new Map();
  for (const e of edges) {
    const a = comOf.get(e.s), b = comOf.get(e.t);
    if (a === undefined || b === undefined || a < 0 || b < 0 || a === b) continue;
    const key = Math.min(a, b) + '-' + Math.max(a, b);
    inter.set(key, (inter.get(key) || 0) + 1);
  }
  st.data = { proj: st.proj, lvl, members, communities, inter, modularity, qNote, comOf };
  st.lvl = lvl;
  return st.data;
}

function bridges(d) {
  const A = an(), lvl = d.lvl;
  const courses = d.members.filter((m) => m.kind === 'course' && typeof m.pc === 'number' && m.pc > 0).sort((a, b) => b.pc - a.pc).slice(0, 10);
  const know = d.members.filter((m) => m.kind === 'knowledge' && typeof m.pc === 'number' && m.pc > 0).sort((a, b) => b.pc - a.pc).slice(0, 10);
  return { courses, know };
}

async function draw() {
  const d = await load();
  const host = $('#com-canvas');
  host.innerHTML = '';
  const W = host.clientWidth, Hh = host.clientHeight;
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', Hh);
  const root = d3.hierarchy({ children: d.communities.map((c) => ({ id: c.id, children: c.members.map((m) => ({ m, value: 1 })) })) })
    .sum((x) => x.value || 0).sort((a, b) => b.value - a.value);
  d3.pack().size([W - 20, Hh - 20]).padding(6)(root);
  const pos = new Map();
  const packs = root.children || [];
  const g = svg.append('g').attr('transform', 'translate(10,10)');
  svg.call(d3.zoom().scaleExtent([0.5, 4]).on('zoom', (ev) => g.attr('transform', `translate(10,10) ${ev.transform}`)));
  // connessioni tra comunità
  const cPos = new Map(packs.map((p) => [p.data.id, p]));
  const maxW = Math.max(1, ...d.inter.values());
  for (const [key, w] of d.inter) {
    const [a, b] = key.split('-').map(Number);
    const pa = cPos.get(a), pb = cPos.get(b);
    if (!pa || !pb) continue;
    g.append('line').attr('x1', pa.x).attr('y1', pa.y).attr('x2', pb.x).attr('y2', pb.y)
      .attr('stroke', 'var(--line)').attr('stroke-width', 0.8 + 6 * (w / maxW)).attr('opacity', 0.7)
      .append('title').text(`${w} connections`);
  }
  for (const p of packs) {
    const grp = g.append('g').attr('cursor', 'pointer').on('click', () => select(p.data.id));
    grp.append('circle').attr('cx', p.x).attr('cy', p.y).attr('r', p.r)
      .attr('fill', COM_COL(p.data.id)).attr('fill-opacity', st.sel === p.data.id ? 0.28 : 0.12)
      .attr('stroke', COM_COL(p.data.id)).attr('stroke-width', st.sel === p.data.id ? 2.2 : 1.2);
    grp.append('text').attr('x', p.x).attr('y', p.y - p.r + 14).attr('text-anchor', 'middle').attr('font-size', 11)
      .attr('fill', 'var(--text)').text(`C${p.data.id + 1}${commTitle(p.data.id) ? ' · ' + commTitle(p.data.id).slice(0, 34) : ''}`);
    for (const leaf of p.children || []) {
      const m = leaf.data.m;
      const fill = m.kind === 'course' ? (m.ciclo === 'Triennale' ? C.COL.tri : C.COL.mag) : C.lvlCol(C.state.level);
      grp.append('circle').attr('cx', leaf.x).attr('cy', leaf.y).attr('r', m.kind === 'course' ? 4.2 : 2.6)
        .attr('fill', fill).append('title').text(m.label);
    }
  }
  renderSide(d);
}

function renderSide(d) {
  const A = an();
  const side = $('#com-side');
  const sizes = d.communities;
  const br = bridges(d);
  const pairs = [...d.inter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  const info = C.infoOf(d.lvl);
  const levelRows = C.LVL_KEYS.map((k) => {
    const inf = C.infoOf(k);
    const mo = A.levels[k].mono.stats;
    const q = typeof inf.stats.modularity === 'number' ? inf.stats.modularity.toFixed(3) : '—';
    return `<tr><td>${C.esc(C.levelShort(k))}</td><td>${inf.stats.communities ?? '—'}</td><td>${q}</td><td>${mo.communities} · Q ${mo.modularity.toFixed(3)}</td></tr>`;
  }).join('');
  side.innerHTML = `
    <div class="det-head"><span>${info.key} · ${d.proj === 'mono' ? 'course projection' : 'bipartite'}</span></div>
    <div class="kv">
      <span>Communities</span><span>${sizes.length}</span>
      <span>Modularity Q</span><span title="${C.esc(d.qNote)}">${typeof d.modularity === 'number' ? d.modularity.toFixed(3) : 'not computed'}</span>
      <span>Largest community</span><span>${sizes[0] ? sizes[0].members.length : 0} nodes</span>
      <span>Inter-community links</span><span>${[...d.inter.values()].reduce((s, v) => s + v, 0)}</span>
    </div>
    <h3 class="sec">Communities</h3>
    <ul class="lst cm">${sizes.map((c) => `<li><button data-com="${c.id}"><i class="sw" style="background:${COM_COL(c.id)}"></i>C${c.id + 1}${commTitle(c.id) ? ' · ' + commTitle(c.id) : ''} · ${c.courses.length} courses · ${c.know.length} knowledge</button></li>`).join('')}</ul>
    <h3 class="sec">Course bridges (participation in this partition)</h3>
    <ul class="lst">${br.courses.map((m) => `<li><button data-go="${C.esc(m.id)}">${C.esc(m.label)}</button>${window.AtlasScheda ? window.AtlasScheda.btn(m.id) : ''} <span class="hint">${m.pc.toFixed(2)}</span></li>`).join('') || '<li class="hint">—</li>'}</ul>
    ${d.proj === 'bip' ? `<h3 class="sec">Knowledge bridges</h3><ul class="lst">${br.know.map((m) => `<li><button data-go="${C.esc(m.id)}">${C.esc(m.label)}</button> <span class="hint">${m.pc.toFixed(2)}</span></li>`).join('') || '<li class="hint">—</li>'}</ul>` : ''}
    <h3 class="sec">Strongest connections between communities</h3>
    <ul class="lst">${pairs.map(([k, w]) => { const [a, b] = k.split('-'); return `<li>C${+a + 1} ↔ C${+b + 1} <span class="hint">${w}</span></li>`; }).join('') || '<li class="hint">—</li>'}</ul>
    <h3 class="sec">Across levels</h3>
    <table class="ms"><thead><tr><th>Level</th><th>Bipartite comm.</th><th>Q</th><th>Projection</th></tr></thead><tbody>${levelRows}</tbody></table>
    <p class="hint">Communities: Louvain (seed 42) partition stored with the data; Q ${C.esc(d.qNote)}. Participation coefficient (how evenly a node links to several communities) computed on the same partition.</p>`;
  $$('[data-com]', side).forEach((b) => b.addEventListener('click', () => select(+b.dataset.com)));
  $$('[data-go]', side).forEach((b) => b.addEventListener('click', () => C.focusNode(b.dataset.go)));
}

function select(k) {
  st.sel = st.sel === k ? null : k;
  draw();
}

function refreshButtons() {
  $$('#com-level button').forEach((b) => {
    b.classList.toggle('on', b.dataset.level === C.state.level);
    b.disabled = false;
  });
  $$('#com-proj button').forEach((b) => b.classList.toggle('on', b.dataset.proj === st.proj));
}

function csv() {
  const d = st.data;
  if (!d) return;
  const rows = [['community', 'community_title', 'kind', 'id', 'label', 'participation']];
  for (const c of d.communities) for (const m of c.members) rows.push([c.id + 1, commTitle(c.id), m.kind, m.id, m.label, typeof m.pc === 'number' ? m.pc.toFixed(4) : '']);
  C.downloadText(`communities-${d.lvl}-${d.proj}.csv`, C.csv(rows), 'text/csv');
}

function build() {
  /* click sui livelli: delegato in atlas.js */
  $$('#com-proj button').forEach((b) => b.addEventListener('click', () => { st.proj = b.dataset.proj; st.sel = null; st.data = null; refreshButtons(); draw(); }));
  $('#com-csv').addEventListener('click', csv);
  $('#com-svg').addEventListener('click', () => { const s = $('#com-canvas svg'); if (s) C.downloadSVG(s, 'communities.svg'); });
  st.built = true;
}

C.registerView('communities', {
  open() { if (!st.built) build(); refreshButtons(); draw(); },
  close() {},
});
C.on('level', () => { if (C.state.mode === 'communities') { st.data = null; refreshButtons(); draw(); } });
window.addEventListener('resize', () => { if (C.state.mode === 'communities') draw(); });
})();
