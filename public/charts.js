// Gráficos e tabelas do quadro. O item guarda os números; aqui eles viram desenho.
import { locale } from '/i18n.js';

export const CHARTS = [['bars', 'Barras deitadas'], ['columns', 'Barras em pé'], ['line', 'Linhas'], ['area', 'Área'], ['pie', 'Pizza'], ['donut', 'Rosca'], ['table', 'Tabela']];
// Ordem fixa, conferida para daltonismo em fundo escuro. A cor segue o item, nunca a posição dele no ranking.
export const HUES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const OTHER = '#6d6d75';
const [INK, MUTED, GRID] = ['#ededee', '#a5a5ad', '#333338'];
const SLICES = 6;
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};
const pen = document.createElement('canvas').getContext('2d');
const FONT = 13;
const width = (text, size = FONT) => { pen.font = `500 ${size}px Geist, system-ui, sans-serif`; return pen.measureText(text).width; };
const cut = (text, room) => { if (width(text) <= room) return text; let out = text; while (out.length > 1 && width(`${out}…`) > room) out = out.slice(0, -1); return `${out.trimEnd()}…`; };
const MONEY = /^(R\$|US\$|\$|€|£)$/;
export const amount = (value, unit = '') => {
  const n = value.toLocaleString(locale(), { maximumFractionDigits: Math.abs(value) < 10 ? 2 : 1 });
  return MONEY.test(unit) ? `${unit} ${n}` : unit === '%' ? `${n}%` : unit ? `${n} ${unit}` : n;
};

/** Marcas redondas do eixo, sempre passando pelo zero. */
export function ticks(low, high, count = 4) {
  const [a, b] = [Math.min(0, low), Math.max(0, high)];
  const raw = (b - a || 1) / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * power >= raw - 1e-9) * power;
  const out = [];
  for (let i = Math.floor(a / step + 1e-9); ; i++) { out.push(Number((i * step).toPrecision(12))); if (i * step >= b - step * 1e-6) return out; }
}
/** Pizza e rosca só servem para partes de um todo. */
export const canSlice = (item) => !item.columns && item.series.length === 1 && item.series[0].values.every((v) => v >= 0) && item.series[0].values.some((v) => v > 0);
export const kindsFor = (item) => (item.columns ? [] : CHARTS.filter(([k]) => !['pie', 'donut'].includes(k) || canSlice(item)));
/** As fatias, da maior para a menor. O que passa de seis vira "Outros". */
export function slices(item, other) {
  const all = item.labels.map((name, i) => ({ name, value: item.series[0].values[i], color: HUES[i] ?? OTHER })).filter((p) => p.value > 0);
  if (all.length <= SLICES) return all;
  const big = [...all].sort((a, b) => b.value - a.value);
  const kept = big.slice(0, SLICES - 1).map((p, i) => ({ ...p, color: HUES[i] }));
  return [...kept, { name: other, value: big.slice(SLICES - 1).reduce((sum, p) => sum + p.value, 0), color: OTHER }];
}
export const tableOf = (item) => (item.columns ? { columns: item.columns, rows: item.rows }
  : { columns: ['', ...item.series.map((x) => x.name)], rows: item.labels.map((name, i) => [name, ...item.series.map((x) => amount(x.values[i], item.unit))]) });

/** Os números em texto, um por linha, para a pessoa editar. */
export function toText(item) {
  if (item.columns) return [item.columns, ...item.rows].map((r) => r.join('; ')).join('\n');
  const plain = (v) => String(v).replace('.', locale() === 'en-US' ? '.' : ',');
  return [...(item.series.length > 1 ? [['', ...item.series.map((x) => x.name)].join('; ')] : []), ...item.labels.map((name, i) => [name, ...item.series.map((x) => plain(x.values[i]))].join('; '))].join('\n');
}
/** Lê de volta o que a pessoa escreveu. Devolve null se não der para desenhar. */
export function fromText(item, text) {
  const rows = text.split('\n').filter((r) => r.trim()).map((r) => r.split(/[;\t]/).map((c) => c.trim()));
  if (item.columns) return rows.length > 1 ? { columns: rows[0], rows: rows.slice(1).map((r) => rows[0].map((_, i) => r[i] ?? '')) } : null;
  const read = (v) => { const raw = (v ?? '').replace(/[^\d.,-]/g, ''); const n = Number(raw.includes(',') ? raw.replaceAll('.', '').replace(',', '.') : raw); return raw && Number.isFinite(n) ? n : NaN; };
  const english = locale() === 'en-US';
  const value = (v) => (english ? Number((v ?? '').replace(/[^\d.-]/g, '') || NaN) : read(v));
  const many = item.series.length > 1;
  const names = many ? rows.shift()?.slice(1) : [item.series[0].name];
  if (!names?.length || rows.length < 1 || rows.length > 60) return null;
  const series = names.slice(0, 4).map((name, k) => ({ name, values: rows.map((r) => value(r[k + 1])) }));
  return series.some((x) => x.values.some(Number.isNaN)) ? null : { labels: rows.map((r) => r[0]), series };
}

const label = (x, y, text, more = {}) => s('text', { x, y, fill: MUTED, 'font-size': FONT, ...more }, text);
const tip = (node, text) => { node.append(s('title', {}, text)); return node; };
/** Barra com a ponta arredondada e a base reta. */
function barPath(x, y, w, h, side) {
  const r = Math.min(4, w / 2, h / 2);
  if (side === 'right') return `M${x} ${y}h${w - r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${r - w}z`;
  if (side === 'left') return `M${x + w} ${y}v${h}h${r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
  if (side === 'down') return `M${x} ${y}h${w}v${h - r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}z`;
  return `M${x} ${y + h}v${r - h}a${r} ${r} 0 0 1 ${r} ${-r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - r}z`;
}

function bars(item, W, H) {
  const { labels, series, unit } = item, all = series.flatMap((x) => x.values), out = [];
  const [low, high] = [Math.min(0, ...all), Math.max(0, ...all)], span = high - low || 1;
  const left = Math.min(W * 0.42, Math.max(...labels.map((l) => width(l))) + 12);
  const right = Math.max(...all.map((v) => width(amount(v, unit)))) + 10;
  const x = (v) => left + ((v - low) / span) * (W - left - right);
  const band = H / labels.length, thick = Math.max(2, Math.min(24, (band - 6) / series.length - 2));
  labels.forEach((name, i) => {
    const mid = band * (i + 0.5), start = mid - (series.length * (thick + 2) - 2) / 2;
    out.push(tip(label(left - 10, mid, cut(name, left - 12), { 'text-anchor': 'end', 'dominant-baseline': 'central', fill: INK }), name));
    series.forEach((one, k) => {
      const v = one.values[i], y = start + k * (thick + 2), [a, b] = [x(Math.min(0, v)), x(Math.max(0, v))];
      const text = `${name}${series.length > 1 ? `, ${one.name}` : ''}: ${amount(v, unit)}`;
      if (b - a > 0.5) out.push(tip(s('path', { d: barPath(a, y, b - a, thick, v < 0 ? 'left' : 'right'), fill: HUES[k] }), text));
      if (thick >= 9) out.push(label(b + 7, y + thick / 2, amount(v, unit), { 'dominant-baseline': 'central', fill: INK }));
    });
  });
  if (low < 0) out.push(s('path', { d: `M${x(0)} 0V${H}`, stroke: MUTED }));
  return out;
}

/** Colunas, linhas e áreas dividem o mesmo eixo. */
function plot(item, W, H) {
  const { labels, series, unit, kind } = item, all = series.flatMap((x) => x.values), out = [];
  // Linha não precisa começar no zero, mas barra e área precisam: o tamanho delas é o valor.
  const marks = ticks(Math.min(...all), Math.max(...all));
  const [low, high] = [marks[0], marks.at(-1)];
  const left = Math.max(...marks.map((m) => width(amount(m, unit)))) + 12, top = 20, bottom = H - 26;
  const y = (v) => bottom - ((v - low) / (high - low || 1)) * (bottom - top);
  const band = (W - left - 8) / labels.length, x = (i) => left + band * (i + 0.5);
  for (const m of marks) out.push(s('path', { d: `M${left} ${y(m)}H${W}`, stroke: m === 0 ? '#55555c' : GRID }), label(left - 10, y(m), amount(m, unit), { 'text-anchor': 'end', 'dominant-baseline': 'central' }));
  const every = kind === 'columns' ? Math.ceil(26 / band) : Math.ceil(Math.min(90, Math.max(...labels.map((l) => width(l))) + 12) / band) || 1;
  labels.forEach((name, i) => { if (i % every === 0) out.push(tip(label(x(i), H - 6, cut(name, band * every - 6), { 'text-anchor': 'middle' }), name)); });
  if (kind === 'columns') {
    const thick = Math.max(2, Math.min(series.length > 1 ? 24 : 40, (band - 10) / series.length - 2));
    labels.forEach((name, i) => series.forEach((one, k) => {
      const v = one.values[i], px = x(i) - (series.length * (thick + 2) - 2) / 2 + k * (thick + 2), [a, b] = [y(Math.max(0, v)), y(Math.min(0, v))];
      if (b - a > 0.5) out.push(tip(s('path', { d: barPath(px, a, thick, b - a, v < 0 ? 'down' : 'up'), fill: HUES[k] }), `${name}${series.length > 1 ? `, ${one.name}` : ''}: ${amount(v, unit)}`));
      const text = amount(v, unit);
      if (series.length === 1 && width(text) < band - 2) out.push(label(px + thick / 2, v < 0 ? b + 14 : a - 7, text, { 'text-anchor': 'middle', fill: INK }));
    }));
    return out;
  }
  series.forEach((one, k) => {
    const points = one.values.map((v, i) => [x(i), y(v)]), d = points.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join('');
    if (kind === 'area') out.push(s('path', { d: `${d}L${points.at(-1)[0]} ${y(0)}L${points[0][0]} ${y(0)}Z`, fill: HUES[k], opacity: 0.14 }));
    out.push(s('path', { d, fill: 'none', stroke: HUES[k], 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  });
  series.forEach((one, k) => {
    const best = one.values.indexOf(Math.max(...one.values)), last = one.values.length - 1;
    one.values.forEach((v, i) => {
      if (labels.length <= 24 || i === last) out.push(s('circle', { cx: x(i), cy: y(v), r: 4, fill: HUES[k], stroke: '#1b1b1d', 'stroke-width': 2 }));
      if (series.length === 1 && (i === best || i === last)) out.push(label(Math.min(x(i), W - width(amount(v, unit)) / 2), y(v) - 11, amount(v, unit), { 'text-anchor': 'middle', fill: INK }));
      out.push(tip(s('circle', { cx: x(i), cy: y(v), r: 13, fill: 'transparent' }), `${labels[i]}${series.length > 1 ? `, ${one.name}` : ''}: ${amount(v, unit)}`));
    });
  });
  return out;
}

function round(item, W, H, other) {
  const parts = slices(item, other), total = parts.reduce((sum, p) => sum + p.value, 0), out = [];
  const R = Math.max(20, Math.min(H / 2 - 4, W * 0.24)), [cx, cy] = [R + 6, H / 2], hole = item.kind === 'donut' ? R * 0.6 : 0;
  const share = (p) => amount(Math.round((p.value / total) * 1000) / 10, '%');
  const full = item.unit === '%' ? (p) => amount(p.value, '%') : (p) => `${amount(p.value, item.unit)} (${share(p)})`;
  let angle = -Math.PI / 2;
  const at = (a, r) => `${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}`;
  const row = Math.min(30, H / parts.length), top = cy - (row * parts.length) / 2, tx = cx + R + 28;
  parts.forEach((p, i) => {
    const turn = (p.value / total) * Math.PI * 2, end = angle + Math.min(turn, Math.PI * 2 - 1e-4), wide = turn > Math.PI ? 1 : 0;
    const d = `M${at(angle, R)}A${R} ${R} 0 ${wide} 1 ${at(end, R)}L${hole ? `${at(end, hole)}A${hole} ${hole} 0 ${wide} 0 ${at(angle, hole)}` : `${cx} ${cy}`}Z`;
    out.push(tip(s('path', { d, fill: p.color, stroke: '#1b1b1d', 'stroke-width': parts.length > 1 ? 2 : 0, 'stroke-linejoin': 'round' }), `${p.name}: ${full(p)}`));
    angle += turn;
    const y = top + row * (i + 0.5), text = full(p), room = W - tx - 20 - width(text) - 14;
    out.push(s('rect', { x: tx, y: y - 5, width: 10, height: 10, rx: 3, fill: p.color }),
      tip(label(tx + 20, y, cut(p.name, room), { 'dominant-baseline': 'central', fill: INK }), p.name), label(W, y, text, { 'text-anchor': 'end', 'dominant-baseline': 'central' }));
  });
  return out;
}

/** Desenha o item dentro de "node". A tabela decide a própria altura, e ela volta em item.h. */
export function drawChart(node, item, { el, other }) {
  const box = el('div', { className: 'chart-in' }, el('b', { className: 'chart-title', textContent: item.title }));
  const many = !item.columns && item.series.length > 1;
  if (many && item.kind !== 'table') box.append(el('div', { className: 'chart-legend' }, ...item.series.map((x, k) => { const dot = el('i'); dot.style.background = HUES[k]; return el('span', {}, dot, x.name); })));
  const foot = item.note ? [el('small', { textContent: item.note })] : [];
  if (item.kind === 'table' || item.columns) {
    const { columns, rows } = tableOf(item);
    box.append(el('table', {}, ...(columns.some(Boolean) ? [el('thead', {}, el('tr', {}, ...columns.map((c) => el('th', { textContent: c }))))] : []),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', { textContent: c, className: /^[^\p{L}]*\d[^\p{L}]*$/u.test(c) ? 'num' : '' })))))), ...foot);
    node.replaceChildren(box);
    item.h = Math.max(60, box.offsetHeight);
    node.style.height = `${item.h}px`;
    return;
  }
  const svg = s('svg', { role: 'img', 'aria-label': `${item.title}. ${tableOf(item).rows.map((r) => r.join(' ')).join('. ')}` });
  box.append(svg, ...foot);
  node.replaceChildren(box);
  const [W, H] = [item.w - 40, Math.max(40, item.h - [...box.children].reduce((sum, c) => sum + (c === svg ? 0 : c.offsetHeight + 12), 0) - 36)];
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  Object.assign(svg.style, { width: `${W}px`, height: `${H}px` });
  svg.append(...(item.kind === 'bars' ? bars(item, W, H) : ['pie', 'donut'].includes(item.kind) ? round(item, W, H, other) : plot(item, W, H)));
}
