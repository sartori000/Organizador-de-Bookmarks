// Simula o X e o Gemini para testar o app sem gastar nada.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const calls = { bookmarks: [], gemini: 0, geminiPosts: 0 };
let saved = [];
let geminiStatus = 200;
const founding = [];
let folderCalls = 0;
let translations = 0;
let artCalls = 0;
let groups = null;   // resposta simulada da procura por seções novas
let failOnToken = null;
let buggySize = Infinity;
let busyModel = null;
let retiredModel = null;
let hangingModel = null;
const post = (i) => ({ id: String(i), text: `Post ${i} &amp; Rive https://t.co/a`, created_at: '2026-12-01T00:00:00Z', entities: { urls: [{ url: 'https://t.co/a', display_url: 'rive.app', expanded_url: 'https://rive.app/', title: 'Rive' }] } });

const fake = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const url = new URL(req.url, 'http://x');
  const reply = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (req.method === 'DELETE') throw new Error('o app nunca apaga nada no X');
  if (url.pathname.includes(':batchEmbedContents')) {
    // Vetor de mentira: cada assunto aponta para uma direção.
    const topic = (text) => ['cobrar', 'boneco'].findIndex((w) => text.includes(w)) + 1;
    return reply(200, { embeddings: JSON.parse(body).requests.map((q) => ({ values: Array.from({ length: 768 }, (_, i) => (i === topic(q.content.parts[0].text) ? 1 : 0)) })) });
  }
  if (url.pathname.endsWith('/bookmarks')) {
    const size = Number(url.searchParams.get('max_results'));
    const token = url.searchParams.get('pagination_token');
    if (token && token === failOnToken) return reply(503, {});
    const from = Number(token ?? 0);
    const data = saved.slice(from, from + size);
    calls.bookmarks.push(data.length);
    const next = size < buggySize && from + size < saved.length ? String(from + size) : undefined;
    return reply(200, { ...(data.length ? { data } : {}), meta: { result_count: data.length, next_token: next } });
  }
  if (url.pathname.includes(':generateContent')) {
    calls.gemini++;
    if (hangingModel && url.pathname.includes(hangingModel)) return; // nunca responde
    if (retiredModel && url.pathname.includes(retiredModel)) return reply(404, {});
    if (busyModel && url.pathname.includes(busyModel)) return reply(503, {});
    if (geminiStatus !== 200) return reply(geminiStatus, {});
    const prompt = JSON.parse(body).contents[0].parts[0].text;
    const list = JSON.parse(prompt.slice(prompt.lastIndexOf('\n[') + 1));
    const json = (value) => reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });
    if (prompt.includes('Devolva em "artes"')) { artCalls++; return json({ artes: list.filter((p) => p.legenda.includes('arte')).map((p) => p.n) }); }
    if (prompt.startsWith('Traduza')) { translations++; return json({ textos: list.map((x) => ({ n: x.n, texto: 'en:' + x.texto })) }); }
    if (prompt.includes('Separe em pastas')) { folderCalls++; return json({ pastas: [{ titulo: 'Agentes para vaga', sinopse: 'Como usar IA.', posts: [0, 1, 2, 3, 3, 999] }, { titulo: 'Pequena', sinopse: 'x', posts: [0] }] }); }
    if (prompt.includes('monte as primeiras seções')) { founding.push(list.length); return json({ secoes: [{ nome: 'Pães', descricao: 'd', visual: true, posts: [0] }, { nome: 'Café', descricao: 'd', visual: false, posts: [1] }] }); }
    if (prompt.includes('proponha seções novas')) return json({ secoes: groups?.(list) ?? [] });
    if (prompt.includes('acabaram de ser criadas')) return json({ posts: list.map((p) => ({ n: p.n, secoes: p.texto.includes('vtuber') ? ['VTubers'] : [] })) });
    if (groups) return json({ posts: list.map((p) => ({ n: p.n, secoes: p.texto.includes('solto') ? [] : ['Rive'], resumo: 'x' })) });
    calls.geminiPosts += list.length;
    return reply(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ posts: list.map((p) => ({ n: p.n, secoes: ['rive', 'Tipografia'], resumo: 'Um resumo.' })) }) }] } }] });
  }
  if (url.pathname === '/oembed') return reply(200, { author_name: 'Ana', author_url: 'https://x.com/ana' });
  if (url.pathname === '/2/oauth2/token') return reply(200, { access_token: 'a2', refresh_token: 'r2', expires_in: 7200 });
  reply(404, {});
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${fake.address().port}`;
Object.assign(process.env, { X_API_BASE: base, GEMINI_API_BASE: base, OEMBED_URL: `${base}/oembed`, GEMINI_TIMEOUT: '500', UNDO_TIME: '60', INDEX_PAUSE: '5' });
test.after(() => { fake.closeAllConnections(); fake.close(); });

const { Store } = await import('../lib/store.js');
const { XClient, toPost } = await import('../lib/x.js');
const { Worker } = await import('../lib/worker.js');
const { searchPosts } = await import('../lib/gemini.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { cleanSummary } = await import('../lib/store.js');
const ids = (store) => store.posts().sort((a, b) => b.order - a.order).map((p) => p.id);

function setup(count, sections = true) {
  saved = Array.from({ length: count }, (_, i) => post(count - i));
  Object.assign(calls, { bookmarks: [], gemini: 0, geminiPosts: 0 });
  geminiStatus = 200;
  failOnToken = null;
  buggySize = Infinity;
  busyModel = null;
  retiredModel = null;
  hangingModel = null;
  groups = null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-'));
  const store = new Store(dir);
  store.config = { xClientId: 'id', geminiKey: 'chave' };
  store.saveTokens({ access: 'a', refresh: 'r', expiresAt: Date.now() + 7200_000 });
  store.db.sync.userId = '1';
  store.db.founded = sections;
  if (sections) for (const name of ['Motion', 'Rive', 'Vagas']) store.addSection(name);
  return { dir, store, worker: new Worker(store, new XClient(store, 'http://127.0.0.1/callback')) };
}

test('primeira importação traz e organiza os 800', async () => {
  const { store, worker } = setup(800);
  await worker.run();
  assert.equal(store.posts().length, 800);
  assert.equal(store.pending().length, 0);
  assert.equal(calls.gemini, 40 + 2); // 40 lotes e as pastas das duas seções usadas
  assert.equal(store.readsThisMonth(), 800);
  const newest = store.posts().sort((a, b) => b.order - a.order)[0];
  assert.equal(newest.id, '800');
  assert.equal(newest.text, 'Post 800 & Rive rive.app');
  assert.equal(newest.author.handle, 'ana');
  assert.deepEqual(newest.sections.map((id) => store.db.sections.find((s) => s.id === id).name), ['Rive', 'Tipografia']);
});

test('sem salvo novo: 1 leitura no X e nenhuma chamada ao Gemini', async () => {
  const { worker } = setup(50);
  await worker.run();
  Object.assign(calls, { bookmarks: [], gemini: 0 });
  await worker.run({ force: true });
  assert.deepEqual(calls.bookmarks, [1]);
  assert.equal(calls.gemini, 0);
});

test('abrir de novo em menos de 10 minutos não consulta nada', async () => {
  const { worker } = setup(5);
  await worker.run();
  Object.assign(calls, { bookmarks: [], gemini: 0 });
  await worker.run();
  assert.deepEqual(calls.bookmarks, []);
  assert.equal(calls.gemini, 0);
});

test('com salvos novos, só os novos vão para o Gemini', async () => {
  const { store, worker } = setup(50);
  await worker.run();
  saved.unshift(post(103), post(102), post(101));
  calls.geminiPosts = 0;
  await worker.run({ force: true });
  assert.equal(calls.geminiPosts, 3);
  assert.deepEqual(calls.bookmarks.slice(-2), [1, 5]);
  assert.deepEqual(store.posts().sort((a, b) => b.order - a.order).slice(0, 4).map((p) => p.id), ['103', '102', '101', '50']);
});

test('importação interrompida continua de onde parou', async () => {
  const { store, worker } = setup(250);
  failOnToken = '90';
  await worker.run();
  assert.equal(store.posts().length, 90);
  assert.match(worker.xError, /503/);
  failOnToken = null;
  calls.bookmarks = [];
  await worker.run();
  assert.equal(store.posts().length, 250);
  assert.equal(store.readsThisMonth(), 250, 'reler no mesmo dia não conta');
});

test('busca de novos interrompida não perde nenhum', async () => {
  const { store, worker } = setup(30);
  await worker.run();
  saved.unshift(...Array.from({ length: 35 }, (_, i) => post(135 - i)));
  failOnToken = '5';
  await worker.run({ force: true });
  assert.equal(store.posts().length, 30);
  failOnToken = null;
  await worker.run({ force: true });
  assert.equal(store.posts().length, 65);
});

test('limite do Gemini guarda os pendentes e retoma depois', async () => {
  const { dir, store, worker } = setup(30);
  geminiStatus = 429;
  await worker.run();
  assert.equal(store.pending().length, 30);
  assert.equal(calls.gemini, 3, 'tentou os três modelos');
  await worker.run();
  assert.equal(calls.gemini, 3, 'não insiste antes da hora');
  geminiStatus = 200;
  await worker.run({ force: true });
  assert.equal(new Store(dir).pending().length, 0);
  clearTimeout(worker.timer);
});

test('seção apagada não é recriada pela IA', async () => {
  const { store, worker } = setup(1);
  store.addSection('Tipografia');
  store.removeSection(store.findSection('tipografia').id);
  await worker.run();
  assert.equal(store.findSection('Tipografia'), undefined);
  assert.equal(store.posts()[0].sections.length, 1);
});

test('token vencido é renovado antes de ler', async () => {
  const { store, worker } = setup(1);
  store.tokens.expiresAt = 0;
  await worker.run();
  assert.equal(store.tokens.access, 'a2');
  assert.equal(store.posts().length, 1);
});

test('post longo usa o texto completo e ignora links perigosos', () => {
  const p = toPost({ id: '1', text: 'curto…', note_tweet: { text: 'texto longo completo' }, entities: { urls: [{ url: 'https://t.co/b', expanded_url: 'javascript:alert(1)' }] } }, 1);
  assert.equal(p.text, 'texto longo completo');
  assert.deepEqual(p.links, []);
});

test('contorna o bug do X que para de paginar com páginas grandes', async () => {
  const { store, worker } = setup(300);
  buggySize = 80;
  await worker.run();
  assert.equal(store.posts().length, 300);
  assert.equal(store.readsThisMonth(), 300);
});

test('quem importou pela metade na versão antiga completa sem repetir nem reorganizar', async () => {
  const { store, worker } = setup(300);
  const all = saved;
  saved = all.slice(0, 99);
  await worker.run();
  delete store.db.sync.importVersion;
  saved = all;
  calls.geminiPosts = 0;
  await worker.run({ force: true });
  assert.equal(store.posts().length, 300);
  assert.equal(calls.geminiPosts, 201);
  assert.deepEqual(store.posts().sort((a, b) => b.order - a.order).map((p) => Number(p.id)), Array.from({ length: 300 }, (_, i) => 300 - i));
});

test('modelo do Gemini lotado: usa o próximo', async () => {
  const { store, worker } = setup(30);
  busyModel = 'gemini-3.5-flash-lite';
  await worker.run();
  assert.equal(store.pending().length, 0);
  assert.equal(worker.geminiError, null);
  assert.ok(calls.gemini <= 3 + 2, 'só insiste no lotado uma vez; mais as pastas de duas seções');
});

test('modelo aposentado não esconde o motivo real da falha', async () => {
  const { worker } = setup(1);
  geminiStatus = 429;
  retiredModel = 'gemini-3-flash-preview';
  await worker.run();
  assert.match(worker.geminiError, /Limite gratuito/);
  clearTimeout(worker.timer);
});

test('busca mais antigos continua de onde parou e respeita a trava mensal', async () => {
  const { store, worker } = setup(2500);
  await worker.run();
  assert.equal(store.posts().length, 1080);
  assert.equal(store.db.sync.hasOlder, true);
  saved.unshift(post(9001));
  calls.bookmarks = [];
  await worker.run({ older: 200 });
  assert.equal(store.posts().length, 1080 + 270); // 1 novo + 269: o X simulado pagina por posição, então o novo desloca a lista em 1
  assert.ok(calls.bookmarks.length <= 6, 'não relê o que já tinha');
  await worker.run({ older: 5000 });
  assert.ok(store.readsThisMonth() <= 1500);
  assert.equal(store.db.sync.importDone, true);
  assert.equal(store.db.sync.hasOlder, true);
  assert.equal(worker.xError, null);
  assert.equal(store.posts().sort((a, b) => b.order - a.order)[0].id, '9001');
  assert.equal(new Set(store.posts().map((p) => p.order)).size, store.posts().length);
});

test('sem o ponto de parada guardado, relê do início sem duplicar', async () => {
  const { store, worker } = setup(1400);
  await worker.run();
  store.db.sync.olderToken = undefined;
  await worker.run({ older: 420 });
  assert.equal(store.posts().length, 1400);
  assert.equal(store.readsThisMonth(), 1400);
  assert.equal(store.db.sync.hasOlder, false);
});

test('modelo que não responde: desiste logo e usa o próximo', async () => {
  const { store, worker } = setup(1);
  hangingModel = 'gemini-3.1-flash-lite';
  busyModel = 'gemini-3.5-flash-lite';
  await worker.run();
  assert.equal(store.pending().length, 0);
});

test('sem seção com assunto em comum vira seção nova, inclusive para posts já organizados', async () => {
  const { store, worker } = setup(0);
  saved = [...Array.from({ length: 20 }, (_, i) => ({ id: String(500 - i), text: i < 12 ? 'solto vtuber' : 'solto qualquer' })), { id: '10', text: 'boneco rive de vtuber' }, { id: '9', text: 'outro de rive' }];
  groups = (list) => [
    { nome: 'VTubers', descricao: 'd', visual: true, posts: list.filter((p) => p.texto.includes('vtuber')).map((p) => p.n) },
    { nome: 'Pequena demais', descricao: 'd', visual: false, posts: [0, 1] },
  ];
  await worker.run();
  const section = store.findSection('VTubers');
  assert.equal(section.visual, true);
  assert.equal(store.findSection('Pequena demais'), undefined);
  assert.equal(store.posts().filter((p) => p.sections.includes(section.id)).length, 13);
  assert.equal(store.db.posts['10'].sections.length, 2, 'continua em Rive também');
  assert.equal(store.db.posts['9'].sections.length, 1);
  assert.equal(store.db.check, undefined);
  const before = calls.gemini;
  await worker.run({ force: true });
  assert.equal(calls.gemini, before, 'não procura de novo sem novidade');
});

test('remover: dá para desfazer, sai só do app e não volta', async () => {
  const { dir, store, worker } = setup(5);
  await worker.run();
  worker.remove('5');
  worker.undoRemove('5');
  await wait(100);
  assert.equal(store.posts().length, 5);
  worker.remove('5');
  await wait(100);
  assert.equal(store.db.trash['5'].from, 'app');
  await worker.run({ force: true });
  assert.deepEqual(ids(store), ['4', '3', '2', '1']);
  calls.bookmarks = [];
  const again = new Store(dir); // fechou e abriu o app
  await new Worker(again, new XClient(again, 'http://127.0.0.1/callback')).run({ force: true });
  assert.deepEqual(calls.bookmarks, [1], 'o topo não mudou no X: gasta uma leitura só');
});

test('tirou dos salvos no X: sai do app; salvou de novo: volta organizado', async () => {
  const { store, worker } = setup(50);
  await worker.run();
  const [top] = saved;
  saved = saved.filter((p) => !['50', '48'].includes(p.id));
  await worker.run({ force: true });
  assert.equal(store.posts().length, 48);
  assert.equal(store.db.trash['50'].from, 'x');
  saved.unshift(top);
  calls.geminiPosts = 0;
  await worker.run({ force: true });
  assert.equal(ids(store)[0], '50');
  assert.equal(calls.geminiPosts, 0);
});

test('post salvo de novo vai para o topo sem apagar os outros', async () => {
  const { store, worker } = setup(40);
  await worker.run();
  saved = [saved[9], ...saved.filter((_, i) => i !== 9)];
  await worker.run({ force: true });
  assert.equal(store.posts().length, 40);
  assert.equal(ids(store)[0], '31');
});

test('lista do X veio quase vazia: não apaga em massa', async () => {
  const { store, worker } = setup(200);
  await worker.run();
  saved = saved.slice(150);
  await worker.run({ force: true });
  assert.equal(store.posts().length, 200);
});

test('reler detalhes completa conversa e mídia sem mexer no resto', async () => {
  const { store, worker } = setup(120);
  await worker.run();
  const reads = store.readsThisMonth();
  saved = saved.map((p) => ({ ...p, conversation_id: '77', attachments: { media_keys: ['7_1'] }, public_metrics: { like_count: 9 } }));
  await worker.run({ details: true });
  const p = store.db.posts['60'];
  assert.deepEqual([p.conversation, p.media, p.likes, p.organized, p.author.handle], ['77', 'video', 9, true, 'ana']);
  assert.equal(store.readsThisMonth(), reads);
});

test('busca por assunto acha sem a palavra exata aparecer na tela', async () => {
  const { store, worker } = setup(0);
  saved = [{ id: '1', text: 'como cobrar em dólar' }, ...Array.from({ length: 30 }, (_, i) => ({ id: String(100 + i), text: 'boneco animado' }))];
  await worker.run();
  await wait(200); // o índice continua depois da organização
  assert.equal(worker.status().indexing, 0);
  assert.deepEqual((await searchPosts(store, 'cobrar cliente gringo')).map((r) => r.id), ['1']);
});

test('resgate da semana: cinco antigos, iguais a semana toda', async () => {
  const { store, worker } = setup(100);
  await worker.run();
  const first = store.rescue();
  assert.equal(first.length, 5);
  assert.deepEqual(store.rescue(), first);
  assert.ok(first.every((id) => Number(id) <= 70), 'só dos mais antigos');
  store.db.rescue.week = 'outra';
  assert.ok(store.rescue().every((id) => !first.includes(id)), 'não repete na semana seguinte');
});

test('ordem das seções fica salva', () => {
  const { dir, store } = setup(0);
  const order = store.db.sections.map((s) => s.id).reverse();
  store.reorderSections(order);
  store.save();
  assert.deepEqual(new Store(dir).db.sections.map((s) => s.id), order);
});

test('resumo que não resume nada é descartado', () => {
  for (const s of ['Post sem conteúdo suficiente para análise.', 'O conteúdo é insuficiente para análise.', 'O post está vazio.']) assert.equal(cleanSummary(s), '');
  for (const s of ['Animar sem gastar nada no Rive.', 'Dicas de conteúdo para fechar clientes.', 'Demonstração sem código de um jogo.']) assert.equal(cleanSummary(s), s);
});

test('arte sem seção vai para referências, uma vez só, e a escolha da pessoa vale', async () => {
  const { store, worker } = setup(0);
  const media = (kind) => ({ attachments: { media_keys: [kind + '_1'] } });
  saved = [{ id: '3', text: 'solto arte', ...media(3) }, { id: '2', text: 'solto piada', ...media(3) }, { id: '1', text: 'solto arte sem foto' }];
  groups = () => [];
  artCalls = 0;
  await worker.run();
  assert.deepEqual(['3', '2', '1'].map((id) => store.db.posts[id].art), [true, false, undefined]);
  store.setReference('3', false);
  await worker.run({ force: true });
  assert.equal(artCalls, 1);
  assert.equal(store.db.posts['3'].ref, false);
});

test('conta nova: as seções saem dos salvos da própria pessoa', async () => {
  const { store, worker } = setup(100, false);
  assert.equal(store.db.sections.length, 0);
  founding.length = 0;
  await worker.run();
  assert.deepEqual(founding, [100], 'monta as seções uma vez, olhando todos');
  assert.deepEqual(store.db.sections.slice(0, 2).map((s) => [s.name, s.visual]), [['Pães', true], ['Café', false]]);
  assert.equal(store.pending().length, 0);
  for (const s of [...store.db.sections]) store.removeSection(s.id);
  saved.unshift(...Array.from({ length: 35 }, (_, i) => post(200 - i)));
  await worker.run({ force: true });
  assert.equal(founding.length, 1, 'apagou todas de propósito: não refaz');
});

test('status: criar, renomear e apagar', () => {
  const { dir, store } = setup(0);
  store.db.posts.a = { id: 'a', text: '', links: [], sections: [] };
  store.addStatus('Pra ver');
  const { id } = store.db.statuses.at(-1);
  store.setStatus('a', id);
  store.renameStatus(id, 'Ver depois');
  assert.throws(() => store.addStatus('ver DEPOIS'), /Já existe/);
  assert.throws(() => store.setStatus('a', 'inventado'));
  store.save();
  assert.equal(new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'bm-'))).db.sections.length, 0, 'instalação nova começa sem seções');
  assert.deepEqual(new Store(dir).db.statuses.map((s) => s.name), ['Quero testar', 'Já usei', 'Ver depois']);
  store.removeStatus(id);
  assert.equal(store.db.posts.a.status, null);
});

test('fechar o app logo depois de remover conclui a remoção', () => {
  const { store, worker } = setup(0);
  store.db.posts.a = { id: 'a', text: '', links: [], sections: [] };
  worker.remove('a');
  worker.finishRemovals();
  assert.equal(store.db.posts.a, undefined);
  assert.ok(store.db.trash.a);
});

test('resumos: monta as pastas uma vez por seção e só refaz quando ela cresce', async () => {
  const { store, worker } = setup(40);
  folderCalls = 0;
  await worker.run();
  assert.equal(folderCalls, 2);
  const [folder] = store.db.folders;
  assert.equal(store.db.folders.length, 2, 'pasta com poucos posts é descartada');
  assert.deepEqual([folder.title, folder.posts], ['Agentes para vaga', ['40', '39', '38', '37']]);
  await worker.run({ force: true });
  assert.equal(folderCalls, 2, 'nada novo, nenhuma chamada');
  saved.unshift(...Array.from({ length: 10 }, (_, i) => post(110 - i)));
  await worker.run({ force: true });
  assert.equal(folderCalls, 4);
  assert.equal(store.db.folders.find((f) => f.section === folder.section).id, folder.id, 'a pasta que continua é a mesma');
  const colors = (s) => s.db.folders.map((f) => [f.id, f.color]);
  assert.equal(store.db.folders.find((f) => f.id === folder.id).color, folder.color, 'e com a mesma cor');
  assert.notEqual(store.db.folders[0].color, store.db.folders[1].color);
  for (const f of store.db.folders) delete f.color; // pastas de antes das cores existirem
  store.save();
  const reopened = new Store(store.dir);
  assert.ok(reopened.db.folders.every((f) => Number.isInteger(f.color)));
  assert.deepEqual(colors(new Store(store.dir)), colors(reopened), 'a cor continua a mesma ao reabrir o app');
  const order = store.db.folders.map((f) => f.id);
  store.reorderFolders([...order].reverse());
  assert.deepEqual(store.db.folders.map((f) => f.id), [...order].reverse(), 'a ordem que a pessoa arrastou');
  assert.throws(() => store.reorderFolders(['nao-existe']));
  saved.unshift(...Array.from({ length: 10 }, (_, i) => post(130 - i)));
  await worker.run({ force: true });
  assert.deepEqual(store.db.folders.map((f) => f.id), [...order].reverse(), 'refazer as pastas não desfaz a ordem');
  store.removeSection(folder.section);
  assert.equal(store.db.folders.length, 1);
});

test('mídia: foto, vídeo e GIF são reconhecidos pelo código do X', () => {
  const kind = (...keys) => toPost({ id: '1', text: '', attachments: { media_keys: keys } }, 0).media;
  assert.deepEqual([kind('3_1'), kind('7_1'), kind('13_1'), kind('16_1'), kind('3_1', '16_2'), kind('16_1', '7_2'), kind()], ['photo', 'video', 'video', 'gif', 'gif', 'video', null]);
});

test('post-its: colar, mover de post, escrever e tirar', () => {
  const { store } = setup(0);
  store.db.posts.a = { id: 'a', text: '', links: [], sections: [] };
  store.db.posts.b = { id: 'b', text: '', links: [], sections: [] };
  store.saveNote('a', { id: 'n1', x: 0.8, y: 2, text: 'ideia' });
  assert.deepEqual(store.db.posts.a.notes, [{ id: 'n1', x: 0.8, y: 1, text: 'ideia', color: 0 }], 'a posição fica dentro do tweet');
  store.saveNote('a', { id: 'n1', x: 0.8, y: 1, text: 'ideia', color: 2 });
  assert.equal(store.db.posts.a.notes[0].color, 2, 'a cor que a pessoa escolheu');
  store.saveNote('b', { id: 'n1', x: 0.1, y: 0.2, text: 'ideia boa' });
  assert.equal(store.db.posts.a.notes, undefined, 'mudou de post');
  assert.equal(store.db.posts.b.notes[0].text, 'ideia boa');
  assert.throws(() => store.saveNote('nao-existe', { id: 'n2' }));
  store.removeNote('n1');
  assert.equal(store.db.posts.b.notes, undefined);
  store.setStatusColor('test', '#ff6b6b');
  assert.equal(store.db.statuses[0].color, '#ff6b6b');
  assert.throws(() => store.setStatusColor('test', 'red'));
});

test('resgate: atualizar troca os cinco', async () => {
  const { store, worker } = setup(100);
  await worker.run();
  const first = store.rescue();
  const second = store.rescue(true);
  assert.equal(second.length, 5);
  assert.ok(second.every((id) => !first.includes(id)));
  assert.deepEqual(store.rescue(), second, 'fica até atualizar de novo');
});

test('arte sai do "Sem seção" e vai para Artes', () => {
  const { dir, store } = setup(0);
  const add = (id, more) => { store.db.posts[id] = { id, text: '', links: [], sections: [], organized: true, media: 'photo', ...more }; };
  const [motion] = store.db.sections;
  add('a', { art: true }); add('b', { art: false }); add('c', { art: true, sections: [motion.id] }); add('d', { art: true, manual: true }); add('e', { art: true, ref: false });
  store.save();
  const again = new Store(dir);
  const arts = again.db.sections.find((s) => s.name === 'Artes');
  const inside = () => again.posts().filter((p) => p.sections.includes(arts.id)).map((p) => p.id);
  assert.deepEqual([arts.visual, inside()], [true, ['a']]);
  again.setReference('b', true);
  again.setReference('a', false);
  assert.deepEqual(inside(), ['b']);
  again.renameSection(arts.id, 'Desenhos');
  again.removeSection(arts.id);
  again.save();
  assert.ok(!new Store(dir).db.sections.some((s) => s.art), 'apagada, não volta');
});

test('língua: traduz uma vez o que a IA escreveu e respeita o que a pessoa escreveu', async () => {
  const { dir, store, worker } = setup(40);
  store.addSection('Minha', '', false, true);
  await worker.run();
  translations = 0;
  store.setLang('en');
  await worker.run({ force: true });
  const names = () => store.db.sections.map((s) => store.sectionName(s));
  assert.ok(names().includes('en:Rive') && names().includes('Minha'));
  assert.equal(store.tr('Um resumo.'), 'en:Um resumo.');
  assert.equal(store.findSection('en:Rive').name, 'Rive');
  const before = translations;
  await worker.run({ force: true });
  store.setLang('pt');
  await worker.run({ force: true });
  assert.ok(names().includes('Rive'));
  store.setLang('en');
  await worker.run({ force: true });
  assert.equal(translations, before, 'volta a usar a tradução guardada');
  assert.ok(new Store(dir).db.sections.length);
  saved.unshift(post(900));
  await worker.run({ force: true });
  assert.equal(store.db.posts['900'].lang, 'en', 'o que nasce em inglês não é traduzido');
  assert.equal(translations, before);
});

test('língua: traduz primeiro o que está na tela, e trocar de língua no meio não joga nada fora', async () => {
  const { store, worker } = setup(40);
  await worker.run();
  const old = store.posts().sort((a, b) => a.order - b.order)[0];
  old.summary = 'O mais antigo.';
  const saves = [];
  const { saveTranslations } = store;
  store.saveTranslations = function (pairs, lang) { saves.push([lang, pairs.map(([text]) => text)]); return saveTranslations.call(this, pairs, lang); };
  store.setLang('en');
  worker.translateFirst([old.id, 'nao-existe', 7]);
  assert.ok(store.waiting(old.summary, old.lang));
  const running = worker.run({ force: true });
  while (worker.step !== 'translating') await new Promise((r) => setTimeout(r, 1));
  store.setLang('pt'); // no meio do pedido
  await running;
  assert.deepEqual(saves[0], ['en', ['O mais antigo.']]);
  store.setLang('en');
  assert.equal(store.tr(old.summary, old.lang), 'en:O mais antigo.');
  store.translationFailed(['Pulado.'], 'en'); store.translationFailed(['Pulado.'], 'en');
  assert.ok(store.waiting('Pulado.'), 'pede de novo o que a IA pulou');
  store.translationFailed(['Pulado.'], 'en');
  assert.ok(!store.waiting('Pulado.'), 'mas não para sempre');
});
