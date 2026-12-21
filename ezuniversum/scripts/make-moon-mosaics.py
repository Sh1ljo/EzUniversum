import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from surface_reconstruction import reconstruct


dist = Path(__file__).resolve().parents[1] / "dist"
uranian_tones = {
    "miranda": (132, 1.15), "ariel": (145, .93), "umbriel": (102, .72),
    "titania": (132, .83), "oberon": (117, .77),
}


def build(key, source, assets):
    world = json.loads((dist / "worlds.json").read_text(encoding="utf-8"))[key]
    width = {"charon": 2048, "triton": 2048, "deimos": 1024}.get(key, 1536)
    with Image.open(source) as image:
        colors = np.asarray(image.convert("RGB").resize((width, width // 2), Image.Resampling.LANCZOS),
                            dtype=np.float32)
    gray = colors.mean(axis=2)
    valid = gray > 15
    donor_region = True
    if key in uranian_tones:
        level, contrast = uranian_tones[key]
        tone = level + contrast * (gray - np.median(gray[valid]))
        colors = tone[:, :, None] * np.array([1.019, 1., .979], dtype=np.float32)
    elif key == "charon":
        valid = gray > 3
        longitude = (np.arange(width) + .5) / width
        donor_region = (longitude > .45) & (longitude < .66)
        latitude = 90 - (np.arange(width // 2) + .5) * 360 / width
        cap = np.clip((latitude - 38) / 32, 0, 1)[:, None, None]
        colors *= 1 + cap * np.array([.22, -.035, -.15])
    elif key == "deimos":
        bright = ndimage.median_filter(gray, 5) > 173
        labels, _ = ndimage.label(np.tile(bright, (1, 3)))
        gap = ndimage.binary_fill_holes(labels == labels[8, width])[:, width:2 * width]
        valid = ~ndimage.maximum_filter(gap, 17, mode=("nearest", "wrap"))
        for top in (114, 398):
            step = gray[top:top + 2].mean(axis=0) - gray[top - 2:top].mean(axis=0)
            step = ndimage.gaussian_filter1d(step, 4, mode="wrap")
            offset = np.arange(width // 2) - top + .5
            gray -= (.5 * np.sign(offset) * np.exp(-abs(offset) / 12))[:, None] * step
        colors = gray[:, :, None] * np.array([1.045, 1., .948], dtype=np.float32)
    result = reconstruct(colors, valid, world["terrain"]["seed"], donor_region=donor_region)
    if world.get("detailMap"):
        detail = assets / world["detailMap"]
        detail.parent.mkdir(parents=True, exist_ok=True)
        result.save(detail, quality=89, method=5)
        result = result.resize((1024, 512), Image.Resampling.LANCZOS)
    surface = assets / world["map"]
    surface.parent.mkdir(parents=True, exist_ok=True)
    result.save(surface, quality=89, method=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("world", choices=[*uranian_tones, "charon", "triton", "deimos"])
    parser.add_argument("mosaic", type=Path)
    args = parser.parse_args()
    Image.MAX_IMAGE_PIXELS = 110_000_000
    build(args.world, args.mosaic, dist / "assets")
