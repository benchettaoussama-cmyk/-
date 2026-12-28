// خادم اللعبة: يقدم الموقع وواجهة API فوق SQLite. بلا أي حزم خارجية (Node ≥ 22.13).
// PORT=8080 ADMIN_PASSWORD=... DB=server/data/millionaire.db node server/server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fingerprint, normalize } from '../web/js/core/text.js';
import { MODES, LEVELS, DEFAULT_LADDER } from '../web/js/core/modes.js';

const DIR = import.meta.dirname, WEB = path.join(DIR, '../web');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
class Err extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const must = (ok, code, msg) => { if (!ok) throw new Err(code, msg); };

export function createApp({ db: file = ':memory:', adminPassword, log = () => {} } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(fs.readFileSync(path.join(DIR, 'schema.sql'), 'utf8'));
  const cache = new Map(), q = (sql) => cache.get(sql) ?? (cache.set(sql, db.prepare(sql)), cache.get(sql));
  const atomic = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const cfg = (k, d) => { const r = q('SELECT value FROM settings WHERE key=?').get(k); return r ? JSON.parse(r.value) : d; };
  const setCfg = (k, v) => q('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v));

  /* ── تهيئة البنك ── */
  function putQuestion(x, origin) {
    q('DELETE FROM questions WHERE id=?').run(x.id);
    q('INSERT INTO questions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(x.id, x.cat, x.level, x.q, x.e ?? '', x.src ?? '', x.status ?? 'review', JSON.stringify(x.tags ?? []), x.image ?? '', x.kind ?? '', x.fact ?? '', fingerprint(x.q, x.image), origin);
    x.a.forEach((t, i) => q('INSERT INTO answers VALUES(?,?,?,?)').run(x.id, i, t, i === 0 ? 1 : 0));
  }
  const bank = JSON.parse(fs.readFileSync(path.join(WEB, 'data/bank.json'), 'utf8'));
  if (cfg('bankVersion') !== bank.version) atomic(() => {
    LEVELS.forEach((n, l) => l && q('INSERT OR REPLACE INTO difficulties VALUES(?,?)').run(l, n));
    for (const c of bank.categories) q('INSERT INTO categories VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, sort=excluded.sort').run(c.id, c.name, c.icon, c.sort);
    q("DELETE FROM questions WHERE origin='bank'").run();
    for (const [id, cat, level, text, a, e, s, status, tags, image, kind, fact] of bank.questions) putQuestion({ id, cat, level, q: text, a, e, src: bank.sources[s], status, tags, image, kind, fact }, 'bank');
    setCfg('bankVersion', bank.version);
    const o = cfg('overlay'); if (o) applyOverlay(o);
  });
  function applyOverlay(o) {
    for (const c of o.categories ?? []) q('INSERT INTO categories VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, icon=excluded.icon, sort=excluded.sort').run(c.id, c.name, c.icon ?? '', c.sort ?? 999);
    for (const x of o.questions ?? []) { if (x.deleted) q('DELETE FROM questions WHERE id=?').run(x.id); else putQuestion(x, 'admin'); }
  }

  /* ── الحماية ── */
  if (adminPassword) { const salt = crypto.randomBytes(16).toString('hex'); setCfg('admin', { salt, hash: scrypt(adminPassword, salt) }); }
  else if (!cfg('admin')) { const pw = crypto.randomBytes(9).toString('base64url'), salt = crypto.randomBytes(16).toString('hex'); setCfg('admin', { salt, hash: scrypt(pw, salt) }); log(`كلمة مرور المشرف (تظهر مرة واحدة): ${pw}`); }
  const hits = new Map();
  function limit(key, max, ms) {
    const now = Date.now(), h = (hits.get(key) ?? []).filter((t) => now - t < ms);
    must(h.length < max, 429, 'محاولات كثيرة، انتظر قليلاً'); h.push(now); hits.set(key, h);
    if (hits.size > 5000) hits.clear();
  }
  const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer /, '');
  const admin = (req) => { const r = q('SELECT expires_at FROM admin_sessions WHERE token_hash=?').get(sha(bearer(req))); must(r && r.expires_at > Date.now(), 401, 'سجّل الدخول أولاً'); };
  const user = (req) => {
    const [id, secret] = bearer(req).split(':'), u = q('SELECT * FROM users WHERE id=?').get(id ?? '');
    must(u && secret && same(u.secret_hash, sha(secret)), 401, 'لاعب غير معروف'); must(!u.blocked, 403, 'هذا الحساب موقوف'); return u;
  };

  /** يعيد حساب النتيجة من سجل الأجوبة، فلا يُقبل رصيد يرسله العميل. */
  function score(r) {
    const m = Object.hasOwn(MODES, r.mode ?? '') && MODES[r.mode]; must(m, 400, 'نمط غير معروف'); must(Array.isArray(r.log) && r.log.length <= 2000, 400, 'سجل غير صالح');
    const ladder = cfg('overlay')?.settings?.ladder ?? DEFAULT_LADDER, seen = new Set(), used = {}, answers = [];
    let points = 0, correct = 0, status = null;
    for (const l of r.log) {
      must(!status, 400, 'أجوبة بعد نهاية الجولة');
      must(typeof l.q === 'string' && !seen.has(l.q), 400, 'سؤال مكرر'); seen.add(l.q);
      if (l.skipped) continue;
      if (l.quit) { status = 'quit'; continue; }
      const x = q('SELECT q.level, a.text FROM questions q JOIN answers a ON a.question_id=q.id AND a.correct=1 WHERE q.id=?').get(l.q);
      must(x, 400, 'سؤال غير موجود');
      const ok = l.a === x.text;
      for (const k of l.aids ?? []) { must(['fifty', 'audience', 'phone', 'swap'].includes(k) && !used[k], 400, 'مساعدة مكررة'); used[k] = l.q; }
      answers.push([l.q, l.a ?? null, ok ? 1 : 0]);
      if (ok) { correct++; points += Math.round(x.level * 100 * (l.aids?.length ? 0.5 : 1)); if (!m.endless && correct >= ladder.length) status = 'won'; } else status = 'lost';
    }
    must(status, 400, 'الجولة لم تنته');
    // مكافأة السرعة اختيارية ومحدودة بنصف النقاط
    if (m.timer || r.timed) points = Math.max(points, Math.min(+r.points || 0, Math.round(points * 1.5)));
    const at = (n) => (n ? ladder[n - 1].amount : 0);
    let safe = 0; ladder.slice(0, correct).forEach((s) => { if (s.safe) safe = s.amount; });
    return { points, correct, status, prize: m.endless ? points : status === 'lost' ? safe : at(correct), answers, used };
  }
  const BOARD = `SELECT u.id playerId, u.name, u.avatar, MAX(CASE WHEN r.mode='endless' THEN 0 ELSE s.prize END) prize, SUM(s.points) points, SUM(s.correct) correct, COUNT(*) rounds
    FROM results s JOIN rounds r ON r.id=s.round_id JOIN users u ON u.id=s.user_id WHERE u.blocked=0`;
  const board = (kind, v) => kind === 'month' ? q(`${BOARD} AND r.mode='monthly' AND r.month=? GROUP BY u.id ORDER BY points DESC, prize DESC LIMIT 100`).all(v)
    : kind === 'day' ? q(`${BOARD} AND r.mode='daily' AND r.day=? GROUP BY u.id ORDER BY prize DESC, points DESC LIMIT 100`).all(v)
      : q(`${BOARD} GROUP BY u.id ORDER BY prize DESC, points DESC LIMIT 100`).all();
  function closeMonths() {
    const now = new Date().toISOString().slice(0, 7);
    for (const { month } of q("SELECT DISTINCT month FROM rounds WHERE mode='monthly' AND month<? AND month NOT IN (SELECT month FROM tournaments)").all(now)) { const b = board('month', month); q('INSERT INTO tournaments VALUES(?,?,?,?)').run(month, b[0]?.playerId ?? null, JSON.stringify(b), Date.now()); }
  }

  const routes = {
    'GET /api/health': () => ({ ok: true, questions: q('SELECT COUNT(*) n FROM questions').get().n }),
    'GET /api/overlay': () => cfg('overlay', { version: '' }),
    'POST /api/players': (req, b, ip) => {
      limit('reg' + ip, 30, 3600e3);
      const name = String(b.name ?? '').trim().slice(0, 24); must(name, 400, 'الاسم مطلوب');
      const id = crypto.randomUUID(), secret = crypto.randomBytes(18).toString('base64url');
      q('INSERT INTO users(id,name,avatar,secret_hash,created_at) VALUES(?,?,?,?,?)').run(id, name, String(b.avatar ?? '').slice(0, 8), sha(secret), Date.now());
      return { id, secret };
    },
    'PATCH /api/players': (req, b) => { const u = user(req), n = String(b.name ?? '').trim().slice(0, 24); must(n, 400, 'الاسم مطلوب'); q('UPDATE users SET name=?, avatar=? WHERE id=?').run(n, String(b.avatar ?? '').slice(0, 8), u.id); return { ok: true }; },
    'POST /api/results': (req, b) => {
      const u = user(req); limit('res' + u.id, 60, 3600e3);
      must(/^[\w-]{5,80}$/.test(b.id ?? '') && /^[\w-]{5,80}$/.test(b.roundId ?? ''), 400, 'معرف غير صالح');
      must(/^\d{4}-\d\d-\d\d$/.test(b.day ?? '') && Math.abs(Date.parse(b.day) - Date.now()) < 40 * 864e5, 400, 'تاريخ غير صالح');
      if (q('SELECT 1 FROM results WHERE id=?').get(b.id)) return { ok: true, duplicate: true };
      if (b.mode === 'daily') must(!q("SELECT 1 FROM results s JOIN rounds r ON r.id=s.round_id WHERE s.user_id=? AND r.mode='daily' AND r.day=?").get(u.id, b.day), 409, 'لعبت التحدي اليومي من قبل');
      const s = score(b);
      atomic(() => {
        q('INSERT OR IGNORE INTO rounds VALUES(?,?,?,?,?)').run(b.roundId, b.mode, b.day, b.day.slice(0, 7), Date.now());
        q('INSERT INTO results VALUES(?,?,?,?,?,?,?,?)').run(b.id, b.roundId, u.id, s.prize, s.points, s.correct, s.status, Math.max(0, Math.min(1e6, b.secs | 0)));
        s.answers.forEach((a, n) => q('INSERT INTO result_answers VALUES(?,?,?,?,?)').run(b.id, n, ...a));
        for (const [k, id] of Object.entries(s.used)) q('INSERT INTO lifeline_uses VALUES(?,?,?)').run(b.id, k, id);
      });
      return { ok: true, prize: s.prize, points: s.points };
    },
    'GET /api/board': (req, b, ip, u) => { const [k, v] = [u.get('kind') ?? 'all', u.get('v') ?? '']; return board(k, v); },
    'GET /api/tournaments': () => { closeMonths(); return q('SELECT month, standings FROM tournaments ORDER BY month DESC LIMIT 24').all().map((t) => ({ month: t.month, standings: JSON.parse(t.standings) })); },
    'POST /api/admin/login': (req, b, ip) => {
      limit('login' + ip, 8, 900e3); const a = cfg('admin');
      must(same(a.hash, scrypt(String(b.password ?? ''), a.salt)), 401, 'كلمة المرور غير صحيحة');
      const token = crypto.randomBytes(32).toString('base64url'); q('DELETE FROM admin_sessions WHERE expires_at<?').run(Date.now());
      q('INSERT INTO admin_sessions VALUES(?,?)').run(sha(token), Date.now() + 12 * 3600e3); return { token };
    },
    'POST /api/admin/logout': (req) => { q('DELETE FROM admin_sessions WHERE token_hash=?').run(sha(bearer(req))); return { ok: true }; },
    'PUT /api/admin/overlay': (req, b) => {
      admin(req); must(typeof b.version === 'string' && Array.isArray(b.questions), 400, 'ملف غير صالح');
      for (const x of b.questions) if (!x.deleted) must(x.q && x.a?.length === 4 && new Set(x.a.map((t) => normalize(t) || t)).size === 4 && x.level >= 1 && x.level <= 5, 400, 'سؤال غير صالح: ' + x.q);
      const l = b.settings?.ladder; if (l) must(l.length >= 5 && l.every((s, i) => s.amount > 0 && (!i || s.amount > l[i - 1].amount)), 400, 'سلم الجوائز غير صالح');
      // إعادة ما كان معدلاً سابقاً إلى أصله ثم تطبيق النسخة الجديدة كاملة
      atomic(() => {
        const now = new Set(b.questions.map((x) => x.id)), base = new Map(bank.questions.map((r) => [r[0], r]));
        for (const x of cfg('overlay')?.questions ?? []) if (!now.has(x.id)) { q('DELETE FROM questions WHERE id=?').run(x.id); const r = base.get(x.id); if (r) putQuestion({ id: r[0], cat: r[1], level: r[2], q: r[3], a: r[4], e: r[5], src: bank.sources[r[6]], status: r[7], tags: r[8], image: r[9], kind: r[10], fact: r[11] }, 'bank'); }
        try { applyOverlay(b); } catch (e) { throw new Err(400, /UNIQUE.*fingerprint/.test(e.message) ? 'يوجد سؤال مكرر البصمة' : e.message); }
        setCfg('overlay', b);
      });
      return { ok: true };
    },
    'GET /api/admin/players': (req) => { admin(req); return q('SELECT u.id, u.name, u.avatar, u.blocked, u.created_at createdAt, COUNT(s.id) rounds, COALESCE(MAX(s.prize),0) prize, COALESCE(SUM(s.points),0) points FROM users u LEFT JOIN results s ON s.user_id=u.id GROUP BY u.id ORDER BY points DESC').all(); },
    'PATCH /api/admin/players': (req, b) => { admin(req); q('UPDATE users SET blocked=? WHERE id=?').run(b.blocked ? 1 : 0, b.id); return { ok: true }; },
    'DELETE /api/admin/players': (req, b) => { admin(req); q('DELETE FROM users WHERE id=?').run(b.id); return { ok: true }; },
    'GET /api/admin/stats': (req) => { admin(req); return { answers: q('SELECT question_id id, SUM(correct) "right", SUM(1-correct) "wrong" FROM result_answers GROUP BY question_id').all(), lifelines: q('SELECT kind, COUNT(*) n FROM lifeline_uses GROUP BY kind').all(), rounds: q('SELECT mode, COUNT(*) n FROM rounds GROUP BY mode').all() }; },
  };

  const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', mp3: 'audio/mpeg' };
  const HEAD = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'SAMEORIGIN' };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), json = (c, o) => { res.writeHead(c, { ...HEAD, 'content-type': MIME.json, 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
    try {
      if (url.pathname.startsWith('/api/')) {
        const fn = routes[`${req.method} ${url.pathname}`]; must(fn, 404, 'مسار غير موجود');
        let body = {};
        if (req.method !== 'GET') {
          must(/application\/json/.test(req.headers['content-type'] ?? ''), 415, 'JSON مطلوب');
          const chunks = []; let n = 0; for await (const c of req) { n += c.length; must(n < (url.pathname === '/api/admin/overlay' ? 20e6 : 1e6), 413, 'الطلب كبير جداً'); chunks.push(c); }
          try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new Err(400, 'JSON غير صالح'); }
          must(body && typeof body === 'object', 400, 'JSON غير صالح');
        }
        return json(200, fn(req, body, req.socket.remoteAddress, url.searchParams));
      }
      if (url.pathname === '/config.json') return json(200, { api: '/api' });
      let f = path.normalize(path.join(WEB, decodeURIComponent(url.pathname))); must(f.startsWith(WEB), 403, 'ممنوع');
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) { if (!url.pathname.endsWith('/')) { res.writeHead(301, { location: url.pathname + '/' }); return res.end(); } f = path.join(f, 'index.html'); }
      must(fs.existsSync(f), 404, 'الملف غير موجود');
      const size = fs.statSync(f).size, r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''), h = { ...HEAD, 'content-type': MIME[f.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' };
      const a = r ? +r[1] : 0, z = r && r[2] ? Math.min(+r[2], size - 1) : size - 1;
      if (r && a > z) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
      res.writeHead(r ? 206 : 200, { ...h, 'content-length': size ? z - a + 1 : 0, ...(r ? { 'content-range': `bytes ${a}-${z}/${size}` } : {}) });
      if (req.method === 'HEAD' || !size) return res.end();
      fs.createReadStream(f, { start: a, end: z }).pipe(res);
    } catch (e) { if (!(e instanceof Err)) log(e); if (!res.headersSent) json(e instanceof Err ? e.code : e instanceof URIError ? 400 : 500, { error: e instanceof Err ? e.message : 'خطأ في الخادم' }); }
  });
  server.on('close', () => db.close());
  return { server, db };
}

if (process.argv[1] === import.meta.filename) {
  const port = +(process.env.PORT ?? 8080);
  const { server } = createApp({ db: process.env.DB ?? path.join(DIR, 'data/millionaire.db'), adminPassword: process.env.ADMIN_PASSWORD, log: console.log });
  server.listen(port, () => console.log(`المليونير يعمل على http://localhost:${port}`));
}
