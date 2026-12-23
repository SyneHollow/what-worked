// On every page: offline support, and a reminder when a case on this device needs its next step.
import { dueCase, el } from '/store.js';
import t from '/text/en.js';

const box = document.getElementById('caseDue');
const late = location.pathname === '/case' ? null : dueCase();
if (late) {
  box.append(el('p', {}, `${t.case.due(late.title)} `, el('a', { href: `/case#${late.id}` }, t.case.open)));
  box.hidden = false;
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* private windows may refuse */ });

// The menu closes with Escape, or when something else is pressed.
const menu = document.querySelector('.menu');
document.addEventListener('click', (event) => { if (!menu.contains(event.target)) menu.open = false; });
menu.addEventListener('focusout', (event) => { if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false; });
menu.addEventListener('keydown', (event) => { if (event.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); } });

// Movement. Nothing below runs for people who ask for reduced motion.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !location.pathname.startsWith('/admin')) {
  // What is tapped carries its words into the heading of the next page.
  const heading = document.querySelector('main h1');
  let carried = null;
  document.addEventListener('click', (event) => {
    const title = event.target.closest?.('.rows a')?.querySelector('.title');
    if (!title || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (carried) carried.style.viewTransitionName = '';
    if (heading) heading.style.viewTransitionName = 'none';
    carried = title;
    title.style.viewTransitionName = 'title';
  });
  // A transition that is cut short, by a second tap for example, is not a fault. The page opens as normal.
  addEventListener('pageswap', (event) => event.viewTransition?.ready.catch(() => {}));
  // Coming back with the browser's button: put the name back on the heading.
  addEventListener('pageshow', (event) => {
    if (!event.persisted || !carried) return;
    carried.style.viewTransitionName = '';
    if (heading) heading.style.viewTransitionName = '';
    carried = null;
  });

  // The big number counts along with the marks as they fill. Screen readers get the real number at once.
  const number = document.querySelector('.best [data-count]');
  const all = document.querySelectorAll('.best .marks i');
  const last = all[all.length - 1]?.getAnimations?.()[0];
  if (number && last) {
    const goal = Number(number.textContent);
    const { delay } = last.effect.getTiming();
    const first = all[0].getAnimations()[0]?.effect.getTiming().delay ?? 0;
    const tick = () => {
      const part = last.playState === 'finished' ? 1 : Math.max(0, Math.min(1, ((last.currentTime ?? 0) - first) / Math.max(1, delay - first)));
      number.textContent = Math.min(goal, Math.round(part * all.length));
      if (part < 1) requestAnimationFrame(tick);
    };
    tick();
  }

  // With a mouse, the shapes follow a few pixels, each at its own speed. It rests when the mouse rests.
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const shapes = [...document.querySelectorAll('.scene i')];
    const reach = [-22, 15, 30];
    const want = { x: 0, y: 0 };
    const at = { x: 0, y: 0 };
    let moving = false;
    const move = () => {
      at.x += (want.x - at.x) * 0.08;
      at.y += (want.y - at.y) * 0.08;
      shapes.forEach((shape, i) => { shape.style.translate = `${(at.x * reach[i]).toFixed(1)}px ${(at.y * reach[i]).toFixed(1)}px`; });
      moving = Math.abs(want.x - at.x) + Math.abs(want.y - at.y) > 0.004;
      if (moving) requestAnimationFrame(move);
    };
    addEventListener('pointermove', (event) => {
      want.x = event.clientX / innerWidth - 0.5;
      want.y = event.clientY / innerHeight - 0.5;
      if (!moving) { moving = true; requestAnimationFrame(move); }
    }, { passive: true });
  }
}
