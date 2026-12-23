// Põe no lugar o que a IA montou: decide a coluna de cada bloco e a altura em que ele fica. Só contas, não mexe na tela.
export const COLUMN = 320;   // largura de um bloco e dos posts embaixo dele
export const ACROSS = 150;   // espaço entre as colunas, onde passam as setas
const DOWN = 90;             // entre um bloco e o de baixo
const UNDER = 20;            // entre o bloco e os posts dele
export const HEAD = 52;      // nome de cada coluna, no formato colunas

/** Coluna de cada bloco pelo caminho mais longo até ele. Setas que voltam não contam. */
export function layers(count, arrows) {
  const out = Array.from({ length: count }, () => []);
  for (const a of arrows) out[a.from].push(a);
  const state = new Array(count).fill(0), back = new Set();
  const visit = (i) => { state[i] = 1; for (const a of out[i]) if (state[a.to] === 1) back.add(a); else if (!state[a.to]) visit(a.to); state[i] = 2; };
  for (let i = 0; i < count; i++) if (!state[i]) visit(i);
  const depth = new Array(count).fill(0);
  for (let n = 0; n < count; n++) for (const a of arrows) if (!back.has(a)) depth[a.to] = Math.max(depth[a.to], depth[a.from] + 1);
  return { depth, back };
}

/**
 * plan: { format, blocks, arrows }. cells: a altura de cada bloco e dos posts dele, [{ h, posts: [altura] }].
 * Devolve { blocks: [{ x, y, col }], posts: [[{ x, y }]], heads: [{ x, text }], arrows, w, h }, a partir do ponto 0,0.
 */
export function arrange(plan, cells) {
  const tall = (i) => cells[i].h + cells[i].posts.reduce((sum, h) => sum + UNDER + h, 0);
  const count = plan.blocks.length;
  const col = new Array(count), y = new Array(count).fill(0);
  let heads = [], arrows = [];
  if (plan.format === 'colunas') {
    const names = [...new Set(plan.blocks.map((b) => b.column))];
    const next = names.map(() => (names.some(Boolean) ? HEAD : 0));
    plan.blocks.forEach((b, i) => { col[i] = names.indexOf(b.column); y[i] = next[col[i]]; next[col[i]] += tall(i) + DOWN / 2; });
    heads = names.flatMap((text, c) => (text ? [{ x: c * (COLUMN + ACROSS / 2), text }] : []));
  } else {
    const { depth, back } = layers(count, plan.arrows);
    depth.forEach((d, i) => { col[i] = d; });
    if (plan.format === 'mapa') {
      // Cada ramo ocupa a altura de tudo o que sai dele, e quem abre o ramo fica no meio.
      const kids = Array.from({ length: count }, () => []), owned = new Set();
      for (const a of plan.arrows) if (!back.has(a) && !owned.has(a.to) && depth[a.to] === depth[a.from] + 1) { owned.add(a.to); kids[a.from].push(a.to); }
      const place = (i, top) => {
        let next = top;
        for (const k of kids[i]) next = place(k, next) + DOWN;
        const middle = (k) => y[k] + cells[k].h / 2;
        y[i] = kids[i].length ? Math.max(top, (middle(kids[i][0]) + middle(kids[i].at(-1))) / 2 - cells[i].h / 2) : top;
        return Math.max(kids[i].length ? next - DOWN : 0, y[i] + tall(i));
      };
      // O assunto fica no centro, com metade dos ramos de cada lado.
      const flip = (i) => { col[i] = -col[i]; kids[i].forEach(flip); };
      const shift = (i, by) => { y[i] += by; for (const k of kids[i]) shift(k, by); };
      let top = 0;
      for (let i = 0; i < count; i++) {
        if (owned.has(i)) continue;
        const half = Math.ceil(kids[i].length / 2), groups = [kids[i].slice(0, half), kids[i].slice(half)];
        groups[1].forEach(flip);
        const size = groups.map((group) => { let next = top; for (const k of group) next = place(k, next) + DOWN; return next - DOWN - top; });
        const high = Math.max(...size, tall(i));
        groups.forEach((group, g) => { for (const k of group) shift(k, (high - size[g]) / 2); });
        y[i] = top + (high - cells[i].h) / 2;
        top += Math.max(high, (high - cells[i].h) / 2 + tall(i)) + DOWN;
      }
    } else {
      const parents = plan.blocks.map((_, i) => plan.arrows.filter((a) => a.to === i && !back.has(a)).map((a) => a.from));
      const middle = (i) => y[i] + cells[i].h / 2;
      for (let c = 0; c <= Math.max(0, ...depth); c++) {
        // Na altura de quem aponta para ele, para a linha principal seguir reta.
        const wanted = (i) => (parents[i].length ? Math.min(...parents[i].map(middle)) : 0);
        const here = plan.blocks.map((_, i) => i).filter((i) => depth[i] === c).sort((a, b) => wanted(a) - wanted(b) || a - b);
        let next = -Infinity;
        for (const i of here) { y[i] = Math.max(next, wanted(i) - cells[i].h / 2); next = y[i] + tall(i) + DOWN; }
      }
    }
    // Para a frente, sai da direita e entra pela esquerda. Para trás, dá a volta por cima.
    arrows = plan.arrows.map((a) => ({ ...a, sides: depth[a.to] <= depth[a.from] ? ['n', 'n'] : col[a.to] > col[a.from] ? ['e', 'w'] : ['w', 'e'] }));
  }
  const first = Math.min(...col);
  col.forEach((c, i) => { col[i] = c - first; });
  const top = Math.min(...y, heads.length ? 0 : Infinity);
  const step = COLUMN + (plan.format === 'colunas' ? ACROSS / 2 : ACROSS);
  const blocks = y.map((v, i) => ({ x: col[i] * step, y: v - top, col: col[i] }));
  const posts = blocks.map((b, i) => { let at = b.y + cells[i].h + UNDER; return cells[i].posts.map((h) => { const spot = { x: b.x, y: at }; at += h + UNDER; return spot; }); });
  return { blocks, posts, heads, arrows, w: Math.max(...col) * step + COLUMN, h: Math.max(...blocks.map((b, i) => b.y + tall(i))) };
}
