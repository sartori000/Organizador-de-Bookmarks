import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Boards } from '../lib/boards.js';
import { SHAPES, anchor, connect, route, head, shapePath, strokePath } from '../public/lines.js';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quadros-'));

test('o quadro guarda só o que mudou e continua igual ao abrir de novo', () => {
  const dir = folder();
  const boards = new Boards(dir);
  const { id } = boards.add('Ideias');
  boards.change(id, [{ id: 'a', type: 'note', text: 'oi' }, { id: 'b', type: 'tweet', post: '123' }]);
  boards.change(id, [{ id: 'a', type: 'note', text: 'mudou' }], ['b']);
  assert.deepEqual(new Boards(dir).list, [{ id, name: 'Ideias', items: { a: { id: 'a', type: 'note', text: 'mudou' } } }]);
  fs.rmSync(dir, { recursive: true });
});

test('apagar um quadro dá para desfazer, e a cópia não mexe no original', () => {
  const dir = folder();
  const boards = new Boards(dir);
  const first = boards.add('Um');
  boards.change(first.id, [{ id: 'a', type: 'note', text: '1' }]);
  const copy = boards.add('Dois', first.id);
  boards.change(copy.id, [{ id: 'a', type: 'note', text: '2' }]);
  assert.equal(boards.list[0].items.a.text, '1');
  boards.remove(first.id);
  assert.equal(new Boards(dir).list.length, 1);
  boards.restore(first.id);
  assert.equal(boards.list.at(-1).items.a.text, '1');
  assert.throws(() => boards.remove('nada'));
  assert.throws(() => boards.add('  '));
  fs.rmSync(dir, { recursive: true });
});

test('um item inválido não entra, e nada do pedido é guardado pela metade', () => {
  const dir = folder();
  const boards = new Boards(dir);
  const { id } = boards.add('Um');
  for (const bad of [{ id: 'x', type: 'script' }, { id: '__proto__', type: 'note' }, { id: 'y', type: 'tweet', post: '1&x=2' }, null])
    assert.throws(() => boards.change(id, [{ id: 'ok', type: 'note' }, bad]));
  assert.deepEqual(boards.list[0].items, {});
  fs.rmSync(dir, { recursive: true });
});

const box = (x, y, w = 100, h = 100) => ({ x, y, w, h });
const inside = (p, q, r) => Math.max(p[0], q[0]) > r.x + 1 && Math.min(p[0], q[0]) < r.x + r.w - 1 && Math.max(p[1], q[1]) > r.y + 1 && Math.min(p[1], q[1]) < r.y + r.h - 1;

test('a seta sai do lado que olha para o outro item', () => {
  const [a, b] = connect({ box: box(0, 0) }, { box: box(300, 0) });
  assert.deepEqual([a.x, a.y, b.x, b.y], [100, 50, 300, 50]);
  const [c, d] = connect({ box: box(0, 0) }, { box: box(0, 300) });
  assert.deepEqual([c.x, c.y, d.x, d.y], [50, 100, 50, 300]);
  assert.deepEqual(connect({ box: box(0, 0), side: 'n' }, { x: 50, y: 400 })[0].dir, [0, -1]); // lado escolhido à mão é respeitado
});

test('a seta em cotovelo só faz ângulos retos e não atravessa os itens, em qualquer posição', () => {
  const from = box(0, 0);
  for (let x = -400; x <= 400; x += 80) for (let y = -400; y <= 400; y += 80) {
    if (Math.abs(x) < 160 && Math.abs(y) < 160) continue;
    const to = box(x, y);
    for (const side of [undefined, 'n', 'e', 's', 'w']) {
      const [a, b] = connect({ box: from, side }, { box: to });
      const { points, d } = route({ kind: 'elbow', thick: 2, start: 'none', end: 'triangle' }, a, b, [from, to]);
      assert.ok(!d.includes('NaN'));
      for (let i = 1; i < points.length; i++) {
        const [p, q] = [points[i - 1], points[i]];
        assert.ok(p[0] === q[0] || p[1] === q[1], `torta em ${x},${y}`);
        assert.ok(!inside(p, q, from) && !inside(p, q, to), `atravessa em ${x},${y} lado ${side}`);
      }
    }
  }
});

test('todas as setas, pontas e formas têm desenho válido, até com tamanho zero', () => {
  for (const kind of ['straight', 'curve', 'elbow']) for (const end of ['none', 'arrow', 'triangle', 'circle', 'diamond']) for (const far of [0, 5, 300]) {
    const [a, b] = connect({ x: 0, y: 0 }, { x: far, y: far / 2 });
    const r = route({ kind, thick: 20, start: end, end }, a, b);
    assert.ok(!/NaN|undefined/.test(r.d + r.middle + head(end, r.start, 20).d + head(end, r.end, 1).d), `${kind} ${end} ${far}`);
  }
  for (const kind of SHAPES) {
    assert.match(shapePath(kind, 160, 90), /^M/);
    assert.ok(!/NaN|undefined/.test(shapePath(kind, 1, 1)));
    for (const side of 'nesw') assert.ok(Number.isFinite(anchor({ ...box(0, 0), kind }, side).x));
  }
  assert.ok(!strokePath([1, 1]).includes('NaN'));
});
