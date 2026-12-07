/* Hybrid Taxonomy dentro il Network Explorer: terza metodologia, accanto a LLM Taxonomy ed
   Embedding Hierarchy. Stesso grafo Sigma, stesse schede: cambia solo il livello (L1 invariato,
   poi l'unico livello Hybrid L2 prodotto finora — L3 non ancora costruito).
   Il selettore #hierarchy-source passa a "hybrid"; il cursore #zoom scorre fra L1 e Hybrid L2.
   Dati: data/livelli_hyb.js (indice) e data/hybrid_l2.js (l'unico livello per ora).
   Provvisoria: build_hybrid_level.py va rilanciato dopo ogni wave di revisione scientifica di
   Fase D per aggiornare label/definizioni/stato di revisione dei cluster gia' rivisti. */
(() => {
  'use strict';
  const C = window.AtlasCore;
  if (!C) return;
  const el = (id) => document.getElementById(id);
  const api = (window.ATLAS_HYB = { active: false, syncSlider: null });
  let llmLevels = null;
  let hybLevels = null;
  let ticksHTML = null;

  async function loadIndex() {
    if (!window.ATLAS_HYBRID_LEVELS) await C.loadScript('data/livelli_hyb.js');
    return window.ATLAS_HYBRID_LEVELS;
  }

  function setMonoOption(enabled) {
    const o = document.querySelector('#projection option[value="mono"]');
    if (!o) return;
    o.disabled = !enabled;
    o.title = enabled ? '' : 'Course projection not precomputed for every level of this method.';
  }

  function keys() { return hybLevels ? hybLevels.map((l) => l.key) : []; }

  api.syncSlider = () => {
    const z = el('zoom');
    if (!z || !hybLevels) return;
    const i = Math.max(0, keys().indexOf(C.state.level));
    z.min = 0; z.max = hybLevels.length - 1; z.step = 1; z.value = i;
    const t = el('zoom-ticks');
    if (t) t.innerHTML = hybLevels.map((l, j) => `<span class="${j === i ? 'on' : ''}">${l.key}</span>`).join('');
  };

  async function enable() {
    const manifest = C.manifest();
    if (!llmLevels) llmLevels = manifest.levels.slice();
    const t = el('zoom-ticks');
    if (t && ticksHTML === null) ticksHTML = t.innerHTML;
    const idx = await loadIndex();
    const l1 = llmLevels.find((l) => l.key === 'L1');
    hybLevels = [l1].concat(idx.map((e) => ({
      key: e.key, label: e.label, resolution: e.stats && e.stats.k_chosen ? 'Hybrid' : 'Hybrid',
      status: 'ready', file: e.file, stats: e.stats, thumb: e.thumb,
    })));
    manifest.levels = hybLevels;
    C.setLevelKeys(hybLevels.map((l) => l.key));
    api.active = true;
    /* proiezione corso-corso disponibile se l'analitica ha i dati precomputati completi per ogni livello della metodologia */
    const an = C.analytics();
    const monoOk = hybLevels.every((l) => an.levels[l.key] && an.levels[l.key].mono && an.levels[l.key].mono.edges.length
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
    hybLevels = null;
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
        const want = sel.value === 'hybrid';
        if (want === api.active) return;
        // verso l'altra metodologia non LLM: ci pensa il suo modulo (disattivazione silenziosa di questo)
        if (!want && sel.value !== 'llm') return;
        if (want && window.ATLAS_EMB && window.ATLAS_EMB.active && typeof window.ATLAS_EMB.disable === 'function') {
          await window.ATLAS_EMB.disable({ silent: true });
        }
        (want ? enable() : disable()).catch((err) => {
          console.error(err);
          const s = el('status');
          if (s) s.textContent = 'Hybrid taxonomy unavailable · ' + err.message;
          sel.value = api.active ? 'hybrid' : 'llm';
        });
      });
    }
    const z = el('zoom');
    if (z) z.addEventListener('change', async () => {
      if (!api.active || !hybLevels) return;
      const i = Math.max(0, Math.min(Math.round(+z.value), hybLevels.length - 1));
      if (hybLevels[i].key !== C.state.level) await C.setLevel(hybLevels[i].key);
    });
    C.on('mode', () => { if (sel) sel.value = api.active ? 'hybrid' : (window.ATLAS_EMB && window.ATLAS_EMB.active ? 'embedding' : 'llm'); });
  }

  C.on('ready', init);
})();
