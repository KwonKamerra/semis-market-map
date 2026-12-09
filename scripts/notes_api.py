"""Validation and formatting for notes saved from the site.

Shared by scripts/serve.py (local: writes the file and pushes with git) and
api/note.py (Vercel: commits the file through the GitHub API). Storage is the
caller's job; everything here is pure.
"""

import re
from datetime import date

import build

MAX_ANSWER = 2000
SHORT_TEXT = re.compile(r"^[^\x00-\x1f\x7f]{0,40}$")  # doc, period: one short line
TITLE_TEXT = re.compile(r"^[^\x00-\x1f\x7f]{0,200}$")
ITEM_ID = re.compile(r"^[a-z0-9][a-z0-9._-]{0,99}$")
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,150}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class BadRequest(Exception):
    pass


def _text(body, key, pattern, required=False):
    value = body.get(key) or ""
    if not isinstance(value, str) or not pattern.match(value.strip()):
        raise BadRequest(f"{key} must be short plain text")
    value = value.strip()
    if required and not value:
        raise BadRequest(f"{key} is required")
    return value


def parse_request(body, companies):
    """Validate a POST body against `companies` ({id: company}). Returns clean fields."""
    if not isinstance(body, dict):
        raise BadRequest("expected a JSON object")
    company = body.get("company")
    if company not in companies:
        raise BadRequest("company must be an id in companies.json")
    fields = {
        "company": company,
        "doc": _text(body, "doc", SHORT_TEXT, required=True),
        "period": _text(body, "period", SHORT_TEXT),
        "title": _text(body, "title", TITLE_TEXT),
    }
    source = (body.get("source") or "").strip()
    if source and (not source.startswith("https://") or len(source) > 500 or any(ch.isspace() for ch in source)):
        raise BadRequest("source must be an https:// URL")
    reading = (body.get("reading") or "").strip()
    if reading and not ITEM_ID.match(reading):
        raise BadRequest("reading must be a reading-queue id")
    answers = body.get("answers") or {}
    if not isinstance(answers, dict):
        raise BadRequest("answers must be an object")
    clean = {}
    for key, _ in build.SECTIONS:
        value = answers.get(key) or ""
        if not isinstance(value, str) or len(value) > MAX_ANSWER:
            raise BadRequest(f"each answer must be text of {MAX_ANSWER} characters or less")
        clean[key] = value
    fields.update(source=source, reading=reading, answers=clean)
    if not fields["title"]:
        fields["title"] = f"{companies[company]['name']} {fields['doc']}" + (f", {fields['period']}" if fields["period"] else "")

    slug = body.get("slug")
    if slug:  # edit
        if not isinstance(slug, str) or not SLUG.match(slug):
            raise BadRequest("bad slug")
        fields["slug"] = slug
    else:  # create
        date_read = body.get("date_read") or date.today().isoformat()
        if not isinstance(date_read, str) or not DATE.match(date_read):
            raise BadRequest("date_read must be YYYY-MM-DD")
        fields["date_read"] = date_read
    return fields


def candidate_slugs(fields, limit=50):
    """Filenames to try for a new note: base, base-2, base-3, ..."""
    doc_slug = re.sub(r"[^a-z0-9]+", "-", fields["doc"].lower()).strip("-") or "note"
    base = f"{fields['date_read']}-{fields['company']}-{doc_slug}"
    yield base
    for n in range(2, limit + 1):
        yield f"{base}-{n}"


def compose(fields, slug, existing_text=None):
    """Build the note file. Edits keep the existing note's read date and reading id. Returns (text, parsed note)."""
    if existing_text is not None:
        old, err = build.parse_note_text(existing_text, slug)
        if err:
            raise BadRequest(f"existing note can't be parsed: {err}")
        date_read, reading = old["date_read"], fields["reading"] or old.get("reading", "")
    else:
        date_read, reading = fields["date_read"], fields["reading"]
    meta = {"title": fields["title"], "company": fields["company"], "doc": fields["doc"], "period": fields["period"],
            "date_read": date_read, "reading": reading, "source": fields["source"]}
    text = build.format_note(meta, fields["answers"])
    note, err = build.parse_note_text(text, slug)
    if err:
        raise BadRequest(f"note would be invalid: {err}")
    return text, note
