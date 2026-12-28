// صوت المقدّم: محرك النطق في الجهاز، عبر المتصفح أو عبر غلاف أندرويد (المتصفح المدمج فيه بلا نطق).
import { settings } from '../db/store.js';
import { duck } from './audio.js';

const N = window.NATIVE?.speak ? window.NATIVE : null, S = N ? null : window.speechSynthesis;
let list = [], queue = [], now = null, n = 0, onChange = () => {}, offline = false;

function scan() {
  try {
    if (N) list = JSON.parse(N.voices()).map((id) => ({ id }));
    else if (S) list = S.getVoices().filter((v) => /^ar\b/i.test(v.lang)).map((v) => ({ id: v.voiceURI, v, k: (/dz/i.test(v.lang) ? 4 : 0) + (/natural|google|siri|enhanced|premium/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0) })).sort((a, b) => b.k - a.k);
  } catch (e) { console.warn('نطق', e); list = []; }
  onChange();
}
export function initHost() {
  window.__tts = (ev, id) => { if (ev === 'ready') scan(); else if (now?.id === id) done(); }; // يستدعيه غلاف أندرويد
  S?.addEventListener?.('voiceschanged', scan); scan();
  document.addEventListener('visibilitychange', () => document.hidden && stop());
}
const usable = () => (S && (offline || !navigator.onLine) ? list.filter((x) => x.v.localService) : list);
export const voices = () => usable().map((x) => x.id);
export const hasVoice = () => usable().length > 0;
export const hostOn = () => settings.host && !settings.mute && hasVoice();
export const onVoices = (f) => (onChange = f);
export const canInstall = () => !!N?.installVoice;
export const installVoice = () => N?.installVoice();
const voice = () => usable().find((x) => x.id === settings.hostVoice) ?? usable()[0];

function done() { clearTimeout(now?.t); now = null; pump(); }
function pump() {
  if (now) return; const text = queue.shift(); if (!text) return duck(false);
  const me = (now = { id: String(++n) }); duck(true);
  // بعض المحركات لا تبلّغ بالانتهاء، فلا نترك الموسيقى منخفضة ولا الطابور معلقاً
  me.t = setTimeout(() => { if (now === me) { halt(); done(); } }, 5000 + text.length * 170);
  try {
    if (N) return N.speak(me.id, text, settings.hostRate, settings.hostVolume, voice()?.id ?? '');
    const u = (me.u = new SpeechSynthesisUtterance(text)), v = voice()?.v; if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'ar';
    u.rate = settings.hostRate; u.volume = settings.hostVolume; const end = () => now === me && done();
    u.onend = end; u.onerror = (e) => { if (e.error === 'network' && now === me) { offline = true; if (hasVoice()) queue.unshift(text); } end(); }; 
    setTimeout(() => now === me && S.speak(u), 50); // بعض المتصفحات تُسقط الجملة إن تلت الإلغاء مباشرة
  } catch (e) { console.warn('نطق', e); done(); }
}
const halt = () => { try { N ? N.stop() : S?.cancel(); } catch { /* لا شيء */ } };
/** ينطق الجمل بالترتيب بعد ما يُقال الآن؛ cut يقطعه ويبدأ فوراً. */
export function say(lines, { cut = false, force = false } = {}) {
  if (!(force ? hasVoice() : hostOn())) return;
  if (cut) stop(); queue.push(...[lines].flat().filter(Boolean)); pump();
}
export function stop() { queue = []; if (!now) return; clearTimeout(now.t); now = null; halt(); duck(false); }
export const speaking = () => !!now;
