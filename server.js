import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Store } from './lib/store.js';
import { XClient } from './lib/x.js';
import { Worker } from './lib/worker.js';
import { searchPosts } from './lib/gemini.js';
import { Boards } from './lib/boards.js';
import { Files } from './lib/files.js';
import { findSources, planBoard } from './lib/assistant.js';
import { searchWeb } from './lib/research.js';
import { startVoice, hearVoice, stopVoice } from './lib/voice.js';
import { answerFrom } from './lib/answer.js';
import { Backup } from './lib/backup.js';
import { translate } from './public/i18n.js';
import { plain, words } from './public/find.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const PORT = Number(process.env.PORT ?? 4173);
const ORIGIN = `http://127.0.0.1:${PORT}`;
// Os dados e as chaves ficam na pasta do usuário, nunca junto do programa: dá para mandar o app para outra pessoa sem levar nada.
const DATA = process.env.DATA_DIR ?? path.join(os.homedir(), '.salvos');
const store = new Store(DATA);
const boards = new Boards(DATA);
const files = new Files(DATA);
files.tidy([...boards.list, ...boards.removed]);
const backup = new Backup(store, boards, files);
const copyNow = () => backup.run().catch((err) => { backup.error = 'Não consegui gravar a cópia de segurança.'; console.error(err); });
export const desk = { thumbnail: null, open: null, pickFolder: null }; // o que só a janela do aplicativo sabe fazer, preenchido pelo main.js
const DESKTOP = Boolean(process.env.SALVOS_DESKTOP); // rodando dentro da janela do aplicativo
export const events = new EventEmitter();
export const check = { status: null }; // o botão "Buscar atualizações": checking, latest, found ou offline
export const update = { version: null, status: null, percent: 0, later: false }; // versão nova do app, preenchida pelo main.js
export const address = ORIGIN;
export const text = (pt, values) => translate(store.lang, pt, values);
export const shutdown = () => worker.finishRemovals();
const x = new XClient(store, `${ORIGIN}/callback`);
const worker = new Worker(store, x);
const start = (opts) => worker.run(opts).catch(console.error);

const FILES = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/i18n.js': ['i18n.js', 'text/javascript'],
  '/versions.js': ['versions.js', 'text/javascript'],
  '/embeds.js': ['embeds.js', 'text/javascript'],
  '/motion.js': ['motion.js', 'text/javascript'],
  '/workspace.js': ['workspace.js', 'text/javascript'],
  '/ask.js': ['ask.js', 'text/javascript'],
  '/plan.js': ['plan.js', 'text/javascript'],
  '/charts.js': ['charts.js', 'text/javascript'],
  '/mic.js': ['mic.js', 'text/javascript'],
  '/find.js': ['find.js', 'text/javascript'],
  '/lines.js': ['lines.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'],
  '/geist.woff2': ['geist.woff2', 'font/woff2'],
};

const publicState = (knownRev) => ({
  rescue: store.rescue(), // vem antes do rev: pode gravar a escolha da semana
  rev: store.rev,
  version,
  redirectUri: x.redirectUri,
  hasXClient: Boolean(store.config.xClientId),
  hasGemini: Boolean(store.config.geminiKey),
  connected: Boolean(store.tokens),
  username: store.db.sync.username,
  lastSync: store.db.sync.lastSync,
  hasOlder: Boolean(store.db.sync.hasOlder),
  costThisMonth: store.costThisMonth(),
  lang: store.config.lang ?? null, // ainda não escolheu: a tela usa a língua do computador
  sections: store.db.sections.map((s) => ({ id: s.id, name: store.sectionName(s), visual: s.visual })),
  update: update.status && !update.later ? update : null,
  desktop: DESKTOP,
  check: check.status,
  statuses: store.db.statuses,
  study: store.db.study ?? [],
  monthFull: x.full,
  backupError: backup.error,
  folders: store.db.folders.map((f) => ({ ...f, title: store.tr(f.title, f.lang), synopsis: store.tr(f.synopsis, f.lang) })),
  posts: knownRev === store.rev ? undefined : store.posts().filter((p) => !p.removing).sort((a, b) => b.order - a.order)
    .map((p) => ({ ...p, links: p.links.map((l) => { const page = store.page(l.url); return page?.gist || page?.title ? { ...l, title: l.title || page.title, gist: page.gist ? store.tr(page.gist, page.lang) : '' } : l; }), summary: store.tr(p.summary, p.lang), waiting: store.waiting(p.summary, p.lang) || undefined })),
  status: worker.status(),
});

/** Posts cujo link tem, dentro da página, todas as palavras procuradas. */
function findInPages(text) {
  const wanted = words(text);
  if (!wanted.length || String(text).trim().length < 4) return { inside: [] };
  const pages = new Map(Object.entries(store.pages).filter(([, p]) => !p.failed).map(([url, p]) => [url, plain([p.title, p.description, p.gist, p.text].join(' '))]));
  return { inside: store.posts().filter((p) => p.links.some((l) => { const page = pages.get(l.url); return page && wanted.every((w) => page.includes(w)); })).sort((a, b) => b.order - a.order).slice(0, 30).map((p) => p.id) };
}
const listCopies = async () => ({ ...backup.status(), canPick: Boolean(desk.pickFolder), copies: (await backup.list()).map(({ name, at, before, where }) => ({ name, at, before, where })) });

const actions = {
  '/api/config': (b) => {
    // Campo vazio mantém o valor que já estava salvo.
    for (const key of ['xClientId', 'xClientSecret', 'geminiKey'])
      if (typeof b[key] === 'string' && b[key].trim()) store.config[key] = b[key].trim();
    store.saveConfig();
    start({ force: true });
  },
  '/api/lang': (b) => { store.setLang(b.lang); start(); },
  '/api/translate': (b) => { worker.translateFirst(b.ids); start(); return {}; },
  '/api/sync': (b) => { start({ force: b.force === true }); },
  '/api/search': async (b) => {
    const { inside } = findInPages(b.text);
    const ids = (await searchPosts(store, b.text)).map((r) => r.id);
    return { ids: [...new Set([...inside, ...ids])], inside };
  },
  '/api/ask': (b) => answerFrom(store, boards, b),
  '/api/limit/free': () => { store.liftLimit(); start({ force: true }); },
  '/api/study': (b) => { store.setStudy(b.ids); store.save(); },
  '/api/study/mark': (b) => { store.studied(b.id, b.result, b.status); store.save(); },
  '/api/backup/list': listCopies,
  '/api/backup/now': async () => { backup.last.clear(); await copyNow(); return listCopies(); },
  '/api/backup/folder': async (b) => {
    if (b.none) { delete store.config.backupFolder; backup.error = null; store.saveConfig(); return listCopies(); }
    const folder = await desk.pickFolder?.(); // a pasta vem sempre da janela do Windows, nunca do pedido
    if (!folder) return listCopies();
    store.config.backupFolder = folder;
    store.saveConfig();
    await copyNow();
    return listCopies();
  },
  '/api/backup/restore': async (b) => { await backup.restore(String(b.name)); return {}; },
  '/api/refresh-details': () => { start({ details: true }); },
  '/api/posts/remove': (b) => { worker.remove(b.id); },
  '/api/posts/undo-remove': (b) => { worker.undoRemove(b.id); },
  '/api/posts/reference': (b) => { store.setReference(b.id, b.reference); store.save(); },
  '/api/posts/status': (b) => { store.setStatus(b.id, b.status); store.save(); },
  '/api/sections/order': (b) => { store.reorderSections(b.ids); store.save(); },
  '/api/folders/order': (b) => { store.reorderFolders(b.ids); store.save(); },
  '/api/import-older': () => { start({ older: 400 }); },
  '/api/sections/add': (b) => { store.addSection(b.name, '', false, true); store.save(); },
  '/api/sections/rename': (b) => { store.renameSection(b.id, b.name); store.save(); },
  '/api/sections/remove': (b) => { store.removeSection(b.id); store.save(); },
  '/api/update/later': () => { update.later = true; return {}; }, // só volta a avisar quando o app abrir de novo
  '/api/update': () => { events.emit('update'); return { update }; },
  '/api/update/check': () => { update.later = false; events.emit('check'); return {}; },
  '/api/rescue/refresh': () => ({ rescue: store.rescue(true) }),
  '/api/sections/visual': (b) => { store.setSectionVisual(b.id, b.visual); store.save(); },
  '/api/statuses/add': (b) => { store.addStatus(b.name); store.save(); },
  '/api/statuses/rename': (b) => { store.renameStatus(b.id, b.name); store.save(); },
  '/api/statuses/remove': (b) => { store.removeStatus(b.id); store.save(); },
  '/api/statuses/color': (b) => { store.setStatusColor(b.id, b.color); store.save(); },
  '/api/notes/save': (b) => { store.saveNote(b.post, b.note); store.save(); },
  '/api/notes/remove': (b) => { store.removeNote(b.id); store.save(); },
  '/api/boards/add': (b) => ({ board: boards.add(b.name, b.from) }),
  '/api/boards/rename': (b) => { boards.rename(b.id, b.name); return {}; },
  '/api/boards/remove': (b) => { boards.remove(b.id); return {}; },
  '/api/boards/restore': (b) => ({ board: boards.restore(b.id) }),
  '/api/boards/change': (b) => { boards.change(b.id, b.set, b.remove); return {}; },
  '/api/assistant/find': (b) => findSources(store, b),
  '/api/assistant/search': (b) => searchWeb(store, b),
  '/api/assistant/build': (b) => planBoard(store, b),
  '/api/voice/start': () => startVoice(store),
  '/api/voice/audio': (b) => hearVoice(b),
  '/api/voice/stop': (b) => stopVoice(b),
  '/api/files/open': (b) => {
    const found = files.find(String(b.file));
    if (!found) throw new Error('Não achei a cópia deste arquivo.');
    if (desk.open) desk.open(found.file, found.openable);
    else spawn('explorer', ['/select,', found.file], { stdio: 'ignore' }).on('error', () => {});
    return {};
  },
  '/api/posts/favorite': (b) => { store.setFavorite(b.id, b.favorite); store.save(); },
  '/api/posts/sections': (b) => { store.setPostSections(b.id, b.sections); store.save(); },
};

function send(res, status, type, body) {
  res.writeHead(status, {
    'content-type': `${type}; charset=utf-8`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'self'; frame-src 'self' https://platform.twitter.com; frame-ancestors 'self'",
  });
  res.end(body);
}
// No aplicativo, o login acontece no navegador: esta é a página que fica lá no fim.
const goodbye = (error) => `<!doctype html><html lang="${store.lang}"><meta charset="utf-8"><title>Bookmarks</title><link rel="stylesheet" href="/style.css"><body class="goodbye"><main><h1>${text(error ? 'Não deu para entrar' : 'Tudo certo!')}</h1><p>${error ? text(error).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`) : text('Sua conta foi conectada.')} ${text('Pode fechar esta aba e voltar para o Bookmarks.')}</p></main></body></html>`;
const json = (res, status, value) => send(res, status, 'application/json', JSON.stringify(value));

async function readJson(req, limit = 100_000) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) throw new Error('Pedido grande demais.');
  }
  const value = JSON.parse(raw || '{}');
  if (!value || typeof value !== 'object') throw new Error('Pedido inválido.');
  return value;
}

const server = http.createServer(async (req, res) => {
  try {
    // Só atende este computador, e só pedidos feitos pela própria página do app.
    if (req.headers.host !== `127.0.0.1:${PORT}`) {
      res.writeHead(302, { location: ORIGIN });
      return res.end();
    }
    const url = new URL(req.url, ORIGIN);

    if (req.method === 'POST') {
      if (req.headers.origin !== ORIGIN) return json(res, 403, { error: 'Origem não permitida.' });
      if (url.pathname === '/api/files/add') {
        try { return json(res, 200, await files.add(req, url.searchParams.get('name') ?? '')); } catch (err) { return json(res, 400, { error: err.message }); }
      }
      if (!Object.hasOwn(actions, url.pathname)) return json(res, 404, { error: 'Não encontrado.' });
      try {
        const result = await actions[url.pathname](await readJson(req, url.pathname === '/api/boards/change' ? 20_000_000 : url.pathname === '/api/voice/audio' ? 2_000_000 : undefined));
        return json(res, 200, result ?? publicState());
      } catch (err) {
        return json(res, 400, { error: err.message });
      }
    }
    if (url.pathname === '/api/state') return json(res, 200, publicState(Number(url.searchParams.get('rev'))));
    if (url.pathname === '/api/boards') return json(res, 200, { boards: boards.list });
    if (url.pathname.startsWith('/files/')) {
      const [, , id, part] = url.pathname.split('/');
      if (!part) return files.serve(id, req, res);
      const found = part === 'capa' && desk.thumbnail && files.find(id);
      const image = found && await desk.thumbnail(found.file).catch(() => null);
      if (!image) return send(res, 404, 'text/plain', '');
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' });
      return res.end(image);
    }
    if (url.pathname === '/login') {
      res.writeHead(302, { location: store.config.xClientId ? x.loginUrl() : '/' });
      return res.end();
    }
    if (url.pathname === '/callback') {
      try {
        if (url.searchParams.get('error')) throw new Error('A autorização no X foi cancelada.');
        await x.finishLogin(url.searchParams.get('code'), url.searchParams.get('state'));
        worker.xError = null;
        start({ force: true });
      } catch (err) {
        worker.xError = err.message;
      }
      events.emit('login');
      if (DESKTOP) return send(res, 200, 'text/html', goodbye(worker.xError));
      res.writeHead(302, { location: '/' });
      return res.end();
    }
    if (Object.hasOwn(FILES, url.pathname)) {
      const [name, type] = FILES[url.pathname];
      return send(res, 200, type, await fs.readFile(path.join(ROOT, 'public', name)));
    }
    send(res, 404, 'text/plain', 'Não encontrado');
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: 'Erro interno.' });
  }
});

const openBrowser = () => {
  if (process.argv.includes('--abrir')) spawn('rundll32', ['url.dll,FileProtocolHandler', ORIGIN], { stdio: 'ignore' }).on('error', () => {});
};

server.on('error', (err) => {
  if (DESKTOP) { events.emit('failed', err); return; }
  if (err.code === 'EADDRINUSE') { console.log(`O app já está aberto em ${ORIGIN}`); openBrowser(); return; }
  console.error(err);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Organizador de Bookmarks aberto em ${ORIGIN}\nDeixe esta janela aberta enquanto usa. Para fechar o app, feche a janela.`);
  openBrowser();
  events.emit('ready');
  start();
  setInterval(start, 30 * 60_000);
  setTimeout(copyNow, 20_000); // logo ao abrir, guarda como tudo ficou da última vez
  setInterval(copyNow, 30 * 60_000);
});
