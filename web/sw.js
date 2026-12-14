// Guarda sÃ³ os arquivos do site (nunca dados) para abrir rÃ¡pido e sem internet.
// Rede primeiro; se falhar, usa a cÃ³pia. Chamadas ao Supabase passam direto.
const CACHE = 'valora-v27';
const ARQUIVOS = [
  './', 'index.html', 'css/app.css', 'vendor/supabase.js',
  'js/main.js', 'js/app.js', 'js/paginas.js', 'js/graficos.js', 'js/util.js', 'js/tema.js', 'js/openfinance.js', 'css/fontes.css', 'fonts/inter.woff2', 'fonts/plus-jakarta-sans.woff2', 'fonts/jetbrains-mono.woff2', 'img/fundo.svg', 'js/store.js', 'js/sessao.js', 'js/cripto.js', 'js/config.js', 'js/nuvem-supabase.js', 'js/nuvem-demo.js', 'js/planilha.js', 'js/ocultar.js', 'js/digital.js', 'js/atualizar-app.js', 'js/compras.js',
  'manifest.webmanifest', 'img/valora-logo.png', 'icons/icone-192.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/downloads/')) return; // instaladores: sempre da rede, nunca no cache
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
