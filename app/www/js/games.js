// Small games made of the same parts as the quiz, and the badges they earn.
import { LESSONS, LETTERS, PICTURES, item } from "./content.js";
import { getLang, t } from "./i18n.js";
import { answered, big, choices, dotPad, finish, hintButton, page, praise, runSteps, scoreLine, shuffle, spokenDots, toHome } from "./learn.js";
import { vibrate } from "./platform.js";
import { chime, say } from "./speech.js";
import { addPoints, level, progress, saveProgress, settings, streak } from "./store.js";
import { announce, cellsEl, dotsText, el, icon } from "./ui.js";

export function openGames() {
    const games = [["first", "🦋", playFirst], ["spell", "✏️", playSpell], ["pairs", "🧩", playPairs]];
    page(t("learn.games"), el("div.games", {}, games.map(([key, face, go]) => el("button.game", { onclick: () => { vibrate(8); go(); } },
        el("span.game-face", { "aria-hidden": "true", text: face }), el("span.tile-text", {}, el("b", { text: t("game." + key) }), el("small", { text: t(`game.${key}.sub`) }))))));
}
const known = (ch) => !!progress.signs[ch];
/** Words whose letters were met in lessons come first. */
const words = (n, ok = () => true) => shuffle(PICTURES.filter(([w]) => ok(w) && [...w].every(item))).sort((a, b) => [...b[0]].filter(known).length / b[0].length - [...a[0]].filter(known).length / a[0].length).slice(0, n * 2);
function over(again) {
    progress.games++; saveProgress();
    return [big(t("q.again").replace(t("learn.quiz"), t("learn.games")), null, again), el("button.ghost-btn", { text: t("learn.games"), onclick: openGames })];
}
const play = (key, steps, again) => runSteps(t("game." + key), steps, { score: true, done: (missed, right, asked, points) => finish(t("game." + key), scoreLine("say.game.done", right, asked, points), missed, ...over(again)) });
function playFirst() { play("first", shuffle(words(8)).slice(0, 8).map(([word, face]) => ({ type: "first", word, face })), playFirst); }
function playSpell() { play("spell", shuffle(words(4, (w) => w.length <= 4)).slice(0, 4).map(([word, face]) => ({ type: "spell", word, face })), playSpell); }

export const gameSteps = {
    /** A picture and a spoken word; which cell is its first letter? */
    first(stage, { word, face }, { result, after }) {
        const it = item(word[0]), ask = () => say({ k: "say.game.first" }, word);
        const others = shuffle(LETTERS.filter((l) => l.ch !== it.ch && l.cells.length === 1)).sort((a, b) => known(b.ch) - known(a.ch)).slice(0, 3);
        const opts = choices(shuffle([it, ...others]), (c) => dotsText(c.cells), (c) => spokenDots(c.cells), (c, b, wrap) => answered(wrap, b, c.ch === it.ch, it.ch, it.ch, [it.name, spokenDots(it.cells)], hint.used, { result, after }),
            (c) => cellsEl(c.cells, "md"));
        const hint = hintButton(opts, it.ch);
        stage.replaceChildren(el("p.quiz-q", { text: t("say.game.first"), "data-focus": "", tabIndex: -1 }), el("div.picture", { "aria-hidden": "true", text: face }), el("p.urdu.picture-word", { text: word }),
            el("div.row", {}, hint, el("button.ghost-btn", { onclick: ask }, icon("speaker"), el("span", { text: t("q.repeat") }))), opts);
        ask();
    },
    /** Writes a word letter by letter on the six dots. */
    spell(stage, { word, face }, { result, after, alive }) {
        const letters = [...word].map(item); let at = 0, cell = 0, slips = 0, hinted = false, over = false;
        const slots = letters.map((l) => el("span.slot.urdu", { text: l.ch })), msg = el("p.sign-dots", { role: "status" });
        const now = () => letters[at], ask = () => say({ k: "say.game.spell" }, word, now() ? now().name : null);
        const mark = () => slots.forEach((s, i) => { s.classList.toggle("done", i < at); s.classList.toggle("now", i === at); });
        const pad = dotPad({ layout: settings.keys, onChord: (p) => check(p), onChange: (p) => { const want = now() && now().cells[cell]; if (!over && want && (p.join() === want.join() || p.length >= want.length)) check(p); } });
        function check(p) {
            if (over) return;
            if (p.join() !== now().cells[cell].join()) {
                chime.bad(); vibrate(90); pad.set([]); slips++; msg.textContent = dotsText(now().cells);
                if (slips < 3) { say({ k: "say.q.tryagain" }, now().name, spokenDots(now().cells)); return; }
                over = true; pad.lock(); after(say({ k: "say.q.wrong" }, letters.map((l) => l.name), result(null, false)), 2600);
                return;
            }
            pad.set([]); msg.textContent = "";
            if (++cell < now().cells.length) { chime.tick(); return; }
            cell = 0; at++; mark();
            if (at < letters.length) { chime.tick(); vibrate(20); setTimeout(() => { if (alive() && !over) say(now().name); }, 150); return; }
            over = true; pad.lock(); chime.good(); vibrate([20, 40, 20]);
            after(say(praise(), word, result(null, slips === 0, hinted)), 900);
        }
        stage.replaceChildren(el("p.quiz-q", { text: t("say.game.spell"), "data-focus": "", tabIndex: -1 }), el("div.word-row", {}, el("span.picture", { "aria-hidden": "true", text: face }), el("div.slots", { dir: "rtl", role: "img", "aria-label": word }, slots)), pad.el, msg,
            el("div.row", {}, el("button.ghost-btn", { text: t("q.hint"), onclick: () => { if (over) return; hinted = true; msg.textContent = dotsText(now().cells); say(spokenDots(now().cells)); } }), el("button.ghost-btn", { onclick: ask }, icon("speaker"), el("span", { text: t("q.repeat") }))));
        mark(); ask();
    },
};

/** Memory: four letters and their four cells, face down. */
function playPairs() {
    const met = shuffle(LETTERS.filter((l) => known(l.ch) && l.cells.length === 1)), first = shuffle(LESSONS.slice(0, 2).flatMap((l) => l.signs)).map(item);
    const four = [...new Set([...met, ...first].map((l) => l.ch))].slice(0, 4).map(item);     // never one letter twice
    let open = [], tries = 0, found = 0, busy = false;
    const count = el("span.count", { text: t("game.tries", { n: 0 }) });
    const cards = shuffle(four.flatMap((it) => [{ it, dots: false }, { it, dots: true }])).map((c, i) => {
        const b = el("button.flip-card", { "aria-label": t("game.card", { n: i + 1 }), onclick: () => turn(c) }, el("span.flip-back", { "aria-hidden": "true", text: i + 1 }), el("span.flip-face", { "aria-hidden": "true" }, c.dots ? cellsEl(c.it.cells, "md") : el("span.urdu", { text: c.it.ch })));
        return Object.assign(c, { b, n: i + 1 });
    });
    const label = (c, up) => c.b.setAttribute("aria-label", up ? `${t("game.card", { n: c.n })}، ${c.dots ? dotsText(c.it.cells) : c.it.name}` : t("game.card", { n: c.n }));
    async function turn(c) {
        if (busy || c.done || open.includes(c)) { if (c.done || open.includes(c)) say(c.dots ? spokenDots(c.it.cells) : c.it.name); return; }
        c.b.classList.add("up"); label(c, true); open.push(c); chime.tick(); vibrate(10);
        const voice = say(c.dots ? spokenDots(c.it.cells) : c.it.name).catch(() => false);
        if (open.length < 2) return;
        busy = true; tries++; count.textContent = t("game.tries", { n: tries });
        const [a, z] = open, t0 = performance.now();
        await voice;
        if (a.it === z.it) {
            a.done = z.done = true; for (const x of open) x.b.classList.add("matched");
            open = []; found++; chime.good(); vibrate([15, 40, 15]); announce(t("say.game.pair"));
            await say({ k: "say.game.pair" }).catch(() => false); busy = false;
            if (found === 4 && c.b.isConnected) { const points = Math.max(10, 60 - 5 * tries); addPoints(points); finish(t("game.pairs"), { text: `${t("say.game.done")} ${t("game.tries", { n: tries })}، +${points} ${t("q.points")}`, lang: getLang() }, [], ...over(playPairs)); }
            return;
        }
        setTimeout(() => { for (const x of open) { x.b.classList.remove("up"); label(x, false); } open = []; busy = false; }, Math.max(300, 1100 - (performance.now() - t0)));
    }
    page(t("game.pairs"), el("div.row.between", {}, el("p.hint", { text: t("say.game.pairs") }), count), el("div.flip-grid", {}, cards.map((c) => c.b)));
    say({ k: "say.game.pairs" });
}

export function badges() {
    const strong = LETTERS.filter((l) => level(l.ch) === "strong").length, lessons = LESSONS.filter((l) => progress.lessons[l.id]).length;
    return [["lesson", "🌱", lessons > 0], ["game", "🎈", progress.games > 0], ["points", "⭐", progress.points >= 100], ["streak", "🔥", streak() >= 3], ["ten", "🧠", strong >= 10], ["all", "🏆", lessons === LESSONS.length]].map(([key, face, got]) => ({ key, face, got }));
}
