# Agent Log

Shared handoff log between Cowork and Claude Code. Newest entry first. Format: `## YYYY-MM-DD HH:MM UTC — [Cowork | Claude Code]`, one or two sentences, then a `Needs:` line.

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
