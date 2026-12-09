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
import subprocess
import sys
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build  # noqa: E402  (shares the note format and paths)
import notes_api  # noqa: E402  (shared with api/note.py on Vercel)
from notes_api import BadRequest  # noqa: E402

ROOT = build.ROOT
NOTES = build.NOTES
SYNC_DELAY_S = 5
LOCAL_HOSTS = {"localhost", "127.0.0.1"}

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


def companies_by_id():
    return {c["id"]: c for c in build.load_json("companies.json")}


def save_note(body):
    """Create or overwrite a note file from a POST body. Returns (slug, parsed note, edited?)."""
    fields = notes_api.parse_request(body, companies_by_id())
    notes_dir = NOTES.resolve()
    if "slug" in fields:  # edit
        slug = fields["slug"]
        path = (NOTES / f"{slug}.md").resolve()
        if path.parent != notes_dir or not path.exists():
            raise BadRequest("no such note")
        previous = path.read_text(encoding="utf-8")
    else:
        previous = None
        slug = next(s for s in notes_api.candidate_slugs(fields) if not (NOTES / f"{s}.md").exists())
        path = (NOTES / f"{slug}.md").resolve()
        if path.parent != notes_dir:
            raise BadRequest("bad note path")
    text, note = notes_api.compose(fields, slug, previous)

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
            return self.send_json(200 if self.local_request() else 403, {"ok": self.local_request(), "host": "local", "auth": "none", "configured": True})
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
