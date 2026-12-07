/* Scheda di trasparenza (PDF) di un corso, apribile da qualsiasi schermata; fino a due schede affiancate per confrontarle.
   - window.ATLAS_SCHEDE (schede/schede.js) elenca i corsi che hanno un PDF: i corsi senza PDF (per esempio quelli aggiunti a mano)
     non mostrano alcun pulsante.
   - Un unico pannello fisso a destra, fuori dalle viste: resta aperto cambiando schermata, livello o gerarchia. La scheda A segue il
     corso selezionato nella rete. «Compare» apre la scheda B accanto (di default il corso con piu' concetti L1 in comune con A);
     Maiusc+clic su un'icona PDF carica la scheda B; «Both sheets» (matrice, confronto, overlap) apre le due schede di una coppia.
   - Gli altri file usano AtlasScheda.btn(codice) e AtlasScheda.pairBtn(a, b) per i pulsanti. */
(function () {
  const S = () => window.ATLAS_SCHEDE || {};
  const raw = (id) => String(id == null ? '' : id).replace(/^c:/, '');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const has = (id) => !!S()[raw(id)];
  const url = (id) => (has(id) ? S()[raw(id)].file : null);
  const core = () => window.AtlasCore;
  const info = (id) => { try { return core().analytics().courses[raw(id)] || null; } catch (e) { return null; } };
  const label = (id) => (info(id) && info(id).label) || raw(id);

  /* text: se dato, pulsante esteso con quel testo (pannello del corso); altrimenti la piccola icona «PDF» */
  function btn(id, text) {
    if (!has(id)) return '';
    const c = raw(id);
    return `<button type="button" class="scheda-btn${text ? ' big' : ''}" data-scheda="${esc(c)}" title="Open the course sheet (PDF): ${esc(label(c))}. Shift-click: open it as the second sheet, to compare" aria-label="Open the PDF course sheet of ${esc(label(c))}">${text ? esc(text) : 'PDF'}</button>`;
  }
  function pairBtn(a, b, text) {
    if (!has(a) || !has(b)) return '';
    return `<button type="button" class="scheda-btn big" data-scheda-pair="${esc(raw(a))}|${esc(raw(b))}" title="Open the two course sheets (PDF) side by side">${esc(text || 'Both sheets (PDF)')}</button>`;
  }

  /* corso con piu' concetti L1 in comune (Jaccard) con c, fra quelli che hanno un PDF */
  function mostSimilar(c) {
    const ia = info(c); const A = ia && ia.atoms ? new Set(ia.atoms) : null;
    let best = null, bs = -1;
    for (const o of Object.keys(S())) {
      if (o === c) continue;
      const io = info(o); let s = 0;
      if (A && io && io.atoms) { let k = 0; for (const x of io.atoms) if (A.has(x)) k++; s = k / (A.size + io.atoms.length - k || 1); }
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }

  let pane = null, cur = null, cur2 = null;
  const slotHTML = (s) => `
      <section class="sch-col" data-slot="${s ? 'b' : 'a'}"${s ? ' hidden' : ''}>
        <div class="sch-head"><div class="sch-title"><b id="sch-name${s}"></b><span id="sch-meta${s}" class="hint"></span></div>${s ? '<button type="button" id="sch-x-b" class="sch-x" aria-label="Close the second sheet" title="Close the second sheet">×</button>' : ''}</div>
        <div class="sch-bar">
          <select id="sch-sel${s}" aria-label="Choose a course"></select>
          <button type="button" id="sch-det${s}" class="ghost-btn small" title="Show the course details in Network Explorer">Details</button>
          <a id="sch-new${s}" class="ghost-btn small" target="_blank" rel="noopener" title="Open the PDF in a new browser tab">New tab ↗</a>
        </div>
        <iframe id="sch-frame${s}" title="Course sheet${s ? ' (second)' : ''}" loading="lazy"></iframe>
      </section>`;
  function build() {
    if (pane) return pane;
    pane = document.createElement('aside');
    pane.id = 'scheda'; pane.hidden = true; pane.setAttribute('aria-label', 'Course sheet (PDF)');
    pane.innerHTML = `
      <div class="sch-top"><b>Course sheet (PDF)</b>
        <span class="sch-top-r"><button type="button" id="sch-cmp" class="ghost-btn small" aria-pressed="false" title="Show a second sheet next to this one, to compare">Compare</button>
        <button type="button" id="sch-close" class="sch-x" aria-label="Close the course sheet">×</button></span></div>
      <div class="sch-cols">${slotHTML('')}${slotHTML('-b')}</div>
      <p class="hint sch-fb">If a sheet does not appear here, use «New tab». Shift-click on a PDF icon loads the second sheet.</p>`;
    document.body.appendChild(pane);
    pane.querySelector('#sch-close').addEventListener('click', close);
    pane.querySelector('#sch-cmp').addEventListener('click', () => { if (cur2) closeSecond(); else openSecond(); });
    pane.querySelector('#sch-x-b').addEventListener('click', closeSecond);
    for (const s of ['', '-b']) {
      pane.querySelector('#sch-sel' + s).addEventListener('change', (e) => (s ? openSecond(e.target.value) : open(e.target.value)));
      pane.querySelector('#sch-det' + s).addEventListener('click', () => { const c = s ? cur2 : cur; if (c && core()) core().focusNode('c:' + c); });
    }
    return pane;
  }
  function fill(s, c) {
    const sel = pane.querySelector('#sch-sel' + s);
    if (!sel.options.length) {
      const ids = Object.keys(S()).sort((a, b) => label(a).localeCompare(label(b), 'en'));
      sel.innerHTML = ids.map((x) => `<option value="${esc(x)}">${esc(label(x))}${info(x) ? ' · ' + esc(info(x).ciclo) : ''}</option>`).join('');
    }
    const i = info(c), f = S()[c].file;
    pane.querySelector('#sch-name' + s).textContent = label(c);
    pane.querySelector('#sch-meta' + s).textContent = i ? ` ${c} · ${i.ciclo} · ${i.ssd || '—'} · ${i.cfu == null ? '—' : i.cfu} CFU` : ` ${c}`;
    sel.value = c;
    pane.querySelector('#sch-new' + s).href = f;
    const fr = pane.querySelector('#sch-frame' + s);
    if (fr.getAttribute('data-c') !== c) { fr.setAttribute('data-c', c); fr.src = f + '#view=FitH'; }
  }
  function show() {
    pane.style.top = (document.querySelector('.top') || { offsetHeight: 56 }).offsetHeight + 'px';
    pane.hidden = false; document.body.classList.add('scheda-open');
    const two = !!cur2;
    document.body.classList.toggle('scheda-two', two);
    pane.querySelector('[data-slot="b"]').hidden = !two;
    const k = pane.querySelector('#sch-cmp'); k.setAttribute('aria-pressed', two ? 'true' : 'false'); k.textContent = two ? 'Single sheet' : 'Compare';
    const b = document.getElementById('scheda-btn'); if (b) b.setAttribute('aria-pressed', 'true');
  }
  function open(id) {
    const c = raw(id);
    if (!has(c)) return false;
    build(); cur = c; fill('', c);
    if (cur2) fill('-b', cur2);
    show(); return true;
  }
  function openSecond(id) {
    const c = raw(id || '');
    if (id && !has(c)) return false;
    build();
    if (!cur) { cur = id ? mostSimilar(c) : (Object.keys(S()).sort()[0]); fill('', cur); }
    cur2 = id ? c : mostSimilar(cur);
    if (cur2 === cur) cur2 = mostSimilar(cur);
    fill('-b', cur2); show(); return true;
  }
  function closeSecond() { if (!pane) return; cur2 = null; show(); }
  function openPair(a, b) {
    if (!has(a) || !has(b)) return false;
    build(); cur = raw(a); cur2 = raw(b); fill('', cur); fill('-b', cur2); show(); return true;
  }
  function close() {
    if (!pane) return;
    pane.hidden = true; document.body.classList.remove('scheda-open', 'scheda-two');
    const b = document.getElementById('scheda-btn'); if (b) b.setAttribute('aria-pressed', 'false');
  }
  const isOpen = () => !!pane && !pane.hidden;
  function toggle(fallback) { if (isOpen()) close(); else open(cur || fallback || Object.keys(S()).sort()[0]); }

  /* icona PDF accanto ai corsi: ascolta in fase di cattura, cosi' il clic non attiva anche la riga o il nodo che la contiene */
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-scheda], [data-scheda-pair]');
    if (!t) return;
    e.preventDefault(); e.stopPropagation();
    if (t.hasAttribute('data-scheda-pair')) { const [a, b] = t.getAttribute('data-scheda-pair').split('|'); openPair(a, b); return; }
    const c = t.getAttribute('data-scheda');
    if (e.shiftKey) openSecond(c); else open(c);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen() && !(e.target.matches && e.target.matches('input, select, textarea'))) { close(); e.stopImmediatePropagation(); }
  }, true);

  document.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('scheda-btn');
    if (b) {
      if (!Object.keys(S()).length) { b.hidden = true; return; }
      b.addEventListener('click', () => {
        const sel = core() && core().state && core().state.selected;
        toggle(sel && /^c:/.test(sel) && has(sel) ? sel : null);
      });
    }
    /* con il pannello aperto, selezionare un corso nella rete mostra la sua scheda (scheda A) */
    const hook = () => { if (core() && core().on) core().on('select', (id) => { if (isOpen() && id && /^c:/.test(id) && has(id)) open(id); }); };
    if (core()) hook(); else window.addEventListener('load', hook);
  });

  window.AtlasScheda = { has, url, btn, pairBtn, open, openSecond, openPair, close, toggle, isOpen, current: () => cur, second: () => cur2 };
})();
