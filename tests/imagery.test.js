import assert from 'node:assert/strict';
import test from 'node:test';
import {available, imageTile, pairedStatistics} from '../imagery/pixels.js';
import {periods, plots, tileWidth, across} from '../imagery/region.js';
import {encode, decode} from '../imagery/codec.js';
import {contrast, magnitude} from '../imagery/change.js';
import {lineProfile} from '../browser/pixel-inspection.js';
import {positions, renderTiles} from '../browser/tile-batch.js';

test('各期区域瓦片均可逆地压缩，细看瓦片只在有重点观测的位置存在', () => {
  for (const period of periods) {
    for (let x = 0; x < across; x++) {
      for (let y = 0; y < across; y++) {
        const before = imageTile('overview', period, x, y);
        const packed = encode(tileWidth, tileWidth, before);
        assert.equal(packed[5], 1);
        assert.ok(packed.length < before.length + 7);
        assert.deepEqual(decode(packed), {pixels: before, width: tileWidth, height: tileWidth});
      }
    }
  }
  assert.equal(available('detail', 'early', 0, 0), false);
  assert.equal(imageTile('detail', 'early', 0, 0), null);
  assert.equal(available('detail', 'early', 1, 1), true);
  assert.equal(available('overview', 'future', 1, 1), false);
  assert.equal(available('overview', 'early', 4, 1), false);
  assert.equal(available('overview', 'early', 1.5, 1), false);
  const texture = imageTile('detail', 'early', 1, 1);
  const raw = encode(tileWidth, tileWidth, texture);
  assert.equal(raw[5], 0);
  assert.deepEqual(decode(raw).pixels, texture);
  assert.ok(texture.includes(255));
});

test('压缩段超过单段上限仍无损，无效或者截断包拒绝绘制', () => {
  const sample = new Uint8Array(40 * 20).fill(191);
  const bytes = encode(40, 20, sample);
  assert.deepEqual(Array.from(bytes.slice(7)), [255,191,255,191,255,191,35,191]);
  assert.deepEqual(decode(bytes).pixels, sample);
  assert.throws(() => encode(0, 1, new Uint8Array(0)), /瓦片尺寸/u);
  for (const [name, mutate, pattern] of [
    ['签名', a => { a[0] = 0; return a; }, /版式/u],
    ['模式', a => { a[5] = 2; return a; }, /头部/u],
    ['截断', a => a.subarray(0, a.length - 1), /缺字节/u],
    ['零长段', a => { a[7] = 0; return a; }, /越界/u],
    ['超长段', a => { a[a.length - 2] = 255; return a; }, /越界/u],
    ['短段', a => { a[a.length - 2] = 15; return a; }, /长度/u],
    ['按原图片解释', a => { a[5] = 0; return a; }, /正文/u],
  ]) assert.throws(() => decode(mutate(bytes.slice())), pattern, name);
});

test('双期差值从共同有效位置计算，直方图和横剖面保留缺失', () => {
  const first = {width: 4, height: 2, pixels: Uint8Array.of(1, 30, 255, 70, 75, 255, 100, 70)};
  const last = {width: 4, height: 2, pixels: Uint8Array.of(21, 20, 1, 60, 75, 20, 80, 71)};
  const delta = contrast(first, last);
  assert.equal(delta.valid, 6);
  assert.equal(delta.missing, 2);
  assert.equal(delta.minimum, -20);
  assert.equal(delta.maximum, 20);
  assert.equal(delta.mean, -3.17);
  assert.deepEqual(delta.groups.map(group => group.count), [0, 1, 2, 2, 0, 1]);
  assert.deepEqual(lineProfile(first, last, 0), [
    {x: 1, initial: 1, final: 21, delta: 20},
    {x: 2, initial: 30, final: 20, delta: -10},
    {x: 3, initial: null, final: 1, delta: null},
    {x: 4, initial: 70, final: 60, delta: -10},
  ]);
  assert.throws(() => contrast(first, {...last, height: 3}), /无法对齐/u);
  assert.throws(() => lineProfile(first, last, 2), /有效行|图像内/u);
  assert.notDeepEqual(magnitude(-20), magnitude(20));
});

test('逐格统计与颜色对照使用同一可靠覆盖，不以缺失值表示零变化', () => {
  for (const shape of Object.values(plots)) {
    const first = decode(encode(tileWidth, tileWidth, imageTile('detail', 'early', shape.x, shape.y)));
    const last = decode(encode(tileWidth, tileWidth, imageTile('detail', 'late', shape.x, shape.y)));
    const detail = contrast(first, last);
    const paired = pairedStatistics('detail', shape);
    assert.equal(detail.valid, paired.valid);
    assert.equal(detail.mean, paired.change);
    assert.equal(detail.missing, paired.total - paired.valid);
    assert.ok(detail.missing > 0);
  }
  assert.equal(pairedStatistics('detail', plots.path).valid < 24 * 24 * .75, true);
  const none = contrast({width: 1, height: 1, pixels: Uint8Array.of(255)},
    {width: 1, height: 1, pixels: Uint8Array.of(2)});
  assert.equal(none.mean, null);
  assert.equal(none.missing, 1);
});

test('区域取瓦片优先中央，已切走的请求不会把任何旧瓦片画回来', async () => {
  assert.deepEqual(positions(4).slice(0, 4).map(({x,y}) => [x,y]), [[1,1],[2,1],[1,2],[2,2]]);
  const drawn = [];
  const gate = new AbortController();
  const entries = [];
  const started = renderTiles('early', 4, gate.signal, (...args) => drawn.push(args),
    (...args) => new Promise(resolve => entries.push({args, resolve})));
  assert.equal(entries.length, 6);
  assert.deepEqual(entries[0].args.slice(0, 4), ['overview', 'early', 1, 1]);
  gate.abort();
  for (const item of entries) item.resolve({pixels: new Uint8Array(0)});
  await assert.rejects(started, {name: 'AbortError'});
  assert.deepEqual(drawn, []);
});
