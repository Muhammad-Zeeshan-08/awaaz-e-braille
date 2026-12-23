// The JavaScript reader must give exactly what the Python reader gives.
import assert from "node:assert/strict";
import test from "node:test";
import { recognizeUpright } from "../www/js/engine/recognize.js";
import { index, load, skip } from "./ref.mjs";
for (const grade of [1, 2]) {
    test(`same cells as Python, grade ${grade}`, { skip }, () => {
        for (const r of index.filter((x) => x.grade === grade)) {
            const x = recognizeUpright(load(r), grade);
            assert.deepEqual(x.cells.map((c) => [c.pattern.join("-"), c.char, c.line]), r.cells.map((c) => c.slice(0, 3)), r.name);
        }
    });
}
