// Drives the installed debug app on an emulator or phone (adb must see it), in
// flight mode.  node tests/device.cjs SHOTS_DIR
const { execFileSync } = require("child_process"), fs = require("fs"), assert = require("assert");
const APP = "pk.awaazebraille.app", shots = process.argv[2] || "shots";
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8", maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => fs.writeFileSync(`${shots}/${n}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 1 << 26 }));
/** Just enough of the DevTools protocol; web views do not accept Playwright. */
async function connect(port) {
    const target = (await (await fetch(`http://localhost:${port}/json`)).json()).find((x) => x.type === "page"), ws = new WebSocket(target.webSocketDebuggerUrl), waiting = new Map(), errors = [];
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("cannot reach the web view")); });
    let seq = 0;
    const send = (method, params = {}) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
    ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } };
    await send("Runtime.enable");
    const evaluate = async (fn, ...args) => {
        const r = await send("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
    };
    const until = async (what, fn, ...args) => { for (let i = 0; i < 240; i++) { if (await evaluate(fn, ...args)) return; await sleep(250); } throw new Error("waited too long for " + what); };
    const isVisible = (q) => evaluate((q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0; }, q);
    const click = async (q) => { await until(q, (q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0; }, q); await evaluate((q) => document.querySelector(q).click(), q); };
    return { evaluate, until, isVisible, click, errors, close: () => ws.close() };
}
(async () => {
    fs.mkdirSync(shots, { recursive: true });
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable");
    adb("shell", "pm", "grant", APP, "android.permission.CAMERA");
    adb("shell", "am", "start", "-W", "-n", `${APP}/.MainActivity`);
    let pid = ""; for (let i = 0; i < 30 && !pid; i++) { await sleep(1000); try { pid = adb("shell", "pidof", APP).trim(); } catch { /* not yet */ } }
    await sleep(5000);
    adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
    const version = await (await fetch("http://localhost:9333/json/version")).json(); console.log("web view:", version.Browser);
    const p = await connect(9333);
    const step = async (name, fn) => { try { const r = await fn(); console.log("ok  ", name, r === undefined ? "" : JSON.stringify(r)); } catch (e) { process.exitCode = 1; console.log("FAIL", name, String(e.message).split("\n").slice(0, 4).join(" | ")); } shot(name.replace(/\W+/g, "-")); };
    await p.until("the app", () => document.body && "ready" in document.body.dataset);
    await step("opens in flight mode", async () => { await p.click("#welUr"); await p.click("#welSighted"); await sleep(800); assert(!(await p.isVisible("#welcome"))); });
    const info = await p.evaluate(() => Capacitor.Plugins.Awaaz.info()); console.log("phone:", JSON.stringify(info));
    await step("built-in Urdu voice speaks", async () => {
        const [first, second] = await p.evaluate(async () => {
            const V = Capacitor.Plugins.Awaaz, time = async (text) => { const t = performance.now(); await V.speak({ text, lang: "ur", rate: 1, engine: "builtin" }); return performance.now() - t; };
            return [await time("میرا نام محمد زیشان ہے۔"), await time("میں اردو بریل پڑھ رہا ہوں۔ یہ ایک آزمائش ہے۔")];
        });
        assert(info.builtin && first > 900 && second > 1500, `${first} ${second}`); return { firstMs: first | 0, secondMs: second | 0 };
    });
    await step("speech stops at once", async () => {
        const ms = await p.evaluate(async () => { const V = Capacitor.Plugins.Awaaz, s = V.speak({ text: "یہ ایک بہت لمبا جملہ ہے جو کافی دیر تک چلتا رہے گا۔ ".repeat(6), lang: "ur", rate: 1, engine: "builtin" }); await new Promise((r) => setTimeout(r, 2500)); const t = performance.now(); await V.stop(); await s; return performance.now() - t; });
        assert(ms < 1500, String(ms)); return { ms: ms | 0 };
    });
    await step("recorded clips play", async () => p.evaluate(() => new Promise(async (ok, no) => { const i = await (await fetch("audio/index.json")).json(), a = new Audio("audio/" + Object.values(i)[0]); a.onended = () => ok(a.duration); a.onerror = () => no(new Error("audio")); a.play().catch(no); })));
    await step("reads a sample page", async () => {
        const t = Date.now(); await p.click("#samples button"); await p.until("the result", () => document.querySelector("#scanResult:not(.hidden)") !== null);
        assert.equal(await p.evaluate(() => document.querySelectorAll(".tline").length), 4); return { ms: Date.now() - t };
    });
    await step("Back key returns to the start", async () => { adb("shell", "input", "keyevent", "4"); await sleep(1200); assert(await p.isVisible("#scanStart")); });
    await step("saves a file on the phone", async () => {
        const r = await p.evaluate(() => Capacitor.Plugins.Awaaz.saveFile({ name: "awaaz-test.txt", mime: "text/plain", data: btoa("braille") }));
        await sleep(1000); const files = adb("shell", "ls", "-R", "/sdcard/Download"); assert(r.saved !== false && files.includes("awaaz-test.txt"), files);
    });
    await step("light theme with dark status icons", async () => { await p.evaluate(() => Capacitor.Plugins.Awaaz.bars({ light: true })); await sleep(400); await p.evaluate(() => Capacitor.Plugins.Awaaz.bars({ light: false })); });
    await step("camera opens", async () => { await p.click("#cameraBtn"); await p.until("the camera picture", () => document.getElementById("camVideo").videoWidth > 0); const size = await p.evaluate(() => [camVideo.videoWidth, camVideo.videoHeight]); await sleep(4000); return size; });
    await step("Back key closes the camera", async () => { adb("shell", "input", "keyevent", "4"); await sleep(1200); assert(!(await p.isVisible("#camera"))); });
    await step("lesson opens", async () => { await p.click('[data-view="learn"]'); await p.click(".continue"); await sleep(1500); });
    await step("Back key leaves the lesson, not the app", async () => { adb("shell", "input", "keyevent", "4"); await sleep(1200); assert(await p.isVisible(".tiles")); });
    await step("start screen shows again after leaving with Back", async () => {
        const inFront = () => /mCurrentFocus.*pk\.awaazebraille/.test(adb("shell", "dumpsys", "window"));
        assert(inFront(), "not in front before Back");
        for (let i = 0; i < 4 && inFront(); i++) { adb("shell", "input", "keyevent", "4"); await sleep(1500); }
        assert(!inFront(), "Back did not leave the app");
        adb("shell", "am", "start", "-W", "-n", `${APP}/.MainActivity`); await sleep(2000); await p.until("the start screen", () => welStart.getClientRects().length > 0);
    });
    console.log(adb("logcat", "-d", "-v", "brief", "Awaaz:V", "sherpa-onnx:V", "AudioTrack:W", "AndroidRuntime:E", "libc:F", "*:S").split("\n").slice(-80).join("\n"));
    assert.deepEqual(p.errors, []);
    p.close();
    const log = adb("logcat", "-d", "-v", "brief"); assert(!/FATAL EXCEPTION/.test(log), "the app crashed");
    process.exit();
})().catch((e) => { console.error(e); try { shot("crash"); } catch { /* no device */ } console.log(adb("logcat", "-d", "-t", "150")); process.exit(1); });
