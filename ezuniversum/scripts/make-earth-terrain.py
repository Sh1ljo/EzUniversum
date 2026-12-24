import argparse
from pathlib import Path

import numpy as np
import rasterio
import shapefile
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import from_bounds

from terrain_codec import pack_terrain


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("relief", type=Path)
    parser.add_argument("ocean", type=Path)
    args = parser.parse_args()

    width, height = 1440, 720
    bounds = (-180, -90, 180, 90)
    with rasterio.open(args.relief) as source:
        if tuple(source.bounds) != bounds:
            raise ValueError(f"Expected a global grid spanning {bounds}")
        values = source.read(1, out_shape=(height, width), out_dtype="float32",
                             masked=True, resampling=Resampling.average)
        if np.any(values.mask):
            raise ValueError("The relief grid has missing elevations")
        relief = np.rint(values.data * source.scales[0] + source.offsets[0]).astype("int32")

    with shapefile.Reader(str(args.ocean)) as ocean:
        wet = rasterize(
            (shape.__geo_interface__ for shape in ocean.iterShapes()),
            out_shape=(height, width),
            transform=from_bounds(*bounds, width, height),
        ).astype(bool)

    coastal = (np.roll(wet, -1, axis=1) | np.roll(wet, 1, axis=1)
               | np.roll(wet, -1, axis=0) | np.roll(wet, 1, axis=0))
    coastal[0] = coastal[-1] = False
    dry_coast = (coastal & ~wet)
    relief[dry_coast] = np.maximum(0, relief[dry_coast])

    for row in (0, height - 1):
        relief[row] = round(float(relief[row].mean()))
        wet[row] = wet[row].mean() > 0.5

    encoded = relief + 12000
    if encoded.min() < 0 or encoded.max() >= 32768:
        raise ValueError("Relief is outside the supported elevation range")
    encoded[wet] |= 32768
    output = Path(__file__).resolve().parents[1] / "dist/assets/worlds/earth/terrain.bin"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(pack_terrain(encoded[::-1]))


if __name__ == "__main__":
    main()
