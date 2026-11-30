# SmartHome — Controle Inteligente de Iluminação e Alarme com ESP32 & Firebase

Projeto de automação residencial com **ESP32**, **Firebase Realtime Database**, **Firebase Authentication**, **Módulo Relé de 2 Canais** (para controle de **2 lâmpadas**) e **Buzzer** (alarme sonoro ao acionar agendamentos).

Uma aplicação web moderna (com login, controle em tempo real e agenda persistida em JSON) envia comandos ao **Firebase Realtime Database**, e o **ESP32** conectado ao Wi-Fi escuta o banco em tempo real (via Server-Sent Events / Stream) para acionar os relés e o alarme sonoro.

---

## Arquitetura do Sistema

```mermaid
flowchart LR
    Site["Site (Web)\nLogin + Controle + Agenda"]
    JSON[("Site/agenda.json\nPersistência da Agenda")]
    Auth["Firebase Auth\n(E-mail / Senha)"]
    DB[("Firebase Realtime Database\n/lampada")]
    ESP32["ESP32 DevKit"]
    Reles["Módulo Relé 2 Canais\n(GPIO 25 e GPIO 33)"]
    Buzzer["Buzzer Alarme Sonoro\n(GPIO 14)"]

    Site -- "set(true/false) + alarmeSonoro" --> DB
    DB -- "onValue (estado em tempo real)" --> Site
    Site <--> JSON
    DB -- "stream (SSE)" --> ESP32
    ESP32 -- "GPIO 25 e 33" --> Reles
    ESP32 -- "GPIO 14" --> Buzzer

    Site -. "Autentica" .-> Auth
    ESP32 -. "Autentica" .-> Auth
```

---

## Componentes de Hardware e Ligações

### 1. Diagrama Geral de Ligações

![Diagrama de Ligações do SmartHome](docs/img/diagrama_ligacoes.svg)

| Pino do ESP32 | Conectado a | Função no Projeto |
|---|---|---|
| **GPIO 25** (`RELE1`) | Pino `IN1` do Módulo Relé | Liga/desliga a **Lâmpada 1** (`/lampada/lampada1`) |
| **GPIO 33** (`RELE2`) | Pino `IN2` do Módulo Relé | Liga/desliga a **Lâmpada 2** (`/lampada/lampada2`) |
| **GPIO 14** (`BUZZER_PIN`) | Pino `(+)` / `S` do Buzzer | Toca o **Alarme Sonoro** quando a agenda liga uma lâmpada (`/lampada/alarmeSonoro`) |
| **VIN / 5V** | Pino `VCC` do Módulo Relé | Alimentação de 5V para as bobinas do módulo relé |
| **GND** | `GND` do Módulo Relé e `(-)` do Buzzer | Referência de terra comum do circuito |

---

### 2. Conhecendo os Componentes

#### ESP32 DevKit V1 (`esp32dev`)
Microcontrolador com Wi-Fi e Bluetooth integrados. Ele se conecta à rede Wi-Fi local, faz login no Firebase Authentication e mantém uma conexão contínua (*stream*) com o Realtime Database para reagir instantaneamente aos comandos do site.

![ESP32 DevKit V1](docs/img/esp32_devkit.svg)

---

#### Módulo Relé de 2 Canais (5V)
Permite que o sinal lógico de baixa tensão do ESP32 (3,3V nos pinos `GPIO 25` e `GPIO 33`) chaveie com isolamento elétrico cargas maiores, como duas lâmpadas independentes.
> **Nota sobre acionamento invertido:** Caso o seu módulo relé ative em nível lógico baixo (`LOW`), basta alterar `#define RELE_ATIVO_EM_NIVEL_BAIXO` para `true` em [src/main.cpp](src/main.cpp).

![Módulo Relé de 2 Canais](docs/img/modulo_rele_2ch.svg)

---

#### Buzzer (Porta `GPIO 14`)
Emite uma sequência de 3 ciclos de bipes duplos sempre que um horário programado na **Agenda do Site** dispara a ação de **ligar** uma ou ambas as lâmpadas.

![Buzzer na Porta 14](docs/img/buzzer.svg)

---

## Estrutura do Repositório

| Caminho | Descrição |
|---|---|
| [src/main.cpp](src/main.cpp) | Firmware do ESP32 (Arduino): conexão Wi-Fi, login no Firebase, leitura em stream de `/lampada`, acionamento dos 2 relés (`GPIO 25`, `GPIO 33`) e do buzzer (`GPIO 14`). |
| [platformio.ini](platformio.ini) | Configuração do PlatformIO (placa `esp32dev`, `115200` baud, biblioteca `mobizt/FirebaseClient` e script de pré-build `load_env.py`). |
| [load_env.py](load_env.py) | Script executado automaticamente no build que lê o arquivo `.env` e gera `include/secrets.h` (para o ESP32) e `Site/firebase.js` (para o site). |
| [.env.example](.env.example) | Modelo de configuração de credenciais de Wi-Fi e Firebase (copie para `.env`). |
| [Site/index.html](Site/index.html) | Interface web com barra de navegação, banner ilustrado, tela de login, controle das 2 lâmpadas e agenda de alarmes. |
| [Site/style.css](Site/style.css) | Estilização visual moderna da aplicação web (tema verde-esmeralda SmartHome). |
| [Site/script.js](Site/script.js) | Lógica do cliente web: autenticação, controle em tempo real das 2 lâmpadas, verificação de horários da agenda, disparo do alarme sonoro e persistência em JSON. |
| [Site/agenda.json](Site/agenda.json) | Arquivo JSON onde os agendamentos de ligar/desligar ficam persistidos. |
| [Site/server.py](Site/server.py) | Servidor HTTP em Python para rodar o site localmente com suporte a gravação automática (`PUT`/`POST`) no arquivo `Site/agenda.json`. |
| [test_firebase_reles.py](test_firebase_reles.py) | Script de teste automatizado que autentica no Firebase, aciona os 2 canais do relé e valida a resposta pelo monitor serial do ESP32. |

---

## Estrutura de Dados no Firebase Realtime Database

Todo o sistema sincroniza através do nó `/lampada` do Realtime Database:

```text
/lampada
   ├── lampada1     : true | false        (Estado da Lâmpada 1 - Relé GPIO 25)
   ├── lampada2     : true | false        (Estado da Lâmpada 2 - Relé GPIO 33)
   ├── alarmeSonoro : 1796079228965       (Timestamp enviado pela Agenda para tocar o Buzzer no GPIO 14)
   └── agenda       : [ { id, alvo, ligar, desligar }, ... ]
```

- `true` → Lâmpada ligada
- `false` → Lâmpada desligada
- `alarmeSonoro` → Sempre que a agenda atinge o horário de **ligar**, ela atualiza `alarmeSonoro` com o timestamp atual, fazendo o ESP32 tocar o buzzer na porta 14 junto com o acendimento das lâmpadas.

### Regras de Segurança (*Rules*) no Firebase

No console do Firebase (**Realtime Database → Regras**), apenas usuários autenticados podem ler e escrever:

```json
{
  "rules": {
    "lampada": {
      ".read": "auth != null",
      ".write": "auth != null"
    }
  }
}
```

---

## Como Configurar e Executar

### 1. Configurar Credenciais (`.env`)

Para não expor senhas no GitHub, as credenciais ficam no arquivo `.env` (ignorado pelo `.gitignore`):

1. Copie o arquivo [.env.example](.env.example) para `.env`:
   ```bash
   cp .env.example .env
   ```
2. Preencha no `.env` os dados do seu Wi-Fi e do seu projeto Firebase (`WIFI_SSID`, `WIFI_PASSWORD`, `USER_EMAIL`, `USER_PASSWORD`, `API_KEY`, `DATABASE_URL`, etc.).
3. Gere os arquivos de configuração (`include/secrets.h` e `Site/firebase.js`):
   ```bash
   python3 load_env.py
   ```
   *(Esse comando também roda automaticamente toda vez que você compila o projeto no PlatformIO).*

### 2. Gravar o Firmware no ESP32 (PlatformIO)

Compile e envie o código para o ESP32 conectado via USB:

```bash
pio run -t upload
pio device monitor
```

### 3. Executar o Site (com persistência em `Site/agenda.json`)

Execute o servidor HTTP incluído no projeto:

```bash
python3 Site/server.py 8000
```

Depois, abra no navegador:
- **`http://localhost:8000`**

Faça login com o e-mail e a senha do usuário cadastrado em **Firebase → Authentication → Users**.

---

## Como Funciona a Agenda e o Alarme Sonoro

1. Após fazer login no site, a seção **"Alarme da lâmpada"** é exibida abaixo do controle das 2 lâmpadas.
2. Escolha o dispositivo (**Ambas as lâmpadas**, **Lâmpada 1** ou **Lâmpada 2**), defina o **Horário de Ligar** e/ou o **Horário de Desligar** e clique em **ATIVAR ALARME**.
3. O agendamento é salvo imediatamente em:
   - [Site/agenda.json](Site/agenda.json) (no disco, quando servido por `Site/server.py`, além de permitir baixar/importar o `.json` pelos botões da tela);
   - `localStorage` do navegador;
   - `/lampada/agenda` no Firebase Realtime Database.
4. A cada segundo o site verifica o relógio:
   - Quando chega o **Horário de Ligar**, o site grava `true` na(s) lâmpada(s) escolhida(s) **e** envia um pulso para `/lampada/alarmeSonoro`, fazendo o ESP32 ligar o(s) relé(s) e tocar o **buzzer na porta 14**.
   - Quando chega o **Horário de Desligar**, o site grava `false` na(s) lâmpada(s) escolhida(s), desligando o(s) relé(s).
