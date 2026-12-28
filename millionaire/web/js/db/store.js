// طبقة البيانات: البنك، اللاعبون، الجولات، النتائج، الإعدادات، البطولات، وتعديلات المشرف.
import * as db from './idb.js';
import { fingerprint, hash, normalize } from '../core/text.js';
import { DEFAULT_LADDER, LEVELS, today } from '../core/modes.js';

const BASE = new URL('../../', import.meta.url);
const file = async (p, opt) => { const r = await fetch(new URL(p, BASE), opt); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };

export const DEFAULTS = {
  music: 0.6, sfx: 0.8, crowd: 0.7, mute: false, autoplay: true, quietQuran: true,
  host: true, hostOptions: true, hostVolume: 1, hostRate: 1, hostVoice: '',
  timer: 0, explain: true, effects: true, view: 'auto', lang: 'ar',
  lifelines: { fifty: true, audience: true, phone: true, swap: true }, ladder: DEFAULT_LADDER, currency: 'دج', activePlayer: null,
};
export const settings = { ...DEFAULTS };
export async function loadSettings() {
  for (const { k, v } of await db.all('settings')) if (k in DEFAULTS) settings[k] = v;
  return settings;
}
export async function setSetting(k, v) { settings[k] = v; await db.put('settings', { k, v }); }
export const meta = async (k) => (await db.get('settings', 'meta:' + k))?.v;
export const setMeta = (k, v) => db.put('settings', { k: 'meta:' + k, v });

/* ───── بنك الأسئلة ───── */
/** يستورد البنك المرفق إلى قاعدة البيانات عند أول تشغيل أو عند صدور نسخة جديدة منه، دون مس تعديلات المشرف. */
export async function syncBank(onProgress = () => {}) {
  const have = await meta('bankVersion');
  let v;
  try { v = await file('data/bank.version.json', { cache: 'no-cache' }); } catch (e) { if (have) return false; throw e; }
  if (v.version === have) return false;
  onProgress('تحميل بنك الأسئلة…');
  const b = await file('data/bank.json?v=' + v.version);
  onProgress(`حفظ ${b.questions.length.toLocaleString('en-US')} سؤال في قاعدة البيانات…`);
  await db.tx(['questions', 'categories', 'levels', 'settings'], async (Q, C, L, S, r) => {
    const keep = new Set((await r(Q.getAll())).filter((q) => q.origin !== 'bank' || q.edited || q.deleted).map((q) => q.id));
    for (const k of await r(Q.getAllKeys())) if (!keep.has(k)) Q.delete(k);
    for (const [id, cat, level, q, a, e, s, status, tags, image, kind, fact] of b.questions) {
      if (!keep.has(id)) Q.put({ id, cat, level, q, a, e, src: b.sources[s], status, tags, image, kind, fact, fp: fingerprint(q, image), origin: 'bank' });
    }
    for (const c of b.categories) if (!(await r(C.get(c.id)))?.edited) C.put({ ...c, origin: 'bank' });
    LEVELS.forEach((name, level) => level && L.put({ level, name }));
    S.put({ k: 'meta:bankVersion', v: b.version });
  });
  return true;
}
/** تعديلات المشرف المنشورة للجميع: ملف مرفق بالموقع أو من الخادم. */
export async function applyOverlay(o) {
  if (!o?.version || o.version === await meta('overlayVersion')) return false;
  await db.tx(['questions', 'categories', 'settings'], (Q, C, S) => {
    for (const q of o.questions ?? []) Q.put({ ...clean(q), fp: fingerprint(q.q, q.image), origin: q.origin ?? 'admin', edited: true, deleted: !!q.deleted });
    for (const c of o.categories ?? []) C.put({ ...c, edited: true });
    for (const k of ['ladder', 'lifelines', 'currency']) if (o.settings?.[k]) S.put({ k, v: o.settings[k] });
    S.put({ k: 'meta:overlayVersion', v: o.version });
  });
  return true;
}
export const bundledOverlay = () => file('data/overlay.json', { cache: 'no-cache' }).catch(() => null);
export async function buildOverlay() {
  const qs = (await db.all('questions')).filter((q) => q.edited || q.deleted || q.origin !== 'bank').map(({ fp, ...q }) => q);
  const cats = (await db.all('categories')).filter((c) => c.edited);
  const body = { questions: qs, categories: cats, settings: { ladder: settings.ladder, lifelines: settings.lifelines, currency: settings.currency } };
  return { version: hash(JSON.stringify(body)), ...body };
}
export const questions = async () => (await db.all('questions')).filter((q) => !q.deleted);
/** ما يُلعب به: لا يدخل سؤال ينتظر المراجعة إلى المسابقة. */
export const playable = async () => (await questions()).filter((q) => q.status !== 'review');
export const categories = async () => (await db.all('categories')).filter((c) => !c.deleted).sort((a, b) => a.sort - b.sort);

const clean = (q) => ({ id: q.id, cat: q.cat, level: +q.level, q: String(q.q ?? '').trim(), a: (q.a ?? []).map((x) => String(x).trim()), e: String(q.e ?? '').trim(), src: String(q.src ?? '').trim(), status: q.status || 'review', tags: q.tags ?? [], image: q.image ?? '', kind: q.kind ?? '', fact: q.fact ?? '', origin: q.origin });
/** أخطاء السؤال قبل حفظه؛ قائمة فارغة تعني أنه سليم. */
export function validate(q, cats) {
  const e = [];
  if (!q.q?.trim()) e.push('نص السؤال فارغ');
  if (!cats.some((c) => c.id === q.cat)) e.push(`تصنيف غير معروف: ${q.cat}`);
  if (!(Number.isInteger(+q.level) && q.level >= 1 && q.level <= 5)) e.push('الصعوبة يجب أن تكون بين 1 و5');
  if (q.a?.length !== 4 || q.a.some((x) => !String(x).trim())) e.push('يجب إدخال أربعة أجوبة');
  else if (new Set(q.a.map((x) => normalize(x) || x)).size !== 4) e.push('توجد أجوبة متطابقة');
  return e;
}
export async function saveQuestion(q) {
  const c = clean(q); c.id = c.id || 'a' + hash(c.q + c.image + Date.now()); c.origin = c.origin ?? 'admin';
  const rec = { ...c, fp: fingerprint(c.q, c.image), edited: true, deleted: false, updatedAt: Date.now() };
  await db.put('questions', rec); return rec;
}
export async function saveQuestions(list) {
  await db.tx('questions', (Q) => { for (const q of list) { const c = clean(q); c.id = c.id || 'a' + hash(c.q + c.image); c.origin = c.origin ?? 'admin'; Q.put({ ...c, fp: fingerprint(c.q, c.image), edited: true, deleted: false, updatedAt: Date.now() }); } });
}
/** الحذف علامة لا إزالة، حتى لا يعود السؤال عند تحديث البنك. */
export async function deleteQuestion(id) { const q = await db.get('questions', id); if (q) await db.put('questions', { ...q, deleted: true, edited: true, updatedAt: Date.now() }); }
export async function saveCategory(c) { await db.put('categories', { icon: 'star', sort: 999, ...c, edited: true }); }

/* ───── اللاعبون ───── */
export const players = async () => (await db.all('players')).sort((a, b) => a.createdAt - b.createdAt);
export async function savePlayer(p) { const r = { id: crypto.randomUUID?.() ?? hash(Math.random() + p.name), createdAt: Date.now(), ...p }; await db.put('players', r); return r; }
export async function deletePlayer(id) {
  await db.tx(['players', 'results', 'seen'], async (P, R, S, r) => {
    P.delete(id);
    for (const k of await r(R.index('playerId').getAllKeys(id))) R.delete(k);
    for (const k of await r(S.index('playerId').getAllKeys(id))) S.delete(k);
  });
}

/* ───── الجولات والنتائج ───── */
export const saveRound = (s) => db.put('rounds', JSON.parse(JSON.stringify(s)));
export const openRound = async () => (await db.all('rounds')).filter((r) => !r.endedAt).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;
export const dropRound = (id) => db.del('rounds', id);
export async function seenBy(playerIds) {
  const s = new Set(); for (const id of playerIds) for (const x of await db.all('seen', 'playerId', id)) s.add(x.qid); return s;
}
/** يسجل أثر سؤال واحد فور كشفه، فلا يضيع شيء إن أُغلقت اللعبة. */
export function recordAnswer(playerId, qid, ok) {
  return db.tx(['qstats', 'seen'], async (Q, S, r) => {
    const s = (await r(Q.get(qid))) ?? { id: qid, right: 0, wrong: 0 }; ok ? s.right++ : s.wrong++; Q.put(s);
    S.put({ playerId, qid, at: Date.now() });
  });
}
export const markSeen = (playerId, qid) => db.put('seen', { playerId, qid, at: Date.now() });
export const recordLifeline = (roundId, playerId, kind, qid) => db.put('lifelineUses', { roundId, playerId, kind, qid, at: Date.now() });
export async function finishRound(s) {
  const at = s.endedAt ?? Date.now(), day = today(new Date(s.startedAt)), out = [];
  await db.tx(['rounds', 'results'], (R, S) => {
    R.delete(s.id);
    s.players.forEach((p, i) => {
      const r = { id: `${s.id}-${i}`, roundId: s.id, playerId: p.id, name: p.name, avatar: p.avatar, mode: s.mode, prize: p.prize, points: p.points, correct: p.correct, status: p.status, day, month: day.slice(0, 7), at, secs: Math.round((at - s.startedAt) / 1000), log: p.log, synced: 0 };
      S.put(r); out.push(r);
    });
  });
  return out;
}
export const results = () => db.all('results');
/** ترتيب اللاعبين. by: prize (أفضل جائزة) أو points (مجموع النقاط). */
export function rank(rows, by) {
  const m = new Map();
  for (const r of rows) {
    const x = m.get(r.playerId) ?? { playerId: r.playerId, name: r.name, avatar: r.avatar, prize: 0, points: 0, rounds: 0, correct: 0 };
    x.name = r.name; x.avatar = r.avatar; x.prize = Math.max(x.prize, r.mode === 'endless' ? 0 : r.prize); x.points += r.points; x.correct += r.correct; x.rounds++; m.set(r.playerId, x);
  }
  const o = by === 'prize' ? 'points' : 'prize';
  return [...m.values()].sort((a, b) => b[by] - a[by] || b[o] - a[o]);
}
export const playedDaily = async (playerId, day = today()) => (await db.all('results', 'day', day)).find((r) => r.mode === 'daily' && r.playerId === playerId) ?? null;
/** يغلق بطولات الأشهر المنقضية ويحفظ أبطالها. */
export async function closeTournaments(now = today().slice(0, 7)) {
  const rows = (await db.all('results', 'mode', 'monthly')), months = new Set(rows.map((r) => r.month).filter((m) => m < now));
  for (const month of months) if (!(await db.get('tournaments', month))) await db.put('tournaments', { month, standings: rank(rows.filter((r) => r.month === month), 'points').slice(0, 50), closedAt: Date.now() });
}
export const tournaments = async () => (await db.all('tournaments')).sort((a, b) => b.month.localeCompare(a.month));
export { db };
