import { fromRGBA, rotate } from "./cv.js";
import { readCard } from "./card.js";
import { probe, recognize } from "./recognize.js";

self.onmessage = ({ data: m }) => {
    try {
        const img = fromRGBA(m.rgba, m.w, m.h);
        if (m.op === "probe") { self.postMessage({ id: m.id, result: probe(img, m.grade) }); return; }
        if (m.op === "card") {
            // Large dots first; a strip of ordinary small Braille goes to the page reader.
            let card = readCard(img), light = 0;
            for (let i = 0; i < img.data.length; i += 97) light += img.data[i];
            light /= img.data.length / 97;
            if (!card) {
                const p = probe(img, 1);
                if (p.quality > 0.45 && p.cells <= 12) card = { cells: recognize(img, 1).cells };
            }
            self.postMessage({ id: m.id, result: { light, card } });
            return;
        }
        const t0 = performance.now(), r = m.turn === undefined ? recognize(img, m.grade) : recognize(m.turn ? rotate(img, m.turn) : img, m.grade, true, true), { w, h, data } = r.image;
        const rgba = new Uint8ClampedArray(w * h * 4);
        for (let i = 0, j = 0; j < data.length; i += 4, j += 3) { rgba[i] = data[j]; rgba[i + 1] = data[j + 1]; rgba[i + 2] = data[j + 2]; rgba[i + 3] = 255; }
        self.postMessage({ id: m.id, result: { text: r.text, cells: r.cells, dots: r.dots, turned: r.turned, quality: r.quality, w, h, rgba, ms: performance.now() - t0 } }, [rgba.buffer]);
    } catch (e) { self.postMessage({ id: m.id, error: String((e && e.message) || e) }); }
};
