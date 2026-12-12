import {action, e, form, section, select, table, text} from './dom.js';
import {fetchView} from './read.js';

function receivedText(item) {
  return item.received > item.day ? '第 ' + item.received + ' 日 · 补记' : '第 ' + item.received + ' 日';
}

function fields(board, data, send) {
  const {shape, observation} = data;
  const options = Object.entries(board.outcomes).map(([id, label]) => ({id, label}));
  const visit = form('保存地面观察', input => send('visit', {
    plot: shape.id,
    day: Number(input.day),
    received: input.received ? Number(input.received) : undefined,
    result: input.result,
    confidence: input.confidence,
    staff: input.staff,
    note: input.note,
  }), [
    text('观测日', 'day', {type: 'number', min: 1, max: 31, value: Math.min(31, (observation?.day ?? 0) + 1)}),
    text('收到日', 'received', {type: 'number', min: 1, max: 31, required: false,
      placeholder: '迟到补记填写'}),
    select('地面信号', 'result', options.filter(item => item.id !== 'unresolved')),
    select('观察方式', 'confidence', [{id: 'direct', label: '直接观察'}, {id: 'inferred', label: '间接观察'}]),
    text('记录人', 'staff', {maxlength: 40}),
    text('地面说明', 'note', {maxlength: 150}),
  ]);
  const checked = observation && !data.review && form('确认判读', input =>
    send('interpret', {...input, plot: shape.id}), [
    select('判读结果', 'result', options),
    text('判读人', 'author', {maxlength: 40}),
    text('判读说明', 'explanation', {maxlength: 180}),
  ]);
  return [visit, checked];
}

export async function render({board, selected, signal, send, go}) {
  const view = await fetchView('/api/plot/' + selected.id, signal, {sequence: board.sequence});
  const {shape, status, review, visits, evaluation, editions} = view;
  const basis = review && visits.find(item => item.id === review.observation);
  return section(shape.label + ' · 地面核验', e('p', {}, status),
    e('p', {}, '证据指向 ' + board.outcomes[evaluation.result] + ' · ' + board.guidance[evaluation.reason]),
    review && e('p', {class: 'confirmed'}, '本版判读已登记 · 取据第 ' + (basis?.day ?? '—') +
      ' 日观察 · ' + review.explanation),
    fields(board, view, send),
    visits.length > 0 && table('地面记录', ['观察日', '收到日', '判读信号', '方式', '说明'], visits.map(item =>
      ['第 ' + item.day + ' 日', receivedText(item), board.outcomes[item.result],
        item.confidence === 'direct' ? '直接' : '间接', item.note])),
    editions.length > 0 && e('div', {class: 'actions'}, editions.map(item =>
      action('查看 ' + item.id + ' 原依据', () => go({view: 'atlas', edition: item.id, plot: shape.id})))),
    action('返回影像对照', () => go({view: 'detail', id: shape.id})));
}
