import argparse
import json
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.transform import from_bounds

from surface_reconstruction import edge_distance, smooth, surrounding_color


dist = Path(__file__).resolve().parents[1] / "dist"


def dawn_grid(path, width, height):
    with rasterio.open(path) as source:
        if source.crs.to_dict().get("lon_0") != 180 or abs(source.width - 2 * source.height) > 1:
            raise ValueError(f"{path} requires a global Dawn map centered on 180° east")
        samples = source.read(1, out_shape=(height, width), out_dtype="float32",
                              resampling=Resampling.average, masked=True)
        if np.any(samples.mask):
            raise ValueError(f"{path} contains missing raster samples")
    return np.roll(samples.data, width // 2, axis=1)


def build(directory):
    world = json.loads((dist / "worlds.json").read_text(encoding="utf-8"))["ceres"]
    meters = dawn_grid(directory / "Ceres_HAMO_dtm_global.tif", 1440, 720)
    with rasterio.open(directory / world["terrain"]["grid"], "w", driver="GTiff", width=1440,
                       height=720, count=1, dtype="float32", compress="deflate",
                       transform=from_bounds(-180, -90, 180, 90, 1440, 720)) as output:
        output.write(meters, 1)

    mosaic = dawn_grid(directory / "Ceres_HAMO_mosaic_global.tif", 4096, 2048)
    valid = mosaic > 0
    coverage = smooth((edge_distance(valid) - 1) / 8).astype(np.float32)
    colors = np.repeat(mosaic[..., None], 3, axis=2)
    base = surrounding_color(colors, valid)
    image = Image.fromarray(np.rint(base + coverage[..., None] * (colors - base)).astype("uint8"))
    assets = dist / "assets"
    detail = assets / world["detailMap"]
    compact = assets / world["map"]
    detail.parent.mkdir(parents=True, exist_ok=True)
    compact.parent.mkdir(parents=True, exist_ok=True)
    image.save(detail, quality=89, method=5)
    image.resize((2048, 1024), Image.Resampling.LANCZOS).save(compact, quality=89, method=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source_directory", type=Path)
    build(parser.parse_args().source_directory)
