import assert from 'node:assert/strict';
import test from 'node:test';
import {join} from 'node:path';
import {readFile, writeFile} from 'node:fs/promises';
import {compile, readProfile} from '../audit/compile.js';
import {checkIdentity} from '../audit/packet-audit.js';
import {temporary} from './helpers.js';

test('双构建使用同一入口以及四个真正按访问加载的面板', async t => {
  const target = await temporary(t);
  const builds = await compile(target);
  assert.deepEqual(await readProfile(target), builds);
  assert.equal(builds.single.length, 1);
  assert.equal(builds.split.length, 5);
  const base = builds.split.find(row => row.entry);
  assert.equal(base.file, 'start.js');
  assert.equal(base.dependencies.length, 0);
  assert.equal(base.deferred.length, 4);
  assert.ok(base.size < builds.single[0].size * .8);
  const features = builds.split.filter(row => row.lazy);
  assert.deepEqual(features.map(item => item.source).sort(), ['atlas.js', 'detail.js', 'queue.js', 'survey.js']);
  assert.deepEqual(features.map(item => item.file).sort(), [...base.deferred].sort());
  assert.ok(features.every(row => row.file.startsWith('chunks/')));
  const index = await readFile(join(target, 'split', 'index.html'), 'utf8');
  assert.equal(index, await readFile(join(target, 'single', 'index.html'), 'utf8'));
  assert.match(index, /src="\/start.js"/u);
  assert.doesNotMatch(index, /modulepreload/u);
});

test('大小相同的构建改动也会被清单核验拒绝', async t => {
  const dir = await temporary(t);
  const files = await compile(dir);
  const packageFile = files.split.find(item => item.lazy);
  const path = join(dir, 'split', packageFile.file);
  const bytes = await readFile(path);
  bytes[4] ^= 1;
  await writeFile(path, bytes);
  await assert.rejects(readProfile(dir), /构建校验失败/u);
});

test('验收报告对照不同构建资源身份，次序不同但正文口径须不变', () => {
  const data = {stages: [
    {name: 'first_map', rasters: [{path: '/t/0', body: 280}, {path: '/t/1', body: 230}]},
    {name: 'changed_period', rasters: [{path: '/t/2', body: 240}]},
    {name: 'first_detail', rasters: [{path: '/t/3', body: 583}]},
  ]};
  const other = structuredClone(data);
  other.stages[0].rasters.reverse();
  assert.doesNotThrow(() => checkIdentity(data, other));
  other.stages[0].rasters[1].body++;
  assert.throws(() => checkIdentity(data, other), /正文不一致/u);
  data.stages[0].rasters[1].body = 583;
  assert.throws(() => checkIdentity(data, data), /粗尺度/u);
});
