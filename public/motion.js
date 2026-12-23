// Movimentos do app. Quem pede menos animação no sistema recebe as trocas diretas.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const OUT = 'cubic-bezier(.2, .8, .2, 1)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Anima e devolve uma promessa que sempre termina, mesmo com a janela escondida. */
function run(node, frames, options) {
  if (calm.matches) return Promise.resolve();
  const animation = node.animate(frames, options);
  return Promise.race([animation.finished.catch(() => {}), wait((options.duration ?? 0) + (options.delay ?? 0) + 60)]);
}

/** O conteúdo atual some, "render" troca, e o novo sobe em sequência. */
export async function swap(grid, render) {
  const turn = (swap.turn = (swap.turn ?? 0) + 1);
  swap.running = true;
  if (grid.childElementCount) {
    await run(grid, [{ opacity: getComputedStyle(grid).opacity }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 150, easing: 'ease-in', fill: 'forwards' });
    if (turn !== swap.turn) return; // outro clique chegou antes
  }
  for (const a of grid.getAnimations()) a.cancel();
  swap.running = false;
  render();
  rise([...grid.querySelectorAll('article')].filter((n) => n.getBoundingClientRect().top < innerHeight));
}

export function rise(nodes) {
  nodes.map((n) => [n, n.getBoundingClientRect()]).sort((a, b) => a[1].top - b[1].top || a[1].left - b[1].left)
    .forEach(([n], i) => run(n, [{ opacity: 0, transform: 'translateY(36px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: Math.min(i, 10) * 40, easing: OUT, fill: 'backwards' }));
}

/** O cartão encolhe e os de baixo sobem. */
export async function leave(node) {
  node.inert = true;
  node.style.overflow = 'hidden';
  node.style.minHeight = 0;
  await run(node, [
    { height: `${node.offsetHeight}px`, opacity: 1 },
    { opacity: 0, transform: 'scale(.94)', offset: 0.5 },
    { height: 0, opacity: 0, transform: 'scale(.94)', marginBottom: `-${getComputedStyle(node.parentElement).rowGap}` },
  ], { duration: 340, easing: OUT });
  node.remove();
}

const spots = (parent) => new Map([...parent.children].filter((n) => n.dataset.key).map((n) => [n.dataset.key, [n.offsetLeft, n.offsetTop]]));
function slide(parent, before, except) {
  for (const n of parent.children) {
    const old = before.get(n.dataset.key);
    if (!old || n === except) continue;
    const [dx, dy] = [old[0] - n.offsetLeft, old[1] - n.offsetTop];
    if (dx || dy) run(n, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 280, easing: OUT });
  }
}
/** Muda a ordem dos filhos e desliza cada um até o lugar novo. */
export function flip(parent, change) {
  const before = spots(parent);
  change();
  slide(parent, before);
}

/** Segurar e arrastar para mudar a ordem. Os outros abrem espaço durante o arrasto. */
export function makeSortable(parent, selector, onDrop, { scroll = false } = {}) {
  let drag = null;
  let swallow = false; // o clique que o navegador dispara ao soltar não conta
  const keys = () => [...parent.querySelectorAll(selector)].map((n) => n.dataset.key);

  function follow(e) {
    drag.last = e;
    const base = parent.getBoundingClientRect();
    drag.x = e.clientX - base.left;
    drag.y = e.clientY - base.top;
    const { node } = drag;
    // offsetLeft/Top ignoram a animação: comparam com o lugar final de cada um.
    const at = (n) => [n.offsetLeft - parent.offsetLeft, n.offsetTop - parent.offsetTop];
    if (performance.now() > drag.locked) {
      const target = [...parent.querySelectorAll(selector)].find((n) => {
        if (n === node) return false;
        const [x, y] = at(n);
        return drag.x >= x - 4 && drag.x <= x + n.offsetWidth + 4 && drag.y >= y - 4 && drag.y <= y + n.offsetHeight + 4;
      });
      if (target) {
        const before = spots(parent);
        const down = node.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING;
        target[down ? 'after' : 'before'](node);
        slide(parent, before, node);
        drag.locked = performance.now() + 160; // evita ficar trocando de um lado para o outro
      }
    }
    const [x, y] = at(node);
    node.style.transform = `translate(${drag.x - drag.grabX - x}px, ${drag.y - drag.grabY - y}px) scale(1.05)`;
  }

  function begin(e) {
    const r = drag.node.getBoundingClientRect();
    drag.grabX = drag.startX - r.left;
    drag.grabY = drag.startY - r.top;
    drag.moving = true;
    drag.first = keys().join();
    drag.node.classList.add('dragging');
    drag.node.setPointerCapture(drag.id);
    follow(e);
    if (scroll) edges();
  }

  // Perto da borda de cima ou de baixo da janela, a página rola sozinha para levar até lá.
  function edges() {
    if (!drag?.moving) return;
    const y = drag.last.clientY, edge = 90;
    const speed = y < edge ? y - edge : y > innerHeight - edge ? y - (innerHeight - edge) : 0;
    if (speed) { scrollBy(0, speed * 0.3); follow(drag.last); }
    requestAnimationFrame(edges);
  }

  parent.addEventListener('pointerdown', (e) => {
    const node = e.target.closest(selector);
    if (!node || e.button) return;
    swallow = false;
    drag = { node, id: e.pointerId, startX: e.clientX, startY: e.clientY, locked: 0, touch: e.pointerType === 'touch' };
    // No toque é preciso segurar, para não brigar com a rolagem.
    if (drag.touch) drag.timer = setTimeout(() => drag && begin(e), 260);
  });
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.touch && !e.buttons) { end(); return; }
    if (drag.moving) return follow(e);
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) return;
    if (drag.touch) { clearTimeout(drag.timer); drag = null; } else begin(e);
  });
  parent.addEventListener('touchmove', (e) => { if (drag?.moving) e.preventDefault(); }, { passive: false });

  async function end() {
    if (!drag) return;
    clearTimeout(drag.timer);
    const { node, moving, first } = drag;
    if (!moving) { drag = null; return; }
    swallow = true;
    const from = node.style.transform;
    node.style.transform = '';
    node.classList.remove('dragging');
    const order = keys();
    await run(node, [{ transform: from }, { transform: 'none' }], { duration: 220, easing: OUT });
    drag = null;
    if (order.join() !== first) onDrop(order);
  }
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  parent.addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);

  // Pelo teclado: Alt + setas move a seção em foco.
  parent.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    const node = e.target.closest(selector);
    if (!e.altKey || !step || !node) return;
    e.preventDefault();
    const order = keys();
    const i = order.indexOf(node.dataset.key);
    if (i + step < 0 || i + step >= order.length) return;
    [order[i], order[i + step]] = [order[i + step], order[i]];
    flip(parent, () => onDrop(order));
    parent.querySelector(`[data-key="${node.dataset.key}"]`)?.focus();
  });

  return { active: () => Boolean(drag?.moving) };
}

/**
 * Segurar algo da lista e soltar em um alvo de outra parte da tela.
 * O tweet em si é uma janela do X e fica com o mouse, por isso só as alças em volta dele servem para pegar.
 */
export function makeDraggable(parent, { handle, target, scroller, start, has, drop }) {
  let drag = null;
  let swallow = false;

  function hover(x, y) {
    const over = target(x, y, drag.item);
    if (over === drag.over && over?.isConnected !== false) return;
    drag.over?.classList.remove('over', 'has');
    over?.classList.add('over');
    over?.classList.toggle('has', has(drag.item, over));
    drag.over = over;
  }
  function follow() {
    const { x, y, item } = drag;
    const outside = item.outside?.(x, y); // saiu da janelinha: quem mostra o post é o quadro
    item.ghost.style.visibility = outside ? 'hidden' : '';
    item.ghost.style.transform = `translate(${x + 14}px, ${y + 12}px) rotate(-2deg) scale(${drag.over ? 0.86 : 1})`;
  }
  // Perto do topo ou do fim da barra, ela rola sozinha para alcançar as outras seções.
  function autoScroll() {
    if (!drag?.moving) return;
    const r = scroller.getBoundingClientRect();
    if (drag.x < r.right) {
      if (drag.y < r.top + 30) scroller.scrollTop -= 5;
      else if (drag.y > r.bottom - 30) scroller.scrollTop += 5;
      hover(drag.x, drag.y);
      follow();
    }
    requestAnimationFrame(autoScroll);
  }

  function begin() {
    drag.item = start(drag.handle);
    if (!drag.item) { drag = null; return; }
    drag.moving = true;
    swallow = true;
    getSelection()?.removeAllRanges();
    parent.setPointerCapture(drag.id);
    document.body.classList.add('carrying');
    drag.card = drag.handle.closest('article') ?? drag.handle;
    drag.card.classList.add('lifted');
    document.body.append(drag.item.ghost);
    follow();
    run(drag.item.ghost, [{ opacity: 0 }, { opacity: 1 }], { duration: 140 });
    autoScroll();
  }
  async function finish(commit) {
    if (!drag) return;
    clearTimeout(drag.timer);
    const { moving, item, over, card, x, y } = drag;
    drag = null;
    if (!moving) return;
    document.body.classList.remove('carrying');
    card.classList.remove('lifted');
    over?.classList.remove('over', 'has');
    const { ghost } = item;
    if (item.release?.(x, y, commit)) { ghost.remove(); item.end(); return; }
    const from = ghost.style.transform;
    if (commit && over) {
      // O post encolhe para dentro da seção.
      const r = over.getBoundingClientRect();
      const to = `translate(${r.left + r.width / 2 - ghost.offsetWidth / 2}px, ${r.top + r.height / 2 - ghost.offsetHeight / 2}px) scale(.1)`;
      drop(item, over);
      await run(ghost, [{ transform: from, opacity: 1 }, { transform: to, opacity: 0 }], { duration: 260, easing: OUT, fill: 'forwards' });
    } else {
      await run(ghost, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    }
    ghost.remove();
    item.end();
  }

  parent.addEventListener('pointerdown', (e) => {
    swallow = false;
    const grabbed = e.target.closest(handle);
    const button = e.target.closest('a, button:not(.bar), .note');
    if (!grabbed || e.button || (button && button !== grabbed && !grabbed.matches('.folder'))) return;
    drag = { handle: grabbed, id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, touch: e.pointerType === 'touch' };
    if (drag.touch) drag.timer = setTimeout(() => drag && begin(), 300); // no toque precisa segurar, para não brigar com a rolagem
  });
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.touch && !e.buttons) { finish(false); return; } // soltou fora da janela
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.moving) { hover(drag.x, drag.y); follow(); return; }
    if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 6) return;
    if (drag.touch) { clearTimeout(drag.timer); drag = null; } else begin();
  });
  parent.addEventListener('touchmove', (e) => { if (drag?.moving) e.preventDefault(); }, { passive: false });
  addEventListener('pointerup', () => finish(true));
  addEventListener('pointercancel', () => finish(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(false); });
  parent.addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
