// The Learn tab: lessons, quiz, 6-dot keyboard, chart, camera cards, progress.
import { openCamera } from "./camera.js";
import { CHART_ORDER, DIGIT_ITEMS, LESSONS, LETTERS, WORD_ITEMS, dotsUr, introUr, item, letterName, makeUr, sameShape, wordCells, wordUr } from "./content.js";
import { engine } from "./engine/client.js";
import { UNKNOWN, decodeGrade1 } from "./engine/mapping.js";
import { badges, gameSteps, openGames } from "./games.js";
import { getLang, t } from "./i18n.js";
import { copyText, device, saveToDevice, shareText, vibrate } from "./platform.js";
import { chime, dotSound, guide, say, stop } from "./speech.js";
import { addPoints, answer, level, meet, pickDue, pointsFor, progress, saveProgress, saveSettings, settings, streak } from "./store.js";
import { $, announce, cellsEl, dotsText, el, icon, openDialog, popLayer, pushLayer, radio, toast } from "./ui.js";

const home = $("learnHome"), pane = $("learnPane");
let layer = null, onLeave = null;
export const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const shown = (it) => (getLang() === "en" && it.kind !== "word" ? `${it.name} · ${it.en}` : it.name);
export const spokenDots = (cells) => (getLang() === "ur" ? dotsUr(cells) : { text: dotsText(cells), lang: "en" });
export const big = (label, name, onclick, extra = "") => el("button.pill-btn" + extra, { onclick }, name ? icon(name) : null, el("span", { text: label }));

/** Opens a page inside Learn, with a heading and a Back button. */
export function page(title, ...body) {
    stop();
    if (onLeave) { onLeave(); onLeave = null; }
    home.classList.add("hidden"); pane.classList.remove("hidden");
    const h = el("h2", { tabIndex: -1, text: title });
    pane.replaceChildren(el("div.pane-head", {}, h), ...body.filter(Boolean));
    if (!layer) layer = pushLayer(toHome);
    window.scrollTo(0, 0);
    h.focus({ preventScroll: true });
}
export function toHome() {
    stop();
    if (onLeave) { onLeave(); onLeave = null; }
    if (layer) { const l = layer; layer = null; popLayer(l); }
    pane.replaceChildren(); pane.classList.add("hidden"); home.classList.remove("hidden");
    renderHome();
}
const nextLesson = () => LESSONS.find((l) => !progress.lessons[l.id]) || LESSONS[0];

export function renderHome() {
    const done = LESSONS.filter((l) => progress.lessons[l.id]).length;
    const tile = (key, name, go, cls = "") => el("button.tile" + cls, { onclick: () => { vibrate(8); go(); } },
        el("span.tile-ico", {}, icon(name, 26)), el("span.tile-text", {}, el("b", { text: t("learn." + key) }), el("small", { text: t(`learn.${key}.sub`) })));
    const n = nextLesson();
    home.replaceChildren(
        el("div.row.between", {}, el("h2", { text: t("learn.title") }), progress.asked ? el("div.stats", {}, el("span.stat.gold", { text: `★ ${progress.points} ${t("q.points")}` }), streak() > 1 ? el("span.stat", { text: `${streak()} ${t("prog.streak")}` }) : null) : null),
        el("button.continue", { onclick: () => runLesson(n) },
            el("span.continue-cells", {}, cellsEl(n.signs.slice(0, 3).map((s) => item(s).cells.at(-1)))),
            el("span.tile-text", {}, el("b", { text: t("learn.continue", { n: n.id }) }), el("small.urdu", { text: n.signs.join("  ") })),
            el("span.meter", { "aria-hidden": "true" }, el("i", { style: `width:${(100 * done) / LESSONS.length}%` }))),
        el("div.tiles", {}, tile("lessons", "lessons", openLessons), tile("quiz", "quiz", () => openQuiz()), tile("games", "games", openGames), tile("keys", "keys", () => openKeys()),
            tile("chart", "chart", () => openChart()), tile("card", "card", openCards), tile("progress", "progress", openProgress)));
}

// ---- lessons --------------------------------------------------------------
function openLessons() {
    page(t("learn.lessons"), el("ol.lesson-list", {}, LESSONS.map((l) => {
        const done = !!progress.lessons[l.id];
        return el("li", {}, el("button.lesson" + (done ? ".done" : ""), { onclick: () => runLesson(l) },
            el("span.lesson-no", { "aria-hidden": "true" }, done ? icon("check") : String(l.id)),
            el("span.tile-text", {}, el("b", { text: t("learn.lesson", { n: l.id }) + (done ? ` · ${t("learn.done")}` : "") }), el("small.urdu.lesson-signs", { text: l.signs.join("   ") }))));
    })));
}
export function lessonSteps(l, mix = shuffle) {
    const signs = l.signs.map(item), steps = [];
    for (const it of signs) steps.push({ type: "meet", it }, { type: "make", it });
    for (const it of mix(signs)) steps.push({ type: "pick", it, pool: signs });
    for (const w of l.words.slice(0, 3)) steps.push({ type: "word", word: w, pool: l.words });
    return steps;
}
function runLesson(l) {
    const title = t("learn.lesson", { n: l.id });
    runSteps(title, lessonSteps(l), {
        intro: [{ k: "say.lesson.start" }],
        done: (missed) => {
            progress.lessons[l.id] = Date.now(); saveProgress();
            finish(title, { k: "say.lesson.done" }, missed, LESSONS[l.id] ? big(t("q.nextlesson"), null, () => runLesson(LESSONS[l.id])) : null,
                el("button.ghost-btn", { text: t("q.tolist"), onclick: openLessons }));
        },
    });
}
export function finish(title, line, missed, ...buttons) {
    const list = [...new Set(missed)];
    chime.good(); vibrate([30, 60, 30, 60, 60]);
    page(title, el("div.card.finish", {}, el("div.stars", { "aria-hidden": "true", text: list.length === 0 ? "★★★" : list.length < 3 ? "★★" : "★" }), el("p.finish-line", { text: line.k ? t(line.k) : line.text }),
        list.length ? el("p", { text: t("q.missed") }) : null, list.length ? el("div.chip-row.center", {}, list.map((ch) => signButton(ch))) : null, el("div.row", {}, buttons)));
    say(line);
}
const signButton = (ch) => { const it = item(ch) || WORD_ITEMS.find((w) => w.ch === ch); return el("button.chip", { onclick: () => openLetter(it) }, el("span.urdu", { text: ch, "aria-label": it.name })); };

/** Runs lesson/quiz steps in order; missed questions of a lesson come back at the end. */
export function runSteps(title, steps, { intro = [], done, score = false }) {
    const missed = []; let at = 0, right = 0, asked = 0, alive = true, row = 0, points = 0;
    const bar = el("i"), count = el("span.count"), stage = el("div.card.stage", { "aria-live": "off" });
    const tally = el("b", { text: 0 }), jump = el("span.jump", { "aria-hidden": "true" });
    page(title, el("div.steps", {}, el("span.meter", { "aria-hidden": "true" }, bar), count, score ? el("span.points", { "aria-label": t("q.points") }, "★ ", tally, jump) : null), stage);
    onLeave = () => { alive = false; };
    const next = () => {
        if (!alive) return;
        if (at >= steps.length) { onLeave = null; if (score) addPoints(points); done(missed, right, asked, points); return; }
        const s = steps[at++], here = at;
        bar.style.width = `${(100 * (at - 1)) / steps.length}%`;
        count.textContent = t("learn.step", { a: Math.min(at, steps.length), b: steps.length });
        // Only the step on screen may move on, and only once.
        const go = () => { if (here === at) next(); };
        const result = (ch, ok, hinted = false) => {
            asked++; if (ok) right++;
            if (ch) answer(ch, ok);
            if (!ok) { if (ch) missed.push(ch); if (!score && !s.again) steps.push({ ...s, again: true }); }
            if (!score) return null;
            row = ok ? row + 1 : 0;
            const gain = Math.max(-points, pointsFor(ok, hinted, row));
            points += gain; tally.textContent = points;
            jump.textContent = gain ? (gain > 0 ? "+" : "−") + Math.abs(gain) : "0";       // never below nothing
            jump.className = "jump"; void jump.offsetWidth; jump.className = "jump " + (gain > 0 ? "up" : "down");
            return settings.guide && gain ? { k: "say.pt." + gain } : null;
        };
        /** Goes on by itself once the voice has finished, never sooner than `ms`. */
        const after = (voice, ms) => { const t0 = performance.now(); voice.catch(() => false).then(() => setTimeout(() => { if (alive) go(); }, Math.max(200, ms - (performance.now() - t0)))); };
        STEP[s.type](stage, s, { next: go, result, after, score, first: at === 1 ? intro : [], alive: () => alive && here === at });
        const h = stage.querySelector("[data-focus]");
        if (h && (at > 1)) h.focus({ preventScroll: true });
    };
    next();
}
export const praise = () => ({ k: "say.q.right" + (1 + Math.floor(Math.random() * 3)) });

/** Answer buttons. With the voice guide the first tap speaks a choice and the
 *  second tap picks it (TalkBack already works that way by itself). */
export function choices(list, label, speak, pick, face = null) {
    let armed = null;
    const wrap = el("div.quiz-options");
    const twoTaps = settings.guide && !device.screenReader;
    for (const c of list) {
        const b = el("button.quiz-opt", { "aria-label": label(c), onclick: () => {
            if (twoTaps && armed !== b) { if (armed) armed.classList.remove("armed"); const first = !armed; armed = b; b.classList.add("armed"); vibrate(8); say(speak(c), first ? { k: "say.q.again" } : null); return; }
            pick(c, b, wrap);
        } }, face ? face(c) : el("span.urdu", { text: c.ch || c, "aria-hidden": "true" }), !face && c.ch && c.kind !== "word" ? el("small", { text: shown(c), "aria-hidden": "true" }) : null);
        b.dataset.ch = c.ch || c;
        wrap.append(b);
    }
    return wrap;
}
export function settle(wrap, btn, ok, correct) {
    for (const b of wrap.children) { b.disabled = true; if (b.dataset.ch === correct) b.classList.add("right"); }
    if (!ok) btn.classList.add("wrong");
}

const STEP = {
    meet(stage, { it }, { next, first }) {
        meet(it.ch);
        const lines = [introUr(it), spokenDots(it.cells), wordUr(it)];
        stage.replaceChildren(cellsEl(it.cells, it.cells.length > 1 ? "lg" : "xl"),
            el("p.sign", { "data-focus": "", tabIndex: -1 }, el("span.urdu.sign-ch", { text: it.ch, "aria-hidden": "true" }), el("span.sign-name", { text: shown(it) })),
            el("p.sign-dots", { text: dotsText(it.cells) }), it.word ? el("p.sign-word.urdu", { text: wordUr(it) }) : null,
            el("div.row", {}, el("button.ghost-btn", { onclick: () => say(lines) }, icon("speaker"), el("span", { text: t("listen") })), big(t("next"), null, next)));
        say(first, lines).then(() => it.cells.forEach((p, i) => p.forEach((d, k) => dotSound(d, i * 0.9 + k * 0.2))));
    },
    make(stage, { it }, { next, result, after, score, alive }) {
        let cell = 0, tries = 0, hinted = false, over = false;
        const msg = el("p.sign-dots", { role: "status" }), target = () => it.cells[cell].join("-"), prompt = [makeUr(it)];
        const pad = dotPad({
            layout: settings.keys, onChord: (p) => check(p),
            // Dot by dot: judged as soon as enough dots are down.
            onChange: (p) => { if (!over && (p.join("-") === target() || p.length >= it.cells[cell].length)) check(p); },
        });
        const tell = () => { msg.textContent = dotsText(it.cells); };
        function check(p) {
            if (over) return;
            if (p.join("-") !== target()) {
                tries++; chime.bad(); vibrate(90); tell();
                if (!score && tries < 2) { pad.set([]); say({ k: "say.q.tryagain" }, spokenDots(it.cells)); return; }
                // Show the right dots, then go on.
                over = true; pad.set(it.cells[cell]); pad.lock(); pad.el.classList.add("answer");
                const pt = result(it.ch, false);
                after(say({ k: "say.q.wrong" }, spokenDots(it.cells), pt), 2600);
                return;
            }
            pad.set([]);
            if (++cell < it.cells.length) { chime.tick(); vibrate(20); msg.textContent = dotsText([it.cells[cell]]); guide(spokenDots([it.cells[cell]])); return; }
            over = true; chime.good(); vibrate([20, 40, 20]); pad.set(it.cells.at(-1)); pad.lock();
            const pt = result(it.ch, tries === 0 && (score || !hinted), hinted);
            msg.textContent = "✓ " + it.name;
            after(say(praise(), pt), 900);
        }
        stage.replaceChildren(el("p.sign", { "data-focus": "", tabIndex: -1 }, el("span.urdu.sign-ch", { text: it.ch, "aria-hidden": "true" }), el("span.sign-name", { text: makeUr(it) })), pad.el, msg,
            el("div.row", {}, el("button.ghost-btn", { text: t("q.hint"), onclick: () => { if (over) return; hinted = true; tell(); say(spokenDots(it.cells)); } }),
                el("button.ghost-btn", { onclick: () => say(prompt) }, icon("speaker"), el("span", { text: t("q.repeat") })), el("button.ghost-btn", { text: t("q.clear"), onclick: () => { if (!over) { pad.set([]); chime.tick(); } } })));
        say(prompt);
    },
    pick(stage, { it, pool }, { result, after, first, alive }) {
        const others = shuffle(pool.filter((o) => o.ch !== it.ch)), more = it.kind === "letter" ? LETTERS : it.kind === "digit" ? DIGIT_ITEMS : WORD_ITEMS;
        while (others.length < 3) { const o = more[Math.floor(Math.random() * more.length)]; if (o.ch !== it.ch && !others.some((x) => x.ch === o.ch)) others.push(o); }
        const q = { k: it.kind === "digit" ? "say.q.digit" : it.kind === "word" ? "say.q.word" : "say.q.which" };
        // The dots are on the screen. They are only spoken for someone who may not see them.
        const ask = [q, settings.guide ? spokenDots(it.cells) : null];
        const opts = choices(shuffle([it, ...others.slice(0, 3)]), shown, (c) => c.name, (c, b, wrap) => answered(wrap, b, c.ch === it.ch, it.ch, it.ch, [it.name, settings.guide ? spokenDots(it.cells) : null], hint.used, { result, after }));
        const hint = hintButton(opts, it.ch);
        stage.replaceChildren(el("p.quiz-q", { text: t(q.k), "data-focus": "", tabIndex: -1 }), cellsEl(it.cells, it.cells.length > 1 ? "lg" : "xl"),
            settings.guide ? el("p.sign-dots", { text: dotsText(it.cells) }) : el("p.sr-only", { text: dotsText(it.cells) }), el("div.row", {}, hint, el("button.ghost-btn", { onclick: () => say(ask) }, icon("speaker"), el("span", { text: t("q.repeat") }))), opts);
        say(first, ask);
    },
    word(stage, { word, pool }, { result, after }) {
        const cells = wordCells(word), q = { k: "say.q.word" };
        // Speaks the dots, never the letters: naming them would give the answer away.
        const ask = () => say(q, settings.guide ? cells.map((c) => spokenDots([c])) : null);
        const opts = choices(shuffle(pool), (c) => c, (c) => c, (c, b, wrap) => answered(wrap, b, c === word, word, null, [word], false, { result, after }));
        stage.replaceChildren(el("p.quiz-q", { text: t(q.k), "data-focus": "", tabIndex: -1 }), cellsEl(cells, "md"), el("p.sr-only", { text: cells.map((c) => dotsText([c])).join("۔ ") }),
            el("button.ghost-btn", { onclick: ask }, icon("speaker"), el("span", { text: t("q.repeat") })), opts);
        ask();
    },
    ...gameSteps,
};
/** Marks an answer, says whether it was right and moves on by itself either way. */
export function answered(wrap, btn, ok, correct, ch, tell, hinted, { result, after }) {
    settle(wrap, btn, ok, correct);
    const pt = result(ch, ok, hinted);
    if (ok) { chime.good(); vibrate([15, 40, 15]); after(say(praise(), tell[0], pt), 900); return; }
    chime.bad(); vibrate(100); announce(`${t("say.q.wrong")} ${typeof tell[0] === "string" ? tell[0] : correct}`);
    after(say({ k: "say.q.wrong" }, tell, pt), 2600);
}
/** Takes away two wrong choices, for fewer points. */
export function hintButton(opts, correct) {
    const b = el("button.ghost-btn", { text: t("q.hint"), onclick: () => {
        b.used = true; b.disabled = true; chime.tick();
        shuffle([...opts.children].filter((o) => o.dataset.ch !== correct && !o.disabled)).slice(0, 2).forEach((o) => { o.disabled = true; o.classList.add("gone"); });
    } });
    b.used = false;
    return b;
}

// ---- quiz -----------------------------------------------------------------
let quizSet = "letters";
function openQuiz() {
    const sets = el("div.segmented", { role: "radiogroup", "aria-label": t("q.set") }, ["letters", "digits", "words"].map((s) => el("button.seg", { "data-v": s, text: t("chart." + s) })));
    page(t("learn.quiz"), el("div.card.stage", {}, el("p.quiz-q", { text: t("q.set") }), sets, el("p.hint", { text: t("q.rules") }), big(t("q.start"), null, startQuiz)));
    radio(sets, quizSet, (v) => { quizSet = v; });
}
function startQuiz() {
    // Letters already met come first; a beginner gets the first lessons' letters.
    const met = CHART_ORDER.filter((c) => progress.signs[c]), start = LESSONS.slice(0, 2).flatMap((l) => l.signs);
    const pool = quizSet === "letters" ? (met.length >= 6 ? met : [...new Set([...met, ...start])]).map(item) : quizSet === "digits" ? DIGIT_ITEMS : WORD_ITEMS;
    const picked = pickDue(pool.map((i) => i.ch), 10), steps = picked.map((ch, k) => ({ type: quizSet !== "words" && k % 2 ? "make" : "pick", it: pool.find((i) => i.ch === ch), pool }));
    runSteps(t("learn.quiz"), shuffle(steps), { score: true, done: (missed, right, asked, points) => {
        finish(t("learn.quiz"), scoreLine("say.q.end", right, asked, points), missed, big(t("q.again"), null, startQuiz), el("button.ghost-btn", { text: t("back"), onclick: toHome }));
    } });
}

/** «Quiz finished. 8 right of 10. ★ 95» and remembers the best score. */
export function scoreLine(k, right, asked, points) {
    const record = points > progress.best;
    if (record) { progress.best = points; saveProgress(); }
    return { text: `${t(k)} ${t("q.score", { a: asked, b: right })}۔ ${points} ${t("q.points")}۔ ${record ? t("q.newbest") : t("q.best", { n: progress.best })}`.replace(/۔/g, getLang() === "ur" ? "۔" : "."), lang: getLang() };
}

// ---- six-dot keyboard -----------------------------------------------------
/** The six keys, laid out like a Braille cell. "cell": tap dots on and off.
 *  "perkins": press dots together or slide over them; lifting writes the letter. */
export function dotPad({ layout, onChange = () => {}, onChord = () => {} }) {
    const on = new Set(), chord = new Set(), fingers = new Set(); let locked = false, wait = 0;
    const perkins = layout === "perkins" && !device.screenReader;
    const list = () => [...on].sort((a, b) => a - b);
    const keys = [1, 4, 2, 5, 3, 6].map((d) => el("button.pad-dot", { "data-dot": d, "aria-pressed": "false", "aria-label": t("keys.dot", { n: d }), text: d,
        onclick: (e) => { if (!locked && (!perkins || !e.detail)) toggle(d); } }));
    const press = (d) => { if (chord.has(d)) return; chord.add(d); on.add(d); paint(); dotSound(d); vibrate(12); };
    const write = () => { const p = [...chord].sort((x, y) => x - y); chord.clear(); on.clear(); paint(); if (p.length && !locked) onChord(p); };
    /** The dot under a finger; near is good enough. */
    const under = (e) => {
        let best = null, bd = Infinity;
        for (const b of keys) { const r = b.getBoundingClientRect(), d = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2); if (d < bd && d < r.width * 0.72) { bd = d; best = +b.dataset.dot; } }
        return best;
    };
    const paint = () => keys.forEach((b) => b.setAttribute("aria-pressed", on.has(+b.dataset.dot)));
    function toggle(d) {
        on.has(d) ? on.delete(d) : on.add(d);
        dotSound(d); vibrate(on.has(d) ? 14 : [6, 30, 6]); paint(); onChange(list());
    }
    // Computer keyboard, like a Perkins brailler: F D S = 1 2 3, J K L = 4 5 6.
    const MAP = { f: 1, d: 2, s: 3, j: 4, k: 5, l: 6 }, down = new Set();
    const root = el("div.pad" + (perkins ? ".fast" : ""), { role: "group", "aria-label": t("learn.keys"), dir: "ltr" }, keys);
    const kd = (e) => {
        if (!root.isConnected) { document.removeEventListener("keydown", kd); document.removeEventListener("keyup", ku); return; }
        const d = MAP[e.key.toLowerCase()];
        if (!d || locked || e.repeat || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
        e.preventDefault(); down.add(d); chord.add(d); on.add(d); paint(); dotSound(d);
    };
    const ku = (e) => { const d = MAP[e.key.toLowerCase()]; if (!d || !down.delete(d) || down.size) return; const p = [...chord].sort((x, y) => x - y); chord.clear(); on.clear(); paint(); if (p.length) onChord(p); };
    if (perkins) {
        root.onpointerdown = (e) => { if (locked) return; e.preventDefault(); try { root.setPointerCapture(e.pointerId); } catch { /* finger already gone */ } clearTimeout(wait); fingers.add(e.pointerId); const d = under(e); if (d) press(d); };
        root.onpointermove = (e) => { if (!fingers.has(e.pointerId) || locked) return; for (const m of e.getCoalescedEvents ? [...e.getCoalescedEvents(), e] : [e]) { const d = under(m); if (d) press(d); } };
        // Fingers rarely lift at the same instant: wait a moment before writing.
        root.onpointerup = root.onpointercancel = (e) => { if (!fingers.delete(e.pointerId) || fingers.size) return; clearTimeout(wait); wait = setTimeout(write, 280); };
        root.oncontextmenu = (e) => e.preventDefault();
    }
    document.addEventListener("keydown", kd); document.addEventListener("keyup", ku);
    return { el: root, get: list, set: (p) => { on.clear(); p.forEach((d) => on.add(d)); paint(); }, lock: () => { locked = true; } };
}

const typed = [];                      // cells written so far: pattern key, or " "
const typedText = () => {
    const out = []; let run = [];
    const flush = () => { out.push(...decodeGrade1(run)); run = []; };
    for (const k of typed) if (k === " ") { flush(); out.push(" "); } else run.push(k);
    flush();
    return out.join("");
};
function openKeys(start) {
    const letter = el("span.urdu.pad-letter"), dots = el("span.sign-dots"), word = el("div.pad-word-text.urdu", { dir: "rtl", lang: "ur", "data-empty": t("keys.placeholder"), role: "status" });
    const holder = el("div.pad-wrap");
    let pad;
    const charOf = (p) => { if (!p.length) return ""; const c = decodeGrade1([p.join("-")])[0]; return c === UNKNOWN ? null : c; };
    const show = (p) => { const c = charOf(p); letter.textContent = c || (p.length ? "؟" : "—"); letter.classList.toggle("none", !c); dots.textContent = p.length ? dotsText([p]) : t("keys.none"); };
    const refresh = () => { word.textContent = typedText().replace(/؟/g, "؟"); };
    function add(p) {
        if (!p.length) return;
        const k = p.join("-"), c = charOf(p);
        if (c === null) { chime.bad(); vibrate(90); toast(t("keys.notletter")); guide({ k: "say.keys.bad" }); pad.set([]); show([]); return; }
        const before = typedText().length; typed.push(k);
        const text = typedText(), added = text.length > before ? text.slice(before) : "";
        pad.set([]); show(p); refresh(); chime.tick(); vibrate([12, 30, 12]);
        say(added ? item(added)?.name || added : text.slice(-1) ? item(text.slice(-1))?.name : null);
    }
    const mount = () => { pad = dotPad({ layout: settings.keys, onChange: show, onChord: add }); holder.replaceChildren(pad.el, el("div.pad-out", {}, letter, dots)); show([]); addBtn.classList.toggle("hidden", settings.keys === "perkins" && !device.screenReader); const fast = settings.keys === "perkins" && !device.screenReader; hint.textContent = t("keys.hint." + (fast ? "perkins" : "cell")); why.classList.toggle("hidden", !fast); showing = null; };
    // Plays the writing of ب, so nobody has to work it out from the text.
    let showing = null;
    const demo = () => {
        const mine = (showing = {}), step = (ms, fn) => setTimeout(() => { if (showing === mine && root.isConnected) fn(); }, ms), root = pad.el;
        pad.set([]); show([]); say({ k: "say.keys.demo" });
        step(1300, () => { pad.set([1]); dotSound(1); show([1]); }); step(2500, () => { pad.set([1, 2]); dotSound(2); show([1, 2]); });
        step(4200, () => { pad.set([]); chime.good(); letter.classList.add("pop"); }); step(6200, () => { letter.classList.remove("pop"); show([]); });
    };
    const addBtn = big(t("keys.add"), null, () => add(pad.get())), hint = el("p.keys-hint"), why = el("p.hint", { text: t("keys.why") });
    const seg = el("div.segmented", { role: "radiogroup", "aria-label": t("keys.layout") }, el("button.seg", { "data-v": "cell", text: t("keys.cell") }), el("button.seg", { "data-v": "perkins", text: t("keys.perkins") }));
    page(t("learn.keys"), device.screenReader ? null : seg, el("div.card.howto", {}, hint, el("button.ghost-btn", { onclick: demo }, icon("speaker"), el("span", { text: t("keys.how") }))), el("div.card.stage", {}, el("div.pad-word", {}, word), holder, el("div.row", {}, addBtn,
        el("button.ghost-btn", { text: t("keys.space"), onclick: () => { if (typed.length) { typed.push(" "); refresh(); chime.tick(); guide({ k: "say.keys.space" }); } } }),
        el("button.ghost-btn", { text: t("keys.del"), onclick: () => { if (!typed.length) { say({ k: "say.keys.empty" }); return; } typed.pop(); refresh(); chime.tick(); vibrate(20); say({ k: "say.keys.deleted" }); } }),
        el("button.ghost-btn", { onclick: () => { const s = typedText().trim(); say(s || { k: "say.keys.empty" }); } }, icon("speaker"), el("span", { text: t("keys.read") })),
        el("button.ghost-btn", { text: t("keys.clear"), onclick: () => { typed.length = 0; refresh(); chime.tick(); } })), why));
    radio(seg, settings.keys, (v) => { settings.keys = v; saveSettings(); mount(); pad.el.scrollIntoView({ block: "center", behavior: "smooth" }); guide({ k: "keys.hint." + v }); });
    mount(); refresh();
    if (start) { pad.set(start); show(start); }
    guide({ k: "keys.hint." + settings.keys });
}

// ---- chart ----------------------------------------------------------------
let chartSet = "letters";
function openChart() {
    const seg = el("div.segmented", { role: "radiogroup", "aria-label": t("learn.chart") }, ["letters", "digits", "words"].map((s) => el("button.seg", { "data-v": s, text: t("chart." + s) }))), grid = el("div.chart-grid");
    const draw = () => grid.replaceChildren(...{ letters: LETTERS, digits: DIGIT_ITEMS, words: WORD_ITEMS }[chartSet].map((it) => el("button.chart-tile", { "aria-label": `${shown(it)}، ${dotsText(it.cells)}`, onclick: () => openLetter(it) },
        cellsEl(it.cells), el("span.urdu", { text: it.ch, "aria-hidden": "true" }), el("span.tile-dots", { text: it.cells.map((p) => p.join("")).join(" + "), dir: "ltr", "aria-hidden": "true" }))));
    page(t("learn.chart"), seg, grid);
    radio(seg, chartSet, (v) => { chartSet = v; draw(); });
    draw();
}
export function openLetter(it) {
    const lines = [introUr(it), spokenDots(it.cells), wordUr(it)];
    $("letterBody").replaceChildren(cellsEl(it.cells, it.cells.length > 1 ? "lg" : "xl"), el("div.ld-info", {}, el("span.urdu.ld-char", { text: it.ch }), el("span", { text: shown(it) }), it.word ? el("span.urdu.ld-word", { text: wordUr(it) }) : null, el("span.sign-dots", { text: dotsText(it.cells) })));
    const close = openDialog($("letterDialog"), stop);
    $("letterClose").onclick = close;
    $("letterDialog").onclick = (e) => { if (e.target === $("letterDialog")) close(); };
    $("letterHear").onclick = () => say(lines);
    $("letterTry").classList.toggle("hidden", it.kind !== "letter" || it.cells.length !== 1);
    $("letterTry").onclick = () => { close(); openKeys(it.cells[0]); };
    say(lines);
}

// ---- camera cards ---------------------------------------------------------
/** Signs on a card; a leading full cell is only a position marker. */
export function readCard(cells) {
    let list = cells;
    if (list.length > 1 && list[0].pattern.length === 6) list = list.slice(1);
    else if (list.length === 1) {
        const same = sameShape(list[0].pattern);
        return same.length ? { signs: same, sure: same.length === 1 } : { signs: [], sure: false };
    }
    const chars = decodeGrade1(list.map((c) => c.pattern.join("-")));
    return { signs: chars.filter((c) => c && c !== UNKNOWN).map(item).filter(Boolean), sure: true };
}
function openCards() {
    $("camTip").textContent = t("card.tip");
    openCamera({ card: true, onCard: async (card) => {
        const { signs, sure } = readCard(card.cells);
        if (!signs.length) return;
        $("camResult").replaceChildren(el("span.urdu.cam-sign", { text: signs.slice(0, 12).map((s) => s.ch).join("  ") }), el("span", { text: sure ? "" : t("say.card.maybe") }));
        if (!sure) await say({ k: "say.card.maybe" }, signs.slice(0, 4).map((s) => s.name));
        else await say(signs.length <= 3 ? signs.flatMap((s) => [introUr(s), signs.length === 1 ? spokenDots(s.cells) : null]) : signs.map((s) => s.name));
    } });
}

// ---- progress -------------------------------------------------------------
function openProgress() {
    const known = LETTERS.filter((l) => level(l.ch) === "strong").length, lessons = LESSONS.filter((l) => progress.lessons[l.id]).length;
    const stat = (n, key) => el("div.pstat", {}, el("b", { text: n }), el("span", { text: t(key) }));
    const hard = Object.entries(progress.signs).filter(([ch, s]) => s.seen >= 2 && s.right / s.seen < 0.7 && item(ch)).sort((a, b) => a[1].right / a[1].seen - b[1].right / b[1].seen).slice(0, 6).map(([ch]) => ch);
    const pct = progress.asked ? Math.round((100 * progress.right) / progress.asked) + "%" : "—";
    const report = () => [`${t("app.name")} · ${t("learn.progress")} · ${new Date().toLocaleDateString(getLang() === "ur" ? "ur-PK" : "en-GB")}`,
        `${t("prog.lessons")}: ${lessons}/${LESSONS.length}`, `${t("prog.known")}: ${known}/${LETTERS.length}`, `${t("prog.answers")}: ${pct}`, `${t("prog.points")}: ${progress.points}`, `${t("prog.streak")}: ${streak()}`, hard.length ? `${t("prog.hard")}: ${hard.join(" ")}` : ""].filter(Boolean).join("\n");
    page(t("learn.progress"), el("div.pstats", {}, stat(streak(), "prog.streak"), stat(`${lessons}/${LESSONS.length}`, "prog.lessons"), stat(`${known}/${LETTERS.length}`, "prog.known"), stat(pct, "prog.answers"), stat(progress.points, "prog.points")),
        el("div.card", {}, el("h3", { text: t("prog.badges") }), el("div.badges", {}, badges().map((b) => el("div.badge" + (b.got ? ".got" : ""), { role: "img", "aria-label": `${t("badge." + b.key)}: ${t(b.got ? "badge.got" : "badge.not")}` }, el("span.badge-face", { "aria-hidden": "true", text: b.got ? b.face : "🔒" }), el("small", { "aria-hidden": "true", text: t("badge." + b.key) }))))),
        progress.asked ? null : el("p.hint", { text: t("prog.empty") }),
        hard.length ? el("div.card", {}, el("h3", { text: t("prog.hard") }), el("div.chip-row", {}, hard.map(signButton))) : null,
        el("div.card", {}, el("div.legend", { "aria-hidden": "true" }, ["new", "learning", "strong"].map((l) => el("span." + l, { text: { new: "○ ", learning: "◐ ", strong: "● " }[l] + t("prog." + l) }))),
            el("div.level-grid", {}, LETTERS.map((it) => { const l = level(it.ch); return el("button.lv." + l, { "aria-label": `${it.name}، ${t("prog." + l)}`, onclick: () => openLetter(it) }, el("span.urdu", { text: it.ch }), el("small", { text: { new: "○", learning: "◐", strong: "●" }[l] })); }))),
        el("div.row", {}, big(t("prog.save"), "save", async () => {
            const name = `awaaz-e-braille-report-${new Date().toISOString().slice(0, 10)}.png`;
            try { if (await saveToDevice(name, await reportPicture(report().split("\n"), hard))) { chime.good(); toast(t("file.saved", { f: name })); announce(t("file.saved", { f: name })); } } catch { toast(t("file.failed")); }
        }), el("button.ghost-btn", { text: t("prog.share"), onclick: async () => { try { if (!(await shareText(report(), t("app.name")))) { await copyText(report()); toast(t("res.copied")); } } catch { toast(t("err.share")); } } })));
}
/** The report as a picture: opens on any phone and prints on one page. */
async function reportPicture([title, ...rows]) {
    await Promise.all(["40px Gulzar", "700 40px Jakarta"].map((f) => document.fonts.load(f, "آب 12")));
    const ur = getLang() === "ur", W = 1080, cols = 7, side = 130, lines = Math.ceil(LETTERS.length / cols), H = 470 + rows.length * 92 + lines * side;
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = W; c.height = H;
    const text = (s, x, y, size, color, align = ur ? "right" : "left") => { g.font = `600 ${size}px Jakarta, Gulzar, sans-serif`; if (ur) g.font = `${size}px Gulzar, Jakarta, serif`; g.fillStyle = color; g.textAlign = align; g.direction = ur ? "rtl" : "ltr"; g.fillText(s, x, y); };
    const near = ur ? W - 70 : 70, far = ur ? 70 : W - 70;
    g.fillStyle = "#fffdf8"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#0b1020"; g.fillRect(0, 0, W, 170);
    const logo = new Image(); logo.src = "icons/icon.svg"; await logo.decode();
    g.drawImage(logo, ur ? W - 190 : 20, 0, 170, 170);
    text(title, W / 2, 104, 40, "#ffffff", "center");
    rows.forEach((r, i) => {
        const at = r.indexOf(": "), y = 262 + i * 92;
        text(r.slice(0, at), near, y, 36, "#334155"); text(r.slice(at + 2), far, y, 38, "#0f766e", ur ? "left" : "right");
        g.fillStyle = "#e2e8f0"; g.fillRect(70, y + 28, W - 140, 2);
    });
    const top = 262 + rows.length * 92, fill = { new: "#f1f5f9", learning: "#fde68a", strong: "#99f6e4" };
    text(["strong", "learning", "new"].map((l) => t("prog." + l) + " " + LETTERS.filter((x) => level(x.ch) === l).length).join("   ·   "), W / 2, top + 20, 32, "#334155", "center");
    LETTERS.forEach((l, i) => {
        const col = i % cols, x = (W - cols * side) / 2 + (ur ? cols - 1 - col : col) * side, y = top + 70 + Math.floor(i / cols) * side;
        g.fillStyle = fill[level(l.ch)]; g.beginPath(); g.roundRect(x + 6, y + 6, side - 12, side - 12, 20); g.fill();
        g.font = "46px Gulzar, serif"; g.fillStyle = "#1f2937"; g.textAlign = "center"; g.fillText(l.ch, x + side / 2, y + side / 2 + 12);
    });
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("picture"))), "image/png"));
}
export const learnIsHome = () => !layer;
