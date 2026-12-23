import cv2
import numpy as np
from src.preprocessing.image_preprocessing import ImagePreprocessor


def test_preprocessing_pipeline_shapes():
    preprocessor = ImagePreprocessor(target_width=400)
    # No embossing/ink signal at all -> auto_crop_to_content should leave the
    # image untouched rather than guessing at a crop.
    dummy_img = np.zeros((100, 100, 3), dtype=np.uint8)

    results = preprocessor.process(dummy_img)

    assert "gray" in results
    assert "binary" in results
    assert results["gray"].shape[1] == 400
    assert results["gray"].shape[0] == 400


def test_auto_crop_to_content_crops_to_dot_region():
    preprocessor = ImagePreprocessor()
    # A blank page with a tight cluster of dark dots in one corner, and
    # nothing elsewhere, mimicking a Braille region within a larger scan.
    img = np.full((300, 300, 3), 255, dtype=np.uint8)
    for cy in range(40, 90, 10):
        for cx in range(40, 90, 10):
            cv2.circle(img, (cx, cy), 3, (0, 0, 0), -1)

    cropped = preprocessor.auto_crop_to_content(img)

    # Should be substantially smaller than the original, tightened around
    # the dot cluster rather than chopped by fixed percentages.
    assert cropped.shape[0] < img.shape[0]
    assert cropped.shape[1] < img.shape[1]