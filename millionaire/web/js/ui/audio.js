// محرك الصوت: ثلاث قنوات مستقلة (موسيقى، مؤثرات، جمهور) مع تلاشٍ متقاطع بين المقطوعات.
import { settings, db } from '../db/store.js';

const BUS = { intro: 'music', menu: 'music', audience: 'music', clock: 'music', bed1: 'music', bed2: 'music', bed3: 'music', bed4: 'music', bed5: 'music', applause1: 'crowd', applause2: 'crowd', ooh: 'crowd', murmur: 'crowd' };
export const busOf = (n) => BUS[n] ?? 'sfx';
export const LABELS = { intro: 'الافتتاحية', menu: 'موسيقى القائمة', bed1: 'خلفية السؤال: سهل', bed2: 'خلفية السؤال: متوسط', bed3: 'خلفية السؤال: صعب', bed4: 'خلفية السؤال: خبير', bed5: 'خلفية السؤال: عبقري', select: 'اختيار إجابة', lock: 'تثبيت الجواب', suspense: 'التشويق قبل الكشف', correct1: 'إجابة صحيحة', correct2: 'بلوغ مستوى آمن', win: 'الجائزة الكبرى', wrong: 'إجابة خاطئة', transition: 'الانتقال بين المراحل', final: 'السؤال الأخير', fifty: 'حذف إجابتين', audience: 'تصويت الجمهور', ring: 'رنين الهاتف', clock: 'مكالمة الصديق', swap: 'تغيير السؤال', tick: 'الثواني الأخيرة', timeout: 'نفاد الوقت', walkaway: 'الانسحاب', click: 'نقرة', applause1: 'تصفيق', applause2: 'تصفيق حار وهتاف', ooh: 'أسف الجمهور', murmur: 'همهمة القاعة' };

const base = new URL('../../audio/', import.meta.url);
let low = false, ctx, out, meta = {}, bus = {}, cur = {}, custom = new Map();
const buffers = new Map(), once = new Set();

export async function initAudio() {
  const C = window.AudioContext ?? window.webkitAudioContext;
  if (!C) return;
  ctx = new C({ latencyHint: 'interactive' });
  out = ctx.createDynamicsCompressor(); out.threshold.value = -8; out.ratio.value = 8; out.attack.value = 0.003; out.connect(ctx.destination);
  for (const b of ['music', 'sfx', 'crowd']) { bus[b] = ctx.createGain(); bus[b].connect(out); }
  applyVolumes();
  try { meta = await (await fetch(new URL('manifest.json', base))).json(); } catch { meta = {}; }
  await reloadCustom();
  // المتصفحات تمنع الصوت قبل أول تفاعل
  const wake = () => { if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
  for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}));
  wake();
}
export async function reloadCustom() {
  custom = new Map((await db.all('sounds').catch(() => [])).map((s) => [s.name, s])); buffers.clear();
}
export function applyVolumes() {
  if (!ctx) return;
  for (const b in bus) bus[b].gain.setTargetAtTime(settings.mute ? 0 : settings[b] ** 1.6 * (low && b !== 'sfx' ? 0.3 : 1), ctx.currentTime, low ? 0.08 : 0.25);
}
/** يخفض الموسيقى والجمهور أثناء كلام المقدّم. */
export function duck(on) { if (low !== on) { low = on; applyVolumes(); } }
function load(name) {
  if (custom.get(name)?.disabled) return Promise.resolve(null);
  if (!buffers.has(name)) {
    const own = custom.get(name)?.blob, get = own ? own.arrayBuffer() : fetch(new URL(name + '.mp3', base)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
    buffers.set(name, get.then((d) => new Promise((ok, no) => ctx.decodeAudioData(d, ok, no))).catch((e) => { console.warn('صوت', name, e); buffers.delete(name); return null; }));
  }
  return buffers.get(name);
}
export const preload = (...names) => { if (ctx) names.forEach(load); };

async function start(name, { loop = false, fade = 0.01, gain = 1 } = {}) {
  const b = await load(name); if (!b) return null;
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b;
  const L = !custom.get(name)?.blob && meta[name]?.loop;
  if (loop) { s.loop = true; if (L) { s.loopStart = L[0]; s.loopEnd = L[1]; } }
  g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.linearRampToValueAtTime(gain, ctx.currentTime + fade);
  s.connect(g).connect(bus[busOf(name)]); s.start(0, loop && L ? L[0] : 0);
  return { name, stop(f = 0.4) { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + f); s.stop(n + f + 0.05); }, s };
}
/** مؤثر يعمل مرة واحدة. */
export async function sfx(name, gain = 1) {
  if (!ctx || settings.mute) return;
  const v = await start(name, { gain }); if (!v) return;
  once.add(v); v.s.onended = () => once.delete(v);
}
const want = {};
async function channel(ch, name, opt) {
  if (!ctx || want[ch] === name) return;
  want[ch] = name; const old = cur[ch]; cur[ch] = null; old?.stop(opt?.out ?? 0.8);
  if (!name) return;
  const v = await start(name, { loop: true, fade: 1, ...opt });
  if (want[ch] !== name) v?.stop(0.1); else cur[ch] = v;
}
/** مقطوعة خلفية متكررة؛ null للإيقاف. */
export const music = (name, opt) => channel('music', name, opt);
export const ambience = (name, opt) => channel('amb', name, opt);
export function hush(f = 0.25) { music(null, { out: f }); for (const v of once) v.stop(f); once.clear(); }
export const audioState = () => ({ state: ctx?.state, music: want.music ?? null, amb: want.amb ?? null, playing: [...once].map((v) => v.name) });
