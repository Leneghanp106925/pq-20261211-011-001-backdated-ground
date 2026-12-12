import {plots} from '../imagery/region.js';
import {judge, outcomes} from '../assessment/explain.js';
import {demand, int, item, word} from '../assessment/input.js';

const methods = ['direct', 'inferred'];
const directions = ['loss', 'gain', 'stable'];

export function blank() {
  return {
    sequence: 0, nextEdition: 1, editions: {},
    plots: Object.fromEntries(Object.keys(plots).map(id => [id, {
      revision: 0, visits: [], review: null, history: [],
    }])),
  };
}

export function currentReview(plot) {
  return plot.review?.revision === plot.revision ? plot.review : null;
}

export function currentVisit(plot) {
  return plot.visits.at(-1) ?? null;
}

export function stage(plot) {
  if (!currentVisit(plot)) return '未采录';
  if (currentReview(plot)) return '已判读';
  return plot.review ? '待重判' : '待判读';
}

export function visit(state, input, at) {
  const shape = item(plots, input.plot, '图斑');
  const plot = state.plots[shape.id];
  const day = int(input.day, '观测日', 1, 31);
  const received = input.received === undefined || input.received === null
    ? day : int(input.received, '收到日', 1, 31);
  demand(received >= day, 'early_receipt', '收到日不能早于实际观察日', 409, {day, received});
  const prior = currentVisit(plot);
  demand(!prior || received > prior.received, 'old_day', '新增地面观察须晚于当前观测日', 409,
    {day: prior?.received ?? null});
  demand(!plot.visits.some(record => record.day === day), 'duplicate_day', '该观察日已有地面记录', 409,
    {day});
  demand(methods.includes(input.confidence), 'invalid_method', '请选择直接或间接观察');
  demand(directions.includes(input.result), 'invalid_signal', '请填写地面观测信号');
  const staff = word(input.staff, '记录人', 40);
  const note = word(input.note, '地面说明', 150);
  plot.revision++;
  const id = shape.id + ':' + plot.revision;
  plot.visits.push({id, day, received, staff, note, result: input.result, confidence: input.confidence, at});
  plot.history.push({kind: 'visit', at, id, revision: plot.revision});
  return {plot: shape.id, visit: id};
}

export function interpret(state, input, at) {
  const shape = item(plots, input.plot, '图斑');
  const plot = state.plots[shape.id];
  const observation = currentVisit(plot);
  demand(observation, 'no_observation', '请先登记地面资料', 409);
  demand(!currentReview(plot), 'already_reviewed', '当前地面资料已完成判读', 409);
  item(outcomes, input.result, '判读信号');
  const actual = judge(shape, observation);
  demand(actual.result === input.result, 'basis_conflict', '判读结论与现有证据不一致', 409,
    {result: actual.result, reason: actual.reason});
  const author = word(input.author, '判读人', 40);
  const explanation = word(input.explanation, '判读说明', 180);
  plot.review = {
    revision: plot.revision, observation: observation.id,
    result: actual.result, reason: actual.reason, author, explanation, at,
  };
  plot.history.push({kind: 'interpret', at, revision: plot.revision, result: actual.result});
  return {plot: shape.id};
}
