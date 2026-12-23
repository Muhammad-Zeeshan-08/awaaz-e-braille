// Letters read correctly on the hand-checked photos, straight and turned.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { rotate, unbend } from "../www/js/engine/cv.js";
import { recognize } from "../www/js/engine/recognize.js";
import { index, load, skip } from "./ref.mjs";
const DATA = new URL("../../dataset/", import.meta.url), norm = (s) => s.replace(/\s+/g, " ").trim();
function score(a, b) {
    let p = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; }
    return 100 * (1 - p[b.length] / Math.max(a.length, b.length));
}
function run(set, turn, wanted = () => true) {
    const dir = new URL(`${set}/ground_truth/`, DATA), m = JSON.parse(fs.readFileSync(new URL("manifest.json", dir), "utf8")), ref = fs.readFileSync(new URL(m.reference, dir), "utf8").split("\n"), out = [];
    for (const [f, info] of Object.entries(m.images)) {
        if (!wanted(f)) continue;
        const img = load(index.find((r) => r.name === `${set}/${f}`));
        out.push(score(norm(info.lines.map((k) => ref[k - 1]).join("\n")), norm(recognize(turn ? rotate(img, turn) : img, 1).text)));
    }
    const mean = out.reduce((a, b) => a + b, 0) / out.length;
    console.log(`${set} turned ${turn}°: ${out.length} photos, mean ${mean.toFixed(1)}%, worst ${Math.min(...out).toFixed(1)}%`);
    return { mean, worst: Math.min(...out) };
}
test("alphabet sheets, straight", { skip }, () => { const r = run("grade1", 0); assert(r.mean >= 99.5 && r.worst >= 98); });
for (const turn of [14, 90, 180]) test(`alphabet sheets, turned ${turn}`, { skip }, () => { const r = run("grade1", turn); assert(r.mean >= 99 && r.worst >= 96); });
test("book title page without its frame", { skip }, () => { const r = run("nbf_title_page", 0, (f) => !f.includes("clear_full")); assert(r.worst >= 94); });

// What a hand-held phone really sees: part of the page, grain, a shadow, a curved page.
const sheet = (f) => load(index.find((r) => r.name === "grade1/" + f));
function crop(img, x0, y0, w, h) {
    const out = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) out.set(img.data.subarray(((y + y0) * img.w + x0) * 3, ((y + y0) * img.w + x0 + w) * 3), y * w * 3);
    return { w, h, data: out };
}
function each(img, f) {
    const out = new Uint8Array(img.data.length);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) for (let c = 0; c < 3; c++) out[(y * img.w + x) * 3 + c] = Math.max(0, Math.min(255, f(img.data[(y * img.w + x) * 3 + c], x / img.w)));
    return { w: img.w, h: img.h, data: out };
}
const truth = (f) => { const dir = new URL("grade1/ground_truth/", DATA), m = JSON.parse(fs.readFileSync(new URL("manifest.json", dir), "utf8")), ref = fs.readFileSync(new URL(m.reference, dir), "utf8").split("\n"); return norm(m.images[f].lines.map((k) => ref[k - 1]).join("\n")); };
test("a straight photo of part of a page is not turned", { skip }, () => {
    for (const f of ["G1_complete1.jpeg", "G1_complete_dim.jpeg", "G1_complete_wo_crop.jpeg", "G1_complete_eol.jpeg"]) {
        const img = sheet(f), w = img.w >> 1, h = img.h >> 1;
        for (const [x, y, cw, ch] of [[0, 0, w, h], [w, 0, w, h], [0, h, w, h], [w, h, w, h], [0, 0, img.w, h], [0, h, img.w, h]]) {
            const r = recognize(crop(img, x, y, cw, ch), 1);
            assert(Math.abs(r.turned) < 20, `${f} ${x},${y} ${cw}x${ch} turned by ${r.turned}`);
        }
    }
});
test("camera grain, shadow and a curved page", { skip }, () => {
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const f of ["G1_complete1.jpeg", "G1_complete_shadow.jpeg"]) {
        const img = sheet(f), want = truth(f), got = (i) => score(want, norm(recognize(i, 1).text));
        const all = { grain: got(each(img, (v) => v + (rnd() + rnd() - 1) * 14)), shadow: got(each(img, (v, x) => v * (1 - 0.6 * x))), curved: got(unbend(img, 0.02 * img.w)) };
        console.log(f, JSON.stringify(all));
        assert(all.grain >= 94 && all.shadow >= 97 && all.curved >= 94);
    }
});
