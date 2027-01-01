// المنطق الخالص بلا واجهة ولا أندرويد: كتالوج المكيفات، محرك البحث، الأذن، والأوامر الصوتية
(function (g) {
  'use strict';
  const IrCodec = g.IrCodec || (typeof require !== 'undefined' && require('./codec.js'));

  /* ---------- المكيفات ---------- */
  // [البروتوكول، النموذج، الماركات الموثّقة في المكتبة]. الترتيب هو ترتيب البحث: الأوسع انتشاراً أولاً
  const AC = [
    ['COOLIX', -1, 'Midea Beko'], ['GREE', 1, 'Gree Green Ultimate Amana Cooper&Hunter Vaillant'], ['ELECTRA_AC', -1, 'AUX Electra Electrolux AEG Frigidaire Centek Subtropic'],
    ['TCL112AC', 1, 'TCL Daewoo Leberg Electrolux'], ['SAMSUNG_AC', -1, 'Samsung'], ['LG2', 2, 'LG'], ['LG', 1, 'LG General-Electric'], ['HAIER_AC_YRW02', -1, 'Haier Daichi'],
    ['KELON', -1, 'Hisense Kelon'], ['KELON168', -1, 'Hisense Kelon'], ['MIDEA', -1, 'Midea Comfee Danby Kaysun Lennox Pioneer-System Trotec'], ['GREE', 2, 'Gree Green'], ['KELVINATOR', -1, 'Kelvinator Gree Sharp'],
    ['TCL112AC', 2, 'TCL Teknopoint'], ['HAIER_AC', -1, 'Haier'], ['HAIER_AC176', 1, 'Haier'], ['HAIER_AC160', -1, 'Haier'], ['HAIER_AC176', 2, 'Haier'], ['LG2', 3, 'LG'], ['LG2', 4, 'LG'],
    ['WHIRLPOOL_AC', 1, 'Whirlpool'], ['WHIRLPOOL_AC', 2, 'Whirlpool'], ['TOSHIBA_AC', -1, 'Toshiba Carrier'], ['CARRIER_AC64', -1, 'Carrier'], ['PANASONIC_AC', 4, 'Panasonic'], ['PANASONIC_AC', 3, 'Panasonic'], ['PANASONIC_AC', 1, 'Panasonic'], ['PANASONIC_AC', 2, 'Panasonic'], ['PANASONIC_AC', 5, 'Panasonic'], ['PANASONIC_AC', 6, 'Panasonic'], ['PANASONIC_AC32', -1, 'Panasonic'],
    ['DAIKIN', -1, 'Daikin'], ['DAIKIN2', -1, 'Daikin'], ['DAIKIN216', -1, 'Daikin'], ['DAIKIN152', -1, 'Daikin'], ['DAIKIN160', -1, 'Daikin'], ['DAIKIN176', -1, 'Daikin'], ['DAIKIN128', -1, 'Daikin'], ['DAIKIN64', -1, 'Daikin'], ['DAIKIN312', -1, 'Daikin'],
    ['MITSUBISHI_AC', -1, 'Mitsubishi'], ['MITSUBISHI136', -1, 'Mitsubishi'], ['MITSUBISHI112', -1, 'Mitsubishi'], ['MITSUBISHI_HEAVY_152', -1, 'Mitsubishi-Heavy'], ['MITSUBISHI_HEAVY_88', -1, 'Mitsubishi-Heavy'],
    ['FUJITSU_AC', 1, 'Fujitsu'], ['FUJITSU_AC', 2, 'Fujitsu'], ['FUJITSU_AC', 6, 'Fujitsu'], ['HITACHI_AC', -1, 'Hitachi'], ['HITACHI_AC1', 1, 'Hitachi'], ['HITACHI_AC1', 2, 'Hitachi'], ['HITACHI_AC424', -1, 'Hitachi'], ['HITACHI_AC344', -1, 'Hitachi'], ['HITACHI_AC264', -1, 'Hitachi'], ['HITACHI_AC296', -1, 'Hitachi'],
    ['SHARP_AC', 1, 'Sharp'], ['SHARP_AC', 2, 'Sharp'], ['SHARP_AC', 3, 'Sharp'], ['VESTEL_AC', -1, 'Vestel'], ['AIRWELL', -1, 'Airwell'], ['TEKNOPOINT', -1, 'Teknopoint'], ['DELONGHI_AC', -1, 'Delonghi'], ['ARGO', 1, 'Argo'], ['ARGO', 2, 'Argo'], ['NEOCLIMA', -1, 'Neoclima Soleus'], ['GOODWEATHER', -1, 'Goodweather'], ['MIRAGE', 1, 'Mirage Maxell Tronitechnik'], ['MIRAGE', 2, 'Mirage'],
    ['SANYO_AC', -1, 'Sanyo'], ['SANYO_AC88', -1, 'Sanyo'], ['TECO', -1, 'Teco Alaska'], ['TROTEC', -1, 'Trotec Duux'], ['TROTEC_3550', -1, 'Trotec'], ['TECHNIBEL_AC', -1, 'Technibel'], ['AIRTON', -1, 'Airton'], ['BOSCH144', -1, 'Bosch'], ['CORONA_AC', -1, 'Corona'], ['VOLTAS', 1, 'Voltas'], ['AMCOR', -1, 'Amcor'], ['RHOSS', -1, 'Rhoss'], ['EUROM', -1, 'Eurom'], ['TRUMA', -1, 'Truma'],
  ].map(([p, m, b]) => ({ p, m, b: b.split(' ').map(x => x.replace(/-/g, ' ').replace('&', ' & ')) }));

  const acDefault = () => ({ power: false, mode: 1, temp: 24, fan: 0, swingv: -1, swingh: -1, turbo: 0, econo: 0, light: 1, quiet: 0 });

  class AcEngine {
    constructor(mod) {
      this.m = mod; this.ids = {};
      for (let i = 0; i <= mod._lastType(); i++) this.ids[mod.UTF8ToString(mod._name(i))] = i;
    }
    /** الحالة المطلوبة والسابقة -> نبضات. السابقة ضرورية لأن بعض الماركات ترسل «اقلب» لا «شغّل» */
    encode(ac, next, prev) {
      const put = (i, s) => this.m.HEAP32.set([this.ids[ac.p], ac.m, +s.power, s.mode, Math.round(s.temp * 10), s.fan, s.swingv, s.swingh, +s.turbo, +s.econo, +s.light, +s.quiet], this.m._stateBuf(i) >> 2);
      put(0, next); put(1, prev);
      const n = this.m._acSend(); if (!n) throw new Error('تعذّر توليد إشارة ' + ac.p);
      const at = this.m._pulses() >> 2, p = Array.from(this.m.HEAP32.subarray(at, at + n));
      if (p.length % 2 === 0) p.pop();
      return { f: this.m._freq(), p };
    }
  }

  /* ---------- قاعدة الريموتات ---------- */
  const TYPES = { tv: 'تلفاز', ac: 'مكيف', sat: 'جهاز استقبال', proj: 'جهاز عرض', audio: 'مكبر ومسرح صوت', dvd: 'DVD وبلوراي', fan: 'مروحة', light: 'إضاءة' };
  const powerOf = k => k.power || k.power_off || k.power_on || Object.values(k).find(v => typeof v === 'string') || Object.values(k.x || {})[0];
  // ماركات تُجرّب قبل غيرها حين لا تُعرف الماركة
  const FIRST = { tv: 'Samsung LG Sony TCL Philips Hisense Toshiba Panasonic Sharp Haier Xiaomi Thomson Grundig Brandt Telefunken Starwind Strong Daewoo Hitachi JVC Akai Vestel', sat: 'StarSat Géant Cristor-Atlas Tiger Humax Strong Echostar Topfield Technisat Samsung Dreambox VU+ Globo Octagon Mag', proj: 'Epson BenQ Acer Optoma ViewSonic', audio: 'Samsung LG Sony Yamaha JBL Bose Philips', dvd: 'LG Samsung Sony Philips Panasonic', fan: '', light: '' };
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s-]/g, '');

  class Catalog {
    constructor(db) { this.db = db; }
    brands(type) {
      const n = new Map();
      const src = type === 'ac' ? AC.map(a => ({ b: a.b, w: 1 })) : this.db[type];
      for (const r of src) for (const b of r.b) n.set(b, (n.get(b) || 0) + r.w);
      return [...n].sort((a, b) => a[0].localeCompare(b[0])).map(x => x[0]);
    }
    /** طابور البحث: كل كود تشغيل مرة واحدة مع الريموتات التي تحمله، والأرجح أولاً */
    queue(type, brand, key = 'power') {
      const b = brand && norm(brand);
      if (type === 'ac') return AC.filter(a => !b || a.b.some(x => norm(x) === b)).map(ac => ({ ac, brands: ac.b }));
      const first = (FIRST[type] || '').split(' ').map(norm), by = new Map();
      for (const r of this.db[type]) {
        if (b && !r.b.some(x => norm(x) === b)) continue;
        const code = key === 'power' ? powerOf(r.k) : r.k[key]; if (!code) continue;
        const e = by.get(code) || by.set(code, { code, remotes: [], w: 0, brands: [] }).get(code);
        e.remotes.push(r); e.w += r.w;
        for (const x of r.b) { if (!e.brands.includes(x)) e.brands.push(x); const i = first.indexOf(norm(x)); if (i >= 0) e.w += 8 * (1 - i / first.length); }
      }
      const q = [...by.values()].sort((x, y) => y.w - x.w);
      for (const e of q) e.remotes.sort((x, y) => score(y, b) - score(x, b));
      return q;
    }
  }
  const score = (r, b) => (b && r.b.some(x => norm(x) === b) ? 100 : 0) + Object.keys(r.k).length + Math.min(r.w, 20);

  /* ---------- محرك البحث ---------- */
  /**
   * يرسل الطابور واحداً واحداً. إن وُجدت أذن فهي التي تكتشف الاستجابة ثم يُتحقق بإعادة الإرسال،
   * وإلا يضغط المستخدم «استجاب» فنعود إلى آخر ما أُرسل لأن رد فعل الإنسان يتأخر.
   * env: { send(item), sleep(ms), ear?: { arm(), heard(): Promise<bool> } }
   */
  class Scanner {
    constructor(queue, env, on = {}) { Object.assign(this, { queue, env, on, i: 0, state: 'idle', found: null, suspects: [] }); }
    async run() {
      this.state = 'run'; const me = this.token = {};
      while (this.state === 'run' && this.i < this.queue.length) {
        const item = this.queue[this.i++];
        this.on.step?.(item, this.i, this.queue.length);
        const heard = await this.fire(item);
        if (this.token !== me || this.state !== 'run') return;
        if (heard && await this.verify(me)) return;
      }
      if (this.token === me && this.state === 'run') { this.state = 'end'; this.on.end?.(); }
    }
    async fire(item) {
      if (!this.env.ear) { await this.env.send(item); await this.env.sleep(this.env.gap ?? 320); return false; }
      await this.env.ear.arm(); await this.env.send(item);
      return this.env.ear.heard();
    }
    // الصوت وحده قد يكون صدفة: لا يُقبل كود إلا إذا استجاب الجهاز له مرتين متتاليتين
    async verify(me) {
      this.on.verify?.();
      for (const item of this.queue.slice(Math.max(0, this.i - 2), this.i).reverse()) {
        let ok = true;
        for (let n = 0; n < 2 && ok; n++) {
          if (this.env.ear.quiet) ok = await this.env.ear.quiet(); else await this.env.sleep(500);
          if (this.token !== me) return true;
          ok = ok && await this.fire(item);
        }
        if (this.token !== me) return true;
        if (ok) { this.accept(item); return true; }
      }
      this.on.resume?.();
      return false;
    }
    pause() { if (this.state === 'run') { this.state = 'pause'; this.token = null; } }
    /** ضغط المستخدم «استجاب»: المشتبه بهم من الأحدث إلى الأقدم */
    responded() { this.pause(); this.suspects = this.queue.slice(Math.max(0, this.i - 5), this.i).reverse(); return this.suspects; }
    accept(item) { this.state = 'found'; this.token = null; this.found = item; this.on.found?.(item); }
    resume() { return this.run(); }
    stop() { this.state = 'stop'; this.token = null; }
  }

  /* ---------- الأذن ---------- */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len;
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k), s = Math.sin(a * k);
        for (let i = k; i < n; i += len) { const j = i + len / 2, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
      }
    }
  }
  /** تستقبل عينات الميكروفون وتعرف شيئين: صفارة المكيف القصيرة، وانقطاع صوت التلفاز */
  class Ear {
    constructor(rate) { this.rate = rate; this.N = 1024; this.buf = new Float32Array(this.N); this.n = 0; this.t = 0; this.floor = 1e-7; this.run = 0; this.bin = -9; this.beeps = []; this.level = []; }
    push(x) { for (const v of x) { this.buf[this.n++] = v; if (this.n === this.N) { this.n = 0; this.frame(); } } }
    frame() {
      const N = this.N, re = new Float64Array(N), im = new Float64Array(N); let e = 0;
      for (let i = 0; i < N; i++) { const v = this.buf[i]; e += v * v; re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); }
      fft(re, im); this.t += N / this.rate;
      const hz = this.rate / N, lo = Math.round(1400 / hz), hi = Math.round(6000 / hz), end = Math.round(8000 / hz);
      let tot = 0, best = 0, bi = -1;
      for (let i = Math.round(200 / hz); i < end; i++) { const p = (re[i] ** 2 + im[i] ** 2) / (N * N); tot += p; if (i >= lo && i <= hi && p > best) { best = p; bi = i; } }
      let peak = 0; for (let i = bi - 2; i <= bi + 2; i++) peak += (re[i] ** 2 + im[i] ** 2) / (N * N);
      const tonal = peak > 0.55 * tot && peak > 12 * this.floor;
      if (tonal && Math.abs(bi - this.bin) <= 1) this.run++; else { this.close(); this.run = tonal ? 1 : 0; }
      this.bin = tonal ? bi : -9;
      // أرضية الضجيج تتبع الهدوء سريعاً والضجيج ببطء، ولا تتعلم من الصفارة نفسها
      if (!tonal) this.floor += (Math.max(tot, 1e-9) - this.floor) * (tot < this.floor ? 0.3 : 0.05);
      this.level.push([this.t, e / N]); if (this.level.length > 400) this.level.shift();
    }
    // الصفارة قصيرة: نغمة ممتدة من برنامج أو موسيقى لا تُحسب
    close() { const d = this.run * this.N / this.rate; if (this.run >= 2 && d < 0.9) this.beeps.push(this.t - d - this.N / this.rate); this.run = 0; }
    beepSince(t) { return this.beeps.find(b => b >= t - 0.03); }
    avg(a, b) { const l = this.level.filter(x => x[0] > a && x[0] <= b); return l.length ? l.reduce((s, x) => s + x[1], 0) / l.length : 0; }
    /** أعلى مستوى في المدة: الكلام فيه سكتات، فالقمة أصدق من المتوسط في الحكم على الكتم */
    peak(a, b) { return Math.max(0, ...this.level.filter(x => x[0] > a && x[0] <= b).map(x => x[1])); }
  }
  const dB = (a, b) => 10 * Math.log10((a + 1e-9) / (b + 1e-9));

  /** أذن المكيف: استجاب إن صفّر بعد الإرسال */
  const beepEar = (ear, sleep) => { let t0 = 0, lag = null; return {
    async arm() { t0 = ear.t; },
    async heard() {
      const sent = ear.t;
      for (let i = 0; i < 10; i++) {
        await sleep(100); const b = ear.beepSince(t0); if (b == null) continue;
        // الجهاز يصفّر بعد الإشارة بتأخر ثابت؛ صوت من الغرفة يأتي في أي وقت
        const same = lag == null || Math.abs(b - sent - lag) < 0.12; lag = same ? b - sent : null; return same;
      }
      lag = null; return false;
    },
    /** صمت للمقارنة: إن سُمع شيء ولم نرسل شيئاً فالصوت ليس من الجهاز */
    async quiet() { await sleep(250); const t = ear.t; await sleep(900); return ear.beepSince(t) == null; },
  }; };
  /** أذن التلفاز: كود الكتم يُسكت الصوت ثم يعيده، فالتحقق يشترط أن يتعاكس التغير كل مرة */
  const muteEar = (ear, sleep) => { let base = 0, dir = 0; return {
    async arm() { base = ear.peak(ear.t - 0.7, ear.t); },
    async heard() {
      await sleep(250); const t = ear.t; await sleep(550);
      const d = dB(ear.peak(t, ear.t), base), now = d < -11 ? -1 : d > 11 ? 1 : 0, ok = now !== 0 && now !== dir;
      dir = ok ? now : 0; return ok;
    },
  }; };

  /* ---------- الأوامر الصوتية ---------- */
  const NUM = { صفر: 0, واحد: 1, اثنين: 2, اثنان: 2, ثلاثه: 3, اربعه: 4, خمسه: 5, سته: 6, سبعه: 7, ثمانيه: 8, تسعه: 9, عشره: 10, سته_عشر: 16, سبعه_عشر: 17, ثمانيه_عشر: 18, تسعه_عشر: 19, عشرين: 20, عشرون: 20, ثلاثين: 30, ثلاثون: 30 };
  const plain = s => s.toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\p{L}\p{N}\s+-]/gu, ' ').replace(/\s+/g, ' ').trim();
  function number(s) {
    const d = s.match(/\d+/); if (d) return +d[0];
    const w = s.split(' ').map(x => x.replace(/^(ال|و|ب|ل)(?=.{3})/, '')); let v = null;
    for (let i = 0; i < w.length; i++) {
      const two = NUM[w[i] + '_' + w[i + 1]]; if (two != null) return two;
      if (w[i] === 'واحد' || NUM[w[i]] != null) v = (v || 0) + NUM[w[i]];
    }
    return v;
  }
  /** نص منطوق -> {type?, name?, act, value?} أو null */
  function parseVoice(text, devices = []) {
    const s = ' ' + plain(text) + ' ', has = re => re.test(s);
    let type = has(/مكيف|كليم|clim|تبريد|تدفئه|حراره|درجه/) ? 'ac' : has(/تلفا?ز|تليفزيون|تلفزيون|تيلي|tele|tv/) ? 'tv' : has(/ريسيفر|استقبال|ديمو|demo|رسيفر/) ? 'sat' : has(/مروحه/) ? 'fan' : has(/بروجكتور|عارض/) ? 'proj' : undefined;
    const dev = devices.find(d => d.name && s.includes(' ' + plain(d.name) + ' ')) || devices.find(d => d.name && plain(d.name).length > 2 && s.includes(plain(d.name)));
    const out = (act, value) => ({ type: dev?.type || type, id: dev?.id, act, ...(value != null && { value }) });
    const n = number(s), off = has(/ (اطفي|اطفئ|طفي|اطفء|اغلق|سكر|وقف|اوقف|eteins|off) /) || has(/اطفا/);
    if (off && has(/ (الكل|كل شي|كل شيء|جميع|كلشي) /)) return { act: 'alloff' };
    if (has(/كتم|اكتم|اسكت|صامت|muet/) ) return out('mute');
    if (off) return out('off');
    const up = has(/ (ارفع|زيد|زد|علي|اعلي|كبر|نوض) /), down = has(/ (اخفض|خفض|نقص|انقص|وطي|هبط|قلل) /);
    if (has(/صوت|volume/) && (up || down)) return out(up ? 'vol+' : 'vol-', n ?? 3);
    if (has(/قناه|chaine/)) return n != null ? out('channel', n) : out(has(/سابق|قبل/) ? 'ch-' : 'ch+');
    if (has(/تدفئه|دفي|سخن/)) return { ...out('heat', n), type: 'ac' };
    if (has(/تبريد|برد/)) return { ...out('cool', n), type: 'ac' };
    if ((type === 'ac' || dev?.type === 'ac') && n >= 16 && n <= 32) return out('temp', n);
    if ((type === 'ac' || dev?.type === 'ac') && (up || down)) return out(up ? 'temp+' : 'temp-');
    if (has(/ (شغل|افتح|حل|اشعل|شعل|allume|on) /)) return out('on');
    if (up || down) return out(up ? 'vol+' : 'vol-', n ?? 3);
    return null;
  }

  g.RemoteCore = { AC, acDefault, AcEngine, Catalog, Scanner, Ear, beepEar, muteEar, TYPES, powerOf, parseVoice, norm, dB, encode: IrCodec.encode };
  if (typeof module !== 'undefined') module.exports = g.RemoteCore;
})(typeof window !== 'undefined' ? window : globalThis);
