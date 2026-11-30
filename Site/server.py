#!/usr/bin/env python3
"""
Servidor HTTP para o diretório Site/ com suporte a leitura e gravação (PUT/POST)
do arquivo Site/agenda.json.
Uso:
    python3 Site/server.py [porta]
"""
import os
import sys
import json
import http.server

SITE_DIR = os.path.dirname(os.path.abspath(__file__))
AGENDA_PATH = os.path.join(SITE_DIR, "agenda.json")


class SmartHomeRequestHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=SITE_DIR, **kwargs)

    def _salvar_agenda_json(self):
        if not self.path.split("?")[0].endswith("/agenda.json"):
            self.send_error(403, "Apenas agenda.json pode ser gravado.")
            return

        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length).decode("utf-8")
        try:
            dados = json.loads(raw)
            with open(AGENDA_PATH, "w", encoding="utf-8") as f:
                json.dump(dados, f, ensure_ascii=False, indent=2)
                f.write("\n")

            resp = json.dumps({"ok": True}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(resp)))
            self.end_headers()
            self.wfile.write(resp)
        except Exception as e:
            self.send_error(400, f"JSON invalido: {e}")

    def do_PUT(self):
        self._salvar_agenda_json()

    def do_POST(self):
        self._salvar_agenda_json()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with http.server.ThreadingHTTPServer(("0.0.0.0", port), SmartHomeRequestHandler) as httpd:
        print(f"Servidor SmartHome rodando em http://localhost:{port}")
        print(f"Persistência de agenda ativa em: {AGENDA_PATH}")
        httpd.serve_forever()
