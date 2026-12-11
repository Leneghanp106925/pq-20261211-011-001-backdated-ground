import {pairedStatistics} from '../imagery/pixels.js';

const minimumCoverage = 0.75;
const threshold = 10;

export const outcomes = {
  loss: '退化信号',
  gain: '恢复信号',
  stable: '变化不突出',
  unresolved: '需要复核',
};

export function direction(change) {
  if (change <= -threshold) return 'loss';
  if (change >= threshold) return 'gain';
  return 'stable';
}

export function sensors(plot) {
  const overview = pairedStatistics('overview', plot);
  const detail = pairedStatistics('detail', plot);
  const eligible = detail.valid / detail.total >= minimumCoverage;
  return {
    overview: {...overview, signal: direction(overview.change)},
    detail: {...detail, signal: eligible ? direction(detail.change) : null, eligible},
  };
}

export function judge(plot, observation) {
  const view = sensors(plot);
  const sources = {
    overview: view.overview.signal,
    detail: view.detail.signal,
    ground: observation?.result ?? null,
  };
  if (!sources.ground) return {result: 'unresolved', reason: 'awaiting_ground', sources, view};
  if (sources.ground !== sources.overview) {
    return {result: 'unresolved', reason: 'ground_conflicts', sources, view};
  }
  if (sources.detail && sources.detail !== sources.ground) {
    return {result: 'unresolved', reason: 'detail_conflicts', sources, view};
  }
  if (!sources.detail && observation.confidence !== 'direct') {
    return {result: 'unresolved', reason: 'low_coverage', sources, view};
  }
  return {result: sources.ground, reason: sources.detail ? 'matched_all' : 'ground_fills_gap', sources, view};
}

export const guidance = {
  awaiting_ground: '等待地面资料',
  ground_conflicts: '地面与区域影像不一致',
  detail_conflicts: '细看影像与地面记录冲突',
  low_coverage: '细看覆盖不足，需直接地面观察',
  matched_all: '三种来源一致',
  ground_fills_gap: '细看有缺口，使用直接地面观察补证',
};
