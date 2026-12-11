import {contrast, magnitude} from '../imagery/change.js';
import {e, table} from './dom.js';
import {surface} from './draw.js';

function drawContrast(canvas, result) {
  const pencil = canvas.getContext('2d');
  const area = pencil.createImageData(result.width, result.height);
  for (let i = 0; i < result.delta.length; i++) {
    const shades = result.validity[i] ? magnitude(result.delta[i]) : [87, 90, 97];
    area.data.set([...shades, 255], i * 4);
  }
  pencil.putImageData(area, 0, 0);
}

function range({lower, upper}) {
  if (lower === null) return '小于 ' + upper;
  if (upper === null) return lower + ' 及以上';
  return lower + ' 到小于 ' + upper;
}

export function changePanel(before, after) {
  const result = contrast(before, after);
  const drawing = surface('细看影像两期差值', result.width, result.height, 'change-image');
  drawContrast(drawing, result);
  return e('details', {class: 'changes'}, e('summary', {}, '查看差值图层'),
    e('figure', {}, drawing, e('figcaption', {}, '黄褐色表示减小，绿色表示增大，灰色表示无对应观测。')),
    e('p', {}, '有效配对 ' + result.valid + ' 格，缺测 ' + result.missing + ' 格，平均差值 ' + (result.mean ?? '—')),
    table('细格差值分布', ['变化', '细格取值区间', '数量'],
      result.groups.map(group => [group.label, range(group), group.count])));
}
