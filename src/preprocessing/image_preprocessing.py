"""
Preprocessing for photographed embossed Braille.

Embossed dots show up in a photo as a small dark crescent (shadow) next to a
bright crescent (highlight) on otherwise smooth paper. We turn that into a
"dot response" map: black-hat + top-hat with a dot-sized kernel, then a small
Gaussian. Dots become sharp peaks; smooth lighting gradients and shadows
vanish. Peaks are picked in the detector.

A paper mask keeps the cloth, desk and objects around the sheet out of the
search; those textures produce many dot-like peaks.
"""

from typing import Dict, Optional

import cv2
import numpy as np


class ImagePreprocessor:

    def __init__(self, target_width: int = 1200, dot_kernel: int = 9):
        self.target_width = target_width
        self.dot_kernel = dot_kernel

    def resize(self, image: np.ndarray, target_width: Optional[int] = None) -> np.ndarray:
        target_width = target_width or self.target_width
        h, w = image.shape[:2]
        if w == 0 or h == 0:
            return image
        new_height = max(1, int(round(target_width * h / w)))
        interpolation = cv2.INTER_AREA if target_width < w else cv2.INTER_CUBIC
        return cv2.resize(image, (target_width, new_height), interpolation=interpolation)

    def auto_crop_to_content(self, image: np.ndarray, padding_ratio: float = 0.06) -> np.ndarray:
        """Crops to the region containing dot-like blobs (kept for callers that
        want a tight crop; the recognition pipeline uses paper_mask instead)."""
        img_h, img_w = image.shape[:2]
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if image.ndim == 3 else image

        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        blackhat = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, kernel)
        _, mask = cv2.threshold(blackhat, 12, 255, cv2.THRESH_BINARY)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

        num_labels, _, stats, centroids = cv2.connectedComponentsWithStats(mask, connectivity=8)
        if num_labels <= 1:
            return image
        areas = stats[1:, cv2.CC_STAT_AREA]
        good = [i + 1 for i, a in enumerate(areas) if a >= 5]
        if not good:
            return image

        xs, ys = centroids[good, 0], centroids[good, 1]
        x_lo, x_hi = np.percentile(xs, [1, 99])
        y_lo, y_hi = np.percentile(ys, [1, 99])
        pad_x = padding_ratio * max(x_hi - x_lo, 1.0)
        pad_y = padding_ratio * max(y_hi - y_lo, 1.0)
        x1, y1 = max(0, int(x_lo - pad_x)), max(0, int(y_lo - pad_y))
        x2, y2 = min(img_w, int(x_hi + pad_x)), min(img_h, int(y_hi + pad_y))
        if (x2 - x1) < 0.1 * img_w or (y2 - y1) < 0.1 * img_h:
            return image
        return image[y1:y2, x1:x2]

    @staticmethod
    def paper_mask(image_bgr: np.ndarray, margin: int = 12) -> np.ndarray:
        """255 where the Braille paper is, 0 elsewhere.

        Paper is the large, bright, unsaturated region. If no clearly darker or
        more colourful surrounding exists (an already-cropped photo, or just a
        soft shadow on the page) the whole image counts as paper, so shadows
        never hide real dots.
        """
        h, w = image_bgr.shape[:2]
        full = np.full((h, w), 255, np.uint8)
        if image_bgr.ndim != 3 or h < 32 or w < 32:
            return full

        small_scale = 256.0 / max(h, w)
        small = cv2.resize(image_bgr, None, fx=small_scale, fy=small_scale, interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        value = cv2.GaussianBlur(hsv[:, :, 2], (5, 5), 0)
        sat = cv2.GaussianBlur(hsv[:, :, 1], (5, 5), 0)

        # Paper is bright relative to the brightest part of the frame and has
        # low colour saturation; background cloth/desk fails one or the other.
        bright_ref = float(np.percentile(value, 90))
        paper = (value >= 0.72 * bright_ref) & (sat <= max(35.0, float(np.percentile(sat, 50)) + 20.0))
        paper = paper.astype(np.uint8) * 255

        n, labels, stats, _ = cv2.connectedComponentsWithStats(paper, connectivity=4)
        if n <= 1:
            return full
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        if stats[largest, cv2.CC_STAT_AREA] < 0.15 * paper.size:
            return full
        if stats[largest, cv2.CC_STAT_AREA] > 0.97 * paper.size:
            return full
        mask_small = np.where(labels == largest, 255, 0).astype(np.uint8)
        # Close small gaps (dots themselves, pen marks) but keep objects out.
        mask_small = cv2.morphologyEx(mask_small, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))

        mask = cv2.resize(mask_small, (w, h), interpolation=cv2.INTER_NEAREST)
        if margin > 0:
            mask = cv2.erode(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * margin + 1, 2 * margin + 1)))
        return mask

    def dot_response(self, gray: np.ndarray) -> np.ndarray:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (self.dot_kernel, self.dot_kernel))
        dark = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, k).astype(np.float32)
        bright = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, k).astype(np.float32)
        return cv2.GaussianBlur(dark + 0.5 * bright, (0, 0), 1.6)

    def process(self, raw_bgr_image: np.ndarray, target_width: Optional[int] = None) -> Dict[str, np.ndarray]:
        resized = self.resize(raw_bgr_image, target_width)
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY) if resized.ndim == 3 else resized
        color = resized if resized.ndim == 3 else cv2.cvtColor(resized, cv2.COLOR_GRAY2BGR)

        response = self.dot_response(gray)
        mask = self.paper_mask(color)
        response = np.where(mask > 0, response, 0).astype(np.float32)

        # 8-bit views for the dashboard's debug panel.
        enhanced = cv2.normalize(response, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
        _, binary = cv2.threshold(enhanced, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

        return {
            "resized": resized,
            "gray": gray,
            "enhanced": enhanced,
            "blurred": enhanced,
            "binary": binary,
            "response": response,
            "paper_mask": mask,
        }
