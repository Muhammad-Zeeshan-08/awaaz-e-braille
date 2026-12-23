// Dot peaks -> Braille cells. A line-by-line port of
// src/recognition/braille_detection.py; read that file for the reasoning
// behind each step. app/tests/parity.test.mjs checks both give the same cells.
import { morph, rint } from "./cv.js";

const sum = (a) => a.reduce((x, y) => x + y, 0);
const mean = (a) => sum(a) / a.length;
export function median(values) {
    const a = Float64Array.from(values).sort(), n = a.length;
    return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : NaN;
}
const mod = (a, b) => ((a % b) + b) % b;
const argmax = (a) => { let j = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[j]) j = i; return j; };
export const patternKey = (p) => p.join("-");

const MIN_STRENGTH = 4, NMS_SIZE = 7;

export function findDotPeaks(response, w, h) {
    const localMax = morph(response, w, h, NMS_SIZE, true), pts = [];
    for (let i = 0; i < response.length; i++) {
        if (response[i] > 0.5 && response[i] >= localMax[i]) pts.push({ x: i % w, y: (i / w) | 0, s: response[i] });
    }
    const cut = peakThreshold(pts.map((p) => p.s));
    return pts.filter((p) => p.s >= cut);
}

function peakThreshold(strength) {
    if (strength.length < 4) return MIN_STRENGTH;
    const logs = strength.map(Math.log);
    let lo = Infinity, hi = -Infinity;
    for (const v of logs) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (lo === hi) { lo -= 0.5; hi += 0.5; }
    const step = (hi - lo) / 64, hist = new Float64Array(64);
    for (const v of logs) hist[Math.min(63, Math.floor((v - lo) / step))]++;
    const center = (i) => lo + (i + 0.5) * step;
    const total = logs.length, totalS = sum(Array.from(hist, (c, i) => c * center(i)));
    let w0 = 0, s0 = 0, best = -1, at = 0, any = false;
    for (let i = 0; i < 63; i++) {
        w0 += hist[i]; s0 += hist[i] * center(i);
        const w1 = total - w0;
        if (!(w0 > 0 && w1 > 0)) continue;
        any = true;
        const between = w0 * w1 * (s0 / w0 - (totalS - s0) / w1) ** 2;
        if (between > best) { best = between; at = i; }
    }
    if (!any) return MIN_STRENGTH;
    return Math.max(Math.exp(lo + (at + 1) * step), MIN_STRENGTH, 4 * median(strength));
}

/** Typical distance between neighbouring dots of one cell. */
export function estimatePitch(pts, fallback = 15) {
    if (pts.length < 3) return fallback;
    // Sorted by y, so the search for the nearest dot can stop early.
    const p = [...pts].sort((a, b) => a.y - b.y), nn = [];
    for (let i = 0; i < p.length; i++) {
        let best = Infinity;
        for (const dir of [-1, 1]) {
            for (let j = i + dir; j >= 0 && j < p.length; j += dir) {
                const dy = p[j].y - p[i].y;
                if (dy * dy >= best) break;
                const d = dy * dy + (p[j].x - p[i].x) ** 2;
                if (d < best) best = d;
            }
        }
        const d = Math.sqrt(best);
        if (Number.isFinite(d) && d > 2) nn.push(d);
    }
    if (!nn.length) return fallback;
    const m = median(nn), core = nn.filter((v) => v > 0.6 * m && v < 1.4 * m);
    return core.length ? median(core) : m;
}

/** One dot can give two peaks (shadow and highlight); keep the stronger. */
export function mergeClosePeaks(pts, radius) {
    if (pts.length < 2) return pts;
    const order = pts.map((_, i) => i).sort((a, b) => pts[b].s - pts[a].s || a - b);
    const grid = new Map(), r2 = radius * radius, kept = [];
    const cell = (p) => [Math.floor(p.x / radius), Math.floor(p.y / radius)];
    for (const i of order) {
        const p = pts[i], [cx, cy] = cell(p);
        let clash = false;
        for (let gx = cx - 1; gx <= cx + 1 && !clash; gx++) {
            for (let gy = cy - 1; gy <= cy + 1 && !clash; gy++) {
                clash = (grid.get(gx * 100003 + gy) || []).some((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= r2);
            }
        }
        if (clash) continue;
        kept.push(i);
        const k = cx * 100003 + cy;
        if (grid.has(k)) grid.get(k).push(p); else grid.set(k, [p]);
    }
    return kept.sort((a, b) => a - b).map((i) => pts[i]);
}

/** A dot that tore the paper leaves a dark mark and a faint one beside it,
 *  nearer than two dots can ever be. The faint one is not a dot. */
export function dropTornEdges(pts, pitch) {
    const reach = 0.72 * pitch, r2 = reach * reach, rows = [...pts].sort((a, b) => a.y - b.y), torn = new Set();
    for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length && rows[j].y - rows[i].y <= reach; j++) {
            const a = rows[i], b = rows[j];
            if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 > r2) continue;
            if (a.s < 0.4 * b.s) torn.add(a); else if (b.s < 0.4 * a.s) torn.add(b);
        }
    }
    return torn.size ? pts.filter((p) => !torn.has(p)) : pts;
}

/** Slope (y per x) that best lines the dots up in rows. */
export function bestSkewSlope(pts, binSize, lo = -0.08, hi = 0.08, steps = 321) {
    if (!pts.length) return 0;
    let best = -1, slope = 0;
    const counts = new Map();
    for (let i = 0; i < steps; i++) {
        const s = lo + ((hi - lo) * i) / (steps - 1);
        counts.clear();
        for (const p of pts) {
            const b = rint((p.y - s * p.x) / binSize);
            counts.set(b, (counts.get(b) || 0) + 1);
        }
        let score = 0;
        for (const c of counts.values()) score += c * c;
        if (score > best) { best = score; slope = s; }
    }
    return slope;
}

function cluster1d(values, gap) {
    const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b] || a - b), groups = [];
    order.forEach((i, k) => {
        if (k && values[i] - values[order[k - 1]] <= gap) groups[groups.length - 1].push(i);
        else groups.push([i]);
    });
    return groups;
}

function fitRowLattice(bands, d) {
    const tol = 0.3 * d;
    let best = -1, bestDy = d, bestOff = bands.map(() => 0);
    for (let i = 0; i < 37; i++) {
        const dy = 0.8 * d + (0.45 * d * i) / 36, offs = [];
        let total = 0;
        for (const py of bands) {
            let top = -1, at = 0;
            for (let off = 0; off < dy; off += 0.5) {
                let score = 0;
                for (const y of py) {
                    let r = mod(y - off, dy);
                    r = Math.min(r, dy - r) / tol;
                    if (r < 1) score += 1 - r * r;
                }
                if (score > top) { top = score; at = off; }
            }
            total += top; offs.push(at);
        }
        if (total > best) { best = total; bestDy = dy; bestOff = offs; }
    }
    return [bestDy, bestOff];
}

function dropRuledRuns(pts, members, d, run = 5) {
    if (members.length < run) return members;
    const order = [...members].sort((a, b) => pts[a].x - pts[b].x || a - b), keep = order.map(() => true);
    let start = 0;
    for (let i = 0; i < order.length; i++) {
        const close = i < order.length - 1 && pts[order[i + 1]].x - pts[order[i]].x <= 1.25 * d;
        if (close) continue;
        if (i - start + 1 >= run) keep.fill(false, start, i + 1);
        start = i + 1;
    }
    return order.filter((_, i) => keep[i]);
}

function denseBands(py, d) {
    let lo = Infinity, hi = -Infinity;
    for (const y of py) { if (y < lo) lo = y; if (y > hi) hi = y; }
    lo -= 2 * d;
    const size = Math.ceil(hi - lo + 2 * d) + 1, hist = new Float64Array(size);
    for (const y of py) hist[Math.min(size - 1, Math.max(0, Math.trunc(y - lo)))]++;
    const sigma = 0.35 * d, radius = Math.max(1, Math.trunc(3 * sigma));
    let kernel = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-0.5 * ((i - radius) / sigma) ** 2));
    const ks = sum(kernel); kernel = kernel.map((v) => v / ks);
    const density = new Float64Array(size), bar = 2.5 * kernel[radius];
    for (let i = 0; i < size; i++) {
        if (!hist[i]) continue;
        for (let k = -radius; k <= radius; k++) if (i + k >= 0 && i + k < size) density[i + k] += hist[i] * kernel[k + radius];
    }
    const rows = [];
    for (let i = 0; i < size; i++) {
        if (density[i] < bar) continue;
        const s0 = i;
        let w = 0, wx = 0;
        for (; i < size && density[i] >= bar; i++) { w += density[i]; wx += density[i] * (i - s0); }
        rows.push([s0, i - 1, s0 + wx / Math.max(w, 1e-9)]);
    }
    const groups = [];
    for (const row of rows) {
        const g = groups[groups.length - 1];
        if (g && row[2] - g[g.length - 1][2] <= 1.6 * d && row[2] - g[0][2] <= 2.6 * d) g.push(row);
        else groups.push([row]);
    }
    if (!groups.length) return [];
    const ranges = groups.map((g) => [g[0][0] - 0.5 * d + lo, g[g.length - 1][1] + 0.5 * d + lo]);
    const members = groups.map(() => []);
    py.forEach((y, i) => {
        let bj = 0, bd = Infinity;
        ranges.forEach(([a, b], j) => { const v = Math.max(a - y, 0) + Math.max(y - b, 0); if (v < bd) { bd = v; bj = j; } });
        if (bd <= 1.6 * d) members[bj].push(i);
    });
    return members.filter((m) => m.length);
}

function buildLines(pts, d) {
    const binSize = Math.max(2, d / 4), globalSlope = bestSkewSlope(pts, binSize), xMid = median(pts.map((p) => p.x));
    const bands = [];
    for (const idx of denseBands(pts.map((p) => p.y - globalSlope * p.x), d)) {
        if (idx.length < 2) continue;
        const slope = idx.length >= 6 ? bestSkewSlope(idx.map((i) => pts[i]), binSize) : globalSlope;
        bands.push({ idx, slope, py: idx.map((i) => pts[i].y - slope * pts[i].x) });
    }
    if (!bands.length) return [];
    const [dy, offsets] = fitRowLattice(bands.map((b) => b.py), d);

    const candidates = [];
    bands.forEach(({ idx, slope, py }, b) => {
        const off = offsets[b], rowsOf = new Map();
        idx.forEach((i, j) => {
            const k = rint((py[j] - off) / dy);
            if (Math.abs(py[j] - (off + k * dy)) > 0.38 * dy) return;
            if (rowsOf.has(k)) rowsOf.get(k).push(i); else rowsOf.set(k, [i]);
        });
        let ids = [...rowsOf.keys()].sort((x, y) => x - y);
        if (!ids.length) return;
        const count = (k) => (rowsOf.has(k) ? rowsOf.get(k).length : 0);
        let floor = 1;
        if (ids[ids.length - 1] - ids[0] <= 4) {
            let best = ids[0], bestN = -1;
            for (let s = ids[0]; s <= Math.max(ids[0], ids[ids.length - 1] - 2); s++) {
                const n = count(s) + count(s + 1) + count(s + 2);
                if (n > bestN) { bestN = n; best = s; }
            }
            ids = ids.filter((k) => k >= best && k <= best + 2);
        } else {
            const biggest = ids.map(count).sort((x, y) => y - x).slice(0, 3);
            floor = biggest[0] >= 6 ? Math.max(2, Math.trunc(0.2 * median(biggest))) : 1;
        }
        const chains = [];
        for (const k of ids) {
            if (count(k) < floor) continue;
            const members = dropRuledRuns(pts, rowsOf.get(k), d);
            if (!members.length) continue;
            const chain = chains[chains.length - 1];
            if (chain && k - chain[0].k <= 2) chain.push({ k, idx: members });
            else chains.push([{ k, idx: members }]);
        }
        for (const rows of chains) candidates.push({ rows, slope, off });
    });
    if (!candidates.length) return [];

    const topAtMid = (c, k) => c.off + k * dy + c.slope * xMid;
    const last = (a) => a[a.length - 1];
    const fullTops = candidates.filter((c) => last(c.rows).k - c.rows[0].k === 2).map((c) => topAtMid(c, c.rows[0].k)).sort((a, b) => a - b);
    const linePitch = fullTops.length > 1 ? median(fullTops.slice(1).map((v, i) => v - fullTops[i])) : null;
    const biggestLine = Math.max(...candidates.map((c) => sum(c.rows.map((r) => r.idx.length))));

    const result = [];
    candidates.sort((a, b) => topAtMid(a, a.rows[0].k) - topAtMid(b, b.rows[0].k));
    for (const cand of candidates) {
        const n = sum(cand.rows.map((r) => r.idx.length));
        if (cand.rows.length === 1 && n >= 8) continue;
        if (n < 3 && biggestLine >= 10) continue;
        let firstK = cand.rows[0].k;
        const span = last(cand.rows).k - firstK;
        if (span < 2 && fullTops.length && linePitch) {
            const mid = topAtMid(cand, firstK);
            const nearest = fullTops.reduce((a, t) => (Math.abs(t - mid) < Math.abs(a - mid) ? t : a));
            const predicted = nearest + rint((mid - nearest) / linePitch) * linePitch;
            let best = firstK;
            for (let j = 1; j < 3 - span; j++) {
                if (Math.abs(topAtMid(cand, firstK - j) - predicted) < Math.abs(topAtMid(cand, best) - predicted)) best = firstK - j;
            }
            firstK = best;
        }
        const idx = [], row = [];
        for (const r of cand.rows) for (const i of r.idx) { idx.push(i); row.push(Math.min(2, Math.max(0, r.k - firstK))); }
        result.push({ idx, row, top: cand.off + firstK * dy, dy, slope: cand.slope });
    }
    return result;
}

function preferRight(asLeft, asRight, base, known) {
    for (const group of [base, known]) {
        const l = group.has(patternKey(asLeft)), r = group.has(patternKey(asRight));
        if (l !== r) return r;
    }
    return false;
}

function lineCells(pts, line, d, dx, base, known) {
    const xs = line.idx.map((i) => pts[i].x);
    const columns = cluster1d(xs, 0.45 * d).map((g) => ({
        x: mean(g.map((i) => xs[i])),
        rows: [...new Set(g.map((i) => line.row[i]))].sort((a, b) => a - b),
    }));
    const cells = [];
    for (let i = 0; i < columns.length; i++) {
        const left = columns[i], right = columns[i + 1];
        const gap = right ? right.x - left.x : 0;
        if (right && gap >= 0.55 * dx && gap <= 1.25 * dx) {
            cells.push({ leftX: left.x, rightX: right.x, pattern: [...left.rows.map((r) => r + 1), ...right.rows.map((r) => r + 4)] });
            i++;
            continue;
        }
        const asLeft = left.rows.map((r) => r + 1), asRight = left.rows.map((r) => r + 4);
        const isRight = preferRight(asLeft, asRight, base, known);
        cells.push({ singleX: left.x, asLeft, asRight, sideRight: isRight, leftX: isRight ? left.x - dx : left.x, pattern: isRight ? asRight : asLeft });
    }
    return cells;
}

/** Least squares for up to three unknowns (normal equations). */
function solve(rows, y) {
    const n = rows[0].length, m = Array.from({ length: n }, (_, i) => [
        ...Array.from({ length: n }, (_, j) => sum(rows.map((r) => r[i] * r[j]))), sum(rows.map((r, k) => r[i] * y[k]))]);
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
        if (Math.abs(m[p][c]) < 1e-9) return null;
        [m[c], m[p]] = [m[p], m[c]];
        for (let r = 0; r < n; r++) {
            if (r === c) continue;
            const f = m[r][c] / m[c][c];
            for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
        }
    }
    return m.map((r, i) => r[n] / r[i]);
}

function regridLine(cells, dx, cellPitch) {
    const cols = [];
    for (const c of cells) {
        if ("singleX" in c) { cols.push({ x: c.singleX, rows: c.asLeft, side: c.sideRight ? 1 : 0 }); continue; }
        cols.push({ x: c.leftX, rows: c.pattern.filter((p) => p <= 3), side: 0 });
        cols.push({ x: c.rightX, rows: c.pattern.filter((p) => p >= 4).map((p) => p - 3), side: 1 });
    }
    const paired = cells.filter((c) => !("singleX" in c));
    if (paired.length < 2 || cols.length < 4) return null;
    let pitch = cellPitch, gap = dx, re = 0, im = 0;
    for (const c of paired) { const a = (2 * Math.PI * c.leftX) / pitch; re += Math.cos(a); im += Math.sin(a); }
    let phase = (Math.atan2(im, re) * pitch) / (2 * Math.PI), k, side;
    for (let it = 0; it < 4; it++) {
        k = []; side = [];
        for (const c of cols) {
            const kl = rint((c.x - phase) / pitch), kr = rint((c.x - phase - gap) / pitch);
            const rl = Math.abs(c.x - (phase + kl * pitch)), rr = Math.abs(c.x - (phase + kr * pitch + gap));
            const s = Math.abs(rl - rr) < 0.4 * gap ? c.side : rr < rl ? 1 : 0;
            side.push(s); k.push(s ? kr : kl);
        }
        const both = side.includes(0) && side.includes(1);
        const sol = solve(k.map((v, i) => (both ? [1, v, side[i]] : [1, v])), cols.map((c, i) => c.x - (both ? 0 : side[i] * gap)));
        if (!sol) return null;
        [phase, pitch] = sol;
        if (both) gap = sol[2];
        if (!(pitch >= 0.6 * cellPitch && pitch <= 1.4 * cellPitch && gap >= 0.6 * dx && gap <= 1.4 * dx)) return null;
    }
    const slots = new Map();
    for (let i = 0; i < cols.length; i++) {
        if (Math.abs(cols[i].x - (phase + k[i] * pitch + side[i] * gap)) > 0.45 * dx) return null;
        if (!slots.has(k[i])) slots.set(k[i], [null, null]);
        const slot = slots.get(k[i]);
        if (slot[side[i]]) return null;
        slot[side[i]] = cols[i].rows;
    }
    return [...slots.entries()].sort((a, b) => a[0] - b[0]).map(([kk, [l, r]]) => ({
        leftX: phase + kk * pitch, pattern: [...(l || []), ...(r || []).map((v) => v + 3)],
    }));
}

function resolveSingleColumns(cells, dx, cellPitch, known) {
    cells.forEach((cell, j) => {
        if (!("singleX" in cell)) return;
        const options = [cell.singleX, cell.singleX - dx];
        let best = null;
        for (const [k, dir] of [[j - 1, 1], [j + 1, -1]]) {
            const other = cells[k];
            if (!other || "singleX" in other) continue;
            const expected = other.leftX + dir * cellPitch, res = options.map((x) => Math.abs(x - expected));
            const side = res[1] < res[0] ? 1 : 0, margin = Math.abs(res[0] - res[1]);
            if (res[side] <= 0.4 * dx && margin >= 0.3 * dx && (!best || margin > best[1])) best = [side, margin];
        }
        if (!best) return;
        const pattern = best[0] ? cell.asRight : cell.asLeft;
        if (known.has(patternKey(pattern))) { cell.pattern = pattern; cell.leftX = options[best[0]]; }
    });
}

function typicalCellPitch(perLine, dx) {
    const adv = [];
    for (const cells of perLine) for (let i = 1; i < cells.length; i++) adv.push(cells[i].leftX - cells[i - 1].leftX);
    const typical = adv.filter((a) => a >= 1.8 * dx && a <= 3.2 * dx);
    return typical.length ? median(typical) : 2.45 * dx;
}

function columnPitch(pts, lines, d) {
    const gaps = [];
    for (const line of lines) {
        const xs = line.idx.map((i) => pts[i].x);
        const c = cluster1d(xs, 0.45 * d).map((g) => mean(g.map((i) => xs[i]))).sort((a, b) => a - b);
        for (let i = 1; i < c.length; i++) gaps.push(c[i] - c[i - 1]);
    }
    const core = gaps.filter((g) => g >= 0.6 * d && g <= 1.35 * d);
    return core.length ? median(core) : d;
}

function recoverFaintDots(cells, line, resp, w, h, d, dx, minStrength) {
    const r = Math.max(1, rint(0.25 * d));
    for (const cell of cells) {
        const pattern = new Set(cell.pattern);
        if (!cell.pattern.some((p) => p <= 3) || !cell.pattern.some((p) => p >= 4)) continue;
        for (let col = 0; col < 2; col++) {
            const x = cell.leftX + col * dx;
            for (let row = 0; row < 3; row++) {
                const dot = row + 1 + 3 * col;
                if (pattern.has(dot)) continue;
                const xi = rint(x), yi = rint(line.top + row * line.dy + line.slope * x);
                if (!(xi >= r && xi < w - r && yi >= r && yi < h - r)) continue;
                let peak = 0;
                for (let y = yi - r; y <= yi + r; y++) for (let q = xi - r; q <= xi + r; q++) peak = Math.max(peak, resp[y * w + q]);
                if (peak >= minStrength) pattern.add(dot);
            }
        }
        cell.pattern = [...pattern].sort((a, b) => a - b);
    }
}

/** Dot peaks -> lines of cells {bbox, pattern, spaceBefore}, left to right. */
export function layout(pts, d, resp, w, h, base, known, faintRatio = 0.3) {
    if (!pts.length) return [];
    const lines = buildLines(pts, d), dx = columnPitch(pts, lines, d);
    let perLine = lines.map((l) => lineCells(pts, l, d, dx, base, known));
    let pitch = typicalCellPitch(perLine, dx);
    perLine = perLine.map((cells) => regridLine(cells, dx, pitch) || cells);
    if (resp && pts.length >= 10) {
        const min = faintRatio * median(pts.map((p) => p.s));
        perLine.forEach((cells, i) => recoverFaintDots(cells, lines[i], resp, w, h, d, dx, min));
    }
    pitch = typicalCellPitch(perLine, dx);
    for (const cells of perLine) resolveSingleColumns(cells, dx, pitch, known);
    return perLine.map((cells, i) => {
        const line = lines[i];
        return cells.map((c, j) => ({
            bbox: [rint(c.leftX - 0.6 * d), rint(line.top + line.slope * c.leftX - 0.6 * d), rint(dx + 1.2 * d), rint(2 * line.dy + 1.2 * d)],
            pattern: c.pattern,
            spaceBefore: j > 0 && c.leftX - cells[j - 1].leftX > 1.5 * pitch,
        }));
    });
}
