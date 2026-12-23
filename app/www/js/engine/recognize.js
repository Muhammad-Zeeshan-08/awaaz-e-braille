// Photo -> Urdu text. Port of src/recognition/braille_recognition.py, plus
// automatic straightening for tilted, sideways and upside-down photos.
import { dotResponse, evenLight, grain, paperMask, resizeToWidth, rint, rotate, soften, toGray, unbend, unevenLight } from "./cv.js";
import { dropTornEdges, estimatePitch, findDotPeaks, layout, median, mergeClosePeaks } from "./detect.js";
import { BASE_PATTERNS, KNOWN, UNKNOWN, decodeLine } from "./mapping.js";

const TARGET_PITCH = 16, PITCH_MIN = 11, PITCH_MAX = 23, MAX_WIDTH = 3600, MIN_WIDTH = 500;
const WORK_WIDTH = 1200, WEAK_DOT_RATIO = 0.45;

function detect(img, width = WORK_WIDTH, gain = 1) {
    const resized = resizeToWidth(img, width), { w, h } = resized;
    const response = dotResponse(toGray(resized), w, h), mask = paperMask(resized);
    if (mask) for (let i = 0; i < response.length; i++) if (!mask[i]) response[i] = 0;
    if (gain !== 1) for (let i = 0; i < response.length; i++) response[i] *= gain;
    let peaks = findDotPeaks(response, w, h);
    const pitch = estimatePitch(peaks), margin = 1.2 * pitch;
    peaks = dropTornEdges(mergeClosePeaks(peaks, 0.55 * pitch), pitch)
        .filter((p) => p.x >= margin && p.x <= w - 1 - margin && p.y >= margin && p.y <= h - 1 - margin);
    if (peaks.length >= 10) {
        const floor = WEAK_DOT_RATIO * median(peaks.map((p) => p.s));
        peaks = peaks.filter((p) => p.s >= floor);
    }
    return { resized, response, peaks, pitch };
}

/** Same steps and result as the Python UrduBrailleRecognizer.recognize. */
export function recognizeUpright(img, grade = 1, gain = 1) {
    let det = detect(img, WORK_WIDTH, gain);
    const width = det.resized.w;
    let estimate = det.pitch;
    if (det.peaks.length >= 6 && det.pitch < PITCH_MIN) {
        const half = detect(img, Math.max(MIN_WIDTH >> 1, width >> 1), gain), ratio = half.pitch / det.pitch;
        if (half.peaks.length >= 6 && !(ratio >= 0.35 && ratio <= 0.65)) estimate = 2 * half.pitch;
    }
    if (det.peaks.length >= 6 && !(estimate >= PITCH_MIN && estimate <= PITCH_MAX)) {
        const next = Math.trunc(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, (width * TARGET_PITCH) / estimate)));
        if (Math.abs(next - width) > 0.1 * width) det = detect(img, next, gain);
    }
    const { resized, response, peaks, pitch } = det;
    const lines = layout(peaks, pitch, response, resized.w, resized.h, BASE_PATTERNS, KNOWN[grade]);
    const cells = [], text = [];
    for (const line of lines) {
        const counts = new Map();
        for (const c of line) counts.set(c.pattern.join("-"), (counts.get(c.pattern.join("-")) || 0) + 1);
        const most = Math.max(...counts.values());
        if (line.length >= 8 && most >= 0.8 * line.length) continue;            // decorative border
        const chars = decodeLine(line, grade), unknown = chars.filter((c) => c === UNKNOWN).length;
        if (line.length >= 3 && unknown > 0.5 * line.length) continue;          // not Braille
        if (line.length >= 8 && unknown >= 0.25 * line.length && most >= 0.5 * line.length) continue;    // dotted line at the end of a page
        let s = "";
        line.forEach((c, i) => { if (c.spaceBefore && s) s += " "; s += chars[i]; });
        s = s.trim();
        if (!s) continue;
        line.forEach((c, i) => cells.push({ bbox: c.bbox, pattern: c.pattern, char: chars[i], line: text.length, spaceBefore: c.spaceBefore }));
        text.push(s);
    }
    return { text: text.join("\n"), cells, dots: peaks.length, pitch, image: resized, peaks };
}

// How often each letter occurs in ordinary Urdu text (percent, rounded).
const FREQ = { "ا": 13, "ی": 9.5, "ک": 7, "ر": 6.8, "ے": 6.3, "و": 6, "ن": 5, "م": 4.6, "ہ": 6.5, "س": 4, "ل": 4, "ت": 4.3, "ں": 3.4,
    "د": 3, "ب": 2.8, "ج": 1.7, "پ": 1.9, "ق": 1.2, "ئ": 1, "ع": 1.4, "گ": 1.6, "ف": 1.2, "ش": 1.3, "ح": 1.1, "ز": 1.1, "خ": 0.8,
    "ٹ": 0.7, "ص": 0.6, "چ": 0.9, "ط": 0.6, "آ": 0.6, "ض": 0.4, "غ": 0.35, "ھ": 0.6, "ء": 0.3, "ڑ": 0.35, "ث": 0.2, "ڈ": 0.3, "ظ": 0.25, "ذ": 0.25, "ژ": 0.03 };

/** How much a result looks like real Urdu Braille (about 0 = junk, 1 = text). */
export function plausibility(r) {
    if (r.cells.length < 1) return -1;
    let p = 0, dots = 0;
    for (const c of r.cells) {
        dots += c.pattern.length;
        if (c.char === UNKNOWN) { p -= 3.5; continue; }
        if (!c.char) continue;
        const f = c.char.length === 1 ? FREQ[c.char] || 0.6 : 2;
        p += Math.log(f / 2.5) / 3;
    }
    const n = r.cells.length;
    const kept = Math.min(1, r.cells.reduce((s, c) => s + c.pattern.length, 0) / Math.max(1, r.dots));
    return p / n + Math.min(1, dots / n / 2.4) + 0.5 * kept - 0.5;
}

/** Angle (degrees, -45..45) by which the rows of dots are turned. */
export function rowAngle(peaks, pitch) {
    const bin = Math.max(2, pitch / 4), n = peaks.length;
    let best = -1, at = 0;
    const score = (deg) => {
        const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), rows = new Map(), cols = new Map();
        for (const p of peaks) {
            const y = Math.round((p.y * c - p.x * s) / bin), x = Math.round((p.x * c + p.y * s) / bin);
            rows.set(y, (rows.get(y) || 0) + 1); cols.set(x, (cols.get(x) || 0) + 1);
        }
        let r = 0, q = 0;
        for (const v of rows.values()) r += v * v;
        for (const v of cols.values()) q += v * v;
        return Math.max(r, q) / n;
    };
    for (let deg = -45; deg < 45; deg += 0.5) { const v = score(deg); if (v > best) { best = v; at = deg; } }
    return at;
}

/** Reads the dots as if the page were turned by `deg` (no picture work, so it is quick). */
function readTurned(peaks, pitch, w, h, deg, grade) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), reach = Math.hypot(w, h);
    const pts = deg ? peaks.map((p) => ({ x: p.x * c + p.y * s + reach, y: p.y * c - p.x * s + reach, s: p.s })) : peaks;
    const cells = layout(pts, pitch, null, 0, 0, BASE_PATTERNS, KNOWN[grade])
        .flatMap((l) => { const ch = decodeLine(l, grade); return l.map((q, i) => ({ ...q, char: ch[i] })); });
    return { cells, dots: peaks.length };
}

/** How badly a reading explains the dots: dots left over, unknown signs and
 *  needless cells cost; common letters help. It grows with the amount of
 *  evidence, so a few dots can never outvote "the photo is straight". */
export function cost(r) {
    if (!r.cells.length) return Infinity;
    let used = 0, unknown = 0, common = 0;
    for (const c of r.cells) {
        used += c.pattern.length;
        if (c.char === UNKNOWN) unknown++;
        else if (c.char) common += Math.log((c.char.length === 1 ? FREQ[c.char] || 0.6 : 2) / 2.5) / 3;
    }
    return Math.max(0, r.dots - used) + 2.5 * unknown + r.cells.length - 0.5 * common;
}
// People nearly always hold the page the right way up, so turning it needs
// clear proof: a little for a tilt, a lot for sideways or upside down.
const TILT = 2, OVER = 8, SIDE = 14;

/** The turn (degrees) that makes the dots read best as Urdu; 0 when straight. */
function bestTurn(peaks, pitch, w, h, grade) {
    const angle = rowAngle(peaks, pitch), small = Math.abs(angle) <= 3.5;
    const straight = readTurned(peaks, pitch, w, h, 0, grade);
    let best = straight, turn = 0, least = cost(straight);
    const tries = small ? [[180, OVER], [90 + angle, SIDE], [angle - 90, SIDE]] : [[angle, TILT], [angle + 90, SIDE], [angle + 180, OVER], [angle - 90, SIDE]];
    for (const [t, proof] of tries) {
        const r = readTurned(peaks, pitch, w, h, t, grade), c = cost(r) + proof;
        if (c < least) { least = c; best = r; turn = t; }
    }
    return { turn, quality: plausibility(best) };
}

/** Book pages often have a frame of full cells (⠿); drop it so it is not read as ظ. */
function dropFrame(r) {
    const lines = [];
    for (const c of r.cells) (lines[c.line] ||= []).push(c);
    const full = (c) => c && c.pattern.length === 6;
    const lone = (l, first) => (first ? full(l[0]) && (l.length === 1 || l[1].spaceBefore) : full(l[l.length - 1]) && (l.length === 1 || l[l.length - 1].spaceBefore));
    const left = lines.filter((l) => lone(l, true)).length, right = lines.filter((l) => lone(l, false)).length;
    if (Math.max(left, right) < 4) return r;
    const cells = [], text = [];
    for (let l of lines) {
        if (left >= 4 && l.length && lone(l, true)) l = l.slice(1);
        if (right >= 4 && l.length && lone(l, false)) l = l.slice(0, -1);
        if (!l.length) continue;
        text.push(l.map((c, i) => (i && c.spaceBefore ? " " : "") + c.char).join("").trim());
        l.forEach((c, i) => cells.push({ ...c, line: text.length - 1, spaceBefore: i > 0 && c.spaceBefore }));
    }
    return { ...r, cells, text: text.join("\n") };
}

/** Drops what is not part of the page: pen marks read as a line of mostly
 *  unknown or repeated cells, and specks on the table beside the paper. Only when the rest
 *  of the page is long enough, and clean enough, to judge by. */
function dropStrays(r) {
    let lines = [];
    for (const c of r.cells) (lines[c.line] ||= []).push(c);
    const unknown = (l) => l.filter((c) => c.char === UNKNOWN).length, size = (ls) => ls.reduce((n, l) => n + l.length, 0);
    const left = (l) => l[0].bbox[0], right = (l) => l[l.length - 1].bbox[0] + l[l.length - 1].bbox[2];
    const enough = (rest) => size(rest) >= 12 && size(rest) >= 0.6 * r.cells.length;
    const widest = Math.max(0, ...lines.map((l) => right(l) - left(l))), wide = lines.filter((l) => right(l) - left(l) > 0.5 * widest);
    if (!wide.length) return r;
    const from = Math.min(...wide.map(left)), to = Math.max(...wide.map(right));
    const beside = lines.filter((l) => right(l) - left(l) < 0.25 * widest && (left(l) >= to || right(l) <= from));
    if (beside.length && enough(lines.filter((l) => !beside.includes(l)))) lines = lines.filter((l) => !beside.includes(l));
    const same = (l) => Math.max(...l.map((c) => l.filter((q) => q.char === c.char).length));
    const scrawl = lines.filter((l) => (l.length >= 3 && unknown(l) >= 0.4 * l.length) || (l.length >= 5 && unknown(l) && same(l) >= 0.5 * l.length)), rest = lines.filter((l) => !scrawl.includes(l));
    if (scrawl.length && enough(rest) && rest.reduce((n, l) => n + unknown(l), 0) <= 0.05 * size(rest)) lines = rest;
    if (size(lines) === r.cells.length) return r;
    return { ...r, cells: lines.flatMap((l, line) => l.map((c) => ({ ...c, line }))),
        text: lines.map((l) => l.map((c, i) => (i && c.spaceBefore ? " " : "") + c.char).join("").trim()).join("\n") };
}

const perDot = (r) => cost(r) / Math.max(1, r.dots);

function straighten(img, grade, gain, asIs) {
    const first = { ...recognizeUpright(img, grade, gain), turned: 0 };
    if (asIs || first.peaks.length < 8) return first;
    const { turn } = bestTurn(first.peaks, first.pitch, first.image.w, first.image.h, grade);
    if (!turn) return first;
    const side = Math.max(img.w, img.h), base = side > 2200 ? resizeToWidth(img, Math.round((img.w * 2200) / side)) : img;
    const r = recognizeUpright(rotate(base, turn), grade, gain);
    return perDot(r) < perDot(first) ? { ...r, turned: turn } : first;
}

/** Dots that make sense minus what does not: compares readings of one photo. */
const merit = (r) => (r.cells.length ? r.dots - 1.5 * cost(r) : -1);

/** Smooths away camera grain, which otherwise hides the dots or invents new ones. */
function clean(img) {
    const n = Math.min(10, Math.floor(grain(img) * 0.95));
    for (let i = 0; i < n; i++) img = soften(img);
    return img;
}

/** How far (pixels at the side edges) the rows of a curved page bow; 0 when flat. */
function rowBend(peaks, pitch, w) {
    const bin = Math.max(2, pitch / 3);
    const score = (k) => {
        const rows = new Map();
        for (const p of peaks) { const u = (2 * p.x) / w - 1, y = Math.round((p.y - k * u * u) / bin); rows.set(y, (rows.get(y) || 0) + 1); }
        let s = 0;
        for (const v of rows.values()) s += v * v;
        return s;
    };
    let best = score(0) * 1.15, at = 0;
    for (let k = -0.06 * w; k <= 0.06 * w; k += bin / 2) { const s = score(k); if (s > best) { best = s; at = k; } }
    return at;
}

/** Full recognition; turns the photo when it was clearly not taken straight.
 *  With `asIs` the photo is read exactly the way it is given. */
export function recognize(img, grade = 1, retry = true, asIs = false) {
    // Small photos (WhatsApp copies) get enlarged; smooth them first or their
    // compression noise is enlarged into false dots.
    if (retry) { img = clean(img); if (img.w < 900) img = soften(soften(img)); }
    let best = dropStrays(straighten(img, grade, 1, asIs));
    if (retry && unevenLight(img)) {
        const r = dropStrays(straighten(evenLight(img), grade, 1, asIs));
        // Evening out the light also brings up the table beside the page; that
        // shows as more unknown cells without much more text.
        const odd = (x) => x.cells.filter((c) => c.char === UNKNOWN).length;
        if (merit(r) > 1.1 * merit(best) + 5 && (odd(r) <= odd(best) || r.cells.length >= 1.5 * best.cells.length)) best = r;
    }
    if (best.cells.length < 3 || plausibility(best) < 0.45) {
        // Very faint dots (soft light, slight blur): look again with the bar lowered.
        const r = dropStrays(straighten(img, grade, 2.5, asIs));
        if (r.peaks.length > 1.5 * best.peaks.length && plausibility(r) > plausibility(best)) best = r;
    }
    if (retry && !asIs && best.peaks.length >= 30 && perDot(best) > 0.8) {
        // A narrow sideways photo is stretched before reading; start again from the side.
        const r = recognize(rotate(img, 90), grade, false);
        if (r.dots >= 30 && perDot(r) < 0.6 * perDot(best)) return { ...r, turned: r.turned + 90 };
    }
    const bend = best.peaks.length >= 20 ? rowBend(best.peaks, best.pitch, best.image.w) : 0;
    if (bend) {
        const r = dropStrays(recognizeUpright(unbend(best.image, bend), grade));
        if (merit(r) > 1.1 * merit(best) + 3) best = { ...r, turned: best.turned };
    }
    return { ...dropFrame(best), quality: plausibility(best) };
}

/** Quick look at a camera frame, for spoken framing help. */
export function probe(img, grade = 1) {
    const gray = toGray(img), { w, h } = img;
    let light = 0, edge = 0, n = 0;
    for (let y = 2; y < h - 2; y += 2) {
        for (let x = 2; x < w - 2; x += 2) {
            const i = y * w + x, l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
            light += gray[i]; edge += l * l; n++;
        }
    }
    const { peaks, pitch, response, resized } = detect(clean(img), 800);     // enough to aim by, and twice as fast
    const out = { light: light / n, sharp: edge / n, dots: peaks.length, cells: 0, quality: -1, pitch: pitch / resized.w, box: null, angle: 0, text: "" };
    if (peaks.length >= 3) {
        const xs = peaks.map((p) => p.x / resized.w).sort((a, b) => a - b), ys = peaks.map((p) => p.y / resized.h).sort((a, b) => a - b);
        const q = (a, f) => a[Math.min(a.length - 1, Math.max(0, rint(f * (a.length - 1))))];
        out.box = [q(xs, 0.02), q(ys, 0.02), q(xs, 0.98), q(ys, 0.98)];
    }
    if (peaks.length >= 3) {
        let r = readTurned(peaks, pitch, resized.w, resized.h, 0, grade), turn = 0;
        // Other ways up are only tried when straight does not make sense.
        if (peaks.length >= 8 && perDot(r) > 0.6) { turn = bestTurn(peaks, pitch, resized.w, resized.h, grade).turn; if (turn) r = readTurned(peaks, pitch, resized.w, resized.h, turn, grade); }
        Object.assign(out, { angle: turn, quality: plausibility(r), cells: r.cells.length, text: r.cells.map((c) => c.char).join("") });
    }
    return out;
}
