import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
const WWW = path.join(import.meta.dirname, "../www");
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { fitCells } = await import("../www/js/engine/card.js");
const { UNKNOWN, decodeGrade1, letterCells } = await import("../www/js/engine/mapping.js");
const { LESSONS, LETTERS, PICTURES, item, phrases, sameShape, wordCells, wordUr } = await import("../www/js/content.js");
const { CardCoach, Coach, framing } = await import("../www/js/guide.js");
const { STR } = await import("../www/js/i18n.js");
const store = await import("../www/js/store.js");

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(WWW).map((f) => path.relative(WWW, f).replaceAll("\\", "/"));

test("the offline list holds every script, style, font and sample", () => {
    const src = fs.readFileSync(path.join(WWW, "sw.js"), "utf8"), CORE = new Function(src.match(/const CORE = (\[[\s\S]*?\]);\nself/)[1].replace(/^/, "return "))();
    for (const f of files.filter((f) => /\.(js|css|woff2|jpg|svg)$/.test(f) && f !== "sw.js")) assert(CORE.includes(f), "sw.js misses " + f);
    for (const f of CORE.filter((f) => f !== "./")) assert(files.includes(f), "sw.js lists missing " + f);
});

test("every fixed Urdu sentence has a sound clip", () => {
    const index = JSON.parse(fs.readFileSync(path.join(WWW, "audio/index.json"), "utf8"));
    for (const p of phrases()) assert(index[p] && files.includes("audio/" + index[p]), "no clip for: " + p);
});

test("the app never loads anything from the internet", () => {
    for (const f of files.filter((f) => /\.(js|css|html|json)$/.test(f))) {
        const s = fs.readFileSync(path.join(WWW, f), "utf8").replaceAll("http://www.w3.org/2000/svg", "");
        assert(!/https?:\/\//.test(s), f + " names a web address");
    }
});

test("both languages exist for every text", () => {
    for (const [k, v] of Object.entries(STR)) assert(Array.isArray(v) && v.length === 2 && v.every(Boolean), k);
});

test("lessons cover every letter and use only letters already taught", () => {
    const known = new Set();
    for (const l of LESSONS) {
        for (const ch of l.letters || l.signs) known.add(ch);
        for (const w of l.words || []) for (const ch of w) assert(known.has(ch), `lesson ${l.id}: ${w} needs ${ch}`);
    }
    for (const l of LETTERS) assert(known.has(l.ch), "never taught: " + l.ch);
    for (const l of LETTERS) if (l.word) assert(wordUr(l).length > 0);
});

test("letters go to dots and back", () => {
    for (const l of LETTERS) assert.equal(decodeGrade1(l.cells.map((c) => c.join("-"))).join(""), l.ch);
    for (const w of ["باپ", "پاکستان", "کتاب", "ژالہ"]) assert(!decodeGrade1(wordCells(w).map((c) => c.join("-"))).includes(UNKNOWN), w);
    assert.deepEqual(letterCells("ب"), item("ب").cells);
});

test("cards: every letter after a full cell is read exactly, also tilted", () => {
    const place = (cells, d, deg) => { const a = (deg * Math.PI) / 180; return cells.flatMap((p, i) => p.map((k) => { const x = (i * 2.5 + (k > 3)) * d, y = ((k - 1) % 3) * d; return { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) }; })); };
    const near = (p) => Math.min(...p.flatMap((a, i) => p.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
    for (const l of LETTERS) for (const deg of [-8, 0, 8]) {
        const cells = [[1, 2, 3, 4, 5, 6], ...l.cells], pts = place(cells, 15, deg);
        assert.deepEqual(fitCells(pts, near(pts)), cells, `${l.ch} at ${deg}`);
    }
    assert(sameShape([2, 3]).some((l) => l.ch === "ب"));
});

const LOOK = { light: 150, sharp: 50, dots: 120, cells: 40, quality: 0.8, pitch: 0.0125, box: [0.1, 0.1, 0.9, 0.9] };
test("camera hints", () => {
    const hint = (o) => framing({ ...LOOK, ...o }).hint.replace("say.cam.", "");
    assert.equal(hint({}), "hold");
    assert.equal(hint({ light: 20 }), "dark");
    assert.equal(hint({ dots: 0, cells: 0 }), "none");
    assert.equal(hint({ pitch: 0.004 }), "closer");
    assert.equal(hint({ box: [0, 0.1, 0.9, 0.9] }), "left");
    assert.equal(hint({ box: [0.1, 0.1, 0.9, 1] }), "down");
    assert.equal(hint({ box: [0, 0.1, 1, 0.9] }), "farther");
    assert.equal(hint({ quality: 0 }), "unclear");
});
test("shutter waits for a steady picture and does not chatter", () => {
    const c = new Coach(), shots = [0, 1, 2, 3].map((i) => c.look(LOOK, i * 400).shoot);
    assert.equal(shots[0], false); assert(shots.includes(true));
    const m = new Coach(), moving = Array.from({ length: 12 }, (_, i) => m.look({ ...LOOK, box: [0.1 + (i % 2) * 0.08, 0.1, 0.8, 0.9] }, i * 400).shoot);
    assert(!moving.includes(true));
    const n = new Coach(), said = Array.from({ length: 20 }, (_, i) => n.look({ ...LOOK, dots: 0, cells: 0 }, i * 400).say).filter(Boolean);
    assert(said.length >= 1 && said.length <= 3, String(said.length));
    const faint = new Coach(); assert(Array.from({ length: 9 }, (_, i) => faint.look({ ...LOOK, quality: 0.3 }, i * 400).shoot).includes(true));
});
test("a card is named once, and again after it is taken away", () => {
    const c = new CardCoach(), be = { light: 150, card: { cells: [{ pattern: [1, 2] }] } }, none = { light: 150, card: null };
    assert.deepEqual([be, be, be, be].map((x, i) => !!c.look(x, i * 500).read), [false, true, false, false]);
    for (let i = 0; i < 6; i++) c.look(none, 2000 + i * 500);
    assert.deepEqual([be, be].map((x, i) => !!c.look(x, 6000 + i * 500).read), [false, true]);
});

test("missed letters come back first, known ones later, and the streak counts days", () => {
    const DAY = 864e5, now = new Date(2026, 5, 15, 12).getTime();
    store.resetProgress();
    for (let i = 0; i < 4; i++) store.answer("ا", true, now - DAY);
    store.answer("ب", false, now);
    assert.equal(store.level("ا"), "strong"); assert.equal(store.level("ب"), "learning"); assert.equal(store.level("پ"), "new");
    assert.equal(store.pickDue(["ا", "پ", "ب"], 3, now)[0], "ب"); assert.equal(store.pickDue(["ا", "پ", "ب"], 3, now)[2], "ا");
    assert.equal(store.pickDue(["ا", "پ"], 2, now + 30 * DAY)[0], "ا");
    assert.equal(store.streak(now), 2); assert.equal(store.streak(now + DAY), 2); assert.equal(store.streak(now + 3 * DAY), 0);
});

test("quiz points: right adds, a hint adds less, three in a row add more, wrong takes away", () => {
    const f = store.pointsFor;
    assert.deepEqual([f(true, false, 1), f(true, true, 1), f(true, false, 3), f(true, true, 3), f(false, false, 0)], [10, 5, 15, 5, -5]);
});

test("every colour theme is easy to read", () => {
    const css = fs.readFileSync(path.join(WWW, "css/styles.css"), "utf8"), blocks = [...css.matchAll(/\[data-theme=(\w+)\] \{([^}]*--bg:[^}]*)\}/g)];
    assert.equal(blocks.length, 6);
    const lum = (h) => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map((c) => c + c).join(""); const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const [, name, body] of blocks) {
        const v = Object.fromEntries([...body.matchAll(/--([\w-]+): (#[0-9a-f]+)/g)].map((m) => [m[1], m[2]]));
        const need = (a, b, min) => assert(ratio(v[a], v[b]) >= min, `${name}: ${a} on ${b} is ${ratio(v[a], v[b]).toFixed(1)}`);
        for (const on of ["bg", "bg-2", "card", "card-2"]) { need("text", on, 7); need("text-2", on, 6); need("accent", on, 4.5); need("danger", on, 4.5); }
        need("ink-on", "accent", 4.5); need("ink", "paper", 7); need("ink-2", "paper", 5); need("ink", "hl", 7); need("note-ink", "note", 7);
        if (v["accent-3"]) need("ink-on", "accent-3", 4.5);
    }
});

test("games use pictures whose every letter can be written", () => {
    for (const [w] of PICTURES) for (const c of w) assert(item(c), `${w}: ${c}`);
    for (const [w] of PICTURES) assert.equal(item(w[0]).cells.length, 1, w);
});
