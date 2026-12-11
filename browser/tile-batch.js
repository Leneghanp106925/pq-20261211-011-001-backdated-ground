import {loadTile} from './read.js';

function active(signal) {
  if (signal.aborted) throw signal.reason;
}

export function positions(width) {
  const center = (width - 1) / 2;
  const ordered = [];
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      ordered.push({x, y, radius: Math.max(Math.abs(center - x), Math.abs(center - y))});
    }
  }
  return ordered.sort((a, b) => a.radius - b.radius || a.y - b.y || a.x - b.x);
}

export async function renderTiles(period, width, signal, display, fetchTile = loadTile) {
  const group = positions(width);
  async function run() {
    for (;;) {
      active(signal);
      const slot = group.shift();
      if (!slot) return;
      const result = await fetchTile('overview', period, slot.x, slot.y, signal);
      active(signal);
      display(result, slot.x, slot.y);
    }
  }
  const workers = Array.from({length: Math.min(group.length, 6)}, run);
  await Promise.all(workers);
}
