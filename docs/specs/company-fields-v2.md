# Spec: company fields v2

Status: ready to implement. Written by Cowork (research) on 2026-12-07. Implementer: the main chat or Claude Code.

## Goal

Make the map answer a banker's four questions for any company: how big it is, who it competes with, who controls it, and what deals it has done. Also, every fact in `data/` should carry a source, which today's schema can't do. Phase 1 blocks all new content, so ship it first, even on its own.

## Phase 1: sources (blocks new content)

**Data**
- Company: add `sources: [{ "label": string, "url": string }]`. These are the URLs behind the entry's facts (filing, investor-relations page, press release).
- Deal: add `source: string` (a URL).

**Build (`scripts/build.py`)**
- A deal with `year >= 2025` and no `source` fails the build.
- A company with no `sources` produces a warning, not a failure, so the 42 legacy entries still build. Print the count of unsourced companies.
- Every URL must start with `https://`.

**Site**
- The company page gets a "Sources" list at the bottom.
- Each deal row gets a "Source ↗" link when its source is present.

**Done when** a new company with sources and sourced deals builds and shows its links, and a 2026 deal with no source fails the build.

## Phase 2: scale, competitors, control, deal terms

**Data**
- `fin: { "fy": "FY2026", "revenue_usd_bn": number, "gross_margin_pct": number, "source": url }`. Use GAAP figures from the latest annual filing, converted to USD at the filing's stated rate for non-US filers. This changes once a year.
- `mkt_cap: { "usd_bn": number, "as_of": "YYYY-MM-DD", "source": url }`. This value goes stale, so the site always shows its as-of date.
- `competes_with: [company ids]`. Use only direct rivals in the same product category, not every company in the same sub-segment. Pairs don't have to be listed on both companies.
- `control: { "text": string, "source": url }`. Name holders who limit what M&A can happen: a parent company, a sponsor, a government stake, or a stake above 10% (for example, SoftBank in Arm, Mubadala in GlobalFoundries, the US government in Intel). Leave it out when there's no such holder.
- Deal: add `value_usd_bn` (headline enterprise or equity value as announced, or null if undisclosed), `role` (`acquirer` | `target` | `seller` | `investor` | `investee` | `licensor` | `licensee`), and an optional `counterparty` (a company id when the other party is on the map).

**Build**
- Validate that `competes_with` and `counterparty` ids exist.
- Validate `role` against its allowed values.
- If `fin` or `mkt_cap` is present, it must include its `source`.

**Site**
- On the company page, add fact tiles for Revenue (with FY), Gross margin and Market cap (with as-of date), plus a Control line. Show "Competes with" as chips that link to each company.
- In the Companies table, add sortable Revenue and Market cap columns.
- **New "Deals" view.** One table of every deal across all companies: year, acquirer or investor, target, value, status and layer, sortable and filterable by layer and status. A deal entered on both parties appears once: dedupe on `counterparty` plus year. This is the precedent-transactions list.

**Done when** NVIDIA, Broadcom and TI show revenue, gross margin, market cap and competitors; the Deals view lists every deal with no duplicates; and sorting by market cap works.

## Phase 3: private companies

**Data**
- Allow `filing: "Private"` and `ticker: ""` (ticker becomes optional).
- `private: { "last_round": { "name": string, "date": "YYYY-MM", "amount_usd_bn": number, "post_money_usd_bn": number|null, "lead": string, "source": url }, "secondary": { "implied_value_usd_bn": number, "as_of": "YYYY-MM-DD", "source": "Caplight" }, "exit_path": string }`.

**Build**
- Accept `"Private"` in `FILINGS`.
- Require `private.last_round.source`.

**Site**
- Add a "Private" column or group in the Companies table, and a "Private" badge on map chips.
- The company page shows last round, post-money and secondary value, each with its date.
- Search must not crash on an empty ticker (`app.js` line 148 calls `c.ticker.toLowerCase()`).

**Done when** a private company (Altera is the first planned) builds, shows in the map and table with a Private badge, and displays dated valuation data.

## Out of scope

Live price feeds, deal advisers, and per-segment revenue. Revisit advisers once the Deals view exists.
