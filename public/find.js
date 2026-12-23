// Procura no que está escrito dentro dos quadros. Usado pela tela e pela IA.
export const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const EMPTY = new Set('a o as os um uma de da do das dos em no na nos nas para pra por com sem e ou que qual quais como onde quando quem eu meu minha me se sobre salvei salvo salvos anotei tem tinha era foi the an of in on for to with and or is are was what which how where when who my i did do does about saved save el la los las un una unos del al en y con sin cual como donde cuando mi sobre guarde guarda'.split(' '));

/** As palavras que importam em uma busca ou pergunta. */
export const words = (query) => {
  const all = plain(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const real = all.filter((w) => !EMPTY.has(w));
  return [...new Set(real.length ? real : all)];
};

/** O que está escrito em um item. O tweet fica de fora: ele já é achado pela busca dos salvos. */
export function written(item) {
  if (item.type === 'comment') return (item.messages ?? []).map((m) => m.text).join('\n');
  if (item.type === 'file') return item.name ?? '';
  if (item.type === 'chart') return [item.title, ...(item.labels ?? []), ...(item.columns ?? []), ...(item.rows ?? []).flat()].filter(Boolean).join(' · ');
  return ['note', 'text', 'shape', 'line', 'frame'].includes(item.type) ? item.text ?? '' : '';
}

/** Pedaço do texto em volta da primeira palavra achada. */
function snippet(text, wanted, size = 110) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= size) return flat;
  const low = plain(flat), at = Math.max(0, Math.min(...wanted.map((w) => low.indexOf(w)).filter((i) => i >= 0), flat.length) - 30);
  return `${at ? '…' : ''}${flat.slice(at, at + size).trim()}${at + size < flat.length ? '…' : ''}`;
}

/** boards: [{ id, name, items: lista }]. every: todas as palavras no mesmo item; sem isso, quanto mais palavras, mais em cima. */
export function findInBoards(boards, query, { every = true, most = 30 } = {}) {
  const wanted = words(query);
  if (!wanted.length) return [];
  const found = [];
  for (const b of boards) {
    const name = plain(b.name);
    if (wanted.every((w) => name.includes(w))) found.push({ board: b.id, name: b.name, item: null, text: '', score: wanted.length + 1 });
    for (const item of b.items) {
      const text = written(item);
      if (!text) continue;
      const low = plain(text), score = wanted.filter((w) => low.includes(w)).length;
      if (every ? score === wanted.length : score) found.push({ board: b.id, name: b.name, item: item.id, type: item.type, text: snippet(text, wanted), score });
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, most);
}
