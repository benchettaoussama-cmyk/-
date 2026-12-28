// المزامنة الاختيارية مع الخادم. بدونه تعمل اللعبة كاملة على الجهاز نفسه.
import * as store from './store.js';
let api = '';
export async function initSync() {
  try { api = (await (await fetch(new URL('../../config.json', import.meta.url), { cache: 'no-cache' })).json()).api ?? ''; } catch { api = ''; }
  if (api) api = new URL(api, location.href).href.replace(/\/$/, '');
  return !!api;
}
export const online = () => !!api;
export async function call(method, path, body, token) {
  const r = await fetch(api + path, { method, signal: AbortSignal.timeout?.(8000), headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error ?? 'خطأ في الخادم'), { status: r.status });
  return j;
}
/** ينشر تعديلات المشرف: من الخادم إن وجد، وإلا من الملف المرفق بالموقع. */
export async function pullOverlay() {
  const o = api ? await call('GET', '/overlay').catch(() => null) : await store.bundledOverlay();
  return store.applyOverlay(o);
}
let running;
/** يرسل النتائج التي لم تصل بعد؛ آمن للتكرار. */
export function push() {
  if (!api) return Promise.resolve();
  return running = running ?? (async () => {
    const ps = new Map((await store.players()).map((p) => [p.id, p]));
    for (const r of (await store.results()).filter((x) => !x.synced)) {
      let p = ps.get(r.playerId); if (!p) continue;
      try {
        if (!p.remote) { p = { ...p, remote: await call('POST', '/players', { name: p.name, avatar: p.avatar }) }; ps.set(p.id, p); await store.db.put('players', p); }
        await call('POST', '/results', { id: r.id, roundId: r.roundId, mode: r.mode, day: r.day, secs: r.secs, points: r.points, log: r.log }, `${p.remote.id}:${p.remote.secret}`);
        await store.db.put('results', { ...r, synced: 1 });
      } catch (e) {
        if (e.status >= 400 && e.status < 500 && e.status !== 429) await store.db.put('results', { ...r, synced: -1, syncError: e.message }); else return; // يعاد لاحقاً
      }
    }
  })().finally(() => (running = null));
}
export const board = (kind, v = '') => call('GET', `/board?kind=${kind}&v=${v}`);
export const remoteTournaments = () => call('GET', '/tournaments');
export const renamed = (p) => p.remote && api && call('PATCH', '/players', { name: p.name, avatar: p.avatar }, `${p.remote.id}:${p.remote.secret}`).catch(() => {});
