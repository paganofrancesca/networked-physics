/* Networked Physics — Overlap.
 * Dove lo stesso contenuto viene insegnato piu volte, fra Triennale e Magistrale o dentro lo stesso ciclo.
 * Grafo binario non pesato: ogni relazione insegnamento-concetto (archi L1, completi) conta 1; le ore non sono usate.
 * Revisione 2026-12-05: a L2/L3 due insegnamenti condividono un'unita' in due modi diversi, e la vista li separa:
 *  - stesso concetto: entrambi trattano lo stesso concetto atomico L1 dell'unita';
 *  - stessa famiglia: trattano concetti L1 diversi che la metodologia raggruppa nella stessa unita'.
 * Prima "Concetti in comune" sommava min(na, nb) per unita' e contava come comuni concetti diversi della stessa
 * famiglia (es. Statistical Mechanics × Statistical Physics: 7 a L2 LLM, 17 a L3, contro 3 concetti L1 realmente comuni).
 * L'unita' di ogni concetto viene da ATLAS_STATI (una sola unita' per concetto e metodologia); un padre assente resta null.
 */
(() => {
'use strict';
const C = window.AtlasCore;
if (!C) return;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('it-IT', { maximumFractionDigits: 1 }) : String(n));
const esc = C.esc;

const st = { level: null, mode: 'tm', by: 'pairs', min: 0, minT: 2, sort: 'units', built: false, data: null, open: new Set(), focus: null };

function levelOptions() {
  return C.LVL_KEYS.map((k) => ({ key: k, label: C.levelShort(k) }));
}
function fillLevels(value) {
  const sel = $('#ov-level');
  sel.innerHTML = levelOptions().map((o) => `<option value="${o.key}">${esc(o.label)}</option>`).join('');
  sel.value = value && C.LVL_KEYS.includes(value) ? value : C.LVL_KEYS[0];
  return sel.value;
}
let ovKeys = '';
C.on('levelkeys', () => {
  const keys = C.LVL_KEYS.join('|');
  if (!st.built || keys === ovKeys) return;
  ovKeys = keys;
  /* stesso livello generico nella nuova metodologia, non un ritorno a L1 */
  const gen = st.level ? C.genOf(st.level) : 'L2';
  load(fillLevels(C.LVL_KEYS.find((k) => C.genOf(k) === gen)));
});

/* il filtro "Assignment" cambia i concetti contati: ricalcolo al volo, con le righe aperte chiuse */
C.on('stato', () => {
  if (!st.built || !st.level) return;
  try { st.data = compute(st.level); st.open.clear(); st.focus = null; draw(); } catch (err) { $('#ov-body').innerHTML = `<p class="hint">Data not available: ${esc(err.message)}</p>`; }
});

const atomLabel = (a) => C.unitLabel('L1', a);

/* Per ogni insegnamento: unita' del livello -> concetti L1 dell'insegnamento in quell'unita'. */
function compute(key) {
  const an = C.analytics(), gen = C.genOf(key);
  const course = {}, unitLabels = {};
  /* filtro "Assignment": vale per i concetti L1; fuori dallo stato scelto un concetto non conta ne' come condiviso
     ne' come appartenente alla sua unita' (con "All states" nessun filtro) */
  const filt = C.state.statoFilter !== 'tutte', atomOk = filt ? (a) => C.atomPassesStato(a) : null;
  for (const id of an.course_order) {
    const cc = an.courses[id];
    const groups = new Map();
    for (const a of cc.atoms) {
      if (atomOk && !atomOk(a)) continue;
      const u = C.unitOfAtom(a, gen);
      if (!u) continue;
      if (!groups.has(u)) groups.set(u, []);
      groups.get(u).push(a);
      if (!unitLabels[u]) unitLabels[u] = gen === 'L1' ? atomLabel(a) : C.unitLabel(gen, u);
    }
    course[id] = { label: cc.label, ciclo: cc.ciclo, groups };
  }
  const ids = an.course_order.slice();
  const pairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    let a = ids[i], b = ids[j];
    if (course[a].ciclo !== course[b].ciclo && course[a].ciclo !== 'Triennale') [a, b] = [b, a];
    const p = C.pairBreakdown(a, b, gen, undefined, atomOk);
    if (p.units.length) pairs.push(Object.assign(p, { ca: course[a].ciclo, cb: course[b].ciclo, cross: course[a].ciclo !== course[b].ciclo }));
  }
  const topics = [];
  for (const u of Object.keys(unitLabels)) {
    const cs = ids.filter((c) => course[c].groups.has(u));
    if (cs.length < 2) continue;
    const cnt = new Map();
    for (const c of cs) for (const a of course[c].groups.get(u)) cnt.set(a, (cnt.get(a) || 0) + 1);
    const tri = cs.filter((c) => course[c].ciclo === 'Triennale').length;
    topics.push({ u, label: unitLabels[u], courses: cs, tri, mag: cs.length - tri, cross: tri > 0 && tri < cs.length,
      sameConcepts: [...cnt.values()].filter((v) => v >= 2).length, nConcepts: cnt.size });
  }
  const nT = ids.filter((c) => course[c].ciclo === 'Triennale').length;
  const nAtoms = filt ? Object.keys(window.ATLAS_STATI || {}).filter((a) => atomOk(a)).length : null;
  return { key, gen, course, unitLabels, pairs, topics, filter: filt ? C.state.statoFilter : null, nAtoms, possibleTM: nT * (ids.length - nT), possibleAll: (ids.length * (ids.length - 1)) / 2 };
}

const SORTS = {
  units: (x, y) => y.units.length - x.units.length || y.sameAtoms.length - x.sameAtoms.length,
  same: (x, y) => y.sameAtoms.length - x.sameAtoms.length || y.units.length - x.units.length,
  family: (x, y) => y.familyOnly - x.familyOnly || y.units.length - x.units.length,
};
function visiblePairs() {
  return st.data.pairs.filter((p) => (st.mode === 'tm' ? p.cross : true) && p.units.length >= st.min).sort(SORTS[st.sort]);
}
function visibleTopics() {
  return st.data.topics.filter((t) => (st.mode === 'tm' ? t.cross : true) && t.courses.length >= st.minT)
    .sort((x, y) => y.courses.length - x.courses.length || y.sameConcepts - x.sameConcepts);
}

/* Soglia, etichetta e riepilogo descrivono sempre la quantita' filtrata:
   per coppie di corsi, le unita' condivise dalla coppia; per argomento, i corsi che trattano l'unita'. */
function syncSlider() {
  const d = st.data, g = d.gen, topics = st.by === 'topics';
  const el = $('#ov-min');
  const max = topics ? Math.max(2, ...d.topics.map((t) => t.courses.length)) : Math.max(1, ...d.pairs.map((p) => p.units.length));
  el.min = topics ? 2 : 0; el.max = max;
  const v = Math.min(max, Math.max(+el.min, topics ? st.minT : st.min));
  if (topics) st.minT = v; else st.min = v;
  el.value = v;
  $('#ov-min-out').textContent = String(v);
  $('#ov-min-lab').textContent = topics ? `Min courses per ${C.unitNoun(g, 1)}` : `Min shared ${C.unitNoun(g, 2)}`;
}
/* riga che dichiara il filtro "Assignment" quando e' attivo: i numeri sotto contano solo quei concetti */
function filterNote() {
  const d = st.data;
  if (!d || !d.filter) return '';
  return ` <span class="hint">Assignment filter: only the ${fmt(d.nAtoms)} L1 concepts with state “${esc(C.statoText(d.filter))}” are counted; every other concept is left out.</span>`;
}
function note() {
  const d = st.data, g = d.gen, tm = st.mode === 'tm';
  if (st.by === 'topics') {
    const n = visibleTopics().length;
    $('#ov-note').innerHTML = `<b>${fmt(n)}</b> ${esc(C.unitNoun(g, n))} taught by at least ${fmt(st.minT)} courses`
      + (tm ? ', including at least one Triennale and one Magistrale course.' : '.') + filterNote();
    return;
  }
  const tot = tm ? d.possibleTM : d.possibleAll;
  const ps = visiblePairs();
  const withSame = ps.filter((p) => p.sameAtoms.length).length;
  const lvlHint = g === 'L1' ? 'At L1 only identical concepts count: each course has mostly concepts of its own.'
    : g === 'L3' ? 'At L3 almost every pair overlaps: use L2 to discriminate.'
    : '';
  $('#ov-note').innerHTML = `<b>${fmt(ps.length)}</b> of ${fmt(tot)} course pairs share at least one ${esc(C.unitNoun(g, 1))}`
    + (g === 'L1' ? '.' : `; <b>${fmt(withSame)}</b> of them share at least one identical L1 concept.`) + ` ${esc(lvlHint)}` + filterNote();
}

/* Elenco di concetti, con il segnale di instabilita' della collocazione dove calcolato. */
function conceptList(atoms) {
  return atoms.map((a) => `<button class="lnk" data-go="k:${esc(a)}">${esc(atomLabel(a))}</button>${
    C.atomUnstable(a) === true ? ` <span class="unst" title="${esc(C.UNSTABLE_TIP)}">unstable</span>` : ''}`).join(', ');
}
function instabilityLine(p) {
  if (p.gen === 'L1') return '';
  const m = C.state.method;
  if (m !== 'embedding') return `<p class="hint">Placement instability: not computed for ${esc(C.METHOD_NAME[m])}.</p>`;
  const all = new Set(p.units.flatMap((u) => u.same.concat(u.onlyA, u.onlyB)));
  const n = [...all].filter((a) => C.atomUnstable(a) === true).length;
  return `<p class="hint">${fmt(n)} of the ${fmt(all.size)} concepts below have unstable placement (k-NN disagreement): their family could change.</p>`;
}
function pairDetail(p) {
  const d = st.data, A = d.course[p.a].label, B = d.course[p.b].label;
  if (p.gen === 'L1') return `<p>Shared L1 concepts: ${conceptList(p.sameAtoms)}</p>`;
  const head = `<p class="hint">Shared L1 concepts overall: ${p.sameAtoms.length ? conceptList(p.sameAtoms) : 'none'}.</p>` + instabilityLine(p);
  return head + p.units.map((u) => `<div class="fam"><b><button class="lnk" data-go="${esc(u.u)}">${esc(d.unitLabels[u.u] || C.unitLabel(p.gen, u.u))}</button></b>
      ${u.same.length ? `<span class="tag-same">same concept${u.same.length > 1 ? 's' : ''}</span>` : '<span class="tag-fam">same family, different concepts</span>'}
      ${u.same.length ? `<div><span class="row-l">Both:</span> ${conceptList(u.same)}</div>` : ''}
      ${u.onlyA.length ? `<div><span class="row-l">Only ${esc(A)}:</span> ${conceptList(u.onlyA)}</div>` : ''}
      ${u.onlyB.length ? `<div><span class="row-l">Only ${esc(B)}:</span> ${conceptList(u.onlyB)}</div>` : ''}</div>`).join('');
}

function rowsPairs() {
  const d = st.data, g = d.gen;
  const ps = visiblePairs();
  if (!ps.length) return `<p class="hint">No course pair shares a ${esc(C.unitNoun(g, 1))} here.</p>`;
  const th = (k, t) => `<th class="num"><button data-sort="${k}" class="${st.sort === k ? 'on' : ''}">${t}</button></th>`;
  const cols = g === 'L1' ? th('same', 'Shared L1 concepts')
    : th('units', `Shared ${esc(C.unitNoun(g, 2))}`) + th('same', 'Shared L1 concepts') + th('family', `${esc(C.unitNoun(g, 2))} via different concepts only`);
  const ncol = g === 'L1' ? 3 : 5;
  return `<table class="ov"><thead><tr><th>${st.mode === 'tm' ? 'Triennale' : 'Course'}</th><th>${st.mode === 'tm' ? 'Magistrale' : 'Course'}</th>${cols}</tr></thead><tbody>
    ${ps.map((p) => {
      const k = p.a + '|' + p.b, open = st.open.has(k);
      const nums = g === 'L1' ? `<td class="num"><b>${fmt(p.sameAtoms.length)}</b></td>`
        : `<td class="num"><b>${fmt(p.units.length)}</b></td><td class="num">${fmt(p.sameAtoms.length)}</td><td class="num">${fmt(p.familyOnly)}</td>`;
      return `<tr class="ovr${st.focus === k ? ' focus' : ''}" data-k="${esc(k)}">
        <td><i class="dot" style="background:var(--${p.ca === 'Triennale' ? 'tri' : 'mag'})"></i>${esc(d.course[p.a].label)}${window.AtlasScheda ? window.AtlasScheda.btn(p.a) : ''}</td>
        <td><i class="dot" style="background:var(--${p.cb === 'Triennale' ? 'tri' : 'mag'})"></i>${esc(d.course[p.b].label)}${window.AtlasScheda ? window.AtlasScheda.btn(p.b) : ''}</td>${nums}</tr>
        ${open ? `<tr class="ovd"><td colspan="${ncol}">${window.AtlasScheda ? window.AtlasScheda.pairBtn(p.a, p.b) : ''}${pairDetail(p)}</td></tr>` : ''}`;
    }).join('')}</tbody></table>`;
}

function rowsTopics() {
  const d = st.data, g = d.gen;
  const ts = visibleTopics();
  if (!ts.length) return `<p class="hint">No ${esc(C.unitNoun(g, 1))} is taught by more than one course here.</p>`;
  return `<table class="ov"><thead><tr>
      <th>${esc(C.unitNoun(g, 1))}</th><th class="num">Courses</th><th class="num">T</th><th class="num">M</th>
      ${g === 'L1' ? '' : '<th class="num">Concepts taught by ≥ 2 of these courses</th>'}</tr></thead><tbody>
    ${ts.map((t) => {
      const open = st.open.has(t.u);
      return `<tr class="ovr" data-k="${esc(t.u)}"><td>${esc(t.label)}${g === 'L1' ? '' : ` <span class="hint">${fmt(t.nConcepts)} concepts taught</span>`}</td>
        <td class="num"><b>${fmt(t.courses.length)}</b></td><td class="num">${fmt(t.tri)}</td><td class="num">${fmt(t.mag)}</td>
        ${g === 'L1' ? '' : `<td class="num">${fmt(t.sameConcepts)}</td>`}</tr>
        ${open ? `<tr class="ovd"><td colspan="${g === 'L1' ? 4 : 5}"><ul class="lst">${t.courses.map((c) => `<li><i class="dot" style="background:var(--${
          d.course[c].ciclo === 'Triennale' ? 'tri' : 'mag'})"></i>${esc(d.course[c].label)}${window.AtlasScheda ? window.AtlasScheda.btn(c) : ''}${g === 'L1' ? '' : `: ${conceptList(d.course[c].groups.get(t.u))}`}</li>`).join('')}</ul></td></tr>` : ''}`;
    }).join('')}</tbody></table>`;
}

function draw() {
  if (!st.data) return;
  syncSlider();
  $('#ov-body').innerHTML = st.by === 'pairs' ? rowsPairs() : rowsTopics();
  note();
  $$('#ov-body .ovr').forEach((tr) => tr.addEventListener('click', (e) => {
    if (e.target.closest('[data-go]')) return;
    const k = tr.dataset.k;
    if (st.open.has(k)) st.open.delete(k); else st.open.add(k);
    draw();
  }));
  $$('#ov-body [data-sort]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); st.sort = b.dataset.sort; draw(); }));
  $$('#ov-body [data-go]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); C.focusNode(b.dataset.go); }));
}

async function load(key) {
  $('#ov-body').innerHTML = '<p class="hint">Computing…</p>';
  try {
    await C.ensureLevel('L1');
    st.level = key; st.data = compute(key); st.open.clear();
    if (st.data.gen === 'L1' && st.sort !== 'same') st.sort = 'same';
    if (st.data.gen !== 'L1' && st.sort === 'same') st.sort = 'units';
    draw();
  } catch (err) {
    $('#ov-body').innerHTML = `<p class="hint">Data not available: ${esc(err.message)}</p>`;
  }
}

function csv() {
  const d = st.data;
  const lab = (as) => as.map(atomLabel).join(' | ');
  const rows = st.by === 'pairs'
    ? [['level', 'course_a', 'programme_a', 'course_b', 'programme_b', 'shared_units', 'same_l1_concepts', 'units_via_different_concepts_only', 'same_l1_list', 'units_list', 'assignment_filter']]
        .concat(visiblePairs().map((p) => [d.key, d.course[p.a].label, p.ca, d.course[p.b].label, p.cb, p.units.length, p.sameAtoms.length,
          p.familyOnly, lab(p.sameAtoms), p.units.map((u) => (d.unitLabels[u.u] || u.u) + (u.same.length ? ' [same]' : ' [family]')).join(' | '), d.filter || 'all']))
    : [['level', 'unit', 'courses', 'triennale', 'magistrale', 'concepts_taught_by_2plus', 'course_list', 'assignment_filter']]
        .concat(visibleTopics().map((t) => [d.key, t.label, t.courses.length, t.tri, t.mag, t.sameConcepts,
          t.courses.map((c) => d.course[c].label).join(' | '), d.filter || 'all']));
  const text = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
  C.downloadText(`overlap-${d.key}-${st.by}${d.filter ? '-' + d.filter : ''}.csv`, text, 'text/csv;charset=utf-8');
}

function setSeg(id, attr, val) { $$(`#${id} button`).forEach((x) => x.classList.toggle('on', x.dataset[attr] === val)); }

async function build() {
  const sel = $('#ov-level');
  const def = fillLevels(C.LVL_KEYS.find((k) => C.genOf(k) === 'L2'));
  ovKeys = C.LVL_KEYS.join('|');
  sel.addEventListener('change', () => load(sel.value));
  $$('#ov-mode button').forEach((b) => b.addEventListener('click', () => { st.mode = b.dataset.mode; setSeg('ov-mode', 'mode', st.mode); draw(); }));
  $$('#ov-by button').forEach((b) => b.addEventListener('click', () => { st.by = b.dataset.by; setSeg('ov-by', 'by', st.by); st.open.clear(); draw(); }));
  $('#ov-min').addEventListener('input', (e) => { if (st.by === 'topics') st.minT = +e.target.value; else st.min = +e.target.value; draw(); });
  $('#ov-csv').addEventListener('click', csv);
  st.built = true;
  await load(def);
}

/* Apertura diretta del confronto fra due corsi (dal pannello del corso, pulsante "Why?"):
   livello L2 della metodologia attiva, tutte le coppie, riga aperta ed evidenziata. */
let building = null;
const ensureBuilt = () => building || (building = build());
C.openPair = async (a, b) => {
  C.setMode('overlap');
  await ensureBuilt();
  const key = C.LVL_KEYS.find((k) => C.genOf(k) === 'L2') || C.LVL_KEYS[0];
  if (st.level !== key) { $('#ov-level').value = key; await load(key); }
  st.by = 'pairs'; setSeg('ov-by', 'by', 'pairs');
  const p = st.data.pairs.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (!p) { draw(); return; }
  if (!p.cross && st.mode === 'tm') { st.mode = 'all'; setSeg('ov-mode', 'mode', 'all'); }
  st.min = 0;
  const k = p.a + '|' + p.b;
  st.open.add(k); st.focus = k;
  draw();
  const row = $$('#ov-body tr.ovr').find((r) => r.dataset.k === k);
  if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center' });
};

C.registerView('overlap', {
  async open() { if (!st.built) await ensureBuilt(); else draw(); },
  close() { st.focus = null; },
});
})();
