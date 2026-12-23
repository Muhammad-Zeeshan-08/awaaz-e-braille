// Bridge to the Android part of the app (android/.../AwaazPlugin.java).
// In a plain browser `native` is null and web features are used instead.
import { settings } from "./store.js";

const cap = window.Capacitor;
export const native = cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins ? cap.Plugins.Awaaz || null : null;
export const device = { screenReader: false, urduVoice: false, builtin: false };
export async function readDevice() {
    if (native) try { Object.assign(device, await native.info()); } catch { /* keep defaults */ }
    return device;
}

export function vibrate(p) { if (settings.vibrate) try { navigator.vibrate && navigator.vibrate(p); } catch { /* not supported */ } }

export async function shareText(text, title) {
    if (native) { await native.share({ text, title }); return true; }
    if (navigator.share) {
        try { await navigator.share({ title, text }); return true; } catch (e) { if (e.name === "AbortError") return true; }
    }
    return false;
}
/** Saves a file on this device (the Downloads folder). `blob` is the content. */
export async function saveToDevice(name, blob) {
    if (native) {
        const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });
        return (await native.saveFile({ name, mime: blob.type.split(";")[0], data })).saved !== false;
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
}
export async function copyText(text) {
    try { await navigator.clipboard.writeText(text); } catch {
        const a = document.createElement("textarea");
        a.value = text; document.body.append(a); a.select();
        const ok = document.execCommand("copy"); a.remove();
        if (!ok) throw new Error("copy");
    }
}
