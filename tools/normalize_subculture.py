#!/usr/bin/env python3
"""Split the supplied Subculture sprite sheets into pelvis-anchored 300x480 frames."""
from __future__ import annotations

import argparse
import io
import json
import zipfile
from pathlib import Path

from PIL import Image

CANVAS = (300, 480)
PELVIS = (150, 302)
HEAD_TARGET = 112
MAX_HEIGHT = 466
MAX_WIDTH = 288
ALPHA_CUTOFF = 92

# The head measurements are taken from the first upright frame in each set;
# one scale is reused for all six poses so attacks and hit reactions don't pop.
HEAD_HEIGHTS = {
    "fire-mage": 142,
    "lightning-mage": 296,
    "wind-mage": 128,
    "dark-witch": 144,
    "ice-mage": 154,
    "saint": 300,
    "shield-knight": 148,
    "katana-warrior": 150,
    "dagger-rogue": 162,
    "mace-warrior": 148,
}

SHEET_JOBS = {
    "fire-mage": ("불.png", 6, 1),
    "wind-mage": ("바람.png", 3, 2),
    "dark-witch": ("암흑.png", 3, 2),
    "ice-mage": ("열음.png", 3, 2),
    "shield-knight": ("검방.png", 3, 2),
    "katana-warrior": ("카타나.png", 6, 1),
    "dagger-rogue": ("단검.png", 3, 2),
    "mace-warrior": ("메이스.png", 3, 2),
}

SAINT_FILES = [
    "file_0000000003ec8211864e0a84952dfb67.png",
    "file_00000000196c82098cc939c8569e7b26.png",
    "file_000000007ad482098aaf0067147900ac.png",
    "file_000000009c9c82119599e0dcf35130aa.png",
    "file_00000000a308820988244ef2a450a396.png",
    "file_00000000b94c8209809254c4b06d55ba.png",
    "file_00000000c6708211891b3ec50e7e7251.png",
    "file_00000000f35c820998f1e4bed33db1eb.png",
]
LIGHTNING_FILES = [
    "file_000000000534820b92884e4aa9b8e3f1.png",
    "file_0000000007dc8212973fff4d248fdebe.png",
    "file_0000000028c4820bb1bbc9be41be13fe.png",
    "file_0000000043408212b23cd8691ebdd709.png",
    "file_00000000a278820bbf3cb6adf04aed05.png",
    "file_00000000e27c8211a644ab42603710ac.png",
]


def open_rgba(zf: zipfile.ZipFile, name: str) -> Image.Image:
    return Image.open(io.BytesIO(zf.read(name))).convert("RGBA")


def split_sheet(image: Image.Image, cols: int, rows: int) -> list[Image.Image]:
    w, h = image.size
    xs = [round(i * w / cols) for i in range(cols + 1)]
    ys = [round(i * h / rows) for i in range(rows + 1)]
    return [image.crop((xs[x], ys[y], xs[x + 1], ys[y + 1]))
            for y in range(rows) for x in range(cols)]


def clean_alpha(frame: Image.Image) -> Image.Image:
    r, g, b, a = frame.split()
    # Remove the low-opacity sheet glow while keeping a soft antialiased edge.
    a = a.point(lambda value: 0 if value <= ALPHA_CUTOFF else min(255, (value - ALPHA_CUTOFF) * 2))
    return Image.merge("RGBA", (r, g, b, a))


def normalized_frames(frames: list[Image.Image], job: str) -> tuple[list[Image.Image], float]:
    clean = [clean_alpha(frame) for frame in frames]
    boxes = [frame.getchannel("A").getbbox() for frame in clean]
    if any(box is None for box in boxes):
        raise ValueError(f"{job}: a frame became fully transparent")
    head_height = HEAD_HEIGHTS[job]
    scale = min(
        HEAD_TARGET / head_height,
        MAX_HEIGHT / max(box[3] - box[1] for box in boxes),
        MAX_WIDTH / max(box[2] - box[0] for box in boxes),
    )
    out = []
    for frame, box in zip(clean, boxes):
        w, h = frame.size
        # Discard transparent sheet margins before scaling so the sprite stays
        # whole on the common canvas. Preserve a fixed source-space pelvis pivot
        # so wide weapons and hair do not shift the character's footing.
        px, py = w * 0.5, h * 0.66
        cropped = frame.crop(box)
        scaled = cropped.resize((round(cropped.width * scale), round(cropped.height * scale)), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
        left = round(PELVIS[0] - (px - box[0]) * scale)
        top = round(PELVIS[1] - (py - box[1]) * scale)
        canvas.alpha_composite(scaled, (left, top))
        out.append(canvas)
    return out, scale


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("zip_path", type=Path)
    parser.add_argument("output_dir", type=Path)
    args = parser.parse_args()
    args.output_dir.mkdir(parents=True, exist_ok=True)

    pack: dict[str, list[str]] = {}
    report: dict[str, dict[str, object]] = {}
    with zipfile.ZipFile(args.zip_path) as zf:
        for job, (filename, cols, rows) in SHEET_JOBS.items():
            frames = split_sheet(open_rgba(zf, filename), cols, rows)
            if len(frames) != 6:
                raise ValueError(f"{filename}: expected six cells, got {len(frames)}")
            pack[job], scale = normalized_frames(frames, job)
            report[job] = {"source": filename, "frame_order": [1, 2, 3, 4, 5, 6], "reference_head_px": HEAD_HEIGHTS[job], "scale": round(scale, 4)}

        saint = [open_rgba(zf, f"성녀/{name}") for name in SAINT_FILES]
        # Stand, stand, skill, hit, wounded, wounded; the remaining supplied
        # saint variations stay in the source archive and are not looped.
        saint = [saint[i] for i in (2, 3, 4, 0, 6, 7)]
        pack["saint"], scale = normalized_frames(saint, "saint")
        report["saint"] = {"source": "성녀/ individual transparent poses", "frame_order": [3, 4, 5, 1, 7, 8], "reference_head_px": HEAD_HEIGHTS["saint"], "scale": round(scale, 4)}

        lightning = [open_rgba(zf, f"전기/{name}") for name in LIGHTNING_FILES]
        # Use calm standing poses for idle, the wide raised-staff image for the
        # cast, the backward lean for hit, then the two crouched wounded poses.
        lightning = [lightning[i] for i in (1, 5, 4, 0, 2, 3)]
        pack["lightning-mage"], scale = normalized_frames(lightning, "lightning-mage")
        report["lightning-mage"] = {"source": "전기/ individual transparent poses", "frame_order": [2, 6, 5, 1, 3, 4], "reference_head_px": HEAD_HEIGHTS["lightning-mage"], "scale": round(scale, 4)}

    # Keep the UI's wizard group together, then the saint, then melee jobs.
    order = ["fire-mage", "lightning-mage", "wind-mage", "dark-witch", "ice-mage", "saint", "shield-knight", "katana-warrior", "dagger-rogue", "mace-warrior"]
    reference_box = pack["saint"][0].getchannel("A").getbbox()
    reference_height = reference_box[3] - reference_box[1]
    display_scales = {}
    ordered_pack = {}
    for job in order:
        first_box = pack[job][0].getchannel("A").getbbox()
        first_height = first_box[3] - first_box[1]
        display_scales[job] = round(reference_height / first_height, 4)
        report[job]["idle1_figure_height_px"] = first_height
        report[job]["saint_idle1_scale"] = display_scales[job]
        frames = []
        for index, frame in enumerate(pack[job], 1):
            output = args.output_dir / f"{job}-{index}.webp"
            frame.save(output, "WEBP", quality=90, method=3)
            import base64
            frames.append("data:image/webp;base64," + base64.b64encode(output.read_bytes()).decode("ascii"))
        ordered_pack[job] = frames
    (args.output_dir / "subculture.json").write_text(json.dumps(ordered_pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (args.output_dir / "subculture-sizes.json").write_text(json.dumps(display_scales, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (args.output_dir / "normalization.json").write_text(json.dumps({"canvas": CANVAS, "pelvis_anchor": PELVIS, "head_target_px": HEAD_TARGET, "max_height_px": MAX_HEIGHT, "reference_job": "saint", "reference_frame": 1, "reference_figure_height_px": reference_height, "jobs": report}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
