// One voice for the whole app. Fixed Urdu sentences are recorded clips; any
// other text uses the phone's Urdu voice or the voice built into the app.
import { speakable } from "./content.js";
import { getLang, t } from "./i18n.js";
import { device, native } from "./platform.js";
import { settings } from "./store.js";

let index = {}, turn = 0, stopCurrent = null, resumeCtx = null;
let ready = Promise.resolve();
/** Speech waits for this; the screen does not. */
export const speakAfter = (p) => { ready = p; };
export async function loadClips() { try { index = await (await fetch("audio/index.json")).json(); } catch { index = {}; } }

// A phone's speaker sleeps between sounds and swallows the first moment of the
// next one. A sound far too quiet to hear keeps it awake while the app speaks.
let hum = null, heard = -1e9;
async function wake() {
    const c = ctx(), now = performance.now(), cold = now - heard > 4000;
    heard = now;
    if (!c) return;
    if (!hum) { hum = c.createOscillator(); const g = c.createGain(); g.gain.value = 0.0004; hum.frequency.value = 30; hum.connect(g); g.connect(c.destination); hum.start(); }
    clearTimeout(wake.off);
    wake.off = setTimeout(() => { if (hum) { hum.stop(); hum = null; } }, 15000);
    if (cold) await new Promise((r) => setTimeout(r, 250));
}

/** Tells the start screen that sound really came out, so it does not greet twice. */
const began = () => document.dispatchEvent(new Event("voicebegan"));

function playClip(file, rate) {
    return new Promise((done) => {
        const a = new Audio(file.startsWith("data:") ? file : "audio/" + file);
        a.playbackRate = rate; a.preservesPitch = true;
        const end = () => { heard = performance.now(); stopCurrent = null; done(); };
        a.onended = end; a.onerror = end;
        stopCurrent = () => { a.pause(); end(); };
        a.play().then(began, end);
    });
}
const webVoice = (lang) => (window.speechSynthesis ? speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang)) : null);

function webSpeak(text, lang, rate) {
    return new Promise((done, fail) => {
        const u = new SpeechSynthesisUtterance(text), v = webVoice(lang);
        if (v) u.voice = v;
        u.lang = lang === "ur" ? "ur-PK" : "en-US"; u.rate = rate;
        const guard = setTimeout(done, 4000 + text.length * 160 / rate);   // some browsers never report the end
        const end = () => { clearTimeout(guard); stopCurrent = null; done(); };
        u.onstart = began; u.onend = end; u.onerror = (e) => (e.error === "interrupted" || e.error === "canceled" ? end() : (clearTimeout(guard), fail(new Error(t("err.speech")))));
        stopCurrent = () => { speechSynthesis.cancel(); end(); };
        speechSynthesis.speak(u);
    });
}
/** Speech made by the web server (mobile/server.py), when it offers it. */
async function serverSpeak(text, rate, mine) {
    const at = document.body.dataset.tts;
    if (!at) return false;
    try {
        const r = await fetch(at, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
        if (!r.ok) return false;
        const { audio_base64: sound } = await r.json();
        if (mine === turn && sound) { await wake(); await playClip(sound, rate); }
        return true;
    } catch { return false; }
}
async function spell(text, rate, mine) {
    for (const ch of text) {
        if (mine !== turn) return;
        const it = index[SPELL[ch]];
        if (it) await playClip(it, rate); else if (/\s/.test(ch)) await new Promise((r) => setTimeout(r, 180));
    }
}
let SPELL = {};
export const setSpelling = (map) => { SPELL = map; };
export const canSpeakUrdu = () => !!(native || webVoice("ur") || document.body.dataset.tts);

async function one(part, mine) {
    const { text, lang } = part, rate = settings.speed;
    if (!text || !text.trim()) return;
    // A good Urdu voice on the phone speaks everything; otherwise the recorded clips.
    const phone = native && device.urduVoice && settings.voice !== "builtin";
    if (lang === "ur" && index[text] && !phone) { await wake(); return mine === turn ? playClip(index[text], rate) : undefined; }
    const words = lang === "ur" ? speakable(text) : text;
    if (!words.trim()) return;
    if (native) {
        stopCurrent = () => native.stop();
        await native.speak({ text: words, lang, rate, engine: settings.voice });
        stopCurrent = null;
        return;
    }
    if (lang === "ur" && !webVoice("ur")) { if (await serverSpeak(words, rate, mine) || mine !== turn) return; return spell(text, rate, mine); }
    return webSpeak(words, lang, rate);
}

export function stop() { turn++; const s = stopCurrent; stopCurrent = null; if (s) s(); }

/** Speaks parts one after another; anything already speaking stops first.
 *  A part is Urdu text, or {k: key} for a sentence in the app's language.
 *  Resolves true when it finished, false when something else interrupted. */
export async function say(...parts) {
    stop();
    const mine = turn;
    await ready;
    if (mine !== turn) return false;
    for (const p of parts.flat()) {
        if (!p) continue;
        const part = typeof p === "string" ? { text: p, lang: "ur" } : p.k ? { text: t(p.k), lang: getLang() } : p;
        await one(part, mine);
        if (mine !== turn) return false;
    }
    return true;
}
/** Like say, but only when the voice guide is on. */
export const guide = (...parts) => (settings.guide ? say(...parts).catch(() => false) : Promise.resolve(true));

// ---- short sounds ---------------------------------------------------------
function ctx() {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    resumeCtx ||= new C();
    if (resumeCtx.state === "suspended") resumeCtx.resume();
    return resumeCtx;
}
function tone(freq, at, len, pan = 0, type = "sine", vol = 0.22) {
    const c = ctx();
    if (!c) return;
    const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + at;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t0 + len);
    o.connect(g);
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(c.destination); } else g.connect(c.destination);
    o.start(t0); o.stop(t0 + len);
}
const PITCH = [784, 587, 440];
/** Each dot has its own sound: high to low = top to bottom, left/right ear = left/right column. */
export function dotSound(dot, at = 0) { if (settings.sounds) tone(PITCH[(dot - 1) % 3], at, 0.22, dot > 3 ? 0.8 : -0.8, dot > 3 ? "triangle" : "sine"); }
export const chime = {
    good: () => settings.sounds && [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.25)),
    bad: () => settings.sounds && [294, 233].forEach((f, i) => tone(f, i * 0.14, 0.3, 0, "triangle")),
    shutter: () => settings.sounds && [1200, 900].forEach((f, i) => tone(f, i * 0.05, 0.06, 0, "square", 0.1)),
    tick: () => settings.sounds && tone(660, 0, 0.08, 0, "sine", 0.1),
};
export const deviceHasPhoneVoice = () => (native ? device.urduVoice : !!webVoice("ur"));
