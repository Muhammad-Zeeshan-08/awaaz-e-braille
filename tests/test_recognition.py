import pytest
import numpy as np

from src.recognition.braille_recognition import UrduBrailleRecognizer

def test_empty_image_recognition():
    recognizer = UrduBrailleRecognizer()
    # Blank black image with no dots
    blank_img = np.zeros((200, 400, 3), dtype=np.uint8)
    
    results = recognizer.recognize(blank_img)
    assert results["detected_dots_count"] == 0
    assert results["detected_cells_count"] == 0
    assert "کوئی بھی بريل متن دريافت نہیں ہوا" in results["urdu_text"]