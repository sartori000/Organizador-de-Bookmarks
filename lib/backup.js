// Cópia de segurança dos salvos, das anotações e dos quadros. As chaves e o login nunca entram nela.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { gzip, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import { FILE_ID } from './files.js';

// bookmarks-2026-12-23-14h05-a1b2c3.json.gz: dia, hora e o código deste computador, para dois computadores poderem usar a mesma pasta.
const NAME = /^bookmarks-(\d{4})-(\d\d)-(\d\d)-(\d\d)h(\d\d)-([\da-f]{6})(-antes)?\.json\.gz$/;
export const FOLDER = 'Bookmarks - cópias de segurança';
const DAYS = 14;    // uma cópia por dia
const MONTHS = 12;  // e uma por mês, das mais antigas
const BEFORE = 5;   // feitas logo antes de voltar para outra cópia
const two = (n) => String(n).padStart(2, '0');

const parse = (name) => {
  const m = NAME.exec(name);
  return m && { name, day: `${m[1]}-${m[2]}-${m[3]}`, month: `${m[1]}-${m[2]}`, at: new Date(m[1], m[2] - 1, m[3], m[4], m[5]).getTime(), owner: m[6], before: Boolean(m[7]) };
};
const newest = (a, b) => b.at - a.at || (a.name < b.name ? 1 : -1);

/** Quais cópias deste computador podem sair: fica a última de cada dia, a primeira de cada mês e as feitas antes de voltar no tempo. */
export function extra(names, owner) {
  const mine = names.map(parse).filter((c) => c?.owner === owner).sort(newest);
  const keep = new Set(mine.filter((c) => c.before).slice(0, BEFORE).map((c) => c.name));
  const days = new Map(), months = new Map();
  for (const c of mine) if (!c.before && !days.has(c.day)) days.set(c.day, c.name);
  for (const name of [...days.values()].slice(0, DAYS)) keep.add(name);
  for (const [, name] of [...days].reverse()) { const { month } = parse(name); if (!months.has(month)) months.set(month, name); }
  for (const name of [...months.values()].slice(-MONTHS)) keep.add(name);
  return mine.filter((c) => !keep.has(c.name)).map((c) => c.name);
}

export class Backup {
  constructor(store, boards, files) {
    Object.assign(this, { store, boards, files, at: null, error: null, last: new Map(), queue: Promise.resolve() });
    this.home = path.join(store.dir, 'copias');
  }

  get chosen() { return this.store.config.backupFolder ? path.join(this.store.config.backupFolder, FOLDER) : null; }
  status() { return { folder: this.store.config.backupFolder ?? null, at: this.at, error: this.error }; }
  #owner() {
    if (!this.store.config.backupId) { this.store.config.backupId = randomBytes(3).toString('hex'); this.store.saveConfig(); }
    return this.store.config.backupId;
  }

  /** Uma coisa de cada vez: a cópia do relógio nunca corre junto com a do botão nem com a volta de uma cópia. */
  #alone(work) { const turn = this.queue.then(work, work); this.queue = turn.catch(() => {}); return turn; }

  run(options) { return this.#alone(() => this.#run(options)); }
  async #run({ before = false } = {}) {
    const { store, boards } = this;
    if (!store.posts().length && !boards.list.some((b) => Object.keys(b.items).length)) return; // app vazio: não há o que guardar
    const data = JSON.stringify({ app: 'bookmarks', format: 1, db: store.db, boards: { list: boards.list, removed: boards.removed }, translations: store.translations });
    // O horário da última busca muda sozinho e não vale uma cópia nova.
    const mark = createHash('sha1').update(JSON.stringify([{ ...store.db, sync: null, reads: null, readToday: null, rescue: null }, boards.list, store.translations])).digest('hex');
    const now = new Date();
    const name = `bookmarks-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}h${two(now.getMinutes())}-${this.#owner()}${before ? '-antes' : ''}.json.gz`;
    let packed;
    const save = async (dir) => {
      if (!before && this.last.get(dir) === mark) return;
      packed ??= await promisify(gzip)(data);
      await fs.writeFile(path.join(dir, `${name}.tmp`), packed);
      await fs.rename(path.join(dir, `${name}.tmp`), path.join(dir, name));
      if (!before) this.last.set(dir, mark);
      for (const old of extra(await fs.readdir(dir), this.#owner())) await fs.rm(path.join(dir, old), { force: true });
    };
    await fs.mkdir(this.home, { recursive: true });
    await save(this.home);
    this.error = null;
    if (this.chosen) {
      try {
        await fs.mkdir(this.chosen).catch((err) => { if (err.code !== 'EEXIST') throw err; }); // sem a pasta escolhida (um HD desligado, por exemplo), dá erro em vez de criar outra
        await save(this.chosen);
        await this.#copyFiles(path.join(this.chosen, 'arquivos'));
      } catch (err) {
        console.log('Cópia de segurança:', err.message);
        this.error = 'Não consegui gravar na pasta escolhida. Confira se ela ainda existe.';
      }
    }
    this.at = Date.now();
  }

  /** As imagens e os PDFs dos quadros. Cada um é copiado uma vez só. */
  async #copyFiles(to) {
    for (const id of new Set(this.boards.list.flatMap((b) => Object.values(b.items)).map((i) => i.file).filter(Boolean))) {
      const found = this.files.find(id);
      if (found) await copyOnce(found.file, path.join(to, id), found.name);
    }
  }

  async list() {
    const seen = new Map();
    for (const [dir, where] of [[this.chosen, 'chosen'], [this.home, 'home']]) {
      if (!dir) continue;
      for (const name of await fs.readdir(dir).catch(() => [])) { const c = parse(name); if (c && !seen.has(name)) seen.set(name, { ...c, dir, where }); }
    }
    return [...seen.values()].sort(newest);
  }

  /** Volta para uma cópia. Antes guarda como está agora, para dar para desistir. */
  restore(name) { return this.#alone(() => this.#restore(name)); }
  async #restore(name) {
    const copy = (await this.list()).find((c) => c.name === name);
    if (!copy) throw new Error('Não achei essa cópia.');
    let data;
    try { data = JSON.parse(await promisify(gunzip)(await fs.readFile(path.join(copy.dir, name)), { maxOutputLength: 500_000_000 })); } catch { throw new Error('Essa cópia está estragada. Escolha outra.'); }
    const plain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
    if (data?.app !== 'bookmarks' || !plain(data.db?.posts) || !Array.isArray(data.db.sections) || !plain(data.db.sync) || !Array.isArray(data.boards?.list)) throw new Error('Essa cópia está estragada. Escolha outra.');
    await this.#run({ before: true });
    this.store.replace(data.db, data.translations);
    this.boards.replace(data.boards);
    for (const id of new Set(data.boards.list.flatMap((b) => Object.values(b.items)).map((i) => i.file))) {
      if (typeof id !== 'string' || !FILE_ID.test(id) || this.files.find(id)) continue;
      const from = path.join(copy.dir, 'arquivos', id);
      const [file] = await fs.readdir(from).catch(() => []);
      if (file) await copyOnce(path.join(from, file), path.join(this.files.dir, id), file).catch(() => {});
    }
    this.last.clear();
  }
}

async function copyOnce(from, dir, name) {
  const to = path.join(dir, name);
  if (await fs.stat(to).then(() => true, () => false)) return;
  await fs.mkdir(dir, { recursive: true });
  // O nome provisório fica fora da pasta do arquivo: uma cópia cortada no meio nunca parece pronta.
  await fs.copyFile(from, `${dir}.tmp`);
  await fs.rename(`${dir}.tmp`, to);
}
