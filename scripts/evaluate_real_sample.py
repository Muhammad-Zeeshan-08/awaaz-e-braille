"""Run the authoritative real-sheet benchmark supplied by NBF Braille Press."""

from pathlib import Path
import sys

import cv2

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.evaluation.benchmark import evaluate
from src.recognition.braille_recognition import UrduBrailleRecognizer


def main() -> None:
    image_path = ROOT / "tests" / "fixtures" / "real_embossed_urdu_braille.jpeg"
    reference_path = ROOT / "tests" / "data" / "real_embossed_reference.txt"
    image = cv2.imread(str(image_path))
    if image is None:
        raise FileNotFoundError(f"Sample image not found: {image_path}")

    result = UrduBrailleRecognizer().recognize(image)
    metrics = evaluate(reference_path.read_text(encoding="utf-8"), result["urdu_text"])
    print(f"Dots: {result['detected_dots_count']}")
    print(f"Cells: {result['detected_cells_count']}")
    print(f"Character accuracy: {metrics.character_accuracy:.2f}%")
    print(f"Edit distance: {metrics.edit_distance}")


if __name__ == "__main__":
    main()
