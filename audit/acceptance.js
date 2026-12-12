import assert from 'node:assert/strict';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {ledger} from '../station/ledger.js';
import {server} from '../station/server.js';
import {readProfile, destination} from './compile.js';
import {inspectWatershed} from './path.js';
import {checkIdentity} from "./packet-audit.js";

import {compareBuilds, startMeasure, device, network, rate} from './observe.js';

function seedPhase(store) {
  const submit = (action, nonce, input) =>
    store.submit(action, nonce, {sequence: store.read().sequence, ...input});
  submit('visit', 'seed_visit_d7', {plot: 'terrace', day: 7, result: 'loss', confidence: 'direct',
    staff: '现场岗位', note: '第七天阶段观测'});
  submit('interpret', 'seed_review_d7', {plot: 'terrace', result: 'loss', author: '判读岗位',
    explanation: '第七天观察与影像一致'});
  submit('issue', 'seed_issue_a1', {plots: ['terrace'], heading: '阶段成果', author: '区域审读岗'});
}

export async function evaluate(browser, mode, files) {
  let tick = 0;
  const store = ledger(':memory:', () => new Date(Date.UTC(2026, 11, 11, 8, 0, tick++)));
  seedPhase(store);
  const http = server(store, join(destination, mode));
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  let context;
  try {
    context = await browser.newContext({...device, baseURL: 'http://127.0.0.1:' + http.address().port});
    const page = await context.newPage();
    page.setDefaultTimeout(7500);
    const probe = await startMeasure(context, page, files);
    const business = await inspectWatershed(page, probe.measure);
    return {mode, business, ...await probe.done()};
  } finally {
    await context?.close();
    const closed = once(http, 'close');
    http.close();
    http.closeAllConnections();
    await closed;
    store.close();
  }
}

const files = await readProfile();
const executablePath = process.env.WATERSHED_CHROMIUM ?? chromium.executablePath();
assert.ok(existsSync(executablePath), '未发现预装 Chromium');
const browser = await chromium.launch({executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage']});
try {
  const single = await evaluate(browser, 'single', files.single);
  const split = await evaluate(browser, 'split', files.split);
  compareBuilds(single, split);
  checkIdentity(single, split);

  console.log(JSON.stringify({
    browser: browser.version(), viewport: device.viewport, network, rate,
    modes: [single, split].map(({mode, stages, coverage}) => ({mode, stages, coverage})),
    business: {diff: split.business.diff, first: split.business.first, last: split.business.last,
      visits: split.business.observation.visits.map(item => ({day: item.day, received: item.received})),
      supplement: split.business.archive.observationsAfter,
      originalCsvBytes: split.business.old.length},
  }, null, 2));
} finally {
  await browser.close();
}
