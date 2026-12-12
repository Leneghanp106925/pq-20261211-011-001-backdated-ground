import {action, e, section, table} from './dom.js';

export function evidence(data, board, go) {
  const {row, observationsAfter} = data;
  const statistics = row.evaluation.view;
  return section(data.id + ' · ' + row.label,
    e('p', {}, '签发工作版 ' + data.basedOn + ' · 当时的地面记录日 ' + row.observation.day),
    e('p', {}, board.outcomes[row.review.result] + ' · ' + row.review.explanation),
    table('签发时使用的影像', ['图层', '配对细格', '平均变化', '观测信号'], [
      ['区域', statistics.overview.valid, statistics.overview.change, board.outcomes[statistics.overview.signal]],
      ['细看', statistics.detail.valid, statistics.detail.change ?? '—', board.outcomes[statistics.detail.signal] ?? '覆盖不足'],
    ]),
    e('h3', {}, '签发之后受理的地面记录'),
    observationsAfter.length > 0 ? table('后续观测', ['观察日', '收到日', '地面信号', '观察方式'],
      observationsAfter.map(item => ['第 ' + item.day + ' 日',
        item.received > item.day ? '第 ' + item.received + ' 日 · 补记' : '第 ' + item.received + ' 日',
        board.outcomes[item.result], item.confidence === 'direct' ? '直接' : '间接']))
      : e('p', {}, '暂无新地面记录'),
    action('返回成果', () => go({view: 'atlas', edition: data.id})));
}
