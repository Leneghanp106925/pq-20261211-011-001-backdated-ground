import assert from 'node:assert/strict';
import test from 'node:test';
import {plots} from '../imagery/region.js';
import {judge, sensors} from '../assessment/explain.js';
import {triage} from '../survey/queue.js';
import {edition, difference, selectedPlot, report} from '../edition/atlas.js';
import {counts, archivedPlot} from '../edition/provenance.js';
import {verify} from '../edition/integrity.js';
import {harness, observed, late, verdict, publicInput} from './helpers.js';

test('只有直接观测可以补足细看覆盖缺口，三类证据互相制约', t => {
  const app = harness(t);
  const missing = selectedPlot(app.read(), 'path');
  assert.equal(missing.evaluation.reason, 'awaiting_ground');
  assert.equal(missing.evaluation.view.detail.eligible, false);
  app.doIt('visit', observed('path', 6, 'loss', 'inferred'));
  const rough = selectedPlot(app.read(), 'path');
  assert.equal(rough.evaluation.reason, 'low_coverage');
  assert.equal(triage(app.read()).rows[0].needsDirect, true);
  assert.throws(() => app.doIt('interpret', verdict('path')), {code: 'basis_conflict'});
  app.doIt('visit', observed('path', 8));
  const direct = selectedPlot(app.read(), 'path');
  assert.equal(direct.evaluation.reason, 'ground_fills_gap');
  assert.equal(direct.evaluation.result, 'loss');
  app.doIt('interpret', verdict('path'));
  assert.equal(triage(app.read()).rows.at(-1).job, 'cleared');
  assert.equal(judge(plots.brook, observed('brook')).reason, 'detail_conflicts');
  assert.equal(judge(plots.brook, observed('brook', 3, 'gain')).reason, 'ground_conflicts');
  assert.equal(judge(plots.reeds, observed('reeds', 3, 'gain')).reason, 'matched_all');
  assert.equal(sensors(plots.grove).overview.signal, 'stable');
});

test('已有判读遇新现场记录必须复核，旧成果与签发使用的现场证据保持', t => {
  const app = harness(t);
  app.pass();
  assert.equal(app.doIt('issue', publicInput()).edition, 'A-001');
  const initial = app.read();
  const oldBytes = report(edition(initial, 'A-001'));
  assert.match(oldBytes, /退化信号/u);
  assert.throws(() => app.doIt('issue', publicInput()), {code: 'already_issued'});
  app.doIt('visit', observed('terrace', 8, 'gain'));
  const reopened = selectedPlot(app.read(), 'terrace');
  assert.equal(reopened.status, '待重判');
  assert.equal(reopened.review, null);
  assert.equal(reopened.previousReview.result, 'loss');
  assert.throws(() => app.doIt('issue', publicInput()), {code: 'missing_review'});
  assert.throws(() => app.doIt('interpret', verdict('terrace', 'loss')), {code: 'basis_conflict'});
  app.doIt('interpret', verdict('terrace', 'unresolved'));
  assert.equal(app.doIt('issue', publicInput(['terrace'], '补测成果')).edition, 'A-002');
  const after = app.read();
  const fresh = edition(after, 'A-002');
  assert.equal(fresh.rows[0].review.result, 'unresolved');
  assert.equal(report(edition(after, 'A-001')), oldBytes);
  assert.deepEqual(archivedPlot(after, 'A-001', 'terrace').observationsAfter.map(item => item.day), [8]);
  assert.deepEqual(archivedPlot(initial, 'A-001', 'terrace').observationsAfter, []);
  assert.equal(archivedPlot(after, 'A-001', 'terrace').row.observation.day, 3);
  assert.deepEqual(difference(edition(initial, 'A-001'), fresh).updated, [
    {id: 'terrace', label: '梯田北缘', old: 'loss', current: 'unresolved', first: 3, last: 8},
  ]);
});

test('多图斑签发要求全部判读，拒绝时不占用成果编号', t => {
  const app = harness(t);
  app.pass();
  const before = app.read();
  assert.throws(() => app.doIt('issue', publicInput(['terrace', 'reeds'])), {code: 'missing_review', details: {plot: 'reeds'}});
  assert.throws(() => app.doIt('issue', publicInput(['terrace', 'terrace'])), {code: 'invalid_selection'});
  assert.throws(() => app.doIt('issue', publicInput([])), {code: 'invalid_selection'});
  assert.throws(() => app.doIt('issue', publicInput(['unknown'])), {code: 'not_found'});
  assert.deepEqual(app.read(), before);
  app.doIt('visit', observed('reeds', 3, 'gain', 'inferred'));
  app.doIt('interpret', verdict('reeds', 'gain'));
  assert.equal(app.doIt('issue', publicInput(['terrace', 'reeds'])).edition, 'A-001');
  const signed = edition(app.read(), 'A-001');
  assert.deepEqual(signed.rows.map(item => item.id), ['reeds', 'terrace']);
  assert.deepEqual(counts(signed), {plots: 2, loss: 1, gain: 1, stable: 0, unresolved: 0,
    directObservations: 1, indirectObservations: 1});
  assert.throws(() => archivedPlot(app.read(), 'A-001', 'grove'), {code: 'not_in_edition'});
  assert.throws(() => app.doIt('interpret', verdict('reeds', 'gain')), {code: 'already_reviewed'});
});

test('登记不能倒填或重复同日，旧版未变化且各图斑独立观察', t => {
  const app = harness(t);
  assert.throws(() => app.doIt('interpret', verdict()), {code: 'no_observation'});
  app.doIt('visit', observed('terrace', 7));
  const before = app.read();
  for (const [request, code] of [
    [observed('terrace', 7), 'old_day'], [observed('terrace', 6), 'old_day'],
    [observed('terrace', 32), 'invalid_number'], [observed('unknown'), 'not_found'],
    [observed('terrace', 8, 'unresolved'), 'invalid_signal'], [observed('terrace', 8, 'loss', 'bad'), 'invalid_method'],
    [{...observed('terrace', 8), staff: ' '}, 'invalid_text'],
  ]) assert.throws(() => app.doIt('visit', request), {code});
  assert.deepEqual(app.read(), before);
  app.doIt('visit', observed('brook', 3, 'loss'));
  assert.equal(app.read().plots.terrace.visits.length, 1);
  assert.equal(app.read().plots.brook.visits[0].day, 3);
  assert.equal(selectedPlot(app.read(), 'brook').evaluation.result, 'unresolved');
  assert.equal(selectedPlot(app.read(1), 'brook').status, '未采录');
});

test('一致性检查识别病态观察时序、错误的判读和成果证据', t => {
  const app = harness(t);
  app.pass();
  app.doIt('issue', publicInput());
  const truth = app.read();
  assert.doesNotThrow(() => verify(truth));
  const time = structuredClone(truth);
  time.plots.terrace.visits[0].day = -1;
  assert.throws(() => verify(time), /现场记录时序/u);
  const result = structuredClone(truth);
  result.plots.terrace.review.result = 'gain';
  assert.throws(() => verify(result), /现行结论/u);
  const dishonest = structuredClone(truth);
  dishonest.editions['A-001'].rows[0].observation.day = 8;
  assert.throws(() => verify(dishonest), /现场证据/u);
});

test('迟到补记区分观察日与收到日，受理后现行判读待重审且原成果保持', t => {
  const app = harness(t);
  app.doIt('visit', observed('terrace', 7));
  app.doIt('interpret', verdict('terrace', 'loss'));
  assert.equal(app.doIt('issue', publicInput(['terrace'], '阶段成果')).edition, 'A-001');
  const issued = app.read();
  const oldBytes = report(edition(issued, 'A-001'));
  assert.match(oldBytes, /"退化信号","7"/u);

  const receipt = app.doIt('visit', late('terrace', 3, 9));
  assert.equal(receipt.visit, 'terrace:2');
  const reopened = selectedPlot(app.read(), 'terrace');
  assert.equal(reopened.status, '待重判');
  assert.equal(reopened.review, null);
  assert.equal(reopened.previousReview.result, 'loss');
  assert.deepEqual(reopened.visits.map(item => [item.day, item.received]), [[7, 7], [3, 9]]);
  assert.equal(reopened.observation.id, 'terrace:2');
  assert.equal(reopened.evaluation.result, 'loss');
  assert.deepEqual(reopened.editions.map(item => item.id), ['A-001']);
  const queue = triage(app.read());
  assert.equal(queue.rows[0].job, 'repair');
  assert.equal(queue.rows[0].currentDay, 3);
  assert.equal(queue.rows[0].currentReceived, 9);
  assert.equal(queue.rows[0].reviewedDay, 7);

  assert.throws(() => app.doIt('issue', publicInput(['terrace'], '抢发成果')), {code: 'missing_review'});
  app.doIt('interpret', verdict('terrace', 'loss'));
  const current = selectedPlot(app.read(), 'terrace');
  assert.equal(current.review.observation, 'terrace:2');
  assert.equal(app.doIt('issue', publicInput(['terrace'], '补证后成果')).edition, 'A-002');

  const after = app.read();
  assert.equal(report(edition(after, 'A-001')), oldBytes);
  const archive = archivedPlot(after, 'A-001', 'terrace');
  assert.equal(archive.row.observation.day, 7);
  assert.deepEqual(archive.observationsAfter, [{day: 3, received: 9, result: 'loss', confidence: 'direct'}]);
  assert.deepEqual(archivedPlot(issued, 'A-001', 'terrace').observationsAfter, []);
  assert.equal(edition(after, 'A-002').rows[0].observation.day, 3);
  assert.deepEqual(difference(edition(after, 'A-001'), edition(after, 'A-002')).updated, [
    {id: 'terrace', label: '梯田北缘', old: 'loss', current: 'loss', first: 7, last: 3},
  ]);
  assert.doesNotThrow(() => verify(after));
});

test('补记不得冒充当时已收到的证据，收到时序与观察日唯一性受约束', t => {
  const app = harness(t);
  app.doIt('visit', observed('terrace', 7));
  app.doIt('visit', late('terrace', 3, 9));
  const before = app.read();
  for (const [request, code] of [
    [late('terrace', 5, 8), 'old_day'],
    [late('terrace', 5, 9), 'old_day'],
    [observed('terrace', 8), 'old_day'],
    [late('terrace', 10, 8), 'early_receipt'],
    [{...late('terrace', 4, 10), received: 40}, 'invalid_number'],
    [late('terrace', 7, 10), 'duplicate_day'],
    [late('terrace', 3, 10), 'duplicate_day'],
  ]) assert.throws(() => app.doIt('visit', request), {code});
  assert.deepEqual(app.read(), before);
  app.doIt('visit', late('terrace', 5, 10));
  assert.deepEqual(app.read().plots.terrace.visits.map(item => [item.day, item.received]),
    [[7, 7], [3, 9], [5, 10]]);
  const tampered = structuredClone(app.read());
  tampered.plots.terrace.visits[1].received = 2;
  assert.throws(() => verify(tampered), /现场记录时序/u);
  const reordered = structuredClone(app.read());
  reordered.plots.terrace.visits[2].received = 9;
  assert.throws(() => verify(reordered), /现场记录时序/u);
  const duplicated = structuredClone(app.read());
  duplicated.plots.terrace.visits[2].day = 3;
  assert.throws(() => verify(duplicated), /现场记录时序/u);
});
