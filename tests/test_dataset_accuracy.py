"""Regression check on the real photographed Grade 1 sheet (dataset/grade1).

Skipped when the dataset folder is not present.
"""
import json
from pathlib import Path

import cv2
import pytest

from src.evaluation.benchmark import measure_transcription
from src.recognition.braille_recognition import UrduBrailleRecognizer

BASE = Path(__file__).resolve().parents[1] / "dataset" / "grade1"
MANIFEST = BASE / "ground_truth" / "manifest.json"


@pytest.mark.skipif(not MANIFEST.exists(), reason="dataset/grade1 not available")
def test_grade1_photos_character_accuracy():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    reference = (BASE / "ground_truth" / manifest["reference"]).read_text(encoding="utf-8").splitlines()
    recognizer = UrduBrailleRecognizer()
    edits = chars = 0
    for name, info in manifest["images"].items():
        image = cv2.imread(str(BASE / name))
        assert image is not None, name
        expected = "\n".join(reference[i - 1] for i in info["lines"])
        m = measure_transcription(expected, recognizer.recognize(image)["urdu_text"])
        assert m.character_accuracy_percent >= 90, (name, m)
        edits += m.edit_distance
        chars += max(m.reference_characters, m.hypothesis_characters)
    assert 1 - edits / chars >= 0.97


TITLE = Path(__file__).resolve().parents[1] / "dataset" / "nbf_title_page"


@pytest.mark.skipif(not (TITLE / "ground_truth" / "manifest.json").exists(), reason="NBF title page not available")
def test_nbf_title_page_accuracy():
    """A second, denser sheet: catches lines merging and cell-grid slips."""
    manifest = json.loads((TITLE / "ground_truth" / "manifest.json").read_text(encoding="utf-8"))
    expected = (TITLE / "ground_truth" / manifest["reference"]).read_text(encoding="utf-8").strip()
    recognizer = UrduBrailleRecognizer(grade=manifest.get("braille_grade", 1))
    for name, info in manifest["images"].items():
        if info.get("app_only"):
            continue  # turned or framed photos, which only the phone app handles
        image = cv2.imread(str(TITLE / name))
        assert image is not None, name
        text = recognizer.recognize(image)["urdu_text"]
        accuracy = measure_transcription(expected, text).character_accuracy_percent
        print(name, accuracy)
        assert accuracy >= (75 if "note" in info else 94), name
