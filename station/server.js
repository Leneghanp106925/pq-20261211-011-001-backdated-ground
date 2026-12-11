import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {extname, join} from 'node:path';
import {demand, Rejection} from '../assessment/input.js';
import {archivedPlot, counts} from '../edition/provenance.js';
import {triage} from '../survey/queue.js';
import {outcomes, guidance} from '../assessment/explain.js';
import {catalog, tileWidth} from '../imagery/region.js';
import {imageTile} from '../imagery/pixels.js';
import {encode} from '../imagery/codec.js';
import {difference, edition, recently, report, selectedPlot, summary} from '../edition/atlas.js';

const media = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

function send(response, status, type, content, extra = {}) {
  response.writeHead(status, {'content-type': type, ...extra});
  response.end(content);
}

function json(response, status, value, extra) {
  send(response, status, 'application/json; charset=utf-8',
    JSON.stringify(value), {'cache-control': 'no-store', ...extra});
}

function sequence(query) {
  const value = query.get('sequence');
  if (value === null) return null;
  demand(/^\d+$/u.test(value) && Number.isSafeInteger(Number(value)),
    'bad_sequence', '工作版次无效', 400);
  return Number(value);
}

async function decodeBody(request) {
  demand(request.headers['content-type']?.split(';')[0] === 'application/json',
    'wrong_type', '操作请求须使用 JSON', 415);
  let total = 0;
  const parts = [];
  for await (const part of request) {
    total += part.length;
    if (total <= 8192) parts.push(part);
  }
  demand(total <= 8192, 'too_big', '办理请求超长', 413);
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new Rejection('invalid_json', '无法解析操作内容', 400);
  }
}

function tile(response, request, match) {
  const data = imageTile(match[1], match[2], Number(match[3]), Number(match[4]));
  demand(data, 'tile_missing', '该时期和位置没有图层', 404);
  const buffer = encode(tileWidth, tileWidth, data);
  const etag = '"' + createHash('sha256').update(buffer).digest('hex') + '"';
  const headers = {etag, 'cache-control': 'public, max-age=3600'};
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304, headers);
    response.end();
    return;
  }
  send(response, 200, 'application/octet-stream', buffer, {...headers, 'content-length': buffer.length});
}

function readService(request, response, url, store) {
  demand(request.method === 'GET', 'wrong_method', '此入口只接受查询', 405);
  const {pathname, searchParams} = url;
  const match = pathname.match(/^\/api\/raster\/([a-z]+)\/([a-z]+)\/(\d+)\/(\d+)$/u);
  if (match) return tile(response, request, match);
  const current = store.read(sequence(searchParams));
  if (pathname === '/api/board') return json(response, 200,
    {sequence: current.sequence, ...catalog(), summary: summary(current), outcomes, guidance});
  if (pathname === '/api/queue') return json(response, 200, triage(current));
  if (pathname === '/api/editions') return json(response, 200, recently(current));
  if (pathname === '/api/changes') return json(response, 200,
    difference(edition(current, searchParams.get('from')), edition(current, searchParams.get('to'))));
  const plot = pathname.match(/^\/api\/plot\/([a-z]+)$/u);
  if (plot) return json(response, 200, {sequence: current.sequence, ...selectedPlot(current, plot[1])});
  const archived = pathname.match(/^\/api\/editions\/(A-\d+)\/plots\/([a-z]+)$/u);
  if (archived) return json(response, 200, archivedPlot(current, archived[1], archived[2]));
  const publicId = pathname.match(/^\/api\/editions\/(A-\d+)(\.csv)?$/u);
  demand(publicId, 'not_found', '没有对应入口', 404);
  const found = edition(current, publicId[1]);
  if (!publicId[2]) return json(response, 200, {...found, counts: counts(found)});
  send(response, 200, 'text/csv; charset=utf-8', report(found), {
    'cache-control': 'no-store', 'content-disposition': 'attachment; filename="' + found.id + '.csv"',
  });
}

async function asset(request, response, pathname, dir) {
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  demand(request.method === 'GET' && /^(?:chunks\/)?[\w-]+\.(?:js|html|css)$/u.test(file),
    'not_found', '找不到资源', 404);
  const content = await readFile(join(dir, file)).catch(error => {
    if (error.code === 'ENOENT') throw new Rejection('not_found', '找不到资源', 404);
    throw error;
  });
  send(response, 200, media[extname(file)], content, {'content-length': content.length,
    'cache-control': file.startsWith('chunks/') ? 'public, max-age=31536000, immutable' : 'no-cache'});
}

export function server(store, directory) {
  return createServer(async (request, response) => {
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('content-security-policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    try {
      const url = new URL(request.url, 'http://localhost');
      const doMatch = url.pathname.match(/^\/api\/action\/([a-z]+)$/u);
      if (doMatch) {
        demand(request.method === 'POST', 'wrong_method', '办理须提交', 405);
        const data = await store.submit(doMatch[1], request.headers['x-nonce'], await decodeBody(request));
        return json(response, data.replayed ? 200 : 201, data);
      }
      if (url.pathname.startsWith('/api/')) return readService(request, response, url, store);
      await asset(request, response, url.pathname, directory);
    } catch (error) {
      if (error instanceof Rejection) return json(response, error.status,
        {error: error.code, message: error.message, details: error.details});
      console.error(error);
      json(response, 500, {error: 'unavailable', message: '工作台暂不能处理该操作'});
    }
  });
}
