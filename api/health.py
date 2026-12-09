"""Vercel Function: GET /api/health tells the site whether saving is set up and whether it needs a passcode."""

import json
import os
from http.server import BaseHTTPRequestHandler


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({
            "ok": True,
            "host": "vercel",
            "auth": "passcode" if os.environ.get("NOTES_PASSCODE") else "none",
            "configured": bool(os.environ.get("GITHUB_TOKEN")),
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
