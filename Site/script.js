// ======================================
// SMARTHOME - CONTROLE DE 2 LÂMPADAS + AGENDA
// ======================================

// Importações do Firebase
import { database, auth } from "./firebase.js";

import {
    ref,
    set,
    onValue
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

import {
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";


// ======================================
// ELEMENTOS DO HTML
// ======================================

const telaLogin = document.getElementById("telaLogin");
const telaControle = document.getElementById("telaControle");

const formLogin = document.getElementById("formLogin");

const emailInput = document.getElementById("email");
const senhaInput = document.getElementById("senha");

const botaoLogin = document.getElementById("botaoLogin");
const botaoSair = document.getElementById("botaoSair");
const mensagemLogin = document.getElementById("mensagemLogin");

// Elementos da Agenda
const formAgenda = document.getElementById("formAgenda");
const agendaLampada = document.getElementById("agendaLampada");
const horarioLigar = document.getElementById("horarioLigar");
const horarioDesligar = document.getElementById("horarioDesligar");
const statusAlarme = document.getElementById("statusAlarme");
const listaAgendamentosEl = document.getElementById("listaAgendamentos");
const botaoCancelarAlarme = document.getElementById("botaoCancelarAlarme");
const botaoBaixarJson = document.getElementById("botaoBaixarJson");
const inputImportarJson = document.getElementById("inputImportarJson");


// ======================================
// LÂMPADAS (cada uma é um nó em /lampada/<id>)
// ======================================

const lampadas = [...document.querySelectorAll(".lampadaItem")].map((el) => {

    const id = el.dataset.lampada;   // "lampada1", "lampada2"
    const numero = id.replace("lampada", "");

    return {
        id,
        numero,
        ref: ref(database, `lampada/${id}`),
        ligada: false,
        parar: null,
        status: el.querySelector(".status"),
        icone: el.querySelector(".lampada"),
        botao: el.querySelector(".botaoLampada")
    };
});


// ======================================
// ATUALIZAR A INTERFACE
// ======================================

function atualizarInterface(lampada, estado) {

    lampada.ligada = estado;

    lampada.status.textContent =
        `Lâmpada ${lampada.numero} ${estado ? "ligada" : "desligada"}`;

    lampada.botao.textContent =
        `${estado ? "DESLIGAR" : "LIGAR"} LÂMPADA ${lampada.numero}`;

    lampada.icone.style.opacity = estado ? "1" : "0.4";
}


// ======================================
// AGENDA / ALARME COM PERSISTÊNCIA JSON
// ======================================

const CHAVE_STORAGE_AGENDA = "smarthome_agenda_json";
const agendaFirebaseRef = ref(database, "lampada/agenda");
const buzzerFirebaseRef = ref(database, "lampada/alarmeSonoro");

let agendamentos = [];
let pararMonitoramentoAgenda = null;
let intervaloVerificacaoAgenda = null;

// Guarda os disparos já executados no minuto atual para não repetir no mesmo minuto
const disparosExecutados = new Set();

function formatarNomeAlvo(alvo) {
    if (alvo === "todas") return "Lâmpadas 1 e 2";
    if (alvo === "lampada1") return "Lâmpada 1";
    if (alvo === "lampada2") return "Lâmpada 2";
    return alvo;
}

function renderizarAgenda() {
    listaAgendamentosEl.innerHTML = "";

    if (!agendamentos.length) {
        statusAlarme.textContent = "Nenhum agendamento ativo.";
        botaoCancelarAlarme.disabled = true;
        return;
    }

    statusAlarme.textContent =
        `${agendamentos.length} agendamento(s) ativo(s).`;
    botaoCancelarAlarme.disabled = false;

    agendamentos.forEach((item) => {
        const li = document.createElement("li");
        li.className = "item-agendamento";

        const partesHorario = [];
        if (item.ligar) partesHorario.push(`Ligar às ${item.ligar}`);
        if (item.desligar) partesHorario.push(`Desligar às ${item.desligar}`);

        li.innerHTML = `
            <div class="item-agendamento-info">
                <span class="item-agendamento-titulo">${formatarNomeAlvo(item.alvo)}</span>
                <span class="item-agendamento-horarios">${partesHorario.join(" • ")}</span>
            </div>
            <button type="button" class="botaoRemoverItem" data-id="${item.id}">
                Remover
            </button>
        `;

        li.querySelector(".botaoRemoverItem").addEventListener("click", () => {
            removerAgendamento(item.id);
        });

        listaAgendamentosEl.appendChild(li);
    });
}

async function persistirAgenda(sincronizarRemoto = true) {
    const payload = { agendamentos };
    const jsonTexto = JSON.stringify(payload, null, 2);

    // 1. Persiste localmente em formato JSON
    localStorage.setItem(CHAVE_STORAGE_AGENDA, jsonTexto);

    // 2. Tenta persistir diretamente em Site/agenda.json (caso o servidor suporte PUT/POST)
    try {
        await fetch("./agenda.json", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: jsonTexto
        });
    } catch {
        // Servidor estático comum (ex: python http.server) ignora PUT
    }

    // 3. Sincroniza no nó /lampada/agenda do Firebase
    if (sincronizarRemoto && auth.currentUser) {
        try {
            await set(agendaFirebaseRef, agendamentos);
        } catch (erro) {
            console.warn("Não foi possível sincronizar agenda no Firebase:", erro);
        }
    }

    renderizarAgenda();
}

async function carregarAgendaInicial() {
    // 1. Tenta carregar do localStorage primeiro
    const salvoLocal = localStorage.getItem(CHAVE_STORAGE_AGENDA);
    if (salvoLocal) {
        try {
            const parsed = JSON.parse(salvoLocal);
            if (Array.isArray(parsed.agendamentos)) {
                agendamentos = parsed.agendamentos;
            }
        } catch (e) {
            console.warn("Erro ao ler agenda local:", e);
        }
    }

    // 2. Se estiver vazia, lê o arquivo Site/agenda.json
    if (!agendamentos.length) {
        try {
            const resp = await fetch("./agenda.json", { cache: "no-store" });
            if (resp.ok) {
                const dados = await resp.json();
                if (Array.isArray(dados.agendamentos) && dados.agendamentos.length) {
                    agendamentos = dados.agendamentos;
                    localStorage.setItem(CHAVE_STORAGE_AGENDA, JSON.stringify({ agendamentos }, null, 2));
                }
            }
        } catch (e) {
            console.warn("Não foi possível carregar agenda.json:", e);
        }
    }

    renderizarAgenda();
}

async function adicionarAgendamento(alvo, horaLigar, horaDesligar) {
    const novo = {
        id: `ag_${Date.now()}`,
        alvo,
        ligar: horaLigar || null,
        desligar: horaDesligar || null
    };

    agendamentos.push(novo);
    await persistirAgenda(true);
}

async function removerAgendamento(id) {
    agendamentos = agendamentos.filter((item) => item.id !== id);
    await persistirAgenda(true);
}

async function limparAgenda() {
    agendamentos = [];
    await persistirAgenda(true);
}

async function acionarAlvoAgenda(alvo, novoEstado, horarioAtual) {
    const alvos = alvo === "todas"
        ? lampadas
        : lampadas.filter((l) => l.id === alvo);

    for (const lampada of alvos) {
        try {
            await set(lampada.ref, novoEstado);
            console.log(
                `[AGENDA ${horarioAtual}] ${lampada.id} -> ${novoEstado ? "LIGADA" : "DESLIGADA"}`
            );
        } catch (erro) {
            console.error(`Erro ao executar agendamento para ${lampada.id}:`, erro);
        }
    }

    // Quando o alarme LIGA a(s) lâmpada(s), dispara também o alarme sonoro no buzzer (porta 14 do ESP32)
    if (novoEstado === true) {
        try {
            await set(buzzerFirebaseRef, Date.now());
            console.log(`[AGENDA ${horarioAtual}] Alarme sonoro (buzzer) acionado!`);
        } catch (erro) {
            console.error("Erro ao acionar alarme sonoro:", erro);
        }
    }

    statusAlarme.textContent =
        `⏰ Executado às ${horarioAtual}: ${formatarNomeAlvo(alvo)} ${novoEstado ? "ligada(s) + alarme sonoro" : "desligada(s)"}!`;
}

async function verificarHorariosAgenda() {
    if (!auth.currentUser || !agendamentos.length) return;

    const agora = new Date();
    const hh = String(agora.getHours()).padStart(2, "0");
    const mm = String(agora.getMinutes()).padStart(2, "0");
    const horarioAtual = `${hh}:${mm}`;
    const chaveDiaMinuto = `${agora.toDateString()}_${horarioAtual}`;

    for (const item of agendamentos) {
        if (item.ligar && item.ligar === horarioAtual) {
            const chaveDisparo = `${item.id}_ligar_${chaveDiaMinuto}`;
            if (!disparosExecutados.has(chaveDisparo)) {
                disparosExecutados.add(chaveDisparo);
                await acionarAlvoAgenda(item.alvo, true, horarioAtual);
            }
        }

        if (item.desligar && item.desligar === horarioAtual) {
            const chaveDisparo = `${item.id}_desligar_${chaveDiaMinuto}`;
            if (!disparosExecutados.has(chaveDisparo)) {
                disparosExecutados.add(chaveDisparo);
                await acionarAlvoAgenda(item.alvo, false, horarioAtual);
            }
        }
    }
}

// Submissão do formulário de agendamento
formAgenda.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const alvo = agendaLampada.value;
    const hLigar = horarioLigar.value.trim();
    const hDesligar = horarioDesligar.value.trim();

    if (!hLigar && !hDesligar) {
        statusAlarme.textContent = "Informe pelo menos um horário (Ligar ou Desligar).";
        return;
    }

    await adicionarAgendamento(alvo, hLigar, hDesligar);

    horarioLigar.value = "";
    horarioDesligar.value = "";

    // Verifica imediatamente caso o horário programado seja o minuto atual
    await verificarHorariosAgenda();
});

// Botão Limpar Agenda
botaoCancelarAlarme.addEventListener("click", async () => {
    await limparAgenda();
});

// Botão Baixar arquivo agenda.json
botaoBaixarJson.addEventListener("click", () => {
    const jsonTexto = JSON.stringify({ agendamentos }, null, 2);
    const blob = new Blob([jsonTexto], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "agenda.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
});

// Input para importar um arquivo agenda.json
inputImportarJson.addEventListener("change", async (evento) => {
    const arquivo = evento.target.files?.[0];
    if (!arquivo) return;

    try {
        const texto = await arquivo.text();
        const dados = JSON.parse(texto);
        const lista = Array.isArray(dados) ? dados : dados.agendamentos;

        if (!Array.isArray(lista)) {
            throw new Error("Formato de JSON inválido.");
        }

        agendamentos = lista
            .filter((item) => item && (item.ligar || item.desligar))
            .map((item, idx) => ({
                id: item.id || `ag_${Date.now()}_${idx}`,
                alvo: item.alvo || "todas",
                ligar: item.ligar || null,
                desligar: item.desligar || null
            }));

        await persistirAgenda(true);
        statusAlarme.textContent = `Agenda carregada de ${arquivo.name} (${agendamentos.length} item(ns)).`;
        await verificarHorariosAgenda();
    } catch (erro) {
        console.error("Erro ao importar JSON da agenda:", erro);
        statusAlarme.textContent = "Erro ao carregar arquivo JSON. Verifique o formato.";
    } finally {
        inputImportarJson.value = "";
    }
});


// ======================================
// LOGIN DO ADMINISTRADOR
// ======================================

formLogin.addEventListener("submit", async (evento) => {

    evento.preventDefault();

    const email = emailInput.value.trim();

    const senha = senhaInput.value;

    try {

        botaoLogin.disabled = true;

        botaoLogin.textContent = "ENTRANDO...";

        mensagemLogin.textContent = "Verificando acesso...";

        await signInWithEmailAndPassword(auth, email, senha);

        mensagemLogin.textContent = "Login realizado com sucesso!";

    } catch (erro) {

        console.error("Erro no login:", erro);

        mensagemLogin.textContent =
            "E-mail ou senha incorretos. Verifique seus dados.";

    } finally {

        botaoLogin.disabled = false;

        botaoLogin.innerHTML = `
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
                <polyline points="10 17 15 12 10 7"/>
                <line x1="15" y1="12" x2="3" y2="12"/>
            </svg>
            <span>Entrar</span>
        `;

    }

});


// ======================================
// VERIFICAR AUTENTICAÇÃO
// ======================================

function pararMonitoramentos() {

    lampadas.forEach((lampada) => {

        if (lampada.parar) {

            lampada.parar();

            lampada.parar = null;
        }
    });

    if (pararMonitoramentoAgenda) {
        pararMonitoramentoAgenda();
        pararMonitoramentoAgenda = null;
    }

    if (intervaloVerificacaoAgenda) {
        clearInterval(intervaloVerificacaoAgenda);
        intervaloVerificacaoAgenda = null;
    }
}

onAuthStateChanged(auth, async (usuario) => {

    // Evita criar vários monitoramentos
    pararMonitoramentos();

    if (usuario) {

        telaLogin.hidden = true;

        telaControle.hidden = false;

        await carregarAgendaInicial();

        lampadas.forEach((lampada) => {

            lampada.status.textContent = "Conectando ao Firebase...";

            lampada.parar = onValue(
                lampada.ref,

                (snapshot) => {

                    atualizarInterface(lampada, snapshot.val() === true);

                },

                (erro) => {

                    console.error(`Erro ao consultar ${lampada.id}:`, erro);

                    lampada.status.textContent = "Erro na conexão com Firebase";

                }
            );
        });

        // Sincroniza a agenda em tempo real com /lampada/agenda no Firebase
        pararMonitoramentoAgenda = onValue(
            agendaFirebaseRef,
            (snapshot) => {
                const val = snapshot.val();
                if (Array.isArray(val)) {
                    agendamentos = val;
                    localStorage.setItem(
                        CHAVE_STORAGE_AGENDA,
                        JSON.stringify({ agendamentos }, null, 2)
                    );
                    renderizarAgenda();
                } else if (val === null && agendamentos.length > 0) {
                    // Se o banco ainda não tinha a agenda local, envia a local
                    set(agendaFirebaseRef, agendamentos).catch(() => {});
                }
            }
        );

        // Verifica a cada 1 segundo se chegou o horário de algum agendamento
        intervaloVerificacaoAgenda = setInterval(verificarHorariosAgenda, 1000);

    } else {

        telaLogin.hidden = false;

        telaControle.hidden = true;
    }

});


// ======================================
// BOTÃO DE CONTROLE DA LÂMPADA
// ======================================

lampadas.forEach((lampada) => {

    lampada.botao.addEventListener("click", async () => {

        const novoEstado = !lampada.ligada;

        try {

            lampada.botao.disabled = true;

            await set(lampada.ref, novoEstado);

            console.log(`Comando enviado (${lampada.id}):`, novoEstado);

        } catch (erro) {

            console.error("Erro ao enviar comando:", erro);

            alert(`Não foi possível controlar a lâmpada ${lampada.numero}.`);

        } finally {

            lampada.botao.disabled = false;

        }

    });
});


// ======================================
// SAIR DA CONTA
// ======================================

botaoSair.addEventListener("click", async () => {

    try {

        await signOut(auth);

        console.log("Usuário desconectado.");

    } catch (erro) {

        console.error("Erro ao sair:", erro);

    }

});
