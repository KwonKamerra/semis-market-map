#!/usr/bin/env python3
"""Serve the site locally and save notes logged from it.

Usage: python3 scripts/serve.py [--port 8000] [--no-push] [--no-open]

Rebuilds data/bundle.js, serves the repo at http://localhost:PORT and opens it.
"Mark read" on the site posts to /api/note: the note is written to notes/, the
bundle is rebuilt, and a few seconds after the last change the note file alone
is committed and pushed, so other devices and the other Claude sessions see it.
--no-push keeps commits local. Stop with Ctrl+C.
"""

import argparse
import json
import re
import subprocess
import sys
import threading
import webbrowser
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build  # noqa: E402  (shares the note format and paths)

ROOT = build.ROOT
NOTES = build.NOTES
SYNC_DELAY_S = 5
LOCAL_HOSTS = {"localhost", "127.0.0.1"}
MAX_ANSWER = 2000
SHORT_TEXT = re.compile(r"^[^\x00-\x1f\x7f]{0,40}$")       # doc, period: one short line
TITLE_TEXT = re.compile(r"^[^\x00-\x1f\x7f]{0,200}$")
ITEM_ID = re.compile(r"^[a-z0-9][a-z0-9._-]{0,99}$")
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,150}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

file_lock = threading.Lock()


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True)


def rebuild():
    return subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py")], cwd=ROOT, capture_output=True, text=True)


class Syncer:
    """Commits the changed files (and nothing else) shortly after the last change, then pushes."""

    def __init__(self, push):
        self.push = push
        self.timer = None
        self.paths = set()
        self.messages = []
        self.lock = threading.Lock()

    def changed(self, paths, message):
        with self.lock:
            self.paths.update(paths)
            self.messages.append(message)
            if self.timer:
                self.timer.cancel()
            self.timer = threading.Timer(SYNC_DELAY_S, self.sync)
            self.timer.daemon = True
            self.timer.start()

    def sync(self):
        with self.lock:
            paths, self.paths = sorted(self.paths), set()
            messages, self.messages = self.messages, []
        if not paths:
            return
        with file_lock:
            git("add", "--", *paths)
            if git("diff", "--cached", "--quiet", "--", *paths).returncode == 0:
                return
            subject = messages[0] if len(messages) == 1 else f"Notes: {len(messages)} updates"
            body = "\n".join(f"- {m}" for m in messages)
            result = git("commit", "-q", "-m", subject, "-m", body, "--", *paths)
            if result.returncode != 0:
                print(f"[serve] Saved, but could not commit:\n{result.stderr.strip()}", file=sys.stderr)
                return
        print(f"[serve] Committed: {subject}")
        if not self.push:
            return
        pulled = git("pull", "--rebase", "--autostash", "-q")
        if pulled.returncode != 0:
            git("rebase", "--abort")
            print(f"[serve] Committed locally; pull failed, so not pushed. Push later.\n{pulled.stderr.strip()}", file=sys.stderr)
            return
        pushed = git("push", "-q")
        if pushed.returncode != 0:
            print(f"[serve] Committed locally; push failed. Push later.\n{pushed.stderr.strip()}", file=sys.stderr)
        else:
            print("[serve] Pushed.")


class BadRequest(Exception):
    pass


def companies_by_id():
    return {c["id"]: c for c in build.load_json("companies.json")}


def text_field(body, key, pattern, required=False):
    value = body.get(key, "")
    if value is None:
        value = ""
    if not isinstance(value, str) or not pattern.match(value.strip()):
        raise BadRequest(f"{key} must be short plain text")
    value = value.strip()
    if required and not value:
        raise BadRequest(f"{key} is required")
    return value


def save_note(body):
    """Create or overwrite a note from a POST body. Returns (slug, parsed note)."""
    companies = companies_by_id()
    company = body.get("company")
    if company not in companies:
        raise BadRequest("company must be an id in companies.json")
    doc = text_field(body, "doc", SHORT_TEXT, required=True)
    period = text_field(body, "period", SHORT_TEXT)
    title = text_field(body, "title", TITLE_TEXT)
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
    if not title:
        title = f"{companies[company]['name']} {doc}" + (f", {period}" if period else "")

    notes_dir = NOTES.resolve()
    slug = body.get("slug")
    if slug:  # edit: overwrite an existing note, keeping its date and reading id
        if not isinstance(slug, str) or not SLUG.match(slug):
            raise BadRequest("bad slug")
        path = (NOTES / f"{slug}.md").resolve()
        if path.parent != notes_dir or not path.exists():
            raise BadRequest("no such note")
        previous = path.read_text(encoding="utf-8")
        old, err = build.parse_note_text(previous, slug)
        if err:
            raise BadRequest(f"existing note can't be parsed: {err}")
        date_read, reading = old["date_read"], reading or old.get("reading", "")
    else:
        previous = None
        date_read = body.get("date_read") or date.today().isoformat()
        if not isinstance(date_read, str) or not DATE.match(date_read):
            raise BadRequest("date_read must be YYYY-MM-DD")
        doc_slug = re.sub(r"[^a-z0-9]+", "-", doc.lower()).strip("-") or "note"
        base = f"{date_read}-{company}-{doc_slug}"
        slug, n = base, 2
        while (NOTES / f"{slug}.md").exists():
            slug, n = f"{base}-{n}", n + 1
        path = (NOTES / f"{slug}.md").resolve()
        if path.parent != notes_dir:
            raise BadRequest("bad note path")

    meta = {"title": title, "company": company, "doc": doc, "period": period,
            "date_read": date_read, "reading": reading, "source": source}
    text = build.format_note(meta, clean)
    note, err = build.parse_note_text(text, slug)
    if err:
        raise BadRequest(f"note would be invalid: {err}")

    path.write_text(text, encoding="utf-8")
    result = rebuild()
    if result.returncode != 0:  # put things back the way they were
        if previous is None:
            path.unlink()
        else:
            path.write_text(previous, encoding="utf-8")
        rebuild()
        raise RuntimeError(f"build failed after saving; nothing was kept.\n{result.stderr.strip()}")
    return slug, note, previous is not None


class Handler(SimpleHTTPRequestHandler):
    syncer = None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.command == "POST":
            super().log_message(fmt, *args)

    def local_request(self):
        # Refuse requests that arrive under another host name (DNS rebinding).
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]")
        return host in LOCAL_HOSTS

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/health":
            return self.send_json(200 if self.local_request() else 403, {"ok": self.local_request()})
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/note":
            return self.send_json(404, {"error": "not found"})
        # Requiring JSON forces a CORS preflight, which this server never approves, so other websites can't post here.
        if not self.local_request() or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.send_json(403, {"error": "local JSON requests only"})
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length > 20_000:
                return self.send_json(413, {"error": "too large"})
            body = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(body, dict):
                raise BadRequest("expected a JSON object")
            with file_lock:
                slug, note, edited = save_note(body)
        except (ValueError, BadRequest) as e:
            return self.send_json(400, {"error": str(e) or "bad JSON"})
        except RuntimeError as e:
            print(f"[serve] {e}", file=sys.stderr)
            return self.send_json(500, {"error": str(e)})
        self.syncer.changed([f"notes/{slug}.md"], f"{'Edit' if edited else 'Log'} note: {note['title']}")
        return self.send_json(200, {"slug": slug, "note": note})


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-push", action="store_true", help="commit notes locally but don't push")
    ap.add_argument("--no-open", action="store_true", help="don't open a browser")
    args = ap.parse_args()

    if subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py")], cwd=ROOT).returncode != 0:
        sys.exit("Build failed; fix the errors above, then run serve.py again.")

    Handler.syncer = Syncer(push=not args.no_push)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=str(ROOT)))
    url = f"http://localhost:{args.port}/"
    print(f"Serving {url}  (notes save to notes/{'' if args.no_push else ' and push'}; Ctrl+C to stop)")
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        if Handler.syncer.timer and Handler.syncer.timer.is_alive():
            Handler.syncer.timer.cancel()
            Handler.syncer.sync()  # don't lose a note saved just before Ctrl+C


if __name__ == "__main__":
    main()
