import {action, e, section, table} from './dom.js';
import {surface, paint, caption} from './draw.js';
import {fetchView, loadTile} from './read.js';
import {inspectPixels} from './pixel-inspection.js';
import {changePanel} from './change-panel.js';

function sensorText(id, item, results) {
  return [id, item.valid + '/' + item.total, item.change ?? '—', results[item.signal] ?? '覆盖不足'];
}

function contrast(board, detail) {
  const {evaluation} = detail;
  return [
    table('图层与现场证据', ['来源', '可对照格', '变化', '信号'], [
      sensorText('区域影像', evaluation.view.overview, board.outcomes),
      sensorText('细看影像', evaluation.view.detail, board.outcomes),
      ['地面', '—', '—', board.outcomes[evaluation.sources.ground] ?? '尚未采录'],
    ]),
    e('p', {class: 'explanation'}, board.guidance[evaluation.reason]),
  ];
}

export async function render({board, selected, signal, go}) {
  const data = await fetchView('/api/plot/' + selected.id, signal, {sequence: board.sequence});
  const {shape, observation, review} = data;
  const frames = await Promise.all(board.periods.map(async item => {
    const image = await loadTile('detail', item.id, shape.x, shape.y, signal);
    const canvas = surface('细看影像 ' + item.label, image.width, image.height, 'detail-tile');
    paint(canvas, image);
    return {figure: e('figure', {}, canvas, e('figcaption', {}, item.label)), image};
  }));
  return section(caption(shape), e('div', {class: 'pair'}, frames.map(frame => frame.figure)),
    changePanel(...frames.map(frame => frame.image)),
    inspectPixels(...frames.map(frame => frame.image)),
    contrast(board, data), review && e('p', {}, '已判读 · ' + board.outcomes[review.result]),
    observation && e('p', {}, '第 ' + observation.day + ' 日地面记录' +
      (observation.received > observation.day ? ' · 第 ' + observation.received + ' 日收到的补记' : '') +
      ' · ' + observation.note),
    e('div', {class: 'actions'},
      action('填写地面记录及判读', () => go({view: 'survey', id: shape.id})),
      action('返回区域图斑', () => go({view: 'map'}))));
}
