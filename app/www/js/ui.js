// Small helpers shared by every screen.
import { dotsEn, dotsUr } from "./content.js";
import { getLang, t, translate } from "./i18n.js";

export const $ = (id) => document.getElementById(id);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** el("button.chip", {onclick, ...}, children) */
export function el(spec, props = {}, ...kids) {
    const [tag, ...cls] = spec.split("."), e = document.createElement(tag || "div");
    if (cls.length) e.className = cls.join(" ");
    for (const [k, v] of Object.entries(props || {})) {
        if (v === null || v === undefined || v === false) continue;
        if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
        else if (k === "text") e.textContent = v;
        else if (k in e && !k.includes("-") && k !== "role" && k !== "dir" && k !== "lang") e[k] = v;
        else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
    return e;
}
export function icon(name, size = 20) {
    const s = document.createElement("span");
    s.className = "ico"; s.setAttribute("aria-hidden", "true");
    s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg>`;
    return s;
}
const ICONS = {
    speaker: '<path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    lessons: '<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h13"/>', quiz: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.4-3 4M12 17.5v.1"/>',
    keys: '<circle cx="8" cy="5" r="2.2" fill="currentColor"/><circle cx="8" cy="12" r="2.2" fill="currentColor"/><circle cx="8" cy="19" r="2.2"/><circle cx="16" cy="5" r="2.2"/><circle cx="16" cy="12" r="2.2"/><circle cx="16" cy="19" r="2.2"/>',
    chart: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.4" fill="currentColor"/><circle cx="9" cy="14" r="1.4" fill="currentColor"/><path d="M14 10h4M14 14h3"/>',
    games: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/>', save: '<path d="M12 3v12M7 11l5 5 5-5M4 20h16"/>',
    progress: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>', trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>', check: '<path d="m5 12 5 5L20 7"/>', torch: '<path d="M9 2h6v4l-2 3v11a1 1 0 0 1-2 0V9L9 6z"/>',
};
export function cellEl(pattern = [], size = "") {
    const e = el("div.bcell" + (size ? "." + size : ""), { "aria-hidden": "true" });
    for (let i = 1; i <= 6; i++) e.append(el("i" + (pattern.includes(i) ? ".on" : "")));
    return e;
}
export const cellsEl = (cells, size) => el("div.cells", { dir: "ltr" }, cells.map((p) => cellEl(p, size)));
export const dotsText = (cells) => (getLang() === "ur" ? dotsUr(cells) : dotsEn(cells));

export function toast(msg) {
    const e = $("toast");
    e.textContent = msg; e.classList.remove("hidden");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => e.classList.add("hidden"), 3200);
}
/** Text for TalkBack only; the app's own voice is separate. */
export function announce(msg) { const e = $("live"); e.textContent = ""; setTimeout(() => { e.textContent = msg; }, 60); }

// ---- layers (dialogs, camera, sub-pages) that the Back button closes ------
const layers = [];
const watchers = [];
export const onLayers = (fn) => watchers.push(fn);
const changed = () => watchers.forEach((fn) => fn());
export const hasLayer = () => layers.length > 0;
export function pushLayer(close) { const l = { close, focus: document.activeElement }; layers.push(l); changed(); return l; }
export function popLayer(l) {
    const i = layers.indexOf(l);
    if (i >= 0) layers.splice(i, 1);
    changed();
    if (l && l.focus && document.contains(l.focus)) l.focus.focus({ preventScroll: true });
}
/** Called by the phone's Back button; false when there is nothing to close. */
export function goBack() { const l = layers[layers.length - 1]; if (!l) return false; l.close(); return true; }

/** Opens a dialog element; everything behind it is hidden from TalkBack. */
export function openDialog(d, onClose) {
    d.classList.remove("hidden");
    $("app").inert = true;
    const focusables = () => $$("button, input, select, textarea, [tabindex]", d).filter((e) => !e.disabled && e.offsetParent);
    const close = () => { d.classList.add("hidden"); d.onkeydown = null; $("app").inert = $$("[data-dialog]").some((x) => !x.classList.contains("hidden")); popLayer(layer); if (onClose) onClose(); };
    const layer = pushLayer(close);
    d.onkeydown = (e) => {
        if (e.key !== "Tab") return;
        const f = focusables();
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    translate(d);
    const f = d.querySelector("[autofocus]") || focusables()[0];
    if (f) f.focus({ preventScroll: true });
    return close;
}
export function ask(message) {
    return new Promise((done) => {
        const d = $("askDialog");
        let result = false;
        $("askText").textContent = message;
        const close = openDialog(d, () => done(result));
        $("askYes").onclick = () => { result = true; close(); };
        $("askNo").onclick = close;
    });
}
export function radio(root, value, pick) {
    const buttons = $$("[data-v]", root);
    const set = (v) => buttons.forEach((b) => { const on = b.dataset.v === String(v); b.classList.toggle("active", on); b.setAttribute("aria-checked", on); });
    buttons.forEach((b) => { b.setAttribute("role", "radio"); b.onclick = () => { set(b.dataset.v); pick(b.dataset.v); }; });
    set(value);
    return set;
}
export { t };
