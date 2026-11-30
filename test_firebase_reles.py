import os
import sys
import time
import json
import threading
import urllib.request
import serial

from load_env import parse_env

project_dir = os.path.dirname(os.path.abspath(__file__))
config = parse_env(os.path.join(project_dir, ".env"))

API_KEY = config["API_KEY"]
USER_EMAIL = config["USER_EMAIL"]
USER_PASSWORD = config["USER_PASSWORD"]
DATABASE_URL = config["DATABASE_URL"].rstrip("/")
SERIAL_PORT = "/dev/ttyUSB0"
BAUD_RATE = 115200


def firebase_login():
    url = f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={API_KEY}"
    payload = json.dumps({
        "email": USER_EMAIL,
        "password": USER_PASSWORD,
        "returnSecureToken": True
    }).encode("utf-8")
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data["idToken"]


def set_lampada(token, lampada_id, estado):
    url = f"{DATABASE_URL}/lampada/{lampada_id}.json?auth={token}"
    payload = json.dumps(estado).encode("utf-8")
    req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"}, method="PUT")
    with urllib.request.urlopen(req, timeout=10) as resp:
        return resp.read().decode("utf-8")


def main():
    print("=== 1. Autenticando no Firebase ===")
    token = firebase_login()
    print(f"Login OK para {USER_EMAIL}!\n")

    print(f"=== 2. Abrindo Monitor Serial ({SERIAL_PORT} @ {BAUD_RATE}) ===")
    ser = serial.Serial(SERIAL_PORT, BAUD_RATE, timeout=0.2)

    # Reinicia o ESP32 via DTR/RTS para capturar todo o boot e conexao
    ser.dtr = False
    ser.rts = True
    time.sleep(0.1)
    ser.rts = False

    stop_reader = False
    serial_lines = []
    ready_event = threading.Event()

    def read_serial():
        while not stop_reader:
            try:
                line = ser.readline()
                if line:
                    decoded = line.decode("utf-8", errors="replace").rstrip()
                    print(f"[SERIAL ESP32] {decoded}", flush=True)
                    serial_lines.append(decoded)
                    # Quando o stream inicial chega, o ESP32 imprime o estado inicial das 2 lampadas
                    if len([l for l in serial_lines if "LAMPADA " in l]) >= 4:
                        ready_event.set()
            except Exception as e:
                print(f"[ERRO SERIAL] {e}", flush=True)
                break

    t = threading.Thread(target=read_serial, daemon=True)
    t.start()

    print("Aguardando ESP32 conectar ao Wi-Fi e sincronizar stream inicial do Firebase...")
    ready_event.wait(timeout=20)
    time.sleep(2)

    comandos = [
        ("lampada1", True,  "LIGAR Lâmpada 1 (Canal 1)"),
        ("lampada2", True,  "LIGAR Lâmpada 2 (Canal 2)"),
        ("lampada1", False, "DESLIGAR Lâmpada 1 (Canal 1)"),
        ("lampada2", False, "DESLIGAR Lâmpada 2 (Canal 2)"),
    ]

    print("\n=== 3. Enviando comandos para o Firebase (/lampada/lampada1 e /lampada/lampada2) ===")
    for lamp_id, estado, desc in comandos:
        print(f"\n>>> [FIREBASE PUT] {desc}: /lampada/{lamp_id} = {str(estado).lower()}", flush=True)
        res = set_lampada(token, lamp_id, estado)
        print(f"<<< [FIREBASE OK] Resposta: {res}", flush=True)
        time.sleep(3)

    stop_reader = True
    t.join(timeout=1)
    ser.close()
    print("\n=== Teste finalizado! ===")


if __name__ == "__main__":
    main()
