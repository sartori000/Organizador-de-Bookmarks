// Simula um mês de uso e mede quantas leituras pagas e chamadas ao Gemini o app faz.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let saved = [];
let day = 0;
const seen = { requests: 0, reads: 0, billed: new Set(), gemini: 0, index: 0, geminiPosts: [], other: 0 };

const fake = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const url = new URL(req.url, 'http://x');
  const reply = (value) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname.endsWith('/bookmarks')) {
    const size = Number(url.searchParams.get('max_results'));
    const from = Number(url.searchParams.get('pagination_token') ?? 0);
    const data = saved.slice(from, from + size).map((id) => ({ id, text: `Post ${id}` }));
    seen.requests++;
    seen.reads += data.length;
    data.forEach((p) => seen.billed.add(`${day}:${p.id}`)); // o X não cobra o mesmo post duas vezes no dia
    return reply({ data, meta: { next_token: from + size < saved.length ? String(from + size) : undefined } });
  }
  if (url.pathname.includes(':generateContent')) {
    const prompt = JSON.parse(body).contents[0].parts[0].text;
    const list = JSON.parse(prompt.slice(prompt.lastIndexOf('\n[') + 1));
    seen.gemini++;
    if (prompt.includes('Separe em pastas')) { seen.folders = (seen.folders ?? 0) + 1; return reply({ candidates: [{ content: { parts: [{ text: '{"pastas":[]}' }] } }] }); }
    seen.geminiPosts.push(...list.map((p) => p.texto));
    return reply({ candidates: [{ content: { parts: [{ text: JSON.stringify({ posts: list.map((p) => ({ n: p.n, secoes: ['Rive'], resumo: 'x' })) }) }] } }] });
  }
  if (url.pathname.includes(':batchEmbedContents')) {
    seen.index++;
    return reply({ embeddings: JSON.parse(body).requests.map(() => ({ values: Array(768).fill(1) })) });
  }
  if (url.pathname === '/oembed') return reply({ author_name: 'Ana', author_url: 'https://x.com/ana' });
  seen.other++;
  reply({});
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${fake.address().port}`;
Object.assign(process.env, { X_API_BASE: base, GEMINI_API_BASE: base, OEMBED_URL: `${base}/oembed` });
test.after(() => fake.close());

const { web } = await import('../lib/links.js');
web.isPublic = async () => false; // nenhum teste sai para a internet
const { Store } = await import('../lib/store.js');
const { XClient, MONTH_LIMIT } = await import('../lib/x.js');
const { Worker } = await import('../lib/worker.js');

function setup() {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'bm-')));
  store.config = { xClientId: 'id', geminiKey: 'chave' };
  store.saveTokens({ access: 'a', refresh: 'r', expiresAt: Date.now() + 7200_000 });
  store.db.sync.userId = '1';
  store.addSection('Rive');
  store.db.founded = true;
  return { store, worker: new Worker(store, new XClient(store, 'http://127.0.0.1/callback')) };
}

test('um mês: 800 salvos, depois 100 novos, app aberto 8 horas por dia', async (t) => {
  const { store, worker } = setup();
  saved = Array.from({ length: 800 }, (_, i) => `antigo${800 - i}`);
  await worker.run();
  const first = { billed: seen.billed.size, gemini: seen.gemini };

  let created = 0;
  for (day = 1; day <= 30; day++) {
    for (let check = 0; check < 16; check++) {
      if (created < 100 && created < (day * 16 + check - 15) * 100 / 480) saved.unshift(`novo${++created}`);
      store.db.sync.lastSync = 0; // passou mais de 10 minutos
      await worker.run();
    }
  }
  const month = { billed: seen.billed.size - first.billed, gemini: seen.gemini - first.gemini };
  t.diagnostic(`primeira leva: ${first.billed} leituras cobradas, ${first.gemini} chamadas ao Gemini`);
  t.diagnostic(`mês seguinte: ${month.billed} leituras cobradas, ${month.gemini} chamadas ao Gemini, ${created} posts novos`);
  t.diagnostic(`contador do app: ${store.readsThisMonth()}`);

  assert.equal(store.posts().length, 900);
  assert.equal(seen.geminiPosts.length, 900);
  assert.ok(seen.folders <= 2, 'as pastas só são refeitas quando a seção cresce bastante');
  assert.equal(new Set(seen.geminiPosts).size, 900, 'nenhum post vai duas vezes para o Gemini');
  assert.equal(first.billed, 800);
  assert.ok(month.billed <= 300, `gastou ${month.billed} leituras`);
  assert.equal(seen.other, 0);
  assert.equal(store.readsThisMonth(), 900, 'o contador ignora repetidos do mesmo dia (aqui tudo cai no dia de hoje)');
});

test('trava mensal impede gasto descontrolado', async () => {
  const { store, worker } = setup();
  saved = ['a'];
  await worker.run();
  store.countReads(Array.from({ length: MONTH_LIMIT }, (_, i) => `x${i}`));
  seen.requests = 0;
  store.db.sync.lastSync = 0;
  await worker.run();
  assert.equal(seen.requests, 0);
  assert.match(worker.xError, /trava/i);
});
