import {e} from './dom.js';

export function surface(label, width, height, display) {
  return e('canvas', {role: 'img', 'aria-label': label, width, height, class: display});
}

function color(value) {
  if (value === 255) return [88, 91, 98, 255];
  return [Math.round(value * 0.74), Math.round(29 + value * 0.79),
    Math.round(33 + value * 0.52), 255];
}

export function paint(canvas, tile, x = 0, y = 0) {
  const painter = canvas.getContext('2d');
  const data = painter.createImageData(tile.width, tile.height);
  for (let index = 0; index < tile.pixels.length; index++) {
    data.data.set(color(tile.pixels[index]), index * 4);
  }
  painter.putImageData(data, x, y);
}

export function caption(plot) {
  return `${plot.label} · 网格 ${plot.x + 1}/${plot.y + 1}`;
}
