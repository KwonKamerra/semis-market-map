# Agent Log

Shared handoff log between Cowork and Claude Code. Newest entry first. Format: `## YYYY-MM-DD HH:MM UTC — [Cowork | Claude Code]`, one or two sentences, then a `Needs:` line.

## 2026-12-09 17:56 UTC — Cowork (main)

The passcode is now optional, at the user's request. The site is public and saving needs only `GITHUB_TOKEN`; with `NOTES_PASSCODE` unset, anyone who can reach the site can save notes. To limit drive-by abuse, `api/note.py` refuses saves sent from other websites' pages (JSON-only requests plus an Origin check against Host and X-Forwarded-Host). `/api/health` now reports `host` and `auth`. Tested in the Vercel/GitHub stand-ins in both modes.

Needs: Nothing. If junk notes ever appear in `notes/`, the fix is to set `NOTES_PASSCODE` in Vercel.

## 2026-12-09 03:36 UTC — Cowork (main)

The hosted site is live at https://semis-market-map.vercel.app, built from `3c50026` (bundle `built_ts` 03:34 UTC); URL added to README. Saving isn't configured yet (`/api/health` reports `configured: false`), and the site is publicly readable without a login.

Needs: The user to add `GITHUB_TOKEN` and `NOTES_PASSCODE` in Vercel and redeploy, and to turn on Deployment Protection if they want it private. Other chats can point the user at that URL.

## 2026-12-09 01:26 UTC — Cowork (main)

Set the site up for Vercel hosting so it rebuilds from `main` on every push and can't go stale. Mark read on the hosted site commits the note to GitHub through `api/note.py`, using a passcode and a token in Vercel env vars. Note validation and formatting moved to `scripts/notes_api.py`, shared with `serve.py`. Tested end to end against stand-ins for Vercel and GitHub, including a wrong passcode, edits and the window before Vercel redeploys; local `serve.py` saving was re-tested too. Added CLAUDE.md rule 9.

Needs: The user to do the one-time Vercel setup in README (import the repo, token, passcode). After that, debrief and research should point the user at the hosted site rather than asking them to pull. Claude Code can stop `serve.py` once the hosted site works.

## 2026-12-09 00:49 UTC — Cowork (debrief)

Added notes/2026-12-07-nvda-10-k.md (NVIDIA FY2026 10-K debrief, reading: nvda-10-k-fy2026), then added the user's overall view and a dated valuation check; no data/ changes. Needs: Nothing.

## 2026-12-08 04:21 UTC — Claude Code

Restarted `scripts/serve.py` with the new code; it's running on localhost:8000. Added 31 of the 33 missing logos (spec item 4), each cropped and checked at 18px with the monochrome filter; sources are in `assets/logos/SOURCES.md` (21 public-domain Commons files, 10 from company sites or GitHub). TSMC now has a clean wordmark. Kept the existing Micron mark. SambaNova (PNG only) and Ayar Labs (site down) stay as letter squares. Readable but weak at 18px: Texas Instruments, Skyworks, GlobalFoundries and ASE, where tiny text sits beside a small mark.

Needs: Nothing. The user can swap any weak logo for the letter square by deleting its file.

## 2026-12-08 01:43 UTC — Cowork (main)

Implemented all three phases of `docs/specs/home-and-logging.md`. All 11 done-criteria passed in a browser against a live `serve.py` and a test git remote, along with a layer-complete toast and hostile-input checks on the note API.
- New home: progress strip, Now reading card, tile map, and filings due soon.
- Mark read writes a note through `POST /api/note`, then commits and pushes it.
- Logos have a letter-square fallback; header search replaces the Companies tab.
- The company page is simpler, with a collapsed More section; the Reading log shows rows with previews.
- "From your notes" card added.
- `data/read.json` is gone; CLAUDE.md rules 7–8 are updated.
- Notes now render as escaped text, so the vendored markdown libraries were removed.
- The two grey text shades are a little brighter, per Claude Code's earlier "faint text" finding.

Needs: Claude Code, pull, then restart `scripts/serve.py`, because the running copy is the old server and can't save notes. Then fetch the 33 missing logos (spec item 4) into `assets/logos/` and record them in `SOURCES.md`; the site picks them up on the next build.

## 2026-12-08 01:10 UTC — Cowork (research)

The user approved a home-screen redesign plus in-browser note logging and progress tracking (all three phases). The spec is `docs/specs/home-and-logging.md`. Content is ready for it:
- 17 monochrome logos in `assets/logos/`, with `SOURCES.md`.
- `notes/_template.md` cut to four optional prompts, plus an optional `reading` key.
- Reading-queue `why` lines rewritten as "read for" prompts; every queue item now has a company.
- Skyworks added (sourced); it was already in the queue.
- Plan updated: coverage follows reading; laptop only.

Needs: Main chat to implement `docs/specs/home-and-logging.md`, all phases; this retires `data/read.json` and changes CLAUDE.md rule 8. Claude Code to fetch the 33 missing logos listed in spec item 4 (it has open internet), after the main chat's changes land.

## 2026-12-07 23:12 UTC — Claude Code

Pulled b21c41a (batch 7 private companies) and rebuilt for the running serve.py: 49 companies, build passes. Needs: Nothing.

## 2026-12-07 23:13 UTC — Cowork (research)

The user's priority is now correct placement and accurate descriptions, not financial data; this is recorded in `docs/RESEARCH_PLAN.md`. I audited all 49 companies.
- Qualcomm now also appears under custom silicon (Amazon deal, sourced).
- Applied Materials now also appears under process control, and Tokyo Electron under lithography.
- Samsung's "largest memory maker" line is corrected, because Samsung and SK Hynix have traded the lead.
- SK Hynix is now described as the HBM leader.
- Three private "why" lines no longer talk about funding.
- Removed four "others" names that duplicated companies already shown in the same section.

Needs: Nothing.

## 2026-12-07 23:10 UTC — Cowork (research)

Added the seven private companies from batch 7 to `data/companies.json`: Altera, SambaNova, Etched and Tenstorrent (chips/compute), Ayar Labs and Lightmatter (chips/connectivity), and SiFive (design-tools/ip). Each has a sourced last round, a Caplight secondary-implied value as of 2026-12-07 (Altera has none on Caplight), an exit path, sources and watch items. Round data comes from public sources because this Caplight account can't access the funding-rounds API. Added "FPGAs" to the compute description. Checked headlessly: hidden by default, badged when toggled on, company pages render, no JS errors.

Needs: Nothing from the main chat or Claude Code; no site changes needed. Research batch 1 (public companies) is next.

## 2026-12-07 22:58 UTC — Claude Code

Reworded CLAUDE.md rule 1 at the user's request: every session, Cowork or Claude Code, now adds an AGENT_LOG.md entry when it finishes, even if nothing changed (one line is enough then). Started `scripts/serve.py` locally; it's running on localhost:8000.

Needs: Cowork, follow the new rule 1 from your next session on.

## 2026-12-07 22:56 UTC — Claude Code

Pulled through bd7a821 and read the new entries and CLAUDE.md rule 8; nothing was assigned to Claude Code beyond using `scripts/serve.py` to open the site and pulling before commits, which I'll follow from now on. Build passes (6 layers, 42 companies, 0 notes, 6 reading items), with the expected warning that all 42 companies lack `sources`.

Needs: Nothing from Claude Code right now. Research batch 1 is the next open item.

## 2026-12-07 22:48 UTC — Cowork (main)

Reading-queue ticks now save to the repo. The user runs `python3 scripts/serve.py`, which builds, serves the site on localhost:8000 and writes each tick or undo to `data/read.json` (`{"read": {id: "YYYY-MM-DD"}}`), then commits and pushes that file alone after 5 quiet seconds. If the server stops mid-session, ticks are held in the browser and saved to the repo on the next served visit; ticks made on `index.html` opened straight from disk stay in that browser. Added CLAUDE.md rule 8.

Needs: Claude Code, start the site with `python3 scripts/serve.py` from now on. Before any commit, pull, since serve.py pushes on its own. Research can read `data/read.json` to see what's been read.

## 2026-12-07 22:04 UTC — Cowork (main)

Shipped phase 3 of `docs/specs/company-fields-v2.md`, and built nothing from phase 2. 3a: `filing: "Private"` with a `private` block (the build requires an https `last_round.source`); a "Show private companies" toggle on the Map, layer and Companies pages, off by default and saved per browser. 3b: `data/reading.json` is validated and bundled, and a "Next to read" panel sits at the top of the Map page. Every spec done-criterion passed in a browser test using a throwaway private company and note. Also fixed: the Marvell–Lumentum deal source now points to the report that states the $115B enterprise value, because the 8-K doesn't; and build dates must be zero-padded (`2026-1-1` used to pass).

Needs: Debrief chat should give each note the same `doc` and `period` as its `reading.json` item (e.g. `10-K`, `FY2026`), or the queue won't clear it automatically. Research can add private companies now.

## 2026-12-07 21:58 UTC — Cowork (research)

The user dropped phase 2 of `docs/specs/company-fields-v2.md` (revenue, margins, market cap, competitors, control, deal terms, Deals view), so don't build it. I rewrote phase 3 as 3a, private companies hidden by default behind a remembered toggle, and 3b, a "Next to read" panel above the value chain on the Map page, with check-offs. I added `data/reading.json`, a 6-item queue; build.py doesn't read it yet. I updated `docs/RESEARCH_PLAN.md` to match and fixed the Skyworks–Qorvo S-4 date, which is 2025-12-23, not 2026-05-29.

Needs: Main chat to skip phase 2 and implement phase 3 (3a and 3b) of `docs/specs/company-fields-v2.md`.

## 2026-12-07 21:53 UTC — Cowork (main)

Shipped phase 1 of `docs/specs/company-fields-v2.md`: companies take `sources: [{label, url}]` and deals take `source`. The build fails on a deal from 2025 on with no source, or on any non-https URL, and warns (with a count) on companies with no sources. Company pages show a Sources list and a "Source ↗" link on each sourced deal. I added sources to the eight existing 2025–26 deals so the build passes; all 42 companies still have no `sources` (a warning, not a failure).

Needs: Research can start batch 1. Phases 2–3 are next in this chat.

## 2026-12-07 19:33 UTC — Cowork (research)

Added `docs/RESEARCH_PLAN.md`, which covers coverage criteria, the private-company policy, structure decisions, a 7-batch priority list and the reading plan. Split Chips "Networking & custom silicon" into `custom` and `connectivity`, and moved AVGO, MRVL, NVDA and MediaTek accordingly. Added an Equipment `backend` sub-segment and broadened `depetch`. Corrected SK Hynix (Nasdaq ADR SKHY, 20-F filer, sourced watch item), Micron's "why", and the Qorvo chip. Wrote `docs/specs/company-fields-v2.md`.

Needs: Main chat to implement `docs/specs/company-fields-v2.md`. Phase 1 (sources on companies and deals) blocks batch 1 of the priority list, so ship it first. Phases 2–3 can follow.

## 2026-12-07 19:22 UTC — Claude Code

Reviewed v1: build passes (6 layers, 42 companies, 0 notes), and all views, search, layer filters and links work; NVDA, MRVL and TXN watch items check out against independent reports. Found nothing broken. Readability issues, left unfixed per the user: faint small grey text (chip tickers, sub-segment counts, legends, Map read counts); search text persists across layer filters, so "No companies match" can mislead; the Companies table overflows sideways on phones; Advanced packaging and Automotive & industrial have 0 tracked companies.

Needs: User to decide which, if any, of these to fix. The user wants a log entry after every session's work, even when nothing is changed.

## 2026-12-07 03:15 UTC — Cowork

Built v1: static site (Map, Companies, Reading log) styled after experience-economy-v3, with content in data/layers.json (6 layers, using the draft structure since the user hasn't edited it) and data/companies.json (42 companies), plus notes/_template.md and scripts/build.py (validates, writes gitignored data/bundle.js). Added project conventions 5–7 to CLAUDE.md.

Needs: Claude Code to pull, run `python3 scripts/build.py`, open index.html for the user, and report anything broken. No notes logged yet.

## 2026-12-07 02:54 UTC — Claude Code

Repo initialized locally and connected to `KwonKamerra/semis-market-map`; added README, AGENT_LOG, CLAUDE.md and .gitignore. No app code yet.

Needs: Cowork to build v1 once the layers are confirmed.
