import argparse
import importlib.util
import json
import tempfile
from pathlib import Path

from PIL import Image


project = Path(__file__).resolve().parents[1]
dist = project / "dist"
sources = project / "exoplanet-sources"
spec = importlib.util.spec_from_file_location("rocky_terrain", Path(__file__).with_name("make-rocky-terrain.py"))
rocky_terrain = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rocky_terrain)


def encode_map(source, target):
    if target.suffix != ".webp":
        raise ValueError(f"{target} must be a WebP path")
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image, tempfile.NamedTemporaryFile(dir=target.parent, suffix=".webp", delete=False) as staging:
        image.convert("RGB").save(staging, "WEBP", quality=90, method=6)
    Path(staging.name).replace(target)


def finish(key, world):
    folder = sources / key
    if not folder.is_dir():
        raise FileNotFoundError(f"{folder} is missing; run node scripts/make-exoplanet-maps.mjs {key} first")
    for field, name in (("map", "surface.png"), ("detailMap", "detail.png")):
        target = dist / "assets" / world[field]
        encode_map(folder / name, target)
        print("Wrote", target.relative_to(project), f"{target.stat().st_size / 1e6:.1f} MB")
    if world.get("terrain"):
        rocky_terrain.build_world(key, world, sources, dist / "assets")
        print("Wrote", key, "terrain.bin and ground.jpg")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("keys", nargs="*", help="Exoplanet keys to finish; all painted exoplanets by default")
    args = parser.parse_args()
    worlds = json.loads((dist / "worlds.json").read_text(encoding="utf-8"))
    keys = args.keys or sorted(path.name for path in sources.iterdir() if path.is_dir())
    for key in keys:
        if not worlds.get(key, {}).get("host"):
            raise ValueError(f"{key} is not an exoplanet in worlds.json")
        finish(key, worlds[key])


if __name__ == "__main__":
    main()
