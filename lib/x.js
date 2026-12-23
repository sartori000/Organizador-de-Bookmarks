// Conversa com a API oficial do X. Só leitura.
import { createHash, randomBytes } from 'node:crypto';

const API = process.env.X_API_BASE ?? 'https://api.x.com';
const AUTHORIZE = 'https://x.com/i/oauth2/authorize';
const OEMBED = process.env.OEMBED_URL ?? 'https://publish.x.com/oembed';
const SCOPES = 'bookmark.read tweet.read users.read offline.access';
export const MONTH_LIMIT = 1500; // trava de gasto: ~US$ 1,50 por mês, some o que somar
export const FREE_LIMIT = 3000;  // no mês em que a pessoa libera o limite: ~US$ 3. Continua existindo para um defeito nunca gastar o crédito todo
// A API do X às vezes para de paginar antes da hora com páginas grandes, então tentamos menores antes de aceitar o fim.
const MAX_REMOVED = 20; // se "sumirem" mais que isso de uma vez, é mais provável ser falha do X
const PAGE_SIZES = [90, 50, 20];
const IMPORT_VERSION = 2; // aumente para refazer a importação de quem já tinha importado
const IMPORT_LIMIT = 1000; // trava de segurança da primeira importação: no máximo ~US$ 1

export class XError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export class XClient {
  constructor(store, redirectUri) {
    this.store = store;
    this.redirectUri = redirectUri;
    this.pendingLogin = null;
  }

  #limit() { return this.store.freeMonth ? FREE_LIMIT : MONTH_LIMIT; }
  /** Chegou na trava do mês, e a pessoa ainda pode liberar? */
  get full() { return !this.store.freeMonth && this.store.readsThisMonth() + PAGE_SIZES[0] > MONTH_LIMIT; }

  loginUrl() {
    const verifier = randomBytes(48).toString('base64url');
    const state = randomBytes(16).toString('hex');
    this.pendingLogin = { verifier, state };
    return `${AUTHORIZE}?${new URLSearchParams({
      response_type: 'code',
      client_id: this.store.config.xClientId,
      redirect_uri: this.redirectUri,
      scope: SCOPES,
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    })}`;
  }

  async finishLogin(code, state) {
    const login = this.pendingLogin;
    this.pendingLogin = null;
    if (!login || !code || state !== login.state) throw new XError('Login inválido ou expirado. Tente entrar de novo.');
    await this.#token({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri, code_verifier: login.verifier });
    const { data } = await this.#get('/2/users/me'); // cobrado uma vez por login (~US$ 0,01)
    const { sync } = this.store.db;
    if (sync.userId && sync.userId !== data.id) {
      this.store.saveTokens(null);
      throw new XError('Esses salvos são de outra conta do X. Entre com a mesma conta de antes.');
    }
    sync.userId = data.id;
    sync.username = data.username;
    this.store.save();
  }

  async #token(params) {
    const { xClientId, xClientSecret } = this.store.config;
    const headers = { 'content-type': 'application/x-www-form-urlencoded' };
    if (xClientSecret) headers.authorization = 'Basic ' + Buffer.from(`${encodeURIComponent(xClientId)}:${encodeURIComponent(xClientSecret)}`).toString('base64');
    const res = await fetch(`${API}/2/oauth2/token`, {
      method: 'POST', headers, body: new URLSearchParams({ ...params, client_id: xClientId }), signal: AbortSignal.timeout(30_000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (params.grant_type === 'refresh_token' && res.status < 500 && res.status !== 429) {
        this.store.saveTokens(null);
        throw new XError('A conexão com o X expirou. Entre de novo.', 401);
      }
      throw new XError(`O X recusou o login: ${body.error_description ?? body.error ?? res.status}`, res.status);
    }
    this.store.saveTokens({
      access: body.access_token,
      refresh: body.refresh_token ?? this.store.tokens?.refresh,
      expiresAt: Date.now() + (body.expires_in ?? 7200) * 1000,
    });
  }

  async #get(path, params = {}, retried = false) {
    if (!this.store.tokens) throw new XError('Entre com a sua conta do X.', 401);
    if (Date.now() > this.store.tokens.expiresAt - 60_000) await this.#refresh();
    const query = new URLSearchParams(params);
    const res = await fetch(`${API}${path}${query.size ? '?' + query : ''}`, {
      headers: { authorization: `Bearer ${this.store.tokens.access}` }, signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401 && !retried) {
      await this.#refresh();
      return this.#get(path, params, true);
    }
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    const detail = body.detail ?? body.title ?? '';
    if (res.status === 402) throw new XError('Acabaram os créditos da API do X. Recarregue no painel de desenvolvedor.', 402);
    if (res.status === 429) throw new XError('O X pediu para esperar um pouco. Tento de novo mais tarde.', 429);
    throw new XError(`O X respondeu com erro ${res.status}. ${detail}`.trim(), res.status);
  }

  #refresh() {
    if (!this.store.tokens?.refresh) throw new XError('A conexão com o X expirou. Entre de novo.', 401);
    return this.#token({ grant_type: 'refresh_token', refresh_token: this.store.tokens.refresh });
  }

  async #page(size, token, reread = false) {
    if (this.store.readsThisMonth() + (reread ? 0 : size) > this.#limit())
      throw new XError('Trava de gasto: o app já leu o máximo que se permite por mês no X. Volta no mês que vem.', 402);
    // Sem "expansions": dados de autor e mídia poderiam ser cobrados à parte.
    const body = await this.#get(`/2/users/${this.store.db.sync.userId}/bookmarks`, {
      max_results: size,
      'tweet.fields': 'created_at,entities,note_tweet,conversation_id,attachments,public_metrics,article',
      ...(token ? { pagination_token: token } : {}),
    });
    const posts = body.data ?? [];
    this.store.countReads(posts.map((p) => p.id));
    return { posts, next: body.meta?.next_token ?? null };
  }

  /** Busca só o que falta. Devolve quantos posts novos entraram. */
  async sync() {
    const { sync } = this.store.db;
    if (sync.importDone && sync.importVersion !== IMPORT_VERSION) sync.importDone = false;
    const added = sync.importDone ? await this.#syncNew() : await this.#firstImport();
    sync.lastSync = Date.now();
    this.store.save();
    return added;
  }

  /** Continua a importação para trás, por mais "count" posts, sempre dentro da trava mensal. */
  async importOlder(count) {
    const { sync, posts } = this.store.db;
    if (!sync.importDone) return this.sync(); // a importação anterior ainda não terminou
    if (!sync.hasOlder) return 0;
    const added = await this.#syncNew(); // antes, para os novos ficarem no topo
    Object.assign(sync, { importDone: false, nextToken: sync.olderToken ?? null, target: Object.keys(posts).length + count });
    this.store.save();
    return added + await this.sync();
  }

  // Salva página por página: se cair no meio, continua de onde parou sem pagar de novo.
  async #firstImport() {
    const { sync, posts } = this.store.db;
    let added = 0;
    let size = 0; // posição em PAGE_SIZES
    const finish = (olderToken) => Object.assign(sync, {
      importDone: true, importVersion: IMPORT_VERSION, nextToken: null, target: null, olderToken, hasOlder: Boolean(olderToken),
    });
    do {
      if (sync.nextToken && this.store.readsThisMonth() + PAGE_SIZES[size] > this.#limit()) {
        finish(sync.nextToken);
        break;
      }
      const { posts: page, next } = await this.#page(PAGE_SIZES[size], sync.nextToken);
      let order = Math.min(0, ...Object.values(posts).map((p) => p.order));
      for (const raw of page) {
        if (Object.hasOwn(posts, raw.id)) continue;
        posts[raw.id] = toPost(raw, --order);
        added++;
      }
      const ended = !next || next === sync.nextToken;
      if (!ended) sync.nextToken = next;
      // Reler a mesma página no mesmo dia não é cobrado de novo.
      if (ended && page.length && size < PAGE_SIZES.length - 1) size++;
      else if (ended) finish(null);
      else if (Object.keys(posts).length >= (sync.target ?? IMPORT_LIMIT)) finish(next);
      this.store.save();
    } while (!sync.importDone);
    return added;
  }

  /** Relê o que já está no app para completar conversa, mídia e curtidas. Só vale a pena no dia da importação, quando não é cobrado de novo. */
  async refreshDetails() {
    const { sync, posts } = this.store.db;
    const seen = new Set();
    let size = 0;
    let token = null;
    for (;;) {
      const { posts: page, next } = await this.#page(PAGE_SIZES[size], token, true);
      for (const raw of page) {
        seen.add(raw.id);
        if (!Object.hasOwn(posts, raw.id)) continue;
        const { text, links, conversation, media, likes } = toPost(raw, 0);
        Object.assign(posts[raw.id], { text, links, conversation, media, likes });
      }
      this.store.save();
      const ended = !next || next === token;
      if (ended && page.length && size < PAGE_SIZES.length - 1) { size++; continue; }
      if (ended || next === sync.olderToken || Object.keys(posts).every((id) => seen.has(id))) break;
      token = next;
    }
    return { seen: seen.size, missing: Object.keys(posts).filter((id) => !seen.has(id)).length };
  }

  /** Compara o topo da lista do X com o do app: o que sumiu de lá sai daqui também. */
  #dropRemoved(page) {
    const { posts } = this.store.db;
    const last = page.findLast((p) => Object.hasOwn(posts, p.id));
    if (!last) return;
    const present = new Set(page.map((p) => p.id));
    const gone = this.store.posts().filter((p) => p.order > posts[last.id].order && !present.has(p.id));
    if (gone.length <= MAX_REMOVED) for (const p of gone) this.store.trash(p.id, 'x');
    // Tirou e salvou de novo: volta para o topo.
    const first = posts[page[0].id];
    const top = Math.max(...Object.values(posts).map((p) => p.order));
    if (first && first.order < top) first.order = top + 1;
  }

  // Primeiro espia só o salvo mais recente (1 leitura). Se é o mesmo do topo do app, nada mudou.
  async #syncNew() {
    const { sync } = this.store.db;
    const peek = await this.#page(1);
    const newest = peek.posts[0]?.id;
    if (newest && newest === sync.lastTop) return 0; // vale também quando o do topo foi tirado do app
    const added = await this.#readNew(peek);
    sync.lastTop = newest; // só depois de dar certo: uma busca interrompida recomeça
    return added;
  }

  async #readNew(peek) {
    const { posts, trash } = this.store.db;
    const known = (p) => Object.hasOwn(posts, p.id) || trash[p.id]?.from === 'app';
    const newest = peek.posts[0]?.id;
    if (!newest && !peek.next) return 0;
    const top = this.store.posts().reduce((a, b) => (!a || b.order > a.order ? b : a), null);
    if (newest && newest === top?.id) return 0;
    if (peek.posts.some(known)) {
      this.#dropRemoved((await this.#page(20)).posts);
      return 0;
    }

    const fresh = [];
    const all = [];
    let token = null;
    do {
      const { posts: page, next } = await this.#page(token ? 20 : 5, token); // começa pequeno: cada post lido é cobrado
      all.push(...page);
      fresh.push(...page.filter((p) => !known(p)));
      if (page.some(known) || next === token) break;
      token = next;
    } while (token && fresh.length < IMPORT_LIMIT);

    // Só grava no fim: gravar pela metade faria a próxima busca parar cedo demais.
    let order = Math.max(0, ...Object.values(posts).map((p) => p.order)) + fresh.length;
    for (const raw of fresh) {
      const back = trash[raw.id]; // tinha saído dos salvos e voltou
      posts[raw.id] = back ? { ...back, order } : toPost(raw, order);
      delete trash[raw.id];
      order--;
    }
    if (all.length) this.#dropRemoved(all);
    return fresh.length;
  }
}

/** Nome do autor pelo serviço público e gratuito de incorporação do X. */
export async function fetchAuthor(id) {
  const res = await fetch(`${OEMBED}?${new URLSearchParams({ omit_script: '1', url: `https://x.com/i/status/${id}` })}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const { author_name, author_url } = await res.json();
  const handle = /^https:\/\/(?:x|twitter)\.com\/(\w{1,20})$/.exec(author_url ?? '')?.[1];
  return handle ? { name: String(author_name), handle } : null;
}

export function toPost(raw, order) {
  const source = raw.note_tweet?.text ? raw.note_tweet : raw;
  const urls = [...(raw.entities?.urls ?? []), ...(raw.note_tweet?.entities?.urls ?? [])];
  let text = source.text ?? '';
  const links = [];
  for (const u of urls) {
    const isMedia = u.media_key || /^pic\.(x|twitter)\.com/.test(u.display_url ?? '');
    text = text.replaceAll(u.url, isMedia ? '' : (u.display_url ?? u.url));
    const href = u.unwound_url ?? u.expanded_url;
    if (!isMedia && /^https?:\/\//.test(href ?? '') && !links.some((l) => l.url === href))
      links.push({ url: href, title: u.title ?? '', description: u.description ?? '' });
  }
  const kinds = (raw.attachments?.media_keys ?? []).map((k) => k.split('_')[0]);
  if (raw.article?.title && text.trim().length < 60) text = raw.article.title;
  return {
    id: raw.id,
    conversation: raw.conversation_id ?? raw.id,
    media: !kinds.length ? null : kinds.some((k) => k !== '3') ? 'video' : 'photo',
    likes: raw.public_metrics?.like_count ?? 0,
    text: text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim(),
    links,
    createdAt: raw.created_at ?? null,
    order,
    author: null,
    summary: '',
    sections: [],
    organized: false,
  };
}
