// Quadros do Workspace. Ficam em um arquivo próprio (boards.json), separado dos salvos.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { FILE_ID } from './files.js';

const TYPES = new Set(['tweet', 'note', 'text', 'shape', 'line', 'draw', 'frame', 'sticker', 'comment', 'file', 'chart']);
const MAX_ITEMS = 5000;
const MAX_REMOVED = 10; // quadros apagados que ainda dá para trazer de volta

export class Boards {
  constructor(dir) {
    this.file = path.join(dir, 'boards.json');
    // Um arquivo corrompido deve dar erro, nunca virar um quadro vazio por cima do que a pessoa fez.
    const data = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {};
    this.list = data.list ?? []; // { id, name, items: { id: item } }
    this.removed = data.removed ?? [];
  }

  #save() {
    fs.writeFileSync(this.file + '.tmp', JSON.stringify({ list: this.list, removed: this.removed }));
    fs.renameSync(this.file + '.tmp', this.file);
  }
  #name(name) {
    const clean = String(name ?? '').trim().slice(0, 60);
    if (!clean) throw new Error('Dê um nome para o quadro.');
    return clean;
  }
  #find(id) {
    const board = this.list.find((b) => b.id === id);
    if (!board) throw new Error('Esse quadro não existe mais.');
    return board;
  }

  /** Troca tudo pelo que veio de uma cópia de segurança. */
  replace({ list, removed }) { this.list = list; this.removed = Array.isArray(removed) ? removed : []; this.#save(); }

  add(name, from) {
    const board = { id: crypto.randomUUID(), name: this.#name(name), items: from ? structuredClone(this.#find(from).items) : {} };
    this.list.push(board);
    this.#save();
    return board;
  }
  rename(id, name) { this.#find(id).name = this.#name(name); this.#save(); }
  remove(id) {
    const board = this.#find(id);
    this.list = this.list.filter((b) => b !== board);
    this.removed = [board, ...this.removed].slice(0, MAX_REMOVED);
    this.#save();
  }
  restore(id) {
    const board = this.removed.find((b) => b.id === id);
    if (!board) throw new Error('Esse quadro não existe mais.');
    this.removed = this.removed.filter((b) => b !== board);
    this.list.push(board);
    this.#save();
    return board;
  }

  /** Recebe só o que mudou: os itens novos ou editados e os ids dos que saíram. */
  change(id, set = [], remove = []) {
    const board = this.#find(id);
    if (!Array.isArray(set) || !Array.isArray(remove)) throw new Error('Pedido inválido.');
    for (const item of set) {
      if (!item || typeof item.id !== 'string' || !/^[\w-]{1,64}$/.test(item.id) || item.id === '__proto__' || !TYPES.has(item.type)) throw new Error('Pedido inválido.');
      if (item.type === 'tweet' && !/^\d{1,25}$/.test(item.post)) throw new Error('Pedido inválido.');
      if (item.type === 'file' && !FILE_ID.test(item.file)) throw new Error('Pedido inválido.');
    }
    const items = { ...board.items };
    for (const key of remove) delete items[key];
    for (const item of set) items[item.id] = item;
    if (Object.keys(items).length > MAX_ITEMS) throw new Error('Este quadro está cheio. Crie outro para continuar.');
    board.items = items;
    this.#save();
  }
}
