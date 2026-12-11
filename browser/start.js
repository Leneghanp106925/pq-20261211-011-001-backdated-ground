import {action, e} from './dom.js';
import {Failure, command, fetchView} from './read.js';
import {scene} from './overview.js';

const modules = {
  detail: () => import('./detail.js'),
  survey: () => import('./survey.js'),
  queue: () => import('./queue.js'),
  atlas: () => import('./atlas.js'),
};

const root = document.getElementById('app');
const main = e('main', {'aria-label': '流域判读工作区'});
const status = e('p', {role: 'status', 'aria-live': 'polite'});
const current = e('p', {class: 'secondary'});
const retry = action('重试原操作', () => apply(pending), {hidden: true});
const refresh = action('刷新工作版', () => initialize());
root.append(e('header', {}, e('div', {}, e('h1', {}, '流域观测判读台'), current),
  e('nav', {'aria-label': '工作区域'}, action('区域图斑', () => go({view: 'map'})),
    action('判读待办', () => go({view: 'queue'})), action('成果签发', () => go({view: 'atlas'})), refresh)),
  e('div', {class: 'status'}, status, retry), main);

let board;
let selected = {view: 'map', period: 'early'};
let request;
let boot;
let pending;
let sending = false;

function say(text, bad = false) {
  status.textContent = text;
  status.classList.toggle('error', bad);
}

function submit(action, values) {
  if (sending) return;
  if (pending) return say('请先重试上一笔未确认的操作', true);
  pending = {action, nonce: crypto.randomUUID(), value: {...values, sequence: board.sequence}};
  void apply(pending);
}

async function apply(entry) {
  if (sending || !entry) return;
  sending = true;
  retry.disabled = true;
  main.setAttribute('inert', '');
  try {
    const reply = await command(entry);
    pending = null;
    say(reply.replayed ? '找回原回执' : '已保存工作版 ' + reply.sequence);
    if (reply.edition) selected = {view: 'atlas', edition: reply.edition};
    await initialize();
  } catch (error) {
    if (error instanceof Failure && error.status < 500) {
      pending = null;
      say(error.message, true);
      if (error.code === 'stale') await initialize();
    } else {
      say('未收到操作回执，可重试原操作', true);
    }
  } finally {
    main.removeAttribute('inert');
    retry.hidden = !pending;
    retry.disabled = false;
    sending = false;
  }
}

async function initialize() {
  boot?.abort();
  const token = new AbortController();
  boot = token;
  refresh.disabled = true;
  try {
    const data = await fetchView('/api/board', token.signal);
    if (token.signal.aborted) return;
    board = data;
    current.textContent = '工作版 ' + board.sequence;
    await go(selected);
  } catch (error) {
    if (!token.signal.aborted) say(error.message, true);
  } finally {
    if (boot === token) refresh.disabled = false;
  }
}

async function go(target) {
  if (!board) return;
  selected = target.view === 'map' ? {period: 'early', ...target} : target;
  request?.abort();
  const context = new AbortController();
  request = context;
  const signal = context.signal;
  main.setAttribute('aria-busy', 'true');
  main.replaceChildren(e('p', {class: 'secondary'}, '正在读取观测资料…'));
  try {
    let output;
    if (target.view === 'map') output = await scene({board, period: selected.period, signal, go});
    else {
      const module = await modules[target.view]();
      if (signal.aborted) return;
      output = await module.render({board, selected, signal, go, send: submit});
    }
    if (!signal.aborted) main.replaceChildren(output);
  } catch (error) {
    if (!signal.aborted) main.replaceChildren(e('p', {role: 'alert', class: 'error'}, error.message),
      action('重试视图', () => go(target)));
  } finally {
    if (request === context) main.removeAttribute('aria-busy');
  }
}

void initialize();
