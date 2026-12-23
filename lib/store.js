// Guarda tudo em arquivos JSON dentro da pasta de dados (só neste computador).
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const INITIAL_STATUSES = [{ id: 'test', name: 'Quero testar' }, { id: 'used', name: 'Já usei' }];

/** Joga fora os resumos que só dizem que não havia o que resumir. */
export const cleanSummary = (s) => (/^(o )?(post|postagem|link|conte[uú]do|texto|tweet)\b.*(\bsem\b|insuficiente|vazio|n[aã]o (h[aá]|cont[eé]m|possui))/i.test(s) ? '' : s);

const LANGS = ['pt', 'es', 'en'];

const STUDY = 3; // posts por semana para quem escolheu o que está estudando
const FOLDER_COLORS = 20; // as cores estão em style.css, [data-color]

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.rev = Date.now(); // muda a cada gravação; a tela só baixa os posts de novo quando muda
    fs.mkdirSync(dir, { recursive: true });
    this.config = this.#read('config.json', {});
    this.tokens = this.#read('tokens.json', null);
    this.db = this.#read('db.json', null) ?? {
      posts: {},
      sections: [], // nascem dos próprios salvos
      removedSections: [],
      sync: { importDone: false, nextToken: null, lastSync: null, userId: null, username: null },
      reads: {},
    };
    this.translations = this.#read('translations.json', {}); // { en: { "texto original": "tradução" } }
    this.pages = this.#read('links.json', {}); // o que tinha em cada link dos salvos
    this.failures = new Map(); // textos que a IA pulou, só enquanto o app está aberto
    this.#prepare();
    this.vectors = this.#read('vectors.json', { model: null, items: {} }); // índice da busca por assunto
  }

  /** Completa o que faltar em dados de versões antigas do app. */
  #prepare() {
    // Importações antigas paravam no limite sem anotar que havia mais.
    const { sync, posts } = this.db;
    if (sync.importVersion === 2 && sync.hasOlder === undefined) sync.hasOlder = Object.keys(posts).length >= 1000;
    // Quem já tinha seções antes de existir a escolha de língua usava o app em português.
    if (!this.config.lang && this.db.sections.length) this.config.lang = 'pt';
    this.db.founded ??= this.db.sections.length > 0; // já tem seções: não monta outras por cima
    this.db.trash ??= {};
    this.db.folders ??= [];     // pastas da aba Resumos: { id, section, title, synopsis, posts, color }
    this.db.folderRuns ??= {};  // quantos posts a seção tinha quando as pastas dela foram feitas
    delete this.db.writes;
    this.db.statuses ??= structuredClone(INITIAL_STATUSES);
    for (const s of this.db.sections) s.visual ??= false;
    for (const p of Object.values(posts)) {
      delete p.removing; // remoção interrompida: o post volta
      p.summary = cleanSummary(p.summary ?? '');
    }
    this.fileArt();
    // Antes as pastas apareciam das maiores para as menores. Essa vira a ordem inicial, que a pessoa muda arrastando.
    const ordered = this.db.foldersOrdered;
    if (!ordered) {
      const place = new Map(this.db.sections.map((s, i) => [s.id, i]));
      this.db.folders.sort((a, b) => b.posts.length - a.posts.length || (place.get(a.section) ?? 0) - (place.get(b.section) ?? 0));
      this.db.foldersOrdered = true;
    }
    // Com 20 cores (1.0.5), as pastas que já existiam ganham um sorteio novo, uma vez só.
    const recolor = !this.db.colors20;
    if (recolor) { for (const f of this.db.folders) delete f.color; this.db.colors20 = true; }
    if (this.colorFolders() || !ordered || recolor) this.save(); // grava já, senão a cor seria outra ao reabrir
  }

  /** Troca tudo pelo que veio de uma cópia de segurança. O gasto deste mês continua contado. */
  replace(db, translations) {
    const { reads, readToday, sync } = this.db;
    if (sync.userId && db.sync.userId && sync.userId !== db.sync.userId) throw new Error('Essa cópia é de outra conta do X.');
    this.db = { ...db, reads: { ...db.reads }, readToday };
    for (const [month, n] of Object.entries(reads)) this.db.reads[month] = Math.max(n, this.db.reads[month] ?? 0);
    if (sync.userId) Object.assign(this.db.sync, { userId: sync.userId, username: sync.username });
    if (translations && typeof translations === 'object') { this.translations = translations; this.#write('translations.json', translations); }
    this.#prepare();
    this.save();
  }

  #read(name, fallback) {
    const file = path.join(this.dir, name);
    if (!fs.existsSync(file)) return fallback;
    // Um arquivo corrompido deve dar erro, nunca virar um banco vazio (reimportar custa dinheiro).
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  #write(name, value) {
    const file = path.join(this.dir, name);
    fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 1));
    fs.renameSync(file + '.tmp', file);
  }

  /** Sorteia uma cor para cada pasta que ainda não tem. Depois disso a cor não muda mais. */
  colorFolders() {
    const { folders } = this.db;
    if (folders.every((f) => f.color !== undefined)) return false;
    const used = Array(FOLDER_COLORS).fill(0);
    for (const f of folders) if (f.color !== undefined) used[f.color]++;
    // Na ordem em que aparecem na tela, sem repetir as últimas cores: vizinhas ficam diferentes.
    const recent = [];
    for (const f of folders) {
      if (f.color === undefined) {
        const free = used.map((n, color) => ({ n, color })).filter(({ color }) => !recent.includes(color));
        const least = Math.min(...free.map(({ n }) => n));
        const options = free.filter(({ n }) => n === least);
        f.color = options[Math.floor(Math.random() * options.length)].color;
        used[f.color]++;
      }
      recent.push(f.color);
      if (recent.length > 6) recent.shift();
    }
    return true;
  }

  save() { this.rev++; this.#write('db.json', this.db); }
  saveVectors() { this.#write('vectors.json', this.vectors); }
  savePages() { this.#write('links.json', this.pages); }
  page(url) { return Object.hasOwn(this.pages, url) ? this.pages[url] : null; }
  /** O que se sabe destes posts mudou: a busca por assunto estuda eles de novo. Até lá vale o que ela já sabia. */
  reindex(test) {
    const redo = new Set(this.vectors.redo);
    for (const p of this.posts()) if (this.vectors.items[p.id] && test(p)) redo.add(p.id);
    this.vectors.redo = [...redo];
  }
  saveConfig() { this.#write('config.json', this.config); }
  saveTokens(tokens) { this.tokens = tokens; this.#write('tokens.json', tokens); }

  // ---------- língua ----------
  get lang() { return this.config.lang ?? 'pt'; }
  setLang(lang) {
    if (!LANGS.includes(lang)) throw new Error('Língua inválida.');
    this.config.lang = lang;
    this.saveConfig();
    this.rev++;
  }
  /** Texto escrito pela IA na língua atual, ou o original enquanto a tradução não chega. */
  tr(text, from = 'pt') { return from === this.lang ? text : this.translations[this.lang]?.[text] ?? text; }
  sectionName(s) { return s.own ? s.name : this.tr(s.name, s.lang); }
  /** O que falta traduzir: primeiro os nomes e as pastas, depois os resumos dos posts. */
  untranslated() {
    const missing = (pairs) => [...new Set(pairs.filter(([text, from]) => this.waiting(text, from)).map(([text]) => text))];
    return {
      names: missing([...this.db.sections.filter((s) => !s.own).map((s) => [s.name, s.lang]), ...this.db.folders.flatMap((f) => [[f.title, f.lang], [f.synopsis, f.lang]])]),
      summaries: missing([...this.posts().sort((a, b) => b.order - a.order).map((p) => [p.summary, p.lang]), ...Object.values(this.pages).filter((p) => p.gist).map((p) => [p.gist, p.lang])]),
    };
  }
  /** Este texto ainda está em outra língua, esperando a tradução? */
  waiting(text, from = 'pt') {
    return Boolean(text) && from !== this.lang && !Object.hasOwn(this.translations[this.lang] ?? {}, text) && !(this.failures.get(`${this.lang}:${text}`) >= 3);
  }
  translationFailed(texts, lang) {
    for (const text of texts) this.failures.set(`${lang}:${text}`, (this.failures.get(`${lang}:${text}`) ?? 0) + 1);
  }
  saveTranslations(pairs, lang = this.lang) {
    const known = this.translations[lang] ??= {};
    for (const [text, translated] of pairs) known[text] = translated;
    this.#write('translations.json', this.translations);
    this.rev++;
  }

  posts() { return Object.values(this.db.posts); }
  pending() { return this.posts().filter((p) => !p.organized).sort((a, b) => b.order - a.order); }

  findSection(name) {
    const key = normalize(name);
    return this.db.sections.find((s) => normalize(s.name) === key) ?? this.db.sections.find((s) => normalize(this.sectionName(s)) === key);
  }

  /** "own": nome escrito pela pessoa, que não é traduzido. */
  addSection(name, hint = '', visual = false, own = false) {
    const clean = String(name ?? '').trim().slice(0, 40);
    if (!clean) throw new Error('A seção precisa de um nome.');
    const existing = this.findSection(clean);
    if (existing) return existing;
    const section = { id: randomUUID(), name: clean, hint, visual, ...(own ? { own } : { lang: this.lang }) };
    this.db.sections.push(section);
    this.db.removedSections = this.db.removedSections.filter((n) => normalize(n) !== normalize(clean));
    return section;
  }

  renameSection(id, name) {
    const section = this.db.sections.find((s) => s.id === id);
    const clean = String(name ?? '').trim().slice(0, 40);
    if (!section || !clean) throw new Error('Seção inválida.');
    const same = this.findSection(clean);
    if (same && same.id !== id) throw new Error('Já existe uma seção com esse nome.');
    section.name = clean;
    section.own = true;
  }

  removeSection(id) {
    const section = this.db.sections.find((s) => s.id === id);
    if (!section) throw new Error('Seção não encontrada.');
    this.db.sections = this.db.sections.filter((s) => s.id !== id);
    if (section.art) this.db.noArtSection = true;
    this.db.removedSections.push(section.name); // a IA não deve recriar o que foi apagado
    for (const post of this.posts()) post.sections = post.sections.filter((s) => s !== id);
    this.db.folders = this.db.folders.filter((f) => f.section !== id);
    delete this.db.folderRuns[id];
  }

  /** As pastas mostradas, na ordem nova. As outras (de outra seção ou fora da busca) ficam onde estavam. */
  reorderFolders(ids) {
    const { folders } = this.db;
    const byId = new Map(folders.map((f) => [f.id, f]));
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length || !ids.every((id) => byId.has(id))) throw new Error('Ordem inválida.');
    const slots = folders.flatMap((f, i) => (ids.includes(f.id) ? [i] : []));
    slots.forEach((slot, k) => { folders[slot] = byId.get(ids[k]); });
  }

  reorderSections(ids) {
    if (!Array.isArray(ids)) throw new Error('Ordem inválida.');
    const place = (s) => { const i = ids.indexOf(s.id); return i < 0 ? ids.length : i; };
    this.db.sections.sort((a, b) => place(a) - place(b));
  }

  setPostSections(id, sectionIds) {
    const post = Object.hasOwn(this.db.posts, id) ? this.db.posts[id] : null;
    if (!post || !Array.isArray(sectionIds)) throw new Error('Post inválido.');
    const valid = new Set(this.db.sections.map((s) => s.id));
    post.sections = [...new Set(sectionIds)].filter((s) => valid.has(s));
    post.organized = true;
    post.manual = true; // a IA não mexe mais
  }

  /** Seção "visual": os posts dela com foto ou vídeo entram no painel de referências. */
  setSectionVisual(id, visual) {
    const section = this.db.sections.find((s) => s.id === id);
    if (!section) throw new Error('Seção não encontrada.');
    section.visual = visual === true;
  }

  #statusName(name, id) {
    const clean = String(name ?? '').trim().slice(0, 30);
    if (!clean) throw new Error('O status precisa de um nome.');
    if (this.db.statuses.some((s) => s.id !== id && normalize(s.name) === normalize(clean))) throw new Error('Já existe um status com esse nome.');
    return clean;
  }
  addStatus(name) { this.db.statuses.push({ id: randomUUID(), name: this.#statusName(name) }); }
  renameStatus(id, name) {
    const status = this.db.statuses.find((s) => s.id === id);
    if (!status) throw new Error('Status não encontrado.');
    status.name = this.#statusName(name, id);
  }
  setStatusColor(id, color) {
    const status = this.db.statuses.find((s) => s.id === id);
    if (!status || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Status não encontrado.');
    status.color = color;
  }
  /** Cola o post-it no post (ou muda de post). x e y vão de 0 a 1: a posição dentro do tweet. */
  saveNote(postId, note) {
    if (!Object.hasOwn(this.db.posts, postId) || typeof note?.id !== 'string' || !note.id || note.id.length > 64) throw new Error('Post inválido.');
    const spot = (n) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
    const clean = { id: note.id, x: spot(note.x), y: spot(note.y), text: String(note.text ?? '').slice(0, 600), color: [0, 1, 2, 3].includes(note.color) ? note.color : 0 };
    this.removeNote(clean.id);
    (this.db.posts[postId].notes ??= []).push(clean);
  }
  removeNote(id) {
    for (const post of this.posts()) {
      if (!post.notes?.some((n) => n.id === id)) continue;
      post.notes = post.notes.filter((n) => n.id !== id);
      if (!post.notes.length) delete post.notes;
    }
  }
  removeStatus(id) {
    this.db.statuses = this.db.statuses.filter((s) => s.id !== id);
    for (const post of this.posts()) if (post.status === id) post.status = null;
  }

  setReference(id, value) {
    if (!Object.hasOwn(this.db.posts, id)) throw new Error('Post inválido.');
    const post = this.db.posts[id];
    post.ref = Boolean(value);
    const arts = this.db.sections.find((s) => s.art);
    if (!value && arts) post.sections = post.sections.filter((s) => s !== arts.id);
    this.fileArt();
  }

  /** Arte sem seção vai para "Artes", para o "Sem seção" ficar só com o que não se encaixou em nada. */
  fileArt() {
    const loose = this.posts().filter((p) => p.organized && !p.sections.length && (p.ref ?? (p.art && !p.manual)));
    if (!loose.length || this.db.noArtSection) return; // a pessoa apagou a seção: não volta
    let arts = this.db.sections.find((s) => s.art);
    if (!arts) {
      arts = this.addSection({ pt: 'Artes', es: 'Arte', en: 'Art' }[this.lang], 'ilustração, pintura, personagem, foto e imagem de referência que não têm outro assunto', true);
      arts.art = true;
    }
    for (const p of loose) p.sections = [arts.id];
  }

  setStatus(id, status) {
    if (!Object.hasOwn(this.db.posts, id) || (status !== null && !this.db.statuses.some((s) => s.id === status))) throw new Error('Post inválido.');
    this.db.posts[id].status = status;
  }

  /** Tira o post do app e guarda uma cópia. "from" diz quem tirou: 'x' (deixou de estar salvo lá) ou 'app' (só daqui). */
  trash(id, from) {
    const post = this.db.posts[id];
    if (!post) return;
    delete post.removing;
    this.db.trash[id] = { ...post, from, removedAt: Date.now() };
    delete this.db.posts[id];
    delete this.vectors.items[id];
  }

  /**
   * Cinco salvos antigos por semana, de seções diferentes, sem repetir os já resgatados. "another" troca os desta semana.
   * Se a pessoa disse o que está estudando, são três dessas seções, começando pelos marcados com "Quero testar".
   */
  rescue(another = false) {
    const now = new Date();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    const week = `${monday.getFullYear()}-${monday.getMonth() + 1}-${monday.getDate()}`;
    const current = this.db.rescue;
    const study = (this.db.study ?? []).filter((id) => this.db.sections.some((s) => s.id === id));
    const about = study.join();
    if (!another && current?.week === week && (current.about ?? '') === about) {
      const left = current.ids.filter((id) => this.db.posts[id] && !this.db.posts[id].studied);
      if (left.length || current.seen || (about && !current.ids.length)) return left;
    }
    const used = new Set(current?.used ?? []);
    const all = this.posts().filter((p) => p.organized).sort((a, b) => b.order - a.order);
    const fresh = (p) => p.summary && p.status !== 'used' && !p.studied;
    if (study.length) {
      const pool = all.filter((p) => fresh(p) && p.sections.some((s) => study.includes(s)));
      const ids = this.#draw(pool, used, STUDY);
      this.db.rescue = { week, about, ids, used: [...used, ...ids] };
      this.save();
      return [...ids];
    }
    const old = all.slice(Math.floor(all.length * 0.3)).filter((p) => p.sections.length && fresh(p));
    let pool = old.filter((p) => !used.has(p.id));
    if (pool.length < 5) { used.clear(); pool = old; }
    // Os mais curtidos têm mais chance, sem virar sempre os mesmos.
    const picks = pool.map((p) => [p, Math.random() ** (1 / Math.log10(20 + (p.likes ?? 0)))]).sort((a, b) => b[1] - a[1]).map(([p]) => p);
    const ids = [];
    const seen = new Set();
    for (const p of picks) if (ids.length < 5 && !p.sections.some((s) => seen.has(s))) { ids.push(p.id); p.sections.forEach((s) => seen.add(s)); }
    for (const p of picks) if (ids.length < 5 && !ids.includes(p.id)) ids.push(p.id);
    if (ids.length) { this.db.rescue = { week, ids, used: [...used, ...ids] }; this.save(); }
    return ids;
  }

  /** Sorteia posts para estudar: antes os marcados com "Quero testar", depois os que ainda não apareceram, com mais chance para os mais curtidos. */
  #draw(pool, used, count) {
    const luck = new Map(pool.map((p) => [p, (p.status === 'test' ? 4 : 0) + (used.has(p.id) ? 0 : 2) + Math.random() ** (1 / Math.log10(20 + (p.likes ?? 0)))]));
    return [...pool].sort((a, b) => luck.get(b) - luck.get(a)).slice(0, count).map((p) => p.id);
  }
  setStudy(ids) {
    if (!Array.isArray(ids)) throw new Error('Pedido inválido.');
    this.db.study = this.db.sections.filter((s) => ids.includes(s.id)).map((s) => s.id);
  }
  /** Marca um post da semana: 'done' (testou), 'no' (não serve, e entra outro no lugar) ou null (desfazer). */
  studied(id, result, status) {
    if (!Object.hasOwn(this.db.posts, id) || ![null, 'done', 'no'].includes(result)) throw new Error('Post inválido.');
    const post = this.db.posts[id], { rescue } = this.db;
    if (result === null) {
      delete post.studied;
      this.setStatus(id, this.db.statuses.some((s) => s.id === status) ? status : null);
      if (rescue) { rescue.seen = Math.max(0, (rescue.seen ?? 0) - 1); if (!rescue.ids.includes(id)) rescue.ids.unshift(id); }
      return;
    }
    post.studied = result;
    if (result === 'done' && this.db.statuses.some((s) => s.id === 'used')) post.status = 'used';
    if (!rescue) return;
    rescue.seen = (rescue.seen ?? 0) + 1;
    if (result !== 'no') return;
    const study = this.db.study ?? [], used = new Set(rescue.used);
    const pool = this.posts().filter((p) => p.organized && p.summary && p.status !== 'used' && !p.studied && !rescue.ids.includes(p.id) && p.sections.some((s) => !study.length || study.includes(s)));
    const [next] = this.#draw(pool, used, 1);
    if (next) { rescue.ids[rescue.ids.indexOf(id)] = next; rescue.used.push(next); }
  }

  setFavorite(id, favorite) {
    if (!Object.hasOwn(this.db.posts, id)) throw new Error('Post inválido.');
    this.db.posts[id].favorite = favorite === true;
  }

  // Estima o gasto com o X no mês. O X não cobra o mesmo post duas vezes no mesmo dia (UTC).
  countReads(ids) {
    const day = new Date().toISOString().slice(0, 10);
    if (this.db.readToday?.day !== day) this.db.readToday = { day, ids: [] };
    const today = new Set(this.db.readToday.ids);
    const before = today.size;
    for (const id of ids) today.add(id);
    this.db.readToday.ids = [...today];
    const month = day.slice(0, 7);
    this.db.reads[month] = (this.db.reads[month] ?? 0) + today.size - before;
  }
  /** Estimativa em dólar. */
  costThisMonth() { return this.readsThisMonth() * 0.001; }
  /** O limite de leituras foi liberado pela pessoa neste mês? No mês seguinte ele volta sozinho ao normal. */
  get freeMonth() { return this.config.freeMonth === new Date().toISOString().slice(0, 7); }
  liftLimit() { this.config.freeMonth = new Date().toISOString().slice(0, 7); this.saveConfig(); }
  readsThisMonth() { return this.db.reads[new Date().toISOString().slice(0, 7)] ?? 0; }
}

export const normalize = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
