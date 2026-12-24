import argparse
import json
import re
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

from terrain_codec import pack_terrain


dist = Path(__file__).resolve().parents[1] / "dist"
colors = {
    "ridges": [176, 100, 65], "volcanic": [146, 104, 64], "scarps": [131, 123, 112],
    "craters": [148, 146, 145], "ice-ridges": [180, 191, 190], "dunes": [147, 101, 57],
    "frost": [198, 185, 176],
}


def smooth_noise(rng, size, cells):
    grid = rng.normal(size=(cells, cells))
    phase = np.arange(size) * cells / size
    i = phase.astype(int)
    j = (i + 1) % cells
    t = phase - i
    t = t * t * (3 - 2 * t)
    rows = grid[:, i] * (1 - t) + grid[:, j] * t
    return rows[i] * (1 - t[:, None]) + rows[j] * t[:, None]


def local_relief(profile, rng, size):
    y, x = np.indices((size, size)) / size
    hills = smooth_noise(rng, size, 4)
    folds = smooth_noise(rng, size, 8)
    fine = smooth_noise(rng, size, 24)
    if profile == "ice-ridges":
        fault = np.sin(2 * np.pi * (2 * x - y) + .8 * hills)
        shoulders = np.exp(-((abs(fault) - .22) / .16) ** 2)
        return 95 * shoulders + 26 * folds + 4 * fine
    if profile == "dunes":
        phase = 2 * np.pi * (3 * x + y) + .65 * hills
        return 68 * (np.sin(phase) - .32 * np.sin(2 * phase)) + 7 * folds
    if profile == "frost":
        margins = np.exp(-3.5 * abs(hills + .35 * folds))
        return 38 * hills - 46 * margins + 4 * fine
    if profile == "ridges":
        return 190 * hills + 160 * (1 - abs(np.sin(2 * np.pi * (x + y) + hills))) ** 3 + 25 * folds + 6 * fine
    if profile == "volcanic":
        plates = np.tanh(2.4 * (folds + .45 * hills))
        return 80 * hills + 76 * plates + 9 * fine
    relief = 14 * hills + 6 * folds + 2 * fine
    if profile == "scarps":
        relief += 77 * np.tanh(3 * np.sin(2 * np.pi * (x - y) + .6 * hills))
    for radius in np.geomspace(.20, .012, 85):
        dx = (x - rng.random() + .5) % 1 - .5
        dy = (y - rng.random() + .5) % 1 - .5
        r = np.hypot(dx, dy) / radius
        bowl = np.maximum(1 - r * r, 0)
        rim = np.exp(-((r - 1) / .16) ** 2)
        relief += radius * (365 * rim - 1420 * bowl)
    return relief


def ground_texture(profile, rng, size, color):
    y, x = np.indices((size, size)) / size
    mottling = smooth_noise(rng, size, 9)
    chips = smooth_noise(rng, size, 50)
    grit = rng.normal(size=(size, size))
    tone = .96 + .09 * mottling + .11 * chips + .055 * grit
    if profile == "ridges":
        tone += .13 * np.sin(2 * np.pi * (x * 7 + y * 3) + 1.8 * mottling)
    elif profile == "volcanic":
        fractures = abs(smooth_noise(rng, size, 7) + .14 * chips)
        tone -= .34 * np.exp(-fractures * 11)
    elif profile == "scarps":
        tone += .13 * np.tanh(3 * chips)
    elif profile in ("ice-ridges", "frost"):
        tone -= .27 * np.exp(-8 * abs(mottling + .12 * chips))
    elif profile == "dunes":
        tone += .09 * np.sin(2 * np.pi * (14 * x + 3 * y) + mottling)
    for _ in range(680):
        radius = rng.uniform(.002, .012)
        cx, cy = rng.random(2) * size
        ry = radius * rng.uniform(.5, 1)
        cols = np.arange(int(cx - radius * size) - 1, int(cx + radius * size) + 2)
        rows = np.arange(int(cy - ry * size) - 1, int(cy + ry * size) + 2)
        dx = (cols - cx) / (radius * size)
        dy = (rows[:, None] - cy) / (ry * size)
        shape = np.maximum(0, 1 - dx * dx - dy * dy)
        tone[np.ix_(rows % size, cols % size)] += shape * (rng.uniform(-.28, .18) - .42 * dx - .28 * dy)
    pixels = np.clip(tone[:, :, None] * color, 0, 255).astype("uint8")
    return Image.fromarray(pixels)


def generated_elevation(rng, radius, profile, height=180):
    lat = np.deg2rad(90 - (np.arange(height) + .5) * (180 / height))[:, None]
    lon = np.deg2rad((np.arange(2 * height) + .5) * (180 / height) - 180)
    x, y, z = np.cos(lat) * np.cos(lon), np.sin(lat), np.cos(lat) * np.sin(lon)
    relief = np.zeros((height, height * 2))
    for frequency in (3, 5, 9, 17, 33, 65):
        for _ in range(3):
            axis = rng.normal(size=3)
            axis *= frequency / np.linalg.norm(axis)
            wave = np.sin(axis[0] * x + axis[1] * y + axis[2] * z + rng.uniform(0, 2 * np.pi))
            if profile in ("ridges", "ice-ridges"):
                wave = .5 - abs(wave)
            relief += wave / frequency
    if profile in ("craters", "scarps"):
        for size in np.geomspace(.20, .04, 48):
            axis = rng.normal(size=3)
            axis /= np.linalg.norm(axis)
            distance = np.sqrt(np.maximum(0, 2 * (1 - axis[0] * x - axis[1] * y - axis[2] * z))) / size
            relief += size * (1.3 * np.exp(-((distance - 1) / .18) ** 2) - 5 * np.maximum(1 - distance ** 2, 0))
    meters = relief * min(radius * 1.6, 4800)
    if radius < 20:
        meters += radius * 1000 * (.14 * x * x - .12 * y * y)
    return meters


def read_elevation(path, pluto_fill=None):
    import rasterio

    with rasterio.open(path) as src:
        grid = src.read(1, masked=True)
        if grid.shape != (720, 1440) or tuple(src.bounds) != (-180, -90, 180, 90):
            raise ValueError(f"{path} requires a global pixel-registered 15-minute grid")
        meters = grid.data * src.scales[0] + src.offsets[0]
        if pluto_fill is None:
            if np.any(grid.mask):
                raise ValueError(f"{path} contains missing elevations")
            return meters
        valid = np.roll(~np.ma.getmaskarray(grid), 720, axis=1)
        if not valid.any():
            raise ValueError(f"{path} contains no measured elevations")
        meters = np.roll(meters, 720, axis=1)
        interior = valid.copy()
        weight = np.zeros_like(pluto_fill)
        for _ in range(16):
            weight += interior / 16
            interior &= np.roll(interior, 1, axis=1) & np.roll(interior, -1, axis=1)
            interior[1:] &= interior[:-1].copy()
            interior[:-1] &= interior[1:].copy()
        weight *= weight * (3 - 2 * weight)
        return pluto_fill + weight * (meters - pluto_fill)


def read_heightmap(path, offset):
    with Image.open(path) as image:
        if image.size != (1440, 720) or image.mode not in ("I;16", "I;16B", "I"):
            raise ValueError(f"{path} requires a 1440 x 720 16-bit grayscale heightmap")
        stored = np.asarray(image).astype(np.int64)
    return (stored - offset).astype(float)


def pluto_ice(rng, size):
    y, x = np.indices((size, size)) / size
    drift = smooth_noise(rng, size, 6)
    wind = smooth_noise(rng, size, 15)
    x = x + .012 * drift
    y = y + .009 * wind
    nearest = np.full((size, size), np.inf)
    second = nearest.copy()
    for row in range(6):
        for col in range(6):
            cx, cy = (rng.uniform(.1, .9, 2) + [col, row]) / 6
            dx = (x - cx + .5) % 1 - .5
            dy = (y - cy + .5) % 1 - .5
            distance = np.hypot(dx, dy)
            second = np.minimum(second, np.maximum(nearest, distance))
            nearest = np.minimum(nearest, distance)
    seam = np.exp(-110 * (second - nearest))
    relief = 78 * drift + 19 * wind - 45 * seam
    return relief, seam


def pluto_ground(rng):
    size = 512
    relief, seam = pluto_ice(rng, size)
    powder = smooth_noise(rng, size, 38)
    grains = rng.normal(0, 3.5, (size, size))
    tone = np.clip(.77 + .0013 * relief + .045 * powder - .48 * seam, 0, 1)
    dark = np.array([108, 80, 74])
    frost = np.array([238, 232, 224])
    pixels = dark + tone[:, :, None] * (frost - dark) + grains[:, :, None]
    return Image.fromarray(np.clip(pixels, 0, 255).astype("uint8"))


def build_world(key, world, directory, output):
    if not re.fullmatch(r"[a-z][a-z0-9-]*", key) or key in ("iss", "constructor", "prototype"):
        raise ValueError(f"Invalid world key {key!r}")
    terrain = world["terrain"]
    profile = terrain["profile"]
    if profile not in colors:
        raise ValueError(f"{key}: unknown terrain profile {profile}")
    rng = np.random.default_rng(terrain["seed"])
    if "grid" in terrain:
        fill = generated_elevation(rng, world["radius"], profile, 720) if key == "pluto" else None
        meters = read_elevation(directory / terrain["grid"], fill)
    elif "heightmap" in terrain:
        meters = read_heightmap(directory / terrain["heightmap"], terrain.get("elevationOffset", 12000))
    else:
        meters = generated_elevation(rng, world["radius"], profile)
    meters[[0, -1]] = meters[[0, -1]].mean(axis=1, keepdims=True)
    measured = "grid" in terrain or "heightmap" in terrain
    tile_size = 256 if measured else 128
    detail = pluto_ice(rng, tile_size)[0] if key == "pluto" else local_relief(profile, rng, tile_size)
    if not measured:
        detail *= min(1, world["radius"] / 50)
    globe = np.rint(meters[::-1].ravel()) + terrain.get("elevationOffset", 12000)
    packed = np.concatenate((globe, np.rint(detail.ravel()) + 12000))
    if not np.isfinite(packed).all() or packed.min() < 0 or packed.max() > 65535:
        raise ValueError(f"{key} height exceeds the encoding range")
    color = terrain.get("groundColor", colors[profile])
    ground = pluto_ground(rng) if key == "pluto" else ground_texture(profile, rng, 512 if measured else 256, color)
    output = output / "worlds" / key
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as temp:
        staging = Path(temp)
        if "map" not in world:
            shade = .8 + .35 * (meters - meters.min()) / max(np.ptp(meters), 1)
            rgb = np.clip(shade[:, :, None] * color, 0, 255).astype("uint8")
            Image.fromarray(rgb).save(staging / "surface.jpg", quality=90)
        ground.save(staging / "ground.jpg", quality=89)
        (staging / "terrain.bin").write_bytes(pack_terrain(packed))
        for asset in staging.iterdir():
            asset.replace(output / asset.name)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("grid_directory", nargs="?", type=Path, default=Path("."))
    parser.add_argument("--world", help="Build just this catalog key")
    parser.add_argument("--output-dir", type=Path, default=dist / "assets")
    args = parser.parse_args()
    worlds = json.loads((dist / "worlds.json").read_text(encoding="utf-8"))
    if args.world and not worlds.get(args.world, {}).get("terrain"):
        parser.error(f"{args.world} has no rocky terrain configuration in worlds.json")
    for key, world in worlds.items():
        if world.get("terrain") and (not args.world or key == args.world):
            build_world(key, world, args.grid_directory, args.output_dir)


if __name__ == "__main__":
    main()
