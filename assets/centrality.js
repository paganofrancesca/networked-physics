/* Centralita' del nodo selezionato nella rete: grado, grado pesato, betweenness, closeness, PageRank (e coefficiente di clustering
   nella proiezione fra corsi), con la posizione del nodo fra i nodi dello stesso tipo.
   Calcolo nel browser sul grafo mostrato (livello, metodologia e proiezione correnti), con TUTTI i legami del livello: i filtri
   non lo cambiano. I cammini minimi contano i passi (non pesati), come la betweenness gia' presente nei dati. Niente valori inventati:
   dove una misura non ha senso (clustering in un grafo bipartito) la riga dice «n/a». */
(function () {
  const C = () => window.AtlasCore;
  const cache = { key: null, res: null };

  /* graph: grafo graphology; weightAttr: attributo del legame usato come peso */
  function compute(graph, weightAttr) {
    const ids = graph.nodes(), n = ids.length, idx = new Map(ids.map((id, i) => [id, i]));
    const deg = new Int32Array(n), str = new Float64Array(n);
    const E = [];
    graph.forEachEdge((k, a, s, t) => {
      const i = idx.get(s), j = idx.get(t); if (i === j) return;
      const w = typeof a[weightAttr] === 'number' ? a[weightAttr] : 1;
      E.push([i, j, w]); deg[i]++; deg[j]++; str[i] += w; str[j] += w;
    });
    const off = new Int32Array(n + 1); for (let i = 0; i < n; i++) off[i + 1] = off[i] + deg[i];
    const adj = new Int32Array(off[n]), fill = off.slice(0, n);
    for (const [i, j] of E) { adj[fill[i]++] = j; adj[fill[j]++] = i; }
    const bc = new Float64Array(n), clo = new Float64Array(n), comp = new Int32Array(n);
    const dist = new Int32Array(n), sigma = new Float64Array(n), delta = new Float64Array(n), Q = new Int32Array(n);
    for (let s = 0; s < n; s++) {
      dist.fill(-1); sigma.fill(0); delta.fill(0);
      let head = 0, tail = 0, sumD = 0; Q[tail++] = s; dist[s] = 0; sigma[s] = 1;
      while (head < tail) {
        const v = Q[head++]; sumD += dist[v];
        for (let e = off[v]; e < off[v + 1]; e++) {
          const w = adj[e];
          if (dist[w] < 0) { dist[w] = dist[v] + 1; Q[tail++] = w; }
          if (dist[w] === dist[v] + 1) sigma[w] += sigma[v];
        }
      }
      comp[s] = tail;
      clo[s] = tail > 1 && n > 1 ? ((tail - 1) / (n - 1)) * ((tail - 1) / sumD) : 0;      /* Wasserman-Faust: ok anche con piu' componenti */
      for (let q = tail - 1; q > 0; q--) {
        const w = Q[q];
        for (let e = off[w]; e < off[w + 1]; e++) {
          const v = adj[e];
          if (dist[v] === dist[w] - 1) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w]);
        }
        bc[w] += delta[w];
      }
    }
    const norm = n > 2 ? 1 / ((n - 1) * (n - 2)) : 0;               /* ogni coppia e' contata due volte: stessa normalizzazione dei dati */
    for (let i = 0; i < n; i++) bc[i] *= norm;
    /* PageRank (smorzamento 0,85) sul grafo non orientato */
    let pr = new Float64Array(n).fill(1 / n), nx = new Float64Array(n);
    for (let it = 0; it < 200; it++) {
      let dang = 0; for (let i = 0; i < n; i++) if (!deg[i]) dang += pr[i];
      nx.fill((1 - 0.85) / n + (0.85 * dang) / n);
      for (let i = 0; i < n; i++) if (deg[i]) { const share = (0.85 * pr[i]) / deg[i]; for (let e = off[i]; e < off[i + 1]; e++) nx[adj[e]] += share; }
      let diff = 0; for (let i = 0; i < n; i++) diff += Math.abs(nx[i] - pr[i]);
      [pr, nx] = [nx, pr]; if (diff < 1e-12) break;
    }
    /* clustering: triangoli fra i vicini (solo se il grafo non e' bipartito) */
    const sets = null; let cc = null;
    cc = new Float64Array(n);
    const nb = (i) => adj.subarray(off[i], off[i + 1]);
    for (let i = 0; i < n; i++) {
      const k = deg[i]; if (k < 2) continue;
      const mine = new Set(nb(i)); let tri = 0;
      for (const j of nb(i)) for (const l of nb(j)) if (l > j && mine.has(l)) tri++;
      cc[i] = (2 * tri) / (k * (k - 1));
    }
    return { ids, idx, n, m: E.length, deg, str, bc, clo, pr, cc, comp };
  }

  function result() {
    const c = C(), g = c.graph(), s = c.state;
    const weightAttr = s.projection === 'mono' ? 'value' : 'n_atoms';
    const key = [s.level, s.method, s.projection, s.simMeasure, s.simMin, g.order, g.size].join('|');
    if (cache.key !== key) { cache.res = compute(g, weightAttr); cache.key = key; cache.res.weightAttr = weightAttr; }
    return cache.res;
  }

  const fmtN = (x, d) => (Number.isInteger(x) ? c().fmt(x) : x.toFixed(d));
  const c = () => C();
  /* posizione fra i nodi dello stesso tipo: 1 + numero di nodi con valore strettamente maggiore */
  function rankOf(R, arr, group, i) {
    let gt = 0, N = 0;
    for (let j = 0; j < R.n; j++) { if (group[j] !== group[i]) continue; N++; if (arr[j] > arr[i] + 1e-12 * Math.max(1, Math.abs(arr[i]))) gt++; }
    return { rank: gt + 1, N };
  }

  function rows(id) {
    const core = C(), g = core.graph(), R = result(), i = R.idx.get(id);
    if (i === undefined) return null;
    const isCourse = (x) => g.getNodeAttribute(R.ids[x], 'kind') === 'course';
    const group = Array.from({ length: R.n }, (_, x) => (isCourse(x) ? 1 : 0));
    const mono = core.state.projection === 'mono';
    const noun = isCourse(i) ? 'courses' : (core.state.level === 'L1' ? 'concepts' : core.unitNoun(core.genOf(core.state.level), 2));
    const M = [
      ['Degree', R.deg, 0, 'Number of links of the node in the graph shown (all links at this level, filters ignored).'],
      [mono ? 'Strength' : 'Weighted degree', R.str, 2, mono ? 'Sum of the similarity values of its links (the measure and threshold chosen in the filters).' : 'Sum of the weights of its links: each link counts the atomic concepts it stands for.'],
      ['Betweenness', R.bc, 4, 'Share of shortest paths between other node pairs that pass through this node (0–1, normalised). High: it connects parts of the graph that would otherwise be far apart.'],
      ['Closeness', R.clo, 3, 'Inverse of the mean distance (in links) to the nodes it can reach, scaled by the fraction it reaches. High: it is close to everything.'],
      ['PageRank', R.pr, 4, 'Importance from a random walk along the links (damping 0.85): high when linked to many nodes, especially important ones.'],
    ];
    if (mono) M.push(['Clustering', R.cc, 3, 'Fraction of pairs of its neighbours that are also linked to each other.']);
    return { noun, N: group.reduce((a, b) => a + (b === group[i] ? 1 : 0), 0), comp: R.comp[i], total: R.n, links: R.m, mono,
      list: M.map(([label, arr, d, tip]) => ({ label, v: arr[i], d, tip, ...rankOf(R, arr, group, i) })) };
  }

  function html(id) {
    const r = rows(id);
    if (!r) return '';
    const esc = C().esc;
    const body = r.list.map((x) => {
      const p = Math.max(2, Math.round(100 * (1 - (x.rank - 1) / Math.max(1, x.N - 1))));
      return `<div class="cn-row" title="${esc(x.tip)}" style="--p:${x.N > 1 ? p : 100}%"><span class="cn-k">${esc(x.label)}</span><span class="cn-v">${esc(fmtN(x.v, x.d))}</span><span class="cn-r">#${x.rank}<span class="hint"> of ${C().fmt(x.N)}</span></span></div>`;
    }).join('');
    return `<h3 class="sec">Centrality</h3><div class="cn">${body}</div>
      <p class="hint cn-note">Rank among the ${esc(C().fmt(r.N))} ${esc(r.noun)} of this graph (#1 = highest). Computed on all ${esc(C().fmt(r.links))} links of ${esc(C().levelShort(C().state.level))}${r.mono ? ' in the course projection' : ''}, filters ignored; paths count steps, not weights. ${r.comp < r.total ? `Connected to ${C().fmt(r.comp)} of ${C().fmt(r.total)} nodes.` : ''} Hover a row for its meaning.</p>`;
  }

  /* inserisce la sezione dopo la prima griglia di dati del pannello dei dettagli */
  function attach(id) {
    const body = document.getElementById('det-body'); if (!body) return;
    const old = body.querySelector('.cn-wrap'); if (old) old.remove();
    let h = '';
    try { h = html(id); } catch (e) { h = ''; }
    if (!h) return;
    const wrap = document.createElement('div'); wrap.className = 'cn-wrap'; wrap.innerHTML = h;
    const kv = body.querySelector('.kv');
    if (kv && kv.nextSibling) kv.parentNode.insertBefore(wrap, kv.nextSibling); else body.appendChild(wrap);
  }

  window.AtlasCentrality = { compute, result, rows, attach };
})();
