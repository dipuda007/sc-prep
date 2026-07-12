"""SC Prep desktop launcher.

One standalone exe that:
  1. serves the bundled study app on localhost
  2. opens it in its OWN window (pywebview / Edge WebView2) - no browser needed
  3. external links (GitHub etc.) also open inside the app window, with a
     floating back/home bar injected so you can always return to the app
  4. settings page (/_settings) with "Check for updates" - pulls the latest
     content from the GitHub repo. Updates land in %LOCALAPPDATA%\\SCPrep.

Run modes:
  SC-Prep.exe                normal (app window)
  SC-Prep.exe --browser      serve + open default browser instead
  SC-Prep.exe --server-only  serve only (used for smoke tests / CI)

Build (from repo root):  powershell -File desktop/build_exe.ps1
"""

import io
import json
import os
import shutil
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

APP_NAME = "SC Prep"
VERSION = "1.0.0"
REPO = "dipuda007/sc-prep"
BRANCH = "main"
PORT_RANGE = range(8237, 8247)

APP_DIR = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "SCPrep")
CONTENT_DIR = os.path.join(APP_DIR, "content")
META_FILE = os.path.join(APP_DIR, "meta.json")

CONTENT_EXTS = (".html", ".css", ".js", ".png", ".ico", ".svg", ".gif")


def bundled_dir():
    if getattr(sys, "frozen", False):  # running as PyInstaller exe
        return os.path.join(sys._MEIPASS, "content")
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def active_dir():
    if os.path.isfile(os.path.join(CONTENT_DIR, "index.html")):
        return CONTENT_DIR
    return bundled_dir()


def read_meta():
    try:
        with io.open(META_FILE, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def write_meta(meta):
    os.makedirs(APP_DIR, exist_ok=True)
    with io.open(META_FILE, "w", encoding="utf-8") as f:
        json.dump(meta, f)


def github_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": APP_NAME,
                                               "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def latest_remote_sha():
    data = github_json("https://api.github.com/repos/%s/commits/%s" % (REPO, BRANCH))
    return data["sha"]


def apply_update():
    url = "https://codeload.github.com/%s/zip/refs/heads/%s" % (REPO, BRANCH)
    req = urllib.request.Request(url, headers={"User-Agent": APP_NAME})
    with urllib.request.urlopen(req, timeout=60) as r:
        blob = r.read()
    os.makedirs(CONTENT_DIR, exist_ok=True)
    count = 0
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        for name in z.namelist():
            parts = name.split("/", 1)
            if len(parts) != 2 or not parts[1] or "/" in parts[1]:
                continue  # app files are flat at the repo root
            fname = parts[1]
            if not fname.lower().endswith(CONTENT_EXTS):
                continue
            with z.open(name) as src, open(os.path.join(CONTENT_DIR, fname), "wb") as dst:
                shutil.copyfileobj(src, dst)
            count += 1
    return count


SETTINGS_PAGE = """<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>App Settings - SC Prep</title>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
body {{ font-family: "Segoe UI", Arial, sans-serif; background: #0b0e14; color: #e6e6e6;
       max-width: 620px; margin: 40px auto; padding: 0 16px; line-height: 1.7; }}
h1 {{ color: #7ea4ff; }}
.card {{ background: #12161f; border: 1px solid #234; border-radius: 10px; padding: 18px 20px; margin: 14px 0; }}
button {{ background: #1e3a8a; color: #fff; border: 0; border-radius: 8px;
          padding: 10px 20px; font-size: 15px; cursor: pointer; }}
button:hover {{ background: #2453b3; }}
a {{ color: #93b4ff; }}
.msg {{ border-left: 4px solid #5e8dfa; padding: 8px 12px; background: #0f1420; }}
.err {{ border-left-color: #ef4444; background: #1a0f0f; }}
small {{ color: #98a0af; }}
</style></head><body>
<h1>&#9881; SC Prep - App Settings</h1>
{message}
<div class="card">
  <strong>App version:</strong> {version}<br>
  <strong>Content source:</strong> {source}<br>
  <strong>Last update check:</strong> {checked}<br>
  <small>Updates come from github.com/{repo} - when lessons or mocks improve,
  one click here pulls them without reinstalling.</small>
</div>
<div class="card">
  <form method="POST" action="/_update"><button>&#128260; Check for updates</button></form>
</div>
<div class="card">
  <form method="POST" action="/_quit"><button style="background:#7f1d1d">&#9211; Quit SC Prep</button></form>
</div>
<p><a href="/index.html">&larr; Back to the app</a></p>
</body></html>"""


def settings_html(message=""):
    meta = read_meta()
    src = "updated copy (%s)" % CONTENT_DIR if active_dir() == CONTENT_DIR else "built-in copy (inside the exe)"
    return SETTINGS_PAGE.format(
        message=message, version=VERSION, source=src,
        checked=meta.get("checked", "never"), repo=REPO,
    ).encode("utf-8")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=active_dir(), **kwargs)

    def log_message(self, fmt, *args):
        pass

    def _send_html(self, body, code=200):
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/_ping":
            self._send_html(b"ok")
        elif self.path.startswith("/_settings"):
            self._send_html(settings_html())
        else:
            super().do_GET()

    def do_POST(self):
        if self.path == "/_quit":
            self._send_html(b"<h2 style='font-family:sans-serif'>SC Prep closed.</h2>")
            threading.Timer(0.3, lambda: os._exit(0)).start()
        elif self.path == "/_update":
            meta = read_meta()
            meta["checked"] = time.strftime("%Y-%m-%d %H:%M")
            try:
                remote = latest_remote_sha()
                if remote == meta.get("sha"):
                    write_meta(meta)
                    msg = '<div class="msg">&#9989; You already have the latest content.</div>'
                else:
                    n = apply_update()
                    meta["sha"] = remote
                    write_meta(meta)
                    msg = ('<div class="msg">&#127881; Updated! %d files downloaded. '
                           '<a href="/index.html">Open the app</a>.</div>' % n)
            except Exception as e:
                write_meta(meta)
                msg = ('<div class="msg err">&#10060; Could not fetch updates: %s.<br>'
                       'Check your internet connection.</div>' % e)
            self._send_html(settings_html(msg))
        else:
            self.send_error(404)


def find_port():
    for port in PORT_RANGE:
        try:
            req = urllib.request.Request("http://127.0.0.1:%d/_ping" % port,
                                         headers={"User-Agent": APP_NAME})
            with urllib.request.urlopen(req, timeout=0.4) as r:
                if r.read() == b"ok":
                    return port, True
        except Exception:
            pass
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port, False
    raise RuntimeError("No free port found in %s" % list(PORT_RANGE))


# Floating "back / home" bar injected on EXTERNAL pages so you can always
# come back to the app without a browser UI.
NAV_OVERLAY_JS = """
(function () {
    if (location.host === '127.0.0.1:%d') return;   // app pages have their own nav
    if (document.getElementById('scprep-navbar')) return;
    var bar = document.createElement('div');
    bar.id = 'scprep-navbar';
    bar.style.cssText = 'position:fixed;top:10px;left:10px;z-index:2147483647;' +
        'display:flex;gap:6px;font-family:Segoe UI,Arial,sans-serif;';
    function btn(label, fn) {
        var b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'background:#1e3a8a;color:#fff;border:0;border-radius:8px;' +
            'padding:8px 14px;font-size:14px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.4);';
        b.onclick = fn;
        bar.appendChild(b);
    }
    btn('\\u2190 Back', function () { history.back(); });
    btn('\\u2302 SC Prep', function () { location.href = 'http://127.0.0.1:%d/index.html'; });
    document.body.appendChild(bar);
})();
"""


def start_server(port):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    return server


def main():
    args = sys.argv[1:]
    port, already_running = find_port()
    url = "http://127.0.0.1:%d/index.html" % port

    if not already_running:
        start_server(port)

    if "--server-only" in args:
        print("%s v%s serving at %s (server-only mode)" % (APP_NAME, VERSION, url))
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            return

    if "--browser" in args:
        webbrowser.open(url)
        print("%s v%s at %s - keep this window open." % (APP_NAME, VERSION, url))
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            return

    try:
        import webview  # pywebview - the app window
    except Exception:
        # WebView2 missing? fall back to the browser rather than dying.
        webbrowser.open(url)
        print("pywebview unavailable - opened in your browser instead.")
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            return

    overlay = NAV_OVERLAY_JS % (port, port)
    window = webview.create_window(
        "SC Prep - System Commands (Quiz 1 / OPPE / End Term)",
        url,
        width=1120, height=800, min_size=(700, 500),
        text_select=True, zoomable=True,
    )

    def on_loaded():
        try:
            window.evaluate_js(overlay)
        except Exception:
            pass

    window.events.loaded += on_loaded
    webview.start()   # blocks until the window is closed
    # window closed -> process exits, daemon server dies with it


if __name__ == "__main__":
    main()
