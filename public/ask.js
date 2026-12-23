// A barra da IA, embaixo do quadro: o pedido escrito ou falado, as sugestões e o que a pessoa junta dos salvos dela.
import { t } from '/i18n.js';

const FORMATS = [['flow', 'Fluxograma: {name}', 'Monte um fluxograma sobre {name}'], ['map', 'Mapa: {name}', 'Monte um mapa sobre {name}'], ['columns', 'Ideias: {name}', 'Monte um quadro com as ideias sobre {name}, separadas por tema']];
const TABS = [['post', 'Bookmark'], ['folder', 'Resumo'], ['section', 'Seção'], ['author', 'Autor']];
const ICONS = { post: 'bookmark', folder: 'folder', section: 'custom', author: 'person' };
const MOST = 60; // linhas da lista do botão +
const same = (a, b) => a.kind === b.kind && a.id === b.id;

export function createAsk({ get, el, icon, api, toast, plain, number, prefs, remember, openPanel, closePanel, here, build }) {
  const $ = (id) => document.getElementById(id);
  const [form, area, ideas, status, chips, send, mic] = ['ai-form', 'ai-text', 'ai-ideas', 'ai-status', 'ai-picks', 'ai-send', 'ai-mic'].map($);
  let picks = [];     // { kind, id, label }
  let working = null; // AbortController do pedido em andamento
  let tab = 'post';

  // ---------- sugestões, tiradas dos resumos que já existem: não gastam nada do Gemini ----------
  let offered = '', shown = [];
  function pickIdeas() {
    const { folders, sections } = get();
    const visual = new Set(sections.filter((s) => s.visual).map((s) => s.id)); // pasta de arte não vira passo a passo
    const good = folders.filter((f) => !visual.has(f.section));
    const pool = good.length >= 3 ? [...good] : [...folders];
    shown = [];
    while (shown.length < 3 && pool.length) shown.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  function renderIdeas() {
    const state = get();
    if (!state) return;
    const key = state.folders.map((f) => f.id + f.title).join();
    if (key !== offered) { offered = key; pickIdeas(); }
    ideas.hidden = prefs.noIdeas || Boolean(working) || !shown.length || Boolean(area.value) || picks.length > 0 || recording !== null;
    if (ideas.hidden) return;
    const button = (name, label, onclick) => { const b = el('button', { type: 'button', className: 'idea small', title: label, onclick }, icon(name)); b.setAttribute('aria-label', label); return b; };
    ideas.replaceChildren(...shown.map((folder, i) => {
      const [name, label, wish] = FORMATS[i];
      return el('button', { type: 'button', className: `idea ${name}`, title: t(label, { name: folder.title }), onclick: () => { picks = [{ kind: 'folder', id: folder.id, label: folder.title }]; area.value = t(wish, { name: folder.title }); renderPicks(); run(); } },
        icon(name), el('span', { textContent: t(label, { name: folder.title }) }));
    }), button('refresh', t('Outras sugestões'), () => { pickIdeas(); renderIdeas(); }), button('close', t('Esconder as sugestões'), () => { prefs.noIdeas = true; remember(); renderIdeas(); }));
  }

  // ---------- o que a pessoa juntou ----------
  function renderPicks() {
    chips.hidden = !picks.length;
    chips.replaceChildren(...picks.map((p) => {
      const drop = el('button', { type: 'button', title: t('Tirar'), onclick: () => { picks = picks.filter((x) => !same(x, p)); renderPicks(); } }, icon('close'));
      drop.setAttribute('aria-label', `${t('Tirar')}: ${p.label}`);
      return el('span', { className: 'ai-pick' }, icon(ICONS[p.kind]), el('span', { textContent: p.label }), drop);
    }));
    grow();
  }
  function choices() {
    const { posts, folders, sections } = get();
    if (tab === 'folder') return folders.map((f) => ({ id: f.id, label: f.title, note: number(f.posts.length), text: `${f.title} ${f.synopsis}` }));
    if (tab === 'section') { const count = {}; for (const p of posts) for (const s of p.sections) count[s] = (count[s] ?? 0) + 1; return sections.map((s) => ({ id: s.id, label: s.name, note: number(count[s.id] ?? 0), text: s.name })).sort((a, b) => (count[b.id] ?? 0) - (count[a.id] ?? 0)); }
    if (tab === 'author') {
      const found = new Map();
      for (const { author } of posts) if (author) { const one = found.get(author.handle) ?? { id: author.handle, label: author.name, count: 0, text: `${author.name} ${author.handle}` }; one.count++; found.set(author.handle, one); }
      return [...found.values()].sort((a, b) => b.count - a.count).map((a) => ({ ...a, note: number(a.count) }));
    }
    return posts.map((p) => ({ id: p.id, label: p.author?.name ?? t('Post do X'), under: p.summary || p.text, text: `${p.author?.name} ${p.author?.handle} ${p.summary} ${p.text}` }));
  }
  function picker() {
    const list = el('div', { className: 'ai-list' });
    const search = el('input', { type: 'search', placeholder: t('Procurar') });
    search.setAttribute('aria-label', t('Procurar'));
    let all = choices();
    const fill = () => {
      const words = plain(search.value).split(/\s+/).filter(Boolean);
      const found = all.filter((c) => words.every((w) => plain(c.text).includes(w))).slice(0, MOST);
      list.replaceChildren(...found.map((c) => {
        const pick = { kind: tab, id: c.id, label: tab === 'post' ? `${c.label}: ${c.under}`.slice(0, 80) : c.label };
        const row = el('button', { type: 'button', onclick: () => {
          const had = picks.some((p) => same(p, pick));
          if (!had && picks.length >= 20) return toast('Dá para juntar até 20 coisas por vez.');
          picks = had ? picks.filter((p) => !same(p, pick)) : [...picks, pick];
          row.setAttribute('aria-pressed', !had);
          renderPicks();
          renderIdeas();
        } }, el('span', {}, el('b', { textContent: c.label }), ...(c.under ? [el('small', { textContent: c.under })] : [])), ...(c.note ? [el('i', { textContent: c.note })] : []), icon('check'));
        row.setAttribute('aria-pressed', picks.some((p) => same(p, pick)));
        return row;
      }), ...(found.length ? [] : [el('p', { textContent: t('Nada encontrado.') })]));
      list.scrollTop = 0;
    };
    const tabs = el('div', { className: 'ai-tabs', role: 'group' }, ...TABS.map(([kind, label]) => {
      const b = el('button', { type: 'button', onclick: () => { tab = kind; for (const x of tabs.children) x.setAttribute('aria-pressed', x === b); search.value = ''; all = choices(); fill(); search.focus(); } }, icon(ICONS[kind]), el('span', { textContent: t(label) }));
      b.setAttribute('aria-pressed', kind === tab);
      return b;
    }));
    search.oninput = fill;
    fill();
    return [tabs, search, list];
  }
  $('ai-add').onclick = (e) => { openPanel(e.currentTarget, picker); document.querySelector('#board-panel input')?.focus(); };

  // ---------- voz ----------
  let recording = null; // null, ou { stop }
  const base64 = (parts) => {
    const bytes = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
    let at = 0, out = '';
    for (const p of parts) { bytes.set(new Uint8Array(p.buffer), at); at += p.byteLength; }
    for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(out);
  };
  async function record() {
    const before = area.value.trim();
    const write = (text) => { if (text === null) return; area.value = [before, text].filter(Boolean).join(' '); grow(); area.scrollTop = area.scrollHeight; };
    let stream, sound, id, stopped = false, parts = [], wake;
    recording = { stop: () => { stopped = true; wake?.(); return ending; } };
    let finish;
    const ending = new Promise((resolve) => { finish = resolve; });
    renderState();
    say(t('Ligando o microfone…'));
    try {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (err) {
        throw new Error(err.name === 'NotFoundError' ? 'Não achei nenhum microfone neste computador.' : 'O Windows não deixou usar o microfone. Veja em Configurações, Privacidade, Microfone.');
      }
      sound = new AudioContext({ sampleRate: 16000 });
      await sound.audioWorklet.addModule('/mic.js');
      const node = new AudioWorkletNode(sound, 'mic');
      node.port.onmessage = ({ data }) => {
        parts.push(data);
        mic.style.setProperty('--loud', Math.min(1, Math.sqrt(data.reduce((sum, v) => sum + (v / 32768) ** 2, 0) / data.length) * 6).toFixed(2));
        wake?.();
      };
      sound.createMediaStreamSource(stream).connect(node).connect(sound.destination); // o canal sai mudo: só serve para manter o som andando
      ({ id } = await api('/api/voice/start', {})); // o que for falado enquanto conecta fica guardado em parts
      say(t('Pode falar. Clique no microfone quando terminar.'));
      while (!stopped) {
        if (!parts.length) { await new Promise((resolve) => { wake = resolve; }); continue; }
        const audio = base64(parts);
        parts = [];
        const { text, ended } = await api('/api/voice/audio', { id, audio });
        write(text);
        if (ended) break; // a sessão do Gemini dura até 10 minutos
      }
      say(t('Terminando de escrever…'));
      if (parts.length) await api('/api/voice/audio', { id, audio: base64(parts) });
      write((await api('/api/voice/stop', { id })).text);
    } catch (err) { toast(err.message); }
    for (const track of stream?.getTracks() ?? []) track.stop();
    sound?.close();
    recording = null;
    say('');
    renderState();
    finish();
    area.focus();
  }
  mic.onclick = () => (recording ? recording.stop() : record());

  // ---------- pedir ----------
  function say(text) { status.hidden = !text; status.lastElementChild.textContent = text; }
  function renderState() {
    const busy = Boolean(working);
    form.classList.toggle('busy', busy);
    area.readOnly = busy || Boolean(recording);
    mic.disabled = $('ai-add').disabled = busy;
    mic.setAttribute('aria-pressed', Boolean(recording));
    const label = busy ? t('Parar') : t('Montar');
    send.title = label;
    send.setAttribute('aria-label', label);
    send.querySelector('use').setAttribute('href', busy ? '#i-stop' : '#i-up');
    send.disabled = !busy && !area.value.trim() && !picks.length;
    renderIdeas();
  }
  function grow() {
    area.style.height = 'auto';
    area.style.height = `${Math.min(140, area.scrollHeight)}px`;
    renderState();
  }
  async function run() {
    if (working) return;
    if (recording) await recording.stop();
    const text = area.value.trim();
    if (!text && !picks.length) return area.focus();
    closePanel();
    const mine = working = new AbortController();
    const where = here();
    const ask = { text, picks: picks.map(({ kind, id }) => ({ kind, id })) };
    renderState();
    say(t('Procurando nos seus salvos…'));
    try {
      const { ids } = await api('/api/assistant/find', ask, mine.signal);
      say(ids.length ? t('Lendo {n} salvos e montando…', { n: ids.length }) : t('Não achei nada parecido nos seus salvos. Montando com o que a IA sabe…'));
      const { plan } = await api('/api/assistant/build', { ...ask, ids }, mine.signal);
      if (working !== mine) return;
      area.value = '';
      area.blur(); // o Ctrl Z seguinte é do quadro, não do texto
      picks = [];
      working = null;
      say('');
      renderPicks();
      await build(plan, where);
    } catch (err) {
      if (working !== mine) return; // a pessoa clicou em parar
      working = null;
      say('');
      renderState();
      toast(err.message, undefined, undefined, 8000);
    }
  }
  function stop() { const old = working; working = null; old.abort(); say(''); renderState(); }
  form.onsubmit = (e) => { e.preventDefault(); if (working) stop(); else run(); };
  area.oninput = grow;
  area.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); run(); }
    if (e.key === 'Escape') area.blur();
  };
  area.onfocus = () => { if (prefs.noIdeas) { prefs.noIdeas = false; remember(); renderIdeas(); } };

  return { sync: renderIdeas, refresh() { offered = ''; renderState(); }, leave() { recording?.stop(); } };
}
