import {decode} from '../imagery/codec.js';

export class Failure extends Error {
  constructor(status, data) {
    super(data.message);
    this.code = data.error;
    this.status = status;
  }
}

async function json(route, config) {
  const response = await fetch(route, config);
  const data = await response.json();
  if (!response.ok) throw new Failure(response.status, data);
  return data;
}

export function fetchView(route, signal, params = {}) {
  const url = new URL(route, location.origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return json(url, {signal});
}

export function command(entry) {
  return json('/api/action/' + entry.action, {
    method: 'POST',
    headers: {'content-type': 'application/json', 'x-nonce': entry.nonce},
    body: JSON.stringify(entry.value),
  });
}

export async function loadTile(layer, period, x, y, signal) {
  const response = await fetch(`/api/raster/${layer}/${period}/${x}/${y}`, {signal});
  if (!response.ok) throw new Error('影像瓦片不可用');
  return decode(new Uint8Array(await response.arrayBuffer()));
}
