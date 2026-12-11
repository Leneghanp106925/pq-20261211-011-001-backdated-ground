import assert from 'node:assert/strict';

const button = (page, name) => page.getByRole('button', {name, exact: true});
const heading = (page, name) => page.getByRole('heading', {name, exact: true});
const field = (page, name) => page.getByLabel(name, {exact: true});

async function read(page, path) {
  const response = await page.request.get(path);
  assert.equal(response.status(), 200);
  return response.json();
}

async function pixel(page, name) {
  const surface = page.getByRole('img', {name});
  return surface.evaluate(canvas => [...canvas.getContext('2d').getImageData(3, 4, 1, 1).data]);
}

async function writeVisit(page, day, result, confidence, note, drop = false) {
  await field(page, '观测日').fill(String(day));
  await field(page, '地面信号').selectOption(result);
  await field(page, '观察方式').selectOption(confidence);
  await field(page, '记录人').fill('现场核对岗');
  await field(page, '地面说明').fill(note);
  if (drop) {
    await page.route('**/api/action/visit', async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 201);
      await route.abort('connectionreset');
    }, {times: 1});
  }
  await button(page, '保存地面观察').click();
  if (drop) {
    await page.getByRole('status').filter({hasText: '未收到操作回执'}).waitFor();
    await button(page, '重试原操作').click();
    await page.getByRole('status').filter({hasText: '找回原回执'}).waitFor();
  }
  await page.getByRole('row').filter({hasText: note}).waitFor();
}

async function review(page, result, note) {
  await field(page, '判读结果').selectOption(result);
  await field(page, '判读人').fill('比对席');
  await field(page, '判读说明').fill(note);
  await button(page, '确认判读').click();
  await page.getByText('本版判读已登记 · ' + note, {exact: true}).waitFor();
}

async function issue(page, title, id) {
  await button(page, '成果签发').click();
  await heading(page, '成果签发').waitFor();
  await page.getByRole('checkbox', {name: '梯田北缘', exact: true}).check();
  await field(page, '成果标题').fill(title);
  await field(page, '发布岗位').fill('区域审读岗');
  await button(page, '签发成果').click();
  await heading(page, id + ' · ' + title).waitFor();
}

async function download(page, id) {
  const event = page.waitForEvent('download');
  await page.getByRole('link', {name: '下载 ' + id + ' CSV', exact: true}).click();
  const file = await event;
  assert.equal(file.suggestedFilename(), id + '.csv');
  const data = await file.createReadStream();
  let text = '';
  data.setEncoding('utf8');
  for await (const piece of data) text += piece;
  return text;
}

export async function inspectWatershed(page, measure) {
  await page.goto('/', {waitUntil: 'networkidle'});
  await heading(page, '区域图斑').waitFor();
  const early = await pixel(page, '区域影像 期初');
  assert.equal(early.at(-1), 255);
  await measure('first_map');
  await field(page, '区域时期').selectOption('late');
  await page.getByRole('img', {name: '区域影像 期末'}).waitFor();
  await measure('changed_period');

  await button(page, '打开 梯田北缘').click();
  await heading(page, '梯田北缘 · 网格 2/2').waitFor();
  const first = await pixel(page, '细看影像 期初');
  const last = await pixel(page, '细看影像 期末');
  assert.ok(last[1] < first[1], '细看画布必须显示不同观测期');
  await page.getByText('查看差值图层', {exact: true}).click();
  await page.getByRole('table', {name: '细格差值分布'}).waitFor();
  await page.getByText('核对原始像素', {exact: true}).click();
  await field(page, '像素行').fill('5');
  await button(page, '查看像素行').click();
  await page.getByRole('table', {name: '第 5 行原始像素'}).waitFor();
  await measure('first_detail');
  await button(page, '填写地面记录及判读').click();
  await heading(page, '梯田北缘 · 地面核验').waitFor();
  await writeVisit(page, 3, 'loss', 'direct', '地面与两种影像一致', true);
  await review(page, 'loss', '允许确认退化信号');
  await measure('first_survey');
  await button(page, '判读待办').click();
  await heading(page, '判读待办').waitFor();
  await page.getByRole('row').filter({hasText: '梯田北缘'}).getByText('已核对', {exact: true}).waitFor();
  await measure('first_queue');

  await issue(page, '阶段成果', 'A-001');
  const old = await download(page, 'A-001');
  assert.match(old, /退化信号/u);
  await measure('first_edition');
  await button(page, '区域图斑').click();
  await button(page, '打开 梯田北缘').click();
  await button(page, '填写地面记录及判读').click();
  await writeVisit(page, 5, 'gain', 'direct', '补做现场记录');
  await page.getByText('待重判', {exact: true}).waitFor();
  await review(page, 'unresolved', '地面与区域影像不同');
  await issue(page, '补测后成果', 'A-002');
  await button(page, '返回成果列表').click();
  await button(page, '比较成果').click();
  await heading(page, 'A-001 → A-002').waitFor();
  const diff = await read(page, '/api/changes?from=A-001&to=A-002');
  assert.deepEqual(diff.updated.map(row => [row.id, row.old, row.current, row.first, row.last]),
    [['terrace', 'loss', 'unresolved', 3, 5]]);
  await button(page, '返回成果列表').click();
  await button(page, '查看 A-001').click();
  await heading(page, 'A-001 · 阶段成果').waitFor();
  assert.equal(await download(page, 'A-001'), old);
  await button(page, '查看 梯田北缘 原证据').click();
  await heading(page, 'A-001 · 梯田北缘').waitFor();
  const archive = await read(page, '/api/editions/A-001/plots/terrace');
  assert.equal(archive.row.observation.day, 3);
  assert.deepEqual(archive.observationsAfter.map(row => row.day), [5]);
  await measure('archived_edition');
  const observation = await read(page, '/api/plot/terrace');
  assert.equal(observation.visits.length, 2);
  return {first, last, diff, old, observation, archive};
}
