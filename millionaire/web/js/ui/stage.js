// إضاءة الاستوديو والاحتفالات. الحركة بخاصيتي transform وopacity فقط حتى تبقى سلسة على أجهزة التلفاز الضعيفة.
import { h } from './dom.js';
import { STAR8 } from './icons.js';
import { settings } from '../db/store.js';

export function buildStage() {
  const s = document.getElementById('stage');
  s.innerHTML = `<div class="sky"></div><div class="beams">${Array.from({ length: 7 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
  <svg class="floor" viewBox="0 0 100 100" aria-hidden="true">${[1, 0.8, 0.6, 0.42, 0.25].map((k) => `<polygon points="${STAR8}" transform="translate(50 50) scale(${k}) translate(-50 -50)" vector-effect="non-scaling-stroke"/>`).join('')}<circle cx="50" cy="50" r="49" vector-effect="non-scaling-stroke"/></svg><div class="glow"></div><div class="vignette"></div>`;
}
export function mood(m) { document.documentElement.dataset.mood = m; }
export const reduced = () => !settings.effects || matchMedia('(prefers-reduced-motion: reduce)').matches;

let raf;
export function confetti(ms = 2600, n = 110) {
  if (reduced()) return;
  const c = document.getElementById('fx'), g = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, u = Math.min(W, H) / 100;
  const colors = ['#ffe9a8', '#f4c55a', '#c98a1e', '#59b8ff', '#1c6cf0', '#ffffff'];
  const P = Array.from({ length: n }, () => ({ x: Math.random() * W, y: -Math.random() * H * 0.6, vx: (Math.random() - 0.5) * u * 14, vy: (22 + Math.random() * 30) * u, r: Math.random() * 6, w: (0.7 + Math.random()) * u, c: colors[(Math.random() * 6) | 0], s: 3 + Math.random() * 6 }));
  const t0 = performance.now(); let last = t0; cancelAnimationFrame(raf);
  (function draw(t) {
    const dt = Math.min(0.05, (t - last) / 1000); last = t; g.clearRect(0, 0, W, H);
    g.globalAlpha = Math.max(0, Math.min(1, (ms - (t - t0)) / 700));
    for (const p of P) { p.x += (p.vx + Math.sin(t / 400 + p.r) * u * 6) * dt; p.y += p.vy * dt; p.r += p.s * dt; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.scale(1, Math.cos(p.r * 2)); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.w, p.w, p.w * 2); g.restore(); }
    if (t - t0 < ms) raf = requestAnimationFrame(draw); else g.clearRect(0, 0, W, H);
  })(t0);
}

/** لوحة عابرة: رقم السؤال أو بلوغ مستوى آمن. */
export function banner(small, big, cls = '', ms = 1700) {
  return new Promise((ok) => {
    const b = h('div', { class: 'banner ' + cls, role: 'status' }, h('div', {}, h('small', {}, small), h('b', {}, big)));
    document.body.append(b); setTimeout(() => { b.classList.add('out'); setTimeout(() => { b.remove(); ok(); }, reduced() ? 0 : 320); }, ms);
  });
}
