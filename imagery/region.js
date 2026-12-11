export const across = 4;
export const tileWidth = 24;
export const periods = ['early', 'late'];
export const layers = ['overview', 'detail'];
export const periodNames = {early: '期初', late: '期末'};

const plot = (id, label, x, y, verifiedDetail) => ({id, label, x, y, verifiedDetail});
export const plots = {
  terrace: plot('terrace', '梯田北缘', 1, 1, true),
  reeds: plot('reeds', '芦苇浅滩', 2, 1, true),
  path: plot('path', '砂砾缓坡', 0, 2, false),
  brook: plot('brook', '沟谷东段', 3, 2, true),
  grove: plot('grove', '苗木带', 2, 3, true),
};

export function cell(x, y) {
  return Object.values(plots).find(plot => plot.x === x && plot.y === y);
}

export function catalog() {
  return {
    width: across, tileWidth,
    periods: periods.map(id => ({id, label: periodNames[id]})),
    plots: Object.values(plots).map(({verifiedDetail, ...plot}) => plot),
  };
}
