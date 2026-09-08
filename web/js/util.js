// DOM 生成と表示整形の小道具。

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value === null || value === undefined || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') {
      Object.entries(value).forEach(([k, v]) => { node.dataset[k] = v; });
    } else node.setAttribute(key, value);
  });
  (Array.isArray(children) ? children : [children]).forEach((child) => {
    if (child === null || child === undefined || child === false) return;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  });
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function num(value, digits = 1) {
  if (value === null || value === undefined) return '—';
  const rounded = Number(value);
  if (Number.isNaN(rounded)) return '—';
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(digits).replace(/\.0$/, '');
}

export function signed(value) {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  if (n === 0) return '±0';
  return `${n > 0 ? '+' : ''}${num(n)}`;
}

export function statusPillClass(level) {
  return { under: 'pill--warn', in_range: 'pill--ok', over: 'pill--over' }[level] || 'pill--muted';
}

export function trendMark(direction) {
  return { up: '↑', down: '↓', flat: '→', unknown: '·' }[direction] || '·';
}

let toastTimer = null;
export function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 2200);
}

export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${Number(m)}/${Number(d)}`;
}

export function daysAgoLabel(days) {
  if (days === null || days === undefined) return '記録なし';
  if (days === 0) return '今日';
  if (days === 1) return '昨日';
  return `${days}日前`;
}
