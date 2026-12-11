import assert from 'node:assert/strict';

function networkRaster(result, name) {
  return result.stages.find(stage => stage.name === name).rasters;
}

export function checkIdentity(single, split) {
  for (const name of ['first_map', 'changed_period', 'first_detail']) {
    const one = networkRaster(single, name);
    const other = networkRaster(split, name);
    const key = entry => entry.path;
    const payloads = values => values.toSorted((a, b) => key(a).localeCompare(key(b)))
      .map(item => ({path: item.path, body: item.body}));
    assert.deepEqual(payloads(one), payloads(other), '两种构建使用的影像正文不一致');
  }
  const initial = networkRaster(split, 'first_map');
  const detailed = networkRaster(split, 'first_detail');
  const rawTile = 24 * 24 + 7;
  assert.ok(initial.every(packet => packet.body < rawTile), '粗尺度瓦片应使用紧凑的有损失为零编码');
  assert.ok(detailed.some(packet => packet.body === rawTile), '细看纹理应保留原始像素');
}
