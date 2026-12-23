// Photos decoded by tools/dump_reference.py (JPEG decoders differ, so both engines get the same pixels).
import fs from "node:fs";
const D = process.env.REF_DIR;
export const skip = D ? false : "set REF_DIR (python tools/dump_reference.py DIR)";
export const index = D ? JSON.parse(fs.readFileSync(D + "/index.json", "utf8")) : [];
export const load = (r) => ({ w: r.w, h: r.h, data: new Uint8Array(fs.readFileSync(`${D}/${r.rgb}`)) });
