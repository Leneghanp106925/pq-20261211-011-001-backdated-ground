import {missing} from './pixels.js';

const edges = [-20, -10, 0, 10, 20];

function histogram(rows) {
  return rows.map(([label, lower, upper]) => ({label, lower, upper, count: 0}));
}

export function contrast(first, second) {
  if (first.width !== second.width || first.height !== second.height ||
      first.pixels.length !== first.width * first.height || second.pixels.length !== second.width * second.height) {
    throw new Error('观测期像素无法对齐');
  }
  const groups = histogram([
    ['显著下降', null, edges[0]], ['下降', edges[0], edges[1]],
    ['略低', edges[1], edges[2]], ['接近', edges[2], edges[3]],
    ['上升', edges[3], edges[4]], ['显著上升', edges[4], null],
  ]);
  const delta = new Int16Array(first.pixels.length);
  const validity = new Uint8Array(delta.length);
  let minimum = Infinity;
  let maximum = -Infinity;
  let valid = 0;
  let sum = 0;
  for (let i = 0; i < delta.length; i++) {
    const before = first.pixels[i];
    const after = second.pixels[i];
    if (before === missing || after === missing) continue;
    const difference = after - before;
    delta[i] = difference;
    validity[i] = 1;
    valid++;
    sum += difference;
    minimum = Math.min(minimum, difference);
    maximum = Math.max(maximum, difference);
    const group = groups.find(row => row.upper === null || difference < row.upper);
    group.count++;
  }
  return {
    width: first.width, height: first.height, delta, validity, groups, valid,
    missing: delta.length - valid, minimum: valid ? minimum : null,
    maximum: valid ? maximum : null, mean: valid ? Number((sum / valid).toFixed(2)) : null,
  };
}

export function magnitude(value) {
  const scaled = Math.min(1, Math.abs(value) / 36);
  if (!scaled) return [228, 234, 224];
  if (value < 0) return [Math.round(228 - 44 * scaled), Math.round(234 - 136 * scaled), Math.round(224 - 158 * scaled)];
  return [Math.round(228 - 180 * scaled), Math.round(234 - 105 * scaled), Math.round(224 - 130 * scaled)];
}
