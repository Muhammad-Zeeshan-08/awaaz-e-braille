// Braille patterns -> Urdu. Same rules as src/mapping/*.py.
import D from "./braille-data.js";

export const UNKNOWN = "؟";
export const DATA = D;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const G1_KNOWN = [...Object.keys(D.letters), ...Object.keys(D.twoCell).map((k) => k.split("+")[0]), D.numberSign];
export const BASE_PATTERNS = new Set(G1_KNOWN);
export const KNOWN = {
    1: new Set([...G1_KNOWN, ...Object.keys(D.signs)]),
    2: new Set([...G1_KNOWN, ...Object.keys(D.signs), ...Object.keys(D.grade2Signs), ...Object.keys(D.prefixed), "6"]),
};
const G2_SIGNS = { ...D.signs, ...D.grade2Signs };

/** One string per cell; the 2nd cell of a two-cell letter gives "". */
export function decodeGrade1(keys) {
    const out = [];
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === D.numberSign) {
            out.push("");
            while (i + 1 < keys.length && has(D.numbers, keys[i + 1])) out.push(D.numbers[keys[++i]]);
            continue;
        }
        const pair = D.twoCell[`${k}+${keys[i + 1]}`];
        if (pair) { out.push(pair, ""); i++; continue; }
        if (D.silent.includes(k)) out.push("");
        else out.push(D.letters[k] || D.punctuation[k] || D.signs[k] || UNKNOWN);
    }
    return out;
}

const token = (k) => (D.silent.includes(k) ? "" : D.letters[k] || G2_SIGNS[k] || D.punctuation[k] || UNKNOWN);

export function decodeGrade2Word(keys) {
    const n = keys.length, blanks = (k) => Array(k).fill("");
    if (!n) return [];
    if (keys[0] === D.numberSign) {
        if (n >= 2 && !has(D.numbers, keys[1])) {
            const word = D.numberCompound[token(keys[1])];
            if (word) return [word, "", ...decodeGrade2Word(keys.slice(2))];
        }
        const out = [""];
        let i = 1;
        while (i < n && has(D.numbers, keys[i])) out.push(D.numbers[keys[i++]]);
        return [...out, ...decodeGrade2Word(keys.slice(i))];
    }
    const tokens = keys.map(token);
    if (n === 1) return [D.wholeWord[tokens[0]] || tokens[0]];
    if (keys[0] === "6" && has(D.dot6, tokens.slice(1).join(""))) return [D.dot6[tokens.slice(1).join("")], ...blanks(n - 1)];
    // Abbreviations are spelled with one letter per cell (ت + ھ, not the sign تھ).
    const abbr = tokens.join("");
    if (abbr.length === n && tokens.every((t) => t.length === 1) && has(D.abbreviations, abbr)) return [D.abbreviations[abbr], ...blanks(n - 1)];
    const out = [];
    for (let i = 0; i < n; i++) {
        const pair = D.twoCell[`${keys[i]}+${keys[i + 1]}`];
        const part = pair || (i + 1 < n && D.prefixed[keys[i]] && D.prefixed[keys[i]][tokens[i + 1]]);
        if (part) { out.push(part, ""); i++; } else out.push(tokens[i]);
    }
    return out;
}

export function decodeLine(cells, grade) {
    const keys = cells.map((c) => c.pattern.join("-"));
    if (grade !== 2) return decodeGrade1(keys);
    const out = [];
    let start = 0;
    for (let i = 1; i <= keys.length; i++) {
        if (i === keys.length || cells[i].spaceBefore) { out.push(...decodeGrade2Word(keys.slice(start, i))); start = i; }
    }
    return out;
}

/** Urdu text -> Braille cells (Grade 1), for lessons and practice. */
const CELLS = new Map();
for (const [k, c] of Object.entries(D.letters)) CELLS.set(c, [k]);
for (const [k, c] of Object.entries(D.twoCell)) CELLS.set(c, k.split("+"));
export function letterCells(ch) {
    const k = CELLS.get(ch);
    return k ? k.map((s) => s.split("-").map(Number)) : null;
}
export const digitCells = (ch) => {
    const k = Object.keys(D.numbers).find((p) => D.numbers[p] === ch);
    return k ? [D.numberSign, k].map((s) => s.split("-").map(Number)) : null;
};
