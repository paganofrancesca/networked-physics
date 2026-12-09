/* Networked Physics — nucleo applicativo.
 * Stato condiviso (AtlasCore), dati, grafo Sigma (bipartito, monopartito, transizione semantica),
 * filtri, selezione, comunità (hull), dettagli con navigazione, statistiche, scala semantica, export.
 * Le viste analitiche si registrano con AtlasCore.registerView(mode, { open, close }).
 * I filtri sono reducer di Sigma: il grafo non viene ricostruito a ogni interazione.
 */
(() => {
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const TR = (s) => (window.AtlasI18n ? window.AtlasI18n.tr(s) : s); /* titolo dei gruppi nella lingua scelta (i nomi dei corsi e dei concetti restano in inglese) */
const COL = { tri: '#3479CF', mag: '#D26649', L1: '#269C90', L2: '#148B8B', L3: '#9271C7' };
/* L3 e' nascosto nell'interfaccia (decisione del 6 dicembre 2026, dopo l'audit dei metodi L2/L3: troppo generico per
   confrontare i programmi). I dati L3 restano intatti e la geometria della Knowledge Map li usa ancora.
   Per rimostrarlo: window.ATLAS_SHOW_L3 = true prima di caricare atlas.js, oppure ?l3=1 nell'indirizzo. */
const SHOW_L3 = window.ATLAS_SHOW_L3 === true || /[?&]l3=1(&|$)/.test((window.location && window.location.search) || '');
/* Il selettore "Assignment" (filtro per stato di assegnazione) e' nascosto dal 6 dicembre 2026: l'interfaccia offre solo i tre metodi LLM, Embedding e Hybrid.
   Gli stati restano nei dati e nei pannelli di dettaglio. Per rimostrare il filtro: window.ATLAS_SHOW_STATI = true oppure ?stati=1 nell'indirizzo. */
const SHOW_STATI = window.ATLAS_SHOW_STATI === true || /[?&]stati=1(&|$)/.test((window.location && window.location.search) || '');
const LVL_KEYS = SHOW_L3 ? ['L1', 'L2', 'L3'] : ['L1', 'L2'];
const LVL_COL = { L1: COL.L1, L2: COL.L2, L3: COL.L3 };
const EMB_COL = '#148b8b';
const lvlCol = (k) => LVL_COL[k] || EMB_COL;
/* stato della revisione scientifica di una definizione, dal registro (campo review dei nodi L1) */
const REVIEW_INFO = {
  source: ['Reviewed against an external source', 'Checked against an external reference recorded in the review log.'],
  corrected: ['Corrected during review', 'An error was found in this definition and corrected during scientific review.'],
  checked: ['Checked, no external source', 'Read and checked against standard literature knowledge, without looking up an external source.'],
  earlier: ['Checked in an earlier pass', 'Reviewed during an earlier batch revision of the definitions.'],
  ambiguous: ['Ambiguous, to verify', 'Too generic to be checked point by point: flagged, not resolved.'],
  none: ['Not yet reviewed', 'Automatically generated definition: nobody has checked it yet.'],
  /* codici del registro v2 (campo review dei nodi L1) */
  reviewed: ['Reviewed', 'The definition has been checked during scientific review.'],
  not_reviewed: ['Not yet reviewed', 'Automatically generated definition: nobody has checked it yet.'],
};
const COM_PAL = ['#c2962b', '#5b8c5a', '#b5651d', '#4f7d9c', '#8e6c8a', '#2e8b57', '#a0522d', '#6c7a89',
  '#bc8f8f', '#556b2f', '#7b68ee', '#cd853f'];
const METRIC_LABEL = { degree: 'Degree', weighted: 'Weighted degree (shared concepts)', betweenness: 'Betweenness', closeness: 'Closeness', pagerank: 'PageRank',
  n_atoms: 'Atomic concepts', n_courses: 'Courses' };
const DEFAULTS = { projection: 'bip', simMeasure: 'shared', simMin: 1, layout: 'course_centred', metric: 'degree', /* layout iniziale e della «Home»: Course-centred (deciso il 9 dicembre 2026) */
  showTri: true, showMag: true, showKnow: true, shared: false, sharedTM: false, minCourses: 1, community: 'all',
  hops: 0, size: 1, edgeOp: 0.35, labels: 'auto', selAll: false, hulls: false, colorCom: false };

/* Anno di corso (1-3 Triennale, 1-2 Magistrale) dai metadati delle schede di trasparenza: data/anni_corso.js */
const YEAR_KEYS = ['Triennale:1', 'Triennale:2', 'Triennale:3', 'Magistrale:1', 'Magistrale:2'];
const YEAR_SHORT = { Triennale: 'Tri', Magistrale: 'Mag' };
const yearOf = (id) => { const y = (window.ATLAS_ANNI || {})[stripPrefix(id)]; return y == null ? null : y; };
const yearKeyOf = (id, ciclo) => { const y = yearOf(id); return y == null ? null : `${ciclo}:${y}`; };
const listeners = {};
const views = {};
const state = Object.assign({ level: SHOW_L3 ? 'L3' : 'L2', mode: 'network', animate: true, hoverFocus: true, selected: null,
  hovered: null, visible: new Set(), nb: { key: null, set: null }, theme: 'light', selCourses: new Set(), years: new Set(YEAR_KEYS), evid: new Set(['forte', 'documentata', 'probabile', 'assente', 'non_classificata']),
  morph: null, method: 'llm', statoFilter: 'tutte' }, JSON.parse(JSON.stringify(DEFAULTS)));

let manifest = null, sigma = null, graph = null, byId = new Map(), tweenToken = 0, hullCanvas = null;
let searchIndex = new Map();
const ranges = {};
const childIndex = new Map();

/* ---------- utilità ---------- */
const fmt = (n) => (n === undefined || n === null || n === '' ? '—'
  : typeof n === 'number' ? n.toLocaleString('it-IT', { maximumFractionDigits: 3 }) : String(n));
const pct = (x) => (100 * x).toFixed(1).replace('.', ',') + '%';
const bg = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#fbfbfa';
const hx = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => { const pa = hx(a), pb = hx(b);
  return '#' + [0, 1, 2].map((i) => Math.round(pa[i] + (pb[i] - pa[i]) * t).toString(16).padStart(2, '0')).join(''); };
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const stripPrefix = (id) => String(id).replace(/^[ck]:/, '');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); }
function emit(ev, d) { (listeners[ev] || []).forEach((f) => f(d)); }

function loadScript(src) {
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => ko(new Error('load ' + src));
    document.head.appendChild(s);
  });
}

const A = () => window.ATLAS_ANALYTICS;
/* alias dei livelli: L2/L3 indicano il livello della metodologia attiva (LLM, Embedding o Hybrid) */
const GEN_OF = { L1: 'L1', L2: 'L2', E820: 'L2', HYB_L2: 'L2', L3: 'L3', E61: 'L3', HYB_L3: 'L3' };
const genOf = (k) => GEN_OF[k] || k;
const levelShown = (k) => SHOW_L3 || genOf(k) !== 'L3';
const shownLevels = () => manifest.levels.filter((l) => levelShown(l.key));
const KEY_OF = { llm: { L2: 'L2', L3: 'L3' }, embedding: { L2: 'E820', L3: 'E61' }, hybrid: { L2: 'HYB_L2', L3: 'HYB_L3' } };
const K = (gen) => (KEY_OF[state.method] && KEY_OF[state.method][gen]) || gen;
const METHOD_ID = { llm: 'LLM', embedding: 'EMB', hybrid: 'HYB' };
const rawLabel = (key, id) => (A().labels[key] && A().labels[key][id]) || id;
const infoOf = (key) => manifest.levels.find((l) => l.key === key);
const courseLabel = (id) => (A().courses[id] ? A().courses[id].label : id);
const unitLabel = (lvl, id) => (A().labels[K(lvl)] && A().labels[K(lvl)][id]) || id;
function levelOfUnit(id) {
  for (const k of LVL_KEYS) if (A().labels[k] && A().labels[k][id] !== undefined) return k;
  return null;
}
/* Nomi dei livelli mostrati all'utente: livello generico + metodologia, senza sigle della pipeline. */
const METHOD_NAME = { llm: 'LLM taxonomy', embedding: 'Embedding', hybrid: 'Hybrid' };
const GEN_NAME = { L1: 'Atomic concepts', L2: 'topics', L3: 'areas' };
const UNIT_NOUN = { L1: ['L1 concept', 'L1 concepts'], L2: ['L2 topic', 'L2 topics'], L3: ['L3 area', 'L3 areas'] };
function levelShort(key) {
  const g = genOf(key);
  return g === 'L1' ? 'L1 · Atomic concepts' : `${g} · ${METHOD_NAME[methodOfKey(key)]} ${GEN_NAME[g]}`;
}
const unitNoun = (gen, n) => UNIT_NOUN[gen][n === 1 ? 0 : 1];
/* Padre nella metodologia attiva. Un padre che non esiste fra le unita' del livello superiore
   (segnaposto "NA" della pipeline) e' un metadato mancante: si restituisce null, non l'identificativo. */
function parentOf(lvl, id) {
  if (genOf(lvl) === 'L1') {
    const r = window.ATLAS_STATI && window.ATLAS_STATI[String(id).replace(/^[ck]:/, '')];
    return r && r[METHOD_ID[state.method]] ? r[METHOD_ID[state.method]].L2 : null;
  }
  const p = A().parent[K(genOf(lvl))];
  const v = p ? p[id] || null : null;
  const up = A().labels[K(genOf(lvl) === 'L2' ? 'L3' : 'L3')];
  return v && (genOf(lvl) !== 'L2' || (up && up[v] !== undefined)) ? v : null;
}
/* Unita' (generica L1/L2/L3) che contiene un concetto atomico in una metodologia. */
function unitOfAtom(atom, gen, method) {
  const raw = stripPrefix(atom), m = method || state.method;
  if (gen === 'L1') return 'k:' + raw;
  const r = window.ATLAS_STATI && window.ATLAS_STATI[raw];
  const u = r && r[METHOD_ID[m]] ? r[METHOD_ID[m]][gen] : null;
  const key = (KEY_OF[m] && KEY_OF[m][gen]) || gen;
  return u && A().labels[key] && A().labels[key][u] !== undefined ? u : null;
}
/* Instabilita' della collocazione di un concetto: true/false (Embedding), null (non calcolata), undefined (non prevista). */
function atomUnstable(atom, method) {
  const r = window.ATLAS_STATI && window.ATLAS_STATI[stripPrefix(atom)];
  const x = r && r[METHOD_ID[method || state.method]];
  return x ? x.incerta : undefined;
}
/* Il filtro "Assignment" applicato a un singolo concetto L1: passa se lo stato registrato nella metodologia attiva
   coincide ('incerta' = flag individuale di disaccordo k-NN, solo Embedding). Con "All states" passano tutti. */
function atomPassesStato(atom, method) {
  const f = state.statoFilter;
  if (f === 'tutte') return true;
  const r = window.ATLAS_STATI && window.ATLAS_STATI[stripPrefix(atom)];
  const x = r && r[METHOD_ID[method || state.method]];
  if (!x) return false;
  return f === 'incerta' ? x.incerta === true : x.stato === f;
}
/* Confronto di due corsi a un livello generico della metodologia attiva. Per ogni unita' condivisa separa
   i concetti L1 identici (trattati da entrambi) da quelli diversi della stessa famiglia.
   atomOk (facoltativo): predicato sui concetti; i concetti che non lo soddisfano non vengono contati. */
function pairBreakdown(a, b, gen, method, atomOk) {
  const ca0 = A().courses[stripPrefix(a)], cb0 = A().courses[stripPrefix(b)];
  const ca = atomOk ? { ...ca0, atoms: ca0.atoms.filter(atomOk) } : ca0, cb = atomOk ? { ...cb0, atoms: cb0.atoms.filter(atomOk) } : cb0;
  const group = (atoms) => {
    const m = new Map();
    for (const x of atoms) { const u = unitOfAtom(x, gen, method); if (!u) continue; if (!m.has(u)) m.set(u, []); m.get(u).push(x); }
    return m;
  };
  const ga = group(ca.atoms), gb = group(cb.atoms);
  const units = [];
  for (const [u, xa] of ga) {
    const xb = gb.get(u);
    if (!xb) continue;
    const sa = new Set(xa), sb = new Set(xb);
    units.push({ u, same: xa.filter((x) => sb.has(x)), onlyA: xa.filter((x) => !sb.has(x)), onlyB: xb.filter((x) => !sa.has(x)) });
  }
  units.sort((x, y) => y.same.length - x.same.length || (y.onlyA.length + y.onlyB.length) - (x.onlyA.length + x.onlyB.length));
  const sb = new Set(cb.atoms);
  return { a: stripPrefix(a), b: stripPrefix(b), gen, units, sameAtoms: ca.atoms.filter((x) => sb.has(x)),
    sameUnits: units.filter((x) => x.same.length).length, familyOnly: units.filter((x) => !x.same.length).length };
}
/* concetti L1 di un'unita' L2 nella metodologia attiva (mappa inversa costruita una volta per metodologia) */
function conceptsOfUnit(u) {
  const m = METHOD_ID[state.method], rk = 'REV|' + m;
  if (!childIndex.has(rk)) {
    const rev = new Map();
    for (const [c, row] of Object.entries(window.ATLAS_STATI || {})) {
      const l2 = row[m] && row[m].L2;
      if (!l2) continue;
      if (!rev.has(l2)) rev.set(l2, []);
      rev.get(l2).push('k:' + c);
    }
    childIndex.set(rk, rev);
  }
  return childIndex.get(rk).get(u) || [];
}
/* concetti L1 (ID senza prefisso) di un'unita' L2 o L3 nella metodologia attiva */
function atomsOfUnit(gen, u) {
  const m = METHOD_ID[state.method], rk = 'ATOMS|' + m + '|' + gen;
  if (!childIndex.has(rk)) {
    const rev = new Map();
    for (const [c, row] of Object.entries(window.ATLAS_STATI || {})) {
      const x = row[m] && row[m][gen];
      if (!x) continue;
      if (!rev.has(x)) rev.set(x, []);
      rev.get(x).push(c);
    }
    childIndex.set(rk, rev);
  }
  return childIndex.get(rk).get(u) || [];
}
function childrenOf(lvl, id) {
  const g = genOf(lvl);
  const key = 'A>' + state.method + '>' + g + '>' + id;
  if (!childIndex.has(key)) {
    let kids = [];
    if (g === 'L3') { const p = A().parent[K('L2')] || {}; kids = Object.keys(p).filter((c) => p[c] === id); }
    else if (g === 'L2') kids = conceptsOfUnit(id);
    childIndex.set(key, kids);
  }
  return childIndex.get(key);
}
/* Regola unica di visibilita' degli archi: entrambi gli estremi visibili e classe di evidenza attiva.
   La usano renderer, statistiche, barra di stato, gradi visibili, componenti connesse, vicinato e selezione. */
const ALL_EVID = ['forte', 'documentata', 'probabile', 'assente', 'non_classificata'];
function edgeEvidOn(a) { return a.evid === undefined || state.evid.has(a.evid); }
function edgeOn(e, a, s, t, V = state.visible) { return V.has(s) && V.has(t) && edgeEvidOn(a); }
/* vicini raggiungibili da u attraverso archi la cui evidenza e' attiva (V: insieme di nodi ammessi, facoltativo) */
function evidNeighbors(u, V) {
  const out = [];
  graph.forEachEdge(u, (e, a, s, t) => { const v = s === u ? t : s; if (edgeEvidOn(a) && (!V || V.has(v))) out.push(v); });
  return out;
}
/* i corsi selezionati sono codici senza prefisso (es. 01501): nel bipartito il nodo e' c:01501 */
const courseKey = (id) => stripPrefix(id);
function countSelNeighbours(id) {
  let k = 0;
  for (const v of evidNeighbors(id)) if (state.selCourses.has(courseKey(v))) k++;
  return k;
}

async function ensureLevel(key) {
  const inf = infoOf(key);
  if (!inf || inf.status !== 'ready') throw new Error('Livello ' + key + ' non riallineato alla v2: non disponibile');
  if (window.ATLAS_LEVELS && window.ATLAS_LEVELS[key]) return window.ATLAS_LEVELS[key];
  await loadScript(infoOf(key).file.replace(/\.json$/, '.js'));
  return window.ATLAS_LEVELS[key];
}

/* ---------- metriche e stile ---------- */
function metricValue(n, m) {
  if (m === 'n_courses') return n.kind === 'course' ? n.degree : (n.n_courses || 0);
  if (m === 'n_atoms') return n.n_atoms || 0;
  /* metrica mancante: null (nessun valore inventato); sizeOf la disegna con la dimensione minima */
  if (m === 'betweenness') return typeof n.betweenness === 'number' ? n.betweenness : null;
  if (m === 'closeness') return typeof n.closeness === 'number' ? n.closeness : null;
  if (m === 'pagerank') return typeof n.pagerank === 'number' ? n.pagerank : null;
  if (m === 'weighted') return n.weighted || 0;
  return n.degree || 0;
}
function computeRanges(nodes) {
  for (const k of Object.keys(ranges)) delete ranges[k];
  for (const n of nodes) {
    for (const m of Object.keys(METRIC_LABEL)) {
      const key = n.kind + '|' + m;
      const v = metricValue(n, m);
      if (v === null) continue;
      const r = ranges[key] || (ranges[key] = { min: Infinity, max: -Infinity });
      if (v < r.min) r.min = v;
      if (v > r.max) r.max = v;
    }
  }
}
function sizeOf(n) {
  const r = ranges[n.kind + '|' + state.metric] || { min: 0, max: 1 };
  const v = metricValue(n, state.metric);
  if (v === null) return 3 * state.size;
  const t = r.max > r.min ? (v - r.min) / (r.max - r.min) : 0.5;
  /* argomenti/concetti: base 3.8 (erano 3): con centinaia di nodi attorno ai corsi restavano puntini quasi invisibili */
  const base = n.kind === 'course' ? 3 : 3.8;
  let s = base + (14 - base) * Math.sqrt(t);
  /* tetto: i nodi non si coprono fra loro (distanza dei vicini piu' prossimi, calcolata a ogni layout) */
  const cap = n.kind === 'course' ? state.capC : state.capU;
  if (cap) s = Math.min(s, cap);
  if (n.kind === 'course' && STAR_LAYOUTS.has(state.layout)) s = Math.max(s, Math.min(7, cap || 7));
  return s * state.size * (isMobile() ? 0.65 : 1);   /* su telefono i nodi sono piu' piccoli: lo schermo e' stretto */
}
function colorOf(n) {
  if (n.kind === 'course') return n.ciclo === 'Triennale' ? COL.tri : COL.mag;
  if (state.layout === 'knowledge_map' && !state.colorCom && n.id) { const c = mapColor(n.id); if (c) return c; }
  if (state.colorCom && n.com >= 0) return COM_PAL[n.com % COM_PAL.length];
  return LVL_COL[n.level] || COL.L1;
}
function posFor(n, layout) { return (n.pos && (n.pos[layout] || n.pos.force)) || [0, 0]; }

/* ---------- renderer ---------- */
function makeRenderer() {
  graph = new graphology.Graph({ type: 'undirected', multi: false });
  sigma = new Sigma(graph, $('#sigma'), {
    renderEdgeLabels: false, labelFont: 'Source Sans Pro, system-ui, sans-serif', labelSize: 12, labelWeight: '500',
    labelColor: { color: '#1f2430' }, labelRenderedSizeThreshold: 7, labelDensity: 0.07, labelGridCellSize: 90,
    minCameraRatio: 0.03, maxCameraRatio: 10, zIndex: true, allowInvalidContainer: true,
    nodeReducer, edgeReducer,
  });
  sigma.on('enterNode', ({ node }) => { if (state.hoverFocus) { state.hovered = node; sigma.refresh(); } });
  sigma.on('leaveNode', () => { state.hovered = null; sigma.refresh(); });
  sigma.on('clickNode', ({ node }) => select(node, false));
  sigma.on('clickStage', () => select(null));
  sigma.on('afterRender', drawHulls);
  if (window.AtlasI18n) window.AtlasI18n.onChange(() => { try { sigma.refresh(); } catch (e) { /* grafo non ancora pronto */ } });
  hullCanvas = document.createElement('canvas');
  hullCanvas.className = 'hulls';
  $('#sigma').appendChild(hullCanvas);
}

function focusSet() {
  const f = state.hovered || state.selected;
  if (!f) return null;
  if (state.nb.key !== f) state.nb = { key: f, set: new Set([f, ...graph.neighbors(f)]) };
  return state.nb.set;
}
function nodeReducer(node, data) {
  const r = Object.assign({}, data);
  if (!state.visible.has(node)) { r.hidden = true; return r; }
  if (data.alpha !== undefined && data.alpha < 1) {
    if (data.alpha < 0.03) { r.hidden = true; return r; }
    r.color = mix(data.color, bg(), 1 - data.alpha);
    r.label = null;
  }
  if (data.kind === 'course' && state.selCourses.has(courseKey(node))) {
    r.highlighted = true;
    if (state.layout === 'knowledge_map') { r.color = selColor(courseKey(node)); r.zIndex = 3; r.forceLabel = true; }
  }
  if (state.layout === 'knowledge_map' && data.kind === 'course' && !state.selCourses.has(courseKey(node))) { r.zIndex = 3; r.forceLabel = true; }
  if (state.layout === 'knowledge_map' && state.selCourses.size && data.kind !== 'course') {
    const cv = state.cov && state.cov.get(node);
    if (cv && cv.length) { r.color = cv.length === 1 ? selColor(cv[0]) : SHARED_COVER; r.size = data.size * 1.3; r.zIndex = 1; }
    else { r.color = mix(data.color, bg(), 0.86); r.size = data.size * 0.8; r.label = null; }
  }
  if (state.layout === 'knowledge_map' && !state.selCourses.size && genOf(state.level) !== 'L1' && data.kind !== 'course' && mapShowsRegionLabels()) r.label = null;
  /* le etichette dei layout calcolati sono disegnate a parte, senza sovrapposizioni (Sigma tiene solo quella del nodo in evidenza) */
  if (overlayLabels() && node !== state.hovered && node !== state.selected) r.label = null;
  const f = state.hovered || state.selected;
  if (f) {
    const set = focusSet();
    if (!set.has(node)) { r.color = mix(data.color, bg(), 0.82); r.label = null; }
    if (node === f) { r.highlighted = true; r.zIndex = 2; }
  }
  if (r.label) r.label = TR(r.label);
  return r;
}
function edgeReducer(edge, data) {
  const r = Object.assign({}, data);
  const s = graph.source(edge), t = graph.target(edge);
  if (!edgeOn(edge, data, s, t)) { r.hidden = true; return r; }
  const sa = graph.getNodeAttribute(s, 'alpha'), ta = graph.getNodeAttribute(t, 'alpha');
  const ma = Math.min(sa === undefined ? 1 : sa, ta === undefined ? 1 : ta);
  if (ma < 0.03) { r.hidden = true; return r; }
  const f = state.hovered || state.selected;
  /* Knowledge Map: la mappa mostra la copertura, non la rete; gli archi compaiono per il nodo in evidenza e per i corsi
     selezionati (fino a SEL_PAL.length, ciascuno nel proprio colore: oltre diventerebbero un groviglio) */
  let selEdge = null;
  if (state.layout === 'knowledge_map' && state.projection !== 'mono' && !(f && (s === f || t === f))) {
    const ce = graph.getNodeAttribute(s, 'kind') === 'course' ? s : t;
    if (state.selCourses.size > 0 && state.selCourses.size <= SEL_PAL.length && state.selCourses.has(courseKey(ce))) selEdge = courseKey(ce);
    else { r.hidden = true; return r; }
  }
  if (selEdge) {
    const a2 = Math.min(1, state.edgeOp * ma * 1.1 + 0.2);
    r.color = mix(selColor(selEdge), bg(), 1 - a2); r.size = 0.8;
    return r;
  }
  let a = state.edgeOp * ma;
  if (STAR_LAYOUTS.has(state.layout)) {
    /* costellazioni: gli archi dei concetti esclusivi restano sottili, quelli dei condivisi si vedono di piu' */
    const u = graph.getNodeAttribute(s, 'kind') === 'course' ? t : s;
    const sh = (graph.getNodeAttribute(u, 'n_courses') || 0) >= 2;
    a = sh ? Math.min(1, a + 0.28) : a * 0.45;
    r.size = sh ? 1.1 : 0.4;
  }
  /* per comunita': i collegamenti fra comunita' diverse sono tenui, cosi' si leggono i gruppi */
  if (state.layout === 'community' && state.projection !== 'mono' && graph.getNodeAttribute(s, 'com') !== graph.getNodeAttribute(t, 'com')) a *= 0.3;
  if (f) a = (s === f || t === f) ? Math.min(1, a + 0.35) : a * 0.25;
  r.color = mix(state.theme === 'dark' ? '#9aa4b2' : '#6b7280', bg(), 1 - a);
  return r;
}

/* ---------- hull delle comunità (overlay canvas, nessun renderer aggiuntivo) ---------- */
function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
/* ---------- Knowledge Map: territori (L3), regioni (L2) ed etichette sul canvas di sovrapposizione ---------- */
function wrapText(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { const keep = lines.slice(0, maxLines); keep[maxLines - 1] = keep[maxLines - 1].replace(/\s*\S*$/, '') + '…'; return keep; }
  return lines;
}
function drawMapRegions(ctx, W, H) {
  const g = state.mapGeom, gen = genOf(state.level);
  const o0 = sigma.graphToViewport({ x: 0, y: 0 }), o1 = sigma.graphToViewport({ x: 1, y: 0 });
  const ppu = Math.hypot(o1.x - o0.x, o1.y - o0.y);
  const sel = state.selCourses.size > 0, cov = state.covTerr || new Set();
  const ink = state.theme === 'dark' ? '#e8eaf0' : '#1f2430';
  const V = (x, y) => { const v = sigma.graphToViewport({ x, y }); return [v.x, v.y]; };
  const terrs = [...g.terrPos].map(([id, t]) => ({ id, t, col: g.palette[g.colorOf.get(id) % g.palette.length], on: !sel || cov.has(id) }));
  /* territori: involucro morbido, tinta propria */
  for (const { t, col, on } of (SHOW_L3 ? terrs : [])) {
    const hull = t.hull.map(([x, y]) => V(x, y));
    const [cx, cy] = V(t.x, t.y);
    const pts = hull.map(([x, y]) => { const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1; return [x + (dx / d) * 5, y + (dy / d) * 5]; });
    ctx.beginPath();
    if (pts.length < 3) ctx.arc(cx, cy, Math.max(8, t.r * ppu), 0, Math.PI * 2);
    else {
      const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const s0 = m(pts[pts.length - 1], pts[0]);
      ctx.moveTo(s0[0], s0[1]);
      for (let i = 0; i < pts.length; i++) { const nx = pts[(i + 1) % pts.length], mm = m(pts[i], nx); ctx.quadraticCurveTo(pts[i][0], pts[i][1], mm[0], mm[1]); }
      ctx.closePath();
    }
    ctx.globalAlpha = on ? (sel ? 0.2 : 0.11) : 0.035; ctx.fillStyle = col; ctx.fill();
    ctx.globalAlpha = on ? (sel ? 0.7 : 0.5) : 0.12; ctx.lineWidth = on && sel ? 1.8 : 1.1; ctx.strokeStyle = col; ctx.stroke();
    ctx.globalAlpha = 1;
  }
  /* regioni L2: cerchi sottili (estensione proporzionale al numero di concetti L1, non alle ore di insegnamento) */
  if (gen !== 'L3') {
    for (const [id, f] of g.famPos) {
      const tt = terrs.find((q) => q.id === f.l3); if (!tt) continue;
      const [x, y] = V(f.x, f.y), r = f.r * ppu;
      if (r < 3) continue;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.globalAlpha = tt.on ? 0.32 : 0.08; ctx.lineWidth = 0.9; ctx.strokeStyle = tt.col; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  /* etichette, senza sovrapposizioni: prima i territori piu' grandi (e quelli coperti dai corsi selezionati) */
  const boxes = [];
  const free = (b) => !boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
  const place = (lines, lh, cx, cy, wMax, alpha, col, bold, size) => {
    ctx.font = `${bold ? 700 : 600} ${size}px system-ui, sans-serif`;
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)), h = lines.length * lh;
    const b = [cx - w / 2 - 2, cy - h / 2 - 2, cx + w / 2 + 2, cy + h / 2 + 2];
    if (b[0] < 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - 2 || !free(b)) return false;
    boxes.push(b);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.4;
    lines.forEach((l, i) => {
      const y = cy - h / 2 + lh * (i + 0.5);
      ctx.globalAlpha = 0.9 * alpha; ctx.strokeStyle = bg(); ctx.strokeText(l, cx, y);
      ctx.globalAlpha = alpha; ctx.fillStyle = col; ctx.fillText(l, cx, y);
    });
    ctx.globalAlpha = 1;
    return true;
  };
  const order = terrs.slice().sort((a, b) => (b.on - a.on) || b.t.r - a.t.r);
  for (const { id, t, col, on } of (SHOW_L3 ? order : [])) {
    const rpx = t.r * ppu;
    const name = unitLabel('L3', id);
    const size = clampN(rpx * (gen === 'L3' ? 0.19 : 0.15), gen === 'L3' ? 10 : 11, gen === 'L3' ? 15 : 21);
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    const lines = wrapText(ctx, name, Math.max(70, rpx * 1.5), 3);
    const [cx, cy] = V(t.x, t.y);
    const dy = gen === 'L3' ? Math.min(rpx * 0.3 + 10, 26) : -rpx * 0.55;
    if (rpx < 13 && !(sel && on)) continue;
    place(lines, size * 1.15, cx, cy + dy, 0, on ? (gen === 'L3' ? 0.95 : 0.7) : 0.35, mix(col, ink, 0.45), true, size);
  }
  /* famiglie L2 nominate quando la mappa e' ingrandita abbastanza da leggerle */
  if (gen !== 'L3') {
    const fl = [...g.famPos].map(([id, f]) => ({ id, f, r: f.r * ppu })).filter((q) => q.r >= (gen === 'L2' ? 26 : 34)).sort((a, b) => b.r - a.r);
    for (const { id, f, r } of fl) {
      const tt = terrs.find((q) => q.id === f.l3);
      if (sel && tt && !tt.on) continue;
      const size = clampN(r * 0.2, 9.5, 13);
      ctx.font = `600 ${size}px system-ui, sans-serif`;
      const lines = wrapText(ctx, unitLabel('L2', id), Math.max(64, r * 1.6), 2);
      const [x, y] = V(f.x, f.y);
      place(lines, size * 1.15, x, y - r * 0.62, 0, 0.9, ink, false, size);
    }
  }
}

/* Etichette: disegnate qui (non da Sigma) cosi' non si sovrappongono mai. Priorita': nodo in evidenza e vicini, corsi selezionati,
   corsi, poi i nodi piu' grandi. Zoomando i nodi si allontanano e compaiono altre etichette (modo "auto"); "all" prova con tutti. */
const overlayLabels = () => state.projection !== 'mono' && state.layout !== 'knowledge_map' && state.labels !== 'none';
function drawNodeLabels(ctx, W, H) {
  const f = state.hovered || state.selected, focus = f ? focusSet() : null;
  const items = [];
  graph.forEachNode((id, a) => {
    if (!state.visible.has(id) || !a.label) return;
    if (id === f || (focus && !focus.has(id))) return;
    const d = sigma.getNodeDisplayData(id);
    if (!d || d.hidden) return;
    const v = sigma.graphToViewport({ x: a.x, y: a.y });
    if (v.x < -20 || v.x > W + 20 || v.y < -20 || v.y > H + 20) return;
    const isC = a.kind === 'course', selC = isC && state.selCourses.has(courseKey(id));
    if (!isC && state.labels === 'auto' && d.size < 5.7 && !focus && !(state.selected === id)) return;
    items.push({ x: v.x, y: v.y, r: d.size, label: TR(a.label), isC, pr: (id === f ? 1e9 : 0) + (focus ? 1e7 : 0) + (selC ? 1e8 : 0) + (isC ? 1e5 : 0) + d.size * 100 + (a.degree || 0) });
  });
  items.sort((p, q) => q.pr - p.pr);
  const cap = state.labels === 'all' ? 4000 : 150;
  const ink = state.theme === 'dark' ? '#e8eaf0' : '#1f2430', boxes = [];
  ctx.lineJoin = 'round'; ctx.lineWidth = 3.6; ctx.textBaseline = 'middle';
  let n = 0;
  for (const it of items) {
    if (n >= cap) break;
    ctx.font = (it.isC ? '700 12.5px' : '500 11.5px') + ' system-ui, sans-serif';
    let text = it.label;
    if (text.length > 44) text = text.slice(0, 43) + '…';
    const w = ctx.measureText(text).width, h = 14;
    const cands = [[it.x + it.r + 4, it.y, 'left'], [it.x - it.r - 4, it.y, 'right'], [it.x, it.y - it.r - 8, 'center'], [it.x, it.y + it.r + 9, 'center']];
    for (const [x, y, al] of cands) {
      const x0 = al === 'left' ? x : al === 'right' ? x - w : x - w / 2;
      const b = [x0 - 2, y - h / 2, x0 + w + 2, y + h / 2];
      if (b[0] < 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - 2) continue;
      if (boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
      boxes.push(b); n++;
      ctx.textAlign = al;
      ctx.globalAlpha = 0.92; ctx.strokeStyle = bg(); ctx.strokeText(text, x, y);
      ctx.globalAlpha = 1; ctx.fillStyle = ink; ctx.fillText(text, x, y);
      break;
    }
  }
}

function drawHulls() {
  if (!hullCanvas || !graph) return;
  const host = $('#sigma');
  const W = host.clientWidth, H = host.clientHeight;
  if (hullCanvas.width !== W) hullCanvas.width = W;
  if (hullCanvas.height !== H) hullCanvas.height = H;
  const ctx = hullCanvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  if (state.morph) return;
  if (state.layout === 'knowledge_map' && state.mapGeom && state.projection !== 'mono' && !state.tweening) drawMapRegions(ctx, W, H);
  if (overlayLabels() && !state.tweening) drawNodeLabels(ctx, W, H);
  if (!(state.hulls || (state.layout === 'community' && state.projection !== 'mono'))) return;
  const groups = new Map();
  graph.forEachNode((id, a) => {
    if (!state.visible.has(id) || a.com === undefined || a.com < 0) return;
    if (!groups.has(a.com)) groups.set(a.com, []);
    const v = sigma.graphToViewport({ x: a.x, y: a.y });
    groups.get(a.com).push([v.x, v.y]);
  });
  for (const [c, pts] of groups) {
    const color = COM_PAL[c % COM_PAL.length];
    ctx.beginPath();
    if (pts.length < 3) {
      const [x, y] = pts[0];
      ctx.arc(x, y, 16, 0, Math.PI * 2);
    } else {
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const hull = convexHull(pts);
      hull.forEach(([x, y], i) => {
        const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
        const px = x + (dx / d) * 12, py = y + (dy / d) * 12;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.closePath();
    }
    ctx.globalAlpha = 0.12; ctx.fillStyle = color; ctx.fill();
    ctx.globalAlpha = 0.55; ctx.lineWidth = 1.2; ctx.strokeStyle = color; ctx.stroke();
    ctx.globalAlpha = 1;
    // Titolo della community, sopra l'area (sul bordo superiore, al centro orizzontale).
    const title = commTitleOf(c) ? `${c + 1}. ${commTitleOf(c)}` : (window.AtlasI18n ? window.AtlasI18n.t('Community {n1}', { n1: c + 1 }) : `Community ${c + 1}`);
    if (title) {
      const label = title.length > 48 ? title.slice(0, 47) + '…' : title;
      const minY = Math.min(...pts.map((p) => p[1]));
      const midX = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = bg(); ctx.globalAlpha = 0.85;
      ctx.strokeText(label, midX, minY - 14);
      ctx.globalAlpha = 1; ctx.fillStyle = color;
      ctx.fillText(label, midX, minY - 14);
    }
  }
}

/* ---------- betweenness (Brandes, non pesata) per il monopartito ---------- */
function brandes(ids, adj) {
  const bc = new Map(ids.map((i) => [i, 0]));
  for (const s of ids) {
    const S = [], P = new Map(ids.map((i) => [i, []]));
    const sigmaN = new Map(ids.map((i) => [i, 0])), dist = new Map(ids.map((i) => [i, -1]));
    sigmaN.set(s, 1); dist.set(s, 0);
    const Q = [s];
    while (Q.length) {
      const v = Q.shift(); S.push(v);
      for (const w of adj.get(v) || []) {
        if (dist.get(w) < 0) { Q.push(w); dist.set(w, dist.get(v) + 1); }
        if (dist.get(w) === dist.get(v) + 1) { sigmaN.set(w, sigmaN.get(w) + sigmaN.get(v)); P.get(w).push(v); }
      }
    }
    const delta = new Map(ids.map((i) => [i, 0]));
    while (S.length) {
      const w = S.pop();
      for (const v of P.get(w)) delta.set(v, delta.get(v) + (sigmaN.get(v) / sigmaN.get(w)) * (1 + delta.get(w)));
      if (w !== s) bc.set(w, bc.get(w) + delta.get(w));
    }
  }
  const n = ids.length;
  for (const k of bc.keys()) bc.set(k, n > 2 ? bc.get(k) / ((n - 1) * (n - 2)) : 0);
  return bc;
}

/* ---------- grafo bipartito (livello semantico) ---------- */
function startFor(id, fallback, prev) {
  if (prev.has(id)) return prev.get(id);
  const m = state.method || 'llm';
  const H = (window.ATLAS_HIERARCHIES && window.ATLAS_HIERARCHIES[m]) || window.ATLAS_HIERARCHY;
  if (!H || !H.parent) return fallback;
  if (!childIndex.has(m + '|H-built')) {
    childIndex.set(m + '|H-built', true);
    for (const [c, p] of Object.entries(H.parent)) {
      const key = m + '|H>' + p;
      if (!childIndex.has(key)) childIndex.set(key, []);
      childIndex.get(key).push(c);
    }
  }
  const cs = (childIndex.get(m + '|H>' + id) || []).filter((c) => prev.has(c));
  if (cs.length) {
    let x = 0, y = 0;
    for (const c of cs) { x += prev.get(c).x; y += prev.get(c).y; }
    return { x: x / cs.length, y: y / cs.length };
  }
  const p = H.parent[id];
  return p && prev.has(p) ? prev.get(p) : fallback;
}

function snapshotPositions() {
  const prev = new Map();
  if (graph) graph.forEachNode((id, a) => prev.set(id, { x: a.x, y: a.y }));
  return prev;
}

// Classi di evidenza dei collegamenti corso–concetto (dati v2): tabella di gruppo approvata = documentata.
function evidClass(v) {
  if (v === 'forte') return 'forte';
  if (v === 'tabella') return 'documentata';
  if (v === 'probabile') return 'probabile';
  if (v === 'assente') return 'assente';
  return 'non_classificata';
}
function addEdgesFrom(doc) {
  for (const e of doc.edges) {
    const k = e.s + '>' + e.t;
    if (!graph.hasEdge(k) && graph.hasNode(e.s) && graph.hasNode(e.t)) {
      graph.addEdgeWithKey(k, e.s, e.t, { size: 0.6, n_atoms: e.n_atoms, evid: evidClass(e.evidenza_documentale),
        prov: e.provenienza_assegnazione || null, stato: e.stato_revisione || null, nblocchi: typeof e.n_blocchi === 'number' ? e.n_blocchi : null, relazione: e.relazione || '' });
    }
  }
}

async function setLevel(key) {
  const info = infoOf(key);
  if (!info) return;
  state.morph = null;
  if (state.projection === 'mono') { state.level = key; monoBuild(snapshotPositions()); afterGraphChange(); return; }
  const doc = await ensureLevel(key);
  const prev = snapshotPositions();
  state.level = key;
  byId = new Map();
  /* grado corrente: archi incidenti nel livello mostrato (non il grado L1 ne' il numero di concetti atomici) */
  const deg = new Map();
  for (const e of doc.edges) { deg.set(e.s, (deg.get(e.s) || 0) + 1); deg.set(e.t, (deg.get(e.t) || 0) + 1); }
  const nodes = doc.nodes.map((n) => {
    const o = Object.assign({}, n, { kind: n.type, level: key, alpha: 1, degree: deg.get(n.id) || 0,
      betweenness: typeof n.betweenness === 'number' ? n.betweenness : null });
    byId.set(n.id, o);
    return o;
  });
  computeRanges(nodes);
  graph.clear();
  for (const n of nodes) {
    const t = posFor(n, state.layout);
    const start = startFor(n.id, { x: t[0], y: t[1] }, prev);
    graph.addNode(n.id, { x: start.x, y: start.y, size: sizeOf(n), color: colorOf(n), label: n.label,
      kind: n.kind, level: key, ciclo: n.ciclo || '', com: n.com, n_courses: n.n_courses || 0, n_tri: n.n_tri || 0,
      n_mag: n.n_mag || 0, degree: n.degree, n_atoms: n.n_atoms, alpha: 1, stati: n.stati || null, incerte: n.incerte === undefined ? null : n.incerte });
  }
  addEdgesFrom(doc);
  const keep = state.keepSel, from = state.keepFrom; state.keepSel = null; state.keepFrom = null;
  state.selected = null; state.hovered = null;
  $('#details').hidden = true;
  afterGraphChange();
  tweenTo(state.layout);
  if (keep) restoreSelection(keep, from);
}

/* Selezione portata da un livello (o da una metodologia) all'altro, senza tornare a L1:
   - corso: resta selezionato;
   - concetto: a L1 resta selezionato, a L2/L3 si seleziona l'unita' che lo contiene;
   - unita': si seleziona l'unita' del nuovo livello/metodologia che contiene la maggior parte dei suoi concetti
     (solo salendo di livello o restando allo stesso livello generico). Una nota nei dettagli dice che cosa e' successo. */
function restoreSelection(keep, from) {
  const gen = genOf(state.level);
  if (graph.hasNode(keep)) { select(keep); return; }
  if (/^k:/.test(keep)) {
    const u = unitOfAtom(keep, gen);
    if (u && graph.hasNode(u)) {
      state.carryNote = `The concept <b>${esc(unitLabel('L1', stripPrefix(keep)))}</b> belongs to this ${unitNoun(gen, 1)} in ${METHOD_NAME[state.method]}.`;
      select(u);
    }
    return;
  }
  if (!/^g:/.test(keep) || !from) return;
  const order = { L1: 1, L2: 2, L3: 3 };
  if (order[gen] < order[from.gen]) return;
  const fm = METHOD_ID[from.method];
  const atoms = Object.entries(window.ATLAS_STATI || {}).filter(([, r]) => r[fm] && r[fm][from.gen] === keep).map(([c]) => c);
  if (!atoms.length) return;
  const cnt = new Map();
  for (const c of atoms) { const u = unitOfAtom(c, gen); if (u) cnt.set(u, (cnt.get(u) || 0) + 1); }
  const best = [...cnt.entries()].sort((x, y) => y[1] - x[1])[0];
  if (!best || !graph.hasNode(best[0])) return;
  const oldKey = (KEY_OF[from.method] && KEY_OF[from.method][from.gen]) || from.gen;
  const others = cnt.size - 1;
  state.carryNote = `${best[1]} of the ${atoms.length} concepts of <b>${esc(rawLabel(oldKey, keep))}</b> (${esc(levelShort(oldKey))}) are in this unit`
    + (others ? `; the other ${atoms.length - best[1]} are in ${others} other ${unitNoun(gen, others)}.` : '.');
  select(best[0]);
}
/* Livello da aprire dopo un cambio di metodologia: stesso livello generico di prima.
   L1 e' identico in tutte le metodologie: da L1 si passa a L2 della nuova metodologia, salvo un concetto selezionato. */
function startLevel() {
  const from = state.keepFrom || { gen: genOf(state.level) };
  let gen = from.gen;
  if (gen === 'L1' && !(state.keepSel && /^k:/.test(state.keepSel))) gen = 'L2';
  return LVL_KEYS.find((k) => genOf(k) === gen) || LVL_KEYS[0];
}

/* ---------- grafo monopartito (insegnamenti, da analytics) ---------- */
function monoBuild(prev) {
  syncSimSlider();
  const an = A(), L = state.level, M = an.levels[L].mono, ids = an.course_order;
  const m = state.simMeasure;
  const pass = [];
  for (const e of M.edges) {
    const [i, j, s, jc, cs] = e;
    const v = m === 'shared' ? s : m === 'jaccard' ? jc : cs;
    if (v > 0 && v >= state.simMin) pass.push([i, j, v, s]);
  }
  const deg = new Map(ids.map((c) => [c, 0])), wdeg = new Map(ids.map((c) => [c, 0])), adj = new Map(ids.map((c) => [c, []]));
  for (const [i, j, , s] of pass) {
    const a = ids[i], b = ids[j];
    deg.set(a, deg.get(a) + 1); deg.set(b, deg.get(b) + 1);
    wdeg.set(a, wdeg.get(a) + s); wdeg.set(b, wdeg.get(b) + s);
    adj.get(a).push(b); adj.get(b).push(a);
  }
  const bc = brandes(ids, adj);
  const nCount = ids.length;
  const circ = new Map(); const commPos = new Map();
  const order = ids.slice().sort((x, y) => (an.courses[x].ciclo !== 'Triennale') - (an.courses[y].ciclo !== 'Triennale')
    || an.courses[x].label.localeCompare(an.courses[y].label, 'it'));
  order.forEach((c, i) => circ.set(c, [Math.cos((2 * Math.PI * i) / nCount), Math.sin((2 * Math.PI * i) / nCount)]));
  const groups = new Map();
  for (const c of ids) { const k = M.com[c]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  /* comunita' come dischi (spirale di Fermat, ordine alfabetico dentro il gruppo) disposti su una circonferenza
     il cui raggio garantisce che dischi adiacenti non si sovrappongano (prima: anelli di raggio fisso 0.45, ammassati) */
  const GOLD = 2.39996322972865;
  const gs = [...groups.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
  const step = 0.13, gap = 0.3;
  const rad = gs.map(([, m]) => step * Math.sqrt(m.length) + 0.08);
  const tot = rad.reduce((acc, r) => acc + 2 * r + gap, 0);
  const angs = []; let acc = 0;
  rad.forEach((r) => { angs.push((2 * Math.PI * (acc + r + gap / 2)) / tot); acc += 2 * r + gap; });
  let R = 0;
  for (let i = 0; i < gs.length && gs.length > 1; i++) {
    const j = (i + 1) % gs.length, d = Math.abs(angs[j] - angs[i]) || 2 * Math.PI;
    const dth = Math.min(d, 2 * Math.PI - d) || Math.PI;
    R = Math.max(R, (rad[i] + rad[j] + gap) / (2 * Math.sin(dth / 2)));
  }
  gs.forEach(([, members], gi) => {
    const cx = R * Math.cos(angs[gi]), cy = R * Math.sin(angs[gi]);
    members.slice().sort((x, y) => an.courses[x].label.localeCompare(an.courses[y].label, 'it')).forEach((c, i) => {
      const rr = step * Math.sqrt(i + 0.5), th = i * GOLD;
      commPos.set(c, [cx + rr * Math.cos(th), cy + rr * Math.sin(th)]);
    });
  });
  const nodes = ids.map((c) => {
    const cm = an.courses[c];
    return { id: c, kind: 'course', type: 'course', label: cm.label, ciclo: cm.ciclo, ssd: cm.ssd, cfu: cm.cfu,
      degree: deg.get(c), weighted: wdeg.get(c), betweenness: bc.get(c), n_atoms: cm.atoms.length, com: M.com[c],
      level: L, alpha: 1,
      pos: { force: M.pos[c], circular: circ.get(c), community: commPos.get(c) } };
  });
  byId = new Map(nodes.map((n) => [n.id, n]));
  computeRanges(nodes);
  graph.clear();
  for (const n of nodes) {
    const target = posFor(n, state.layout);
    const start = prev && prev.has(n.id) ? prev.get(n.id) : { x: target[0], y: target[1] };
    graph.addNode(n.id, { x: start.x, y: start.y, size: sizeOf(n), color: colorOf(n), label: n.label, kind: 'course',
      level: L, ciclo: n.ciclo, com: n.com, n_courses: 0, n_tri: 0, n_mag: 0, degree: n.degree, n_atoms: n.n_atoms, alpha: 1, stati: n.stati || null, incerte: n.incerte === undefined ? null : n.incerte });
  }
  let maxV = 0;
  for (const p of pass) maxV = Math.max(maxV, p[2]);
  for (const [i, j, v] of pass) {
    const a = ids[i], b = ids[j];
    graph.addEdgeWithKey(a + '>' + b, a, b, { size: 0.4 + 2.2 * (v / (maxV || 1)), value: v });
  }
  state.selected = null; state.hovered = null;
  $('#details').hidden = true;
  afterGraphChange();
  tweenTo(state.layout);
}

/* closeness e PageRank non stanno nei dati: si calcolano sul grafo mostrato (assets/centrality.js) quando servono per la dimensione dei nodi */
function ensureCentralityMetrics() {
  if (!window.AtlasCentrality || !graph || graph.order === 0) return false;
  const R = window.AtlasCentrality.result();
  for (const [id, n] of byId) { const i = R.idx.get(id); if (i !== undefined) { n.closeness = R.clo[i]; n.pagerank = R.pr[i]; } }
  computeRanges([...byId.values()]);
  return true;
}
const CENTRAL_METRICS = new Set(['closeness', 'pagerank']);

function afterGraphChange() {
  if (CENTRAL_METRICS.has(state.metric) && ensureCentralityMetrics()) resize();
  lockUnavailableLevels();
  computeVisibility();
  fillSearch();
  fillCommunities();
  fillSelection();
  renderCards();
  renderStats();
  refreshUI();
  emit('level', state.level);
}

/* ---------- layout calcolati dal motore (assets/layout-engine.js) ---------- */
/* Il motore usa solo nodi, archi, gerarchie e partizioni gia' presenti: nessun clustering, nessuna nuova aggregazione. */
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
const STAR_LAYOUTS = new Set(['course_centred', 'shared']);
/* layout che si ricalcolano quando cambiano selezione o insieme visibile */
const LIVE_LAYOUTS = new Set(['course_centred', 'shared', 'bipartite', 'circular', 'community', 'force', 'radiale']);
const NOT_IN_MONO = ['bipartite', 'radiale', 'knowledge_map', 'course_centred', 'shared'];
const LAYOUT_HELP = {
  knowledge_map: SHOW_L3 ? 'Explore scientific knowledge: L3 domains as territories, L2 families as regions, L1 concepts as points.'
    : 'Explore scientific knowledge: L2 topics as regions, L1 concepts as points.',
  course_centred: 'Explore course programmes: each course is a star with its own concepts in orbit; shared concepts sit between courses.',
  shared: 'Find shared content: concepts taught in at least two courses, sized by the number of courses.',
  radiale: 'Start from a topic and find every course that covers it.',
  community: 'Network communities (not the same as scientific domains) laid out over the whole canvas.',
  force: 'Force-directed arrangement of the whole network.',
  circular: 'All nodes on a circle: useful for filtered networks.',
  bipartite: 'Courses on one side, concepts on the other: useful for small selections.',
};
/* Fumetto che spiega il layout appena scelto: cosa mostra, come leggerlo, come usarlo al meglio. */
const LAYOUT_GUIDE = {
  knowledge_map: {
    name: 'Knowledge Map',
    how: SHOW_L3 ? 'Shows the scientific content, not the network. L3 domains are territories, L2 families are regions inside them and L1 concepts are points inside the regions, all in one coordinate system: the map looks the same at L1, L2 and L3 and with every method. Territories sit closer when the same courses teach them. Distances are indicative, not a rigorous similarity, and the size of a region depends on how many concepts it holds, not on teaching hours.'
      : 'Shows the scientific content, not the network. L2 topics are regions and L1 concepts are points inside them, all in one coordinate system: the map looks the same at L1 and L2 and with every method. Regions sit closer when the same courses teach them. Distances are indicative, not a rigorous similarity, and the size of a region depends on how many concepts it holds, not on teaching hours.',
    tips: ['Select one or more courses (Course selection, on the left): the areas they cover are coloured, one colour per course, dark where several courses meet, and the rest fades. Their links are drawn for up to 6 courses.',
      'Click an area or a concept to see which courses teach it.',
      SHOW_L3 ? 'Change level in the Level panel (L3, L2, L1) to go from domains down to atomic concepts without losing your place.'
        : 'Change level in the Level panel (L2, L1) to go from topics down to atomic concepts without losing your place.'],
  },
  course_centred: {
    name: 'Course-centred',
    how: 'Each selected course becomes a star: its concepts orbit around it. A concept taught by several courses sits between them, with a stronger link; concepts of a single course have thin links.',
    tips: ['Select 1 to 4 courses in Course selection. With nothing selected every course is shown and the picture becomes dense.',
      'To compare two courses, read the middle (shared concepts) against the sides (concepts only one of them teaches).',
      'A shared concept shows where two programmes touch; it does not by itself mean redundancy.'],
    needsCourses: true,
  },
  shared: {
    name: 'Shared Knowledge',
    how: 'Shows only the content taught by at least two courses, plus the courses that take part. The size of a node is the number of courses that teach it.',
    tips: ['Large nodes are taught in many courses: a good place to start looking for overlaps between programmes.',
      'Select two or more courses and tick "Only concepts shared by all selected" to see what they have in common; with a single course you see which of its concepts are also taught elsewhere.',
      'Choose another layout to go back to the full network: the filters set here are restored.'],
  },
  radiale: {
    name: 'Topic-centred',
    how: 'Topics are spread evenly over the canvas, grouped by community; each course is placed at the centre of the topics it covers.',
    tips: ['Click a topic to see every course that covers it.',
      'Courses that sit close together tend to cover similar topics.',
      'It reads best on a restricted set: use the filters or select courses.'],
    needsCourses: true,
  },
  community: {
    name: 'By community',
    how: 'Draws the communities already computed on the network as discs over the whole canvas; discs are closer when more links run between them. They are groups of the network structure, not scientific domains (for those use the Knowledge Map).',
    tips: ['Pick one in the Community filter to isolate it.',
      'Open the Community Explorer tab for sizes, titles and how courses are distributed across communities.',
      'Links between communities are faint so that the groups stay readable.'],
  },
  force: {
    name: 'Force-directed',
    how: 'Classic force-directed arrangement: linked nodes attract each other and unrelated nodes repel. Densely connected parts end up together in the middle.',
    tips: ['Good for seeing the overall structure of the network and the nodes that bridge its parts.',
      'At L1 the whole network is a dense cloud: reduce it with the filters (minimum courses per concept, shared concepts only, link evidence) or by selecting courses.',
      'Click a node to open its details.'],
  },
  circular: {
    name: 'Circular',
    how: 'All visible nodes sit on one circle, ordered so that linked nodes are close to each other. Links cross the circle as chords.',
    tips: ['It works best on a filtered or selected subset: with the whole network the chords fill the circle.',
      'Labels stay around the rim, which makes names easy to read.',
      'Select a course to follow its chords to the concepts it covers.'],
    needsCourses: true,
  },
  bipartite: {
    name: 'Bipartite',
    how: 'Courses on one side, concepts on the other, ordered to reduce crossing links. When there are many concepts they are arranged in bands.',
    tips: ['Best for small selections: pick 1 to 6 courses and read straight across who teaches what.',
      'A concept with more than one line is taught by more than one selected course.',
      'For the whole curriculum use the Knowledge Map instead.'],
    needsCourses: true,
  },
};
function layTipEl() {
  let t = document.getElementById('lay-tip');
  if (!t) {
    t = document.createElement('div'); t.id = 'lay-tip'; t.className = 'lay-tip'; t.hidden = true;
    t.setAttribute('role', 'dialog');
    t.addEventListener('click', (e) => { if (e.target.closest('.lay-x')) hideLayoutTip(); });
    document.body.appendChild(t);
  }
  return t;
}
const layTipOpen = () => { const t = document.getElementById('lay-tip'); return !!(t && !t.hidden); };
function hideLayoutTip() { const t = document.getElementById('lay-tip'); if (t) t.hidden = true; }
function placeLayoutTip() {
  const t = document.getElementById('lay-tip'), sel = $('#layout');
  if (!t || t.hidden || !sel) return;
  const r = sel.getBoundingClientRect();
  if (!r.width) { t.hidden = true; return; }
  const w = Math.min(380, window.innerWidth - 24);
  t.style.width = w + 'px';
  const left = clampN(r.right - w + 28, 12, Math.max(12, window.innerWidth - w - 12));
  t.style.left = left + 'px';
  t.style.top = (r.bottom + 12) + 'px';
  t.style.setProperty('--maxh', Math.max(160, window.innerHeight - r.bottom - 60) + 'px');
  t.style.setProperty('--arrow', clampN(r.left + r.width / 2 - left - 6, 14, w - 30) + 'px');
}
/* nota sullo stato attuale (solo per i layout che si leggono bene su pochi corsi); si aggiorna con la selezione */
function layTipNote(g) {
  if (!g || !g.needsCourses || state.selCourses.size > 0) return '';
  let nc = 0; graph.forEachNode((id, a) => { if (a.kind === 'course' && state.visible.has(id)) nc++; });
  return `<p class="lay-now">Right now no course is selected, so ${nc} courses are shown. Select some in Course selection to make this layout readable.</p>`;
}
function showLayoutTip(layout) {
  const g = LAYOUT_GUIDE[layout];
  if (!g) { hideLayoutTip(); return; }
  const t = layTipEl();
  t.innerHTML = `<button type="button" class="lay-x" aria-label="Close">×</button><div class="lay-body">
    <h4>${esc(g.name)}</h4>
    <p>${esc(g.how)}</p>
    <h5>Getting the most out of it</h5>
    <ul>${g.tips.filter((x) => !(viewOff('communities') && /Community Explorer/.test(x))).map((x) => `<li>${esc(x)}</li>`).join('')}</ul><div class="lay-slot">${layTipNote(g)}</div></div>`;
  t.setAttribute('aria-label', g.name + ': how it works');
  t.dataset.layout = layout;
  t.hidden = false;
  placeLayoutTip();
}
const SEL_PAL = ['#3479CF', '#D26649', '#7A55C8', '#2C9A64', '#C4A21B', '#C2468D'];
const SHARED_COVER = '#1f2430';
const layCache = new Map();
let relayTimer = null;

function canvasAspect() { const h = $('#sigma'); return h && h.clientHeight > 50 ? clampN(h.clientWidth / h.clientHeight, 1, 2.2) : 1.4; }
const aspectKey = () => canvasAspect().toFixed(1);
const engineOk = () => !!(window.AtlasLayout && typeof d3 !== 'undefined');

/* distribuzione dei concetti di ogni corso sulle famiglie L2 della metodologia attiva (serve solo a posizionare i corsi) */
function courseVec() {
  const k = 'VEC|' + state.method;
  if (!layCache.has(k)) {
    const v = new Map();
    const lv = A().levels[K('L2')];
    for (const [c, byU] of Object.entries((lv && lv.membership) || {})) {
      const m = new Map();
      for (const [u, at] of Object.entries(byU)) m.set(u, at.length);
      v.set('c:' + c, m);
    }
    layCache.set(k, v);
  }
  return layCache.get(k);
}
/* porta la geometria della mappa a scala unitaria (stesso ordine di grandezza degli altri layout, transizioni fluide) */
function normGeom(g) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const t of g.terrPos.values()) for (const [x, y] of t.hull) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = 2 / Math.max(x1 - x0, y1 - y0, 1e-9);
  const P = (p) => [(p[0] - cx) * k, (p[1] - cy) * k];
  for (const [id, p] of g.atomPos) g.atomPos.set(id, P(p));
  for (const f of g.famPos.values()) { const q = P([f.x, f.y]); f.x = q[0]; f.y = q[1]; f.r *= k; }
  for (const t of g.terrPos.values()) { const q = P([t.x, t.y]); t.x = q[0]; t.y = q[1]; t.r *= k; t.hull = t.hull.map(P); }
  return g;
}
/* geometria della Knowledge Map: indipendente dal livello mostrato (stesso sistema di coordinate a L1, L2 e L3) */
function mapGeom() {
  const key = 'MAP|' + state.method + '|' + aspectKey();
  if (layCache.has(key)) return layCache.get(key);
  const M = METHOD_ID[state.method], S = window.ATLAS_STATI || {};
  const atoms = [];
  for (const [a, row] of Object.entries(S)) { const r = row[M]; if (r && r.L2 && r.L3) atoms.push({ id: 'k:' + a, l2: r.L2, l3: r.L3 }); }
  const terrVec = new Map();
  const l3 = A().levels[K('L3')];
  for (const [c, byU] of Object.entries((l3 && l3.membership) || {})) for (const [u, at] of Object.entries(byU)) {
    if (!terrVec.has(u)) terrVec.set(u, new Map());
    terrVec.get(u).set('c:' + c, at.length);
  }
  const g = normGeom(window.AtlasLayout.knowledgeMap({ atoms, terrVec, aspect: canvasAspect() }));
  g.atomL3 = new Map(atoms.map((a) => [a.id, a.l3]));
  g.atomL2 = new Map(atoms.map((a) => [a.id, a.l2]));
  layCache.set(key, g);
  return g;
}
function mapTerrOf(g, id) {
  if (g.terrPos.has(id)) return id;
  const f = g.famPos.get(id);
  return f ? f.l3 : g.atomL3.get(id);
}
function mapColor(id) {
  if (!engineOk() || state.projection === 'mono') return null;
  let g; try { g = mapGeom(); } catch (e) { return null; }
  const t = mapTerrOf(g, id);
  return t === undefined ? null : g.palette[g.colorOf.get(t) % g.palette.length];
}
const mapShowsRegionLabels = () => genOf(state.level) === 'L3';
const selColor = (key) => SEL_PAL[Math.max(0, [...state.selCourses].indexOf(key)) % SEL_PAL.length];
function hasSharedUnit(courseId) {
  let ok = false;
  graph.forEachNeighbor(courseId, (nb) => { if (!ok && (graph.getNodeAttribute(nb, 'n_courses') || 0) >= 2) ok = true; });
  return ok;
}
/* copertura dei corsi selezionati sulla mappa: per ogni unita', i corsi selezionati che la trattano */
function computeCoverage() {
  state.cov = null; state.covTerr = null;
  if (state.layout !== 'knowledge_map' || !state.selCourses.size || !graph) return;
  const cov = new Map(), terr = new Set();
  let g = null; try { g = engineOk() ? mapGeom() : null; } catch (e) { g = null; }
  graph.forEachNode((id, a) => {
    if (a.kind === 'course') return;
    const l = [];
    graph.forEachNeighbor(id, (nb) => { const k = courseKey(nb); if (state.selCourses.has(k)) l.push(k); });
    if (l.length) { cov.set(id, l); if (g) terr.add(mapTerrOf(g, id)); }
  });
  state.cov = cov; state.covTerr = terr;
}

/* ---- posizioni di destinazione per i layout calcolati ---- */
function targetsKnowledgeMap() {
  const g = mapGeom();
  state.mapGeom = g;
  const gen = genOf(state.level), T = new Map();
  graph.forEachNode((id, a) => {
    if (a.kind === 'course') return;
    let p = null;
    if (gen === 'L1') p = g.atomPos.get(id);
    else if (gen === 'L2') { const f = g.famPos.get(id); p = f ? [f.x, f.y] : null; }
    else { const t = g.terrPos.get(id); p = t ? [t.x, t.y] : null; }
    if (p) T.set(id, p);
  });
  /* i corsi (visibili solo se selezionati) stanno nel baricentro dei contenuti che trattano */
  graph.forEachNode((id, a) => {
    if (a.kind !== 'course') return;
    let x = 0, y = 0, n = 0;
    graph.forEachNeighbor(id, (nb) => { const p = T.get(nb); if (p) { x += p[0]; y += p[1]; n++; } });
    T.set(id, n ? [x / n, y / n] : [0, 0]);
  });
  return T;
}
function targetsConstellation(layout) {
  const sel = state.selCourses;
  const shareOnly = layout === 'shared' && state.shared;
  const courses = [], cset = new Set(), edges = [], uset = new Map();
  graph.forEachNode((id, a) => { if (a.kind === 'course' && (!sel.size || sel.has(courseKey(id)))) { courses.push({ id, ciclo: a.ciclo, label: a.label }); cset.add(id); } });
  graph.forEachEdge((e, ea, s0, t0) => {
    const c = cset.has(s0) ? s0 : cset.has(t0) ? t0 : null;
    if (!c) return;
    const u = c === s0 ? t0 : s0, ua = graph.getNodeAttributes(u);
    if (ua.kind === 'course') return;
    if (shareOnly && (ua.n_courses || 0) < 2) return;
    edges.push([c, u]);
    if (!uset.has(u)) uset.set(u, { id: u, label: ua.label, sector: parentOf(state.level, u) || '' });
  });
  let cs = courses;
  if (shareOnly) { const withEdge = new Set(edges.map((e) => e[0])); cs = courses.filter((c) => withEdge.has(c.id)); }
  const r = window.AtlasLayout.constellation({ courses: cs, units: [...uset.values()], edges, vec: courseVec(), aspect: canvasAspect() },
    layout === 'shared' ? { shareOnly, gapScale: 1.5 } : { gapScale: 1 });
  return r.pos;
}
/* sottografo visibile: nodi e archi che l'utente sta guardando (filtri, selezione, soglie) */
function visibleSub() {
  const nodes = [], ids = new Set();
  graph.forEachNode((id, a) => { if (state.visible.has(id)) { ids.add(id); nodes.push({ id, kind: a.kind, ciclo: a.ciclo, label: a.label, com: a.com, x: a.x, y: a.y }); } });
  const edges = [];
  graph.forEachEdge((e, ea, s0, t0) => { if (ids.has(s0) && ids.has(t0) && edgeOn(e, ea, s0, t0)) edges.push([s0, t0]); });
  return { nodes, edges };
}
function targetsAlt(layout) {
  const AL = window.AtlasLayout, { nodes, edges } = visibleSub(), aspect = canvasAspect();
  if (!nodes.length) return null;
  if (layout === 'community') return AL.communityLayout({ nodes, edges, aspect }).pos;
  if (layout === 'circular') return AL.circularLayout({ nodes, edges, aspect }).pos;
  if (layout === 'radiale') return AL.topicLayout({ nodes, edges, aspect }).pos;
  if (layout === 'bipartite') {
    const isC = new Set(nodes.filter((n) => n.kind === 'course').map((n) => n.id));
    return AL.bipartiteLayout({ courses: nodes.filter((n) => n.kind === 'course'), units: nodes.filter((n) => n.kind !== 'course'),
      edges: edges.map(([a, b]) => (isC.has(a) ? [a, b] : [b, a])).filter(([c, u]) => isC.has(c) && !isC.has(u)), aspect }).pos;
  }
  if (layout === 'force') {
    /* sul grafo intero si usano le posizioni gia' calcolate; su un sottoinsieme si rilassa solo la parte visibile */
    if (state.visible.size >= graph.order * 0.9) return null;
    const start = nodes.map((n) => { const p = posFor(byId.get(n.id), 'force'); return { id: n.id, kind: n.kind, x: p[0], y: p[1] }; });
    return AL.forceLayout({ nodes: start, edges, aspect }, { ticks: nodes.length > 1200 ? 160 : 300 }).pos;
  }
  return null;
}
function normT(T) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of T.values()) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  if (!isFinite(x0)) return T;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = 2 / Math.max(x1 - x0, y1 - y0, 1e-9);
  const out = new Map();
  for (const [id, p] of T) out.set(id, [(p[0] - cx) * k, (p[1] - cy) * k]);
  return out;
}
function computeTargets(layout) {
  state.mapGeom = null;
  if (!engineOk() || !graph) return null;
  try {
    if (state.projection === 'mono') return null;
    if (layout === 'knowledge_map') return targetsKnowledgeMap();
    if (layout === 'course_centred' || layout === 'shared') return normT(targetsConstellation(layout));
    const T = targetsAlt(layout);
    return T ? normT(T) : null;
  } catch (e) { console.error('layout', layout, e); }
  return null;
}
function visHash() {
  let h = 0;
  for (const id of state.visible) { let x = 0; for (let i = 0; i < id.length; i++) x = (x * 31 + id.charCodeAt(i)) | 0; h = (h + x) | 0; }
  return state.visible.size + ':' + h;
}
function laySignature(layout) {
  const base = [layout, state.level, state.method, state.projection].join('|');
  if (layout === 'course_centred') return base + '|' + [...state.selCourses].sort().join(',');
  if (layout === 'shared') return base + '|' + state.shared + '|' + [...state.selCourses].sort().join(',') + '|' + visHash();
  if (LIVE_LAYOUTS.has(layout)) return base + '|' + visHash();
  return base;
}
function scheduleRelayout() {
  clearTimeout(relayTimer);
  relayTimer = setTimeout(() => {
    if (!graph || state.morph || !LIVE_LAYOUTS.has(state.layout)) return;
    if (laySignature(state.layout) === state.layTweenSig) return;
    tweenTo(state.layout);
  }, 140);
}
/* Il tetto alla dimensione dei nodi dipende dalla distanza dei vicini piu' prossimi nel layout corrente
   e dalla scala reale (pixel per unita') con cui Sigma proietta il grafo: nessun nodo ne copre un altro. */
function applyAutoSize(token) {
  if (!graph || !sigma || token !== tweenToken) return;
  const P = [], isC = [];
  let lo = null, hi = null;
  graph.forEachNode((id, a) => {
    if (!state.visible.has(id)) return;
    P.push([a.x, a.y]); isC.push(a.kind === 'course');
    if (!lo || a.x < lo.x) lo = { x: a.x, y: a.y, id };
    if (!hi || a.x > hi.x) hi = { x: a.x, y: a.y, id };
  });
  let ppu = 0;
  if (lo && hi && hi.x - lo.x > 1e-9) {
    const a = sigma.graphToViewport({ x: lo.x, y: lo.y }), b = sigma.graphToViewport({ x: hi.x, y: hi.y });
    ppu = (Math.hypot(b.x - a.x, b.y - a.y) / Math.hypot(hi.x - lo.x, hi.y - lo.y)) * sigma.getCamera().ratio;
  }
  const AL = window.AtlasLayout;
  state.capU = state.capC = null;
  if (AL && ppu && P.length > 1) {
    /* i concetti non si coprono: raggio massimo pari a meta' della distanza dal vicino piu' prossimo (5° percentile);
       i corsi hanno un tetto proprio, perche' attorno a ciascuno resta libero solo lo spazio fra il suo bordo e i vicini */
    const nnAll = AL.nearestPercentile(P, 0.05) * ppu;
    state.capU = clampN(0.46 * nnAll, 5.5, 14);   /* minimo 5.5 (era 1.6): in layout affollati gli argomenti possono sfiorarsi, ma si vedono */
    const ci = isC.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    if (ci.length > 1 || (ci.length === 1 && P.length > 1)) {
      const nnC = AL.nearestPercentile(P, 0.05, ci) * ppu;
      state.capC = clampN(0.95 * (nnC - state.capU), 7.5, 14);   /* i corsi restano piu' grandi degli argomenti */
    }
  }
  resize();
}
function setLayout(next) {
  hideLayoutTip();
  const prev = state.layout;
  if (prev === 'shared' && next !== 'shared' && state.layPrev) { state.shared = state.layPrev.shared; state.metric = state.layPrev.metric; state.layPrev = null; }
  if (next === 'shared' && prev !== 'shared') { state.layPrev = { shared: state.shared, metric: state.metric }; state.shared = true; state.metric = 'n_courses'; }
  state.layout = next;
  syncControls();
  computeVisibility();
  tweenTo(next);
  refreshUI();
}
function leaveLayoutPreset() {
  if (state.layout === 'shared' && state.layPrev) { state.shared = state.layPrev.shared; state.metric = state.layPrev.metric; state.layPrev = null; }
}

/* ---------- layout e transizioni ---------- */
function tweenTo(layout, immediate = false) {
  const token = ++tweenToken;
  const T = computeTargets(layout);
  state.layTweenSig = laySignature(layout);
  const wasMap = state.colorLayout === 'knowledge_map';
  state.colorLayout = layout;
  if (wasMap !== (layout === 'knowledge_map')) refreshColors();
  const from = new Map(), to = new Map();
  graph.forEachNode((n, a) => {
    from.set(n, { x: a.x, y: a.y });
    /* con un layout calcolato i nodi nascosti (senza posizione) restano al centro: non allargano l'inquadratura */
    const p = (T && (T.get(n) || (!state.visible.has(n) && [0, 0]))) || posFor(byId.get(n), layout);
    to.set(n, { x: p[0], y: p[1] });
  });
  /* inquadratura: la mappa include per intero territori e regioni (non solo i centri dei nodi); gli altri layout calcolati
     usano l'estensione dei nodi visibili, con un piccolo margine, cosi' i nodi nascosti non spostano la vista */
  let toBB = null;
  if (T) {
    const pts = [];
    if (layout === 'knowledge_map' && state.mapGeom) { for (const t of state.mapGeom.terrPos.values()) for (const h of t.hull) pts.push(h); }
    else graph.forEachNode((n) => { if (state.visible.has(n)) { const p = to.get(n); pts.push([p.x, p.y]); } });
    if (pts.length) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const m = 0.05 * Math.max(x1 - x0, y1 - y0, 1e-6);
      toBB = { x: [x0 - m, x1 + m], y: [y0 - m, y1 + m] };
    }
  }
  const fromBB = sigma.getCustomBBox ? sigma.getCustomBBox() : null;
  const lerpBB = (a, b, t) => ({ x: [a.x[0] + (b.x[0] - a.x[0]) * t, a.x[1] + (b.x[1] - a.x[1]) * t], y: [a.y[0] + (b.y[0] - a.y[0]) * t, a.y[1] + (b.y[1] - a.y[1]) * t] });
  const done = () => { state.tweening = false; sigma.setCustomBBox(toBB); resetView(); sigma.refresh(); requestAnimationFrame(() => requestAnimationFrame(() => applyAutoSize(token))); };
  if (immediate || !state.animate) {
    for (const [n, p] of to) { graph.setNodeAttribute(n, 'x', p.x); graph.setNodeAttribute(n, 'y', p.y); }
    done();
    return;
  }
  state.tweening = true;
  const dur = 650, t0 = performance.now();
  const step = (now) => {
    if (token !== tweenToken) return;
    const t = Math.min(1, (now - t0) / dur);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    for (const [n, p] of to) {
      const f = from.get(n);
      graph.setNodeAttribute(n, 'x', f.x + (p.x - f.x) * e);
      graph.setNodeAttribute(n, 'y', f.y + (p.y - f.y) * e);
    }
    if (toBB && fromBB) sigma.setCustomBBox(lerpBB(fromBB, toBB, e)); else if (toBB) sigma.setCustomBBox(toBB); else if (fromBB) sigma.setCustomBBox(null);
    sigma.refresh();
    if (t < 1) requestAnimationFrame(step); else done();
  };
  requestAnimationFrame(step);
}
function resetView() { sigma.getCamera().animate({ x: 0.5, y: 0.5, ratio: 1 }, { duration: state.animate ? 450 : 0 }); }

/* ---------- filtri e selezione ---------- */
function computeVisibility() {
  if (state.morph) { refreshUI(); return; }
  const vis = new Set();
  const hasSel = state.selCourses.size > 0;
  const kmap = state.layout === 'knowledge_map';
  const shareView = state.layout === 'shared' && state.shared;
  /* Knowledge Map senza corsi selezionati: se un'unita' e' selezionata compaiono i corsi che la trattano */
  const kNb = kmap && !hasSel && state.selected && graph.hasNode(state.selected) ? new Set(graph.neighbors(state.selected)) : null;
  /* Con un filtro per anno attivo, "Shared concepts only" e "Minimum courses per concept" contano i corsi dell'insieme mostrato
     (programma e anno scelti), non tutti i 68: cosi' restano gli argomenti comuni ai corsi che si stanno guardando. */
  let yearPool = null;
  if (state.years.size < YEAR_KEYS.length) {
    yearPool = new Set();
    graph.forEachNode((id, a) => { if (a.kind === 'course' && (a.ciclo === 'Triennale' ? state.showTri : state.showMag)) { const yk = yearKeyOf(id, a.ciclo); if (!yk || state.years.has(yk)) yearPool.add(id); } });
  }
  const poolCount = (id, a) => { if (!yearPool) return a.n_courses; let n = 0; graph.forEachNeighbor(id, (nb) => { if (yearPool.has(nb)) n++; }); return n; };
  graph.forEachNode((id, a) => {
    let ok;
    if (a.kind === 'course') {
      ok = a.ciclo === 'Triennale' ? state.showTri : state.showMag;
      if (ok && state.years.size < YEAR_KEYS.length) { const yk = yearKeyOf(id, a.ciclo); if (yk && !state.years.has(yk)) ok = false; }
      if (ok && hasSel) ok = state.selCourses.has(courseKey(id));
      /* Knowledge Map: i corsi compaiono solo se selezionati (la mappa mostra la conoscenza, non la rete) */
      if (ok && kmap && !hasSel) ok = !!(kNb && kNb.has(id));
      /* Shared Knowledge: solo i corsi incidenti ai contenuti condivisi */
      if (ok && shareView && !hasSharedUnit(id)) ok = false;
    } else {
      const nCo = poolCount(id, a);
      ok = state.showKnow && nCo >= state.minCourses
        && (!state.shared || nCo >= 2)
        && (!state.sharedTM || (a.n_tri > 0 && a.n_mag > 0));
      if (ok && state.statoFilter !== 'tutte') ok = statoOk(a, id);
      if (ok && hasSel && !kmap) { const k = countSelNeighbours(id); ok = state.selAll ? k === state.selCourses.size : k >= 1; }
    }
    if (ok && state.community !== 'all') ok = String(a.com) === state.community;
    if (ok) vis.add(id);
  });
  if (state.hops > 0 && state.selected && vis.has(state.selected)) {
    const reach = new Set([state.selected]); let frontier = [state.selected];
    for (let h = 0; h < state.hops; h++) {
      const next = [];
      for (const u of frontier) for (const v of evidNeighbors(u, vis)) {
        if (!reach.has(v)) { reach.add(v); next.push(v); }
      }
      frontier = next;
    }
    for (const id of [...vis]) if (!reach.has(id)) vis.delete(id);
  }
  state.visible = vis;
  state.nb = { key: null, set: null };
  computeCoverage();
  sigma.refresh();
  refreshUI();
  if (LIVE_LAYOUTS.has(state.layout) && laySignature(state.layout) !== state.layTweenSig) scheduleRelayout();
}

function applyLabels() {
  const m = state.labels;
  sigma.setSetting('renderLabels', m !== 'none');
  sigma.setSetting('labelRenderedSizeThreshold', m === 'all' ? 0 : 7);
  sigma.setSetting('labelDensity', m === 'all' ? 1 : 0.07);
  sigma.refresh();
}

function select(id, center = false) {
  const note = state.carryNote; state.carryNote = null;
  state.selected = id;
  state.nb = { key: null, set: null };
  computeVisibility();
  if (id && graph.hasNode(id)) {
    showDetails(id, note);
    if (center) {
      const d = sigma.getNodeDisplayData(id);
      if (d) {
        /* Knowledge Map: l'inquadratura comprende l'unita' e i corsi che la trattano */
        let x0 = d.x, x1 = d.x, y0 = d.y, y1 = d.y, multi = false;
        if (state.layout === 'knowledge_map' && state.projection !== 'mono') {
          graph.forEachNeighbor(id, (nb) => {
            const q = state.visible.has(nb) ? sigma.getNodeDisplayData(nb) : null;
            if (q) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); multi = true; }
          });
        }
        const ratio = multi ? clampN(Math.max(x1 - x0, y1 - y0) * 1.4, 0.15, 1) : 0.35;
        let cx = (x0 + x1) / 2;
        /* Knowledge Map: la scheda di dettaglio copre il bordo destro della mappa; l'inquadratura resta nella parte libera */
        const card = $('#details');
        if (state.layout === 'knowledge_map' && card && !card.hidden) {
          const box = sigma.getContainer().getBoundingClientRect();
          const free = Math.max(0, card.offsetWidth + 14);
          const cam = sigma.getCamera().getState(), r0 = cam.ratio || 1;
          const a = sigma.viewportToFramedGraph({ x: box.width / 2, y: box.height / 2 }), b = sigma.viewportToFramedGraph({ x: box.width / 2 + 100, y: box.height / 2 });
          const perPx = (b.x - a.x) / 100 * (ratio / r0);
          if (isFinite(perPx)) cx += perPx * free / 2;
        }
        sigma.getCamera().animate({ x: cx, y: (y0 + y1) / 2, ratio }, { duration: state.animate ? 600 : 0 });
      }
    }
  } else { state.selected = null; $('#details').hidden = true; }
  emit('select', state.selected);
}

/* Risolve un identificativo (con o senza prefisso c:/k:) nel nodo effettivamente presente nel grafo. */
function resolveId(id) {
  const raw = String(id).replace(/^[ck]:/, '');
  for (const cand of [String(id), 'c:' + raw, 'k:' + raw, raw]) if (graph.hasNode(cand)) return cand;
  return null;
}

/* Porta a vista il nodo richiesto, cambiando livello o filtri se serve (usato da tutte le viste). */
async function focusNode(id) {
  if (state.mode !== 'network') setMode('network');
  const raw = String(id).replace(/^[ck]:/, '');
  let gid = resolveId(id);
  const lvl = levelOfUnit(raw) || (window.ATLAS_STATI && window.ATLAS_STATI[raw] ? 'L1' : null);
  if (!gid && lvl && lvl !== state.level && state.projection === 'bip' && infoOf(lvl)) {
    await setLevel(lvl);
    gid = resolveId(id);
  }
  if (!gid) return false;
  if (!state.visible.has(gid)) resetFilters(false);
  select(gid, true);
  return true;
}

function setSelection(ids) {
  state.selCourses = new Set(ids.map(courseKey));
  computeVisibility();
  fillSelection();
  emit('selection', [...state.selCourses]);
}

/* ---------- statistiche ---------- */
function visibleStats() {
  const V = state.visible;
  let courses = 0, know = 0, links = 0, shared = 0, sharedTM = 0;
  const coms = new Set(); const kdeg = [];
  graph.forEachNode((id, a) => {
    if (!V.has(id)) return;
    coms.add(a.com);
    if (a.kind === 'course') { courses++; return; }
    know++;
    if (a.n_courses >= 2) shared++;
    if (a.n_tri > 0 && a.n_mag > 0) sharedTM++;
    kdeg.push(evidNeighbors(id, V).length);
  });
  graph.forEachEdge((e, a, s, t) => { if (edgeOn(e, a, s, t, V)) links++; });
  const seen = new Set(); let comps = 0, giant = 0;
  for (const start of V) {
    if (seen.has(start)) continue;
    comps++; let size = 0; const stack = [start]; seen.add(start);
    while (stack.length) {
      const u = stack.pop(); size++;
      for (const v of evidNeighbors(u, V)) if (!seen.has(v)) { seen.add(v); stack.push(v); }
    }
    if (size > giant) giant = size;
  }
  const density = courses && know ? links / (courses * know) : 0;
  const meanDeg = know ? links / know : 0;
  return { courses, know, links, shared, sharedTM, comps, giant, coms: [...coms].filter((c) => c >= 0).length, density, meanDeg, kdeg };
}

function kvHTML(rows) { return rows.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join(''); }

function reviewBadge(code) {
  const i = REVIEW_INFO[code];
  if (!i) return '';
  return `<p class="rev rev-${code}" title="${esc(i[1])}">${esc(i[0])}</p>`;
}
function reviewCounts() {
  const L = window.ATLAS_LEVELS && window.ATLAS_LEVELS.L1;
  if (!L) return null;
  const c = {};
  for (const n of L.nodes) if (n.type === 'knowledge' && n.review) c[n.review] = (c[n.review] || 0) + 1;
  return c;
}
/* conteggi per la guida, letti dai dati caricati (nessun valore scritto a mano tranne quelli dei registri, citati) */
function levelCount(key) {
  const v = [...manifest.levels, ...Object.values(manifest.methods || {}).flat()].find((l) => l.key === key);
  return v ? v.stats.knowledge : null;
}
function stateTally(m) {
  const t = {};
  for (const r of Object.values(window.ATLAS_STATI || {})) { const s = r[m] && r[m].stato; if (s) t[s] = (t[s] || 0) + 1; }
  return t;
}
function stateCount(m, f) { return Object.values(window.ATLAS_STATI || {}).filter((r) => r[m] && f(r[m])).length; }
function atomsOfL3Placeholder() { return stateCount('LLM', (r) => r.L3 === 'g:L3:L3-NUOVO'); }
function methodHTML() {
  const c = reviewCounts();
  const order = ['source', 'corrected', 'checked', 'earlier', 'ambiguous', 'reviewed', 'none', 'not_reviewed'];
  return `<h3>What the network shows</h3>
    <p>Courses of the UniPA Physics degrees (Triennale and Magistrale) linked to the atomic concepts (L1) extracted from their published programmes. A link means "the course treats this concept": it carries no hours and no weight.</p>
    <h3>Three groupings of the same concepts</h3>
    <p>L1 is identical in every method. The <b>Hierarchy</b> menu chooses how the L1 concepts are grouped into L2 topics${SHOW_L3 ? ' and L3 areas' : ''}: <b>LLM taxonomy</b> (grouping proposed by a language model), <b>Embedding</b> (clusters of sentence embeddings of label and definition; names built automatically from member terms) or <b>Hybrid</b> (embeddings plus language-model judgements and reviews). Each concept has one L2 topic per method. L2 and L3 have not been validated unit by unit.</p>
    <h3>Same concept or same family</h3>
    <p>Two courses can share an L2 topic because they teach the <i>same</i> L1 concept, or only because they teach <i>different</i> concepts of the same topic. The course panel and the Overlap tab always count the two cases separately.</p>
    <h3>Levels and links</h3>
    <p>${SHOW_L3 ? `Each method has two aggregated levels above L1: L2 topics and L3 areas (Embedding: ${fmt(levelCount('E820'))} and ${fmt(levelCount('E61'))} clusters; Hybrid: ${fmt(levelCount('HYB_L2'))} and ${fmt(levelCount('HYB_L3'))}; LLM taxonomy: ${fmt(levelCount('L2'))} and ${fmt(levelCount('L3'))}).`
      : `Each method has one aggregated level above L1: L2 topics (Embedding: ${fmt(levelCount('E820'))} clusters; Hybrid: ${fmt(levelCount('HYB_L2'))}; LLM taxonomy: ${fmt(levelCount('L2'))}). A coarser L3 grouping exists in the data and in the Semantic Hierarchy tab, but it is not used for comparing programmes: with L3 most pairs of courses overlap, so it cannot tell a repeated topic from a neighbouring one.`} Every course–concept link of L1 is kept, with or without documentary evidence: no link is removed by a weight threshold. A course–unit link at L2/L3 exists when the course treats at least one concept of the unit.</p>
    <h3>Unstable placement</h3>
    <p>Computed for the Embedding hierarchy only: a concept is flagged when its nearest centroid and its nearest neighbours (k-NN) point to different units, so its L2 placement could change (${fmt(stateCount('EMB', (r) => r.incerta === true))} concepts). This individual flag differs from the recorded state "unstable" (${fmt(stateCount('EMB', (r) => r.stato === 'incerta'))} concepts). Hybrid has no instability estimate (not computed). Neither says anything against the concept or its course links.</p>
    <h3>Assignment states</h3>
    <p>${METODI_STATI.map(([k, name]) => `<b>${name}</b>: ${Object.entries(stateTally(k)).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${esc(statoText(s))} ${fmt(n)}`).join(' · ')}`).join('<br>')}</p>
    <p class="hint">Hybrid "reviewed" = 28 LLM revisions + 23 proposed new groups (55 recorded decisions, 4 still to review); the 191 concepts added later to Hybrid were reviewed by an independent LLM pass and are counted separately. LLM: 152 provisional assignments remain to be reviewed in the scientific phase; ${SHOW_L3 ? `${fmt(atomsOfL3Placeholder())} concepts sit under the placeholder area "awaiting L3 assignment". ` : ''}Source: kg/riallineamento_v2 registers (see README).</p>
    <h3>Review of the definitions</h3>
    ${c ? `<div class="kv">${kvHTML(order.filter((k) => c[k]).map((k) => [REVIEW_INFO[k][0], fmt(c[k])]))}</div>` : ''}`;
}

function levelStats(key) {
  const info = infoOf(key);
  if (!info) return {};
  const lv = A().levels[key];
  const base = Object.assign({}, info.stats);
  const N = Object.keys(A().labels.L1 || {}).length || 2580;
  if (base.incerte === null) base.incerte = 'not computed (Hybrid: no instability estimate)';
  else if (typeof base.incerte === 'number') {
    base.incerte = `${base.incerte} of ${N} concepts flagged as unstable (${(100 * base.incerte / N).toFixed(1)}%), of which ${base.stato_incerta ?? 0} in state "incerta" (unstable: nearest-centroid and k-NN disagree; not a semantic error)`;
  }
  if (!lv || !lv.mono) return base;
  const mono = lv.mono.stats;
  return Object.assign(base, {
    mono_edges: mono.edges, mono_density: mono.density, mono_mean_jaccard: mono.mean_jaccard,
    mono_communities: mono.communities, mono_modularity: mono.modularity,
  });
}

function renderStats() {
  const s = levelStats(state.level);
  $('#stats-full').innerHTML = kvHTML([
    ['Courses', fmt(s.courses)], ['Knowledge nodes', fmt(s.knowledge)], ['Links', fmt(s.links)],
    ['Bipartite density', fmt(s.bipartite_density)], ['Mean degree (knowledge)', fmt(s.mean_degree_knowledge)],
    ['Shared concepts', fmt(s.shared_knowledge)], ['Shared Triennale–Magistrale', fmt(s.shared_tri_mag)],
    ['Connected components', fmt(s.components)], ['Giant component', fmt(s.giant_component)],
    ['Communities (bipartite)', fmt(s.communities)], ['Modularity (bipartite)', fmt(s.modularity)],
  ]);
  const v = visibleStats();
  $('#stats-vis').innerHTML = kvHTML([
    ['Courses', fmt(v.courses)], ['Knowledge nodes', fmt(v.know)], ['Links', fmt(v.links)],
    ['Bipartite density', fmt(+v.density.toFixed(6))], ['Mean degree (knowledge)', fmt(+v.meanDeg.toFixed(4))],
    ['Shared concepts', fmt(v.shared)], ['Shared Triennale–Magistrale', fmt(v.sharedTM)],
    ['Connected components', fmt(v.comps)], ['Giant component', fmt(v.giant)], ['Communities', fmt(v.coms)],
  ]);
  const B = 12, bins = new Array(B).fill(0);
  for (const d of v.kdeg) bins[Math.min(B, Math.max(1, d)) - 1]++;
  const max = Math.max(1, ...bins);
  $('#hist').innerHTML = bins.map((c, i) => `<div title="${i + 1 === B ? B + '+' : i + 1} courses: ${c}" style="height:${(c / max) * 100}%"></div>`).join('');
  renderMultiscale();
}

function renderMultiscale() {
  const rows = [
    ['Courses', (s) => s.courses], ['Knowledge nodes', (s) => s.knowledge], ['Links', (s) => s.links],
    ['Bipartite density', (s) => s.bipartite_density], ['Mean degree (knowledge)', (s) => s.mean_degree_knowledge],
    ['Shared concepts', (s) => s.shared_knowledge], ['Shared Triennale–Magistrale', (s) => s.shared_tri_mag],
    ['Giant component', (s) => s.giant_component], ['Communities (bipartite)', (s) => s.communities],
    ['Modularity (bipartite)', (s) => s.modularity], ['Projection: edges', (s) => s.mono_edges],
    ['Projection: density', (s) => s.mono_density], ['Projection: mean Jaccard', (s) => s.mono_mean_jaccard],
    ['Projection: communities', (s) => s.mono_communities], ['Projection: modularity', (s) => s.mono_modularity],
  ];
  const mk = shownLevels().map((l) => l.key);
  const data = mk.map((k) => levelStats(k));
  let html = '<table class="ms"><thead><tr><th></th>' + mk.map((k) => `<th style="color:${lvlCol(k)}">${k}</th>`).join('') + '</tr></thead><tbody>';
  for (const [label, fn] of rows) {
    const raw = data.map(fn);
    const vals = raw.map((x) => +x || 0);
    const mx = Math.max(...vals.map(Math.abs), 1e-9);
    html += `<tr><td>${label}</td>` + vals.map((v, i) => `<td><span class="msv">${raw[i] === undefined ? '—' : fmt(+v.toFixed(4))}</span><i class="msb" style="width:${(Math.abs(v) / mx) * 100}%;background:${lvlCol(mk[i])}"></i></td>`).join('') + '</tr>';
  }
  html += '</tbody></table>';
  $('#multiscale').innerHTML = html;
}

/* ---------- miniature (SVG, nessun renderer aggiuntivo) ---------- */
function mapThumbSVG(info) {
  const gen = genOf(info.key), key = 'THUMB|' + state.method + '|' + gen + '|' + aspectKey();
  if (layCache.has(key)) return layCache.get(key);
  const g = mapGeom(), W = 260, H = 110, P = 8;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const t of g.terrPos.values()) for (const [x, y] of t.hull) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const k = Math.min((W - 2 * P) / (x1 - x0), (H - 2 * P) / (y1 - y0)), ox = (W - k * (x1 - x0)) / 2 - k * x0, oy = (H - k * (y1 - y0)) / 2 - k * y0;
  const X = (x) => (ox + k * x).toFixed(1), Y = (y) => (oy + k * y).toFixed(1);
  const col = (t) => g.palette[g.colorOf.get(t) % g.palette.length];
  let out = '';
  for (const [id, t] of g.terrPos) {
    const d = t.hull.map((p, i) => (i ? 'L' : 'M') + X(p[0]) + ' ' + Y(p[1])).join('') + 'Z';
    out += `<path d="${d}" fill="${col(id)}" fill-opacity="${gen === 'L3' ? 0.28 : 0.14}" stroke="${col(id)}" stroke-opacity="0.65" stroke-width="0.8" stroke-linejoin="round"/>`;
  }
  if (gen === 'L3') {
    for (const [id, t] of g.terrPos) out += `<circle cx="${X(t.x)}" cy="${Y(t.y)}" r="1.9" fill="${col(id)}"/>`;
  } else if (gen === 'L2') {
    for (const [, f] of g.famPos) out += `<circle cx="${X(f.x)}" cy="${Y(f.y)}" r="${Math.max(1.3, f.r * k * 0.82).toFixed(1)}" fill="${col(f.l3)}" fill-opacity="0.55" stroke="${col(f.l3)}" stroke-width="0.5"/>`;
  } else {
    const by = new Map();
    for (const [id, p] of g.atomPos) { const t = g.atomL3.get(id); if (!by.has(t)) by.set(t, []); by.get(t).push(p); }
    for (const [t, pts] of by) out += `<path d="${pts.map((p) => 'M' + X(p[0]) + ' ' + Y(p[1]) + 'h0').join('')}" stroke="${col(t)}" stroke-width="1.5" stroke-linecap="round" fill="none"/>`;
  }
  const svg = `<svg class="sc-thumb" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${out}</svg>`;
  layCache.set(key, svg);
  return svg;
}
function thumbSVG(info) {
  if (engineOk() && state.projection !== 'mono') { try { return mapThumbSVG(info); } catch (e) { console.error('thumb', e); } }
  const th = info.thumb;
  const xs = th.nodes.map((n) => n[0]), ys = th.nodes.map((n) => n[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const W = 260, H = 110, P = 10;
  const sx = (x) => P + ((x - minX) / (maxX - minX || 1)) * (W - 2 * P);
  const sy = (y) => P + ((y - minY) / (maxY - minY || 1)) * (H - 2 * P);
  const edges = th.edges.map(([i, j]) => `<line x1="${sx(th.nodes[i][0]).toFixed(1)}" y1="${sy(th.nodes[i][1]).toFixed(1)}" x2="${sx(th.nodes[j][0]).toFixed(1)}" y2="${sy(th.nodes[j][1]).toFixed(1)}"/>`).join('');
  const kc = lvlCol(info.key);
  const nodes = th.nodes.map(([x, y, c]) => {
    const fill = c === 'T' ? COL.tri : c === 'M' ? COL.mag : kc;
    return `<circle cx="${sx(x).toFixed(1)}" cy="${sy(y).toFixed(1)}" r="${c === 'K' ? 2.1 : 2.6}" fill="${fill}"/>`;
  }).join('');
  return `<svg class="sc-thumb" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <g stroke="var(--line)" stroke-width="0.8" opacity="0.9">${edges}</g>${nodes}</svg>`;
}

/* testi dei tooltip sulle schede di livello: ordine L1, L2, L3 */
const LEVEL_TIPS = [
  'Concetto atomico: un’unità specifica, come una legge o un teorema, pari a un paragrafo di manuale. Due corsi che lo condividono trattano lo stesso contenuto. Esempi: «Gauge invariance», «Coherent states», «Energy-momentum tensor», «Photomultiplier tubes».',
  'Famiglia concettuale (argomento): un gruppo di concetti L1 legati tra loro, come un capitolo. Generato automaticamente, in bozza. Esempi: «Quantum States» formata da «Singlet and triplet states» e «Open quantum systems»; «Spectroscopy and Spectral Lines» formata da «Emission lines» e «Thin lines».',
  'Dominio scientifico (area): un ambito ampio fatto di più argomenti L2, come una parte di manuale. In bozza, in attesa di validazione. Esempi: «Quantum Mechanics» formata da «Quantum States» e «Operators on Hilbert Spaces»; «Spectroscopy» formata da «Spectroscopy and Spectral Lines» e «Luminescence».'
];
function renderCards() {
  const wrap = $('#scale-cards');
  wrap.innerHTML = '';
  shownLevels().forEach((info, idx) => {
    const active = info.key === state.level;
    const card = document.createElement('button');
    card.className = 'scale-card' + (active ? ' active' : '');
    card.style.setProperty('--cc', lvlCol(info.key));
    card.dataset.key = info.key;
    const g = genOf(info.key);
    card.innerHTML = `
      <div class="sc-head"><span class="sc-lvl">${esc(levelShort(info.key))}</span><span class="sc-info" aria-hidden="true">i</span>${active ? '<span class="sc-state">shown</span>' : ''}</div>
      ${thumbSVG(info)}
      <div class="sc-meta"><span>${fmt(info.stats.knowledge)} ${unitNoun(g, info.stats.knowledge)} · ${fmt(info.stats.links)} course links</span></div>`;
    const ico = card.querySelector('.sc-info');
    if (ico) ico.dataset.tip = LEVEL_TIPS[Math.min(idx, LEVEL_TIPS.length - 1)];
    card.addEventListener('click', () => { if (info.key !== state.level) switchLevel(info.key); });
    wrap.appendChild(card);
  });
}

function maxReadyIndex() {
  return Math.max(0, shownLevels().length - 1);
}
/* il cursore di zoom semantico e' stato tolto: le schede di scala svolgono la stessa funzione */
function syncZoom() {}

async function switchLevel(key) {
  state.morph = null;
  /* selezione portata dal livello corrente, salvo quella gia' registrata da un cambio di metodologia (setLevelKeys) */
  if (state.selected && key !== state.level && !state.keepSel) { state.keepSel = state.selected; state.keepFrom = { method: state.method, gen: genOf(state.level) }; }
  await setLevel(key);
}

/* ---------- dettagli ---------- */
function nodeLabel(id) {
  if (A().courses[id]) return A().courses[id].label;
  const lvl = levelOfUnit(id);
  return lvl ? unitLabel(lvl, id) : id;
}

/* Evidenza documentale di ogni relazione corso–concetto (archi L1, i soli che la registrano).
   Provenienza, stato di revisione e blocchi restano consultabili nel tooltip dell'etichetta. */
const EVID_LABEL = { forte: 'strong', documentata: 'documented', probabile: 'probable', assente: 'no evidence', non_classificata: 'not classified' };
let evidIndex = null;
function linkEvidence(course, atom) {
  if (!evidIndex) {
    evidIndex = new Map();
    const L = window.ATLAS_LEVELS && window.ATLAS_LEVELS.L1;
    for (const e of (L ? L.edges : [])) evidIndex.set(e.s + '>' + e.t, e);
  }
  return evidIndex.get('c:' + stripPrefix(course) + '>k:' + stripPrefix(atom)) || null;
}
function evidTag(e) {
  if (!e) return '';
  const cls = evidClass(e.evidenza_documentale);
  const tip = `Provenance: ${e.provenienza_assegnazione || '—'} · review: ${e.stato_revisione || '—'} · blocks: ${typeof e.n_blocchi === 'number' ? e.n_blocchi : 'not recorded'}`;
  return `<span class="ev ev-${cls}" title="${esc(tip)}">${EVID_LABEL[cls]}</span>`;
}
function evidSummary(pairs) {
  const cnt = {};
  for (const [c, a] of pairs) { const e = linkEvidence(c, a); const k = e ? evidClass(e.evidenza_documentale) : 'non_classificata'; cnt[k] = (cnt[k] || 0) + 1; }
  return ['forte', 'documentata', 'probabile', 'assente', 'non_classificata'].filter((k) => cnt[k]).map((k) => `${EVID_LABEL[k]} ${fmt(cnt[k])}`).join(' · ');
}
const UNSTABLE_TIP = 'Unstable placement: the nearest centroid and the nearest neighbours (k-NN) point to different units, '
  + 'so this concept could move to another unit. The concept and its course links are not in question.';
function unstableMark(atom) {
  return atomUnstable(atom) === true ? ` <span class="unst" title="${esc(UNSTABLE_TIP)}">unstable placement</span>` : '';
}
let labelIndex = null;
function atomIdOfLabel(label) {
  if (!labelIndex) { labelIndex = new Map(); for (const [k, v] of Object.entries(A().labels.L1 || {})) labelIndex.set(v, k); }
  return labelIndex.get(label) || null;
}
/* stato delle assegnazioni di un concetto L1 in ciascuna metodologia */
const METODI_STATI = [['LLM', 'LLM taxonomy', 'L2', 'L3'], ['EMB', 'Embedding', 'E820', 'E61'], ['HYB', 'Hybrid', 'HYB_L2', 'HYB_L3']];
const STATO_LABEL = { preservata_V1: 'preserved (V1)', revisionata: 'reviewed (human)', revisionata_LLM: 'reviewed (LLM, not human)', revisionata_LLM_indipendente: 'reviewed (independent LLM, not human)', provvisoria: 'provisional, not validated', da_rivedere: 'to review', incerta: 'unstable', inserimento_manuale: 'added manually (edit page)', modifica_manuale: 'moved manually (edit page)' };
const statoText = (s) => STATO_LABEL[s] || s || '—';
function stateBlock(id) {
  const row = window.ATLAS_STATI && window.ATLAS_STATI[stripPrefix(id)];
  if (!row) return '';
  const rows = METODI_STATI.map(([k, name, k2, k3]) => {
    const r = row[k];
    const inc = r.incerta === true ? `<span class="unst" title="${esc(UNSTABLE_TIP)}">yes</span>` : r.incerta === false ? 'no' : r.incerta === null ? 'not computed' : '—';
    const l3 = A().labels[k3] && A().labels[k3][r.L3] !== undefined ? esc(rawLabel(k3, r.L3)) : '— <span class="hint">(none)</span>';
    return `<tr${METHOD_ID[state.method] === k ? ' class="cur"' : ''}><td>${name}</td><td>${esc(rawLabel(k2, r.L2))}</td>${SHOW_L3 ? `<td>${l3}</td>` : ''}<td>${esc(statoText(r.stato))}</td><td>${inc}</td></tr>`;
  }).join('');
  return `<h3 class="sec">Family of this concept in each method</h3>
    <table class="ms"><thead><tr><th>Method</th><th>L2</th>${SHOW_L3 ? '<th>L3</th>' : ''}<th>State</th><th>Unstable</th></tr></thead><tbody>${rows}</tbody></table>`;
}
/* Corsi che condividono contenuti con un corso: concetti L1 identici e topic L2 condivisi solo attraverso concetti diversi. */
function relatedCourses(cid) {
  const out = [];
  for (const o of A().course_order) {
    if (o === cid) continue;
    const p = pairBreakdown(cid, o, 'L2');
    if (p.units.length) out.push(p);
  }
  return out.sort((x, y) => y.sameAtoms.length - x.sameAtoms.length || y.units.length - x.units.length).slice(0, 8);
}
function showDetails(id, note) {
  const n = byId.get(id);
  if (!n) return;
  const panel = $('#details');
  panel.hidden = false;
  const an = A();
  const noteHTML = note ? `<p class="carry">${note}</p>` : '';
  const method = METHOD_NAME[state.method];
  if (n.kind === 'course') {
    const cid = stripPrefix(n.id);
    const cc = an.courses[cid];
    $('#det-kind').textContent = `Course · ${cc.ciclo}`;
    $('#det-title').textContent = cc.label;
    const topics = new Set(cc.atoms.map((a) => parentOf('L1', a)).filter(Boolean));
    const areas = new Set([...topics].map((t) => parentOf('L2', t)).filter(Boolean));
    const noArea = [...topics].filter((t) => !parentOf('L2', t)).length;
    const rel = relatedCourses(cid);
    const atomsSorted = cc.atoms.slice().sort((x, y) => unitLabel('L1', x).localeCompare(unitLabel('L1', y), 'en'));
    $('#det-body').innerHTML = `${noteHTML}
      ${window.AtlasScheda && window.AtlasScheda.has(cid) ? `<div class="row-btns">${window.AtlasScheda.btn(cid, 'Open course sheet (PDF)')}</div>` : ''}
      <div class="kv">${kvHTML([['Code', esc(cid)], ['SSD', esc(cc.ssd || '—')], ['CFU', fmt(cc.cfu)],
        ['Atomic concepts (L1)', fmt(cc.atoms.length)], [`L2 topics · ${method}`, fmt(topics.size)], ...(SHOW_L3 ? [[`L3 areas · ${method}`, fmt(areas.size)]] : []),
        ])}</div>
      <h3 class="sec">Courses sharing content</h3>
      <p class="hint">Same L1 concepts, and ${method} L2 topics shared only through different concepts of the same family.</p>
      <ul class="lst rel">${rel.map((p) => `<li><button data-go="c:${esc(p.b)}">${esc(courseLabel(p.b))}</button>${window.AtlasScheda ? window.AtlasScheda.btn(p.b) : ''}
        <span class="hint">${fmt(p.sameAtoms.length)} same ${p.sameAtoms.length === 1 ? 'concept' : 'concepts'} · ${fmt(p.familyOnly)} ${unitNoun('L2', p.familyOnly)} via different concepts</span>
        <button class="why" data-pair="${esc(p.b)}" title="Open the comparison of the two courses in Overlap">Why?</button></li>`).join('') || '<li class="hint">No other course shares an L2 topic.</li>'}</ul>
      <h3 class="sec">Atomic concepts (${fmt(cc.atoms.length)})</h3>
      <p class="hint">Link evidence: ${esc(evidSummary(cc.atoms.map((a) => [cid, a])))}</p>
      <ul class="lst">${atomsSorted.map((a) => `<li><button data-go="k:${esc(a)}">${esc(unitLabel('L1', a))}</button> ${evidTag(linkEvidence(cid, a))}</li>`).join('')}</ul>
      <h3 class="sec">L2 topics · ${method} (${fmt(topics.size)})</h3>
      <ul class="lst">${[...topics].sort((x, y) => unitLabel('L2', x).localeCompare(unitLabel('L2', y), 'en')).map((t) => `<li><button data-go="${esc(t)}">${esc(unitLabel('L2', t))}</button></li>`).join('')}</ul>
      ${SHOW_L3 ? `<h3 class="sec">L3 areas · ${method} (${fmt(areas.size)})</h3>
      <ul class="lst">${[...areas].sort((x, y) => unitLabel('L3', x).localeCompare(unitLabel('L3', y), 'en')).map((a) => `<li><button data-go="${esc(a)}">${esc(unitLabel('L3', a))}</button></li>`).join('')}</ul>` : ''}
      ${SHOW_L3 && noArea ? `<p class="hint">${fmt(noArea)} ${unitNoun('L2', noArea)} of this course ${noArea === 1 ? 'has' : 'have'} no L3 area in the data (null).</p>` : ''}`;
    $$('#det-body [data-pair]').forEach((b) => b.addEventListener('click', () => { if (window.AtlasCore.openPair) window.AtlasCore.openPair(cid, b.dataset.pair); }));
  } else {
    const lvl = genOf(n.level);
    const isCluster = typeof n.rep_label === 'string';
    $('#det-kind').textContent = levelShort(n.level);
    $('#det-title').textContent = n.label;
    const courses = graph.edges(id).map((e) => ({ id: graph.opposite(id, e), n: graph.getEdgeAttribute(e, 'n_atoms') }))
      .sort((a, b) => b.n - a.n || courseLabel(stripPrefix(a.id)).localeCompare(courseLabel(stripPrefix(b.id)), 'en'));
    const parent = parentOf(lvl, id);
    const upGen = lvl === 'L1' ? 'L2' : 'L3';
    const ptext = parent ? `<button data-go="${esc(parent)}">${esc(unitLabel(upGen, parent))}</button>` : '— <span class="hint">(none in the data)</span>';
    const T = `${fmt(n.n_courses)} <span class="hint">(${fmt(n.n_tri)} Triennale · ${fmt(n.n_mag)} Magistrale)</span>`;
    let body = `${noteHTML}${n.definition ? `<p>${esc(n.definition)}</p>` : ''}`;
    if (lvl === 'L1') {
      const raw = stripPrefix(id);
      body += `${reviewBadge(n.review)}
        <div class="kv">${kvHTML([[`L2 topic · ${method}`, ptext], ['Courses', T]])}</div>
        <h3 class="sec">Taught in (${fmt(courses.length)})</h3>
        <ul class="lst">${courses.map((c) => `<li><button data-go="${esc(c.id)}">${esc(courseLabel(stripPrefix(c.id)))}</button>${window.AtlasScheda ? window.AtlasScheda.btn(stripPrefix(c.id)) : ''} ${evidTag(linkEvidence(c.id, raw))}</li>`).join('') || '<li class="hint">—</li>'}</ul>
        ${stateBlock(id)}`;
    } else {
      /* membri dalla mappa concetto -> unita' della metodologia attiva (ID canonici): ogni figlio L1 e' navigabile;
         l'elenco di etichette del documento resta solo come ripiego */
      const ids = atomsOfUnit(lvl, id);
      const members = ids.length
        ? ids.map((a) => ({ a, lab: unitLabel('L1', a) })).sort((x, y) => x.lab.localeCompare(y.lab, 'en'))
        : (n.members || []).map((lab) => ({ lab, a: atomIdOfLabel(lab) }));
      const unst = members.filter((m) => m.a && atomUnstable(m.a) === true).length;
      const kids = lvl === 'L3' ? childrenOf(lvl, id) : [];
      const instab = state.method === 'embedding' ? `${fmt(unst)} of ${fmt(members.length)}` : state.method === 'hybrid' ? 'not computed for Hybrid' : 'not computed for the LLM taxonomy';
      body += `${n.definition_source === 'derived' ? `<p class="hint">Description${isCluster ? ' and name' : ''} built automatically from the member concepts.</p>` : ''}
        <div class="kv">${kvHTML([[lvl === 'L2' ? 'L3 area' : 'Parent', lvl === 'L2' ? ptext : '—'], ['Atomic concepts', fmt(n.n_atoms)], ['Courses', T],
          ['Concepts with unstable placement', instab],
          ...(n.stati ? [['Assignment states', esc(Object.entries(n.stati).map(([k, v]) => `${statoText(k)} ${fmt(v)}`).join(' · '))]] : [])].filter((r) => !(lvl === 'L3' && r[0] === 'Parent') && (SHOW_L3 || r[0] !== 'L3 area')))}</div>
        ${isCluster && n.rep_label ? `<p class="hint">Representative concept (closest to the cluster centre): ${esc(n.rep_label)}</p>` : ''}
        ${lvl === 'L3' ? `<h3 class="sec">L2 topics (${fmt(kids.length)})</h3>
          <ul class="lst">${kids.map((c) => `<li><button data-go="${esc(c)}">${esc(unitLabel('L2', c))}</button></li>`).join('') || '<li class="hint">—</li>'}</ul>` : ''}
        <h3 class="sec">Atomic concepts (${fmt(members.length)})</h3>
        <ul class="lst">${members.slice(0, 120).map((m) => `<li>${m.a ? `<button data-go="k:${esc(m.a)}">${esc(m.lab)}</button>${unstableMark(m.a)}` : esc(m.lab)}</li>`).join('')}${
          members.length > 120 ? `<li class="hint">… and ${fmt(members.length - 120)} more</li>` : ''}</ul>
        ${(n.areas && n.areas.length) ? `<h3 class="sec">Composition by LLM area</h3>
          <ul class="lst">${n.areas.map((a) => `<li>${esc(a[0])} <span class="hint">${fmt(a[1])} concepts</span></li>`).join('')}</ul>` : ''}
        <h3 class="sec">Courses (${fmt(courses.length)})</h3>
        <ul class="lst">${courses.map((c) => `<li><button data-go="${esc(c.id)}">${esc(courseLabel(stripPrefix(c.id)))}</button>${window.AtlasScheda ? window.AtlasScheda.btn(stripPrefix(c.id)) : ''} <span class="hint">${fmt(c.n)} of its concepts</span></li>`).join('') || '<li class="hint">—</li>'}</ul>`;
    }
    $('#det-body').innerHTML = body;
  }
  $$('#det-body [data-go]').forEach((b) => b.addEventListener('click', () => focusNode(b.dataset.go)));
  if (window.AtlasCentrality) window.AtlasCentrality.attach(id);
}
/* ---------- livelli non riallineati: disattivati nell'interfaccia, dati V1 non caricati ---------- */
/* Un livello e' selezionabile solo se il manifest lo dichiara pronto: vale per i pulsanti e per qualsiasi menu
   (Resolution di Overlap, Similarity, ecc.). Si cerca fra i livelli della metodologia attiva e delle altre. */
const LEVEL_KEY = /^(L[123]|E\d+|HYB_L[23])$/;
function levelInfoAny(k) {
  return manifest.levels.find((l) => l.key === k)
    || Object.values(manifest.methods || {}).flat().find((l) => l.key === k);
}
function lockUnavailableLevels() {
  if (!manifest) return;
  const off = (k) => { const i = levelInfoAny(k); return k !== 'L1' && (!i || i.status !== 'ready'); };
  document.querySelectorAll('[data-level]').forEach((b) => { if (off(b.dataset.level) && !b.disabled) { b.disabled = true; b.title = 'Level not ready'; } });
  document.querySelectorAll('select option').forEach((o) => {
    if (!LEVEL_KEY.test(o.value)) return;
    const x = off(o.value);
    if (o.disabled !== x) { o.disabled = x; o.title = x ? 'Level not ready' : ''; }
  });
}
/* ---------- UI ---------- */
function updateLegend() {
  const el = $('#legend');
  if (!el) return;
  const g = genOf(state.level), dot = (c) => `<i class="dot" style="background:${c}"></i>`;
  const sw = (c, ring) => `<i class="sw${ring ? ' ring' : ''}" style="--c:${c}"></i>`;
  const mapOn = state.layout === 'knowledge_map' && state.projection !== 'mono';
  let h;
  if (mapOn) {
    const cur = (lv, t) => (g === lv ? `<b>${t}</b>` : t);
    h = `${SHOW_L3 ? `<span>${sw('#8E6BB5')}${cur('L3', 'Territory = L3 domain')}</span>` : ''}<span>${sw('#8E6BB5', true)}${cur('L2', 'Region = L2 family')}</span><span>${dot('#8E6BB5')}${cur('L1', 'Point = L1 concept')}</span>`;
    if (state.selCourses.size) {
      const keys = [...state.selCourses].slice(0, SEL_PAL.length);
      h += keys.map((k) => `<span>${dot(selColor(k))}${esc(courseLabel(k))}</span>`).join('');
      if (state.selCourses.size > 1) h += `<span>${dot(SHARED_COVER)}Shared by several</span>`;
      h += '<span class="faint">Faded = not covered</span>';
    }
  } else if (STAR_LAYOUTS.has(state.layout) && state.projection !== 'mono') {
    h = `<span>${dot(COL.tri)}Triennale</span><span>${dot(COL.mag)}Magistrale</span><span>${dot('var(--lvl)')}<b id="legend-know">${unitNoun(g, 2)}</b></span>`
      + '<span><i class="ln thin"></i>Only this course</span><span><i class="ln thick"></i>Shared by several courses</span>';
  } else {
    h = `<span>${dot(COL.tri)}Triennale</span><span>${dot(COL.mag)}Magistrale</span><span>${dot('var(--lvl)')}<b id="legend-know">${state.projection === 'mono' ? `Link = shared ${unitNoun(g, 2)}` : unitNoun(g, 2)}</b></span>`;
  }
  if (el.dataset.sig !== h) { el.innerHTML = h; el.dataset.sig = h; }
}
function refreshUI() {
  /* il fumetto descrive il layout con cui e' stato aperto: se il layout cambia per altra via (Home, proiezione) si chiude */
  { const lt = document.getElementById('lay-tip');
    if (lt && !lt.hidden) {
      if (lt.dataset.layout !== state.layout) lt.hidden = true;
      else { const slot = lt.querySelector('.lay-slot'); if (slot) slot.innerHTML = layTipNote(LAYOUT_GUIDE[state.layout]); }
    } }
  const info = infoOf(state.level);
  $('#level-tag').textContent = levelShort(info.key);
  $('#level-tag').style.setProperty('--lvl', lvlCol(info.key));
  const g = genOf(info.key);
  updateLegend();
  document.documentElement.style.setProperty('--lvl', lvlCol(info.key));
  renderCards();
  syncZoom();
  const v = visibleStats();
  const mapOn = state.layout === 'knowledge_map' && state.projection !== 'mono';
  $('#status').textContent = state.projection === 'mono'
    ? `${fmt(v.courses)} courses · ${fmt(v.links)} course pairs sharing ${unitNoun(g, 2)} visible`
    : mapOn
      ? (state.selCourses.size && state.cov
        ? `${fmt(state.selCourses.size)} selected course${state.selCourses.size > 1 ? 's' : ''} cover ${fmt(state.cov.size)} of ${fmt(v.know)} ${unitNoun(g, v.know)} on the map`
        : `Knowledge Map · ${fmt(v.know)} ${unitNoun(g, v.know)} · select courses to see what they cover`)
      : `${fmt(v.courses)} courses · ${fmt(v.know)} ${unitNoun(g, v.know)} · ${fmt(v.links)} links visible`;
  const mono = state.projection === 'mono';
  $('#mono-ctl').hidden = !mono;
  $$('.bip-only').forEach((el) => { el.hidden = mono; });
  /* solo i layout pertinenti alla proiezione corrente: bipartito e "argomento al centro" non esistono fra soli corsi */
  $$('#layout option').forEach((o) => { const off = mono && NOT_IN_MONO.includes(o.value); o.disabled = off; o.hidden = off; });
  const lay = $('#layout'); if (lay) lay.title = LAYOUT_HELP[state.layout] || '';
  // 'weighted' ha senso solo nella proiezione course-course (concetti condivisi): nella rete
  // bipartita (insegnamento-concetto) il grafo e' binario non pesato e il valore sarebbe 0 per tutti.
  $$('#metric option[value=weighted]').forEach((o) => { o.disabled = state.projection !== 'mono'; });
  if (state.metric === 'weighted' && state.projection !== 'mono') { state.metric = 'degree'; $('#metric').value = 'degree'; }
  $('#simmin-out').textContent = state.simMeasure === 'shared' ? String(state.simMin) : state.simMin.toFixed(2);
  /* metrica non disponibile nel livello mostrato (nessun valore calcolato): opzione disattivata */
  const hasBet = graph && graph.order > 0 && [...byId.values()].some((n) => typeof n.betweenness === 'number');
  $$('#metric option[value=betweenness]').forEach((o) => { o.disabled = !hasBet; o.title = hasBet ? '' : 'Not computed at this level'; });
  if (state.metric === 'betweenness' && !hasBet) { state.metric = 'degree'; $('#metric').value = 'degree'; resize(); }
}

function fillSearch() {
  const items = [];
  graph.forEachNode((id, a) => items.push([a.label, id, a.kind === 'course' ? 'course' : (/^k:/.test(id) ? 'concept' : 'unit')]));
  items.sort((x, y) => x[0].localeCompare(y[0], 'it'));
  // nei livelli aggregati si cerca anche per concetto membro: la ricerca porta al cluster che lo contiene
  const members = [];
  if (byId) for (const n of byId.values()) {
    if (!Array.isArray(n.members)) continue;
    for (const m of n.members) members.push([m, n.id, 'concept']);
  }
  members.sort((x, y) => x[0].localeCompare(y[0], 'it'));
  searchIndex = new Map();
  /* etichette uguali per nodi diversi (es. il corso e il concetto "Cosmology"): il secondo riceve il tipo fra parentesi */
  for (const [l, id, kind] of items.concat(members)) {
    if (!searchIndex.has(l)) { searchIndex.set(l, id); continue; }
    if (searchIndex.get(l) === id) continue;
    const alt = `${l} (${kind})`;
    if (!searchIndex.has(alt)) searchIndex.set(alt, id);
  }
  /* tutte le etichette (corsi, unita' e i 2.580 concetti), senza troncare l'elenco dei suggerimenti */
  $('#search-list').innerHTML = [...searchIndex.keys()].map((l) => `<option value="${esc(l)}"></option>`).join('');
}

// Titolo automatico della community (data/community_titles.js) per il livello e la proiezione correnti.
/* Due formati: annidato {livello:{proiezione:{id:{title}}}} oppure quello scritto da build_analytics_v2.py,
   piatto {rango:{titolo, n_insegnamenti}} per la sola proiezione L1, con chiave = rango della comunita' per dimensione
   (ordinamento stabile per numero di insegnamenti decrescente, a parita' l'identificativo minore). */
function commTitleFor(level, proj, com) {
  const T = window.ATLAS_COMMUNITY_TITLES;
  if (!T || com === undefined || com === null || com < 0) return '';
  const nested = T[level] && T[level][proj] && T[level][proj][String(com)];
  if (nested) return nested.title || nested.titolo || '';
  const flat = Object.values(T).length && Object.values(T).every((v) => v && typeof v.titolo === 'string');
  if (!flat || level !== 'L1' || proj !== 'mono') return '';
  const M = A().levels.L1 && A().levels.L1.mono;
  if (!M || !M.com) return '';
  const size = new Map();
  for (const k of Object.values(M.com)) size.set(k, (size.get(k) || 0) + 1);
  const rank = [...size.keys()].sort((x, y) => size.get(y) - size.get(x) || x - y).indexOf(com);
  const t = T[String(rank)];
  return t && t.n_insegnamenti === size.get(com) ? t.titolo : '';
}
function commTitleOf(com) { return commTitleFor(state.level, state.projection === 'mono' ? 'mono' : 'bip', com); }
/* Statistiche della partizione effettivamente mostrata (attributo com dei nodi del livello, archi binari):
   numero di comunita', modularita' Q (Newman, non pesata), coefficiente di partecipazione di ogni nodo. */
function partitionStats(nodes, edges) {
  const com = new Map(nodes.map((n) => [n.id, n.com]));
  const deg = new Map(), kin = new Map();
  let m = 0;
  const intra = new Map(), dsum = new Map();
  for (const e of edges) {
    const a = com.get(e.s), b = com.get(e.t);
    if (a === undefined || b === undefined) continue;
    m++;
    deg.set(e.s, (deg.get(e.s) || 0) + 1); deg.set(e.t, (deg.get(e.t) || 0) + 1);
    if (a === b) intra.set(a, (intra.get(a) || 0) + 1);
    for (const [x, c] of [[e.s, b], [e.t, a]]) { const k = x + '|' + c; kin.set(k, (kin.get(k) || 0) + 1); }
  }
  for (const n of nodes) if (n.com >= 0) dsum.set(n.com, (dsum.get(n.com) || 0) + (deg.get(n.id) || 0));
  let Q = 0;
  for (const [c, d] of dsum) Q += (intra.get(c) || 0) / m - (d / (2 * m)) ** 2;
  const pc = {};
  const byNode = new Map();
  for (const [k, v] of kin) { const i = k.lastIndexOf('|'); const x = k.slice(0, i); if (!byNode.has(x)) byNode.set(x, []); byNode.get(x).push(v); }
  for (const n of nodes) {
    const d = deg.get(n.id) || 0;
    pc[n.id] = d ? 1 - (byNode.get(n.id) || []).reduce((s, v) => s + (v / d) ** 2, 0) : null;
  }
  return { communities: new Set(nodes.map((n) => n.com).filter((c) => c >= 0)).size, modularity: m ? Q : null, pc };
}
// Etichetta HTML della community nei dettagli: titolo, oppure il numero se il titolo manca.
function commLabel(com) {
  const t = commTitleOf(com);
  return t ? esc(t) : `Community ${com + 1}`;
}

function fillCommunities() {
  const counts = new Map();
  graph.forEachNode((id, a) => { if (a.com >= 0) counts.set(a.com, (counts.get(a.com) || 0) + 1); });
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  $('#f-comm').innerHTML = '<option value="all">All communities</option>' +
    sorted.map(([c, n]) => {
      const t = commTitleOf(c);
      return `<option value="${c}">${t ? `${c + 1}. ${esc(t)}` : `Community ${c + 1}`} (${n})</option>`;
    }).join('');
  $('#f-comm').value = state.community;
}

function coursesOfYear(key) {
  const [ciclo] = key.split(':');
  return Object.keys(A().courses).filter((id) => A().courses[id].ciclo === ciclo && yearKeyOf(id, ciclo) === key);
}
function fillYearUI() {
  const box = $('#year-filter'), sb = $('#sel-years'); if (!box) return;
  const lab = (k) => `${k.split(':')[1]}${{ 1: 'st', 2: 'nd', 3: 'rd' }[k.split(':')[1]]} year`;
  box.innerHTML = ['Triennale', 'Magistrale'].map((c) => `<div class="yr-row"><span class="yr-h">${c}</span>${YEAR_KEYS.filter((k) => k.startsWith(c)).map((k) =>
    `<label class="check yr"><input type="checkbox" value="${k}" ${state.years.has(k) ? 'checked' : ''}><span>${lab(k)} <span class="hint">(${coursesOfYear(k).length})</span></span></label>`).join('')}</div>`).join('');
  $$('#year-filter input').forEach((inp) => inp.addEventListener('change', () => {
    const s2 = new Set(state.years); if (inp.checked) s2.add(inp.value); else s2.delete(inp.value);
    state.years = s2; computeVisibility(); emit('years', [...s2]);
  }));
  if (sb) {
    sb.innerHTML = YEAR_KEYS.map((k) => { const ids = coursesOfYear(k), all = ids.length && ids.every((id) => state.selCourses.has(id));
      return `<button class="ghost-btn small${all ? ' on' : ''}" data-yk="${k}" title="Add or remove all ${k.split(':')[0]} courses of year ${k.split(':')[1]}">${YEAR_SHORT[k.split(':')[0]]} ${k.split(':')[1]} <span class="hint">(${ids.length})</span></button>`; }).join('');
    $$('#sel-years button').forEach((b) => b.addEventListener('click', () => {
      const ids = coursesOfYear(b.dataset.yk), all = ids.every((id) => state.selCourses.has(id));
      setSelection(all ? [...state.selCourses].filter((id) => !ids.includes(id)) : [...state.selCourses, ...ids]);
    }));
  }
}

function fillSelection() {
  const q = norm($('#sel-search').value);
  const ids = Object.keys(A().courses).sort((a, b) => (A().courses[a].ciclo !== 'Triennale') - (A().courses[b].ciclo !== 'Triennale')
    || A().courses[a].label.localeCompare(A().courses[b].label, 'it'));
  $('#sel-list').innerHTML = ids.filter((id) => !q || norm(A().courses[id].label).includes(q)).map((id) => {
    const c = A().courses[id];
    return `<label class="check sel"><input type="checkbox" value="${id}" ${state.selCourses.has(id) ? 'checked' : ''}>
      <i class="sw" style="background:${c.ciclo === 'Triennale' ? COL.tri : COL.mag}"></i>${esc(c.label)}${yearOf(id) != null ? ` <span class="hint">· ${YEAR_SHORT[c.ciclo] || ''} ${yearOf(id)}</span>` : ''}</label>`;
  }).join('');
  $$('#sel-list input').forEach((inp) => inp.addEventListener('change', () => {
    const s = new Set(state.selCourses);
    if (inp.checked) s.add(inp.value); else s.delete(inp.value);
    state.selCourses = s;
    computeVisibility();
    fillSelection();
    emit('selection', [...s]);
  }));
  $('#sel-count').textContent = state.selCourses.size ? `${state.selCourses.size} selected` : 'none selected';
  $('#selall').checked = state.selAll;
  fillYearUI();
}

function syncControls() {
  $('#f-tri').checked = state.showTri; $('#f-mag').checked = state.showMag; $('#f-know').checked = state.showKnow;
  $('#f-shared').checked = state.shared; $('#f-sharedtm').checked = state.sharedTM;
  $('#f-min').value = state.minCourses; $('#min-out').textContent = state.minCourses;
  $('#f-comm').value = state.community;
  $$('#f-hops button').forEach((b) => b.classList.toggle('on', +b.dataset.hops === state.hops));
  $('#f-size').value = state.size; $('#size-out').textContent = state.size.toFixed(1) + '×';
  $('#f-op').value = state.edgeOp; $('#op-out').textContent = Math.round(state.edgeOp * 100) + '%';
  $('#f-labels').value = state.labels;
  $('#layout').value = state.layout; $('#metric').value = state.metric;
  $('#projection').value = state.projection;
  $('#simmeasure').value = state.simMeasure;
  $('#simmin').value = state.simMin;
  $('#colorcom').checked = state.colorCom; $('#hulls').checked = state.hulls;
  $('#selall').checked = state.selAll;
  for (const [sel, cls] of EVID_BOXES) { const b = $(sel); if (b) b.checked = state.evid.has(cls); }
  const sf = $('#stato-filter'); if (sf) sf.value = state.statoFilter;
  if (sf && !SHOW_STATI && sf.closest('label')) sf.closest('label').style.display = 'none';
  syncSimSlider();
}
const EVID_BOXES = [['#f-ev-forte', 'forte'], ['#f-ev-doc', 'documentata'], ['#f-ev-prob', 'probabile'], ['#f-ev-ass', 'assente'], ['#f-ev-nc', 'non_classificata']];
/* Soglia della proiezione corso-corso: unita' condivise = intero da 1 al massimo effettivo del livello;
   Jaccard e coseno = valore in [0, 1] con passo 0,01. */
function simMaxShared() {
  const lv = A() && A().levels[state.level];
  let mx = 1;
  if (lv && lv.mono) for (const e of lv.mono.edges) if (e[2] > mx) mx = e[2];
  return mx;
}
function syncSimSlider() {
  const r = $('#simmin');
  if (!r) return;
  if (state.simMeasure === 'shared') {
    const mx = simMaxShared();
    r.min = 1; r.max = mx; r.step = 1;
    state.simMin = Math.min(mx, Math.max(1, Math.round(state.simMin)));
  } else {
    r.min = 0; r.max = 1; r.step = 0.01;
    state.simMin = Math.min(1, Math.max(0, state.simMin));
  }
  r.value = state.simMin;
  $('#simmin-out').textContent = state.simMeasure === 'shared' ? String(state.simMin) : state.simMin.toFixed(2);
}

function resetFilters(full = true) {
  const keepProj = state.projection;
  Object.assign(state, JSON.parse(JSON.stringify(DEFAULTS)), { layout: state.layout, metric: state.metric, labels: 'auto', selected: null, hovered: null, projection: keepProj });
  /* anche evidenza e stato tornano ai valori iniziali (tutte le classi attive, tutti gli stati) */
  state.evid = new Set(ALL_EVID);
  state.years = new Set(YEAR_KEYS);
  state.statoFilter = 'tutte';
  emit('stato', 'tutte');
  if (full) state.selCourses = new Set();
  state.nb = { key: null, set: null };
  if (state.layout === 'shared') { state.shared = true; state.metric = 'n_courses'; }
  syncControls(); applyLabels(); select(null);
  fillSelection();
  if (state.projection === 'mono') monoBuild(snapshotPositions()); else tweenTo(state.layout);
  resize(); computeVisibility();
}

async function setProjection(p) {
  state.projection = p;
  if (p === 'mono') {
    if (NOT_IN_MONO.includes(state.layout)) { leaveLayoutPreset(); state.layBeforeMono = state.layout; state.layout = 'force'; }
    state.morph = null;
    monoBuild(snapshotPositions());
    afterGraphChange();
  } else {
    if (state.layBeforeMono && state.layout === 'force') { const b = state.layBeforeMono; state.layBeforeMono = null; if (b === 'shared') { state.layPrev = { shared: state.shared, metric: state.metric }; state.shared = true; state.metric = 'n_courses'; } state.layout = b; }
    await setLevel(state.level);
  }
  syncControls();
  refreshUI();
}

async function goHome() {
  setMode('network');
  state.morph = null;
  leaveLayoutPreset();
  state.layBeforeMono = null;
  state.layout = DEFAULTS.layout;
  state.metric = 'degree';
  await switchLevel(K(SHOW_L3 ? 'L3' : 'L2'));
  if (state.projection !== 'bip') await setProjection('bip');
  resetFilters(true);
  resetView();
  refreshUI();
}

function bindUI() {
  const bind = (sel, ev, fn) => $(sel).addEventListener(ev, fn);
  bind('#home', 'click', goHome);
  bind('#f-tri', 'change', (e) => { state.showTri = e.target.checked; computeVisibility(); });
  bind('#f-mag', 'change', (e) => { state.showMag = e.target.checked; computeVisibility(); });
  bind('#f-know', 'change', (e) => { state.showKnow = e.target.checked; computeVisibility(); });
  bind('#f-shared', 'change', (e) => { state.shared = e.target.checked; computeVisibility(); });
  bind('#f-sharedtm', 'change', (e) => { state.sharedTM = e.target.checked; computeVisibility(); });
  for (const [id, cls] of EVID_BOXES) {
    bind(id, 'change', (e) => { if (e.target.checked) state.evid.add(cls); else state.evid.delete(cls); computeVisibility(); renderStats(); });
  }
  bind('#f-min', 'input', (e) => { state.minCourses = +e.target.value; $('#min-out').textContent = state.minCourses; computeVisibility(); });
  bind('#f-comm', 'change', (e) => { state.community = e.target.value; computeVisibility(); });
  $$('#f-hops button').forEach((b) => b.addEventListener('click', () => { state.hops = +b.dataset.hops; syncControls(); computeVisibility(); }));
  bind('#f-size', 'input', (e) => { state.size = +e.target.value; $('#size-out').textContent = state.size.toFixed(1) + '×'; resize(); });
  bind('#f-op', 'input', (e) => { state.edgeOp = +e.target.value; $('#op-out').textContent = Math.round(state.edgeOp * 100) + '%'; sigma.refresh(); });
  bind('#f-labels', 'change', (e) => { state.labels = e.target.value; applyLabels(); });
  bind('#layout', 'change', (e) => { setLayout(e.target.value); showLayoutTip(state.layout); });
  bind('#metric', 'change', (e) => { state.metric = e.target.value; if (CENTRAL_METRICS.has(state.metric)) ensureCentralityMetrics(); resize(); refreshUI(); });
  bind('#projection', 'change', (e) => setProjection(e.target.value));
  bind('#simmeasure', 'change', (e) => {
    state.simMeasure = e.target.value;
    state.simMin = state.simMeasure === 'shared' ? 1 : 0;
    syncSimSlider();
    if (state.projection === 'mono') monoBuild(snapshotPositions());
    syncControls(); refreshUI();
  });
  bind('#simmin', 'input', (e) => {
    state.simMin = +e.target.value;
    $('#simmin-out').textContent = state.simMeasure === 'shared' ? String(state.simMin) : state.simMin.toFixed(2);
    if (state.projection === 'mono') monoBuild(snapshotPositions());
    refreshUI();
  });
  bind('#colorcom', 'change', (e) => { state.colorCom = e.target.checked; refreshColors(); });
  bind('#hulls', 'change', (e) => { state.hulls = e.target.checked; sigma.refresh(); });
  bind('#selall', 'change', (e) => { state.selAll = e.target.checked; computeVisibility(); });
  bind('#sel-search', 'input', () => fillSelection());
  bind('#sel-clear', 'click', () => setSelection([]));
  bind('#reset', 'click', () => resetFilters(true));
  bindLevelButtons();
  bind('#stato-filter', 'change', (e) => { state.statoFilter = e.target.value; computeVisibility(); emit('stato', state.statoFilter); });
  bind('#search', 'keydown', (e) => { if (e.key === 'Enter') goSearch(); });
  bind('#search', 'change', goSearch);
  bind('#export', 'click', exportPNG);
  bind('#det-close', 'click', () => select(null));
  $('#theme').addEventListener('click', () => {
    state.theme = state.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = state.theme;
    sigma.setSetting('labelColor', { color: state.theme === 'dark' ? '#e6e9ef' : '#1f2430' });
    resize();
  });
  $('#fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.();
  });
  const pop = $('#settings-pop');
  $('#settings').addEventListener('click', (e) => {
    e.stopPropagation(); pop.hidden = !pop.hidden;
    $('#settings').setAttribute('aria-expanded', String(!pop.hidden));
  });
  document.addEventListener('click', (e) => { if (!pop.contains(e.target)) pop.hidden = true; });
  const mpop = $('#method-pop');
  if (mpop) {
    $('#method').addEventListener('click', (e) => {
      e.stopPropagation();
      if (mpop.hidden) mpop.innerHTML = methodHTML();
      mpop.hidden = !mpop.hidden;
      $('#method').setAttribute('aria-expanded', String(!mpop.hidden));
    });
    document.addEventListener('click', (e) => { if (!mpop.contains(e.target)) mpop.hidden = true; });
  }
  $('#opt-anim').addEventListener('change', (e) => { state.animate = e.target.checked; });
  $('#opt-hover').addEventListener('change', (e) => { state.hoverFocus = e.target.checked; state.hovered = null; sigma.refresh(); });
  $$('.collapse, .reopen').forEach((b) => b.addEventListener('click', () => {  /* .reopen: la linguetta che riapre un pannello chiuso (il suo pulsante interno non si vede piu') */
    const body = document.querySelector('.body');
    const side = b.dataset.target === 'filters' ? 'left-off' : 'right-off';
    body.classList.toggle(side);
    if (isMobile() && !body.classList.contains(side)) body.classList.add(side === 'left-off' ? 'right-off' : 'left-off');   /* su telefono un cassetto alla volta */
    setTimeout(() => sigma.refresh(), 260);
  }));
  if (isMobile()) {
    const body = document.querySelector('.body');
    body.classList.add('left-off', 'right-off');
    /* anche il menu in alto (gerarchia, lingua, icone, ricerca) e la barra dei comandi (rete, layout, dimensione) partono chiusi */
    const app = $('#app');
    app.classList.add('hdr-off', 'ctl-off');
    [['#m-menu', 'hdr-off'], ['#m-ctl', 'ctl-off']].forEach(([sel, cl]) => {
      const b = $(sel); if (!b) return;
      const sync = () => b.setAttribute('aria-expanded', String(!app.classList.contains(cl)));
      sync();
      b.addEventListener('click', () => { app.classList.toggle(cl); sync(); setTimeout(() => window.dispatchEvent(new Event('resize')), 30); });
    });
    setTimeout(() => window.dispatchEvent(new Event('resize')), 0);
    /* un tocco sul grafico (o sulla barra dei comandi) chiude il cassetto aperto */
    $('#stage').addEventListener('click', () => { if (!body.classList.contains('left-off') || !body.classList.contains('right-off')) body.classList.add('left-off', 'right-off'); });
  }
  $$('.nav .tab').forEach((t) => { if (viewOff(t.dataset.mode)) t.hidden = true; });
  $$('.nav .tab').forEach((t) => t.addEventListener('click', () => { if (!t.disabled) setMode(t.dataset.mode); }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && layTipOpen()) { hideLayoutTip(); return; }
    if (e.target.matches('input, select, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.key === '/') { e.preventDefault(); $('#search').focus(); }
    if (e.key === 'Escape') { if (state.mode !== 'network') setMode('network'); else select(null); }
  });
  window.addEventListener('resize', () => { sigma.refresh(); placeLayoutTip(); });
}

function refreshColors() {
  graph.forEachNode((id, a) => { if (a.kind !== 'course') graph.setNodeAttribute(id, 'color', colorOf({ id, kind: a.kind, com: a.com, level: a.level })); });
  sigma.refresh();
}

function resize() {
  for (const n of graph.nodes()) {
    const nd = byId.get(n);
    if (nd) graph.setNodeAttribute(n, 'size', sizeOf(nd));
  }
  sigma.refresh();
}

function goSearch() {
  const q = $('#search').value.trim();
  if (!q) return;
  const id = searchIndex.get(q) || [...searchIndex.entries()].find(([l]) => norm(l) === norm(q))?.[1];
  if (!id) return;
  focusNode(id);
}

/* Filtri attivi rispetto ai valori iniziali, per la didascalia del PNG */
function activeFilters() {
  const f = [];
  if (state.selCourses.size) f.push(`${state.selCourses.size} selected course${state.selCourses.size > 1 ? 's' : ''}${state.selAll ? ' (shared by all)' : ''}`);
  if (state.years.size < YEAR_KEYS.length) f.push('years: ' + (YEAR_KEYS.filter((k) => state.years.has(k)).map((k) => `${YEAR_SHORT[k.split(':')[0]]} ${k.split(':')[1]}`).join(', ') || 'none'));
  if (!state.showTri) f.push('no Triennale'); if (!state.showMag) f.push('no Magistrale'); if (!state.showKnow) f.push('no knowledge nodes');
  if (state.shared) f.push('shared only'); if (state.sharedTM) f.push('shared T–M only');
  if (state.minCourses > 1) f.push(`min ${state.minCourses} courses`);
  if (state.community !== 'all') f.push(`community ${+state.community + 1}`);
  if (state.hops) f.push(`${state.hops}-hop neighbourhood`);
  const off = ALL_EVID.filter((c) => !state.evid.has(c));
  if (off.length) f.push('evidence hidden: ' + off.map((c) => EVID_LABEL[c]).join(', '));
  if (state.statoFilter !== 'tutte') f.push('state: ' + (STATO_LABEL[state.statoFilter] || state.statoFilter));
  if (state.projection === 'mono') f.push(`${state.simMeasure} ≥ ${state.simMeasure === 'shared' ? state.simMin : state.simMin.toFixed(2)}`);
  return f;
}
/* PNG della rete come appare: tutti i canvas di Sigma (archi, nodi, etichette) e l'overlay delle comunita',
   con la stessa inquadratura; sotto, una didascalia con livello, layout, legenda e filtri attivi.
   I canvas WebGL non conservano il disegno (preserveDrawingBuffer: false): la copia avviene subito dopo un render. */
function exportPNG(opts = {}) {
  const host = $('#sigma');
  const compose = () => {
    const layers = [...host.querySelectorAll('canvas')].filter((c) => c.width && c.height);
    const base = layers[0];
    const W = host.clientWidth || base.width, H = host.clientHeight || base.height;
    const k = base.width / W || 1;
    const foot = Math.round(44 * k);
    const out = document.createElement('canvas');
    out.width = Math.round(W * k); out.height = Math.round(H * k) + foot;
    const ctx = out.getContext('2d');
    ctx.fillStyle = bg(); ctx.fillRect(0, 0, out.width, out.height);
    for (const c of layers) ctx.drawImage(c, 0, 0, out.width, Math.round(H * k));
    const ink = state.theme === 'dark' ? '#e6e9ef' : '#1f2430';
    ctx.font = `${Math.round(12 * k)}px system-ui, sans-serif`; ctx.textBaseline = 'middle';
    let x = 10 * k; const y1 = Math.round(H * k) + 14 * k, y2 = Math.round(H * k) + 32 * k;
    const lay = $('#layout').selectedOptions[0];
    const head = `${levelShort(state.level)} · ${state.projection === 'mono' ? 'course projection' : 'bipartite'} · ${lay ? lay.textContent : state.layout}`;
    ctx.fillStyle = ink; ctx.fillText(head, x, y1); x += ctx.measureText(head).width + 16 * k;
    for (const [col, lab] of [[COL.tri, 'Triennale'], [COL.mag, 'Magistrale'], ...(state.projection === 'mono' ? [] : [[lvlCol(state.level), unitNoun(genOf(state.level), 2)]])]) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x + 5 * k, y1, 5 * k, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = ink; ctx.fillText(lab, x + 14 * k, y1); x += ctx.measureText(lab).width + 30 * k;
    }
    const fl = activeFilters(), v = visibleStats();
    ctx.fillStyle = ink;
    ctx.fillText(`${fmt(v.courses)} courses · ${state.projection === 'mono' ? '' : fmt(v.know) + ' ' + unitNoun(genOf(state.level), v.know) + ' · '}${fmt(v.links)} links visible`
      + ` · filters: ${fl.length ? fl.join('; ') : 'none'}`, 10 * k, y2);
    if (opts.capture) { opts.capture(out.toDataURL('image/png'), out); return; }
    out.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `physics-knowledge-atlas-${state.level}-${state.projection}-${state.layout}.png`;
      a.click();
    });
  };
  if (typeof sigma.once === 'function') { sigma.once('afterRender', compose); sigma.refresh(); }
  else { sigma.refresh(); compose(); }
}

/* ---------- modalità di visualizzazione ---------- */
/* ---------- metodologia attiva: chiavi dei livelli, filtro di stato, pulsanti delle viste ---------- */
const methodOfKey = (k) => (/^E\d+$/.test(k) ? 'embedding' : (/^HYB_/.test(k) ? 'hybrid' : 'llm'));
const methodLevelsActive = () => !!((window.ATLAS_EMB && window.ATLAS_EMB.active) || (window.ATLAS_HYB && window.ATLAS_HYB.active));
/* Imposta i livelli della metodologia attiva. LVL_KEYS e' lo stesso array letto da tutte le viste. */
function setLevelKeys(keys) {
  state.keepSel = state.selected;
  state.keepFrom = { method: state.method, gen: genOf(state.level) };
  const list = keys.filter(levelShown);
  const other = list.find((k) => k !== 'L1');
  const method = other ? methodOfKey(other) : 'llm';
  LVL_KEYS.length = 0;
  LVL_KEYS.push(...list);
  state.method = method;
  const sf = document.getElementById('stato-filter');
  if (sf) {
    const active = method !== 'llm';
    sf.disabled = !active;
    sf.title = active ? 'Filter nodes by assignment state' : 'Available only with Embedding or Hybrid';
    /* ogni stato e' selezionabile solo se almeno un concetto lo ha nella metodologia attiva (es. nessuna revisione umana ancora) */
    for (const o of sf.querySelectorAll('option')) {
      if (o.value === 'tutte') continue;
      const has = !active || statoAvailable(METHOD_ID[method], o.value);
      o.disabled = active && !has;
      o.title = has ? '' : (o.value === 'incerta' && method === 'hybrid' ? 'Uncertainty not computed for Hybrid' : 'No concept in this state for this method');
    }
    const cur = sf.querySelector(`option[value="${state.statoFilter}"]`);
    if (!active || (cur && cur.disabled)) state.statoFilter = 'tutte';
    sf.value = state.statoFilter;
  }
  rebuildLevelButtons();
  emit('levelkeys', list);
  emit('method', method);
}
const _statoSeen = {};
function statoAvailable(mid, f) {
  if (!_statoSeen[mid]) {
    const seen = new Set();
    for (const row of Object.values(window.ATLAS_STATI || {})) {
      const x = row[mid]; if (!x) continue;
      seen.add(x.stato); if (x.incerta === true) seen.add('incerta');
    }
    _statoSeen[mid] = seen;
  }
  return _statoSeen[mid].has(f);
}
/* Un nodo passa il filtro di stato se contiene almeno un concetto in quello stato;
   'incerta' richiede almeno un concetto marcato (instabilita' k-NN). */
function statoOk(a, id) {
  const f = state.statoFilter;
  if (f === 'tutte') return true;
  /* a L1 si legge la riga del concetto: 'incerta' = flag individuale di disaccordo k-NN (Embedding),
     non lo stato prevalente registrato; gli altri stati sono lo stato del concetto nella metodologia attiva */
  if (genOf(state.level) === 'L1' && id) {
    const r = window.ATLAS_STATI && window.ATLAS_STATI[stripPrefix(id)];
    const x = r && r[METHOD_ID[state.method]];
    if (!x) return false;
    return f === 'incerta' ? x.incerta === true : x.stato === f;
  }
  if (f === 'incerta') return typeof a.incerte === 'number' && a.incerte > 0;
  return !!(a.stati && a.stati[f] > 0);
}
function rebuildLevelButtons() {
  for (const id of ['sim-level', 'com-level', 'flow-level']) {
    const box = document.getElementById(id);
    if (!box) continue;
    box.innerHTML = LVL_KEYS.map((k) => `<button data-level="${k}" class="${k === state.level ? 'on' : ''}">${k}</button>`).join('');
  }
}
function bindLevelButtons() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#sim-level [data-level], #com-level [data-level], #flow-level [data-level]');
    if (b && LVL_KEYS.includes(b.dataset.level)) switchLevel(b.dataset.level);
  });
}
/* smartphone (stessa soglia di assets/mobile.css): i pannelli laterali sono cassetti sopra il grafico, chiusi all'avvio */
const mobileMQ = window.matchMedia ? window.matchMedia('(max-width: 760px)') : { matches: false };
const isMobile = () => mobileMQ.matches;
const viewOff = (m) => (window.ATLAS_VIEWS_OFF || []).includes(m); /* viste spente: assets/viste-spente.js */
function setMode(mode) {
  if (mode !== 'network' && (!views[mode] || viewOff(mode))) return;
  const prev = state.mode;
  if (prev === mode) return;
  state.mode = mode;
  if (mode !== 'network') hideLayoutTip();
  $$('.nav .tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
  $('.body').classList.toggle('no-filters', mode !== 'network');
  const net = mode === 'network';
  ['#sigma', '#legend', '#toolbar'].forEach((sel) => { const el = $(sel); if (el) el.hidden = !net; });
  /* il pannello dei dettagli torna visibile solo se c'e' un nodo selezionato */
  $('#details').hidden = !net || !(state.selected && graph.hasNode(state.selected));
  $$('.view').forEach((el) => { el.hidden = el.dataset.mode !== mode; });
  if (views[prev] && views[prev].close) views[prev].close();
  if (!net && views[mode] && views[mode].open) views[mode].open();
  if (net) sigma.refresh();
  emit('mode', mode);
}

/* ---------- avvio ---------- */
function registerView(mode, api) { views[mode] = api; }

async function init() {
  if (window.ATLAS_TEST_HOOKS) window.ATLAS_TEST = { showDetails, select, focusNode, state, graph: () => graph };
  rebuildLevelButtons();
  if (!SHOW_L3) { const ev = document.querySelector('#f-ev-nc + span'); if (ev) ev.textContent = 'Not recorded (L2 links)'; }
  lockUnavailableLevels();
  new MutationObserver(() => lockUnavailableLevels()).observe(document.body, { childList: true, subtree: true });
  manifest = window.ATLAS_MANIFEST;
  makeRenderer();
  bindUI();
  syncControls();
  await setLevel(state.level);
  applyLabels();
  fillSelection();
  syncControls();
  emit('ready');
}

window.AtlasCore = {
  state, LVL_KEYS, LVL_COL, lvlCol, COL, COM_PAL, DEFAULTS,
  fmt, pct, esc, bg, on, emit, loadScript,
  analytics: () => A(), manifest: () => manifest,
  infoOf, ensureLevel, courseLabel, unitLabel, levelOfUnit, parentOf, childrenOf,
  genOf, levelShort, unitNoun, METHOD_NAME, unitOfAtom, atomUnstable, atomPassesStato, statoText: (s) => statoText(s), pairBreakdown, startLevel, UNSTABLE_TIP,
  commTitleFor, partitionStats, atomsOfUnit, visibleStats: () => visibleStats(), exportPNG: (opts) => exportPNG(opts),
  setLevel: switchLevel, setLevelKeys, methodLevelsActive, setMode, setProjection, focusNode, setSelection, resetFilters,
  registerView, graph: () => graph, sigma: () => sigma, setLayout, mapGeom: () => state.mapGeom,
  downloadText(name, text, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
    a.download = name; a.click();
  },
  /* SVG autonomo: le variabili CSS della pagina (var(--text), var(--line), ...) sono sostituite dai valori correnti,
     con dimensioni, sfondo e carattere espliciti, cosi' il file si legge uguale fuori da Atlas */
  standaloneSVG(svg) {
    const cs = getComputedStyle(document.documentElement);
    const resolve = (v) => String(v).replace(/var\((--[\w-]+)(?:\s*,\s*([^)]+))?\)/g, (m, n, fb) => cs.getPropertyValue(n).trim() || (fb || '').trim() || '#1f2430');
    const clone = svg.cloneNode(true);
    const W = svg.getAttribute('width') || svg.clientWidth || 800, H = svg.getAttribute('height') || svg.clientHeight || 600;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    if (!clone.getAttribute('width')) clone.setAttribute('width', W);
    if (!clone.getAttribute('height')) clone.setAttribute('height', H);
    if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${W} ${H}`);
    clone.setAttribute('font-family', 'Source Sans Pro, system-ui, Helvetica, Arial, sans-serif');
    for (const el of [clone, ...clone.querySelectorAll('*')]) {
      for (const at of [...el.attributes]) if (at.value.includes('var(')) el.setAttribute(at.name, resolve(at.value));
      if (el.tagName === 'text' && !el.getAttribute('fill')) el.setAttribute('fill', resolve('var(--text)'));
    }
    const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('x', 0); bgRect.setAttribute('y', 0); bgRect.setAttribute('width', '100%'); bgRect.setAttribute('height', '100%');
    bgRect.setAttribute('fill', bg());
    clone.insertBefore(bgRect, clone.firstChild);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
  },
  downloadSVG(svg, name) {
    this.downloadText(name, this.standaloneSVG(svg), 'image/svg+xml');
  },
  csv(rows) {
    return rows.map((r) => r.map((v) => { const s = String(v == null ? '' : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
  },
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();


/* tooltip delle schede di livello: un solo riquadro fisso sopra tutto, fuori dai contenitori con overflow */
function scTipEl() {
  let t = document.getElementById('sc-tip');
  if (!t) { t = document.createElement('div'); t.id = 'sc-tip'; t.hidden = true; document.body.appendChild(t); }
  return t;
}
function scTipShow(el) {
  const t = scTipEl();
  t.textContent = el.dataset.tip || '';
  t.hidden = false;
  const r = el.getBoundingClientRect();
  const w = Math.min(300, window.innerWidth - 24);
  t.style.width = w + 'px';
  t.style.left = Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12)) + 'px';
  let top = r.bottom + 8;
  if (top + t.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - t.offsetHeight - 8);
  t.style.top = top + 'px';
}
function scTipHide() { const t = document.getElementById('sc-tip'); if (t) t.hidden = true; }
if (typeof document !== 'undefined') {
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest('.sc-info');
    if (el) scTipShow(el);
  });
  document.addEventListener('mouseout', (e) => {
    const el = e.target.closest && e.target.closest('.sc-info');
    if (el) scTipHide();
  });
  /* tocco: la «i» apre o chiude il riquadro senza cambiare livello */
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('.sc-info');
    if (el) {
      e.preventDefault(); e.stopPropagation();
      const t = scTipEl();
      if (t.hidden) scTipShow(el); else scTipHide();
    } else if (e.target.closest && !e.target.closest('#sc-tip')) {
      scTipHide();
    }
  }, true);
}
