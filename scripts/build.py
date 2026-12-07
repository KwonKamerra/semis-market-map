#!/usr/bin/env python3
"""Validate data/*.json and notes/*.md, then write data/bundle.js for the site.

Usage: python3 scripts/build.py
Exits non-zero (and writes nothing) if any check fails.
"""

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
NOTES = ROOT / "notes"
OUT = DATA / "bundle.js"

FILINGS = {"10-K", "20-F", "None (not an SEC filer)"}
DEAL_STATUSES = {"closed", "pending", "terminated", "blocked"}
REQUIRED_NOTE_KEYS = ("title", "company", "doc", "date_read")
FRONT_MATTER = re.compile(r"\A---\s*\n(.*?)\n---\s*\n?(.*)\Z", re.S)


def load_json(name):
    with open(DATA / name, encoding="utf-8") as f:
        return json.load(f)


def parse_note(path):
    text = path.read_text(encoding="utf-8")
    m = FRONT_MATTER.match(text)
    if not m:
        return None, "missing front matter (--- ... ---) at top of file"
    meta = {}
    for line in m.group(1).splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        key, sep, value = line.partition(":")
        if not sep:
            return None, f"bad front-matter line: {line!r}"
        meta[key.strip()] = value.strip()
    missing = [k for k in REQUIRED_NOTE_KEYS if not meta.get(k)]
    if missing:
        return None, f"missing front-matter keys: {', '.join(missing)}"
    try:
        datetime.strptime(meta["date_read"], "%Y-%m-%d")
    except ValueError:
        return None, f"date_read must be YYYY-MM-DD, got {meta['date_read']!r}"
    meta["slug"] = path.stem
    meta["body"] = m.group(2).strip()
    return meta, None


def main():
    errors = []
    layers = load_json("layers.json")
    companies = load_json("companies.json")

    subsegments = {}
    for layer in layers:
        for sub in layer["subsegments"]:
            subsegments[f"{layer['id']}/{sub['id']}"] = sub

    seen = set()
    for c in companies:
        cid = c.get("id")
        if cid in seen:
            errors.append(f"companies.json: duplicate id {cid!r}")
        seen.add(cid)
        if f"{c.get('layer')}/{c.get('subsegment')}" not in subsegments:
            errors.append(f"{cid}: unknown layer/subsegment {c.get('layer')}/{c.get('subsegment')}")
        for extra in c.get("also_in", []):
            if extra not in subsegments:
                errors.append(f"{cid}: unknown also_in {extra!r}")
        if c.get("filing") not in FILINGS:
            errors.append(f"{cid}: filing must be one of {sorted(FILINGS)}")
        for d in c.get("deals", []):
            if d.get("status") not in DEAL_STATUSES:
                errors.append(f"{cid}: deal status {d.get('status')!r} not in {sorted(DEAL_STATUSES)}")
        for w in c.get("watch", []):
            if not w.get("source"):
                errors.append(f"{cid}: every watch item needs a source")

    notes = []
    for path in sorted(NOTES.glob("*.md")):
        if path.name.startswith("_"):
            continue
        meta, err = parse_note(path)
        if err:
            errors.append(f"notes/{path.name}: {err}")
            continue
        if meta["company"] not in seen:
            errors.append(f"notes/{path.name}: company {meta['company']!r} is not an id in companies.json")
            continue
        notes.append(meta)
    notes.sort(key=lambda n: (n["date_read"], n["slug"]), reverse=True)

    if errors:
        print("Build failed:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    bundle = {
        "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "layers": layers,
        "companies": companies,
        "notes": notes,
    }
    OUT.write_text("window.SEMIS = " + json.dumps(bundle, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"Built {OUT.relative_to(ROOT)}: {len(layers)} layers, {len(companies)} companies, {len(notes)} notes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
