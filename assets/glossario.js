/* Glossario dell'Atlas: i termini tecnici (assets/glossario-dati.js) compaiono sottolineati a puntini; un clic apre la spiegazione.
   - La sottolineatura NON tocca il testo della pagina: si usa l'API CSS Custom Highlight (CSS.highlights, ::highlight(gl)). Cosi' le
     traduzioni (i18n.js) e il resto del codice non vedono nessuna modifica del DOM. Dove l'API manca (browser vecchi) non c'e' sottolineatura,
     restano i pulsanti «≈» accanto ai menu e l'elenco completo.
   - Si cercano i termini nel testo visibile, nelle due lingue; sono esclusi pulsanti, link, menu a tendina, schede e caselle da spuntare
     (un clic li' deve fare la loro azione). data-gl="off" esclude un ramo.
   - Accanto ai menu che scelgono un termine (dimensione dei nodi, similarita', rete) c'e' un pulsante «≈» che spiega la voce scelta.
   - Riquadro (#gl-pop) e elenco completo (#gl-all) hanno data-i18n="off": le due lingue vengono dal glossario, non dal traduttore.
   - API: AtlasGlossary.{hits, scan, open, close, openAll, terms, supported}. */
(function () {
  'use strict';
  if (window.ATLAS_NO_GLOSSARY) return; /* per le prove: spegne il glossario */
  const D = window.ATLAS_GLOSSARY || [];
  const STR = {
    it: { read: 'Come leggerlo qui', all: 'Tutti i termini', close: 'Chiudi', glossary: 'Glossario', search: 'Cerca un termine', what: 'Che cosa significa?', none: 'Nessun termine trovato' },
    en: { read: 'How to read it here', all: 'All terms', close: 'Close', glossary: 'Glossary', search: 'Search a term', what: 'What does this mean?', none: 'No term found' },
  };
  const lang = () => (window.AtlasI18n && window.AtlasI18n.lang) || 'it';
  const S = () => STR[lang()] || STR.it;
  const entry = (t) => t[lang()] || t.it;
  const byKey = new Map(D.map((t) => [t.k, t]));

  /* un'unica espressione per tutti i termini: il gruppo che scatta dice quale */
  const RX_SRC = '(?<![\\p{L}\\p{N}])(?:' + D.map((t) => '(' + t.m.join('|') + ')').join('|') + ')(?![\\p{L}\\p{N}])';
  const SKIP_TAG = new Set(['SCRIPT', 'STYLE', 'OPTION', 'SELECT', 'BUTTON', 'A', 'INPUT', 'TEXTAREA', 'CANVAS', 'NOSCRIPT', 'SUMMARY', 'TITLE', 'KBD', 'H1']);
  const SKIP_UP = 'button,a,select,label.check,summary,[role="tab"],[role="button"],.tab,[data-gl="off"],[data-i18n="off"],#gl-pop,#gl-all,#tour,#tour-pop,#tour-splash';
  const supported = !!(typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function');

  const stat = { scans: 0, flushes: 0, records: 0, ms: 0 };
  let hits = [], byNode = new Map(), pending = new Set(), timer = 0, pop = null, all = null, openKey = null, hot = false;

  /* ---------- ricerca dei termini ---------- */
  function collect(n, rx) { /* cerca i termini in un nodo di testo */
    const d = n.data; if (d.length < 3) return;
    rx.lastIndex = 0; let m = rx.exec(d); if (!m) return;
    const p = n.parentElement; if (!p || SKIP_TAG.has(p.tagName) || p.closest(SKIP_UP)) return;
    do {
      const g = m.slice(1).findIndex((x) => x !== undefined); if (g < 0) continue;
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      hits.push({ key: D[g].k, range: r, node: n });
    } while ((m = rx.exec(d)));
  }
  /* si salta cio' che non puo' contenere termini da sottolineare: grafici (svg, canvas), menu, pulsanti, parti nascoste, elenchi enormi */
  const PRUNE = { acceptNode(n) {
    if (n.nodeType === 3) return 1;
    return (SKIP_TAG.has(n.tagName.toUpperCase()) || n.tagName.toUpperCase() === 'SVG' || n.hidden || n.childElementCount > 400 || n.getAttribute('data-gl') === 'off') ? 2 : 3;
  } };
  function collectIn(root, rx) {
    if (root.nodeType === 3) return collect(root, rx);
    if (root.nodeType !== 1) return;
    const w = document.createTreeWalker(root, 1 | 4, PRUNE);
    for (let n = w.nextNode(); n; n = w.nextNode()) collect(n, rx);
  }
  function publish() {
    byNode = new Map();
    for (const h of hits) { if (!byNode.has(h.node)) byNode.set(h.node, []); byNode.get(h.node).push(h); }
    if (supported) { const hl = new Highlight(); hits.forEach((h) => hl.add(h.range)); CSS.highlights.set('gl', hl); }
    buttons();
  }
  let pause = 300; /* attesa prima del prossimo controllo: cresce se il controllo e' lento, cosi' la pagina non ne soffre */
  const now = () => (window.performance && performance.now ? performance.now() : Date.now());
  function scan() { /* tutta la pagina: all'avvio, quando cambia la lingua, e dopo molte modifiche insieme */
    const t0 = now(); stat.scans++;
    clearTimeout(timer); timer = 0; pending.clear();
    hits = [];
    if (D.length && document.body) collectIn(document.body, new RegExp(RX_SRC, 'giu'));
    publish();
    pause = Math.max(300, Math.min(5000, (now() - t0) * 10)); stat.ms += now() - t0;
  }
  /* dopo una modifica della pagina si ricontrollano solo i nodi cambiati (se sono tanti, si rifa tutta la pagina in una volta) */
  function flush() {
    timer = 0;
    if (pending.size > 40) return scan();
    const t0 = now(); stat.flushes++;
    const roots = [...pending]; pending.clear();
    hits = hits.filter((h) => h.node.isConnected && !roots.some((r) => r === h.node || (r.nodeType === 1 && r.contains(h.node))));
    const rx = new RegExp(RX_SRC, 'giu');
    for (const r of roots) if (r.isConnected) collectIn(r, rx);
    publish();
    pause = Math.max(300, Math.min(5000, (now() - t0) * 10)); stat.ms += now() - t0;
  }
  const later = (node) => { if (node) pending.add(node); if (!timer) timer = setTimeout(flush, pause); };

  /* ---------- clic su un termine ---------- */
  function caret(x, y) {
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); return p ? { node: p.offsetNode, off: p.offset } : null; }
    if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); return r ? { node: r.startContainer, off: r.startOffset } : null; }
    return null;
  }
  function hitAt(x, y) {
    const c = caret(x, y); if (!c) return null;
    const list = byNode.get(c.node); if (!list) return null;
    for (const h of list) {
      if (c.off < h.range.startOffset || c.off > h.range.endOffset) continue;
      for (const r of h.range.getClientRects()) if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return h;
    }
    return null;
  }
  const inUi = (t) => !!(t && t.closest && t.closest('#gl-pop,#gl-all,.gl-q'));
  document.addEventListener('click', (e) => {
    if (inUi(e.target)) return;
    if (!e.target.closest || e.target.closest('button,a,input,select,textarea,[data-go],[role="button"],[role="tab"]')) { close(); return; }
    const h = hits.length ? hitAt(e.clientX, e.clientY) : null;
    if (h) open(h.key, h.range.getBoundingClientRect()); else close();
  });
  let moving = false;
  document.addEventListener('mousemove', (e) => {
    if (!hits.length || e.buttons || moving) return;
    moving = true;
    requestAnimationFrame(() => {
      moving = false;
      const on = !!hitAt(e.clientX, e.clientY);
      if (on !== hot) { hot = on; document.documentElement.classList.toggle('gl-hot', on); }
    });
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (all && !all.hidden) closeAll(); else close(); } });

  /* ---------- riquadro ---------- */
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  function place(box, rect) {
    box.style.left = '0px'; box.style.top = '0px'; box.hidden = false;
    const W = window.innerWidth, H = window.innerHeight, bw = box.offsetWidth, bh = box.offsetHeight;
    let x = rect.left, y = rect.bottom + 8;
    if (y + bh > H - 8) y = Math.max(8, rect.top - bh - 8);
    x = Math.max(8, Math.min(x, W - bw - 8));
    box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(y) + 'px';
  }
  function fill(key) {
    const t = byKey.get(key), e = t && entry(t); if (!e) return false;
    pop.textContent = '';
    const head = el('div', 'gl-h'); head.appendChild(el('strong', null, e.n));
    const x = el('button', 'gl-x', '×'); x.type = 'button'; x.setAttribute('aria-label', S().close); x.addEventListener('click', close); head.appendChild(x);
    pop.appendChild(head);
    pop.appendChild(el('p', 'gl-d', e.d));
    if (e.f) pop.appendChild(el('p', 'gl-f', e.f));
    if (e.r) { const r = el('p', 'gl-r'); r.appendChild(el('small', null, S().read)); r.appendChild(document.createTextNode(e.r)); pop.appendChild(r); }
    const more = el('button', 'gl-more', S().all + ' →'); more.type = 'button'; more.addEventListener('click', () => { close(); openAll(); }); pop.appendChild(more);
    pop.setAttribute('aria-label', e.n);
    return true;
  }
  function open(key, rect) {
    if (!byKey.has(key)) return false;
    if (!pop) { pop = el('div'); pop.id = 'gl-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('data-i18n', 'off'); pop.hidden = true; document.body.appendChild(pop); }
    fill(key); openKey = key;
    place(pop, rect || { left: 40, right: 40, top: 80, bottom: 80 });
    return true;
  }
  function close() { if (pop) pop.hidden = true; openKey = null; }

  /* ---------- elenco completo ---------- */
  function renderAll(q) {
    const list = all.querySelector('.gl-list'); list.textContent = '';
    const needle = (q || '').trim().toLowerCase();
    const items = D.map((t) => ({ t, e: entry(t) })).sort((a, b) => a.e.n.localeCompare(b.e.n, lang()))
      .filter((x) => !needle || (x.e.n + ' ' + x.e.d).toLowerCase().includes(needle));
    if (!items.length) list.appendChild(el('p', 'gl-none', S().none));
    for (const { t, e } of items) {
      const it = el('section', 'gl-item'); it.id = 'gl-t-' + t.k;
      it.appendChild(el('h4', null, e.n)); it.appendChild(el('p', null, e.d));
      if (e.f) it.appendChild(el('p', 'gl-f', e.f));
      if (e.r) { const r = el('p', 'gl-r'); r.appendChild(el('small', null, S().read)); r.appendChild(document.createTextNode(e.r)); it.appendChild(r); }
      list.appendChild(it);
    }
  }
  function openAll(key) {
    if (!all) {
      all = el('div'); all.id = 'gl-all'; all.setAttribute('data-i18n', 'off'); all.hidden = true;
      const card = el('div', 'gl-card'); card.setAttribute('role', 'dialog');
      const head = el('div', 'gl-h'); head.appendChild(el('strong', 'gl-title'));
      const x = el('button', 'gl-x', '×'); x.type = 'button'; x.addEventListener('click', closeAll); head.appendChild(x);
      const q = el('input'); q.type = 'search'; q.className = 'gl-q-in'; q.addEventListener('input', () => renderAll(q.value));
      card.appendChild(head); card.appendChild(q); card.appendChild(el('div', 'gl-list'));
      all.appendChild(card); all.addEventListener('click', (e) => { if (e.target === all) closeAll(); });
      document.body.appendChild(all);
    }
    all.querySelector('.gl-title').textContent = S().glossary;
    all.querySelector('.gl-x').setAttribute('aria-label', S().close);
    const q = all.querySelector('.gl-q-in'); q.value = ''; q.placeholder = S().search; q.setAttribute('aria-label', S().search);
    renderAll(''); all.hidden = false;
    const t = key && document.getElementById('gl-t-' + key); if (t) t.scrollIntoView({ block: 'start' }); else q.focus();
  }
  function closeAll() { if (all) all.hidden = true; }

  /* ---------- pulsante «≈» accanto ai menu ---------- */
  const SELECTS = {
    metric: { degree: 'degree', weighted: 'weighted', betweenness: 'betweenness', closeness: 'closeness', pagerank: 'pagerank', n_atoms: 'atomic' },
    projection: { bip: 'bipartite', mono: 'bipartite' },
    simmeasure: { jaccard: 'jaccard', cosine: 'cosine' },
    'sim-metric': { jaccard: 'jaccard', cosine: 'cosine' },
    'hierarchy-source': { embedding: 'embedding' },
  };
  const btns = new Map();
  function buttons() {
    for (const id of Object.keys(SELECTS)) {
      const sel = document.getElementById(id); if (!sel) continue;
      let b = btns.get(id);
      if (!b || !b.isConnected) {
        b = el('button', 'gl-q', '≈'); b.type = 'button'; b.setAttribute('data-i18n', 'off');
        b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const k = SELECTS[id][sel.value]; if (k) open(k, b.getBoundingClientRect()); });
        sel.insertAdjacentElement('afterend', b); btns.set(id, b);
        sel.addEventListener('change', buttons);
      }
      const k = SELECTS[id][sel.value];
      b.hidden = !k; b.setAttribute('aria-label', S().what); b.title = k ? entry(byKey.get(k)).n : '';
    }
  }

  /* ---------- avvio ---------- */
  function start() {
    scan();
    if (window.MutationObserver) {
      new MutationObserver((recs) => {
        stat.records += recs.length;
        for (const r of recs) {
          const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
          if (t && t.closest && t.closest('#gl-pop,#gl-all,.gl-q')) continue;
          if (r.type === 'characterData' || r.type === 'attributes') later(r.target);
          else { r.addedNodes.forEach((n) => later(n)); if (r.removedNodes.length) later(); }
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    }
    if (window.AtlasI18n) window.AtlasI18n.onChange(() => { scan(); if (openKey && pop && !pop.hidden) fill(openKey); if (all && !all.hidden) openAll(); });
  }
  window.AtlasGlossary = {
    supported, stat, scan, open, close, openAll, closeAll, hitAt,
    hits: () => hits.map((h) => ({ key: h.key, text: h.range.toString() })),
    raw: () => hits.slice(),
    terms: () => D.map((t) => t.k),
    find: (str) => { const out = [], rx = new RegExp(RX_SRC, 'giu'); let m; while ((m = rx.exec(String(str)))) { const g = m.slice(1).findIndex((x) => x !== undefined); if (g >= 0) out.push(D[g].k); } return out; },
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
