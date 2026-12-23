// Reads a flash card: one big cell (or a few) somewhere in the picture. The page
// reader expects many small dots, so a card needs its own search for dot size.
import { dotResponse, morph, paperMask, resizeToWidth, toGray } from "./cv.js";
import { median, mergeClosePeaks } from "./detect.js";
import { KNOWN } from "./mapping.js";

const WIDTHS = [600, 425, 300, 212, 150];
const MIN_CONTRAST = 14, MAX_DOTS = 24;

/** Big dots throw shadows dark enough to look like holes in the paper: close them. */
function fillHoles(mask, w, h) {
    if (!mask) return mask;
    const x0 = new Int32Array(h).fill(w), x1 = new Int32Array(h).fill(-1), y0 = new Int32Array(w).fill(h), y1 = new Int32Array(w).fill(-1);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (mask[i]) { if (x < x0[y]) x0[y] = x; x1[y] = x; if (y < y0[x]) y0[x] = y; y1[x] = y; }
    return mask.map((v, i) => { const x = i % w, y = (i / w) | 0; return v || (x > x0[y] && x < x1[y] && y > y0[x] && y < y1[x]) ? 1 : 0; });
}

function look(img, width) {
    const r = resizeToWidth(img, width), { w, h } = r, resp = dotResponse(toGray(r), w, h), mask = fillHoles(paperMask(r), w, h);
    if (mask) for (let i = 0; i < resp.length; i++) if (!mask[i]) resp[i] = 0;
    const top7 = morph(resp, w, h, 7, true);
    let pts = [];
    for (let i = 0; i < resp.length; i++) {
        const x = i % w, y = (i / w) | 0;
        if (resp[i] > MIN_CONTRAST / 2 && resp[i] >= top7[i] && x > 12 && y > 12 && x < w - 13 && y < h - 13) pts.push({ x, y, s: resp[i] });
    }
    if (!pts.length) return null;
    pts = mergeClosePeaks(pts, 8);
    const top = [...pts].sort((a, b) => b.s - a.s).slice(0, 3), strong = median(top.map((p) => p.s));
    pts = pts.filter((p) => p.s >= 0.5 * strong);
    if (strong < MIN_CONTRAST || pts.length > MAX_DOTS) return null;
    // Spacing of dots: nearest neighbours; must suit this scale (a lone dot has none).
    const near = pts.map((p) => Math.min(...pts.filter((q) => q !== p).map((q) => Math.hypot(p.x - q.x, p.y - q.y))));
    const pitch = pts.length > 1 ? Math.min(...near) : 15;
    if (pitch < 8) return null;
    return { pts, strong, pitch, w, h };
}

/**
 * Fits the dots to one row of cells: tries small tilts, cell spacings and
 * starting columns and keeps the best fit. Known letters win when a card without
 * a full cell leaves open which row or column it starts on.
 */
export function fitCells(pts, near) {
    let best = null;
    // The two closest dots may be neighbours, diagonal, or a row or column apart.
    for (const [apart, cost] of pts.length < 2 ? [[1, 0]] : [[1, 0], [Math.SQRT2, 0.006], [2, 0.012], [Math.sqrt(5), 0.006]]) {
        const fit = fitAt(pts, near / apart);
        if (fit && (!best || fit.score + cost < best.score)) best = { ...fit, score: fit.score + cost };
    }
    return best && best.err < 0.04 ? best.patterns : null;
}
function fitAt(pts, d) {
    let best = null;
    for (let deg = -14; deg <= 14; deg++) {
        const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
        const q = pts.map((p) => ({ x: (p.x * c + p.y * s) / d, y: (p.y * c - p.x * s) / d }));
        const x0 = Math.min(...q.map((p) => p.x)), y0 = Math.min(...q.map((p) => p.y));
        for (const size of [0.92, 1, 1.08]) {
            const rows = q.map((p) => (p.y - y0) / size), row = rows.map(Math.round), tall = Math.max(...row);
            if (tall > 2) continue;
            const mean = rows.reduce((t, v, i) => t + v - row[i], 0) / q.length;
            const ey = rows.reduce((t, v, i) => t + (v - row[i] - mean) ** 2, 0);
            for (const gap of [2.3, 2.45, 2.6, 2.75]) {
                for (const first of [0, 1]) {
                    let ex = 0;
                    const at = q.map((p) => {
                        const x = (p.x - x0) / size + first, n = Math.max(0, Math.round((x - 0.5) / gap)), col = x - n * gap > 0.5 ? 1 : 0;
                        ex += (x - n * gap - col) ** 2;
                        return [n, col];
                    });
                    const err = (ex + ey) / q.length + 0.0004 * Math.abs(deg);
                    if (best && err >= best.err - 1e-6 && !(err < best.err + 0.004 && tall < 2)) continue;
                    for (let down = 0; down + tall <= 2; down++) {
                        const cells = [];
                        at.forEach(([n, col], i) => (cells[n] ||= []).push(1 + row[i] + down + 3 * col));
                        const seen = cells.filter(Boolean), patterns = seen.map((k) => [...new Set(k)].sort());
                        const score = err + 0.03 * patterns.filter((k) => !KNOWN[1].has(k.join("-"))).length + 0.02 * (patterns.length - 1);
                        if (!best || score < best.score) best = { err, score, patterns };
                    }
                }
            }
        }
    }
    return best;
}

/** -> {cells:[{pattern}], dots, pitch (share of width), box} or null. */
export function readCard(img) {
    const looks = WIDTHS.filter((v) => v <= img.w * 1.3).map((v) => look(img, v)).filter(Boolean);
    if (!looks.length) return null;
    const top = Math.max(...looks.map((r) => r.strong));
    for (const { pts, pitch, w, h } of looks.filter((r) => r.strong > 0.6 * top)) {
        const patterns = fitCells(pts, pitch);
        if (!patterns || patterns.length > 6) continue;
        const xs = pts.map((p) => p.x / w), ys = pts.map((p) => p.y / h);
        return { cells: patterns.map((pattern) => ({ pattern })), dots: pts.length, pitch: pitch / w, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    }
    return null;
}
