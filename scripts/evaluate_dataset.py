"""Measure recognition accuracy on the photographed dataset.

Usage:
    python scripts/evaluate_dataset.py [--grade grade1] [--annotate OUT_DIR] [--show-text]

Reads dataset/<grade>/ground_truth/manifest.json, runs the recognizer on every
listed photo and compares its text with the ground-truth lines the photo shows.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.evaluation.benchmark import measure_transcription  # noqa: E402
from src.recognition.braille_recognition import UrduBrailleRecognizer  # noqa: E402
from src.utils.helpers import draw_braille_annotations  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--grade", default="grade1")
    parser.add_argument("--annotate", type=Path, help="Write annotated images to this folder")
    parser.add_argument("--show-text", action="store_true", help="Print recognized text per image")
    args = parser.parse_args()

    base = ROOT / "dataset" / args.grade
    manifest = json.loads((base / "ground_truth" / "manifest.json").read_text(encoding="utf-8"))
    reference_lines = (base / "ground_truth" / manifest["reference"]).read_text(encoding="utf-8").splitlines()
    recognizer = UrduBrailleRecognizer(grade=int(manifest.get("braille_grade", 1)))
    if args.annotate:
        args.annotate.mkdir(parents=True, exist_ok=True)

    print(f"{'image':40s} {'chars%':>7s} {'words%':>7s} {'edits':>5s} {'dots':>5s} {'cells':>5s} {'ms':>6s}")
    total_edits = total_chars = 0
    for name, info in manifest["images"].items():
        image = cv2.imread(str(base / name))
        if image is None:
            print(f"{name:40s} (missing)")
            continue
        reference = "\n".join(reference_lines[i - 1] for i in info["lines"])
        start = time.perf_counter()
        result = recognizer.recognize(image)
        ms = (time.perf_counter() - start) * 1000
        m = measure_transcription(reference, result["urdu_text"])
        total_edits += m.edit_distance
        total_chars += max(m.reference_characters, m.hypothesis_characters)
        print(f"{name:40s} {m.character_accuracy_percent:7.1f} {m.word_accuracy_percent:7.1f} "
              f"{m.edit_distance:5d} {result['detected_dots_count']:5d} {result['detected_cells_count']:5d} {ms:6.0f}")
        if args.show_text:
            for line in result["urdu_text"].splitlines():
                print("    " + line)
        if args.annotate:
            annotated = draw_braille_annotations(result["prep_stages"]["resized"], result["cell_details"])
            cv2.imwrite(str(args.annotate / name), annotated)

    if total_chars:
        print(f"\nOverall character accuracy: {100 * (1 - total_edits / total_chars):.1f}%")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
