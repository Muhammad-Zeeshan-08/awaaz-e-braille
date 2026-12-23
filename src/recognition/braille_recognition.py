"""
Braille Recognition Orchestration Engine.
"""

from typing import Any, Dict, List

import numpy as np

from src.mapping.urdu_braille_mapping import KNOWN_PATTERNS, UNKNOWN_CHAR, map_cells_to_urdu
from src.mapping.urdu_grade2 import decode_grade2_line, grade2_patterns, load_grade2
from src.preprocessing.image_preprocessing import ImagePreprocessor
from src.recognition.braille_detection import BrailleDetector

NO_TEXT_MESSAGE = "کوئی بھی بريل متن دريافت نہیں ہوا"

# Dot pitch (pixels between neighbouring dots of a cell) the dot-response
# kernel is tuned for. Photos far from it are rescaled once and re-run.
TARGET_PITCH = 16.0
PITCH_TOLERANCE = (11.0, 23.0)
MAX_WORK_WIDTH = 3600
MIN_WORK_WIDTH = 500
WEAK_DOT_RATIO = 0.45


class UrduBrailleRecognizer:
    def __init__(self, grade: int = 1):
        """grade=1 reads letter by letter; grade=2 also expands contractions."""
        if grade not in (1, 2):
            raise ValueError("grade must be 1 or 2")
        self.grade = grade
        self.preprocessor = ImagePreprocessor()
        known = set(KNOWN_PATTERNS) | set(load_grade2()["signs"])
        if grade == 2:
            known |= set(grade2_patterns())
        self.detector = BrailleDetector(known_patterns=known)

    def _decode_line(self, cells: List[Dict[str, Any]]) -> List[str]:
        patterns = [cell["pattern"] for cell in cells]
        if self.grade == 2:
            return decode_grade2_line(patterns, [cell["space_before"] for cell in cells])
        signs = load_grade2()["signs"]
        chars = map_cells_to_urdu(patterns)
        # Aspirated letters (بھ, پھ ...) and زیر/پیش have their own cells.
        return [signs.get(tuple(p), c) if c == UNKNOWN_CHAR else c for p, c in zip(patterns, chars)]

    def _detect(self, raw_bgr_image: np.ndarray, width: int = None):
        prep = self.preprocessor.process(raw_bgr_image, width)
        peaks = self.detector.find_dot_peaks(prep["response"])
        pitch = self.detector.estimate_pitch(peaks)
        peaks = self.detector.merge_close_peaks(peaks, 0.55 * pitch)
        peaks = self.detector.drop_torn_edges(peaks, pitch)
        # Paper edges and the frame border light up the dot filter; no real
        # dot sits right at the edge of a photo.
        h, w = prep["response"].shape[:2]
        margin = 1.2 * pitch
        inside = ((peaks[:, 0] >= margin) & (peaks[:, 0] <= w - 1 - margin)
                  & (peaks[:, 1] >= margin) & (peaks[:, 1] <= h - 1 - margin))
        peaks = peaks[inside]
        # Pen scratches and paper fibres pass the noise cut-off but are much
        # fainter than embossed dots (measured: <0.35x vs >0.7x the median).
        if len(peaks) >= 10:
            peaks = peaks[peaks[:, 2] >= WEAK_DOT_RATIO * np.median(peaks[:, 2])]
        return prep, peaks, pitch

    def recognize(self, raw_bgr_image: np.ndarray) -> Dict[str, Any]:
        """
        Executes end-to-end Braille extraction pipeline.
        Returns extracted text, detected cell counts, intermediate visual steps, and decoded patterns.
        """
        prep, peaks, pitch = self._detect(raw_bgr_image)

        # Scale normalisation: close-ups and very wide shots are re-run at a
        # size where dots match the detector's kernel.
        width = prep["resized"].shape[1]
        estimate = pitch
        if len(peaks) >= 6 and pitch < PITCH_TOLERANCE[0]:
            # A small pitch is either a far-away page (real) or a close-up whose
            # big dots each give several peaks (artefact). Halving the image
            # halves a real pitch; an artefact one does not shrink with it.
            _, half_peaks, half_pitch = self._detect(raw_bgr_image, max(MIN_WORK_WIDTH // 2, width // 2))
            if len(half_peaks) >= 6 and not (0.35 <= half_pitch / pitch <= 0.65):
                estimate = 2 * half_pitch
        if len(peaks) >= 6 and not (PITCH_TOLERANCE[0] <= estimate <= PITCH_TOLERANCE[1]):
            new_width = int(np.clip(width * TARGET_PITCH / estimate, MIN_WORK_WIDTH, MAX_WORK_WIDTH))
            if abs(new_width - width) > 0.1 * width:
                prep, peaks, pitch = self._detect(raw_bgr_image, new_width)

        lines = self.detector.layout(peaks, pitch, prep["response"]) if len(peaks) else []

        cell_details: List[Dict[str, Any]] = []
        output_lines = []
        for cells in lines:
            # A long run of one repeated cell (usually the full six-dot cell)
            # is a decorative border, not text.
            patterns = [cell["pattern"] for cell in cells]
            if len(cells) >= 8 and max(patterns.count(p) for p in set(patterns)) >= 0.8 * len(cells):
                continue
            chars = self._decode_line(cells)
            # Lines that are mostly unknown patterns are printed text, a
            # timestamp or background texture, not Braille.
            unknown = sum(c == UNKNOWN_CHAR for c in chars)
            if len(cells) >= 3 and unknown > 0.5 * len(cells):
                continue
            # A dotted line at the end of a page: half of it one cell, and part
            # of the rest no letter at all.
            if len(cells) >= 8 and unknown >= 0.25 * len(cells) and max(patterns.count(p) for p in set(patterns)) >= 0.5 * len(cells):
                continue
            text = []
            line_details = []
            for cell, char in zip(cells, chars):
                if cell["space_before"] and text:
                    text.append(" ")
                text.append(char)
                line_details.append({
                    "bbox": cell["bbox"],
                    "pattern": cell["pattern"],
                    "urdu_char": char,
                    "line": cell["line"],
                    # Index of the line in urdu_text and whether a word starts here.
                    "text_line": len(output_lines),
                    "space_before": bool(cell["space_before"]),
                })
            line_text = "".join(text).strip()
            if line_text:
                output_lines.append(line_text)
                cell_details.extend(line_details)

        output_urdu_text = "\n".join(output_lines)
        return {
            "urdu_text": output_urdu_text if output_urdu_text else NO_TEXT_MESSAGE,
            "detected_cells_count": len(cell_details),
            "detected_dots_count": int(len(peaks)),
            "cell_details": cell_details,
            "dot_pitch_px": float(pitch),
            "prep_stages": prep,
        }
