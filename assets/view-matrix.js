/* Networked Physics — Similarity Matrix.
 * Heatmap insegnamento × insegnamento. Il valore dipende dal livello semantico selezionato.
 * Metriche: Jaccard (predefinita), cosine, concetti condivisi. Scala cromatica comparabile tra livelli.
 * Click su una cella: apre il confronto tra i due insegnamenti.
 */
(() => {
'use strict';
const C = window.AtlasCore;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const an = () => C.analytics();

const st = { metric: 'jaccard', order: 'dendro', link: 'average', tree: 'axes', cut: 0, tm: false, built: false, sel: null,
  tscale: 'zoom',  /* scala delle altezze: zoom (dalla prima fusione), even (a gradini uguali), full (da 0) */
  grp: null,      /* ramo selezionato: { key, axis } (key = indici dei corsi ordinati) */
  focus: null };  /* zoom su un gruppo: { row: [indici]|null, col: [indici]|null } */
let hoverLeafNow = null;   /* evidenziazione di un corso nella matrice disegnata in questo momento */
const keyOf = (ids) => ids.slice().sort((a, b) => a - b).join(',');
const courseYear = (id) => { const y = (window.ATLAS_ANNI || {})[String(id).replace(/^[ck]:/, '')]; return y == null ? null : y; };

function domainFor(metric) {
  if (metric === 'shared') {
    let mx = 1;
    for (const k of C.LVL_KEYS) for (const row of an().levels[k].matrix.shared) for (const v of row) if (v > mx) mx = v;
    return [0, mx];
  }
  return [0, 1];
}
function colourScale(metric) {
  const [lo, hi] = domainFor(metric);
  const interp = d3.interpolateRgb('#eef4f4', '#0b5f5f');
  return { lo, hi, fn: (v) => interp(Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1)))) };
}

/* ---------- dendrogramma ----------
   Clustering gerarchico agglomerativo sulle distanze fra insegnamenti, calcolato qui dalla matrice mostrata (livello e metrica correnti).
   Distanza = (massimo della scala - similarita') / ampiezza della scala; legame average (UPGMA), complete o single.
   In modalita' Triennale x Magistrale righe e colonne sono insiemi diversi: ciascun asse e' raggruppato per distanza euclidea fra i profili. */
function agglomerate(D, link) {
  const n = D.length;
  let nodes = D.map((_, i) => ({ h: 0, leaves: [i], size: 1, l: null, r: null }));
  const d = D.map((r) => r.slice());
  let act = nodes.map((_, i) => i);
  nodes = nodes.slice();
  while (act.length > 1) {
    let bi = -1, bj = -1, bd = Infinity;
    for (let x = 0; x < act.length; x++) for (let y = x + 1; y < act.length; y++) {
      const v = d[act[x]][act[y]];
      if (v < bd - 1e-12) { bd = v; bi = x; bj = y; }
    }
    const a = act[bi], b = act[bj];
    const nn = { h: Math.max(bd, nodes[a].h, nodes[b].h), l: nodes[a], r: nodes[b], size: nodes[a].size + nodes[b].size, leaves: nodes[a].leaves.concat(nodes[b].leaves) };
    const id = nodes.length; nodes.push(nn);
    for (const row of d) row.push(0);
    d.push(new Array(id + 1).fill(0));
    for (const k of act) {
      if (k === a || k === b) continue;
      const da = d[a][k], db = d[b][k];
      const v = link === 'complete' ? Math.max(da, db) : link === 'single' ? Math.min(da, db)
        : (nodes[a].size * da + nodes[b].size * db) / (nodes[a].size + nodes[b].size);
      d[id][k] = d[k][id] = v;
    }
    act = act.filter((k) => k !== a && k !== b); act.push(id);
  }
  return nodes[act[0]];
}
function simDist(M, idx, jdx, lo, hi) { return idx.map((i) => jdx.map((j) => (i === j ? 0 : Math.max(0, (hi - M[i][j]) / (hi - lo || 1))))); }
function profDist(M, idx, over, lo, hi) {
  const w = hi - lo || 1;
  return idx.map((i) => idx.map((j) => Math.sqrt(over.reduce((s, c) => s + ((M[i][c] - M[j][c]) / w) ** 2, 0) / (over.length || 1))));
}
function treeFor(M, idx, over) {
  if (!idx.length) return { tree: { h: 0, l: null, r: null, leaves: [], ids: [], key: '', id: -1 }, order: [] };
  const { lo, hi } = colourScale(st.metric);
  const D = st.tm ? profDist(M, idx, over, lo, hi) : simDist(M, idx, idx, lo, hi);
  const t = agglomerate(D, st.link);
  /* ogni nodo conosce i corsi (indici in course_order) che contiene: ids; key serve a ritrovare lo stesso ramo dopo un ridisegno */
  const mapLeaves = (n) => {
    if (!n.l) { n.id = idx[n.leaves[0]]; n.ids = [n.id]; n.key = keyOf(n.ids); return; }
    mapLeaves(n.l); mapLeaves(n.r); n.ids = n.l.ids.concat(n.r.ids); n.key = keyOf(n.ids);
  };
  mapLeaves(t);
  const order = []; const dfs = (n) => { if (!n.l) order.push(n.id); else { dfs(n.l); dfs(n.r); } }; dfs(t);
  return { tree: t, order };
}
function findNode(t, key) { if (!t) return null; if (t.key === key) return t; if (!t.l) return null; return findNode(t.l, key) || findNode(t.r, key); }
/* Il cursore Cut sceglie il NUMERO di gruppi (2..30): le distanze fra insegnamenti sono quasi tutte alte e un taglio a distanza fissa darebbe o tutti
   singoli o uno solo. cutHeight(t, k) e' l'altezza che lascia k gruppi (le k-1 fusioni piu' alte restano separate). */
function mergeHeights(t) { const hs = []; const go = (n) => { if (n.l) { hs.push(n.h); go(n.l); go(n.r); } }; go(t); return hs.sort((a, b) => b - a); }
function cutHeight(t, k) { const hs = mergeHeights(t); if (!hs.length) return 0; return hs[Math.min(Math.max(k, 1), hs.length + 1) - 1]; }
function groupsFor(t, k) { return groupsAt(t, cutHeight(t, k)); }
/* gruppi ottenuti tagliando l'albero all'altezza cutH */
function minMerge(t) { let m = Infinity; const go = (n) => { if (n.l) { m = Math.min(m, n.h); go(n.l); go(n.r); } }; go(t); return m === Infinity ? 0 : m; }
function groupsAt(tree, cutH) {
  const out = [];
  const go = (n) => { if (!n.l || n.h <= cutH) out.push(n); else { go(n.l); go(n.r); } };
  go(tree); return out;
}

function orderedIdx(lvl) {
  const A0 = an();
  const sub = (axis, arr) => (st.focus && st.focus[axis] ? arr.filter((i) => st.focus[axis].includes(i)) : arr);
  if (st.order === 'dendro') {
    const M0 = A0.levels[lvl].matrix[st.metric];
    const all = A0.course_order.map((_, i) => i);
    if (st.tm) {
      const tri = sub('row', all.filter((i) => A0.courses[A0.course_order[i]].ciclo === 'Triennale'));
      const mag = sub('col', all.filter((i) => A0.courses[A0.course_order[i]].ciclo === 'Magistrale'));
      const R = treeFor(M0, tri, mag), Cc = treeFor(M0, mag, tri);
      return { rows: R.order, cols: Cc.order, rowTree: R.tree, colTree: Cc.tree };
    }
    const T = treeFor(M0, sub('row', all), sub('row', all));
    return { rows: T.order, cols: T.order, rowTree: T.tree, colTree: T.tree };
  }
  const O = A0.levels[lvl].order;
  let order;
  if (st.order === 'alpha') order = O.alpha;
  else if (st.order === 'ciclo') order = O.ciclo;
  else order = O.cluster;
  const ids = order.slice();
  if (st.tm) {
    const tri = sub('row', ids.filter((i) => A0.courses[A0.course_order[i]].ciclo === 'Triennale'));
    const mag = sub('col', ids.filter((i) => A0.courses[A0.course_order[i]].ciclo === 'Magistrale'));
    return { rows: tri, cols: mag };
  }
  const f = sub('row', ids);
  return { rows: f, cols: f };
}

/* ---------- analisi di un gruppo (ramo del dendrogramma) ---------- */
function groupStats(ids) {
  const A = an(), M = A.levels[C.state.level].matrix[st.metric];
  const set = new Set(ids); let ws = 0, wn = 0, os = 0, on = 0;
  for (const i of ids) for (let j = 0; j < M.length; j++) {
    if (i === j) continue;
    if (set.has(j)) { if (i < j) { ws += M[i][j]; wn++; } } else { os += M[i][j]; on++; }
  }
  return { within: wn ? ws / wn : null, outside: on ? os / on : null };
}
/* unita' del livello corrente presenti nei corsi del gruppo, con il numero di corsi che le contengono */
function unitsOfGroup(ids) {
  const A = an(), lvl = C.state.level, cnt = new Map();
  for (const i of ids) for (const u of Object.keys(A.levels[lvl].membership[A.course_order[i]] || {})) cnt.set(u, (cnt.get(u) || 0) + 1);
  return [...cnt.entries()].map(([u, k]) => ({ u, k, label: C.unitLabel(lvl, u) }))
    .sort((a, b) => b.k - a.k || a.label.localeCompare(b.label, 'it'));
}

function draw() {
  const lvl = C.state.level;
  const A = an();
  const host = $('#sim-canvas');
  host.innerHTML = '';
  const M = A.levels[lvl].matrix[st.metric];
  const { rows, cols, rowTree, colTree } = orderedIdx(lvl);
  const { fn, lo: sLo, hi: sHi } = colourScale(st.metric);
  const W = host.clientWidth, Hh = host.clientHeight;
  const hasTree = st.order === 'dendro' && !!rowTree && rows.length > 1 && cols.length > 1;
  const dend = hasTree && st.tree === 'axes';   /* alberi attaccati ai bordi della matrice; con 'side' stanno nel pannello a sinistra, con 'none' non si vedono */
  if (!hasTree) st.grp = null;
  /* Impaginazione fissa, senza zoom: albero delle righe a sinistra e delle colonne in alto, entrambi a contatto con la heatmap;
     nomi dei corsi a destra e sotto. Se non sta tutto, l'area scorre (non si muove niente rispetto alla matrice). */
  const pad = 8, dW = dend ? 130 : 0, dH = dend ? 110 : 0, labR = 190, labB = 150;
  const cell = Math.max(10, Math.min(24, Math.floor(Math.min((W - 2 * pad - dW - labR) / cols.length, (Hh - 2 * pad - dH - labB) / rows.length))));
  const x0 = pad + dW + (dend ? 4 : 0), y0 = pad + dH + (dend ? 4 : 0);
  const mW = cols.length * cell, mH = rows.length * cell;
  const svgW = x0 + mW + 8 + labR, svgH = y0 + mH + labB;
  const svg = d3.select(host).append('svg').attr('width', svgW).attr('height', svgH).style('width', svgW + 'px').style('height', svgH + 'px');
  const treeG = svg.append('g');
  const g = svg.append('g').attr('transform', `translate(${x0},${y0})`);
  const lblG = svg.append('g');
  /* colori dei gruppi ottenuti tagliando l'albero (cursore Cut): solo i gruppi con almeno due insegnamenti */
  const maxH = hasTree ? Math.max(rowTree.h, colTree.h, 1e-9) : 1;
  /* il cursore Cut va dalla prima fusione (0%) alla radice (100%): le distanze fra insegnamenti sono tutte alte, un cursore da 0 le renderebbe invisibili */
  /* scala verticale dell'albero: le distanze fra corsi sono quasi tutte alte (0.8-1), con scala da 0 le foglie diventano fili lunghi e le fusioni si schiacciano in cima */
  const allH = hasTree ? mergeHeights(rowTree).concat(st.tm ? mergeHeights(colTree) : []).sort((a, b) => a - b) : [];
  const loH = allH.length ? allH[0] : 0;
  const norm = (h) => {
    if (h <= 0) return 0;
    if (st.tscale === 'full') return h / maxH;
    if (st.tscale === 'even') { let i = allH.findIndex((x) => x >= h - 1e-12); if (i < 0) i = allH.length - 1; return 0.06 + 0.94 * (i + 1) / (allH.length || 1); }
    return 0.06 + 0.94 * Math.max(0, h - loH) / ((maxH - loH) || 1);
  };
  const cutR = hasTree ? cutHeight(rowTree, st.cut) : 0, cutC = hasTree ? cutHeight(colTree, st.cut) : 0, cutH = cutR;
  const groupCol = new Map(); const grpList = { row: [], col: [] }; let nGroups = 0;
  if (hasTree && st.cut > 0) {
    [['row', rowTree], ['col', colTree]].forEach(([ax, t]) => {
      if (ax === 'col' && !st.tm) return;
      let gi = 0;
      for (const n of groupsAt(t, ax === 'row' ? cutR : cutC)) if (n.leaves.length >= 2) { groupCol.set(n, C.COM_PAL[gi++ % C.COM_PAL.length]); grpList[ax].push(n); }
    });
    nGroups = groupsAt(rowTree, cutR).length;
  }
  const leafCol = new Map();   /* corso -> colore del suo gruppo */
  for (const [n, col] of groupCol) for (const id of n.ids) leafCol.set(id, col);
  const grpNode = st.grp && hasTree ? findNode(st.grp.axis === 'row' ? rowTree : colTree, st.grp.key) : null;
  if (st.grp && !grpNode) st.grp = null;

  /* evidenziazioni nella matrice */
  const accent = 'var(--accent)';
  const clearMarks = () => g.selectAll('rect.hl,rect.blk').remove();
  const span = (ids, ord) => { const p = ids.map((id) => ord.indexOf(id)).filter((x) => x >= 0); return p.length ? [Math.min(...p), Math.max(...p)] : null; };
  const rectAt = (cls, x, y, w, h, attrs) => { const r = g.append('rect').attr('class', cls).attr('x', x).attr('y', y).attr('width', w).attr('height', h).attr('pointer-events', 'none'); for (const k in attrs) r.attr(k, attrs[k]); return r; };
  /* fascia delle righe (e delle colonne, se la matrice e' simmetrica) occupate dal gruppo, con il blocco corrispondente */
  const markGroup = (cls, ids, axis, attrs, blockAttrs) => {
    const rs = span(ids, rows), cs = span(ids, cols);
    if (axis === 'row' || !st.tm) { if (rs) rectAt(cls, 0, rs[0] * cell, mW, (rs[1] - rs[0] + 1) * cell, attrs); }
    if (axis === 'col' || !st.tm) { if (cs) rectAt(cls, cs[0] * cell, 0, (cs[1] - cs[0] + 1) * cell, mH, attrs); }
    if (!st.tm && rs && cs && blockAttrs) rectAt('blk', cs[0] * cell, rs[0] * cell, (cs[1] - cs[0] + 1) * cell, (rs[1] - rs[0] + 1) * cell, blockAttrs);
  };
  const setStatus = (t) => { const el = $('#sim-status'); if (el) el.textContent = t; };
  const defStatus = 'Hover a branch to preview its courses · click it to analyse the group';
  const simTxt = (h) => (st.metric === 'shared' || st.tm ? '' : ` (≈ ${Math.round(100 * (sHi - h * (sHi - sLo)))}% similarity)`);
  const hoverBranch = (n, axis) => {
    clearMarks();
    if (!n) { setStatus(defStatus); return; }
    markGroup('hl', n.ids, axis, { fill: accent, opacity: 0.18 }, { fill: 'none', stroke: accent, 'stroke-width': 1.5 });
    setStatus(`${n.ids.length} courses · merge distance ${n.h.toFixed(2)}${simTxt(n.h)} · click to analyse`);
  };
  const hoverLeaf = (id) => {   /* un solo corso: la sua riga e la sua colonna */
    clearMarks();
    if (id == null) return;
    const r = rows.indexOf(id), c = cols.indexOf(id);
    if (r >= 0) rectAt('hl', 0, r * cell, mW, cell, { fill: accent, opacity: 0.22 });
    if (c >= 0) rectAt('hl', c * cell, 0, cell, mH, { fill: accent, opacity: 0.22 });
  };
  hoverLeafNow = hoverLeaf;
  const openBranch = (n, axis) => { st.sel = null; st.grp = { key: n.key, axis }; draw(); };
  const branchCtx = { hoverBranch, openBranch, hoverLeaf, isSel: (n) => !!grpNode && n.key === grpNode.key };

  /* alberi */
  const drawTree = (tree, order, orient) => {
    const posOf = new Map(order.map((id, k) => [id, k]));
    const hc = (h) => (orient === 'row' ? pad + 4 + (dW - 8) * (1 - norm(h)) : pad + 4 + (dH - 8) * (1 - norm(h)));
    const ax = (id) => (orient === 'row' ? y0 + (posOf.get(id) + 0.5) * cell : x0 + (posOf.get(id) + 0.5) * cell);
    const grey = 'var(--muted)';
    const rec = (n, col) => {
      if (groupCol.has(n)) col = groupCol.get(n);
      if (!n.l) return { pos: ax(n.id), h: hc(0) };
      const a = rec(n.l, col), b = rec(n.r, col), h = hc(n.h);
      const pts = orient === 'row' ? [[a.h, a.pos], [h, a.pos], [h, b.pos], [b.h, b.pos]] : [[a.pos, a.h], [a.pos, h], [b.pos, h], [b.pos, b.h]];
      const sel = branchCtx.isSel(n) && (st.grp.axis === orient);
      treeG.append('path').attr('d', 'M' + pts.map((p) => p.join(',')).join('L')).attr('fill', 'none')
        .attr('stroke', sel ? C.COL.mag : (col || grey)).attr('stroke-width', sel ? 2.6 : 1.2).attr('stroke-opacity', 0.95).attr('pointer-events', 'none')
        .append('title').text(`merge distance ${n.h.toFixed(3)} · ${n.leaves.length} courses`);
      /* area sensibile attorno al ramo, piu' larga del tratto visibile */
      treeG.append('polyline').attr('class', 'br-hit').attr('points', pts.map((p) => p.join(',')).join(' ')).attr('fill', 'none').attr('stroke', 'transparent')
        .attr('stroke-width', 10).attr('stroke-linejoin', 'round').attr('pointer-events', 'stroke').attr('cursor', 'pointer')
        .on('mouseenter', () => hoverBranch(n, orient)).on('mouseleave', () => hoverBranch(null))
        .on('click', () => openBranch(n, orient));
      return { pos: (a.pos + b.pos) / 2, h };
    };
    rec(tree, null);
    if (st.cut > 0) {
      const cl = hc(orient === 'row' ? cutR : cutC);
      const ln = treeG.append('line');
      if (orient === 'row') ln.attr('x1', cl).attr('x2', cl).attr('y1', y0).attr('y2', y0 + mH);
      else ln.attr('y1', cl).attr('y2', cl).attr('x1', x0).attr('x2', x0 + mW);
      ln.attr('stroke', C.COL.mag).attr('stroke-dasharray', '4 3').attr('stroke-width', 1).attr('pointer-events', 'none');
    }
  };
  if (dend) { drawTree(rowTree, rows, 'row'); drawTree(colTree, cols, 'col'); }

  /* celle */
  rows.forEach((ri, r) => {
    cols.forEach((ci, c) => {
      const a = A.course_order[ri], b = A.course_order[ci];
      const v = M[ri][ci];
      g.append('rect').attr('x', c * cell).attr('y', r * cell).attr('width', cell - 0.6).attr('height', cell - 0.6)
        .attr('fill', ri === ci ? '#d5dbdb' : fn(v)).attr('cursor', 'pointer')
        .attr('stroke', st.sel && st.sel[0] === a && st.sel[1] === b ? C.COL.mag : 'none').attr('stroke-width', 1.5)
        .on('click', () => { if (ri !== ci) openPair(a, b); })
        .append('title').text(`${A.courses[a].label} × ${A.courses[b].label}: ${st.metric === 'shared' ? v : C.pct(v)}`);
    });
  });
  /* gruppo selezionato: contorno fisso sulla matrice */
  if (grpNode) {
    const rs = span(grpNode.ids, rows), cs = span(grpNode.ids, cols);
    const at = { fill: 'none', stroke: C.COL.mag, 'stroke-width': 2 };
    if (st.tm) { if (st.grp.axis === 'row' && rs) rectAt('sel', 0, rs[0] * cell, mW, (rs[1] - rs[0] + 1) * cell, at); else if (cs) rectAt('sel', cs[0] * cell, 0, (cs[1] - cs[0] + 1) * cell, mH, at); }
    else if (rs && cs) rectAt('sel', cs[0] * cell, rs[0] * cell, (cs[1] - cs[0] + 1) * cell, (rs[1] - rs[0] + 1) * cell, at);
  }
  /* nomi: a destra delle righe e sotto le colonne, nel colore del gruppo quando il taglio e' attivo */
  const fs = Math.min(11, cell);
  rows.forEach((ri, r) => {
    lblG.append('text').attr('class', 'lbl').attr('x', x0 + mW + 6).attr('y', y0 + r * cell + cell / 2 + fs * 0.35).attr('font-size', fs)
      .attr('fill', leafCol.get(ri) || 'var(--text)').attr('cursor', 'default').text(A.courses[A.course_order[ri]].label)
      .on('mouseenter', () => hoverLeaf(ri)).on('mouseleave', () => hoverLeaf(null));
  });
  cols.forEach((ci, c) => {
    lblG.append('text').attr('class', 'lbl').attr('font-size', fs).attr('fill', leafCol.get(ci) || 'var(--text)').attr('cursor', 'default')
      .attr('transform', `translate(${x0 + c * cell + cell / 2 - fs * 0.3},${y0 + mH + 8}) rotate(65)`).text(A.courses[A.course_order[ci]].label)
      .on('mouseenter', () => hoverLeaf(ci)).on('mouseleave', () => hoverLeaf(null));
  });

  /* barra sopra la matrice: stato, zoom, gruppi del taglio */
  const bar = $('#sim-bar');
  if (bar) {
    bar.hidden = !hasTree;
    setStatus(defStatus);
    const fz = $('#sim-focus');
    fz.hidden = !st.focus;
    if (st.focus) $('#sim-focus-n').textContent = st.tm ? `Triennale ${rows.length} · Magistrale ${cols.length}` : `${rows.length} courses`;
    const gl = $('#sim-groups'); gl.innerHTML = '';
    if (hasTree && st.cut > 0) {
      ['row', 'col'].forEach((ax) => grpList[ax].forEach((n, k) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'chip' + (grpNode && grpNode.key === n.key && st.grp.axis === ax ? ' on' : '');
        b.style.borderColor = groupCol.get(n);
        b.textContent = `${st.tm ? (ax === 'row' ? 'Tri ' : 'Mag ') : ''}G${k + 1} · ${n.ids.length}`;
        b.title = n.ids.slice(0, 10).map((i) => A.courses[A.course_order[i]].label).join('\n') + (n.ids.length > 10 ? `\n… +${n.ids.length - 10}` : '');
        b.addEventListener('click', () => openBranch(n, ax));
        b.addEventListener('mouseenter', () => hoverBranch(n, ax)); b.addEventListener('mouseleave', () => hoverBranch(null));
        gl.appendChild(b);
      }));
      const sing = (st.tm ? groupsAt(rowTree, cutR).concat(groupsAt(colTree, cutC)) : groupsAt(rowTree, cutR)).filter((n) => n.leaves.length < 2).length;
      if (sing) gl.insertAdjacentHTML('beforeend', `<span class="hint">+ ${sing} not grouped</span>`);
    }
  }
  const out = $('#sim-cut-out');
  if (out) {
    if (!hasTree || st.cut === 0) out.textContent = 'off';
    else { const dist = cutR, sim = sHi - dist * (sHi - sLo); out.textContent = `${nGroups} groups · distance ${dist.toFixed(2)}${st.metric === 'shared' ? '' : ' (≈ ' + Math.round(100 * sim) + '% similarity)'}`; }
  }
  drawSidePanel(hasTree && st.tree === 'side', { rows, cols, rowTree, colTree, maxH, norm, cutR, cutC, groupCol, A, ctx: branchCtx });
  drawLegend();
  if (grpNode) renderGroupPanel(grpNode, st.grp.axis, { rows, cols, maxH, simTxt, tree: st.grp.axis === 'row' ? rowTree : colTree });
  $('#sim-info').hidden = !(st.sel || grpNode);
}

/* Pannello con l'analisi del ramo selezionato */
function renderGroupPanel(n, axis, o) {
  const A = an(), lvl = C.state.level, gen = C.genOf(lvl);
  const ord = axis === 'row' ? o.rows : o.cols;
  const ids = n.ids.slice().sort((a, b) => ord.indexOf(a) - ord.indexOf(b));
  const N = ids.length;
  const S = groupStats(ids);
  const fv = (v) => (v == null ? '–' : st.metric === 'shared' ? v.toFixed(1) : C.pct(v));
  const ratio = S.within != null && S.outside > 0 ? S.within / S.outside : null;
  const U = unitsOfGroup(ids);
  const common = U.filter((x) => x.k === N), some = U.filter((x) => x.k >= 2 && x.k < N);
  const chipU = (x) => `<li><button data-go="${C.esc(x.u)}">${C.esc(x.label)}</button>${x.k < N ? ` <span class="hint">${x.k}/${N}</span>` : ''}</li>`;
  const label = (i) => A.courses[A.course_order[i]].label;
  const prog = (i) => { const c = A.courses[A.course_order[i]], y = courseYear(A.course_order[i]); return `${c.ciclo === 'Triennale' ? 'Tri' : 'Mag'}${y != null ? ' ' + y : ''}`; };
  const panel = $('#sim-info');
  /* numero di gruppi per cui questo ramo risulta un gruppo: i rami piu' alti di lui, piu' uno */
  const kForNode = mergeHeights(o.tree).filter((h) => h > n.h + 1e-12).length + 1;
  const canCut = !st.tm && kForNode >= 2 && kForNode <= 30;
  const canZoom = N >= 3 && N < (axis === 'row' ? o.rows.length : o.cols.length);
  panel.hidden = false;
  panel.innerHTML = `
    <div class="det-head"><span>${C.esc(C.levelShort(lvl))} · group</span><button id="sim-info-close" aria-label="Close">×</button></div>
    <h2>${N} courses${st.tm ? ` <span class="hint">· ${axis === 'row' ? 'Triennale' : 'Magistrale'}</span>` : ''}</h2>
    <div class="kv">
      <span title="Height at which the group is formed: lower = more similar">Merge distance</span><span>${n.h.toFixed(2)}${C.esc(o.simTxt(n.h))}</span>
      <span>Mean within group</span><span>${fv(S.within)}</span>
      <span>Mean with the others</span><span>${fv(S.outside)}</span>
      <span title="Within-group mean divided by the mean with all other courses">Cohesion</span><span>${ratio == null ? '–' : '× ' + ratio.toFixed(1)}</span>
      <span>${C.esc(C.unitNoun(gen, 2))} in all courses</span><span>${common.length}</span>
    </div>
    <div class="row-btns">
      <button id="sim-g-net" class="ghost-btn small" title="Select these courses in Network Explorer">Select in network</button>
      <button id="sim-g-cmp" class="ghost-btn small" ${N > 6 ? 'disabled title="Comparison takes at most 6 courses"' : ''}>Compare</button>
      <button id="sim-g-zoom" class="ghost-btn small" ${canZoom ? '' : 'disabled'} title="Redraw the matrix and the tree with these courses only">Zoom in</button>
      <button id="sim-g-cut" class="ghost-btn small" ${canCut ? '' : 'disabled'} title="${canCut ? 'Cut the tree into ' + kForNode + ' groups so that this branch is one of them' : 'Not available for this branch'}">Colour groups (${kForNode})</button>
    </div>
    <h3 class="sec">Courses</h3>
    <ul class="lst mem">${ids.map((i) => `<li data-i="${i}">${C.esc(label(i))} <span class="hint">· ${C.esc(prog(i))}</span>${window.AtlasScheda ? window.AtlasScheda.btn(A.course_order[i]) : ''}</li>`).join('')}</ul>
    <h3 class="sec">${C.esc(C.unitNoun(gen, 2))} in every course (${common.length})</h3>
    <ul class="lst">${common.map(chipU).join('') || '<li class="hint">none</li>'}</ul>
    <h3 class="sec">Shared by at least two (${some.length})</h3>
    <ul class="lst">${some.slice(0, 40).map(chipU).join('') || '<li class="hint">none</li>'}${some.length > 40 ? `<li class="hint">… +${some.length - 40} more</li>` : ''}</ul>`;
  $('#sim-info-close').addEventListener('click', () => { st.grp = null; panel.hidden = true; draw(); });
  $('#sim-g-net').addEventListener('click', () => { C.setMode('network'); C.state.selAll = true; C.setSelection(ids.map((i) => A.course_order[i])); });
  $('#sim-g-cmp').addEventListener('click', () => { if (N <= 6) C.emit('compare', ids.map((i) => A.course_order[i])) || C.setMode('compare'); });
  $('#sim-g-zoom').addEventListener('click', () => {
    if (!canZoom) return;
    st.focus = st.tm ? Object.assign({ row: null, col: null }, st.focus, { [axis]: ids }) : { row: ids, col: ids };
    st.grp = null; draw();
  });
  $('#sim-g-cut').addEventListener('click', () => {
    if (!canCut) return;
    st.cut = kForNode; $('#sim-cut').value = st.cut; draw();
  });
  $$('#sim-info [data-go]').forEach((btn) => btn.addEventListener('click', () => C.focusNode(btn.dataset.go)));
  $$('#sim-info .mem li').forEach((li) => {   /* il passaggio sul corso evidenzia la sua riga e colonna nella matrice */
    li.addEventListener('mouseenter', () => hoverLeafNow && hoverLeafNow(+li.dataset.i));
    li.addEventListener('mouseleave', () => hoverLeafNow && hoverLeafNow(null));
  });
}

/* Pannello laterale con l'albero: foglie con il nome del corso, rami colorati dal taglio; come sui bordi, i rami si possono passare col mouse e cliccare. */
function drawSidePanel(on, o) {
  const host = $('#sim-tree'); if (!host) return;
  host.hidden = !on; host.innerHTML = '';
  if (!on) return;
  const { rows, cols, rowTree, colTree, maxH, norm, cutR, cutC, groupCol, A, ctx } = o;
  const treeW = 150, rowH = 15, W = 400, pad = 6;
  const label = (id) => A.courses[A.course_order[id]].label;
  const one = (tree, order, title, axis) => {
    const Hh = order.length * rowH + 2 * pad;
    if (title) host.insertAdjacentHTML('beforeend', `<h3 class="sim-tree-h">${C.esc(title)}</h3>`);
    const svg = d3.select(host).append('svg').attr('width', W).attr('height', Hh);
    const pos = new Map(order.map((id, k) => [id, pad + k * rowH + rowH / 2]));
    const hx = (h) => pad + (treeW - 2 * pad) * (1 - norm(h));
    const rec = (n, col) => {
      if (groupCol.has(n)) col = groupCol.get(n);
      if (!n.l) {
        svg.append('text').attr('x', treeW + 4).attr('y', pos.get(n.id) + 4).attr('font-size', 11).attr('fill', col || 'var(--text)').text(label(n.id))
          .on('mouseenter', () => ctx.hoverLeaf(n.id)).on('mouseleave', () => ctx.hoverLeaf(null)).append('title').text(label(n.id));
        return { y: pos.get(n.id), x: hx(0) };
      }
      const a = rec(n.l, col), b = rec(n.r, col), x = hx(n.h);
      const sel = ctx.isSel(n);
      svg.append('path').attr('d', `M${a.x},${a.y}L${x},${a.y}L${x},${b.y}L${b.x},${b.y}`).attr('fill', 'none').attr('stroke', sel ? C.COL.mag : (col || 'var(--muted)')).attr('stroke-width', sel ? 2.6 : 1.2).attr('pointer-events', 'none')
        .append('title').text(`merge distance ${n.h.toFixed(3)} · ${n.leaves.length} courses`);
      svg.append('polyline').attr('class', 'br-hit').attr('points', `${a.x},${a.y} ${x},${a.y} ${x},${b.y} ${b.x},${b.y}`).attr('fill', 'none').attr('stroke', 'transparent').attr('stroke-width', 9)
        .attr('pointer-events', 'stroke').attr('cursor', 'pointer')
        .on('mouseenter', () => ctx.hoverBranch(n, axis)).on('mouseleave', () => ctx.hoverBranch(null)).on('click', () => ctx.openBranch(n, axis));
      return { y: (a.y + b.y) / 2, x };
    };
    rec(tree, null);
    if (st.cut > 0) svg.append('line').attr('x1', hx(axis === 'row' ? cutR : cutC)).attr('x2', hx(axis === 'row' ? cutR : cutC)).attr('y1', 0).attr('y2', Hh).attr('stroke', C.COL.mag).attr('stroke-dasharray', '4 3');
  };
  if (st.tm) { one(rowTree, rows, 'Triennale', 'row'); one(colTree, cols, 'Magistrale', 'col'); } else one(rowTree, rows, '', 'row');
}

function drawLegend() {
  const { lo, hi, fn } = colourScale(st.metric);
  const el = $('#sim-legend');
  const steps = 60;
  const W = 260, Hh = 14;
  const svg = d3.select(el).html('').append('svg').attr('width', W + 60).attr('height', 40);
  for (let i = 0; i < steps; i++) {
    svg.append('rect').attr('x', i * (W / steps)).attr('y', 0).attr('width', W / steps + 0.5).attr('height', Hh)
      .attr('fill', fn(lo + ((hi - lo) * i) / (steps - 1)));
  }
  const fmtv = (v) => (st.metric === 'shared' ? Math.round(v) : (100 * v).toFixed(0) + '%');
  svg.append('text').attr('x', 0).attr('y', 30).attr('font-size', 11).attr('fill', 'var(--text)').text(fmtv(lo));
  svg.append('text').attr('x', W).attr('y', 30).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', 'var(--text)').text(fmtv(hi));
  const units = C.unitNoun(C.genOf(C.state.level), 2);
  const name = { jaccard: `Jaccard on ${units}: |A∩B| / |A∪B|`, cosine: `Cosine on ${units}: |A∩B| / √(|A||B|)`, shared: `Shared ${units} (count)` }[st.metric];
  el.insertAdjacentHTML('beforeend', `<span class="lg-name">${C.esc(name)} · ${C.esc(C.levelShort(C.state.level))} · colour scale fixed across levels</span>`);
}

function sharedUnits(a, b) {
  const lvl = C.state.level;
  const ma = an().levels[lvl].membership[a] || {}, mb = an().levels[lvl].membership[b] || {};
  return Object.keys(ma).filter((u) => mb[u]).sort((x, y) => C.unitLabel(lvl, x).localeCompare(C.unitLabel(lvl, y), 'it'));
}

function openPair(a, b) {
  st.sel = [a, b]; st.grp = null;
  const A = an();
  const lvl = C.state.level;
  const vals = (m) => {
    const i = A.course_order.indexOf(a), j = A.course_order.indexOf(b);
    return { shared: A.levels[lvl].matrix.shared[i][j], jaccard: A.levels[lvl].matrix.jaccard[i][j], cosine: A.levels[lvl].matrix.cosine[i][j] };
  };
  const v = vals();
  const su = sharedUnits(a, b);
  const panel = $('#sim-info');
  panel.hidden = false;
  panel.innerHTML = `
    <div class="det-head"><span>${C.esc(C.levelShort(lvl))} · pair</span><button id="sim-info-close" aria-label="Close">×</button></div>
    <h2>${C.esc(A.courses[a].label)}${window.AtlasScheda ? window.AtlasScheda.btn(a) : ''}<br><span class="hint">×</span><br>${C.esc(A.courses[b].label)}${window.AtlasScheda ? window.AtlasScheda.btn(b) : ''}</h2>
    <div class="kv">
      <span>Jaccard</span><span>${C.pct(v.jaccard)}</span>
      <span>Cosine</span><span>${C.pct(v.cosine)}</span>
      <span>Shared ${C.esc(C.unitNoun(C.genOf(lvl), 2))}</span><span>${v.shared}</span>
      ${C.genOf(lvl) === 'L1' ? '' : `<span>Shared L1 concepts</span><span>${C.pairBreakdown(a, b, C.genOf(lvl)).sameAtoms.length}</span>`}
    </div>
    <div class="row-btns"><button id="sim-open-compare" class="ghost-btn small">Open comparison</button>${window.AtlasScheda ? window.AtlasScheda.pairBtn(a, b) : ''}</div>
    <h3 class="sec">Shared ${C.esc(C.unitNoun(C.genOf(lvl), 2))} (${C.esc(C.levelShort(lvl))})</h3>
    <ul class="lst">${su.map((u) => `<li><button data-go="${C.esc(u)}">${C.esc(C.unitLabel(lvl, u))}</button></li>`).join('') || '<li class="hint">none</li>'}</ul>`;
  $('#sim-info-close').addEventListener('click', () => { st.sel = null; panel.hidden = true; draw(); });
  $('#sim-open-compare').addEventListener('click', () => C.emit('compare', [a, b]) || C.setMode('compare'));
  $$('#sim-info [data-go]').forEach((btn) => btn.addEventListener('click', () => C.focusNode(btn.dataset.go)));
  draw();
}

function csvExport() {
  const A = an(), lvl = C.state.level;
  const M = A.levels[lvl].matrix[st.metric];
  const { rows, cols } = orderedIdx(lvl);
  const header = ['course', ...cols.map((c) => A.courses[A.course_order[c]].label)];
  const body = rows.map((r) => [A.courses[A.course_order[r]].label, ...cols.map((c) => M[r][c])]);
  C.downloadText(`similarity-${lvl}-${st.metric}.csv`, C.csv([header, ...body]), 'text/csv');
}

function syncDendroControls() {
  const on = st.order === 'dendro';
  $('#sim-link-wrap').hidden = !on; $('#sim-cut-wrap').hidden = !on; $('#sim-tree-wrap').hidden = !on; $('#sim-tscale-wrap').hidden = !on;
}

function build() {
  /* click sui livelli: delegato in atlas.js */
  $('#sim-metric').addEventListener('change', (e) => { st.metric = e.target.value; draw(); });
  $('#sim-order').addEventListener('change', (e) => { st.order = e.target.value; if (st.order !== 'dendro') st.focus = null; syncDendroControls(); draw(); });
  $('#sim-treemode').addEventListener('change', (e) => { st.tree = e.target.value; draw(); });
  $('#sim-tscale').addEventListener('change', (e) => { st.tscale = e.target.value; draw(); });
  $('#sim-link').addEventListener('change', (e) => { st.link = e.target.value; draw(); });
  $('#sim-cut').addEventListener('input', (e) => { st.cut = +e.target.value; draw(); });
  $('#sim-tm').addEventListener('change', (e) => { st.tm = e.target.checked; st.focus = null; st.grp = null; draw(); });
  $('#sim-unzoom').addEventListener('click', () => { st.focus = null; st.grp = null; draw(); });
  $('#sim-csv').addEventListener('click', csvExport);
  $('#sim-svg').addEventListener('click', () => { const s = $('#sim-canvas svg'); if (s) C.downloadSVG(s, 'similarity.svg'); });
  st.built = true;
}

function refreshLevelButtons() {
  $$('#sim-level button').forEach((b) => {
    const info = C.infoOf(b.dataset.level);
    b.classList.toggle('on', b.dataset.level === C.state.level);
    b.disabled = false;
  });
}

if (window.ATLAS_TEST_HOOKS) window.ATLAS_MATRIX = { orderedIdx, groupsAt, minMerge, cutHeight, groupsFor, mergeHeights, st, findNode, groupStats, unitsOfGroup, openGroup: (n, axis) => { st.sel = null; st.grp = { key: n.key, axis: axis || 'row' }; draw(); }, draw };
C.registerView('similarity', {
  open() {
    if (!st.built) build();
    refreshLevelButtons();
    $('#sim-metric').value = st.metric; $('#sim-order').value = st.order; $('#sim-tm').checked = st.tm;
    $('#sim-link').value = st.link; $('#sim-treemode').value = st.tree; $('#sim-tscale').value = st.tscale; $('#sim-cut').value = st.cut; syncDendroControls();
    draw();
  },
  close() { st.sel = null; st.grp = null; $('#sim-info').hidden = true; },
});
C.on('level', () => {
  if (C.state.mode !== 'similarity') return;
  refreshLevelButtons();
  if (st.sel) openPair(st.sel[0], st.sel[1]); else draw();
});
window.addEventListener('resize', () => { if (C.state.mode === 'similarity') draw(); });
})();
