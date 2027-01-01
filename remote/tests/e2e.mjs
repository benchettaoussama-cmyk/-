// يشغّل الواجهة الحقيقية مع هاتف وهمي: الإشارات التي يرسلها التطبيق تُفكّ كما يفكها الجهاز. SHOTS=مجلد لحفظ الصور
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const web = path.resolve(import.meta.dirname, '../web'), shots = process.env.SHOTS; if (shots) fs.mkdirSync(shots, { recursive: true });
const D = await require('./irdecoder.cjs')();
const decode = csv => { const p = [...csv.split(',').map(Number), 100000]; D.HEAP32.set(p, D._inputBuf() >> 2); const [type, , value, addr, cmd, power, mode, temp] = D.UTF8ToString(D._decode(p.length)).split('|'); return { type, value, addr, cmd, power, mode, temp: +temp }; };
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2' };
const srv = http.createServer((q, r) => { const f = path.join(web, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!f.startsWith(web) || !fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const URL0 = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

/** صفحة بهاتف وهمي. on.ir(إشارة) يعيد 'beep' ليصفّر الجهاز أو 'mute' ليقلب صوته */
async function phone({ ir = true, on = () => {}, found = [], voice, connect, store, sound = 0, size = { width: 393, height: 852 } } = {}) {
  const cx = await br.newContext({ viewport: size, deviceScaleFactor: shots ? 2 : 1, hasTouch: true }), pg = await cx.newPage(), log = [], errors = [];
  pg.on('pageerror', e => errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await pg.exposeFunction('__ir', csv => { const d = decode(csv); log.push(d); return on(d, log.length) || ''; });
  await pg.exposeFunction('__net', (m, ...a) => { log.push([m, ...a]); return m === 'connect' ? connect?.(...a) : m === 'pair' ? connect?.(...a, true) : null; });
  await pg.addInitScript(({ ir, found, voice, store, sound }) => {
    if (store && !localStorage.getItem('remote.v1')) localStorage.setItem('remote.v1', JSON.stringify(store));
    let actx, gain, amb; const quiet = {};
    navigator.mediaDevices.getUserMedia = async () => { // غرفة: ضجيج خفيف وصوت تلفاز وصفارة عند الطلب
      actx = new AudioContext(); const out = actx.createMediaStreamDestination(), o = actx.createOscillator(); gain = actx.createGain(); gain.gain.value = 0; o.frequency.value = 2730; o.connect(gain).connect(out); o.start();
      const b = actx.createBuffer(1, actx.sampleRate, actx.sampleRate), x = b.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * 0.003; const n = actx.createBufferSource(); n.buffer = b; n.loop = true; n.connect(out); n.start();
      const t = actx.createOscillator(); amb = actx.createGain(); amb.gain.value = sound; t.frequency.value = 320; t.connect(amb).connect(out); t.start(); return out.stream;
    };
    const done = (id, v, ok = true) => setTimeout(() => window.__done(id, ok, v), 1);
    window.NATIVE = {
      info: () => JSON.stringify({ ir, model: 'Test' }), tick() {}, volumeKeys(v) { window.__vk = v; }, drop() {}, timer(id, d, at, f, p) { window.__timer = { at, p }; done(id, null); },
      ir(id, f, csv) { const ms = csv.split(',').reduce((a, b) => a + +b, 0) / 1000; setTimeout(async () => { const r = await window.__ir(csv); if (r === 'beep' && gain) { const t = actx.currentTime + 0.12; gain.gain.setValueAtTime(0.2, t); gain.gain.setValueAtTime(0, t + 0.13); } if (r === 'mute' && amb) amb.gain.value = amb.gain.value ? 0 : sound; done(id, null); }, ms); },
      status(id) { done(id, 'حالة'); },
      discover(id) { found.forEach((f, i) => setTimeout(() => window.__found?.(f), 30 * i)); setTimeout(() => done(id, true), 200); },
      async connect(id, d, c) { const r = await window.__net('connect', JSON.parse(c)); r?.error ? done(id, r.error, false) : done(id, r || JSON.parse(c)); }, async pair(id, d, c) { const r = await window.__net('pair', c); r?.error ? done(id, r.error, false) : done(id, r); }, async key(id, d, k) { await window.__net('key', k); done(id, null); },
      voice(id) { done(id, [voice]); },
    };
  }, { ir, found, voice, store, sound });
  await pg.goto(URL0); await pg.waitForSelector('header');
  const shot = async n => { await tidy(pg); if (shots) await pg.screenshot({ path: path.join(shots, n + '.png') }); };
  const end = async () => { assert.deepEqual(errors, []); await tidy(pg); await cx.close(); };
  return { pg, log, shot, end, tap: (t, o) => pg.getByRole('button', { name: t, ...o }).first().click() };
}
/** لا عنصر خارج الشاشة، ولا قيمة برمجية تسربت إلى النص */
async function tidy(pg) {
  const r = await pg.evaluate(() => ({ out: [...document.querySelectorAll('#view button, #view h1, #view p')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > innerWidth + 1); }).map(e => e.ariaLabel || e.textContent), text: document.getElementById('view').innerText }));
  assert.deepEqual(r.out, []); assert.doesNotMatch(r.text, /false|undefined|null|NaN/);
}
const tests = {
  async 'المكيف: يجده الهاتف من صفارته ثم يتحكم به'() {
    const p = await phone({ on: d => d.type === 'TCL112AC' ? 'beep' : '' }); await p.shot('1-empty');
    await p.tap('ابحث عن جهاز'); await p.shot('2-choose'); await p.tap('مكيف'); await p.shot('3-setup'); await p.tap('ابدأ البحث');
    await p.pg.waitForTimeout(2500); await p.shot('4-scan');
    await p.pg.getByText('استجاب الجهاز').waitFor({ timeout: 30000 }); await p.pg.getByLabel('اسم الجهاز').fill('مكيف الصالون'); await p.shot('5-found'); await p.tap('احفظ وافتح الريموت');
    await p.tap('أبرد درجة'); await p.tap('أبرد درجة'); await p.pg.waitForTimeout(900);
    let d = p.log.at(-1); assert.deepEqual([d.type, d.power, d.temp], ['TCL112AC', '1', 22]); await p.shot('6-ac');
    const n = p.log.length; await p.tap('تدفئة', { exact: true }); await p.pg.waitForTimeout(900); d = p.log.at(-1); assert.equal(d.mode, '2'); assert.equal(p.log.length, n + 1); await p.shot('7-ac-heat');
    const box = await p.pg.locator('.dial').boundingBox(); await p.pg.mouse.click(box.x + box.width / 2, box.y + box.width * 0.1); await p.pg.waitForTimeout(900); assert.equal(p.log.at(-1).temp, 23, 'وسط القوس');
    await p.tap('تشغيل أو إطفاء'); await p.pg.waitForTimeout(700); assert.equal(p.log.at(-1).power, '0');
    await p.tap('خيارات'); await p.tap('مؤقت الإطفاء'); await p.tap('1 س'); await p.pg.waitForFunction(() => window.__timer); const t = await p.pg.evaluate(() => window.__timer); assert.equal(decode(t.p).power, '0'); assert.ok(Math.abs(t.at - Date.now() - 36e5) < 60000);
    await p.end();
  },
  async 'التلفاز: يضغط المستخدم «استجاب» متأخراً ثم يؤكد'() {
    let pressed = false; const p = await phone({ on: d => { if (d.value === '20DF10EF') pressed = true; } });
    await p.tap('ابحث عن جهاز'); await p.tap('تلفاز'); await p.tap('ابدأ البحث');
    while (!pressed) await p.pg.waitForTimeout(20); await p.pg.waitForTimeout(600); await p.tap('استجاب!');
    for (let i = 0; i < 5; i++) { await p.pg.waitForTimeout(600); if (i === 0) await p.shot('8-confirm'); if (p.log.at(-1).value === '20DF10EF') break; await p.tap('لا', { exact: true }); }
    await p.tap('نعم'); await p.tap('احفظ وافتح الريموت'); await p.pg.waitForTimeout(300); await p.shot('9-tv');
    await p.tap('صوت زيادة'); await p.pg.waitForTimeout(300); assert.equal(p.log.at(-1).value, '20DF40BF');
    const b = await p.pg.getByRole('button', { name: 'صوت إنقاص' }).boundingBox(), n = p.log.length; await p.pg.mouse.move(b.x + 10, b.y + 10); await p.pg.mouse.down(); await p.pg.waitForTimeout(1200); await p.pg.mouse.up(); assert.ok(p.log.length - n >= 4, 'الضغط المطوّل'); assert.equal(p.log.at(-1).value, '20DFC03F');
    await p.pg.evaluate(() => window.__vol(1)); await p.pg.waitForTimeout(300); assert.equal(p.log.at(-1).value, '20DF40BF'); assert.equal(await p.pg.evaluate(() => window.__vk), true);
    await p.pg.reload(); await p.pg.getByText('أجهزتي').waitFor(); assert.equal(await p.pg.locator('.dev').count(), 1); await p.end();
  },
  async 'التلفاز: يجده الهاتف من انقطاع صوته ويعيد الصوت'() {
    let muted = false; const p = await phone({ sound: 0.15, on: d => { if (d.type === 'SAMSUNG' && d.addr === '7') { muted = !muted; return 'mute'; } } });
    await p.tap('ابحث عن جهاز'); await p.tap('تلفاز'); await p.tap('الهاتف يسمع صوت التلفاز'); await p.tap('ابدأ البحث');
    await p.pg.getByText('استجاب الجهاز').waitFor({ timeout: 40000 }); assert.equal(muted, false, 'بقي التلفاز مكتوماً'); await p.end();
  },
  async 'جهاز الاستقبال بالماركة'() {
    const p = await phone(); await p.tap('ابحث عن جهاز'); await p.tap('جهاز استقبال'); await p.pg.getByText('الماركة', { exact: true }).click(); await p.pg.getByLabel('ابحث عن ماركة').fill('starsat'); await p.shot('10-brand'); await p.pg.locator('#sheet .list button').first().click();
    await p.tap('ابدأ البحث'); await p.pg.waitForTimeout(700); await p.tap('استجاب!'); await p.tap('نعم'); await p.tap('احفظ وافتح الريموت'); assert.match(await p.pg.locator('h1').textContent(), /StarSat/); await p.shot('11-sat'); await p.end();
  },
  async 'تلفاز ذكي برمز اقتران، وهاتف بلا باعث'() {
    const p = await phone({ ir: false, found: [{ driver: 'androidtv', ip: '192.168.1.7', name: 'Android TV', type: 'tv' }], connect: (c, pair) => pair ? (c === 'A1B2C3' ? { driver: 'androidtv', ip: '192.168.1.7', model: 'BRAVIA 4K' } : { error: 'الرمز غير صحيح، تأكد منه' }) : { error: 'needcode' } });
    await p.tap('ابحث عن جهاز'); await p.pg.getByText('192.168.1.7').click(); await p.pg.getByLabel('الرمز الظاهر').fill('000000'); await p.tap('اقتران'); await p.pg.getByText('الرمز غير صحيح').waitFor(); await p.shot('12-pair');
    await p.pg.getByLabel('الرمز الظاهر').fill('A1B2C3'); await p.tap('اقتران'); await p.pg.getByRole('heading', { name: 'BRAVIA 4K' }).waitFor(); await p.tap('YouTube'); await p.pg.waitForTimeout(100); assert.deepEqual(p.log.at(-1), ['key', 'youtube']); await p.end();
  },
  async 'جهاز أندرويد لا تعمل أزراره: الطريق البديل'() {
    const store = [{ id: 'n1', via: 'net', type: 'tv', name: 'GN-OTT450PRO-MAX', cfg: { driver: 'androidtv', ip: '192.168.1.9' } }];
    const p = await phone({ store, connect: c => c }); await p.pg.locator('.open').click(); await p.shot('16-box'); await p.tap('خيارات'); await p.pg.getByText('192.168.1.9 · حالة').waitFor(); await p.shot('17-box-options');
    await p.tap('الأزرار لا تعمل؟'); await p.shot('18-repair'); await p.tap('جرّب الطريق البديل'); await p.pg.waitForTimeout(300);
    assert.deepEqual(p.log.filter(x => x[0] === 'connect').map(x => x[1].driver), ['androidtv', 'adb']); await p.tap('الرئيسية'); await p.pg.waitForTimeout(100); assert.deepEqual(p.log.at(-1), ['key', 'home']);
    const saved = JSON.parse(await p.pg.evaluate(() => localStorage.getItem('remote.v1'))); assert.match(JSON.stringify(saved), /"driver":"adb"/); assert.equal(JSON.stringify(saved).match(/"via":"net"/g).length, 1); await p.end();
  },
  async 'الأمر الصوتي وإطفاء الكل'() {
    const st = { power: false, mode: 1, temp: 24, fan: 0, swingv: -1, swingh: -1, turbo: 0, econo: 0, light: 1, quiet: 0 };
    const store = [{ id: 'a', via: 'ir', type: 'ac', name: 'مكيف الصالون', ac: { p: 'GREE', m: 1 }, state: st }, { id: 'b', via: 'ir', type: 'tv', name: 'تلفاز LG', k: { power: 'N:4:8', mute: 'N:4:9', 'vol+': 'N:4:2' } }];
    const p = await phone({ store, voice: 'المكيف على ٢٠ درجة' }); await p.tap('أمر صوتي'); await p.pg.waitForTimeout(500); let d = p.log.at(-1); assert.deepEqual([d.type, d.power, d.temp], ['GREE', '1', 20]); await p.shot('13-home');
    await p.tap('أطفئ ما شغّلته'); await p.pg.waitForTimeout(900); d = p.log.at(-1); assert.deepEqual([d.type, d.power], ['GREE', '0']); assert.equal(p.log.length, 2, 'لم يُمسّ التلفاز المطفأ'); await p.end();
  },
  async 'شاشة صغيرة'() { const p = await phone({ size: { width: 320, height: 568 }, store: [{ id: 'b', via: 'ir', type: 'tv', name: 'تلفاز باسم طويل جداً لا يتسع له السطر', k: { power: 'N:4:8', 'vol+': 'N:4:2', 1: 'N:4:11', play: 'N:4:b0', red: 'N:4:72' } }] }); await p.shot('14-small-home'); await p.pg.locator('.open').click(); await p.shot('15-small-tv'); await p.end(); },
};
let bad = 0;
await Promise.all(Object.entries(tests).map(async ([n, f]) => { const t = Date.now(); try { await f(); console.log('✓', n, Date.now() - t + 'ms'); } catch (e) { bad++; console.log('✗', n, '\n', e.stack.slice(0, 1200)); } }));
await br.close(); srv.close(); process.exit(bad ? 1 : 0);
