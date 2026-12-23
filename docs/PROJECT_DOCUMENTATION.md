# Urdu Braille AI — Project Documentation

> **This describes the first version: the Python engine, the PC server and the web page.** The Android app is described in the main [README](../README.md) and lives in `app/`. The Python engine is still the reference that the app's reader is tested against.

**AI-based recognition of embossed Urdu Braille from a photo, conversion to Urdu text, and Urdu speech.**

| | |
|---|---|
| Project folder | this repository |
| Language | Python 3 (backend, vision, tests) · HTML/CSS/JavaScript (mobile app) |
| Interfaces | Mobile web app (PWA, FastAPI) · Streamlit desktop dashboard · command-line evaluation scripts |
| Braille supported | Urdu Grade 1 (letter by letter) · Urdu Grade 2 (contractions) |
| Measured accuracy | 99.3 % characters on the Grade 1 photo set · 95.5 % on a clear photo of the NBF book title page |
| Document date | 6 December 2026 |

---

## Contents

1. [Purpose and problem statement](#1-purpose-and-problem-statement)
2. [Background: how Urdu Braille works](#2-background-how-urdu-braille-works)
3. [Technology stack and tools](#3-technology-stack-and-tools)
4. [System architecture](#4-system-architecture)
5. [Repository structure](#5-repository-structure)
6. [End-to-end workflow](#6-end-to-end-workflow)
7. [Processing phases in detail](#7-processing-phases-in-detail)
8. [User interfaces](#8-user-interfaces)
9. [REST API reference](#9-rest-api-reference)
10. [Dataset and ground truth](#10-dataset-and-ground-truth)
11. [Evaluation and results](#11-evaluation-and-results)
12. [Testing](#12-testing)
13. [Project development phases](#13-project-development-phases)
14. [Installation and running](#14-installation-and-running)
15. [Configuration reference](#15-configuration-reference)
16. [Limitations and future work](#16-limitations-and-future-work)
17. [Glossary](#17-glossary)

---

## 1. Purpose and problem statement

Urdu Braille books, exam papers and letters are produced by presses such as the National Book Foundation (NBF) Braille Press. A sighted teacher, parent or office worker who cannot read Braille has no quick way to know what such a page says, and a blind reader has no quick way to turn a page into shareable digital text.

This project solves that with an ordinary phone camera:

1. **Photograph** an embossed Braille sheet.
2. **Detect** every raised dot with computer vision, group dots into Braille cells and lines.
3. **Decode** each cell into Urdu (Grade 1 letters, Grade 2 contractions, digits, punctuation).
4. **Speak** the Urdu text aloud and let the user copy, share or correct it.

No special scanner, no internet-trained model and no GPU are needed: the recogniser is a classical, explainable computer-vision pipeline that runs in well under a second on a normal PC.

### Goals

| Goal | How it is met |
|---|---|
| Work on real phone photos (shadows, flash, tilt, background clutter) | Paper mask, dot-response filter, scale normalisation, per-line skew and row fitting |
| Correct Urdu output | Mapping verified against the printed chart **and** the embossed sheet; measured against hand-made ground truth |
| Speech | Google TTS (online, natural voice) with an offline pyttsx3 fallback |
| Easy to use on a phone | Installable Progressive Web App with camera capture |
| Measurable quality | Ground-truth files, an evaluation script and automated tests with accuracy thresholds |

---

## 2. Background: how Urdu Braille works

### 2.1 The Braille cell

A Braille cell is a 2 × 3 grid of possible dot positions, numbered:

```
 1 ● ● 4
 2 ● ● 5
 3 ● ● 6
```

Each character is a set of raised dots, written as numbers, e.g. **ب = 1-2**, **ر = 1-2-3-5**. With 6 positions there are 63 possible patterns.

Physical sizes on paper (standard slate/brailler): about 2.5 mm between dots in a cell, about 6 mm from one cell to the next, about 10 mm between lines. In a photo these become pixel distances; the program measures them instead of assuming them (section 7.2).

### 2.2 Reading direction

Urdu print runs right to left, but **Urdu Braille is read left to right on the paper**, like all Braille. The project's dataset confirmed this, and the recogniser orders cells left to right. The resulting Urdu Unicode string is then displayed right to left as normal Urdu text.

### 2.3 Grade 1 and Grade 2

* **Grade 1 (uncontracted)** – one cell per letter. The full table lives in `src/mapping/urdu_braille_mapping.py` and follows the chart `dataset/grade1/printed/Grade1.png`. Where chart and embossed sheet disagreed, the sheet won (the chart misprints ڑ with ق's code; the sheet embosses ڑ as 1-2-4-5-6).
* **Two-cell letters** – ژ is written as dot 5 followed by ز.
* **Aspirated letters and vowel signs** have their own cells: بھ (2-3), پھ (2-3-5), تھ (1-2-5-6), جھ (3-5-6), چھ (1-6), زیر (1-5), پیش (1-3-6).
* **Numbers** – the number sign (3-4-5-6) makes the following cells a–j read as digits ۱ ۲ ۳ … ۰.
* **Punctuation** – colon (2-5), full stop ۔ (2-5-6).
* **Grade 2 (contracted)** – short forms that save space. The rules, transcribed from the user's contraction chart (`dataset/grade2/contraction_chart/`), are stored in `src/mapping/data/grade2_contractions.json`:

| Rule | Example |
|---|---|
| A single cell standing alone is a whole word | م → میں, ن → نہیں, ہ → ہے |
| Prefix cell (dots 5, 4-5, 4-5-6, 4-6, 5-6) + letter | dot 5 + ن → نظر, dots 4-6 + ن → ترین |
| Dot 6 + letters = compound word | dot 6 + ب → بلکہ |
| A word spelled like a listed abbreviation | ات → اب تک |
| Number sign + certain letters = word, not number | # س → ساتھ |

---

## 3. Technology stack and tools

### 3.1 Languages and runtime

| Item | Version in this project | Used for |
|---|---|---|
| Python | 3.15 (virtual environment `.venv`) | All processing, servers, tests |
| JavaScript (ES2020, no framework) | — | Mobile web app logic |
| HTML5 / CSS3 | — | Mobile web app layout and design |

### 3.2 Python libraries (`requirements.txt`)

| Library | Installed version | Role |
|---|---|---|
| **OpenCV** (`opencv-python-headless`) | 5.0 | Image decoding, resizing, colour conversion, morphology (black-hat/top-hat), Gaussian blur, connected components, drawing |
| **NumPy** | 2.5 | All array maths: peak detection, clustering, lattice fitting, least squares |
| **FastAPI** | 0.165 | REST API + serves the mobile web app |
| **Uvicorn** | 0.54 | ASGI web server that runs FastAPI |
| **Pydantic** | 2.14 | Request validation for the API (`TTSRequest`) |
| **python-multipart** | 0.0.34 | Image upload parsing in FastAPI |
| **gTTS** | 2.5 | Online Google Text-to-Speech, Urdu voice (`lang="ur"`) |
| **pyttsx3** | 2.99 | Offline text-to-speech fallback (Windows SAPI voices) |
| **Streamlit** | 1.67 | Desktop dashboard (`app.py`) |
| **Pillow** | 13.0 | Image support for Streamlit |
| **pytest** | 9.2 | Automated tests |
| **httpx** | 0.28 | Used by FastAPI's `TestClient` in API tests |

### 3.3 Front-end technologies (mobile app)

| Technology | Role |
|---|---|
| Progressive Web App (manifest + service worker) | "Add to Home Screen", runs full-screen, works offline for the app shell |
| `<input capture="environment">` | Opens the phone's rear camera directly |
| Canvas API | Shrinks large photos on the phone before upload; makes history thumbnails |
| `XMLHttpRequest` upload progress | Real upload percentage in the progress steps |
| Inline SVG | Photo with tappable cell boxes, zoomable |
| Web Audio element | Playback, speed control, read-along highlighting |
| Web Share, Clipboard, Vibration APIs | Share to WhatsApp etc., copy text, haptic feedback |
| `localStorage` | Scan history, settings (grade, font size, contrast, auto-speak) |
| Google Fonts: *Gulzar* (Nastaliq) and *Plus Jakarta Sans* | Urdu and Latin typography |

### 3.4 Development tools

| Tool | Use |
|---|---|
| Python virtual environment (`.venv`) | Isolated dependencies |
| PowerShell / batch launchers (`run_mobile.ps1`, `run_mobile.bat`) | One-click start of the mobile server |
| `scripts/evaluate_dataset.py` | Accuracy measurement against ground truth |
| `scripts/evaluate_real_sample.py` | Benchmark on a single real sheet |
| pytest | Regression tests (29 tests) |

---

## 4. System architecture

```mermaid
flowchart LR
    subgraph Client
        A[Phone camera / gallery<br/>Mobile PWA] 
        B[Streamlit dashboard]
        C[Evaluation scripts]
    end
    subgraph Server["Python backend"]
        API[FastAPI server<br/>mobile/server.py]
        R[UrduBrailleRecognizer<br/>src/recognition]
        P[ImagePreprocessor<br/>src/preprocessing]
        D[BrailleDetector<br/>src/recognition]
        M[Mapping: Grade 1 + Grade 2<br/>src/mapping]
        T[UrduTTSEngine<br/>src/tts]
    end
    G[(Google TTS<br/>online)]
    O[(pyttsx3<br/>offline)]

    A -- "POST /api/recognize" --> API
    A -- "POST /api/tts" --> API
    API --> R
    B --> R
    C --> R
    R --> P --> D --> M
    API --> T
    B --> T
    T --> G
    T -.fallback.-> O
```

The recogniser is one Python class (`UrduBrailleRecognizer`) used by all three front ends, so every interface gives the same result.

### Module responsibilities

| Module | File | Responsibility |
|---|---|---|
| Preprocessing | `src/preprocessing/image_preprocessing.py` | Resize, paper mask, dot-response map |
| Detection & layout | `src/recognition/braille_detection.py` | Find dot peaks, estimate dot pitch, build lines and rows, pair columns into cells, fit the cell grid, recover faint dots |
| Orchestration | `src/recognition/braille_recognition.py` | Runs the whole pipeline, scale normalisation, filters non-Braille lines, produces text + cell details |
| Grade 1 mapping | `src/mapping/urdu_braille_mapping.py` | Pattern → letter, digits, punctuation, two-cell letters, silent cells |
| Grade 2 mapping | `src/mapping/urdu_grade2.py` + `data/grade2_contractions.json` | Contraction rules |
| Speech | `src/tts/urdu_tts.py` | gTTS in parallel chunks, in-memory cache, offline fallback |
| Evaluation | `src/evaluation/benchmark.py` | Text normalisation, Levenshtein distance, accuracy metrics |
| Helpers | `src/utils/helpers.py` | Draw cell boxes on an image |
| Mobile API | `mobile/server.py` | REST endpoints, serves the web app |
| Mobile UI | `mobile/static/*` | PWA front end |
| Dashboard | `app.py` | Streamlit interface |

---

## 5. Repository structure

```
Braille Project/
├── app.py                         Streamlit desktop dashboard
├── requirements.txt               Python dependencies
├── run_mobile.bat / .ps1          Start the mobile app server
├── README.md                      Short project readme
├── docs/
│   └── PROJECT_DOCUMENTATION.md   This document
├── mobile/
│   ├── server.py                  FastAPI backend + static file server
│   └── static/
│       ├── index.html             App layout (Scan / Learn / History)
│       ├── styles.css             Design system, themes, animations
│       ├── app.js                 All app behaviour
│       ├── sw.js                  Service worker (offline shell)
│       ├── manifest.json          PWA manifest
│       ├── icon.svg               App icon
│       └── standee.html           Seminar/exhibition showcase page
├── src/
│   ├── preprocessing/image_preprocessing.py
│   ├── recognition/braille_detection.py
│   ├── recognition/braille_recognition.py
│   ├── mapping/urdu_braille_mapping.py
│   ├── mapping/urdu_grade2.py
│   ├── mapping/data/grade2_contractions.json
│   ├── tts/urdu_tts.py
│   ├── evaluation/benchmark.py
│   ├── translations/braille_translator.py   (legacy helper)
│   ├── utils/helpers.py
│   └── app.py                               (old copy of the dashboard, unused)
├── scripts/
│   ├── evaluate_dataset.py        Accuracy on a dataset folder
│   └── evaluate_real_sample.py    Single-sheet benchmark
├── tests/                         pytest suite (29 tests)
└── dataset/
    ├── grade1/                    12 photos of the Grade 1 alphabet sheet + ground truth + printed chart
    ├── grade2/                    17 photos of a Grade 2 sheet + contraction chart (9 pages)
    └── nbf_title_page/            NBF book title page photo + ground truth
```

---

## 6. End-to-end workflow

### 6.1 What happens when a user scans a sheet

```mermaid
sequenceDiagram
    actor U as User
    participant App as Mobile app (browser)
    participant S as FastAPI server
    participant R as Recognizer
    participant T as TTS engine

    U->>App: Take photo / pick image / tap sample
    App->>App: Shrink photo to ≤ 2400 px (canvas)
    App->>S: POST /api/recognize?grade=1&with_audio=false
    Note over App: Step list: Sending photo (live %)
    S->>R: recognize(image)
    R->>R: Preprocess → find dots → lines → cells → decode
    R-->>S: Urdu text + cells (box, dots, letter, line, word break)
    S-->>App: JSON + clean photo
    Note over App: Steps: Finding dots ✓ · Turning into Urdu ✓
    App->>App: Draw tappable photo, text, Braille view
    App->>S: POST /api/tts {text}
    S->>T: synthesize(text)
    T-->>S: MP3 (gTTS) or WAV (pyttsx3)
    S-->>App: audio
    App->>U: Plays speech, highlights each word as it is read
    U->>App: Tap a word → hear it · tap a cell → see its dots
```

### 6.2 The recognition pipeline at a glance

```mermaid
flowchart TD
    I[Input photo] --> P1[1. Resize to 1200 px wide]
    P1 --> P2[2. Paper mask<br/>ignore desk, cloth, objects]
    P2 --> P3[3. Dot-response map<br/>black-hat + ½ top-hat + blur]
    P3 --> P4[4. Peak detection<br/>local maxima + adaptive threshold]
    P4 --> P5[5. Dot pitch estimate<br/>median nearest-neighbour distance]
    P5 -->|pitch outside 11–23 px| P1b[Rescale photo and repeat 1–5]
    P5 --> P6[6. Clean-up<br/>merge doubles, drop border & weak peaks]
    P6 --> P7[7. Lines<br/>dense bands, per-line skew, row lattice]
    P7 --> P8[8. Cells<br/>pair dot columns, fit cell grid]
    P8 --> P9[9. Faint-dot recovery]
    P9 --> P10[10. Decode<br/>Grade 1 or Grade 2 rules]
    P10 --> P11[11. Line filters<br/>borders, non-Braille lines]
    P11 --> O[Urdu text + cell details]
```

---

## 7. Processing phases in detail

### 7.1 Phase 1 — Preprocessing (`ImagePreprocessor`)

**Why it is needed.** An embossed dot is not printed ink; it is a small bump that is visible only because of light: one side casts a small dark shadow, the other catches a highlight. The paper itself is white on white. Ordinary thresholding of a photo therefore fails.

| Step | What it does | Key setting |
|---|---|---|
| Resize | Scales the photo to a fixed working width so dot sizes are predictable | `target_width = 1200` |
| Grayscale | Colour is not needed for dots | — |
| **Paper mask** | Finds the sheet: the largest bright, low-saturation region (HSV). Everything else (desk, cloth, hands, phones) is ignored. If no clear background exists, the whole image counts as paper so shadows never hide dots. | brightness ≥ 0.72 × 90th percentile, saturation ≤ max(35, median + 20), 12 px safety margin |
| **Dot-response map** | Morphological **black-hat** (finds small dark shadows) + ½ **top-hat** (finds small bright highlights) with a dot-sized elliptical kernel, then Gaussian blur. Dots become sharp bright peaks; smooth lighting gradients disappear. | kernel 9 px, σ = 1.6 |

The outputs (`resized`, `gray`, `response`, `paper_mask`, plus 8-bit debug views) are passed on and shown in the Streamlit debug panel.

### 7.2 Phase 2 — Dot detection and scale normalisation

1. **Peak detection** – a pixel is a dot centre if it is the maximum in a 7 × 7 neighbourhood (non-maximum suppression) and its response passes an adaptive threshold: Otsu's method on the log of all peak strengths, never below 4.0 and never below 4 × the median peak.
2. **Dot pitch** – the median distance from each dot to its nearest neighbour. This one number (pixels between dots in a cell) makes the rest of the pipeline scale-independent.
3. **Scale normalisation** – the filter is tuned for a pitch of about 16 px. If the measured pitch falls outside 11–23 px, the photo is resized so the pitch becomes 16 and the detection is repeated. A *half-scale check* tells a genuinely distant page from a close-up whose big dots produce several peaks each.
4. **Clean-up**
   * peaks closer than 0.55 × pitch are merged (one dot, two peaks);
   * peaks within 1.2 × pitch of the image border are dropped (paper edges light up the filter);
   * peaks weaker than 0.45 × the median strength are dropped (pen scratches, paper fibres).

### 7.3 Phase 3 — Line and row layout (`BrailleDetector._build_lines`)

Braille text lines must be found even when the page is curled or slightly rotated.

1. **Dense bands** – dots are projected onto the vertical axis with a narrow Gaussian (σ = 0.35 × pitch). Rows of dots show up as density peaks; nearby rows (≤ 1.6 pitch apart, ≤ 2.6 pitch span) are grouped into one text line. Remaining dots join the nearest band.
2. **Per-band skew** – each band gets its own slope (found by testing slopes and keeping the one that makes dot rows sharpest), so a curled page does not merge lines.
3. **Row lattice** – every Braille line has exactly three dot rows at equal spacing. The program fits one row pitch for the whole page and an offset per line, scoring with a fixed 0.3 × pitch tolerance. Dots between scan rows are discarded.
4. **Ruled-line removal** – long runs of evenly spaced dots (≥ 5 dots at ≤ 1.25 pitch) are a dotted guide line, not text, and are removed.
5. **Best 3-row window** – when a band contains a few extra rows (noise), the 3 consecutive rows holding the most dots are kept.

### 7.4 Phase 4 — Cell formation

1. **Dot columns** – within a line, dots are clustered by x position into vertical columns.
2. **Greedy pairing** – two columns 0.55–1.25 × (column gap) apart form one cell (left half + right half).
3. **Lone columns** – a column with no partner could be the left or right half of a cell. It is resolved by:
   * the position of neighbouring full cells (cells of a word sit exactly one cell pitch apart);
   * a preference for the reading that gives a real letter (`_prefer_right`).
4. **Cell-grid fit** – slates and braillers emboss cells on a fixed grid: *x = phase + k × cell pitch (+ column gap for the right half)*. For each line, the program fits this grid by least squares (phase, cell pitch and column gap) and snaps every column to its nearest grid position. This corrects columns that sit a few pixels off, which otherwise split one letter into two half-cells (e.g. the ی in ایڈیشن). The grid only overrules the greedy choice when it clearly disagrees (difference ≥ 0.4 × column gap); if a line does not fit a clean grid the greedy cells are kept.
5. **Faint-dot recovery** – once the grid is known, empty dot positions inside two-column cells get a second look with a lower threshold (0.3 × median strength). This rescues shallow embossing without letting random texture in elsewhere.
6. **Word spaces** – a gap of more than 1.5 cell pitches between cells is a space between words.

### 7.5 Phase 5 — Decoding to Urdu

* **Grade 1** (`map_cells_to_urdu`): number sign + digits, two-cell letters (ژ), single-cell letters, aspirated-letter and vowel signs, punctuation. Dot 6 alone is treated as a silent mark (it appears before letters on the NBF title page and is not spoken). Unknown patterns become **؟** so they can be reviewed.
* **Grade 2** (`decode_grade2_line`): the line is split into words at spaces and each word is decoded with the rules of section 2.3, in this order: number sign → single-cell whole word → dot-6 compound → abbreviation → prefix + letter → Grade 1 letters.

### 7.6 Phase 6 — Line filters

* A line of ≥ 8 cells where one pattern makes up ≥ 80 % (usually the full six-dot cell) is a decorative border and is dropped.
* A line where more than half of the cells are unknown is printed text, a timestamp or background texture, and is dropped.

### 7.7 Phase 7 — Output

`UrduBrailleRecognizer.recognize()` returns:

| Field | Meaning |
|---|---|
| `urdu_text` | Decoded Urdu, one text line per Braille line |
| `detected_dots_count`, `detected_cells_count` | Counts |
| `dot_pitch_px` | Measured dot spacing |
| `cell_details` | Per cell: bounding box, dot pattern, Urdu character, line number, `text_line`, `space_before` |
| `prep_stages` | Intermediate images for debugging |

### 7.8 Phase 8 — Text-to-speech (`UrduTTSEngine`)

* **Primary: gTTS** (Google, Urdu voice). Long text is split into ~100-character chunks that are downloaded **in parallel** (up to 8 threads) and joined in order, which is several times faster than gTTS's default one-by-one fetching.
* **Cache**: the last 64 texts are kept in memory, so replaying or re-scanning costs nothing.
* **Fallback: pyttsx3** (offline, Windows voices) when there is no internet.
* `synthesize(text)` returns `(audio_bytes, mime_type, status)` without temporary files.

---

## 8. User interfaces

### 8.1 Mobile web app (main interface)

Started with `run_mobile.bat`; open `http://localhost:8000` on the PC or `http://<PC-IP>:8000` on a phone on the same Wi-Fi. It can be installed with **Add to Home Screen**.

**Scan tab**

| Feature | Description |
|---|---|
| Camera / Gallery / drag-and-drop / paste | Any way to provide a photo |
| Sample sheets | One tap to try the Grade 1 alphabet, the NBF title page or the Grade 2 sheet |
| Grade toggle | Grade 1 or Grade 2 decoding |
| Auto speak | Speak automatically once the text is ready |
| Progress steps | Sending photo (live %) → Finding dots & cells (shows counts) → Turning cells into Urdu |
| **Tappable photo** | Every cell is drawn on the photo (green = known, amber dashed = unclear). Tap anywhere to select the nearest cell; full-screen zoom 1×–5× |
| **Tappable text** | Urdu on a cream "paper" card in Nastaliq. Tap a word to hear it; its cells light up on the photo |
| Braille view | Each line as dot cells with the letter under each, in paper order |
| Cell inspector | Big dot cell, letter, dot numbers, "line 3 · cell 14 of 14", previous/next (← → keys), hear the letter. Stays on screen while scrolling |
| Player | Play/pause, seek bar, waveform, speeds 0.6×–1.2×, **read-along** highlight of the word being spoken |
| Unclear-cell review | A chip shows how many cells are unclear; tapping jumps to each one |
| Correct text | Edit the text and hear the corrected version |
| Copy / Share / Save .txt / Save audio | Output actions |

**Learn tab**

| Feature | Description |
|---|---|
| Chart | All letters (incl. two-cell ژ), digits with number sign, Grade 2 single-cell words. Tap to enlarge and hear |
| Dot pad | Six large dots; the matching letter appears live; build and speak words. Keyboard chords like a Perkins brailler: F D S = dots 1 2 3, J K L = dots 4 5 6 |
| Quiz | Shows a cell, pick the letter from four; score and streak |

**History tab** – last 25 scans with photo thumbnail, search, reopen (with tappable photo and cells).

**Accessibility** – high-contrast theme (yellow on black), larger/smaller Urdu text, screen-reader labels, keyboard support, reduced-motion support, haptic feedback.

### 8.2 Seminar standee page

`/standee` – a full-screen showcase page for exhibitions and seminars.

### 8.3 Streamlit dashboard (`app.py`)

`python -m streamlit run app.py` → `http://localhost:8501`. A developer-oriented view: upload, grade choice, original vs annotated image, metrics, preprocessing stages (grayscale, paper mask, dot response, dot mask), Urdu text, speech and audio download.

---

## 9. REST API reference

Base URL: `http://<host>:8000`

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | Mobile web app |
| GET | `/standee` | Seminar showcase page |
| GET | `/api/health` | Status and the PC's LAN IP |
| POST | `/api/recognize` | Recognise an uploaded image |
| POST | `/api/tts` | Urdu speech for any text |
| GET | `/api/alphabet` | Braille codes for the Learn tab |
| GET | `/api/samples` | List of sample sheets |
| GET | `/api/samples/{id}` | A sample sheet image |

### `POST /api/recognize`

Form field `file` (image). Query parameters: `grade` = 1 or 2 (default 1), `with_audio` = true/false (default true).

```json
{
  "success": true,
  "urdu_text": "ارطغرل\nبریل ایڈیشن\n…",
  "detected_dots": 739,
  "detected_cells": 151,
  "elapsed_ms": 480,
  "grade": 1,
  "image": "data:image/jpeg;base64,…",
  "image_size": [1200, 1594],
  "annotated_image": "data:image/jpeg;base64,…",
  "audio_base64": null,
  "tts_status": "Audio skipped (request it from /api/tts).",
  "cells": [
    {"bbox": [466, 473, 32, 47], "pattern": [1], "urdu_char": "ا", "line": 0, "space_before": false}
  ]
}
```

`bbox` is `[x, y, width, height]` in the coordinates of `image`. Errors: 400 for a bad grade or a non-image file, 500 if recognition fails.

### `POST /api/tts`

Body `{"text": "…"}` → `{"success": true, "audio_base64": "data:audio/mpeg;base64,…", "status": "…"}`.

---

## 10. Dataset and ground truth

| Folder | Contents | Ground truth |
|---|---|---|
| `dataset/grade1/` | 12 photos of one embossed Grade 1 alphabet sheet under different conditions: normal, dim, flash, shadow, objects on the sheet, uncropped with background, half sheets | `ground_truth/alphabet_sheet.txt` (4 lines) and `manifest.json` (which lines each photo shows) |
| `dataset/grade1/printed/` | The printed Urdu Grade 1 chart | Source of the letter table |
| `dataset/grade2/` | 17 photos of a Grade 2 sheet (complete, halves, shadowed, tilted, with objects) | Not yet available |
| `dataset/grade2/contraction_chart/` | 9 photographed pages of the Urdu Braille contraction chart | Transcribed into `grade2_contractions.json` |
| `dataset/nbf_title_page/` | NBF Braille Press title page of "ارطغرل" (10 lines: title, edition, compiler, proof-reader, press, address, city, phone numbers) | `ground_truth/title_page.txt`, built from the embossed cells and the user's spoken transcript |

**Manifest format** (`ground_truth/manifest.json`):

```json
{
  "reference": "title_page.txt",
  "braille_grade": 1,
  "images": { "grade2_nbf_clear.jpeg": {"lines": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} }
}
```

To add a new sheet: put the photo in a new folder under `dataset/`, write the correct Urdu text line by line in `ground_truth/<name>.txt`, add a `manifest.json`, then run the evaluation script with `--grade <folder>`.

---

## 11. Evaluation and results

### 11.1 Metrics (`src/evaluation/benchmark.py`)

* **Character accuracy** = 1 − (Levenshtein edit distance ÷ length of the longer text). Line breaks and repeated spaces are normalised; letters are **not** normalised, so a wrong letter always counts as an error.
* **Word accuracy** – share of words that match exactly.

### 11.2 Running it

```powershell
.\.venv\Scripts\python.exe scripts\evaluate_dataset.py --grade grade1 --show-text
.\.venv\Scripts\python.exe scripts\evaluate_dataset.py --grade nbf_title_page --show-text
```

`--annotate OUT_DIR` also saves every photo with the detected cells drawn on it.

### 11.3 Current results

| Data | Character accuracy | Notes |
|---|---|---|
| Grade 1 alphabet sheet, 10 photos | **99.3 %** | 6 photos perfect; remaining errors: one physically damaged ب on the sheet, and one faint dot in the dim photo |
| NBF title page, clear photo | **95.5 %** | An earlier 98.3 % was measured on `nbf_title_page.jpg`, which is no longer in the project, so it cannot be repeated |
| NBF title page, soft low-resolution photo | **77.7 %** | The app smooths such photos first and reads 98 % |
| Speed | ~0.06–0.4 s per photo | On a normal PC, excluding speech |

### 11.4 Progress over the project

| Stage | Effect |
|---|---|
| Original detector (fixed pixel sizes, right-to-left reading, wrong letter codes) | Most letters wrong on real photos |
| Rewritten scale-adaptive detector, corrected mapping, left-to-right reading | Most of the alphabet sheet read correctly |
| Per-line skew, row lattice, ruled-line and weak-dot filters, half-scale check | Grade 1 photos 99.3 % |
| Title page: fixed a line-merging bug and added the cell-grid fit | Title page lines no longer merge, Grade 1 kept at 99.3 % |

---

## 12. Testing

Run all tests:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

| Test file | Tests | What it checks |
|---|---|---|
| `test_mapping.py` | 8 | Every letter has a unique code, ژ two-cell letter, number sign, punctuation, silent dot 6 |
| `test_grade2.py` | 5 | Contraction rules (whole words, prefixes, dot 6, abbreviations, numbers) |
| `test_benchmark.py` | 5 | Levenshtein distance and accuracy metrics |
| `test_dataset_accuracy.py` | 2 | Real photos: every Grade 1 photo ≥ 90 %, overall ≥ 97 %; clear title page ≥ 94 % |
| `test_mobile_api.py` | 6 | Health, app and standee pages, recognise (valid image and wrong file type), speech endpoint |
| `test_preprocessing.py` | 2 | Output image shapes, cropping to the dot region |
| `test_recognition.py` | 1 | A blank image gives the "no Braille found" message instead of garbage |
| **Total** | **29** | All passing |

The dataset tests act as a safety net: any change to the detector that lowers real-photo accuracy fails the test suite.

---

## 13. Project development phases

| Phase | Work done | Outcome |
|---|---|---|
| **1. Analysis** | Studied the existing code: Streamlit app, mobile server, recogniser, mapping, TTS | Found fixed pixel geometry, right-to-left reading, duplicate/incorrect letter codes, blocking server, slow sequential TTS |
| **2. Efficiency** | TTS rewritten (parallel chunks, cache, in-memory audio); server endpoints made non-blocking; Streamlit results kept between clicks; annotations drawn in the right coordinates | Faster speech, several phones can use the server at once |
| **3. Dataset & ground truth** | User supplied Grade 1 and Grade 2 photos; ground truth and manifest written; evaluation script and benchmark module built | Accuracy became measurable |
| **4. Detector rewrite** | Scale-adaptive dot response, paper mask, adaptive peak threshold, pitch normalisation, per-line skew, row lattice, faint-dot recovery, filters for borders, ruled lines, scratches | Grade 1 accuracy 99.3 % |
| **5. Mapping correction** | Grade 1 table rebuilt from the printed chart and checked on the embossed sheet (ڑ, ژ, ں, بھ…) | Correct letters |
| **6. Grade 2** | Contraction chart (9 pages) transcribed to JSON; Grade 2 decoder with rule order; grade choice in all interfaces | Plausible Grade 2 sentences, e.g. "میں ۲۱ سال کا ہوں۔" |
| **7. Real book page** | NBF title page with spoken transcript; fixed a line-merging bug; cell-grid fitting; colon and silent dot 6 | Title page readable |
| **8. Interactive interface** | Mobile app redesigned: Scan / Learn / History, tappable photo and words, read-along speech, dot pad, quiz, history with thumbnails | Engaging, accessible app |
| **9. Documentation** | This document | — |

---

## 14. Installation and running

### 14.1 First-time setup

```powershell
cd "D:\Braille Project"
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 14.2 Run the mobile app (recommended)

```powershell
.\.venv\Scripts\python.exe mobile\server.py
```

or double-click `run_mobile.bat`. Then open:

* on the PC: `http://localhost:8000`
* on a phone (same Wi-Fi): the `http://192.168.x.x:8000` address printed in the console

Stop the server with **Ctrl + C**.

### 14.3 Run the Streamlit dashboard

```powershell
.\.venv\Scripts\python.exe -m streamlit run app.py
```

Opens `http://localhost:8501`.

### 14.4 Tips for good photos

* Light from one side (window or lamp) so the dots cast shadows.
* Phone parallel to the sheet, sheet filling most of the frame.
* Avoid strong flash straight on the paper; avoid motion blur.

---

## 15. Configuration reference

| Setting | Where | Value | Meaning |
|---|---|---|---|
| `target_width` | `ImagePreprocessor` | 1200 px | Working image width |
| `dot_kernel` | `ImagePreprocessor` | 9 px | Size of the dot filter |
| `TARGET_PITCH` | `braille_recognition.py` | 16 px | Dot spacing the filter is tuned for |
| `PITCH_TOLERANCE` | `braille_recognition.py` | 11–23 px | Outside this, the photo is rescaled |
| `MIN/MAX_WORK_WIDTH` | `braille_recognition.py` | 500 / 3600 px | Limits for rescaling |
| `WEAK_DOT_RATIO` | `braille_recognition.py` | 0.45 | Weaker peaks are treated as scratches |
| `min_strength`, `nms_size` | `BrailleDetector` | 4.0, 7 | Peak threshold floor, peak window |
| `faint_ratio` | `BrailleDetector.layout` | 0.3 | Threshold for faint-dot recovery |
| `cache_size`, `max_workers` | `UrduTTSEngine` | 64, 8 | TTS cache entries, parallel downloads |
| `ANNOTATION_MAX_SIDE` | `mobile/server.py` | 1600 px | Max size of images returned to the app |
| `MAX_UPLOAD_SIDE` | `mobile/static/app.js` | 2400 px | Phone-side photo shrink before upload |
| `SAMPLES` | `mobile/server.py` | 3 sheets | Sample sheets offered in the app |

---

## 16. Limitations and future work

| Limitation | Possible improvement |
|---|---|
| Grade 1 tests use photos of a single sheet, so results may be optimistic | Collect more distinct sheets with transcripts |
| Grade 2 accuracy is not yet measured (no ground-truth transcript) | Transcribe the Grade 2 sheet; verify the `needs_check` items in the contraction JSON |
| Dirt specks the size of a dot can be read as dots | Use dot shape (shadow + highlight pair) rather than size alone |
| Physically damaged or very shallow dots can be missed | Multi-photo fusion, or guided re-capture of a region |
| Some title-page spellings and phone digits still need confirmation from the original sheet | Confirm against the printed book |
| Speech uses Google TTS online; the offline voice is lower quality | Bundle an offline Urdu neural TTS voice |
| Double-sided (interpoint) Braille: back-side dots appear as dents | Separate bumps from dents using light direction |
| Phone history is stored only on that device | Optional account / cloud sync |

---

## 17. Glossary

| Term | Meaning |
|---|---|
| Cell | One Braille character position: 2 columns × 3 rows of possible dots |
| Dot pitch | Distance between neighbouring dots inside a cell, in pixels |
| Cell pitch | Distance from one cell to the next |
| Grade 1 / Grade 2 | Uncontracted (letter by letter) / contracted (short forms) Braille |
| Black-hat / top-hat | Morphological filters that isolate small dark / small bright features |
| Non-maximum suppression | Keeping only the strongest pixel in each neighbourhood |
| Otsu threshold | Automatic choice of a cut-off that best splits two groups of values |
| Levenshtein distance | Minimum number of insertions, deletions and substitutions to turn one text into another |
| PWA | Progressive Web App: a website that installs and behaves like a phone app |
| TTS | Text-to-speech |
| Ground truth | The known correct text used to measure accuracy |
