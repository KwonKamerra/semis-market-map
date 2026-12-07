/* Semis Market Map: static, hash-routed views over window.SEMIS (built by scripts/build.py). */
(function () {
  'use strict';

  const main = document.getElementById('main');
  const D = window.SEMIS;

  if (!D) {
    main.innerHTML = `<div class="empty">No data bundle found. Run <code>python3 scripts/build.py</code> from the repo root, then reload.</div>`;
    return;
  }

  // ── Indexes ────────────────────────────────────────
  const FILING_COLS = [
    { key: '10-K', label: '10-K' },
    { key: '20-F', label: '20-F' },
    { key: 'None (not an SEC filer)', label: 'No SEC filing' },
  ];
  const layerById = Object.fromEntries(D.layers.map((l, i) => [l.id, { ...l, index: i }]));
  const companyById = Object.fromEntries(D.companies.map(c => [c.id, c]));
  const notesByCompany = {};
  D.notes.forEach(n => (notesByCompany[n.company] = notesByCompany[n.company] || []).push(n));
  const isRead = id => (notesByCompany[id] || []).length > 0;

  // Companies placed in a layer/subsegment, primary placement first, then also_in.
  function companiesIn(layerId, subId) {
    const key = `${layerId}/${subId}`;
    const primary = D.companies.filter(c => c.layer === layerId && c.subsegment === subId);
    const extra = D.companies.filter(c => (c.also_in || []).includes(key));
    return { primary, extra };
  }
  const layerCompanies = layerId => D.companies.filter(c => c.layer === layerId);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
  const isSecFiler = c => c.filing === '10-K' || c.filing === '20-F';
  const edgarUrl = c => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(c.ticker)}&type=${encodeURIComponent(c.filing)}&dateb=&owner=include&count=40`;
  const subName = (layerId, subId) => (layerById[layerId]?.subsegments.find(s => s.id === subId) || {}).name || subId;

  function chip(c, opts = {}) {
    const read = isRead(c.id);
    const title = read ? `${notesByCompany[c.id].length} note(s)` : 'Not read yet';
    return `<a class="chip" href="#/company/${c.id}" title="${title}"${opts.color ? ` style="--c:${opts.color}"` : ''}>
      <span class="dot${read ? ' read' : ''}"></span>${esc(c.name)}${opts.ticker === false ? '' : ` <span class="tk">${esc(c.ticker)}</span>`}${opts.also ? ' <span class="tk">(also)</span>' : ''}</a>`;
  }

  function noteRows(notes) {
    if (!notes.length) return '';
    return `<div class="note-list">${notes.map(n => {
      const c = companyById[n.company];
      return `<a class="note-row" href="#/note/${encodeURIComponent(n.slug)}">
        <span class="note-date">${esc(n.date_read)}</span>
        <span class="note-co">${esc(c ? c.name : n.company)}</span>
        <span class="note-doc">${esc(n.doc)}</span>
        <span class="note-title-col">${esc(n.title)}</span>
      </a>`;
    }).join('')}</div>`;
  }

  const howToLog = `To log a filing, copy <code>notes/_template.md</code> to <code>notes/YYYY-MM-DD-&lt;company-id&gt;-&lt;doc&gt;.md</code>, fill it in, and run <code>python3 scripts/build.py</code>. Or give your raw notes to Claude and have it write the file.`;

  // ── Views ──────────────────────────────────────────
  function viewHome() {
    const readCount = new Set(D.notes.map(n => n.company)).size;
    const layers = D.layers.map(l => {
      const cos = layerCompanies(l.id);
      const read = cos.filter(c => isRead(c.id)).length;
      return `<a class="layer-card" href="#/layer/${l.id}" style="--c:${l.color}">
        <span class="layer-num">${l.num}</span>
        <span><div class="layer-name">${esc(l.name)}</div><div class="layer-tag">${esc(l.tagline)}</div></span>
        <span class="layer-cov">${read}/${cos.length} read</span>
        <span class="arrow">→</span>
      </a>`;
    }).join('');
    return `
      <section class="hero">
        <div class="eyebrow">Semiconductor value chain</div>
        <h1>How a chip gets designed, built and sold: six layers, the companies in each, and what I've read about them.</h1>
        <div class="pill"><span>${D.companies.length} companies</span><span>·</span><span>${D.layers.length} layers</span><span>·</span><span>${plural(D.notes.length, 'filing')} logged</span><span>·</span><span>${plural(readCount, 'company', 'companies')} covered</span></div>
        <p class="lede">Design tools and IP (1) feed the chip companies (2), which depend on equipment and materials (3), foundries (4) and packaging (5) to produce chips sold into end markets (6). Demand flows the other way: end-market capex sets orders for everything upstream.</p>
      </section>
      <div class="section-label">The value chain · click a layer</div>
      <div class="layer-list">${layers}</div>
      <div class="section-label">Recent reading</div>
      ${D.notes.length ? noteRows(D.notes.slice(0, 6)) : `<div class="empty">No filings logged yet. ${howToLog}</div>`}
    `;
  }

  function viewLayer(id) {
    const l = layerById[id];
    if (!l) return viewMissing();
    const subs = l.subsegments.map(s => {
      const { primary, extra } = companiesIn(l.id, s.id);
      const chips = primary.map(c => chip(c)).join('') + extra.map(c => chip(c, { also: true })).join('')
        + (s.others || []).map(o => `<span class="chip other">${esc(o)}</span>`).join('');
      return `<div class="card"><h3>${esc(s.name)}</h3><p>${esc(s.desc)}</p><div class="chips">${chips}</div></div>`;
    }).join('');
    const dyn = l.dynamics.map(d => `<div class="card"><h3>${esc(d.title)}</h3><p>${esc(d.desc)}</p></div>`).join('');
    const layerNotes = D.notes.filter(n => companyById[n.company]?.layer === l.id);
    const prev = D.layers[l.index - 1], next = D.layers[l.index + 1];
    return `
      <a class="back" href="#/">← Map</a>
      <div style="--c:${l.color}">
        <div class="eyebrow" style="color:${l.color}">Layer ${l.index + 1} of ${D.layers.length}</div>
        <h1 class="layer-title">${esc(l.name)}</h1>
        <p class="lede">${esc(l.description)}</p>
        <div class="connects">
          <div class="box"><div class="box-label">Upstream: what it depends on</div><p>${esc(l.connects.upstream)}</p></div>
          <div class="box"><div class="box-label">Downstream: who it sells to</div><p>${esc(l.connects.downstream)}</p></div>
        </div>
        <div class="section-label">Sub-segments</div>
        <div class="cards">${subs}</div>
        <div class="legend"><span><i class="dot read"></i>Filing logged</span><span><i class="dot"></i>Not read yet</span><span>(also) = primary home is another layer</span><span>Dashed = not tracked yet</span></div>
        <div class="section-label">Dynamics</div>
        <div class="cards">${dyn}</div>
        <div class="section-label">My view</div>
        ${l.view ? `<div class="view-box">${esc(l.view)}</div>`
          : `<div class="view-box blank">Not written yet. Write this after reading two or three filings in this layer: what's attractive, what's priced in, and what would change your mind. (Edit <code>view</code> for this layer in data/layers.json.)</div>`}
        <div class="section-label">Notes in this layer</div>
        ${layerNotes.length ? noteRows(layerNotes) : `<div class="empty">Nothing logged in this layer yet.</div>`}
        <div class="pager">
          <span>${prev ? `<a href="#/layer/${prev.id}">← ${esc(prev.name)}</a>` : ''}</span>
          <span>${next ? `<a href="#/layer/${next.id}">${esc(next.name)} →</a>` : ''}</span>
        </div>
      </div>`;
  }

  const gridState = { q: '', layer: 'all' };

  function viewCompanies() {
    const filters = [`<button class="filter${gridState.layer === 'all' ? ' on' : ''}" data-layer="all">All</button>`]
      .concat(D.layers.map(l => `<button class="filter${gridState.layer === l.id ? ' on' : ''}" data-layer="${l.id}" style="--c:${l.color}">${esc(l.name)}</button>`)).join('');
    return `
      <div class="eyebrow">Companies</div>
      <div class="toolbar">
        <div class="filters">${filters}</div>
        <input class="search" id="coSearch" placeholder="Search name or ticker…" value="${esc(gridState.q)}" autocomplete="off">
      </div>
      <table class="grid">
        <thead><tr><th>Sub-segment</th>${FILING_COLS.map(f => `<th>${f.label}</th>`).join('')}</tr></thead>
        <tbody id="gridBody">${gridRows()}</tbody>
      </table>
      <div class="legend"><span><i class="dot read"></i>Filing logged</span><span><i class="dot"></i>Not read yet</span><span>Columns show which annual report each company files with the SEC</span></div>`;
  }

  function gridRows() {
    const q = gridState.q.trim().toLowerCase();
    const match = c => !q || c.name.toLowerCase().includes(q) || c.ticker.toLowerCase().includes(q);
    let html = '';
    D.layers.forEach(l => {
      if (gridState.layer !== 'all' && gridState.layer !== l.id) return;
      let rows = '';
      l.subsegments.forEach(s => {
        const cos = D.companies.filter(c => c.layer === l.id && c.subsegment === s.id && match(c));
        if (q && !cos.length) return;
        const cells = FILING_COLS.map(f => {
          const inCol = cos.filter(c => c.filing === f.key);
          return `<td>${inCol.length ? `<div class="chips">${inCol.map(c => chip(c, { color: l.color })).join('')}</div>` : '<span class="dash">-</span>'}</td>`;
        }).join('');
        const read = cos.filter(c => isRead(c.id)).length;
        rows += `<tr><td><div class="sub-name">${esc(s.name)}</div><div class="sub-count">${cos.length} cos · ${read} read</div></td>${cells}</tr>`;
      });
      if (rows) html += `<tr class="layer-head" style="--c:${l.color}"><td colspan="${FILING_COLS.length + 1}"><a href="#/layer/${l.id}">${l.num} · ${esc(l.name)} →</a></td></tr>${rows}`;
    });
    return html || `<tr><td colspan="${FILING_COLS.length + 1}" class="muted">No companies match “${esc(gridState.q)}”.</td></tr>`;
  }

  function bindCompanies() {
    const input = document.getElementById('coSearch');
    input.addEventListener('input', () => {
      gridState.q = input.value;
      document.getElementById('gridBody').innerHTML = gridRows();
    });
    main.querySelectorAll('.filter').forEach(b => b.addEventListener('click', () => {
      gridState.layer = b.dataset.layer;
      render();
    }));
  }

  function viewCompany(id) {
    const c = companyById[id];
    if (!c) return viewMissing();
    const l = layerById[c.layer];
    const notes = notesByCompany[c.id] || [];
    const also = (c.also_in || []).map(k => {
      const [lid, sid] = k.split('/');
      return `<a class="ext" href="#/layer/${lid}">${esc(layerById[lid].name)}: ${esc(subName(lid, sid))}</a>`;
    }).join('<br>') || '<span class="muted">-</span>';
    const filing = isSecFiler(c)
      ? `<a class="ext" href="${edgarUrl(c)}" target="_blank" rel="noopener">${esc(c.filing)} on EDGAR ↗</a>`
      : `${esc(c.filing)}<br><span class="muted">Read the annual report on its investor-relations site.</span>`;
    const watch = (c.watch || []).map(w => `<div class="watch"><div class="watch-date">${esc(w.date)}</div><p>${esc(w.text)}</p><a href="${esc(w.source)}" target="_blank" rel="noopener">Source ↗</a></div>`).join('');
    const deals = (c.deals || []).slice().sort((a, b) => b.year - a.year)
      .map(d => `<tr><td>${d.year}</td><td>${esc(d.deal)}</td><td class="deal-src">${d.source ? `<a href="${esc(d.source)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</td><td style="text-align:right"><span class="status ${esc(d.status)}">${esc(d.status)}</span></td></tr>`).join('');
    const sources = (c.sources || []).map(s => `<li><a class="ext" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)} ↗</a></li>`).join('');
    return `
      <a class="back" href="#/layer/${l.id}">← ${esc(l.name)}</a>
      <div class="eyebrow" style="color:${l.color}">${esc(l.name)} · ${esc(subName(l.id, c.subsegment))}</div>
      <h1 class="co-title">${esc(c.name)}</h1>
      <div class="co-meta">${esc(c.ticker)} · ${esc(c.exchange)} · ${esc(c.hq)}</div>
      <div class="facts">
        <div class="fact"><div class="fact-k">Annual report</div><div class="fact-v">${filing}</div></div>
        <div class="fact"><div class="fact-k">Fiscal year ends</div><div class="fact-v">${esc(c.fye)}</div></div>
        <div class="fact"><div class="fact-k">Model</div><div class="fact-v">${esc(c.model)}</div></div>
        <div class="fact"><div class="fact-k">Also appears in</div><div class="fact-v">${also}</div></div>
      </div>
      <div class="section-label">What it does</div>
      <div class="prose"><p>${esc(c.what)}</p></div>
      <div class="section-label">Why it matters</div>
      <div class="prose"><p>${esc(c.why)}</p></div>
      ${watch ? `<div class="section-label">Watch</div>${watch}` : ''}
      <div class="section-label">Selected deals</div>
      ${deals ? `<table class="deals">${deals}</table>` : '<div class="empty">No major deals recorded yet.</div>'}
      <div class="section-label">My notes</div>
      ${notes.length ? noteRows(notes) : `<div class="empty">Not read yet. ${howToLog}</div>`}
      <div class="section-label">Sources</div>
      ${sources ? `<ul class="sources">${sources}</ul>` : '<div class="empty">No sources recorded for this entry yet.</div>'}`;
  }

  function viewLog() {
    const cov = D.layers.map(l => {
      const cos = layerCompanies(l.id);
      const read = cos.filter(c => isRead(c.id)).length;
      const pct = cos.length ? Math.round((read / cos.length) * 100) : 0;
      return `<a class="cov" href="#/layer/${l.id}" style="--c:${l.color}"><div class="cov-name">${esc(l.name)}</div><div class="bar"><i style="width:${pct}%"></i></div><div class="cov-n">${read} of ${cos.length} companies read</div></a>`;
    }).join('');
    return `
      <div class="eyebrow">Reading log</div>
      <h1 class="co-title">${plural(D.notes.length, 'filing')} logged</h1>
      <div class="section-label">Coverage by layer</div>
      <div class="coverage">${cov}</div>
      <div class="section-label">All notes, newest first</div>
      ${D.notes.length ? noteRows(D.notes) : `<div class="empty">${howToLog}</div>`}`;
  }

  function viewNote(slug) {
    const n = D.notes.find(x => x.slug === slug);
    if (!n) return viewMissing();
    const c = companyById[n.company];
    let body;
    if (window.marked && window.DOMPurify) body = DOMPurify.sanitize(marked.parse(n.body));
    else body = `<pre>${esc(n.body)}</pre>`;
    return `
      <a class="back" href="#/log">← Reading log</a>
      <div class="eyebrow">${esc(n.doc)}${n.period ? ` · ${esc(n.period)}` : ''} · read ${esc(n.date_read)}</div>
      <h1 class="co-title">${esc(n.title)}</h1>
      <div class="co-meta"><a class="ext" href="#/company/${c.id}">${esc(c.name)} (${esc(c.ticker)})</a>${n.source ? ` · <a class="ext" href="${esc(n.source)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</div>
      <div class="note-body">${body}</div>`;
  }

  function viewMissing() {
    return `<a class="back" href="#/">← Map</a><div class="empty">Nothing here. The link may point to a company, layer or note that no longer exists.</div>`;
  }

  // ── Router ─────────────────────────────────────────
  function render() {
    const [, route = '', arg = ''] = (location.hash || '#/').split('/');
    const id = decodeURIComponent(arg);
    let html, nav = 'map', wide = false;
    switch (route) {
      case '': html = viewHome(); break;
      case 'layer': html = viewLayer(id); break;
      case 'companies': html = viewCompanies(); nav = 'companies'; wide = true; break;
      case 'company': html = viewCompany(id); nav = 'companies'; break;
      case 'log': html = viewLog(); nav = 'log'; break;
      case 'note': html = viewNote(id); nav = 'log'; break;
      default: html = viewMissing();
    }
    main.className = wide ? 'wide' : '';
    main.innerHTML = html;
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
    if (route === 'companies') bindCompanies();
  }

  document.getElementById('builtAt').textContent = `Built ${D.built_at}`;
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  render();
})();
