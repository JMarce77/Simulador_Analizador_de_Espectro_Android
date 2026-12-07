/* Service worker de la app instalable (PWA): guarda el simulador en el dispositivo para que
 * funcione sin conexion.
 *
 * Estrategia "primero la red": con conexion siempre se carga la version publicada (y se
 * actualiza la copia guardada); sin conexion, o si la red tarda mas de TIEMPO_RED_MS, se usa la
 * copia guardada. Asi, al publicar cambios no hace falta tocar este fichero; solo hay que subir
 * VERSION si se añaden o quitan ficheros de la lista. El manual PDF no se guarda (14 MB).
 *
 * Las peticiones a la red revalidan con el servidor (cache: 'no-cache'): si no, el navegador
 * podría devolver su copia HTTP antigua y la app tardaría en ver la versión publicada. */
'use strict';

const VERSION = 'fsh4-v5';
const TIEMPO_RED_MS = 4000;
const FICHEROS = [
  './',
  './index.html',
  './carcasa_fsh4.html',
  './manifest.webmanifest',
  './css/carcasa.css',
  './css/pantalla.css',
  './css/generador.css',
  './css/ayuda.css',
  './js/utilidades.js',
  './js/transductores.js',
  './js/estado.js',
  './js/senal.js',
  './js/rf_externo.js',
  './js/grafica.js',
  './js/controles.js',
  './js/menus.js',
  './js/medidas.js',
  './js/modos.js',
  './js/generador.js',
  './js/itinerario.js',
  './js/preguntas.js',
  './js/persistencia.js',
  './js/audio.js',
  './js/demodulador.js',
  './js/ayuda_textos.js',
  './js/ayuda.js',
  './icons/icono-192.png',
  './icons/icono-512.png',
  './icons/icono-512-maskable.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHEROS.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// Borra las copias de versiones anteriores
self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function conTiempoLimite(promesa, ms) {
  return new Promise((resolver, rechazar) => {
    const t = setTimeout(() => rechazar(new Error('tiempo de red agotado')), ms);
    promesa.then((r) => { clearTimeout(t); resolver(r); }, (e) => { clearTimeout(t); rechazar(e); });
  });
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || /\.pdf$/i.test(url.pathname)) return;
  ev.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const red = fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' }).then((resp) => {
      if (resp && resp.ok && resp.type === 'basic') cache.put(req, resp.clone());
      return resp;
    });
    try {
      return await conTiempoLimite(red, TIEMPO_RED_MS);
    } catch (err) {
      const guardada = await cache.match(req, { ignoreSearch: true });
      if (guardada) return guardada;
      return red;   // sin copia: se espera a la red (o falla como sin service worker)
    }
  })());
});
