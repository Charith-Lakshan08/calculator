"""Local-only update experiment. No project files or public deployment change.

Run: python3 tests/update-server.py
Open the printed /calculator/ URL, then use the terminal commands below.
"""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit
import argparse
import json
import mimetypes
import re
import socket

ROOT = Path(__file__).resolve().parent.parent


def release_version(root=ROOT):
    source = (root / "app-version.js").read_text()
    return re.search(r'"version"\s*:\s*"([^"]+)"', source).group(1)


def make_handler(state, root=ROOT):
    worker = (root / "service-worker.js").read_text()
    names = json.loads(re.search(r'const APP_FILES = (\[[\s\S]*?\]);', worker).group(1))
    # Freeze actual project resources for this experiment; only the release
    # number and deliberate failure conditions vary in memory.
    files = {name: (root / name).read_bytes() for name in names + ["service-worker.js"]}

    class Experiment(BaseHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path
            if not path.startswith("/calculator/"):
                self.send_error(404)
                return
            name = path[len("/calculator/"):] or "index.html"
            if name not in files or name == state.get("missing"):
                self.send_error(404)
                return
            if name == state.get("disconnect"):
                self.close_connection = True
                try:
                    self.connection.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
                return
            body = files[name]
            if name == "app-version.js":
                body = re.sub(rb'"version"\s*:\s*"[^"]+"',
                              ('"version": "' + state["version"] + '"').encode(), body, count=1)
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(name)[0] or "application/octet-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    return Experiment


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=0, help="Use an available local port by default; choose a new port for a fresh experiment.")
    options = parser.parse_args()
    intended = release_version()
    state = {"version": intended, "missing": None, "disconnect": None}
    server = ThreadingHTTPServer(("127.0.0.1", options.port), make_handler(state))
    Thread(target=server.serve_forever, daemon=True).start()
    print(f"Open http://127.0.0.1:{server.server_port}/calculator/", flush=True)
    print(f"Intended project version: {intended}. Source files remain unchanged.")
    print("Commands: u = new test release; f = missing file; d = interrupted download; q = stop.")
    major, minor, patch = map(int, intended.split("-")[0].split("."))
    sequence = 0
    try:
        while True:
            command = input("update-test> ").strip().lower()
            if command == "q":
                break
            if command not in {"u", "f", "d"}:
                continue
            sequence += 1
            state.update(version=f"{major}.{minor}.{patch + sequence}-test.1",
                         missing="pwa.css" if command == "f" else None,
                         disconnect="style.css" if command == "d" else None)
            print("Serving temporary release:", state, flush=True)
            print("In Brave, use Application > Service Workers > Update. Keep Update on reload off.")
    except (EOFError, KeyboardInterrupt):
        pass
    finally:
        server.shutdown()
        server.server_close()
        print(f"Experiment stopped. Project version is still {release_version()}.")


if __name__ == "__main__":
    main()
