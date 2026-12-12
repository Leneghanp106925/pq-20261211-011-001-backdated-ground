import {plots} from '../imagery/region.js';
import {judge} from '../assessment/explain.js';
import {currentReview, currentVisit} from './records.js';

export const workflow = {
  capture: '缺地面资料',
  interpret: '可初判',
  repair: '有新记录待重判',
  cleared: '已核对',
};

const order = ['repair', 'interpret', 'capture', 'cleared'];

function route(plot, evidence) {
  if (!evidence) return 'capture';
  if (currentReview(plot)) return 'cleared';
  return plot.review ? 'repair' : 'interpret';
}

export function triage(state) {
  const rows = Object.values(plots).map(shape => {
    const plot = state.plots[shape.id];
    const visit = currentVisit(plot);
    const job = route(plot, visit);
    const evaluation = judge(shape, visit);
    return {
      id: shape.id, label: shape.label, job, status: workflow[job],
      result: evaluation.result, reason: evaluation.reason,
      needsDirect: evaluation.reason === 'low_coverage',
      currentDay: visit?.day ?? null,
      currentReceived: visit?.received ?? null,
      reviewedDay: plot.review ? plot.visits.find(item => item.id === plot.review.observation)?.day : null,
    };
  });
  rows.sort((left, right) => order.indexOf(left.job) - order.indexOf(right.job) ||
    Number(right.needsDirect) - Number(left.needsDirect) ||
    (right.currentDay ?? 0) - (left.currentDay ?? 0) || left.id.localeCompare(right.id));
  const counters = Object.fromEntries(order.map(key => [key, 0]));
  for (const row of rows) counters[row.job]++;
  return {sequence: state.sequence, counters, rows};
}
