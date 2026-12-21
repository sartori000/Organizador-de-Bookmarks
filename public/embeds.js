import { t, language } from '/i18n.js';
// Embed oficial do X: carrega só perto da tela, descarrega longe dela e guarda a altura
// de cada post para a grade já nascer com o tamanho certo.
const ORIGIN = 'https://platform.twitter.com';
const MOUNT = 900;    // distância da tela, em px, para carregar
const UNMOUNT = 2600; // distância para descarregar
const PARALLEL = 6;   // embeds baixando ao mesmo tempo
const PATIENCE = 12_000; // sem resposta do X depois disso, mostra a cópia em texto

const frames = new Map(); // janela do iframe -> { box, id }
let heights = {};
try { heights = JSON.parse(localStorage.getItem('alturas')) ?? {}; } catch {}
let saveTimer;
const bucket = (width) => String(Math.round(width / 10) * 10);

function remember(id, width, height) {
  const key = bucket(width);
  // Guarda só as três larguras usadas por último.
  const { [key]: current = {}, ...rest } = heights;
  current[id] = height;
  heights = Object.fromEntries([...Object.entries(rest).slice(-2), [key, current]]);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem('alturas', JSON.stringify(heights)); } catch {} }, 800);
}

export const knownHeight = (id, width) => heights[bucket(width)]?.[id];

export function createEmbeds(onResize) {
  const wanted = new Set();  // perto da tela, esperando a vez
  const loading = new Map(); // baixando -> prazo para liberar a vaga
  let timer;

  const near = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) wanted.delete(e.target);
      else if (!e.target.dataset.gone && !e.target.querySelector('iframe')) wanted.add(e.target);
    }
    clearTimeout(timer);
    timer = setTimeout(next, 80); // numa rolagem rápida, espera assentar
  }, { rootMargin: `${MOUNT}px 0px` });

  /** Preenche as vagas, sempre com os posts mais próximos do centro da tela. */
  function next() {
    const distance = (box) => { const b = box.getBoundingClientRect(); return Math.abs((b.top + b.bottom) / 2 - innerHeight / 2); };
    const queue = [...wanted].filter((b) => b.isConnected).sort((a, b) => distance(a) - distance(b));
    for (const box of queue.slice(0, Math.max(0, PARALLEL - loading.size))) {
      wanted.delete(box);
      loading.set(box, setTimeout(() => done(box), 5000));
      mount(box);
    }
  }
  function done(box) {
    if (!loading.has(box)) return;
    clearTimeout(loading.get(box));
    loading.delete(box);
    next();
  }
  const far = new IntersectionObserver((entries) => {
    for (const e of entries) if (!e.isIntersecting) e.target.querySelectorAll('.embed').forEach(unmount);
  }, { rootMargin: `${UNMOUNT}px 0px` });

  function mount(box) {
    const { id } = box.dataset;
    const frame = document.createElement('iframe');
    frame.title = t('Post do X');
    frame.setAttribute('scrolling', 'no'); // a altura já é exata
    frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
    frame.src = `${ORIGIN}/embed/Tweet.html?${new URLSearchParams({ id, theme: 'dark', dnt: 'true', lang: language(), hideThread: 'true', embedId: id })}`;
    box.append(frame);
    frames.set(frame.contentWindow, { box, id });
    const check = () => {
      if (!frame.isConnected || box.classList.contains('ready')) return;
      const { top, bottom } = box.getBoundingClientRect();
      // Fora da tela o navegador segura o embed de propósito: só vale contar quando ele está visível.
      if (document.visibilityState === 'visible' && bottom > 0 && top < innerHeight && box.offsetParent) fallback(box);
      else setTimeout(check, PATIENCE);
    };
    setTimeout(check, PATIENCE);
  }
  function fallback(box) {
    box.classList.add('fallback');
    box.style.height = '';
    onResize();
  }

  function unmount(box) {
    const frame = box.querySelector('iframe');
    if (!frame) return;
    frames.delete(frame.contentWindow);
    frame.remove();
    box.classList.remove('ready');
    done(box);
  }

  addEventListener('message', (e) => {
    if (e.origin !== ORIGIN) return;
    const target = frames.get(e.source);
    const call = e.data?.['twttr.embed'];
    if (!target || !call) return;
    const { box, id } = target;
    if (call.method === 'twttr.private.results') {
      done(box);
      // O texto já está lá. A altura exata só vem depois das fotos, que podem demorar.
      box.classList.add('ready');
      box.classList.remove('fallback');
      box.style.height ||= `${Math.max(320, box.offsetHeight)}px`;
    }
    if (call.method === 'twttr.private.no_results') {
      box.dataset.gone = 'true';
      unmount(box);
      fallback(box);
      const note = document.createElement('div');
      note.className = 'gone';
      note.textContent = t('O X não mostra mais este post. Esta é a cópia guardada no app.');
      box.querySelector('.ghost').append(note);
    }
    if (call.method === 'twttr.private.resize') {
      const height = Math.ceil(Number(call.params?.[0]?.height));
      if (!(height > 40)) return;
      box.classList.add('ready');
      box.classList.remove('fallback');
      if (box.style.height !== `${height}px`) {
        box.style.height = `${height}px`;
        remember(id, box.offsetWidth, height);
        onResize();
      }
    }
  });

  return {
    watch(card, boxes) { far.observe(card); boxes.forEach((b) => near.observe(b)); },
    clear() {
      near.disconnect();
      far.disconnect();
      frames.clear();
      wanted.clear();
      for (const t of loading.values()) clearTimeout(t);
      loading.clear();
    },
  };
}
