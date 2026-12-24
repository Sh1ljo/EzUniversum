const layouts = [
  { grids: [[1440, 720]], littleEndian: true },
  { grids: [[1440, 720], [256, 256]], littleEndian: false },
  { grids: [[360, 180], [128, 128]], littleEndian: false },
].map(layout => ({ ...layout, samples: layout.grids.reduce((sum, [width, height]) => sum + width * height, 0) }));

function layoutFor(byteLength) {
  const layout = layouts.find(({ samples }) => samples * 2 === byteLength);
  if (!layout) throw new Error('Terrain has an unexpected grid size of ' + byteLength + ' bytes');
  return layout;
}

function predict(left, below, diagonal) {
  const low = Math.min(left, below);
  const high = Math.max(left, below);
  if (diagonal >= high) return low;
  if (diagonal <= low) return high;
  return left + below - diagonal;
}

function forEachPrediction({ grids }, values, visit) {
  let start = 0;
  for (const [width, height] of grids) {
    for (let row = 0; row < height; row++) {
      const first = start + row * width;
      visit(first, row ? values[first - width] : 0);
      if (row) {
        for (let index = first + 1; index < first + width; index++) {
          visit(index, predict(values[index - 1], values[index - width], values[index - width - 1]));
        }
      } else {
        for (let index = first + 1; index < first + width; index++) visit(index, values[index - 1]);
      }
    }
    start += width * height;
  }
}

export function encodeTerrain(bytes) {
  const layout = layoutFor(bytes.byteLength);
  const { samples, littleEndian } = layout;
  const cells = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const values = Uint16Array.from({ length: samples }, (_, index) => cells.getUint16(index * 2, littleEndian));
  const planes = new Uint8Array(samples * 2);
  forEachPrediction(layout, values, (index, predicted) => {
    const difference = (values[index] - predicted) << 16 >> 16;
    const folded = (difference << 1) ^ (difference >> 31);
    planes[index] = folded >> 8;
    planes[samples + index] = folded;
  });
  return planes;
}

export function decodeTerrain(planes) {
  const layout = layoutFor(planes.byteLength);
  const { samples, littleEndian } = layout;
  const values = new Uint16Array(samples);
  const bytes = new Uint8Array(samples * 2);
  const highByte = littleEndian ? 1 : 0;
  forEachPrediction(layout, values, (index, predicted) => {
    const folded = planes[index] << 8 | planes[samples + index];
    const value = predicted + ((folded >> 1) ^ -(folded & 1));
    values[index] = value;
    bytes[index * 2 + highByte] = value >> 8;
    bytes[index * 2 + 1 - highByte] = value;
  });
  return bytes;
}

export async function unpackTerrain(packed) {
  const unzipped = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return decodeTerrain(new Uint8Array(await new Response(unzipped).arrayBuffer())).buffer;
}
