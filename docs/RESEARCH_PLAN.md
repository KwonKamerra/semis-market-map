# Research Plan

The shared plan for what the map covers and why. Every chat works from this file. Keep it short and current; update it whenever a decision changes. Owner: the research-strategy chat (Cowork). Last updated 2026-12-07.

## Purpose

Give a TMT banker's mental model of semiconductors: who matters in each layer, who competes with whom, who could buy whom, how each business makes money, and what moves value. Coverage serves that goal, not completeness.

**Current priority (user, 2026-12-07):** every company sits in the correct section, and its description is accurate. Don't add or maintain financial data (funding, valuations, revenue, margins) unless the user asks. Rule: a company shown in a section never also appears in that section's "others" list.

**What the site is for (user, 2026-12-07):** seeing the landscape, logging short notes on filings read, and tracking reading progress. Laptop only; no phone or hosting work. The approved redesign is specced in `docs/specs/home-and-logging.md`.

## Coverage criteria

A company gets a full entry if it passes at least one test **and** adds something the map doesn't already show.

1. **Scale.** Top 3 by revenue in its sub-segment, or a public market cap of at least $10B.
2. **Chokepoint.** One of three or fewer qualified suppliers for a step that limits industry output (EUV, HBM, hybrid bonding, leading-edge foundry).
3. **Deal relevance.** A party to a deal of $1B or more announced, pending or closed in the last 24 months, or a live situation: reported approaches, sponsor control with an exit clock, an activist, or a controlling holder.
4. **Teaching value.** The clearest filing for a business model no other entry teaches. Cap: about 10% of entries.

Excluded or kept to "others" chips only:
- Companies whose main business isn't chips or a direct chip input (servers, ODMs, networking systems, power and cooling).
- China-domiciled companies that US advisers can't act for, unless they set global pricing (SMIC is the exception).
- End Markets entries, unless the company's capex or deals directly move chip valuations. The current hyperscalers and Apple meet that test, so this layer gets few additions.

**Coverage follows reading (2026-12-07).** Add a company when it enters the reading queue, or when the map looks wrong without it. Every reading-queue item must name a company on the map. There is no size target; above about 70 entries, tiles stop fitting on one screen. Today all 50 entries pass at least one test, so there are no cuts.

## Private companies

A private company gets an entry only if both of these hold:
- **Size.** Its last primary valuation or secondary-implied value is at least $3B.
- **Event or comparison.** It has a credible IPO or sale within about 24 months (a confidential filing, banks hired, a stated IPO year, sponsor control or reported approaches), or it is a top challenger that public companies are valued against.

Limit: about 10 private entries. Each carries only what the build requires (a sourced last round) plus its likely exit path. Valuation figures are used to decide inclusion, not tracked; the Caplight secondary values entered on 2026-12-07 won't be refreshed. When a company lists, it becomes a public entry. When it's acquired, its entry is replaced by a deal on the acquirer.

Excluded: companies already absorbed (Groq, licensed to NVIDIA; Celestial AI, bought by Marvell), state-directed projects (Rapidus) and China-domiciled privates (CXMT, YMTC).

Phase 3 of the spec shipped, and the seven planned private entries were added on 2026-12-07.

## Structure decisions

- **2026-12-07: Split "Networking & custom silicon" into "Custom silicon (ASICs)" and "Connectivity & optical".** The two biggest AI hardware debates (custom versus merchant accelerators, and copper versus optics) involve different peer groups. Marvell–Lumentum makes optical components a semiconductor M&A category. Placement: Broadcom is primary in custom; Marvell is primary in connectivity; MediaTek also appears under custom.
- **2026-12-07: Added "Back-end & packaging equipment" under Equipment & Materials.** HBM stacking made bonding tools a chokepoint, and Besi drew reported approaches from Lam and Applied in 2026. Renamed "Deposition & etch" to "Deposition, etch & other process steps" so implant and anneal (Axcelis, Veeco) have a home.
- **End Markets stays a context layer.** "Automotive & industrial" has no company entries on purpose: the analog and power companies in Layer 2 are the read-through. This is not a gap.
- **No systems or AI-infrastructure layer.** Tradeoff: rack-scale selling (NVIDIA systems, AMD buying ZT) blurs the line, so the map misses deal flow among server makers and networking-equipment vendors. Revisit only if hardware coverage becomes a goal.
- **Fields:** see `docs/specs/company-fields-v2.md`. Phase 1 (sources) shipped 2026-12-07. **The user dropped phase 2 on 2026-12-07** (revenue, margins, market cap, competitors, control, deal terms, Deals view); don't propose those again unless the user raises them. Phase 3 is next: private companies, hidden by default behind a toggle, and a reading queue on the Map page. No existing field gets cut.

## Priority list

Phase 1 (source fields) and phase 3 (private companies) have shipped. Batch 7 is done. Under "coverage follows reading", the batches below are a candidate pool, not a queue: a company moves onto the map when a filing of its enters the reading queue. Skyworks was added on 2026-12-07 for that reason.

| # | Batch | Companies | Why now |
|---|---|---|---|
| 1 | Live deals and new listings | Lumentum, Skyworks, Silicon Labs, Axcelis, Veeco, BE Semiconductor (Besi), Cerebras | Every one has a live or just-closed deal, or a 2026 IPO. |
| 2 | Deal backfill on existing entries | NVIDIA–Groq; Intel (US government stake, NVIDIA stake, Fab 34 JV buyback, Altera); Marvell (Celestial AI, auto Ethernet sale); AMD–World Labs; ADI (Empower, Alif); Qualcomm–Alphawave; Applied's 9% Besi stake; Synopsys and Cadence portfolio moves; Infineon–ams OSRAM sensors | The deals lists stop in 2025, which understates the most active acquirers. |
| 3 | AI connectivity and compute challengers | Astera Labs, Credo, Coherent, Alchip | These are the peer groups for the two new sub-segments. |
| 4 | Mid-cap pool for "who buys whom" | Renesas, Lattice, Allegro, Wolfspeed | These are likely targets and acquirers in analog, power and FPGAs, where mid-cap M&A happens. |
| 5 | Equipment and materials gaps | ASM International, Onto Innovation, MKS, Disco, SUMCO | They fill thin sub-segments with chokepoint suppliers. |
| 6 | Memory and foundry gaps | SanDisk, Kioxia, Tower Semiconductor | NAND is currently represented only by companies that also make DRAM, and specialty foundry by one company. |
| 7 | Private companies | **Done 2026-12-07:** Altera, SambaNova, Etched, Ayar Labs, Lightmatter, Tenstorrent, SiFive. OpenAI as an End Markets customer is still pending a status check. | Round data comes from public sources because this Caplight account can't access funding rounds; Caplight supplies the secondary-implied values. |

Private-company snapshot (2026-12-07, used to rank the batch; now superseded by the entries in `data/companies.json`):
- **Altera.** Silver Lake owns 51% and Intel 49%. The 2025 sale valued it at $8.75B, and it has filed confidentially for an IPO.
- **SambaNova.** Raised a $1B Series F at $11B in July 2026. Caplight's secondary estimate is about $8.4B. Its CEO has named 2027 as the target year for an IPO.
- **Etched.** Caplight's secondary estimate is about $25.6B.
- **Ayar Labs.** Caplight's secondary estimate is about $6.4B; an SPV trade in September 2026 implied about $7.0B.
- **Tenstorrent.** Caplight's secondary estimate is about $5.0B.
- **Lightmatter.** Caplight's secondary estimate is about $4.1B; direct trades in September and October 2026 implied $4.5–4.8B.
- **SiFive.** Caplight's fund-mark estimate is about $4.0B.

Corrections made 2026-12-07: SK Hynix now lists ADRs on Nasdaq (SKHY) and files with the SEC. Micron is no longer the only US-listed DRAM maker. Skyworks closed its combination with Qorvo on 2026-10-05.

## Reading plan

The queue lives in `data/reading.json`; the array order is the reading order. Once spec phase 3b ships, the Map page shows the first three unread items. Research maintains the list; the user only reads and checks items off.

Rules:
- **Mostly 10-Ks and 20-Fs** (the user's preference). Merger documents (S-4, merger proxy) are allowed, but at most one in any five items.
- **Each item** needs a filed or verified filing, an https link to SEC EDGAR or the company's investor-relations site, and a one-line "why" that says what to read it for.
- **Refresh** when: a queued company files a newer annual report; fewer than three unread items remain; a batch adds companies that change which filings matter most. Bump `updated` each time.
- **Ids are permanent.** Never reuse one; read state carries over by id.
- Research can't see the user's check-offs (they're stored in the browser). Notes in `notes/` and what the user says are the signal for what has been read.

Pending additions, each once it's filed: Broadcom's FY2026 10-K, Applied Materials' FY2026 10-K (its fiscal year ended 2026-10-25), and the Marvell–Lumentum S-4.

## Sources for this plan

- Skyworks–Qorvo close, 2026-10-05: https://www.morningstar.com/news/globe-newswire/9839525/skyworks-completes-combination-with-qorvo
- Skyworks–Qorvo S-4 filed 2025-12-04, effective 2025-12-23: https://ir.qorvo.com/node/25411/html
- Axcelis–Veeco timing (SAMR pending, close by end of Q1 2027): https://www.sec.gov/Archives/edgar/data/0001113232/000110465926120939/tm2628711d1_ex99-1.htm
- Marvell–Lumentum: https://www.sec.gov/Archives/edgar/data/0001633978/000119312526442758/d163169d8k.htm
- Besi takeover interest: https://www.trendforce.com/news/2026/03/13/news-hybrid-bonding-leader-besi-reportedly-draws-takeover-interest-lam-applied-materials-rumored/
- Cerebras IPO: https://www.cerebras.ai/press-release/cerebras-systems-announces-closing-of-initial-public-offering
- SK Hynix ADR listing: https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-40
- Altera confidential IPO filing: https://www.mobileworldlive.com/network-tech/intel-backed-altera-files-for-ipo/
- SambaNova Series F and IPO comment: https://www.cnbc.com/2026/07/08/sambanova-ai-chip-funding-valuation.html
- Marvell–Celestial AI close: https://www.marvell.com/company/newsroom/marvell-completes-acquisition-of-celestial-ai.html
- NVIDIA–Groq structure: https://www.tomshardware.com/tech-industry/semiconductors/nvidia-confirms-20-billion-groq-deal-to-bolster-ai-inference-dominance
- Private-company secondary estimates: Caplight, pulled 2026-12-07
