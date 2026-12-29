// Starts the app: settings, welcome, tabs.
import { LETTERS } from "./content.js";
import { warmUp } from "./engine/client.js";
import { initHistory, renderHistory } from "./history.js";
import { getLang, setLang, t } from "./i18n.js";
import { learnIsHome, renderHome, toHome } from "./learn.js";
import { device, native, readDevice, vibrate } from "./platform.js";
import { initScan, relabelScan, stopPlay } from "./scan.js";
import { canSpeakUrdu, deviceHasPhoneVoice, guide, loadClips, say, setSpelling, speakAfter, stop } from "./speech.js";
import { resetProgress, saveSettings, settings } from "./store.js";
import { $, $$, ask, cellEl, el, goBack, hasLayer, onLayers, openDialog, radio, toast } from "./ui.js";

const THEMES = ["night", "day", "sand", "sky", "forest", "strong"], LIGHT = ["day", "sand", "sky"];
function applyLook() {
    document.documentElement.dataset.theme = settings.theme;
    const bar = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(), light = LIGHT.includes(settings.theme);
    document.querySelector('meta[name="theme-color"]').content = bar;
    if (native) native.bars({ color: bar, light }).catch(() => {});
    document.documentElement.style.setProperty("--urdu-size", settings.size + "px");
}
let tab = "scan";
export function showTab(name, byUser = true) {
    if (byUser) { stopPlay(); stop(); }
    if (name === "learn" && tab === "learn" && !learnIsHome()) toHome();
    tab = name;
    $$(".tab").forEach((b) => { const on = b.dataset.view === name; b.classList.toggle("active", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
    if (name === "history") renderHistory();
    if (name === "learn" && learnIsHome()) renderHome();
    showBack();
    window.scrollTo(0, 0);
}
/** The Back button is there whenever there is somewhere to go back to. */
function showBack() { $("backBtn").classList.toggle("hidden", !hasLayer() && tab === "scan"); }
function changeLang(l) {
    settings.lang = l; saveSettings(); setLang(l);
    if (tab === "learn") toHome(); else if (learnIsHome()) renderHome();
    if (tab === "history") renderHistory();
    relabelScan();
}
function openSettings() {
    const d = $("settingsDialog");
    radio($("langPick"), settings.lang, (v) => { changeLang(v); note(); $$(".theme > span:last-child").forEach((s) => { s.textContent = t("theme." + s.parentElement.dataset.v); }); });
    radio($("voicePick"), settings.voice, (v) => { settings.voice = v; saveSettings(); say({ text: t("say.voice.test"), lang: getLang() }).catch(() => toast(t("err.speech"))); });
    const note = () => { $("voiceNote").textContent = native ? (device.urduVoice ? "" : t("set.voice.nophone")) : canSpeakUrdu() ? "" : t("set.voice.webnone"); };
    $("voiceRow").classList.toggle("hidden", !(native && deviceHasPhoneVoice()));
    note();
    $("themePick").replaceChildren(...THEMES.map((k) => el("button.theme", { "data-v": k, "data-theme": k }, el("span.theme-dots", { "aria-hidden": "true" }, el("i"), el("i"), el("i")), el("span", { text: t("theme." + k) }))));
    radio($("themePick"), settings.theme, (v) => { settings.theme = v; saveSettings(); applyLook(); });
    $("voiceGet").classList.toggle("hidden", !native || device.urduVoice);
    $("voiceGet").onclick = () => native.getVoice().catch(() => toast(t("err.speech")));
    for (const k of ["guide", "vibrate", "sounds"]) { $("set-" + k).checked = settings[k]; $("set-" + k).onchange = (e) => { settings[k] = e.target.checked; saveSettings(); applyLook(); }; }
    $("set-size").value = settings.size;
    $("set-size").oninput = (e) => { settings.size = +e.target.value; saveSettings(); applyLook(); };
    // Not the recorded clip: this must test the voice that reads pages.
    $("voiceTest").onclick = () => say({ text: getLang() === "ur" ? "السلام علیکم، بریل پڑھنا بہت آسان ہے۔" : t("say.voice.test"), lang: getLang() }).catch(() => toast(t("err.speech")));
    $("resetBtn").onclick = async () => { if (await ask(t("set.reset.confirm"))) { resetProgress(); renderHome(); toast(t("hist.deleted")); } };
    $("settingsClose").onclick = openDialog(d, stop);
}
function welcome(quiet) {
    const d = $("welcome");
    const close = openDialog(d, () => { if (!settings.welcomed) { settings.welcomed = true; saveSettings(); } });
    const step = (n) => { ["welHome", "welLang", "welWho"].forEach((id, i) => $(id).classList.toggle("hidden", i !== n)); $(["welStart", "welUr", "welBlind"][n]).focus(); };
    // The language is asked in both languages, so nobody has to see the screen to choose.
    const lines = [() => say({ k: "say.wel.back" }), () => say({ text: "خوش آمدید۔ اردو کے لیے اوپر والا بٹن دبائیں۔", lang: "ur" }, { text: "For English press the lower button.", lang: "en" }), () => say({ k: "say.wel.who" })];
    let at = 0;
    const speak = () => lines[at]().catch(() => {});
    const go = (n) => { at = n; step(n); speak(); };
    const who = () => go(2);
    $("welHear").onclick = speak; $("welHear").classList.toggle("hidden", !!native);      // only browsers hold the voice back
    $("welUr").onclick = () => { changeLang("ur"); who(); };
    $("welEn").onclick = () => { changeLang("en"); who(); };
    const finish = (blind) => {
        if (blind !== settings.blind && (blind || settings.theme === "strong")) settings.theme = blind ? "strong" : "night";
        Object.assign(settings, { guide: blind, blind, welcomed: true }); saveSettings(); applyLook(); vibrate(20); close();
        guide({ k: "say.wel.ready" }); $("cameraBtn").focus({ preventScroll: true });
    };
    $("welBlind").onclick = () => finish(true);
    $("welSighted").onclick = () => finish(false);
    $("welBack").onclick = () => go(1);
    $("welStart").onclick = () => { vibrate(20); close(); stop(); $("cameraBtn").focus({ preventScroll: true }); };
    $("welLearn").onclick = () => { vibrate(20); close(); showTab("learn"); };
    $("welChange").onclick = () => go(1);
    if (settings.welcomed) step(0); else { at = 1; step(1); }
    const wanted = !settings.welcomed || (settings.guide && !quiet);
    if (!wanted) return;
    if (native || !navigator.userActivation || navigator.userActivation.hasBeenActive) { speak(); return; }
    // An installed web app may speak at once. A plain browser tab can stay silent until it is
    // touched or a key is pressed: try now, and again then only if nothing was heard.
    let heard = false;
    document.addEventListener("voicebegan", () => { heard = true; }, { once: true });
    speak();
    const first = (e) => {
        if (e.type === "keydown" && ["Enter", " ", "Escape"].includes(e.key)) return off();      // these press a button, which speaks for itself
        off();
        if (!heard && !d.classList.contains("hidden") && !(e.target.closest && e.target.closest("button"))) speak();
    };
    const off = () => ["pointerup", "keydown"].forEach((k) => document.removeEventListener(k, first, true));
    ["pointerup", "keydown"].forEach((k) => document.addEventListener(k, first, true));
}
function hero() {
    const word = [..."آواز"].map((c) => LETTERS.find((l) => l.ch === c));
    $("heroCells").replaceChildren(...word.map((l) => { const s = document.createElement("span"); s.className = "hero-slot"; const c = document.createElement("span"); c.className = "urdu"; c.textContent = l.ch; s.append(cellEl(l.cells[0]), c); return s; }));
}

// Leaving with Back: the start screen is put up at once, so it is there on return.
window.appBack = () => goBack() || (tab !== "scan" ? (showTab("scan"), true) : (left = 0, welcome(true), false));
$("backBtn").onclick = () => { vibrate(8); window.appBack(); };
onLayers(showBack);
// The start screen comes back when the app was left with Back, or for a while.
let left = Infinity;
document.addEventListener("keydown", (e) => { if (e.key === "Escape") goBack(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { stopPlay(); stop(); if (left !== 0) left = Date.now(); return; }
    if (left === 0) guide({ k: "say.wel.back" });
    else if (Date.now() - left > 3 * 60e3 && !hasLayer()) welcome();
    left = Infinity;
    if (native) readDevice();                   // a voice may have been added meanwhile
});
document.addEventListener("click", (e) => { const l = e.target.closest("label.switch"); if (l) vibrate(8); });

setSpelling(Object.fromEntries(LETTERS.map((l) => [l.ch, l.name])));
setLang(settings.lang); applyLook(); hero();
initScan();
initHistory(() => showTab("scan"), () => showTab("history"));
$$(".tab").forEach((b) => { b.onclick = () => { vibrate(8); showTab(b.dataset.view); }; });
$("settingsBtn").onclick = openSettings;
renderHome();
speakAfter(Promise.all([loadClips(), readDevice()]));
welcome();
document.body.dataset.ready = "1";
setTimeout(warmUp, 300);
if (!native && "serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
