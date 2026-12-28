// اختبار شامل في متصفح حقيقي: npm run e2e [-- فلتر]
// يحتاج playwright. النوافذ مستقلة وتعمل بالتوازي، والمؤقتات مسرّعة 12 مرة ما لم يُذكر غير ذلك.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../server/server.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const WEB = path.join(import.meta.dirname, '../web'), PW = 'server-pass-1';

/* الموقع الثابت كما ينشره GitHub Pages: تحت مسار فرعي وبلا خادم */
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
const stat = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (!p.startsWith('/-/')) return r.writeHead(404).end(); p = path.join(WEB, p.slice(2)); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => (e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': TYPE[path.extname(p)] ?? 'application/octet-stream' }).end(d))); });
const app = createApp({ adminPassword: PW });
await Promise.all([new Promise((r) => stat.listen(0, r)), new Promise((r) => app.server.listen(0, r))]);
const S = `http://localhost:${stat.address().port}/-/`, A = `http://localhost:${app.server.address().port}/`;
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: o.vp ?? { width: 1280, height: 720 }, serviceWorkers: o.sw ? 'allow' : 'block', acceptDownloads: true, ...(o.ctx ?? {}) });
  if (!o.real) await ctx.addInitScript(() => { const a = setTimeout, b = setInterval; window.setTimeout = (f, d = 0, ...x) => a(f, d / 12, ...x); window.setInterval = (f, d = 0, ...x) => b(f, d / 12, ...x); });
  if (o.init) await ctx.addInitScript(o.init);
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text())); page.on('dialog', (d) => d.accept(o.answer));
  page.errors = errors; return page;
}
async function boot(p, base = S, q = '?view=tv') { await p.goto(base + q); await p.click('#enter'); await p.waitForSelector('#start'); }
const st = (p) => p.evaluate(() => structuredClone(__app.app.game.s));
const ready = (p) => p.waitForFunction(() => { const g = document.querySelector('.game'); return !__app.app.screen?.busy && g?.dataset.phase === 'question' && !g.classList.contains('wait') && !document.querySelector('.modal') && document.querySelector('.ans:not(:disabled)'); });
const right = (p) => p.evaluate(() => __app.app.game.s.cur.perm.indexOf(0));
async function answer(p, ok = true) {
  await ready(p); const c = await right(p), i = ok ? c : await p.evaluate((c) => [0, 1, 2, 3].find((i) => i !== c && !__app.app.game.s.cur.removed.includes(i)), c);
  assert.equal(await p.locator('.ans.good, .ans.bad').count(), 0, 'لا كشف قبل التثبيت');
  await p.locator(`.ans[data-i="${i}"]`).evaluate((b) => b.click()); await p.locator('#confirm').evaluate((b) => b.click()); await p.waitForSelector('.foot.done #next');
  assert.equal(await p.locator('.ans.good').getAttribute('data-i'), String(c)); assert.ok((await p.textContent('.why p')).length > 3, 'شرح');
}
const next = (p) => p.locator('#next').evaluate(async (b) => { while (document.body.contains(b)) { b.click(); await new Promise((r) => setTimeout(r, 200)); } });
async function start(p, mode) { await p.evaluate(() => __app.show('home')); await p.click(`[data-mode=${mode}]`); }
const results = (p) => p.evaluate(() => __app.store.results());
const finish = async (p) => { await next(p); await p.waitForSelector('.cheque'); await p.waitForFunction(async () => (await __app.store.results()).length > 0); };

const T = {};
/* تلفاز بمتصفح قديم: ننزع ما لا يعرفه، فيجب أن يكمله compat.js */
T['متصفح قديم'] = async () => {
  const p = await open({ init: () => { for (const [o, ks] of [[Array.prototype, ['at', 'findLast', 'toSorted', 'toReversed']], [String.prototype, ['at', 'replaceAll']], [Element.prototype, ['replaceChildren']], [Document.prototype, ['replaceChildren']], [Crypto.prototype, ['randomUUID']], [AbortSignal, ['timeout']], [Object, ['hasOwn', 'groupBy']]]) for (const k of ks) delete o[k]; } });
  await boot(p); await start(p, 'classic'); await p.click('#go'); await answer(p); await next(p); await answer(p, false); await finish(p); await boot(p, S + 'admin/../'); return p;
};
/* الأنماط العشرة: جولة فوز كاملة */
for (const mode of ['classic', 'speed', 'algeria', 'religion', 'sport', 'genius', 'daily', 'monthly']) T['نمط ' + mode] = async () => {
  const p = await open(); await boot(p); await start(p, mode); if (['classic', 'speed'].includes(mode)) await p.click('#go');
  const seen = new Set();
  for (let i = 0; i < 20; i++) { await answer(p); const s = await st(p); assert.ok(!seen.has(s.cur.qid)); seen.add(s.cur.qid); assert.equal(s.players[0].prize, s.ladder[i].amount); if (i < 19) await next(p); }
  await finish(p); assert.match(await p.textContent('.cheque b'), /32,000,000/); const [r] = await results(p); assert.deepEqual([r.status, r.correct, r.mode], ['won', 20, mode]);
  if (mode === 'speed') assert.equal((await st(p)).timer, 15);
  if (mode === 'daily') { await start(p, 'daily'); await p.waitForSelector('.board'); assert.equal((await results(p)).length, 1); }
  if (mode === 'monthly') { await p.evaluate(() => __app.show('boards', { tab: 'month' })); await p.waitForSelector('.table li strong'); assert.match(await p.textContent('.table li strong'), /نقطة/); }
  return p;
};
T['نمط endless'] = async () => { const p = await open(); await boot(p); await start(p, 'endless'); await p.click('#go'); for (let i = 0; i < 8; i++) { await answer(p); await next(p); } await answer(p, false); await finish(p); const [r] = await results(p); assert.deepEqual([r.status, r.correct], ['lost', 8]); assert.ok(r.points > 800); return p; };
T['نمط friends'] = async () => {
  const p = await open(); await boot(p); await start(p, 'friends'); assert.ok(await p.isDisabled('#go'));
  for (const n of ['سلمى', 'ياسين']) { await p.click('.person.add'); await p.fill('.modal input', n); await p.click('#savep'); await p.waitForSelector(`.group .person:has-text("${n}")`); }
  await p.click('#go'); await answer(p); await next(p); await answer(p, false); await next(p); // ياسين يخرج، وسلمى تكمل
  await answer(p); assert.equal((await st(p)).turn, 0); await next(p); await ready(p); await p.click('#quit'); await p.click('.modal .btn.gold'); await finish(p);
  assert.match(await p.textContent('h1'), /سلمى/); await p.waitForFunction(async () => (await __app.store.results()).length === 2); return p;
};
/* المساعدات */
T['المساعدات الأربع'] = async () => {
  const p = await open(); await boot(p); await p.click('#start'); await p.click('#go'); await ready(p);
  await p.click('#aid-fifty'); await p.waitForFunction(() => document.querySelectorAll('.ans.gone').length === 2); let s = await st(p); assert.ok(!s.cur.removed.includes(s.cur.perm.indexOf(0))); assert.ok(await p.isDisabled('#aid-fifty'));
  await ready(p); await p.click('#aid-audience'); await p.click('.aud .btn:enabled'); s = await st(p); assert.equal(s.cur.votes.reduce((a, b) => a + b), 100); assert.ok(s.cur.removed.every((i) => s.cur.votes[i] === 0));
  await ready(p); await p.click('#aid-phone'); await p.click('.friend >> nth=2'); await p.waitForSelector('.said .him >> nth=3'); assert.match(await p.textContent('.said'), /ثقتي \d+%/); await p.waitForSelector('.modal', { state: 'detached' }); s = await st(p); assert.ok(!s.cur.removed.includes(s.cur.call.pick));
  await ready(p); const old = s.cur.qid, lv = await p.evaluate(() => __app.app.game.question.level); await p.click('#aid-swap'); await p.waitForFunction((o) => __app.app.game.s.cur.qid !== o, old); await ready(p); assert.equal(await p.evaluate(() => __app.app.game.question.level), lv);
  await p.waitForSelector('.aid.used >> nth=3'); await answer(p); await next(p); await ready(p); assert.equal(await p.locator('.aid:enabled').count(), 0);
  assert.equal(await p.evaluate(async () => (await __app.store.db.all('lifelineUses')).length), 4); return p;
};
/* القوانين */
T['التثبيت والتراجع والخسارة'] = async () => {
  const p = await open(); await boot(p); await p.click('#start'); await p.click('#go');
  await ready(p); await p.click('.ans >> nth=0'); await p.click('#undo'); assert.equal((await st(p)).cur.picked, null);
  for (let i = 0; i < 7; i++) { await answer(p); await next(p); } await answer(p, false); await finish(p); const [r] = await results(p); assert.deepEqual([r.status, r.prize], ['lost', 1000]); // يعود إلى المستوى الآمن الخامس
  await p.click('summary'); assert.equal(await p.locator('.review div').count(), 8); await p.click('#again'); await ready(p); return p;
};
T['انتهاء الوقت'] = async () => { const p = await open(); await boot(p); await start(p, 'speed'); await p.click('#go'); await ready(p); await p.waitForSelector('.clock.hot'); await p.waitForSelector('.foot.no #next'); assert.match(await p.textContent('.why'), /انتهى الوقت/); await finish(p); assert.equal((await results(p))[0].prize, 0); return p; };
T['الاستئناف بعد الإغلاق'] = async () => {
  const p = await open(); await boot(p); await p.click('#start'); await p.click('#go'); for (let i = 0; i < 3; i++) { await answer(p); await next(p); } await ready(p); const a = await st(p);
  await p.waitForFunction(async (q) => (await __app.store.openRound())?.cur.qid === q, a.cur.qid);
  await p.reload(); await p.click('#enter'); await p.click('.resume'); await ready(p); const b = await st(p); assert.equal(b.cur.qid, a.cur.qid); assert.deepEqual(b.cur.perm, a.cur.perm); assert.equal(b.players[0].pos, 3);
  // إغلاق بعد التثبيت لا يسمح بتغيير الجواب
  const c = await right(p); await p.locator(`.ans[data-i="${(c + 1) % 4}"]`).click(); await p.click('#confirm'); await p.waitForFunction(async () => (await __app.store.openRound())?.phase !== 'question'); await p.reload(); await p.click('#enter'); await p.click('.resume'); await p.waitForSelector('.foot.no'); return p;
};
T['ترك جولة وبدء أخرى'] = async () => { const p = await open(); await boot(p); await p.click('#start'); await p.click('#go'); await answer(p); await next(p); await ready(p); await p.reload(); await p.click('#enter'); await start(p, 'algeria'); await p.click('.modal .btn.gold'); await ready(p); const [r] = await results(p); assert.deepEqual([r.status, r.prize], ['quit', 100]); return p; };
T['التصنيف والصعوبة'] = async () => { const p = await open(); await boot(p); await p.click('#start'); await p.click('[data-c=quran]'); await p.click('[data-l="3"]'); await p.click('#go'); for (let i = 0; i < 4; i++) { await answer(p); assert.deepEqual(await p.evaluate(() => { const q = __app.app.game.question; return [q.cat, q.level]; }), ['quran', 3]); await next(p); } return p; };
/* التحكم والعرض */
T['تلفاز بالأسهم فقط'] = async () => {
  const p = await open({ vp: { width: 960, height: 540 } }); await p.goto(S + 'tv/'); await p.waitForSelector('#enter'); assert.equal(await p.getAttribute('html', 'data-view'), 'tv');
  await p.keyboard.press('Enter'); await p.waitForSelector('#start:focus'); await p.keyboard.press('ArrowLeft'); await p.waitForSelector('.mode:focus'); await p.keyboard.press('ArrowRight'); await p.waitForSelector('.hero :focus'); await p.focus('#start'); await p.keyboard.press('Enter'); await p.waitForSelector('#go:focus'); await p.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) { await ready(p); const c = await right(p); await p.focus('.ans[data-i="0"]'); if (c & 1) await p.keyboard.press('ArrowLeft'); if (c > 1) await p.keyboard.press('ArrowDown'); assert.equal(await p.evaluate(() => document.activeElement.dataset.i), String(c)); await p.keyboard.press('Enter'); await p.waitForSelector('#confirm:focus'); await p.keyboard.press('Enter'); await p.waitForSelector('#next:focus'); await p.keyboard.press('Enter'); await p.waitForFunction((n) => __app.app.game.player.pos === n && __app.app.game.s.phase === 'question', i + 1); }
  await ready(p); await p.focus('.ans[data-i="0"]'); await p.keyboard.press('ArrowUp'); assert.match(await p.evaluate(() => document.activeElement.id), /^aid-/); await p.keyboard.press('Escape'); await p.waitForSelector('.modal'); await p.keyboard.press('Escape'); await p.waitForSelector('.modal', { state: 'detached' }); assert.equal((await st(p)).phase, 'question'); return p;
};
T['كل زر يمكن بلوغه بالأسهم'] = async () => {
  const p = await open({ vp: { width: 960, height: 540 } }); await boot(p);
  for (const [n, a] of [['home'], ['setup', { mode: 'classic' }], ['prefs'], ['boards'], ['people'], ['help'], ['log']]) {
    await p.evaluate(([n, a]) => __app.show(n, a), [n, a]); await p.waitForTimeout(500);
    const lost = await p.evaluate(async () => { // بحث بالعرض انطلاقاً من أول عنصر
      const vis = [...document.querySelectorAll('#screen :is(button,input,a[href],[tabindex="0"]):not(:disabled)')].filter((e) => e.offsetParent), got = new Set([document.activeElement]), todo = [document.activeElement];
      while (todo.length) { const e = todo.pop(); for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) { e.focus(); e.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); const a = document.activeElement; if (!got.has(a)) { got.add(a); todo.push(a); } } }
      return vis.filter((e) => !got.has(e)).map((e) => e.textContent.slice(0, 30) || e.className);
    }); assert.deepEqual(lost, [], n);
  } return p;
};
T['لا شيء يخرج عن الشاشة'] = async () => {
  const p = await open({ vp: { width: 320, height: 568 }, init: FAKE.متصفح }); await boot(p, S, '?view=phone');
  await p.evaluate(() => __app.show('setup', { mode: 'classic' })); await p.click('#go'); await ready(p);
  // أطول 25 سؤالاً وأطول 25 جواباً وعينات من الآيات والأعلام على كل المقاسات
  const ids = await p.evaluate(() => { const Q = __app.app.questions, by = (f) => [...Q].sort((a, b) => f(b) - f(a)).slice(0, 25).map((q) => q.id); return [...new Set([...by((q) => q.q.length), ...by((q) => Math.max(...q.a.map((x) => x.length))), ...by((q) => (q.kind === 'verse' ? q.q.length : 0)), ...by((q) => (q.image ? 1 : 0)).slice(0, 4)])]; });
  const bad = [];
  for (const [w, h, v] of [[320, 568, 'phone'], [360, 640, 'phone'], [390, 844, 'phone'], [568, 320, 'phone'], [667, 375, 'phone'], [844, 390, 'phone'], [820, 1180, 'phone'], [960, 540, 'tv'], [1366, 768, 'tv'], [1920, 1080, 'tv']]) {
    await p.setViewportSize({ width: w, height: h });
    bad.push(...await p.evaluate(async ([ids, w, h, v]) => { document.documentElement.dataset.view = v; const g = __app.app.game, out = []; let d; for (const id of ids) { g.s.cur.qid = id; g.s.phase = 'question'; __app.app.screen.start(); await new Promise((r) => setTimeout(r, 0)); document.querySelectorAll('.banner').forEach((b) => b.remove()); __app.app.screen.el.classList.remove('wait'); d = __app.app.screen; d.paint(); const q = document.querySelector('.qtext'), b = q.parentElement; if (b.scrollHeight > b.clientHeight + 3) out.push(`${w}x${h} سؤال ${id} ${b.scrollHeight}>${b.clientHeight}`); for (const a of document.querySelectorAll('.at')) if (a.scrollWidth > a.clientWidth + 2 || a.scrollHeight > a.parentElement.clientHeight) out.push(`${w}x${h} جواب ${id}`); const k = +getComputedStyle(q).getPropertyValue('--k'); if (parseFloat(getComputedStyle(q).fontSize) < (h < 350 ? 10.5 : 12)) out.push(`${w}x${h} خط صغير ${id} ${k}`); } g.player.prize = 32000000; d.paint(); d.el.classList.remove('enter'); for (const e of document.querySelectorAll('.game button, .stat b')) { const r = e.getBoundingClientRect(); if (r.width && (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight)) out.push(`${w}x${h} خارج الإطار ${e.id || e.className || e.textContent}`); } const box = [...document.querySelectorAll('.gtop > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); box.forEach((a, i) => box.slice(i + 1).forEach((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1 && out.push(`${w}x${h} تداخل في الشريط العلوي`))); g.player.prize = 0; if (document.documentElement.scrollWidth > innerWidth) out.push(`${w}x${h} عرض`); return out; }, [ids, w, h, v]));
  }
  if (bad.length) throw new Error(bad.length + '\n' + bad.join('\n')); return p;
};
T['الإعدادات تُحفظ وتعمل'] = async () => {
  const p = await open(); await boot(p); await p.evaluate(() => __app.show('prefs')); await p.click('[data-k=mute]'); await p.click('[data-k=life-phone]'); await p.click('button:has-text("30 ث")'); await p.locator('input[type=range]').first().fill('0.25');
  await p.waitForFunction(async () => { const s = new Map((await __app.store.db.all('settings')).map((x) => [x.k, x.v])); return s.get('timer') === 30 && s.get('music') === 0.25 && s.get('mute') && s.get('lifelines')?.phone === false; }); await p.reload(); await p.click('#enter'); assert.deepEqual(await p.evaluate(async () => { const { settings: s } = __app.store; return [s.mute, s.lifelines.phone, s.timer, s.music]; }), [true, false, 30, 0.25]);
  await p.click('#start'); await p.click('#go'); await ready(p); assert.equal(await p.locator('#aid-phone').count(), 0); assert.ok(await p.isVisible('.clock')); return p;
};
// الموسيقى تصمت مع الآيات عمداً، فالتصاعد يُقاس في النمط الرياضي
T['الموسيقى تصمت مع الآيات'] = async () => {
  const p = await open(); await boot(p); await p.evaluate(() => { const a = __app.app; a.questions = a.questions.filter((q) => q.kind === 'verse'); });
  await start(p, 'classic'); await p.click('#go'); await ready(p); await p.waitForTimeout(500); const a = await p.evaluate(() => __app.audioState()); assert.deepEqual([a.music, a.amb], [null, 'murmur']); return p;
};
T['الموسيقى تعمل وتتصاعد'] = async () => { const p = await open(); await boot(p); await start(p, 'sport'); await ready(p); await p.waitForFunction(() => __app.audioState().music === 'bed1'); for (let i = 0; i < 4; i++) { await answer(p); await next(p); } await ready(p); await p.waitForFunction(() => __app.audioState().music === 'bed2'); return p; };
/* المقدّم: مرة بنطق المتصفح ومرة بجسر أندرويد. الأصوات بديلة تسجّل ما قيل */
const FAKE = {
  متصفح: () => { window.said = []; let cur; const vs = [{ lang: 'en-US', name: 'E', voiceURI: 'e' }, { lang: 'ar-SA', name: 'A', voiceURI: 'a1', localService: true }, { lang: 'ar-DZ', name: 'D', voiceURI: 'a2', localService: true }];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => vs, addEventListener() {}, cancel() { cur = null; said.push('|'); }, speak(u) { cur = u; said.push(u.text); window.lastVoice = u.voice?.voiceURI; setTimeout(() => cur === u && u.onend(), 1500); } } }); },
  أندرويد: () => { window.said = []; let cur; window.NATIVE = { voices: () => '["v1","v2"]', speak(id, t) { cur = id; said.push(t); setTimeout(() => cur === id && window.__tts('end', id), 1500); }, stop() { cur = null; said.push('|'); }, installVoice() {} }; },
};
for (const [name, init] of Object.entries(FAKE)) T['المقدّم: ' + name] = async () => {
  const p = await open({ init }), said = () => p.evaluate(() => said.join(' ~ ')), hear = (re) => p.waitForFunction((r) => new RegExp(r).test(said.join(' ~ ')), re.source);
  await boot(p); await p.click('#start'); await p.click('#go'); await ready(p); await hear(/السؤال الأول، مقابل 100 دينار جزائري/); await hear(/دال: /);
  const q = await p.evaluate(() => __app.app.game.question); assert.ok((await said()).includes('ألف: ')); if (name === 'متصفح') assert.equal(await p.evaluate(() => lastVoice), 'a2', 'الصوت الجزائري أولاً');
  await p.waitForFunction(() => !__app.app.screen.busy); await p.evaluate(() => (said.length = 0)); await p.click('#say'); await hear(/دال: /); assert.ok(!(await said()).includes('الإجابة الصحيحة'));
  await p.click('.ans >> nth=0'); await hear(/نهائي|متأكد|الأخير/); await p.click('#undo'); await p.evaluate(() => (said.length = 0)); await answer(p); await hear(/رصيدك الآن 100 دينار/); await p.evaluate(() => (said.length = 0)); await next(p); await hear(/السؤال الثاني/);
  await ready(p); await p.click('#aid-fifty'); await hear(/حذفنا/); await ready(p); await answer(p, false); await hear(/الإجابة الصحيحة: /); await finish(p); assert.ok(q);
  // آية: لا يصل نصها إلى المحرك
  await p.evaluate(() => { said.length = 0; __app.show('setup', { mode: 'classic' }); }); await p.click('[data-c=quran]'); await p.click('[data-l="4"]'); await p.click('#go'); await ready(p); await p.evaluate(() => { __app.app.game.s.cur.qid = __app.app.questions.find((x) => x.kind === 'verse').id; __app.app.screen.paint(); }); await p.waitForFunction(() => !__app.app.screen.busy); await p.keyboard.press('r'); await hear(/الآية أمامك على الشاشة/); assert.ok(!/[ٱۡ﴿]/.test(await said()));
  await p.click('#quit'); await p.click('.modal .btn.gold'); await finish(p);
  // الإعدادات: تبديل الصوت ثم إيقاف المقدّم
  await p.evaluate(() => __app.show('prefs')); await p.click('#voice'); await p.waitForFunction(() => /2/.test(document.querySelector('#voice').textContent)); await p.click('[data-k=host]'); await p.evaluate(() => __app.show('setup', { mode: 'speed' })); await p.waitForTimeout(400); await p.evaluate(() => (said.length = 0)); await p.click('#go'); await ready(p); await p.waitForTimeout(300); assert.ok(!(await said()).includes('السؤال')); assert.equal(await p.locator('#say:visible').count(), 0);
  return p;
};
T['دون إنترنت'] = async () => {
  const p = await open({ sw: true, real: true }); await boot(p); await p.waitForFunction(async () => { for (const k of await caches.keys()) if (await (await caches.open(k)).match('__warm')) return true; return false; }, null, { timeout: 40000, polling: 500 });
  await p.context().setOffline(true); await p.goto(S + 'phone/'); await p.click('#enter'); await p.click('#start'); await p.click('#go'); await answer(p); assert.equal((await st(p)).players[0].prize, 100); await p.goto(S + 'admin/'); await p.waitForSelector('.login input'); return p;
};
/* لوحة الإدارة على جهاز واحد */
const nav = (p, t) => p.click(`[data-t=${t}]`);
T['إدارة: الأسئلة والتصنيفات والجوائز'] = async () => {
  const p = await open({ real: true, answer: 'تصنيف معدل' }); await p.goto(S + 'admin/'); await p.fill('.login input', 'local-pass-1'); await p.click('.login .btn'); await p.waitForSelector('.stats');
  await nav(p, 'cats'); await p.fill('main form input', 'تصنيف جديد'); await p.click('main form .btn'); await p.locator('tr:has-text("تصنيف جديد") .btn').first().click(); await p.waitForSelector('tr:has-text("تصنيف معدل")');
  await nav(p, 'questions'); await p.click('text=سؤال جديد'); const A4 = p.locator('.answer input:not([type=radio])');
  const text = await p.evaluate(async () => { const s = await import(new URL('../js/db/store.js', location.href)); return (await s.questions())[5].q; });
  await p.fill('dialog textarea >> nth=0', text); for (let i = 0; i < 4; i++) await A4.nth(i).fill('جواب ' + 'أبجد'[i]); await p.click('dialog .btn.main'); assert.match(await p.textContent('.msgs'), /موجود من قبل/);
  await p.fill('dialog textarea >> nth=0', 'ما الكلمة السرية في اختبار لوحة الإدارة؟'); await A4.nth(3).fill('جواب أ'); await p.click('dialog .btn.main'); assert.match(await p.textContent('.msgs'), /متطابقة/); await A4.nth(3).fill('زمردة'); await p.locator('.answer input[type=radio]').nth(3).check(); await p.selectOption('dialog select >> nth=0', { label: 'تصنيف معدل' }); await p.click('dialog .btn.main'); await p.waitForSelector('dialog', { state: 'detached' });
  await nav(p, 'review'); assert.match(await p.textContent('td.q'), /زمردة/); await p.click('.btn:text-is("اعتماد")'); await p.waitForSelector('text=لا توجد أسئلة مطابقة');
  await nav(p, 'prizes'); await p.click('text=إضافة مرحلة'); await p.locator('tr:has-text("21") input[type=number]').fill('1'); await p.click('main .btn.main'); await p.waitForSelector('.toast.err'); await p.locator('tr:has-text("21") input[type=number]').fill('64000000'); await p.click('main .btn.main'); await p.waitForSelector('.toast:not(.err)');
  await nav(p, 'dups'); await p.waitForSelector('.good'); await p.click('text=فحص إعادة الصياغة'); await p.waitForSelector('text=/لا توجد أسئلة معاد|تشابه/');
  await p.goto(S); await p.click('#enter'); await p.click('#start'); await p.waitForSelector('.cat:has-text("تصنيف معدل")'); assert.equal(await p.evaluate(() => __app.app.questions.find((q) => q.a[0] === 'زمردة').level), 1);
  await p.click('#go'); await ready(p); assert.match(await p.textContent('.stat'), /21/); return p;
};
T['إدارة: استيراد وتصدير وأصوات ولاعبون'] = async () => {
  const p = await open({ real: true }); await p.goto(S + 'admin/'); await p.fill('.login input', 'local-pass-1'); await p.click('.login .btn'); await p.waitForSelector('.stats'); await nav(p, 'io');
  const csv = '\ufeffcat,level,question,correct,wrong1,wrong2,wrong3,explanation,source,status\r\nالثقافة العامة,سهل,"سؤال مستورد أول، بفاصلة؟",ص,خ1,خ2,خ3,شرح,مصدر,verified\r\nالثقافة العامة,2,"سؤال مستورد أول، بفاصلة؟",ص,خ1,خ2,خ3,,,\r\nلا يوجد,2,سؤال بتصنيف مجهول؟,ص,خ1,خ2,خ3,,,\r\nالثقافة العامة,9,سؤال بمستوى خاطئ؟,ص,خ1,خ2,خ3,,,\r\nالثقافة العامة,1,سؤال بجواب مكرر؟,ص,ص,خ2,خ3,,,\r\n';
  await p.setInputFiles('input[type=file]', { name: 'q.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await p.waitForSelector('text=1 سؤال صالح، 4 مرفوض'); await p.click('text=استيراد 1 سؤال'); await p.waitForSelector('text=استُورد 1');
  const get = async (sel) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); return fs.readFileSync(await d.path(), 'utf8'); };
  const out = await get('main .btn:text-is("CSV")'); assert.ok(out.includes('"سؤال مستورد أول، بفاصلة؟"') || out.includes('سؤال مستورد أول، بفاصلة؟')); const js = JSON.parse(await get('main .btn:text-is("JSON")')); assert.ok(js.questions.length > 11000);
  await p.setInputFiles('input[type=file]', { name: 'q.csv', mimeType: 'text/csv', buffer: Buffer.from(out) }); await p.waitForSelector(`text=/0 سؤال صالح، 0 مرفوض، ${js.questions.length.toLocaleString('en-US')} دون تغيير/`); // دورة كاملة بلا فقد
  const ov = JSON.parse(await get('text=تنزيل overlay.json')); assert.equal(ov.questions.length, 1);
  await nav(p, 'sounds'); const row = p.locator('tbody tr').first(); await row.locator('text=استماع').click(); await row.locator('text=تعطيل').click(); await p.waitForSelector('td:text-is("معطّل")'); await p.locator('tbody tr').first().locator('text=استعادة').click(); await p.waitForSelector('td:text-is("معطّل")', { state: 'detached' });
  await p.locator('input[type=file]').first().setInputFiles({ name: 'x.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not audio') }); await p.waitForSelector('.toast.err'); await p.locator('input[type=file]').first().setInputFiles(path.join(WEB, 'audio/click.mp3')); await p.waitForSelector('td:text-is("click.mp3")');
  await p.click('text=خروج'); for (let i = 0; i < 5; i++) { await p.fill('.login input', 'bad' + i); await p.click('.login .btn'); await p.waitForFunction(() => document.querySelector('.login .bad').textContent); } await p.fill('.login input', 'local-pass-1'); await p.click('.login .btn'); await p.waitForSelector('text=محاولات كثيرة');
  p.errors.length = 0; return p; // الأخطاء المقصودة أعلاه تُسجَّل في الطرفية
};
/* مع الخادم */
T['خادم: نشر سؤال ونتائج ولاعبون'] = async () => {
  const p = await open({ real: true }); await p.goto(A + 'admin/'); await p.fill('.login input', 'wrong'); await p.click('.login .btn'); await p.waitForSelector('.login .bad:not(:empty)'); await p.fill('.login input', PW); await p.click('.login .btn'); await p.waitForSelector('.stats');
  await nav(p, 'questions'); await p.click('text=سؤال جديد'); await p.fill('dialog textarea >> nth=0', 'سؤال منشور من لوحة الخادم للاختبار؟'); for (let i = 0; i < 4; i++) await p.locator('.answer input:not([type=radio])').nth(i).fill('خيار ' + 'وزحط'[i]); await p.selectOption('dialog select >> nth=2', 'verified'); await p.click('dialog .btn.main'); await p.waitForSelector('dialog', { state: 'detached' }); await nav(p, 'io'); await p.click('text=نشر التعديلات لكل اللاعبين'); await p.waitForSelector('.toast:has-text("نُشرت")');
  const u = await open(); await boot(u, A); assert.ok(await u.evaluate(() => __app.app.questions.some((q) => q.q.startsWith('سؤال منشور')))); await u.click('#start'); await u.click('#go'); await answer(u); await next(u); await answer(u, false); await finish(u); await u.waitForFunction(async () => (await __app.store.results())[0].synced === 1);
  await u.evaluate(() => __app.show('boards')); await u.waitForSelector('text=ترتيب كل اللاعبين عبر الخادم'); await u.waitForSelector('.table li');
  await nav(p, 'players'); await p.waitForSelector('td:has-text("المتسابق")'); await p.click('text=إيقاف'); await p.waitForSelector('text=رفع الإيقاف'); await nav(p, 'stats'); await p.waitForSelector('text=أرقام كل اللاعبين على الخادم'); assert.deepEqual(u.errors, []); await u.context().close(); return p;
};

const only = process.argv[2], list = Object.entries(T).filter(([n]) => !only || n.includes(only)), t0 = Date.now(); let bad = 0;
await Promise.all(Array.from({ length: +(process.env.JOBS ?? 6) }, async () => { for (let x; (x = list.shift());) { const t = Date.now(); let p; try { p = await Promise.race([x[1](), new Promise((_, no) => setTimeout(() => no(new Error('تجاوز 90 ثانية')), 90000))]); assert.deepEqual(p.errors, []); await p.context().close(); console.log('✓', x[0], `${((Date.now() - t) / 1000).toFixed(1)}ث`); } catch (e) { bad++; const pg = browser.contexts().flatMap((c) => c.pages()).map((q) => q.errors?.join(' ¦ ')).filter(Boolean); console.log('✗', x[0], pg.length ? 'أخطاء الصفحات: ' + pg : '', '\n   ', (e.stack ?? e.message).split('\n').filter((l) => !/node:internal|playwright-core/.test(l)).slice(0, 60).join('\n    ')); } } }));
await browser.close(); stat.close(); app.server.close(); console.log(bad ? `فشل ${bad}` : 'نجحت كل الاختبارات', `${((Date.now() - t0) / 1000).toFixed(0)}ث`); process.exit(bad ? 1 : 0);
