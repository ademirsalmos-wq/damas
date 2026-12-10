// Guarda o jogo no aparelho para abrir rápido e jogar offline.
// Ao publicar uma versão nova, troque o número em V para os celulares baixarem tudo de novo.
const V = 'damas-v3';
const CORE = ['./', './index.html', './firebase-config.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  // Banco de dados em tempo real e chamadas de IA: sempre pela internet
  if (u.hostname.endsWith('firebaseio.com') || u.hostname.endsWith('firebasedatabase.app') || u.hostname.endsWith('workers.dev')) return;
  const sameOrigin = u.origin === location.origin;
  const isPage = r.mode === 'navigate' || (sameOrigin && (u.pathname.endsWith('/') || u.pathname.endsWith('.html') || u.pathname.endsWith('firebase-config.js')));
  if (isPage) {
    // Página: internet primeiro (pega atualizações); sem internet, usa a cópia guardada
    e.respondWith(fetch(r).then(res => {
      const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); return res;
    }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('./index.html'))));
    return;
  }
  // Só arquivos estáticos (ícones, manifesto, fontes, biblioteca do Firebase): cópia guardada primeiro
  const staticFile = sameOrigin && /(\.(png|webmanifest|ico|svg|woff2?)|qrcode\.min\.js)$/.test(u.pathname);
  if (staticFile || /(^|\.)gstatic\.com$|fonts\.googleapis\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
      if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); }
      return res;
    })));
  }
});
