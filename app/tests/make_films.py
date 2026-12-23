"""Films for the fake camera used by e2e.cjs: a hand-held Braille page, and
flash cards with one embossed letter each.  python tests/make_films.py OUT_DIR"""
import sys
from pathlib import Path

import cv2
import numpy as np

W, H, FPS = 960, 1280, 8
ROOT = Path(__file__).resolve().parents[2]


def write(path, frames):
    with open(path, "wb") as f:
        f.write(f"YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420mpeg2\n".encode())
        for fr in frames:
            f.write(b"FRAME\n" + cv2.cvtColor(fr, cv2.COLOR_BGR2YUV_I420).tobytes())


def hand(img, n, seed=0):
    """n frames of a still picture seen by an unsteady hand."""
    rng = np.random.default_rng(seed)
    for i in range(n):
        dx, dy = 2.5 * np.sin(i / 5), 2 * np.cos(i / 7)
        out = cv2.warpAffine(img, np.float32([[1, 0, dx], [0, 1, dy]]), (W, H), borderMode=cv2.BORDER_REPLICATE)
        yield (out + rng.normal(0, 1.5, out.shape)).clip(0, 255).astype(np.uint8)


def page(path):
    img = cv2.imread(str(path))
    s = min(W / img.shape[1], H / img.shape[0])
    img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    out = np.full((H, W, 3), 45, np.uint8)
    y, x = (H - img.shape[0]) // 2, (W - img.shape[1]) // 2
    out[y:y + img.shape[0], x:x + img.shape[1]] = img
    return out


def card(dots, pitch=70):
    """An off-white card on a dark table with one raised cell lit from the side."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    shade = np.zeros((H, W), np.float32)
    r = pitch * 0.3
    for d in dots:
        cx, cy = W / 2 + (d > 3) * pitch - pitch / 2, H / 2 + ((d - 1) % 3 - 1) * pitch
        shade += np.exp(-((xx - cx + r / 2) ** 2 + (yy - cy + r / 2) ** 2) / (r * r)) * 26
        shade -= np.exp(-((xx - cx - r / 2) ** 2 + (yy - cy - r / 2) ** 2) / (r * r)) * 60
    light = 205 - 12 * xx / W + shade
    inside = (xx > 130) & (xx < W - 130) & (yy > 280) & (yy < H - 280)
    g = np.where(inside, light, 60).clip(0, 255).astype(np.uint8)
    return cv2.GaussianBlur(cv2.merge([g, g, g]), (0, 0), 1.2)


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    write(out / "page.y4m", hand(page(ROOT / "dataset/grade1/G1_complete_wo_crop.jpeg"), 40))
    write(out / "card.y4m", hand(card([1, 2]), 40))          # the letter be
    write(out / "card2.y4m", hand(card([1, 2, 3, 4]), 40))   # the letter pe
    for n, d in (("card", [1, 2]), ("card2", [1, 2, 3, 4])):
        cv2.imwrite(str(out / f"{n}.png"), card(d))
