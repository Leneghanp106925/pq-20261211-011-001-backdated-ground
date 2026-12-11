import assert from 'node:assert/strict';
import test from 'node:test';
import {difference, edition, recently, report} from '../edition/atlas.js';
import {triage} from '../survey/queue.js';
import {harness, observed, verdict, publicInput} from './helpers.js';

test('两份部分范围成果清楚区分新增、移出和相同判读，顺序不会伪造变更', t => {
  const flow = harness(t);
  flow.pass();
  flow.doIt('visit', observed('reeds', 7, 'gain'));
  flow.doIt('interpret', verdict('reeds', 'gain'));
  const first = flow.doIt('issue', publicInput(['terrace', 'reeds']));
  flow.doIt('visit', observed('grove', 8, 'stable'));
  flow.doIt('interpret', verdict('grove', 'stable'));
  const second = flow.doIt('issue', publicInput(['reeds', 'grove'], '另一区域'));
  const current = flow.read();
  assert.deepEqual(recently(current).map(item => [item.id,item.count]), [['A-002',2],['A-001',2]]);
  const last = edition(current, second.edition);
  const old = edition(current, first.edition);
  assert.equal(last.basedOn, second.sequence - 1);
  assert.equal(old.basedOn, first.sequence - 1);
  assert.deepEqual(difference(old, last), {from:'A-001',to:'A-002',added:['grove'],removed:['terrace'],updated:[]});
  assert.deepEqual(difference(last, old), {from:'A-002',to:'A-001',added:['terrace'],removed:['grove'],updated:[]});
  assert.deepEqual(difference(last, last), {from:'A-002',to:'A-002',added:[],removed:[],updated:[]});
  assert.throws(() => flow.doIt('issue', publicInput(['grove', 'reeds'], '已签的组合')), {code: 'already_issued'});
  assert.equal(flow.read().sequence,current.sequence);
});

test('缺直接观察、待重判、已核对各自并存且能回看上一版队列', t => {
  const flow = harness(t);
  flow.pass();
  flow.doIt('visit', observed('path', 5, 'loss', 'inferred'));
  const old = flow.read();
  assert.deepEqual(triage(old).counters, {repair:0,interpret:1,capture:3,cleared:1});
  assert.equal(triage(old).rows[0].id, 'path');
  flow.doIt('visit', observed('terrace', 8, 'gain'));
  const next = triage(flow.read());
  assert.deepEqual(next.counters, {repair:1,interpret:1,capture:3,cleared:0});
  assert.deepEqual(next.rows.slice(0,2).map(item => [item.id,item.job,item.currentDay,item.reviewedDay]), [
    ['terrace','repair',8,3],['path','interpret',5,null],
  ]);
  assert.equal(next.rows[1].needsDirect, true);
  flow.doIt('interpret', verdict('terrace','unresolved'));
  assert.deepEqual(triage(flow.read()).counters, {repair:0,interpret:1,capture:3,cleared:1});
  assert.deepEqual(triage(flow.read(old.sequence)),triage(old));
});

test('成果下载保留中文、普通引号及逗号，避免把说明识别为公式', t => {
  const flow = harness(t);
  flow.doIt('visit', observed());
  flow.doIt('interpret', {...verdict(),explanation:'=比较, "人工核验"'});
  flow.doIt('issue', publicInput());
  const info = edition(flow.read(), 'A-001');
  assert.equal(info.rows[0].review.explanation, '=比较, "人工核验"');
  const content = report(info);
  assert.match(content, /"'=比较, ""人工核验"""/u);
  assert.equal(content.split('\r\n').length, 3);
  assert.equal(info.rows.length, 1);
  assert.ok(!content.includes('合成观察说明'));
});
