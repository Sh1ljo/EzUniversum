import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage


def build(key, source):
    with Image.open(source) as image:
        colors = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width = colors.shape[:2]
    lon = (np.arange(width, dtype=np.float32) + .5) * (2 * np.pi / width)
    lat = (.5 - (np.arange(height, dtype=np.float32) + .5) / height)[:, None] * np.pi
    x, z = np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon)
    rng = np.random.default_rng(706 if key == "uranus" else 807)
    lattice = ndimage.spline_filter(rng.normal(size=(48, 48, 48)), mode="grid-wrap")

    def field(height_coord, horizontal_scale, vertical_scale):
        coords = np.stack(np.broadcast_arrays(x * horizontal_scale, z * horizontal_scale,
                                              height_coord * vertical_scale))
        return ndimage.map_coordinates(lattice, coords, order=3, mode="grid-wrap", prefilter=False)

    stream = lat + .015 * field(lat, 3, 10)
    stream += .003 * field(stream, 7, 45)
    filaments = field(stream, 8, 115)
    cloud_banks = np.maximum(0, field(stream, 4, 27) - .55)
    contrast = 1.8 if key == "uranus" else 3.2
    brightness = contrast * (.42 * filaments + cloud_banks * (1.3 + .6 * filaments))
    colors += brightness[..., None]
    result = Image.fromarray(np.uint8(np.rint(np.clip(colors, 0, 255))))
    output = Path(__file__).resolve().parents[1] / "dist" / "assets" / "worlds" / key / "surface.jpg"
    output.parent.mkdir(parents=True, exist_ok=True)
    result.save(output, quality=95)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("world", choices=["uranus", "neptune"])
    parser.add_argument("original_cloud_map", type=Path)
    args = parser.parse_args()
    build(args.world, args.original_cloud_map)
