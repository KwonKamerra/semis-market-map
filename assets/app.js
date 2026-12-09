/* Semis Market Map: static, hash-routed views over window.SEMIS (built by scripts/build.py).
   Notes are logged from the site through scripts/serve.py (POST api/note); see docs/specs/home-and-logging.md. */
(function () {
  'use strict';

  const main = document.getElementById('main');
  const D = window.SEMIS;

  if (!D) {
    main.innerHTML = `<div class="empty">No data bundle found. Run <code>python3 scripts/serve.py</code> from the repo root.</div>`;
    return;
  }

  // ── Browser storage (can be blocked; then state lasts until reload) ──
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ } },
    del(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };
  const PREF_PRIVATE = 'semis.showPrivate';
  const PREF_TOASTS = 'semis.layerToastsShown';
  const DRAFT = 'semis.draft.';
  const PREF_PASS = 'semis.passcode';
  const PREF_PENDING = 'semis.pendingNotes';
  let showPrivate = store.get(PREF_PRIVATE, false) === true;

  // ── Data & indexes ─────────────────────────────────
  const SECTIONS = [['what', 'What it does'], ['surprised', 'What surprised me'], ['unclear', "What I still don't get"], ['other', 'Other notes']];
  const DOC_TYPES = ['10-K', '20-F', '10-Q', 'S-4', 'proxy', 'annual report', 'other'];
  const R = D.reading || { items: [] };
  const layerById = Object.fromEntries(D.layers.map((l, i) => [l.id, { ...l, index: i }]));
  const companyById = Object.fromEntries(D.companies.map(c => [c.id, c]));
  const logoSet = new Set(D.logos || []);

  // On the hosted site a saved note reaches the bundle only after Vercel redeploys (about a minute).
  // Until a bundle built after the save arrives, keep showing the note from this browser's copy.
  (function mergePending() {
    const pending = store.get(PREF_PENDING, {}) || {};
    const built = Date.parse(D.built_ts || '') || 0;
    let changed = false;
    for (const [slug, p] of Object.entries(pending)) {
      if (!p || !p.note || built > p.saved_at) { delete pending[slug]; changed = true; continue; }
      const i = D.notes.findIndex(n => n.slug === slug);
      if (i >= 0) D.notes[i] = p.note; else D.notes.push(p.note);
    }
    if (changed) store.set(PREF_PENDING, pending);
  })();

  let notesByCompany = {};
  function reindex() {
    D.notes.sort((a, b) => (b.date_read + b.slug).localeCompare(a.date_read + a.slug));
    notesByCompany = {};
    D.notes.forEach(n => (notesByCompany[n.company] = notesByCompany[n.company] || []).push(n));
  }
  reindex();

  const isPrivate = c => c.filing === 'Private';
  const visible = c => showPrivate || !isPrivate(c);
  const visibleCompanies = () => D.companies.filter(visible);
  const isRead = id => (notesByCompany[id] || []).length > 0;
  const layerCompanies = layerId => visibleCompanies().filter(c => c.layer === layerId);
  const layerComplete = layerId => { const cos = layerCompanies(layerId); return cos.length > 0 && cos.every(c => isRead(c.id)); };
  function companiesIn(layerId, subId) {
    const key = `${layerId}/${subId}`;
    return {
      primary: visibleCompanies().filter(c => c.layer === layerId && c.subsegment === subId),
      extra: visibleCompanies().filter(c => (c.also_in || []).includes(key)),
    };
  }

  // ── Formatting helpers ─────────────────────────────
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const textBlock = s => esc(String(s || '').trim()).replace(/\n/g, '<br>');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
  const isSecFiler = c => c.filing === '10-K' || c.filing === '20-F';
  const edgarUrl = c => `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(c.ticker)}&type=${encodeURIComponent(c.filing)}&dateb=&owner=include&count=40`;
  const subName = (layerId, subId) => (layerById[layerId]?.subsegments.find(s => s.id === subId) || {}).name || subId;
  const privBadge = c => (isPrivate(c) ? ' <span class="badge-private">Private</span>' : '');
  const SUFFIXES = [' Design Systems', ' Holdings', ' Systems', ' Solutions', ' Technology', ' Technologies', ' Electronics', ' Semiconductors', ' Chemical', ' Platforms'];
  function shortName(c) {
    const paren = c.name.match(/\(([^)]+)\)/);
    if (paren) return paren[1];
    const suffix = SUFFIXES.find(s => c.name.endsWith(s));
    return suffix ? c.name.slice(0, -suffix.length) : c.name;
  }
  function initials(c) {
    const letters = (c.ticker || '').replace(/[^A-Za-z]/g, '');
    if (letters.length >= 2) return letters.slice(0, 2).toUpperCase();
    const words = c.name.split(/[\s-]+/).filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[1][0] : c.name.slice(0, 2)).toUpperCase();
  }
  function logo(c, size = '') {
    if (logoSet.has(c.id)) return `<img class="logo ${size}" src="assets/logos/${c.id}.svg" alt="" loading="lazy">`;
    return `<span class="logo-fb ${size}" style="--c:${layerById[c.layer].color}">${esc(initials(c))}</span>`;
  }
  function chip(c, opts = {}) {
    const read = isRead(c.id);
    return `<a class="chip" href="#/company/${c.id}" title="${esc(c.what)}">${logo(c)}<span class="dot${read ? ' read' : ''}"></span>${esc(c.name)}${privBadge(c)}${opts.also ? ' <span class="tk">(also)</span>' : ''}</a>`;
  }

  // ── Dates (local time) ─────────────────────────────
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const pad = n => String(n).padStart(2, '0');
  const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const fmtDay = (d, withYear) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) });

  // ── Saving: Vercel functions (api/*.py, passcode) or local scripts/serve.py ──
  let api = 'checking'; // 'checking' | 'on' | 'off' | 'unconfigured'
  let apiAuth = 'none'; // 'passcode' when the hosted site has NOTES_PASSCODE set
  let apiHosted = false; // true on Vercel, where saves reach the bundle only after a redeploy
  async function connectApi() {
    if (!/^https?:$/.test(location.protocol)) { api = 'off'; return; }
    try {
      const res = await fetch('api/health', { cache: 'no-store' });
      const data = res.ok ? await res.json() : null;
      if (!data || !data.ok) { api = 'off'; return; }
      apiAuth = data.auth || 'none';
      apiHosted = data.host === 'vercel';
      api = data.configured === false ? 'unconfigured' : 'on';
    } catch (e) { api = 'off'; }
  }

  // ── Reading queue ──────────────────────────────────
  // A queue item is read once a note names it (`reading`) or matches its company, doc and period.
  const noteMatches = it => D.notes.some(n => n.reading === it.id ||
    (n.company === it.company && (n.doc || '').toLowerCase() === (it.doc || '').toLowerCase() && (n.period || '') === (it.period || '')));
  const unreadQueue = () => (R.items || []).filter(it => !noteMatches(it));

  // ── Annual-report due dates (phase 3, item 8) ──────
  // Fiscal year-end = last day of the month named in `fye`; due = +60 days (10-K) or +4 months (20-F).
  function nextDue(c, today = startOfDay(new Date())) {
    if (!isSecFiler(c)) return null;
    const m = (c.fye || '').toLowerCase().match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
    if (!m) return null;
    const month = MONTHS.indexOf(m[1]);
    for (let y = today.getFullYear() - 1; y <= today.getFullYear() + 1; y++) {
      const fye = new Date(y, month + 1, 0);
      const due = c.filing === '10-K' ? addDays(fye, 60) : new Date(y, month + 5, 0);
      if (due >= today) return due;
    }
    return null;
  }
  const dueText = (c, due) => `${esc(c.filing)} due by ~${fmtDay(due, due.getFullYear() !== new Date().getFullYear())}`;

  // ── Toasts ─────────────────────────────────────────
  function toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3000);
  }
  function maybeLayerToast(layerId) {
    const shown = store.get(PREF_TOASTS, []);
    if (shown.includes(layerId)) return;
    toast(`${layerById[layerId].name} complete`);
    store.set(PREF_TOASTS, shown.concat(layerId));
  }

  // ── Note form ──────────────────────────────────────
  // Keys: "queue:<item id>", "company:<company id>", "edit:<note slug>".
  let openForm = null;
  const formErrors = {};

  function formCtx(key) {
    const i = key.indexOf(':');
    const kind = key.slice(0, i), id = key.slice(i + 1);
    if (kind === 'queue') { const item = (R.items || []).find(x => x.id === id); return item && { kind, item, company: companyById[item.company] }; }
    if (kind === 'company') { const company = companyById[id]; return company && { kind, company }; }
    if (kind === 'edit') { const note = D.notes.find(n => n.slug === id); return note && { kind, note, company: companyById[note.company] }; }
    return null;
  }

  function prefill(ctx) {
    const blank = Object.fromEntries(SECTIONS.map(([k]) => [k, '']));
    if (ctx.kind === 'queue') return { doc: ctx.item.doc, period: ctx.item.period || '', source: ctx.item.url || '', answers: blank };
    if (ctx.kind === 'edit') return { doc: ctx.note.doc, period: ctx.note.period || '', source: ctx.note.source || '', answers: { ...blank, ...ctx.note.answers } };
    const f = ctx.company.filing;
    const doc = (f === '10-K' || f === '20-F') ? f : (isPrivate(ctx.company) ? 'other' : 'annual report');
    return { doc, period: '', source: '', answers: blank };
  }

  function formHtml(key) {
    const ctx = formCtx(key);
    if (!ctx) return '';
    const v = store.get(DRAFT + key, null) || prefill(ctx);
    const docOpts = DOC_TYPES.concat(DOC_TYPES.includes(v.doc) ? [] : [v.doc])
      .map(d => `<option${d === v.doc ? ' selected' : ''}>${esc(d)}</option>`).join('');
    const fixed = ctx.kind === 'queue'
      ? `<div class="form-fixed">${esc(ctx.company.name)} · ${esc(ctx.item.doc)}${ctx.item.period ? ` · ${esc(ctx.item.period)}` : ''}</div>`
      : `<div class="form-row">
          <label>Document<select name="doc">${docOpts}</select></label>
          <label>Period<input name="period" value="${esc(v.period)}" placeholder="FY2026" maxlength="40"></label>
          <label class="grow">Source URL <span class="muted">(optional)</span><input name="source" value="${esc(v.source)}" placeholder="https://…" maxlength="500"></label>
        </div>`;
    const areas = SECTIONS.map(([k, label]) => `<label class="form-q">${label}<textarea name="${k}" rows="2" maxlength="2000">${esc(v.answers[k] || '')}</textarea></label>`).join('');
    let msg = '';
    if (api === 'off') msg = `<div class="form-msg warn">Saving works on the hosted site, or locally through <code>python3 scripts/serve.py</code>. What you type here is kept.</div>`;
    else if (api === 'unconfigured') msg = `<div class="form-msg warn">Saving isn't set up on this deployment yet: add <code>GITHUB_TOKEN</code> in Vercel, then redeploy. What you type here is kept.</div>`;
    else if (formErrors[key]) msg = `<div class="form-msg error">${esc(formErrors[key])}</div>`;
    const off = api === 'off' || api === 'unconfigured' ? ' disabled' : '';
    const pass = api === 'on' && apiAuth === 'passcode' && !store.get(PREF_PASS, '')
      ? `<label class="form-q form-pass">Passcode <span class="muted">(asked once on this browser)</span><input type="password" name="passcode" autocomplete="current-password"></label>` : '';
    return `<form class="note-form" data-form="${esc(key)}" onsubmit="return false">
      ${fixed}
      ${areas}
      ${pass}
      ${msg}
      <div class="form-actions">
        <button type="button" class="btn primary" data-action="save"${off}>Save</button>
        <button type="button" class="btn" data-action="save-blank"${off}>Save without notes</button>
        <button type="button" class="btn ghost" data-action="cancel-form">Cancel</button>
      </div>
    </form>`;
  }

  function collect(form, key) {
    const ctx = formCtx(key);
    const base = prefill(ctx);
    const field = name => (form.elements[name] ? form.elements[name].value : base[name]);
    return {
      doc: field('doc'), period: field('period'), source: field('source'),
      answers: Object.fromEntries(SECTIONS.map(([k]) => [k, form.elements[k] ? form.elements[k].value : ''])),
    };
  }

  async function saveForm(key, blank) {
    const form = main.querySelector(`[data-form="${CSS.escape(key)}"]`);
    if (!form) return;
    const ctx = formCtx(key);
    const v = collect(form, key);
    if (blank) SECTIONS.forEach(([k]) => (v.answers[k] = ''));
    if (api !== 'on') { render(); return; }
    const headers = { 'Content-Type': 'application/json' };
    if (apiAuth === 'passcode') {
      const pass = (form.elements.passcode ? form.elements.passcode.value : store.get(PREF_PASS, '')).trim();
      if (!pass) { formErrors[key] = 'Enter the passcode to save.'; render(); return; }
      headers['X-Notes-Passcode'] = pass;
    }
    let title = '';
    if (ctx.kind === 'queue') title = ctx.item.title;
    else if (ctx.kind === 'edit' && v.doc === ctx.note.doc && v.period === (ctx.note.period || '')) title = ctx.note.title;
    const payload = {
      company: ctx.company.id, doc: v.doc, period: v.period, source: v.source, title,
      reading: ctx.kind === 'queue' ? ctx.item.id : '', answers: v.answers, date_read: isoDay(new Date()),
    };
    if (ctx.kind === 'edit') payload.slug = ctx.note.slug;
    form.querySelectorAll('button').forEach(b => (b.disabled = true));
    form.querySelector('[data-action="save"]').textContent = 'Saving…';
    try {
      const res = await fetch('api/note', { method: 'POST', headers, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) store.del(PREF_PASS);
      if (!res.ok) throw new Error(data.error || `save failed (${res.status})`);
      if (apiAuth === 'passcode') store.set(PREF_PASS, headers['X-Notes-Passcode']);
      if (apiHosted) {
        const pending = store.get(PREF_PENDING, {}) || {};
        pending[data.note.slug] = { note: data.note, saved_at: Date.now() };
        store.set(PREF_PENDING, pending);
      }
      delete formErrors[key];
      applySaved(data.note, key);
    } catch (e) {
      formErrors[key] = e.message === 'Failed to fetch'
        ? (apiHosted ? 'Couldn\'t reach the site\'s save function. Check your connection and save again; your text is kept.' : 'The local server stopped. Restart python3 scripts/serve.py, then save again; your text is kept.')
        : e.message;
      render();
    }
  }

  function applySaved(note, key) {
    const layerId = companyById[note.company].layer;
    const wasRead = isRead(note.company);
    const wasComplete = layerComplete(layerId);
    const i = D.notes.findIndex(n => n.slug === note.slug);
    if (i >= 0) D.notes[i] = note; else D.notes.push(note);
    reindex();
    store.del(DRAFT + key);
    openForm = null;
    render();
    if (!wasRead) {
      const tile = main.querySelector(`.tile[data-co="${CSS.escape(note.company)}"]`);
      if (tile) tile.classList.add('flip');
    }
    if (!wasComplete && layerComplete(layerId)) maybeLayerToast(layerId);
  }

  // ── Home ───────────────────────────────────────────
  function progressStrip() {
    const cos = visibleCompanies();
    const read = cos.filter(c => isRead(c.id)).length;
    const pct = cos.length ? (read / cos.length) * 100 : 0;
    const days = new Set(D.notes.map(n => n.date_read));
    const today = startOfDay(new Date());
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    const dots = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, i) => {
      const d = addDays(monday, i);
      const cls = ['wd', days.has(isoDay(d)) ? 'on' : '', +d === +today ? 'today' : ''].join(' ');
      return `<span class="${cls}" title="${fmtDay(d)}${days.has(isoDay(d)) ? ': read something' : ''}">${letter}</span>`;
    }).join('');
    return `<section class="progress">
      <div class="prog-main">
        <div class="prog-label"><strong>${read}</strong> of ${cos.length} companies read <span class="muted">· ${plural(D.notes.length, 'filing')} read</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>
      <div class="week"><span class="week-label">This week</span><span class="dots">${dots}</span></div>
    </section>`;
  }

  function nowReading() {
    const queue = unreadQueue();
    if (!queue.length) {
      return `<section class="now"><div class="eyebrow">Now reading</div><p class="now-done">All caught up. New filings are added to the list as they come out.</p></section>`;
    }
    const it = queue[0], c = companyById[it.company];
    const key = `queue:${it.id}`;
    const next = queue.slice(1, 3).map(x => `<a class="ext" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join(' · ');
    return `<section class="now">
      <div class="eyebrow">Now reading</div>
      <a class="now-title" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)} ↗</a>
      <div class="now-meta">${logo(c)}<a class="ext" href="#/company/${c.id}">${esc(c.name)}</a>${it.filed ? ` · Filed ${esc(fmtDay(new Date(it.filed + 'T00:00:00'), true))}` : ''}</div>
      <p class="now-why"><span class="read-for">Read for:</span> ${esc(it.why)}</p>
      <div class="now-actions">
        <button class="btn primary" data-action="open-form" data-key="${esc(key)}">Mark read</button>
        <a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener">Open filing ↗</a>
      </div>
      ${openForm === key ? formHtml(key) : ''}
      ${next ? `<div class="up-next">Up next: ${next}</div>` : ''}
    </section>`;
  }

  // "From your notes" (phase 3, item 7): one past takeaway at random.
  let fromNotesSlug = null;
  const takeaway = n => (n.answers?.surprised || '').trim() || (n.answers?.what || '').trim();
  function fromNotes() {
    const pool = D.notes.filter(takeaway);
    if (pool.length < 3) return '';
    let n = pool.find(x => x.slug === fromNotesSlug);
    if (!n) { n = pool[Math.floor(Math.random() * pool.length)]; fromNotesSlug = n.slug; }
    const c = companyById[n.company];
    return `<section class="from-notes">
      <div class="eyebrow">From your notes</div>
      <blockquote>${textBlock(takeaway(n))}</blockquote>
      <div class="from-foot">
        <span class="from-src">${logo(c)}<a class="ext" href="#/note/${encodeURIComponent(n.slug)}">${esc(n.title)}</a><span class="muted">· read ${esc(n.date_read)}</span></span>
        <button class="btn ghost small" data-action="another">Another</button>
      </div>
    </section>`;
  }

  function tile(c) {
    const read = isRead(c.id);
    return `<a class="tile${read ? ' read' : ''}" data-co="${c.id}" href="#/company/${c.id}" title="${esc(c.what)}">
      ${logo(c)}<span class="tile-name">${esc(shortName(c))}</span>${privBadge(c)}${read ? '<span class="tile-check" aria-label="read">✓</span>' : ''}</a>`;
  }

  function privateToggle() {
    const n = D.companies.filter(isPrivate).length;
    return `<label class="toggle"><input type="checkbox" id="privToggle"${showPrivate ? ' checked' : ''}> Show private companies <span class="muted">(${n})</span></label>`;
  }

  function mapSection() {
    const rows = D.layers.map(l => {
      const subs = l.subsegments.map(s => {
        const cos = visibleCompanies().filter(c => c.layer === l.id && c.subsegment === s.id);
        if (!cos.length) return '';
        return `<div class="map-sub"><div class="map-sub-name">${esc(s.name)}</div><div class="tiles">${cos.map(tile).join('')}</div></div>`;
      }).join('');
      const done = layerComplete(l.id);
      return `<div class="map-row" style="--c:${l.color}">
        <a class="map-label" href="#/layer/${l.id}"><span class="map-num">${l.num}</span><span class="map-name">${esc(l.name)}</span>${done ? '<span class="map-done">✓ complete</span>' : ''}</a>
        <div class="map-subs">${subs}</div>
      </div>`;
    }).join('');
    return `<section class="map">
      <div class="map-head">
        <div><h2>The map</h2><p class="map-intro">Six layers, from design tools to end markets. Green tiles are companies you've read.</p></div>
        ${privateToggle()}
      </div>
      ${rows}
    </section>`;
  }

  function dueSoon() {
    const today = startOfDay(new Date());
    const horizon = addDays(today, 45);
    const due = visibleCompanies().map(c => ({ c, due: nextDue(c, today) })).filter(x => x.due && x.due <= horizon).sort((a, b) => a.due - b.due);
    if (!due.length) return '';
    return `<section class="due">
      <div class="section-label">Filings due soon</div>
      <ul class="due-list">${due.map(({ c, due: d }) => `<li><a href="#/company/${c.id}">${logo(c)}<span>${esc(c.name)}</span></a><span class="muted">${dueText(c, d)}</span></li>`).join('')}</ul>
      <p class="muted small">Filing deadlines worked out from each fiscal year-end; companies often file earlier.</p>
    </section>`;
  }

  function viewHome() {
    return progressStrip() + nowReading() + fromNotes() + mapSection() + dueSoon();
  }

  // ── Layer page ─────────────────────────────────────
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
        <div class="eyebrow" style="color:${l.color}">Layer ${l.index + 1} of ${D.layers.length}${layerComplete(l.id) ? ' · ✓ complete' : ''}</div>
        <h1 class="layer-title">${esc(l.name)}</h1>
        <p class="lede">${esc(l.description)}</p>
        <div class="connects">
          <div class="box"><div class="box-label">Upstream: what it depends on</div><p>${esc(l.connects.upstream)}</p></div>
          <div class="box"><div class="box-label">Downstream: who it sells to</div><p>${esc(l.connects.downstream)}</p></div>
        </div>
        <div class="label-row"><div class="section-label">Sub-segments</div>${privateToggle()}</div>
        <div class="cards">${subs}</div>
        <div class="legend"><span><i class="dot read"></i>Read</span><span><i class="dot"></i>Not read yet</span><span>(also) = primary home is another layer</span><span>Dashed = not tracked yet</span></div>
        <div class="section-label">Dynamics</div>
        <div class="cards">${dyn}</div>
        <div class="section-label">My view</div>
        ${l.view ? `<div class="view-box">${esc(l.view)}</div>`
          : `<div class="view-box blank">Not written yet. Write this after reading two or three filings in this layer: what's attractive, what's priced in, and what would change your mind. (Edit <code>view</code> for this layer in data/layers.json.)</div>`}
        <div class="section-label">Notes in this layer</div>
        ${layerNotes.length ? logRows(layerNotes) : `<div class="empty">Nothing logged in this layer yet.</div>`}
        <div class="pager">
          <span>${prev ? `<a href="#/layer/${prev.id}">← ${esc(prev.name)}</a>` : ''}</span>
          <span>${next ? `<a href="#/layer/${next.id}">${esc(next.name)} →</a>` : ''}</span>
        </div>
      </div>`;
  }

  // ── Company page ───────────────────────────────────
  function viewCompany(id) {
    const c = companyById[id];
    if (!c) return viewMissing();
    const l = layerById[c.layer];
    const places = [`${c.layer}/${c.subsegment}`].concat(c.also_in || []).map(k => {
      const [lid, sid] = k.split('/');
      return `<a class="ext" href="#/layer/${lid}">${esc(layerById[lid].name)}: ${esc(subName(lid, sid))}</a>`;
    }).join(' · ');
    const notes = notesByCompany[c.id] || [];
    const noteList = notes.map(n => {
      const key = `edit:${n.slug}`;
      return `<div class="co-note">
        <div class="co-note-head"><a class="ext" href="#/note/${encodeURIComponent(n.slug)}">${esc(n.title)}</a><span class="muted">read ${esc(n.date_read)}</span>
          <button class="link-btn" data-action="open-form" data-key="${esc(key)}">Edit</button></div>
        ${preview(n) ? `<div class="co-note-preview">${esc(preview(n))}</div>` : ''}
        ${openForm === key ? formHtml(key) : ''}
      </div>`;
    }).join('');
    const newKey = `company:${c.id}`;
    const due = nextDue(c);

    let filing;
    if (isSecFiler(c)) filing = `<a class="ext" href="${edgarUrl(c)}" target="_blank" rel="noopener">${esc(c.filing)} on EDGAR ↗</a>`;
    else if (isPrivate(c)) filing = 'Private<br><span class="muted">No public filings.</span>';
    else filing = `${esc(c.filing)}<br><span class="muted">Read the annual report on its investor-relations site.</span>`;
    const facts = [['Annual report', filing], ['Fiscal year ends', esc(c.fye)], ['Model', esc(c.model)]]
      .map(([k, v]) => `<div class="fact"><div class="fact-k">${k}</div><div class="fact-v">${v}</div></div>`).join('');
    const deals = (c.deals || []).slice().sort((a, b) => b.year - a.year)
      .map(d => `<tr><td>${d.year}</td><td>${esc(d.deal)}</td><td class="deal-src">${d.source ? `<a href="${esc(d.source)}" target="_blank" rel="noopener">Source ↗</a>` : ''}</td><td style="text-align:right"><span class="status ${esc(d.status)}">${esc(d.status)}</span></td></tr>`).join('');
    const watch = (c.watch || []).map(w => `<div class="watch"><div class="watch-date">${esc(w.date)}</div><p>${esc(w.text)}</p><a href="${esc(w.source)}" target="_blank" rel="noopener">Source ↗</a></div>`).join('');
    const sources = (c.sources || []).map(s => `<li><a class="ext" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)} ↗</a></li>`).join('');

    return `
      <a class="back" href="#/layer/${l.id}">← ${esc(l.name)}</a>
      <div class="co-head">${logo(c, 'lg')}<h1 class="co-title">${esc(c.name)}${isPrivate(c) ? ' <span class="badge-private lg">Private</span>' : ''}</h1></div>
      <div class="co-meta">${[c.ticker, c.exchange, c.hq].filter(Boolean).map(esc).join(' · ')}</div>
      <div class="co-places">Appears in: ${places}</div>
      <div class="section-label">What it does</div>
      <div class="prose"><p>${esc(c.what)}</p></div>
      <div class="section-label">Why it matters</div>
      <div class="prose"><p>${esc(c.why)}</p></div>
      <div class="label-row"><div class="section-label">Your notes</div>
        <button class="btn primary small" data-action="open-form" data-key="${esc(newKey)}">Mark read</button></div>
      ${openForm === newKey ? formHtml(newKey) : ''}
      ${noteList || (openForm === newKey ? '' : '<div class="empty">Not read yet.</div>')}
      ${due ? `<div class="section-label">Next annual report</div><p class="prose-sm">${dueText(c, due)}</p>` : ''}
      <details class="more">
        <summary>More</summary>
        <div class="facts three">${facts}</div>
        ${watch ? `<div class="section-label">Watch</div>${watch}` : ''}
        <div class="section-label">Selected deals</div>
        ${deals ? `<table class="deals">${deals}</table>` : '<div class="empty">No major deals recorded yet.</div>'}
        <div class="section-label">Sources</div>
        ${sources ? `<ul class="sources">${sources}</ul>` : '<div class="empty">No sources recorded for this entry yet.</div>'}
      </details>`;
  }

  // ── Reading log & notes ────────────────────────────
  const preview = n => { const k = SECTIONS.map(([key]) => key).find(key => (n.answers?.[key] || '').trim()); return k ? n.answers[k].trim().split('\n')[0] : ''; };

  function logRows(notes) {
    return `<div class="log-list">${notes.map(n => {
      const c = companyById[n.company];
      const p = preview(n);
      return `<a class="log-row" href="#/note/${encodeURIComponent(n.slug)}">
        ${logo(c)}
        <span class="log-main"><span class="log-title">${esc(n.title)}</span>${p ? `<span class="log-preview">${esc(p)}</span>` : ''}</span>
        <span class="log-date">${esc(n.date_read)}</span>
      </a>`;
    }).join('')}</div>`;
  }

  function viewLog() {
    return `
      <div class="eyebrow">Reading log</div>
      <h1 class="co-title">${plural(D.notes.length, 'filing')} read</h1>
      <div class="section-label">Newest first</div>
      ${D.notes.length ? logRows(D.notes) : '<div class="empty">Nothing logged yet. Use Mark read on the home page or any company page.</div>'}`;
  }

  function viewNote(slug) {
    const n = D.notes.find(x => x.slug === slug);
    if (!n) return viewMissing();
    const c = companyById[n.company];
    const key = `edit:${n.slug}`;
    const sections = SECTIONS.filter(([k]) => (n.answers?.[k] || '').trim())
      .map(([k, label]) => `<h2>${label}</h2><p>${textBlock(n.answers[k])}</p>`).join('');
    const extra = (n.extra || '').trim() ? `<h2>More</h2><p>${textBlock(n.extra)}</p>` : '';
    return `
      <a class="back" href="#/log">← Reading log</a>
      <div class="eyebrow">${esc(n.doc)}${n.period ? ` · ${esc(n.period)}` : ''} · read ${esc(n.date_read)}</div>
      <div class="co-head">${logo(c, 'lg')}<h1 class="co-title">${esc(n.title)}</h1></div>
      <div class="co-meta"><a class="ext" href="#/company/${c.id}">${esc(c.name)}</a>${n.source ? ` · <a class="ext" href="${esc(n.source)}" target="_blank" rel="noopener">Source ↗</a>` : ''}
        · <button class="link-btn" data-action="open-form" data-key="${esc(key)}">Edit</button></div>
      ${openForm === key ? formHtml(key) : ''}
      <div class="note-body">${sections + extra || '<p class="muted">No notes written; logged as read.</p>'}</div>`;
  }

  function viewMissing() {
    return `<a class="back" href="#/">← Map</a><div class="empty">Nothing here. The link may point to a company, layer or note that no longer exists.</div>`;
  }

  // ── Header search ──────────────────────────────────
  const searchInput = document.getElementById('search');
  const searchResults = document.getElementById('searchResults');
  function searchMatches(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    const hit = c => c.name.toLowerCase().includes(q) || (c.ticker || '').toLowerCase().includes(q);
    const starts = c => c.name.toLowerCase().startsWith(q) || (c.ticker || '').toLowerCase().startsWith(q);
    return visibleCompanies().filter(hit).sort((a, b) => starts(b) - starts(a) || a.name.localeCompare(b.name)).slice(0, 8);
  }
  function showSearch() {
    const hits = searchMatches(searchInput.value);
    if (!searchInput.value.trim()) { searchResults.hidden = true; return; }
    searchResults.innerHTML = hits.length
      ? hits.map((c, i) => `<a class="sr${i === 0 ? ' first' : ''}" href="#/company/${c.id}">${logo(c)}<span>${esc(c.name)}</span><span class="tk">${esc(c.ticker || '')}</span>${privBadge(c)}</a>`).join('')
      : '<div class="sr none">No company matches</div>';
    searchResults.hidden = false;
  }
  function clearSearch() { searchInput.value = ''; searchResults.hidden = true; }
  searchInput.addEventListener('input', showSearch);
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { const first = searchMatches(searchInput.value)[0]; if (first) { location.hash = `#/company/${first.id}`; clearSearch(); searchInput.blur(); } }
    if (e.key === 'Escape') { clearSearch(); searchInput.blur(); }
  });
  searchResults.addEventListener('click', clearSearch);
  document.addEventListener('click', e => { if (!e.target.closest('.search-wrap')) searchResults.hidden = true; });

  // ── Events (delegated, so they survive re-renders) ──
  main.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (action === 'open-form') {
      openForm = el.dataset.key;
      render();
      const form = main.querySelector(`[data-form="${CSS.escape(openForm)}"]`);
      if (form) { form.querySelector('textarea').focus(); form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    } else if (action === 'cancel-form') {
      openForm = null; render();
    } else if (action === 'save' || action === 'save-blank') {
      const form = el.closest('[data-form]');
      saveForm(form.dataset.form, action === 'save-blank');
    } else if (action === 'another') {
      const pool = D.notes.filter(takeaway).filter(n => n.slug !== fromNotesSlug);
      if (pool.length) fromNotesSlug = pool[Math.floor(Math.random() * pool.length)].slug;
      render();
    }
  });
  main.addEventListener('input', e => {
    const form = e.target.closest('[data-form]');
    if (form) store.set(DRAFT + form.dataset.form, collect(form, form.dataset.form));
  });
  main.addEventListener('change', e => {
    if (e.target.id === 'privToggle') { showPrivate = e.target.checked; store.set(PREF_PRIVATE, showPrivate); render(); }
    const form = e.target.closest('[data-form]');
    if (form) store.set(DRAFT + form.dataset.form, collect(form, form.dataset.form));
  });

  // ── Router ─────────────────────────────────────────
  function render() {
    const [, route = '', arg = ''] = (location.hash || '#/').split('/');
    const id = decodeURIComponent(arg);
    let html, nav = 'map', wide = false;
    switch (route) {
      case '': html = viewHome(); wide = true; break;
      case 'layer': html = viewLayer(id); break;
      case 'company': html = viewCompany(id); nav = ''; break;
      case 'log': html = viewLog(); nav = 'log'; break;
      case 'note': html = viewNote(id); nav = 'log'; break;
      case 'companies': location.replace('#/'); return; // the Companies tab was removed
      default: html = viewMissing();
    }
    main.className = wide ? 'wide' : '';
    main.innerHTML = html;
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === nav));
  }

  document.getElementById('builtAt').textContent = `Built ${D.built_at}`;
  window.addEventListener('hashchange', () => { openForm = null; render(); window.scrollTo(0, 0); });
  render();
  connectApi().then(render);
})();
