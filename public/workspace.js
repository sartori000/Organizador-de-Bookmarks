// Workspace: quadros infinitos com os salvos, notas, textos, formas, setas, caneta, molduras, adesivos e comentários.
import { t, locale } from '/i18n.js';
import { createEmbeds } from '/embeds.js';
import { createAsk } from '/ask.js';
import { COLUMN, arrange, shelve } from '/plan.js';
import { findInBoards } from '/find.js';
import { drawChart, kindsFor, toText, fromText } from '/charts.js';
import { SIDES, SHAPES, anchor, connect, route, head, shapePath, strokePath } from '/lines.js';

const TWEET = 400;       // largura em que o tweet é desenhado; o tamanho no quadro é zoom em cima disso
const LIVE_TWEETS = 30;  // tweets de verdade ao mesmo tempo; os mais longe do centro mostram a cópia em texto
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 4;
const FILE_WIDTH = 300;  // cartão de PDF e outros arquivos
const MOST_TOGETHER = 24; // posts que entram de uma vez quando se solta um resumo, uma seção ou um autor
const FOOT = 80;         // embaixo fica a barra da IA
const GRID = 24;
const FAR_ZOOM = 0.2;    // daqui para longe não dá para ler: não carrega tweets novos
const NOTE_COLORS = ['#ffe45c', '#ffa94d', '#ff7eb6', '#8be07b', '#7cc7ff', '#c3a6ff', '#ff8073', '#5fdcc9', '#f3f1ea', '#b9bec7'];
const COLORS = ['#ededee', '#9aa5b1', '#55555c', '#ffd166', '#ffb27a', '#ff6b6b', '#ff8fa3', '#f78fe0', '#c6a0ff', '#6cb9ff', '#4dd4c6', '#5fd38d', '#b8e05a', '#000000'];
const FILLS = ['none', '#1f1f21', ...COLORS];
const FRAME_FILLS = ['#141415', '#1c2330', '#1d2a22', '#2e2419', '#2d1c24', '#251f33', '#ededee'];
const EMOJIS = [...'👍👎👏🙌🙏💪👀🧠💯🔥✨⭐🌟🎉🎯🚀💡📌📎🏆💎🎨🎬📷🎮🎵🎧💻📱⚡🌈☕🍕💰⏰✅❌❓❗💬😀😂😍😎🤔😮😢😡🤯🥳😴🤖👻💀🐸🐱🦊🐞🌵🌸'];
const TEXT_SIZES = [12, 16, 20, 28, 40, 64, 96];
const HEADS = [['none', 'Sem ponta'], ['arrow', 'Seta aberta'], ['triangle', 'Seta cheia'], ['circle', 'Bolinha'], ['diamond', 'Losango']];
const KINDS = [['straight', 'Reta'], ['curve', 'Curva'], ['elbow', 'Cotovelo']];
const DASHES = [['solid', 'Contínua'], ['dashed', 'Tracejada'], ['dotted', 'Pontilhada']];
const SHAPE_NAMES = { rect: 'Retângulo', round: 'Retângulo arredondado', pill: 'Início ou fim', circle: 'Círculo', diamond: 'Decisão', triangle: 'Triângulo', parallelogram: 'Paralelogramo', hexagon: 'Hexágono', cylinder: 'Cilindro', star: 'Estrela', bubble: 'Balão', arrow: 'Seta larga' };
export const TOOLS = [
  { id: 'select', key: 'V', icon: 'pointer', label: 'Selecionar' },
  { id: 'hand', key: 'H', icon: 'hand', label: 'Mover a tela' },
  null,
  { id: 'note', key: 'N', icon: 'note', label: 'Nota' },
  { id: 'text', key: 'T', icon: 'text', label: 'Texto' },
  { id: 'shape', key: 'S', icon: 'shapes', label: 'Formas' },
  { id: 'line', key: 'L', icon: 'connector', label: 'Setas e linhas' },
  { id: 'pen', key: 'P', icon: 'pen', label: 'Caneta' },
  { id: 'frame', key: 'F', icon: 'frame', label: 'Moldura' },
  { id: 'sticker', key: 'A', icon: 'smile', label: 'Adesivos' },
  { id: 'comment', key: 'C', icon: 'comment', label: 'Comentário' },
  { id: 'file', key: 'I', icon: 'clip', label: 'Imagem, PDF ou outro arquivo' },
];
const DRAWING = ['pen', 'marker', 'eraser'];
const TYPED = ['note', 'text', 'shape', 'line', 'frame'];     // onde dá para escrever
const PROPORTIONAL = ['note', 'tweet', 'sticker', 'draw', 'text', 'file']; // só crescem por igual
const ORDER = { frame: 0, comment: 3 };                        // molduras embaixo de tudo, comentários em cima

const DEFAULTS = {
  note: { color: NOTE_COLORS[0] },
  text: { size: 28, color: '#ededee', align: 'left', bold: false },
  shape: { kind: 'round', fill: '#1f1f21', stroke: '#ededee', thick: 2, dash: 'solid', size: 16 },
  line: { kind: 'elbow', thick: 2, dash: 'solid', start: 'none', end: 'triangle', color: '#ededee' },
  pen: { color: '#ededee', thick: 4 },
  marker: { color: '#ffd166', thick: 22 },
  frame: { fill: FRAME_FILLS[0] },
};
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => crypto.randomUUID();
const hits = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const holds = (outer, x, y) => x >= outer.x && x <= outer.x + outer.w && y >= outer.y && y <= outer.y + outer.h;
const union = (boxes) => {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};
/** Letra escura em cor clara e clara em cor escura. */
const ink = (color) => {
  if (!/^#[\da-f]{6}$/i.test(color)) return '#ededee';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#1c1a14' : '#ededee';
};
const dashes = (dash, thick) => (dash === 'dashed' ? `${thick * 3 + 4} ${thick * 2 + 5}` : dash === 'dotted' ? `0.1 ${thick * 2 + 4}` : 'none');

export function createWorkspace({ get, el, icon, api, toast, ask, plain, number, embedBox, guessHeight, enter, feed, nudge }) {
  const $ = (id) => document.getElementById(id);
  const [board, world, overlay, bar, panel] = ['board', 'world', 'overlay', 'board-bar', 'board-panel'].map($);
  const prefs = (() => { let kept = {}; try { kept = JSON.parse(localStorage.getItem('workspace')) ?? {}; } catch {} return { views: {}, ...kept, ...Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, { ...v, ...kept[k] }])) }; })();
  const remember = () => { try { localStorage.setItem('workspace', JSON.stringify(prefs)); } catch {} };

  let boards = null;       // { id, name, items: Map }
  let current = null;
  let items = new Map();
  let saved = new Map();   // id -> como o item estava na última gravação
  let nodes = new Map();
  let shapes = new Map();  // caminho atual de cada seta
  let view = { x: 0, y: 0, z: 1 };
  let selected = new Set();
  let tool = 'select';
  let drawing = 'pen';
  let sticker = EMOJIS[0];
  let undo = [], redo = [];
  let busy = 0;            // arrastando ou escrevendo: a gravação espera o fim
  let on = false;
  let live = null;         // tweet liberado para tocar vídeo e clicar
  let space = false;

  // ---------- gravação e desfazer ----------
  let dirty = new Set(), sending = null, saveTimer, trouble = false;
  function commit(history = true) {
    const patch = [];
    for (const [id, item] of items) {
      const now = JSON.stringify(item);
      if (now !== saved.get(id)) { patch.push([id, saved.get(id) ?? null, now]); saved.set(id, now); }
    }
    for (const [id, was] of [...saved]) if (!items.has(id)) { patch.push([id, was, null]); saved.delete(id); }
    if (!patch.length) return;
    if (history) { undo.push(patch); if (undo.length > 200) undo.shift(); redo = []; }
    queue(patch.map(([id]) => id));
  }
  function queue(ids) {
    for (const id of ids) dirty.add(id);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 250);
    renderState();
    renderCount();
    wakeTweets();
    markPicked();
  }
  const countOf = (b) => number([...b.items.values()].filter((i) => i.type !== 'line').length);
  function renderCount() {
    const count = document.querySelector('.board-row[aria-current=true] .count');
    if (count) count.textContent = countOf(current);
  }
  const pending = () => ({ id: current.id, set: [...dirty].filter((id) => items.has(id)).map((id) => items.get(id)), remove: [...dirty].filter((id) => !items.has(id)) });
  function flush() {
    clearTimeout(saveTimer);
    if (sending) return sending.then(() => (dirty.size && !trouble ? flush() : undefined));
    if (!dirty.size || !current) return Promise.resolve();
    const body = pending();
    const ids = [...dirty];
    dirty = new Set();
    sending = api('/api/boards/change', body).then(() => { trouble = false; }, (err) => {
      if (!trouble) toast(err.message);
      trouble = true;
      for (const id of ids) dirty.add(id);
      saveTimer = setTimeout(flush, 4000);
    }).then(() => { sending = null; renderState(); });
    return sending.then(() => (dirty.size && !trouble ? flush() : undefined));
  }
  addEventListener('pagehide', () => {
    if (!current) return;
    commit();
    if (dirty.size) fetch('/api/boards/change', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(pending()) }).catch(() => {});
  });
  function travel(from, to, side) {
    stopEditing();
    const patch = from.pop();
    if (!patch) return;
    to.push(patch);
    for (const change of patch) {
      const [id] = change, value = change[side];
      if (!value) { items.delete(id); saved.delete(id); continue; }
      const next = JSON.parse(value), now = items.get(id);
      if (next.type === 'tweet' && now) { next.base = now.base; next.h = (next.w * next.base) / TWEET; } // a altura vem do X, não da pessoa
      items.set(id, next);
      saved.set(id, JSON.stringify(next));
    }
    queue(patch.map(([id]) => id));
    selected = new Set(patch.map(([id]) => id).filter((id) => items.has(id)));
    renderAll();
  }
  const goBack = () => travel(undo, redo, 1);
  const goForward = () => travel(redo, undo, 2);
  function renderState() {
    $('board-state').textContent = trouble ? t('Não salvou. Tentando de novo…') : dirty.size || sending ? t('Salvando…') : t('Salvo');
    $('board-undo').disabled = !undo.length;
    $('board-redo').disabled = !redo.length;
    $('board-hint').hidden = items.size > 0;
  }

  // ---------- desenhar os itens ----------
  const boxOf = (item) => ({ x: item.x, y: item.y, w: item.w, h: item.h, kind: item.type === 'shape' ? item.kind : null });
  const lines = () => [...items.values()].filter((i) => i.type === 'line');
  const endOf = (end) => { const item = end.id && items.get(end.id); return item ? { box: boxOf(item), side: end.side } : { x: end.x ?? 0, y: end.y ?? 0 }; };
  const top = () => Math.max(0, ...[...items.values()].map((i) => i.z)) + 1;
  function bounds(item) {
    if (item.type !== 'line') return boxOf(item);
    const points = shapes.get(item.id)?.points ?? [[0, 0]];
    return union(points.map(([x, y]) => ({ x, y, w: 0, h: 0 })));
  }

  const writable = (className) => { const node = el('div', { className: `txt ${className ?? ''}` }); node.dir = 'auto'; return node; };
  const BUILD = {
    tweet(node, item) {
      const post = get().posts.find((p) => p.id === item.post) ?? { id: item.post, author: item.copy.handle ? item.copy : null, text: item.copy.text, media: item.copy.media };
      const box = embedBox(post);
      box.classList.add('fallback');
      box.style.height = `${item.base}px`;
      node.append(el('div', { className: 'tweet-in' }, box), el('div', { className: 'shield' }));
    },
    note: (node) => node.append(writable()),
    text: (node) => node.append(writable()),
    shape: (node) => node.append(s('svg', {}, s('path')), writable()),
    frame: (node) => node.append(writable('title')),
    sticker: (node, item) => node.append(el('span', { textContent: item.emoji })),
    draw: (node) => node.append(s('svg', {}, s('path', { class: 'grab' }), s('path', { class: 'ink' }))),
    line: (node) => node.append(s('svg', {}, s('path', { class: 'grab' }), s('path', { class: 'ink' }), s('path', { class: 'head' }), s('path', { class: 'head' })), writable('label')),
    comment: (node) => node.append(icon('comment'), el('b')),
    chart() {},
    file(node, item) {
      const src = `/files/${item.file}`;
      node.dataset.kind = item.kind;
      const gone = () => node.replaceChildren(el('p', { className: 'lost', textContent: t('Não achei a cópia deste arquivo.') }));
      if (item.kind === 'image') return node.append(el('img', { src, alt: item.name, draggable: false, decoding: 'async', onerror: gone }));
      if (item.kind === 'video') return node.append(el('video', { src, preload: 'metadata', playsInline: true, onerror: gone }), el('div', { className: 'shield' }, el('i', { className: 'play' })));
      const ext = (/\.(\w+)$/.exec(item.name)?.[1] ?? '').toUpperCase();
      // A capa é a mesma que o Windows mostra na pasta. Sem ela, o PDF mostra a primeira página, e os outros só o tipo.
      const firstPage = () => (item.kind === 'pdf' && navigator.pdfViewerEnabled ? [el('iframe', { src: `${src}#toolbar=0&navpanes=0&view=FitH`, title: item.name, loading: 'lazy', tabIndex: -1 })] : []);
      const cover = el('div', { className: 'cover' }, el('b', { textContent: ext || t('Arquivo') }));
      cover.append(el('img', { src: `${src}/capa`, alt: '', draggable: false, onerror() { this.replaceWith(...firstPage()); } }));
      node.append(cover, el('div', { className: 'about' }, el('b', { textContent: item.name }), el('small', { textContent: sizeOf(item.size) })), el('div', { className: 'shield' }));
    },
  };
  const sizeOf = (bytes) => (bytes < 1e6 ? `${number(Math.max(1, Math.round(bytes / 1e3)))} KB` : `${number(Math.round(bytes / 1e5) / 10)} MB`);
  function write(node, item) {
    const text = node.querySelector('.txt');
    if (!text.isContentEditable && text.textContent !== (item.text ?? '')) text.textContent = item.text ?? '';
    return text;
  }
  /** A maior letra que ainda cabe na nota. */
  function fitNote(text, item) {
    const key = `${item.text}|${item.w}|${item.h}|${item.bold}`;
    if (text.fitted === key) return;
    text.fitted = key;
    const [w, h] = [item.w * 0.84, item.h * 0.82];
    let low = item.w * 0.045, high = item.w * 0.2;
    for (let i = 0; i < 7; i++) {
      const size = (low + high) / 2;
      text.style.fontSize = `${size}px`;
      if (text.scrollHeight <= h && text.scrollWidth <= w + 1) low = size; else high = size;
    }
    text.style.fontSize = `${low}px`;
  }
  const PAINT = {
    tweet(node, item) { node.firstChild.style.transform = `scale(${item.w / TWEET})`; },
    note(node, item) {
      node.style.setProperty('--face', item.color);
      node.style.color = ink(item.color);
      const text = write(node, item);
      text.style.fontWeight = item.bold ? 700 : 500;
      text.style.textAlign = item.align ?? 'center';
      fitNote(text, item);
    },
    chart(node, item) {
      // Refaz o desenho só quando algo dele mudou: mover não conta.
      const { x, y, z, h, ...rest } = item, key = JSON.stringify([rest, item.kind === 'table' ? 0 : h, locale()]);
      if (node.drawn === key) return;
      node.drawn = key;
      drawChart(node, item, { el, other: t('Outros') });
    },
    file(node, item) { node.style.setProperty('--k', item.w / FILE_WIDTH); },
    text(node, item) {
      const text = write(node, item);
      Object.assign(text.style, { fontSize: `${item.size}px`, color: item.color, fontWeight: item.bold ? 700 : 500, textAlign: item.align, width: item.free ? 'max-content' : `${item.w}px`, whiteSpace: item.free ? 'pre' : 'pre-wrap' });
      // O tamanho do texto é o que ele ocupa.
      const [w, h] = [item.free ? Math.max(8, text.offsetWidth) : item.w, text.offsetHeight];
      if (Math.abs(w - item.w) > 1) item.w = w;
      if (Math.abs(h - item.h) > 1) item.h = h;
      Object.assign(node.style, { width: `${item.w}px`, height: `${item.h}px` });
    },
    shape(node, item) {
      const path = node.querySelector('path');
      for (const [k, v] of Object.entries({ d: shapePath(item.kind, item.w, item.h), fill: item.fill, stroke: item.thick ? item.stroke : 'none', 'stroke-width': item.thick, 'stroke-dasharray': dashes(item.dash, item.thick) })) path.setAttribute(k, v);
      const text = write(node, item);
      node.dataset.kind = item.kind;
      node.classList.toggle('lead', Boolean(item.lead)); // blocos da IA: a primeira linha é o título
      Object.assign(text.style, { color: item.fill === 'none' ? '#ededee' : ink(item.fill), fontSize: `${item.size}px`, fontWeight: item.bold ? 700 : 500, textAlign: item.align ?? 'center' });
    },
    frame(node, item) {
      node.style.setProperty('--fill', item.fill);
      write(node, item);
    },
    sticker(node, item) { node.firstChild.style.fontSize = `${item.w * 0.8}px`; },
    draw(node, item) {
      const d = strokePath(item.points, item.w / item.w0, item.h / item.h0);
      for (const path of node.querySelectorAll('path')) path.setAttribute('d', d);
      const [grab, inked] = node.querySelectorAll('path');
      grab.setAttribute('stroke-width', item.thick + 12);
      for (const [k, v] of Object.entries({ stroke: item.color, 'stroke-width': item.thick, opacity: item.marker ? 0.4 : 1 })) inked.setAttribute(k, v);
    },
    line(node, item) {
      const [a, b] = connect(endOf(item.a), endOf(item.b));
      const boxes = [item.a, item.b].map((e) => endOf(e).box).filter(Boolean);
      const avoid = item.build && item.kind === 'elbow' ? [...items.values()].filter((i) => i.build === item.build && i.col !== undefined && i.id !== item.a.id && i.id !== item.b.id) : [];
      const path = route(item, a, b, boxes, avoid);
      shapes.set(item.id, path);
      const [grab, inked, start, end] = node.querySelectorAll('path');
      grab.setAttribute('d', path.d);
      grab.setAttribute('stroke-width', item.thick + 14);
      for (const [k, v] of Object.entries({ d: path.d, stroke: item.color, 'stroke-width': item.thick, 'stroke-dasharray': dashes(item.dash, item.thick) })) inked.setAttribute(k, v);
      for (const [p, kind, at] of [[start, item.start, path.start], [end, item.end, path.end]]) {
        const { d, fill } = head(kind, at, item.thick);
        for (const [k, v] of Object.entries({ d, fill: fill ? item.color : 'none', stroke: item.color, 'stroke-width': fill ? 1 : item.thick })) p.setAttribute(k, v);
      }
      const label = write(node, item);
      label.hidden = !item.text && !label.isContentEditable;
      Object.assign(label.style, { left: `${path.middle[0]}px`, top: `${path.middle[1]}px`, color: item.color === '#000000' ? '#ededee' : item.color, fontSize: `${item.size ?? 16}px` });
    },
    comment(node, item) {
      node.classList.toggle('done', Boolean(item.done));
      node.querySelector('b').textContent = item.messages.length || '';
      node.title = item.messages[0]?.text ?? '';
    },
  };
  function paint(item) {
    let node = nodes.get(item.id);
    if (!node) {
      node = el('div', { className: `it ${item.type}` });
      node.dataset.id = item.id;
      BUILD[item.type](node, item);
      nodes.set(item.id, node);
      world.append(node);
    }
    if (item.type !== 'line') Object.assign(node.style, { left: `${item.x}px`, top: `${item.y}px`, width: `${item.w}px`, height: `${item.h}px` });
    node.style.zIndex = item.type === 'frame' ? clamp(Math.round(item.z), 0, 90_000) : (ORDER[item.type] ?? 1) * 1_000_000 + Math.round(item.z);
    PAINT[item.type](node, item);
  }
  function paintLines(ids) {
    for (const line of lines()) if (!ids || ids.has(line.id) || ids.has(line.a.id) || ids.has(line.b.id)) paint(line);
  }
  const repaint = (list) => { for (const i of list) if (i.type !== 'line') paint(i); paintLines(new Set(list.map((i) => i.id))); };
  function renderAll() {
    for (const [id, node] of [...nodes]) if (!items.has(id)) { node.remove(); nodes.delete(id); shapes.delete(id); }
    for (const id of [...selected]) if (!items.has(id)) selected.delete(id);
    for (const item of items.values()) if (item.type !== 'line') paint(item);
    paintLines();
    renderSelection();
    renderState();
    wakeTweets();
    renderPicker();
  }

  // ---------- tweets de verdade ----------
  const embeds = createEmbeds((box) => {
    const id = box?.closest('.it')?.dataset.id;
    const item = items.get(id);
    if (!item || !box.offsetHeight || Math.abs(box.offsetHeight - item.base) < 2) return;
    const before = item.h;
    item.base = box.offsetHeight;
    item.h = (item.w * item.base) / TWEET;
    paint(item);
    if (item.build) settle(item, item.h - before);
    paintLines(new Set([id]));
    renderOverlay();
    if (!busy) commit(false);
  }, { onBoard: true });
  let tweetTimer;
  function wakeTweets() {
    clearTimeout(tweetTimer);
    tweetTimer = setTimeout(() => {
      if (!on) return embeds.only([]);
      const { width, height } = board.getBoundingClientRect();
      const margin = 400;
      const near = [...items.values()].filter((i) => i.type === 'tweet').map((i) => {
        const x = i.x * view.z + view.x, y = i.y * view.z + view.y, w = i.w * view.z, h = i.h * view.z;
        return { id: i.id, seen: x < width + margin && x + w > -margin && y < height + margin && y + h > -margin, far: Math.hypot(x + w / 2 - width / 2, y + h / 2 - height / 2) };
      }).filter((i) => i.seen).sort((a, b) => a.far - b.far).slice(0, LIVE_TWEETS);
      embeds.only(near.map((i) => nodes.get(i.id).querySelector('.embed')).filter((box) => !box.dataset.gone && (view.z >= FAR_ZOOM || box.querySelector('iframe'))));
    }, 160);
  }
  function setLive(id) {
    if (live === id) return;
    const [old, now] = [live, id].map((x) => nodes.get(x));
    old?.classList.remove('live');
    old?.querySelector('iframe.reader')?.remove();
    const film = old?.querySelector('video');
    if (film) { film.pause(); film.controls = false; }
    live = id;
    now?.classList.add('live');
    const item = items.get(id);
    if (item?.kind === 'pdf' && item.type === 'file') now.append(el('iframe', { className: 'reader', src: `/files/${item.file}`, title: item.name }));
    if (item?.kind === 'video') { const video = now.querySelector('video'); video.controls = true; video.play().catch(() => {}); }
  }

  // ---------- tela: mover e zoom ----------
  const at = (e) => { const r = board.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }; };
  const center = () => ({ x: (board.clientWidth / 2 - view.x) / view.z, y: (board.clientHeight / 2 - view.y) / view.z });
  let viewTimer;
  function applyView() {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    world.style.setProperty('--inv', 1 / view.z);
    let step = GRID * view.z;
    while (step < 14) step *= 4;
    board.style.backgroundSize = `${step}px ${step}px`;
    board.style.backgroundPosition = `${view.x}px ${view.y}px`;
    $('zoom-value').textContent = `${Math.round(view.z * 100)}%`;
    renderOverlay();
    placeThread();
    wakeTweets();
    if (!current) return;
    prefs.views[current.id] = view;
    clearTimeout(viewTimer);
    viewTimer = setTimeout(remember, 400);
  }
  function zoomTo(z, x = board.clientWidth / 2, y = board.clientHeight / 2) {
    const next = clamp(z, MIN_ZOOM, MAX_ZOOM), k = next / view.z;
    view = { x: x - (x - view.x) * k, y: y - (y - view.y) * k, z: next };
    applyView();
  }
  function fit(list = [...items.values()], most = 1) {
    const { clientWidth: w, clientHeight: h } = board;
    if (!list.length) { view = { x: w / 2, y: h / 2, z: 1 }; return applyView(); }
    const b = union(list.map(bounds));
    const z = clamp(Math.min((w - 200) / Math.max(b.w, 1), (h - FOOT - 140) / Math.max(b.h, 1)), MIN_ZOOM, most);
    view = { z, x: w / 2 - (b.x + b.w / 2) * z, y: (h - FOOT) / 2 - (b.y + b.h / 2) * z };
    applyView();
  }
  board.addEventListener('wheel', (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
    // Rodinha dá zoom, como no Miro. Shift com a rodinha, ou dois dedos para o lado, move a tela.
    if (!e.ctrlKey && (e.shiftKey || dx)) { view = { ...view, x: view.x - (dx || dy), y: view.y - (dx ? dy : 0) }; return applyView(); }
    const r = board.getBoundingClientRect();
    zoomTo(view.z * Math.exp(-dy * (e.ctrlKey && Math.abs(dy) < 40 ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  new ResizeObserver(() => { if (on && current) applyView(); }).observe(board);

  // ---------- seleção ----------
  const chosen = () => [...selected].map((id) => items.get(id)).filter(Boolean);
  const withGroup = (id) => { const group = items.get(id)?.group; return group ? [...items.values()].filter((i) => i.group === group).map((i) => i.id) : [id]; };
  function select(ids) {
    selected = new Set(ids);
    if (!selected.has(live)) setLive(null);
    renderSelection();
  }
  function renderSelection() {
    for (const [id, node] of nodes) node.classList.toggle('chosen', selected.has(id));
    renderBar();
    renderOverlay();
  }
  const screen = (b) => ({ x: b.x * view.z + view.x, y: b.y * view.z + view.y, w: b.w * view.z, h: b.h * view.z });
  let guides = [], area = null, target = null;
  function put(className, b, data = {}) {
    const node = el('div', { className });
    Object.assign(node.style, { left: `${b.x}px`, top: `${b.y}px`, ...(b.w === undefined ? {} : { width: `${b.w}px`, height: `${b.h}px` }) });
    Object.assign(node.dataset, data);
    return node;
  }
  const dotsOf = (item) => Object.keys(SIDES).map((side) => {
    const p = anchor(boxOf(item), side);
    return put('dot-end', { x: p.x * view.z + view.x + p.dir[0] * 18, y: p.y * view.z + view.y + p.dir[1] * 18 }, { dot: side, of: item.id });
  });
  const linkable = (item) => item && !['line', 'draw', 'comment', 'frame'].includes(item.type);
  function renderOverlay() {
    const out = [];
    const list = chosen();
    for (const item of list) if (item.type !== 'line' && (list.length > 1 || item.type !== 'comment')) out.push(put(item.locked ? 'outline locked' : 'outline', screen(bounds(item))));
    const free = list.filter((i) => !i.locked);
    const editing = Boolean(world.querySelector('[contenteditable]'));
    if (free.length && !busy) {
      if (free.length === 1 && free[0].type === 'line') {
        const path = shapes.get(free[0].id);
        for (const end of ['a', 'b']) { const [x, y] = path[end === 'a' ? 'start' : 'end'].at; out.push(put('dot-end line-end', { x: x * view.z + view.x, y: y * view.z + view.y }, { end })); }
      } else {
        const solid = free.filter((i) => i.type !== 'line' && i.type !== 'comment');
        if (solid.length) {
          const all = screen(union(solid.map(bounds)));
          if (solid.length > 1) out.push(put('outline group', all));
          const stretch = solid.length === 1 && !PROPORTIONAL.includes(solid[0].type);
          const sides = ['nw', 'ne', 'se', 'sw', ...(stretch ? ['n', 'e', 's', 'w'] : solid.length === 1 && solid[0].type === 'text' ? ['e', 'w'] : [])];
          for (const h of sides) out.push(put(`handle ${h}`, { x: all.x + (h.includes('w') ? 0 : h.includes('e') ? all.w : all.w / 2), y: all.y + (h.includes('n') ? 0 : h.includes('s') ? all.h : all.h / 2) }, { handle: h }));
          if (solid.length === 1 && list.length === 1 && linkable(solid[0]) && !editing) out.push(...dotsOf(solid[0]));
        }
      }
    }
    if (target && items.has(target)) out.push(put('outline target', screen(bounds(items.get(target)))));
    for (const g of guides) out.push(put('guide', g.x !== undefined ? { x: g.x * view.z + view.x, y: 0, w: 1, h: board.clientHeight } : { x: 0, y: g.y * view.z + view.y, w: board.clientWidth, h: 1 }));
    if (area) out.push(put('marquee', screen(area)));
    overlay.replaceChildren(...out);
    placeBar();
  }

  // ---------- arrastar ----------
  /** Acompanha o mouse até soltar. Um clique sem mexer não conta como arrasto. */
  function drag(e, { start, move, end, click, quiet }) {
    let moving = false, last = e;
    try { e.target.setPointerCapture(e.pointerId); } catch {} // sem isto, o movimento some quando o mouse entra na janelinha ou em um tweet
    const onMove = (ev) => {
      last = ev;
      if (!moving) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
        moving = true;
        if (!quiet) busy++;
        try { board.setPointerCapture(e.pointerId); } catch {}
        document.body.classList.add('boarding');
        start?.(e);
      }
      move?.(ev, at(ev));
    };
    const done = (ev) => {
      for (const name of ['pointermove', 'pointerup', 'pointercancel', 'blur']) removeEventListener(name, name === 'pointermove' ? onMove : done);
      if (ev.type === 'pointerup') last = ev;
      document.body.classList.remove('boarding');
      if (moving) { if (!quiet) busy--; end?.(last, at(last)); } else if (ev.type === 'pointerup') click?.(ev, at(ev));
    };
    addEventListener('pointermove', onMove);
    for (const name of ['pointerup', 'pointercancel', 'blur']) addEventListener(name, done);
  }
  function pan(e) {
    const from = { ...view };
    drag(e, { quiet: true, start: () => board.classList.add('panning'), move: (ev) => { view = { ...view, x: from.x + ev.clientX - e.clientX, y: from.y + ev.clientY - e.clientY }; applyView(); }, end: () => board.classList.remove('panning') });
  }
  /** O que vai junto quando os escolhidos se mexem: o conteúdo das molduras e os comentários colados neles. */
  function companions(list) {
    const all = new Set(list.map((i) => i.id));
    for (const frame of list.filter((i) => i.type === 'frame')) {
      for (const item of items.values()) {
        if (all.has(item.id) || item.locked) continue;
        const inside = item.type === 'line' ? [item.a, item.b].some((p) => !p.id) && [item.a, item.b].every((p) => p.id || holds(frame, p.x, p.y))
          : holds(frame, item.x + item.w / 2, item.y + item.h / 2) && (item.type !== 'frame' || item.w * item.h < frame.w * frame.h);
        if (inside) all.add(item.id);
      }
    }
    for (const item of items.values()) if (item.type === 'comment' && all.has(item.on)) all.add(item.id);
    return [...all].map((id) => items.get(id));
  }
  function snap(b, moving) {
    guides = [];
    const near = 6 / view.z;
    const seen = { x: -view.x / view.z, y: -view.y / view.z, w: board.clientWidth / view.z, h: board.clientHeight / view.z };
    const others = [...items.values()].filter((i) => !moving.has(i.id) && !['line', 'draw', 'comment'].includes(i.type) && hits(i, seen));
    const best = (axis, size) => {
      let found = null;
      for (const o of others) for (const theirs of [o[axis], o[axis] + o[size] / 2, o[axis] + o[size]]) for (const mine of [b[axis], b[axis] + b[size] / 2, b[axis] + b[size]]) {
        const by = theirs - mine;
        if (Math.abs(by) < near && (!found || Math.abs(by) < Math.abs(found.by))) found = { by, line: theirs };
      }
      if (found) guides.push({ [axis]: found.line });
      return found?.by ?? 0;
    };
    return [best('x', 'w'), best('y', 'h')];
  }
  function moveItems(e, click) {
    let list, from, box, ids;
    drag(e, {
      click,
      start(first) {
        if (first.altKey) { select(clone(chosen())); }
        list = companions(chosen().filter((i) => !i.locked));
        ids = new Set(list.map((i) => i.id));
        from = new Map(list.map((i) => [i.id, structuredClone(i)]));
        const solid = list.filter((i) => i.type !== 'line');
        box = solid.length ? union(solid.map(bounds)) : null;
        renderBar();
      },
      move(ev) {
        let dx = (ev.clientX - e.clientX) / view.z, dy = (ev.clientY - e.clientY) / view.z;
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        guides = [];
        if (box && !ev.ctrlKey) { const [sx, sy] = snap({ ...box, x: box.x + dx, y: box.y + dy }, ids); dx += sx; dy += sy; }
        for (const item of list) {
          const was = from.get(item.id);
          if (item.type === 'line') { for (const p of ['a', 'b']) if (!item[p].id) item[p] = { x: was[p].x + dx, y: was[p].y + dy }; } else { item.x = was.x + dx; item.y = was.y + dy; }
        }
        repaint(list);
        renderOverlay();
      },
      end() { guides = []; commit(); renderSelection(); wakeTweets(); },
    });
  }
  function resize(e, handle) {
    let list, from, box;
    const [hx, hy] = [handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0, handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0];
    drag(e, {
      start() {
        list = chosen().filter((i) => !i.locked && i.type !== 'comment');
        from = new Map(list.map((i) => [i.id, structuredClone(i)]));
        box = union(list.filter((i) => i.type !== 'line').map(bounds));
        renderBar();
      },
      move(ev) {
        const dx = ((ev.clientX - e.clientX) / view.z) * hx, dy = ((ev.clientY - e.clientY) / view.z) * hy;
        const wrap = list.length === 1 && list[0].type === 'text' && !hy; // puxar o texto pelo lado muda a largura, não a letra
        let kx = Math.max((box.w + dx) / box.w, 0.02), ky = Math.max((box.h + dy) / box.h, 0.02);
        if (!wrap && (list.length > 1 || ev.shiftKey || PROPORTIONAL.includes(list[0].type)) && hx && hy) kx = ky = Math.max(kx, ky);
        const least = 16 / Math.min(...[...from.values()].filter((i) => i.type !== 'line').flatMap((i) => [i.w, i.h]));
        kx = hx ? Math.max(kx, Math.min(1, least)) : 1;
        ky = hy ? Math.max(ky, Math.min(1, least)) : 1;
        const [ox, oy] = [hx < 0 ? box.x + box.w : box.x, hy < 0 ? box.y + box.h : box.y];
        const place = (p) => ({ x: ox + (p.x - ox) * kx, y: oy + (p.y - oy) * ky });
        for (const item of list) {
          const was = from.get(item.id);
          if (item.type === 'line') { for (const p of ['a', 'b']) if (!item[p].id) item[p] = place(was[p]); continue; }
          Object.assign(item, place(was), { w: was.w * kx, h: was.h * ky });
          if (item.type === 'text') { if (wrap) item.free = false; else item.size = was.size * kx; }
          if (item.type === 'tweet') item.h = (item.w * item.base) / TWEET;
        }
        repaint(list);
        renderOverlay();
      },
      end() { commit(); renderSelection(); wakeTweets(); },
    });
  }
  function marquee(e) {
    const start = at(e), before = e.shiftKey ? [...selected] : [];
    drag(e, {
      quiet: true,
      click: () => { if (!e.shiftKey) select([]); },
      move(ev, p) {
        area = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
        const found = [...items.values()].filter((i) => {
          if (i.locked || i.type === 'comment') return false;
          const b = bounds(i);
          return i.type === 'frame' ? b.x > area.x && b.y > area.y && b.x + b.w < area.x + area.w && b.y + b.h < area.y + area.h : hits(b.w && b.h ? b : { ...b, w: b.w || 1, h: b.h || 1 }, area);
        });
        select([...before, ...found.flatMap((i) => withGroup(i.id))]);
      },
      end() { area = null; renderSelection(); },
    });
  }

  // ---------- setas ----------
  const itemAt = (e, wanted) => {
    for (const node of document.elementsFromPoint(e.clientX, e.clientY)) {
      const item = items.get(node.closest('#world .it')?.dataset.id);
      if (item && wanted(item)) return item;
    }
    return null;
  };
  /** A ponta gruda no item embaixo do mouse. Perto do meio de um lado, fica nesse lado; senão escolhe sozinha. */
  function endAt(e, p, not) {
    const item = itemAt(e, (i) => linkable(i) && i.id !== not);
    target = item?.id ?? null;
    if (!item) return { x: p.x, y: p.y };
    const side = Object.keys(SIDES).find((k) => { const a = anchor(boxOf(item), k); return Math.hypot(a.x - p.x, a.y - p.y) * view.z < 20; });
    return side ? { id: item.id, side } : { id: item.id };
  }
  function pullLine(e, from, click) {
    let line;
    drag(e, {
      click,
      start() { line = { id: uid(), type: 'line', z: top(), text: '', ...prefs.line, a: from, b: { ...at(e) } }; items.set(line.id, line); select([]); },
      move(ev, p) { line.b = endAt(ev, p, line.a.id); paint(line); renderOverlay(); },
      end() { target = null; commit(); setTool('select'); select([line.id]); },
    });
  }
  function moveEnd(e, end) {
    const line = chosen()[0];
    drag(e, {
      move(ev, p) { line[end] = endAt(ev, p, line[end === 'a' ? 'b' : 'a'].id); paint(line); renderOverlay(); },
      end() { target = null; commit(); renderSelection(); },
    });
  }
  /** Clicar em uma bolinha cria o próximo passo do fluxo, já ligado. */
  function grow(item, side) {
    const [dx, dy] = SIDES[side];
    const same = ['note', 'shape'].includes(item.type);
    const next = same ? { ...structuredClone(item), text: '' } : { type: 'note', ...prefs.note, text: '', w: 200, h: 200 };
    delete next.group;
    Object.assign(next, { id: uid(), z: top(), x: item.x + item.w / 2 - next.w / 2 + dx * (item.w / 2 + next.w / 2 + 90), y: item.y + item.h / 2 - next.h / 2 + dy * (item.h / 2 + next.h / 2 + 90) });
    const taken = () => [...items.values()].some((i) => linkable(i) && hits(i, next));
    for (let i = 0; i < 40 && taken(); i++) { next.x += Math.abs(dy) * (next.w + 30); next.y += Math.abs(dx) * (next.h + 30); }
    const line = { id: uid(), type: 'line', z: top() + 1, text: '', ...prefs.line, a: { id: item.id, side }, b: { id: next.id } };
    items.set(next.id, next);
    items.set(line.id, line);
    paint(next);
    paint(line);
    commit();
    select([next.id]);
    edit(next.id);
  }

  // ---------- caneta ----------
  function draw(e) {
    const marker = drawing === 'marker', style = marker ? prefs.marker : prefs.pen;
    const path = s('path', { fill: 'none', stroke: style.color, 'stroke-width': style.thick, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: marker ? 0.4 : 1 });
    const svg = s('svg', { class: 'sketch' }, path);
    const start = at(e), points = [start.x, start.y];
    world.append(svg);
    path.setAttribute('d', strokePath(points));
    const finish = () => {
      svg.remove();
      const xs = points.filter((_, i) => i % 2 === 0), ys = points.filter((_, i) => i % 2);
      const x = Math.min(...xs), y = Math.min(...ys);
      const w = Math.max(1, Math.max(...xs) - x), h = Math.max(1, Math.max(...ys) - y);
      const item = { id: uid(), type: 'draw', z: top(), x, y, w, h, w0: w, h0: h, marker, ...style, points: points.map((v, i) => Math.round((v - (i % 2 ? y : x)) * 10) / 10) };
      items.set(item.id, item);
      paint(item);
      commit();
    };
    drag(e, {
      move(ev) {
        for (const one of ev.getCoalescedEvents?.() ?? [ev]) { const p = at(one); if (Math.hypot(p.x - points.at(-2), p.y - points.at(-1)) * view.z > 2) points.push(p.x, p.y); }
        path.setAttribute('d', strokePath(points));
      },
      end: finish,
      click: finish,
    });
  }
  function erase(e) {
    const rub = (ev) => { for (let item; (item = itemAt(ev, (i) => i.type === 'draw' && !i.locked));) { items.delete(item.id); nodes.get(item.id).remove(); nodes.delete(item.id); } };
    rub(e);
    drag(e, { move: rub, end: () => commit(), click: () => commit() });
  }

  // ---------- criar ----------
  function create(item, { write: open, keep } = {}) {
    Object.assign(item, { id: uid(), z: item.type === 'frame' ? Math.max(0, ...[...items.values()].filter((i) => i.type === 'frame').map((i) => i.z)) + 1 : top() });
    items.set(item.id, item);
    paint(item);
    if (!keep) setTool('select');
    select([item.id]);
    if (open) edit(item.id, true); else commit();
    renderState();
    return item;
  }
  const square = (p, w, h) => ({ x: p.x - w / 2, y: p.y - h / 2, w, h });
  /** Formas e molduras: arrastar define o tamanho, clicar usa o tamanho padrão. */
  function stretch(e, item, w, h) {
    const start = at(e);
    let made;
    drag(e, {
      start() { made = { ...item, id: uid(), z: top(), ...start, w: 1, h: 1 }; items.set(made.id, made); select([]); },
      move(ev, p) {
        let [mw, mh] = [Math.max(8, Math.abs(p.x - start.x)), Math.max(8, Math.abs(p.y - start.y))];
        if (ev.shiftKey) mw = mh = Math.max(mw, mh);
        Object.assign(made, { w: mw, h: mh, x: p.x < start.x ? start.x - mw : start.x, y: p.y < start.y ? start.y - mh : start.y });
        paint(made);
        renderOverlay();
      },
      end() { commit(); setTool('select'); select([made.id]); },
      click: () => create({ ...item, ...square(start, w, h) }, { write: item.type === 'shape' }),
    });
  }
  const tweetItem = (post) => {
    const base = Math.round(guessHeight(post, TWEET)), w = 360;
    return { id: uid(), type: 'tweet', post: post.id, copy: { name: post.author?.name ?? '', handle: post.author?.handle ?? '', text: (post.text ?? '').slice(0, 600), media: post.media ?? null }, base, w, h: (w * base) / TWEET };
  };
  function addTweet(post, p = center()) {
    const item = tweetItem(post);
    // Sem um lugar escolhido, não cai em cima do que já está lá.
    return create({ ...item, x: p.x - item.w / 2, y: p.y - Math.min(item.h / 2, 60) });
  }
  function freeSpot(w, h) {
    const c = center();
    const spot = { x: c.x - w / 2, y: c.y - h / 2, w, h };
    for (let i = 0; i < 60 && [...items.values()].some((o) => linkable(o) && hits(o, { x: spot.x - 30, y: spot.y - 30, w: w + 60, h: h + 60 })); i++) spot.x += 40;
    return { x: spot.x + w / 2, y: spot.y + Math.min(h / 2, 60) };
  }

  // ---------- escrever ----------
  let editing = null;
  function edit(id, fresh = false) {
    stopEditing();
    const item = items.get(id);
    if (!item || item.locked || !TYPED.includes(item.type)) return;
    const text = nodes.get(id).querySelector('.txt');
    busy++;
    text.hidden = false;
    text.contentEditable = 'plaintext-only';
    text.spellcheck = false;
    editing = { id, text };
    text.oninput = () => { item.text = text.innerText.replace(/\n$/, ''); paint(item); paintLines(new Set([id])); renderOverlay(); };
    text.onblur = () => stopEditing();
    text.focus();
    getSelection().selectAllChildren(text);
    if (!fresh && item.text) getSelection().collapseToEnd();
    renderSelection();
  }
  function stopEditing() {
    if (!editing) return;
    const { id, text } = editing;
    editing = null;
    busy--;
    text.oninput = text.onblur = null;
    text.removeAttribute('contenteditable');
    text.blur();
    text.scrollTop = 0;
    const item = items.get(id);
    if (item) {
      item.text = (item.text ?? '').trimEnd();
      if (item.type === 'text' && !item.text) items.delete(id); // texto vazio não fica no quadro
      if (items.has(id)) paint(item); else { nodes.get(id)?.remove(); nodes.delete(id); selected.delete(id); }
    }
    commit();
    renderSelection();
    renderState();
  }

  // ---------- comentários ----------
  let thread = null;
  function openThread(id) {
    closeThread();
    thread = id;
    renderThread();
    $('board-thread').querySelector('textarea')?.focus();
  }
  function closeThread() {
    if (!thread) return;
    const item = items.get(thread);
    thread = null;
    $('board-thread').hidden = true;
    if (item && !item.messages.length) { items.delete(item.id); renderAll(); } // aberto e deixado em branco
    commit();
  }
  function renderThread() {
    const item = items.get(thread), box = $('board-thread');
    if (!item) { box.hidden = true; return; }
    const area = el('textarea', { placeholder: item.messages.length ? t('Responder') : t('Escreva um comentário'), rows: 2, maxLength: 2000 });
    const send = () => {
      if (!area.value.trim()) return;
      item.messages.push({ text: area.value.trim(), at: Date.now() });
      paint(item);
      commit();
      renderThread();
      box.querySelector('textarea').focus();
    };
    area.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } if (e.key === 'Escape') { e.stopPropagation(); closeThread(); } };
    const button = (name, label, onclick) => { const b = el('button', { className: 'icon', title: label, onclick }, icon(name)); b.setAttribute('aria-label', label); return b; };
    const done = button('check', item.done ? t('Reabrir') : t('Resolver'), () => { item.done = !item.done; paint(item); commit(); if (item.done) closeThread(); else renderThread(); });
    done.setAttribute('aria-pressed', Boolean(item.done));
    box.replaceChildren(
      el('div', { className: 'thread-head' }, el('b', { textContent: t('Comentário') }), done,
        button('trash', t('Apagar'), () => { const { id } = item; closeThread(); if (items.has(id)) remove([id]); }), button('close', t('Fechar'), closeThread)),
      ...(item.messages.length ? [el('ul', {}, ...item.messages.map((m) => el('li', {}, el('time', { textContent: new Date(m.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) }), el('p', { textContent: m.text }))))] : []),
      area, el('button', { className: 'solid', textContent: t('Comentar'), onclick: send }));
    box.hidden = false;
    placeThread();
  }
  function placeThread() {
    const item = thread && items.get(thread), box = $('board-thread');
    if (!item || box.hidden) return;
    const p = screen(item);
    box.style.left = `${clamp(p.x + 40, 12, Math.max(12, board.clientWidth - box.offsetWidth - 12))}px`;
    box.style.top = `${clamp(p.y - 10, 12, Math.max(12, board.clientHeight - box.offsetHeight - 12))}px`;
  }

  // ---------- ações sobre os escolhidos ----------
  function remove(ids) {
    const gone = new Set(ids.filter((id) => !items.get(id)?.locked));
    if (!gone.size) return;
    for (const item of items.values()) if ((item.type === 'line' && (gone.has(item.a.id) || gone.has(item.b.id))) || (item.type === 'comment' && gone.has(item.on))) gone.add(item.id);
    for (const id of gone) items.delete(id);
    commit();
    renderAll();
  }
  /** Copia os itens. As setas entre eles continuam ligadas às cópias. */
  function clone(list, dx = 0, dy = 0) {
    const ids = new Map(list.map((i) => [i.id, uid()]));
    const groups = new Map();
    let z = top();
    const made = [...list].sort((a, b) => a.z - b.z).map((i) => {
      const item = { ...structuredClone(i), id: ids.get(i.id), z: i.type === 'frame' ? i.z : z++ };
      delete item.locked;
      for (const key of ['group', 'build']) if (item[key]) { if (!groups.has(item[key])) groups.set(item[key], uid()); item[key] = groups.get(item[key]); }
      if (item.on) item.on = ids.get(item.on) ?? null;
      if (item.type === 'line') {
        for (const [p, at0] of [['a', 'start'], ['b', 'end']]) {
          const [x, y] = shapes.get(i.id)?.[at0].at ?? i[p].spot ?? [i[p].x ?? 0, i[p].y ?? 0];
          item[p] = ids.has(i[p].id) ? { ...i[p], id: ids.get(i[p].id) } : { x: x + dx, y: y + dy };
        }
      } else { item.x += dx; item.y += dy; }
      return item;
    });
    for (const item of made) items.set(item.id, item);
    for (const item of made) if (item.type !== 'line') paint(item);
    for (const item of made) if (item.type === 'line') paint(item);
    return made.map((i) => i.id);
  }
  function duplicate() {
    const list = companions(chosen());
    if (!list.length) return;
    const ids = clone(list, 30, 30);
    commit();
    select(ids);
    wakeTweets();
  }
  function reorder(up) {
    const list = chosen().sort((a, b) => a.z - b.z);
    const all = [...items.values()].map((i) => i.z);
    let z = up ? Math.max(...all) + 1 : Math.min(...all) - list.length;
    for (const item of list) { item.z = z++; paint(item); }
    // As molduras têm uma faixa só delas, que não aceita número negativo.
    const low = Math.min(...[...items.values()].map((i) => i.z));
    if (low < 0) for (const item of items.values()) { item.z -= low; paint(item); }
    commit();
  }
  function group(join) {
    const id = join ? uid() : null;
    for (const item of chosen()) if (id) item.group = id; else delete item.group;
    commit();
    renderSelection();
  }
  function lock(value) { for (const item of chosen()) if (value) item.locked = true; else delete item.locked; commit(); renderSelection(); }
  /** Muda uma propriedade nos escolhidos e guarda como padrão do próximo. */
  function style(types, change, last = true) {
    const list = chosen().filter((i) => types.includes(i.type) && !i.locked);
    for (const item of list) {
      Object.assign(item, change);
      const kept = item.type === 'draw' ? (item.marker ? 'marker' : 'pen') : item.type;
      if (prefs[kept]) for (const key of Object.keys(change)) if (key in prefs[kept]) prefs[kept][key] = change[key];
    }
    repaint(list);
    renderOverlay();
    if (last) { remember(); commit(); }
  }

  // ---------- barrinha em cima do item escolhido ----------
  function placeBar() {
    if (bar.hidden) return;
    const list = chosen();
    if (!list.length) return;
    const b = screen(union(list.map(bounds)));
    const [w, h] = [bar.offsetWidth, bar.offsetHeight];
    const above = b.y - h - 34;
    const y = above > 58 ? above : Math.min(b.y + b.h + 34, board.clientHeight - h - 118);
    bar.style.left = `${clamp(b.x + b.w / 2 - w / 2, 76, Math.max(76, board.clientWidth - w - 12))}px`;
    bar.style.top = `${Math.max(58, y)}px`;
    if (!panel.hidden && panel.owner) placePanel();
  }
  function placePanel() {
    const r = panel.owner.getBoundingClientRect(), b = $('workspace').getBoundingClientRect();
    if (panel.side) { panel.style.left = `${r.right - b.left + 14}px`; panel.style.top = `${clamp(r.top - b.top - 8, 12, Math.max(12, b.height - panel.offsetHeight - 12))}px`; return; }
    const below = r.bottom - b.top + 10;
    panel.style.left = `${clamp(r.left - b.left + r.width / 2 - panel.offsetWidth / 2, 12, Math.max(12, b.width - panel.offsetWidth - 12))}px`;
    const roof = (panel.owner.closest('#ai-form') ?? panel.owner).getBoundingClientRect().top;
    panel.style.top = `${below + panel.offsetHeight < b.height - 8 ? below : roof - b.top - panel.offsetHeight - 10}px`;
  }
  new ResizeObserver(() => { if (panel.owner?.id === 'ai-add') placePanel(); }).observe($('ai-form'));
  function openPanel(owner, content, side = false) {
    if (!panel.hidden && panel.owner === owner) return closePanel();
    Object.assign(panel, { owner, side });
    panel.replaceChildren(...content());
    panel.hidden = false;
    placePanel();
  }
  function closePanel() { panel.hidden = true; panel.owner = null; }
  const choice = (content, label, pressed, onclick) => {
    const b = el('button', { className: 'choice', title: label, onclick }, content);
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', Boolean(pressed));
    return b;
  };
  const press = (row, node) => { for (const b of row.children) b.setAttribute('aria-pressed', b === node); };
  const row = (className, ...children) => el('div', { className: `row ${className}` }, ...children);
  function swatches(colors, now, pick) {
    const line = row('swatches', ...colors.map((color) => {
      const b = choice('', color === 'none' ? t('Sem cor') : color, color === now, () => { press(line, b); pick(color); });
      if (color === 'none') b.classList.add('none'); else b.style.background = color;
      return b;
    }));
    return line;
  }
  const sample = (item) => { // miniatura de uma linha
    const [a, b] = connect({ x: 5, y: item.kind === 'straight' ? 12 : 19 }, { x: 43, y: item.kind === 'straight' ? 12 : 5 });
    if (item.kind === 'elbow') { a.dir = [1, 0]; b.dir = [-1, 0]; }
    const line = { thick: 1.8, start: 'none', end: 'none', dash: 'solid', ...item };
    const path = route(line, a, b);
    const tips = ['start', 'end'].map((k) => { const { d, fill } = head(line[k], path[k], 0.4); return s('path', { d, fill: fill ? 'currentColor' : 'none', 'stroke-width': 1.6 }); });
    return s('svg', { viewBox: '0 0 48 24', class: 'sample' }, s('path', { d: path.d, 'stroke-width': line.thick, 'stroke-dasharray': dashes(line.dash, line.thick) }), ...tips);
  };
  const shapeIcon = (kind) => { const [w, h] = { pill: [22, 13], rect: [21, 16], round: [21, 16], bubble: [21, 19], arrow: [22, 18], parallelogram: [22, 14], hexagon: [22, 18] }[kind] ?? [20, 20]; return s('svg', { viewBox: `${(w - 26) / 2} ${(h - 26) / 2} 26 26` }, s('path', { d: shapePath(kind, w, h) })); };
  const options = (list, now, pick, art) => { const line = row('options', ...list.map(([value, label]) => { const b = choice(art(value), t(label), value === now, () => { press(line, b); pick(value); }); return b; })); return line; };
  function slider(value, min, max, change) {
    const out = el('output', { textContent: value });
    const input = el('input', { type: 'range', min, max, value: String(value) });
    input.value = value;
    input.setAttribute('aria-label', t('Grossura'));
    input.oninput = () => { out.textContent = input.value; change(Number(input.value), false); };
    input.onchange = () => change(Number(input.value), true);
    return el('label', { className: 'row slide' }, el('span', { textContent: t('Grossura') }), input, out);
  }
  const heading = (text) => el('p', { textContent: t(text) });

  function renderBar() {
    closePanel();
    const list = chosen();
    if (!list.length || busy || editing || (list.length === 1 && list[0].type === 'comment')) { bar.hidden = true; return; }
    const parts = [];
    const tool0 = (name, label, onclick) => { const b = el('button', { className: 'tool', title: t(label), onclick: () => onclick(b) }, typeof name === 'string' ? icon(name) : name); b.setAttribute('aria-label', t(label)); return b; };
    const split = () => { if (parts.length && parts.at(-1).className !== 'split') parts.push(el('i', { className: 'split' })); };
    if (list.every((i) => i.locked)) parts.push(tool0('lock', 'Destravar', () => lock(false)));
    else {
      const free = list.filter((i) => !i.locked);
      const types = new Set(free.map((i) => i.type));
      const only = types.size === 1 ? free[0].type : null;
      const [first] = free;
      const color = (label, value, colors, types0, key) => {
        const dot = el('i', { className: value === 'none' ? 'swatch-dot none' : 'swatch-dot' });
        if (value !== 'none') dot.style.background = value;
        if (key === 'stroke') dot.classList.add('ring');
        parts.push(tool0(dot, label, (b) => openPanel(b, () => [swatches(colors, first[key], (c) => { style(types0, { [key]: c }); dot.classList.toggle('none', c === 'none'); dot.style.background = c === 'none' ? '' : c; })])));
      };
      const thickness = (types0, max) => tool0('thick', 'Grossura', (b) => openPanel(b, () => [
        slider(first.thick, types0[0] === 'shape' ? 0 : 1, max, (thick, last) => style(types0, { thick }, last)),
        ...(types0[0] === 'draw' ? [] : [heading('Traço'), options(DASHES, first.dash, (dash) => style(types0, { dash }), (dash) => sample({ kind: 'straight', dash, thick: 2.4 }))])]));
      if (only === 'line') {
        const { kind, start, end } = first;
        parts.push(tool0(sample({ kind }), 'Tipo de linha', (b) => openPanel(b, () => [options(KINDS, first.kind, (v) => { style(['line'], { kind: v }); b.replaceChildren(sample({ kind: v })); }, (v) => sample({ kind: v }))])));
        parts.push(thickness(['line'], 20));
        for (const [side, label, value] of [['start', 'Ponta do começo', start], ['end', 'Ponta do fim', end]])
          parts.push(tool0(sample({ kind: 'straight', [side]: value }), label, (b) => openPanel(b, () => [options(HEADS, first[side], (v) => { style(['line'], { [side]: v }); b.replaceChildren(sample({ kind: 'straight', [side]: v })); }, (v) => sample({ kind: 'straight', [side]: v }))])));
        parts.push(tool0('swap', 'Inverter a seta', () => { for (const i of free) Object.assign(i, { a: i.b, b: i.a }); repaint(free); commit(); renderOverlay(); }));
        color('Cor', first.color, COLORS, ['line'], 'color');
        if (free.length === 1) parts.push(tool0('text', 'Escrever na seta', () => edit(first.id)));
      }
      if (only === 'shape') {
        parts.push(tool0(shapeIcon(first.kind), 'Trocar a forma', (b) => openPanel(b, () => [shapeGrid(first.kind, (kind) => { style(['shape'], { kind }); b.replaceChildren(shapeIcon(kind)); })])));
        color('Cor de dentro', first.fill, FILLS, ['shape'], 'fill');
        color('Cor da borda', first.stroke, COLORS, ['shape'], 'stroke');
        parts.push(thickness(['shape'], 16));
      }
      if (only === 'chart' && free.length === 1) {
        if (kindsFor(first).length) parts.push(tool0('chart', 'Trocar o tipo de gráfico', (b) => openPanel(b, () => [options(kindsFor(first), first.kind, (kind) => { if (kind !== 'table' && first.kind === 'table') first.h = 350; first.kind = kind; paint(first); commit(); renderOverlay(); }, (kind) => el('span', { textContent: t(kindsFor(first).find(([k]) => k === kind)[1]) }))])));
        parts.push(tool0('text', 'Editar os números', (b) => openPanel(b, () => {
          const area = el('textarea', { className: 'numbers', value: toText(first), spellcheck: false }), title = el('input', { type: 'search', value: first.title });
          title.setAttribute('aria-label', t('Título'));
          area.setAttribute('aria-label', t('Editar os números'));
          const save = el('button', { className: 'solid', textContent: t('Salvar'), onclick: () => {
            const data = fromText(first, area.value);
            if (!data) return toast('Não entendi. Escreva um item por linha, com ponto e vírgula antes de cada número.');
            Object.assign(first, data, { title: title.value.trim(), note: '' });
            if (!first.columns && !kindsFor(first).some(([k]) => k === first.kind)) first.kind = 'bars';
            paint(first);
            commit();
            closePanel();
            renderOverlay();
          } });
          return [title, el('p', { textContent: t('Um item por linha. Separe com ponto e vírgula.') }), area, save];
        })));
      }
      if (only === 'note') color('Cor', first.color, NOTE_COLORS, ['note'], 'color');
      if (only === 'text') color('Cor', first.color, COLORS, ['text'], 'color');
      if (only === 'draw') { color('Cor', first.color, COLORS, ['draw'], 'color'); parts.push(thickness(['draw'], 60)); }
      if (only === 'frame') { color('Cor de fundo', first.fill, FRAME_FILLS, ['frame'], 'fill'); if (free.length === 1) parts.push(tool0('text', 'Mudar o nome', () => edit(first.id))); }
      if (only && ['text', 'shape'].includes(only)) parts.push(tool0(el('b', { textContent: Math.round(first.size) }), 'Tamanho da letra', (b) => openPanel(b, () => {
        const line = row('options', ...TEXT_SIZES.map((size) => { const c = choice(String(size), String(size), size === Math.round(first.size), () => { press(line, c); style([only], { size }); b.firstChild.textContent = size; }); return c; }));
        return [line];
      })));
      if (only && ['text', 'shape', 'note'].includes(only)) {
        const bold = tool0('bold', 'Negrito', () => { const value = !first.bold; style([only], { bold: value }); bold.setAttribute('aria-pressed', value); });
        bold.setAttribute('aria-pressed', Boolean(first.bold));
        const align = first.align ?? 'center';
        const turn = { left: 'center', center: 'right', right: 'left' };
        parts.push(bold, tool0(`align-${align}`, 'Alinhar o texto', (b) => { const next = turn[first.align ?? 'center']; style([only], { align: next }); b.replaceChildren(icon(`align-${next}`)); }));
      }
      if (only === 'tweet' && free.length === 1) {
        parts.push(tool0('play', 'Usar o post (vídeo, links)', () => { setLive(first.id); bar.hidden = true; }));
        const open = el('a', { className: 'tool', title: t('Abrir no X'), target: '_blank', rel: 'noopener noreferrer', href: `https://x.com/${first.copy.handle || 'i'}/status/${first.post}` }, icon('out'));
        open.setAttribute('aria-label', t('Abrir no X'));
        parts.push(open);
      }
      if (only === 'file' && free.length === 1) {
        if (first.kind === 'video') parts.push(tool0('play', 'Tocar o vídeo', () => { setLive(first.id); bar.hidden = true; }));
        if (first.kind === 'pdf') parts.push(tool0('feed', 'Ler aqui mesmo', () => { setLive(first.id); bar.hidden = true; }));
        parts.push(tool0('out', 'Abrir fora do app', () => api('/api/files/open', { file: first.file }).catch((err) => toast(err.message))));
      }
      split();
      if (list.length > 1) { const joined = first.group && list.every((i) => i.group === first.group); parts.push(tool0(joined ? 'ungroup' : 'group', joined ? 'Desagrupar' : 'Agrupar', () => group(!joined))); }
      parts.push(tool0('front', 'Trazer para a frente', () => reorder(true)), tool0('behind', 'Mandar para trás', () => reorder(false)), tool0('unlock', 'Travar no lugar', () => lock(true)), tool0('copy', 'Duplicar', duplicate), tool0('trash', 'Apagar', () => remove([...selected])));
    }
    bar.replaceChildren(...parts);
    bar.hidden = false;
    placeBar();
  }
  const shapeGrid = (now, pick) => options(SHAPES.map((k) => [k, SHAPE_NAMES[k]]), now, pick, shapeIcon);

  // ---------- barra de ferramentas ----------
  const PANELS = {
    note: () => [swatches(NOTE_COLORS, prefs.note.color, (color) => { prefs.note.color = color; remember(); closePanel(); })],
    shape: () => [shapeGrid(prefs.shape.kind, (kind) => { prefs.shape.kind = kind; remember(); closePanel(); })],
    line: () => [options(KINDS, prefs.line.kind, (kind) => { prefs.line.kind = kind; remember(); closePanel(); }, (kind) => sample({ kind, end: 'triangle' })),
      heading('Pontas'), options([['none', 'Linha sem ponta'], ['one', 'Seta'], ['both', 'Seta dos dois lados']], prefs.line.start !== 'none' ? 'both' : prefs.line.end !== 'none' ? 'one' : 'none',
        (v) => { Object.assign(prefs.line, { start: v === 'both' ? 'triangle' : 'none', end: v === 'none' ? 'none' : 'triangle' }); remember(); }, (v) => sample({ kind: 'straight', start: v === 'both' ? 'triangle' : 'none', end: v === 'none' ? 'none' : 'triangle' })),
      slider(prefs.line.thick, 1, 20, (thick) => { prefs.line.thick = thick; remember(); })],
    pen: () => {
      const style0 = drawing === 'marker' ? prefs.marker : prefs.pen;
      const again = () => { const { owner } = panel; closePanel(); openPanel(owner, PANELS.pen, true); };
      return [options([['pen', 'Caneta'], ['marker', 'Marca-texto'], ['eraser', 'Borracha']], drawing, (v) => { drawing = v; again(); board.dataset.tool = v; }, (v) => icon(v)),
        ...(drawing === 'eraser' ? [el('p', { textContent: t('Passe por cima dos riscos para apagar.') })]
          : [swatches(COLORS, style0.color, (color) => { style0.color = color; remember(); }), slider(style0.thick, 1, 60, (thick) => { style0.thick = thick; remember(); })])];
    },
    sticker: () => { const grid = row('emojis', ...EMOJIS.map((emoji) => { const b = choice(emoji, emoji, emoji === sticker, () => { sticker = emoji; closePanel(); }); return b; })); return [grid]; },
  };
  function setTool(id) {
    if (id === 'file') return $('board-file').click();
    if (id !== 'select') { stopEditing(); if (selected.size) select([]); setLive(null); }
    tool = id;
    board.dataset.tool = id === 'pen' ? drawing : id;
    for (const b of $('board-tools').querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === id);
    if (panel.side) closePanel();
  }
  function renderTools() {
    $('board-tools').replaceChildren(...TOOLS.map((one) => {
      if (!one) return el('i', { className: 'split' });
      const label = t(one.label);
      const b = el('button', { className: 'tool', title: `${label} (${one.key})`, onclick: () => { const same = tool === one.id && !panel.hidden; if (tool !== 'pen' && drawing === 'eraser') drawing = 'pen'; setTool(one.id); if (PANELS[one.id] && !same) openPanel(b, PANELS[one.id], true); } }, icon(one.icon));
      b.dataset.tool = one.id;
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', tool === one.id);
      return b;
    }));
  }

  // ---------- mouse no quadro ----------
  board.addEventListener('pointerdown', (e) => {
    const typing = editing && e.target.closest('.txt') === editing.text;
    if (typing && !e.button) return; // clicando dentro do texto que está escrevendo
    if (e.target.closest('.it.live :is(iframe, video)')) return;
    closePanel();
    if (e.button === 1 || e.button === 2 || space || (tool === 'hand' && !e.button)) { e.preventDefault(); return pan(e); }
    if (e.button) return;
    e.preventDefault(); // não começa a selecionar texto da página
    stopEditing();
    document.activeElement?.blur?.();
    closeThread();
    const { handle, dot, of, end } = e.target.dataset;
    if (handle) return resize(e, handle);
    if (end) return moveEnd(e, end);
    if (dot) return pullLine(e, { id: of, side: dot }, () => grow(items.get(of), dot));
    const p = at(e);
    if (tool === 'note') return create({ type: 'note', text: '', ...prefs.note, ...square(p, 200, 200) }, { write: true });
    if (tool === 'text') return create({ type: 'text', text: '', free: true, ...prefs.text, x: p.x, y: p.y - prefs.text.size * 0.7, w: 8, h: 30 }, { write: true });
    if (tool === 'sticker') return create({ type: 'sticker', emoji: sticker, ...square(p, 96, 96) });
    if (tool === 'shape') return stretch(e, { type: 'shape', text: '', ...prefs.shape }, ['circle', 'diamond', 'star', 'triangle', 'hexagon'].includes(prefs.shape.kind) ? 160 : 190, ['circle', 'diamond', 'star', 'triangle', 'hexagon'].includes(prefs.shape.kind) ? 160 : 110);
    if (tool === 'frame') return stretch(e, { type: 'frame', text: t('Moldura {n}', { n: [...items.values()].filter((i) => i.type === 'frame').length + 1 }), ...prefs.frame }, 900, 600);
    if (tool === 'pen') return drawing === 'eraser' ? erase(e) : draw(e);
    if (tool === 'line') { const from = endAt(e, p); target = null; return pullLine(e, from); }
    if (tool === 'comment') {
      const on0 = itemAt(e, (i) => i.type !== 'comment' && i.type !== 'line');
      const item = { id: uid(), type: 'comment', z: top(), x: p.x, y: p.y, w: 0, h: 0, messages: [], on: on0?.id ?? null };
      items.set(item.id, item);
      paint(item);
      setTool('select');
      return openThread(item.id);
    }

    const id = e.target.closest('.it')?.dataset.id;
    const item = items.get(id);
    if (!item) { setLive(null); return marquee(e); }
    if (item.type === 'comment') { select([]); return item.locked ? openThread(id) : (select([id]), moveItems(e, () => { select([]); openThread(id); })); }
    const ids = withGroup(id);
    // Dentro de uma moldura, arrastar o fundo seleciona o que está nela. Pelo nome, ou já escolhida, ela se move.
    if (item.type === 'frame' && !selected.has(id) && !e.target.closest('.title')) { let moved = false; addEventListener('pointerup', (ev) => { moved = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 3; if (!moved) select(e.shiftKey ? [...selected, ...ids] : ids); }, { once: true }); return marquee(e); }
    if (e.shiftKey) return select(selected.has(id) ? [...selected].filter((x) => !ids.includes(x)) : [...selected, ...ids]);
    const already = selected.has(id);
    if (!already) select(ids);
    if (item.locked) return;
    moveItems(e, () => { if (already && selected.size > ids.length) select(ids); });
  });
  board.addEventListener('dblclick', (e) => {
    if (tool !== 'select') return;
    const item = itemAt(e, () => true);
    if (!item || item.locked || editing?.id === item.id) return;
    if (item.type === 'file' && ['image', 'other'].includes(item.kind)) return api('/api/files/open', { file: item.file }).catch((err) => toast(err.message));
    if (item.type === 'tweet' || item.type === 'file') { select([item.id]); setLive(item.id); bar.hidden = true; } else if (TYPED.includes(item.type) && (item.type !== 'frame' || e.target.closest('.title'))) { select([item.id]); edit(item.id); }
  });
  board.addEventListener('contextmenu', (e) => { if (!editing) e.preventDefault(); });
  board.addEventListener('auxclick', (e) => e.preventDefault());

  // ---------- teclado ----------
  const writing = () => { const a = document.activeElement; return a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && a.type !== 'range'; };
  const idle = () => on && current && !document.querySelector('dialog[open]');
  addEventListener('keydown', (e) => {
    if (!idle()) return;
    if (editing && e.key === 'Escape') { e.preventDefault(); return stopEditing(); }
    if (writing()) return;
    const ctrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    const run = (fn) => { e.preventDefault(); fn(); };
    if (e.code === 'Space') { if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur(); space = true; board.classList.add('spacing'); return e.preventDefault(); }
    if (busy) return;
    if (ctrl) {
      if (key === 'z') return run(e.shiftKey ? goForward : goBack);
      if (key === 'y') return run(goForward);
      if (key === 'd') return run(duplicate);
      if (key === 'a') return run(() => select([...items.values()].filter((i) => !i.locked && i.type !== 'comment').map((i) => i.id)));
      if (key === 'g' && selected.size > 1) return run(() => group(!e.shiftKey));
      if (key === 'g') return run(() => {});
      if (key === '0') return run(() => zoomTo(1));
      if (key === '=' || key === '+') return run(() => zoomTo(view.z * 1.25));
      if (key === '-') return run(() => zoomTo(view.z / 1.25));
      return;
    }
    if (e.key === 'Escape') return run(() => { closeThread(); closePanel(); setLive(null); if (tool !== 'select') setTool('select'); else select([]); });
    if (e.key === 'Delete' || e.key === 'Backspace') return run(() => remove([...selected]));
    if (e.key === 'Enter' && selected.size === 1 && !/^(BUTTON|A)$/.test(document.activeElement?.tagName)) return run(() => edit([...selected][0]));
    if (e.key === 'PageUp' || e.key === 'PageDown') return run(() => selected.size && reorder(e.key === 'PageUp'));
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) return run(() => {
      const list = companions(chosen().filter((i) => !i.locked)), by = e.shiftKey ? 20 : 2;
      for (const i of list) if (i.type === 'line') { for (const p of ['a', 'b']) if (!i[p].id) i[p] = { x: i[p].x + step[0] * by, y: i[p].y + step[1] * by }; } else { i.x += step[0] * by; i.y += step[1] * by; }
      repaint(list);
      renderOverlay();
      commit();
    });
    if (e.shiftKey && e.code === 'Digit1') return run(() => fit());
    if (e.altKey || e.shiftKey) return;
    if (key === '+' || key === '=') return run(() => zoomTo(view.z * 1.25));
    if (key === '-') return run(() => zoomTo(view.z / 1.25));
    if (key === 'e') return run(() => { drawing = 'eraser'; setTool('pen'); });
    const found = TOOLS.find((one) => one?.key.toLowerCase() === key);
    if (found) run(() => { if (found.id === 'pen' && drawing === 'eraser') drawing = 'pen'; setTool(found.id); });
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space') { space = false; board.classList.remove('spacing'); } });
  addEventListener('blur', () => { space = false; board.classList.remove('spacing'); });

  // ---------- copiar e colar ----------
  const MIME = 'application/x-bookmarks-board';
  let pasted = 0;
  const copy = (e) => {
    if (!idle() || writing() || !selected.size) return false;
    const list = companions(chosen()).map((i) => (i.type === 'line' ? { ...i, a: { ...i.a, spot: shapes.get(i.id).start.at }, b: { ...i.b, spot: shapes.get(i.id).end.at } } : i));
    e.clipboardData.setData(MIME, JSON.stringify(list));
    e.clipboardData.setData('text/plain', list.map((i) => (i.type === 'tweet' ? `https://x.com/${i.copy.handle || 'i'}/status/${i.post}` : i.text)).filter(Boolean).join('\n'));
    e.preventDefault();
    pasted = 0;
    return true;
  };
  addEventListener('copy', copy);
  addEventListener('cut', (e) => { if (copy(e)) remove([...selected]); });
  addEventListener('paste', (e) => {
    if (!idle() || writing()) return;
    e.preventDefault();
    const raw = e.clipboardData.getData(MIME);
    if (raw) {
      const list = JSON.parse(raw);
      const solid = list.filter((i) => i.type !== 'line');
      pasted++;
      // Fora da tela (ou vindo de outro quadro), cola no meio do que a pessoa está vendo.
      const b = solid.length ? union(solid) : null, c = center(), seen = b && hits(b, { x: -view.x / view.z, y: -view.y / view.z, w: board.clientWidth / view.z, h: board.clientHeight / view.z });
      const [dx, dy] = !b || seen ? [30 * pasted, 30 * pasted] : [c.x - b.x - b.w / 2, c.y - b.y - b.h / 2];
      for (const i of list) shapes.delete(i.id);
      const ids = clone(list, dx, dy);
      paintLines();
      commit();
      renderState();
      wakeTweets();
      return select(ids);
    }
    const text = e.clipboardData.getData('text/plain').trim().slice(0, 5000);
    if (!text) return addFiles([...e.clipboardData.files]);
    // Link de um post do X vira o post, mesmo que ele não esteja nos salvos.
    const found = [...text.matchAll(/(?:x|twitter)\.com\/(\w+)\/status\/(\d+)/g)];
    if (found.length) {
      for (const [, handle, id] of found.slice(0, 20)) {
        const post = get().posts.find((p) => p.id === id) ?? { id, author: { name: `@${handle}`, handle }, text: '', media: null };
        const { w, h } = tweetItem(post);
        addTweet(post, freeSpot(w, h));
      }
      return;
    }
    const spot = freeSpot(420, 60);
    create({ type: 'text', text, free: text.length < 60, ...prefs.text, x: spot.x - 210, y: spot.y - 30, w: 420, h: 60 });
  });

  // ---------- arquivos de fora ----------
  /** Copia os arquivos para dentro do app e põe um do lado do outro a partir do lugar pedido. */
  async function addFiles(list, p) {
    if (!list.length || !current) return;
    const where = current;
    toast(list.length > 1 ? t('Colocando {n} arquivos no quadro…', { n: list.length }) : t('Colocando o arquivo no quadro…'), undefined, undefined, 2500);
    const made = [];
    for (const file of list.slice(0, 40)) {
      try {
        const res = await fetch(`/api/files/add?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
        const kept = await res.json();
        if (!res.ok) throw new Error(kept.error);
        made.push({ type: 'file', ...kept, ...await dimensions(kept) });
      } catch (err) { toast(t('{name}: {error}', { name: file.name, error: t(err.message) }), undefined, undefined, 8000); }
    }
    if (!made.length || current !== where) return;
    stopEditing();
    const wide = made.reduce((sum, i) => sum + i.w + 30, -30);
    const spot = p ?? freeSpot(wide, made[0].h);
    let x = spot.x - (p && made.length > 1 ? made[0].w : wide) / 2;
    for (const item of made) {
      Object.assign(item, { id: uid(), z: top(), x, y: p ? p.y - item.h / 2 : spot.y - Math.min(made[0].h / 2, 60) });
      x += item.w + 30;
      items.set(item.id, item);
      paint(item);
    }
    commit();
    select(made.map((i) => i.id));
  }
  async function dimensions({ file, kind }) {
    if (kind === 'pdf') return { w: FILE_WIDTH, h: FILE_WIDTH * 1.3 };
    if (kind === 'other') return { w: FILE_WIDTH, h: FILE_WIDTH * 0.8 };
    const node = kind === 'image' ? new Image() : Object.assign(document.createElement('video'), { preload: 'metadata' });
    node.src = `/files/${file}`;
    await new Promise((resolve) => { node.onload = node.onloadedmetadata = node.onerror = resolve; });
    const [w, h] = [node.naturalWidth || node.videoWidth || 480, node.naturalHeight || node.videoHeight || 270];
    const k = Math.min(1, 480 / w, 640 / h);
    return { w: w * k, h: h * k };
  }
  $('board-file').onchange = (e) => { const list = [...e.target.files]; e.target.value = ''; addFiles(list); };
  const carriesFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  addEventListener('dragover', (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault(); // sem isto, soltar um arquivo fora do lugar trocaria a página por ele
    const over = idle() && Boolean(e.target.closest?.('#board'));
    e.dataTransfer.dropEffect = over ? 'copy' : 'none';
    board.classList.toggle('dropping', over);
  });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) board.classList.remove('dropping'); });
  addEventListener('drop', (e) => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    board.classList.remove('dropping');
    if (idle() && e.target.closest?.('#board')) addFiles([...e.dataTransfer.files], at(e));
  });

  // ---------- o que a IA monta ----------
  // Azul veio dos salvos; verde, da pesquisa na web; roxo e tracejado, a IA completou.
  const LOOK = { saved: { fill: '#15202b', stroke: '#6cb9ff', dash: 'solid' }, web: { fill: '#17261c', stroke: '#5fd38d', dash: 'solid' }, extra: { fill: '#251f33', stroke: '#c6a0ff', dash: 'dashed' } };
  const FROM = { salvos: 'Números dos seus salvos', web: 'Números da web', estimativa: 'Estimativa da IA, não são dados medidos', contado: 'Contado pelo app nos seus salvos' };
  /** Um gráfico ou uma tabela da IA, do tamanho que os dados pedem. A tabela acerta a altura ao ser desenhada. */
  function chartItem({ origin, ...chart }) {
    const count = chart.labels?.length ?? 0, many = chart.series?.length > 1 ? 30 : 0;
    const w = chart.columns ? clamp(chart.columns.length * 210, 420, 1080) : ['line', 'area', 'columns'].includes(chart.kind) ? clamp(count * 52, 520, 900) : 520;
    const h = chart.kind === 'bars' ? clamp(110 + many + count * Math.max(34, 22 * chart.series.length), 220, 900) : 350 + many;
    return { type: 'chart', ...chart, note: t(FROM[origin] ?? FROM.estimativa), w, h };
  }
  let ready = null; // montado enquanto a pessoa estava fora do Workspace
  async function buildPlan(plan, where) {
    if (!on) {
      ready = { plan, where };
      return toast(t('O quadro que você pediu ficou pronto.'), t('Abrir'), () => enter().catch((err) => toast(err.message)), 15_000);
    }
    if (where !== current && boards.includes(where)) await openBoard(where);
    stopEditing();
    setTool('select');
    const posts = new Map(get().posts.map((p) => [p.id, p]));
    const probe = el('div', { className: 'it shape lead' }, writable());
    Object.assign(probe.style, { width: `${COLUMN}px`, height: '3000px', visibility: 'hidden' });
    Object.assign(probe.firstChild.style, { fontSize: '16px', fontWeight: 500 });
    world.append(probe);
    const blocks = plan.blocks.map((b) => {
      const question = b.kind === 'decisao';
      const text = question ? b.title : [b.title, b.text, ...(b.sites?.length ? [t('Fonte: {name}', { name: b.sites.join(', ') })] : [])].filter(Boolean).join('\n');
      probe.dataset.kind = question ? 'diamond' : 'round';
      probe.firstChild.textContent = text;
      const h = question ? Math.max(170, probe.firstChild.offsetHeight + 110) : Math.max(84, probe.firstChild.offsetHeight + 40);
      const tweets = b.posts.slice(0, ['mapa', 'analise'].includes(plan.format) ? 1 : 2).map((id) => posts.get(id)).filter(Boolean).map((post) => { const item = tweetItem(post); return { ...item, w: COLUMN, h: (COLUMN * item.base) / TWEET }; });
      return { ...b, text, h, question, tweets };
    });
    probe.remove();
    const spots = blocks.length ? arrange(plan, blocks.map((b) => ({ h: b.h, posts: b.tweets.map((i) => i.h) }))) : { blocks: [], posts: [], heads: [], arrows: [], w: 0, h: 0 };
    const build = uid(), origin = (b) => (b.saved ? 'saved' : b.web ? 'web' : 'extra'), kinds = new Set(blocks.map(origin)), solid = [...items.values()].filter((i) => i.type !== 'comment');
    const PAD = 60;
    let z = top();
    const add = (item) => { Object.assign(item, { id: item.id ?? uid(), build, z: item.z ?? z++ }); items.set(item.id, item); return item; };
    // De cima para baixo: título, legenda, resposta, gráficos e por fim os blocos. A altura de cada texto só se sabe desenhando.
    const charts = (plan.charts ?? []).map((c) => { const item = add({ ...chartItem(c), x: 0, y: 0 }); paint(item); return item; });
    const inner = Math.max(spots.w, charts.length > 1 ? 1070 : 0, ...charts.map((c) => c.w), COLUMN * 2);
    const shelf = shelve(charts, inner);
    const write = (text, more, top) => { const item = add({ type: 'text', align: 'left', free: false, color: '#ededee', bold: false, x: 0, h: 30, ...more, text, y: top, w: Math.min(inner, more.wide ?? inner) }); delete item.wide; paint(item); return item; };
    const legend = blocks.length ? [...(kinds.size === 1 && kinds.has('saved') && (plan.charts ?? []).every((c) => ['salvos', 'contado'].includes(c.origin)) && !blocks.some((b) => b.sites?.length) ? [t('Tudo aqui veio dos seus salvos.')] : [...(kinds.has('saved') ? [t('Azul veio dos seus salvos.')] : []), ...(kinds.has('web') ? [t('Verde veio da web.')] : []), ...(kinds.has('extra') ? [t('Roxo a IA completou.')] : [])])] : [];
    let down = 34;
    const texts = [[plan.title, { size: 40, bold: true }, 14], [legend.join(' '), { size: 16, color: '#9aa5b1' }, 10], [plan.queries?.length ? t('Pesquisado no Google: {names}', { names: plan.queries.join(' · ') }) : '', { size: 14, color: '#7f8893', wide: 1000 }, 10], [plan.reply, { size: 22, wide: 1000 }, 10]]
      .filter(([text]) => text).map(([text, more, after]) => { const item = write(text, more, down); down += item.h + after; return item; });
    const HEADER = down + 26, blocksAt = HEADER + (shelf.h ? shelf.h + 50 : 0);
    const [w, h] = [inner + PAD * 2, blocksAt + spots.h + (spots.h ? PAD * 1.5 : PAD - 40)];
    const all = solid.length ? union(solid.map(bounds)) : null;
    const from = all ? { x: all.x + all.w + 160, y: all.y } : { x: -w / 2, y: -h / 2 };
    const [ox, oy] = [from.x + PAD, from.y + blocksAt];
    for (const item of texts) { item.x = ox; item.y += from.y; }
    charts.forEach((item, i) => { item.x = ox + shelf.spots[i].x; item.y = from.y + HEADER + shelf.spots[i].y; });
    const frame = add({ type: 'frame', text: plan.title, ...prefs.frame, fill: FRAME_FILLS[0], ...from, w, h, z: Math.max(0, ...[...items.values()].filter((i) => i.type === 'frame').map((i) => i.z)) + 1 });
    for (const head of spots.heads) add({ type: 'text', align: 'left', free: false, text: head.text, size: 24, color: '#ededee', bold: true, x: ox + head.x, y: oy, w: COLUMN, h: 32 });
    const made = blocks.map((b, i) => {
      const { x, y, col } = spots.blocks[i];
      const item = add({ type: 'shape', kind: b.question ? 'diamond' : 'round', ...LOOK[origin(b)], thick: ['inicio', 'fim'].includes(b.kind) ? 4 : 2, size: 16, bold: false, lead: !b.question, align: b.question ? 'center' : 'left', text: b.text, x: ox + x, y: oy + y, w: COLUMN, h: b.h, col });
      b.tweets.forEach((tweet, k) => add({ ...tweet, x: ox + spots.posts[i][k].x, y: oy + spots.posts[i][k].y, col }));
      return item;
    });
    for (const a of spots.arrows) add({ type: 'line', ...DEFAULTS.line, kind: plan.format === 'mapa' ? 'curve' : 'elbow', end: plan.format === 'mapa' ? 'none' : 'triangle', color: '#9aa5b1', text: a.text, a: { id: made[a.from].id, side: a.sides[0] }, b: { id: made[a.to].id, side: a.sides[1] } });
    renderAll();
    commit();
    select([]);
    glide([frame]);
    const used = blocks.reduce((sum, b) => sum + b.tweets.length, 0);
    toast(plan.note || (used && plan.format !== 'analise' ? t('Pronto! Montado com {n} dos seus salvos.', { n: used }) : t('Pronto!')), t('Desfazer'), () => { if (items.has(frame.id)) { remove([...items.values()].filter((i) => i.build === build).map((i) => i.id)); } }, 9000);
  }
  /** Um resumo, uma seção ou um autor solto no quadro: uma moldura com os posts dele, os mais recentes primeiro. */
  function addGroup({ kind, id, label }, p) {
    const { posts, folders } = get(), folder = kind === 'folder' && folders.find((f) => f.id === id);
    const all = posts.filter((x) => (folder ? folder.posts.includes(x.id) : kind === 'section' ? x.sections.includes(id) : x.author?.handle === id));
    if (!all.length) return toast('O que você escolheu não tem nenhum salvo dentro.');
    const some = all.slice(0, MOST_TOGETHER), build = uid(), PAD = 40, GAP = 30, columns = clamp(Math.ceil(Math.sqrt(some.length * 1.6)), 1, 7);
    let z = top();
    const add = (item) => { Object.assign(item, { id: item.id ?? uid(), build, z: item.z ?? z++ }); items.set(item.id, item); return item; };
    const wide = columns * COLUMN + (columns - 1) * GAP, from = { x: p.x - wide / 2 - PAD, y: p.y - 60 };
    const busyBoxes = [...items.values()].filter((i) => !['line', 'comment'].includes(i.type));
    const frame = add({ type: 'frame', text: label, fill: FRAME_FILLS[0], ...from, w: wide + PAD * 2, h: 200, z: Math.max(0, ...[...items.values()].filter((i) => i.type === 'frame').map((i) => i.z)) + 1 });
    let down = 32;
    for (const [text, size, bold, color] of [[label, 34, true, '#ededee'], [folder?.synopsis ?? '', 17, false, '#9aa5b1']]) if (text) { const item = add({ type: 'text', align: 'left', free: false, text, size, bold, color, x: from.x + PAD, y: from.y + down, w: wide, h: 30 }); paint(item); down += item.h + 10; }
    const next = new Array(columns).fill(from.y + down + 18);
    for (const post of some) {
      const item = tweetItem(post), col = next.indexOf(Math.min(...next));
      Object.assign(item, { w: COLUMN, h: (COLUMN * item.base) / TWEET, x: from.x + PAD + col * (COLUMN + GAP), y: next[col], col });
      add(item);
      next[col] += item.h + GAP;
    }
    frame.h = Math.max(...next) - from.y + 60;
    // Se cair em cima de algo, vai para o primeiro lugar livre à direita.
    let by = 0;
    for (let hit; (hit = busyBoxes.find((o) => hits(o, { x: frame.x + by - 40, y: frame.y - 40, w: frame.w + 80, h: frame.h + 80 })));) by = hit.x + hit.w + 60 - frame.x;
    if (by) for (const item of items.values()) if (item.build === build) item.x += by;
    renderAll();
    commit();
    select([]);
    glide([frame]);
    if (all.length > some.length) toast(t('Coloquei os {n} mais recentes de {total}.', { n: some.length, total: number(all.length) }));
  }
  /** Um post do quadro da IA carregou com outra altura: o que está embaixo dele, na mesma coluna, acompanha. */
  function settle(item, by) {
    if (!by || item.col === undefined) return;
    const mates = [...items.values()].filter((i) => i.build === item.build && i.col !== undefined);
    const under = mates.filter((i) => i.col === item.col && Math.abs(i.x - item.x) < 1 && i.y > item.y && !i.locked);
    for (const i of under) i.y += by;
    const frame = [...items.values()].find((i) => i.type === 'frame' && i.build === item.build);
    if (frame) { frame.h = Math.max(...mates.map((i) => i.y + i.h)) + 90 - frame.y; under.push(frame); }
    repaint(under);
  }
  /** Leva a tela até os itens, deslizando. */
  function glide(list) {
    const old = { ...view };
    fit(list);
    const next = { ...view };
    const start = performance.now(), mark = glide.now = {};
    const step = (now) => {
      if (glide.now !== mark) return;
      const k = Math.min(1, (now - start) / 600), e = 1 - (1 - k) ** 3;
      view = { x: old.x + (next.x - old.x) * e, y: old.y + (next.y - old.y) * e, z: old.z + (next.z - old.z) * e };
      applyView();
      if (k < 1) requestAnimationFrame(step);
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    view = old;
    applyView();
    requestAnimationFrame(step);
  }
  for (const name of ['pointerdown', 'wheel']) board.addEventListener(name, () => { glide.now = null; }, { capture: true, passive: true });

  // ---------- quadros ----------
  const toMap = (b) => ({ ...b, items: new Map(Object.entries(b.items)) });
  async function load() { boards ??= (await api('/api/boards')).boards.map(toMap); return boards; }
  async function newBoard(name, from) {
    if (from) await flush();
    const b = toMap((await api('/api/boards/add', { name, from })).board);
    boards.push(b);
    return b;
  }
  async function openBoard(b) {
    if (current === b) return;
    stopEditing();
    closeThread();
    await flush();
    if (dirty.size) return toast(t('Não salvou. Tentando de novo…'));
    setLive(null);
    embeds.only([]);
    for (const node of nodes.values()) node.remove();
    current = b;
    items = b.items;
    saved = new Map([...items].map(([id, i]) => [id, JSON.stringify(i)]));
    nodes = new Map();
    shapes = new Map();
    selected = new Set();
    undo = [];
    redo = [];
    prefs.board = b.id;
    remember();
    setTool('select');
    renderAll();
    commit(false); // a letra pode ter medidas um pouco diferentes neste computador
    $('board-name').value = b.name;
    if (prefs.views[b.id]) { view = { ...prefs.views[b.id] }; applyView(); } else fit();
    renderBoards();
  }
  function renderBoards() {
    if (!boards) return;
    $('boards-total').textContent = `(${boards.length})`;
    const act = (name, label, onclick) => { const b = el('button', { className: 'icon', title: label, onclick }, icon(name)); b.setAttribute('aria-label', label); return b; };
    const guard = (fn) => async () => { try { await fn(); } catch (err) { toast(err.message); } };
    $('boards').replaceChildren(...boards.map((b) => {
      const line = el('div', { className: 'board-row' },
        el('button', { className: 'board-open', title: b.name, onclick: guard(() => openBoard(b)) }, el('span', { textContent: b.name }), el('span', { className: 'count', textContent: countOf(b) })),
        act('pen', t('Mudar o nome'), () => {
          const input = el('input', { className: 'board-edit', value: b.name, maxLength: 60 });
          input.setAttribute('aria-label', t('Nome do quadro'));
          line.replaceChildren(input);
          editName(input, () => b, renderBoards);
          input.select();
        }),
        act('copy', t('Duplicar'), guard(async () => openBoard(await newBoard(t('{name} (cópia)', { name: b.name }).slice(0, 60), b.id)))),
        act('trash', t('Apagar'), guard(() => removeBoard(b))));
      line.setAttribute('aria-current', b === current);
      return line;
    }), el('button', { className: 'chip add', textContent: t('+ Novo quadro'), onclick: guard(async () => {
      const name = await ask(t('Nome do novo quadro'), t('Quadro {n}', { n: boards.length + 1 }));
      if (name) await openBoard(await newBoard(name));
    }) }));
  }
  const search = (query) => findInBoards(boards.map((b) => ({ id: b.id, name: b.name, items: [...b.items.values()] })), query);
  /** Abre o quadro já no item achado. */
  async function openAt(id, item) {
    await enter();
    const b = boards.find((x) => x.id === id);
    if (!b) return;
    await openBoard(b);
    const found = items.get(item);
    if (!found) return fit();
    select([item]);
    fit([found]);
    if (found.type === 'comment') openThread(item);
  }
  let boardTimer;
  function renderFound() {
    const query = $('board-search').value.trim(), box = $('board-found');
    box.hidden = !query;
    $('boards').hidden = Boolean(query);
    if (!query || !boards) return;
    const hits = search(query);
    box.replaceChildren(...hits.map((hit) => el('button', { onclick: () => openAt(hit.board, hit.item).catch((err) => toast(err.message)) }, el('span', { textContent: hit.text || hit.name }), ...(hit.text ? [el('small', { textContent: hit.name })] : []))),
      ...(hits.length ? [] : [el('p', { textContent: t('Nada escrito nos quadros com essas palavras.') })]));
  }
  $('board-search').oninput = () => { clearTimeout(boardTimer); boardTimer = setTimeout(renderFound, 150); };
  /** Escreve o nome ali mesmo: Enter ou clicar fora salva, Esc desiste. */
  function editName(input, which, after) {
    input.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { e.stopPropagation(); input.value = which().name; input.blur(); }
    };
    input.onblur = async () => {
      const b = which(), name = input.value.trim().slice(0, 60);
      if (b && name && name !== b.name) {
        const old = b.name;
        b.name = name;
        try { await api('/api/boards/rename', { id: b.id, name }); } catch (err) { b.name = old; toast(err.message); }
      }
      if (current) $('board-name').value = current.name;
      after?.();
    };
  }
  async function removeBoard(b) {
    if (b === current) { stopEditing(); closeThread(); await flush(); }
    await api('/api/boards/remove', { id: b.id });
    boards = boards.filter((x) => x !== b);
    if (b === current) { dirty = new Set(); await openBoard(boards[0] ?? await newBoard(t('Quadro {n}', { n: 1 }))); }
    renderBoards();
    toast(t('Quadro apagado.'), t('Desfazer'), async () => {
      try { const back = toMap((await api('/api/boards/restore', { id: b.id })).board); boards.push(back); await openBoard(back); } catch (err) { toast(err.message); }
    }, 8000);
  }
  editName($('board-name'), () => current, renderBoards);
  $('board-name').onfocus = (e) => e.target.select();

  // ---------- os salvos, na barra da esquerda ----------
  const STEP = 40;
  let shown = STEP;
  function renderPicker() {
    if (!on || !get()) return;
    const { posts, sections } = get();
    const pick = $('picker-section');
    const options0 = [['all', t('Todas as seções')], ['favorites', t('Favoritos')], ['refs', t('Referências')], ...sections.map((x) => [x.id, x.name])];
    if (pick.dataset.key !== JSON.stringify(options0)) {
      const now = pick.value || 'all';
      pick.dataset.key = JSON.stringify(options0);
      pick.replaceChildren(...options0.map(([value, label]) => el('option', { value, textContent: label })));
      pick.value = options0.some(([value]) => value === now) ? now : 'all';
    }
    const names = new Map(sections.map((x) => [x.id, x.name]));
    const words = plain($('picker-search').value).split(/\s+/).filter(Boolean);
    const found = posts.filter((p) => (pick.value === 'all' || (pick.value === 'favorites' ? p.favorite : pick.value === 'refs' ? p.ref ?? (p.art || (p.media && sections.some((x) => x.visual && p.sections.includes(x.id)))) : p.sections.includes(pick.value))))
      .filter((p) => { if (!words.length) return true; const text = plain([p.text, p.summary, p.author?.name, p.author?.handle, ...p.sections.map((x) => names.get(x)), ...(p.notes ?? []).map((n) => n.text)].join(' ')); return words.every((w) => text.includes(w)); });
    const here = new Set([...items.values()].filter((i) => i.type === 'tweet').map((i) => i.post));
    $('picker-total').textContent = `(${number(found.length)})`;
    $('picker').replaceChildren(...found.slice(0, shown).map((p) => {
      const node = el('div', { className: 'pick', role: 'button', tabIndex: 0, title: t('Arraste para o quadro, ou clique para colocar no meio') },
        el('b', {}, el('span', { textContent: p.author?.name ?? t('Post do X') }), ...(p.media ? [icon(p.media === 'video' ? 'play' : 'image')] : []), ...(here.has(p.id) ? [icon('check')] : [])),
        el('p', { textContent: p.summary || p.text }));
      node.classList.toggle('here', here.has(p.id));
      node.dataset.id = p.id;
      return node;
    }), ...(found.length > shown ? [el('button', { className: 'chip add', textContent: t('Mostrar mais'), onclick: () => { shown += STEP; renderPicker(); } })] : []),
    ...(found.length ? [] : [el('p', { className: 'none', textContent: t('Nenhum post encontrado com esses filtros.') })]));
  }
  function markPicked() {
    const here = [...items.values()].filter((i) => i.type === 'tweet').map((i) => i.post).sort().join();
    if (here !== markPicked.last) { markPicked.last = here; renderPicker(); }
  }
  let pickTimer;
  $('picker-search').oninput = () => { clearTimeout(pickTimer); pickTimer = setTimeout(() => { shown = STEP; renderPicker(); }, 150); };
  $('picker-section').onchange = () => { shown = STEP; renderPicker(); };
  const placeInMiddle = (post) => { const { w, h } = tweetItem(post); addTweet(post, freeSpot(w, h)); };
  $('picker').addEventListener('keydown', (e) => { const post = get().posts.find((p) => p.id === e.target.dataset.id); if (post && e.key === 'Enter') { e.preventDefault(); placeInMiddle(post); } });
  $('picker').addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.pick');
    const post = card && get().posts.find((p) => p.id === card.dataset.id);
    if (!post || e.button || !current) return;
    let ghost;
    const over = (ev) => { const r = board.getBoundingClientRect(); return ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom; };
    drag(e, {
      quiet: true,
      start() {
        ghost = el('div', { className: 'ghost-post' }, el('b', { textContent: post.author?.name ?? t('Post do X') }), el('span', { textContent: post.summary || post.text }));
        document.body.append(ghost);
        document.body.classList.add('carrying');
        document.body.classList.remove('menu-open');
      },
      move(ev) { ghost.style.transform = `translate(${ev.clientX - 115}px, ${ev.clientY - 24}px)`; ghost.style.opacity = over(ev) ? 1 : 0.75; assistant.glow(assistant.catches(ev)); },
      end(ev, p) {
        ghost.remove();
        assistant.glow(false);
        document.body.classList.remove('carrying');
        if (assistant.catches(ev)) assistant.take({ kind: 'post', id: post.id, label: `${post.author?.name ?? t('Post do X')}: ${post.summary || post.text}`.slice(0, 80) }); else if (over(ev)) addTweet(post, p);
      },
      click: () => { document.body.classList.remove('menu-open'); placeInMiddle(post); },
    });
  });

  /** Manda um post do feed para um quadro, sem sair do feed: entra depois do que já está lá. */
  async function send(post, b) {
    if (b === current) stopEditing();
    const solid = [...b.items.values()].filter((i) => !['line', 'comment'].includes(i.type));
    const item = tweetItem(post);
    if (solid.length) {
      const all = union(solid);
      const last = solid.filter((i) => i.type === 'tweet').sort((x, y) => x.z - y.z).at(-1);
      const under = last && { x: last.x, y: last.y + last.h + 40, w: item.w, h: item.h };
      const fits = under && under.y - all.y < 1400 && !solid.some((i) => i.type !== 'frame' && hits(i, under));
      Object.assign(item, fits ? { x: under.x, y: under.y } : { x: all.x + all.w + 60, y: all.y });
    } else Object.assign(item, { x: -item.w / 2, y: -item.h / 2 });
    item.z = Math.max(0, ...[...b.items.values()].map((i) => i.z)) + 1;
    b.items.set(item.id, item);
    if (b === current) { paint(item); commit(); renderState(); } else {
      try { await api('/api/boards/change', { id: b.id, set: [item] }); } catch (err) { b.items.delete(item.id); throw err; }
    }
    renderBoards();
    toast(t('Foi para o quadro {name}', { name: b.name }), t('Abrir'), async () => {
      try { await enter(); await openBoard(b); select([item.id]); fit([item]); } catch (err) { toast(err.message); }
    }, 6000);
  }

  // ---------- janelinha do Bookmarks ----------
  // É o próprio app, aberto por cima do quadro. Um post arrastado para fora dela cai no quadro.
  const MIN_WINDOW = [360, 320];
  const popup = $('popup');
  let frame = null, carried = null, full = false;
  function windowBox(b) {
    const { clientWidth: W, clientHeight: H } = $('workspace');
    const w = clamp(b.w, Math.min(MIN_WINDOW[0], W - 24), W - 24), h = clamp(b.h, Math.min(MIN_WINDOW[1], H - 24), H - 24);
    return { w, h, x: clamp(b.x, 12, W - w - 12), y: clamp(b.y, 12, H - h - 12) };
  }
  function placeWindow(b, keep = true) {
    if (full) return b; // maximizada: ocupa o quadro todo, em style.css
    const now = windowBox(b);
    Object.assign(popup.style, { left: `${now.x}px`, top: `${now.y}px`, width: `${now.w}px`, height: `${now.h}px` });
    if (keep) { prefs.window = now; remember(); }
    return now;
  }
  /** Maximiza ou volta ao tamanho de antes. */
  function maximize(value) {
    full = value;
    popup.classList.toggle('full', full);
    const button = $('popup-max'), label = full ? t('Voltar ao tamanho de antes') : t('Maximizar');
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('use').setAttribute('href', full ? '#i-restore' : '#i-maximize');
    if (!full) placeWindow(prefs.window ?? windowSize(), false);
  }
  /** Do lugar da janela até o botãozinho do canto, ou de volta. */
  function fly(open) {
    const p = popup.getBoundingClientRect(), b = $('popup-tab').getBoundingClientRect();
    const small = { transform: `translate(${b.left + b.width / 2 - p.left - p.width / 2}px, ${b.top + b.height / 2 - p.top - p.height / 2}px) scale(.12)`, opacity: 0 }, normal = { transform: 'none', opacity: 1 };
    return popup.animate(open ? [small, normal] : [normal, small], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' }).finished.catch(() => {});
  }
  async function minimize() {
    $('popup-tab').hidden = false;
    await fly(false);
    keepPlace();
    popup.hidden = true; // continua carregada, para voltar onde estava
  }
  function restore() {
    popup.hidden = false;
    if (prefs.window) placeWindow(prefs.window, false);
    fly(true);
    $('popup-tab').hidden = true;
    backToPlace();
  }
  // Escondida, a página da janelinha perde a rolagem.
  let place = 0;
  const keepPlace = () => { if (frame && !popup.hidden) place = frame.contentWindow.scrollY; };
  const backToPlace = () => { if (frame && !popup.hidden) requestAnimationFrame(() => frame?.contentWindow.scrollTo(0, place)); };
  const windowSize = () => prefs.window ?? { w: Math.min(820, board.clientWidth * 0.72), h: Math.min(680, board.clientHeight * 0.8) };
  function openWindow(x, y) {
    const { w, h } = windowSize();
    if (!$('popup-tab').hidden && x === undefined) return restore();
    const fresh = popup.hidden;
    popup.hidden = false;
    $('popup-tab').hidden = true;
    maximize(false);
    placeWindow({ w, h, x: x ?? prefs.window?.x ?? board.clientWidth - w - 24, y: y ?? prefs.window?.y ?? 24 });
    if (!frame) {
      frame = el('iframe', { src: '/?janela', title: 'Bookmarks' });
      popup.querySelector('.popup-body').append(frame);
    }
    closePanel();
    if (fresh) popup.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
  $('popup-min').onclick = minimize;
  $('popup-tab').onclick = restore;
  $('popup-max').onclick = () => maximize(!full);
  $('popup-close').onclick = () => { popup.hidden = true; frame?.remove(); frame = null; dropCarried(); };
  popup.querySelector('.popup-head').ondblclick = (e) => { if (!e.target.closest('button')) maximize(!full); };
  $('open-window').onclick = () => { document.body.classList.remove('menu-open'); if (popup.hidden) openWindow(); };
  popup.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button')) return;
    const from = { x: popup.offsetLeft, y: popup.offsetTop, w: popup.offsetWidth, h: popup.offsetHeight }, side = e.target.dataset.size;
    if (!side && !e.target.closest('.popup-head')) return;
    e.preventDefault();
    drag(e, { quiet: true, start() {
      if (!full) return;
      // Puxar a janela maximizada volta ela ao tamanho de antes, embaixo do mouse.
      const r = $('workspace').getBoundingClientRect(), k = (e.clientX - r.left) / r.width;
      maximize(false);
      Object.assign(from, { w: popup.offsetWidth, h: popup.offsetHeight, x: e.clientX - r.left - popup.offsetWidth * k, y: 0 });
    }, move(ev) {
      const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
      if (!side) return placeWindow({ ...from, x: from.x + dx, y: from.y + dy }, false);
      const b = { ...from };
      if (side.includes('e')) b.w = clamp(from.w + dx, MIN_WINDOW[0], $('workspace').clientWidth - from.x - 12);
      if (side.includes('s')) b.h = clamp(from.h + dy, MIN_WINDOW[1], $('workspace').clientHeight - from.y - 12);
      if (side.includes('w')) { b.w = clamp(from.w - dx, MIN_WINDOW[0], from.x + from.w - 12); b.x = from.x + from.w - b.w; }
      if (side.includes('n')) { b.h = clamp(from.h - dy, MIN_WINDOW[1], from.y + from.h - 12); b.y = from.y + from.h - b.h; }
      placeWindow(b, false);
    }, end: () => placeWindow({ x: popup.offsetLeft, y: popup.offsetTop, w: popup.offsetWidth, h: popup.offsetHeight }) });
  });
  new ResizeObserver(() => { if (on && !popup.hidden && prefs.window) placeWindow(prefs.window, false); }).observe($('workspace'));
  /** Puxando a chave "Bookmarks": a janela vai junto com o mouse, pequena na barra e do tamanho real em cima do quadro. */
  function grabWindow(e) {
    let ghost;
    const { w, h } = windowSize();
    const inside = (ev) => ev.clientX > board.getBoundingClientRect().left;
    drag(e, {
      quiet: true,
      start() {
        ghost = el('div', { className: 'popup-ghost' }, el('div', { className: 'popup-head' }, icon('bookmark'), el('b', { textContent: 'Bookmarks' })));
        Object.assign(ghost.style, { width: `${w}px`, height: `${h}px` });
        document.body.append(ghost);
      },
      move(ev) {
        Object.assign(ghost.style, { left: `${ev.clientX - w / 2}px`, top: `${ev.clientY - 20}px` });
        ghost.classList.toggle('over', inside(ev));
      },
      end(ev) {
        ghost.remove();
        if (ev.type !== 'pointerup' && ev.type !== 'pointermove') return;
        if (!inside(ev)) return;
        const r = $('workspace').getBoundingClientRect();
        document.body.classList.remove('menu-open');
        openWindow(ev.clientX - w / 2 - r.left, ev.clientY - 20 - r.top);
      },
    });
  }
  /** Do lugar do mouse dentro da janelinha para o lugar dele na tela. */
  let pulled = null, inBar = false;
  const outOfWindow = (x, y) => {
    const f = frame.getBoundingClientRect(), p = popup.getBoundingClientRect();
    const at0 = { clientX: f.left + x, clientY: f.top + y };
    // Maximizada não tem "fora": basta puxar o post um pouco, e a janela fica transparente para mostrar o quadro.
    if (full) return { ...at0, out: !inBar && Math.hypot(x - pulled.x, y - pulled.y) > 70 };
    return { ...at0, out: at0.clientX < p.left || at0.clientX > p.right || at0.clientY < p.top || at0.clientY > p.bottom };
  };
  const onBoard = (p) => { const r = board.getBoundingClientRect(); return p.clientX > r.left && p.clientX < r.right && p.clientY > r.top && p.clientY < r.bottom; };
  function dropCarried() { carried?.remove(); carried = null; popup.classList.remove('faded'); assistant.glow(false); }
  window.bookmarksHost = {
    feed,
    nudge,
    // thing: { kind, id, label, under, post }. Um post, um resumo, uma seção ou um autor.
    over(thing, x, y, onSections) {
      pulled ??= { x, y };
      inBar = onSections;
      const p = outOfWindow(x, y);
      if (!p.out) { dropCarried(); return false; }
      if (!carried) {
        carried = el('div', { className: 'ghost-post' }, el('b', { textContent: thing.label }), el('span', { textContent: thing.under }));
        document.body.append(carried);
        popup.classList.add('faded');
      }
      carried.style.transform = `translate(${p.clientX - 115}px, ${p.clientY - 24}px)`;
      carried.style.opacity = onBoard(p) ? 1 : 0.6;
      assistant.glow(assistant.catches(p));
      return true;
    },
    drop(thing, x, y, commit) {
      pulled ??= { x, y };
      const p = outOfWindow(x, y);
      pulled = null;
      dropCarried();
      if (!p.out) return false;
      if (commit && assistant.catches(p)) { window.focus(); assistant.take({ kind: thing.kind, id: thing.id, label: thing.post ? `${thing.label}: ${thing.under}`.slice(0, 80) : thing.label }); } else if (commit && current && onBoard(p)) { stopEditing(); if (thing.post) addTweet(thing.post, at(p)); else addGroup(thing, at(p)); window.focus(); }
      return true;
    },
    place(post) { if (!current) return; stopEditing(); placeInMiddle(post); toast(t('Foi para o quadro {name}', { name: current.name })); },
  };

  // ---------- botões fixos ----------
  $('zoom-in').onclick = () => zoomTo(view.z * 1.25);
  $('zoom-out').onclick = () => zoomTo(view.z / 1.25);
  $('zoom-value').onclick = () => zoomTo(1);
  $('zoom-fit').onclick = () => fit();
  $('board-undo').onclick = goBack;
  $('board-redo').onclick = goForward;
  $('board-help').onclick = (e) => openPanel(e.currentTarget, () => [el('dl', {}, ...[
    ['Rodinha do mouse', 'Zoom'], ['Espaço ou botão direito', 'Mover a tela'], ['Shift', 'Escolher vários'], ['Alt e arrastar', 'Duplicar'],
    ['Ctrl D', 'Duplicar'], ['Ctrl Z / Ctrl Y', 'Desfazer e refazer'], ['Ctrl C / Ctrl V', 'Copiar e colar. Link de um post do X vira o post'], ['Ctrl G', 'Agrupar'],
    ['Dois cliques', 'Escrever, usar o post ou abrir o arquivo'], ['Arrastar um arquivo', 'Colocar imagem, vídeo ou PDF no quadro'], ['Clique na bolinha azul', 'Criar o próximo passo, já ligado'], ['Shift 1', 'Ver o quadro inteiro'], ['Delete', 'Apagar'],
  ].flatMap(([key, what]) => [el('dt', { textContent: t(key) }), el('dd', { textContent: t(what) })]))]);
  document.addEventListener('pointerdown', (e) => { if (on && !panel.hidden && !e.target.closest('#board-panel, #board-tools, #board-bar, #board-help, #ai-add')) closePanel(); });
  const assistant = createAsk({ get, el, icon, api, toast, plain, number, prefs, remember, openPanel, closePanel, here: () => current, build: buildPlan });

  new ResizeObserver(() => document.body.style.setProperty('--ai', `${$('ai').offsetHeight}px`)).observe($('ai')); // os avisos ficam acima da barra

  return {
    boards: load,
    openAt,
    async find(query) { await load(); return search(query); },
    /** Grava o que falta e para de gravar: a tela vai ser recarregada com outros dados. */
    async finish() { if (current) { stopEditing(); closeThread(); await flush(); } },
    /** Vai para o Workspace e já pede um quadro com estes posts. */
    async compose(text, posts) { await enter(); assistant.start(text, posts.slice(0, 20).map((p) => ({ kind: 'post', id: p.id, label: `${p.author?.name ?? t('Post do X')}: ${p.summary || p.text}`.slice(0, 80) }))); },
    newBoard,
    grabWindow,
    keepPlace,
    /** Avisa a janelinha que algo mudou no app. */
    nudge: () => frame?.contentWindow?.bookmarksNudge?.(),
    send,
    /** Entra ou sai do Workspace. */
    async show(value) {
      on = value;
      if (!on) { assistant.leave(); closePanel(); stopEditing(); closeThread(); setLive(null); select([]); embeds.only([]); flush(); return; }
      renderTools();
      await load();
      if (!on) return;
      backToPlace();
      if (!current) await openBoard(boards.find((b) => b.id === prefs.board) ?? boards[0] ?? await newBoard(t('Quadro {n}', { n: 1 })));
      else { applyView(); renderAll(); }
      renderBoards();
      assistant.refresh();
      if (ready) { const { plan, where } = ready; ready = null; await buildPlan(plan, where); }
    },
    /** Os salvos mudaram: atualiza a lista da esquerda. */
    sync: () => { renderPicker(); if (on) assistant.sync(); },
    /** A língua mudou. */
    refresh() { frame?.contentWindow.location.reload(); if (!on) return; renderTools(); renderBoards(); renderPicker(); renderState(); renderBar(); closeThread(); assistant.refresh(); },
  };
}
