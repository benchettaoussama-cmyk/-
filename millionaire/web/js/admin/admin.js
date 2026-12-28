// لوحة الإدارة. مع خادم: الدخول بكلمة مرور الخادم والنشر لكل اللاعبين.
// بدون خادم: كلمة مرور خاصة بهذا الجهاز، والتعديلات محلية أو تُصدَّر في overlay.json.
import { h, $, $$ } from '../ui/dom.js';
import * as store from '../db/store.js';
import { settings } from '../db/store.js';
import * as sync from '../db/sync.js';
import { initAudio, sfx, music, hush, reloadCustom, busOf, LABELS } from '../ui/audio.js';
import { LEVELS, LIFELINES, DEFAULT_LADDER, money } from '../core/modes.js';
import { fingerprint, SimilarityIndex } from '../core/text.js';
import { fromFile, toCSV } from './csv.js';

let token = sessionStorage.getItem('adm') ?? '', Q = [], C = [], tab = 'stats';
const root = $('#app'), STATUS = { verified: 'موثّق من مصدر', curated: 'محرَّر', review: 'قيد المراجعة' };
const toast = (m, err) => { const e = h('div', { class: 'toast' + (err ? ' err' : ''), role: 'status' }, m); (document.querySelector('dialog[open]') ?? document.body).append(e); setTimeout(() => e.remove(), 3500); };
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); if (e.status === 401 && sync.online() && token) { logout(); } toast(e.message, true); } };
const btn = (label, fn, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick: guard(fn) }, label);
const download = (name, text, type) => { if (window.NATIVE?.save) return NATIVE.save(name, type, text); const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const catName = (id) => C.find((c) => c.id === id)?.name ?? id;
const reload = async () => { [Q, C] = await Promise.all([store.questions(), store.categories()]); };
const table = (heads, rows) => h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows)));
const tr = (...tds) => h('tr', {}, tds.map((x) => (x instanceof HTMLTableCellElement ? x : h('td', {}, x))));

/* ───── الدخول ───── */
const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
async function derive(pw, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']); return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)), iterations: 310000 }, k, 256)); }
async function login() {
  const remote = sync.online(), saved = await store.meta('admin'), fresh = !remote && !saved;
  const pw = h('input', { type: 'password', required: true, minlength: fresh ? 8 : 1, autocomplete: fresh ? 'new-password' : 'current-password', 'aria-label': 'كلمة المرور' }), msg = h('p', { class: 'bad', role: 'alert' });
  const submit = async (e) => {
    e.preventDefault(); msg.textContent = '';
    try {
      if (remote) token = (await sync.call('POST', '/admin/login', { password: pw.value })).token;
      else if (fresh) { const salt = b64(crypto.getRandomValues(new Uint8Array(16))); await store.setMeta('admin', { salt, hash: await derive(pw.value, salt) }); token = 'local'; }
      else {
        const lock = (await store.meta('adminLock')) ?? { n: 0, until: 0 };
        if (lock.until > Date.now()) throw new Error(`محاولات كثيرة. انتظر ${Math.ceil((lock.until - Date.now()) / 1000)} ثانية.`);
        if (await derive(pw.value, saved.salt) !== saved.hash) { const n = lock.n + 1; await store.setMeta('adminLock', { n, until: n >= 5 ? Date.now() + 6e4 * 2 ** (n - 5) : 0 }); throw new Error('كلمة المرور غير صحيحة'); }
        await store.setMeta('adminLock', { n: 0, until: 0 }); token = 'local';
      }
      sessionStorage.setItem('adm', token); await open();
    } catch (x) { msg.textContent = x.message; pw.select(); }
  };
  root.replaceChildren(h('div', { class: 'login' }, h('form', { onsubmit: submit }, h('h2', {}, 'لوحة الإدارة'), h('p', { class: 'dim' }, remote ? 'أدخل كلمة مرور الخادم.' : fresh ? 'أول استعمال على هذا الجهاز: اختر كلمة مرور من 8 أحرف على الأقل.' : 'أدخل كلمة مرور المشرف لهذا الجهاز.'), pw, msg, h('button', { class: 'btn main' }, fresh ? 'حفظ ودخول' : 'دخول'), h('a', { href: '../' }, 'العودة إلى اللعبة')))); pw.focus();
}
function logout() { if (sync.online()) sync.call('POST', '/admin/logout', {}, token).catch(() => {}); token = ''; sessionStorage.removeItem('adm'); login(); }

/* ───── الهيكل ───── */
const TABS = { stats: 'الإحصائيات', questions: 'الأسئلة', review: 'قيد المراجعة', dups: 'الأسئلة المتكررة', cats: 'التصنيفات', io: 'استيراد وتصدير', prizes: 'الجوائز والمساعدات', sounds: 'الموسيقى والأصوات', players: 'اللاعبون' };
async function open() {
  await reload();
  root.replaceChildren(h('div', { class: 'shell' }, h('nav', {}, h('h1', {}, 'المليونير'), Object.entries(TABS).map(([k, n]) => h('button', { 'data-t': k, onclick: () => go(k) }, n)), h('a', { class: 'end', href: '../' }, 'فتح اللعبة'), h('button', { onclick: logout }, 'خروج'), h('small', {}, 'BENCHETTA OUSSAMA MAHDI')), h('main'))); go(tab);
}
const go = guard(async (k) => { tab = k; hush(); $$('nav [data-t]').forEach((b) => (b.dataset.t === k ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'))); const v = await VIEWS[k](); if (tab === k) $('main').replaceChildren(h('h2', {}, TABS[k]), ...[v].flat()); });

/* ───── محرر السؤال ───── */
function edit(q = { cat: C[0].id, level: 1, q: '', a: ['', '', '', ''], e: '', src: '', status: 'review' }) {
  return new Promise((done) => {
    const text = h('textarea', { rows: 3, required: true }, q.q), cat = h('select', {}, C.map((c) => h('option', { value: c.id, selected: c.id === q.cat }, c.name))), lvl = h('select', {}, LEVELS.slice(1).map((n, i) => h('option', { value: String(i + 1), selected: i + 1 === q.level }, n))), st = h('select', {}, Object.entries(STATUS).map(([v, n]) => h('option', { value: v, selected: v === q.status }, n)));
    const ans = q.a.map((x, i) => [h('input', { type: 'radio', name: 'ok', checked: i === 0, 'aria-label': `الإجابة ${i + 1} هي الصحيحة` }), h('input', { value: x, required: true, 'aria-label': `الإجابة ${i + 1}` })]), exp = h('textarea', { rows: 2 }, q.e), src = h('input', { value: q.src }), msg = h('div', { class: 'msgs', role: 'alert' }); let force = '';
    const save = guard(async (e) => {
      e.preventDefault(); const ok = ans.findIndex(([r]) => r.checked), list = ans.map(([, i]) => i.value.trim());
      const n = { ...q, q: text.value.trim(), cat: cat.value, level: +lvl.value, status: st.value, e: exp.value.trim(), src: src.value.trim(), a: [list[ok], ...list.filter((_, i) => i !== ok)] };
      const err = store.validate(n, C), fp = fingerprint(n.q, n.image), same = Q.find((x) => x.id !== n.id && x.fp === fp); if (same) err.push(`السؤال موجود من قبل: ${same.q}`);
      if (err.length) return msg.replaceChildren(...err.map((x) => h('p', { class: 'bad' }, x)));
      const near = index().similar(n.q, n.a[0], { image: n.image ?? '', exclude: n.id }).slice(0, 3);
      if (near.length && force !== n.q) { force = n.q; return msg.replaceChildren(h('p', { class: 'bad' }, 'قد يكون إعادة صياغة لسؤال موجود. اضغط حفظ مرة أخرى للتأكيد.'), ...near.map((x) => h('p', {}, Q.find((y) => y.id === x.id)?.q))); }
      const rec = await store.saveQuestion(n); await reload(); ix = null; d.close(); toast('حُفظ السؤال'); done(rec);
    });
    const d = h('dialog', { 'aria-label': 'محرر السؤال' }, h('form', { onsubmit: save }, h('h2', {}, q.id ? 'تعديل السؤال' : 'سؤال جديد'), h('label', { class: 'field' }, h('span', {}, 'نص السؤال'), text), h('div', { class: 'two' }, h('label', { class: 'field' }, h('span', {}, 'التصنيف'), cat), h('label', { class: 'field' }, h('span', {}, 'الصعوبة'), lvl), h('label', { class: 'field' }, h('span', {}, 'الحالة'), st)), h('div', { class: 'field' }, h('span', {}, 'الأجوبة (حدّد الصحيحة)'), ans.map((x) => h('div', { class: 'answer' }, x))), h('label', { class: 'field' }, h('span', {}, 'الشرح'), exp), h('label', { class: 'field' }, h('span', {}, 'المصدر'), src), msg, h('div', { class: 'bar' }, h('button', { class: 'btn main' }, 'حفظ'), btn('إلغاء', () => d.close()))));
    d.addEventListener('close', () => { d.remove(); done(null); }); document.body.append(d); d.showModal(); text.focus();
  });
}
let ix; const index = () => { if (!ix) { ix = new SimilarityIndex(); for (const q of Q) ix.add(q.id, q.q, q.a[0], q.image); } return ix; };
const row = (q, after, extra) => tr(h('td', { class: 'q' }, q.q, h('small', {}, `✓ ${q.a[0]}`), extra), catName(q.cat), LEVELS[q.level], h('td', {}, h('span', { class: 'tag ' + q.status }, STATUS[q.status])), h('td', {}, h('div', { class: 'bar' }, q.status === 'review' && btn('اعتماد', async () => { await store.saveQuestion({ ...q, status: 'verified' }); await reload(); after(); }), btn('تعديل', async () => { if (await edit(q)) after(); }), btn('حذف', async () => { if (!confirm(`حذف السؤال؟\n${q.q}`)) return; await store.deleteQuestion(q.id); await reload(); ix = null; after(); }, 'danger'))));
const HEAD = ['السؤال', 'التصنيف', 'الصعوبة', 'الحالة', 'إجراء'];

function listing(base, { filters = true } = {}) {
  const PER = 25; let page = 0; const find = h('input', { type: 'search', placeholder: 'ابحث في الأسئلة والأجوبة', class: 'grow', 'aria-label': 'بحث' });
  const sel = (n, o) => h('select', { 'aria-label': n, onchange: () => { page = 0; draw(); } }, h('option', { value: '' }, n), o.map(([v, x]) => h('option', { value: v }, x)));
  const fc = sel('كل التصنيفات', C.map((c) => [c.id, c.name])), fl = sel('كل المستويات', LEVELS.slice(1).map((x, i) => [i + 1, x])), fs = sel('كل الحالات', Object.entries(STATUS)), out = h('div', { class: 'card' }), info = h('span', { class: 'dim num' });
  let tm; find.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { page = 0; draw(); }, 200); };
  function draw() {
    const s = find.value.trim(), l = base().filter((q) => (!s || q.q.includes(s) || q.a.some((x) => x.includes(s)) || q.id === s) && (!fc.value || q.cat === fc.value) && (!fl.value || q.level === +fl.value) && (!fs.value || q.status === fs.value)), pages = Math.max(1, Math.ceil(l.length / PER)); page = Math.min(page, pages - 1);
    info.textContent = `${money(l.length)} سؤال · صفحة ${page + 1} من ${pages}`; prev.disabled = !page; next.disabled = page >= pages - 1;
    out.replaceChildren(l.length ? table(HEAD, l.slice(page * PER, page * PER + PER).map((q) => row(q, draw))) : h('p', { class: 'dim' }, 'لا توجد أسئلة مطابقة.'));
  }
  const prev = btn('السابق', () => { page--; draw(); }), next = btn('التالي', () => { page++; draw(); }); draw();
  return [h('div', { class: 'bar' }, find, fc, fl, filters && fs, btn('سؤال جديد', async () => { if (await edit()) draw(); }, 'main')), out, h('div', { class: 'bar' }, prev, next, info)];
}

/* ───── الأقسام ───── */
const VIEWS = {
  async stats() {
    const [res, use, qs, ov] = await Promise.all([store.results(), store.db.all('lifelineUses'), store.db.all('qstats'), sync.online() ? sync.call('GET', '/admin/stats', undefined, token) : null]);
    const stat = (n, v) => h('div', { class: 'card stat' }, h('span', { class: 'dim' }, n), h('b', {}, v)), ans = ov?.answers ?? qs, R = ans.reduce((s, x) => s + x.right, 0), W = ans.reduce((s, x) => s + x.wrong, 0), byId = new Map(Q.map((q) => [q.id, q])), max = Math.max(...C.map((c) => Q.filter((q) => q.cat === c.id).length));
    const rounds = ov ? ov.rounds.reduce((s, x) => s + x.n, 0) : new Set(res.map((r) => r.roundId)).size, life = (k) => (ov ? ov.lifelines.find((x) => x.kind === k)?.n ?? 0 : use.filter((u) => u.kind === k).length), perCat = {}; for (const a of ans) { const c = byId.get(a.id)?.cat; if (c) { (perCat[c] = perCat[c] ?? [0, 0])[0] += a.right; perCat[c][1] += a.wrong; } }
    const hard = ans.filter((a) => a.right + a.wrong >= 3 && byId.has(a.id)).sort((a, b) => b.wrong / (b.right + b.wrong) - a.wrong / (a.right + a.wrong)).slice(0, 10);
    return [h('p', { class: 'dim' }, ov ? 'أرقام كل اللاعبين على الخادم' : 'أرقام هذا الجهاز'), h('div', { class: 'stats' }, stat('الأسئلة', money(Q.length)), stat('قيد المراجعة', money(Q.filter((q) => q.status === 'review').length)), stat('الجولات', money(rounds)), stat('إجابات صحيحة', money(R)), stat('إجابات خاطئة', money(W)), stat('نسبة الصحة', R + W ? Math.round((R / (R + W)) * 100) + '%' : '–')),
      h('div', { class: 'card' }, h('h3', {}, 'الأسئلة حسب التصنيف والصعوبة'), table(['التصنيف', ...LEVELS.slice(1), 'المجموع', 'الحصة', 'صحيح', 'خاطئ'], C.map((c) => { const l = Q.filter((q) => q.cat === c.id); return tr(c.name, ...[1, 2, 3, 4, 5].map((n) => h('td', { class: 'num' }, l.filter((q) => q.level === n).length)), h('td', { class: 'num' }, money(l.length)), h('div', { class: 'meter' }, h('i', { style: { width: (l.length / max) * 100 + '%' } })), h('td', { class: 'num' }, perCat[c.id]?.[0] ?? 0), h('td', { class: 'num' }, perCat[c.id]?.[1] ?? 0)); }))),
      h('div', { class: 'card' }, h('h3', {}, 'استعمال المساعدات'), table(['المساعدة', 'المرات'], LIFELINES.map((l) => tr(l.name, h('td', { class: 'num' }, life(l.id)))))),
      h('div', { class: 'card' }, h('h3', {}, 'أكثر الأسئلة خطأً'), hard.length ? table(['السؤال', 'صحيح', 'خاطئ'], hard.map((a) => tr(h('td', { class: 'q' }, byId.get(a.id).q), a.right, a.wrong))) : h('p', { class: 'dim' }, 'تظهر بعد ثلاث إجابات على السؤال نفسه.'))];
  },
  questions: () => listing(() => Q),
  review: () => [h('p', { class: 'dim' }, 'الأسئلة المضافة أو المستوردة تنتظر هنا حتى تراجعها. لا تظهر في اللعب إلا بعد اعتمادها.'), ...listing(() => Q.filter((q) => q.status === 'review'), { filters: false })],
  async dups() {
    const groups = [], by = {}; for (const q of Q) (by[q.fp] = by[q.fp] ?? []).push(q); for (const g of Object.values(by)) if (g.length > 1) groups.push(['بصمة مطابقة', g]);
    const near = h('div', {}), draw = () => go('dups'), show = (l) => l.map(([why, g]) => h('div', { class: 'card' }, h('h3', {}, why), table(HEAD, g.map((q) => row(q, draw)))));
    const scan = btn('فحص إعادة الصياغة', async () => { // كل سؤال محرر أو مضاف مقابل البنك كله
      scan.disabled = true; near.replaceChildren(h('p', { class: 'dim' }, 'جارٍ الفحص…')); await new Promise((r) => setTimeout(r, 30));
      const I = index(), seen = new Set(), out = [], m = new Map(Q.map((q) => [q.id, q])); let i = 0;
      for (const q of Q.filter((x) => x.status !== 'verified' || x.origin !== 'bank')) { for (const s of I.similar(q.q, q.a[0], { image: q.image, exclude: q.id })) { const k = [q.id, s.id].sort().join(); if (!seen.has(k)) { seen.add(k); out.push([`تشابه ${Math.round(s.score * 100)}%`, [q, m.get(s.id)]]); } } if (++i % 200 === 0) await new Promise((r) => setTimeout(r)); }
      near.replaceChildren(...(out.length ? show(out.slice(0, 60)) : [h('p', { class: 'good' }, 'لا توجد أسئلة معاد صياغتها.')])); scan.disabled = false;
    }, 'main');
    return [h('p', { class: groups.length ? 'bad' : 'good' }, groups.length ? `${groups.length} مجموعات متطابقة` : `لا بصمات مكررة بين ${money(Q.length)} سؤال.`), h('div', { class: 'bar' }, scan), near, ...show(groups)];
  },
  cats() {
    const name = h('input', { required: true, maxlength: 40, placeholder: 'اسم التصنيف الجديد', class: 'grow', 'aria-label': 'اسم التصنيف الجديد' });
    const dup = (n, id) => C.some((c) => c.name === n && c.id !== id);
    return [h('form', { class: 'bar card', onsubmit: guard(async (e) => { e.preventDefault(); const n = name.value.trim(); if (!n || dup(n)) return toast('الاسم فارغ أو مستعمل', true); await store.saveCategory({ id: 'c' + Date.now().toString(36), name: n, sort: Math.max(...C.map((c) => c.sort)) + 1 }); await reload(); go('cats'); }) }, name, h('button', { class: 'btn main' }, 'إضافة تصنيف')),
      h('div', { class: 'card' }, table(['التصنيف', 'الأسئلة', 'إجراء'], C.map((c) => { const n = Q.filter((q) => q.cat === c.id).length; return tr(c.name, n, h('div', { class: 'bar' }, btn('إعادة تسمية', async () => { const x = prompt('الاسم الجديد', c.name)?.trim(); if (!x || x === c.name) return; if (dup(x, c.id)) return toast('الاسم مستعمل', true); await store.saveCategory({ ...c, name: x }); await reload(); go('cats'); }), n === 0 && btn('حذف', async () => { await store.saveCategory({ ...c, deleted: true }); await reload(); go('cats'); }, 'danger'))); })))];
  },
  io() {
    const out = h('div', { class: 'msgs' }), file = h('input', { type: 'file', accept: '.csv,.json,text/csv,application/json', 'aria-label': 'ملف الأسئلة' });
    file.onchange = guard(async () => {
      const f = file.files[0]; if (!f) return; const list = fromFile(f.name, await f.text(), C), fps = new Map(Q.map((q) => [q.fp, q.id])), byId = new Map(Q.map((q) => [q.id, q])), ok = [], bad = []; const I = index(); let near = 0, same = 0;
      list.forEach((x, i) => {
        // السؤال الموجود يُدمج مع أصله، فلا تضيع صورته ووسومه التي لا يحملها CSV
        const old = byId.get(x.id), q = old ? { ...old, ...Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) } : x, e = store.validate(q, C);
        if (old && ['cat', 'level', 'q', 'e', 'src', 'status'].every((k) => (q[k] ?? '') === (old[k] ?? '')) && q.a.join('\n') === old.a.join('\n')) return same++;
        if (!e.length) { const fp = fingerprint(q.q, q.image), o = fps.get(fp); if (o && o !== q.id) e.push('مكرر'); else { fps.set(fp, q.id ?? 'x' + i); if (!old && I.similar(q.q, q.a[0], { image: q.image ?? '' }).length) { q.status = 'review'; near++; } } }
        if (e.length) bad.push([i + 1, q.q, e.join('، ')]); else ok.push(q);
      }); file.value = '';
      out.replaceChildren(h('p', {}, `${money(ok.length)} سؤال صالح، ${money(bad.length)} مرفوض${same ? `، ${money(same)} دون تغيير` : ''}${near ? `، و${near} تشبه أسئلة موجودة فستنتظر المراجعة` : ''}.`), ok.length ? btn(`استيراد ${money(ok.length)} سؤال`, async (e) => { e.target.disabled = true; await store.saveQuestions(ok); await reload(); ix = null; out.replaceChildren(h('p', { class: 'good' }, `استُورد ${money(ok.length)} سؤال.`)); }, 'main') : '', bad.length ? table(['السطر', 'السؤال', 'السبب'], bad.slice(0, 100).map((b) => tr(...b))) : '');
    });
    const publish = sync.online() ? btn('نشر التعديلات لكل اللاعبين', async () => { const o = await store.buildOverlay(); await sync.call('PUT', '/admin/overlay', o, token); await store.setMeta('overlayVersion', o.version); toast('نُشرت التعديلات'); }, 'main') : btn('تنزيل overlay.json', async () => download('overlay.json', JSON.stringify(await store.buildOverlay(), null, 1), 'application/json'), 'main');
    return [h('div', { class: 'card' }, h('h3', {}, 'استيراد'), h('p', { class: 'dim' }, 'CSV أو JSON. الأعمدة: cat, level, question, correct, wrong1, wrong2, wrong3, explanation, source, status. يُقبل اسم التصنيف العربي أو معرفه.'), h('div', { class: 'bar' }, file, btn('تنزيل نموذج CSV', () => download('نموذج.csv', toCSV([{ id: '', cat: C[0].name, level: 1, q: 'اكتب السؤال هنا؟', a: ['الجواب الصحيح', 'خطأ 1', 'خطأ 2', 'خطأ 3'], e: 'الشرح', src: 'المصدر', status: 'review' }]), 'text/csv'))), out),
      h('div', { class: 'card' }, h('h3', {}, 'تصدير'), h('div', { class: 'bar' }, btn('CSV', () => download('questions.csv', toCSV(Q), 'text/csv')), btn('JSON', () => download('questions.json', JSON.stringify({ format: 'list', questions: Q.map(({ fp, ...q }) => q) }, null, 1), 'application/json')))),
      h('div', { class: 'card' }, h('h3', {}, 'نشر التعديلات'), h('p', { class: 'dim' }, sync.online() ? 'يرسل تعديلاتك على الأسئلة والتصنيفات والجوائز إلى الخادم، فتصل كل اللاعبين عند فتح اللعبة.' : 'تعديلاتك محفوظة على هذا الجهاز. لإيصالها لكل اللاعبين ضع الملف مكان web/data/overlay.json في المستودع.'), publish)];
  },
  prizes() {
    let L = settings.ladder.map((x) => ({ ...x })); const body = h('div', {}), cur = h('input', { value: settings.currency, maxlength: 6, 'aria-label': 'العملة' });
    const draw = () => body.replaceChildren(table(['السؤال', 'الجائزة', 'مستوى آمن'], L.map((s, i) => tr(i + 1, h('input', { type: 'number', min: 1, value: String(s.amount), 'aria-label': `جائزة السؤال ${i + 1}`, oninput: (e) => (s.amount = +e.target.value) }), h('input', { type: 'checkbox', checked: s.safe, 'aria-label': `السؤال ${i + 1} مستوى آمن`, onchange: (e) => (s.safe = e.target.checked) })))));
    draw();
    return [h('div', { class: 'card' }, h('h3', {}, 'سلم الجوائز'), body, h('div', { class: 'bar' }, btn('إضافة مرحلة', () => { L.push({ amount: L.at(-1).amount * 2, safe: false }); draw(); }), btn('حذف الأخيرة', () => { if (L.length > 5) { L.pop(); draw(); } else toast('خمس مراحل على الأقل', true); }), btn('السلم الأصلي', () => { L = DEFAULT_LADDER.map((x) => ({ ...x })); draw(); }), h('label', { class: 'bar' }, 'العملة', cur), btn('حفظ', async () => { if (L.some((s, i) => !Number.isSafeInteger(s.amount) || s.amount <= 0 || (i && s.amount <= L[i - 1].amount))) return toast('يجب أن تكون الجوائز أعداداً صحيحة متصاعدة', true); await store.setSetting('ladder', L); await store.setSetting('currency', cur.value.trim() || 'دج'); toast('حُفظ سلم الجوائز'); }, 'main'))),
      h('div', { class: 'card' }, h('h3', {}, 'المساعدات المتاحة'), LIFELINES.map((l) => h('label', { class: 'bar' }, h('input', { type: 'checkbox', checked: settings.lifelines[l.id], onchange: guard(async (e) => { await store.setSetting('lifelines', { ...settings.lifelines, [l.id]: e.target.checked }); toast('حُفظ'); }) }), l.name)))];
  },
  async sounds() {
    const own = new Map((await store.db.all('sounds')).map((s) => [s.name, s])), G = { music: 'موسيقى', sfx: 'مؤثر', crowd: 'جمهور' };
    const again = async () => { await reloadCustom(); go('sounds'); };
    return [h('p', { class: 'dim' }, 'استبدل أي صوت بملف تملك حقوقه، أو عطّله. التغيير يخص هذا الجهاز.'), h('div', { class: 'bar' }, btn('إيقاف التشغيل', () => hush())), h('div', { class: 'card' }, table(['الصوت', 'النوع', 'الملف', 'إجراء'], Object.entries(LABELS).map(([n, label]) => { const c = own.get(n), f = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: guard(async () => { const x = f.files[0]; if (!x) return; if (x.size > 15e6) return toast('الحد الأقصى 15 ميغابايت', true); await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await x.arrayBuffer()).catch(() => { throw new Error('ملف صوتي غير صالح'); }); await store.db.put('sounds', { name: n, blob: x, file: x.name }); again(); }) }); return tr(label, G[busOf(n)], c?.disabled ? 'معطّل' : c?.file ?? 'الأصلي', h('div', { class: 'bar' }, btn('استماع', () => { hush(); return sfx(n); }), btn('استبدال', () => f.click()), f, c ? btn('استعادة الأصلي', async () => { await store.db.del('sounds', n); again(); }) : btn('تعطيل', async () => { await store.db.put('sounds', { name: n, disabled: true }); again(); }))); })))];
  },
  async players() {
    const remote = sync.online(), rk = new Map(store.rank(await store.results(), 'points').map((r) => [r.playerId, r])), l = remote ? await sync.call('GET', '/admin/players', undefined, token) : (await store.players()).map((p) => ({ ...p, rounds: 0, prize: 0, points: 0, ...rk.get(p.id), id: p.id }));
    return [h('p', { class: 'dim' }, remote ? 'كل لاعبي الخادم' : 'لاعبو هذا الجهاز'), h('div', { class: 'card' }, l.length ? table(['اللاعب', 'الجولات', 'أفضل جائزة', 'النقاط', 'إجراء'], l.map((p) => tr(`${p.avatar} ${p.name}`, p.rounds, `${money(p.prize)} ${settings.currency}`, money(p.points), h('div', { class: 'bar' }, remote && btn(p.blocked ? 'رفع الإيقاف' : 'إيقاف', async () => { await sync.call('PATCH', '/admin/players', { id: p.id, blocked: !p.blocked }, token); go('players'); }), !remote && btn('إعادة تسمية', async () => { const n = prompt('الاسم', p.name)?.trim().slice(0, 24); if (n) { const o = await store.db.get('players', p.id); await store.savePlayer({ ...o, name: n }); go('players'); } }), btn('حذف', async () => { if (!confirm(`حذف ${p.name} وكل نتائجه؟`)) return; remote ? await sync.call('DELETE', '/admin/players', { id: p.id }, token) : await store.deletePlayer(p.id); go('players'); }, 'danger'))))) : h('p', { class: 'dim' }, 'لا يوجد لاعبون بعد.'))];
  },
};

(async () => {
  root.replaceChildren(h('p', { style: { padding: '2rem' } }, 'جارٍ التحضير…'));
  try { await store.loadSettings(); await sync.initSync(); await store.syncBank(); await sync.pullOverlay().catch(console.warn); await store.loadSettings(); await initAudio(); music(null); token ? await open() : await login(); } catch (e) { console.error(e); root.replaceChildren(h('p', { class: 'bad', style: { padding: '2rem' } }, 'تعذر فتح لوحة الإدارة: ' + e.message)); }
})();
