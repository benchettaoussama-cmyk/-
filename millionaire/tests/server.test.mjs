import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createApp } from '../server/server.mjs';
const bank = JSON.parse(fs.readFileSync(new URL('../web/data/bank.json', import.meta.url)));
const Q = bank.questions, day = new Date().toISOString().slice(0, 10);
let app, base, auth, n = 0;
const call = async (method, p, body, token) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
const round = (o = {}) => ({ id: `round${++n}-0`, roundId: `round${n}`, mode: 'classic', day, secs: 60, log: [], ...o });
const L = (i, ok = true, o = {}) => ({ q: Q[i][0], a: Q[i][4][ok ? 0 : 1], aids: [], ...o });
before(async () => { app = createApp({ adminPassword: 'سر-طويل' }); await new Promise((r) => app.server.listen(0, r)); base = `http://localhost:${app.server.address().port}`; const [, p] = await call('POST', '/api/players', { name: 'مهدي' }); auth = `${p.id}:${p.secret}`; });
after(() => app.server.close());

test('الترحيل إلى SQLite كامل', async () => {
  assert.equal((await call('GET', '/api/health'))[1].questions, Q.length);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM answers').get().n, Q.length * 4);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM answers WHERE correct').get().n, Q.length);
});
test('النتيجة يعيد الخادم حسابها', async () => {
  const [c, r] = await call('POST', '/api/results', round({ prize: 32000000, points: 9e9, log: [...Array(6).keys()].map((i) => L(i)).concat(L(6, false)) }), auth);
  assert.equal(c, 200); assert.equal(r.prize, 1000); assert.ok(r.points < 5000);
  const [, b] = await call('GET', '/api/board'); assert.equal(b[0].name, 'مهدي'); assert.equal(b[0].prize, 1000);
});
test('رفض الغش والمدخلات الفاسدة', async () => {
  assert.equal((await call('POST', '/api/results', round({ log: [L(1), L(1)] }), auth))[0], 400);
  assert.equal((await call('POST', '/api/results', round({ log: [L(1)] }), auth))[0], 400, 'جولة غير منتهية');
  assert.equal((await call('POST', '/api/results', round({ log: [L(1, false)] }), 'x:y'))[0], 401);
  assert.equal((await call('POST', '/api/results', round({ mode: 'constructor', log: [L(1, false)] }), auth))[0], 400);
  assert.equal((await call('POST', '/api/players', { name: '' }))[0], 400);
  assert.equal((await fetch(base + '/..%2f..%2fserver/schema.sql')).status, 403);
  assert.equal((await call('GET', '/api/none'))[0], 404);
});
test('التحدي اليومي مرة واحدة', async () => {
  assert.equal((await call('POST', '/api/results', round({ mode: 'daily', log: [L(9, false)] }), auth))[0], 200);
  assert.equal((await call('POST', '/api/results', round({ mode: 'daily', log: [L(9, false)] }), auth))[0], 409);
});
test('لوحة الإدارة محمية وتنشر التعديلات', async () => {
  for (const [m, p] of [['PUT', 'overlay'], ['GET', 'players'], ['GET', 'stats'], ['DELETE', 'players']]) assert.equal((await call(m, '/api/admin/' + p, m === 'GET' ? undefined : {}))[0], 401);
  assert.equal((await call('POST', '/api/admin/login', { password: 'خطأ' }))[0], 401);
  const [, { token }] = await call('POST', '/api/admin/login', { password: 'سر-طويل' });
  const x = { id: 'aTest', cat: 'misc', level: 1, q: 'سؤال جديد من المشرف؟', a: ['أ', 'ب', 'ج', 'د'] };
  assert.equal((await call('PUT', '/api/admin/overlay', { version: 'v1', questions: [x, { id: Q[0][0], deleted: true }] }, token))[0], 200);
  assert.equal((await call('GET', '/api/health'))[1].questions, Q.length);
  assert.equal((await call('GET', '/api/overlay'))[1].version, 'v1');
  assert.equal((await call('PUT', '/api/admin/overlay', { version: 'v2', questions: [{ ...x, id: 'aDup', q: Q[5][3] }] }, token))[0], 400, 'بصمة مكررة');
  assert.equal((await call('PUT', '/api/admin/overlay', { version: 'v3', questions: [] }, token))[0], 200);
  assert.equal((await call('GET', '/api/health'))[1].questions, Q.length);
  const [, ps] = await call('GET', '/api/admin/players', undefined, token);
  await call('PATCH', '/api/admin/players', { id: ps[0].id, blocked: true }, token);
  assert.equal((await call('POST', '/api/results', round({ log: [L(1, false)] }), auth))[0], 403);
});
test('الموقع يُقدَّم مع دعم المدى', async () => {
  const r = await fetch(base + '/audio/click.mp3', { headers: { range: 'bytes=0-9' } }); assert.equal(r.status, 206); assert.equal((await r.arrayBuffer()).byteLength, 10);
  assert.deepEqual(await (await fetch(base + '/config.json')).json(), { api: '/api' });
});
