export class Rejection extends Error {
  constructor(code, message, status = 422, details = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function demand(condition, code, message, status, details) {
  if (!condition) throw new Rejection(code, message, status, details);
}

export function word(input, field, max) {
  demand(typeof input === 'string', 'invalid_text', '请填写' + field);
  const value = input.trim();
  demand(value.length && value.length <= max && !/[\u0000-\u001f]/u.test(value),
    'invalid_text', field + '内容或长度无效');
  return value;
}

export function int(value, name, min, max) {
  demand(Number.isSafeInteger(value) && value >= min && value <= max,
    'invalid_number', name + '不在允许区间');
  return value;
}

export function item(record, key, name) {
  demand(typeof key === 'string' && Object.hasOwn(record, key), 'not_found', '没有该' + name, 404);
  return record[key];
}

export function object(value) {
  demand(value && typeof value === 'object' && !Array.isArray(value), 'invalid_object', '操作请求须是对象', 400);
  return value;
}
