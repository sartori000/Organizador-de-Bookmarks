import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { tidyPlan, subject } from '../lib/assistant.js';
import { Files } from '../lib/files.js';
import { arrange, layers } from '../public/plan.js';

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

test('nenhum bloco ou post fica em cima de outro, nos três formatos', () => {
  const arrows = [[0, 1], [1, 2], [2, 3], [2, 4], [3, 5], [4, 5], [5, 1], [0, 6], [0, 7], [7, 8]].map(([from, to]) => ({ from, to, text: '' }));
  for (const format of ['fluxograma', 'mapa', 'colunas']) {
    const blocks = Array.from({ length: 9 }, (_, i) => ({ column: format === 'colunas' ? `Tema ${i % 3}` : '' }));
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
