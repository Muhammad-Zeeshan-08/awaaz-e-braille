// The guided camera: live picture, spoken directions, automatic shutter.
import { engine } from "./engine/client.js";
import { CardCoach, Coach } from "./guide.js";
import { t } from "./i18n.js";
import { native, vibrate } from "./platform.js";
import { chime, guide, say, stop } from "./speech.js";
import { saveSettings, settings } from "./store.js";
import { $, ask, openDialog, toast } from "./ui.js";

const canvas = document.createElement("canvas");
function grab(video, maxSide) {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w) return null;
    const s = Math.min(1, maxSide / Math.max(w, h));
    canvas.width = Math.round(w * s); canvas.height = Math.round(h * s);
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.drawImage(video, 0, 0, canvas.width, canvas.height);
    return g.getImageData(0, 0, canvas.width, canvas.height);
}

/** Opens the camera. `onPhoto(ImageData)` gets the picture. In card mode the
 *  camera stays open and `onCard(card)` is called for each card shown. */
export async function openCamera({ card = false, onPhoto, onCard, onFallback }) {
    const video = $("camVideo"), hintEl = $("camHint"), torchBtn = $("camTorch"), autoBtn = $("camAuto");
    let stream = null, open = true, busy = false, torch = false, triedTorch = false, dark = 0, speaking = false;
    $("camResult").replaceChildren();
    $("camResult").classList.toggle("hidden", !card);
    $("camTip").classList.toggle("hidden", !card);
    hintEl.textContent = t(card ? "say.cam.cardstart" : "say.cam.start");
    video.classList.remove("good");
    const close = openDialog($("camera"), () => {
        open = false; stop();
        if (stream) stream.getTracks().forEach((k) => k.stop());
        video.srcObject = null;
        if (native) native.keepAwake({ on: false });
    });
    $("camClose").onclick = close;

    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
    } catch (e) {
        const denied = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
        close();
        if (denied && native) {
            guide({ k: "cam.denied" });
            if (await ask(t("cam.settings"))) native.openSettings().catch(() => {});
            return;
        }
        toast(t(denied ? "cam.denied" : "cam.none"));
        guide({ k: denied ? "cam.denied" : "cam.none" });
        if (onFallback) onFallback(denied);
        return;
    }
    if (!open) { stream.getTracks().forEach((k) => k.stop()); return; }
    video.srcObject = stream;
    if (native) native.keepAwake({ on: true });
    await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0], caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.focusMode && caps.focusMode.includes("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});

    async function setTorch(on) {
        try { await track.applyConstraints({ advanced: [{ torch: on }] }); torch = on; torchBtn.setAttribute("aria-pressed", on); return true; } catch { return false; }
    }
    torchBtn.classList.toggle("hidden", !caps.torch);
    torchBtn.setAttribute("aria-pressed", "false");
    torchBtn.onclick = () => { setTorch(!torch); vibrate(10); };
    const showAuto = () => autoBtn.setAttribute("aria-pressed", settings.autoShoot);
    autoBtn.classList.toggle("hidden", card);
    showAuto();
    autoBtn.onclick = () => { settings.autoShoot = !settings.autoShoot; saveSettings(); showAuto(); vibrate(10); };

    async function shoot() {
        if (busy || !open) return;
        busy = true;
        const photo = grab(video, 2400);
        if (!photo) { busy = false; return; }
        chime.shutter(); vibrate([20, 40, 20]);
        close();
        onPhoto(photo);
    }
    $("camShoot").classList.toggle("hidden", card);
    $("camShoot").onclick = shoot;

    const coach = card ? new CardCoach() : new Coach();
    const tell = async (key) => { speaking = true; await say({ k: key }).catch(() => false); speaking = false; };
    tell(card ? "say.cam.cardstart" : "say.cam.start");
    coach.at = performance.now() + 800;
    while (open) {
        await new Promise((r) => setTimeout(r, 260));
        if (!open || busy || document.hidden) continue;
        const frame = grab(video, card ? 900 : 1280);
        if (!frame) continue;
        let look;
        try { look = await engine(card ? "card" : "probe", frame, settings.grade); } catch { continue; }
        if (!open || busy) continue;
        if (look.light < 45 && caps.torch && !torch && !triedTorch && ++dark >= 2) {
            triedTorch = true;
            if (await setTorch(true)) { hintEl.textContent = t("say.cam.torch"); await tell("say.cam.torch"); continue; }
        }
        const c = coach.look(look, performance.now());
        if (card) {
            video.classList.toggle("good", !c.hint);
            if (c.hint) hintEl.textContent = t(c.hint);
            if (c.read) { hintEl.textContent = ""; vibrate([20, 40, 20]); await onCard(c.read); }
            else if (c.say && !speaking) tell(c.say);
            continue;
        }
        hintEl.textContent = t(c.hint);
        video.classList.toggle("good", c.good);
        if (c.good && !coach.wasGood) vibrate(30);
        coach.wasGood = c.good;
        if (c.shoot && settings.autoShoot) { await shoot(); continue; }
        if (c.say && !speaking) tell(c.say);
    }
}
