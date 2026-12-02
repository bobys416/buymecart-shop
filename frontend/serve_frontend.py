import http.server
import os
import socketserver
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent / "out"


class CleanURLHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(OUT_DIR), **kwargs)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path != "/" and "." not in os.path.basename(path):
            html_candidate = OUT_DIR / f"{path.lstrip('/')}.html"
            if html_candidate.is_file():
                self.path = f"{path}.html"
        super().do_GET()


if __name__ == "__main__":
    with socketserver.ThreadingTCPServer(("127.0.0.1", 3000), CleanURLHandler) as httpd:
        print("BuyMeCart Frontend serving out/ on http://127.0.0.1:3000", flush=True)
        httpd.serve_forever()
