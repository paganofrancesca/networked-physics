/* Tutorial guidato dell'Atlas.
   1. Benvenuto: schermata a dissolvenza (a OGNI apertura del sito; ?tour=0 la spegne); alla primissima visita segue la nuvoletta di presentazione.
   2. Nuvoletta di presentazione: che cosa c'e' nel sito, in poche frasi.
   3. Cursore rosa: indica gli elementi, con riquadro e spiegazione; in alcuni passi compie un'azione vera (selezionare un corso,
      aprire la scheda PDF) e a fine tour ripristina lo stato che l'utente aveva.
   Alla prima visita di ciascuna scheda (Overlap, Semantic Hierarchy, ...) parte un mini-tour dedicato (questo si', solo la prima volta).
   - Nessuna libreria: JavaScript e CSS puri, funziona anche senza rete e nella copia pubblica.
   - Tutti i testi e i passi sono dichiarati in TOURS, qui sotto: per cambiare una frase o aggiungere un passo basta modificare quella tabella.
   - Memoria: localStorage 'atlas.tour.v1' ({main:1, overlap:1, ..., auto:false}); se il browser lo vieta, vale solo per la sessione.
   - Controlli: window.ATLAS_NO_TOUR = true (nessun avvio automatico, usato dai test), ?tour=1 (forza il benvenuto), ?tour=0 (nessun avvio),
     window.ATLAS_TOUR_FAST = true (senza attese, per i test). Con prefers-reduced-motion le animazioni e le attese si azzerano.
   - API: window.AtlasTour = { start(nome), welcome(opts), stop(), isRunning(), seen(nome), reset(), names(), steps(nome), targets(nome) }. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const core = () => window.AtlasCore;
  const KEY = 'atlas.tour.v1';

  /* ---------- memoria ---------- */
  let mem = {};
  function store() { try { const s = window.localStorage.getItem(KEY); if (s) mem = JSON.parse(s) || {}; } catch (e) { /* storage vietato: vale la copia in memoria */ } return mem; }
  function put(o) { mem = o; try { window.localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* idem */ } }
  const seen = (n) => !!store()[n];
  const mark = (n) => { const o = store(); o[n] = 1; put(o); };
  const autoOn = () => store().auto !== false;
  const setAuto = (v) => { const o = store(); o.auto = !!v; put(o); };

  /* ---------- tempi ---------- */
  const reduce = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
  const fast = () => window.ATLAS_TOUR_FAST === true || reduce();
  const sleep = (ms) => new Promise((r) => setTimeout(r, fast() ? 0 : ms));
  const layoutReal = () => document.body.getBoundingClientRect().width > 0; /* jsdom non ha layout */
  function shown(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.hidden) return false;
      const cs = window.getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    }
    if (layoutReal()) { const r = el.getBoundingClientRect(); if (r.width === 0 && r.height === 0) return false; }
    return true;
  }
  const resolve = (t) => (typeof t === 'function' ? t() : $(t));
  async function waitFor(t, ms) {
    const t0 = Date.now();
    for (;;) {
      let el = null; try { el = resolve(t); } catch (e) { el = null; }
      if (el && shown(el)) return el;
      if (Date.now() - t0 > ms) return null;
      await new Promise((r) => setTimeout(r, 60));
    }
  }
  const lab = (sel) => () => { const e = $(sel); return e && (e.closest('label') || e); };

  /* ---------- i passi ---------- */
  const INTRO = {
    id: 'intro', wide: true, next: 'Start the tour',
    title: 'Networked Physics',
    text: '<p>This is a tool to explore the <b>network between courses and topics</b> of the Physics programmes at UniPA, <b>Triennale</b> and <b>Magistrale</b>. Each course sheet (syllabus) has been broken down into <b>atomic concepts</b> (level <b>L1</b>), which are then grouped into broader <b>topics</b> (level <b>L2</b>) in three different ways.</p>' +
      '<p class="t-note"><b>Warning.</b> The concepts and their links to the courses come directly from the course sheets. The grouping into topics is an <i>interpretation</i>: it was proposed by a language model or computed from the wording of the concepts, and it has limits that the tour explains.</p>' +
      '<p>The network makes it easy to see similarities between courses: which concepts they share, where programmes overlap, how topics are organised. You can read the original course sheets (PDF) next to the analysis. Technical terms underlined with dots (such as <b>betweenness</b>) can be clicked to see what they mean.</p>' +
      '<p>Let me show you around: a pink cursor will point at the main parts.</p>',
  };

  const TOURS = {
    main: { label: 'Network Explorer', steps: [
      { id: 'search', target: '#search', place: 'bottom', title: 'Search',
        text: 'Type a course, a concept or a cluster and pick a result: the network jumps straight to it. Press <b>/</b> anywhere to focus this box.' },
      { id: 'hierarchy', target: lab('#hierarchy-source'), place: 'bottom', title: 'Three ways to organise topics',
        text: 'The same atomic concepts can be grouped into topics in different ways: an <b>LLM taxonomy</b>, an <b>Embedding</b>-based grouping, or a <b>Hybrid</b> (embeddings plus language-model judgements and reviews). Switch here and every screen follows.' },
      { id: 'limits', target: lab('#hierarchy-source'), place: 'bottom', wide: true, title: 'Limits of the L2 grouping',
        text: '<p><b>L1 is solid, L2 is an interpretation.</b> Atomic concepts and course–concept links come directly from the course sheets and are the same in every method. L2 topics are a grouping of those concepts, and no grouping is <i>the</i> correct one: each method makes its own choices and has its own limits.</p>' +
          '<ul class="t-meth">' +
          '<li><b>LLM taxonomy.</b> A language model proposes the topics and their names. Broad topics can gather concepts that share only a word, and some of them are still being corrected.</li>' +
          '<li><b>Embedding.</b> Concepts are grouped by how alike their wording is, which is not the same as the same subject; the number of clusters is a choice, not a measurement.</li>' +
          '<li><b>Hybrid.</b> Embeddings corrected with language-model judgements and reviews. It was reviewed by a language model, not unit by unit by a person.</li>' +
          '</ul>' +
          '<p class="t-note">So read overlaps at L2 as indications, not as facts, and compare methods: where they agree, the grouping is more trustworthy. How each one is built is in <b>How each hierarchy is built</b> (button in the header).</p>' },
      { id: 'level', target: '#scale-cards', place: 'left', before: (c) => c.expandSides('right-off'), title: 'Level of detail',
        text: 'The curriculum is described at more than one scale: <b>L1</b> are the atomic concepts, the finest grain, and <b>L2</b> groups them into broader topics. Click a card to change scale.' },
      { id: 'filters', target: '#filters', place: 'right', before: (c) => c.expandSides('left-off'), title: 'Filters',
        text: 'Show only Triennale or Magistrale, pick years, keep only concepts shared by several courses, choose which courses to look at, or highlight one community. <b>Reset filters</b> brings everything back.' },
      { id: 'toolbar', target: lab('#layout'), place: 'bottom', title: 'Network, layout and size',
        text: 'This bar changes how the network is drawn. <b>Network</b>: courses and knowledge nodes together (bipartite) or courses linked to courses. <b>Layout</b>: how nodes are arranged. <b>Size by</b>: what makes a node bigger, such as degree, betweenness, closeness or PageRank.' },
      { id: 'canvas', target: '#sigma', click: true, title: 'Click any node',
        act: async (c) => { await c.selectDemo(); },
        text: 'Blue nodes are <b>Triennale</b> courses, orange ones are <b>Magistrale</b> courses, and the teal ones are knowledge nodes. I have just clicked a course for you: the view centres on it and highlights its neighbours.' },
      { id: 'details', target: '#details', place: 'left', title: 'Details of the selection',
        text: 'Here you find the year, the programme and the concepts the course covers, with the related courses. Everything in this panel is clickable.' },
      { id: 'centrality', target: '.cn-wrap', place: 'left', title: 'How central is it?',
        text: '<b>Centrality</b> says how important a node is in the network: degree, shared concepts, betweenness (a bridge between areas), closeness and PageRank, each with its rank. Pick one in <b>Size by</b> to see it on the whole network.' },
      { id: 'sheet', target: '#scheda-btn', place: 'bottom', click: true, act: async (c) => { c.openSheet(); }, title: 'Course sheet (PDF)',
        text: 'This button opens the official course sheet of the selected course, from any screen. I have opened it now.' },
      { id: 'sheet-pane', target: '#scheda', place: 'left', title: 'Read and compare sheets',
        text: 'The sheet follows the course you select. Choose another course from the list, or press <b>Compare</b> to open a second sheet side by side.' },
      (window.ATLAS_VIEWS_OFF || []).length === 2 && window.ATLAS_VIEWS_OFF.includes('hierarchy') && window.ATLAS_VIEWS_OFF.includes('communities')
        ? { id: 'tabs', target: '.nav', place: 'bottom', title: 'Five views of the same data',
          text: '<b>Overlap</b>, <b>Similarity Matrix</b>, <b>Curriculum Flow</b> and <b>Course Comparison</b> look at the curriculum from different angles. The first time you open each one, a short guide appears.' }
        : { id: 'tabs', target: '.nav', place: 'bottom', title: 'Seven views of the same data',
        text: '<b>Overlap</b>, <b>Semantic Hierarchy</b>, <b>Similarity Matrix</b>, <b>Community Explorer</b>, <b>Curriculum Flow</b> and <b>Course Comparison</b> look at the curriculum from different angles. The first time you open each one, a short guide appears.' },
      { id: 'help', target: '#tour-btn', place: 'bottom', title: 'That is it',
        text: 'Use <b>?</b> to replay this tour or the guide of any screen. The <b>i</b> button next to it explains where the data come from and how links were built. Enjoy exploring!' },
    ] },
    overlap: { label: 'Overlap', steps: [
      { id: 'res', target: lab('#ov-level'), place: 'bottom', title: 'Resolution',
        text: 'Compare courses at the finest scale (atomic concepts) or at a broader level of the hierarchy.' },
      { id: 'mode', target: '#ov-mode', place: 'bottom', title: 'Which pairs',
        text: '<b>Triennale × Magistrale</b> keeps only pairs made of one undergraduate and one master’s course; <b>All pairs</b> includes every combination.' },
      { id: 'by', target: '#ov-by', place: 'bottom', title: 'Pairs or topics',
        text: '<b>By course pair</b> ranks pairs of courses by what they share. <b>By topic</b> turns it around: each topic and the courses that teach it.' },
      { id: 'body', target: '#ov-body', title: 'The table',
        text: 'Click a row for the detail of that overlap. The small PDF icons open the course sheets.' },
      { id: 'csv', target: '#ov-csv', place: 'bottom', title: 'Take it with you',
        text: 'Export the current table as CSV.' },
    ] },
    hierarchy: { label: 'Semantic Hierarchy', steps: [
      { id: 'views', target: '#hv-views', place: 'bottom', title: 'Four views of one hierarchy',
        text: '<b>Tree</b>, <b>Multilayer</b>, <b>Treemap</b> and <b>Sunburst</b> show the same grouping of concepts in different shapes.' },
      { id: 'canvas', target: '#hview-canvas', title: 'Explore the groups',
        text: 'In the treemap each block is a group and its area is the number of atomic concepts inside. Click a block to open it and look at its parts.' },
      { id: 'up', target: '#hv-up', place: 'bottom', title: 'Moving back',
        text: '<b>Up</b> goes to the parent group; the path next to it shows where you are and lets you jump back.' },
      { id: 'hint', target: '#hv-hint', place: 'bottom', title: 'What a click does',
        text: 'This line always explains what clicking does in the current view.' },
    ] },
    similarity: { label: 'Similarity Matrix', steps: [
      { id: 'level', target: '#sim-level', place: 'bottom', title: 'Scale',
        text: 'Compare courses through their atomic concepts (L1) or through broader topics (L2).' },
      { id: 'metric', target: lab('#sim-metric'), place: 'bottom', title: 'How similarity is measured',
        text: '<b>Jaccard</b> and <b>cosine</b> are normalised scores; <b>Shared units</b> simply counts what two courses have in common.' },
      { id: 'order', target: lab('#sim-order'), place: 'bottom', title: 'Order of the courses',
        text: 'A <b>dendrogram</b> orders courses by hierarchical clustering, so related courses sit next to each other and blocks appear along the diagonal. Other orders: programme or alphabetical.' },
      { id: 'canvas', target: '#sim-canvas', title: 'The matrix',
        text: 'Each cell is a pair of courses and its colour tells how similar they are. Click a cell to see the pair in detail.' },
    ] },
    communities: { label: 'Community Explorer', steps: [
      { id: 'level', target: '#com-level', place: 'bottom', title: 'Scale',
        text: 'Communities can be found at the level of atomic concepts (L1) or of broader topics (L2).' },
      { id: 'proj', target: '#com-proj', place: 'bottom', title: 'Two networks',
        text: '<b>Bipartite</b> uses courses and knowledge nodes together; <b>Course projection</b> links courses directly through what they share.' },
      { id: 'canvas', target: '#com-canvas', title: 'Communities',
        text: 'Each colour is a community: a group of nodes more densely connected to each other than to the rest.' },
      { id: 'side', target: '#com-side', place: 'left', title: 'Summary',
        text: 'The side panel summarises the communities found.' },
    ] },
    flow: { label: 'Curriculum Flow', steps: [
      { id: 'level', target: '#flow-level', place: 'bottom', title: 'Scale',
        text: 'Follow the flow through atomic concepts (L1) or broader topics (L2).' },
      { id: 'all', target: lab('#flow-all'), place: 'bottom', title: 'Shared or all',
        text: 'By default only units shared by Triennale and Magistrale courses are drawn. Tick this box to include every unit.' },
      { id: 'canvas', target: '#flow-canvas', title: 'The flow',
        text: 'Triennale courses on the left, Magistrale courses on the right, shared units in the middle. The width of a link is the number of distinct atomic concepts.' },
      { id: 'note', target: '#flow-note', place: 'top', title: 'A word of caution',
        text: 'Thematic overlap is not a prerequisite, nor a path students actually follow.' },
    ] },
    compare: { label: 'Course Comparison', steps: [
      { id: 'add', target: '#cmp-add', place: 'bottom', title: 'Pick courses',
        text: 'Add two or more courses to compare from this list.' },
      { id: 'chips', target: '#cmp-chips', place: 'bottom', title: 'Your selection',
        text: 'The chosen courses appear here; remove one with its ×, or open its course sheet (PDF).' },
      { id: 'body', target: '#cmp-body', title: 'What they share',
        text: 'See what the courses have in common and what is specific to each.' },
      { id: 'net', target: '#cmp-net', place: 'bottom', title: 'Back to the network',
        text: '<b>Show shared in network</b> jumps to Network Explorer with the shared concepts highlighted.' },
    ] },
  };

  const tourOfMode = (m) => (m === 'network' ? 'main' : m); /* Network Explorer ha il tour «main» */

  /* ---------- stato del tour in corso ---------- */
  let run = null;
  let booting = false;

  function demoCourse() {
    const A = core().analytics(), S = window.ATLAS_SCHEDE || {};
    const ids = Object.keys(A.courses);
    const withPdf = ids.filter((c) => S[c]);
    return withPdf.find((c) => /quantum mechanics/i.test(A.courses[c].label || '')) || withPdf[0] || ids[0];
  }
  function ctxFor(R) {
    return {
      expandSides(only) { /* se l'utente aveva chiuso un pannello laterale lo riapre per il tour e poi lo richiude (su telefono, solo quello che serve al passo) */
        const b = $('.body'); if (!b) return;
        ['left-off', 'right-off'].filter((cl) => !only || cl === only).forEach((cl) => { if (b.classList.contains(cl)) { b.classList.remove(cl); R.cleanups.push(() => b.classList.add(cl)); } });
      },
      async selectDemo() { R.demo = demoCourse(); if (R.demo) await core().focusNode('c:' + R.demo); },
      openSheet() { const S = window.AtlasScheda; if (S && R.demo && S.has(R.demo)) S.open(R.demo); },
    };
  }

  /* ---------- schermata di benvenuto ---------- */
  function splash() {
    return new Promise((resolve) => {
      const I = window.AtlasI18n;
      /* alla primissima visita (lingua mai scelta) la schermata aspetta che si scelga la lingua o si clicchi; poi, per chi ha gia' scelto,
         si chiude da sola. ATLAS_TOUR_FAST (solo le prove) non aspetta mai. */
      const waits = !!I && window.ATLAS_TOUR_FAST !== true && !I.chosen();
      const s = document.createElement('div'); s.id = 'tour-splash'; s.setAttribute('role', 'presentation');
      s.innerHTML = '<div class="ts-in"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.4"/><circle cx="5" cy="18" r="2.4"/><circle cx="19" cy="18" r="2.4"/><path d="M12 7.4v3.2M12 10.6l-5.4 5.2M12 10.6l5.4 5.2"/></svg>' +
        '<div class="ts-w">Welcome to</div><h2>Networked Physics</h2><p>UniPA · Curriculum Knowledge Network</p>' +
        (I ? '<div class="ts-lang" data-i18n="off" role="group" aria-label="Lingua / Language"><span class="ts-lh">Scegli la lingua · Choose your language</span>' +
          '<span class="ts-lb"><button type="button" data-lang="it">Italiano</button><button type="button" data-lang="en">English</button></span></div>' : '') + '</div>';
      document.body.appendChild(s);
      let done = false;
      const finish = () => { if (done) return; done = true; s.classList.remove('on'); setTimeout(() => { s.remove(); resolve(); }, fast() ? 0 : 750); };
      const sync = () => s.querySelectorAll('.ts-lang button').forEach((b) => { const on = I && b.dataset.lang === I.lang; b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', String(!!on)); });
      s.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.ts-lang button');
        if (!b) return finish();
        e.stopPropagation(); if (I) I.set(b.dataset.lang); sync();
        setTimeout(finish, fast() ? 0 : 450); /* il tempo di vedere la scelta */
      });
      s.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(); });
      sync();
      setTimeout(() => { s.classList.add('on'); const on = s.querySelector('.ts-lang button.on'); if (on && waits) on.focus({ preventScroll: true }); }, 30);
      if (!waits) setTimeout(finish, fast() ? 10 : 30 + 700 + 2100);
    });
  }
  async function waitCore() {
    for (let i = 0; i < 100; i++) {
      try { const g = core() && core().graph && core().graph(); if (g && g.order > 0) return true; } catch (e) { /* non ancora pronto */ }
      await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  }
  async function welcome(opts) {
    if (booting || run) return false;
    booting = true;
    try {
      if (!opts || opts.splash !== false) await splash();
      await waitCore();
    } finally { booting = false; }
    return start('main', { welcome: true });
  }

  /* ---------- sovrapposizione ---------- */
  function mount() {
    document.querySelectorAll('#tour').forEach((n) => n.remove());
    const root = document.createElement('div'); root.id = 'tour';
    root.innerHTML = '<div class="t-dim"></div><div class="t-block"></div><div class="t-ring"></div>' +
      '<svg class="t-cursor" viewBox="0 0 30 30" style="overflow:visible" aria-hidden="true"><path d="M0 0L0 21L5.5 16L9.5 24.5L13.5 22.6L9.6 14.4L17 14Z"/></svg>' +
      '<div class="t-rip"></div><div class="t-card" role="dialog" aria-modal="false" aria-label="Tutorial"></div>';
    document.body.appendChild(root);
    return { root, ring: $('.t-ring', root), cursor: $('.t-cursor', root), rip: $('.t-rip', root), card: $('.t-card', root) };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  function viewport() { return { w: document.documentElement.clientWidth || window.innerWidth || 1024, h: document.documentElement.clientHeight || window.innerHeight || 768 }; }

  function placeCard(card, r, pref) {
    const { w: vw, h: vh } = viewport(); const cw = card.offsetWidth || 340, ch = card.offsetHeight || 170, m = 16, pad = 8;
    const at = (x, y) => { card.style.left = clamp(x, pad, Math.max(pad, vw - cw - pad)) + 'px'; card.style.top = clamp(y, pad, Math.max(pad, vh - ch - pad)) + 'px'; };
    const opt = {
      bottom: () => ({ x: r.left + r.width / 2 - cw / 2, y: r.bottom + m, ok: r.bottom + m + ch <= vh - pad }),
      top: () => ({ x: r.left + r.width / 2 - cw / 2, y: r.top - m - ch, ok: r.top - m - ch >= pad }),
      right: () => ({ x: r.right + m, y: r.top + r.height / 2 - ch / 2, ok: r.right + m + cw <= vw - pad }),
      left: () => ({ x: r.left - m - cw, y: r.top + r.height / 2 - ch / 2, ok: r.left - m - cw >= pad }),
    };
    const order = [pref, 'bottom', 'top', 'right', 'left'].filter((k, i, a) => k && a.indexOf(k) === i);
    for (const k of order) { const o = opt[k](); if (o.ok) { at(o.x, o.y); return; } }
    at(r.left + r.width / 2 - cw / 2, r.bottom - ch - 24); /* bersaglio molto grande: la nuvoletta sta dentro */
  }
  function pointFor(r, st) {
    if (st.point) return st.point(r);
    const big = r.width > 420 || r.height > 220;
    return big ? { x: r.left + Math.min(80, r.width * 0.25), y: r.top + Math.min(60, r.height * 0.3) } : { x: r.left + r.width * 0.5, y: r.top + r.height * 0.58 };
  }
  function setRing(R, r, instant) {
    const g = R.ui.ring, pad = 6;
    if (instant) g.style.transition = 'none';
    g.style.left = (r.left - pad) + 'px'; g.style.top = (r.top - pad) + 'px'; g.style.width = (r.width + 2 * pad) + 'px'; g.style.height = (r.height + 2 * pad) + 'px';
    if (instant) { void g.offsetWidth; g.style.transition = ''; }
  }
  function setCursor(R, p, instant) {
    const c = R.ui.cursor;
    if (instant) c.style.transition = 'none';
    c.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px)`;
    if (instant) { void c.getBoundingClientRect(); c.style.transition = ''; }
  }
  function ripple(R, p) {
    const e = R.ui.rip; e.style.left = p.x + 'px'; e.style.top = p.y + 'px';
    e.classList.remove('go'); void e.offsetWidth; e.classList.add('go');
  }
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };

  function fillCard(R, st, i) {
    const card = R.ui.card, n = R.steps.length, last = i === n - 1;
    card.className = 't-card' + (st.wide ? ' wide' : '');
    card.innerHTML = `<h3>${st.title}</h3>${st.text.startsWith('<p>') ? st.text : `<p>${st.text}</p>`}` +
      `<div class="t-foot"><span class="t-count">${i + 1} / ${n}</span>` +
      `<button type="button" class="t-btn" data-a="back"${i === 0 ? ' disabled' : ''}>Back</button>` +
      `<button type="button" class="t-btn pri" data-a="next">${st.next || (last ? 'Finish' : 'Next')}</button></div>` +
      '<div class="t-sub"><button type="button" class="t-link" data-a="skip">Skip this tour</button>' +
      '<button type="button" class="t-link" data-a="never">Don’t show tutorials automatically</button></div>';
  }
  function focusNext(R) { const b = $('[data-a="next"]', R.ui.card); if (b && b.focus) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignora */ } } }

  /* risolve quando la dissolvenza di uscita della nuvoletta e' finita (transitionend), con un limite di tempo di sicurezza */
  function faded(card) {
    return new Promise((res) => {
      let done = false;
      const fin = () => { if (done) return; done = true; card.removeEventListener('transitionend', h); res(); };
      const h = (e) => { if (e.target === card && e.propertyName === 'opacity') fin(); };
      card.addEventListener('transitionend', h);
      setTimeout(fin, 500);
    });
  }

  async function go(i, dir) {
    const R = run; if (!R) return;
    if (i >= R.steps.length) return end(true);
    if (i < 0) { dir = 1; i = 0; }
    const my = ++R.tok; R.i = i;
    const st = R.steps[i], ui = R.ui;
    const wasOn = ui.card.classList.contains('on');
    ui.card.classList.remove('on');
    const fadeOut = wasOn && !fast() ? faded(ui.card) : null; /* la nuvoletta finisce di sparire prima che il testo cambi: niente lampi */
    if (st.before) { try { await st.before(ctxFor(R)); } catch (e) { if (window.console) console.warn('tour', e); } }
    if (run !== R || my !== R.tok) return;
    let el = null;
    if (st.target) {
      el = await waitFor(st.target, fast() ? 200 : 1500);
      if (run !== R || my !== R.tok) return;
      if (!el) return go(i + (dir || 1), dir || 1); /* bersaglio assente (per esempio nessun corso selezionato): salta il passo */
    }
    if (fadeOut) { await fadeOut; if (run !== R || my !== R.tok) return; }
    R.cur = { st, el };
    fillCard(R, st, i);
    if (!el) { /* nuvoletta centrale, senza cursore */
      ui.root.classList.remove('spot'); ui.root.classList.add('on'); ui.card.classList.add('center');
      ui.card.style.left = ''; ui.card.style.top = '';
      await sleep(250); if (run !== R || my !== R.tok) return;
      ui.card.classList.add('on'); focusNext(R); return;
    }
    ui.card.classList.remove('center');
    if (typeof el.scrollIntoView === 'function') { try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignora */ } }
    const r = rectOf(el), p = pointFor(r, st);
    const first = !ui.root.classList.contains('spot');
    ui.root.classList.add('on', 'spot');
    if (first) { const v = viewport(); setCursor(R, { x: v.w * 0.5, y: v.h * 0.55 }, true); setRing(R, r, true); await sleep(60); }
    else { setRing(R, r, false); }
    setCursor(R, p, false);
    await sleep(900); if (run !== R || my !== R.tok) return;
    if (st.click) { ripple(R, p); await sleep(350); if (run !== R || my !== R.tok) return; }
    if (st.act) { try { await st.act(ctxFor(R)); } catch (e) { if (window.console) console.warn('tour', e); } await sleep(700); if (run !== R || my !== R.tok) return; }
    let el2 = el; try { el2 = resolve(st.target) || el; } catch (e) { el2 = el; } /* l'azione puo' aver spostato il pannello */
    R.cur.el = el2;
    const r2 = rectOf(el2);
    setRing(R, r2, false); placeCard(ui.card, r2, st.place);
    ui.card.classList.add('on'); focusNext(R);
  }

  function reposition() {
    const R = run; if (!R || !R.cur || !R.cur.el) return;
    const r = rectOf(R.cur.el); setRing(R, r, true); setCursor(R, pointFor(r, R.cur.st), true); placeCard(R.ui.card, r, R.cur.st.place);
  }

  function onKey(e) {
    if (!run) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Tab') return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(true); return; }
    e.stopImmediatePropagation(); /* niente scorciatoie del sito mentre il tour e' attivo */
    const onBtn = e.target && e.target.closest && e.target.closest('button');
    if (e.key === 'ArrowRight') { e.preventDefault(); go(run.i + 1, 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(run.i - 1, -1); }
    else if (e.key === 'Enter' && !onBtn) { e.preventDefault(); go(run.i + 1, 1); }
    else if (!onBtn) e.preventDefault();
  }

  /* ---------- avvio e fine ---------- */
  async function start(name, opts) {
    const def = TOURS[name]; if (!def || !core()) return false;
    opts = opts || {};
    if (run) end(false);
    if (name === 'main' && core().state.mode !== 'network') core().setMode('network');
    const R = { name, steps: (opts.welcome ? [INTRO] : []).concat(def.steps), i: -1, tok: 0, cleanups: [], demo: null };
    run = R;
    { /* su telefono menu in alto e barra dei comandi sono chiusi: per il tour si aprono e poi si richiudono */
      const app = $('#app');
      ['hdr-off', 'ctl-off'].forEach((cl) => { if (app && app.classList.contains(cl)) { app.classList.remove(cl); R.cleanups.push(() => { app.classList.add(cl); window.dispatchEvent(new Event('resize')); }); } });
    }
    R.ui = mount();
    if (name === 'main') { /* ripristino a fine tour: selezione e scheda PDF come li aveva l'utente */
      const prevSel = core().state.selected, sheetWas = !!(window.AtlasScheda && window.AtlasScheda.isOpen());
      R.cleanups.push(() => {
        const S = window.AtlasScheda; if (S && !sheetWas && S.isOpen()) S.close();
        if (prevSel) core().focusNode(prevSel);
        else { const d = $('#details'), b = $('#det-close'); if (d && !d.hidden && b) b.click(); }
      });
    }
    R.ui.card.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-a]'); if (!b || b.disabled) return;
      const a = b.dataset.a;
      if (a === 'next') go(R.i + 1, 1); else if (a === 'back') go(R.i - 1, -1);
      else if (a === 'skip') end(true); else if (a === 'never') { setAuto(false); end(true); }
    });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', reposition);
    await go(0, 1);
    return true;
  }
  function end(markSeen) {
    const R = run; if (!R) return; run = null; R.tok++;
    if (markSeen) mark(R.name);
    R.cleanups.reverse().forEach((f) => { try { f(); } catch (e) { /* ignora */ } });
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', reposition);
    R.ui.root.classList.remove('on', 'spot'); R.ui.card.classList.remove('on');
    setTimeout(() => R.ui.root.remove(), fast() ? 0 : 450);
  }

  /* ---------- pulsante «?» e menu ---------- */
  function buildPop() {
    const pop = $('#tour-pop'); if (!pop) return;
    const m = tourOfMode(core() ? core().state.mode : 'network');
    const cur = TOURS[m] ? TOURS[m].label : 'this screen';
    pop.innerHTML = '<button type="button" class="tp-b" data-a="welcome">Welcome tour<small>Introduction and a walk through Network Explorer</small></button>' +
      `<button type="button" class="tp-b" data-a="screen">Guide to this screen<small>${cur}</small></button>` +
      '<label class="row"><span>Show guides automatically</span><input type="checkbox" id="tour-auto"></label>' +
      '<button type="button" class="tp-b" data-a="reset">Reset tutorial progress<small>Guides appear again the first time you open each screen</small></button>';
    $('#tour-auto', pop).checked = autoOn();
  }
  function syncPop() { const b = $('#tour-btn'), p = $('#tour-pop'); if (b && p) b.setAttribute('aria-expanded', String(!p.hidden)); }
  function bindButton() {
    const b = $('#tour-btn'), pop = $('#tour-pop'); if (!b || !pop) return;
    b.addEventListener('click', (e) => { e.stopPropagation(); if (pop.hidden) buildPop(); pop.hidden = !pop.hidden; syncPop(); });
    document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== b) { pop.hidden = true; syncPop(); } });
    pop.addEventListener('click', (e) => {
      if (e.target.id === 'tour-auto') { setAuto(e.target.checked); return; }
      const t = e.target.closest && e.target.closest('[data-a]');
      if (!t) return;
      if (t.dataset.a === 'reset') { put({}); buildPop(); return; }
      pop.hidden = true; syncPop();
      if (t.dataset.a === 'welcome') welcome({ splash: false });
      else if (t.dataset.a === 'screen') start(tourOfMode(core().state.mode), {});
    });
  }

  /* ---------- avvio automatico ---------- */
  function hookModes() {
    if (!core() || !core().on) return;
    core().on('mode', (m) => {
      if (m === 'network' || !TOURS[m] || run || booting) return;
      if (window.ATLAS_NO_TOUR === true || !autoOn() || seen(m)) return;
      setTimeout(() => { if (!run && !booting && core().state.mode === m && !seen(m)) start(m, {}); }, fast() ? 0 : 700);
    });
  }
  function boot() {
    bindButton(); hookModes();
    const q = (window.location && window.location.search) || '';
    const force = /[?&]tour=1(&|$)/.test(q);
    if (!force && (window.ATLAS_NO_TOUR === true || /[?&]tour=0(&|$)/.test(q))) return;
    /* alla primissima visita: schermata di benvenuto + nuvoletta di presentazione + giro. Alle aperture successive: solo la schermata
       di benvenuto (dissolvenza), anche con gli avvii automatici spenti; la nuvoletta e le guide non ricompaiono. */
    if (force || (autoOn() && !seen('main'))) welcome({ splash: true }); else splash();
  }

  window.AtlasTour = {
    start: (n) => start(n, {}), welcome, stop: () => end(false), isRunning: () => !!run || booting,
    seen, reset: () => put({}), names: () => Object.keys(TOURS), steps: (n) => (TOURS[n] ? TOURS[n].steps.map((s) => s.id) : []),
    targets: (n) => (TOURS[n] ? TOURS[n].steps.map((s) => ({ id: s.id, target: s.target })) : []),
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
