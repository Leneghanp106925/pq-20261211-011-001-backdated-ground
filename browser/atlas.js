import {action, e, field, form, section, select, table, text} from './dom.js';
import {evidence} from './edition-plot.js';
import {fetchView} from './read.js';

function issue(board, send) {
  const available = board.summary.filter(item => item.result);
  if (!available.length) return e('p', {}, '暂无可签发图斑');
  return form('签发成果', (values, data) => send('issue', {
    heading: values.heading, author: values.author,
    plots: new FormData(data).getAll('plots'),
  }), [
    e('fieldset', {}, e('legend', {}, '选择已判读图斑'), available.map(item =>
      field(board.plots.find(plot => plot.id === item.id).label,
        e('input', {name: 'plots', value: item.id, type: 'checkbox'})))),
    text('成果标题', 'heading', {maxlength: 72}),
    text('发布岗位', 'author', {maxlength: 40}),
  ]);
}

function show(data, board, go) {
  return section(data.id + ' · ' + data.heading,
    e('p', {}, '源工作版 ' + data.basedOn + ' · ' + data.at),
    e('p', {}, '图斑 ' + data.counts.plots + ' · 直接观察 ' + data.counts.directObservations +
      ' · 待核信号 ' + data.counts.unresolved),
    table('已签发图斑', ['图斑', '观察日', '判读', '证据'], data.rows.map(row => [
      row.label, row.observation.day, board.outcomes[row.review.result],
      action('查看 ' + row.label + ' 原证据', () => go({view: 'atlas', edition: data.id, plot: row.id})),
    ])),
    e('a', {href: '/api/editions/' + data.id + '.csv'}, '下载 ' + data.id + ' CSV'),
    action('返回成果列表', () => go({view: 'atlas'})));
}

function diff(data, board, go) {
  const name = id => board.plots.find(item => item.id === id).label;
  return section(data.from + ' → ' + data.to,
    e('p', {}, '新增 ' + (data.added.map(name).join('、') || '无')),
    e('p', {}, '移出 ' + (data.removed.map(name).join('、') || '无')),
    table('重新判读图斑', ['图斑', '原判读', '现判读', '现场记录日期'], data.updated.map(item =>
      [item.label, board.outcomes[item.old], board.outcomes[item.current], item.first + ' → ' + item.last])),
    action('返回成果列表', () => go({view: 'atlas'})));
}

export async function render({board, selected, signal, send, go}) {
  const context = {sequence: board.sequence};
  if (selected.plot) {
    const found = await fetchView('/api/editions/' + selected.edition + '/plots/' + selected.plot, signal, context);
    return evidence(found, board, go);
  }
  if (selected.edition) return show(await fetchView('/api/editions/' + selected.edition, signal, context), board, go);
  if (selected.pair) return diff(await fetchView('/api/changes', signal, {...context, ...selected.pair}), board, go);
  const items = await fetchView('/api/editions', signal, context);
  const options = items.map(item => ({id: item.id, label: item.id + ' · ' + item.heading}));
  return section('成果签发', issue(board, send),
    items.length > 0 && table('已签发成果', ['标题', '图斑数', '查阅'], items.map(item => [
      item.heading, item.count, action('查看 ' + item.id, () => go({view: 'atlas', edition: item.id})),
    ])), items.length > 1 && form('比较成果', values => go({view: 'atlas', pair: values}), [
      select('起始成果', 'from', options, options.at(-1).id),
      select('对照成果', 'to', options, options[0].id),
    ]));
}
