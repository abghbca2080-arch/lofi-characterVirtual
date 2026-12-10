import http.server
import os

os.chdir(os.path.dirname(os.path.abspath(__file__)))

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".glb": "model/gltf-binary",
        ".js": "text/javascript",
    }

with http.server.ThreadingHTTPServer(("127.0.0.1", 8765), Handler) as server:
    print("Blink test: http://localhost:8765/blink_test.html", flush=True)
    server.serve_forever()
