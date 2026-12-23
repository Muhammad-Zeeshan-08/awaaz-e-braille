"""Runs the Python reference engine and saves its answer for each test photo,
with the decoded pixels, so the JavaScript engine can be compared exactly.
Usage: python app/tools/dump_reference.py OUT_DIR"""
import json
import os
import sys
from pathlib import Path

# OpenCV enlarges small photos with Intel code that rounds differently on each
# kind of processor; one dot of one photo depends on it. Fix the kind.
os.environ.setdefault("OPENCV_IPP", "avx2")
import cv2  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from src.recognition.braille_recognition import UrduBrailleRecognizer  # noqa: E402

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
rec = {g: UrduBrailleRecognizer(grade=g) for g in (1, 2)}
index = []
photos = sorted((ROOT / "dataset").rglob("*.jpeg"))
for n, path in enumerate(photos):
    img = cv2.imread(str(path))
    (out / f"{n}.rgb").write_bytes(cv2.cvtColor(img, cv2.COLOR_BGR2RGB).tobytes())
    for grade in (1, 2):
        r = rec[grade].recognize(img)
        index.append({"name": str(path.relative_to(ROOT / "dataset")), "rgb": f"{n}.rgb", "w": img.shape[1], "h": img.shape[0],
                      "grade": grade, "text": r["urdu_text"] if r["cell_details"] else "", "dots": r["detected_dots_count"],
                      "cells": [["-".join(map(str, c["pattern"])), c["urdu_char"], c["text_line"], list(c["bbox"])] for c in r["cell_details"]]})
(out / "index.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
