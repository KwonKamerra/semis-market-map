# semis-market-map

A personal research tool that maps the semiconductor value chain (its layers, the major players in each, and how they connect) and keeps a log of the filings I've read along with my takeaways from each. The reference design is [`KwonKamerra/experience-economy-v3`](https://github.com/KwonKamerra/experience-economy-v3), which is used read-only for layout and conventions.

## Run it

```
python3 scripts/serve.py   # builds, opens http://localhost:8000, saves notes to the repo
```

A read is a note file in `notes/`; there is no other read state. "Mark read" on the home page or any company page opens a short form, and `serve.py` writes the note, rebuilds the site and, a few seconds after the last change, commits and pushes that file alone (`--no-push` keeps it local). Opening `index.html` straight from disk still shows everything after `python3 scripts/build.py`, but can't save: the form keeps your draft and tells you to start `serve.py`.

Re-run the build after pulling or after editing anything in `data/` or `notes/`.

## Layout

- `data/layers.json`: the six layers, their sub-segments, dynamics, and a `view` field for my own take (blank until I write it).
- `data/companies.json`: one entry per company. Facts only. `sources` lists the URLs behind an entry; every `watch` item and every deal from 2025 on must carry a `source` (https). See `docs/specs/company-fields-v2.md` for the full field list.
- `data/reading.json`: the reading queue research maintains; the home page shows the first unread item. An item counts as read once a note has `reading: <item id>`, or matches its `company`, `doc` and `period`.
- `notes/`: one markdown file per document read, normally written from the site. The format is in `notes/_template.md`, and is defined in code in `scripts/build.py` (`format_note`, `parse_answers`).
- `assets/logos/`: monochrome company logos (`<company-id>.svg`), with sources in `SOURCES.md`. Companies without a file get a two-letter square.
- `scripts/build.py`: validates everything and bundles it for the site. A failed check means nothing is written.
- `scripts/serve.py`: local server; `POST /api/note` creates or edits a note (localhost and JSON only).
- `index.html`, `assets/`: the static site (Map, Reading log, company and layer pages, header search).
