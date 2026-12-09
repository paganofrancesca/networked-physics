/* Lingue dell'Atlas: italiano (predefinito) e inglese.
   Il codice e l'HTML sono scritti in inglese: l'italiano viene da dizionari (assets/lingua/*.js, data/it_titoli.js) e questo file lo applica.
   - Frasi e parole dell'interfaccia: AtlasI18n.add('it', { 'English text': 'Testo italiano', ... }).
     Le chiavi possono avere segnaposto {nome}: 'Select {n} courses' -> 'Seleziona {n} corsi' (anche annidati: il valore di un segnaposto,
     se e' una frase nota, viene tradotto a sua volta).
   - Titoli dei gruppi (L2 e superiori): AtlasI18n.addTitles('it', { 'English title': 'Titolo italiano' }). Valgono come testo intero.
   - Nel DOM la traduzione e' automatica: testo, title, placeholder, aria-label, label, alt; un MutationObserver traduce anche cio' che il
     codice scrive dopo. Un elemento con solo testo e tag inline (b, i, em, strong, code, ...) si traduce per intero (innerHTML), cosi' una frase
     con <b>12</b> in mezzo resta una frase; negli altri casi si traducono i singoli pezzi di testo. data-i18n="off" esclude un ramo.
   - Dove una frase e' composta con tag che non si possono toccare (pulsanti, span con eventi) il codice usa AtlasI18n.t('... {n} ...', {n: 12}).
   - Tornando all'inglese i testi tradotti dal DOM si ripristinano esattamente (memoria degli originali); quelli prodotti da t() si ritraducono
     con il dizionario inverso.
   - Etichette disegnate sul canvas (non DOM): AtlasI18n.tr(titolo).
   - Lingua: ?lang=en|it, poi window.ATLAS_LANG, poi la scelta ricordata (localStorage 'atlas.lang.v1'), altrimenti italiano.
   - Raccolta per il controllo di copertura: window.ATLAS_I18N_COLLECT = true -> AtlasI18n.misses() elenca il testo inglese non tradotto. */
(function () {
  'use strict';
  const KEY = 'atlas.lang.v1';
  const LANGS = ['en', 'it'];
  const ATTRS = ['title', 'placeholder', 'aria-label', 'label', 'alt'];
  const INLINE = new Set(['B', 'EM', 'STRONG', 'CODE', 'SMALL', 'SUP', 'SUB', 'U', 'KBD', 'BR', 'MARK']);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT', 'CANVAS', 'IFRAME']);
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  const hasWords = (s) => /[A-Za-zÀ-ſ]{2}/.test(s);

  /* ---------- scelta e memoria della lingua ---------- */
  let mem = null;
  const stored = () => { try { return window.localStorage.getItem(KEY); } catch (e) { return mem; } };
  const keep = (l) => { mem = l; try { window.localStorage.setItem(KEY, l); } catch (e) { /* solo sessione */ } };
  function initial() {
    const q = ((window.location && window.location.search) || '').match(/[?&]lang=(en|it)(&|$)/);
    if (q) { keep(q[1]); return q[1]; }
    if (LANGS.includes(window.ATLAS_LANG)) return window.ATLAS_LANG;
    const s = stored(); if (LANGS.includes(s)) return s;
    return 'it';
  }
  let lang = initial();
  const listeners = [];

  /* ---------- dizionari ---------- */
  const store = { it: { ui: new Map(), titles: new Map(), pats: [], rev: null, revPats: null, dirty: false } };
  function addTo(map, obj) { for (const k of Object.keys(obj)) map.set(norm(k), obj[k]); }
  function add(l, obj) { const s = store[l]; if (!s) return; addTo(s.ui, obj); s.dirty = true; s.rev = null; cache.clear(); }
  function addTitles(l, obj) { const s = store[l]; if (!s) return; addTo(s.titles, obj); s.rev = null; cache.clear(); }
  const hasPh = (k) => /\{\w+\}/.test(k);
  function compile(map) {
    const pats = [];
    for (const [k, v] of map) {
      if (!hasPh(k)) continue;
      const names = []; let re = '', last = 0, m; const rx = /\{(\w+)\}/g;
      while ((m = rx.exec(k))) { re += esc(k.slice(last, m.index)) + '(.+?)'; names.push(m[1]); last = rx.lastIndex; }
      re += esc(k.slice(last));
      const pre = k.slice(0, k.indexOf('{'));
      pats.push({ pre, re: new RegExp('^' + re + '$', 's'), names, tpl: v });
    }
    pats.sort((a, b) => b.pre.length - a.pre.length); /* le chiavi piu' specifiche per prime */
    return pats;
  }
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function ensure(s) { if (s.dirty || !s.pats) { s.pats = compile(s.ui); s.dirty = false; } }
  function reverse(s) {
    if (!s.rev) {
      const ui = new Map(), ti = new Map();
      for (const [k, v] of s.ui) { const n = norm(v); if (!ui.has(n)) ui.set(n, k); }
      for (const [k, v] of s.titles) { const n = norm(v); if (!ti.has(n)) ti.set(n, k); }
      s.rev = { ui, titles: ti, pats: compile(ui) };
    }
    return s.rev;
  }

  /* ---------- nomi dei cicli in inglese ----------
     Nei dati e nel codice i cicli si chiamano «Triennale» e «Magistrale» (sigle «Tri», «Mag»). In inglese si mostrano come Bachelor e Master
     (BSc, MSc): e' una riscrittura del testo mostrato, applicata anche a cio' che il codice scrive dopo; in italiano si torna ai nomi originali
     prima di cercare nei dizionari (le chiavi restano quelle con «Triennale»). */
  const CYC = [[/\bTriennale\b/gi, 'Bachelor'], [/\bMagistrale\b/gi, 'Master'], [/\bTri\b/g, 'BSc'], [/\bMag\b/g, 'MSc']];
  const CYC_BACK = [[/\b(?:Bachelor|BACHELOR)\b/g, 'Triennale'], [/\b(?:Master|MASTER)\b/g, 'Magistrale'], [/\bBSc\b/g, 'Tri'], [/\bMSc\b/g, 'Mag']];
  const swap = (str, table) => { let o = str; for (const [re, w] of table) o = o.replace(re, (m) => (m.length > 2 && m === m.toUpperCase() ? w.toUpperCase() : w)); return o; };

  /* cerca la traduzione di una stringa gia' normalizzata; null se non c'e' */
  const cache = new Map();
  function look(n, dir, depth) {
    const s = store.it; ensure(s);
    const ui = dir === 'it' ? s.ui : reverse(s).ui, ti = dir === 'it' ? s.titles : reverse(s).titles, pats = dir === 'it' ? s.pats : reverse(s).pats;
    if (ui.has(n) && !hasPh(n)) return ui.get(n);
    if (ti.has(n)) return ti.get(n);
    for (const p of pats) {
      if (p.pre && !n.startsWith(p.pre)) continue;
      const m = p.re.exec(n); if (!m) continue;
      const got = {}; p.names.forEach((nm, i) => { if (!(nm in got)) got[nm] = m[i + 1]; });
      return fill(p.tpl, got, dir, depth);
    }
    return null;
  }
  function fill(tpl, vars, dir, depth) {
    return tpl.replace(/\{(\w+)\}/g, (all, k) => {
      if (!(k in vars)) return all;
      const v = String(vars[k]);
      if (depth < 2 && hasWords(v)) { const sub = look(norm(v), dir, depth + 1); if (sub != null) return sub; }
      return v;
    });
  }
  function translate(str, dir) {
    const n = norm(str); if (!n || !hasWords(n)) return null;
    const ck = dir + '\u0001' + n;
    if (cache.has(ck)) return cache.get(ck);
    let r;
    if (dir === 'rw') { const w = swap(n, CYC); r = w !== n ? w : null; }   /* inglese: solo i nomi dei cicli */
    else if (dir === 'it') { const b = swap(n, CYC_BACK); r = look(b, 'it', 0); if (r == null && b !== n) r = b; }
    else r = look(n, dir, 0);
    if (cache.size > 20000) cache.clear();
    cache.set(ck, r); return r;
  }

  /* ---------- API per il codice ---------- */
  const missSet = new Set();
  function t(en, vars) {
    let s = en;
    if (lang === 'it') {
      const hit = store.it.ui.get(norm(en));
      if (hit != null) s = hit; else if (window.ATLAS_I18N_COLLECT) missSet.add(norm(en));
    }
    return vars ? s.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? vars[k] : all)) : s;
  }
  function tr(title) {
    if (lang !== 'it' || title == null) return title;
    const v = store.it.titles.get(norm(title));
    return v != null ? v : title;
  }

  /* ---------- DOM ---------- */
  const tracked = new Map(); /* nodo -> {en, it} ; elemento -> {attr: {en, it}} */
  let busy = false, mo = null;
  const DIR = () => (lang === 'it' ? 'it' : 'rw');   /* direzione di traduzione del DOM */
  const off = (n) => !!(n.closest && n.closest('[data-i18n="off"]'));
  function inlineOnly(n) {
    for (const c of n.childNodes) {
      if (c.nodeType === 3 || c.nodeType === 8) continue;
      if (c.nodeType !== 1 || !(INLINE.has(c.tagName) || (c.tagName === 'I' && !c.attributes.length)) || !inlineOnly(c)) return false; /* <i> senza attributi e' corsivo; <i class=dot> e' un segnaposto grafico */
    }
    return true;
  }
  function miss(s) { if (!window.ATLAS_I18N_COLLECT || !hasWords(s)) return; if (translate(s, 'en') != null) return; /* gia' italiano (output del dizionario) */ missSet.add(norm(s)); }

  function textNode(n) {
    const p = n.parentNode; if (!p || p.nodeType !== 1 || SKIP.has(p.tagName)) return;
    const d = n.data, r = translate(d, DIR());
    if (r == null) { if (lang === 'it') miss(d); return; }
    const lead = d.match(/^\s*/)[0], trail = d.match(/\s*$/)[0];
    const out = lead + r + trail;
    if (out === d) return;
    if (lang === 'it') { const prev = tracked.get(n); tracked.set(n, { en: prev && prev.it === d ? prev.en : d, it: out }); }
    n.data = out;
  }
  function attrs(el, only) {
    for (const a of only ? [only] : ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const v = el.getAttribute(a), r = translate(v, DIR());
      if (r == null) { if (lang === 'it') miss(v); continue; }
      if (lang === 'it') { const rec = tracked.get(el) || {}; const prev = rec[a]; rec[a] = { en: prev && prev.it === v ? prev.en : v, it: r }; tracked.set(el, rec); }
      el.setAttribute(a, r);
    }
  }
  function unit(el) { /* elemento con testo + tag inline: una sola frase */
    if (el.childNodes.length > 40) return false; /* una frase non ha decine di pezzi: evita di scorrere elenchi enormi (matrici, tabelle) */
    let hasEl = false, hasText = false;
    for (const c of el.childNodes) { if (c.nodeType === 3) { if (hasWords(c.data)) hasText = true; } else if (c.nodeType === 1) hasEl = true; }
    if (!hasEl || !hasText || !inlineOnly(el)) return false;
    const html = el.innerHTML, r = translate(html, DIR());
    if (r == null) { if (lang === 'it') miss(html); return true; } /* e' una frase intera: o c'e' la traduzione dell'insieme o resta com'e' (niente pezzi sparsi) */
    if (lang === 'it') { const prev = tracked.get(el); tracked.set(el, Object.assign({}, prev, { _html: { en: prev && prev._html && prev._html.it === html ? prev._html.en : html, it: r } })); }
    el.innerHTML = r; return true;
  }
  function walk(n) {
    if (n.nodeType === 3) return textNode(n);
    if (n.nodeType !== 1 || SKIP.has(n.tagName) || n.getAttribute('data-i18n') === 'off') return;
    attrs(n);
    if (unit(n)) return;
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  }
  function top(n) {
    if (n.nodeType === 1 && off(n)) return;
    if (n.nodeType === 3 && n.parentElement && off(n.parentElement)) return;
    walk(n);
    /* un testo aggiunto dentro un elemento che ora e' una frase intera: ritraduci l'elemento */
    const p = n.parentElement;
    if (p && p !== document.body && !tracked.has(p) && (n.nodeType === 3 || INLINE.has(n.tagName) || n.tagName === 'I')) unit(p);
  }
  function restoreAll() {
    for (const [node, rec] of tracked) {
      if (!node.isConnected) { tracked.delete(node); continue; }
      if (node.nodeType === 3) { if (node.data === rec.it) node.data = rec.en; }
      else {
        if (rec._html && node.innerHTML === rec._html.it) node.innerHTML = rec._html.en;
        for (const a of ATTRS) if (rec[a] && node.getAttribute(a) === rec[a].it) node.setAttribute(a, rec[a].en);
      }
    }
    tracked.clear();
  }
  function pass(root) { busy = true; try { walk(root || document.body); if (!root) { document.title = translate(document.title, DIR()) || document.title; } } finally { busy = false; } }

  function onMut(recs) {
    if (busy) return;
    busy = true;
    try {
      for (const r of recs) {
        if (r.type === 'childList') r.addedNodes.forEach((n) => { if (n.isConnected) top(n); });
        else if (r.type === 'characterData') { if (r.target.isConnected && !(r.target.parentElement && off(r.target.parentElement))) { textNode(r.target); const p = r.target.parentElement; if (p && !tracked.has(p)) unit(p); } }
        else if (r.type === 'attributes') { if (r.target.isConnected && !off(r.target)) attrs(r.target, r.attributeName); }
      }
    } finally { busy = false; }
    mo.takeRecords(); /* scarta le modifiche fatte da noi */
  }
  function observe() {
    if (mo || !window.MutationObserver) return;
    mo = new MutationObserver(onMut);
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function syncSwitch() {
    document.documentElement.setAttribute('lang', lang);
    document.querySelectorAll('#lang-sw [data-lang]').forEach((b) => {
      const on = b.dataset.lang === lang; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
  }
  function set(l) {
    if (!LANGS.includes(l) || l === lang) { syncSwitch(); return lang; }
    lang = l; keep(l);
    cache.clear();
    if (mo) mo.takeRecords();
    if (l === 'en') { busy = true; try { restoreAll(); } finally { busy = false; } pass(); }
    else pass();
    syncSwitch();
    if (mo) mo.takeRecords();
    listeners.forEach((f) => { try { f(l); } catch (e) { if (window.console) console.warn('i18n', e); } });
    return lang;
  }
  function start() {
    syncSwitch();
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#lang-sw [data-lang]'); if (b) set(b.dataset.lang); });
    pass();
    observe();
  }

  window.AtlasI18n = {
    get lang() { return lang; }, set, t, tr, add, addTitles, apply: (root) => pass(root),
    chosen: () => LANGS.includes(stored()), /* la lingua e' stata scelta esplicitamente (interruttore, schermata di benvenuto o ?lang=)? */
    onChange: (f) => listeners.push(f), langs: LANGS.slice(),
    misses: () => [...missSet], clearMisses: () => missSet.clear(),
    size: () => ({ ui: store.it.ui.size, titles: store.it.titles.size }),
    translate: (s, dir) => translate(s, dir || 'it'),
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
