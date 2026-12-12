// Service worker do FisioVision Movimento.
// Página: rede primeiro (atualizações chegam logo), cache se estiver offline.
// Bibliotecas e modelo de pose (URLs com versão fixa): cache primeiro, para abrir rápido e funcionar sem internet.
const VERSAO = 'movimento-v4';
const SHELL = ['./', './index.html', './app.js', './core.js', './painel.js', './postura.html', './postura.js', './posturaCore.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];
const EXTERNOS = ['https://cdn.jsdelivr.net/', 'https://storage.googleapis.com/mediapipe-models/', 'https://cdnjs.cloudflare.com/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('movimento-') && k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  if (req.mode === 'navigate' || (url.startsWith(self.location.origin) && SHELL.some((p) => url.endsWith(p.slice(1))))) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copia = res.clone(); caches.open(VERSAO).then((c) => c.put(req, copia)); }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  if (EXTERNOS.some((p) => url.startsWith(p))) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok || res.type === 'opaque') { const copia = res.clone(); caches.open(VERSAO).then((c) => c.put(req, copia)); }
        return res;
      }))
    );
  }
});
