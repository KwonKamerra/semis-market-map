# semis-market-map

A personal research tool that maps the semiconductor value chain (its layers, the major players in each, and how they connect) and keeps a log of the filings I've read along with my takeaways from each. The reference design is [`KwonKamerra/experience-economy-v3`](https://github.com/KwonKamerra/experience-economy-v3), which is used read-only for layout and conventions.

## Run it

**Hosted (normal use):** https://semis-market-map.vercel.app. The site runs on Vercel, which rebuilds it from `main` on every push, including notes pushed by other chats, so it is never behind GitHub. "Mark read" on the hosted site commits the note to GitHub through `api/note.py`. Vercel then redeploys in about a minute; the page shows the note immediately in the meantime.

**Local (optional):** `python3 scripts/serve.py` builds, opens http://localhost:8000 and saves notes by writing the file, then committing and pushing it (`--no-push` keeps it local). Opening `index.html` straight from disk shows everything after `python3 scripts/build.py`, but can't save.

### Vercel setup (once)

1. In Vercel, **Add New → Project**, import `KwonKamerra/semis-market-map`. Leave Framework Preset as **Other**; `vercel.json` sets the build command and output folder.
2. On GitHub, create a fine-grained token (Settings → Developer settings → Fine-grained tokens): repository access **only this repo**, permission **Contents: Read and write**.
3. In the Vercel project, **Settings → Environment Variables**: `GITHUB_TOKEN` = that token, `NOTES_PASSCODE` = a passcode of your choice (the site asks for it once per browser). Redeploy.
4. **Settings → Deployment Protection → Vercel Authentication**, scope **All Deployments** if your plan offers it, so only you (logged in to Vercel) can open the site.

## Layout

- `data/layers.json`: the six layers, their sub-segments, dynamics, and a `view` field for my own take (blank until I write it).
- `data/companies.json`: one entry per company. Facts only. `sources` lists the URLs behind an entry; every `watch` item and every deal from 2025 on must carry a `source` (https). See `docs/specs/company-fields-v2.md` for the full field list.
- `data/reading.json`: the reading queue research maintains; the home page shows the first unread item. An item counts as read once a note has `reading: <item id>`, or matches its `company`, `doc` and `period`.
- `notes/`: one markdown file per document read, normally written from the site. The format is in `notes/_template.md`, and is defined in code in `scripts/build.py` (`format_note`, `parse_answers`).
- `assets/logos/`: monochrome company logos (`<company-id>.svg`), with sources in `SOURCES.md`. Companies without a file get a two-letter square.
- `scripts/build.py`: validates everything and bundles it for the site. A failed check means nothing is written.
- `scripts/notes_api.py`: note validation and formatting shared by both save paths.
- `api/note.py`, `api/health.py`: Vercel functions; `POST /api/note` creates or edits a note by committing to GitHub (needs the passcode).
- `scripts/serve.py`: local server with the same `POST /api/note`, writing to disk (localhost and JSON only).
- `vercel.json`: Vercel build (runs `scripts/build.py`, publishes only `index.html`, `assets/` and `data/bundle.js` from `public/`).
- `index.html`, `assets/`: the static site (Map, Reading log, company and layer pages, header search).
