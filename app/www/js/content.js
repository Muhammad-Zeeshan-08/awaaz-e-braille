// What the Learn section teaches: letters with names and example words,
// ordered lessons, and every fixed Urdu sentence the app speaks.
import D from "./engine/braille-data.js";
import { digitCells, letterCells } from "./engine/mapping.js";
import { STR } from "./i18n.js";

// letter: [Urdu name, English name, example word]
const L = {
    "ا": ["الف", "alif", "انار"], "آ": ["الف مد", "alif madd", "آم"], "ب": ["بے", "bay", "بکری"], "پ": ["پے", "pay", "پنکھا"],
    "ت": ["تے", "tay", "تتلی"], "ٹ": ["ٹے", "ttay", "ٹماٹر"], "ث": ["ثے", "say", "ثمر"], "ج": ["جیم", "jeem", "جہاز"],
    "چ": ["چے", "chay", "چاند"], "ح": ["بڑی حے", "bari hay", "حلوہ"], "خ": ["خے", "khay", "خرگوش"], "د": ["دال", "daal", "دروازہ"],
    "ڈ": ["ڈال", "ddaal", "ڈبہ"], "ذ": ["ذال", "zaal", "ذرہ"], "ر": ["رے", "ray", "ریل"], "ڑ": ["ڑے", "rray", "پہاڑ"],
    "ز": ["زے", "zay", "زرافہ"], "ژ": ["ژے", "zhay", "ژالہ"], "س": ["سین", "seen", "سیب"], "ش": ["شین", "sheen", "شیر"],
    "ص": ["صاد", "suad", "صابن"], "ض": ["ضاد", "zuad", "ضرورت"], "ط": ["طوئے", "toay", "طوطا"], "ظ": ["ظوئے", "zoay", "ظالم"],
    "ع": ["عین", "ain", "عینک"], "غ": ["غین", "ghain", "غبارہ"], "ف": ["فے", "fay", "فوارہ"], "ق": ["قاف", "qaaf", "قلم"],
    "ک": ["کاف", "kaaf", "کتاب"], "گ": ["گاف", "gaaf", "گاجر"], "ل": ["لام", "laam", "لومڑی"], "م": ["میم", "meem", "مچھلی"],
    "ن": ["نون", "noon", "نلکا"], "ں": ["نون غنہ", "noon ghunna", "ماں"], "و": ["واؤ", "wao", "ورق"], "ہ": ["چھوٹی ہے", "choti hay", "ہاتھی"],
    "ھ": ["دو چشمی ہے", "do chashmi hay", "گھر"], "ء": ["ہمزہ", "hamza", "علماء"], "ی": ["چھوٹی یے", "choti yay", "یاد"], "ے": ["بڑی یے", "bari yay", "گائے"],
};
const NUM = ["صفر", "ایک", "دو", "تین", "چار", "پانچ", "چھ", "سات", "آٹھ", "نو"];
const NUM_EN = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
export const DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export const CHART_ORDER = "ا آ ب پ ت ٹ ث ج چ ح خ د ڈ ذ ر ڑ ز ژ س ش ص ض ط ظ ع غ ف ق ک گ ل م ن ں و ہ ھ ء ی ے".split(" ");

/** Everything the app knows about one teachable sign. */
export function item(ch) {
    const d = DIGITS.indexOf(ch);
    if (d >= 0) return { ch, name: NUM[d], en: NUM_EN[d], cells: digitCells(ch), kind: "digit" };
    if (L[ch]) return { ch, name: L[ch][0], en: L[ch][1], word: L[ch][2], cells: letterCells(ch), kind: "letter" };
    return null;
}
/** Words with a picture, for the games. */
export const PICTURES = [["بکری", "🐐"], ["سیب", "🍎"], ["تتلی", "🦋"], ["مچھلی", "🐟"], ["ہاتھی", "🐘"], ["شیر", "🦁"], ["چاند", "🌙"], ["کتاب", "📖"], ["گھر", "🏠"], ["ریل", "🚂"], ["جہاز", "✈️"], ["طوطا", "🦜"],
    ["خرگوش", "🐰"], ["گاجر", "🥕"], ["ٹماٹر", "🍅"], ["عینک", "👓"], ["غبارہ", "🎈"], ["لومڑی", "🦊"], ["دروازہ", "🚪"], ["آم", "🥭"], ["قلم", "🖊️"], ["پہاڑ", "⛰️"], ["مور", "🦚"], ["بس", "🚌"], ["چابی", "🔑"], ["دل", "❤️"], ["پھول", "🌸"], ["ناک", "👃"], ["کیلا", "🍌"]];
export const LETTERS = CHART_ORDER.map(item);
export const DIGIT_ITEMS = [..."۱۲۳۴۵۶۷۸۹۰"].map(item);
export const WORD_ITEMS = Object.entries(D.wholeWord).map(([sign, word]) => {
    const k = Object.keys(D.letters).find((p) => D.letters[p] === sign) || Object.keys(D.signs).find((p) => D.signs[p] === sign);
    return k && { ch: word, sign, name: word, en: word, cells: [k.split("-").map(Number)], kind: "word" };
}).filter(Boolean);

export const letterName = (ch) => (L[ch] ? L[ch][0] : ch);

/** «نقطے ایک، دو» — dots of a sign in words. */
export function dotsUr(cells) {
    const one = (p) => (p.length === 1 ? "نقطہ " : "نقطے ") + p.map((d) => NUM[d]).join("، ");
    if (cells.length === 1) return one(cells[0]);
    const first = cells[0].join("-") === D.numberSign ? "پہلے گنتی کا نشان" : "پہلے خانے میں " + one(cells[0]);
    return `${first}، پھر ${one(cells[1])}`;
}
export function dotsEn(cells) {
    const one = (p) => (p.length === 1 ? "dot " : "dots ") + p.join(" ");
    return cells.length === 1 ? one(cells[0]) : `${cells[0].join("-") === D.numberSign ? "number sign" : one(cells[0])}, then ${one(cells[1])}`;
}
export const introUr = (it) => (it.kind === "letter" ? `یہ حرف ${it.name} ہے۔` : it.kind === "digit" ? `یہ نمبر ${it.name} ہے۔` : `یہ لفظ ${it.name} ہے۔`);
export const wordUr = (it) => (it.word ? `${it.name} سے ${it.word}` : "");
export const makeUr = (it) => (it.kind === "digit" ? `نمبر ${it.name} بنائیں` : `${it.name} بنائیں`);

// Few letters at a time. Words use only letters met so far, so every lesson
// ends with real reading.
export const LESSONS = [
    { signs: "ا ب ل ک", words: ["اب", "کل", "بال"] },
    { signs: "م ن ی ے", words: ["نام", "کام", "نیل"] },
    { signs: "ر د و س", words: ["دو", "سر", "دس"] },
    { signs: "ت ہ ں پ", words: ["ماں", "پانی", "تم"] },
    { signs: "آ ج چ ٹ", words: ["آج", "چاند", "آم"] },
    { signs: "گ ف ش ق", words: ["شام", "قلم", "گول"] },
    { signs: "ح خ ع غ", words: ["باغ", "عام", "خوش"] },
    { signs: "ز ص ض ط", words: ["زمین", "صاف", "خط"] },
    { signs: "ڈ ڑ ھ ء", words: ["ڈاک", "پہاڑ", "گاڑی"] },
    { signs: "ث ذ ظ ژ", words: ["ثواب", "ذرا", "ظالم"] },
    { signs: "۱ ۲ ۳ ۴ ۵", words: [] },
    { signs: "۶ ۷ ۸ ۹ ۰", words: [] },
].map((l, i) => ({ id: i + 1, signs: l.signs.split(" "), words: l.words }));

export const wordCells = (w) => [...w].flatMap((c) => letterCells(c) || []);

/** Letters that look the same as `pattern` when a card shows only one cell. */
export function sameShape(pattern) {
    const norm = (p) => {
        const col = Math.min(...p.map((d) => (d > 3 ? 1 : 0))), row = Math.min(...p.map((d) => (d - 1) % 3));
        return p.map((d) => d - 3 * col - row).sort().join("-");
    };
    // Two dots in one column may be neighbours or the top and bottom dot.
    const n = norm(pattern), like = n === "1-2" || n === "1-3" ? ["1-2", "1-3"] : [n];
    return LETTERS.filter((l) => l.cells.length === 1 && like.includes(norm(l.cells[0])));
}

// Spellings that make the built-in voice say a word properly (screen text is
// unchanged). Without the first mark it says "abash" instead of "shabash".
const SAY = { "شاباش": "شَاباش", "حلوہ": "حلوا", "نقطے": "نُقطے", "نقطہ": "نُقطہ" };
export const clear = (text) => text.replace(/شاباش|حلوہ|نقطے|نقطہ/g, (w) => SAY[w]);

const DIGIT_WORDS = NUM;
/** Text as it should be spoken: lone letters by name, long numbers digit by digit. */
export function speakable(text) {
    return clear(text).replace(/؟/g, " ").split(/\s+/).filter(Boolean).map((w) => {
        const bare = w.replace(/[:۔،]+$/, "");
        if (L[bare] && bare !== "و") return L[bare][0] + "،";
        if (/^[۰-۹]+$/.test(bare) && (bare.length > 4 || (bare.length > 1 && bare[0] === "۰"))) return [...bare].map((c) => DIGIT_WORDS[DIGITS.indexOf(c)]).join("، ");
        if (/^[۰-۹]+$/.test(bare)) return [...bare].map((c) => DIGITS.indexOf(c)).join("");
        return w;
    }).join(" ");
}

/** All fixed Urdu sentences, recorded into audio/ by tools/make_audio.py. */
export function phrases() {
    const out = new Set();
    for (const it of [...LETTERS, ...DIGIT_ITEMS, ...WORD_ITEMS]) {
        out.add(it.name); out.add(introUr(it)); out.add(dotsUr(it.cells)); out.add(makeUr(it));
        if (it.word) out.add(wordUr(it));
    }
    for (const l of LESSONS) for (const w of l.words) out.add(w);
    for (const [w] of PICTURES) out.add(w);
    for (const p of new Set(LETTERS.flatMap((l) => l.cells).map((c) => c.join()))) out.add(dotsUr([p.split(",").map(Number)]));
    for (const [k, v] of Object.entries(STR)) if (k.startsWith("say.")) out.add(v[0]);
    for (let d = 1; d <= 6; d++) out.add(`نقطہ ${NUM[d]}`);
    return [...out];
}
