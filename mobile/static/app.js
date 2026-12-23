// Urdu Braille AI — mobile web app controller
(() => {
    "use strict";

    const $ = (id) => document.getElementById(id);
    const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
    const UNKNOWN = "؟";
    const HISTORY_KEY = "brailleHistory.v2";
    const MAX_UPLOAD_SIDE = 2400;   // the recogniser works at ~1200 px; this keeps uploads small

    const state = {
        grade: 1,
        scan: null,          // last recognition result
        cells: [],
        sel: -1,
        text: "",            // text being shown/spoken (may be user-corrected)
        linked: true,        // text spans are linked to cells (false after editing)
        words: [],           // [{el, text, cells: [idx], start, end}]
        xhr: null,
        alphabet: null,
        patternToChar: new Map(),
        charToPattern: new Map(),
        tts: new Map(),      // text -> Promise<dataURL>
        audioText: null,
        speed: 1,
        historyId: null,
    };

    // ------------------------------------------------------------ helpers
    function toast(msg) {
        const t = $("toast");
        t.textContent = msg;
        t.classList.remove("hidden");
        clearTimeout(toast.timer);
        toast.timer = setTimeout(() => t.classList.add("hidden"), 2400);
    }
    function vibrate(p) { try { navigator.vibrate && navigator.vibrate(p); } catch { /* ignore */ } }
    function dotsLabel(pattern) { return pattern && pattern.length ? "dots " + pattern.join("-") : "no dots"; }
    function makeCell(pattern = [], size = "") {
        const el = document.createElement("div");
        el.className = "bcell" + (size ? " " + size : "");
        for (let i = 1; i <= 6; i++) el.appendChild(document.createElement("i"));
        setCell(el, pattern);
        return el;
    }
    function setCell(el, pattern) {
        if (!el.children.length) for (let i = 1; i <= 6; i++) el.appendChild(document.createElement("i"));
        const on = new Set(pattern || []);
        Array.from(el.children).forEach((dot, i) => dot.classList.toggle("on", on.has(i + 1)));
        el.setAttribute("aria-label", dotsLabel(pattern));
    }
    function key(pattern) { return [...pattern].sort((a, b) => a - b).join("-"); }
    function fmtTime(s) {
        if (!isFinite(s)) return "0:00";
        return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    }
    function typing() {
        const a = document.activeElement;
        return a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && a.type !== "checkbox" && a.type !== "range"));
    }
    function cellLabel(c) {
        if (c.urdu_char) return c.urdu_char;
        if (key(c.pattern) === "3-4-5-6") return "#";
        return "·";
    }
    function cellDescription(c) {
        const k = key(c.pattern);
        if (k === "3-4-5-6") return "number sign · نمبر کا نشان";
        if (k === "6") return "mark (not spoken)";
        if (!c.urdu_char) return "part of the previous sign";
        if (c.urdu_char === UNKNOWN) return "not a known letter — check the photo";
        return "";
    }

    // ------------------------------------------------------------ tabs
    function showView(name) {
        $$(".tab").forEach((t) => {
            const on = t.dataset.view === name;
            t.classList.toggle("active", on);
            t.setAttribute("aria-selected", on);
        });
        $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
        if (name === "history") { renderHistory(); $("historyBadge").classList.add("hidden"); }
        if (name === "learn" && !$("chartGrid").children.length) renderChart();
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
    $$(".tab").forEach((t) => t.addEventListener("click", () => { showView(t.dataset.view); vibrate(8); }));

    // ------------------------------------------------------------ settings
    let urduSize = parseInt(localStorage.getItem("urduSize") || "30", 10);
    function applyFont() { document.documentElement.style.setProperty("--urdu-size", urduSize + "px"); localStorage.setItem("urduSize", urduSize); }
    $("fontUpBtn").onclick = () => { urduSize = Math.min(54, urduSize + 4); applyFont(); };
    $("fontDownBtn").onclick = () => { urduSize = Math.max(18, urduSize - 4); applyFont(); };
    applyFont();

    $("contrastBtn").onclick = () => {
        document.body.classList.toggle("high-contrast");
        localStorage.setItem("highContrast", document.body.classList.contains("high-contrast"));
    };
    if (localStorage.getItem("highContrast") === "true") document.body.classList.add("high-contrast");

    const autoSpeak = $("autoSpeak");
    autoSpeak.checked = localStorage.getItem("autoSpeak") !== "false";
    autoSpeak.onchange = () => localStorage.setItem("autoSpeak", autoSpeak.checked);

    function setGrade(g) {
        state.grade = g;
        $$("[data-grade]").forEach((b) => {
            b.classList.toggle("active", +b.dataset.grade === g);
            b.setAttribute("aria-checked", +b.dataset.grade === g);
        });
        localStorage.setItem("grade", g);
    }
    $$("[data-grade]").forEach((b) => b.addEventListener("click", () => { setGrade(+b.dataset.grade); vibrate(8); }));
    setGrade(+(localStorage.getItem("grade") || 1));

    // ------------------------------------------------------------ alphabet + hero
    async function loadAlphabet() {
        try {
            const res = await fetch("/api/alphabet");
            state.alphabet = await res.json();
        } catch {
            state.alphabet = { letters: [], digits: [], punctuation: [], two_cell: [], grade2_words: [] };
        }
        for (const l of state.alphabet.letters) {
            state.patternToChar.set(key(l.pattern), l.char);
            state.charToPattern.set(l.char, l.pattern);
        }
        for (const p of state.alphabet.punctuation) state.patternToChar.set(key(p.pattern), p.char);
        startHero();
    }

    function startHero() {
        const cell = $("heroCell"), letter = $("heroLetter");
        setCell(cell, []);
        const word = [..."اردو بریل"].filter((c) => state.charToPattern.has(c));
        if (!word.length) return;
        let i = 0;
        const tick = () => {
            const c = word[i % word.length];
            setCell(cell, state.charToPattern.get(c));
            letter.style.opacity = 0;
            setTimeout(() => { letter.textContent = c; letter.style.opacity = 1; }, 150);
            i++;
        };
        tick();
        setInterval(tick, 1400);
    }

    // ------------------------------------------------------------ input sources
    $("cameraBtn").onclick = () => $("cameraInput").click();
    $("galleryBtn").onclick = () => $("galleryInput").click();
    $("cameraInput").onchange = (e) => { if (e.target.files[0]) processFile(e.target.files[0]); e.target.value = ""; };
    $("galleryInput").onchange = (e) => { if (e.target.files[0]) processFile(e.target.files[0]); e.target.value = ""; };

    let dragDepth = 0;
    window.addEventListener("dragenter", (e) => {
        if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes("Files")) return;
        dragDepth++; $("dropOverlay").classList.remove("hidden");
    });
    window.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("dropOverlay").classList.add("hidden"); } });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", (e) => {
        e.preventDefault(); dragDepth = 0; $("dropOverlay").classList.add("hidden");
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) { showView("scan"); processFile(f); }
    });
    window.addEventListener("paste", (e) => {
        const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith("image/"));
        if (item) { showView("scan"); processFile(item.getAsFile()); }
    });

    async function loadSamples() {
        try {
            const samples = await (await fetch("/api/samples")).json();
            const row = $("sampleList");
            row.innerHTML = "";
            for (const s of samples) {
                const b = document.createElement("button");
                b.className = "chip";
                b.innerHTML = `<span class="urdu"></span><span class="tag">G${s.grade}</span>`;
                b.querySelector(".urdu").textContent = s.label;
                b.onclick = async () => {
                    try {
                        const blob = await (await fetch(`/api/samples/${s.id}`)).blob();
                        setGrade(s.grade);
                        processFile(new File([blob], s.id + ".jpg", { type: "image/jpeg" }));
                    } catch { toast("Could not load the sample"); }
                };
                row.appendChild(b);
            }
            if (!samples.length) $("sampleList").closest(".samples").classList.add("hidden");
        } catch { $("sampleList").closest(".samples").classList.add("hidden"); }
    }

    // ------------------------------------------------------------ scanning
    function setStep(name, status, note) {
        const li = $("stepper").querySelector(`[data-step="${name}"]`);
        if (!li) return;
        li.classList.remove("active", "done", "skipped");
        if (status) li.classList.add(status);
        if (note !== undefined) li.querySelector("small").textContent = note;
    }

    async function shrink(file) {
        // Downscale big phone photos before upload: much faster on mobile data,
        // and the recogniser resizes to ~1200 px anyway.
        try {
            const bmp = await createImageBitmap(file);
            const scale = Math.min(1, MAX_UPLOAD_SIDE / Math.max(bmp.width, bmp.height));
            if (scale === 1 && file.size < 2.5e6) return file;
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(bmp.width * scale);
            canvas.height = Math.round(bmp.height * scale);
            canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.92));
            return blob || file;
        } catch {
            return file;
        }
    }

    function showScanPart(part) {
        $("scanStart").classList.toggle("hidden", part !== "start");
        $("scanProgress").classList.toggle("hidden", part !== "progress");
        $("scanResult").classList.toggle("hidden", part !== "result");
    }

    async function processFile(file) {
        if (!file || !file.type.startsWith("image/")) { toast("Please choose an image"); return; }
        stopAudio();
        showScanPart("progress");
        $("previewImg").src = URL.createObjectURL(file);
        ["upload", "read", "text"].forEach((s) => setStep(s, null, ""));
        setStep("upload", "active", "");
        window.scrollTo({ top: 0, behavior: "smooth" });
        vibrate(15);

        const body = new FormData();
        body.append("file", await shrink(file), "sheet.jpg");

        const xhr = new XMLHttpRequest();
        state.xhr = xhr;
        xhr.open("POST", `/api/recognize?with_audio=false&grade=${state.grade}`);
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) setStep("upload", "active", Math.round((100 * e.loaded) / e.total) + "%");
        };
        xhr.upload.onload = () => { setStep("upload", "done", ""); setStep("read", "active", ""); };
        xhr.onerror = () => { toast("Could not reach the server"); showScanPart("start"); };
        xhr.onabort = () => showScanPart("start");
        xhr.onload = () => {
            state.xhr = null;
            let data;
            try { data = JSON.parse(xhr.responseText); } catch { data = null; }
            if (xhr.status !== 200 || !data) {
                toast((data && data.detail) || "Recognition failed");
                showScanPart("start");
                return;
            }
            setStep("upload", "done");
            setStep("read", "done", `${data.detected_dots} dots · ${data.detected_cells} cells`);
            setStep("text", "active");
            setTimeout(() => {
                setStep("text", "done");
                vibrate([30, 50, 30]);
                showResult(data, { save: true });
            }, 450);
        };
        xhr.send(body);
    }
    $("cancelBtn").onclick = () => { if (state.xhr) state.xhr.abort(); };
    $("newScanBtn").onclick = () => { stopAudio(); showScanPart("start"); };

    // ------------------------------------------------------------ result
    const NO_TEXT = "کوئی بھی بريل متن دريافت نہیں ہوا";

    function showResult(data, { save = false } = {}) {
        state.scan = data;
        state.cells = (data.cells || []).map((c, i) => ({ ...c, i }));
        state.text = data.urdu_text || "";
        state.linked = state.cells.length > 0;
        state.sel = -1;
        showScanPart("result");
        renderStats();
        renderPhoto();
        renderText();
        renderBraille();
        $("inspector").classList.add("hidden");
        setMode("text");
        resetPlayer();
        if (save) state.historyId = saveHistory(data);
        if (state.cells.length && autoSpeak.checked && !state.text.includes(NO_TEXT)) playMain(true);
        $("scanResult").scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function renderStats() {
        const d = state.scan;
        const unclear = state.cells.filter((c) => c.urdu_char === UNKNOWN).length;
        const lines = state.text ? state.text.split("\n").filter(Boolean).length : 0;
        const chips = [
            [`G${d.grade || state.grade}`, "Grade"],
            [lines, "lines"],
            [d.detected_cells, "cells"],
            [d.detected_dots, "dots"],
        ];
        if (d.elapsed_ms != null) chips.push([(d.elapsed_ms / 1000).toFixed(1) + "s", ""]);
        const wrap = $("statChips");
        wrap.innerHTML = "";
        for (const [v, l] of chips) {
            const s = document.createElement("span");
            s.className = "stat";
            s.innerHTML = `<b></b>${l}`;
            s.querySelector("b").textContent = v;
            wrap.appendChild(s);
        }
        const q = document.createElement(unclear ? "button" : "span");
        q.className = "stat " + (unclear ? "warn" : "good");
        q.innerHTML = unclear ? `<b>${unclear}</b>unclear · review` : "✓ all cells known";
        if (unclear) {
            q.title = "Jump to the next unclear cell";
            q.onclick = () => {
                const next = state.cells.find((c) => c.urdu_char === UNKNOWN && c.i > state.sel) || state.cells.find((c) => c.urdu_char === UNKNOWN);
                if (next) selectCell(next.i, { scroll: true });
            };
        }
        wrap.appendChild(q);
    }

    // Photo with SVG overlay ------------------------------------------------
    const SVGNS = "http://www.w3.org/2000/svg";
    function buildPhotoSvg() {
        const d = state.scan;
        const img = d.image || d.thumb;
        if (!img || !d.image_size) return null;
        const [W, H] = d.image_size;
        const svg = document.createElementNS(SVGNS, "svg");
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", "Sheet photo with detected Braille cells");
        const im = document.createElementNS(SVGNS, "image");
        im.setAttribute("href", img);
        im.setAttribute("width", W);
        im.setAttribute("height", H);
        svg.appendChild(im);
        for (const c of state.cells) {
            const [x, y, w, h] = c.bbox;
            const r = document.createElementNS(SVGNS, "rect");
            r.setAttribute("x", x); r.setAttribute("y", y);
            r.setAttribute("width", w); r.setAttribute("height", h);
            r.setAttribute("rx", Math.max(3, w * 0.15));
            r.setAttribute("class", "cellbox" + (c.urdu_char === UNKNOWN ? " unknown" : ""));
            r.dataset.i = c.i;
            svg.appendChild(r);
        }
        const ring = document.createElementNS(SVGNS, "rect");
        ring.setAttribute("class", "sel-ring");
        ring.style.display = "none";
        svg.appendChild(ring);
        svg.addEventListener("click", (e) => {
            const idx = nearestCell(svg, e);
            if (idx >= 0) { selectCell(idx, { scroll: true }); vibrate(8); }
        });
        return svg;
    }
    function nearestCell(svg, e) {
        const pt = svg.createSVGPoint();
        pt.x = e.clientX; pt.y = e.clientY;
        const p = pt.matrixTransform(svg.getScreenCTM().inverse());
        let best = -1, bestD = Infinity;
        for (const c of state.cells) {
            const [x, y, w, h] = c.bbox;
            const dx = Math.max(x - p.x, 0, p.x - (x + w));
            const dy = Math.max(y - p.y, 0, p.y - (y + h));
            const dist = Math.hypot(dx, dy);
            if (dist < bestD) { bestD = dist; best = c.i; }
        }
        const c = state.cells[best];
        return c && bestD <= 1.5 * c.bbox[2] ? best : -1;
    }
    function renderPhoto() {
        const stage = $("photoStage");
        stage.innerHTML = "";
        const svg = buildPhotoSvg();
        if (svg) stage.appendChild(svg);
        else stage.innerHTML = `<div class="no-photo">Photo not saved for this scan.</div>`;
        stage.classList.toggle("hide-boxes", !$("showBoxes").checked);
    }
    $("showBoxes").onchange = () => {
        $("photoStage").classList.toggle("hide-boxes", !$("showBoxes").checked);
        $("zoomStage").classList.toggle("hide-boxes", !$("showBoxes").checked);
    };

    // Text ------------------------------------------------------------------
    function renderText() {
        const view = $("textView");
        view.innerHTML = "";
        state.words = [];
        let pos = 0;
        const addWord = (lineEl, text, cellIdx) => {
            const w = document.createElement("span");
            w.className = "word";
            w.setAttribute("role", "button");
            w.tabIndex = 0;
            if (cellIdx) {
                for (const i of cellIdx) {
                    const c = state.cells[i];
                    if (!c.urdu_char) continue;
                    const s = document.createElement("span");
                    s.className = "ch" + (c.urdu_char === UNKNOWN ? " unknown" : "");
                    s.dataset.i = i;
                    s.textContent = c.urdu_char;
                    w.appendChild(s);
                }
            } else {
                w.textContent = text;
            }
            if (!w.textContent) return;
            const entry = { el: w, text: w.textContent, cells: cellIdx || [], start: pos, end: pos + w.textContent.length };
            pos = entry.end + 1;
            state.words.push(entry);
            w.addEventListener("click", (e) => {
                const ch = e.target.closest(".ch");
                if (ch) selectCell(+ch.dataset.i, { fromText: true });
                highlightWord(entry);
                speakSnippet(entry);
            });
            w.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); w.click(); } });
            lineEl.appendChild(w);
            lineEl.appendChild(document.createTextNode(" "));
        };

        if (state.linked) {
            const byLine = new Map();
            for (const c of state.cells) {
                if (!byLine.has(c.line)) byLine.set(c.line, []);
                byLine.get(c.line).push(c);
            }
            for (const [, cells] of [...byLine.entries()].sort((a, b) => a[0] - b[0])) {
                const lineEl = document.createElement("span");
                lineEl.className = "tline";
                let word = [];
                cells.forEach((c, k) => {
                    if (k > 0 && c.space_before && word.length) { addWord(lineEl, "", word); word = []; }
                    word.push(c.i);
                });
                if (word.length) addWord(lineEl, "", word);
                view.appendChild(lineEl);
            }
        } else {
            for (const line of state.text.split("\n")) {
                const lineEl = document.createElement("span");
                lineEl.className = "tline";
                line.split(/\s+/).filter(Boolean).forEach((t) => addWord(lineEl, t, null));
                view.appendChild(lineEl);
            }
        }
        if (!state.words.length) view.textContent = state.text || NO_TEXT;
    }

    function renderBraille() {
        const view = $("brailleView");
        view.innerHTML = "";
        if (!state.linked) {
            view.innerHTML = `<p class="hint">The Braille view shows the cells read from the photo; it is not available after editing the text.</p>`;
            return;
        }
        const lines = new Map();
        for (const c of state.cells) {
            if (!lines.has(c.line)) lines.set(c.line, []);
            lines.get(c.line).push(c);
        }
        for (const [n, cells] of [...lines.entries()].sort((a, b) => a[0] - b[0])) {
            const row = document.createElement("div");
            row.className = "bline";
            const num = document.createElement("span");
            num.className = "bline-num";
            num.textContent = `LINE ${n + 1}`;
            row.appendChild(num);
            cells.forEach((c, k) => {
                if (k > 0 && c.space_before) {
                    const gap = document.createElement("span");
                    gap.className = "bgap";
                    row.appendChild(gap);
                }
                const slot = document.createElement("button");
                slot.className = "bslot" + (c.urdu_char === UNKNOWN ? " unknown" : "");
                slot.dataset.i = c.i;
                slot.appendChild(makeCell(c.pattern, "sm"));
                const ch = document.createElement("span");
                ch.className = "bslot-ch";
                ch.textContent = cellLabel(c);
                slot.appendChild(ch);
                slot.setAttribute("aria-label", `${cellLabel(c)}, ${dotsLabel(c.pattern)}`);
                slot.onclick = () => selectCell(c.i);
                row.appendChild(slot);
            });
            view.appendChild(row);
        }
    }

    function setMode(mode) {
        $$("[data-mode]").forEach((b) => {
            b.classList.toggle("active", b.dataset.mode === mode);
            b.setAttribute("aria-selected", b.dataset.mode === mode);
        });
        $("textView").classList.toggle("hidden", mode !== "text");
        $("brailleView").classList.toggle("hidden", mode !== "braille");
        $("editView").classList.add("hidden");
        if (mode === "braille" && state.sel >= 0) {
            const slot = $("brailleView").querySelector(`.bslot[data-i="${state.sel}"]`);
            if (slot) slot.scrollIntoView({ block: "nearest" });
        }
    }
    $$("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

    // Selection -------------------------------------------------------------
    function allRects(i) { return $$(`.cellbox[data-i="${i}"]`); }
    function selectCell(i, { scroll = false, fromText = false } = {}) {
        if (i < 0 || i >= state.cells.length) return;
        $$(".cellbox.sel").forEach((r) => r.classList.remove("sel"));
        $$(".ch.sel").forEach((r) => r.classList.remove("sel"));
        $$(".bslot.sel").forEach((r) => r.classList.remove("sel"));
        state.sel = i;
        const c = state.cells[i];
        allRects(i).forEach((r) => r.classList.add("sel"));
        $$(".sel-ring").forEach((ring) => {
            const [x, y, w, h] = c.bbox;
            ring.setAttribute("x", x); ring.setAttribute("y", y);
            ring.setAttribute("width", w); ring.setAttribute("height", h);
            ring.setAttribute("rx", Math.max(3, w * 0.15));
            ring.style.display = "";
            // restart the pulse
            ring.style.animation = "none"; void ring.getBoundingClientRect(); ring.style.animation = "";
        });
        const ch = $("textView").querySelector(`.ch[data-i="${i}"]`);
        if (ch) ch.classList.add("sel");
        const slot = $("brailleView").querySelector(`.bslot[data-i="${i}"]`);
        if (slot) { slot.classList.add("sel"); if (!$("brailleView").classList.contains("hidden")) slot.scrollIntoView({ block: "nearest", inline: "nearest" }); }
        if (!fromText) {
            const w = state.words.find((w) => w.cells.includes(i));
            if (w) highlightWord(w, { keepCell: true });
        }

        const insp = $("inspector");
        insp.classList.remove("hidden");
        setCell($("inspCell"), c.pattern);
        $("inspChar").textContent = cellLabel(c);
        const lineCells = state.cells.filter((x) => x.line === c.line);
        const desc = cellDescription(c);
        $("inspDots").textContent = dotsLabel(c.pattern) + (desc ? " · " + desc : "");
        $("inspPos").textContent = `Line ${c.line + 1} · cell ${lineCells.indexOf(c) + 1} of ${lineCells.length}`;
        $("prevCell").disabled = i === 0;
        $("nextCell").disabled = i === state.cells.length - 1;
        if (scroll && ch && window.innerWidth < 900) ch.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    function highlightWord(entry) {
        $$(".word.active").forEach((w) => w.classList.remove("active"));
        $$(".cellbox.word").forEach((r) => r.classList.remove("word"));
        entry.el.classList.add("active");
        for (const i of entry.cells) allRects(i).forEach((r) => r.classList.add("word"));
    }
    $("prevCell").onclick = () => selectCell(state.sel - 1);
    $("nextCell").onclick = () => selectCell(state.sel + 1);
    $("inspSpeak").onclick = () => {
        const c = state.cells[state.sel];
        if (c && c.urdu_char && c.urdu_char !== UNKNOWN) speakText(c.urdu_char);
    };
    document.addEventListener("keydown", (e) => {
        if (typing() || $("scanResult").classList.contains("hidden") || !$("view-scan").classList.contains("active")) return;
        if (e.key === "ArrowRight") { e.preventDefault(); selectCell(Math.min(state.cells.length - 1, state.sel + 1)); }
        if (e.key === "ArrowLeft") { e.preventDefault(); selectCell(Math.max(0, state.sel - 1)); }
        if (e.key === "Escape") { $("inspector").classList.add("hidden"); }
    });

    // Zoom modal ------------------------------------------------------------
    let zoom = 1;
    function applyZoom() {
        $("zoomStage").style.width = `${zoom * 100}%`;
        $("zoomLevel").textContent = `${zoom}×`;
    }
    $("zoomBtn").onclick = () => {
        const svg = buildPhotoSvg();
        if (!svg) return;
        const stage = $("zoomStage");
        stage.innerHTML = "";
        stage.appendChild(svg);
        stage.classList.toggle("hide-boxes", !$("showBoxes").checked);
        zoom = window.innerWidth < 700 ? 2 : 1;
        applyZoom();
        $("zoomModal").classList.remove("hidden");
        if (state.sel >= 0) selectCell(state.sel);
    };
    $("zoomIn").onclick = () => { zoom = Math.min(5, zoom + 1); applyZoom(); };
    $("zoomOut").onclick = () => { zoom = Math.max(1, zoom - 1); applyZoom(); };
    $("zoomClose").onclick = () => $("zoomModal").classList.add("hidden");
    $("zoomModal").addEventListener("keydown", (e) => { if (e.key === "Escape") $("zoomModal").classList.add("hidden"); });

    // Edit ------------------------------------------------------------------
    $("editBtn").onclick = () => {
        $("textView").classList.add("hidden");
        $("brailleView").classList.add("hidden");
        $("editView").classList.remove("hidden");
        $("editArea").value = state.text;
        $("editArea").focus();
    };
    $("editCancel").onclick = () => setMode("text");
    $("editSave").onclick = () => {
        const t = $("editArea").value.trim();
        if (!t) return;
        state.text = t;
        state.linked = false;
        renderText();
        renderBraille();
        setMode("text");
        resetPlayer();
        updateHistoryText(t);
        playMain(true);
        toast("Text corrected");
    };

    // ------------------------------------------------------------ speech
    function getTTS(text) {
        if (!state.tts.has(text)) {
            const p = fetch("/api/tts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text }),
            }).then(async (r) => {
                const data = await r.json();
                if (!r.ok) throw new Error(data.detail || "Speech failed");
                return data.audio_base64;
            });
            p.catch(() => state.tts.delete(text));
            state.tts.set(text, p);
        }
        return state.tts.get(text);
    }

    const audio = $("audio");
    const snippet = new Audio();
    async function speakText(text, el) {
        if (el) el.classList.add("loading");
        try {
            snippet.src = await getTTS(text);
            snippet.playbackRate = state.speed;
            audio.pause();
            await snippet.play();
        } catch (e) {
            toast(e.message || "Speech failed");
        } finally {
            if (el) el.classList.remove("loading");
        }
    }
    function speakSnippet(entry) {
        if (entry.text && entry.text !== UNKNOWN) speakText(entry.text.replaceAll(UNKNOWN, ""), entry.el);
    }

    // Main player -----------------------------------------------------------
    function buildWave() {
        const wave = $("wave");
        wave.innerHTML = "";
        let seed = [...state.text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
        for (let i = 0; i < 48; i++) {
            seed = (seed * 1103515245 + 12345) >>> 0;
            const b = document.createElement("i");
            b.style.height = 22 + (seed % 70) + "%";
            b.style.animationDelay = (i % 8) * 0.08 + "s";
            wave.appendChild(b);
        }
    }
    function resetPlayer() {
        stopAudio();
        audio.removeAttribute("src");
        state.audioText = null;
        $("seek").value = 0;
        $("playerTime").textContent = "0:00";
        buildWave();
    }
    function stopAudio() { audio.pause(); snippet.pause(); }
    function setPlayingUI(on) {
        $("playIcon").classList.toggle("hidden", on);
        $("pauseIcon").classList.toggle("hidden", !on);
        $("playBtn").classList.toggle("playing", on);
        document.querySelector(".player").classList.toggle("is-playing", on);
        $("playBtn").setAttribute("aria-label", on ? "Pause speech" : "Play speech");
    }
    async function playMain(auto = false) {
        const text = state.text.replaceAll(UNKNOWN, "").trim();
        if (!text || text.includes(NO_TEXT)) { if (!auto) toast("No text to speak"); return; }
        if (state.audioText !== text) {
            $("playSpinner").classList.remove("hidden");
            $("playIcon").classList.add("hidden");
            $("playerLabel").textContent = "آواز تیار ہو رہی ہے…";
            try {
                audio.src = await getTTS(text);
                state.audioText = text;
            } catch (e) {
                toast(e.message || "Speech failed");
                return;
            } finally {
                $("playSpinner").classList.add("hidden");
                $("playIcon").classList.remove("hidden");
                $("playerLabel").textContent = "سنیں · Listen";
            }
        }
        audio.playbackRate = state.speed;
        snippet.pause();
        try { await audio.play(); } catch { if (auto) toast("Tap ▶ to listen"); }
    }
    $("playBtn").onclick = () => { if (!audio.paused) audio.pause(); else playMain(); vibrate(10); };
    audio.addEventListener("play", () => setPlayingUI(true));
    audio.addEventListener("pause", () => { setPlayingUI(false); clearReading(); });
    audio.addEventListener("ended", () => { setPlayingUI(false); clearReading(); });
    audio.addEventListener("timeupdate", () => {
        const f = audio.duration ? audio.currentTime / audio.duration : 0;
        $("seek").value = Math.round(f * 1000);
        $("playerTime").textContent = `${fmtTime(audio.currentTime)} / ${fmtTime(audio.duration)}`;
        const bars = $("wave").children;
        for (let i = 0; i < bars.length; i++) bars[i].classList.toggle("past", i / bars.length < f);
        if (!audio.paused) followReading(f);
    });
    $("seek").oninput = () => { if (audio.duration) audio.currentTime = (audio.duration * $("seek").value) / 1000; };
    $$(".speed-btn").forEach((b) => b.addEventListener("click", () => {
        $$(".speed-btn").forEach((x) => x.classList.toggle("active", x === b));
        state.speed = parseFloat(b.dataset.speed);
        audio.playbackRate = state.speed;
        snippet.playbackRate = state.speed;
    }));

    // Follow along: estimate the spoken word from the share of characters spoken.
    let readingWord = null;
    function followReading(f) {
        if (!state.words.length) return;
        const total = state.words[state.words.length - 1].end;
        const pos = f * total;
        const w = state.words.find((x) => pos <= x.end + 0.5) || state.words[state.words.length - 1];
        if (w === readingWord) return;
        clearReading();
        readingWord = w;
        w.el.classList.add("reading");
        w.el.parentElement.classList.add("reading");
        for (const i of w.cells) allRects(i).forEach((r) => r.classList.add("reading"));
    }
    function clearReading() {
        readingWord = null;
        $$(".word.reading, .tline.reading, .cellbox.reading").forEach((x) => x.classList.remove("reading"));
    }

    // ------------------------------------------------------------ actions
    $("copyBtn").onclick = async () => {
        try { await navigator.clipboard.writeText(state.text); toast("متن کاپی ہو گیا · Copied"); vibrate(15); }
        catch { toast("Copy failed"); }
    };
    $("shareBtn").onclick = async () => {
        if (navigator.share) {
            try { await navigator.share({ title: "Urdu Braille", text: state.text }); }
            catch (e) { if (e.name !== "AbortError") toast("Share failed"); }
        } else {
            try { await navigator.clipboard.writeText(state.text); toast("Copied — paste it to share"); } catch { toast("Share not supported"); }
        }
    };
    function download(href, name) {
        const a = document.createElement("a");
        a.href = href; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
    }
    $("downloadBtn").onclick = () => {
        const url = URL.createObjectURL(new Blob([state.text], { type: "text/plain;charset=utf-8" }));
        download(url, `braille-${Date.now()}.txt`);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    $("audioDownloadBtn").onclick = async () => {
        const text = state.text.replaceAll(UNKNOWN, "").trim();
        if (!text) return;
        try {
            const url = await getTTS(text);
            const ext = url.startsWith("data:audio/wav") ? "wav" : "mp3";
            download(url, `braille-${Date.now()}.${ext}`);
        } catch (e) { toast(e.message || "Speech failed"); }
    };

    // ------------------------------------------------------------ history
    function readHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch { return []; } }
    function writeHistory(items) {
        let list = items.slice(0, 25);
        while (list.length) {
            try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); return; }
            catch { list = list.slice(0, -1); }   // storage full: drop the oldest
        }
    }
    localStorage.removeItem("brailleScanHistory");   // old format kept whole audio clips

    function makeThumb(dataUrl, width = 520) {
        return new Promise((resolve) => {
            if (!dataUrl) return resolve(null);
            const img = new Image();
            img.onload = () => {
                const s = Math.min(1, width / img.width);
                const c = document.createElement("canvas");
                c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
                c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
                resolve(c.toDataURL("image/jpeg", 0.62));
            };
            img.onerror = () => resolve(null);
            img.src = dataUrl;
        });
    }
    function saveHistory(data) {
        if (!data.urdu_text || data.urdu_text.includes(NO_TEXT)) return null;
        const id = Date.now();
        const entry = {
            id, text: data.urdu_text, grade: data.grade, dots: data.detected_dots, cellsCount: data.detected_cells,
            ms: data.elapsed_ms, size: data.image_size,
            cells: (data.cells || []).map((c) => [c.bbox, c.pattern, c.urdu_char, c.line, c.space_before ? 1 : 0]),
            thumb: null,
        };
        makeThumb(data.image).then((thumb) => {
            entry.thumb = thumb;
            writeHistory([entry, ...readHistory().filter((h) => h.id !== id)]);
        });
        writeHistory([entry, ...readHistory()]);
        const badge = $("historyBadge");
        badge.textContent = (+badge.textContent || 0) + 1;
        badge.classList.remove("hidden");
        return id;
    }
    function updateHistoryText(text) {
        if (!state.historyId) return;
        writeHistory(readHistory().map((h) => (h.id === state.historyId ? { ...h, text, edited: true } : h)));
    }
    function openHistory(h) {
        state.historyId = h.id;
        const data = {
            urdu_text: h.text, grade: h.grade, detected_dots: h.dots, detected_cells: h.cellsCount, elapsed_ms: null,
            image: null, thumb: h.thumb, image_size: h.size,
            cells: h.edited ? [] : (h.cells || []).map(([bbox, pattern, urdu_char, line, sb]) => ({ bbox, pattern, urdu_char, line, space_before: !!sb })),
        };
        showView("scan");
        showResult(data);
        $("historyBadge").textContent = "";
    }
    function renderHistory() {
        $("historyBadge").textContent = "";
        const q = $("historySearch").value.trim();
        const items = readHistory().filter((h) => !q || h.text.includes(q));
        const list = $("historyList");
        list.innerHTML = "";
        if (!items.length) {
            const e = document.createElement("div");
            e.className = "empty";
            e.appendChild(makeCell([1, 3, 4], "lg"));
            e.appendChild(document.createTextNode(q ? "Nothing matches your search." : "Your scans will appear here."));
            list.appendChild(e);
            return;
        }
        items.forEach((h, k) => {
            const b = document.createElement("button");
            b.className = "h-item";
            b.style.animationDelay = Math.min(k, 10) * 0.03 + "s";
            const thumb = h.thumb ? document.createElement("img") : document.createElement("div");
            thumb.className = "h-thumb";
            if (h.thumb) { thumb.src = h.thumb; thumb.alt = ""; } else thumb.appendChild(makeCell([1, 2], "sm"));
            const body = document.createElement("div");
            body.className = "h-body";
            const meta = document.createElement("div");
            meta.className = "h-meta";
            const when = new Date(h.id);
            meta.textContent = `${when.toLocaleDateString([], { day: "numeric", month: "short" })} ${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · G${h.grade || 1} · ${h.cellsCount} cells${h.edited ? " · edited" : ""}`;
            const text = document.createElement("div");
            text.className = "h-text";
            text.textContent = h.text.replace(/\n/g, " · ");
            body.append(meta, text);
            b.append(thumb, body);
            b.onclick = () => openHistory(h);
            list.appendChild(b);
        });
    }
    $("historySearch").oninput = renderHistory;
    $("clearHistoryBtn").onclick = () => {
        if (!readHistory().length) return;
        if (!confirm("Delete all saved scans from this device?")) return;
        localStorage.removeItem(HISTORY_KEY);
        renderHistory();
        toast("History cleared");
    };

    // ------------------------------------------------------------ learn
    let learnMode = "chart";
    function setLearn(mode) {
        learnMode = mode;
        $$("[data-learn]").forEach((b) => {
            b.classList.toggle("active", b.dataset.learn === mode);
            b.setAttribute("aria-selected", b.dataset.learn === mode);
        });
        ["chart", "pad", "quiz"].forEach((m) => $("learn-" + m).classList.toggle("hidden", m !== mode));
        if (mode === "quiz" && !$("quizOptions").children.length) nextQuiz();
    }
    $$("[data-learn]").forEach((b) => b.addEventListener("click", () => setLearn(b.dataset.learn)));

    let chartSet = "letters";
    function chartItems() {
        const a = state.alphabet || {};
        if (chartSet === "digits") return (a.digits || []).map((d) => ({ char: d.char, cells: [a.number_sign, d.pattern], note: "number sign + " + key(d.pattern) }));
        if (chartSet === "words") return (a.grade2_words || []).map((w) => ({ char: w.char, word: w.word, cells: [w.pattern], speak: w.word }));
        const letters = (a.letters || []).map((l) => ({ char: l.char, cells: [l.pattern] }));
        for (const t of a.two_cell || []) {
            const at = letters.findIndex((l) => l.char === "ز");
            letters.splice(at + 1, 0, { char: t.char, cells: t.cells });
        }
        return letters;
    }
    function renderChart() {
        const grid = $("chartGrid");
        grid.innerHTML = "";
        chartItems().forEach((it, k) => {
            const t = document.createElement("button");
            t.className = "chart-tile";
            t.style.animationDelay = Math.min(k, 30) * 0.012 + "s";
            const cells = document.createElement("div");
            cells.style.display = "flex"; cells.style.gap = "4px";
            it.cells.forEach((p) => cells.appendChild(makeCell(p)));
            const ch = document.createElement("span");
            ch.className = "urdu"; ch.textContent = it.char;
            t.append(cells, ch);
            if (it.word) {
                const w = document.createElement("span");
                w.className = "urdu tile-word"; w.textContent = it.word;
                t.appendChild(w);
            }
            const d = document.createElement("span");
            d.className = "tile-dots";
            d.textContent = it.cells.map((p) => key(p)).join(" + ");
            t.appendChild(d);
            t.setAttribute("aria-label", `${it.word || it.char}, ${t.querySelector(".tile-dots").textContent}`);
            t.onclick = () => openLetter(it);
            grid.appendChild(t);
        });
    }
    $$("#chartFilter .chip").forEach((c) => c.addEventListener("click", () => {
        $$("#chartFilter .chip").forEach((x) => x.classList.toggle("active", x === c));
        chartSet = c.dataset.set;
        renderChart();
    }));

    let openItem = null;
    function openLetter(it) {
        openItem = it;
        const cells = $("ldCells");
        cells.innerHTML = "";
        it.cells.forEach((p) => cells.appendChild(makeCell(p, it.cells.length > 1 ? "lg" : "xl")));
        $("ldChar").textContent = it.char;
        $("ldWord").textContent = it.word || "";
        $("ldDots").textContent = it.cells.map((p) => "dots " + key(p)).join("  +  ");
        $("ldPad").classList.toggle("hidden", it.cells.length !== 1);
        $("letterModal").classList.remove("hidden");
        speakText(it.speak || it.char);
    }
    $("letterModal").addEventListener("click", (e) => { if (e.target === $("letterModal")) $("letterModal").classList.add("hidden"); });
    $("ldSpeak").onclick = () => openItem && speakText(openItem.speak || openItem.char);
    $("ldPad").onclick = () => {
        $("letterModal").classList.add("hidden");
        setLearn("pad");
        setPad(openItem.cells[0]);
    };

    // Dot pad
    const pad = new Set();
    function padChar() { return state.patternToChar.get(key([...pad])) || null; }
    function setPad(pattern) {
        pad.clear();
        (pattern || []).forEach((d) => pad.add(d));
        updatePad();
    }
    function updatePad() {
        $$(".pad-dot").forEach((b) => b.setAttribute("aria-pressed", pad.has(+b.dataset.dot)));
        const c = padChar();
        const el = $("padLetter");
        el.textContent = c || (pad.size ? "?" : "—");
        el.classList.toggle("none", !c);
        el.classList.remove("bump"); void el.offsetWidth; if (c) el.classList.add("bump");
        $("padDots").textContent = dotsLabel([...pad].sort());
    }
    $$(".pad-dot").forEach((b) => b.addEventListener("click", () => {
        const d = +b.dataset.dot;
        pad.has(d) ? pad.delete(d) : pad.add(d);
        updatePad();
        vibrate(10);
    }));
    function padAdd() {
        const c = padChar();
        if (!c) { toast(pad.size ? "These dots are not a letter" : "Tap some dots first"); return; }
        $("padWord").textContent += c;
        setPad([]);
        vibrate([12, 30, 12]);
    }
    $("padAdd").onclick = padAdd;
    $("padSpace").onclick = () => { $("padWord").textContent += " "; };
    $("padBack").onclick = () => { $("padWord").textContent = [...$("padWord").textContent].slice(0, -1).join(""); };
    $("padSpeak").onclick = () => {
        const t = $("padWord").textContent.trim() || padChar();
        if (t) speakText(t); else toast("Build a word first");
    };
    // Perkins-style chords: F D S = dots 1 2 3, J K L = dots 4 5 6.
    const KEYMAP = { f: 1, d: 2, s: 3, j: 4, k: 5, l: 6 };
    const held = new Set(), chord = new Set();
    document.addEventListener("keydown", (e) => {
        if (typing() || learnMode !== "pad" || !$("view-learn").classList.contains("active")) return;
        const d = KEYMAP[e.key.toLowerCase()];
        if (d) {
            e.preventDefault();
            if (e.repeat) return;
            held.add(d); chord.add(d);
            setPad([...chord]);
        } else if (e.key === " ") { e.preventDefault(); $("padSpace").click(); }
        else if (e.key === "Backspace") { e.preventDefault(); $("padBack").click(); }
        else if (e.key === "Enter") { e.preventDefault(); $("padSpeak").click(); }
    });
    document.addEventListener("keyup", (e) => {
        const d = KEYMAP[e.key.toLowerCase()];
        if (!d || !held.has(d)) return;
        held.delete(d);
        if (!held.size && chord.size) { setPad([...chord]); chord.clear(); padAdd(); }
    });

    // Quiz
    const quiz = { score: 0, streak: 0, answer: null };
    function nextQuiz() {
        const letters = (state.alphabet && state.alphabet.letters) || [];
        if (letters.length < 4) return;
        const pick = () => letters[Math.floor(Math.random() * letters.length)];
        const answer = pick();
        const options = new Set([answer.char]);
        while (options.size < 4) options.add(pick().char);
        quiz.answer = answer;
        const cell = $("quizCell");
        setCell(cell, answer.pattern);
        cell.classList.remove("correct", "wrong");
        const wrap = $("quizOptions");
        wrap.innerHTML = "";
        [...options].sort(() => Math.random() - 0.5).forEach((ch) => {
            const b = document.createElement("button");
            b.className = "quiz-opt";
            b.textContent = ch;
            b.onclick = () => answerQuiz(b, ch);
            wrap.appendChild(b);
        });
        $("quizNext").classList.add("hidden");
    }
    function answerQuiz(btn, ch) {
        const right = ch === quiz.answer.char;
        $$(".quiz-opt").forEach((b) => {
            b.disabled = true;
            if (b.textContent === quiz.answer.char) b.classList.add("right");
        });
        const cell = $("quizCell");
        cell.classList.remove("correct", "wrong"); void cell.offsetWidth;
        if (right) {
            quiz.score++; quiz.streak++;
            cell.classList.add("correct");
            vibrate([15, 40, 15]);
            speakText(quiz.answer.char);
            setTimeout(nextQuiz, 1100);
        } else {
            quiz.streak = 0;
            btn.classList.add("wrong");
            cell.classList.add("wrong");
            vibrate([80]);
            $("quizNext").classList.remove("hidden");
        }
        $("quizScore").textContent = quiz.score;
        $("quizStreak").textContent = quiz.streak;
        $("quizStreakWrap").classList.toggle("hot", quiz.streak >= 3);
    }
    $("quizNext").onclick = nextQuiz;

    // ------------------------------------------------------------ boot
    loadAlphabet().then(() => { if ($("view-learn").classList.contains("active")) renderChart(); });
    loadSamples();
    buildWave();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/static/sw.js").catch(() => {});
})();
