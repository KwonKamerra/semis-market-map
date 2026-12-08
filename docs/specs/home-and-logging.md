# Spec: home screen, logging reads, progress

Status: ready to implement. Written by Cowork (research) on 2026-12-07. The user approved all three phases. Implementer: the main chat or Claude Code.

## Goal

The site has three jobs: show the semiconductor landscape at a glance, make logging a read take seconds, and make progress visible enough to motivate reading. Everything here serves one of those three. The user reads only on a laptop, with the site run through `scripts/serve.py`; there's no phone or hosting work.

Out of scope: financial data, prices, news, charts, network graphs, badges or points, and daily streak counters that reset to zero.

## One definition of "read"

A read is a note file in `notes/`. There is no other read state.
- "Mark read" (on the home card or any company page) opens a short form. Saving it writes a note, even if every question is left blank.
- A company counts as read once it has at least one note.
- A reading-queue item counts as read once a note has `reading: <item id>`, or matches its `company`, `doc` and `period` (doc compared case-insensitively). That second rule already exists.
- Retire `data/read.json`. It's empty today, so nothing needs migrating. Stop writing it, delete the file, remove its handling from `build.py` and `serve.py`, and update CLAUDE.md rule 8 and the README to say that `serve.py` writes notes.

## Phase 1: the core loop

### 1. Home page = the whole map on one screen

From top to bottom:
1. **Progress strip** (item 3).
2. **Now reading card.**
   - The first unread queue item, shown large: title linking to the filing in a new tab, company name, filed date, and its `why` text labeled "Read for:".
   - Buttons: **Mark read** (primary), and Open filing.
   - Below it, one small line: "Up next: <item 2> · <item 3>", each a link.
   - When the queue is empty: "All caught up. New filings are added to the list as they come out."
   - This replaces the current three-item "Next to read" panel.
3. **"From your notes" card** (phase 3, item 7).
4. **The map.** All six layers as rows, each labeled with its number and name; the label links to the layer page.
   - Inside each row, a small sub-segment label, then that sub-segment's company tiles. Each company appears only in its primary sub-segment here; layer pages still show `also_in` companies.
   - **Tile:** logo (item 4) and short company name.
     - Unread: neutral.
     - Read: green tint with a small check.
     - Private (only when the toggle is on): add the existing "Private" badge.
   - Clicking a tile opens the company page. The tile's tooltip is the company's `what` line.
   - The "Show private companies" toggle stays in the map header and works as today: off by default, remembered.
   - Must fit 50–60 companies without page-long scrolling at 1400px width. Tiles wrap; no horizontal scroll.
5. **"Filings due soon"** (phase 3, item 8).

Remove from the home page:
- the stats pill ("42 companies · 6 layers · …"),
- the long intro paragraph (keep one line under the map heading),
- the six tall layer bars,
- the "Recent reading" box (recent notes are in the Reading log).

### 2. Log a read from the browser

**Form.** It opens inline, as a card under the button, not a modal.
- **Pre-filled from the queue item:** company, doc, period, title, source URL, reading id.
- **From a company page:** company is fixed. Doc is a select (10-K, 20-F, 10-Q, S-4, proxy, annual report, other), defaulting to the company's `filing` when that's 10-K or 20-F. Period is a free text field such as FY2026. Source URL is optional.
- **Four optional text areas, two lines tall each:** "What it does", "What surprised me", "What I still don't get", "Other notes".
- **Buttons:** Save, and Save without notes. The second saves the read with blank sections.
- Keep a draft in localStorage until it's saved, so nothing typed is lost.

**Note file.** It follows `notes/_template.md`, which research has already updated.
- Filename: `notes/YYYY-MM-DD-<company-id>-<doc-slug>.md`. Add `-2`, `-3` on a collision.
- Front matter: `title`, `company`, `doc`, `period`, `date_read` (today, local time), `reading` (if the read came from the queue), and `source` (if given).
- The four answers go under their headings. An empty answer leaves its heading with nothing under it.

**Edit.** Each note on a company page has an Edit link that reopens the same form, pre-filled. Saving overwrites that file. Notes are never deleted from the site.

**`serve.py`**
- Add `POST /api/note` for both create and edit; an edit passes the existing slug.
- Validate:
  - `company` is an id in `companies.json`;
  - `doc` and `period` are short plain text;
  - each answer is 2,000 characters or less;
  - the filename is built server-side and resolves inside `notes/`;
  - requests are accepted only from localhost, as today.
- Write the file, rebuild `data/bundle.js`, and commit and push it with the existing quiet-period syncer, generalized from `read.json` to a list of paths.
- Return the slug.

**Site**
- After a save, update in place without a reload: the tile flips to read, the progress strip and queue advance, and the note appears on the company page.
- With the site opened from disk instead of `serve.py`, Mark read explains in one line that `python3 scripts/serve.py` is needed to save, and keeps the draft.
- Render note text as escaped text with line breaks, never as raw HTML.

**`build.py`**
- Accept an optional `reading` key in a note.
- If `reading` is present and doesn't match an id in `reading.json`, warn rather than fail, because items rotate out of the queue.
- Require `company` on every reading item. All current items have one.

### 3. Progress you can feel

- **Bar:** "N of M companies read". M is the visible companies (it respects the private toggle). Next to it in smaller text: "K filings read".
- **This week:** seven dots for Monday to Sunday of the current local week. A dot fills if any note's `date_read` falls on that day, and today's dot has an outline. No streak counter.
- **Tile flip:** when a save marks a company read for the first time, its tile animates once (about 400ms scale and color fade). Skip the animation under `prefers-reduced-motion`.
- **Layer complete:** when every visible company in a layer has a note, the layer's row label shows a check and "complete". The first time that happens for a layer, show a small one-time toast, such as "Foundry complete". Remember which toasts have been shown in localStorage.

## Phase 2: polish

### 4. Logos

- **17 files are in `assets/logos/<company-id>.svg`.** Research supplied them, cropped to their outlines, from CC0 sets (Simple Icons; gilbarbara/logos).
- **Render:** `<img src="assets/logos/<id>.svg">` at 18px tall, `width: auto`, `max-width: 64px`. Use `filter: brightness(0) invert(.85)` so every logo shows as the same light monochrome on the dark theme, whatever its source colors.
- **Fallback** when no file exists: a rounded square with two letters (from the ticker, or from the name for private companies) in the layer's color.
- Use logos on map tiles, layer-page chips, the company-page header and Reading log rows.
- **Claude Code task:** fetch the 33 missing logos. Claude Code has open internet; this cloud workspace can't reach company or Wikimedia sites.
  - Missing ids: `snps cdns rmbs altera sambanova etched tenstorrent mrvl ayarlabs lightmatter swks mu* skhynix txn adi infineon on mchp mpwr asml amat lrcx tel klac ter advantest entg shinetsu tsm gfs umc smic asx amkr`.
    - `mu` already has a file, which can be replaced if a better one is found.
    - `tsm` was dropped because its only available version renders as a blob in monochrome.
  - Prefer the company's own press-kit SVG, then Wikimedia Commons.
  - It must have a transparent background, and read as a silhouette at 18px tall with the filter above.
  - Crop the `viewBox` to the logo's outline.
  - If no clean version exists, skip it; the fallback is fine.
  - Record each file's source in `assets/logos/SOURCES.md`.

### 5. Simpler pages

- **Navigation:** Map · Reading log, plus a search box in the header that matches company names and tickers and opens the company page. Remove the Companies tab and its table view.
- **Company page,** in this order:
  - header (logo, name, ticker · exchange · HQ, and the sections it appears in, as links);
  - What it does;
  - Why it matters;
  - Your notes, with Mark read;
  - Next annual report (item 8).
  - Then one collapsed "More" section (`<details>`) holding deals, watch items, the fact tiles (filing type, fiscal year end, model) and sources.
- **Private-market box:** don't render it. Leave the data in place; the build still requires it.
- **Reading log:** keep it, as the list of notes, newest first: logo, title, date read, and the first non-empty answer as a one-line preview, linking to the note. Remove its "Coverage by layer" section, because the home map now shows coverage.

### 6. Reading queue

The Now reading card covers display. Label each item's `why` as "Read for:". Research keeps the list about six deep.

## Phase 3: high-value extras

### 7. "From your notes"

- Shows one past takeaway at random: the "What surprised me" answer, or "What it does" if that's empty, from a random note.
- Shown with company logo, filing title and date read, plus an "Another" button.
- Hidden until there are at least three notes with a non-empty answer.

### 8. Filings due soon

Work this out in the browser from data the site already has; add no data.
- Take the month named in the company's `fye` text. Every `fye` value names a month, except "Not disclosed".
- Treat the fiscal year-end as the last day of that month. For example, "Sunday closest to Oct 31" becomes Oct 31, and "Friday closest to Sep 30" becomes Sep 30.
- Due date:
  - 10-K filers: fiscal year-end + 60 days (the large-accelerated-filer deadline).
  - 20-F filers: fiscal year-end + 4 months.
  - Other filers: skip.
- **Home page:** list companies whose next due date is within the next 45 days, as "Broadcom · 10-K due by ~Dec 31". Hide the section when the list is empty.
- **Company page:** "Next annual report: 10-K due by ~<date>". The "~" stays, because these are deadlines, not announced filing dates.

## Done when

1. On load, the home page shows the progress strip, the Now reading card, and all 50 companies as tiles on one screen at 1400px. The private toggle hides and shows the 7 private tiles.
2. With `serve.py` running, Mark read on the NVIDIA queue item → fill one answer → Save:
   - creates `notes/<date>-nvda-10-k.md` matching the template, committed and pushed;
   - the NVIDIA tile turns green with the flip animation;
   - the bar shows 1 of 43 (private toggle off);
   - today's week dot fills;
   - the queue advances to TSMC.
   - All of this happens without a reload.
3. Save without notes creates a valid note, and the build passes.
4. Editing that note from the NVIDIA page overwrites the same file.
5. The site opened from disk shows the "start serve.py" message on Mark read, and the typed draft survives a reload.
6. Logos show in monochrome for the 17 supplied ids, and letter squares for the rest.
7. The Companies tab is gone and header search finds "hynix" and "SWKS".
8. The NVIDIA company page shows the new order with "More" collapsed and no private-market box.
9. "From your notes" appears after three notes with answers.
10. "Filings due soon" lists Broadcom and Applied Materials while their FY2026 10-Ks are due within 45 days.
11. `data/read.json` is gone, rule 8 in CLAUDE.md is updated, and the build passes with no errors.
