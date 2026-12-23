// The Read tab: choose or take a photo, read it, show and speak the result.
import { openCamera } from "./camera.js";
import { letterName, speakable } from "./content.js";
import { cancel, engine } from "./engine/client.js";
import { DATA, UNKNOWN, decodeLine } from "./engine/mapping.js";
import { t } from "./i18n.js";
import { copyText, native, saveToDevice, shareText, vibrate } from "./platform.js";
import { chime, guide, say, stop } from "./speech.js";
import { pages, saveSettings, settings } from "./store.js";
import { $, $$, announce, cellEl, dotsText, el, openDialog, popLayer, pushLayer, radio, toast } from "./ui.js";

const S = { page: null, cells: [], sel: -1, words: [], linked: true, playing: false, line: 0, fixing: false, layer: null, zoom: 1, leave: null };
const MAX_SIDE = 2400;

// ---- getting a picture ----------------------------------------------------
async function toImageData(blob) {
    const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" }).catch(() => createImageBitmap(blob));
    const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height);
}
export async function readFile(file) {
    if (!file) return;
    let img;
    try { img = await toImageData(file); } catch { toast(t("err.image")); guide({ k: "err.image" }); return; }
    readImage(img);
}
function toJpeg(image, max, quality) {
    const s = Math.min(1, max / Math.max(image.width, image.height)), a = document.createElement("canvas"), b = document.createElement("canvas");
    a.width = image.width; a.height = image.height; a.getContext("2d").putImageData(image, 0, 0);
    b.width = Math.round(image.width * s); b.height = Math.round(image.height * s);
    b.getContext("2d").drawImage(a, 0, 0, b.width, b.height);
    return b.toDataURL("image/jpeg", quality);
}

function show(part) {
    for (const p of ["scanStart", "scanWork", "scanResult"]) $(p).classList.toggle("hidden", p !== part);
    if (S.layer) { popLayer(S.layer); S.layer = null; }
    if (part === "scanWork") S.layer = pushLayer(() => { stop(); cancel(); show("scanStart"); });
    if (part === "scanResult") S.layer = pushLayer(() => { stopPlay(); stop(); show("scanStart"); const f = S.leave; S.leave = null; if (f) f(); });
    window.scrollTo(0, 0);
}

/** `turn` (degrees): read the photo that way round instead of deciding by itself. */
export async function readImage(img, turn) {
    stop();
    const again = turn !== undefined;
    // Kept so the page can be turned by hand and read again.
    const source = { image: new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), turn: turn || 0 };
    $("workImg").src = toJpeg(img, 900, 0.7);
    show("scanWork");
    announce(t("work.title"));
    guide({ k: "say.voice.wait" });
    let r;
    try { r = await engine("read", img, settings.grade, turn); } catch (e) {
        show("scanStart");
        if (e.name !== "AbortError") { toast(t("err.engine")); guide({ k: "err.engine" }); }
        return;
    }
    if (!r.cells.length && again) {
        // Nothing on this side up; keep the page open so it can be turned further.
        r.text = ""; toast(t("say.scan.none"));
    } else if (!r.cells.length) {
        show("scanStart"); chime.bad(); vibrate(120);
        toast(t("say.scan.none")); announce(t("say.scan.none")); say({ k: "say.scan.none" });
        return;
    }
    source.turn = again ? turn : r.turned;
    vibrate([30, 50, 30]); if (r.cells.length) chime.good();
    const page = { id: again && S.page ? S.page.id : Date.now(), grade: settings.grade, text: r.text, cells: r.cells, size: [r.w, r.h], doubt: r.quality < 0.4, turned: Math.abs(r.turned) > 5,
        photo: toJpeg(new ImageData(r.rgba, r.w, r.h), 1400, 0.75) };
    openPage(page, again ? S.leave : null);
    S.source = source;
    pages.put(page).catch(() => {});
    if (settings.autoSpeak) { if (page.doubt) await say({ k: "say.scan.doubt" }); play(0); } else guide({ k: "say.scan.done" });
}

// ---- the result -----------------------------------------------------------
/** Turns the photo a quarter to the right and reads it exactly that way. */
async function turnPage() {
    stopPlay();
    let src = S.source;
    if (!src) {
        // A saved page: only its photo is left.
        if (!S.page.photo) return;
        src = { image: await toImageData(await (await fetch(S.page.photo)).blob()), turn: 0 };
    }
    // Turning is counter-clockwise in the reader. Go on from the nearest right angle.
    await readImage(src.image, (((Math.round(src.turn / 90) * 90 - 90) % 360) + 360) % 360);
}
/** `leave`: where Back goes, when the page was not opened from this tab. */
export function openPage(page, leave = null) {
    stop();
    S.source = null; S.leave = leave;
    S.page = page; S.cells = page.cells || []; S.sel = -1; S.linked = !page.edited && S.cells.length > 0; S.line = 0;
    show("scanResult");
    renderAll();
    $("inspector").classList.add("hidden");
    setMode("text");
    $("textHead").focus({ preventScroll: true });
}
function renderAll() { renderStats(); renderPhoto(); renderText(); renderBraille(); renderPlayer(); }

function renderStats() {
    const lines = S.page.text.split("\n").filter(Boolean).length, unclear = S.linked ? S.cells.filter((c) => c.char === UNKNOWN).length : 0;
    const chip = (n, label) => el("span.stat", {}, el("b", { text: n }), " " + label);
    const parts = [chip(lines, t("res.lines")), chip(S.cells.length, t("res.cells"))];
    if (S.page.turned) parts.push(el("span.stat", { text: t("res.turned") }));
    if (S.linked) parts.push(unclear
        ? el("button.stat.warn", { onclick: nextUnclear }, el("b", { text: "⚠ " + unclear }), " " + t("res.unclear"))
        : el("span.stat.good", { text: "✓ " + t("res.allclear") }));
    $("stats").replaceChildren(...parts);
    $("doubt").classList.toggle("hidden", !S.page.doubt);
}
function nextUnclear() {
    const u = S.cells.map((c, i) => (c.char === UNKNOWN ? i : -1)).filter((i) => i >= 0);
    select(u.find((i) => i > S.sel) ?? u[0], true);
}

const NS = "http://www.w3.org/2000/svg";
function photoSvg() {
    if (!S.page.photo) return null;
    const [W, H] = S.page.size, mk = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    svg.append(mk("image", { href: S.page.photo, width: W, height: H }));
    if (S.linked) S.cells.forEach((c, i) => {
        const [x, y, w, h] = c.bbox;
        svg.append(mk("rect", { x, y, width: w, height: h, rx: Math.max(3, w * 0.15), class: "cellbox" + (c.char === UNKNOWN ? " unknown" : ""), "data-i": i }));
    });
    svg.addEventListener("click", (e) => {
        const m = svg.getScreenCTM().inverse(), px = m.a * e.clientX + m.e, py = m.d * e.clientY + m.f;
        let best = -1, bd = Infinity;
        S.cells.forEach((c, i) => { const [x, y, w, h] = c.bbox, d = Math.hypot(Math.max(x - px, 0, px - x - w), Math.max(y - py, 0, py - y - h)); if (d < bd) { bd = d; best = i; } });
        if (S.linked && best >= 0 && bd <= 1.5 * S.cells[best].bbox[2]) select(best, true);
    });
    return svg;
}
function renderPhoto() {
    const svg = photoSvg();
    $("photoStage").replaceChildren(svg || el("p.hint", { text: t("res.nophoto") }));
    $("zoomBtn").classList.toggle("hidden", !svg);
    $("photoStage").classList.toggle("hide-boxes", !$("showBoxes").checked);
}
const byLine = () => { const m = []; S.cells.forEach((c, i) => (m[c.line] ||= []).push(i)); return m; };

function renderText() {
    const view = $("textView");
    S.words = [];
    const word = (line, text, idx) => {
        const entry = { text, idx, line };
        const w = el("button.word", { onclick: () => { stopPlay(); mark(entry); say(text.replaceAll(UNKNOWN, "")); if (idx.length) highlight(idx); } },
            idx.length ? idx.filter((i) => S.cells[i].char).map((i) => el("span" + (S.cells[i].char === UNKNOWN ? ".unknown" : ""), { text: S.cells[i].char, "data-i": i })) : text);
        entry.el = w; S.words.push(entry);
        return w;
    };
    const rows = S.linked
        ? byLine().map((idx, line) => {
            const out = []; let cur = [];
            const flush = () => { const s = cur.map((i) => S.cells[i].char).join(""); if (s) out.push(word(line, s, cur), " "); cur = []; };
            idx.forEach((i, k) => { if (k && S.cells[i].spaceBefore) flush(); cur.push(i); });
            flush();
            return out;
        })
        : S.page.text.split("\n").filter((l) => l.trim()).map((l, line) => l.split(/\s+/).filter(Boolean).flatMap((w) => [word(line, w, []), " "]));
    view.replaceChildren(...rows.map((r) => el("p.tline", {}, r)));
}
function renderBraille() {
    if (!S.linked) { $("brailleView").replaceChildren(el("p.hint", { text: t("res.nobraille") })); return; }
    $("brailleView").replaceChildren(...byLine().map((idx, n) => el("div.bline", {}, el("span.bline-num", { text: t("res.line", { n: n + 1 }) }),
        idx.flatMap((i, k) => {
            const c = S.cells[i];
            return [k && c.spaceBefore ? el("span.bgap") : null, el("button.bslot" + (c.char === UNKNOWN ? ".unknown" : ""), { "data-i": i, "aria-label": describe(c), onclick: () => select(i) },
                cellEl(c.pattern, "sm"), el("span.bslot-ch.urdu", { text: c.char || (c.pattern.join("-") === DATA.numberSign ? "#" : "·") }))];
        }))));
}
function describe(c) {
    const k = c.pattern.join("-");
    const what = k === DATA.numberSign && !c.char ? t("cell.number") : c.char === UNKNOWN ? t("cell.unknown") : c.char ? letterName(c.char) : k === "6" ? t("cell.silent") : t("cell.part");
    return `${what}، ${c.pattern.length ? dotsText([c.pattern]) : t("keys.none")}`;
}
let mode = "text";
function setMode(m) {
    mode = m;
    $("textView").classList.toggle("hidden", m !== "text"); $("brailleView").classList.toggle("hidden", m !== "braille"); $("editView").classList.toggle("hidden", m !== "edit");
    pickMode(m === "edit" ? "text" : m);
}
let pickMode = () => {};

// ---- one cell -------------------------------------------------------------
function highlight(idx) {
    $$(".cellbox.word").forEach((r) => r.classList.remove("word"));
    idx.forEach((i) => $$(`.cellbox[data-i="${i}"]`).forEach((r) => r.classList.add("word")));
}
function mark(entry) { $$(".word.active").forEach((w) => w.classList.remove("active")); if (entry) entry.el.classList.add("active"); }
function select(i, speak = false) {
    if (i === undefined || i < 0 || i >= S.cells.length) return;
    S.sel = i;
    $$(".sel").forEach((e) => e.classList.remove("sel"));
    $$(`[data-i="${i}"]`).forEach((e) => e.classList.add("sel"));
    const w = S.words.find((x) => x.idx.includes(i));
    mark(w); if (w) highlight(w.idx);
    renderInspector();
    vibrate(8);
    if (speak || settings.guide) hearCell();
}
function renderInspector() {
    const c = S.cells[S.sel], mine = byLine()[c.line];
    $("inspector").classList.remove("hidden");
    $("inspCell").replaceChildren(...[1, 2, 3, 4, 5, 6].map((d) => el("button.fixdot" + (c.pattern.includes(d) ? ".on" : ""), {
        disabled: !S.fixing, "aria-pressed": String(c.pattern.includes(d)), "aria-label": t("keys.dot", { n: d }), onclick: () => fixDot(d), text: S.fixing ? d : "" })));
    $("inspCell").classList.toggle("fixing", S.fixing);
    $("inspChar").textContent = c.char || "·";
    $("inspInfo").textContent = describe(c);
    $("inspPos").textContent = S.fixing ? t("cell.fixhint") : t("cell.pos", { l: c.line + 1, c: mine.indexOf(S.sel) + 1, n: mine.length });
    $("fixBtn").textContent = t(S.fixing ? "cell.fixdone" : "cell.fix");
    $("prevCell").disabled = S.sel === 0; $("nextCell").disabled = S.sel === S.cells.length - 1;
}
function hearCell() {
    const c = S.cells[S.sel];
    if (!c) return;
    stopPlay();
    say(c.char && c.char !== UNKNOWN ? letterName(c.char) : null, c.char === UNKNOWN ? { k: "cell.unknown" } : null, c.pattern.length ? dotsText([c.pattern]) === "" ? null : { text: dotsText([c.pattern]), lang: settings.lang } : null);
}
function fixDot(d) {
    const c = S.cells[S.sel], p = new Set(c.pattern);
    p.has(d) ? p.delete(d) : p.add(d);
    c.pattern = [...p].sort((a, b) => a - b);
    byLine().forEach((idx) => { const chars = decodeLine(idx.map((i) => S.cells[i]), S.page.grade); idx.forEach((i, k) => { S.cells[i].char = S.cells[i].pattern.length ? chars[k] : ""; }); });
    S.page.text = byLine().map((idx) => idx.map((i, k) => (k && S.cells[i].spaceBefore ? " " : "") + S.cells[i].char).join("").trim()).join("\n");
    const focus = d;
    renderAll(); select(S.sel);
    $$(".fixdot")[focus - 1].focus({ preventScroll: true });
    pages.put(S.page).catch(() => {});
}

// ---- reading aloud, line by line -----------------------------------------
const lines = () => [...new Set(S.words.map((w) => w.line))].map((n) => S.words.filter((w) => w.line === n));
function renderPlayer() {
    const all = lines();
    $("playLabel").textContent = t(S.playing ? "res.stop" : "res.play");
    $("playBtn").setAttribute("aria-label", t(S.playing ? "res.stop" : "res.play"));
    $("playBtn").classList.toggle("playing", S.playing);
    $("playIcon").classList.toggle("hidden", S.playing); $("stopIcon").classList.toggle("hidden", !S.playing);
    $("playLine").textContent = all.length ? `${t("res.line", { n: Math.min(S.line + 1, all.length) })} / ${all.length}` : "";
    $("playBar").style.width = all.length ? `${(100 * (S.line + (S.playing ? 1 : 0))) / all.length}%` : "0";
}
function clearReading() { $$(".reading").forEach((e) => e.classList.remove("reading")); }
export function stopPlay() { if (S.playing) { S.playing = false; stop(); clearReading(); renderPlayer(); } }
async function play(from, only = false) {
    const all = lines();
    if (!all.length) return;
    stop();
    S.playing = true;
    const token = (play.token = {});
    for (S.line = Math.max(0, Math.min(from, all.length - 1)); S.line < all.length; S.line++) {
        const row = all[S.line], text = row.map((w) => w.text.replaceAll(UNKNOWN, "")).join(" ");
        renderPlayer(); clearReading();
        const p = row[0].el.parentElement;
        p.classList.add("reading");
        row.forEach((w) => w.idx.forEach((i) => $$(`.cellbox[data-i="${i}"]`).forEach((r) => r.classList.add("reading"))));
        p.scrollIntoView({ block: "nearest", behavior: "smooth" });
        let done = false;
        try { done = await say(text); } catch (e) { toast(t("err.speech")); }
        if (play.token !== token) return;
        if (!done || only || !S.playing) break;
    }
    S.playing = false;
    if (S.line >= all.length) S.line = 0;
    clearReading(); renderPlayer();
}

async function saveFile() {
    const name = `awaaz-e-braille-${S.page.id}.txt`;
    try { if (await saveToDevice(name, new Blob([S.page.text], { type: "text/plain;charset=utf-8" }))) { toast(t("file.saved", { f: name })); announce(t("file.saved", { f: name })); } } catch { toast(t("file.failed")); }
}
function openZoom() {
    const svg = photoSvg();
    if (!svg) return;
    $("zoomStage").replaceChildren(svg);
    $("zoomStage").classList.toggle("hide-boxes", !$("showBoxes").checked);
    S.zoom = window.innerWidth < 700 ? 2 : 1;
    const apply = () => { $("zoomStage").style.width = `${S.zoom * 100}%`; $("zoomLevel").textContent = `${S.zoom}×`; };
    apply();
    $("zoomIn").onclick = () => { S.zoom = Math.min(6, S.zoom + 1); apply(); };
    $("zoomOut").onclick = () => { S.zoom = Math.max(1, S.zoom - 1); apply(); };
    $("zoomClose").onclick = openDialog($("zoomDialog"));
}

const SAMPLES = [["sample.alphabet", "alphabet", 1], ["sample.title", "title", 1], ["sample.g2", "grade2", 2]];
export function startCamera() {
    openCamera({ onPhoto: readImage, onFallback: (denied) => { if (!denied) $("phoneCam").click(); } });
}
export function initScan() {
    $("cameraBtn").onclick = startCamera;
    $("galleryBtn").onclick = () => $("galleryInput").click();
    $("phoneCamBtn").onclick = () => $("phoneCam").click();
    for (const id of ["galleryInput", "phoneCam"]) $(id).onchange = (e) => { readFile(e.target.files[0]); e.target.value = ""; };
    const setGrade = radio($("gradePick"), settings.grade, (v) => { settings.grade = +v; saveSettings(); });
    $("autoSpeak").checked = settings.autoSpeak;
    $("autoSpeak").onchange = (e) => { settings.autoSpeak = e.target.checked; saveSettings(); };
    $("samples").replaceChildren(...SAMPLES.map(([label, file, grade]) => el("button.chip", { "data-t": label, text: t(label), onclick: async () => {
        settings.grade = grade; saveSettings(); setGrade(grade);
        try { readFile(await (await fetch(`samples/${file}.jpg`)).blob()); } catch { toast(t("err.image")); }
    } })));
    $("cancelWork").onclick = () => { stop(); cancel(); show("scanStart"); };
    $("turnBtn").onclick = turnPage;
    $("newScan").onclick = () => { stopPlay(); stop(); S.leave = null; show("scanStart"); $("cameraBtn").focus({ preventScroll: true }); };
    $("showBoxes").onchange = renderPhoto;
    $("zoomBtn").onclick = openZoom;
    pickMode = radio($("viewPick"), "text", setMode);
    $("editBtn").onclick = () => { stopPlay(); setMode("edit"); $("editArea").value = S.page.text; $("editArea").focus(); };
    $("editCancel").onclick = () => setMode("text");
    $("editSave").onclick = () => {
        const v = $("editArea").value.trim();
        if (!v) return;
        if (v !== S.page.text) { Object.assign(S.page, { text: v, edited: true, doubt: false }); S.linked = false; $("inspector").classList.add("hidden"); pages.put(S.page).catch(() => {}); renderAll(); toast(t("res.corrected")); }
        setMode("text"); play(0);
    };
    $("prevCell").onclick = () => select(S.sel - 1, true);
    $("nextCell").onclick = () => select(S.sel + 1, true);
    $("inspHear").onclick = hearCell;
    $("fixBtn").onclick = () => { S.fixing = !S.fixing; renderInspector(); };
    $("playBtn").onclick = () => { vibrate(10); S.playing ? stopPlay() : play(S.line); };
    $("prevLine").onclick = () => play(S.line - 1, true);
    $("nextLine").onclick = () => play(S.line + 1, true);
    radio($("speedPick"), settings.speed, (v) => { settings.speed = +v; saveSettings(); if (S.playing) play(S.line); });
    $("copyBtn").onclick = () => copyText(S.page.text).then(() => { toast(t("res.copied")); announce(t("res.copied")); }).catch(() => toast(t("err.share")));
    $("shareBtn").onclick = async () => { try { if (!(await shareText(S.page.text, t("app.name")))) { await copyText(S.page.text); toast(t("res.copied")); } } catch { toast(t("err.share")); } };
    $("audioBtn").classList.toggle("hidden", !native);
    $("audioBtn").onclick = async () => { try { stopPlay(); toast(t("say.voice.wait")); await native.shareAudio({ text: speakable(S.page.text), rate: settings.speed }); } catch { toast(t("err.speech")); } };
    $("fileBtn").onclick = saveFile;
}
export const relabelScan = () => { if (S.page && !$("scanResult").classList.contains("hidden")) { renderAll(); if (S.sel >= 0) renderInspector(); } };
