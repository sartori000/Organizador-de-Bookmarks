// Contas do quadro: o caminho das setas, as pontas e o contorno das formas. Não mexe na tela.
export const SIDES = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const MIDDLE = { n: [0.5, 0], e: [1, 0.5], s: [0.5, 1], w: [0, 0.5] };
// Formas em que o meio do lado não fica na borda do retângulo.
const SPOTS = {
  triangle: { e: [0.75, 0.5], w: [0.25, 0.5] },
  parallelogram: { e: [0.9, 0.5], w: [0.1, 0.5] },
  star: { e: [1, 0.382], w: [0, 0.382], s: [0.5, 0.764] },
  bubble: { e: [1, 0.41], w: [0, 0.41], s: [0.5, 0.82] },
  arrow: { n: [0.3, 0.25], s: [0.3, 0.75] },
};
/** Onde a seta encosta em um item, do lado pedido. */
export function anchor(box, side) {
  const [fx, fy] = SPOTS[box.kind]?.[side] ?? MIDDLE[side];
  return { x: box.x + box.w * fx, y: box.y + box.h * fy, dir: SIDES[side] };
}

/** Escolhe os lados que dão o caminho mais curto sem a seta sair de costas. Cada ponta é um item ou um ponto solto. */
export function connect(a, b) {
  const options = (end) => (end.box ? (end.side ? [end.side] : Object.keys(SIDES)).map((s) => anchor(end.box, s)) : [{ x: end.x, y: end.y, dir: null }]);
  let best = null;
  for (const p of options(a)) for (const q of options(b)) {
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    let cost = Math.hypot(dx, dy);
    if (p.dir && p.dir[0] * dx + p.dir[1] * dy < 0) cost += 400;
    if (q.dir && q.dir[0] * dx + q.dir[1] * dy > 0) cost += 400;
    if (!best || cost < best.cost) best = { cost, p, q };
  }
  const { p, q } = best;
  const toward = (from, to) => { const [dx, dy] = [to.x - from.x, to.y - from.y]; return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1]; };
  return [{ ...p, dir: p.dir ?? toward(p, q) }, { ...q, dir: q.dir ?? toward(q, p) }];
}

const crosses = (p, q, r) => Math.max(p[0], q[0]) > r.x + 1 && Math.min(p[0], q[0]) < r.x + r.w - 1 && Math.max(p[1], q[1]) > r.y + 1 && Math.min(p[1], q[1]) < r.y + r.h - 1;
/** Tira pontos repetidos e os que ficam no meio de uma reta. */
function tidy(points) {
  const out = [];
  for (const p of points) {
    const [b, a] = [out.at(-1), out.at(-2)];
    if (b && Math.abs(b[0] - p[0]) < 0.01 && Math.abs(b[1] - p[1]) < 0.01) continue;
    if (a && ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1])) && (b[0] - a[0]) * (p[0] - b[0]) + (b[1] - a[1]) * (p[1] - b[1]) > 0) out.pop();
    out.push(p);
  }
  return out;
}
/** Cotovelo: testa vários caminhos em ângulo reto e fica com o mais curto que não atravessa os itens. */
function elbow(a, b, boxes, stub, avoid = []) {
  const facing = a.dir[0] === -b.dir[0] && a.dir[1] === -b.dir[1];
  const ahead = (b.x - a.x) * a.dir[0] + (b.y - a.y) * a.dir[1];
  const out = facing && ahead > 0 ? Math.min(stub, ahead / 2) : stub;
  const p = [a.x + a.dir[0] * out, a.y + a.dir[1] * out];
  const q = [b.x + b.dir[0] * out, b.y + b.dir[1] * out];
  const xs = [p[0], q[0], (p[0] + q[0]) / 2, ...[...boxes, ...avoid].flatMap((r) => [r.x - stub, r.x + r.w + stub])];
  const ys = [p[1], q[1], (p[1] + q[1]) / 2, ...[...boxes, ...avoid].flatMap((r) => [r.y - stub, r.y + r.h + stub])];
  let best = null;
  for (const middle of [...xs.map((x) => [[x, p[1]], [x, q[1]]]), ...ys.map((y) => [[p[0], y], [q[0], y]])]) {
    const points = tidy([[a.x, a.y], p, ...middle, q, [b.x, b.y]]);
    let cost = 30 * points.length;
    for (let i = 1; i < points.length; i++) {
      const [s, e] = [points[i - 1], points[i]];
      cost += Math.hypot(e[0] - s[0], e[1] - s[1]);
      cost += 3000 * boxes.filter((r) => crosses(s, e, r)).length + 1500 * avoid.filter((r) => crosses(s, e, r)).length;
      const n = points[i + 1];
      if (n && (e[0] - s[0]) * (n[0] - e[0]) + (e[1] - s[1]) * (n[1] - e[1]) < 0) cost += 5000; // volta por cima de si mesma
    }
    if (!best || cost < best.cost - 0.01) best = { cost, points };
  }
  return best.points;
}

const round = (n) => Math.round(n * 10) / 10;
const back = (p, from, by) => { const d = Math.hypot(p[0] - from[0], p[1] - from[1]); return d <= by || !d ? p : [p[0] - ((p[0] - from[0]) / d) * by, p[1] - ((p[1] - from[1]) / d) * by]; };
function polyline(points, radius) {
  let d = `M${round(points[0][0])} ${round(points[0][1])}`;
  for (let i = 1; i < points.length; i++) {
    const [p, n] = [points[i], points[i + 1]];
    if (!n || !radius) { d += `L${round(p[0])} ${round(p[1])}`; continue; }
    const r = Math.min(radius, Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) / 2, Math.hypot(n[0] - p[0], n[1] - p[1]) / 2);
    const [s, e] = [back(p, points[i - 1], r), back(p, n, r)];
    d += `L${round(s[0])} ${round(s[1])}Q${round(p[0])} ${round(p[1])} ${round(e[0])} ${round(e[1])}`;
  }
  return d;
}
function halfway(points) {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i]) { const k = left / lengths[i]; return [points[i][0] + (points[i + 1][0] - points[i][0]) * k, points[i][1] + (points[i + 1][1] - points[i][1]) * k]; }
    left -= lengths[i];
  }
  return points[0];
}

export const headSize = (thick) => 9 + thick * 2.6;
// Quanto a linha termina antes da ponta, para não aparecer por cima do desenho dela.
const TRIM = { none: 0, arrow: 0.1, triangle: 0.8, circle: 0.7, diamond: 0.9 };

/** O caminho de uma seta: { d, middle, start, end, points }. start e end têm a posição e o ângulo de cada ponta. */
export function route(line, a, b, boxes = [], avoid = []) {
  const size = headSize(line.thick);
  const [ta, tb] = [size * (TRIM[line.start] ?? 0), size * (TRIM[line.end] ?? 0)];
  const [A, B] = [[a.x, a.y], [b.x, b.y]];
  const angle = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  if (line.kind === 'curve') {
    // De frente uma para a outra, a curva só vai até o meio do caminho: mais que isso, ela daria uma volta.
    const ahead = a.dir[0] === -b.dir[0] && a.dir[1] === -b.dir[1] ? (B[0] - A[0]) * a.dir[0] + (B[1] - A[1]) * a.dir[1] : 0;
    const reach = Math.max(size + 14, ahead > 0 ? ahead * 0.55 : Math.hypot(B[0] - A[0], B[1] - A[1]) * 0.45);
    const c = [A[0] + a.dir[0] * reach, A[1] + a.dir[1] * reach];
    const e = [B[0] + b.dir[0] * reach, B[1] + b.dir[1] * reach];
    const [s, f] = [back(A, c, ta), back(B, e, tb)];
    const at = (k) => [0, 1].map((i) => (1 - k) ** 3 * A[i] + 3 * (1 - k) ** 2 * k * c[i] + 3 * (1 - k) * k ** 2 * e[i] + k ** 3 * B[i]);
    return { d: `M${s.map(round).join(' ')}C${c.map(round).join(' ')} ${e.map(round).join(' ')} ${f.map(round).join(' ')}`, middle: at(0.5),
      start: { at: A, angle: angle(c, A) }, end: { at: B, angle: angle(e, B) }, points: Array.from({ length: 13 }, (_, i) => at(i / 12)) };
  }
  let points = [A, B];
  if (line.kind === 'elbow') {
    const stub = Math.max(24, size + 8);
    points = elbow(a, b, boxes, stub);
    // Só procura outro caminho quando este passa por cima de alguma coisa.
    avoid = avoid.map((r) => ({ x: r.x - 11, y: r.y - 11, w: r.w + 22, h: r.h + 22 })); // sem passar raspando
    if (avoid.some((r) => points.some((p, i) => i && crosses(points[i - 1], p, r)))) points = elbow(a, b, boxes, stub, avoid);
  }
  if (points.length < 2) points.push(B);
  const ends = { start: { at: A, angle: angle(points[1], A) }, end: { at: B, angle: angle(points.at(-2), B) } };
  const drawn = [...points];
  drawn[0] = back(A, points[1], ta);
  drawn[drawn.length - 1] = back(B, points.at(-2), tb);
  return { d: polyline(drawn, line.kind === 'elbow' ? 10 : 0), middle: halfway(points), ...ends, points };
}

/** O desenho de uma ponta: { d, fill }. */
export function head(kind, { at, angle }, thick) {
  const s = headSize(thick);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const p = (x, y) => `${round(at[0] + x * cos - y * sin)} ${round(at[1] + x * sin + y * cos)}`;
  if (kind === 'arrow') return { d: `M${p(-s * 0.85, -s * 0.55)}L${p(0, 0)}L${p(-s * 0.85, s * 0.55)}`, fill: false };
  if (kind === 'triangle') return { d: `M${p(-s, -s * 0.5)}L${p(0, 0)}L${p(-s, s * 0.5)}Z`, fill: true };
  if (kind === 'diamond') return { d: `M${p(-s * 1.1, 0)}L${p(-s * 0.55, -s * 0.42)}L${p(0, 0)}L${p(-s * 0.55, s * 0.42)}Z`, fill: true };
  if (kind === 'circle') { const r = round(s * 0.38); return { d: `M${p(0, 0)}A${r} ${r} 0 1 1 ${p(-r * 2, 0)}A${r} ${r} 0 1 1 ${p(0, 0)}Z`, fill: true }; }
  return { d: '', fill: false };
}

export const SHAPES = ['rect', 'round', 'pill', 'circle', 'diamond', 'triangle', 'parallelogram', 'hexagon', 'cylinder', 'star', 'bubble', 'arrow'];
export function shapePath(kind, w, h) {
  const poly = (...points) => `M${points.map(([x, y]) => `${round(x * w)} ${round(y * h)}`).join('L')}Z`;
  const rounded = (r, height = h) => `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${height - r}A${r} ${r} 0 0 1 ${w - r} ${height}H${r}A${r} ${r} 0 0 1 0 ${height - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  switch (kind) {
    case 'round': return rounded(Math.min(18, w / 4, h / 4));
    case 'pill': return rounded(Math.min(w, h) / 2);
    case 'circle': return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`;
    case 'diamond': return poly([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]);
    case 'triangle': return poly([0.5, 0], [1, 1], [0, 1]);
    case 'parallelogram': return poly([0.2, 0], [1, 0], [0.8, 1], [0, 1]);
    case 'hexagon': return poly([0.2, 0], [0.8, 0], [1, 0.5], [0.8, 1], [0.2, 1], [0, 0.5]);
    case 'cylinder': { const r = round(Math.min(h * 0.14, 26)); return `M0 ${r}A${w / 2} ${r} 0 0 1 ${w} ${r}V${h - r}A${w / 2} ${r} 0 0 1 0 ${h - r}ZM0 ${r}A${w / 2} ${r} 0 0 0 ${w} ${r}`; }
    case 'star': return poly([0.5, 0], [0.618, 0.382], [1, 0.382], [0.691, 0.618], [0.809, 1], [0.5, 0.764], [0.191, 1], [0.309, 0.618], [0, 0.382], [0.382, 0.382]);
    case 'bubble': { const b = h * 0.82; const r = Math.min(16, w / 4, b / 4); return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${b - r}A${r} ${r} 0 0 1 ${w - r} ${b}H${round(w * 0.42)}L${round(w * 0.22)} ${h}V${b}H${r}A${r} ${r} 0 0 1 0 ${b - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; }
    case 'arrow': return poly([0, 0.25], [0.6, 0.25], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.75], [0, 0.75]);
    default: return `M0 0H${w}V${h}H0Z`;
  }
}

/** Traço da caneta, suavizado. Os pontos vêm em uma lista só: x, y, x, y… */
export function strokePath(points, sx = 1, sy = 1) {
  const p = [];
  for (let i = 0; i < points.length; i += 2) p.push([points[i] * sx, points[i + 1] * sy]);
  if (p.length < 2) return `M${round(p[0][0])} ${round(p[0][1])}l.01 0`;
  let d = `M${round(p[0][0])} ${round(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${round(p[i][0])} ${round(p[i][1])} ${round((p[i][0] + p[i + 1][0]) / 2)} ${round((p[i][1] + p[i + 1][1]) / 2)}`;
  return `${d}L${round(p.at(-1)[0])} ${round(p.at(-1)[1])}`;
}
