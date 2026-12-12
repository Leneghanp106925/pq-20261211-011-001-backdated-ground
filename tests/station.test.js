import assert from 'node:assert/strict';
import test from 'node:test';
import {join} from 'node:path';
import {ledger} from '../station/ledger.js';
import {harness, observed, late, verdict, publicInput, temporary, http} from './helpers.js';
import {decode} from '../imagery/codec.js';

test('重启后旧写入号返回第一次结果并保留独立工作版', async t => {
  const file = join(await temporary(t), 'history.sqlite');
  const first = ledger(file, () => new Date('2026-12-11T08:00:00Z'));
  const body = {sequence: 0, ...observed()};
  const receipt = first.submit('visit', 'same_request_id', body);
  assert.equal(receipt.sequence, 1);
  assert.equal(receipt.at, '2026-12-11T08:00:00.000Z');
  first.close();
  const second = ledger(file);
  t.after(() => second.close());
  const reassembled = {plot: body.plot, note: body.note, result: body.result, day: body.day,
    confidence: body.confidence, staff: body.staff, sequence: body.sequence};
  assert.deepEqual(second.submit('visit', 'same_request_id', reassembled), {...receipt, replayed: true});
  assert.equal(second.read().sequence, 1);
  assert.equal(second.read().plots.terrace.visits.length, 1);
  assert.equal(second.read(0).plots.terrace.visits.length, 0);
});

test('两个写入方基于同一工作版修改，一方须重新阅读才能办，而且幂等早于旧版冲突', async t => {
  const file = join(await temporary(t), 'two.sqlite');
  const left = harness(t, file);
  const right = harness(t, file);
  const first = {sequence: 0, ...observed('terrace')};
  const other = {sequence: 0, ...observed('reeds', 3, 'gain')};
  const result = left.submit('visit', 'left_desk_031', first);
  assert.throws(() => right.submit('visit', 'old_nonce_018', other), {code: 'stale', details: {sequence: 1}});
  assert.throws(() => right.submit('visit', 'left_desk_031', other), {code: 'different_request'});
  assert.deepEqual(right.submit('visit', 'left_desk_031', first), {...result, replayed: true});
  right.submit('visit', 'old_nonce_018', {...other, sequence: 1});
  assert.equal(left.read().sequence, 2);
  assert.deepEqual(left.read().plots.reeds.visits.map(item => item.result), ['gain']);
  assert.deepEqual(left.read(1).plots.reeds.visits, []);
  assert.deepEqual(right.read(0).plots.terrace.visits, []);
});

test('坏请求回滚而不影响版次，后续合法值可按原编号首次写入', t => {
  const app = harness(t);
  const request = {sequence: 0, ...observed()};
  assert.throws(() => app.submit('visit', 'bad', request), {code: 'invalid_nonce'});
  assert.throws(() => app.submit('visit', 'invalid_781', []), {code: 'invalid_object'});
  assert.throws(() => app.submit('visit', 'invalid_781', {...request, sequence: -1}), {code: 'invalid_number'});
  assert.throws(() => app.submit('visit', 'invalid_781', {...request, day: 0}), {code: 'invalid_number'});
  assert.throws(() => app.submit('unknown', 'invalid_781', request), {code: 'not_found'});
  assert.throws(() => app.read(1), {code: 'unknown_sequence'});
  assert.equal(app.read().sequence, 0);
  assert.equal(app.submit('visit', 'invalid_781', request).replayed, false);
  assert.equal(app.read().sequence, 1);
});

test('真实 HTTP 二进制及缓存不跨时期，重点位置之外没有细看瓦片', async t => {
  const app = await http(t);
  const first = await app.get('/api/raster/overview/early/1/1');
  const later = await app.get('/api/raster/overview/late/1/1');
  assert.equal(first.status, 200);
  assert.match(first.headers.get('content-type'), /octet-stream/u);
  assert.equal(first.headers.get('cache-control'), 'public, max-age=3600');
  const raw = new Uint8Array(await first.arrayBuffer());
  assert.equal(raw.length, Number(first.headers.get('content-length')));
  assert.notEqual(first.headers.get('etag'), later.headers.get('etag'));
  assert.notDeepEqual(decode(raw).pixels, decode(new Uint8Array(await later.arrayBuffer())).pixels);
  const tag = first.headers.get('etag');
  assert.equal((await app.get('/api/raster/overview/early/1/1', {headers: {'if-none-match': tag}})).status, 304);
  assert.equal((await app.get('/api/raster/detail/early/0/0')).status, 404);
  assert.equal((await app.get('/api/raster/detail/late/1/1', {headers: {'if-none-match': tag}})).status, 200);
});

test('通过公开路由完成登记与签发，再读旧原据和新待办', async t => {
  const app = await http(t);
  const old = await (await app.get('/api/board?sequence=0')).json();
  assert.equal(old.width, 4);
  assert.equal(old.tileWidth, 24);
  assert.equal(old.summary.length, 5);
  const values = observed();
  const visit = await app.post('visit', 'visit_n_997', values, 0);
  assert.equal(visit.status, 201);
  const replay = await app.post('visit', 'visit_n_997', values, 0);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).replayed, true);
  assert.equal((await app.post('interpret', 'review_n_79', verdict())).status, 201);
  assert.equal((await app.post('issue', 'report_n_70', publicInput())).status, 201);
  const page = await (await app.get('/api/editions/A-001')).json();
  assert.equal(page.counts.plots, 1);
  assert.equal(page.counts.loss, 1);
  const csv = await app.get('/api/editions/A-001.csv');
  assert.equal(csv.headers.get('content-disposition'), 'attachment; filename="A-001.csv"');
  const first = await csv.text();
  assert.match(first, /"退化信号","3"/u);
  await app.post('visit', 'visit_n_999', observed('terrace', 6, 'gain'));
  const queue = await (await app.get('/api/queue')).json();
  assert.equal(queue.rows[0].status, '有新记录待重判');
  assert.equal(queue.rows[0].reviewedDay, 3);
  const archived = await (await app.get('/api/editions/A-001/plots/terrace')).json();
  assert.equal(archived.row.observation.day, 3);
  assert.deepEqual(archived.observationsAfter.map(item => item.day), [6]);
  assert.equal(await (await app.get('/api/editions/A-001.csv')).text(), first);
  assert.equal((await app.get('/api/editions/A-001?sequence=1')).status, 404);
});

test('迟到补记经公开路由受理，原成果证据与 CSV 保持签发时内容', async t => {
  const app = await http(t);
  assert.equal((await app.post('visit', 'seed_v_701', observed('terrace', 7))).status, 201);
  assert.equal((await app.post('interpret', 'seed_r_701', verdict('terrace', 'loss'))).status, 201);
  assert.equal((await app.post('issue', 'seed_i_701', publicInput(['terrace'], '阶段成果'))).status, 201);
  const csv = await app.get('/api/editions/A-001.csv');
  const original = await csv.text();
  assert.match(original, /"退化信号","7"/u);

  const sequence = app.read().sequence;
  const supplement = await app.post('visit', 'late_v_301', late('terrace', 3, 9), sequence);
  assert.equal(supplement.status, 201);
  const replay = await app.post('visit', 'late_v_301', late('terrace', 3, 9), sequence);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).replayed, true);
  const conflict = await app.post('visit', 'late_v_301', late('terrace', 4, 9), sequence);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error, 'different_request');

  const plot = await (await app.get('/api/plot/terrace')).json();
  assert.equal(plot.status, '待重判');
  assert.deepEqual(plot.visits.map(item => [item.day, item.received]), [[7, 7], [3, 9]]);
  assert.deepEqual(plot.editions.map(item => item.id), ['A-001']);
  const blocked = await app.post('issue', 'rush_i_901', publicInput(['terrace'], '抢发成果'));
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error, 'missing_review');

  const archived = await (await app.get('/api/editions/A-001/plots/terrace')).json();
  assert.equal(archived.row.observation.day, 7);
  assert.deepEqual(archived.observationsAfter, [{day: 3, received: 9, result: 'loss', confidence: 'direct'}]);
  assert.equal(await (await app.get('/api/editions/A-001.csv')).text(), original);
  assert.equal(app.read().plots.terrace.visits.length, 2);
});

test('不合法 API、工作版和请求正文有一致的状态响应', async t => {
  const app = await http(t);
  const home = await app.get('/');
  assert.match(await home.text(), /流域工作台/u);
  assert.match(home.headers.get('content-security-policy'), /default-src 'self'/u);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  for (const [path, status, code] of [
    ['/api/board?sequence=1',404,'unknown_sequence'],
    ['/api/board?sequence=2.5',400,'bad_sequence'],
    ['/api/board?sequence=9007199254740999',400,'bad_sequence'],
    ['/api/plot/none',404,'not_found'],
    ['/api/raster/overview/early/4/0',404,'tile_missing'],
    ['/api/action/visit',405,'wrong_method'],
    ['/watershed.sqlite',404,'not_found'],
  ]) {
    const response = await app.get(path);
    assert.equal(response.status, status);
    assert.equal((await response.json()).error, code);
  }
  const failure = await app.get('/api/action/visit', {method: 'POST', body: '1'});
  assert.equal(failure.status, 415);
  const headers = {'content-type': 'application/json', 'x-nonce': 'size_check001'};
  const junk = await app.get('/api/action/visit', {method: 'POST', headers, body: '{'});
  assert.equal(junk.status, 400);
  const oversize = await app.get('/api/action/visit', {method: 'POST', headers, body: ' '.repeat(9000)});
  assert.equal(oversize.status, 413);
  assert.equal(app.read().sequence, 0);
});
