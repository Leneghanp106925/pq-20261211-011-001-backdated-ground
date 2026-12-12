import {once} from 'node:events';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ledger} from '../station/ledger.js';
import {server} from '../station/server.js';

export function observed(plot = 'terrace', day = 3, result = 'loss', confidence = 'direct') {
  return {plot, day, result, confidence, staff: '现场岗位', note: '合成观察说明'};
}
export function late(plot = 'terrace', day = 3, received = 9, result = 'loss', confidence = 'direct') {
  return {...observed(plot, day, result, confidence), received, note: '迟到补记说明'};
}
export function verdict(plot = 'terrace', result = 'loss') {
  return {plot, result, author: '判读岗位', explanation: '地面资料与影像对照'};
}
export function publicInput(plots = ['terrace'], heading = '阶段核验') {
  return {plots, heading, author: '签发席'};
}

export function harness(t, filename = ':memory:') {
  let op = 0;
  let ticks = 0;
  const store = ledger(filename, () => new Date(Date.UTC(2026, 11, 11, 8, 0, ticks++)));
  t.after(() => store.close());
  const doIt = (key, values) => store.submit(key, 'op_request_' + ++op, {sequence: store.read().sequence, ...values});
  function pass() {
    doIt('visit', observed());
    doIt('interpret', verdict());
  }
  return {...store, doIt, pass};
}

export async function temporary(t) {
  const home = await mkdtemp(join(tmpdir(), 'waterdesk-test-'));
  t.after(() => rm(home, {recursive: true, force: true}));
  return home;
}

export async function http(t) {
  const folder = await temporary(t);
  const app = harness(t);
  await writeFile(join(folder, 'index.html'), '<title>流域工作台</title>');
  const service = server(app, folder);
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');
  t.after(async () => {
    const stopped = once(service, 'close');
    service.close();
    service.closeAllConnections();
    await stopped;
  });
  const base = 'http://127.0.0.1:' + service.address().port;
  const get = (route, spec) => fetch(base + route, spec);
  return {
    ...app, get,
    post(action, nonce, body, sequence = app.read().sequence) {
      return get('/api/action/' + action, {method: 'POST',
        headers: {'content-type': 'application/json', 'x-nonce': nonce}, body: JSON.stringify({sequence, ...body})});
    },
  };
}
