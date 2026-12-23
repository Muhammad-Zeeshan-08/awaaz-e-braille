"""
Visualization Helper Functions.
"""

import cv2
import numpy as np
from typing import List, Dict, Any

def draw_braille_annotations(image_bgr: np.ndarray, cell_details: List[Dict[str, Any]]) -> np.ndarray:
    """
    Overlays visual bounding boxes and dot pattern annotations onto original input image.
    """
    annotated = image_bgr.copy()

    for item in cell_details:
        # Defensive int cast: bbox values may arrive as numpy/float types
        # depending on how they were computed upstream, and cv2 drawing calls
        # require plain Python ints (newer OpenCV raises rather than truncating).
        x, y, w, h = (int(round(v)) for v in item["bbox"])
        pattern = str(item["pattern"])
        urdu_char = item["urdu_char"]

        # Draw green bounding box around detected Braille cell
        cv2.rectangle(annotated, (x, y), (x + w, y + h), (0, 255, 0), 2)

        # Draw text label overlay above bounding box
        label = f"{urdu_char} {pattern}"
        cv2.putText(annotated, label, (x, max(15, y - 5)), 
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 0, 0), 1, cv2.LINE_AA)

    return annotated