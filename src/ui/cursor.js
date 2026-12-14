import gsap from 'gsap';

// Custom cursor with a lagging ring, contextual labels and magnetic buttons.
export function createCursor() {
  const root = document.querySelector('.cursor');
  const dot = root.querySelector('.cursor__dot');
  const ring = root.querySelector('.cursor__ring');
  const label = root.querySelector('.cursor__label');
  const state = { x: innerWidth / 2, y: innerHeight / 2, rx: innerWidth / 2, ry: innerHeight / 2 };

  const dotX = gsap.quickSetter(dot, 'x', 'px');
  const dotY = gsap.quickSetter(dot, 'y', 'px');
  const ringX = gsap.quickSetter(ring, 'x', 'px');
  const ringY = gsap.quickSetter(ring, 'y', 'px');

  addEventListener('pointermove', (e) => {
    state.x = e.clientX;
    state.y = e.clientY;
  });
  addEventListener('pointerdown', () => root.classList.add('is-down'));
  addEventListener('pointerup', () => root.classList.remove('is-down'));

  document.querySelectorAll('[data-cursor]').forEach((el) => {
    el.addEventListener('pointerenter', () => {
      label.textContent = el.dataset.cursor;
      root.classList.add('is-hover');
    });
    el.addEventListener('pointerleave', () => root.classList.remove('is-hover'));
  });

  document.querySelectorAll('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - (r.left + r.width / 2);
      const y = e.clientY - (r.top + r.height / 2);
      gsap.to(el, { x: x * 0.35, y: y * 0.45, duration: 0.6, ease: 'power3.out' });
    });
    el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: 0.9, ease: 'elastic.out(1, 0.4)' }));
  });

  return {
    update(dt) {
      const k = 1 - Math.exp(-14 * dt);
      state.rx += (state.x - state.rx) * k;
      state.ry += (state.y - state.ry) * k;
      dotX(state.x);
      dotY(state.y);
      ringX(state.rx);
      ringY(state.ry);
    },
  };
}
