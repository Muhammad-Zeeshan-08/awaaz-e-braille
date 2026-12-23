// Web version only: keeps the whole app on the device so it opens offline.
const CACHE = "awaaz-e-braille-3";
const CORE = ["./", "css/styles.css", "fonts/gulzar.woff2", "fonts/jakarta.woff2", "manifest.json", "icons/icon.svg", "icons/icon-192.png", "audio/index.json",
    "samples/alphabet.jpg", "samples/title.jpg", "samples/grade2.jpg",
    ...["main", "i18n", "content", "store", "platform", "speech", "ui", "guide", "camera", "scan", "learn", "games", "history"].map((f) => `js/${f}.js`),
    ...["cv", "detect", "card", "recognize", "mapping", "braille-data", "worker", "client"].map((f) => `js/engine/${f}.js`)];
self.addEventListener("install", (e) => e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    const clips = Object.values(await (await c.match("audio/index.json")).json());
    await c.addAll(clips.map((f) => "audio/" + f));
    self.skipWaiting();
})()));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
})()));
// Newest version when online, saved copy when not.
self.addEventListener("fetch", (e) => {
    if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
    e.respondWith((async () => {
        const c = await caches.open(CACHE), saved = await c.match(e.request, { ignoreSearch: true, ignoreVary: true });
        if (saved && e.request.url.includes("/audio/")) return whole(e.request, saved);
        try { const r = await fetch(e.request); if (r.status === 200) c.put(e.request, r.clone()); return r; } catch { return saved || (e.request.mode === "navigate" ? c.match("./", { ignoreVary: true }) : Response.error()); }
    })());
});
// Media players ask for byte ranges; answer them from the saved file.
async function whole(req, res) {
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get("range") || "");
    if (!m) return res;
    const b = await res.arrayBuffer(), from = +m[1], to = m[2] ? +m[2] : b.byteLength - 1;
    return new Response(b.slice(from, to + 1), { status: 206, headers: { "Content-Type": "audio/mpeg", "Content-Range": `bytes ${from}-${to}/${b.byteLength}`, "Content-Length": to - from + 1 } });
}
