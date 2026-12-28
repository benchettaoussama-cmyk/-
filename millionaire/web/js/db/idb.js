// غلاف وعود صغير فوق IndexedDB، مع تعريف مخطط قاعدة البيانات المحلية.
export const SCHEMA = {
  players: { key: 'id' },
  questions: { key: 'id', index: { cat: 'cat', level: 'level', fp: 'fp', status: 'status', origin: 'origin' } },
  categories: { key: 'id' },
  levels: { key: 'level' },
  rounds: { key: 'id', index: { endedAt: 'endedAt' } },          // حالة الجولة كاملة (تقدم محفوظ)
  results: { key: 'id', index: { playerId: 'playerId', mode: 'mode', month: 'month', day: 'day' } },
  lifelineUses: { key: 'id', auto: true, index: { roundId: 'roundId', kind: 'kind' } },
  qstats: { key: 'id' },                                         // عدد الصحيح والخاطئ لكل سؤال
  seen: { key: ['playerId', 'qid'], index: { playerId: 'playerId' } },
  tournaments: { key: 'month' },
  sounds: { key: 'name' },                                       // ملفات صوت بديلة رفعها المشرف
  settings: { key: 'k' },
};
let dbp;
export function open(name = 'millionaire') {
  return dbp = dbp ?? new Promise((ok, no) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      for (const [s, d] of Object.entries(SCHEMA)) {
        if (r.result.objectStoreNames.contains(s)) continue;
        const os = r.result.createObjectStore(s, { keyPath: d.key, autoIncrement: !!d.auto });
        for (const [n, p] of Object.entries(d.index ?? {})) os.createIndex(n, p);
      }
    };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = () => { dbp = null; no(r.error); };
    r.onblocked = () => no(new Error('أغلق نوافذ اللعبة الأخرى ثم أعد المحاولة'));
  });
}
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** ينفذ fn داخل معاملة واحدة؛ إما أن تنجح كلها أو لا يُحفظ شيء. */
export async function tx(stores, fn, mode = 'readwrite') {
  const db = await open(), t = db.transaction(stores, mode);
  const done = new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error ?? new Error('أُلغيت المعاملة')); });
  let out;
  try { out = await fn(...[].concat(stores).map((s) => t.objectStore(s)), req); } catch (e) { try { t.abort(); } catch { /* أُغلقت */ } done.catch(() => {}); throw e; }
  await done;
  return out;
}
export const get = (s, k) => tx(s, (o, r) => r(o.get(k)), 'readonly');
export const all = (s, idx, q) => tx(s, (o, r) => r((idx ? o.index(idx) : o).getAll(q)), 'readonly');
export const put = (s, v) => tx(s, (o, r) => r(o.put(v)));
export const del = (s, k) => tx(s, (o, r) => r(o.delete(k)));
export const count = (s) => tx(s, (o, r) => r(o.count()), 'readonly');
