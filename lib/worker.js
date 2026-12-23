// Junta as etapas: buscar no X e, só se houver algo pendente, chamar o Gemini.
import { fetchAuthor } from './x.js';
import { unread, ungisted, readLinks, gistBatch } from './links.js';
import { foundSections, organizeBatch, discoverSections, checkNewSections, findArt, artCandidates, makeFolders, sectionsForFolders, translateTexts, TRANSLATE_BATCH, indexBatch, loosePosts, unindexed, BATCH, DISCOVER_AT, FOUND_AT } from './gemini.js';

const MIN_INTERVAL = 10 * 60_000;
const INDEX_PAUSE = Number(process.env.INDEX_PAUSE ?? 32_000); // o uso gratuito aceita 100 textos por minuto; sobra espaço para as buscas
const LINK_PAUSE = Number(process.env.LINK_PAUSE ?? 1500); // sem pressa: são sites de outras pessoas
const UNDO_TIME = Number(process.env.UNDO_TIME ?? 7000); // tempo para desfazer uma remoção

export class Worker {
  constructor(store, x) {
    this.store = store;
    this.x = x;
    this.running = false;
    this.step = 'idle';
    this.xError = null;
    this.geminiError = null;
    this.retryAt = 0; // quando pode chamar o Gemini de novo depois de um erro
    this.backoff = 60_000;
    this.removals = new Map();
    this.indexing = false;
    this.reading = false; // lendo os links dos salvos
    this.onScreen = []; // posts que a pessoa está vendo: a tradução deles vem primeiro
  }

  /** A tela avisa quais descrições ainda não traduzidas estão aparecendo. */
  translateFirst(ids) {
    this.onScreen = (Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string').slice(0, 200);
  }

  status() {
    const missing = this.step === 'translating' ? this.store.untranslated() : null;
    const pending = missing ? missing.names.length + missing.summaries.length : this.step === 'folders' ? sectionsForFolders(this.store).length
      : this.step === 'grouping' ? this.store.db.check?.posts.length ?? 0 : this.store.pending().length;
    return { step: this.step, xError: this.xError, geminiError: this.geminiError, pending, indexing: this.indexing ? unindexed(this.store).length : 0, links: this.reading ? unread(this.store).length + ungisted(this.store).length : 0 };
  }

  async run({ force = false, older = 0, details = false } = {}) {
    if (older) this.older = older; // se já estiver rodando, entra entre um lote e outro
    if (details) this.details = true;
    if (this.running) return;
    this.running = true;
    try {
      await this.#read(force);
      await this.#think(force);
      this.#links().then(() => this.#index()).catch(console.error); // segue sozinho, sem segurar o resto
    } finally {
      this.step = 'idle';
      this.running = false;
    }
  }

  async #read(force) {
    const { tokens, db } = this.store;
    if (!tokens) return;
    const { older = 0, details } = this;
    this.older = 0;
    this.details = false;
    if (!older && !details && !force && db.sync.importDone && Date.now() - (db.sync.lastSync ?? 0) < MIN_INTERVAL) return;
    this.step = 'reading';
    try {
      if (details) console.log('Detalhes relidos:', await this.x.refreshDetails());
      else await (older ? this.x.importOlder(older) : this.x.sync());
      this.xError = null;
    } catch (err) {
      const offline = err instanceof TypeError || err.name === 'TimeoutError'; // o fetch nem chegou a ter resposta
      if (offline) console.error(err);
      this.xError = offline ? 'Sem internet, ou o X não respondeu. O app tenta de novo sozinho.' : err.message;
      this.store.save(); // mantém a contagem de leituras já feitas
    }
  }

  /** Próxima tarefa do Gemini, da mais para a menos urgente, ou null se não há nada a fazer. */
  #nextTask() {
    const { store } = this;
    const { names, summaries } = store.untranslated();
    const seen = [...new Set(this.onScreen.map((id) => (Object.hasOwn(store.db.posts, id) ? store.db.posts[id] : null))
      .filter((p) => p && store.waiting(p.summary, p.lang)).map((p) => p.summary))];
    if (seen.length) return ['translating', () => translateTexts(store, seen.slice(0, 40))];
    if (names.length) return ['translating', () => translateTexts(store, names.slice(0, 40))];
    if (!store.db.founded && store.pending().length >= FOUND_AT) return ['founding', () => foundSections(store)];
    const batch = store.pending().slice(0, BATCH);
    if (batch.length) return ['organizing', async () => { await Promise.all([this.#fillAuthors(batch), this.#peekLinks(batch)]); await organizeBatch(store, batch); }];
    if (loosePosts(store).length >= DISCOVER_AT) return ['grouping', () => discoverSections(store)];
    if (store.db.check) return ['grouping', () => checkNewSections(store)];
    const art = artCandidates(store);
    if (art.length) return ['art', () => findArt(store, art)];
    const [section] = sectionsForFolders(store);
    if (section) return ['folders', () => makeFolders(store, section)];
    if (summaries.length) return ['translating', () => translateTexts(store, summaries.slice(0, TRANSLATE_BATCH))];
    return null;
  }

  /** Antes de resumir um post novo, vê o que tem no link dele. Página lenta não segura o resto. */
  async #peekLinks(batch) {
    const urls = unread(this.store, batch);
    const read = (async () => { while (urls.length && await readLinks(this.store, urls.splice(0, 6))) { /* segue até acabar */ } })().catch(console.error);
    await Promise.race([read, new Promise((r) => setTimeout(r, 12_000).unref())]);
  }

  /** Lê aos poucos os links que faltam e resume cada um. */
  async #links() {
    if (this.reading) return;
    this.reading = true;
    const pause = (ms) => new Promise((r) => setTimeout(r, ms).unref());
    let failures = 0;
    try {
      for (;;) {
        const left = unread(this.store);
        if (!left.length) break;
        if (!await readLinks(this.store, left)) return;
        await pause(LINK_PAUSE);
      }
      while (this.store.config.geminiKey && ungisted(this.store).length && failures < 4) {
        try { await gistBatch(this.store); failures = 0; } catch (err) { failures++; console.log(`${new Date().toLocaleTimeString('pt-BR')} resumo dos links: ${err.message}`); }
        await pause(LINK_PAUSE * (failures ? 20 * failures : 3));
      }
    } finally { this.reading = false; }
  }

  /** Prepara a busca por assunto aos poucos, dentro do limite gratuito. */
  async #index() {
    if (this.indexing || !this.store.config.geminiKey) return;
    this.indexing = true;
    let failures = 0;
    try {
      for (;;) {
        const missing = unindexed(this.store);
        if (!missing.length) return;
        try {
          await indexBatch(this.store, missing);
          failures = 0;
        } catch (err) {
          failures++;
          console.log(`${new Date().toLocaleTimeString('pt-BR')} índice da busca: ${err.message}`);
        }
        const pause = Math.min(INDEX_PAUSE * 2 ** failures, 60 * 60_000);
        await new Promise((r) => setTimeout(r, pause).unref());
      }
    } finally { this.indexing = false; }
  }

  async #think(force) {
    if (!this.store.config.geminiKey) return;
    if (!force && Date.now() < this.retryAt) return;
    for (;;) {
      if (this.older || this.details) await this.#read(true);
      const task = this.#nextTask();
      if (!task) return;
      this.step = task[0];
      try {
        await task[1]();
        this.geminiError = null;
        this.backoff = 60_000;
      } catch (err) {
        this.geminiError = err.message;
        this.retryAt = Date.now() + this.backoff;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.run().catch(console.error), this.backoff + 1000);
        this.timer.unref();
        this.backoff = Math.min(this.backoff * 2, err.status === 429 ? 60 * 60_000 : 5 * 60_000);
        return;
      }
    }
  }

  async #fillAuthors(posts) {
    const missing = posts.filter((p) => !p.author);
    for (let i = 0; i < missing.length; i += 5) {
      await Promise.all(missing.slice(i, i + 5).map(async (p) => {
        p.author = await fetchAuthor(p.id).catch(() => null);
      }));
    }
  }

  /** Esconde o post na hora e só remove de verdade depois do tempo de desfazer. */
  remove(id) {
    const post = Object.hasOwn(this.store.db.posts, id) ? this.store.db.posts[id] : null;
    if (!post) throw new Error('Post inválido.');
    if (this.removals.has(id)) return;
    post.removing = true;
    this.store.save();
    this.removals.set(id, setTimeout(() => this.#finishRemoval(id), UNDO_TIME));
  }

  undoRemove(id) {
    if (!this.removals.has(id)) throw new Error('Não dá mais para desfazer.');
    clearTimeout(this.removals.get(id));
    this.removals.delete(id);
    delete this.store.db.posts[id]?.removing;
    this.store.save();
  }

  /** Ao fechar o app, conclui o que ainda estava no tempo de desfazer. */
  finishRemovals() {
    for (const [id, timer] of this.removals) { clearTimeout(timer); this.#finishRemoval(id); }
  }

  #finishRemoval(id) {
    this.removals.delete(id);
    this.store.trash(id, 'app');
    this.store.save();
  }
}
