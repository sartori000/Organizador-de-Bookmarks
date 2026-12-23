import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { tidyPlan, subject, numbersIn, counts } from '../lib/assistant.js';
import { tidyNotes, domain } from '../lib/research.js';
import { Boards } from '../lib/boards.js';
import { Files } from '../lib/files.js';
import { arrange, layers, shelve } from '../public/plan.js';

const posts = Array.from({ length: 6 }, (_, i) => ({ id: `10${i}` }));

test('o que a IA devolve errado não chega ao quadro', () => {
  assert.equal(tidyPlan(null, posts), null);
  assert.equal(tidyPlan({ blocos: [] }, posts), null);
  const plan = tidyPlan({
    formato: 'inventado', titulo: 'Plano', blocos: [
      { n: 5, tipo: 'inicio', titulo: 'Um', texto: 'a', posts: [0, 0, 99, -1, 1, 2] },
      { n: 5, titulo: 'repetido', posts: [] },
      { n: 7, tipo: 'decisao', titulo: 'Dois?', posts: [0] },
      { n: 8, tipo: 'nada', titulo: 'Três', posts: [] },
      { n: 9, titulo: 'Solto', posts: [] },
    ], setas: [{ de: 5, para: 7, texto: 'Próximo' }, { de: 5, para: 7 }, { de: 7, para: 7 }, { de: 7, para: 40 }, { de: 7, para: 8, texto: 'Sim' }],
  }, posts);
  assert.equal(plan.format, 'fluxograma');
  assert.deepEqual(plan.blocks.map((b) => b.title), ['Um', 'Dois?', 'Três', 'Solto']);
  assert.deepEqual(plan.blocks[0].posts, ['100', '101']);
  assert.deepEqual(plan.blocks[1].posts, [], 'o mesmo post não aparece duas vezes');
  assert.ok(plan.blocks[1].saved, 'mas o bloco continua marcado como vindo dos salvos');
  assert.ok(!plan.blocks[2].saved);
  assert.deepEqual(plan.arrows, [{ from: 0, to: 1, text: '' }, { from: 1, to: 2, text: 'Sim' }, { from: 2, to: 3, text: '' }]);
});

test('a busca usa o assunto, e não o "monte um fluxograma"', () => {
  assert.equal(subject('Monte um fluxograma sobre como automatizar vagas'), 'como automatizar vagas');
  assert.equal(subject('Make a mind map about Rive games'), 'Rive games');
  assert.equal(subject('como usar o Rive CLI'), 'como usar o Rive CLI');
});

test('nenhum bloco ou post fica em cima de outro, em nenhum formato', () => {
  const arrows = [[0, 1], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5], [5, 1], [0, 6], [0, 7], [7, 8]].map(([from, to]) => ({ from, to, text: '' }));
  for (const format of ['fluxograma', 'mapa', 'colunas', 'analise']) {
    const blocks = Array.from({ length: 9 }, (_, i) => ({ column: ['colunas', 'analise'].includes(format) ? `Tema ${i % 3}` : '' }));
    const cells = blocks.map((_, i) => ({ h: 90 + i * 11, posts: i % 3 ? [300 + i * 20, 410] : [] }));
    const out = arrange({ format, blocks, arrows }, cells);
    const boxes = out.blocks.flatMap((b, i) => [{ ...b, h: cells[i].h }, ...out.posts[i].map((p, k) => ({ ...p, h: cells[i].posts[k] }))]);
    assert.equal(boxes.length, 21);
    for (const a of boxes) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + 320 <= out.w && a.y + a.h <= out.h + 0.01, format);
      for (const b of boxes) assert.ok(a === b || a.x + 320 <= b.x || b.x + 320 <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, format);
    }
  }
});

test('um fluxo que volta para trás não trava a conta das colunas', () => {
  const { depth, back } = layers(3, [{ from: 0, to: 1 }, { from: 1, to: 2 }, { from: 2, to: 0 }]);
  assert.deepEqual(depth, [0, 1, 2]);
  assert.equal(back.size, 1);
});

test('arquivos de fora ficam em uma pasta própria, e os que ninguém usa saem', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arquivos-'));
  const files = new Files(dir);
  const kept = await files.add(Readable.from([Buffer.from('oi')]), '..\\..\\fora/Meu: guia.PDF');
  assert.equal(kept.kind, 'pdf');
  assert.ok(files.find(kept.file).file.startsWith(path.join(dir, 'arquivos', kept.file)));
  assert.ok(!/[:\\/]/.test(kept.name));
  assert.equal((await files.add(Readable.from([Buffer.from('x')]), 'programa.exe')).kind, 'other');
  await assert.rejects(files.add(Readable.from([]), 'vazio.png'));
  assert.equal(fs.readdirSync(path.join(dir, 'arquivos')).length, 2);
  assert.equal(files.find('../config.json'), null);
  const board = { items: { a: { type: 'file', file: kept.file } } };
  files.tidy([board]);
  assert.equal(fs.readdirSync(path.join(dir, 'arquivos')).length, 2, 'cópias de hoje ficam');
  for (const id of fs.readdirSync(path.join(dir, 'arquivos'))) fs.utimesSync(path.join(dir, 'arquivos', id), 1, 1);
  files.tidy([board]);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'arquivos')), [kept.file]);
  fs.rmSync(dir, { recursive: true });
});

const chart = (more) => ({ tipo: 'barras', titulo: 'G', unidade: '', nomes: ['a', 'b'], series: [{ nome: '', valores: [35, 10] }], origem: 'salvos', contagem: 'nenhuma', ...more });
const facts = { total: 4, porSecao: { Rive: 3, Arte: 1, Vagas: 2 }, porAutor: {}, porMesDePublicacao: { '2026-01': 1, '2026-02': 0 }, porTipo: { comVideo: 2, comImagem: 1, soTexto: 1 } };
const charts = (list, check) => tidyPlan({ formato: 'analise', blocos: [{ n: 0, titulo: 'x' }], graficos: list }, posts, [], { facts, lang: 'pt', sources: '', asked: false, ...check }).charts;

test('número que a IA inventou não passa por dado dos salvos', () => {
  assert.equal(charts([chart()], { sources: 'vendi 35 no Twitter' }).length, 0, 'o 10 não está em lugar nenhum');
  assert.equal(charts([chart()], { sources: 'vendi 35 no Twitter e 10 no site' })[0].origin, 'salvos');
  assert.equal(charts([chart()], { asked: true })[0].origin, 'estimativa');
  assert.equal(charts([chart({ origem: 'estimativa' })]).length, 0, 'estimativa que ninguém pediu fica de fora');
});

test('gráfico sobre a própria coleção usa as contas do app, não as da IA', () => {
  const [types, sections, chosen] = charts([chart({ tipo: 'pizza', contagem: 'tipos' }), chart({ contagem: 'secoes', nomes: [] }), chart({ contagem: 'secoes', nomes: ['vagas', 'Rive'] })]);
  assert.deepEqual([types.kind, types.series[0].values, types.origin], ['pie', [2, 1, 1], 'contado']);
  assert.deepEqual(sections.labels, ['Rive', 'Arte', 'Vagas']);
  assert.deepEqual(chosen.labels, ['Rive', 'Vagas']);
  const now = new Date().toISOString();
  const real = counts({ posts: () => [{ sections: ['s'], media: 'video', createdAt: now }, { sections: [], media: 'photo', createdAt: now, removing: true }], db: { sections: [{ id: 's', name: 'Rive' }] } });
  assert.deepEqual([real.total, real.porSecao, real.porMesDePublicacao], [1, { Rive: 1 }, { [now.slice(0, 7)]: 1 }]);
});

test('gráfico quebrado não chega à tela', () => {
  const all = { sources: '1 2 3', asked: true };
  assert.equal(charts([chart({ nomes: ['a'] }), chart({ series: [] }), chart({ series: [{ nome: '', valores: [1] }] }), chart({ series: [{ nome: '', valores: [1, 'x'] }] }), null], all).length, 0);
  assert.equal(charts([chart({ tipo: 'pizza', series: [{ nome: '', valores: [-1, 2] }] })], all)[0].kind, 'bars');
  const plan = tidyPlan({ formato: 'analise', blocos: [], graficos: [], tabelas: [{ titulo: 'T', colunas: ['Item', 'Preço', 'Posts'], linhas: [{ celulas: ['Rive', 'US$ 9', '1, 21'] }, { celulas: [] }], origem: 'web' }] }, posts);
  assert.deepEqual([plan.charts[0].columns, plan.charts[0].rows], [['Item', 'Preço'], [['Rive', 'US$ 9']]]);
});

test('lê números escritos nos dois jeitos', () => {
  const found = numbersIn('custa US$ 1.449,50 ou 1,200.75, cresceu 12% e tem 3 mil e 10k');
  for (const n of [1449.5, 1200.75, 12, 3000, 10000]) assert.ok(found.has(n), String(n));
});

test('achados da web chegam limpos', () => {
  assert.equal(domain('https://www.rive.app/docs (Source 1)'), 'rive.app');
  assert.equal(domain('sem site'), '');
  assert.deepEqual(tidyNotes([{ text: ' Um  fato ', site: 'rive.app' }, { text: 'um fato', site: 'x.com' }, { text: '' }, null]), [{ text: 'Um fato', site: 'rive.app' }]);
  assert.deepEqual(tidyNotes('nada'), []);
  const plan = tidyPlan({ formato: 'colunas', blocos: [{ n: 0, titulo: 'a', web: [0, 9], posts: [] }, { n: 1, titulo: 'b', web: [0], posts: [2] }] }, posts, [{ text: 'f', site: 'rive.app' }]);
  assert.deepEqual(plan.blocks.map((b) => [b.saved, b.web, b.sites]), [[false, true, ['rive.app']], [true, false, ['rive.app']]]);
});

test('gráficos lado a lado cabem na largura e não se encostam', () => {
  const out = shelve([{ w: 520, h: 300 }, { w: 520, h: 350 }, { w: 900, h: 200 }], 1070);
  assert.deepEqual(out.spots, [{ x: 0, y: 0 }, { x: 550, y: 0 }, { x: 0, y: 380 }]);
  assert.deepEqual([out.w, out.h], [1070, 580]);
});

test('o quadro guarda gráficos', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quadros-'));
  const boards = new Boards(dir), { id } = boards.add('Q');
  boards.change(id, [{ id: 'g', type: 'chart', kind: 'pie', labels: ['a'], series: [{ name: '', values: [1] }] }]);
  assert.equal(new Boards(dir).list[0].items.g.kind, 'pie');
  fs.rmSync(dir, { recursive: true });
});
