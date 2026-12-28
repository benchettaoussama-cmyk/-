// نقطة الدخول: التهيئة، التوجيه بين الشاشات، وإدارة الجولات.
import { h, $, t, setLang } from './dom.js';
import { logo } from './icons.js';
import { initFocus, focusFirst } from './focus.js';
import { buildStage, mood } from './stage.js';
import { modal, confirmBox, topModal, toast } from './modal.js';
import { initAudio, music, sfx, ambience, preload, hush, audioState } from './audio.js';
import * as store from '../db/store.js';
import { settings } from '../db/store.js';
import * as sync from '../db/sync.js';
import { Game, Picker } from '../core/engine.js';
import { initHost, hasVoice } from './host.js';
import { MODES, today } from '../core/modes.js';
import { gameScreen } from './game.js';
import * as pages from './pages.js';

export const SIGN = 'BENCHETTA OUSSAMA MAHDI';
export const app = { cats: [], questions: [], game: null, screen: null };

/* ── الجهاز: هاتف أم تلفاز ── */
export function applyView() {
  const url = new URLSearchParams(location.search).get('view'), ua = navigator.userAgent;
  const tvUA = /\b(TV|SmartTV|SMART-TV|HbbTV|Tizen|Web0S|webOS|AFT[A-Z]|BRAVIA|GoogleTV|CrKey|Android TV)\b/i.test(ua);
  const v = settings.view !== 'auto' ? settings.view : url === 'tv' || url === 'phone' ? url : tvUA ? 'tv' : 'auto';
  document.documentElement.dataset.view = v; return v;
}
const isTV = () => document.documentElement.dataset.view === 'tv';

/* ── التوجيه ── */
let stack = [];
export function show(name, props = {}, { root = false } = {}) {
  app.screen?.destroy?.(); if (root) stack = []; stack.push([name, props]); render();
}
export function back() { if (stack.length > 1) { app.screen?.destroy?.(); stack.pop(); render(); return true; } return false; }
export const refresh = () => { app.screen?.destroy?.(); render(); };
function render() {
  const [name, props] = stack.at(-1), scr = name === 'game' ? gameScreen(app.game, app.cats, { onOver: gameOver }) : pages[name](props);
  app.screen = scr; const box = $('#screen'); box.replaceChildren(scr.el); box.className = 'scr-' + name; box.scrollTop = 0;
  if (name !== 'game' && name !== 'result') { mood('calm'); ambience(null); if (settings.autoplay) music('menu'); else music(null); }
  if (scr.start) scr.start(); else focusFirst();
}
/** زر الرجوع: يغلق النافذة ثم الشاشة. يرجع false عند الخروج من التطبيق. */
export function goBack() {
  const m = topModal(); if (m) { m.back(); return true; }
  if (app.screen?.back) { app.screen.back(); return true; }
  if (back()) { sfx('click'); return true; }
  return false;
}
window.__back = goBack; // يستدعيه غلاف أندرويد

/* ── الجولات ── */
export async function getActive() {
  const ps = await store.players(); let p = ps.find((x) => x.id === settings.activePlayer) ?? ps[0];
  if (!p) p = await store.savePlayer({ name: t('المتسابق'), avatar: '🦅' });
  if (p.id !== settings.activePlayer) await store.setSetting('activePlayer', p.id);
  return p;
}
async function makePicker(ids) { return new Picker(app.questions, await store.seenBy(ids)); }

/** ينهي جولة متروكة بقواعد الانسحاب، فلا تضيع جائزتها ولا يعاد التحدي اليومي. */
async function settle(s) {
  const g = new Game(s, await makePicker([]));
  if (!g.s.cur || !g.question) { await store.dropRound(s.id); return; }
  if (g.s.phase === 'locked') g.reveal();
  while (!g.over) { if (g.s.phase === 'question') g.quit(); g.next(); }
  await store.finishRound(g.s);
}
export async function startGame(opt) {
  const old = await store.openRound();
  if (old) {
    if (old.mode === 'daily' && opt.mode === 'daily' && old.seed === 'daily:' + today()) return resume(old);
    if (!(await confirmBox(t('لديك جولة لم تنته'), t('بدء جولة جديدة ينهي السابقة كانسحاب ويحفظ جائزتها.'), t('ابدأ جديدة'), t('رجوع')))) return;
    await settle(old);
  }
  const players = opt.players ?? [await getActive()], daily = MODES[opt.mode].daily;
  if (daily) { const done = await store.playedDaily(players[0].id); if (done) { toast(t('لعبت تحدي اليوم. عد غداً لأسئلة جديدة!')); return show('boards', { tab: 'day' }); } }
  try {
    app.game = Game.create({ mode: opt.mode, players, ladder: settings.ladder, picker: await makePicker(daily ? [] : players.map((p) => p.id)), cats: opt.cats, level: opt.level, timer: opt.timer ?? settings.timer, lifelines: settings.lifelines, seed: daily ? 'daily:' + today() : null });
  } catch (e) { return toast(e.message, true); }
  await store.saveRound(app.game.s); enter();
}
export async function resume(s) {
  const p = await makePicker(s.players.map((x) => x.id));
  if (s.cur && !p.get(s.cur.qid)) { await settle(s); toast(t('تعذر استئناف الجولة لأن سؤالها حُذف'), true); return refresh(); }
  app.game = new Game(s, p); enter();
}
function enter() {
  hush(); if (isTV() || matchMedia('(pointer: coarse)').matches) fullscreen(); wake(true); show('game');
  if (settings.host && !hasVoice()) store.meta('voiceTip').then((x) => { if (!x) { toast(t('لا يوجد صوت عربي للمقدّم على هذا الجهاز. راجع الإعدادات.')); store.setMeta('voiceTip', 1); } }).catch(() => {});
}
async function gameOver() {
  const rows = await store.finishRound(app.game.s).catch((e) => { toast(t('تعذر حفظ النتيجة') + ': ' + e.message, true); return []; });
  sync.push().catch(() => {}); wake(false); stack = [['home', {}]]; show('result', { game: app.game, rows });
}
export function fullscreen() { const d = document.documentElement; if (!document.fullscreenElement && !window.NATIVE) d.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {}); }
let lockW; async function wake(on) { try { if (on) lockW = await navigator.wakeLock?.request('screen'); else { await lockW?.release(); lockW = null; } } catch { /* غير مدعوم */ } }

/* ── الإقلاع ── */
async function boot() {
  buildStage(); mood('calm'); initHost();
  const msg = h('p', { class: 'boot-msg', role: 'status' }, 'جارٍ التحضير…'), go = h('div', { class: 'boot-go' });
  $('#screen').className = 'scr-boot'; $('#screen').replaceChildren(h('section', { class: 'boot' }, logo(), msg, go, h('footer', { class: 'sign', dir: 'ltr' }, SIGN)));
  try {
    if (!window.indexedDB) throw new Error('المتصفح لا يدعم قاعدة البيانات المحلية');
    await store.loadSettings(); await setLang(settings.lang); applyView();
    initFocus({ onBack: () => { goBack(); }, onKey: (e) => app.screen?.key?.(e) ?? false });
    history.pushState({ g: 1 }, ''); addEventListener('popstate', () => { if (goBack()) history.pushState({ g: 1 }, ''); else history.back(); });
    await Promise.all([initAudio(), sync.initSync()]);
    await store.syncBank((x) => (msg.textContent = x)); await sync.pullOverlay().catch(console.warn); await store.loadSettings();
    [app.questions, app.cats] = await Promise.all([store.playable(), store.categories()]);
    if (!app.questions.length) throw new Error('بنك الأسئلة فارغ');
    await store.closeTournaments(); sync.push().catch(() => {}); navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    console.error(e); msg.textContent = 'تعذر تشغيل اللعبة: ' + e.message; msg.classList.add('bad'); go.append(h('button', { class: 'btn gold', onclick: () => location.reload() }, 'إعادة المحاولة')); return focusFirst();
  }
  preload('intro', 'click', 'transition', 'bed1', 'select');
  msg.textContent = `${app.questions.length.toLocaleString('en-US')} سؤال في ${app.cats.length} قسماً`;
  // الضغطة الأولى تفتح الصوت، لذلك تبدأ الافتتاحية معها
  const start = h('button', { class: 'btn gold huge', id: 'enter', onclick: async () => {
    if (settings.autoplay && !settings.mute) sfx('intro', 0.9); document.documentElement.classList.add('opening'); start.disabled = true;
    if (isTV()) fullscreen(); await new Promise((r) => setTimeout(r, settings.effects ? 900 : 0)); document.documentElement.classList.remove('opening');
    stack = []; show('home', { intro: true }); } }, t('ادخل الاستوديو'));
  go.append(start); focusFirst(); registerSW();
}
function registerSW() {
  if (window.NATIVE || !('serviceWorker' in navigator) || !isSecureContext) return;
  navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url)).then(() => navigator.serviceWorker.ready).then((r) => setTimeout(() => r.active?.postMessage('warm'), 4000)).catch(console.warn);
}
addEventListener('unhandledrejection', (e) => { console.error(e.reason); });
window.__app = { app, audioState, store, show }; // للاختبارات الآلية
boot();
export { modal, sync, store };
