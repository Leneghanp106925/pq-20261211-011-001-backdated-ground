let counter = 0;
export function e(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith('on')) element.addEventListener(key.substring(2).toLowerCase(), value);
    else element.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child !== undefined && child !== null && child !== false) element.append(child);
  }
  return element;
}

export function action(title, invoke, attrs) {
  return e('button', {type: 'button', onClick: invoke, ...attrs}, title);
}

export function field(title, input) {
  const id = 'label-' + ++counter;
  input.setAttribute('aria-labelledby', id);
  return e('label', {}, e('span', {id}, title), input);
}

export function text(label, name, attrs) {
  return field(label, e('input', {name, required: true, ...attrs}));
}

export function select(label, name, values, selected = '') {
  const control = e('select', {name, required: true},
    e('option', {value: '', disabled: true}, '请选择'),
    values.map(({id, label}) => e('option', {value: id}, label)));
  control.value = selected;
  return field(label, control);
}

export function form(title, fn, fields) {
  const result = e('form', {onSubmit: event => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(result));
    fn(input, result);
  }}, fields, e('button', {type: 'submit', class: 'primary'}, title));
  return result;
}

export function section(title, ...children) {
  return e('section', {class: 'panel'}, e('h2', {}, title), children);
}

export function table(title, labels, rows) {
  return e('div', {class: 'scroll', role: 'region', 'aria-label': title, tabindex: 0},
    e('table', {},
      e('caption', {}, title),
      e('thead', {}, e('tr', {}, labels.map(label => e('th', {scope: 'col'}, label)))),
      e('tbody', {}, rows.map(row => e('tr', {}, row.map(value => e('td', {}, value)))))));
}
