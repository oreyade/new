// 依存ライブラリなしの最小SVGグラフ。
// 「筋肥大そのもの」ではなく、それを支持するトレーニング指標の推移を描く。

const NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
}

function frame(width, height) {
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    class: 'chart',
    role: 'img',
    preserveAspectRatio: 'xMidYMid meet',
  });
  return svg;
}

export function barChart(values, labels, options = {}) {
  const width = 320;
  const height = options.height || 120;
  const padX = 6;
  const padTop = 10;
  const padBottom = 18;
  const svg = frame(width, height);
  const max = Math.max(options.max || 0, ...values, options.band ? options.band[1] : 0, 1) * 1.15;
  const plotH = height - padTop - padBottom;
  const slot = (width - padX * 2) / Math.max(values.length, 1);
  const barW = Math.min(slot * 0.62, 26);

  if (options.band) {
    const [lo, hi] = options.band;
    const yHi = padTop + plotH - (hi / max) * plotH;
    const yLo = padTop + plotH - (lo / max) * plotH;
    svg.appendChild(svgEl('rect', {
      x: padX, y: yHi, width: width - padX * 2, height: Math.max(yLo - yHi, 1),
      fill: '#24384a', opacity: '0.55', rx: 2,
    }));
  }

  values.forEach((value, index) => {
    const h = Math.max((value / max) * plotH, value > 0 ? 2 : 0);
    const x = padX + slot * index + (slot - barW) / 2;
    const y = padTop + plotH - h;
    let fill = options.color || '#4ade80';
    if (options.band) {
      const [lo, hi] = options.band;
      if (value < lo) fill = '#fbbf24';
      else if (value > hi) fill = '#f87171';
    }
    svg.appendChild(svgEl('rect', { x, y, width: barW, height: h, rx: 3, fill }));
    if (labels[index]) {
      const label = svgEl('text', {
        x: x + barW / 2, y: height - 6, 'text-anchor': 'middle',
        'font-size': '8', fill: '#93a1b5',
      });
      label.textContent = labels[index];
      svg.appendChild(label);
    }
    if (value > 0 && options.showValues !== false) {
      const text = svgEl('text', {
        x: x + barW / 2, y: y - 2.5, 'text-anchor': 'middle', 'font-size': '8', fill: '#e9eef5',
      });
      text.textContent = Number.isInteger(value) ? value : value.toFixed(1);
      svg.appendChild(text);
    }
  });

  svg.appendChild(svgEl('line', {
    x1: padX, y1: padTop + plotH, x2: width - padX, y2: padTop + plotH,
    stroke: '#2b3441', 'stroke-width': '1',
  }));
  return svg;
}

export function lineChart(values, labels, options = {}) {
  const width = 320;
  const height = options.height || 120;
  const padX = 10;
  const padTop = 12;
  const padBottom = 18;
  const svg = frame(width, height);

  if (values.length === 0) {
    const text = svgEl('text', { x: width / 2, y: height / 2, 'text-anchor': 'middle', 'font-size': '10', fill: '#93a1b5' });
    text.textContent = 'データがありません';
    svg.appendChild(text);
    return svg;
  }

  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || Math.max(max * 0.1, 1);
  const lo = min - span * 0.15;
  const hi = max + span * 0.15;
  const plotH = height - padTop - padBottom;
  const step = values.length > 1 ? (width - padX * 2) / (values.length - 1) : 0;
  const x = (i) => padX + step * i;
  const y = (v) => padTop + plotH - ((v - lo) / (hi - lo)) * plotH;

  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  svg.appendChild(svgEl('polyline', {
    points, fill: 'none', stroke: options.color || '#60a5fa', 'stroke-width': '2',
    'stroke-linejoin': 'round', 'stroke-linecap': 'round',
  }));

  values.forEach((v, i) => {
    svg.appendChild(svgEl('circle', { cx: x(i), cy: y(v), r: '2.6', fill: options.color || '#60a5fa' }));
  });

  [max, min].forEach((v, idx) => {
    const text = svgEl('text', {
      x: width - padX, y: idx === 0 ? padTop : padTop + plotH,
      'text-anchor': 'end', 'font-size': '8', fill: '#93a1b5',
    });
    text.textContent = Number.isInteger(v) ? v : v.toFixed(1);
    svg.appendChild(text);
  });

  const showEvery = Math.ceil(labels.length / 6);
  labels.forEach((label, i) => {
    if (i % showEvery !== 0 && i !== labels.length - 1) return;
    const text = svgEl('text', { x: x(i), y: height - 5, 'text-anchor': 'middle', 'font-size': '8', fill: '#93a1b5' });
    text.textContent = label;
    svg.appendChild(text);
  });

  return svg;
}
