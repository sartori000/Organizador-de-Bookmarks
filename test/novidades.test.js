// Cópia de segurança, leitura dos links, respostas, fila de estudo e busca nos quadros.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Store } from '../lib/store.js';
import { Boards } from '../lib/boards.js';
import { Files } from '../lib/files.js';
import { Backup, extra, FOLDER } from '../lib/backup.js';
import { web, isPublic, readHtml, readPage, readLinks, unread, linkText } from '../lib/links.js';
import { tidyAnswer } from '../lib/answer.js';
import { XClient, MONTH_LIMIT } from '../lib/x.js';
import { findInBoards, words } from '../public/find.js';

const folders = [];
const temp = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novidades-')); folders.push(dir); return dir; };
test.after(() => { for (const dir of folders) fs.rmSync(dir, { recursive: true, force: true }); });
const post = (id, more) => ({ id, text: `Post ${id}`, links: [], createdAt: '2026-12-01T00:00:00Z', order: Number(id), author: { name: 'Ana', handle: 'ana' }, summary: 'Um resumo.', sections: [], organized: true, conversation: null, media: null, likes: 1, ...more });
function app(posts = 3) {
  const dir = temp(), store = new Store(dir), boards = new Boards(dir), files = new Files(dir);
  for (let i = 1; i <= posts; i++) store.db.posts[i] = post(String(i));
  return { dir, store, boards, files, backup: new Backup(store, boards, files) };
}

test('cópia: guarda tudo menos as chaves, e volta a ser o que era', async () => {
  const { dir, store, boards, files, backup } = app();
  Object.assign(store.config, { geminiKey: 'CHAVE-SECRETA', xClientSecret: 'OUTRA-SECRETA' });
  store.saveTokens({ access: 'TOKEN-SECRETO', refresh: 'r' });
  store.saveNote('1', { id: 'n1', x: 0.5, y: 0.5, text: 'minha anotação', color: 1 });
  const drive = temp(), id = '11111111-2222-3333-4444-555555555555';
  fs.mkdirSync(path.join(files.dir, id), { recursive: true });
  fs.writeFileSync(path.join(files.dir, id, 'guia.pdf'), 'conteúdo');
  const board = boards.add('Estudos');
  boards.change(board.id, [{ id: 'a', type: 'note', text: 'rigging' }, { id: 'f', type: 'file', file: id, name: 'guia.pdf' }]);
  store.config.backupFolder = drive;
  await backup.run();
  assert.equal(backup.error, null);
  const [copy] = await backup.list();
  assert.equal(copy.where, 'chosen');
  const inside = gunzipSync(fs.readFileSync(path.join(drive, FOLDER, copy.name))).toString();
  assert.doesNotMatch(inside, /SECRET/);
  assert.match(inside, /minha anotação/);

  store.removeNote('1');
  delete store.db.posts['2'];
  boards.remove(board.id);
  fs.rmSync(files.dir, { recursive: true });
  await backup.restore(copy.name);
  assert.equal(store.db.posts['1'].notes[0].text, 'minha anotação');
  assert.ok(store.db.posts['2']);
  assert.equal(boards.list[0].items.a.text, 'rigging');
  assert.equal(fs.readFileSync(path.join(files.dir, id, 'guia.pdf'), 'utf8'), 'conteúdo');
  assert.equal(store.config.geminiKey, 'CHAVE-SECRETA', 'as chaves deste computador ficam');
  assert.equal(new Store(dir).db.posts['1'].notes.length, 1, 'ficou gravado');
  assert.ok((await backup.list()).some((c) => c.before), 'dá para desistir da volta');
});

test('cópia: não repete o que não mudou, avisa se a pasta sumiu e recusa arquivo estragado', async () => {
  const { store, backup } = app();
  await backup.run();
  const [first] = await backup.list();
  fs.utimesSync(path.join(backup.home, first.name), 1, 1);
  store.db.sync.lastSync = Date.now();
  await backup.run();
  assert.equal(fs.statSync(path.join(backup.home, first.name)).mtimeMs, 1000);
  store.config.backupFolder = path.join(temp(), 'hd-desligado');
  await backup.run();
  assert.match(backup.error, /pasta escolhida/);
  assert.ok(!fs.existsSync(store.config.backupFolder), 'não cria uma pasta no lugar da que sumiu');
  assert.equal((await backup.list()).length, 1, 'a cópia deste computador continua');
  const bad = 'bookmarks-2026-01-01-10h00-abcdef.json.gz';
  for (const content of [Buffer.from('lixo'), gzipSync('{"app":"outro"}'), gzipSync('{"app":"bookmarks","db":{"posts":[]}}')]) {
    fs.writeFileSync(path.join(backup.home, bad), content);
    await assert.rejects(backup.restore(bad), /estragada/);
  }
  await assert.rejects(backup.restore('../config.json'), /Não achei/);
  assert.equal(store.posts().length, 3);
});

test('cópia: app vazio não grava nada, e uma cópia de outra conta não entra', async () => {
  const empty = app(0);
  await empty.backup.run();
  assert.deepEqual(await empty.backup.list(), []);
  const a = app();
  a.store.db.sync.userId = '1';
  await a.backup.run();
  a.store.db.sync.userId = '2';
  await assert.rejects(a.backup.restore((await a.backup.list())[0].name), /outra conta/);
});

test('cópias antigas saem aos poucos, sem mexer nas de outro computador', () => {
  const names = [];
  for (let d = new Date(2026, 0, 1); d < new Date(2026, 5, 20); d.setDate(d.getDate() + 1)) {
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    names.push(`bookmarks-${day}-09h00-aaaaaa.json.gz`, `bookmarks-${day}-18h00-aaaaaa.json.gz`, `bookmarks-${day}-10h00-bbbbbb.json.gz`);
  }
  names.push('foto.png');
  const out = new Set(extra(names, 'aaaaaa')), left = names.filter((n) => !out.has(n) && n.includes('aaaaaa'));
  assert.ok(![...out].some((n) => !n.includes('aaaaaa')));
  assert.equal(left.length, 14 + 6, 'os últimos 14 dias e o primeiro dia de cada mês');
  assert.ok(left.includes('bookmarks-2026-06-19-18h00-aaaaaa.json.gz') && !left.includes('bookmarks-2026-06-19-09h00-aaaaaa.json.gz'));
  assert.ok(left.includes('bookmarks-2026-01-01-18h00-aaaaaa.json.gz'));
});

test('link: nunca entra na rede da casa, nem por redirecionamento', async () => {
  for (const url of ['http://127.0.0.1/', 'http://192.168.0.1/', 'http://10.1.2.3/', 'http://169.254.169.254/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[fd00::1]/', 'http://localhost/', 'http://8.8.8.8:8080/', 'http://a:b@8.8.8.8/', 'ftp://8.8.8.8/', 'http://2130706433/']) assert.equal(await isPublic(new URL(url)), false, url);
  assert.equal(await isPublic(new URL('https://8.8.8.8/')), true);
  const before = { ...web }, asked = [];
  web.isPublic = isPublic;
  web.open = async (url) => { asked.push(url.href); return new Response(null, { status: 302, headers: { location: 'http://192.168.0.1/senha' } }); };
  await assert.rejects(readPage('https://8.8.8.8/'));
  assert.deepEqual(asked, ['https://8.8.8.8/']);
  Object.assign(web, before);
});

test('link: tira o texto da página sem menus nem código', () => {
  const page = readHtml(`<html><head><title>Aba</title><meta content="O &amp; jogo" property="og:title"><meta name="description" content='Um "guia"'></head>
    <body><nav>Menu Login</nav><script>var x = "<p>codigo</p>";</script><article><h1>Guia</h1><p>${'Rig de personagem no Rive. '.repeat(12)}</p><p>Fim&nbsp;&#233;</p></article><footer>Rodapé</footer></body></html>`);
  assert.equal(page.title, 'O & jogo');
  assert.equal(page.description, 'Um "guia"');
  assert.match(page.text, /^Guia\nRig de personagem/);
  assert.match(page.text, /Fim é$/);
  assert.doesNotMatch(page.text, /Menu|codigo|Rodapé/);
  // Uma página mal feita, ou maldosa, não pode travar o app.
  for (const part of ['<', '<script>', '<script ', '<meta ', '<!--', '<article>', '<p ', '<nav></nav ', '\n ', '&#', '<title', 'name="']) {
    const start = Date.now();
    readHtml(part.repeat(2_000_000 / part.length));
    assert.ok(Date.now() - start < 1500, `${part}: ${Date.now() - start} ms`);
  }
});

test('link: cada página é lida uma vez, e a que falha não é repetida no mesmo dia', async () => {
  const { store } = app(0), before = { ...web };
  let opened = 0;
  web.isPublic = async () => true;
  web.online = async () => false;
  store.db.posts[9] = post('9', { links: [{ url: 'https://a.com/', title: '', description: '' }] });
  assert.equal(await readLinks(store, unread(store)), false);
  assert.deepEqual(unread(store), ['https://a.com/'], 'sem internet, tenta depois');
  web.online = async () => true;
  web.open = async (url) => { opened++; return url.hostname === 'cai.com' ? new Response('', { status: 500 }) : new Response(`<title>Skill</title><main>${'Automatiza vagas. '.repeat(20)}</main>`, { headers: { 'content-type': 'text/html' } }); };
  store.db.posts = { 1: post('1', { links: [{ url: 'https://a.com/', title: '', description: '' }, { url: 'https://x.com/a/status/1', title: '', description: '' }] }), 2: post('2', { links: [{ url: 'https://a.com/', title: '', description: '' }, { url: 'https://cai.com/', title: '', description: '' }] }) };
  store.vectors.items = { 1: 'x' };
  assert.deepEqual(unread(store).sort(), ['https://a.com/', 'https://cai.com/']);
  await readLinks(store, unread(store));
  assert.equal(opened, 2);
  assert.deepEqual(unread(store), []);
  assert.deepEqual(store.vectors.redo, ['1'], 'a busca por assunto estuda o post de novo');
  assert.match(linkText(store, store.db.posts[1].links[0], 500), /Skill \| Automatiza vagas/);
  store.page('https://cai.com/').at -= 2 * 24 * 60 * 60_000;
  assert.deepEqual(unread(store), ['https://cai.com/']);
  Object.assign(web, before);
});

test('resposta: as citações viram a posição na lista, e as inventadas somem', () => {
  const posts = [post('10'), post('11'), post('12')];
  const out = tidyAnswer({ achou: true, resposta: 'Use a skill [2]. Também serve o app [0, 9] e isto [7].', posts: [2, 1, 99] }, posts);
  assert.equal(out.text, 'Use a skill [1]. Também serve o app [2] e isto.');
  assert.deepEqual(out.ids, ['12', '10', '11']);
  assert.deepEqual(tidyAnswer({ achou: false, resposta: 'Não achei.', posts: [1] }, posts), { text: 'Não achei.', ids: [], found: false });
  assert.equal(tidyAnswer({ resposta: ' ' }, posts), null);
  assert.equal(tidyAnswer(null, posts), null);
});

test('fila de estudo: três da seção escolhida, começando pelo que a pessoa quer testar', () => {
  const { store } = app(0);
  const rive = store.addSection('Rive'), other = store.addSection('Outra');
  for (let i = 1; i <= 20; i++) store.db.posts[i] = post(String(i), { sections: [i % 2 ? rive.id : other.id] });
  store.setStatus('7', 'test');
  store.setStudy([rive.id, 'nao-existe']);
  const ids = store.rescue();
  assert.equal(ids.length, 3);
  assert.equal(ids[0], '7');
  assert.ok(ids.every((id) => Number(id) % 2));
  assert.deepEqual(store.rescue(), ids, 'a semana toda igual');

  store.studied(ids[1], 'no');
  const after = store.rescue();
  assert.equal(after.length, 3, 'entra outro no lugar');
  assert.ok(!after.includes(ids[1]));
  store.studied('7', 'done');
  assert.equal(store.db.posts[7].status, 'used');
  assert.equal(store.rescue().length, 2);
  store.studied('7', null, 'test');
  assert.equal(store.db.posts[7].status, 'test');
  assert.ok(store.rescue().includes('7'));
  for (const id of [...store.rescue()]) store.studied(id, 'done');
  const { rev } = store;
  assert.deepEqual(store.rescue(), [], 'viu tudo: espera a semana que vem ou o botão');
  assert.equal(store.rev, rev, 'e não fica gravando à toa');
  assert.equal(store.rescue(true).length, 3);
  store.setStudy([]);
  assert.ok(store.rescue().length > 0);
});

test('limite do X: liberado só no mês em que a pessoa pediu, e ainda com um teto', () => {
  const { store } = app(0), x = new XClient(store, '');
  store.db.reads[new Date().toISOString().slice(0, 7)] = MONTH_LIMIT - 1;
  assert.equal(x.full, true);
  store.liftLimit();
  assert.equal(x.full, false);
  store.config.freeMonth = '2020-01';
  assert.equal(x.full, true, 'no mês seguinte volta ao normal sozinho');
});

test('busca nos quadros: acha notas, comentários e gráficos, sem acento e sem palavra vazia', () => {
  const boards = [{ id: 'b', name: 'Estudos de Rive', items: [
    { id: '1', type: 'note', text: 'Malha com 12 pontos na cabeça' }, { id: '2', type: 'comment', messages: [{ text: 'testar a física do cabelo' }] },
    { id: '3', type: 'chart', title: 'Preços', labels: ['Cadet'] }, { id: '4', type: 'tweet', copy: { text: 'cabeça' } }, { id: '5', type: 'note', text: `${'nada '.repeat(60)} cabeça no fim` }] }];
  assert.deepEqual(findInBoards(boards, 'cabeca').map((r) => r.item).sort(), ['1', '5']);
  assert.match(findInBoards(boards, 'cabeca').find((r) => r.item === '5').text, /^….*cabeça no fim$/);
  assert.deepEqual(findInBoards(boards, 'o que eu anotei sobre física?').map((r) => r.item), ['2']);
  assert.deepEqual(findInBoards(boards, 'cadet').map((r) => r.item), ['3']);
  assert.deepEqual(findInBoards(boards, 'rive').map((r) => r.item), [null]);
  assert.deepEqual(findInBoards(boards, '  '), []);
  assert.deepEqual(words('Qual era a skill de vagas?'), ['skill', 'vagas']);
});
