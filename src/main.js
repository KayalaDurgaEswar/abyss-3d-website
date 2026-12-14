import gsap from 'gsap';
import Lenis from 'lenis';
import { createWorld, ZONE_DEPTHS } from './gl/world.js';
import { createCursor } from './ui/cursor.js';
import { Hydrophone } from './ui/audio.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const mobile = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const DEBUG_C = import.meta.env.DEV && params.has('c') ? +params.get('c') : null;

const ZONES = [
  ['Sunlight Zone', 'Epipelagic'],
  ['Twilight Zone', 'Mesopelagic'],
  ['Midnight Zone', 'Bathypelagic'],
  ['Abyssal Zone', 'Abyssopelagic'],
  ['Hadal Zone', 'Hadopelagic'],
];
const HINTS = [
  'Scroll to dive',
  'Move your cursor through the school',
  'Your cursor is a torch · Click to ping sonar',
  'Look closer at the vents',
  'Keep your light on it',
];
const TEMP = [[0, 24], [200, 15], [1000, 4.5], [4000, 2.3], [6000, 1.8], [10935, 2.4]];

history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

/* ------------------------------------------------------------ split text */
$$('[data-split]').forEach((el) => {
  const out = [];
  const pushWords = (text, wrap) => {
    text.split(/(\s+)/).forEach((part) => {
      if (!part) return;
      if (/^\s+$/.test(part)) return out.push(document.createTextNode(' '));
      const w = document.createElement('span');
      w.className = 'w';
      const inner = document.createElement('span');
      if (wrap) {
        const cl = wrap.cloneNode(false);
        cl.textContent = part;
        inner.appendChild(cl);
      } else inner.textContent = part;
      w.appendChild(inner);
      out.push(w);
    });
  };
  el.childNodes.forEach((n) => pushWords(n.textContent, n.nodeType === 1 ? n : null));
  el.textContent = '';
  out.forEach((n) => el.appendChild(n));
});
gsap.set('[data-split] .w > span', { yPercent: 115 });
gsap.set('[data-fade]', { opacity: 0, y: 22 });

/* ------------------------------------------------------------ sections */
const sections = $$('.ch');
let metrics = [];
const measure = () => (metrics = sections.map((s) => ({ top: s.offsetTop, h: s.offsetHeight })));
measure();

function chapterFromScroll(y) {
  const last = metrics.length - 1;
  for (let i = 0; i < last; i++) {
    const m = metrics[i];
    if (y < m.top + m.h) return i + clamp((y - m.top) / m.h, 0, 1);
  }
  const m = metrics[last];
  return last + clamp((y - m.top) / Math.max(m.h - innerHeight, 1), 0, 1);
}
function scrollFromChapter(c) {
  const i = Math.min(Math.floor(c), metrics.length - 1);
  const m = metrics[i];
  return i === metrics.length - 1 ? m.top + (c - i) * (m.h - innerHeight) : m.top + (c - i) * m.h;
}

const reveals = sections.map((section) => {
  const words = $$('[data-split] .w > span', section);
  const fades = $$('[data-fade]', section);
  const counts = $$('[data-count]', section);
  let shown = false;
  return {
    show() {
      if (shown) return;
      shown = true;
      gsap.killTweensOf([...words, ...fades]);
      gsap.fromTo(words, { yPercent: 115 }, { yPercent: 0, duration: 1.5, ease: 'expo.out', stagger: 0.05 });
      gsap.to(fades, { opacity: 1, y: 0, duration: 1.3, ease: 'expo.out', stagger: 0.09, delay: 0.25 });
      counts.forEach((el) => {
        const o = { v: 0 };
        gsap.to(o, { v: +el.dataset.count, duration: 2.2, ease: 'expo.out', delay: 0.4, onUpdate: () => (el.textContent = Math.round(o.v).toLocaleString('en-US')) });
      });
    },
    hide() {
      if (!shown) return;
      shown = false;
      gsap.killTweensOf([...words, ...fades]);
      gsap.to(words, { yPercent: -115, duration: 0.7, ease: 'power3.in', stagger: 0.015 });
      gsap.to(fades, { opacity: 0, y: -14, duration: 0.5, ease: 'power2.in' });
    },
  };
});

/* ------------------------------------------------------------ depth gauge tape */
const tape = $('.js-tape');
const PX_PER_M = 0.2;
for (let d = 0; d <= 11000; d += 100) {
  const t = document.createElement('div');
  const major = d % 500 === 0;
  t.className = 'gauge__tick' + (major ? ' gauge__tick--major' : '');
  t.style.top = `${d * PX_PER_M}px`;
  if (major && ![0].includes(d) && !ZONE_DEPTHS.some((z) => Math.abs(z - d) < 160)) t.innerHTML = `<span>${d.toLocaleString('en-US')}</span>`;
  tape.appendChild(t);
}
ZONE_DEPTHS.forEach((d, i) => {
  const t = document.createElement('div');
  t.className = 'gauge__tick gauge__tick--zone';
  t.style.top = `${d * PX_PER_M}px`;
  t.innerHTML = `<span>${i < 5 ? ZONES[i][1].slice(0, 5) + '.' : 'Bottom'}</span>`;
  tape.appendChild(t);
});

/* ------------------------------------------------------------ scroll + pointer */
const lenis = new Lenis({ lerp: reduced ? 1 : 0.07, wheelMultiplier: 0.85, touchMultiplier: 1.3 });
lenis.stop();
gsap.ticker.lagSmoothing(0);

const pointer = { x: 0, y: 0, sx: 0, sy: 0, active: false };
addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
  pointer.active = true;
});
document.documentElement.addEventListener('pointerleave', () => (pointer.active = false));

const ui = {
  zone: $('.js-zone'), latin: $('.js-latin'), depth: $('.js-depth'),
  pressure: $('.js-pressure'), temp: $('.js-temp'), light: $('.js-light'),
  fish: $('.js-fish'), fishStat: $('.js-fish-stat'), fps: $('.js-fps'),
  hint: $('.js-hint'), whisper: $('.whisper'), pings: $('.pings'),
};
const cursor = createCursor();
const audio = new Hydrophone();

const soundBtn = $('.nav__sound');
soundBtn.addEventListener('click', () => {
  const on = audio.toggle();
  soundBtn.setAttribute('aria-pressed', String(on));
  $('.js-sound-label').textContent = on ? 'Hydrophone on' : 'Hydrophone off';
});

function goTo(c, duration) {
  const target = scrollFromChapter(c);
  const dist = Math.abs(target - lenis.scroll);
  lenis.scrollTo(target, { duration: duration ?? clamp(dist / 2500, 1.2, 5), easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) });
}
$$('[data-goto]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); goTo(+el.dataset.goto); }));
$('.js-surface').addEventListener('click', () => goTo(0, 9));

// sonar: click anywhere that isn't a control
addEventListener('pointerdown', (e) => {
  if (!world || !state.ready || e.target.closest('button, a')) return;
  world.ping();
  audio.ping();
  const ring = document.createElement('div');
  ring.className = 'ping';
  ring.style.left = `${e.clientX}px`;
  ring.style.top = `${e.clientY}px`;
  ui.pings.appendChild(ring);
  gsap.fromTo(ring, { scale: 0.2, opacity: 1 }, { scale: 14, opacity: 0, duration: 1.8, ease: 'expo.out', onComplete: () => ring.remove() });
});

/* ------------------------------------------------------------ text helpers */
function swapText(el, text) {
  if (el.textContent === text) return;
  gsap.to(el, {
    yPercent: -110, duration: 0.3, ease: 'power3.in', overwrite: true,
    onComplete: () => { el.textContent = text; gsap.fromTo(el, { yPercent: 110 }, { yPercent: 0, duration: 0.6, ease: 'expo.out' }); },
  });
}
const fmt = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
function tempAt(d) {
  for (let i = 0; i < TEMP.length - 1; i++) {
    const [d0, t0] = TEMP[i], [d1, t1] = TEMP[i + 1];
    if (d <= d1) return t0 + (t1 - t0) * ((d - d0) / (d1 - d0));
  }
  return TEMP[TEMP.length - 1][1];
}
function lightAt(d) {
  const v = 100 * Math.exp(-d / 43);
  if (v >= 0.1) return `${v.toFixed(1)} %`;
  if (v < 1e-12) return '0 %';
  return `${v.toExponential(1)} %`;
}

/* ------------------------------------------------------------ loop */
const state = { c: 0, vel: 0, intro: 0, burst: 0, ready: false };
let world;
let time = 0, hudT = 0, fpsAcc = 0, fpsFrames = 0;
let zoneIdx = -1, hintIdx = -1;
let perf = { t: 0, frames: 0, cooldown: 3 };

function tick(_t, deltaMs) {
  const dt = Math.min(deltaMs / 1000, 0.05);
  time += dt;
  lenis.raf(performance.now());
  cursor.update(dt);
  if (!world) return;

  const c = chapterFromScroll(lenis.scroll);
  state.c = c;
  const rawVel = clamp((lenis.velocity || 0) / 50, -1, 1);
  state.vel += (rawVel - state.vel) * (1 - Math.exp(-6 * dt));
  pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-3 * dt));
  pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-3 * dt));

  world.update({
    c, vel: state.vel, time, dt,
    mx: reduced ? 0 : pointer.sx, my: reduced ? 0 : pointer.sy,
    rawX: pointer.x, rawY: pointer.y, pointerActive: pointer.active,
    burst: state.burst,
  });
  audio.update(c, state.vel, world.state.eyeOpen);

  if (state.ready) {
    const ch = Math.min(Math.floor(c), 4);
    const local = c - ch;
    reveals.forEach((r, i) => {
      let on;
      if (i === 0) on = c < 0.32;
      else if (i === 4) on = c > 4.9;
      else on = ch === i && local > 0.15 && local < 0.85;
      on ? r.show() : r.hide();
    });
    const z = Math.min(Math.floor(c + 0.04), 4);
    if (z !== zoneIdx) {
      zoneIdx = z;
      swapText(ui.zone, ZONES[z][0]);
      swapText(ui.latin, ZONES[z][1]);
    }
    if (z !== hintIdx) {
      hintIdx = z;
      swapText(ui.hint, HINTS[z]);
    }
    document.body.classList.toggle('is-torch', c > 1.9);
    const whisper = clamp(Math.min((c - 4.12) / 0.12, (4.62 - c) / 0.12), 0, 1);
    ui.whisper.style.opacity = whisper;
  }

  // adaptive quality: halve the drawn school if the frame rate sags while it's on screen
  if (world.fish.object.visible) {
    perf.t += dt; perf.frames++;
    if (perf.t > 1.5) {
      const fps = perf.frames / perf.t;
      perf.cooldown--;
      if (perf.cooldown <= 0 && fps < 42 && world.fish.drawn > 131072) {
        world.fish.setCount(world.fish.drawn / 2);
        perf.cooldown = 2;
      }
      perf.t = 0; perf.frames = 0;
    }
  }

  // HUD
  fpsAcc += dt; fpsFrames++; hudT += dt;
  if (hudT > 0.08) {
    hudT = 0;
    const d = world.state.depth;
    ui.depth.textContent = fmt(Math.round(d));
    tape.style.transform = `translate3d(0, ${-d * PX_PER_M}px, 0)`;
    ui.pressure.textContent = `${fmt(1 + d / 10.06, 1)} atm`;
    ui.temp.textContent = `${tempAt(d).toFixed(1)} °C`;
    ui.light.textContent = lightAt(d);
    const fishN = fmt(world.fish.drawn);
    ui.fish.textContent = fishN;
    ui.fishStat.textContent = fishN;
  }
  if (fpsAcc > 0.5) {
    ui.fps.textContent = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0; fpsFrames = 0;
  }
}
gsap.ticker.add(tick);

/* ------------------------------------------------------------ boot */
async function boot() {
  const letters = $$('.loader__word span');
  gsap.fromTo(letters, { yPercent: 105 }, { yPercent: 0, duration: 1.3, ease: 'expo.out', stagger: 0.08 });
  await new Promise((r) => setTimeout(r, 400));

  const counter = { v: 0 };
  const countEl = $('.js-count');
  const statusEl = $('.js-status');
  const render = () => (countEl.textContent = String(Math.round(counter.v)).padStart(3, '0'));
  gsap.to(counter, { v: 31, duration: 0.8, ease: 'power2.out', onUpdate: render });

  world = createWorld($('#gl'), { mobile });
  world.resize();
  statusEl.textContent = `Spawning ${fmt(world.fish.count)} fish`;
  await new Promise((r) => setTimeout(r, 50));
  world.warmup();
  if (import.meta.env.DEV) window.__abyss = { world, state, lenis };
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
  statusEl.textContent = 'Hull sealed';
  ui.fish.textContent = fmt(world.fish.drawn);
  await gsap.to(counter, { v: 100, duration: 1.3, ease: 'expo.inOut', onUpdate: render });
  measure();

  gsap.timeline()
    .to(letters, { yPercent: -105, duration: 0.8, ease: 'expo.in', stagger: 0.05 })
    .to('.loader', { clipPath: 'circle(0% at 50% 50%)', duration: 1.4, ease: 'expo.inOut' }, '-=0.3')
    .add(() => {
      document.body.classList.remove('is-loading');
      $('.loader').remove();
      lenis.start();
      state.ready = true;
      if (DEBUG_C !== null) lenis.scrollTo(scrollFromChapter(DEBUG_C), { immediate: true, force: true });
    }, '-=0.6')
    .fromTo(state, { burst: 1 }, { burst: 0, duration: 3.5, ease: 'power2.out' }, '-=1.0')
    .from('.nav, .gauge, .hud, .hint', { opacity: 0, y: (i) => (i === 0 ? -16 : 16), duration: 1.4, ease: 'expo.out', stagger: 0.08 }, '-=3');
}

addEventListener('resize', () => { measure(); world?.resize(); });
boot();
