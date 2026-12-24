import gzip

import numpy as np

layouts = [
    (((720, 1440),), "<u2"),
    (((720, 1440), (256, 256)), ">u2"),
    (((180, 360), (128, 128)), ">u2"),
]


def layout_for(samples):
    for grids, order in layouts:
        if sum(height * width for height, width in grids) == samples:
            return grids, order
    raise ValueError(f"Terrain has an unexpected grid size of {samples} samples")


def predictions(grid):
    left = np.zeros_like(grid)
    below = np.zeros_like(grid)
    diagonal = np.zeros_like(grid)
    left[:, 1:] = grid[:, :-1]
    below[1:] = grid[:-1]
    diagonal[1:, 1:] = grid[:-1, :-1]
    low, high = np.minimum(left, below), np.maximum(left, below)
    predicted = np.where(diagonal >= high, low, np.where(diagonal <= low, high, left + below - diagonal))
    predicted[0] = left[0]
    predicted[:, 0] = below[:, 0]
    return predicted


def pack_terrain(samples):
    samples = np.asarray(samples).astype(np.int32).ravel()
    grids, _ = layout_for(samples.size)
    folded = []
    start = 0
    for height, width in grids:
        grid = samples[start:start + height * width].reshape(height, width)
        difference = (grid - predictions(grid)).astype(np.int16).astype(np.int32)
        folded.append((difference << 1 ^ difference >> 31).ravel() & 65535)
        start += height * width
    folded = np.concatenate(folded)
    planes = (folded >> 8).astype(np.uint8).tobytes() + (folded & 255).astype(np.uint8).tobytes()
    return gzip.compress(planes, 9, mtime=0)


def unpack_terrain(packed):
    planes = np.frombuffer(gzip.decompress(packed), dtype=np.uint8).astype(np.int32)
    count = planes.size // 2
    grids, _ = layout_for(count)
    folded = planes[:count] << 8 | planes[count:]
    differences = (folded >> 1 ^ -(folded & 1)).tolist()
    values = [0] * count
    start = 0
    for height, width in grids:
        for row in range(height):
            first = start + row * width
            values[first] = ((values[first - width] if row else 0) + differences[first]) & 65535
            for index in range(first + 1, first + width):
                predicted = left = values[index - 1]
                if row:
                    below, diagonal = values[index - width], values[index - width - 1]
                    low, high = min(left, below), max(left, below)
                    predicted = low if diagonal >= high else high if diagonal <= low else left + below - diagonal
                values[index] = (predicted + differences[index]) & 65535
        start += height * width
    return np.array(values, dtype=np.uint16)
