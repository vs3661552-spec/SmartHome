// Arquivo gerado automaticamente por load_env.py a partir do .env
// Importa as funções do Firebase
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
    getDatabase
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

import {
    getAuth
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Configurações do projeto carregadas do .env
const firebaseConfig = {
    apiKey: "AIzaSyCraHNuvxl2BcvtLZrcm-dAccNyutQK81c",
    authDomain: "snct-26-smarthome.firebaseapp.com",
    databaseURL: "https://snct-26-smarthome-default-rtdb.firebaseio.com",
    projectId: "snct-26-smarthome",
    storageBucket: "snct-26-smarthome.firebasestorage.app",
    messagingSenderId: "642988013805",
    appId: "1:642988013805:web:dc1657cae7b4dc8da4b4e4"
};

// Inicializa o Firebase
const app = initializeApp(firebaseConfig);

// Inicializa o banco de dados
const database = getDatabase(app);

// Inicializa a autenticação
const auth = getAuth(app);

// Exporta as conexões
export { database, auth };
