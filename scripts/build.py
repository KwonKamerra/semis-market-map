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

FILINGS = {"10-K", "20-F", "None (not an SEC filer)", "Private"}
READING_REQUIRED = ("id", "doc", "title", "url", "why")
DEAL_STATUSES = {"closed", "pending", "terminated", "blocked"}
REQUIRED_NOTE_KEYS = ("title", "company", "doc", "date_read")
SOURCED_DEAL_YEAR = 2025  # deals from this year on must carry a source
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


def check_url(url, where, errors):
    if not isinstance(url, str) or not url.startswith("https://"):
        errors.append(f"{where}: URL must start with https:// (got {url!r})")


def check_date(value, fmt, where, errors):
    # strptime alone accepts "2026-1-1", so also require zero-padded fields.
    shown = fmt.replace("%Y", "YYYY").replace("%m", "MM").replace("%d", "DD")
    pattern = re.sub(r"[A-Z]", r"\\d", shown)
    try:
        ok = bool(re.fullmatch(pattern, str(value))) and bool(datetime.strptime(str(value), fmt))
    except ValueError:
        ok = False
    if not ok:
        errors.append(f"{where}: must be {shown} (got {value!r})")


def check_private(c, errors):
    """Spec company-fields-v2 3a: private companies carry a sourced last round."""
    cid, priv = c.get("id"), c.get("private")
    if c.get("filing") != "Private":
        if priv is not None:
            errors.append(f'{cid}: a `private` block needs filing "Private"')
        return
    rnd = (priv or {}).get("last_round") or {}
    if not rnd.get("source"):
        errors.append(f"{cid}: private companies need private.last_round.source")
    else:
        check_url(rnd["source"], f"{cid}: private.last_round.source", errors)
    if "date" in rnd:
        check_date(rnd["date"], "%Y-%m", f"{cid}: private.last_round.date", errors)
    sec = (priv or {}).get("secondary")
    if sec and "as_of" in sec:
        check_date(sec["as_of"], "%Y-%m-%d", f"{cid}: private.secondary.as_of", errors)


def load_reading(ids, errors):
    """Spec company-fields-v2 3b: the reading queue research maintains in data/reading.json."""
    path = DATA / "reading.json"
    if not path.exists():
        return {"updated": None, "items": []}
    reading = load_json("reading.json")
    if reading.get("updated"):
        check_date(reading["updated"], "%Y-%m-%d", "reading.json: updated", errors)
    seen_ids = set()
    for i, item in enumerate(reading.get("items", [])):
        where = f"reading.json: item {item.get('id') or i}"
        for key in READING_REQUIRED:
            if not item.get(key):
                errors.append(f"{where}: missing {key}")
        if item.get("id") in seen_ids:
            errors.append(f"{where}: duplicate id")
        seen_ids.add(item.get("id"))
        if item.get("url"):
            check_url(item["url"], where, errors)
        if "company" in item and item["company"] not in ids:
            errors.append(f"{where}: company {item['company']!r} is not an id in companies.json")
        if "filed" in item:
            check_date(item["filed"], "%Y-%m-%d", f"{where}: filed", errors)
    return reading


def load_read_state(reading, errors, warnings_out):
    """data/read.json: reading-queue items the user ticked, written by scripts/serve.py."""
    path = DATA / "read.json"
    if not path.exists():
        return {}
    read = load_json("read.json").get("read", {})
    if not isinstance(read, dict):
        errors.append("read.json: `read` must be an object of {item id: YYYY-MM-DD}")
        return {}
    known = {item.get("id") for item in reading.get("items", [])}
    for item_id, when in read.items():
        check_date(when, "%Y-%m-%d", f"read.json: {item_id}", errors)
        if item_id not in known:
            warnings_out.append(item_id)
    return read


def main():
    errors = []
    warnings = []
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
        sources = c.get("sources") or []
        if not sources:
            warnings.append(cid)
        for i, src in enumerate(sources):
            if not src.get("label"):
                errors.append(f"{cid}: sources[{i}] needs a label")
            check_url(src.get("url"), f"{cid}: sources[{i}]", errors)
        for d in c.get("deals", []):
            where = f"{cid}: deal {d.get('year')} {d.get('deal', '')[:40]!r}"
            if d.get("status") not in DEAL_STATUSES:
                errors.append(f"{where}: status {d.get('status')!r} not in {sorted(DEAL_STATUSES)}")
            if "source" in d:
                check_url(d["source"], where, errors)
            elif isinstance(d.get("year"), int) and d["year"] >= SOURCED_DEAL_YEAR:
                errors.append(f"{where}: deals from {SOURCED_DEAL_YEAR} on need a source")
        check_private(c, errors)
        for w in c.get("watch", []):
            if not w.get("source"):
                errors.append(f"{cid}: every watch item needs a source")
            else:
                check_url(w["source"], f"{cid}: watch {w.get('date')}", errors)

    reading = load_reading(seen, errors)
    stale_read = []
    read_state = load_read_state(reading, errors, stale_read)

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

    if warnings:
        print(f"Warning: {len(warnings)} of {len(companies)} companies have no sources: {', '.join(warnings)}")

    if stale_read:
        print(f"Note: read.json lists ids no longer in reading.json (kept, ignored): {', '.join(stale_read)}")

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
        "reading": reading,
        "read": read_state,
    }
    OUT.write_text("window.SEMIS = " + json.dumps(bundle, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"Built {OUT.relative_to(ROOT)}: {len(layers)} layers, {len(companies)} companies, {len(notes)} notes, {len(reading['items'])} reading items")
    return 0


if __name__ == "__main__":
    sys.exit(main())
