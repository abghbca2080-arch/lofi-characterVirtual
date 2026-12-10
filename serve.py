import http.server, socketserver, webbrowser, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
PORT=8000
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.glb':'model/gltf-binary','.js':'text/javascript'}
with socketserver.TCPServer(('',PORT),H) as s:
    print(f'Open http://localhost:{PORT}  (Ctrl+C to stop)'); webbrowser.open(f'http://localhost:{PORT}'); s.serve_forever()
