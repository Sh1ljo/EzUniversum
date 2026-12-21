import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree


def smooth(value):
    value = np.clip(value, 0, 1)
    return value * value * (3 - 2 * value)


def blur(field, radius):
    return ndimage.gaussian_filter(field, radius, mode=("nearest", "wrap"))


def resize(field, size):
    return np.asarray(Image.fromarray(field).resize(size, Image.Resampling.BILINEAR))


def edge_distance(valid):
    margin = max(1, valid.shape[1] // 16)
    wrapped = np.pad(valid, ((0, 0), (margin, margin)), mode="wrap")
    return ndimage.distance_transform_edt(wrapped)[:, margin:-margin]


def surrounding_color(colors, valid):
    size = (128, 64)
    weights = resize(valid.astype(np.float32), size)
    total = blur(weights, 5)
    result = []
    for channel in colors.transpose(2, 0, 1):
        mean = np.median(channel[valid])
        deviation = resize((channel - mean) * valid, size)
        extended = mean + blur(deviation, 5) / np.maximum(total, .2)
        result.append(resize(extended, (colors.shape[1], colors.shape[0])))
    return np.stack(result, axis=-1)


def sphere_points(lat, lon):
    return np.stack(np.broadcast_arrays(np.cos(lat) * np.cos(lon), np.sin(lat),
                                        np.cos(lat) * np.sin(lon)), axis=-1)


def sampled_landforms(gray, distance, seed, donor_region):
    height, width = gray.shape
    rng = np.random.default_rng(seed)
    eligible = distance > width * .036
    eligible[:height // 5] = False
    eligible[-height // 5:] = False
    eligible &= donor_region
    residual = gray - blur(gray, width * .011)
    energy = blur(np.abs(gray - blur(gray, width * .002)), width * .006)
    if not eligible.any():
        raise ValueError("The mosaic needs a resolved, continuous area to sample")
    low, high = np.percentile(energy[eligible], (55, 94))
    rows, cols = np.nonzero(eligible & (energy >= low) & (energy <= high))
    count = 480
    picks = rng.choice(len(rows), count)
    row, col = rows[picks], cols[picks]
    donor_lat = (.5 - (row + .5) / height) * np.pi
    lat = np.arcsin(1 - 2 * (np.arange(count) + .5) / count)
    lon = np.arange(count) * np.pi * (3 - np.sqrt(5))
    centers = sphere_points(lat, lon)
    east = sphere_points(np.zeros(count), lon + np.pi / 2)
    north = np.cross(east, centers)
    tree = cKDTree(centers)
    angle = rng.uniform(-np.pi, np.pi, count)
    scale = rng.uniform(.68, 1.03, count) * width / (2 * np.pi)
    longitude = (np.arange(width) + .5) * (2 * np.pi / width)
    result = np.empty_like(gray)
    for top in range(0, height, 24):
        latitude = (.5 - (np.arange(top, min(top + 24, height)) + .5) / height) * np.pi
        points = sphere_points(latitude[:, None], longitude)
        distances, indices = tree.query(points, k=3)
        weights = smooth(1 - (distances - distances[..., :1]) / .05)
        blended = np.zeros(points.shape[:2], dtype=np.float32)
        for i in range(3):
            cell = indices[..., i]
            x = np.sum(points * east[cell], axis=-1) * scale[cell]
            y = np.sum(points * north[cell], axis=-1) * scale[cell]
            u = col[cell] + (x * np.cos(angle[cell]) - y * np.sin(angle[cell])) / np.cos(donor_lat[cell])
            v = row[cell] - (x * np.sin(angle[cell]) + y * np.cos(angle[cell]))
            sample = ndimage.map_coordinates(residual, [v, u], order=1, mode="grid-wrap")
            blended += weights[..., i] * sample
        result[top:top + len(latitude)] = blended / np.sum(weights, axis=-1)
    return result


def reconstruct(colors, valid, seed, base=None, soft_regions=1, donor_region=True):
    height, width = valid.shape
    distance = edge_distance(valid)
    coverage = smooth((distance - width * .0015) / (width * .014))
    gray = colors @ np.array([.2126, .7152, .0722], dtype=np.float32)
    detail = sampled_landforms(gray, distance, seed, donor_region)
    if base is None:
        base = surrounding_color(colors, distance > width * .012)
    contrast = blur(np.abs(gray - blur(gray, width / 1000)), width / 150)
    extra = .60 * (1 - smooth((contrast - .7) / 3.8)) * soft_regions
    detail = np.clip(detail, -64, 64)
    result = base + coverage[..., None] * (colors - base)
    result += (detail * (1 - coverage + coverage * extra))[..., None]
    return Image.fromarray(np.rint(np.clip(result, 0, 255)).astype("uint8"))
