import {action, e, field, table, text} from './dom.js';

function validCoordinate(value, length) {
  return Number.isInteger(value) && value >= 0 && value < length;
}

export function lineProfile(first, last, row) {
  if (!validCoordinate(row, first.height) || first.width !== last.width ||
      first.height !== last.height) throw new RangeError('请选择图像内的行');
  const data = [];
  for (let column = 0; column < first.width; column++) {
    const initial = first.pixels[row * first.width + column];
    const final = last.pixels[row * last.width + column];
    data.push({
      x: column + 1, initial: initial === 255 ? null : initial, final: final === 255 ? null : final,
      delta: initial === 255 || final === 255 ? null : final - initial,
    });
  }
  return data;
}

function sampleItems(left, right, y) {
  const groups = lineProfile(left, right, y);
  return table('第 ' + (y + 1) + ' 行原始像素', ['列', '期初', '期末', '两期差值'],
    groups.map(item => [item.x, item.initial ?? '缺测', item.final ?? '缺测', item.delta ?? '—']));
}

export function inspectPixels(first, last) {
  const number = e('input', {type: 'number', min: 1, max: first.height, step: 1, value: 1, name: 'row'});
  const output = e('div', {});
  const status = e('p', {role: 'status', 'aria-live': 'polite'});
  function update() {
    const y = number.valueAsNumber - 1;
    if (!validCoordinate(y, first.height)) {
      status.textContent = '请选择影像内的有效行';
      return;
    }
    output.replaceChildren(sampleItems(first, last, y));
    status.textContent = '现查看第 ' + (y + 1) + ' 行';
  }
  return e('details', {class: 'changes'}, e('summary', {}, '核对原始像素'),
    field('像素行', number), action('查看像素行', update), status, output);
}
