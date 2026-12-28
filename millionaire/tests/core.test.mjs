import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Game, Picker } from '../web/js/core/engine.js';
import { MODES, DEFAULT_LADDER, levelFor } from '../web/js/core/modes.js';
import { audience, phone, fifty, FRIENDS } from '../web/js/core/lifelines.js';
import { seeded } from '../web/js/core/rng.js';
import { fingerprint, normalize, SimilarityIndex } from '../web/js/core/text.js';

const bank = JSON.parse(fs.readFileSync(new URL('../web/data/bank.json', import.meta.url)));
const Q = bank.questions.map(([id, cat, level, q, a, e, src, status, tags, image, kind, fact]) => ({ id, cat, level, q, a, e, src: bank.sources[src], status, tags, image, kind, fact }));
const picker = new Picker(Q);
const P = [{ id: 1, name: 'أ' }], P3 = [1, 2, 3].map((id) => ({ id, name: 'ل' + id }));
const make = (o = {}) => Game.create({ mode: 'classic', players: P, ladder: DEFAULT_LADDER, picker, ...o });
const right = (g) => g.s.cur.perm.indexOf(0), wrong = (g) => g.s.cur.perm.findIndex((x, i) => x !== 0 && !g.s.cur.removed.includes(i));
const answer = (g, ok) => { g.select(ok ? right(g) : wrong(g)); g.confirm(); g.reveal(); };

test('البنك: العدد والبنية وعدم التكرار', () => {
  assert.ok(Q.length >= 10000, `${Q.length}`);
  assert.equal(new Set(Q.map((q) => q.id)).size, Q.length);
  assert.equal(new Set(Q.map((q) => q.fact)).size, Q.length);
  assert.equal(new Set(Q.map((q) => fingerprint(q.q, q.image))).size, Q.length);
  assert.equal(bank.categories.length, 25);
  for (const q of Q) {
    assert.equal(q.a.length, 4, q.q);
    assert.equal(new Set(q.a.map((x) => (/^[A-Za-z.]+$/.test(x) ? x : normalize(x)))).size, 4, q.q + q.a);
    assert.ok(q.e && q.src && q.level >= 1 && q.level <= 5, q.q);
    if (q.image) assert.ok(fs.existsSync(new URL('../web/' + q.image, import.meta.url)), q.image);
  }
});
test('كل تصنيف يكفي جولة كاملة في كل مستوى', () => {
  for (const [c] of bank.categories.map((x) => [x.id])) for (let l = 1; l <= 5; l++) assert.ok(Q.filter((q) => q.cat === c && q.level === l).length >= 5, c + l);
});
test('كشف إعادة الصياغة', () => {
  const ix = new SimilarityIndex(); ix.add(1, 'من هو أول رئيس للجمهورية الجزائرية بعد الاستقلال؟', 'أحمد بن بلة');
  assert.equal(ix.similar('مَن كان أول رئيس الجمهورية الجزائرية بعد الاستقلال', 'أحمد بن بلة').length, 1);
  assert.equal(ix.similar('ما عاصمة تونس؟', 'تونس').length, 0);
  assert.equal(fingerprint('ما عاصمةُ فرنسا؟'), fingerprint('ما هي عاصمة فرنسا'));
  assert.notEqual(fingerprint('ما العدد التالي: 1، 2، 3؟'), fingerprint('ما العدد التالي: 3، 2، 1؟'));
});

for (const mode of Object.keys(MODES)) test(`نمط ${mode}: جولة كاملة بلا تكرار`, () => {
  const m = MODES[mode], g = make({ mode, players: m.multi ? P3 : P, seed: m.daily ? 'daily:2026-12-28' : null });
  let n = 0;
  while (!g.over && n < 120) {
    const q = g.question; n++;
    if (m.filter) assert.ok(m.filter(q), q.cat);
    if (m.levels) assert.ok(m.levels.includes(q.level));
    assert.equal(g.s.cur.timeLeft, m.timer ?? null);
    assert.equal(g.view().correct, undefined, 'لا تُكشف الإجابة قبل التثبيت');
    answer(g, !(m.endless && n === 40)); g.next();
  }
  assert.equal(new Set(g.s.usedIds).size, g.s.usedIds.length);
  if (m.endless) { assert.equal(n, 40); assert.equal(g.player.correct, 39); assert.equal(g.player.status, 'lost'); }
  else { assert.equal(n, 20 * g.s.players.length); for (const p of g.s.players) { assert.equal(p.prize, 32000000); assert.equal(p.status, 'won'); } }
});
test('المستويات الآمنة والانسحاب', () => {
  for (const [good, prize] of [[0, 0], [4, 0], [5, 1000], [9, 1000], [10, 32000], [14, 32000], [15, 1000000], [19, 1000000]]) {
    const g = make(); for (let i = 0; i < good; i++) { answer(g, true); g.next(); }
    const q = make(); q.s = structuredClone(g.s); q.quit(); assert.equal(q.player.prize, good ? DEFAULT_LADDER[good - 1].amount : 0); q.next(); assert.ok(q.over);
    answer(g, false); assert.equal(g.player.prize, prize); g.next(); assert.ok(g.over);
  }
});
test('قواعد التثبيت', () => {
  const g = make();
  assert.equal(g.confirm(), false); assert.equal(g.next(), false); assert.equal(g.reveal(), null);
  g.select(0); g.select(1); assert.equal(g.s.cur.picked, 1);
  g.confirm(); assert.equal(g.select(2), false); assert.equal(g.quit(), false); assert.equal(g.use('fifty'), null); assert.equal(g.confirm(), false);
});
test('المساعدات: مرة واحدة، وقابلة للتعطيل', () => {
  const g = make({ lifelines: { phone: false } }), first = g.question;
  assert.equal(g.canUse('phone'), false); assert.equal(g.use('phone', 'doc'), null);
  g.use('fifty'); assert.equal(g.s.cur.removed.length, 2); assert.ok(!g.s.cur.removed.includes(right(g)));
  assert.equal(g.select(g.s.cur.removed[0]), false); assert.equal(g.use('fifty'), null);
  const v = g.use('audience'); assert.equal(v.reduce((a, b) => a + b), 100); for (const r of g.s.cur.removed) assert.equal(v[r], 0);
  g.use('swap'); assert.notEqual(g.question.id, first.id); assert.equal(g.question.level, first.level); assert.equal(g.s.cur.removed.length, 0);
  assert.equal(g.use('swap'), null); answer(g, true); g.next(); assert.equal(g.canUse('fifty'), false);
});
test('الجمهور والصديق: 100% دائماً، مرجّح غير مضمون', () => {
  const rng = seeded('stat'), N = 4000, rate = {};
  for (let l = 1; l <= 5; l++) {
    let crowd = 0, friend = 0;
    for (let i = 0; i < N; i++) {
      const c = i % 4, v = audience(rng, c, l); assert.equal(v.reduce((a, b) => a + b), 100); assert.ok(v.every((x) => x >= 0));
      if (v[c] === Math.max(...v)) crowd++;
      const f = phone(rng, FRIENDS[i % 4].id, c, l, 'misc'); if (f.pick === c) friend++; assert.ok(f.confidence >= 25 && f.confidence <= 97);
      assert.equal(fifty(rng, c).includes(c), false);
    }
    rate[l] = [crowd / N, friend / N];
  }
  assert.ok(rate[1][0] > 0.9 && rate[1][0] < 1); assert.ok(rate[5][0] > 0.35 && rate[5][0] < 0.65); assert.ok(rate[5][1] > 0.35 && rate[5][1] < 0.6);
});
test('المؤقت ينهي السؤال', () => {
  const g = make({ mode: 'speed' });
  for (let i = 0; i < 14; i++) assert.equal(g.tick(), false);
  assert.equal(g.tick(), true); assert.equal(g.reveal(), false); assert.equal(g.player.status, 'lost');
});
test('التحدي اليومي واحد للجميع ومختلف كل يوم', () => {
  const run = (d) => { const g = make({ mode: 'daily', seed: 'daily:' + d }); while (!g.over) { answer(g, true); g.next(); } return g.s.usedIds.join(); };
  assert.equal(run('2026-12-28'), run('2026-12-28')); assert.notEqual(run('2026-12-28'), run('2026-12-29'));
});
test('الحفظ والاستئناف', () => {
  const g = make({ mode: 'friends', players: P3 }); answer(g, true); g.next(); g.use('fifty');
  const h = new Game(JSON.parse(JSON.stringify(g.s)), picker); assert.deepEqual(h.view(), g.view()); answer(h, false); h.next(); assert.equal(h.s.turn, 2);
});
test('لا يرى اللاعب سؤالاً قديماً ما دام في البنك جديد', () => {
  const seen = new Set(Q.filter((q) => q.cat === 'medicine' && q.level === 1).slice(1).map((q) => q.id)), p = new Picker(Q, seen);
  const g = make({ picker: p, cats: ['medicine'] }); assert.ok(!seen.has(g.question.id));
});
test('سلم معدّل الطول', () => { assert.equal(levelFor('classic', 0, 30, 0), 1); assert.equal(levelFor('classic', 29, 30, 0), 5); assert.equal(levelFor('genius', 0, 20, 0), 4); });

test('المقدّم: نطق الأرقام والرموز، والآيات لا تُقرأ آلياً', async () => {
  const { speakable, readQuestion, ordinal, amount } = await import('../web/js/core/speech.js');
  for (const [a, b] of [['1830م', '1830 ميلادي'], ['2 هـ', '2 هجري'], ['فوز الجزائر 2-1', 'فوز الجزائر 2 مقابل 1'], ['-100', 'ناقص 100'], ['H₂O', 'H 2 O'], ['60% من 1100؟', '60 بالمئة من 1100؟'], ['2، 6، …؟', '2، 6؟'], ['محمد ﷺ؟', 'محمد صلى الله عليه وسلم؟'], ['ثمنها 5700 دج خُفّض', 'ثمنها 5700 دينار خُفّض']]) assert.equal(speakable(a), b);
  const pack = JSON.parse(fs.readFileSync(new URL('../web/data/bank.json', import.meta.url), 'utf8'));
  for (const q of pack.questions) for (const x of [q[3], ...q[4]]) { const y = speakable(x); assert.ok(y && !/[﴿﴾ٱۡ×=%…₂²]/.test(y), x); }
  const v = { text: 'س؟', options: ['1', '2', '3', '4'], removed: [0, 2] }; assert.deepEqual(readQuestion(v), ['س؟', 'باء: 2', 'دال: 4']); assert.equal(readQuestion(v, false).length, 1);
  assert.equal(ordinal(20), 'السؤال العشرون'); assert.equal(ordinal(21), 'السؤال رقم 21'); assert.equal(amount(100, 'دج'), '100 دينار جزائري');
});

test('كل الأيقونات مرسومة وليست فارغة', async () => {
  const zlib = await import('node:zlib'), root = new URL('..', import.meta.url), res = 'android/app/src/main/res/';
  const files = ['web/icons/icon-192.png', 'web/icons/icon-512.png', 'web/icons/maskable-512.png', 'desktop/icon.png', 'android/app/src/tv/res/drawable-xhdpi/banner.png', res + 'drawable-xxhdpi/ic_fg.png', ...['m', 'h', 'xh', 'xxh', 'xxxh'].map((d) => `${res}mipmap-${d}dpi/ic_launcher.png`)];
  for (const f of files) {
    const b = fs.readFileSync(new URL(f, root)), idat = []; for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'IDAT') idat.push(b.subarray(i + 8, i + 8 + n)); i += n + 12; }
    const raw = zlib.inflateSync(Buffer.concat(idat)); assert.ok(raw.filter((x) => x > 8).length > raw.length * 0.02, f);
  }
});

test('الواجهة تعمل على متصفحات التلفاز القديمة (كروميوم 83)', () => {
  const web = new URL('../web/', import.meta.url), files = (d) => fs.readdirSync(new URL(d, web), { recursive: true }).map((f) => d + String(f).replaceAll('\\', '/'));
  const NEW = /\?\?=|\|\|=|&&=|\.#\w|^\s*(static )?#\w+\s*[(=;]|structuredClone|Object\.hasOwn|findLast|\.to(Sorted|Reversed|Spliced)\(|Object\.groupBy|Promise\.any|\/[a-z]*[dv][a-z]*[;,)]$/m;
  for (const f of files('js/').filter((f) => f.endsWith('.js'))) assert.equal(fs.readFileSync(new URL(f, web), 'utf8').match(NEW)?.[0], undefined, f);
  for (const f of files('css/')) assert.equal(fs.readFileSync(new URL(f, web), 'utf8').match(/(?<![\w-])(inset|inset-inline|inset-block|(margin|padding)-(inline|block)|aspect-ratio):|:has\(|:is\(|:where\(|color-mix|@layer|@container/)?.[0], undefined, f);
  for (const f of ['index.html', 'admin/index.html']) assert.match(fs.readFileSync(new URL(f, web), 'utf8'), /js\/compat\.js" defer/, f);
});
