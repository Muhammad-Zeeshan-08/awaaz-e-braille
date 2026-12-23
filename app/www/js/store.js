// Everything the app remembers, on this device only.
const read = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || "{}") }; } catch { return { ...d }; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

export const settings = read("ab.settings", {
    welcomed: false, blind: false, lang: "ur", guide: true, voice: "auto", speed: 1, theme: "", size: 30,
    vibrate: true, sounds: true, autoSpeak: true, autoShoot: true, grade: 1, keys: "cell",
});
if (!settings.theme) settings.theme = settings.contrast ? "strong" : "night";     // from version 1.0
delete settings.contrast;
export const saveSettings = () => write("ab.settings", settings);

// ---- learning progress: a Leitner box (0..5) for every sign -------------
const DAY = 864e5, GAPS = [0, 0, 1, 3, 7, 14];
export const progress = read("ab.progress", { signs: {}, lessons: {}, days: [], right: 0, asked: 0, points: 0, best: 0, games: 0 });
// Up to version 1.1 every quiz began with 20 points as a gift.
if (!progress.zero) { progress.best = Math.max(0, progress.best - 20); progress.zero = true; }
export const saveProgress = () => write("ab.progress", progress);
export function resetProgress() { Object.assign(progress, { signs: {}, lessons: {}, days: [], right: 0, asked: 0, points: 0, best: 0, games: 0 }); saveProgress(); }
export function addPoints(n) { progress.points = Math.max(0, progress.points + n); saveProgress(); }
/** Points for one quiz answer: `row` is how many were right in a row, this one included. */
export const pointsFor = (ok, hinted, row) => (ok ? (hinted ? 5 : 10) + (row >= 3 && !hinted ? 5 : 0) : -5);
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export function meet(ch) { progress.signs[ch] ||= { box: 0, seen: 0, right: 0, due: 0 }; saveProgress(); }
export function answer(ch, right, now = Date.now()) {
    const s = (progress.signs[ch] ||= { box: 0, seen: 0, right: 0, due: 0 });
    s.seen++; progress.asked++;
    if (right) { s.right++; progress.right++; s.box = Math.min(5, s.box + 1); } else s.box = Math.max(0, Math.min(s.box - 1, 1));
    s.due = now + GAPS[s.box] * DAY;
    const today = dayKey(now);
    if (progress.days[progress.days.length - 1] !== today) progress.days = [...progress.days, today].slice(-400);
    saveProgress();
}
export const level = (ch) => { const s = progress.signs[ch]; return !s || !s.seen ? "new" : s.box >= 3 ? "strong" : "learning"; };
export function streak(now = Date.now()) {
    const days = new Set(progress.days);
    let n = 0, t = now;
    if (!days.has(dayKey(t))) t -= DAY;           // today not practised yet: the streak still stands
    while (days.has(dayKey(t))) { n++; t -= DAY; }
    return n;
}
/** Picks `n` signs to ask: missed and due ones first, a few new ones after. */
export function pickDue(pool, n, now = Date.now(), rnd = Math.random) {
    const rank = (ch) => {
        const s = progress.signs[ch];
        if (!s || !s.seen) return 3 + rnd();
        if (s.box <= 1 && s.right < s.seen) return rnd();
        return s.due <= now ? 1 + s.box / 6 + rnd() * 0.3 : 5 + s.box + rnd();
    };
    return pool.map((ch) => [rank(ch), ch]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
}

// ---- saved pages (IndexedDB, because photos do not fit in localStorage) --
let opening;
function db() {
    return (opening ||= new Promise((ok, no) => {
        const r = indexedDB.open("awaaz-e-braille", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("pages", { keyPath: "id" });
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    }));
}
async function run(mode, fn) {
    const d = await db();
    return new Promise((ok, no) => {
        const tx = d.transaction("pages", mode), r = fn(tx.objectStore("pages"));
        tx.oncomplete = () => ok(r && r.result); tx.onerror = tx.onabort = () => no(tx.error);
    });
}
export const pages = {
    all: async () => ((await run("readonly", (s) => s.getAll())) || []).sort((a, b) => b.id - a.id),
    put: async (p) => {
        await run("readwrite", (s) => s.put(p));
        const old = (await pages.all()).slice(60);
        for (const o of old) await pages.del(o.id);
    },
    del: (id) => run("readwrite", (s) => s.delete(id)),
    clear: () => run("readwrite", (s) => s.clear()),
};
