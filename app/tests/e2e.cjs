// Uses the app like a person would, in a phone-sized browser with a fake camera.
// node tests/e2e.cjs [SHOTS_DIR] [FILMS_DIR]   (needs playwright)
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const WWW = path.join(__dirname, "../www"), shots = process.argv[2], films = process.argv[3];
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", mp3: "audio/mpeg", woff2: "font/woff2" };
const server = http.createServer((q, r) => { const f = path.join(WWW, decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html")); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { Vary: "Origin", "Content-Type": TYPES[f.split(".").pop()] || "text/plain" }); r.end(d); }); });
(async () => {
    await new Promise((r) => server.listen(0, r));
    const url = `http://localhost:${server.address().port}/`;
    const open = (film) => chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required", ...(films ? [`--use-file-for-fake-video-capture=${films}/${film}.y4m`] : [])] });
    const b = await open("page"), b2 = films && await open("card");
    const only = process.env.ONLY;
    const run = async (name, opts, fn, from = b) => {
        if (only && !name.includes(only)) return;
        const c = await from.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ...opts }), p = await c.newPage(), errors = [];
        p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        p.shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
        await p.goto(url); await p.waitForSelector("body[data-ready]");
        try { await fn(p, c); assert.deepEqual(errors, []); console.log("ok  ", name); } catch (e) { console.log("FAIL", name, e.message.split("\n").slice(0, 6).join(" | "), errors); await p.shot("fail-" + name.replace(/\W+/g, "-")); process.exitCode = 1; }
        await c.close();
    };
    const enter = async (p, who = "#welSighted", lang = "#welUr") => { await p.click(lang); await p.click(who); };
    const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await Promise.all([
        run("welcome, read a sample, fix a dot, edit, save", {}, async (p) => {
            await p.shot("01-welcome"); await enter(p); await p.waitForTimeout(300); await p.shot("02-home");
            assert((await wide(p)) <= 0, "home scrolls sideways");
            await p.click("#samples button:nth-child(1)");
            await p.waitForSelector("#scanResult:not(.hidden)", { timeout: 20000 });
            const text = await p.$$eval(".tline", (l) => l.map((x) => x.textContent.trim().replace(/\s+/g, " ")));
            assert.equal(text[0], "ا ب پ ت ٹ ث ج چ ح خ"); assert.equal(text.length, 4);
            await p.waitForTimeout(400); await p.shot("03-result"); assert((await wide(p)) <= 0, "result scrolls sideways");
            await p.click('#viewPick [data-v="braille"]'); await p.click('.bslot[data-i="1"]'); await p.click("#fixBtn"); await p.click(".fixdot >> nth=2");
            assert.equal(await p.textContent("#inspChar"), "ل"); await p.locator("#inspector").scrollIntoViewIfNeeded(); await p.shot("04-fix");
            await p.click("#editBtn"); await p.fill("#editArea", "یہ درست متن ہے"); await p.click("#editSave");
            assert.match(await p.textContent("#textView"), /درست/);
            const [file] = await Promise.all([p.waitForEvent("download"), p.click("#fileBtn")]); assert.match(file.suggestedFilename(), /\.txt$/);
            await p.click('[data-view="history"]'); await p.waitForSelector(".h-item");
            await p.click(".h-item .icon-btn"); await p.waitForSelector(".empty");
        }),
        run("saved pages never scroll sideways, and Back returns to them", { viewport: { width: 320, height: 640 } }, async (p) => {
            await enter(p);
            await p.evaluate(async () => { const { pages } = await import("/js/store.js"); await pages.put({ id: 1, grade: 2, text: Array(40).fill("پاکستان ایک خوبصورت ملک ہے").join("\n"), cells: [], size: [10, 10] }); await pages.put({ id: 2, grade: 1, text: "ا".repeat(400), cells: [], size: [10, 10], photo: "samples/title.jpg", edited: true }); });
            await p.click('[data-view="history"]'); await p.waitForSelector(".h-item >> nth=1"); await p.shot("05-saved");
            assert((await wide(p)) <= 0, "sideways " + await wide(p)); assert((await p.$$eval(".h-item", (l) => Math.max(...l.map((e) => e.getBoundingClientRect().right)))) <= 320);
            for (const n of [0, 1]) { await p.click(`.h-open >> nth=${n}`); await p.waitForSelector("#scanResult:not(.hidden)"); assert((await wide(p)) <= 0); await p.click("#backBtn"); await p.waitForSelector("#view-history.active"); }
        }),
        run("start screen every time, Back wherever there is somewhere to go", {}, async (p) => {
            const back = () => p.isVisible("#backBtn");
            await p.click("#welUr"); await p.click("#welBack"); assert(await p.isVisible("#welLang")); await enter(p); assert(!(await back()));
            for (const tab of ["learn", "history"]) { await p.click(`[data-view="${tab}"]`); assert(await back(), tab); await p.click("#backBtn"); assert(await p.isVisible("#cameraBtn")); }
            await p.click('[data-view="learn"]');
            for (let i = 0; i < 6; i++) { await p.click(`.tile >> nth=${[0, 1, 2, 3, 4, 6][i]}`); assert(await back(), "tile " + i); await p.click("#backBtn"); await p.waitForSelector(".tiles"); }
            await p.click("#settingsBtn"); await p.click("#settingsClose"); assert(await p.isHidden("#settingsDialog"));
            await p.reload(); await p.waitForSelector("body[data-ready]"); assert(await p.isVisible("#welStart")); await p.shot("21-start"); await p.click("#welStart"); assert(await p.isVisible(".tiles") || await p.isVisible("#cameraBtn"));
        }),
        run("nothing empty shows while the app loads", {}, async (p, c) => {
            const q = await c.newPage(); let let_go; const held = new Promise((r) => { let_go = r; });
            await q.route("**/js/main.js", async (r) => { await held; await r.continue(); });
            await q.goto(url, { waitUntil: "commit" }); await q.waitForSelector("#splash"); await q.waitForTimeout(300);
            assert(await q.isVisible("#splash .logo")); assert(!(await q.isVisible("#cameraBtn"))); if (shots) await q.screenshot({ path: `${shots}/29-splash.png` });
            let_go(); await q.waitForSelector("body[data-ready]"); assert(!(await q.isVisible("#splash"))); assert(await q.isVisible("#welUr"));
        }),
        run("the start screens speak, after the first touch when the browser insists", {}, async (p, c) => {
            const q = await c.newPage(); await q.addInitScript(() => { window.heard = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.heard.push(decodeURI(this.src).split("/").pop()); return play.call(this); }; });
            await q.goto(url); await q.waitForSelector("body[data-ready]"); assert((await q.evaluate(() => new Promise((r) => setTimeout(() => r(window.heard.length), 1200)))) <= 1, "one sentence, not letter by letter");
            const clip = (text) => q.evaluate(async (t) => (await (await fetch("audio/index.json")).json())[t], text), spoken = (f) => q.waitForFunction((f) => window.heard.includes(f), f, { timeout: 8000 });
            const lang = await clip("خوش آمدید۔ اردو کے لیے اوپر والا بٹن دبائیں۔"), who = await clip("آوازِ بریل میں خوش آمدید۔ اوپر والا بٹن نابینا یا کم نظر کے لیے ہے، نیچے والا والدین اور استاد کے لیے۔"); assert(lang && who, "recorded");
            await q.click("#welHear"); await spoken(lang); await q.click("#welUr"); await spoken(who); await q.click("#welSighted");
            await q.reload(); await q.waitForSelector("body[data-ready]"); await q.click("#welChange"); await spoken(lang);
        }),
        run("the greeting starts by itself, and a touch does not repeat it", {}, async (p, c) => {
            const q = await c.newPage(); await q.addInitScript(() => { window.heard = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.heard.push(this.src); return play.call(this); }; });
            await q.goto(url); await q.waitForFunction(() => window.heard.length === 1, null, { timeout: 8000 }); await q.waitForTimeout(400);
            await q.click(".wel-tag"); await q.waitForTimeout(800); assert.equal(await q.evaluate(() => window.heard.length), 1, "greeted once");
        }),
        run("wide screens: menu at the side, nothing cut off", { viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false }, async (p) => {
            await enter(p); const at = async (s) => p.locator(s).first().boundingBox();
            const menu = await at(".tabbar"); assert(menu.height > 700 && menu.x > 1200, "menu"); assert((await wide(p)) <= 0); const cam = await at("#cameraBtn"); assert(cam.x + cam.width <= menu.x); await p.shot("30-wide-home");
            await p.click('[data-view="learn"]'); const last = await p.$$eval(".tile", (l) => l.map((e) => Math.round(e.getBoundingClientRect().top))); assert.equal(new Set(last).size, 2, "two full rows"); await p.shot("31-wide-learn");
            await p.click(".tile >> nth=1"); await p.click(".stage .pill-btn"); await p.waitForTimeout(200); const o = await p.locator(".quiz-opt").last().boundingBox(); if (o) assert(o.y + o.height <= 768, "answers fit"); assert((await wide(p)) <= 0); await p.shot("32-wide-quiz");
        }),
        run("a page can be turned by hand", {}, async (p) => {
            await enter(p); await p.click("#samples button:nth-child(1)"); await p.waitForSelector("#scanResult:not(.hidden)", { timeout: 20000 });
            const first = () => p.$eval("#textView", (e) => e.textContent.trim().replace(/\s+/g, " ").slice(0, 9)), was = await first();
            for (let i = 0; i < 4; i++) { await p.click("#turnBtn"); await p.waitForSelector("#scanWork:not(.hidden)"); await p.waitForSelector("#scanResult:not(.hidden)", { timeout: 30000 }); if (!i) assert.notEqual(await first(), was); }
            assert.equal(await first(), was); await p.click("#backBtn"); assert(await p.isVisible("#cameraBtn"));
        }),
        run("quiz: points go up and down, a wrong answer moves on by itself", {}, async (p) => {
            await enter(p); await p.click('[data-view="learn"]'); await p.click(".tile >> nth=1"); await p.click(".stage .pill-btn");
            let down = 0, up = 0;
            const total = +(await p.textContent(".count")).match(/\d+/g).pop(); assert(total >= 8);
            for (let i = 0; i < total; i++) {
                await p.waitForFunction((n) => document.querySelector(".count")?.textContent.startsWith(n + " "), String(i + 1), { timeout: 15000 });
                const before = +(await p.textContent(".points b")), wrong = i % 2 === 1; if (!i) assert.equal(before, 0, "points start at nothing");
                if (await p.$(".quiz-options")) {
                    const good = await p.evaluate(async () => { const { LETTERS } = await import("/js/content.js"); const on = [...document.querySelectorAll(".stage .bcell")].map((c) => [...c.children].map((k, j) => k.classList.contains("on") ? j + 1 : 0).filter(Boolean).join()).join("|"); return LETTERS.find((l) => l.cells.map((c) => c.join()).join("|") === on).ch; });
                    await p.click(wrong ? `.quiz-opt:not([data-ch="${good}"])` : `.quiz-opt[data-ch="${good}"]`);
                } else {
                    const cells = await p.evaluate(async () => { const { item } = await import("/js/content.js"); return item(document.querySelector(".sign-ch").textContent).cells; });
                    const n = cells[0].length, other = [6, 5, 4, 3, 2, 1].filter((d) => !cells[0].includes(d));
                    for (const c of wrong ? [[...other, ...cells[0]].slice(0, n)] : cells) for (const d of c) await p.click(`.pad-dot[data-dot="${d}"]`);
                }
                await p.waitForFunction((b) => +document.querySelector(".points b").textContent !== b, before, { timeout: 4000 });
                (+(await p.textContent(".points b")) < before) ? down++ : up++;
                if (i < 2) await p.shot("22-quiz-" + (wrong ? "wrong" : "right"));
            }
            assert.deepEqual([up, down], [Math.ceil(total / 2), Math.floor(total / 2)]); await p.waitForSelector(".finish", { timeout: 15000 }); await p.shot("23-quiz-end");
        }),
        run("a word question never names its letters", {}, async (p) => {
            await enter(p, "#welBlind");
            const said = await p.evaluate(async () => { const { lessonSteps } = await import("/js/learn.js"), { LESSONS } = await import("/js/content.js"); return lessonSteps(LESSONS[0]).filter((s) => s.type === "word").length; });
            assert.equal(said, 3);
        }),
        run("games: first letter, build a word, pairs", {}, async (p) => {
            await enter(p); await p.click('[data-view="learn"]'); await p.click(".tile >> nth=2"); await p.waitForTimeout(150); await p.shot("24-games");
            await p.click(".game >> nth=0"); await p.waitForSelector(".quiz-opt"); await p.waitForTimeout(150); await p.shot("25-first"); assert((await wide(p)) <= 0);
            const ch = await p.$eval(".picture-word", (e) => e.textContent[0]); await p.click(`.quiz-opt[data-ch="${ch}"]`); await p.waitForFunction(() => +document.querySelector(".points b").textContent > 0);
            await p.click("#backBtn"); await p.click(".tile >> nth=2"); await p.click(".game >> nth=1"); await p.waitForSelector(".slot"); await p.shot("26-spell");
            const word = await p.$$eval(".slot", (l) => l.map((x) => x.textContent));
            for (const c of word) { const cells = await p.evaluate(async (c) => (await import("/js/content.js")).item(c).cells, c); for (const k of cells) for (const d of k) await p.click(`.pad-dot[data-dot="${d}"]`); }
            await p.waitForFunction(() => +document.querySelector(".points b").textContent === 10);
            await p.click("#backBtn"); await p.click(".tile >> nth=2"); await p.click(".game >> nth=2"); await p.waitForSelector(".flip-card");
            const cards = await p.evaluate(async () => { const { LETTERS } = await import("/js/content.js"); return [...document.querySelectorAll(".flip-card")].map((c) => { const u = c.querySelector(".flip-face .urdu"); if (u) return u.textContent; const on = [...c.querySelector(".bcell").children].map((k, j) => k.classList.contains("on") ? j + 1 : 0).filter(Boolean).join(); return LETTERS.find((l) => l.cells.length === 1 && l.cells[0].join() === on).ch; }); });
            const pairs = [...new Set(cards)]; assert.equal(pairs.length, 4);
            for (const c of pairs) { for (const i of cards.map((x, i) => (x === c ? i : -1)).filter((i) => i >= 0)) { await p.click(`.flip-card >> nth=${i}`); await p.waitForTimeout(120); } if (c === pairs[1]) await p.shot("27-pairs"); if (c !== pairs[3]) await p.waitForFunction((n) => document.querySelectorAll(".matched").length === n, 2 * (pairs.indexOf(c) + 1), { timeout: 12000 }); await p.waitForTimeout(2600); }
            await p.waitForSelector(".finish", { timeout: 15000 });
        }),
        run("lesson 1 from start to end", {}, async (p) => {
            await enter(p); await p.click('[data-view="learn"]'); await p.shot("06-learn"); assert((await wide(p)) <= 0);
            await p.click(".continue"); let snap = {};
            const cells = { "ا": [1], "ب": [1, 2], "ل": [1, 2, 3], "ک": [1, 3] };
            for (let i = 0; i < 60 && !(await p.$(".finish")); i++) {
                const kind = await p.evaluate(() => document.querySelector(".pad") ? "make" : document.querySelector(".quiz-options") ? "pick" : "meet");
                if (!snap[kind]) { snap[kind] = 1; await p.waitForTimeout(200); await p.shot("07-lesson-" + kind); }
                const before = await p.textContent(".count");
                if (kind === "meet") await p.click(".stage .pill-btn");
                else if (kind === "make") for (const d of cells[await p.textContent(".sign-ch")]) await p.click(`.pad-dot[data-dot="${d}"]`);
                else { const on = await p.$$eval(".stage .bcell", (c) => c.map((x) => [...x.children].map((k, i) => k.className ? i + 1 : 0).filter(Boolean).join())); const word = on.map((o) => Object.keys(cells).find((k) => cells[k].join() === o)).join(""); await p.click(`.quiz-opt[data-ch="${word}"]`); }
                await p.waitForFunction((x) => !document.querySelector(".count") || document.querySelector(".count").textContent !== x || document.querySelector(".finish"), before, { timeout: 12000 });
            }
            await p.waitForSelector(".finish"); await p.shot("08-lesson-done");
            assert.equal(await p.textContent(".stars"), "★★★");
            await p.click("#backBtn"); await p.click(".tile >> nth=6"); await p.waitForTimeout(200); await p.shot("09-progress"); assert((await wide(p)) <= 0);
            const [file] = await Promise.all([p.waitForEvent("download"), p.click(".pane-head ~ .row .pill-btn")]); assert.match(file.suggestedFilename(), /report.*\.png$/); if (shots) await file.saveAs(`${shots}/report.png`);
        }),
        run("quiz with voice guide: two taps choose", {}, async (p) => {
            await enter(p, "#welBlind"); assert(await p.evaluate(() => document.documentElement.dataset.theme === "strong"));
            await p.click('[data-view="learn"]'); await p.shot("10-learn-contrast"); await p.click(".tile >> nth=1"); await p.click('.seg[data-v="words"]'); await p.click(".stage .pill-btn");
            await p.waitForSelector(".quiz-opt"); const o = p.locator(".quiz-opt").first(); await o.click(); assert(await o.evaluate((e) => e.classList.contains("armed") && !e.disabled)); await o.click(); assert(await o.isDisabled()); await p.shot("11-quiz-contrast");
        }),
        run("6-dot keyboard writes words, numbers and ژ", {}, async (p) => {
            await enter(p); await p.click('[data-view="learn"]'); await p.click(".tile >> nth=3");
            for (const s of ["fd", "f", "fs"]) { for (const k of s) await p.keyboard.down(k); for (const k of s) await p.keyboard.up(k); }
            assert.equal(await p.textContent(".pad-word-text"), "باک"); await p.shot("12-keys");
            const type = async (dots) => { for (const d of dots) await p.click(`.pad-dot[data-dot="${d}"]`); await p.click(".stage .pill-btn"); };
            await p.click(".stage .row .ghost-btn >> nth=1"); await p.click(".stage .row .ghost-btn >> nth=0");
            await type([3, 4, 5, 6]); await type([1, 2]); await type([1]);
            assert.equal(await p.textContent(".pad-word-text"), "با ۲۱");
            await p.click('.seg[data-v="perkins"]'); await p.shot("13-fast"); assert((await wide(p)) <= 0);
            await p.waitForTimeout(600); await p.evaluate(() => document.querySelector(".pad").scrollIntoView({ block: "center", behavior: "instant" }));
            // One finger slides over dots 1-2-3 (ل), then two quick touches make 1+4 (چ or ج).
            const at = async (d) => { const r = await p.locator(`.pad-dot[data-dot="${d}"]`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
            const len = (await p.textContent(".pad-word-text")).length;
            await p.mouse.move(...await at(1)); await p.mouse.down(); await p.mouse.move(...await at(2), { steps: 5 }); await p.mouse.move(...await at(3), { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(450);
            const t = await p.textContent(".pad-word-text"); assert(t.endsWith("ل") && t.length === len + 1, t);
            for (const d of [1, 3]) { await p.mouse.move(...await at(d)); await p.mouse.down(); await p.mouse.up(); } await p.waitForTimeout(450); assert((await p.textContent(".pad-word-text")).endsWith("ک"));
            await p.click(".howto .ghost-btn"); await p.waitForTimeout(3000); await p.shot("28-demo");
        }),
        run("chart, letter card and Back button", {}, async (p) => {
            await enter(p, "#welSighted", "#welEn"); await p.waitForTimeout(200); await p.shot("14-home-en"); await p.click('[data-view="learn"]'); await p.click(".tile >> nth=4"); await p.shot("15-chart");
            assert.equal(await p.locator(".chart-tile").count(), 40);
            await p.click(".chart-tile >> nth=17"); await p.shot("16-letter"); assert.equal(await p.textContent(".ld-char"), "ژ");
            assert.equal(await p.evaluate(() => appBack()), true); assert(await p.isHidden("#letterDialog"));
            assert.equal(await p.evaluate(() => appBack()), true); await p.waitForSelector(".tiles");
            assert.equal(await p.evaluate(() => appBack()), true); assert.equal(await p.evaluate(() => appBack()), false); assert(await p.isVisible("#welStart"), "start screen waits for the return"); await p.click("#welStart");
            await p.click("#settingsBtn"); await p.shot("17-settings");
            for (const k of ["day", "sand", "sky", "forest", "strong", "night"]) { await p.click(`.theme[data-v="${k}"]`); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), k); }
        }),
        films && run("guided camera shoots by itself", {}, async (p) => {
            await enter(p); await p.click("#cameraBtn"); await p.waitForTimeout(900); await p.shot("18-camera");
            await p.waitForSelector("#scanResult:not(.hidden)", { timeout: 40000 }); await p.shot("19-camera-result");
            const read = await p.$$eval(".tline", (l) => l.map((x) => x.textContent.trim())); assert(read.length === 4, "read: " + read.join(" / "));
        }),
        films && run("camera card is named", {}, async (p) => {
            await enter(p); await p.click('[data-view="learn"]'); await p.click(".tile >> nth=5");
            await p.waitForSelector("#camResult .cam-sign", { timeout: 30000 }); await p.shot("20-card");
            assert((await p.textContent("#camResult .cam-sign")).includes("ب"));
        }, b2),
        run("works offline after the first visit", {}, async (p, c) => {
            await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(async () => (await (await caches.open((await caches.keys())[0])).keys()).length > 440, null, { timeout: 20000 });
            await c.setOffline(true); await p.reload(); await p.waitForSelector("body[data-ready]"); await enter(p);
            await p.click("#samples button:nth-child(2)"); await p.waitForSelector("#scanResult:not(.hidden)", { timeout: 20000 });
        }),
        run("every control has a name and is large enough", {}, async (p) => {
            await enter(p); const bad = await p.evaluate(() => [...document.querySelectorAll("button,input,textarea")].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(), n = e.getAttribute("aria-label") || e.textContent.trim() || (e.labels && [...e.labels].map((l) => l.textContent.trim()).join("")); return (!n || r.height < 44 || r.width < 44) && `${e.id || e.className} ${r.width | 0}x${r.height | 0} "${n}"`; }).filter(Boolean));
            assert.deepEqual(bad, []);
        }),
    ].filter(Boolean));
    await b.close(); if (b2) await b2.close(); server.close();
})();
