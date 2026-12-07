/* Embedding Hierarchy dentro il Network Explorer.
   Stesso grafo Sigma, stessi nodi, stesse schede: cambiano solo i livelli
   (cluster di concetti ottenuti dagli embedding, al posto di L1-L2-L3).
   Il selettore #hierarchy-source passa da LLM Taxonomy a Embedding Hierarchy;
   il cursore #zoom della scala semantica scorre i livelli, da fine a grossolano.
   Dati: data/livelli_emb.js (indice) e data/emb_k{k}.js (un livello per taglio del dendrogramma).

   NOTA (aggiunta con l'introduzione della Hybrid Taxonomy, terza opzione dello stesso
   selettore): l'handler del selettore usa addEventListener, non l'assegnazione diretta a
   .onchange, perche' un secondo modulo (network-hybrid.js) registra il proprio handler sullo
   STESSO elemento — con .onchange= il secondo avrebbe silenziosamente sovrascritto il primo.
   api.disable e' esposta cosi' l'altro modulo puo' disattivare questo quando l'utente passa
   da "embedding" a "hybrid" senza passare prima da "llm". */
(() => {
  'use strict';
  const C = window.AtlasCore;
  if (!C) return;
  const el = (id) => document.getElementById(id);
  const api = (window.ATLAS_EMB = { active: false, syncSlider: null });
  let llmLevels = null;   // livelli LLM originali (L1, L2, L3)
  let embLevels = null;   // livelli embedding, ordinati da fine a grossolano
  let ticksHTML = null;   // etichette originali del cursore, da ripristinare

  async function loadIndex() {
    if (!window.ATLAS_EMB_LEVELS) await C.loadScript('data/livelli_emb.js');
    return window.ATLAS_EMB_LEVELS;
  }

  function setMonoOption(enabled) {
    const o = document.querySelector('#projection option[value="mono"]');
    if (!o) return;
    o.disabled = !enabled;
    o.title = enabled ? '' : 'Course projection not precomputed for every level of this method.';
  }

  function keys() { return embLevels ? embLevels.map((l) => l.key) : []; }

  api.syncSlider = () => {
    const z = el('zoom');
    if (!z || !embLevels) return;
    const i = Math.max(0, keys().indexOf(C.state.level));
    z.min = 0; z.max = embLevels.length - 1; z.step = 1; z.value = i;
    const t = el('zoom-ticks');
    if (t) t.innerHTML = embLevels
      .map((l, j) => `<span class="${j === i ? 'on' : ''}">${l.key}</span>`).join('');
  };

  async function enable() {
    const manifest = C.manifest();
    if (!llmLevels) llmLevels = manifest.levels.slice();
    const t = el('zoom-ticks');
    if (t && ticksHTML === null) ticksHTML = t.innerHTML;
    const idx = await loadIndex();
    const l1 = llmLevels.find((l) => l.key === 'L1');
    // da fine a grossolano, come dicono le etichette del cursore: L1 (concetti atomici), poi k decrescente
    const byK = idx.slice().sort((a, b) => b.k - a.k);
    // tre risoluzioni stile libro: paragrafo (fine), capitolo (medio), libro/parte (macro)
    const BOOK_NAMES = ['Paragraph-level', 'Chapter-level', 'Book-level'];
    embLevels = [l1].concat(byK.map((e, i) => ({
      key: 'E' + e.k,
      label: `${BOOK_NAMES[i] || 'Semantic'} · ${e.k_actual} clusters`,
      resolution: 'Semantic',
      status: 'ready',
      file: e.file,
      stats: e.stats,
      thumb: e.thumb,
    })));
    manifest.levels = embLevels;
    C.setLevelKeys(embLevels.map((l) => l.key));
    api.active = true;
    /* proiezione corso-corso disponibile se l'analitica ha i dati precomputati completi per ogni livello della metodologia */
    const an = C.analytics();
    const monoOk = embLevels.every((l) => an.levels[l.key] && an.levels[l.key].mono && an.levels[l.key].mono.edges.length
      && Object.keys(an.levels[l.key].mono.pos).length === an.course_order.length && Object.keys(an.levels[l.key].mono.com).length === an.course_order.length);
    setMonoOption(monoOk);
    if (!monoOk && C.state.projection === 'mono') C.setProjection('bip');
    /* stesso livello generico di prima (da L1 senza concetto selezionato: L2); la selezione viene portata con se' */
    await C.setLevel(C.startLevel());
    api.syncSlider();
  }

  /* silent: usato quando si passa direttamente all'altra metodologia non LLM; ripristina solo i livelli LLM,
     senza ricostruire il grafo (evita una doppia ricostruzione e la perdita della selezione) */
  async function disable(opts) {
    const manifest = C.manifest();
    if (llmLevels) manifest.levels = llmLevels;
    api.active = false;
    embLevels = null;
    setMonoOption(true);
    const t = el('zoom-ticks');
    if (t && ticksHTML !== null) t.innerHTML = ticksHTML;
    if (opts && opts.silent) return;
    C.setLevelKeys(manifest.levels.map((l) => l.key));
    await C.setLevel(C.startLevel());
  }
  api.disable = disable;

  function init() {
    const sel = el('hierarchy-source');
    if (sel) {
      sel.addEventListener('change', async () => {
        const want = sel.value === 'embedding';
        if (want === api.active) return;
        // verso l'altra metodologia non LLM: ci pensa il suo modulo (disattivazione silenziosa di questo)
        if (!want && sel.value !== 'llm') return;
        if (want && window.ATLAS_HYB && window.ATLAS_HYB.active && typeof window.ATLAS_HYB.disable === 'function') {
          await window.ATLAS_HYB.disable({ silent: true });
        }
        (want ? enable() : disable()).catch((err) => {
          console.error(err);
          const s = el('status');
          if (s) s.textContent = 'Embedding hierarchy unavailable · ' + err.message;
          sel.value = api.active ? 'embedding' : 'llm';
        });
      });
    }
    // in modalità embedding il cursore sceglie un livello discreto: niente interpolazione
    const z = el('zoom');
    if (z) z.addEventListener('change', async () => {
      if (!api.active || !embLevels) return;
      const i = Math.max(0, Math.min(Math.round(+z.value), embLevels.length - 1));
      if (embLevels[i].key !== C.state.level) await C.setLevel(embLevels[i].key);
    });
    C.on('mode', () => {
      if (sel) sel.value = api.active ? 'embedding' : (window.ATLAS_HYB && window.ATLAS_HYB.active ? 'hybrid' : 'llm');
    });
  }

  C.on('ready', init);
})();
