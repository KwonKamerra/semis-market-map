#!/usr/bin/env python3
"""Validate data/*.json and notes/*.md, then write data/bundle.js for the site.

Usage: python3 scripts/build.py
Exits non-zero (and writes nothing) if any check fails.

The note-file format (front matter + four answer sections) is defined here and
shared with scripts/serve.py, which writes notes from the site.
"""

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
NOTES = ROOT / "notes"
LOGOS = ROOT / "assets" / "logos"
OUT = DATA / "bundle.js"

FILINGS = {"10-K", "20-F", "None (not an SEC filer)", "Private"}
READING_REQUIRED = ("id", "company", "doc", "title", "url", "why")
DEAL_STATUSES = {"closed", "pending", "terminated", "blocked"}
REQUIRED_NOTE_KEYS = ("title", "company", "doc", "date_read")
NOTE_KEYS_ORDER = ("title", "company", "doc", "period", "date_read", "reading", "source")
SOURCED_DEAL_YEAR = 2025  # deals from this year on must carry a source
FRONT_MATTER = re.compile(r"\A---\s*\n(.*?)\n---\s*\n?(.*)\Z", re.S)
HTML_COMMENT = re.compile(r"<!--.*?-->", re.S)

# The four answer sections of a note, in file order: (key, heading).
SECTIONS = (
    ("what", "What it does"),
    ("surprised", "What surprised me"),
    ("unclear", "What I still don't get"),
    ("other", "Other notes"),
)
HEADING_TO_KEY = {heading.lower(): key for key, heading in SECTIONS}


def load_json(name):
    with open(DATA / name, encoding="utf-8") as f:
        return json.load(f)


# ── Note format ──────────────────────────────────────


def parse_answers(body):
    """Split a note body into the four answers plus any other text (hand-written extras)."""
    answers = {key: [] for key, _ in SECTIONS}
    extra, current = [], None
    for line in HTML_COMMENT.sub("", body).splitlines():
        if line.startswith("## "):
            key = HEADING_TO_KEY.get(line[3:].strip().lower())
            if key:
                current = key
                continue
            current = None
        if line.startswith("\\#"):
            line = line[1:]  # answers escape a leading "#" so it can't become a heading
        (answers[current] if current else extra).append(line)
    return {k: "\n".join(v).strip() for k, v in answers.items()}, "\n".join(extra).strip()


def format_note(meta, answers):
    """Render a note file. Front-matter values are single-line; answers keep their line breaks."""
    lines = ["---"]
    for key in NOTE_KEYS_ORDER:
        value = meta.get(key)
        if value:
            lines.append(f"{key}: {' '.join(str(value).split())}")
    lines.append("---")
    for key, heading in SECTIONS:
        text = (answers.get(key) or "").strip().replace("\r\n", "\n")
        text = "\n".join("\\" + ln if ln.startswith("#") else ln for ln in text.splitlines())
        lines += ["", f"## {heading}"] + ([text] if text else [])
    return "\n".join(lines) + "\n"


def parse_note_text(text, slug):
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
    errs = []
    check_date(meta["date_read"], "%Y-%m-%d", "date_read", errs)
    if errs:
        return None, errs[0]
    meta["slug"] = slug
    meta["answers"], meta["extra"] = parse_answers(m.group(2))
    return meta, None


def parse_note(path):
    return parse_note_text(path.read_text(encoding="utf-8"), path.stem)


# ── Checks ───────────────────────────────────────────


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
    """Private companies carry a sourced last round (spec company-fields-v2 3a)."""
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


def check_company(c, subsegments, errors):
    cid = c.get("id")
    if f"{c.get('layer')}/{c.get('subsegment')}" not in subsegments:
        errors.append(f"{cid}: unknown layer/subsegment {c.get('layer')}/{c.get('subsegment')}")
    for extra in c.get("also_in", []):
        if extra not in subsegments:
            errors.append(f"{cid}: unknown also_in {extra!r}")
    if c.get("filing") not in FILINGS:
        errors.append(f"{cid}: filing must be one of {sorted(FILINGS)}")
    for i, src in enumerate(c.get("sources") or []):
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


def load_reading(ids, errors):
    """The reading queue research maintains in data/reading.json."""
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
        if item.get("company") and item["company"] not in ids:
            errors.append(f"{where}: company {item['company']!r} is not an id in companies.json")
        if "filed" in item:
            check_date(item["filed"], "%Y-%m-%d", f"{where}: filed", errors)
    return reading


# ── Build ────────────────────────────────────────────


def main():
    errors, no_sources, notes_warnings = [], [], []
    layers = load_json("layers.json")
    companies = load_json("companies.json")

    subsegments = {f"{l['id']}/{s['id']}": s for l in layers for s in l["subsegments"]}
    ids = set()
    for c in companies:
        if c.get("id") in ids:
            errors.append(f"companies.json: duplicate id {c.get('id')!r}")
        ids.add(c.get("id"))
    for c in companies:
        if not c.get("sources"):
            no_sources.append(c.get("id"))
        check_company(c, subsegments, errors)

    reading = load_reading(ids, errors)
    reading_ids = {item.get("id") for item in reading.get("items", [])}

    notes = []
    for path in sorted(NOTES.glob("*.md")):
        if path.name.startswith("_"):
            continue
        meta, err = parse_note(path)
        if err:
            errors.append(f"notes/{path.name}: {err}")
            continue
        if meta["company"] not in ids:
            errors.append(f"notes/{path.name}: company {meta['company']!r} is not an id in companies.json")
            continue
        if meta.get("reading") and meta["reading"] not in reading_ids:
            notes_warnings.append(f"{path.name} (reading: {meta['reading']})")
        notes.append(meta)
    notes.sort(key=lambda n: (n["date_read"], n["slug"]), reverse=True)

    logos = sorted(p.stem for p in LOGOS.glob("*.svg")) if LOGOS.exists() else []

    if no_sources:
        print(f"Warning: {len(no_sources)} of {len(companies)} companies have no sources: {', '.join(no_sources)}")
    if notes_warnings:
        print(f"Note: these notes point at reading ids no longer in reading.json (fine once items rotate out): {', '.join(notes_warnings)}")
    if errors:
        print("Build failed:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    bundle = {
        "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "built_ts": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "layers": layers,
        "companies": companies,
        "notes": notes,
        "reading": reading,
        "logos": logos,
    }
    OUT.write_text("window.SEMIS = " + json.dumps(bundle, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"Built {OUT.relative_to(ROOT)}: {len(layers)} layers, {len(companies)} companies, "
          f"{len(notes)} notes, {len(reading['items'])} reading items, {len(logos)} logos")
    return 0


if __name__ == "__main__":
    sys.exit(main())
