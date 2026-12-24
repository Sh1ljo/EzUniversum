import argparse
from pathlib import Path

import numpy as np
from PIL import Image

from surface_reconstruction import reconstruct, smooth, surrounding_color
from terrain_codec import unpack_terrain


def build(mosaic, world_assets):
    with Image.open(mosaic) as source:
        image = source.convert("RGB").resize((4096, 2048), Image.Resampling.LANCZOS)
    colors = np.roll(np.asarray(image, dtype=np.float32), image.width // 2, axis=1)
    observed = colors.max(axis=2) > 15

    heights = unpack_terrain((world_assets / "terrain.bin").read_bytes())[:720 * 1440]
    elevations = heights.reshape(720, 1440)[::-1].astype(np.float32) - 12000
    tone = np.clip(148 + elevations * .018, 90, 200).astype("uint8")
    tone = np.asarray(Image.fromarray(tone).resize(image.size, Image.Resampling.BICUBIC))
    south = surrounding_color(colors, observed) + .55 * (tone.astype(np.float32) - 148)[:, :, None]
    encounter_distance = np.minimum(np.arange(image.width), image.width - np.arange(image.width))
    far_side = smooth((encounter_distance / image.width - .13) / .12)
    resolved = encounter_distance < image.width * .14
    merged = reconstruct(colors, observed, 429, south, far_side, resolved)
    merged.save(world_assets / "detail.webp", quality=91, method=5)
    merged.resize((2048, 1024), Image.Resampling.LANCZOS).save(world_assets / "surface.jpg", quality=90)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mosaic", type=Path)
    args = parser.parse_args()
    build(args.mosaic, Path(__file__).resolve().parents[1] / "dist" / "assets" / "worlds" / "pluto")
