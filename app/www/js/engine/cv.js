// The few image operations the Braille detector needs, written to match
// OpenCV's results (same kernels, borders and rounding) so the JavaScript
// engine reads a photo the same way the Python reference in /src does.

const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** round half to even, like numpy / Python */
export function rint(v) {
    const f = Math.floor(v), d = v - f;
    if (d < 0.5) return f;
    if (d > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
}

/** RGBA (canvas ImageData) -> packed RGB image {w, h, data}. */
export function fromRGBA(rgba, w, h) {
    const out = new Uint8Array(w * h * 3);
    for (let i = 0, j = 0; j < out.length; i += 4, j += 3) {
        out[j] = rgba[i]; out[j + 1] = rgba[i + 1]; out[j + 2] = rgba[i + 2];
    }
    return { w, h, data: out };
}

function areaTable(src, dst, scale) {
    // OpenCV INTER_AREA: every destination pixel averages the source span it covers.
    const start = new Int32Array(dst + 1), idx = [], wt = [];
    for (let d = 0; d < dst; d++) {
        start[d] = idx.length;
        const a = d * scale, b = Math.min(a + scale, src);
        const cell = Math.min(scale, src - a);
        let s1 = Math.ceil(a), s2 = Math.floor(b);
        s2 = Math.min(s2, src - 1); s1 = Math.min(s1, s2);
        if (s1 - a > 1e-3) { idx.push(s1 - 1); wt.push((s1 - a) / cell); }
        for (let s = s1; s < s2; s++) { idx.push(s); wt.push(1 / cell); }
        if (b - s2 > 1e-3) { idx.push(s2); wt.push(Math.min(Math.min(b - s2, 1), cell) / cell); }
    }
    start[dst] = idx.length;
    return { start, idx: Int32Array.from(idx), wt: Float32Array.from(wt) };
}

function cubicTable(src, dst, scale) {
    const A = -0.75, start = new Int32Array(dst + 1);
    const idx = new Int32Array(dst * 4), wt = new Float32Array(dst * 4);
    for (let d = 0; d < dst; d++) {
        start[d] = d * 4;
        const f = (d + 0.5) * scale - 0.5, s = Math.floor(f), x = f - s;
        const c = [
            ((A * (x + 1) - 5 * A) * (x + 1) + 8 * A) * (x + 1) - 4 * A,
            ((A + 2) * x - (A + 3)) * x * x + 1,
            ((A + 2) * (1 - x) - (A + 3)) * (1 - x) * (1 - x) + 1, 0];
        c[3] = 1 - c[0] - c[1] - c[2];
        for (let k = 0; k < 4; k++) {
            idx[d * 4 + k] = Math.min(src - 1, Math.max(0, s - 1 + k));
            wt[d * 4 + k] = c[k];
        }
    }
    start[dst] = dst * 4;
    return { start, idx, wt };
}

function separableResize(img, dw, dh, tx, ty) {
    const { w, h, data } = img, n = 3;
    const mid = new Float32Array(dw * h * n);
    for (let y = 0; y < h; y++) {
        const so = y * w * n, dof = y * dw * n;
        for (let x = 0; x < dw; x++) {
            let r = 0, g = 0, b = 0;
            for (let k = tx.start[x]; k < tx.start[x + 1]; k++) {
                const s = so + tx.idx[k] * n, q = tx.wt[k];
                r += data[s] * q; g += data[s + 1] * q; b += data[s + 2] * q;
            }
            const d = dof + x * n;
            mid[d] = r; mid[d + 1] = g; mid[d + 2] = b;
        }
    }
    const out = new Uint8Array(dw * dh * n), row = new Float32Array(dw * n);
    for (let y = 0; y < dh; y++) {
        row.fill(0);
        for (let k = ty.start[y]; k < ty.start[y + 1]; k++) {
            const s = ty.idx[k] * dw * n, q = ty.wt[k];
            for (let i = 0; i < row.length; i++) row[i] += mid[s + i] * q;
        }
        const d = y * dw * n;
        for (let i = 0; i < row.length; i++) out[d + i] = clampByte(rint(row[i]));
    }
    return { w: dw, h: dh, data: out };
}

export function resizeArea(img, dw, dh, sx = img.w / dw, sy = img.h / dh) {
    return separableResize(img, dw, dh, areaTable(img.w, dw, sx), areaTable(img.h, dh, sy));
}

export function resizeCubic(img, dw, dh) {
    return separableResize(img, dw, dh, cubicTable(img.w, dw, img.w / dw), cubicTable(img.h, dh, img.h / dh));
}

/** Fixed width, height follows; area averaging down, cubic up. */
export function resizeToWidth(img, width) {
    const height = Math.max(1, rint((width * img.h) / img.w));
    if (width === img.w && height === img.h) return img;
    return width < img.w ? resizeArea(img, width, height) : resizeCubic(img, width, height);
}

export function toGray(img) {
    const { data } = img, out = new Uint8Array(img.w * img.h);
    for (let i = 0, j = 0; i < out.length; i++, j += 3) {
        out[i] = (data[j] * 4899 + data[j + 1] * 9617 + data[j + 2] * 1868 + 8192) >> 14;
    }
    return out;
}

/** Half widths of the rows of an elliptical structuring element (cv2.MORPH_ELLIPSE). */
export function ellipseRows(size) {
    const r = size >> 1, rows = [];
    for (let i = 0; i < size; i++) {
        const dy = i - r;
        rows.push(r ? rint(r * Math.sqrt((r * r - dy * dy) / (r * r))) : 0);
    }
    return rows;
}

// One loop, always on the same kind of array: that is what keeps it fast.
function widest(src, w, h, size) {
    const rows = ellipseRows(size), r = size >> 1, last = Math.max(...rows), out = new Float32Array(w * h).fill(-Infinity);
    let run = src, next = new Float32Array(w * h);        // running max over [x-k, x+k]
    for (let k = 0; k <= last; k++) {
        if (k) {
            // [x-k, x+k] is the wider of the two ranges one step shorter, moved by one.
            for (let y = 0; y < h; y++) {
                const o = y * w, e = o + w - 1;
                let a = run[o], b = a;
                for (let i = o; i < e; i++) {
                    const c = run[i + 1], m = a > b ? a : b;
                    next[i] = c > m ? c : m;
                    a = b; b = c;
                }
                next[e] = a > b ? a : b;
            }
            const free = run === src ? new Float32Array(w * h) : run;
            run = next; next = free;
        }
        for (let i = 0; i < size; i++) {
            if (rows[i] !== k) continue;
            const dy = i - r, from = Math.max(0, -dy) * w, to = Math.min(h, h - dy) * w, d = dy * w;
            for (let o = from; o < to; o++) { const v = run[o + d], q = out[o]; out[o] = v > q ? v : q; }
        }
    }
    return out;
}
/** Grey dilation (max) or erosion (min) with an ellipse; outside pixels are ignored. */
export function morph(src, w, h, size, isMax) {
    const f = new Float32Array(src);
    if (!isMax) for (let i = 0; i < f.length; i++) f[i] = -f[i];
    const out = widest(f, w, h, size);
    if (!isMax) for (let i = 0; i < out.length; i++) out[i] = -out[i];
    return src instanceof Float32Array ? out : new Uint8Array(out);
}

function reflect(i, n) {
    if (n === 1) return 0;
    while (i < 0 || i >= n) i = i < 0 ? -i : 2 * n - 2 - i;
    return i;
}

/** Separable blur with a symmetric kernel, reflect-101 border. */
export function blur(src, w, h, kernel) {
    const r = kernel.length >> 1;
    const mid = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
        const o = y * w;
        for (let x = 0; x < w; x++) {
            let s = src[o + x] * kernel[r];
            if (x >= r && x < w - r) for (let k = 1; k <= r; k++) s += (src[o + x - k] + src[o + x + k]) * kernel[r + k];
            else for (let k = 1; k <= r; k++) s += (src[o + reflect(x - k, w)] + src[o + reflect(x + k, w)]) * kernel[r + k];
            mid[o + x] = s;
        }
    }
    for (let y = 0; y < h; y++) {
        const o = y * w;
        for (let x = 0; x < w; x++) out[o + x] = mid[o + x] * kernel[r];
        for (let k = 1; k <= r; k++) {
            const a = reflect(y - k, h) * w, b = reflect(y + k, h) * w, q = kernel[r + k];
            for (let x = 0; x < w; x++) out[o + x] += (mid[a + x] + mid[b + x]) * q;
        }
    }
    return out;
}

export function gaussianKernel(sigma) {
    const size = rint(sigma * 8 + 1) | 1, r = size >> 1;
    const k = Array.from({ length: size }, (_, i) => Math.exp(-0.5 * ((i - r) / sigma) ** 2));
    const sum = k.reduce((a, b) => a + b, 0);
    return Float32Array.from(k, (v) => v / sum);
}

/** numpy.percentile (linear) of byte data. */
function percentile(bytes, p) {
    const hist = new Uint32Array(256);
    for (const v of bytes) hist[v]++;
    const at = (rank) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c > rank) return v; } return 255; };
    const pos = (p / 100) * (bytes.length - 1), lo = Math.floor(pos);
    return at(lo) + (at(Math.min(lo + 1, bytes.length - 1)) - at(lo)) * (pos - lo);
}

const K5 = Float32Array.from([1, 4, 6, 4, 1], (v) => v / 16);

/** morph(mask, w, h, size, false) for a 0/255 mask, many times faster: looks up
 *  how far the nearest empty pixel of each row is. */
function shrink(mask, w, h, size) {
    const near = new Uint8Array(w * h), rows = ellipseRows(size), r = size >> 1, out = new Uint8Array(mask);
    for (let y = 0; y < h; y++) {
        const o = y * w;
        let d = 255;
        for (let i = o; i < o + w; i++) { d = mask[i] ? (d < 255 ? d + 1 : 255) : 0; near[i] = d; }
        d = 255;
        for (let i = o + w - 1; i >= o; i--) { d = mask[i] ? (d < 255 ? d + 1 : 255) : 0; if (d < near[i]) near[i] = d; }
    }
    for (let i = 0; i < size; i++) {
        const dy = i - r, reach = rows[i], d = dy * w, to = Math.min(h, h - dy) * w;
        for (let o = Math.max(0, -dy) * w; o < to; o++) if (near[o + d] <= reach) out[o] = 0;
    }
    return out;
}

/** 1 where the Braille paper is; null when the whole picture counts as paper. */
export function paperMask(img, margin = 12) {
    const { w, h } = img;
    if (w < 32 || h < 32) return null;
    const scale = 256 / Math.max(w, h);
    const sw = Math.max(1, rint(w * scale)), sh = Math.max(1, rint(h * scale));
    const small = scale < 1 ? resizeArea(img, sw, sh, 1 / scale, 1 / scale) : resizeCubic(img, sw, sh);
    const n = sw * sh, val = new Uint8Array(n), sat = new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 3) {
        const r = small.data[j], g = small.data[j + 1], b = small.data[j + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        val[i] = mx; sat[i] = mx ? rint((255 * (mx - mn)) / mx) : 0;
    }
    const V = Uint8Array.from(blur(val, sw, sh, K5), (v) => Math.floor(v + 0.5));
    const S = Uint8Array.from(blur(sat, sw, sh, K5), (v) => Math.floor(v + 0.5));
    const vMin = 0.72 * percentile(V, 90), sMax = Math.max(35, percentile(S, 50) + 20);

    // Largest 4-connected bright, unsaturated region.
    const label = new Int32Array(n), stack = new Int32Array(n);
    let best = 0, bestArea = 0, next = 0;
    for (let s = 0; s < n; s++) {
        if (label[s] || V[s] < vMin || S[s] > sMax) continue;
        next++;
        let top = 0, area = 0;
        stack[top++] = s; label[s] = next;
        const visit = (q) => { if (!label[q] && V[q] >= vMin && S[q] <= sMax) { label[q] = next; stack[top++] = q; } };
        while (top) {
            const p = stack[--top], x = p % sw;
            area++;
            if (x > 0) visit(p - 1);
            if (x < sw - 1) visit(p + 1);
            if (p >= sw) visit(p - sw);
            if (p < n - sw) visit(p + sw);
        }
        if (area > bestArea) { bestArea = area; best = next; }
    }
    if (!best || bestArea < 0.15 * n || bestArea > 0.97 * n) return null;
    let m = Uint8Array.from(label, (v) => (v === best ? 255 : 0));
    m = morph(morph(m, sw, sh, 5, true), sw, sh, 5, false);
    let full = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
        const sy = Math.min(sh - 1, Math.floor((y * sh) / h)) * sw;
        for (let x = 0; x < w; x++) full[y * w + x] = m[sy + Math.min(sw - 1, Math.floor((x * sw) / w))];
    }
    if (margin > 0) full = shrink(full, w, h, 2 * margin + 1);
    return full;
}

const G16 = gaussianKernel(1.6);

/** Black-hat + half top-hat at dot size, smoothed: embossed dots become peaks. */
export function dotResponse(gray, w, h, size = 9) {
    const closed = morph(morph(gray, w, h, size, true), w, h, size, false);
    const opened = morph(morph(gray, w, h, size, false), w, h, size, true);
    const mix = new Float32Array(w * h);
    for (let i = 0; i < mix.length; i++) mix[i] = closed[i] - gray[i] + 0.5 * (gray[i] - opened[i]);
    return blur(mix, w, h, G16);
}

/** Rotates the picture by `deg` (counter-clockwise on screen); the canvas grows to fit. */
export function rotate(img, deg) {
    const { w, h, data } = img, a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const W = Math.round(Math.abs(w * c) + Math.abs(h * s)), H = Math.round(Math.abs(w * s) + Math.abs(h * c));
    const out = new Uint8Array(W * H * 3);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const u = x - W / 2 + 0.5, v = y - H / 2 + 0.5;
            const fx = u * c - v * s + w / 2 - 0.5, fy = u * s + v * c + h / 2 - 0.5;
            const x0 = Math.floor(fx + 1e-6), y0 = Math.floor(fy + 1e-6);
            if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) continue;
            const ax = Math.max(0, fx - x0), ay = Math.max(0, fy - y0);
            const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), d = (y * W + x) * 3;
            const p = (y0 * w + x0) * 3, q = (y0 * w + x1) * 3, r = (y1 * w + x0) * 3, t = (y1 * w + x1) * 3;
            for (let k = 0; k < 3; k++) {
                const top = data[p + k] * (1 - ax) + data[q + k] * ax, bot = data[r + k] * (1 - ax) + data[t + k] * ax;
                out[d + k] = top * (1 - ay) + bot * ay + 0.5;
            }
        }
    }
    return { w: W, h: H, data: out };
}

/** Light 2x2 average. */
export function soften(img) {
    const { w, h, data } = img, out = new Uint8Array(data), row = w * 3;
    for (let y = 0; y < h - 1; y++) {
        for (let i = y * row; i < (y + 1) * row - 3; i++) out[i] = (data[i] + data[i + 3] + data[i + row] + data[i + row + 3] + 2) >> 2;
    }
    return { w, h, data: out };
}

/** Camera grain in grey levels: fine speckle, ignoring dots, edges and shading. */
export function grain(img) {
    const { w, h } = img, d = img.data, hist = new Uint32Array(4096);
    let n = 0;
    const g = (i) => d[i * 3 + 1];
    for (let y = 1; y < h - 1; y += 3) {
        for (let x = 1 + (y % 2); x < w - 1; x += 3) {
            const i = y * w + x;
            const v = 4 * g(i) - 2 * (g(i - 1) + g(i + 1) + g(i - w) + g(i + w)) + g(i - w - 1) + g(i - w + 1) + g(i + w - 1) + g(i + w + 1);
            hist[Math.abs(v)]++; n++;
        }
    }
    let c = 0, m = 0;
    while (m < 4095 && (c += hist[m]) < n / 2) m++;
    return m / 0.6745 / 6;
}

/** Local brightness of the picture on a coarse grid, as {gw, gh, data}. */
function lightMap(img, cell) {
    const { w, h, data } = img, gw = Math.max(2, Math.ceil(w / cell)), gh = Math.max(2, Math.ceil(h / cell));
    let m = new Float32Array(gw * gh); const n = new Float32Array(gw * gh);
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const k = ((y * gh / h) | 0) * gw + ((x * gw / w) | 0); m[k] += data[(y * w + x) * 3 + 1]; n[k]++; }
    m = m.map((v, i) => v / Math.max(1, n[i]));
    return { gw, gh, data: blur(m, gw, gh, K5) };
}
/** True when part of the picture is much darker than the rest (shadow or desk). */
export function unevenLight(img) {
    const s = lightMap(img, Math.max(img.w, img.h) / 24).data.sort();
    return s[(s.length * 0.12) | 0] < 0.75 * s[(s.length * 0.9) | 0];
}
/** Takes out slow changes of brightness, such as a shadow over half the page. */
export function evenLight(img) {
    const { w, h, data } = img, m = lightMap(img, Math.max(img.w, img.h) / 24), out = new Uint8Array(data.length);
    for (let y = 0; y < h; y++) {
        const fy = Math.min(m.gh - 1.001, Math.max(0, ((y + 0.5) * m.gh) / h - 0.5)), y0 = fy | 0, ay = fy - y0;
        for (let x = 0; x < w; x++) {
            const fx = Math.min(m.gw - 1.001, Math.max(0, ((x + 0.5) * m.gw) / w - 0.5)), x0 = fx | 0, ax = fx - x0, k = y0 * m.gw + x0;
            const l = (m.data[k] * (1 - ax) + m.data[k + 1] * ax) * (1 - ay) + (m.data[k + m.gw] * (1 - ax) + m.data[k + m.gw + 1] * ax) * ay;
            const f = Math.min(4, 190 / Math.max(8, l)), d = (y * w + x) * 3;
            for (let c = 0; c < 3; c++) out[d + c] = Math.min(255, data[d + c] * f + 0.5);
        }
    }
    return { w, h, data: out };
}
/** Straightens rows that bow up or down by `bend` pixels at the side edges. */
export function unbend(img, bend) {
    const { w, h, data } = img, out = new Uint8Array(data.length);
    for (let x = 0; x < w; x++) {
        const u = (2 * x) / w - 1, s = bend * u * u, s0 = Math.floor(s), a = s - s0;
        for (let y = 0; y < h; y++) {
            const p = (Math.min(h - 1, Math.max(0, y + s0)) * w + x) * 3, q = (Math.min(h - 1, Math.max(0, y + s0 + 1)) * w + x) * 3, d = (y * w + x) * 3;
            for (let c = 0; c < 3; c++) out[d + c] = data[p + c] * (1 - a) + data[q + c] * a + 0.5;
        }
    }
    return { w, h, data: out };
}
