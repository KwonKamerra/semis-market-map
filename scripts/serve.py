#!/usr/bin/env python3
"""Serve the site locally and save reading-queue ticks to the repo.

Usage: python3 scripts/serve.py [--port 8000] [--no-push] [--no-open]

Rebuilds data/bundle.js, serves the repo at http://localhost:PORT and opens it.
Each tick or undo on the "Next to read" panel is written to data/read.json. A few
seconds after the last change, that file alone is committed and pushed, so other
devices and the other Claude sessions see it. --no-push keeps changes local.
Stop with Ctrl+C.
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

ROOT = Path(__file__).resolve().parent.parent
READ_FILE = ROOT / "data" / "read.json"
READ_REL = "data/read.json"
ITEM_ID = re.compile(r"^[a-z0-9][a-z0-9._-]{0,99}$")
SYNC_DELAY_S = 5
LOCAL_HOSTS = {"localhost", "127.0.0.1"}

file_lock = threading.Lock()


def load_read():
    try:
        data = json.loads(READ_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        data = {}
    data.setdefault("read", {})
    return data


def save_read(data):
    tmp = READ_FILE.with_name("read.json.tmp")
    tmp.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    tmp.replace(READ_FILE)


def git(*args):
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True)


class Syncer:
    """Commits data/read.json (and nothing else) shortly after the last change, then pushes."""

    def __init__(self, push):
        self.push = push
        self.timer = None
        self.messages = []
        self.lock = threading.Lock()

    def changed(self, message):
        with self.lock:
            self.messages.append(message)
            if self.timer:
                self.timer.cancel()
            self.timer = threading.Timer(SYNC_DELAY_S, self.sync)
            self.timer.daemon = True
            self.timer.start()

    def sync(self):
        with self.lock:
            messages, self.messages = self.messages, []
        with file_lock:
            git("add", READ_REL)
            if git("diff", "--cached", "--quiet", "--", READ_REL).returncode == 0:
                return  # net change was nothing (e.g. tick then undo)
            subject = messages[0] if len(messages) == 1 else f"Reading queue: {len(messages)} updates"
            body = "\n".join(f"- {m}" for m in messages) if len(messages) > 1 else ""
            result = git("commit", "-q", "-m", subject, "-m", body or subject, "--", READ_REL)
            if result.returncode != 0:
                print(f"[serve] Saved to {READ_REL} but could not commit:\n{result.stderr.strip()}", file=sys.stderr)
                return
        print(f"[serve] Committed {READ_REL}: {subject}")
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
        if self.path.split("?")[0] == "/api/read":
            if not self.local_request():
                return self.send_json(403, {"error": "local requests only"})
            with file_lock:
                return self.send_json(200, load_read())
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/read":
            return self.send_json(404, {"error": "not found"})
        # Requiring JSON forces a CORS preflight, which this server never approves, so other websites can't post here.
        if not self.local_request() or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.send_json(403, {"error": "local JSON requests only"})
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length > 10_000:
                return self.send_json(413, {"error": "too large"})
            body = json.loads(self.rfile.read(length) or b"{}")
            item_id, read = body.get("id"), body.get("read")
        except (ValueError, AttributeError):
            return self.send_json(400, {"error": "bad JSON"})
        if not isinstance(item_id, str) or not ITEM_ID.match(item_id) or not isinstance(read, bool):
            return self.send_json(400, {"error": "expected {id: string, read: boolean}"})
        with file_lock:
            data = load_read()
            if read:
                data["read"][item_id] = date.today().isoformat()
            else:
                data["read"].pop(item_id, None)
            save_read(data)
        self.syncer.changed(f"Reading queue: mark {item_id} {'read' if read else 'unread'}")
        return self.send_json(200, data)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--no-push", action="store_true", help="commit ticks locally but don't push")
    ap.add_argument("--no-open", action="store_true", help="don't open a browser")
    args = ap.parse_args()

    build = subprocess.run([sys.executable, str(ROOT / "scripts" / "build.py")], cwd=ROOT)
    if build.returncode != 0:
        sys.exit("Build failed; fix the errors above, then run serve.py again.")

    Handler.syncer = Syncer(push=not args.no_push)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=str(ROOT)))
    url = f"http://localhost:{args.port}/"
    print(f"Serving {url}  (ticks save to {READ_REL}{'' if args.no_push else ' and push'}; Ctrl+C to stop)")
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
            Handler.syncer.sync()  # don't lose a tick made just before Ctrl+C


if __name__ == "__main__":
    main()
