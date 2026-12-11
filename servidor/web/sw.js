// Service worker do Comprador Fácil (PWA).
// Guarda só a "casca" do app (HTML, CSS, JS e ícones) para abrir rápido e mostrar um aviso sem rede.
// Os dados (/api/...) NUNCA ficam em cache: vêm sempre do servidor, atualizados.
const VERSAO = 'cf-0.2.2';
const CASCA = [
  '/', '/index.html', '/css/app.css', '/manifest.webmanifest', '/icone.svg', '/icone-192.png', '/icone-512.png',
  '/js/app.js', '/js/util.js', '/js/leitor.js', '/js/graficos.js', '/js/pdf.js',
  '/js/telas/visao.js', '/js/telas/consulta.js', '/js/telas/produto.js', '/js/telas/configuracoes.js',
  '/js/telas/setor.js', '/js/telas/compras.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Rede primeiro (o app sempre pega a versão mais nova); sem rede, usa a cópia guardada.
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/index.html') : undefined))),
  );
});
