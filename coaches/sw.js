// Fresh files when online, the saved copy when not. Logs are not stored here.
const CACHE = "coach-coaches-e33d55316e", FILES = ["./", "index.html", "app.css", "num.woff2", "lock.js", "app.enc", "zxing.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("coach-coaches-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const saved = await c.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!saved) return fresh;
    // A weak gym signal must not stall the app.
    return Promise.race([fresh.then(r => (r.ok ? r : saved)), new Promise(done => setTimeout(() => done(saved), 2500))]).catch(() => saved);
  }));
});
