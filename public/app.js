import { createEmbeds, knownHeight } from '/embeds.js';
import { t, locale, language, setLanguage, LANGS } from '/i18n.js';
import { VERSIONS } from '/versions.js';
import { createWorkspace } from '/workspace.js';
import { leave, flip, swap, rise, makeSortable, makeDraggable } from '/motion.js';

const $ = (id) => document.getElementById(id);
const BATCH = 12;
const MIN_COLUMN = 250;  // o embed do X não fica bom mais estreito que isso
const GOOD_COLUMN = 320; // largura confortável, usada enquanto a pessoa não escolhe
const MAX_COLUMNS = 6;
const TABS = [['recent', 'Recentes'], ['oldest', 'Antigos'], ['discover', 'Descobrir'], ['folders', 'Resumos'], ['rescue', 'Revisitar'], ['refs', 'Referências'], ['favorites', 'Favoritos']];
const COLORS = ['#ffd166', '#5fd38d', '#6cb9ff', '#ff8fa3', '#c6a0ff', '#ffb27a']; // um por status, na ordem da lista
const PALETTE = ['#ffd166', '#ffb27a', '#ff6b6b', '#ff8fa3', '#f78fe0', '#c6a0ff', '#6cb9ff', '#4dd4c6', '#5fd38d', '#b8e05a', '#9aa5b1']; // cores que a pessoa pode escolher
const AUTHORS_STEP = 30; // quantos autores a barra mostra de cada vez
const statusColor = (s, i) => s.color ?? COLORS[i % COLORS.length];

// Esta mesma página também abre como uma janelinha por cima do quadro, no Workspace. "host" é o app em volta dela.
const host = (() => { try { return window.parent !== window ? window.parent.bookmarksHost ?? null : null; } catch { return null; } })();
if (host) document.body.classList.add('in-window');
const VISUAL = host ? 'visual-janela' : 'visual';
const kept = (key) => { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } };
const saved = host ? { ...kept('visual'), columns: null, ...kept(VISUAL) } : kept(VISUAL);
const ui = {
  view: saved.view === 'feed' ? 'feed' : 'gallery',
  columns: saved.columns ?? null,
  sort: ['custom', 'asc'].includes(saved.sort) ? saved.sort : 'desc',
  authorSort: ['asc', 'name'].includes(saved.authorSort) ? saved.authorSort : 'desc',
  authorsShown: AUTHORS_STEP,
  tab: 'recent', section: 'all', author: null, status: null, folder: null, seed: Math.random(), notes: false, media: 'all',
  mode: 'feed', // ou 'workspace'
  refSeed: Number(localStorage.getItem('refSeed')) || Math.random(), // a ordem das Referências, que só muda ao clicar de novo na aba
};
const inFolders = () => ui.tab === 'folders' && !ui.folder; // a aba Resumos com as pastas fechadas
const remember = () => localStorage.setItem(VISUAL, JSON.stringify({ view: ui.view, columns: ui.columns, sort: ui.sort, authorSort: ui.authorSort }));
let state = null;
let list = [];         // entradas da grade: um post, ou uma conversa com vários salvos
let placed = 0;        // quantas já estão na grade
let columns = [];
let cards = new Map(); // chave da entrada -> cartão
const similar = { text: '', ids: [] }; // resultado da busca por assunto
const answer = { query: '', text: '', ids: [], waiting: false }; // a última pergunta respondida pela IA

const plain = (s) => (s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const number = (n) => n.toLocaleString(locale());
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
};
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// ---------- comunicação com o app local ----------
async function api(path, body, signal) {
  const res = await fetch(path, body && { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const other = () => (host ? host.nudge : workspace.nudge)(); // avisa a janelinha, ou o app em volta dela, que algo mudou
async function act(path, body) {
  try { update(await api(path, body)); other(); return true; } catch (err) { toast(err.message); return false; }
}
function update(next) {
  const first = !state;
  const fresh = Boolean(next.posts);
  if (state && !state.connected && next.connected && next.hasGemini) $('setup').close(); // acabou de entrar pelo navegador
  state = { ...next, posts: next.posts ?? state.posts };
  state.statuses = state.statuses.map((s) => ({ ...s, name: t(s.name) })); // os que vêm com o app têm tradução pronta
  if (!['all', 'none'].includes(ui.section) && !state.sections.some((s) => s.id === ui.section)) ui.section = 'all';
  if (ui.status && !state.statuses.some((s) => s.id === ui.status)) ui.status = null;
  renderStatus();
  renderCheck();
  if (!fresh) return;
  renderSidebar();
  if (first) { renderHeader(); show(); } else refreshList();
  workspace.sync();
}

// ---------- barra lateral ----------
function chip(label, count, active, onclick, key) {
  const node = el('button', { className: 'chip', onclick }, el('span', { textContent: label }), el('span', { className: 'count', textContent: number(count) }));
  node.setAttribute('aria-pressed', active);
  if (key) node.dataset.key = key;
  return node;
}
function dot(color) {
  const node = el('i', { className: 'dot' });
  node.style.background = color;
  return node;
}
function renderSidebar() {
  if (sortable.active()) return;
  const bySection = new Map();
  const byAuthor = new Map();
  const byStatus = {};
  let none = 0;
  for (const p of state.posts) {
    if (!p.sections.length) none++;
    if (p.status) byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
    for (const s of p.sections) bySection.set(s, (bySection.get(s) ?? 0) + 1);
    if (p.author) {
      const entry = byAuthor.get(p.author.handle) ?? { ...p.author, count: 0 };
      entry.count++;
      byAuthor.set(p.author.handle, entry);
    }
  }
  const only = (filter) => () => { Object.assign(ui, { section: 'all', author: null, status: null }, filter, { folder: null });
    if (ui.tab === 'rescue' || (ui.tab === 'folders' && (ui.author || ui.status || ui.section === 'none'))) ui.tab = 'recent';
    changed();
  };
  const total = (s) => bySection.get(s.id) ?? 0;
  const sections = [...state.sections];
  if (ui.sort === 'desc') sections.sort((a, b) => total(b) - total(a));
  if (ui.sort === 'asc') sections.sort((a, b) => total(a) - total(b));
  $('sections').replaceChildren(
    chip(t('Todos'), state.posts.length, ui.section === 'all' && !ui.author && !ui.status, only({})),
    ...sections.map((s) => {
      const node = chip(s.name, total(s), ui.section === s.id, only({ section: s.id }), s.id);
      node.classList.add('drag');
      return node;
    }),
    ...(none ? [chip(t('Sem seção'), none, ui.section === 'none', only({ section: 'none' }), 'none')] : []),
    el('button', { className: 'chip add', textContent: t('+ Nova'), onclick: addSection }));
  $('sections-total').textContent = `(${state.sections.length})`;
  for (const b of $('sort').children) b.setAttribute('aria-pressed', b.dataset.sort === ui.sort);

  $('statuses').replaceChildren(...state.statuses.map((s, i) => {
    const { id, name } = s;
    const node = chip(name, byStatus[id] ?? 0, ui.status === id, only({ status: ui.status === id ? null : id }));
    node.prepend(dot(statusColor(s, i)));
    return node;
  }));
  $('statuses-total').textContent = `(${state.statuses.length})`;

  // Troca letras enfeitadas pelas normais e pula os símbolos do começo, senão esses nomes viriam antes do A.
  const spelled = new Map([...byAuthor.values()].map((a) => [a, /[0-9\p{Script=Latin}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Hangul}\p{Script=Cyrillic}].*/su.exec(a.name.normalize('NFKC'))?.[0] ?? a.handle]));
  const { compare } = new Intl.Collator(locale(), { sensitivity: 'base', numeric: true });
  const byName = (a, b) => compare(spelled.get(a), spelled.get(b));
  const authors = [...byAuthor.values()].sort({ desc: (a, b) => b.count - a.count || byName(a, b), asc: (a, b) => a.count - b.count || byName(a, b), name: byName }[ui.authorSort]);
  for (const b of $('author-sort').children) b.setAttribute('aria-pressed', b.dataset.sort === ui.authorSort);
  const shown = authors.slice(0, ui.authorsShown);
  const chosen = authors.find((a) => a.handle === ui.author);
  if (chosen && !shown.includes(chosen)) shown.unshift(chosen); // o que está filtrando fica sempre à vista
  const rest = authors.length - ui.authorsShown;
  $('authors-total').textContent = `(${number(authors.length)})`;
  $('authors').replaceChildren(...shown.map((a) =>
    chip(a.name, a.count, ui.author === a.handle, only({ author: ui.author === a.handle ? null : a.handle }), a.handle)),
  ...(rest > 0 ? [el('button', { className: 'chip add', textContent: t('Mostrar mais'), title: t('Faltam {n}', { n: number(rest) }), onclick: () => { ui.authorsShown += AUTHORS_STEP * 2; renderSidebar(); } })] : []));
}
// Na janelinha do Workspace nada muda de ordem: segurar uma seção, um autor ou uma pasta leva para o quadro ou para a IA.
const still = { active: () => false };
const sortable = host ? still : makeSortable($('sections'), '.drag', (keys) => {
  ui.sort = 'custom';
  remember();
  state.sections.sort((a, b) => keys.indexOf(a.id) - keys.indexOf(b.id));
  renderSidebar();
  act('/api/sections/order', { ids: keys });
});

const postThing = (post) => ({ kind: 'post', id: post.id, post, label: post.author?.name ?? t('Post do X'), under: post.summary || post.text });
/** O que vai no mouse quando se puxa um resumo, uma seção ou um autor para fora da janelinha. */
function pullOut(kind, id) {
  const count = (test) => t('{n} salvos', { n: number(state.posts.filter(test).length) });
  const folder = kind === 'folder' && state.folders.find((f) => f.id === id), section = kind === 'section' && state.sections.find((s) => s.id === id);
  const author = kind === 'author' && state.posts.find((p) => p.author?.handle === id)?.author;
  if (!folder && !section && !author) return null;
  const thing = folder ? { kind, id, label: folder.title, under: folder.synopsis } : section ? { kind, id, label: section.name, under: count((p) => p.sections.includes(id)) } : { kind, id, label: author.name, under: count((p) => p.author?.handle === id) };
  return {
    thing, end() {},
    ghost: el('div', { className: 'ghost-post' }, el('b', { textContent: thing.label }), el('span', { textContent: thing.under })),
    outside: (x, y) => host.over(thing, x, y, Boolean(document.elementFromPoint(x, y)?.closest('#sidebar'))),
    release: (x, y, commit) => host.drop(thing, x, y, commit),
  };
}
if (host) for (const [list, kind, handle] of [['sections', 'section', '.drag'], ['authors', 'author', '.chip:not(.add)']])
  makeDraggable($(list), { handle, target: () => null, scroller: $('sections').closest('.side-scroll'), start: (node) => pullOut(kind, node.dataset.key), has: () => false, drop() {} });

// Segurar um post e soltar em uma seção: ele entra nela e continua nas que já tinha.
// Na janelinha, dá para pegar o post por qualquer lugar e levar para o quadro.
makeDraggable($('grid'), {
  handle: host ? '.under, .bar, .embed, .folder' : '.under, .bar',
  target: (x, y, item) => (item?.thing ? null : document.elementFromPoint(x, y)?.closest('#sections .drag') ?? null),
  scroller: $('sections').closest('.side-scroll'),
  start(handle) {
    if (handle.matches('.folder')) return pullOut('folder', handle.dataset.key);
    const { id } = handle.dataset;
    const post = state.posts.find((p) => p.id === id);
    if (!post) return null;
    const head = document.querySelector('.box .head > [aria-expanded]');
    if (!host && head.getAttribute('aria-expanded') !== 'true') head.click();
    // Em tela estreita a barra fica escondida: abre só durante o arrasto.
    const opened = !host && getComputedStyle($('open-menu')).display !== 'none' && !document.body.classList.contains('menu-open');
    if (opened) document.body.classList.add('menu-open');
    return {
      post,
      ghost: el('div', { className: 'ghost-post' }, el('b', { textContent: post.author?.name ?? 'Post' }), el('span', { textContent: post.summary || post.text || t('Post sem texto') })),
      end: () => opened && document.body.classList.remove('menu-open'),
      ...(host && { outside: (x, y) => host.over(postThing(post), x, y, Boolean(document.elementFromPoint(x, y)?.closest('#sidebar'))), release: (x, y, commit) => host.drop(postThing(post), x, y, commit) }),
    };
  },
  has: ({ post }, chip) => post.sections.includes(chip.dataset.key),
  async drop({ post }, chip) {
    const section = state.sections.find((s) => s.id === chip.dataset.key);
    const before = state.posts.find((p) => p.id === post.id)?.sections;
    if (!section || !before) return;
    if (before.includes(section.id)) { toast(t('Já está em {name}', { name: section.name })); return; }
    if (!await act('/api/posts/sections', { id: post.id, sections: [...before, section.id] })) return;
    const node = [...$('sections').children].find((n) => n.dataset.key === section.id);
    node?.animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    toast(t('Também está em {name}', { name: section.name }), t('Desfazer'), () => act('/api/posts/sections', { id: post.id, sections: before }));
  },
});

function renderUpdate() {
  const { update } = state;
  $('update').hidden = !update;
  if (!update) return;
  const busy = ['downloading', 'installing'].includes(update.status);
  $('update-later').hidden = busy;
  $('update-now').querySelector('span').textContent = {
    available: t('Atualizar'),
    downloading: t('Baixando… {n}%', { n: update.percent }),
    installing: t('Instalando, já volto…'),
    failed: t('Não deu certo. Tentar de novo'),
  }[update.status];
  $('update-now').title = t('Versão {n}', { n: update.version });
  $('update-now').disabled = busy;
  $('update-now').style.setProperty('--done', `${update.status === 'installing' ? 100 : update.status === 'downloading' ? update.percent : 0}%`);
}
$('update-later').onclick = async () => {
  try { await api('/api/update/later', {}); state.update = null; await $('update').animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 200, easing: 'ease-in' }).finished; renderUpdate(); } catch (err) { toast(err.message); }
};
async function updateNow() {
  try { state.update = (await api('/api/update', {})).update; renderUpdate(); renderCheck(); clearTimeout(polling); poll(); } catch (err) { toast(err.message); }
}
$('update-now').onclick = updateNow;
function renderStatus() {
  renderUpdate();
  const { status } = state;
  const parts = [];
  if (status.step === 'reading') parts.push(t('Lendo seus salvos no X…'));
  if (status.step === 'organizing') parts.push(t('Organizando, faltam {n}', { n: number(status.pending) }));
  if (status.step === 'founding') parts.push(t('Descobrindo os assuntos dos seus salvos para criar as seções…'));
  if (status.step === 'folders') parts.push(status.pending === 1 ? t('Montando as pastas da aba Resumos, falta 1 seção') : t('Montando as pastas da aba Resumos, faltam {n} seções', { n: number(status.pending) }));
  if (status.step === 'translating') parts.push(t('Traduzindo, faltam {n} textos', { n: number(status.pending) }));
  if (status.step === 'art') parts.push(t('Separando as artes para Referências…'));
  if (status.step === 'grouping') parts.push(status.pending ? t('Conferindo as seções novas, faltam {n}', { n: number(status.pending) }) : t('Procurando assuntos em comum…'));
  if (status.xError) parts.push(t(status.xError));
  if (status.geminiError) parts.push(t(status.geminiError));
  if (state.backupError) parts.push(t(state.backupError));
  if (!parts.length && status.links) parts.push(t('Lendo o que tem nos links dos seus salvos, faltam {n}', { n: number(status.links) }));
  if (!parts.length && status.indexing) parts.push(t('Seus salvos já estão todos aqui. A busca por assunto ainda vai estudar {n} deles', { n: number(status.indexing) }));
  if (!parts.length && state.lastSync) {
    const cost = state.costThisMonth.toLocaleString(locale(), { style: 'currency', currency: 'USD' });
    parts.push(t('Última busca: {date}. Gasto estimado no X este mês: {cost}', { date: new Date(state.lastSync).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }), cost }));
  }
  $('status').textContent = parts.join(' ');
  $('free-limit').hidden = !state.monthFull || !state.connected || !status.xError;
  $('account').textContent = state.connected ? `@${state.username}` : t('X não conectado');
  $('refresh').disabled = status.step === 'reading' || !state.connected;
  $('refresh').classList.toggle('busy', status.step !== 'idle');
  $('redirect').textContent = state.redirectUri;
  $('login').hidden = !state.hasXClient;
  $('login').textContent = state.connected ? t('Entrar no X de novo') : t('Entrar com o X');
  $('config').xClientId.placeholder = state.hasXClient ? t('já salvo') : '';
  $('config').geminiKey.placeholder = state.hasGemini ? t('já salva') : '';
  $('older').hidden = !state.hasOlder || status.step === 'reading' || placed < list.length || !list.length || ui.tab !== 'recent' || ui.section !== 'all' || ui.author || ui.status || Boolean($('search').value);
}

// ---------- cabeçalho ----------
$('tabs').append(el('span', { className: 'thumb' }), ...TABS.map(([id, label]) => {
  const button = el('button', { textContent: label, onclick: () => {
    if (id === 'refs' && ui.tab === 'refs') { ui.refSeed = Math.random(); localStorage.setItem('refSeed', ui.refSeed); } // já estava nela: embaralha
    ui.tab = id;
    ui.folder = null;
    if (answer.query && answer.query === $('search').value.trim()) $('search').value = ''; // a resposta era sobre todos os salvos: a aba começa limpa
    if (id === 'discover') ui.seed = Math.random();
    if (['rescue', 'refs', 'folders'].includes(id)) Object.assign(ui, { section: 'all', author: null, status: null });
    changed();
  } });
  button.dataset.tab = id;
  return button;
}));
function renderHeader() {
  for (const b of $('tabs').querySelectorAll('button')) {
    if (b.dataset.tab !== ui.tab) { b.removeAttribute('aria-current'); continue; }
    b.setAttribute('aria-current', 'true');
    const thumb = $('tabs').firstElementChild;
    thumb.style.width = `${b.offsetWidth}px`;
    thumb.style.transform = `translateX(${b.offsetLeft}px)`;
    if (b.offsetLeft < $('tabs').scrollLeft || b.offsetLeft + b.offsetWidth > $('tabs').scrollLeft + $('tabs').clientWidth) $('tabs').scrollTo({ left: b.offsetLeft - 20, behavior: 'smooth' });
  }
  const gallery = ui.view === 'gallery';
  $('view').querySelector('span').textContent = gallery ? 'Feed View' : 'Gallery View';
  $('view').querySelector('use').setAttribute('href', gallery ? '#i-feed' : '#i-gallery');
  $('view').setAttribute('aria-label', gallery ? t('Trocar para Feed View') : t('Trocar para Gallery View'));
  $('layout').classList.toggle('closed', !gallery);
  $('layout').inert = !gallery;
  const now = galleryColumns();
  $('fewer').disabled = now <= 1;
  $('more-cols').disabled = now >= maxColumns();
  $('steps').setAttribute('aria-label', t(now === 1 ? '{n} coluna' : '{n} colunas', { n: now }));
  // Um quadradinho por coluna: os novos crescem, os que sobram encolhem.
  const boxes = [...$('steps').children].filter((b) => !b.classList.contains('out'));
  for (const b of boxes.slice(now)) { b.classList.add('out'); setTimeout(() => b.remove(), 260); }
  for (let i = boxes.length; i < now; i++) {
    const b = el('i', { className: 'out' });
    $('steps').append(b);
    b.offsetWidth; // força o ponto de partida da animação
    b.classList.remove('out');
  }
}

// ---------- lista ----------
const hash = (id, seed) => { let h = seed * 2 ** 32 | 0; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const age = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0); // ids do X crescem com o tempo

/** Vai para o painel de referências? O que a pessoa marcou à mão vale mais que o palpite do app. */
function isReference(p) {
  const visual = p.media && state.sections.some((s) => s.visual && p.sections.includes(s.id));
  return p.ref ?? Boolean(p.art || visual);
}

function filterPosts() {
  const query = $('search').value.trim();
  const words = plain(query).split(/\s+/).filter(Boolean);
  const names = new Map(state.sections.map((s) => [s.id, s.name]));
  if (ui.tab === 'rescue' && !words.length) {
    const byId = new Map(state.posts.map((p) => [p.id, p]));
    return { found: state.rescue.map((id) => byId.get(id)).filter((p) => p && (!ui.notes || p.notes?.length)), exact: 0 };
  }
  const folder = ui.folder && new Set(ui.folder.posts);
  const base = inFolders() ? [] : state.posts.filter((p) => {
    if (folder) { if (!folder.has(p.id)) return false; } else
    if (ui.section === 'none' ? p.sections.length : ui.section !== 'all' && !p.sections.includes(ui.section)) return false;
    if (ui.author && p.author?.handle !== ui.author) return false;
    if (ui.status && p.status !== ui.status) return false;
    if (ui.notes && !p.notes?.length) return false;
    if (ui.tab === 'favorites' && !p.favorite) return false;
    if (ui.tab === 'refs' && (!isReference(p) || (ui.media !== 'all' && p.media !== ui.media))) return false;
    return true;
  });
  const found = !words.length ? base : base.filter((p) => {
    const text = plain([p.text, p.summary, p.author?.name, p.author?.handle, ...p.sections.map((s) => names.get(s)), ...p.links.flatMap((l) => [l.title, l.url, l.gist]), ...(p.notes ?? []).map((n) => n.text)].join(' ')); // inclui o que está escrito nos post-its
    return words.every((w) => text.includes(w));
  });
  if (folder) found.sort((a, b) => ui.folder.posts.indexOf(a.id) - ui.folder.posts.indexOf(b.id));
  if (ui.tab === 'oldest') found.reverse();
  const seed = { discover: ui.seed, refs: ui.refSeed }[ui.tab];
  if (seed) found.sort((a, b) => hash(a.id, seed) - hash(b.id, seed));
  const exact = found.length;
  if (words.length && similar.text === query) {
    const has = new Set(found.map((p) => p.id));
    const byId = new Map(base.map((p) => [p.id, p]));
    for (const id of similar.ids) if (byId.has(id) && !has.has(id)) found.push(byId.get(id));
  }
  // Os posts que a IA usou na resposta vêm primeiro, na ordem em que ela os citou.
  if (answered()) {
    const byId = new Map(state.posts.map((p) => [p.id, p])), first = answer.ids.map((id) => byId.get(id)).filter(Boolean), used = new Set(answer.ids);
    return { found: [...first, ...found.filter((p) => !used.has(p.id))], exact };
  }
  return { found, exact };
}

/** Junta os salvos da mesma conversa em uma entrada só, com o post principal primeiro. */
function buildList() {
  const { found, exact } = filterPosts();
  renderCaption(found.length, exact);
  const conversations = new Map();
  for (const p of state.posts) if (p.conversation) conversations.set(p.conversation, [...(conversations.get(p.conversation) ?? []), p]);
  const done = new Set();
  const entries = [];
  for (const p of found) {
    const key = p.conversation ?? p.id;
    if (done.has(key)) continue;
    done.add(key);
    const posts = [...(conversations.get(key) ?? [p])].sort((a, b) => age(a.id, b.id));
    entries.push({ key, posts, signature: posts.map((x) => x.id).join() });
  }
  return entries;
}

function renderCaption(total, exact) {
  const query = $('search').value.trim();
  let text = '';
  renderAsk(query);
  if (answered() && answer.ids.length) text = total > answer.ids.length ? t('Primeiro os salvos da resposta, depois outros parecidos.') : '';
  else if (query && total) {
    const more = total - exact;
    text = [exact && t('{n} com essas palavras', { n: number(exact) }), more && t('{n} parecidos pelo assunto', { n: number(more) })].filter(Boolean).join(t(' e '));
  } else if (ui.tab === 'rescue' && total) text = state.study.length ? t('Para estudar nesta semana. Na segunda-feira chegam outros.') : t('Salvos antigos para rever. Na segunda-feira chegam outros.');
  else if (ui.tab === 'refs' && total) text = t('{n} referências visuais. Clique na imagem embaixo de um post para tirar daqui ou colocar.', { n: number(total) });
  else if (inFolders() && !query && visibleFolders().length) text = t('Salvos que falam da mesma coisa, juntos em pastas com um resumo do que tem dentro.');
  $('caption').firstElementChild.textContent = text;
  const refs = ui.tab === 'refs';
  $('media-filter').hidden = !refs;
  for (const b of $('media-filter').children) b.setAttribute('aria-pressed', b.dataset.media === ui.media);
  const rescue = ui.tab === 'rescue' && !query;
  $('caption').hidden = !text && !refs && !rescue;
  $('another-rescue').hidden = $('study').hidden = !rescue;
  $('study').lastElementChild.textContent = state.study.length ? t('Estudando: {names}', { names: state.sections.filter((s) => state.study.includes(s.id)).map((s) => s.name).join(', ') }) : t('Escolher o que estou estudando');
  const { folder } = ui;
  $('folder-head').hidden = !folder;
  if (folder) {
    const [, title, synopsis, small] = $('folder-head').children;
    title.textContent = folder.title;
    synopsis.textContent = folder.synopsis;
    small.textContent = folderNote(folder);
  }
}

// ---------- pastas da aba Resumos ----------
const folderPosts = (folder) => { const wanted = new Map(folder.posts.map((id, i) => [id, i])); return state.posts.filter((p) => wanted.has(p.id)).sort((a, b) => wanted.get(a.id) - wanted.get(b.id)); };
function folderNote(folder) {
  const total = folderPosts(folder).length;
  const section = state.sections.find((s) => s.id === folder.section)?.name;
  return [t(total === 1 ? '{n} post' : '{n} posts', { n: total }), section].filter(Boolean).join(' · ');
}
function visibleFolders() {
  const words = plain($('search').value).split(/\s+/).filter(Boolean);
  return state.folders
    .filter((f) => (ui.section === 'all' || f.section === ui.section) && folderPosts(f).length && (!ui.notes || folderPosts(f).some((p) => p.notes?.length)))
    .filter((f) => { const text = plain(`${f.title} ${f.synopsis}`); return words.every((w) => text.includes(w)); });
}
let shownFolders = '';
const folderKey = () => JSON.stringify(visibleFolders());
function renderFolders() {
  const folders = visibleFolders();
  shownFolders = folderKey();
  columns = [];
  $('grid').className = 'folder-grid'; // não "folders": dentro de uma pasta a grade é a mesma das outras abas
  $('grid').replaceChildren(...folders.map((folder) => {
    const sheets = folderPosts(folder).slice(0, 3).reverse().map((p) => el('div', { className: 'sheet' },
      el('b', { textContent: p.author?.name ?? 'Post' }), el('span', { textContent: p.text.replace(/https?:\S+/g, '').trim() || p.summary })));
    const node = el('button', { onclick: () => { ui.folder = folder; changed(); } },
      el('div', { className: 'sheets' }, ...sheets),
      el('div', { className: 'pocket' }, el('h3', { textContent: folder.title }), el('p', { textContent: folder.synopsis }), el('small', { textContent: folderNote(folder) })));
    const card = el('article', { className: 'folder' }, node);
    card.dataset.color = folder.color;
    card.dataset.key = folder.id;
    return card;
  }));
  $('empty').hidden = folders.length > 0;
  $('empty').textContent = ui.notes ? t('Nenhuma pasta com post-it.') : $('search').value.trim() ? t('Nenhuma pasta com essas palavras.')
    : !state.hasGemini ? t('As pastas aparecem aqui depois que você colocar a chave do Gemini.')
    : state.status.step !== 'idle' || !state.folders.length ? t('O Gemini está juntando seus salvos em pastas. Elas aparecem aqui sozinhas.')
    : t('Esta seção ainda não tem posts parecidos o bastante para virar uma pasta.');
}
// Segurar e arrastar uma pasta muda a ordem, e ela fica assim.
const folderSort = host ? still : makeSortable($('grid'), '.folder', (ids) => {
  const byId = new Map(state.folders.map((f) => [f.id, f]));
  const slots = state.folders.flatMap((f, i) => (ids.includes(f.id) ? [i] : []));
  slots.forEach((slot, k) => { state.folders[slot] = byId.get(ids[k]); });
  shownFolders = folderKey();
  act('/api/folders/order', { ids });
}, { scroll: true });
// O degradê da barra da esquerda só aparece do lado em que ainda tem coisa para rolar.
const side = document.querySelector('.side-scroll');
const fades = () => {
  side.classList.toggle('more-above', side.scrollTop > 2);
  side.classList.toggle('more-below', side.scrollTop + side.clientHeight < side.scrollHeight - 2);
};
side.addEventListener('scroll', fades, { passive: true });
new ResizeObserver(fades).observe(side);
new MutationObserver(fades).observe(side, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'inert'] });
for (const fold of side.querySelectorAll('.fold')) fold.addEventListener('transitionend', fades);
$('notes-filter').onclick = () => {
  ui.notes = !ui.notes;
  $('notes-filter').setAttribute('aria-pressed', ui.notes);
  if (ui.tab === 'folders' && ui.folder) ui.folder = null;
  changed();
};
for (const b of $('media-filter').children) b.onclick = () => { ui.media = b.dataset.media; changed(); };
$('folder-back').onclick = () => { ui.folder = null; changed(); };
$('another-rescue').onclick = async () => {
  $('another-rescue').disabled = true;
  $('another-rescue').classList.add('busy');
  try { state.rescue = (await api('/api/rescue/refresh', {})).rescue; show(); } catch (err) { toast(err.message); }
  setTimeout(() => { $('another-rescue').disabled = false; $('another-rescue').classList.remove('busy'); }, 500);
};

/** Os filtros mudaram: a lista atual some e a nova sobe. */
function changed() {
  document.body.classList.remove('menu-open');
  renderSidebar();
  renderHeader();
  show();
}
function show() {
  if (ui.mode !== 'feed') { away.stale = true; return; } // a grade está escondida: refaz quando a pessoa voltar
  swap($('grid'), () => {
    list = buildList();
    scrollTo(0, 0);
    renderGrid();
  });
}

/** Os dados mudaram: mexe só no que mudou, sem recarregar os outros posts. */
function refreshList() {
  if (swap.running || ui.mode !== 'feed') return; // a lista nova já vai nascer com os dados atuais
  if (ui.folder) ui.folder = state.folders.find((f) => f.id === ui.folder.id) ?? ui.folder;
  if (inFolders()) { if (!folderSort.active() && folderKey() !== shownFolders) { buildList(); renderFolders(); } return; }
  const next = buildList();
  const now = new Map(next.map((e) => [e.key, e]));
  const kept = list.filter((e) => now.has(e.key));
  if (kept.map((e) => e.key).join() !== next.map((e) => e.key).join()) {
    list = next;
    renderKeeping();
    return;
  }
  const gone = list.filter((e, i) => i < placed && !now.has(e.key));
  placed -= gone.length;
  for (const e of gone) {
    const { node } = cards.get(e.key);
    cards.delete(e.key);
    leave(node).then(fill);
  }
  list = next;
  for (const e of list.slice(0, placed)) {
    const card = cards.get(e.key);
    if (card.signature === e.signature) card.update(e.posts);
    else {
      const fresh = createCard(e);
      card.node.replaceWith(fresh.node);
      fresh.start();
    }
  }
  $('empty').hidden = list.length > 0;
  translateSeen();
}

// ---------- grade ----------
const embeds = createEmbeds(() => requestAnimationFrame(fill));
const gridWidth = () => $('grid').clientWidth;
const gap = () => parseFloat(getComputedStyle($('grid')).columnGap) || 20;
const fit = (width) => Math.max(1, Math.min(MAX_COLUMNS, Math.floor((gridWidth() + gap()) / (width + gap()))));
const maxColumns = () => fit(MIN_COLUMN);
const galleryColumns = () => Math.min(ui.columns ?? fit(GOOD_COLUMN), maxColumns());
const columnCount = () => (ui.view === 'feed' ? 1 : galleryColumns());

function renderGrid(keepUntil = 0) {
  embeds.clear();
  cards = new Map();
  placed = 0;
  columns = Array.from({ length: columnCount() }, () => el('div', { className: 'col' }));
  $('pad').hidden = inFolders() || !state.posts.length;
  if (inFolders()) return renderFolders();
  $('grid').className = `${ui.view} ${ui.tab}`;
  $('grid').replaceChildren(...columns);
  $('empty').hidden = list.length > 0;
  $('empty').textContent = !state.posts.length ? t('Seus salvos vão aparecer aqui depois que você conectar o X.')
    : ui.notes ? t('Nenhum post com post-it aqui. Arraste um da caixinha no canto até um post.')
    : ui.tab === 'favorites' ? t('Nenhum favorito aqui ainda. Marque a estrela embaixo de um post.')
    : ui.tab === 'rescue' ? t('Você viu tudo desta semana. Clique em Atualizar se quiser mais.')
    : ui.tab === 'refs' ? t('Nenhuma referência com esses filtros.')
    : ui.status ? t('Nada marcado aqui ainda. Use o botão de status embaixo de um post.')
    : t('Nenhum post encontrado com esses filtros.');
  while (placed < Math.min(keepUntil, list.length)) place();
  fill();
}

// Cada post vai para a coluna mais curta, como no Pinterest.
const bottom = (col) => (col.lastElementChild ? col.lastElementChild.offsetTop + col.lastElementChild.offsetHeight : 0);
function place() {
  const column = columns.reduce((a, b) => (bottom(b) < bottom(a) ? b : a));
  const card = createCard(list[placed++]);
  column.append(card.node);
  card.start();
}
function fill() {
  if (!columns.length || ui.mode !== 'feed' || !gridWidth()) return;
  const limit = scrollY + innerHeight + 1400;
  const top = $('grid').offsetTop;
  let guard = BATCH * 5;
  while (placed < list.length && guard-- && top + Math.min(...columns.map(bottom)) < limit) place();
  if (placed >= list.length) renderStatus();
  translateSeen();
}

/** Avisa o app quais descrições na tela ainda estão em outra língua, para traduzir essas primeiro. */
let seenTimer;
let seenBefore = '';
function translateSeen() {
  clearTimeout(seenTimer);
  if (!state.hasGemini || ui.tab === 'refs') return; // nas Referências as descrições não aparecem
  seenTimer = setTimeout(() => {
    const ids = list.slice(0, placed).filter((e) => {
      if (!e.posts.some((p) => p.waiting)) return false;
      const { top, bottom: end } = cards.get(e.key)?.node.getBoundingClientRect() ?? {};
      return end > 0 && top < innerHeight * 1.5;
    }).flatMap((e) => e.posts.filter((p) => p.waiting).map((p) => p.id));
    const key = ids.join();
    if (!key || key === seenBefore) return;
    seenBefore = key;
    api('/api/translate', { ids }).catch(() => {});
  }, 200);
}
addEventListener('scroll', translateSeen, { passive: true });

/** Altura provável do embed, para a grade não pular enquanto ele carrega. */
function guessHeight(post, width) {
  const perLine = Math.max(16, (width - 34) / 8.6);
  const lines = Math.min(13, post.text.slice(0, 420).split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0));
  return Math.round(205 + lines * 23 + (post.media ? (width - 34) * 0.62 + 12 : 0));
}

/** O lugar do tweet de verdade, com o que aparece enquanto ele carrega e a cópia em texto. */
function embedBox(post) {
  const line = (width) => { const i = el('i'); i.style.width = width; return i; };
  const skeleton = el('div', { className: 'skeleton' },
    el('div', { className: 'who' }, el('i', { className: 'face' }), el('div', {}, line('62%'), line('40%'))),
    line('94%'), line('86%'), line('58%'),
    ...(post.media ? [el('i', { className: 'media' })] : []),
    el('span', { className: 'spinner' }));
  skeleton.setAttribute('aria-hidden', 'true');
  const ghost = el('div', { className: 'ghost' },
    el('b', { textContent: post.author?.name ?? t('Post do X') }),
    el('small', { textContent: post.author ? `@${post.author.handle}` : '' }),
    el('p', { textContent: post.text }));
  const box = el('div', { className: 'embed' }, skeleton, ghost);
  box.dataset.id = post.id;
  return box;
}

function createItem(post, many) {
  const box = embedBox(post);
  const title = el('p');
  const tags = el('div', { className: 'tags' });
  const tool = (name, label, kind = 'button') => { const b = el(kind, { className: 'icon', title: label }, icon(name)); b.setAttribute('aria-label', label); return b; };
  const star = tool('star', t('Favoritar'));
  const status = tool('flask', '');
  const reference = tool('image', '');
  const move = tool('folder', t('Mudar seção'));
  const pin = tool('board', t('Levar para um quadro'));
  pin.onclick = () => (host ? host.place(post) : openBoardMenu(pin, post));
  if (host) { pin.title = t('Colocar neste quadro'); pin.setAttribute('aria-label', pin.title); }
  const open = tool('out', t('Abrir no X'), 'a');
  Object.assign(open, { target: '_blank', rel: 'noopener noreferrer', href: `https://x.com/${post.author?.handle ?? 'i'}/status/${post.id}` });
  const remove = tool('close', t('Tirar dos salvos'));
  const grip = el('span', { className: 'grip', title: t('Segure e arraste até uma seção') }, icon('grip'));
  const gists = el('div');
  const mark = (name, label, className, onclick) => el('button', { className, onclick }, icon(name), el('span', { textContent: label }));
  const study = el('div', { className: 'study' }, mark('check', t('Testei'), 'done', () => studied(post.id, 'done')), mark('close', t('Não serve'), 'no', () => studied(post.id, 'no')),
    mark('board', t('Pôr no quadro'), 'take', (e) => (host ? host.place(post) : openBoardMenu(e.currentTarget, post))));
  const under = el('div', { className: 'under' }, title, gists, el('div', { className: 'row' }, grip, tags, el('div', { className: 'tools' }, star, reference, status, move, pin, open, remove)), study);

  const node = el('div', { className: 'item' });
  const bar = many && el('button', { className: 'bar' }, el('b', { textContent: post.author?.name ?? 'Post' }), el('span', { textContent: post.text.replace(/\s+/g, ' ').trim() || t('(sem texto)') }));
  if (bar) { bar.dataset.id = post.id; node.append(bar); }
  under.dataset.id = post.id;
  node.append(el('div', { className: 'body' }, el('div', {}, box)));

  const paint = (p) => {
    title.textContent = p.summary;
    title.title = p.summary;
    gists.replaceChildren(...p.links.filter((l) => l.gist).slice(0, 2).map((l) => el('a', { className: 'gist', href: l.url, target: '_blank', rel: 'noopener noreferrer', title: `${l.title}\n${l.gist}`.trim() },
      icon('link'), el('span', {}, el('b', { textContent: new URL(l.url).hostname.replace(/^www\./, '') }), ` ${l.gist}`))));
    const names = state.sections.filter((s) => p.sections.includes(s.id)).map((s) => s.name).join(', ') || (p.organized ? t('Sem seção') : t('Ainda não organizado'));
    tags.textContent = names;
    tags.title = names;
    star.setAttribute('aria-pressed', Boolean(p.favorite));
    star.onclick = () => act('/api/posts/favorite', { id: p.id, favorite: !p.favorite });
    const inBoard = isReference(p);
    reference.title = inBoard ? t('Tirar das Referências') : t('Colocar nas Referências');
    reference.setAttribute('aria-label', reference.title);
    reference.dataset.board = inBoard;
    reference.onclick = () => act('/api/posts/reference', { id: p.id, reference: !inBoard });
    const at = state.statuses.findIndex((s) => s.id === p.status);
    status.title = at < 0 ? t('Marcar status') : state.statuses[at].name;
    status.setAttribute('aria-label', status.title);
    status.style.color = at < 0 ? '' : statusColor(state.statuses[at], at);
    paintNotes(box, p);
    status.onclick = () => openStatusMenu(status, p);
    move.onclick = () => movePost(p);
    remove.onclick = () => removePost(p);
  };
  paint(post);
  return { node, box, bar, under, paint, start() { box.style.height = `${knownHeight(post.id, box.offsetWidth) ?? guessHeight(post, box.offsetWidth)}px`; } };
}

function createCard(entry) {
  const many = entry.posts.length > 1;
  const items = entry.posts.map((p) => createItem(p, many));
  const node = el('article', { className: many ? 'thread' : '' }, ...items.map((i) => i.node), el('div', { className: 'unders' }, ...items.map((i) => i.under)));
  openItem(items, items[0]);
  if (many) openOnHover(node, items);
  const card = {
    node,
    signature: entry.signature,
    update: (posts) => posts.forEach((p, i) => items[i].paint(p)),
    start() { items.forEach((i) => i.start()); embeds.watch(node, items.map((i) => i.box)); },
  };
  cards.set(entry.key, card);
  return card;
}

/** Abre um tweet da conversa, fecha os outros e troca a descrição embaixo. */
function openItem(items, open) {
  for (const i of items) {
    i.node.classList.toggle('open', i === open);
    i.under.classList.toggle('shown', i === open);
    i.under.inert = i !== open;
  }
}

/** Conversa: passar o mouse em uma resposta abre ela e fecha a que estava aberta. */
function openOnHover(node, items) {
  let timer;
  let wanted = null;
  let locked = 0; // enquanto a animação corre, as barras passam embaixo do mouse sem abrir
  const open = (item) => {
    if (item.classList.contains('open')) return;
    locked = performance.now() + 450;
    openItem(items, items.find((i) => i.node === item));
    setTimeout(fill, 420);
  };
  node.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || (!e.movementX && !e.movementY)) return;
    const item = e.target.closest('.item');
    if (item === wanted) return;
    clearTimeout(timer);
    wanted = null;
    if (!item || item.classList.contains('open') || performance.now() < locked) return;
    wanted = item;
    timer = setTimeout(() => { wanted = null; open(item); }, 110);
  });
  node.addEventListener('pointerleave', () => { clearTimeout(timer); wanted = null; });
  for (const i of items) i.bar.onclick = () => { clearTimeout(timer); open(i.node); };
}

/** Refaz a grade sem perder o ponto em que a pessoa estava. */
function renderKeeping() {
  const first = [...cards].map(([key, c]) => [key, c.node.getBoundingClientRect()]).filter(([, r]) => r.bottom > 80).sort((a, b) => a[1].top - b[1].top)[0]?.[0];
  const keep = scrollY > 100 && list.some((e) => e.key === first) ? placed : 0;
  renderGrid(keep);
  if (keep && cards.has(first)) scrollTo(0, cards.get(first).node.getBoundingClientRect().top + scrollY - 80);
}
function setView(change) {
  Object.assign(ui, change);
  remember();
  renderHeader();
  swap($('grid'), renderKeeping);
}

// ---------- rolagem ----------
// A rolagem é a normal do Windows. Quando a barra da esquerda chega no fim, ela para ali e não empurra o feed
// (overscroll-behavior em style.css). Só corrige o caso em que o Windows ainda manda a rolagem para onde o mouse estava antes.
const PANELS = '.side-scroll, #board, .board-panel, #board-thread, .versions, #manage-list';
addEventListener('wheel', (e) => {
  if (e.ctrlKey || !(e.target instanceof Element)) return;
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const panel = under?.closest(PANELS) ?? null;
  const latched = e.target.closest(PANELS);
  if (panel === latched || under?.closest('iframe')) return; // o caso comum: rola onde o mouse está, do jeito normal
  const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1);
  e.preventDefault();
  if (panel) panel.scrollTop += dy;
  else if (!document.querySelector('dialog[open]')) scrollBy(0, dy);
}, { passive: false, capture: true });

// ---------- post-its ----------
// Ficam colados em um post, na posição em que foram soltos (de 0 a 1 dentro do tweet), em qualquer aba.
// Só flutuam enquanto são arrastados: soltos fora de um post, voltam para a caixinha.
const noteSpot = (node, n) => { node.style.setProperty('--x', n.x); node.style.setProperty('--y', n.y); node.dataset.color = n.color ?? 0; };
const NOTE_COLORS = 4; // amarelo, laranja, rosa e verde, em style.css
let carrying = null;
// A caixinha: um bloquinho grosso, de cor sólida, desenhado em perspectiva. A folha de cima levanta com o mouse.
// Um clique troca a cor do bloquinho; segurar (ou arrastar) pega um post-it daquela cor.
const PAD = [['#ffe45c', '#f2cc2c', '#d6ae14'], ['#ffa94d', '#f58b26', '#d97314'], ['#ff7eb6', '#f2589c', '#d43f82'], ['#8be07b', '#62c457', '#4aa840']]; // as mesmas de style.css
let padColor = Math.min(NOTE_COLORS - 1, Math.max(0, Number(localStorage.getItem('padColor')) || 0));
function renderPad() {
  const [face, light, dark] = PAD[padColor];
  const R = 38, H = 22, cx = 50, cy = 50;
  const ring = (y) => [0, 1, 2, 3].map((k) => { const a = ((22 + 90 * k) * Math.PI) / 180; return [cx + R * Math.cos(a), y + R * Math.sin(a) * 0.52]; });
  const pts = (points) => points.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
  const block = (y, h, lines) => {
    const top = ring(y);
    let art = '';
    for (let k = 0; k < 4; k++) {
      const [p, q] = [top[k], top[(k + 1) % 4]];
      if ((p[1] + q[1]) / 2 <= y) continue; // só os lados virados para quem olha
      art += `<polygon points="${pts([p, q, [q[0], q[1] + h], [p[0], p[1] + h]])}" fill="${(p[0] + q[0]) / 2 < cx ? light : dark}"/>`;
      for (const d of lines) art += `<line x1="${p[0].toFixed(1)}" y1="${(p[1] + d).toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${(q[1] + d).toFixed(1)}" stroke="#00000016" stroke-width="0.8"/>`; // as folhas
    }
    return { art: art + `<polygon points="${pts(top)}" fill="${face}"/>`, top };
  };
  const base = block(cy, H, [5, 10, 15]);
  const sheet = block(cy, 2.2, []); // a folha de cima, fininha, em cima do bloco
  const hinge = sheet.top.reduce((m, p) => (p[0] < m[0] ? p : m)); // o canto de trás, à esquerda: a folha levanta a partir dele
  $('pad').innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${base.art}<g class="pad-sheet" style="transform-origin: ${hinge[0].toFixed(1)}px ${hinge[1].toFixed(1)}px">${sheet.art}</g></svg>`;
}
renderPad();
function findNote(id) {
  for (const post of state.posts) { const note = post.notes?.find((n) => n.id === id); if (note) return { post, note }; }
  return null;
}
function paintNotes(box, p) {
  let layer = box.querySelector(':scope > .notes');
  if (!layer) { layer = el('div', { className: 'notes' }); box.append(layer); }
  const wanted = new Set((p.notes ?? []).map((n) => n.id));
  for (const node of [...layer.children]) if (!wanted.has(node.dataset.id)) node.remove();
  for (const n of p.notes ?? []) {
    if (carrying?.id === n.id) continue;
    let node = layer.querySelector(`[data-id="${n.id}"]`);
    if (!node) { node = makeNote(n.id); layer.append(node); }
    noteSpot(node, n);
    const area = node.querySelector('textarea');
    if (document.activeElement !== area && !node.pending) area.value = n.text;
  }
}
function makeNote(id) {
  const area = el('textarea', { placeholder: t('Escreva aqui'), maxLength: 600, spellcheck: false });
  area.setAttribute('aria-label', t('Post-it'));
  const remove = el('button', { className: 'note-remove', title: t('Tirar o post-it') }, icon('close'));
  remove.setAttribute('aria-label', t('Tirar o post-it'));
  const node = el('div', { className: 'note' }, area, remove);
  node.dataset.id = id;
  const save = () => {
    clearTimeout(node.timer);
    const found = findNote(id);
    if (!found) return;
    found.note.text = area.value;
    act('/api/notes/save', { post: found.post.id, note: found.note }).then(() => { node.pending = false; });
  };
  area.oninput = () => { node.pending = true; clearTimeout(node.timer); node.timer = setTimeout(save, 600); };
  area.onblur = () => { if (node.pending) save(); };
  area.onkeydown = (e) => { if (e.key === 'Escape') area.blur(); };
  remove.onpointerdown = (e) => e.stopPropagation();
  remove.onclick = () => throwAway(node, id);
  node.addEventListener('pointerdown', (e) => {
    if (e.button || (e.target === area && document.activeElement === area)) return; // escrevendo: seleciona o texto normalmente
    e.preventDefault();
    const found = findNote(id);
    if (found) carry(e, { id, text: found.note.text, from: { post: found.post.id, x: found.note.x, y: found.note.y }, node, area });
  });
  return node;
}
/** Tira o post-it. Se tinha algo escrito, dá para desfazer. */
async function throwAway(node, id, already) {
  const found = findNote(id);
  if (!found) return;
  const { post, note } = found;
  post.notes = post.notes.filter((n) => n.id !== id);
  if (!already) await node.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.6) rotate(-8deg)' }], { duration: 200, easing: 'ease-in' }).finished.catch(() => {});
  node.remove();
  await act('/api/notes/remove', { id });
  if (note.text.trim()) toast(t('Post-it tirado.'), t('Desfazer'), () => { (post.notes ??= []).push(note); act('/api/notes/save', { post: post.id, note }); }, 7000);
}
const boxAt = (x, y) => {
  const box = document.elementFromPoint(x, y)?.closest('.embed');
  return box && !box.closest('.thread .item:not(.open)') ? box : null;
};
/** Segura um post-it (novo, saindo da caixinha, ou um que já estava colado) até soltar. */
function carry(e, { id, text, from, node, area, start, color = 0, onClick }) {
  const rect = start ?? node.getBoundingClientRect();
  const grab = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  const begin = { x: e.clientX, y: e.clientY };
  let flying = null;
  let target = null;
  let last = e;
  let ended = false;
  let armed = false; // só rola sozinho depois que o post-it sai da borda onde começou (a caixinha fica na borda de baixo)
  const mark = (box, on) => box?.closest('.item')?.classList.toggle('note-target', on);
  const lift = () => {
    if (flying || ended) return;
    carrying = { id };
    flying = el('div', { className: 'note flying' }, el('textarea', { value: text, tabIndex: -1, readOnly: true }));
    flying.dataset.color = (from ? findNote(id)?.note.color : color) ?? 0;
    document.body.style.setProperty('--carry', PAD[flying.dataset.color][0]); // o contorno do tweet na cor do post-it
    flying.style.width = `${rect.width}px`;
    flying.style.height = `${rect.height}px`;
    document.body.append(flying);
    document.body.classList.add('noting');
    if (node) node.style.visibility = 'hidden';
  };
  const follow = (ev) => {
    last = ev;
    flying.style.left = `${ev.clientX - grab.x}px`;
    flying.style.top = `${ev.clientY - grab.y}px`;
    const next = boxAt(ev.clientX, ev.clientY);
    // O contorno vai no tweet inteiro (.item): na conversa, o tweet aberto fica dentro de uma caixa que cortaria o contorno.
    if (next !== target) { mark(target, false); mark(next, true); target = next; }
  };
  const edges = () => { // perto da borda da janela, a página rola para levar o post-it até lá
    if (!flying || ended) return;
    const y = last.clientY, edge = 80;
    const speed = y < edge ? y - edge : y > innerHeight - edge ? y - (innerHeight - edge) : 0;
    if (!speed) armed = true;
    else if (armed) { scrollBy(0, speed * 0.3); follow(last); }
    requestAnimationFrame(edges);
  };
  const move = (ev) => {
    last = ev;
    if (!flying) { if (Math.hypot(ev.clientX - begin.x, ev.clientY - begin.y) < 4) return; lift(); edges(); }
    follow(ev);
  };
  // Segurar parado também pega o post-it.
  const hold = setTimeout(() => { if (!flying && !ended && !area) { lift(); follow(last); edges(); } }, 260);
  const up = async (ev) => {
    ended = true;
    clearTimeout(hold);
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    removeEventListener('blur', up);
    if (!flying) { // só clicou
      if (area) { area.focus(); area.setSelectionRange(area.value.length, area.value.length); }
      onClick?.();
      return;
    }
    if (ev.type !== 'pointerup') { // a janela perdeu o mouse no meio: tudo volta como estava
      mark(target, false);
      document.body.classList.remove('noting');
      flying.remove();
      carrying = null;
      if (node) node.style.visibility = '';
      return;
    }
    follow(ev);
    const box = target;
    mark(target, false);
    document.body.classList.remove('noting');
    const done = () => { flying.remove(); carrying = null; };
    if (!box) {
      // Fora de um post: volta para a caixinha.
      const pad = $('pad').getBoundingClientRect();
      const r = flying.getBoundingClientRect();
      await flying.animate([{ transform: 'rotate(-3deg) scale(1.06)', opacity: 1 }, { transform: `translate(${pad.left + pad.width / 2 - r.left - r.width / 2}px, ${pad.top + pad.height / 2 - r.top - r.height / 2}px) scale(.3)`, opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.5, 0, .7, .4)' }).finished.catch(() => {});
      done();
      if (from) throwAway(node, id, true);
      return;
    }
    const b = box.getBoundingClientRect();
    const r = flying.getBoundingClientRect();
    const spot = (v) => Math.min(1, Math.max(0, v));
    const note = { id, text: findNote(id)?.note.text ?? text, color: findNote(id)?.note.color ?? color, x: spot((r.left - b.left) / b.width), y: spot((r.top - b.top) / b.height) };
    const post = state.posts.find((p) => p.id === box.dataset.id);
    for (const p of state.posts) if (p.notes?.some((n) => n.id === id)) p.notes = p.notes.filter((n) => n.id !== id);
    (post.notes ??= []).push(note);
    done();
    node?.remove();
    for (const other of document.querySelectorAll(`.embed[data-id="${post.id}"]`)) paintNotes(other, post);
    const placedNote = box.querySelector(`.notes [data-id="${id}"]`);
    placedNote?.animate([{ transform: 'rotate(-3deg) scale(1.06)' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    if (!from) placedNote?.querySelector('textarea').focus();
    act('/api/notes/save', { post: post.id, note });
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  addEventListener('blur', up);
}
$('pad').addEventListener('pointerdown', (e) => {
  if (e.button) return;
  e.preventDefault();
  const size = { width: 116, height: 104 };
  const start = { left: e.clientX - size.width / 2, top: e.clientY - size.height / 2, ...size };
  carry(e, { id: crypto.randomUUID(), text: '', from: null, start, color: padColor, onClick: () => {
    padColor = (padColor + 1) % NOTE_COLORS;
    localStorage.setItem('padColor', padColor);
    renderPad();
    $('pad').querySelector('svg').animate([{ transform: 'translateY(-3px) scale(.92)' }, { transform: 'translateY(-3px)' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  } });
});

// ---------- status ----------
function openStatusMenu(button, p) {
  const menu = $('status-menu');
  const option = (id, label, mark) => {
    const node = el('button', { onclick: () => { menu.hidePopover(); act('/api/posts/status', { id: p.id, status: id }); } }, mark, el('span', { textContent: label }));
    node.setAttribute('aria-pressed', (p.status ?? null) === id);
    return node;
  };
  menu.replaceChildren(
    ...state.statuses.map((s, i) => option(s.id, s.name, dot(statusColor(s, i)))),
    ...(p.status ? [option(null, t('Tirar o status'), icon('close'))] : []),
    el('button', { className: 'more', onclick: () => { menu.hidePopover(); openManage('statuses'); } }, icon('gear'), el('span', { textContent: t('Configurar status') })));
  showMenu(button);
}
async function openBoardMenu(button, p) {
  const menu = $('status-menu');
  let boards;
  try { boards = await workspace.boards(); } catch (err) { return toast(err.message); }
  const send = (find) => async () => {
    menu.hidePopover();
    try { const board = await find(); if (board) await workspace.send(state.posts.find((x) => x.id === p.id) ?? p, board); } catch (err) { toast(err.message); }
  };
  menu.replaceChildren(
    ...boards.map((b) => el('button', { onclick: send(() => b) }, icon('board'), el('span', { textContent: b.name }))),
    el('button', { className: 'more', onclick: send(async () => { const name = await ask(t('Nome do novo quadro'), t('Quadro {n}', { n: boards.length + 1 })); return name && workspace.newBoard(name); }) }, icon('plus'), el('span', { textContent: t('+ Novo quadro').replace('+ ', '') })));
  showMenu(button);
}
function showMenu(button, many = false) {
  const menu = $('status-menu');
  menu.classList.toggle('many', many);
  menu.showPopover();
  const at = button.getBoundingClientRect();
  const fits = at.bottom + 8 + menu.offsetHeight < innerHeight;
  menu.style.left = `${Math.max(8, Math.min(at.left + at.width / 2 - menu.offsetWidth / 2, innerWidth - menu.offsetWidth - 16))}px`;
  menu.style.top = `${fits ? at.bottom + 6 : at.top - menu.offsetHeight - 6}px`;
}
addEventListener('scroll', () => $('status-menu').matches(':popover-open') && $('status-menu').hidePopover(), { passive: true });

// ---------- fila de estudo ----------
$('study').onclick = () => {
  $('status-menu').replaceChildren(el('p', { className: 'head-text', textContent: t('O que você está estudando?') }), ...state.sections.map((s) => {
    const option = el('button', { className: 'tick', onclick: () => {
      const on = option.getAttribute('aria-pressed') !== 'true';
      option.setAttribute('aria-pressed', on);
      act('/api/study', { ids: on ? [...state.study, s.id] : state.study.filter((id) => id !== s.id) });
    } }, icon('check'), el('span', { textContent: s.name }));
    option.setAttribute('aria-pressed', state.study.includes(s.id));
    return option;
  }));
  showMenu($('study'), true);
};
async function studied(id, result) {
  const before = state.posts.find((p) => p.id === id)?.status ?? null;
  if (!await act('/api/study/mark', { id, result })) return;
  toast(t(result === 'done' ? 'Marcado como testado.' : 'Certo, esse não aparece mais aqui.'), t('Desfazer'), () => act('/api/study/mark', { id, result: null, status: before }), 6500);
}

// ---------- perguntar aos salvos ----------
const answered = () => Boolean(answer.query) && !answer.waiting && answer.query === $('search').value.trim();
function renderAsk(query) {
  const mine = answer.query === query && Boolean(query);
  $('ask-row').hidden = query.length < 3 || mine || !state.hasGemini;
  $('ask-ai').lastElementChild.textContent = t('Perguntar à IA: {name}', { name: query });
  $('answer').hidden = !mine;
}
/** O texto da IA com as listas e os números que levam até o post. Nada vira HTML. */
function answerNodes(text) {
  const inline = (line) => line.split(/(\[\d+\])/).filter(Boolean).map((part) => {
    const n = /^\[(\d+)\]$/.exec(part)?.[1];
    if (!n) return part.replace(/\*\*/g, '');
    const cite = el('button', { className: 'cite', textContent: n, title: t('Ver o post'), onclick: () => point(answer.ids[n - 1]) });
    cite.setAttribute('aria-label', t('Ver o post {n}', { n }));
    return cite;
  });
  const out = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const item = /^(?:[-*•]|\d+[.)])\s+(.*)/.exec(line)?.[1];
    if (!item) out.push(el('p', {}, ...inline(line)));
    else { if (out.at(-1)?.tagName !== 'UL') out.push(el('ul')); out.at(-1).append(el('li', {}, ...inline(item))); }
  }
  return out;
}
function point(id) {
  const card = $('grid').querySelector(`.embed[data-id="${id}"]`)?.closest('article');
  if (!card) return;
  card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  for (const old of document.querySelectorAll('.pointed')) old.classList.remove('pointed');
  card.classList.add('pointed');
  setTimeout(() => card.classList.remove('pointed'), 2600);
}
async function askSaved() {
  const query = $('search').value.trim();
  if (query.length < 3 || !state.hasGemini || (answer.query === query)) return;
  clearTimeout(searchTimer);
  Object.assign(answer, { query, text: '', ids: [], waiting: true });
  $('answer').replaceChildren(el('p', { className: 'waiting' }, el('i', { className: 'spinner' }), el('span', { textContent: t('Lendo os seus salvos…') })));
  // A pergunta é sobre todos os salvos, e não só sobre o filtro que estava ligado.
  Object.assign(ui, { tab: 'recent', section: 'all', author: null, status: null, folder: null, notes: false });
  $('notes-filter').setAttribute('aria-pressed', false);
  changed();
  let result;
  try { result = await api('/api/ask', { text: query }); } catch (err) {
    if (answer.query === query) { Object.assign(answer, { query: '', waiting: false }); renderAsk($('search').value.trim()); }
    return toast(err.message, undefined, undefined, 8000);
  }
  if (answer.query !== query) return; // já perguntou outra coisa
  Object.assign(answer, { ...result, waiting: false });
  const close = el('button', { className: 'icon close', title: t('Fechar') , onclick: () => { answer.query = ''; $('search').value = ''; changed(); } }, icon('close'));
  close.setAttribute('aria-label', t('Fechar'));
  const board = el('button', { className: 'pill', onclick: () => workspace.compose(query, answer.ids.map((id) => state.posts.find((p) => p.id === id)).filter(Boolean)).catch((err) => toast(err.message)) }, icon('board'), el('span', { textContent: t('Montar um quadro com isso') }));
  $('answer').replaceChildren(...answerNodes(result.text || t('Não achei nada sobre isso nos seus salvos.')), close, ...(result.ids.length && !host ? [el('div', { className: 'answer-actions' }, board)] : []));
  if ($('search').value.trim() === query) show();
}
$('ask-ai').onclick = askSaved;
$('search').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) askSaved(); };

/** O que está escrito nos quadros também aparece na busca, em cima dos posts. */
let boardTurn = 0;
async function renderInBoards() {
  const mine = ++boardTurn, query = $('search').value.trim();
  const hits = query.length < 3 || host ? [] : await workspace.find(query).catch(() => []);
  if (mine !== boardTurn) return;
  $('in-boards').hidden = !hits.length;
  $('in-boards').replaceChildren(el('span', { textContent: t('Nos seus quadros:') }), ...hits.slice(0, 6).map((hit) =>
    el('button', { className: 'chip', title: hit.name, onclick: () => workspace.openAt(hit.board, hit.item).catch((err) => toast(err.message)) }, icon('board'), el('span', { textContent: hit.text || hit.name }))));
}

// ---------- cópia de segurança ----------
let copies = null;
async function backupDo(path, body = {}) {
  const buttons = $('backup').querySelectorAll('button');
  for (const b of buttons) b.disabled = true;
  try { copies = await api(path, body); renderBackup(); return true; } catch (err) { toast(err.message); return false; } finally { for (const b of buttons) b.disabled = false; }
}
function renderBackup() {
  const { folder, error, at, canPick, copies: list } = copies;
  const when = (n) => new Date(n).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
  const last = at ?? list.find((c) => !c.before)?.at;
  $('backup-text').classList.toggle('bad', Boolean(error));
  $('backup-text').textContent = [error ? t(error) : folder ? t('Seus salvos, anotações e quadros são copiados sozinhos para {folder}. As chaves nunca vão junto.', { folder })
    : t('Seus salvos, anotações e quadros são copiados sozinhos, mas só neste computador. Escolha uma pasta do Google Drive, do OneDrive ou de um HD externo para não perder nada se ele quebrar.'), last && t('Última cópia: {date}.', { date: when(last) })].filter(Boolean).join(' ');
  $('backup-folder').hidden = !canPick;
  $('backup-folder').textContent = folder ? t('Trocar a pasta') : t('Escolher uma pasta');
  $('backup-back').hidden = !list.length;
  $('backup-list').replaceChildren(...list.map((c) => el('li', {}, el('span', { textContent: when(c.at) }), ...(c.before ? [el('small', { textContent: t('antes de voltar') })] : []),
    el('button', { type: 'button', textContent: t('Voltar'), onclick: async () => {
      if (!await ask(t('Voltar tudo para como estava em {date}? O que há agora é guardado antes, e dá para desistir.', { date: when(c.at) }), null)) return;
      try { await workspace.finish(); await api('/api/backup/restore', { name: c.name }); location.reload(); } catch (err) { toast(err.message); }
    } }))));
}
$('backup-folder').onclick = () => backupDo('/api/backup/folder');
$('backup-now').onclick = async () => { if (await backupDo('/api/backup/now') && !copies.error) toast(t('Cópia feita.')); };
$('backup-back').onclick = () => {
  const open = $('backup-list').hidden;
  $('backup-list').hidden = !open;
  $('backup-back').setAttribute('aria-expanded', open);
  if (open) $('backup-list').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};
$('free-limit').onclick = async () => {
  if (await ask(t('Liberar mais leituras no X até o fim do mês? Cada post novo custa uns US$ 0,001, e o app para em US$ 3 no mês.'), null)) act('/api/limit/free', {});
};

// ---------- configurar seções e status ----------
const MANAGE = {
  sections: { title: 'Seções', help: 'Clique em um nome para mudar. O ícone de imagem diz se os posts da seção aparecem em Referências.', add: 'Nova seção', removed: 'Os posts continuam salvos no app.' },
  statuses: { title: 'Status', help: 'Clique em um nome para mudar e na bolinha para trocar a cor. São as etiquetas que você põe nos posts.', add: 'Novo status', removed: 'Os posts continuam salvos, só perdem a etiqueta.' },
};
let managing = 'sections';
function openManage(kind) {
  managing = kind;
  $('manage-title').textContent = t(MANAGE[kind].title);
  $('manage-help').textContent = t(MANAGE[kind].help);
  $('manage-add').name.placeholder = t(MANAGE[kind].add);
  $('manage-add').reset();
  renderManage();
  $('manage').showModal();
}
function renderManage() {
  const kind = managing;
  $('manage-list').replaceChildren(...state[kind].map((item, i) => {
    const input = el('input', { value: item.name, maxLength: 40 });
    input.setAttribute('aria-label', t('Nome de {name}', { name: item.name }));
    input.onkeydown = (e) => { if (e.key === 'Enter') input.blur(); };
    input.onchange = async () => {
      if (!input.value.trim() || !await act(`/api/${kind}/rename`, { id: item.id, name: input.value })) input.value = item.name;
      else item.name = input.value.trim();
    };
    const row = el('li', {}, input);
    if (kind === 'statuses') {
      const swatch = el('button', { className: 'swatch', title: t('Mudar a cor') }, dot(statusColor(item, i)));
      swatch.setAttribute('aria-label', t('Mudar a cor de {name}', { name: item.name }));
      swatch.onclick = () => {
        const open = row.querySelector('.palette');
        if (open) return open.remove();
        const palette = el('div', { className: 'palette' }, ...PALETTE.map((color) => {
          const option = el('button', { onclick: async () => { if (await act('/api/statuses/color', { id: item.id, color })) { renderManage(); renderSidebar(); } } });
          option.style.background = color;
          option.setAttribute('aria-label', color);
          option.setAttribute('aria-pressed', color === statusColor(item, i));
          return option;
        }), el('button', { className: 'icon', title: t('Fechar'), onclick: () => palette.remove() }, icon('close')));
        row.append(palette);
        rise([palette]);
      };
      row.prepend(swatch);
    }
    if (kind === 'sections') {
      const board = el('button', { className: 'icon' }, icon('image'));
      const paint = () => { board.setAttribute('aria-pressed', item.visual); board.title = item.visual ? t('Aparece em Referências') : t('Não aparece em Referências'); board.setAttribute('aria-label', board.title); };
      board.onclick = async () => { if (await act('/api/sections/visual', { id: item.id, visual: !item.visual })) { item.visual = !item.visual; paint(); } };
      paint();
      row.append(board);
    }
    const remove = el('button', { className: 'icon', title: t('Apagar') }, icon('trash'));
    remove.setAttribute('aria-label', t('Apagar {name}', { name: item.name }));
    remove.onclick = () => {
      const back = () => { row.classList.remove('sure'); question.remove(); };
      const question = el('div', { className: 'question' },
        el('span', { textContent: `${t('Apagar?')} ${t(MANAGE[kind].removed)}` }),
        el('button', { className: 'danger', textContent: t('Apagar'), onclick: async () => {
          if (!await act(`/api/${kind}/remove`, { id: item.id })) return back();
          row.inert = true;
          await leave(row);
          changed();
        } }),
        el('button', { className: 'quiet', textContent: t('Não'), onclick: back }));
      row.classList.add('sure');
      row.append(question);
      question.querySelector('button').focus();
    };
    row.append(remove);
    return row;
  }));
}
$('manage-add').onsubmit = async (e) => {
  e.preventDefault();
  const { name } = e.target;
  if (!name.value.trim() || !await act(`/api/${managing}/add`, { name: name.value })) return;
  e.target.reset();
  renderManage();
  const last = $('manage-list').lastElementChild;
  last?.scrollIntoView({ block: 'nearest' });
  if (last) rise([last]);
};
for (const b of document.querySelectorAll('[data-manage]')) b.onclick = () => openManage(b.dataset.manage);
$('close-manage').onclick = () => $('manage').close();

// ---------- remover ----------
async function removePost(p) {
  if (await act('/api/posts/remove', { id: p.id }))
    toast(t('Tirado do app'), t('Desfazer'), () => act('/api/posts/undo-remove', { id: p.id }), 6500);
}
function toast(text, action, onAction, time = 5000) {
  const node = el('div', { className: 'toast' }, el('span', { textContent: t(text) }));
  const close = () => { node.classList.add('out'); setTimeout(() => node.remove(), 250); };
  if (action) node.append(el('button', { textContent: action, onclick: () => { close(); onAction(); } }));
  // Reabrir põe o aviso na frente de qualquer janela aberta.
  if ($('toasts').matches(':popover-open')) $('toasts').hidePopover();
  $('toasts').append(node);
  $('toasts').showPopover();
  setTimeout(close, time);
}

// ---------- janelas ----------
function openDialog(dialog) {
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }));
}
async function movePost(p) {
  $('move-options').replaceChildren(...state.sections.map((s) =>
    el('label', { className: 'chip' }, el('span', { textContent: s.name }), el('input', { type: 'checkbox', value: s.id, checked: p.sections.includes(s.id) }))));
  if (await openDialog($('move')) !== 'save') return;
  await act('/api/posts/sections', { id: p.id, sections: [...$('move-options').querySelectorAll(':checked')].map((i) => i.value) });
}
async function ask(title, value) {
  $('ask-title').textContent = title;
  $('ask-input').hidden = value === null;
  $('ask-input').value = value ?? '';
  const ok = await openDialog($('ask')) === 'ok';
  return ok ? (value === null ? true : $('ask-input').value.trim()) : null;
}
async function addSection() {
  const name = await ask(t('Nome da nova seção'), '');
  if (name) act('/api/sections/add', { name });
}

// ---------- Bookmarks | Workspace ----------
const away = { y: 0, stale: false }; // onde o feed estava quando a pessoa foi para o Workspace
const workspace = createWorkspace({ get: () => state, el, icon, api, toast, ask, plain, number, embedBox, guessHeight, enter: () => setMode('workspace'),
  feed: () => ({ tab: ui.tab, section: ui.section, author: ui.author, status: ui.status, media: ui.media, notes: ui.notes, seed: ui.seed, search: $('search').value }), nudge });
async function setMode(mode) {
  if (mode === ui.mode) return;
  const change = () => {
    ui.mode = mode;
    localStorage.setItem('mode', mode);
    document.body.classList.toggle('in-workspace', mode === 'workspace');
    document.body.classList.remove('menu-open');
    for (const b of $('mode').children) b.setAttribute('aria-pressed', b.dataset.mode === mode);
    $('mode').firstElementChild.title = mode === 'workspace' ? t('Segure e arraste até o quadro para abrir os salvos por cima dele') : '';
  };
  if (mode === 'workspace') {
    away.y = scrollY;
    change();
    try { await workspace.show(true); } catch (err) { toast(err.message); }
    return;
  }
  workspace.keepPlace();
  change();
  await workspace.show(false);
  renderHeader();
  if (away.stale || !columns.length) { away.stale = false; show(); } else { scrollTo(0, away.y); refreshList(); fill(); }
}
for (const b of $('mode').children) b.onclick = () => setMode(b.dataset.mode);
// No Workspace, puxar "Bookmarks" até o quadro abre os salvos em uma janelinha por cima dele.
$('mode').firstElementChild.addEventListener('pointerdown', (e) => { if (ui.mode === 'workspace' && !e.button) workspace.grabWindow(e); });
if (host) {
  // Um clique solta o post, para tocar o vídeo ou abrir os links. Quando o mouse sai, ele volta a poder ser arrastado.
  let told = false;
  $('grid').addEventListener('click', (e) => {
    const box = e.target.closest('.embed');
    if (!box || e.target.closest('.note') || box.classList.contains('usable')) return;
    box.classList.add('usable');
    box.closest('article').addEventListener('pointerleave', () => box.classList.remove('usable'), { once: true });
    if (!told) toast(t('Post liberado. Clique de novo para tocar o vídeo ou abrir os links.'));
    told = true;
  });
}

// ---------- eventos ----------
let searchTimer;
let similarTimer;
$('search').oninput = () => {
  clearTimeout(searchTimer);
  clearTimeout(similarTimer);
  if (answer.query && answer.query !== $('search').value.trim()) answer.query = '';
  searchTimer = setTimeout(() => { changed(); renderInBoards(); }, 200);
  const text = $('search').value.trim();
  $('search').parentElement.classList.toggle('busy', text.length >= 4);
  if (text.length < 4) return;
  similarTimer = setTimeout(async () => {
    try {
      const { ids } = await api('/api/search', { text });
      if ($('search').value.trim() !== text) return;
      Object.assign(similar, { text, ids });
      refreshList();
    } catch {} // sem a busca por assunto, fica só a busca por palavras
    if ($('search').value.trim() === text) $('search').parentElement.classList.remove('busy');
  }, 700);
};
for (const b of $('sort').children) {
  b.onclick = () => {
    ui.sort = b.dataset.sort;
    remember();
    flip($('sections'), renderSidebar);
  };
}
for (const b of $('author-sort').children) {
  b.onclick = () => {
    ui.authorSort = b.dataset.sort;
    ui.authorsShown = AUTHORS_STEP;
    remember();
    flip($('authors'), renderSidebar);
    const head = b.closest('.head').querySelector('[aria-expanded]');
    if (head.getAttribute('aria-expanded') !== 'true') head.click(); // fechada, a mudança não apareceria
  };
}
// A setinha do lado abre e fecha igual ao título.
for (const arrow of document.querySelectorAll('.head > svg')) arrow.addEventListener('click', () => arrow.parentElement.querySelector('[aria-expanded]').click());
for (const head of document.querySelectorAll('.head > [aria-expanded]')) {
  head.onclick = () => {
    const open = head.getAttribute('aria-expanded') !== 'true';
    head.setAttribute('aria-expanded', open);
    head.closest('.box').querySelector('.fold').inert = !open;
  };
}
$('refresh').onclick = () => act('/api/sync', { force: true });
$('view').onclick = () => setView({ view: ui.view === 'gallery' ? 'feed' : 'gallery' });
$('fewer').onclick = () => setView({ columns: galleryColumns() - 1 });
$('more-cols').onclick = () => setView({ columns: galleryColumns() + 1 });
for (const id of ['open-menu', 'board-menu']) $(id).onclick = () => document.body.classList.add('menu-open');
$('scrim').onclick = () => document.body.classList.remove('menu-open');
$('open-setup').onclick = () => { showPane('settings'); $('setup').showModal(); };
$('language').append(...Object.entries(LANGS).map(([id, name]) => { const b = el('button', { type: 'button', textContent: name, lang: id, onclick: () => changeLanguage(id) }); b.dataset.lang = id; return b; }));
/** Troca tudo na hora. O que a IA escreveu chega traduzido aos poucos. */
async function changeLanguage(id) {
  setLanguage(id);
  if (!await act('/api/lang', { lang: id })) return;
  showLanguage();
  renderVersions();
  renderHeader();
  show();
  workspace.refresh();
  clearTimeout(polling);
  poll();
}
function showLanguage() {
  for (const b of $('language').children) b.setAttribute('aria-pressed', b.dataset.lang === language());
}
$('credits').onclick = () => {
  const open = $('credits').getAttribute('aria-expanded') !== 'true';
  $('credits').setAttribute('aria-expanded', open);
  $('credits-list').inert = !open;
  if (open) setTimeout(() => $('credits-list').scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 340);
};
/** Troca entre Configurações e Histórico de atualizações. */
function showPane(name) {
  for (const pane of ['settings', 'history']) {
    $(`tab-${pane}`).setAttribute('aria-selected', pane === name);
    $(`${pane}-pane`).hidden = pane !== name;
  }
  if (name === 'history') renderVersions();
  else backupDo('/api/backup/list');
  $('setup').scrollTop = 0;
}
for (const pane of ['settings', 'history']) $(`tab-${pane}`).onclick = () => {
  if (!$(`${pane}-pane`).hidden) return;
  showPane(pane);
  $(`${pane}-pane`).animate([{ opacity: 0, transform: `translateX(${pane === 'history' ? 14 : -14}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
};
$('close-history').onclick = () => $('setup').close();
/** Procura no GitHub agora. Achou uma versão nova: o mesmo botão vira "Atualizar para a versão…", ali mesmo. */
function renderCheck() {
  const button = $('check-updates');
  const { update } = state;
  const checking = !update && state.check === 'checking';
  const busy = ['downloading', 'installing'].includes(update?.status);
  button.hidden = !state.desktop;
  button.disabled = checking || busy;
  button.classList.toggle('busy', checking);
  button.classList.toggle('go', Boolean(update));
  button.querySelector('use').setAttribute('href', update ? '#i-down' : '#i-refresh');
  button.querySelector('span').textContent = !update ? t('Buscar atualizações') : {
    available: t('Atualizar para a versão {n}', { n: update.version }),
    downloading: t('Baixando… {n}%', { n: update.percent }),
    installing: t('Instalando, já volto…'),
    failed: t('Não deu certo. Tentar de novo'),
  }[update.status];
  button.style.setProperty('--done', `${update?.status === 'installing' ? 100 : update?.status === 'downloading' ? update.percent : 0}%`);
  $('check-result').textContent = update ? '' : {
    checking: t('Procurando…'),
    latest: t('Você já tem a versão mais nova.'),
    offline: t('Não deu para procurar agora. Confira a internet.'),
  }[state.check] ?? '';
}
$('check-updates').onclick = async () => {
  if (state.update) return updateNow();
  state.check = 'checking';
  renderCheck();
  try { await api('/api/update/check', {}); } catch (err) { toast(err.message); }
  clearTimeout(polling);
  poll();
};
function renderVersions() {
  $('history-pane').firstElementChild.replaceChildren(...VERSIONS.map((v) => el('section', {},
    el('h3', {}, t('Versão {n}', { n: v.version }), ...(v.version === state?.version ? [el('span', { textContent: t('a sua') })] : []),
      el('time', { textContent: new Date(`${v.date}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) })),
    el('ul', {}, ...v[language()].map((text) => el('li', { textContent: text }))))));
}
$('close-setup').onclick = () => $('setup').close();
$('config').onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target;
  if (await act('/api/config', Object.fromEntries(new FormData(form)))) form.reset();
};
$('older').onclick = async () => {
  if (await ask(t('Buscar até 400 salvos mais antigos? Custa até US$ 0,40 na API do X.'), null)) act('/api/import-older', {});
};
addEventListener('scroll', () => requestAnimationFrame(fill), { passive: true });
let lastWidth = 0;
let resizeTimer;
new ResizeObserver(() => {
  if (!state || ui.mode !== 'feed' || !gridWidth() || gridWidth() === lastWidth) return;
  lastWidth = gridWidth();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { renderHeader(); if (columns.length && columnCount() !== columns.length) renderKeeping(); }, 150);
}).observe($('grid'));
document.fonts.ready.then(() => state && renderHeader()); // a largura das abas depende da fonte

let polling;
let turn = 0;
function nudge() { clearTimeout(polling); poll(); }
async function poll() {
  const mine = ++turn; // chamado de novo no meio: só o último continua
  try { update(await api(`/api/state?rev=${state?.rev ?? ''}`)); } catch { $('status').textContent = t('O app foi fechado. Abra de novo.'); }
  if (mine !== turn) return;
  polling = setTimeout(poll, ['downloading', 'installing'].includes(state?.update?.status) || state?.check === 'checking' ? 700 : state?.status.step === 'idle' ? 10_000 : 2_000);
}

// Primeira vez: começa na língua do computador.
const start = await api('/api/state').catch(() => null);
const system = navigator.language.slice(0, 2);
setLanguage(start?.lang ?? (LANGS[system] ? system : 'en'));
if (start && !start.lang) await api('/api/lang', { lang: language() }).catch(() => {});
showLanguage();
if (host) {
  const { search, ...filters } = host.feed(); // abre como o feed estava
  Object.assign(ui, filters);
  $('search').value = search;
  window.bookmarksNudge = nudge;
  if (start) update(start);
} else await act('/api/sync', {});
if (state && !host) {
  // Abriu em uma versão diferente da última vez: confirma que atualizou.
  const before = localStorage.getItem('version') ?? (state.posts.length ? 'antiga' : state.version);
  localStorage.setItem('version', state.version);
  if (before !== state.version) toast(t('Bookmarks atualizado para a versão {n}', { n: state.version }), t('Ver o que mudou'), () => { showPane('history'); $('setup').showModal(); }, 15_000);
}
if (state && !host && localStorage.getItem('mode') === 'workspace') await setMode('workspace');
if (state && !host && (!state.connected || !state.hasGemini)) { showPane('settings'); $('setup').showModal(); }
poll();
