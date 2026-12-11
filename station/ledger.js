import {DatabaseSync} from 'node:sqlite';
import {demand, int, item, object} from '../assessment/input.js';
import {blank, interpret, visit} from '../survey/records.js';
import {issue} from '../edition/atlas.js';
import {verify} from '../edition/integrity.js';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, child]) => [key, canonical(child)]));
}

export function ledger(filename, time = () => new Date()) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS work (sequence INTEGER PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS replies (nonce TEXT PRIMARY KEY, request TEXT NOT NULL, receipt TEXT NOT NULL);
  `);
  db.prepare('INSERT OR IGNORE INTO work VALUES(0, ?)').run(JSON.stringify(blank()));
  const last = db.prepare('SELECT body FROM work ORDER BY sequence DESC LIMIT 1');
  const numbered = db.prepare('SELECT body FROM work WHERE sequence=?');
  const old = db.prepare('SELECT request,receipt FROM replies WHERE nonce=?');
  const insert = db.prepare('INSERT INTO work VALUES(?, ?)');
  const reply = db.prepare('INSERT INTO replies VALUES(?, ?, ?)');
  const actions = {visit, interpret, issue};

  function read(sequence = null) {
    const found = sequence === null ? last.get() : numbered.get(sequence);
    demand(found, 'unknown_sequence', '找不到指定工作版', 404);
    return JSON.parse(found.body);
  }

  function submit(action, nonce, value) {
    demand(typeof nonce === 'string' && /^[A-Za-z0-9_-]{8,100}$/u.test(nonce),
      'invalid_nonce', '操作编号无效', 400);
    const {sequence, ...input} = object(value);
    int(sequence, '工作版次', 0, Number.MAX_SAFE_INTEGER);
    const actionFn = item(actions, action, '操作');
    const request = JSON.stringify(canonical({action, sequence, input}));
    db.exec('BEGIN IMMEDIATE');
    try {
      const former = old.get(nonce);
      if (former) {
        demand(former.request === request, 'different_request', '原操作号已用于其他请求', 409);
        db.exec('COMMIT');
        return {...JSON.parse(former.receipt), replayed: true};
      }
      const state = read();
      demand(state.sequence === sequence, 'stale', '工作台已更新，请确认新观测资料', 409, {sequence: state.sequence});
      const at = time().toISOString();
      const result = actionFn(state, input, at);
      verify(state);
      const found = {nonce, at, sequence: ++state.sequence, ...result};
      insert.run(state.sequence, JSON.stringify(state));
      reply.run(nonce, request, JSON.stringify(found));
      db.exec('COMMIT');
      return {...found, replayed: false};
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {submit, read, close: () => db.close()};
}
