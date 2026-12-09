"""Vercel Function: POST /api/note saves a note logged on the hosted site by
committing it to GitHub. Vercel then redeploys, so the site rebuilds from GitHub.

Environment variables (Vercel > Project > Settings > Environment Variables):
  GITHUB_TOKEN    fine-grained token, this repo only, "Contents: Read and write"
  NOTES_PASSCODE  optional. If set, the site asks for it once per browser and requests without it
                  are refused. If unset, anyone who can reach the site can save notes (the user's choice).
  GITHUB_REPO     optional, default KwonKamerra/semis-market-map
  GITHUB_BRANCH   optional, default main
  GITHUB_API_URL  optional, for tests only
"""

import base64
import hmac
import json
import os
import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import notes_api  # noqa: E402
from notes_api import BadRequest  # noqa: E402

MAX_BODY = 20_000


class Conflict(Exception):
    pass


def settings():
    return {
        "token": os.environ.get("GITHUB_TOKEN", ""),
        "passcode": os.environ.get("NOTES_PASSCODE", ""),
        "repo": os.environ.get("GITHUB_REPO", "KwonKamerra/semis-market-map"),
        "branch": os.environ.get("GITHUB_BRANCH", "main"),
        "api": os.environ.get("GITHUB_API_URL", "https://api.github.com").rstrip("/"),
    }


def github(cfg, method, path, payload=None):
    """Call the GitHub REST API. Returns (status, parsed JSON or {})."""
    req = urllib.request.Request(
        f"{cfg['api']}/repos/{cfg['repo']}/{path}",
        method=method,
        data=json.dumps(payload).encode("utf-8") if payload is not None else None,
        headers={
            "Authorization": f"Bearer {cfg['token']}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "semis-market-map",
            **({"Content-Type": "application/json"} if payload is not None else {}),
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            return res.status, json.loads(res.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}


def get_note(cfg, slug):
    """Return (text, sha) for notes/<slug>.md on the branch, or None if it doesn't exist."""
    status, data = github(cfg, "GET", f"contents/notes/{slug}.md?ref={cfg['branch']}")
    if status == 404:
        return None
    if status != 200:
        raise RuntimeError(f"GitHub read failed ({status}): {data.get('message', '')}")
    return base64.b64decode(data["content"]).decode("utf-8"), data["sha"]


def put_note(cfg, slug, text, message, sha=None):
    payload = {"message": message, "content": base64.b64encode(text.encode("utf-8")).decode("ascii"), "branch": cfg["branch"]}
    if sha:
        payload["sha"] = sha
    status, data = github(cfg, "PUT", f"contents/notes/{slug}.md", payload)
    if status in (409, 422):
        raise Conflict(data.get("message", "conflict"))
    if status not in (200, 201):
        raise RuntimeError(f"GitHub write failed ({status}): {data.get('message', '')}")


def companies_by_id():
    with open(ROOT / "data" / "companies.json", encoding="utf-8") as f:
        return {c["id"]: c for c in json.load(f)}


def save(cfg, body):
    fields = notes_api.parse_request(body, companies_by_id())
    if "slug" in fields:  # edit
        slug = fields["slug"]
        existing = get_note(cfg, slug)
        if existing is None:
            raise BadRequest("no such note")
        text, note = notes_api.compose(fields, slug, existing[0])
        try:
            put_note(cfg, slug, text, f"Edit note: {note['title']}", sha=existing[1])
        except Conflict:
            raise BadRequest("this note changed elsewhere since the page loaded; reload and edit again")
        return slug, note
    for slug in notes_api.candidate_slugs(fields):  # create: first free filename
        if get_note(cfg, slug) is not None:
            continue
        text, note = notes_api.compose(fields, slug)
        try:
            put_note(cfg, slug, text, f"Log note: {note['title']}")
            return slug, note
        except Conflict:
            continue  # someone created it a moment ago; try the next name
    raise BadRequest("couldn't find a free filename for this note")


class handler(BaseHTTPRequestHandler):
    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def cross_site(self):
        """True for a browser request sent from another website (its Origin differs from this host)."""
        origin = self.headers.get("Origin")
        if not origin:
            return False  # not a cross-site browser request (e.g. curl); only the passcode, if set, stops those
        hosts = {(self.headers.get(h) or "").lower() for h in ("Host", "X-Forwarded-Host")} - {""}
        return urlsplit(origin).netloc.lower() not in hosts

    def do_POST(self):
        cfg = settings()
        if not cfg["token"]:
            return self.send_json(503, {"error": "Saving isn't set up yet: add GITHUB_TOKEN in Vercel, then redeploy."})
        # Requiring JSON forces a CORS preflight, which this function never approves, so other
        # websites' pages can't post here; the Origin check covers browsers that skip it.
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json" or self.cross_site():
            return self.send_json(403, {"error": "same-site JSON requests only"})
        if cfg["passcode"]:
            given = self.headers.get("X-Notes-Passcode", "")
            if not hmac.compare_digest(given.encode("utf-8"), cfg["passcode"].encode("utf-8")):
                return self.send_json(401, {"error": "Wrong or missing passcode.", "need_passcode": True})
        try:
            length = int(self.headers.get("Content-Length", 0))
            if length > MAX_BODY:
                return self.send_json(413, {"error": "too large"})
            body = json.loads(self.rfile.read(length) or b"{}")
            slug, note = save(cfg, body)
        except (ValueError, BadRequest) as e:
            return self.send_json(400, {"error": str(e) or "bad JSON"})
        except Exception as e:  # GitHub unreachable or refused
            return self.send_json(502, {"error": f"Couldn't save to GitHub: {e}"})
        return self.send_json(200, {"slug": slug, "note": note})

    def do_GET(self):
        return self.send_json(405, {"error": "POST only"})
