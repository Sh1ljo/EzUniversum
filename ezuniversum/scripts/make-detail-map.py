import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage


widths = {
    "mercury": 3072, "venus": 2560, "mars": 3072, "jupiter": 3072, "saturn": 2560,
    "io": 2560, "europa": 2560, "ganymede": 2560, "callisto": 2560, "titan": 2048,
    "mimas": 2048, "enceladus": 2048, "tethys": 2048, "dione": 2048,
    "rhea": 2048, "iapetus": 2048,
}


def build(key, source):
    dist = Path(__file__).resolve().parents[1] / "dist"
    world = json.loads((dist / "worlds.json").read_text(encoding="utf-8"))[key]
    width = widths[key]
    size = (width, width // 2)
    with Image.open(source) as image:
        detail = image.resize(size, Image.Resampling.LANCZOS)
    if world.get("parent"):
        luminance = np.asarray(detail.convert("L"), dtype=np.float32)
        if key != "io":
            luminance = np.roll(luminance, width // 2, axis=1)
        with Image.open(dist / "assets" / world["map"]) as compact:
            colors = np.array(compact.convert("RGB").resize(size, Image.Resampling.LANCZOS), dtype=np.float32)
        tone = colors @ np.array([.2126, .7152, .0722], dtype=np.float32)
        mode = ("nearest", "wrap")
        observed = ndimage.minimum_filter(luminance, size=11, mode=mode) > 5
        gain = np.clip(np.std(tone[observed]) / max(np.std(luminance[observed]), 1), .32, 1.65)
        incoming = luminance - ndimage.gaussian_filter(luminance, 3, mode=mode)
        existing = tone - ndimage.gaussian_filter(tone, 3, mode=mode)
        colors += ((gain * incoming - existing) * observed)[:, :, None]
        detail = Image.fromarray(np.uint8(np.rint(np.clip(colors, 0, 255))))
    output = dist / "assets" / world["detailMap"]
    output.parent.mkdir(exist_ok=True, parents=True)
    detail.save(output, quality=88, method=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("world", choices=widths)
    parser.add_argument("source_mosaic", type=Path)
    args = parser.parse_args()
    Image.MAX_IMAGE_PIXELS = 200_000_000
    build(args.world, args.source_mosaic)
