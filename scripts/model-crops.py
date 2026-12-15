"""
Card crops for our model shots (operator 2026-12-15: "상의면 상의 클로즈업, 하의면 하의 클로즈업").

Full-body shots make the garment small in a 4:5 card. This finds body landmarks
(shoulders, hips, knees, feet) with MediaPipe Pose and writes, per photo, a 4:5
crop box for each garment kind:

  top     chin .. upper thigh          (tops, bras, sweaters)
  outer   chin .. above the knee       (jackets, parkas — they run longer)
  bottom  waist .. feet                (pants, leggings, shorts)

Boxes are fractions of the image ([x0, y0, x1, y1]). scripts/import-catalog.mjs
reads scripts/model-crops.json and picks the box by product category; bags and
accessories, and photos where the pose is unclear, keep the whole frame.

Run after adding photos to 모델착용/, then `npm run catalog:import`:
  ~/vision-env/bin/python scripts/model-crops.py

One-time setup (mediapipe 0.10.x — 1.x needs libGLESv2, which this WSL lacks):
  python3 -m venv ~/vision-env
  ~/vision-env/bin/pip install "mediapipe==0.10.21" pillow
  mkdir -p ~/vision-env/models && curl -fsSL -o ~/vision-env/models/pose_landmarker_full.task \
    https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task
"""
import json
import os
import sys

import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "모델착용")
OUT = os.path.join(ROOT, "scripts", "model-crops.json")
MODEL = os.path.expanduser("~/vision-env/models/pose_landmarker_full.task")

ASPECT = 4 / 5          # card width / height
MIN_H = 0.5             # never zoom tighter than half the frame — small sources get soft
MAX_H = 0.92            # a box this tall is barely a crop; keep the whole frame instead
VIS = 0.5               # landmark visibility needed to trust it


def clamp_box(cx, y0, y1, W, H):
    """4:5 box around (cx, y0..y1) in pixels, kept inside the image. None = not worth cropping."""
    h = (y1 - y0)
    h = max(h, MIN_H * H)
    mid = (y0 + y1) / 2
    w = h * ASPECT
    if w > W:  # too wide for the frame: grow height to the frame's width instead
        w = W
        h = W / ASPECT
    if h > H:
        h = H
        w = h * ASPECT
    if h / H > MAX_H:
        return None
    x0 = min(max(cx - w / 2, 0), W - w)
    top = min(max(mid - h / 2, 0), H - h)
    return [round(x0 / W, 4), round(top / H, 4), round((x0 + w) / W, 4), round((top + h) / H, 4)]


def boxes_for(lm, W, H):
    P = lambda i: (lm[i].x * W, lm[i].y * H, lm[i].visibility)
    sh = [P(11), P(12)]
    hp = [P(23), P(24)]
    if min(v for _, _, v in sh + hp) < VIS:
        return None
    sh_y = sum(y for _, y, _ in sh) / 2
    hip_y = sum(y for _, y, _ in hp) / 2
    T = hip_y - sh_y
    if T <= 0:
        return None
    cx_up = sum(x for x, _, _ in sh + hp) / 4
    out = {
        "top": clamp_box(cx_up, sh_y - 0.45 * T, hip_y + 0.45 * T, W, H),
        "outer": clamp_box(cx_up, sh_y - 0.45 * T, hip_y + 0.95 * T, W, H),
    }
    feet = [P(i) for i in (27, 28, 29, 30, 31, 32) if lm[i].visibility >= VIS]
    knees = [P(i) for i in (25, 26) if lm[i].visibility >= VIS]
    if feet:
        low = max(y for _, y, _ in feet) + 0.1 * T
        cx_low = (sum(x for x, _, _ in hp) + sum(x for x, _, _ in feet)) / (2 + len(feet))
        out["bottom"] = clamp_box(cx_low, hip_y - 0.4 * T, low, W, H)
    elif knees:
        out["bottom"] = clamp_box(sum(x for x, _, _ in hp) / 2, hip_y - 0.4 * T, H, W, H)
    else:
        out["bottom"] = None
    return out


def main():
    opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=MODEL),
        running_mode=vision.RunningMode.IMAGE,
        num_poses=1,
    )
    result = {}
    misses = []
    with vision.PoseLandmarker.create_from_options(opts) as det:
        for sub in ("남자", "여자"):
            d = os.path.join(SRC, sub)
            if not os.path.isdir(d):
                continue
            for f in sorted(os.listdir(d)):
                if not f.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                    continue
                img = mp.Image.create_from_file(os.path.join(d, f))
                r = det.detect(img)
                b = boxes_for(r.pose_landmarks[0], img.width, img.height) if r.pose_landmarks else None
                if b is None:
                    misses.append(f)
                    continue
                result[f] = b
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(json.dumps({"_comment": "생성 파일 — scripts/model-crops.py 가 만든다. [x0,y0,x1,y1] 비율, null 이면 원본 그대로", **dict(sorted(result.items()))}, ensure_ascii=False, indent=1))
        fh.write("\n")
    print(f"자르기 상자 {len(result)}장 · 자세를 못 찾아 원본 그대로 {len(misses)}장")
    for f in misses:
        print("  ", f)


if __name__ == "__main__":
    sys.exit(main())
