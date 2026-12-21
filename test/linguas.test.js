// Garante que nenhum texto do app fique sem tradução.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TEXTS, translate } from '../public/i18n.js';

import { VERSIONS } from '../public/versions.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const known = new Set(TEXTS.map(([pt]) => pt));

test('todo texto tem inglês e espanhol, com os mesmos valores dentro', () => {
  assert.equal(known.size, TEXTS.length, 'texto repetido');
  const values = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [pt, en, es] of TEXTS) assert.ok(en && es && values(pt) === values(en) && values(pt) === values(es), pt);
});

test('todo texto usado na tela está na lista', () => {
  for (const f of ['public/app.js', 'public/embeds.js', 'server.js', 'main.js'])
    for (const [, key] of read(f).matchAll(/\b(?:t|text)\((?:[^'()]*\? )?'([^']+)'/g)) assert.ok(known.has(key), f + ': ' + key);
  const html = read('public/index.html').replace(/<svg hidden>[^]*?<\/svg>\s*<aside/, '<aside').replace(/<head>[^]*<\/head>/, '');
  const same = new Set(['Bookmarks', 'Layout Setting', 'Native App', 'Read', 'Google AI Studio', 'Created by:', 'Pepino', 'X', 'Behance', 'Discord', '@pepinobrz', 'pepinobrz', 'be.net/nathansartori', 'nathansartori.framer.website']);
  for (const raw of [...html.matchAll(/>([^<>]+)</g), ...html.matchAll(/(?:title|placeholder|aria-label)="([^"]+)"/g)].map((m) => m[1].trim()))
    assert.ok(!raw || known.has(raw) || same.has(raw), 'index.html: ' + raw);
});

test('todo erro mostrado para a pessoa tem tradução', () => {
  for (const f of ['lib/store.js', 'lib/x.js', 'lib/gemini.js', 'lib/worker.js', 'server.js'])
    for (const [, , message] of read(f).matchAll(/Error\((['`])(.+?)\1/g)) {
      const real = message.replace(/\$\{[^}]*status\}/, '500').replace(/\$\{.*\}/, 'detalhe');
      assert.notEqual(translate('en', real), real, f + ': ' + message);
    }
  assert.equal(translate('en', 'O X respondeu com erro 500.'), 'X answered with error 500.');
});

test('a versão atual está no histórico de atualizações, nas três línguas', () => {
  assert.equal(VERSIONS[0].version, JSON.parse(read('package.json')).version);
  for (const v of VERSIONS) assert.ok(v.pt.length && v.pt.length === v.en.length && v.pt.length === v.es.length, v.version);
});
