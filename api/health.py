"""Vercel Function: GET /api/health tells the site that saving works here and needs a passcode."""

import json
import os
from http.server import BaseHTTPRequestHandler


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        configured = bool(os.environ.get("GITHUB_TOKEN") and os.environ.get("NOTES_PASSCODE"))
        body = json.dumps({"ok": True, "auth": "passcode", "configured": configured}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
