// Configuração do Firebase para o modo online do jogo de damas (projeto loterias-da-sorte-1).
// O jogo usa só o Realtime Database, na pasta damas/salas. Estes dados são públicos por natureza:
// quem protege o banco são as regras publicadas no console.
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDsfL6gwmpplAEiBAdNI6oTIEh9Z8jkUBA",
  authDomain: "loterias-da-sorte-1.firebaseapp.com",
  databaseURL: "https://loterias-da-sorte-1-default-rtdb.firebaseio.com",
  projectId: "loterias-da-sorte-1",
  storageBucket: "loterias-da-sorte-1.firebasestorage.app",
  messagingSenderId: "1034316647059",
  appId: "1:1034316647059:web:2e1c19d12ee65e90ecdb66"
};

// NOVA com IA de verdade (opcional). Depois de publicar o Worker na Cloudflare
// (arquivo nova-worker.js), cole o endereço dele aqui, entre as aspas. Vazio = frases prontas.
window.NOVA_URL = "";
