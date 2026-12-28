// مولد عشوائي: حتمي عند إعطاء بذرة (التحدي اليومي وبناء البنك)، وآمن تشفيرياً في اللعب العادي.
import { hash } from './text.js';

/** mulberry32 */
export function seeded(key) {
  let s = parseInt(hash(String(key)), 36) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const secure = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

export const int = (rng, n) => Math.floor(rng() * n);

/** Fisher–Yates على نسخة. */
export function shuffle(rng, arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = int(rng, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function weighted(rng, items, weight) {
  const w = items.map(weight), sum = w.reduce((x, y) => x + y, 0);
  let r = rng() * sum;
  for (let i = 0; i < items.length; i++) if ((r -= w[i]) < 0) return items[i];
  return items.at(-1);
}
