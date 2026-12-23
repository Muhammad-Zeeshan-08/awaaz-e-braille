"""
Mobile Web App / REST API Backend for Urdu Braille Recognition & TTS.
Serves the same app as the Android version (app/www) as a web app, and the API of
the first web version, whose page is still at /classic.
"""

from __future__ import annotations

import base64
import mimetypes
import socket
import sys
import time
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
import uvicorn
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# Ensure project root is in sys.path
PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.mapping.urdu_braille_mapping import (
    BRAILLE_TO_URDU_LETTERS,
    BRAILLE_TO_URDU_NUMBERS,
    BRAILLE_TO_URDU_PUNCTUATION,
    BRAILLE_TO_URDU_TWO_CELL,
    NUMBER_SIGN,
)
from src.mapping.urdu_grade2 import load_grade2
from src.recognition.braille_recognition import UrduBrailleRecognizer
from src.tts.urdu_tts import UrduTTSEngine
from src.utils.helpers import draw_braille_annotations

# Windows can have .js registered as plain text, which browsers refuse to run.
for ext, mime in ((".js", "text/javascript"), (".css", "text/css"), (".svg", "image/svg+xml"), (".woff2", "font/woff2"), (".mp3", "audio/mpeg")):
    mimetypes.add_type(mime, ext)

STATIC_DIR = Path(__file__).resolve().parent / "static"
APP_DIR = PROJECT_ROOT / "app" / "www"
DATASET_DIR = PROJECT_ROOT / "dataset"
# Demo sheets offered in the app ("Try a sample"): label -> path under dataset/.
SAMPLES = {
    "grade1-alphabet": ("Grade 1 · حروفِ تہجی", "grade1/G1_complete1.jpeg", 1),
    "title-page": ("کتاب کا سرورق · NBF", "nbf_title_page/grade2_nbf_clear.jpeg", 1),
    "grade2-sheet": ("Grade 2 · مخففات", "grade2/G2_complete.jpeg", 2),
}

app = FastAPI(
    title="Urdu Braille AI Mobile API",
    description="Mobile-optimized REST API for Braille detection and Urdu TTS",
    version="1.0.0",
)

# Enable CORS for flexible mobile development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize engines
recognizers = {1: UrduBrailleRecognizer(grade=1), 2: UrduBrailleRecognizer(grade=2)}
tts_engine = UrduTTSEngine()


def get_local_ip() -> str:
    """Detect the machine's local LAN IP address for easy phone connection."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        # Does not actually send data; used to determine local outbound interface
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


class TTSRequest(BaseModel):
    text: str


@app.get("/")
async def serve_app():
    """The app itself, told that this server can speak Urdu for browsers that cannot."""
    page = (APP_DIR / "index.html").read_text(encoding="utf-8")
    return HTMLResponse(page.replace("<body>", '<body data-tts="api/tts">', 1), headers={"Cache-Control": "no-cache"})


@app.get("/classic")
async def serve_index():
    """The first web version."""
    index_path = STATIC_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Mobile frontend not found.")
    return FileResponse(str(index_path))


@app.get("/standee")
async def serve_standee():
    """Serve the interactive seminar standee showcase."""
    standee_path = STATIC_DIR / "standee.html"
    if not standee_path.exists():
        raise HTTPException(status_code=404, detail="Standee showcase not found.")
    return FileResponse(str(standee_path))


@app.get("/api/health")
async def health_check():
    """Health check endpoint."""
    return {
        "status": "healthy",
        "app": "Urdu Braille AI Mobile",
        "version": "1.0.0",
        "local_ip": get_local_ip(),
    }


NO_TEXT_MESSAGE = "کوئی بھی بريل متن دريافت نہیں ہوا"

# Longest side of the annotated preview sent back to the phone. The cell boxes
# live in the preprocessed (cropped + resized) image's coordinates, so we draw
# on that image; this cap only matters if the preprocessor width is raised.
ANNOTATION_MAX_SIDE = 1600


def _to_data_url(data: bytes, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(data).decode('ascii')}"


def _clean_preview(results: dict) -> tuple[Optional[str], int, int, float]:
    """The photo the cell boxes refer to, as JPEG, plus its size and the scale
    applied (the app draws the boxes itself, so they stay tappable)."""
    base = results["prep_stages"]["resized"]
    h, w = base.shape[:2]
    scale = min(1.0, ANNOTATION_MAX_SIDE / max(h, w))
    if scale < 1:
        base = cv2.resize(base, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    ok, encoded = cv2.imencode(".jpg", base, [cv2.IMWRITE_JPEG_QUALITY, 82])
    return (_to_data_url(encoded.tobytes(), "image/jpeg") if ok else None), base.shape[1], base.shape[0], scale


def _annotated_preview(results: dict) -> Optional[str]:
    base = results["prep_stages"]["resized"]
    annotated = draw_braille_annotations(base, results["cell_details"])
    h, w = annotated.shape[:2]
    scale = ANNOTATION_MAX_SIDE / max(h, w)
    if scale < 1:
        annotated = cv2.resize(annotated, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    ok, encoded = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return _to_data_url(encoded.tobytes(), "image/jpeg") if ok else None


# Plain ``def`` (not ``async def``) on purpose: recognition is CPU-bound and
# TTS does blocking network I/O. FastAPI runs sync endpoints in a thread pool,
# so one slow scan no longer freezes every other phone connected to the server.
@app.post("/api/recognize")
def recognize_braille(file: UploadFile = File(...), with_audio: bool = True, grade: int = 1):
    """
    Accepts an uploaded Braille image, processes it through the computer vision pipeline,
    extracts Urdu text, annotates detected cells, and (unless ``with_audio=false``)
    synthesizes audio. ``grade=2`` expands Grade 2 contractions.
    """
    if grade not in recognizers:
        raise HTTPException(status_code=400, detail="grade must be 1 or 2.")
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be a valid image.")

    start_time = time.perf_counter()
    contents = file.file.read()
    image_bgr = cv2.imdecode(np.frombuffer(contents, np.uint8), cv2.IMREAD_COLOR)
    if image_bgr is None:
        raise HTTPException(status_code=400, detail="Could not decode image.")

    try:
        results = recognizers[grade].recognize(image_bgr)
        urdu_text = results["urdu_text"]
        annotated_b64 = _annotated_preview(results)
        image_b64, image_w, image_h, scale = _clean_preview(results)

        audio_b64 = None
        if not with_audio:
            tts_status = "Audio skipped (request it from /api/tts)."
        elif urdu_text and urdu_text.strip() and NO_TEXT_MESSAGE not in urdu_text:
            audio, mime, tts_status = tts_engine.synthesize(urdu_text)
            if audio:
                audio_b64 = _to_data_url(audio, mime)
        else:
            tts_status = "No Braille text detected to speak."

        elapsed_ms = round((time.perf_counter() - start_time) * 1000)

        serializable_cells = [
            {
                "bbox": [int(round(v * scale)) for v in cell["bbox"]],
                "pattern": [int(p) for p in cell["pattern"]],
                "urdu_char": str(cell["urdu_char"]),
                "line": int(cell.get("text_line", 0)),
                "space_before": bool(cell.get("space_before", False)),
            }
            for cell in results.get("cell_details", [])
        ]

        return JSONResponse({
            "success": True,
            "urdu_text": urdu_text,
            "detected_dots": int(results["detected_dots_count"]),
            "detected_cells": int(results["detected_cells_count"]),
            "elapsed_ms": elapsed_ms,
            "annotated_image": annotated_b64,
            "image": image_b64,
            "image_size": [image_w, image_h],
            "grade": grade,
            "audio_base64": audio_b64,
            "tts_status": tts_status,
            "cells": serializable_cells,
        })

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Recognition failed: {str(e)}")


def _pattern_text(pattern) -> str:
    return "-".join(str(p) for p in pattern)


@app.get("/api/alphabet")
def alphabet():
    """Braille codes for the app's Learn tab: letters, two-cell letters,
    digits, punctuation and Grade 2 single-cell whole-word contractions."""
    letters = [{"char": c, "pattern": list(p)} for p, c in BRAILLE_TO_URDU_LETTERS.items()]
    two_cell = [{"char": c, "cells": [list(a), list(b)]} for (a, b), c in BRAILLE_TO_URDU_TWO_CELL.items()]
    digits = [{"char": c, "pattern": list(p)} for p, c in BRAILLE_TO_URDU_NUMBERS.items()]
    punctuation = [{"char": c, "pattern": list(p)} for p, c in BRAILLE_TO_URDU_PUNCTUATION.items()]
    letter_codes = {c: list(p) for p, c in BRAILLE_TO_URDU_LETTERS.items()}
    g2 = load_grade2()
    signs = {c: list(p) for p, c in g2["signs"].items()}
    words = []
    for letter, word in g2["whole_word"].items():
        pattern = letter_codes.get(letter) or signs.get(letter)
        if pattern:
            words.append({"char": letter, "word": word, "pattern": pattern})
    return {
        "letters": letters,
        "two_cell": two_cell,
        "digits": digits,
        "number_sign": list(NUMBER_SIGN),
        "punctuation": punctuation,
        "grade2_words": words,
    }


@app.get("/api/samples")
def list_samples():
    return [
        {"id": key, "label": label, "grade": grade}
        for key, (label, rel, grade) in SAMPLES.items()
        if (DATASET_DIR / rel).exists()
    ]


@app.get("/api/samples/{sample_id}")
def get_sample(sample_id: str):
    entry = SAMPLES.get(sample_id)
    if not entry or not (DATASET_DIR / entry[1]).exists():
        raise HTTPException(status_code=404, detail="Sample not found.")
    return FileResponse(str(DATASET_DIR / entry[1]), media_type="image/jpeg")


@app.post("/api/tts")
def synthesize_speech(req: TTSRequest):
    """Generates audio for custom Urdu text."""
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    audio, mime, status = tts_engine.synthesize(req.text)
    if not audio:
        raise HTTPException(status_code=500, detail=f"TTS Generation failed: {status}")
    return {
        "success": True,
        "audio_base64": _to_data_url(audio, mime),
        "status": status,
    }


# Mount static assets directory
if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
# Last, so the routes above win: the app's scripts, styles, sounds and fonts.
app.mount("/", StaticFiles(directory=str(APP_DIR), html=True), name="app")


def run_server(host: str = "0.0.0.0", port: int = 8000):
    """Launches the Uvicorn web server."""
    local_ip = get_local_ip()
    print("=" * 64)
    print("  Urdu Braille AI Mobile App Server is Running!")
    print("=" * 64)
    print(f"  • Local Computer:   http://localhost:{port}")
    print(f"  • Mobile Phone URL: http://{local_ip}:{port}")
    print(f"  • Seminar Standee:  http://{local_ip}:{port}/standee")
    print("-" * 64)
    print("  Tip: Open the Mobile Phone URL in your phone's browser")
    print("  (Chrome/Safari) while on the same Wi-Fi network.")
    print("=" * 64)
    uvicorn.run(app, host=host, port=port)


if __name__ == "__main__":
    run_server()
