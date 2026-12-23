// The Saved tab.
import { t } from "./i18n.js";
import { openPage } from "./scan.js";
import { pages } from "./store.js";
import { $, announce, ask, cellEl, el, icon, toast } from "./ui.js";

let go = () => {}, goBackHere = () => {};
export function initHistory(openScanTab, openThisTab) {
    go = openScanTab; goBackHere = openThisTab;
    $("histSearch").oninput = renderHistory;
    $("histClear").onclick = async () => { if (await ask(t("hist.confirm"))) { await pages.clear(); renderHistory(); toast(t("hist.deleted")); announce(t("hist.deleted")); } };
}
export async function renderHistory() {
    const q = $("histSearch").value.trim();
    let all = [];
    try { all = await pages.all(); } catch { /* storage blocked: show an empty list */ }
    $("histClear").classList.toggle("hidden", !all.length); $("histSearch").classList.toggle("hidden", !all.length);
    const list = all.filter((p) => !q || p.text.includes(q));
    if (!list.length) { $("histList").replaceChildren(el("div.empty", {}, cellEl([1, 2, 4], "lg"), el("p", { text: t(q ? "hist.nomatch" : "hist.empty") }))); return; }
    $("histList").replaceChildren(...list.map((p) => {
        const d = new Date(p.id), when = `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
        return el("div.h-item", {}, el("button.h-open", { onclick: () => { go(); openPage(p, goBackHere); } }, p.photo ? el("img.h-thumb", { src: p.photo, alt: "" }) : null,
            el("span.h-body", {}, el("span.h-text.urdu", { text: p.text.replace(/\n/g, " · ") }), el("span.h-meta", { text: `\u2066${when}\u2069 · ${t(p.grade === 2 ? "scan.g2" : "scan.g1")}${p.edited ? " · " + t("res.edited") : ""}` }))),
            el("button.icon-btn", { "aria-label": `${t("hist.del")}: ${p.text.slice(0, 20)}`, onclick: async () => { await pages.del(p.id); renderHistory(); toast(t("hist.deleted")); announce(t("hist.deleted")); } }, icon("trash")));
    }));
}
