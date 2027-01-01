import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Core = require('../web/core.js');
const ac = new Core.AcEngine(await require('../web/ircore.js')());
const D = await require('./irdecoder.cjs')();
const db = JSON.parse(fs.readFileSync(new URL('../web/db.json', import.meta.url)));
const cat = new Core.Catalog(db);
/** يقرأ النبضات بمفكك مستقل كما يقرؤها الجهاز */
const decode = p0 => { const p = [...p0, 100000]; D.HEAP32.set(p, D._inputBuf() >> 2); const [type, bits, value, addr, cmd, power, mode, temp] = D.UTF8ToString(D._decode(p.length)).split('|'); return { type, bits: +bits, value, addr, cmd, power, mode, temp: +temp }; };
const st = o => ({ ...Core.acDefault(), ...o });
const valid = ({ f, p }) => { assert.ok(f >= 30000 && f <= 60000, 'تردد ' + f); assert.equal(p.length % 2, 1); assert.ok(p.every(x => Number.isInteger(x) && x > 0)); assert.ok(p.reduce((a, b) => a + b, 0) < 2e6, 'أطول من حد أندرويد'); };

test('أكواد التلفاز تُقرأ كما أُرسلت', () => {
  const want = { 'N:4:8': ['NEC', '4', '8'], 'S:7:2': ['SAMSUNG', '7', '2'], 'R:0:c': ['RC5', '0', 'C'], 'R:5:4c': ['RC5X', '5', '4C'], '6:0:c': ['RC6', '0', 'C'], 'C:1:15': ['SONY', '1', '15'], 'D:97:15': ['SONY', '97', '15'] };
  for (const [code, [t, a, c]] of Object.entries(want)) { const d = decode(Core.encode(code).p); assert.deepEqual([d.type, d.addr, d.cmd], [t, a, c], code); }
  assert.equal(decode(Core.encode('K:48200400:3d').p).type, 'PANASONIC');
  // أكواد معروفة: تشغيل LG وسامسونج وباناسونيك
  assert.equal(decode(Core.encode('N:4:8').p).value, '20DF10EF');
  assert.equal(decode(Core.encode('S:7:2').p).value, 'E0E040BF');
  assert.equal(decode(Core.encode('C:1:15').p).value, 'A90');
});
test('بت التبديل في RC5 و RC6 يتغير بين ضغطتين', () => { for (const c of ['R:0:c', '6:0:c']) assert.notDeepEqual(Core.encode(c, 0).p, Core.encode(c, 1).p); });
test('كل كود في القاعدة يتحول إلى إشارة يقبلها أندرويد', () => {
  let n = 0;
  for (const list of Object.values(db)) for (const r of list) for (const v of [...Object.values(r.k).filter(x => typeof x === 'string'), ...Object.values(r.k.x || {})]) { valid(Core.encode(v)); n++; }
  assert.ok(n > 50000, 'عدد الأكواد ' + n);
});
test('كل مكيف: تشغيل وتبريد 22 تُقرأ صحيحة بالمفكك المستقل', () => {
  const skip = new Set(['ARGO', 'RHOSS', 'DELONGHI_AC', 'EUROM']); // مفككها في المكتبة يعيد القيم بمقياس آخر، و ARGO بلا نبضة ختام
  for (const a of Core.AC) {
    const s = ac.encode(a, st({ power: true, temp: 22 }), st({ power: false })); valid(s);
    const d = decode(s.p); assert.ok(d.type !== 'none' && d.type !== 'UNKNOWN', a.p + ' ' + d.type);
    if (skip.has(a.p) || d.temp !== d.temp) continue;
    assert.equal(d.temp, 22, a.p + a.m); assert.equal(d.mode, '1', a.p + a.m);
    if (a.p !== 'KELON') assert.equal(d.power, '1', a.p + a.m);
  }
});
test('أوضاع المكيف وحدود الحرارة والإطفاء صالحة لكل الأنواع', () => {
  for (const a of Core.AC) {
    for (const mode of [0, 1, 2, 3, 4]) for (const temp of [16, 30]) valid(ac.encode(a, st({ power: true, mode, temp, fan: 5, swingv: 0, turbo: 1 }), st({ power: true })));
    const on = ac.encode(a, st({ power: true }), st({ power: false })), off = ac.encode(a, st({ power: false }), st({ power: true })), same = ac.encode(a, st({ power: true }), st({ power: true }));
    valid(off); assert.ok(JSON.stringify(on) !== JSON.stringify(off) || JSON.stringify(on) !== JSON.stringify(same), a.p + ': الإطفاء لا يختلف عن شيء');
  }
});
test('Hisense: تغيير الحرارة لا يقلب التشغيل', () => {
  const k = Core.AC.find(a => a.p === 'KELON');
  const byte2 = s => parseInt(decode(s.p).value.slice(-6, -4), 16) & 4;
  assert.equal(byte2(ac.encode(k, st({ power: true }), st({ power: false }))), 4);
  assert.equal(byte2(ac.encode(k, st({ power: true, temp: 20 }), st({ power: true }))), 0);
});
test('الطابور لا يكرر كوداً ويبدأ بالأشهر', () => {
  for (const t of Object.keys(db)) { const q = cat.queue(t); assert.equal(new Set(q.map(e => e.code)).size, q.length); }
  const top = cat.queue('tv').slice(0, 12).map(e => e.code);
  for (const c of ['N:4:8', 'S:7:2', 'C:1:15']) assert.ok(top.includes(c), c + ' ليس في المقدمة: ' + top);
  assert.ok(cat.queue('sat', 'geant').length && cat.queue('sat', 'StarSat').length);
  assert.ok(cat.queue('ac', 'Gree').every(x => x.brands.includes('Gree')));
});

/* محاكاة غرفة حقيقية: ضجيج وجهاز يصفّر أو ينكتم، والوقت افتراضي */
function room({ beeps, sound = () => 0, noise = 0.004, rate = 48000 }) {
  const ear = new Core.Ear(rate); let n = 0, until = [0, 0], r = 1;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647 * 2 - 1;
  const sleep = async ms => { const x = new Float32Array(Math.round(rate * ms / 1000)); for (let i = 0; i < x.length; i++, n++) { const t = n / rate; x[i] = rnd() * noise + sound(t) + (t >= until[0] && t < until[1] ? 0.05 * Math.sin(2 * Math.PI * (beeps || 0) * t) : 0); } ear.push(x); };
  return { ear, sleep, rnd, now: () => n / rate, beep: (delay = 0.15, d = 0.12) => { until = [n / rate + delay, n / rate + delay + d]; } };
}
for (const [name, hz] of [['GREE', 2700], ['TCL112AC', 4000], ['FUJITSU_AC', 2050]]) test(`البحث الآلي يجد مكيف ${name} من صفارته وحدها`, async () => {
  const R = room({ beeps: hz }); await R.sleep(600);
  const s = new Core.Scanner(cat.queue('ac'), { sleep: R.sleep, ear: Core.beepEar(R.ear, R.sleep), send: async it => {
    const d = decode(ac.encode(it.ac, st({ power: true }), st({ power: false })).p); await R.sleep(300); if (d.type === name) R.beep();
  } });
  await s.run(); assert.equal(s.state, 'found'); assert.equal(s.found.ac.p, name);
});
test('صفارة عابرة من الغرفة لا تُعدّ اكتشافاً', async () => {
  const R = room({ beeps: 3000 }); await R.sleep(600); let n = 0;
  const s = new Core.Scanner(cat.queue('ac'), { sleep: R.sleep, ear: Core.beepEar(R.ear, R.sleep), send: async () => { await R.sleep(300); if (++n === 7) R.beep(); } });
  await s.run(); assert.equal(s.state, 'end');
});
test('الكلام والموسيقى لا يُحسبان صفارة إلا نادراً ولا يجتازان التحقق', async () => {
  const R = room({ sound: t => 0.05 * Math.sin(2 * Math.PI * (200 + 60 * Math.sin(5 * t)) * t) * (Math.sin(9 * t) > 0 ? 1 : 0.1) + 0.02 * Math.sin(2 * Math.PI * 1800 * t) * (Math.sin(3 * t) > 0.5 ? 1 : 0) });
  await R.sleep(600);
  const s = new Core.Scanner(cat.queue('ac'), { sleep: R.sleep, ear: Core.beepEar(R.ear, R.sleep), send: () => R.sleep(300) });
  await s.run(); assert.equal(s.state, 'end');
});
test('البحث الآلي يجد التلفاز من انقطاع صوته', async () => {
  let muted = false; const R = room({ sound: t => muted ? 0 : 0.08 * Math.sin(2 * Math.PI * 300 * t) * (0.5 + 0.5 * Math.abs(Math.sin(11 * t))) }); await R.sleep(1000);
  const q = cat.queue('tv', null, 'mute'), target = q[9].code;
  const s = new Core.Scanner(q, { sleep: R.sleep, ear: Core.muteEar(R.ear, R.sleep), send: async it => { await R.sleep(70); if (it.code === target) muted = !muted; } });
  await s.run(); assert.equal(s.state, 'found'); assert.equal(s.found.code, target);
});
test('ضغطة «استجاب» المتأخرة ترجع إلى الكود الصحيح', async () => {
  const q = cat.queue('tv'); let s, sent = 0;
  s = new Core.Scanner(q, { gap: 0, sleep: async () => {}, send: async () => { if (++sent === 23) s.responded(); } });
  await s.run(); assert.equal(s.state, 'pause'); assert.ok(s.suspects.includes(q[20])); assert.equal(s.suspects[0], q[22]);
  s.accept(q[20]); assert.equal(s.found, q[20]);
});
test('الأوامر الصوتية', () => {
  const devs = [{ id: 'a', type: 'ac', name: 'مكيف الصالون' }, { id: 't', type: 'tv', name: 'LG' }];
  const is = (txt, want) => assert.deepEqual(Object.fromEntries(Object.entries(Core.parseVoice(txt, devs) || {}).filter(([, v]) => v != null)), want, txt);
  is('شغّل المكيف', { type: 'ac', act: 'on' });
  is('اطفئ التلفاز', { type: 'tv', act: 'off' });
  is('اطفي مكيف الصالون', { type: 'ac', id: 'a', act: 'off' });
  is('المكيف على ٢٢ درجة', { type: 'ac', act: 'temp', value: 22 });
  is('درجة الحرارة عشرين', { type: 'ac', act: 'temp', value: 20 });
  is('اجعل المكيف على ثلاثة وعشرين', { type: 'ac', act: 'temp', value: 23 });
  is('المكيف ثمانية عشر', { type: 'ac', act: 'temp', value: 18 });
  is('زيد الصوت', { act: 'vol+', value: 3 });
  is('اخفض الصوت 5', { act: 'vol-', value: 5 });
  is('القناة 24', { act: 'channel', value: 24 });
  is('كتم الصوت', { act: 'mute' });
  is('اطفئ كل شيء', { act: 'alloff' });
  is('صباح الخير', {});
});
