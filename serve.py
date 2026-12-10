import http.server, socketserver, webbrowser, os, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
PORT=int(sys.argv[1]) if len(sys.argv)>1 else 8000
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.glb':'model/gltf-binary','.js':'text/javascript'}
with socketserver.ThreadingTCPServer(('',PORT),H) as s:
    print(f'Open http://localhost:{PORT}  (Ctrl+C to stop)'); webbrowser.open(f'http://localhost:{PORT}'); s.serve_forever()
