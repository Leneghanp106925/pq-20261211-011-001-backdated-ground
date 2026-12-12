import assert from 'node:assert/strict';

export const device = {viewport: {width: 392, height: 850}, hasTouch: true, isMobile: true, deviceScaleFactor: 2};
export const network = {
  offline: false, latency: 65, downloadThroughput: 150 * 1024, uploadThroughput: 80 * 1024,
};
export const rate = 3;

export async function startMeasure(context, page, files) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', {cacheDisabled: true});
  await cdp.send('Network.emulateNetworkConditions', network);
  await cdp.send('Emulation.setCPUThrottlingRate', {rate});
  await page.addInitScript(() => {
    window.shifts = 0;
    performance.setResourceTimingBufferSize(500);
    new PerformanceObserver(entries => {
      for (const item of entries.getEntries()) {
        if (!item.hadRecentInput) window.shifts += item.value;
      }
    }).observe({type: 'layout-shift', buffered: true});
  });
  await page.coverage.startJSCoverage({resetOnNavigation: false});
  const stages = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const map = new Map(files.map(item => ['/' + item.file, item]));
  let previous = 0;

  async function measure(name) {
    const snapshot = await page.evaluate(() => ({
      title: document.querySelector('main h2')?.textContent,
      width: document.documentElement.clientWidth,
      total: document.documentElement.scrollWidth,
      fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0),
      millis: Math.round(performance.now()),
      shift: Number(window.shifts.toFixed(5)),
      resources: performance.getEntriesByType('resource').map(item => ({
        path: new URL(item.name).pathname, body: item.decodedBodySize, wire: item.transferSize,
      })),
    }));
    assert.equal(snapshot.width, snapshot.total, name + ' 横向溢出');
    assert.ok(snapshot.shift <= 0.08, name + ' 意外布局偏移');
    const newResources = snapshot.resources.slice(previous);
    previous = snapshot.resources.length;
    const js = [];
    const rasters = [];
    const api = [];
    for (const item of newResources) {
      const script = map.get(item.path);
      if (script) {
        assert.equal(item.body, script.size);
        assert.ok(item.wire >= item.body);
        js.push({...item, source: script.source});
      } else if (item.path.startsWith('/api/raster/')) {
        assert.ok(item.body > 0 && item.wire >= item.body);
        rasters.push(item);
      } else if (item.path.startsWith('/api/')) {
        api.push(item);
      }
    }
    stages.push({
      name, title: snapshot.title, js, rasters, api,
      jsBytes: js.reduce((sum, script) => sum + script.body, 0),
      jsTransfer: js.reduce((sum, script) => sum + script.wire, 0),
      rasterTransfer: rasters.reduce((sum, item) => sum + item.wire, 0),
      millis: snapshot.millis, fcp: snapshot.fcp, shift: snapshot.shift,
    });
  }

  async function done() {
    const data = await page.coverage.stopJSCoverage();
    const coverage = data.flatMap(item => {
      if (!item.url.startsWith('http')) return [];
      const path = new URL(item.url).pathname;
      if (!map.has(path)) return [];
      const usedFunctions = item.functions.filter(fn => fn.ranges[0]?.count > 0).length;
      return [{path, usedFunctions, functions: item.functions.length}];
    });
    assert.deepEqual(errors, []);
    assert.ok(coverage.some(item => item.usedFunctions));
    return {stages, coverage};
  }
  return {measure, done};
}

export const supplementJsBudget = 11500;

export function compareBuilds(single, split) {
  assert.deepEqual(single.business, split.business);
  const [cold, change, supplement, saved, detail, queue, blocked, edition, listed, archived, last] =
    split.stages;
  const names = stage => stage.js.map(item => item.source);
  assert.deepEqual(names(cold), ['start.js']);
  assert.deepEqual(cold.api.map(item => item.path), ['/api/board']);
  assert.ok(cold.fcp > 0);
  assert.equal(change.api.length, 0);
  const plots = detail.api.filter(item => item.path.startsWith('/api/plot/'));
  assert.deepEqual(plots.map(item => item.path), ['/api/plot/terrace']);
  assert.equal(queue.rasters.length, 0);
  assert.ok(queue.api.some(item => item.path === '/api/queue'));
  assert.deepEqual(names(change), []);
  assert.equal(cold.rasters.length, 16);
  assert.ok(cold.rasters.every(item => item.path.startsWith('/api/raster/overview/early/')));
  assert.equal(change.rasters.length, 16);
  assert.ok(change.rasters.every(item => item.path.startsWith('/api/raster/overview/late/')));
  assert.ok(cold.jsBytes <= single.stages[0].jsBytes * 0.8);
  assert.ok(cold.jsTransfer < single.stages[0].jsTransfer);
  assert.deepEqual(names(supplement), ['survey.js']);
  assert.equal(supplement.rasters.length, 0);
  assert.deepEqual(supplement.api.map(item => item.path), ['/api/plot/terrace']);
  assert.deepEqual(names(saved), []);
  assert.deepEqual(names(detail), ['detail.js']);
  assert.deepEqual(detail.rasters.map(item => item.path).sort(),
    ['/api/raster/detail/early/1/1', '/api/raster/detail/late/1/1']);
  assert.deepEqual(names(queue), ['queue.js']);
  assert.deepEqual(names(blocked), ['atlas.js']);
  assert.deepEqual(names(edition), []);
  assert.deepEqual(names(listed), []);
  assert.deepEqual(names(archived), []);
  assert.deepEqual(archived.api.map(item => item.path), ['/api/editions/A-001/plots/terrace']);
  assert.equal(last.js.length, 0);
  assert.ok(single.stages.slice(1).every(item => item.js.length === 0));
  const spent = split.stages.slice(0, split.stages.indexOf(supplement) + 1)
    .reduce((sum, stage) => sum + stage.jsTransfer, 0);
  assert.ok(spent <= supplementJsBudget,
    '补证旅程新增 JavaScript 实际传输 ' + spent + ' 字节，超过 ' + supplementJsBudget);
}
