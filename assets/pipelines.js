/* Schermata "How each hierarchy is built": spiega la pipeline dei tre metodi (LLM, Embedding, Hybrid).
   I numeri sono calcolati dai dati caricati (ATLAS_STATI); i passi descrivono il processo come e' stato eseguito
   (fonti: gerarchia/, hybrid/methodology.md, riallineamento_v2/README.md, atlas/README.md). */
(function () {
  const STATI = () => window.ATLAS_STATI || {};
  const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : '–');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CHIP = { auto: ['AUTO', 'auto', 'Computed by a program, no judgement involved'], llm: ['LLM', 'llm', 'A language model made the judgement'],
                 person: ['PERSON', 'person', 'A person decided or validated'] };
  const chip = (k) => `<span class="pl-chip ${CHIP[k][1]}" title="${CHIP[k][2]}">${CHIP[k][0]}</span>`;
  function tally(m) {
    const units2 = new Set(), units3 = new Set(), st = {};
    let n = 0;
    for (const r of Object.values(STATI())) { const x = r && r[m]; if (!x) continue; n++; if (x.L2) units2.add(x.L2); if (x.L3) units3.add(x.L3); st[x.stato] = (st[x.stato] || 0) + 1; }
    return { n, l2: units2.size, l3: units3.size, st };
  }
  const nums = (arr) => `<div class="pl-nums">${arr.map(([v, l]) => `<div class="pl-num"><b>${esc(v)}</b>${esc(l)}</div>`).join('')}</div>`;
  const steps = (arr) => `<ol class="pl-steps">${arr.map(([who, t, sub]) => `<li>${chip(who)} <b>${t}</b>${sub ? `<span class="pl-sub">${sub}</span>` : ''}</li>`).join('')}</ol>`;
  const col = (title, sum, n, st, lim) => `<section class="pl-col"><h3>${title}</h3><p class="pl-sum">${sum}</p>${nums(n)}${steps(st)}<div class="pl-limits">${lim}</div></section>`;

  function html() {
    const L = tally('LLM'), E = tally('EMB'), H = tally('HYB');
    const sc = (t, k) => fmt(t.st[k] || 0);
    const llm = col('1 · LLM taxonomy',
      'A language model proposes the topics and writes their names and definitions. The grouping has not been validated unit by unit.',
      [[fmt(L.l2), 'L2 topics'], [fmt(L.n), 'L1 concepts'], [sc(L, 'provvisoria'), 'provisional']],
      [['auto', 'Concepts and definitions', 'Each L1 concept has an English label and a definition. They are the only input.'],
       ['llm', 'Draft topics written in batches', 'The LLM reads batches of concepts and groups them into named L2 topics, each with a label and a definition (draft: 907 topics).'],
       ['auto', 'Cleaning', 'Near-duplicate concepts are merged. Topics with low internal cohesion are dissolved and their concepts moved to the closest coherent topic (cosine to the topic centroid ≥ 0.50). No label or definition is invented.'],
       ['auto', 'L2 grouped into L3 areas', '58 thematic areas in the draft, assigned by keyword rules on the topic labels and then repaired. Used for browsing, not for comparing programmes.'],
       ['auto', 'New concepts added later', 'Concepts added to the canonical L1 after the draft go to the nearest topic centroid if the similarity clears a threshold (τ = 0.495), otherwise they are flagged “to review”.'],
       ['llm', 'Review in batches', 'An LLM reviews the flagged assignments; the result is recorded with a state per concept.']],
      `<b>Limits.</b> Topics were not checked one by one; many are marked “to review”. ${sc(L, 'revisionata_LLM')} assignments were revised by an LLM, not by a person.`);
    const emb = col('2 · Embedding',
      'Pure geometry: concepts that sound alike end up together. No language model and no person decide any group.',
      [[fmt(E.l2), 'L2 clusters'], [fmt(E.n), 'L1 concepts'], [sc(E, 'incerta'), 'unstable']],
      [['auto', 'Concept text → vector', 'Label and definition are encoded with the sentence model all-mpnet-base-v2 (768 numbers per concept, normalised).'],
       ['auto', 'Ward hierarchical clustering', 'Concepts are merged bottom-up so that clusters stay as compact as possible. The result is one tree.'],
       ['auto', 'Two cuts of the tree', 'Cut at 820 clusters for L2; a coarser cut at 61 clusters for L3. The cut sizes are chosen, not discovered.'],
       ['auto', 'Names', 'Each cluster is named from the distinctive terms of its members’ labels. No model writes the names.'],
       ['auto', 'New concepts added later', 'A new concept joins the closest cluster centroid when the similarity clears τ = 0.423, otherwise it is flagged “to review”.'],
       ['auto', 'Instability flag', 'A concept is flagged when its nearest centroid and its nearest neighbours point to different clusters.']],
      '<b>Limits.</b> Similar wording is not the same as the same topic: a cluster can mix neighbouring subjects. The number of clusters is a choice, not a measurement.');
    const hyb = col('3 · Hybrid',
      'Starts from the same vectors as Embedding, then bends the clustering with scientific judgements and has the clusters reviewed.',
      [[fmt(H.l2), 'L2 families'], [fmt(H.l3), 'L3 domains'], [fmt(H.n), 'L1 concepts']],
      [['auto', 'Same vectors as Embedding', 'all-mpnet-base-v2 on label and definition. A learned metric was tested and rejected: none beat the plain vectors.'],
       ['llm', 'Scientific judgements', '486 pairwise (“same family?”) and 227 triplet judgements, collected in chat batches that a person relayed to an LLM. There is no automatic API loop.'],
       ['auto', 'Constrained clustering', 'Bottom-up average-linkage clustering where the judgements pull concepts together or push them apart. They are soft: none forces a merge or a ban. Cut at 704 clusters.'],
       ['llm', 'Cluster review', '596 cluster-level reviews: split, merge or confirm, each family with a label and a definition (863 families after wave 2).'],
       ['llm', 'L3 domains', 'Ward on the L2 family descriptions plus the structure of the other taxonomies, then reviewed by an LLM. The number of domains was not forced.'],
       ['llm', 'Concepts added later, reviewed', `191 concepts added later were reviewed by an independent LLM pass (${sc(H, 'revisionata_LLM_indipendente')} assignments).`],
       ['person', 'Human validation', `${sc(H, 'revisionata')} concepts validated by a person so far; the rest of the hierarchy is not human-validated.`]],
      `<b>Limits.</b> Every judgement is an LLM judgement, not an expert’s. ${sc(H, 'da_rivedere')} concepts are still single “to review” units. The soft judgements are not guaranteed to be satisfied: some families still contain a pair the judgements wanted apart.`);
    const row = (h, a, b, c) => `<tr><th>${h}</th><td>${a}</td><td>${b}</td><td>${c}</td></tr>`;
    return `<div class="pl-sheet" role="dialog" aria-modal="true" aria-label="How each hierarchy is built">
      <div class="pl-head"><div><h2>How each hierarchy is built</h2>
        <p>L1 (the atomic concepts) is identical in every method. The three methods differ only in how L1 concepts are grouped into L2 families${window.ATLAS_SHOW_L3 ? ' and L3 areas' : ''}. Every course–concept link is kept as extracted from the programmes.</p></div>
        <button class="pl-close" aria-label="Close">×</button></div>
      <div class="pl-legend"><span>Who acts at each step:</span><span>${chip('auto')} program</span><span>${chip('llm')} language model</span><span>${chip('person')} person</span></div>
      <div class="pl-cols">${llm}${emb}${hyb}</div>
      <table class="pl-cmp"><tbody>
        ${row('Groups come from', 'LLM judgement', 'Distance between vectors', 'Vectors + LLM judgements')}
        ${row('Names and definitions', 'Written by the LLM', 'Built from member terms', 'Written by the LLM')}
        ${row('L2 units', fmt(L.l2), fmt(E.l2), fmt(H.l2))}
        ${row('Human validation', `${sc(L, 'revisionata')} concepts`, `${sc(E, 'revisionata')} concepts`, `${sc(H, 'revisionata')} concepts`)}
        ${row('Status', 'Draft', 'Reproducible, unvalidated', 'Reviewed by LLM, not human-validated')}
      </tbody></table>
      <p class="pl-foot">Counts are read from the data loaded in this page. Use the Hierarchy menu to switch method; the same concept can sit in different families in each.</p></div>`;
  }
  function open() { const el = document.getElementById('pipelines'); if (!el) return; el.innerHTML = html(); el.hidden = false; const b = el.querySelector('.pl-close'); if (b) b.focus(); }
  function close() { const el = document.getElementById('pipelines'); if (el) el.hidden = true; }
  window.AtlasPipelines = { open, close, html };
  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('pipelines-btn'), el = document.getElementById('pipelines');
    if (!btn || !el) return;
    btn.addEventListener('click', (e) => { e.stopPropagation(); open(); });
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('.pl-close')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.hidden) { close(); e.stopPropagation(); } }, true);
  });
})();
