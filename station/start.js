import {resolve} from 'node:path';
import {ledger} from './ledger.js';
import {server} from './server.js';

const build = process.env.WATERSHED_BUILD ?? 'split';
if (!['split', 'single'].includes(build)) throw new Error('构建名称不支持');
const store = ledger(process.env.WATERSHED_DB ?? 'watershed.sqlite');
const running = server(store, resolve('dist', build));
running.listen(Number(process.env.PORT ?? 8080), '127.0.0.1', () =>
  console.log('流域观测判读台 http://127.0.0.1:' + running.address().port));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => running.close(() => store.close()));
}
