// Runs the reader in a background thread so the screen and voice stay smooth.
let worker = null, seq = 0;
const waiting = new Map();
function get() {
    if (worker) return worker;
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); if (!w) return; waiting.delete(data.id); data.error ? w[1](new Error(data.error)) : w[0](data.result); };
    worker.onerror = (e) => { for (const w of waiting.values()) w[1](new Error(e.message || "worker")); waiting.clear(); worker.terminate(); worker = null; };
    return worker;
}
export const warmUp = () => { get(); };
/** `turn` (degrees) reads the photo exactly that way round, without guessing. */
export function engine(op, imageData, grade, turn) {
    return new Promise((ok, no) => {
        const id = ++seq;
        waiting.set(id, [ok, no]);
        get().postMessage({ id, op, grade, turn, rgba: imageData.data, w: imageData.width, h: imageData.height }, [imageData.data.buffer]);
    });
}
/** Stops a running scan (the thread is replaced). */
export function cancel() { if (worker) { worker.terminate(); worker = null; } for (const w of waiting.values()) w[1](new DOMException("cancelled", "AbortError")); waiting.clear(); }
