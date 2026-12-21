#!/usr/bin/env python3
"""Static web server with directory listings that hides dotfiles.

Serves a directory (default: the repository root) on a port, like
`python3 -m http.server`, but directory listings omit entries whose names start
with "." (for example `.eve` or `.DS_Store`) and hidden paths are not served.
"""

from __future__ import annotations

import argparse
import html
import io
import os
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class FilteredHTTPRequestHandler(SimpleHTTPRequestHandler):
    """SimpleHTTPRequestHandler that hides dot-prefixed entries and paths."""

    def send_head(self):
        path = self.translate_path(self.path)
        root = os.path.abspath(self.directory)
        relative = os.path.relpath(os.path.abspath(path), root)
        parts = [] if relative == "." else relative.split(os.sep)
        if any(part.startswith(".") for part in parts):
            self.send_error(404, "File not found")
            return None
        return super().send_head()

    def list_directory(self, path):
        try:
            with os.scandir(path) as scan:
                entries = [entry for entry in scan if not entry.name.startswith(".")]
        except OSError:
            self.send_error(404, "No permission to list directory")
            return None

        entries.sort(key=lambda entry: (not entry.is_dir(), entry.name.lower()))
        displaypath = html.escape(urllib.parse.unquote(self.path))
        parent = self.path.split("?", 1)[0].rstrip("/").rsplit("/", 1)[0] or "/"
        lines = [
            "<!DOCTYPE html>",
            '<html lang="en">',
            "<head>",
            '<meta charset="utf-8">',
            f"<title>Directory listing for {displaypath}</title>",
            "<style>",
            "body { font-family: system-ui, -apple-system, sans-serif; margin: 2rem; color: #1e293b; }",
            "h1 { font-size: 1.1rem; margin-bottom: 1rem; }",
            "ul { list-style: none; padding: 0; }",
            "li { padding: 0.25rem 0; font-family: ui-monospace, monospace; font-size: 0.9rem; }",
            "a { color: #0f766e; text-decoration: none; }",
            "a:hover { text-decoration: underline; }",
            "</style>",
            "</head>",
            "<body>",
            f"<h1>Directory listing for {displaypath}</h1>",
            "<ul>",
            f'<li><a href="{html.escape(urllib.parse.quote(parent))}">../</a></li>',
        ]
        for entry in entries:
            name = entry.name
            link = urllib.parse.quote(name, errors="surrogatepass")
            label = html.escape(name + ("/" if entry.is_dir() else ""), quote=True)
            if entry.is_dir():
                link += "/"
            lines.append(f'<li><a href="{html.escape(link)}">{label}</a></li>')
        lines.extend(["</ul>", "</body>", "</html>", ""])
        encoded = "\n".join(lines).encode("utf-8", "surrogateescape")

        self.send_response(200)
        self.send_header("Content-type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        return io.BytesIO(encoded)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", "-d", default=".", help="Directory to serve")
    parser.add_argument("--port", "-p", type=int, default=3000, help="Port to listen on")
    parser.add_argument("--bind", "-b", default="0.0.0.0", help="Interface to bind")
    args = parser.parse_args()

    handler = lambda *a, **kw: FilteredHTTPRequestHandler(
        *a, directory=args.directory, **kw
    )
    server = ThreadingHTTPServer((args.bind, args.port), handler)
    print(f"Serving {os.path.abspath(args.directory)} on http://{args.bind}:{args.port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
