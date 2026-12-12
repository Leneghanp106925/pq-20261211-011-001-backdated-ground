import {plots} from '../imagery/region.js';
import {judge} from '../assessment/explain.js';
import {currentReview, currentVisit} from '../survey/records.js';

function invariant(value, id, label) {
  if (!value) throw new Error(id + ' 的' + label + '与观测记录不一致');
}

function verifyPlot(id, data) {
  invariant(data.revision === data.visits.length, id, '图斑版次');
  let earlier = 0;
  const days = new Set();
  data.visits.forEach((visit, index) => {
    invariant(visit.id === id + ':' + (index + 1) && Number.isInteger(visit.day)
      && visit.day >= 1 && visit.day <= 31 && Number.isInteger(visit.received)
      && visit.received >= visit.day && visit.received <= 31 && visit.received > earlier
      && !days.has(visit.day), id, '现场记录时序');
    earlier = visit.received;
    days.add(visit.day);
  });
  if (data.review) {
    invariant(data.visits[data.review.revision - 1]?.id === data.review.observation, id, '判读取据');
  }
  const review = currentReview(data);
  if (review) {
    const evidence = judge(plots[id], currentVisit(data));
    invariant(evidence.result === review.result && evidence.reason === review.reason, id, '现行结论');
  }
}

export function verify(state) {
  for (const [id, plot] of Object.entries(state.plots)) verifyPlot(id, plot);
  const seen = new Set();
  for (const [id, record] of Object.entries(state.editions)) {
    invariant(id === record.id && record.basedOn <= state.sequence, id, '签发凭证');
    invariant(!seen.has(record.signature), id, '成果重复签发');
    seen.add(record.signature);
    for (const row of record.rows) {
      const stored = state.plots[row.id]?.visits[row.review.revision - 1];
      invariant(stored?.id === row.observation.id && stored?.day === row.observation.day, id, '现场证据');
      const evidence = judge(plots[row.id], row.observation);
      invariant(evidence.result === row.review.result && evidence.reason === row.review.reason,
        id, '签发时判读');
    }
  }
}
