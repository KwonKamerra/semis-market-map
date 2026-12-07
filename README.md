# semis-market-map

A personal research tool that maps the semiconductor value chain (its layers, the major players in each, and how they connect) and keeps a log of the filings I've read along with my takeaways from each. The reference design is [`KwonKamerra/experience-economy-v3`](https://github.com/KwonKamerra/experience-economy-v3), which is used read-only for layout and conventions.

## Run it

```
python3 scripts/serve.py   # builds, opens http://localhost:8000, saves reading ticks to the repo
```

`serve.py` writes each tick on the "Next to read" panel to `data/read.json`, then commits and pushes that file alone a few seconds later, so other devices and the other Claude sessions see it (`--no-push` keeps it local). Opening `index.html` directly still works after `python3 scripts/build.py` and shows ticks already in the repo, but new ticks made that way stay in that browser and never reach the repo. If the server stops while the page is open, ticks are held in the browser and saved to the repo the next time the page is opened through `serve.py`.

Re-run the build after pulling or after editing anything in `data/` or `notes/`.

## Layout

- `data/layers.json`: the six layers, their sub-segments, dynamics, and a `view` field for my own take (blank until I write it).
- `data/companies.json`: one entry per company. Facts only. `sources` lists the URLs behind an entry; every `watch` item and every deal from 2025 on must carry a `source` (https). See `docs/specs/company-fields-v2.md` for the full field list.
- `data/reading.json`: the reading queue research maintains; the Map page shows the next three unread items. Ticks are saved to `data/read.json` by `serve.py`; an item also counts as read once a note matches its `company`, `doc` and `period`.
- `notes/`: one markdown file per document read. Start from `notes/_template.md`.
- `scripts/build.py`: validates everything and bundles it for the site. A failed check means nothing is written.
- `index.html`, `assets/`: the static site (Map, Companies, Reading log). Markdown libraries are vendored in `assets/vendor/`.
