# Spec: company fields v2

Status as of 2026-12-07:
- Phase 1 shipped (main chat).
- **Phase 2 is dropped by the user. Don't build it.**
- **Phase 3 is next.** It now covers private companies with a show/hide toggle, plus a reading queue on the Map page.

Written by Cowork (research). Implementer: the main chat or Claude Code.

## Phase 1: sources (shipped 2026-12-07)

Companies take `sources: [{label, url}]` and deals take `source`. The build fails on a deal from 2025 on with no source, or on a URL that isn't https. It warns on companies with no sources. Company pages list the sources.

## Phase 2: dropped

Revenue, gross margin, market cap, named competitors, controlling holders, deal value and role, and the Deals view are not wanted for now. Don't build any of it. If one of them comes back later, it gets its own spec.

## Phase 3: private companies and a reading queue

### 3a. Private companies, hidden by default

**Goal.** Private companies can sit on the map without cluttering the public-company view.

**Data**
- Allow `filing: "Private"`. `ticker` may be `""`.
- Add a `private` object:
  ```json
  "private": {
    "last_round": { "name": "Series F", "date": "YYYY-MM", "amount_usd_bn": 1.0, "post_money_usd_bn": 11.0, "lead": "…", "source": "https://…" },
    "secondary": { "implied_value_usd_bn": 8.4, "as_of": "YYYY-MM-DD", "source": "Caplight" },
    "exit_path": "IPO targeted for 2027"
  }
  ```
  `post_money_usd_bn` may be null. `secondary` is optional.

**Build**
- Accept `"Private"` in `FILINGS`.
- A company with `filing: "Private"` must have `private.last_round.source`, and it must be https.

**Site**
- Add a "Show private companies" toggle on the Map and Companies views. It is **off by default** and remembers its state in localStorage.
- **Off:** private companies are hidden everywhere: map chips, sub-segment counts, the Companies table and search results.
- **On:** they appear with a small "Private" badge on the map chip and in the table row.
- The company page shows the last round (name, date, amount, post-money, lead) and the secondary value, each with its date. A private company's page opened by direct link always shows, whatever the toggle says.
- Search must not crash on an empty ticker (`c.ticker.toLowerCase()` in `app.js`).

**Done when** a test private company:
- builds,
- is invisible on first load,
- appears with a badge once the toggle is on,
- and keeps the toggle on after a page reload.

### 3b. Reading queue on the Map page

**Goal.** Opening the site shows the next three things to read. The user checks one off and the next one takes its place. Research maintains the list; the user only reads and checks.

**Data.** This is `data/reading.json`, which research has already written and keeps current. The array order is the reading order.
```json
{
  "updated": "YYYY-MM-DD",
  "items": [
    { "id": "nvda-10-k-fy2026", "company": "nvda", "doc": "10-K", "period": "FY2026",
      "title": "NVIDIA 10-K, fiscal 2026", "filed": "2026-02-25",
      "url": "https://…", "why": "One line on what to read it for." }
  ]
}
```
- Required: `id`, `doc`, `title`, `url`, `why`.
- Optional: `company`, `period`, `filed`.

**Build**
- Read `data/reading.json` and bundle it.
- Fail the build if:
  - an `id` is duplicated,
  - a `url` isn't https,
  - a `company` isn't an id in `companies.json`,
  - or `filed` isn't `YYYY-MM-DD`.

**Site**
- Put a "Next to read" panel at the top of the Map page, above the value chain. Move the chain down to make room.
- The panel shows the first three unread items, numbered 1–3. Use clearly larger type than the map chips: titles at about 18–20px, the "why" line at normal body size.
- Each row has:
  - a checkbox,
  - the title, linking to the filing in a new tab,
  - the company name if there is one,
  - the filed date if there is one,
  - the "why" line.
- **Checking a row** marks that item read in localStorage, keyed by `id`. The row leaves and the next unread item moves up.
- **Read automatically:** an item also counts as read when a note in `notes/` matches its `company`, `doc` and `period` (doc compared case-insensitively). That way, debriefing a filing clears it.
- **Footer:**
  - "N of M read · list updated <updated>".
  - A "Show read" link that lists read items, each with an undo to uncheck it.
- **When everything is read**, the panel says "All caught up. New items appear as research updates the list."
- When research reorders or replaces items, read state carries over by `id`. Ids are never reused.

**Done when** the Map page:
- opens with the panel above the chain, showing items 1–3 from `reading.json`;
- after checking item 1, shows items 2–4, and the checkbox state survives a reload;
- treats an item as read when a matching note exists;
- and the build fails on a bad `company` id.

## Out of scope

Live price feeds, deal advisers, syncing read state across devices, and anything from phase 2.
