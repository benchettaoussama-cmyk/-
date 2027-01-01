'use strict';
(async () => {
  const C = window.RemoteCore, $ = id => document.getElementById(id), view = $('view');
  const info = window.NATIVE ? JSON.parse(NATIVE.info()) : { ir: false, model: 'المتصفح' };
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- الجسر إلى أندرويد ---------- */
  const calls = new Map(); let seq = 0;
  window.__done = (id, ok, val) => { const c = calls.get(id); if (!c) return; calls.delete(id); ok ? c[0](val) : c[1](new Error(val)); };
  const native = (method, ...args) => new Promise((a, b) => {
    if (!window.NATIVE) return b(new Error('هذه الميزة تعمل داخل تطبيق الهاتف'));
    const id = 'c' + ++seq; calls.set(id, [a, b]); NATIVE[method](id, ...args);
  });

  /* ---------- أدوات الواجهة ---------- */
  const I = {
    power: 'M12 3v8M6.5 6.5a8 8 0 1 0 11 0', tv: 'M3 5h18v12H3zM8 21h8', ac: 'M3 4h18v8H3zM6 9h12M7 16c0 2-1 2-1 4M12 16v4M17 16c0 2 1 2 1 4', sat: 'M3 14h18v6H3zM7 17h.01M11 17h6M12 14V9M8 6a5.5 5.5 0 0 1 8 0M12 9h.01', proj: 'M3 8h18v9H3zM15 12.5m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M6 12h3M6 20v-3M18 20v-3', audio: 'M6 3h12v18H6zM12 15m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 7h.01', dvd: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0', fan: 'M12 12c0-5 1-8 4-8s3 5-4 8M12 12c4 3 6 5 4.500 7.500S11 20 12 12M12 12c-4.500 2-8 2-8.500-1S8 7 12 12', light: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.7-1 1.300-1 2H9c0-.7-.3-1.300-1-2',
    mic: 'M9 4a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3', back: 'M9 6l-6 6 6 6M3 12h18', more: 'M5 11.5v1M12 11.5v1M19 11.5v1', mute: 'M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', ret: 'M9 14l-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-3', menu: 'M4 6h16M4 12h16M4 18h16', input: 'M9 4H4v16h5M20 12H9M13 8l-4 4 4 4', info: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 11v5M12 8h.01', guide: 'M4 5h16v14H4zM4 10h16M10 10v9',
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', play: 'M7 4l13 8-13 8z', pause: 'M8 5v14M16 5v14', stop: 'M6 6h12v12H6z', rew: 'M11 6l-8 6 8 6zM21 6l-8 6 8 6z', ff: 'M13 6l8 6-8 6zM3 6l8 6-8 6z', wifi: 'M3 9a13 13 0 0 1 18 0M6.500 12.500a8 8 0 0 1 11 0M10 16a3 3 0 0 1 4 0M12 19h.01',
  };
  const svg = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', I[n]); s.append(p); return s; };
  /** h('button.k', {onclick}, 'نص', عقدة...) */
  function h(tag, props, ...kids) {
    const [t, ...cls] = tag.split('.'), e = document.createElement(t); if (cls.length) e.className = cls.join(' ');
    if (t === 'button') e.type = 'button';
    for (const [k, v] of Object.entries(props || {})) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
    e.append(...kids.flat().filter(x => x != null && x !== false)); return e;
  }
  const add = (...k) => view.append(...k.flat().filter(x => x));
  let toastT; const toast = m => { if (!m) return; const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); };
  const deg = t => '\u2066' + t + '°\u2069'; // الدرجة بعد الرقم داخل السطر العربي
  const stack = [];
  let leave = null; // تنظيف الشاشة الحالية قبل مغادرتها
  const draw = () => { leave?.(); leave = null; window.NATIVE?.volumeKeys(false); window.__vol = null; closeSheet(); view.className = ''; view.replaceChildren(); scrollTo(0, 0); const [f, ...a] = stack.at(-1); f(...a); };
  const go = (f, ...a) => { stack.push([f, ...a]); draw(); };
  const swap = (f, ...a) => { stack.length = 1; stack.push([f, ...a]); draw(); };
  const back = () => { if (!$('sheet').hidden) { closeSheet(); return true; } if (stack.length < 2) return false; stack.pop(); draw(); return true; };
  window.__back = back;
  let sheetClosed = null;
  const closeSheet = () => { $('sheet').hidden = true; const f = sheetClosed; sheetClosed = null; f?.(); };
  const sheet = (...kids) => { closeSheet(); $('sheet').replaceChildren(h('div', { role: 'dialog' }, ...kids)); $('sheet').hidden = false; };
  $('sheet').onclick = e => { if (e.target === $('sheet')) closeSheet(); };
  const top = (title, ...tools) => h('header.in', null, h('button.ico.flip', { onclick: back, ariaLabel: 'رجوع' }, svg('back')), h('h1', { dir: 'auto' }, title), ...tools);

  /* ---------- شريط النبضات: يرسم الإشارة الحقيقية المرسلة ---------- */
  function bars(cv, p, alpha = 1, grow = 1) {
    const d = Math.min(2, devicePixelRatio || 1), w = cv.width = cv.clientWidth * d, ht = cv.height = cv.clientHeight * d, x = cv.getContext('2d');
    let n = 0, t = 0; while (n < p.length && (n % 2 === 0 || p[n] < 20000)) t += p[n++]; // الإطار الأول وحده
    x.fillStyle = getComputedStyle(view).getPropertyValue('--tone') || '#ff5b3a'; x.globalAlpha = alpha; let at = 0; const s = w / Math.max(t, 1);
    for (let i = 0; i < n; i++) { if (i % 2 === 0) { const hh = ht * grow; x.fillRect(at, (ht - hh) / 2, Math.max(d, p[i] * s), hh); } at += p[i] * s; }
  }
  let fade; const pulse = p => { const cv = $('pulse'); let a = 1; cancelAnimationFrame(fade); const f = () => { bars(cv, p, a); a -= 0.035; if (a > 0) fade = requestAnimationFrame(f); else cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); }; f(); };

  /* ---------- البيانات ---------- */
  const KEY = 'remote.v1';
  let devices = []; try { devices = JSON.parse(localStorage.getItem(KEY)) || []; } catch { }
  const save = () => localStorage.setItem(KEY, JSON.stringify(devices));
  const [db, ac] = await Promise.all([fetch('db.json').then(r => r.json()), IrCore().then(m => new C.AcEngine(m))]);
  const cat = new C.Catalog(db);

  /* ---------- الإرسال ---------- */
  const emit = s => { pulse(s.p); return native('ir', s.f, s.p.join()); };
  let acT; const acPending = new Map();
  /** يجمع الضغطات المتتالية على المكيف في إرسال واحد */
  function acApply(d, change, now) {
    d.next = { ...(d.next || d.state), ...change };
    acPending.set(d.id, d); clearTimeout(acT); const f = () => { for (const x of acPending.values()) acFlush(x); acPending.clear(); };
    if (now) f(); else acT = setTimeout(f, 320);
  }
  async function acFlush(d) {
    const next = d.next, prev = d.state; if (!next) return; d.next = null;
    if (JSON.stringify(next) === JSON.stringify(prev)) return;
    try { const s = ac.encode(d.ac, next, prev); d.state = next; save(); await emit(s); } catch (e) { d.state = prev; save(); toast(e.message); d.refresh?.(); }
  }
  const has = (d, k) => d.via === 'net' ? (d.cfg.driver !== 'dlna' || /^(vol[+-]|mute|play|pause|stop)$/.test(k)) : !!d.k[k];
  async function press(d, k, same) {
    if (!same) window.NATIVE?.tick();
    try {
      if (d.via === 'net') return await native('key', d.id, k);
      const code = k.startsWith('x:') ? d.k.x[k.slice(2)] : d.k[k]; if (!code) throw new Error('هذا الزر غير موجود في الريموت');
      if (!same) d.t = (d.t || 0) ^ 1; // بروتوكولا RC5 وRC6 يميزان الضغطة الجديدة من المطوّلة بهذا البت
      await emit(C.encode(code, d.t, k.startsWith('power') ? 1 : 0)); // إطار ثانٍ للتشغيل: النائم قد يفوته الأول
    } catch (e) { toast(netError(e)); throw e; }
  }
  const netError = e => e.message === 'needcode' ? 'انتهى الاقتران. احذف الجهاز وأضفه من جديد' : e.message;
  const powerKey = (d, on) => d.via === 'net' ? (on === false ? 'power_off' : 'power') : on === false && d.k.power_off ? 'power_off' : on && d.k.power_on ? 'power_on' : d.k.power ? 'power' : d.k.power_off ? 'power_off' : 'power_on';
  async function togglePower(d, on) {
    if (d.type === 'ac') { const s = d.next || d.state; acApply(d, { power: on ?? !s.power }, true); return; }
    await press(d, powerKey(d, on)); d.on = on ?? !d.on; save();
  }
  /** زر يعيد الإرسال ما دام مضغوطاً */
  function key(d, k, cls, label, ...kids) {
    const b = h('button' + cls, { ariaLabel: label, disabled: k.startsWith('x:') ? false : !has(d, k) }, ...kids); let held = false;
    const rep = /^(vol|ch)[+-]$|^(up|down|left|right|rew|ff)$/.test(k);
    b.onpointerdown = async e => {
      if (b.disabled || e.button) return; e.preventDefault(); if (held) return; held = true; b.classList.add('hit');
      try { await press(d, k); if (!rep) return; await wait(380); while (held) { await press(d, k, true); await wait(d.via === 'net' ? 140 : 70); } } catch { held = false; }
    };
    b.onpointerup = b.onpointercancel = b.onpointerleave = () => { held = false; b.classList.remove('hit'); };
    b.onclick = e => { if (e.detail === 0) press(d, k).catch(() => {}); }; // لوحة المفاتيح وقارئ الشاشة
    return b;
  }

  /* ---------- الرئيسية ---------- */
  function home() {
    add(h('header', null, h('h1', null, devices.length ? 'أجهزتي' : 'المتحكّم'),
      devices.length > 0 && h('button.ico', { onclick: listen, ariaLabel: 'أمر صوتي' }, svg('mic')), h('button.ico', { onclick: about, ariaLabel: 'المزيد' }, svg('more'))));
    if (!devices.length) {
      add(h('div.empty', null, h('h1', null, 'هاتفك الآن هو كل الريموتات'),
        h('p', null, 'وجّهه نحو التلفاز أو المكيف أو جهاز الاستقبال. سيجرّب الإشارات واحدة واحدة حتى يستجيب الجهاز، ثم يحفظه لك.')), noIr(), h('button.main', { onclick: () => go(choose) }, 'ابحث عن جهاز'));
      return;
    }
    for (const d of devices) {
      const s = d.type === 'ac' && d.state;
      const sub = s ? (s.power ? MODES[s.mode][0] + ' ' + deg(s.temp) : 'مطفأ') : C.TYPES[d.type] + (d.via === 'net' ? ' على الواي فاي' : '');
      const small = h('small', null, sub), pw = h('button.k.pow', { ariaLabel: 'تشغيل أو إطفاء ' + d.name }, svg('power'));
      const quick = d.type === 'ac' ? null : has(d, 'mute') && key(d, 'mute', '.k', 'كتم ' + d.name, svg('mute'));
      pw.classList.toggle('on', !!(s && s.power));
      pw.onclick = async () => { await togglePower(d).catch(() => {}); if (d.type === 'ac') draw(); };
      add(h('div.dev', null, h('button.open', { onclick: () => go(remote, d) }, svg(d.type), h('span', null, h('b', null, d.name), small)), quick, pw));
    }
    add(h('div.push'), devices.length > 1 && h('button.quiet', { onclick: allOff }, 'أطفئ ما شغّلته'), h('button.main', { onclick: () => go(choose) }, 'أضف جهازاً'));
  }
  const noIr = () => !info.ir && h('div.note', null, h('b', null, 'هاتفك بلا باعث أشعة تحت الحمراء'), 'ستتحكم بالتلفازات الذكية عبر الواي فاي. المكيفات والأجهزة العادية تحتاج هاتفاً فيه باعث، مثل معظم هواتف Xiaomi وRedmi وPoco.');
  async function allOff() {
    const on = devices.filter(d => d.type === 'ac' ? d.state.power : d.on);
    if (!on.length) return toast('لا يوجد جهاز شغّلته من هنا');
    for (const d of on) { await togglePower(d, false).catch(() => {}); await wait(500); }
    toast('أُرسل الإطفاء إلى ' + on.map(d => d.name).join('، ')); draw();
  }
  function about() {
    sheet(h('h2', null, 'عن المتحكّم'), h('p', null, `في الذاكرة ${Object.values(db).reduce((s, l) => s + l.length, 0)} ريموتاً و${C.AC.length} نوع مكيف، وكلها تعمل دون إنترنت. لا يرسل التطبيق شيئاً خارج بيتك.`),
      h('p', null, 'الأكواد من مشروع Flipper-IRDB ومنه irdb (Simon Peter ومساهمون). إشارات المكيفات من مكتبة IRremoteESP8266 برخصة LGPL 2.1. الخط IBM Plex Sans Arabic برخصة OFL.'), h('button.quiet', { onclick: closeSheet }, 'إغلاق'));
  }

  /* ---------- إضافة جهاز ---------- */
  function choose() {
    add(top('ما الجهاز؟'), h('div.types', null, ...Object.entries(C.TYPES).map(([t, n]) => h('button', { onclick: () => go(setup, t), disabled: !info.ir }, svg(t), n))), noIr());
    const st = h('small', null, 'يبحث…'), list = h('div.list'), seen = new Set(); let alive = true; leave = () => { alive = false; window.__found = null; };
    add(h('div.sect', null, h('h2', null, 'على الواي فاي'), st), list);
    window.__found = f => {
      if (!alive || seen.has(f.driver + f.ip)) return; seen.add(f.driver + f.ip);
      const old = devices.find(d => d.via === 'net' && d.cfg.driver === f.driver && (d.cfg.ip === f.ip || f.mac && d.cfg.mac === f.mac));
      if (old && old.cfg.ip !== f.ip) { old.cfg.ip = f.ip; save(); } // غيّر الراوتر عنوانه
      list.append(h('button', { onclick: () => old ? go(remote, old) : link(f) }, svg(f.type), h('span', null, f.name, h('small', null, old ? 'مضاف من قبل' : f.driver === 'dlna' ? 'الصوت والتشغيل فقط' : f.driver === 'adb' ? 'طريق بديل (ADB) · ' + f.ip : f.ip))));
    };
    native('discover').then(on => { if (alive) st.textContent = on ? (seen.size ? 'انتهى البحث' : 'لم يُعثر على جهاز ذكي') : 'الهاتف غير متصل بالواي فاي'; }, e => { if (alive) st.textContent = e.message; });
  }
  /** اقتران بجهاز شبكة ثم حفظه */
  async function link(f, old) {
    const id = 'n' + Date.now().toString(36); let cfg = { ...f }, open = true;
    const cancel = () => { open = false; window.NATIVE?.drop(id); };
    sheet(h('h2', null, 'الاتصال بـ ' + f.name), h('p', null, 'إن ظهرت رسالة على شاشة التلفاز فاختر «سماح».'), h('button.quiet', { onclick: closeSheet }, 'إلغاء')); sheetClosed = cancel;
    const done = c => {
      if (!open) return; sheetClosed = null; closeSheet();
      if (old) { window.NATIVE?.drop(old.id); old.id = id; old.cfg = c; save(); toast('تم. جرّب الأزرار الآن'); return swap(remote, old, true); }
      const d = { id, via: 'net', type: f.type, name: c.model && /^Android( TV)?$/.test(f.name) ? c.model : f.name, cfg: c }; devices.push(d); save(); toast('أُضيف ' + d.name); swap(remote, d, true);
    };
    try { done(await native('connect', id, JSON.stringify(cfg))); } catch (e) {
      if (!open) return;
      if (e.message !== 'needcode') { closeSheet(); return toast(e.message); }
      const inp = h('input.code', { type: 'text', maxLength: 6, autocomplete: 'off', ariaLabel: 'الرمز الظاهر على التلفاز' }), ok = h('button.main', null, 'اقتران'), err = h('p');
      ok.onclick = async () => { ok.disabled = true; err.textContent = 'يتحقق…'; try { done(await native('pair', id, inp.value)); } catch (x) { err.textContent = x.message; ok.disabled = false; } };
      sheetClosed = null; sheet(h('h2', null, 'اكتب الرمز الظاهر على التلفاز'), inp, err, ok); sheetClosed = cancel; inp.focus();
    }
  }
  function brandSheet(type, on) {
    const AR = 'سامسونج=Samsung ال_جي=LG سوني=Sony فيليبس=Philips باناسونيك=Panasonic توشيبا=Toshiba هيسنس=Hisense هايسنس=Hisense هاير=Haier شارب=Sharp شاومي=Xiaomi جري=Gree ميديا=Midea دايكن=Daikin كاريير=Carrier ستارسات=StarSat جيون=Géant تايجر=Tiger كريستور=Cristor هيوماكس=Humax ديمبوكس=Dreambox'.split(' ').map(x => x.replace('_', '').split('='));
    const all = cat.brands(type), list = h('div.list'), inp = h('input', { type: 'search', placeholder: 'ابحث عن ماركة', ariaLabel: 'ابحث عن ماركة' });
    const fill = () => { let q = C.norm(inp.value); const ar = q.length > 1 && AR.find(x => x[0].startsWith(q)); if (ar) q = C.norm(ar[1]); const hit = all.filter(b => C.norm(b).includes(q)).slice(0, 80); list.replaceChildren(!hit.length ? h('p', null, 'الاسم غير موجود، لكن كثيراً من الماركات المحلية تستعمل إشارات مصانع معروفة.') : '', !q || !hit.length ? h('button', { onclick: () => { closeSheet(); on(null); } }, 'لا أعرفها، جرّب الكل') : '', ...hit.map(b => h('button', { onclick: () => { closeSheet(); on(b); } }, b))); };
    inp.oninput = fill; fill(); sheet(h('h2', null, 'الماركة'), inp, list);
  }
  const EAR = {
    ac: ['يسمع صفارة المكيف', 'يرسل التشغيل ويسمع الصفارة التي يصدرها المكيف حين يستقبل إشارة صحيحة. اقترب منه واخفض الضجيج.'],
    tv: ['يسمع صوت التلفاز', 'شغّل قناة فيها صوت مسموع. يرسل الهاتف أمر الكتم حتى ينقطع الصوت، فيعرف الريموت وحده.'],
  };
  function setup(type, brand = null) {
    let auto = type === 'ac'; const ear = EAR[type] || (type === 'sat' || type === 'audio' ? EAR.tv : null);
    add(top(C.TYPES[type]));
    const pick = h('button.pick', { onclick: () => brandSheet(type, b => { brand = b; show(); }) }), seg = h('div.seg', { role: 'group' }), how = h('p');
    const show = () => {
      pick.replaceChildren(h('span', null, h('small', null, 'الماركة'), h('b', null, brand || 'لا أعرفها، جرّب الكل')), svg('down'));
      seg.replaceChildren(...[[true, 'الهاتف ' + (ear || [''])[0]], [false, 'أنا أضغط حين يستجيب']].map(([v, t]) => h('button', { ariaPressed: String(auto === v), onclick: () => { auto = v; show(); } }, t)));
      how.textContent = auto && ear ? ear[1] : type === 'ac' ? 'اترك المكيف مطفأ. حين تراه يعمل اضغط «استجاب».' : 'اترك الجهاز يعمل. حين تراه ينطفئ اضغط «استجاب».';
    };
    show(); add(pick, ear && h('h2', null, 'من يكتشف الاستجابة؟'), ear && seg, how,
      h('div.push'), h('p.note', null, h('b', null, 'وجّه أعلى الهاتف نحو الجهاز'), 'على بعد متر إلى ثلاثة أمتار، ولا تغطِّ حافته العليا بيدك.'), h('button.main', { onclick: () => go(scan, type, brand, auto && !!ear) }, 'ابدأ البحث'));
  }

  /** ميكروفون الهاتف -> أذن. لا يُحفظ أي صوت */
  async function openEar() {
    const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = new AudioContext(); await ctx.resume();
    const ear = new C.Ear(ctx.sampleRate), src = ctx.createMediaStreamSource(media), node = ctx.createScriptProcessor(1024, 1, 1);
    node.onaudioprocess = e => ear.push(e.inputBuffer.getChannelData(0)); src.connect(node); node.connect(ctx.destination);
    ear.stop = () => { media.getTracks().forEach(t => t.stop()); ctx.close(); }; return ear;
  }

  function scan(type, brand, auto) {
    const byMute = auto && type !== 'ac', q = cat.queue(type, brand, byMute ? 'mute' : 'power');
    const cv = h('canvas'), name = h('b', null, 'يستعد…'), cnt = h('span'), bar = h('i'), yes = h('button.main.yes', { onclick: () => hit() }, 'استجاب!'), pause = h('button.quiet', { onclick: () => toggle() }, 'توقف مؤقتاً');
    add(top(brand || C.TYPES[type]), h('div.stage', null, cv, h('div.who', null, name, cnt), h('div.bar', null, bar)), yes, pause);
    if (!q.length) { name.textContent = 'لا أكواد لهذه الماركة'; yes.hidden = pause.hidden = true; return; }
    const sig = it => it.ac ? ac.encode(it.ac, { ...C.acDefault(), power: true }, C.acDefault()) : C.encode(it.code, it.t = (it.t || 0) ^ 1, 1);
    const send = async it => { const s = sig(it); bars(cv, s.p); await native('ir', s.f, s.p.join()); };
    let ear = null, sc, gone = false; leave = () => { gone = true; sc?.stop(); ear?.stop(); window.__pause = null; };
    const label = it => it.brands.slice(0, 2).join('، ');
    const step = (it, i, n) => { name.textContent = label(it); cnt.textContent = `${i} من ${n}`; bar.style.transform = `scaleX(${i / n})`; };
    const fail = e => { sc?.pause(); pause.textContent = 'أكمل البحث'; toast(e.message); };
    const start = () => sc.run().catch(fail);
    const toggle = () => { if (sc.state === 'run') { sc.pause(); pause.textContent = 'أكمل البحث'; } else { pause.textContent = 'توقف مؤقتاً'; start(); } };
    const found = async it => {
      if (byMute) { await wait(300); await send(it).catch(() => {}); } // البحث انتهى والصوت مكتوم، فنعيده
      if (!gone) swap(finish, type, it, brand);
    };
    const hit = () => {
      if (!sc || !sc.i) return; window.NATIVE?.tick(); const list = sc.responded(); let i = 0;
      pause.textContent = 'أكمل البحث';
      const ask = async () => {
        if (i >= list.length) { closeSheet(); return toast('أكمل البحث واضغط فور استجابة الجهاز'); }
        const it = list[i], t = h('h2', null, i ? 'والآن، هل استجاب؟' : 'أرسلتها مرة ثانية. هل استجاب؟');
        sheet(t, h('p', null, label(it)), h('div.row', null, h('button.main', { onclick: () => { sheetClosed = null; closeSheet(); sc.accept(it); } }, 'نعم'), h('button.quiet', { onclick: () => { i++; ask(); } }, 'لا')), h('button.quiet', { onclick: () => send(it).catch(fail) }, 'أعد الإرسال'));
        await wait(350); await send(it).catch(fail);
      };
      ask();
    };
    window.__pause = () => { if (sc?.state === 'run') toggle(); };
    (async () => {
      if (auto) try { ear = await openEar(); if (gone) return ear.stop(); cnt.textContent = 'يقيس ضجيج الغرفة'; await wait(900); } catch { toast('لم يُسمح بالميكروفون، فاضغط «استجاب» بنفسك'); }
      if (gone) return;
      if (ear && byMute && ear.peak(ear.t - 0.8, ear.t) < 2e-7) toast('لا أسمع صوتاً. ارفع صوت الجهاز قليلاً');
      sc = new C.Scanner(byMute && !ear ? cat.queue(type, brand) : q, { send, sleep: wait, gap: type === 'ac' ? 750 : 260, ear: ear && (byMute ? C.muteEar(ear, wait) : C.beepEar(ear, wait)) }, {
        step, found, verify: () => { name.textContent = 'سمعته! يتأكد…'; }, resume: () => {},
        end: () => { name.textContent = 'انتهت الإشارات دون استجابة'; cnt.textContent = ''; pause.textContent = 'ابدأ من جديد'; pause.onclick = () => draw(); toast('اقترب أكثر وجرّب مرة ثانية، أو اختر الماركة'); },
      });
      start();
    })();
  }

  function finish(type, it, brand) {
    const b = brand && it.brands.some(x => C.norm(x) === C.norm(brand)) ? brand : it.brands[0];
    const inp = h('input', { type: 'text', value: C.TYPES[type] + (b ? ' ' + b : ''), maxLength: 40, ariaLabel: 'اسم الجهاز' });
    const ok = () => {
      const d = { id: 'd' + Date.now().toString(36), via: 'ir', type, name: inp.value.trim() || C.TYPES[type], brand: b };
      if (type === 'ac') { d.ac = { p: it.ac.p, m: it.ac.m }; d.state = { ...C.acDefault(), power: true }; } else { d.k = it.remotes[0].k; d.alts = it.remotes.slice(0, 24).map(r => r.k); d.alt = 0; d.on = true; }
      devices.push(d); save(); swap(remote, d);
    };
    add(top('وجدته'), h('div.empty', null, h('h1', null, 'استجاب الجهاز'), h('p', null, 'سمِّه باسم سهل لتناديه بالصوت، مثل «مكيف الصالون».'), inp), h('button.main', { onclick: ok }, 'احفظ وافتح الريموت'));
  }

  /* ---------- الريموت ---------- */
  function remote(d, linked) {
    add(top(d.name, h('button.ico', { onclick: () => options(d), ariaLabel: 'خيارات' }, svg('more'))));
    if (d.type === 'ac') return climate(d);
    if (d.via === 'net' && !linked) native('connect', d.id, JSON.stringify(d.cfg)).then(c => { d.cfg = c; save(); }, e => toast(netError(e)));
    const any = (...k) => k.some(x => has(d, x)), K = (k, label, icon, cls = '.k') => key(d, k, cls, label, icon && I[icon] ? svg(icon) : icon || label);
    const grid = d.type !== 'fan' && d.type !== 'light';
    const pw = h('button.k.pow', { ariaLabel: 'تشغيل أو إطفاء', onclick: () => togglePower(d).catch(() => {}) }, svg('power'));
    if (grid || any('power', 'power_on', 'power_off')) add(h('div.pad', null, pw, grid && K('input', 'المصدر', 'input'), grid && K('mute', 'كتم', 'mute'), grid && K('home', 'الرئيسية', 'home')));
    if (grid) {
      const rock = (a, b, t) => h('div.rock', null, key(d, a, '', t + ' زيادة', '+'), h('span', null, t), key(d, b, '', t + ' إنقاص', '−'));
      add(h('div.nav', null, rock('vol+', 'vol-', 'صوت'),
        h('div.dpad', null, key(d, 'up', '', 'أعلى', svg('up')), key(d, 'right', '', 'يمين', svg('right')), key(d, 'left', '', 'يسار', svg('left')), key(d, 'down', '', 'أسفل', svg('down')), key(d, 'ok', '.ok', 'موافق', h('span', null, 'OK'))), rock('ch+', 'ch-', 'قناة')));
      add(h('div.pad', null, K('back', 'رجوع', 'ret'), K('menu', 'القائمة', 'menu'), K('guide', 'الدليل', 'guide'), K('info', 'معلومات', 'info')));
      if (any('play', 'pause', 'stop')) add(h('div.media', null, K('rew', 'ترجيع', 'rew'), K('play', 'تشغيل', 'play'), K('pause', 'توقف مؤقت', 'pause'), K('stop', 'إيقاف', 'stop'), K('ff', 'تقديم', 'ff')));
      if (any('1', '5', '0')) add(h('div.num', null, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => K(String(n), String(n))), K('last', 'السابقة', 'السابقة'), K('0', '0'), K('exit', 'خروج', 'خروج')));
      if (any('red', 'green', 'yellow', 'blue')) add(h('div.cols', null, ...[['red', 'أحمر', '#e5484d'], ['green', 'أخضر', '#4caf6a'], ['yellow', 'أصفر', '#f2c744'], ['blue', 'أزرق', '#4a86e8']].map(([k, n, c]) => key(d, k, '', n, h('i', { style: 'background:' + c })))));
    }
    const MORE = { youtube: 'YouTube', netflix: 'Netflix', list: 'القنوات', fav: 'المفضلة', radio: 'راديو', sub: 'الترجمة', audio: 'لغة الصوت', text: 'تيليتكست', aspect: 'حجم الصورة', sleep: 'مؤقت النوم', timer: 'مؤقت', rec: 'تسجيل', prev: 'السابق', next: 'التالي', eject: 'إخراج', freeze: 'تجميد', hdmi1: 'HDMI 1', hdmi2: 'HDMI 2', usb: 'USB', power_on: 'تشغيل', power_off: 'إطفاء' };
    const NET = { androidtv: 'youtube netflix sub audio', adb: 'youtube netflix sub audio', samsung: 'youtube netflix list sub aspect sleep', webos: 'youtube netflix list sub aspect', roku: 'youtube netflix', enigma2: 'list radio sub audio text rec' };
    if (!grid) Object.assign(MORE, { 'vol+': 'أقوى +', 'vol-': 'أضعف −', mute: 'كتم', up: 'أعلى', down: 'أسفل', left: 'يسار', right: 'يمين', ok: 'موافق', menu: 'القائمة', red: 'أحمر', green: 'أخضر', blue: 'أزرق', yellow: 'أصفر', play: 'تشغيل', pause: 'توقف', stop: 'إيقاف', input: 'المصدر', back: 'رجوع', home: 'الرئيسية', info: 'معلومات', ...Object.fromEntries([...'0123456789'].map(n => [n, n])) });
    const more = (d.via === 'net' ? (NET[d.cfg.driver] || '').split(' ').filter(Boolean) : Object.keys(MORE).filter(k => d.k[k])).map(k => key(d, k, '.k', MORE[k], MORE[k]));
    const extra = Object.keys(d.k?.x || {}).map(n => key(d, 'x:' + n, '.k', n, h('bdi', null, n)));
    if (more.length + extra.length) add(h('div.x', null, ...more, ...extra));
    if (any('vol+')) { let busy = false; window.NATIVE?.volumeKeys(true); window.__vol = async n => { if (busy) return; busy = true; await press(d, n > 0 ? 'vol+' : 'vol-').catch(() => {}); busy = false; }; }
  }
  function options(d) {
    const inp = h('input', { type: 'text', value: d.name, maxLength: 40, ariaLabel: 'اسم الجهاز' }); let sure = false;
    const del = h('button.quiet', null, 'احذف الجهاز');
    del.onclick = () => { if (!sure) { sure = true; del.textContent = 'اضغط مرة ثانية للحذف'; return; } window.NATIVE?.drop(d.id); if (d.off) native('timer', d.id, 0, 38000, '').catch(() => {}); devices = devices.filter(x => x !== d); save(); sheetClosed = null; stack.length = 1; draw(); };
    const alts = d.alts?.length > 1 && h('button.quiet', { onclick: () => { d.alt = (d.alt + 1) % d.alts.length; d.k = d.alts[d.alt]; save(); draw(); toast(`النموذج ${d.alt + 1} من ${d.alts.length}`); } }, `أزرار لا تعمل؟ جرّب نموذجاً آخر (${d.alt + 1} من ${d.alts.length})`);
    const fix = d.type === 'ac' && h('button.quiet', { onclick: () => { d.state = { ...d.state, power: !d.state.power }; save(); draw(); } }, d.state.power ? 'المكيف مطفأ فعلاً؟ صحّح الحالة' : 'المكيف يعمل فعلاً؟ صحّح الحالة');
    const st = d.via === 'net' && h('p', { dir: 'auto' }, d.cfg.ip), help = d.via === 'net' && /^(androidtv|adb)$/.test(d.cfg.driver) && h('button.quiet', { onclick: () => { closeSheet(); repair(d); } }, 'الأزرار لا تعمل؟');
    if (st) native('status', d.id).then(x => { st.textContent = d.cfg.ip + ' · ' + x; }, () => {});
    sheet(h('h2', null, 'خيارات'), inp, st, help, d.via === 'ir' && h('button.quiet', { onclick: () => timers(d) }, d.off > Date.now() ? 'مؤقت الإطفاء: ' + new Date(d.off).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }) : 'مؤقت الإطفاء'), alts, fix, del, h('button.main', { onclick: closeSheet }, 'تم'));
    sheetClosed = () => { const n = inp.value.trim(); if (n && n !== d.name) { d.name = n; save(); const t = view.querySelector('h1'); if (t) t.textContent = n; } };
  }
  /** جهاز أندرويد مقترن لكن أزراره لا تعمل */
  function repair(d) {
    const to = driver => link({ driver, ip: d.cfg.ip, name: d.name, type: d.type }, d);
    if (d.cfg.driver === 'adb') return sheet(h('h2', null, 'طريق التحكم'), h('p', null, 'تستعمل الآن الطريق البديل (ADB).'), h('button.main', { onclick: () => to('androidtv') }, 'ارجع إلى الطريق العادي'), h('button.quiet', { onclick: closeSheet }, 'إغلاق'));
    sheet(h('h2', null, 'الأزرار لا تعمل؟'),
      h('p', null, 'على الجهاز نفسه وبريموته الأصلي: الإعدادات، ثم «حول»، واضغط 7 مرات على «رقم الإصدار». ثم افتح «خيارات المطور» وفعّل «تصحيح أخطاء USB» وكل ما فيه «عبر الشبكة».'),
      h('p', null, 'بعدها اضغط الزر هنا، واختر «سماح دائماً» حين تظهر الرسالة على الشاشة.'),
      h('button.main', { onclick: () => to('adb') }, 'جرّب الطريق البديل'), h('button.quiet', { onclick: closeSheet }, 'إغلاق'));
  }
  function timers(d) {
    const set = async min => {
      const at = min ? Date.now() + min * 6e4 : 0;
      try {
        const s = d.type === 'ac' ? ac.encode(d.ac, { ...d.state, power: false }, { ...d.state, power: true }) : C.encode(d.k[powerKey(d, false)]);
        await native('timer', d.id, at, s.f, s.p.join()); d.off = at; save(); toast(min ? 'سيُطفأ بعد ' + ({ 30: 'نصف ساعة', 60: 'ساعة', 120: 'ساعتين', 240: '4 ساعات', 480: '8 ساعات' })[min] : 'أُلغي المؤقت');
      } catch (e) { toast(e.message); } closeSheet();
    };
    sheet(h('h2', null, 'أطفئه بعد'), h('p', null, 'اترك الهاتف موجهاً نحو الجهاز. قد يتأخر الإرسال بضع دقائق إن كان الهاتف نائماً.'), h('div.row', null, ...[[30, '½ س'], [60, '1 س'], [120, '2 س'], [240, '4 س'], [480, '8 س']].map(([m, t]) => h('button.quiet', { onclick: () => set(m), style: 'padding:8px 2px' }, t))), d.off > Date.now() && h('button.quiet', { onclick: () => set(0) }, 'ألغِ المؤقت'));
  }

  /* ---------- المكيف ---------- */
  const MODES = { 1: ['تبريد', '--cool'], 2: ['تدفئة', '--heat'], 3: ['تجفيف', '--dim'], 4: ['مروحة', '--ink'], 0: ['آلي', '--ir'] };
  function climate(d) {
    view.classList.add('ac'); const MIN = 16, MAX = 30, R = 120, A0 = 135, SPAN = 270;
    const pt = a => { const r = a * Math.PI / 180; return [150 + R * Math.cos(r), 150 + R * Math.sin(r)]; };
    const arc = (a, b) => { const [x, y] = pt(a), [u, v] = pt(b); return `M${x} ${y}A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${u} ${v}`; };
    const S = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); S.setAttribute('viewBox', '0 0 300 268');
    const el = (n, c) => { const e = document.createElementNS(S.namespaceURI, n); e.setAttribute('class', c); S.append(e); return e; }, tr = el('path', 'tr'), on = el('path', 'on'), kn = el('circle', 'knob'); tr.setAttribute('d', arc(A0, A0 + SPAN)); kn.setAttribute('r', 15);
    const num = h('strong'), word = h('span'), dial = h('div.dial', null, S, h('div', null, num, word)), pw = h('button.k.pow', { ariaLabel: 'تشغيل أو إطفاء', onclick: () => { window.NATIVE?.tick(); togglePower(d); show(); } }, svg('power'));
    const cur = () => d.next || d.state, clamp = t => Math.max(MIN, Math.min(MAX, t));
    // تغيير أي إعداد يشغّل المكيف كما يفعل ريموته
    const set = (c, quiet) => { if (!quiet) window.NATIVE?.tick(); acApply(d, { power: true, ...c }); show(); };
    const seg = (name, k, opts) => { const g = h('div.seg', { role: 'group', ariaLabel: name }); g.paint = () => g.replaceChildren(...opts.map(([v, t]) => h('button', { ariaPressed: String(cur()[k] === v), onclick: () => set({ [k]: v }) }, t))); return g; };
    const modes = seg('الوضع', 'mode', [1, 2, 3, 4, 0].map(m => [m, MODES[m][0]])), fan = seg('سرعة المروحة', 'fan', [[0, 'آلي'], [2, 'هادئ'], [3, 'وسط'], [5, 'قوي']]);
    const sw = h('div.seg', { role: 'group', ariaLabel: 'إضافات' });
    const show = () => {
      const s = cur(), a = A0 + SPAN * (s.temp - MIN) / (MAX - MIN), [x, y] = pt(a);
      view.classList.toggle('off', !s.power); view.style.setProperty('--tone', `var(${MODES[s.mode][1]})`);
      on.setAttribute('d', arc(A0, Math.max(a, A0 + 0.1))); kn.setAttribute('cx', x); kn.setAttribute('cy', y);
      num.textContent = s.temp + '°'; word.textContent = s.power ? MODES[s.mode][0] : 'مطفأ'; pw.classList.toggle('on', s.power); modes.paint(); fan.paint();
      sw.replaceChildren(...[['swingv', 'توجيه الهواء', 0, -1], ['turbo', 'تبريد سريع', 1, 0], ['econo', 'توفير', 1, 0]].map(([k, t, y1, n]) => h('button', { ariaPressed: String(s[k] === y1), onclick: () => set({ [k]: s[k] === y1 ? n : y1 }) }, t)));
    };
    d.refresh = show; leave = () => { d.refresh = null; view.style.removeProperty('--tone'); view.classList.remove('off'); };
    const drag = e => { const b = dial.getBoundingClientRect(), k = b.width / 300; let a = Math.atan2(e.clientY - b.top - 150 * k, e.clientX - b.left - 150 * k) * 180 / Math.PI; a = (a - A0 + 720) % 360; if (a > 315) a = 0; const t = clamp(Math.round(MIN + Math.min(a, SPAN) / SPAN * (MAX - MIN))); if (t !== cur().temp) set({ temp: t }); };
    dial.onpointerdown = e => { const b = dial.getBoundingClientRect(), r = Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.width / 2) / b.width; if (r < 0.28) return; dial.setPointerCapture(e.pointerId); dial.onpointermove = drag; drag(e); };
    dial.onpointerup = dial.onpointercancel = () => { dial.onpointermove = null; };
    const st = (n, t) => h('button.k', { ariaLabel: t, onclick: () => set({ temp: clamp(cur().temp + n) }) }, n > 0 ? '+' : '−');
    add(dial, h('div.step', null, st(-1, 'أبرد درجة'), pw, st(1, 'أدفأ درجة')), modes, h('h2', null, 'المروحة'), fan, sw); show();
  }

  /* ---------- الصوت ---------- */
  async function listen() {
    let heard; try { heard = await native('voice'); } catch (e) { return toast(e.message); }
    for (const t of heard) { const c = C.parseVoice(t, devices); if (c) return run(c, t); }
    toast(`لم أفهم «${heard[0]}». قل مثلاً: المكيف على 22`);
  }
  async function run(c, text) {
    if (c.act === 'alloff') return allOff();
    const d = devices.find(x => x.id === c.id) || devices.find(x => x.type === c.type) || (!c.type && devices.find(x => x.type !== 'ac')) || (!c.type && devices[0]);
    if (!d) return toast('لم تضف ' + C.TYPES[c.type] + ' بعد');
    try {
      if (d.type === 'ac') {
        const s = d.state, t = c.value >= 16 && c.value <= 30 ? { temp: c.value } : {}, m = { temp: t, 'temp+': { temp: Math.min(30, s.temp + 1) }, 'temp-': { temp: Math.max(16, s.temp - 1) }, cool: { mode: 1, ...t }, heat: { mode: 2, ...t }, on: {}, off: null }[c.act];
        if (m === undefined) return toast('هذا الأمر لا يناسب المكيف');
        acApply(d, m ? { power: true, ...m } : { power: false }, true); toast(d.name + ': ' + (d.state.power ? MODES[d.state.mode][0] + ' ' + deg(d.state.temp) : 'إطفاء')); return draw();
      }
      if (d.via === 'net') d.cfg = await native('connect', d.id, JSON.stringify(d.cfg)).catch(e => { if (c.act === 'on') return d.cfg; throw e; });
      if (c.act === 'on' || c.act === 'off') await togglePower(d, c.act === 'on');
      else if (c.act === 'channel') for (const n of String(c.value)) { await press(d, n); await wait(260); }
      else for (let i = 0; i < (/^vol/.test(c.act) ? Math.min(c.value || 3, 20) : 1); i++) { await press(d, c.act); await wait(120); }
      toast(d.name + ': ' + text);
    } catch (e) { toast(e.message); }
  }

  go(home);
})().catch(e => { document.getElementById('view').textContent = 'تعذّر فتح التطبيق: ' + e.message; });
