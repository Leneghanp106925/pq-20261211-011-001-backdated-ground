import {action, e, section, table} from './dom.js';
import {fetchView} from './read.js';

export async function render({board, signal, go}) {
  const view = await fetchView('/api/queue', signal, {sequence: board.sequence});
  const groups = Object.entries(view.counters);
  const groupLabel = {repair: '待重判', interpret: '待初判', capture: '待采录', cleared: '已审'};
  return section('判读待办',
    e('p', {class: 'secondary'}, '工作版 ' + view.sequence + ' · ' +
      groups.map(([id, count]) => groupLabel[id] + ' ' + count).join(' · ')),
    table('地面办理进度', ['图斑', '状态', '现场日', '收到日', '上次审读日', '证据提示', '办理'], view.rows.map(row => [
      row.label, row.status, row.currentDay ?? '—', row.currentReceived ?? '—', row.reviewedDay ?? '—',
      board.guidance[row.reason],
      action('处理 ' + row.label, () => go({view: 'survey', id: row.id})),
    ])));
}
