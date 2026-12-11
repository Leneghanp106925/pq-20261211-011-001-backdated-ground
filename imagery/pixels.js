import {across, cell, layers, periods, tileWidth} from './region.js';

export const missing = 255;

const drift = {
  terrace: {overview: -22, detail: -27},
  reeds: {overview: 21, detail: 26},
  path: {overview: -16, detail: -13},
  brook: {overview: -16, detail: 18},
  grove: {overview: 2, detail: 4},
};

function validIndex(value) {
  return Number.isInteger(value) && value >= 0 && value < across;
}

export function available(layer, period, x, y) {
  if (!layers.includes(layer) || !periods.includes(period) || !validIndex(x) || !validIndex(y)) return false;
  if (layer === 'overview') return true;
  return cell(x, y) !== undefined;
}

function grain(x, y, column, row) {
  return ((x * 1223 + y * 419 + column * 133 + row * 739) ^ (column * row * 511)) % 29 - 14;
}

export function imageTile(layer, period, x, y) {
  if (!available(layer, period, x, y)) return null;
  const plot = cell(x, y);
  const image = new Uint8Array(tileWidth * tileWidth);
  const delta = period === 'late' && plot ? drift[plot.id][layer] : 0;
  for (let row = 0; row < tileWidth; row++) {
    for (let column = 0; column < tileWidth; column++) {
      const index = row * tileWidth + column;
      if (layer === 'detail' && ((!plot.verifiedDetail && row >= 10) || (column + row + x) % 23 === 0)) {
        image[index] = missing;
        continue;
      }
      const point = layer === 'overview' ? Math.floor(column / 4) : column;
      const line = layer === 'overview' ? Math.floor(row / 4) : row;
      const base = 114 + x * 9 - y * 7 + grain(x, y, point, line);
      const texture = layer === 'detail' && (column + row) % 4 < 2 ? 7 : 0;
      image[index] = Math.max(0, Math.min(254, base + texture + delta));
    }
  }
  return image;
}

export function pairedStatistics(layer, plot) {
  const first = imageTile(layer, 'early', plot.x, plot.y);
  const second = imageTile(layer, 'late', plot.x, plot.y);
  if (!first || !second) return {valid: 0, total: tileWidth * tileWidth, change: null};
  let compared = 0;
  let change = 0;
  for (let index = 0; index < first.length; index++) {
    if (first[index] === missing || second[index] === missing) continue;
    compared++;
    change += second[index] - first[index];
  }
  return {valid: compared, total: first.length, change: compared ? Number((change / compared).toFixed(2)) : null};
}
