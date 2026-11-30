import os
import sys

try:
    Import("env")
    project_dir = env.subst("$PROJECT_DIR")
except Exception:
    project_dir = os.path.dirname(os.path.abspath(__file__))


def parse_env(env_path):
    vars_dict = {}
    if not os.path.exists(env_path):
        print(f"[ERRO] Arquivo {env_path} nao encontrado! Copie .env.example para .env e preencha suas credenciais.")
        sys.exit(1)

    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                val = val[1:-1]
            vars_dict[key] = val
    return vars_dict


def generate_files():
    env_path = os.path.join(project_dir, ".env")
    config = parse_env(env_path)

    required_keys = [
        "WIFI_SSID",
        "WIFI_PASSWORD",
        "USER_EMAIL",
        "USER_PASSWORD",
        "API_KEY",
        "DATABASE_URL",
        "AUTH_DOMAIN",
        "PROJECT_ID",
        "STORAGE_BUCKET",
        "MESSAGING_SENDER_ID",
        "APP_ID",
    ]

    missing = [k for k in required_keys if not config.get(k)]
    if missing:
        print(f"[ERRO] Variaveis ausentes ou vazias no .env: {', '.join(missing)}")
        sys.exit(1)

    # 1. Gera include/secrets.h para o ESP32
    include_dir = os.path.join(project_dir, "include")
    os.makedirs(include_dir, exist_ok=True)
    secrets_path = os.path.join(include_dir, "secrets.h")

    secrets_content = f"""// Arquivo gerado automaticamente por load_env.py a partir do .env
// NAO SUBA ESTE ARQUIVO PARA O REPOSITORIO
#pragma once

#define WIFI_SSID "{config['WIFI_SSID']}"
#define WIFI_PASSWORD "{config['WIFI_PASSWORD']}"

#define API_KEY "{config['API_KEY']}"
#define USER_EMAIL "{config['USER_EMAIL']}"
#define USER_PASSWORD "{config['USER_PASSWORD']}"
#define DATABASE_URL "{config['DATABASE_URL']}"
"""
    with open(secrets_path, "w", encoding="utf-8") as f:
        f.write(secrets_content)

    # 2. Gera Site/firebase.js para a interface Web
    site_dir = os.path.join(project_dir, "Site")
    if os.path.isdir(site_dir):
        firebase_js_path = os.path.join(site_dir, "firebase.js")
        firebase_js_content = f"""// Arquivo gerado automaticamente por load_env.py a partir do .env
// Importa as funções do Firebase
import {{ initializeApp }} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {{
    getDatabase
}} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

import {{
    getAuth
}} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Configurações do projeto carregadas do .env
const firebaseConfig = {{
    apiKey: "{config['API_KEY']}",
    authDomain: "{config['AUTH_DOMAIN']}",
    databaseURL: "{config['DATABASE_URL']}",
    projectId: "{config['PROJECT_ID']}",
    storageBucket: "{config['STORAGE_BUCKET']}",
    messagingSenderId: "{config['MESSAGING_SENDER_ID']}",
    appId: "{config['APP_ID']}"
}};

// Inicializa o Firebase
const app = initializeApp(firebaseConfig);

// Inicializa o banco de dados
const database = getDatabase(app);

// Inicializa a autenticação
const auth = getAuth(app);

// Exporta as conexões
export {{ database, auth }};
"""
        with open(firebase_js_path, "w", encoding="utf-8") as f:
            f.write(firebase_js_content)

    print("[load_env.py] Credenciais carregadas do .env -> include/secrets.h e Site/firebase.js atualizados!")


generate_files()
