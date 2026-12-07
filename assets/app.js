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
    { key: 'Private', label: 'Private' },
  ];

  // Per-browser preferences. localStorage can be blocked; then state lasts until reload.
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ } },
  };
  const PREF_PRIVATE = 'semis.showPrivate';
  const PREF_READ = 'semis.readingDone';
  let showPrivate = store.get(PREF_PRIVATE, false) === true;
  const isPrivate = c => c.filing === 'Private';
  const visible = c => showPrivate || !isPrivate(c);
  const visibleCompanies = () => D.companies.filter(visible);
  const filingCols = () => FILING_COLS.filter(f => f.key !== 'Private' || showPrivate);
  const layerById = Object.fromEntries(D.layers.map((l, i) => [l.id, { ...l, index: i }]));
  const companyById = Object.fromEntries(D.companies.map(c => [c.id, c]));
  const notesByCompany = {};
  D.notes.forEach(n => (notesByCompany[n.company] = notesByCompany[n.company] || []).push(n));
  const isRead = id => (notesByCompany[id] || []).length > 0;

  // Companies placed in a layer/subsegment, primary placement first, then also_in.
  function companiesIn(layerId, subId) {
    const key = `${layerId}/${subId}`;
    const primary = visibleCompanies().filter(c => c.layer === layerId && c.subsegment === subId);
    const extra = visibleCompanies().filter(c => (c.also_in || []).includes(key));
    return { primary, extra };
  }
  const layerCompanies = layerId => visibleCompanies().filter(c => c.layer === layerId);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
  const isSecFiler = c => c.filing === '10-K' || c.filing === '20-F';
  const edgarUrl = c => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(c.ticker)}&type=${encodeURIComponent(c.filing)}&dateb=&owner=include&count=40`;
  const subName = (layerId, subId) => (layerById[layerId]?.subsegments.find(s => s.id === subId) || {}).name || subId;

  function chip(c, opts = {}) {
    const read = isRead(c.id);
    const title = read ? `${notesByCompany[c.id].length} note(s)` : 'Not read yet';
    return `<a class="chip" href="#/company/${c.id}" title="${title}"${opts.color ? ` style="--c:${opts.color}"` : ''}>
      <span class="dot${read ? ' read' : ''}"></span>${esc(c.name)}${opts.ticker === false || !c.ticker ? '' : ` <span class="tk">${esc(c.ticker)}</span>`}${isPrivate(c) ? ' <span class="badge-private">Private</span>' : ''}${opts.also ? ' <span class="tk">(also)</span>' : ''}</a>`;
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

  function privateToggle() {
    const n = D.companies.filter(isPrivate).length;
    return `<label class="toggle"><input type="checkbox" id="privToggle"${showPrivate ? ' checked' : ''}> Show private companies <span class="muted">(${n})</span></label>`;
  }
  function bindPrivateToggle() {
    const t = document.getElementById('privToggle');
    if (t) t.addEventListener('change', () => { showPrivate = t.checked; store.set(PREF_PRIVATE, showPrivate); render(); });
  }

  // ── Reading queue (data/reading.json) ──────────────
  // Read state lives in the repo (data/read.json): bundled at build time, and live through
  // scripts/serve.py when it's running. Without the server, ticks are kept in this browser
  // and moved into the repo the next time the page is opened through serve.py.
  const R = D.reading || { items: [] };
  const repoRead = Object.assign({}, D.read || {});
  let localRead = store.get(PREF_READ, {});
  if (!localRead || typeof localRead !== 'object') localRead = {};
  let api = 'checking'; // 'checking' | 'on' | 'off'
  let showReadList = false;
  const today = () => new Date().toISOString().slice(0, 10);
  // A note on the same company, doc and period also counts as reading the item.
  const noteMatches = it => !!it.company && D.notes.some(n =>
    n.company === it.company && (n.doc || '').toLowerCase() === it.doc.toLowerCase() && (n.period || '') === (it.period || ''));
  const itemRead = it => !!(repoRead[it.id] || localRead[it.id]) || noteMatches(it);

  function setRepoRead(read) {
    Object.keys(repoRead).forEach(k => delete repoRead[k]);
    Object.assign(repoRead, read || {});
  }

  async function postRead(id, read) {
    const res = await fetch('api/read', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, read }) });
    if (!res.ok) throw new Error(`save failed: ${res.status}`);
    setRepoRead((await res.json()).read);
  }

  async function connectApi() {
    if (!/^https?:$/.test(location.protocol)) { api = 'off'; return; }
    try {
      const res = await fetch('api/read', { cache: 'no-store' });
      if (!res.ok) throw new Error(`status ${res.status}`);
      setRepoRead((await res.json()).read);
      api = 'on';
      for (const id of Object.keys(localRead)) if (!repoRead[id]) await postRead(id, true);
      localRead = {};
      store.set(PREF_READ, localRead);
    } catch (e) {
      api = 'off';
    }
  }

  async function setRead(id, read) {
    if (api === 'on') {
      try { await postRead(id, read); return; } catch (e) { api = 'off'; }
    }
    if (read) localRead[id] = today(); else delete localRead[id];
    store.set(PREF_READ, localRead);
  }

  function readingPanel() {
    const items = R.items || [];
    if (!items.length) return '';
    const read = items.filter(itemRead);
    const next = items.filter(it => !itemRead(it)).slice(0, 3);
    const rows = next.map((it, i) => {
      const co = it.company && companyById[it.company];
      const meta = [co ? `<a class="ext" href="#/company/${co.id}">${esc(co.name)}</a>` : '', it.filed ? `Filed ${esc(it.filed)}` : ''].filter(Boolean).join(' · ');
      return `<li class="rq-item">
        <input type="checkbox" class="rq-check" data-read="${esc(it.id)}" aria-label="Mark ${esc(it.title)} as read">
        <span class="rq-num">${i + 1}</span>
        <div class="rq-body">
          <a class="rq-title" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)} ↗</a>
          ${meta ? `<div class="rq-meta">${meta}</div>` : ''}
          <p class="rq-why">${esc(it.why)}</p>
        </div>
      </li>`;
    }).join('');
    const readRow = it => {
      const when = repoRead[it.id] || localRead[it.id];
      let action;
      if (localRead[it.id] || (repoRead[it.id] && api === 'on')) action = `<button class="rq-link" data-undo="${esc(it.id)}">Undo</button>`;
      else if (repoRead[it.id]) action = '<span class="muted">saved in repo</span>';
      else action = '<span class="muted">read via note</span>';
      return `<li><span>${esc(it.title)}</span><span class="rq-read-right">${typeof when === 'string' ? `<span class="muted">${esc(when)}</span>` : ''}${action}</span></li>`;
    };
    const readList = showReadList && read.length ? `<ul class="rq-read">${read.map(readRow).join('')}</ul>` : '';
    const saving = api === 'on' ? '<span class="rq-saved">Saved to repo</span>'
      : api === 'off' ? '<span class="rq-local">Saving in this browser only. Open the site with <code>python3 scripts/serve.py</code> to save ticks to the repo.</span>' : '';
    return `<section class="rq" id="readingQueue">
      <div class="eyebrow">Next to read</div>
      ${rows ? `<ol class="rq-list">${rows}</ol>` : '<div class="rq-done">All caught up. New items appear as research updates the list.</div>'}
      <div class="rq-foot"><span>${read.length} of ${items.length} read${R.updated ? ` · list updated ${esc(R.updated)}` : ''}</span>${read.length ? `<button class="rq-link" id="rqShowRead">${showReadList ? 'Hide read' : 'Show read'}</button>` : ''}</div>
      ${readList}
      ${saving ? `<div class="rq-status">${saving}</div>` : ''}
    </section>`;
  }

  function refreshReading() {
    const el = document.getElementById('readingQueue');
    if (!el) return;
    el.outerHTML = readingPanel();
    bindReading();
  }

  function bindReading() {
    const el = document.getElementById('readingQueue');
    if (!el) return;
    const act = (control, id, read) => { control.disabled = true; setRead(id, read).then(refreshReading); };
    el.querySelectorAll('[data-read]').forEach(cb => cb.addEventListener('change', () => act(cb, cb.dataset.read, true)));
    el.querySelectorAll('[data-undo]').forEach(b => b.addEventListener('click', () => act(b, b.dataset.undo, false)));
    const t = document.getElementById('rqShowRead');
    if (t) t.addEventListener('click', () => { showReadList = !showReadList; refreshReading(); });
  }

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
      ${readingPanel()}
      <section class="hero">
        <div class="eyebrow">Semiconductor value chain</div>
        <h1>How a chip gets designed, built and sold: six layers, the companies in each, and what I've read about them.</h1>
        <div class="pill"><span>${visibleCompanies().length} companies</span><span>·</span><span>${D.layers.length} layers</span><span>·</span><span>${plural(D.notes.length, 'filing')} logged</span><span>·</span><span>${plural(readCount, 'company', 'companies')} covered</span></div>
        <p class="lede">Design tools and IP (1) feed the chip companies (2), which depend on equipment and materials (3), foundries (4) and packaging (5) to produce chips sold into end markets (6). Demand flows the other way: end-market capex sets orders for everything upstream.</p>
      </section>
      <div class="label-row"><div class="section-label">The value chain · click a layer</div>${privateToggle()}</div>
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
        <div class="label-row"><div class="section-label">Sub-segments</div>${privateToggle()}</div>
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
        <div class="toolbar-right">${privateToggle()}<input class="search" id="coSearch" placeholder="Search name or ticker…" value="${esc(gridState.q)}" autocomplete="off"></div>
      </div>
      <table class="grid">
        <thead><tr><th>Sub-segment</th>${filingCols().map(f => `<th>${f.label}</th>`).join('')}</tr></thead>
        <tbody id="gridBody">${gridRows()}</tbody>
      </table>
      <div class="legend"><span><i class="dot read"></i>Filing logged</span><span><i class="dot"></i>Not read yet</span><span>Columns show which annual report each company files with the SEC</span></div>`;
  }

  function gridRows() {
    const q = gridState.q.trim().toLowerCase();
    const match = c => visible(c) && (!q || c.name.toLowerCase().includes(q) || (c.ticker || '').toLowerCase().includes(q));
    let html = '';
    D.layers.forEach(l => {
      if (gridState.layer !== 'all' && gridState.layer !== l.id) return;
      let rows = '';
      l.subsegments.forEach(s => {
        const cos = D.companies.filter(c => c.layer === l.id && c.subsegment === s.id && match(c));
        if (q && !cos.length) return;
        const cells = filingCols().map(f => {
          const inCol = cos.filter(c => c.filing === f.key);
          return `<td>${inCol.length ? `<div class="chips">${inCol.map(c => chip(c, { color: l.color })).join('')}</div>` : '<span class="dash">-</span>'}</td>`;
        }).join('');
        const read = cos.filter(c => isRead(c.id)).length;
        rows += `<tr><td><div class="sub-name">${esc(s.name)}</div><div class="sub-count">${cos.length} cos · ${read} read</div></td>${cells}</tr>`;
      });
      if (rows) html += `<tr class="layer-head" style="--c:${l.color}"><td colspan="${filingCols().length + 1}"><a href="#/layer/${l.id}">${l.num} · ${esc(l.name)} →</a></td></tr>${rows}`;
    });
    return html || `<tr><td colspan="${filingCols().length + 1}" class="muted">No companies match “${esc(gridState.q)}”.</td></tr>`;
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
    let filing;
    if (isSecFiler(c)) filing = `<a class="ext" href="${edgarUrl(c)}" target="_blank" rel="noopener">${esc(c.filing)} on EDGAR ↗</a>`;
    else if (isPrivate(c)) filing = `Private<br><span class="muted">No public filings.</span>`;
    else filing = `${esc(c.filing)}<br><span class="muted">Read the annual report on its investor-relations site.</span>`;
    const watch = (c.watch || []).map(w => `<div class="watch"><div class="watch-date">${esc(w.date)}</div><p>${esc(w.text)}</p><a href="${esc(w.source)}" target="_blank" rel="noopener">Source ↗</a></div>`).join('');
    const deals = (c.deals || []).slice().sort((a, b) => b.year - a.year)
      .map(d => `<tr><td>${d.year}</td><td>${esc(d.deal)}</td><td class="deal-src">${d.source ? `<a href="${esc(d.source)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</td><td style="text-align:right"><span class="status ${esc(d.status)}">${esc(d.status)}</span></td></tr>`).join('');
    const sources = (c.sources || []).map(s => `<li><a class="ext" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)} ↗</a></li>`).join('');
    return `
      <a class="back" href="#/layer/${l.id}">← ${esc(l.name)}</a>
      <div class="eyebrow" style="color:${l.color}">${esc(l.name)} · ${esc(subName(l.id, c.subsegment))}</div>
      <h1 class="co-title">${esc(c.name)}${isPrivate(c) ? ' <span class="badge-private lg">Private</span>' : ''}</h1>
      <div class="co-meta">${[c.ticker, c.exchange, c.hq].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="facts">
        <div class="fact"><div class="fact-k">Annual report</div><div class="fact-v">${filing}</div></div>
        <div class="fact"><div class="fact-k">Fiscal year ends</div><div class="fact-v">${esc(c.fye)}</div></div>
        <div class="fact"><div class="fact-k">Model</div><div class="fact-v">${esc(c.model)}</div></div>
        <div class="fact"><div class="fact-k">Also appears in</div><div class="fact-v">${also}</div></div>
      </div>
      ${c.private ? privateSection(c.private) : ''}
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

  function privateSection(p) {
    const r = p.last_round || {}, sec = p.secondary;
    const src = url => url ? ` <a class="ext" href="${esc(url)}" target="_blank" rel="noopener">Source ↗</a>` : '';
    const tiles = [
      ['Last round', `${esc(r.name || '-')}${r.date ? ` <span class="muted">${esc(r.date)}</span>` : ''}${r.lead ? `<div class="sub-count">Led by ${esc(r.lead)}</div>` : ''}`],
      ['Amount raised', `${money(r.amount_usd_bn)}${src(r.source)}`],
      ['Post-money', r.post_money_usd_bn == null ? '<span class="muted">Undisclosed</span>' : `${money(r.post_money_usd_bn)}${r.date ? ` <span class="muted">${esc(r.date)}</span>` : ''}`],
      ['Secondary-implied value', sec ? `${money(sec.implied_value_usd_bn)} <span class="muted">as of ${esc(sec.as_of)}</span><div class="sub-count">${/^https:\/\//.test(sec.source || '') ? src(sec.source) : `Source: ${esc(sec.source)}`}</div>` : '<span class="muted">Not entered</span>'],
    ].map(([k, v]) => `<div class="fact"><div class="fact-k">${k}</div><div class="fact-v">${v}</div></div>`).join('');
    return `<div class="section-label">Private market</div><div class="facts">${tiles}</div>
      ${p.exit_path ? `<p class="prose-sm">Likely exit: ${esc(p.exit_path)}</p>` : ''}`;
  }

  function money(bn) {
    if (bn === null || bn === undefined || typeof bn !== 'number') return '<span class="muted">-</span>';
    if (bn >= 1000) return `$${(bn / 1000).toFixed(2)}T`;
    if (bn >= 10) return `$${bn.toFixed(1)}B`;
    if (bn >= 1) return `$${bn.toFixed(2)}B`;
    return `$${Math.round(bn * 1000)}M`;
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
      <div class="co-meta"><a class="ext" href="#/company/${c.id}">${esc(c.name)}${c.ticker ? ` (${esc(c.ticker)})` : ''}</a>${n.source ? ` · <a class="ext" href="${esc(n.source)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</div>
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
    if (route === '' || route === 'layer' || route === 'companies') bindPrivateToggle();
    if (route === '') bindReading();
  }

  document.getElementById('builtAt').textContent = `Built ${D.built_at}`;
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  render();
  connectApi().then(refreshReading);
})();
