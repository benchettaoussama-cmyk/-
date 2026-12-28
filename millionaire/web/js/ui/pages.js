// الشاشات خارج المسابقة: الرئيسية، الإعداد، النتيجة، الترتيب، السجل، الإعدادات، الشرح، اللاعبون.
import { h, t, $, $$ } from './dom.js';
import { icon, logo } from './icons.js';
import { modal, confirmBox, toast } from './modal.js';
import { focusFirst } from './focus.js';
import { mood, confetti } from './stage.js';
import { sfx, music, applyVolumes, hush } from './audio.js';
import * as store from '../db/store.js';
import { settings } from '../db/store.js';
import * as host from './host.js';
import * as sync from '../db/sync.js';
import { MODES, LEVELS, LIFELINES, money, today } from '../core/modes.js';
import { app, SIGN, show, back, refresh, startGame, resume, getActive, applyView } from './app.js';
import { cash, modeName } from './game.js';

const AVATARS = ['🦅', '🦁', '🦊', '🐪', '🌟', '🌙', '👑', '🏆', '⚽', '📚', '🎓', '🚀'];
const tap = (fn) => (e) => { sfx('click'); return fn(e); };
const btn = (cls, ic, label, fn, extra) => h('button', { class: cls, onclick: tap(fn), ...extra }, ic && icon(ic), h('span', {}, label));
const page = (title, ...body) => ({ el: h('section', { class: 'page' }, h('header', { class: 'phead' }, h('button', { class: 'round', 'aria-label': t('رجوع'), onclick: tap(() => back()) }, icon('back')), h('h1', {}, title)), h('div', { class: 'pbody' }, ...body)) });

/* ───── الرئيسية ───── */
export function home({ intro } = {}) {
  const who = h('button', { class: 'whoami', onclick: tap(() => show('people')) }), cont = h('div', { class: 'cont' });
  getActive().then((p) => who.replaceChildren(h('i', {}, p.avatar), h('span', {}, h('small', {}, t('اللاعب الحالي')), h('b', {}, p.name))));
  store.openRound().then((r) => { if (!r) return; const p = r.players[r.turn]; cont.append(btn('btn resume', 'play', `${t('استئناف')}: ${t(modeName(r.mode))} – ${t('السؤال')} ${p.pos + 1}`, () => resume(r))); });
  store.playedDaily(settings.activePlayer).then((d) => { if (d) $('[data-mode=daily]', el)?.classList.add('played'); });
  const el = h('section', { class: 'home' },
    h('div', { class: 'hero' }, who, logo(), h('p', { class: 'tag' }, t('اجلس على الكرسي، وفكر جيداً، ثم ثبّت جوابك.')),
      h('button', { class: 'btn gold huge', id: 'start', 'data-first': true, onclick: tap(() => show('setup', { mode: 'classic' })) }, icon('play'), t('ابدأ المسابقة')), cont,
      h('nav', { class: 'menu' }, btn('nav', 'rank', t('ترتيب اللاعبين'), () => show('boards')), btn('nav', 'history', t('سجل النتائج'), () => show('log')), btn('nav', 'settings', t('الإعدادات'), () => show('prefs')), btn('nav', 'help', t('طريقة اللعب'), () => show('help')))),
    h('div', { class: 'modes' }, h('h2', {}, t('أنماط اللعب')), h('div', { class: 'mgrid' }, Object.entries(MODES).map(([id, m]) => h('button', { class: 'mode', 'data-mode': id, onclick: tap(() => (m.choose ? show('setup', { mode: id }) : startGame({ mode: id }))) }, icon(m.icon), h('b', {}, t(m.name)), h('small', {}, t(m.desc)))))),
    h('footer', { class: 'sign', dir: 'ltr' }, SIGN));
  return { el, start() { if (intro) music(null); if (intro && settings.autoplay) setTimeout(() => el.isConnected && music('menu', { fade: 4 }), 15500); focusFirst(); }, destroy() { if (intro) hush(0.8); } };
}

/* ───── إعداد الجولة ───── */
export function setup({ mode }) {
  const m = MODES[mode], pick = new Set(); let level = 0, group = [];
  const count = h('p', { class: 'dim', role: 'status' }), counts = {};
  for (const q of app.questions) (counts[q.cat] = counts[q.cat] ?? [0, 0, 0, 0, 0, 0])[q.level]++, counts[q.cat][0]++;
  const need = () => (m.multi ? 20 * Math.max(2, group.length) : 20);
  const upd = () => {
    const n = app.cats.filter((c) => !pick.size || pick.has(c.id)).reduce((s, c) => s + (counts[c.id]?.[0] ?? 0), 0);
    count.textContent = `${money(n)} ${t('سؤال متاح')}`; go.disabled = n < 5 || (m.multi && group.length < 2);
    $$('.cat', grid).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c ? pick.has(b.dataset.c) : !pick.size)));
    $$('.lv', levels).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.l === level)));
    count.classList.toggle('bad', n < need());
  };
  const grid = h('div', { class: 'cats' }, h('button', { class: 'cat', onclick: tap(() => { pick.clear(); upd(); }) }, icon('star'), h('b', {}, t('كل الأقسام'))),
    app.cats.map((c) => h('button', { class: 'cat', 'data-c': c.id, onclick: tap(() => { pick.has(c.id) ? pick.delete(c.id) : pick.add(c.id); upd(); }) }, icon(c.icon), h('b', {}, t(c.name)), h('small', {}, money(counts[c.id]?.[0] ?? 0)))));
  const levels = h('div', { class: 'levels' }, ['تصاعدي', ...LEVELS.slice(1)].map((x, l) => h('button', { class: 'lv', 'data-l': l, onclick: tap(() => { level = l; upd(); }) }, t(x))));
  const go = h('button', { class: 'btn gold huge', id: 'go', 'data-first': !m.multi, onclick: tap(() => startGame({ mode, cats: [...pick], level, players: m.multi ? group : undefined })) }, icon('play'), t('انطلق'));
  const people = h('div', { class: 'group' });
  async function drawPeople() {
    const ps = await store.players(); group = group.filter((g) => ps.some((p) => p.id === g.id));
    people.replaceChildren(...ps.map((p) => { const i = group.findIndex((g) => g.id === p.id); return h('button', { class: 'person', 'aria-pressed': String(i >= 0), onclick: tap(() => { if (i >= 0) group.splice(i, 1); else if (group.length < 6) group.push(p); else return toast(t('ستة لاعبين كحد أقصى')); drawPeople().then(() => $$('.person', people)[ps.indexOf(p)]?.focus()); }) }, h('i', {}, p.avatar), h('b', {}, p.name), i >= 0 && h('em', {}, i + 1)); }),
      h('button', { class: 'person add', onclick: tap(() => editPlayer().then((p) => { if (p) { if (group.length < 6) group.push(p); drawPeople(); } })) }, icon('plus'), h('b', {}, t('لاعب جديد')))); upd();
  }
  const s = page(t(m.name), m.multi && h('section', {}, h('h2', {}, t('المتسابقون بالترتيب')), people), h('section', {}, h('h2', {}, t('مستوى الصعوبة')), levels), h('section', {}, h('h2', {}, t('التصنيف')), grid), h('div', { class: 'gobar' }, count, go));
  if (m.multi) drawPeople(); upd(); return s;
}

/* ───── النتيجة ───── */
export function result({ game, rows }) {
  const st = game.standings(), top = st[0], multi = st.length > 1, endless = game.mode.endless, big = !endless && top.status === 'won';
  const title = multi ? `${t('الفائز')}: ${top.avatar} ${top.name}` : big ? t('أنت المليونير!') : top.status === 'quit' ? t('انسحاب بجائزة مستحقة') : top.prize > 0 ? t('أحسنت المحاولة') : t('حظاً أوفر في المرة القادمة');
  const all = game.s.players.flatMap((p) => p.log.filter((l) => !l.skipped && !l.quit).map((l) => ({ ...l, p })));
  const again = { mode: game.s.mode, cats: game.s.cats ?? undefined, level: game.s.level, players: game.mode.multi ? game.s.players.map(({ id, name, avatar }) => ({ id, name, avatar })) : undefined };
  const el = h('section', { class: 'page result' }, h('div', { class: 'rhead' }, h('p', { class: 'dim' }, t(modeName(game.s.mode))), h('h1', {}, title), h('div', { class: 'cheque' }, h('small', {}, endless ? t('مجموع النقاط') : t('الجائزة')), h('b', {}, endless ? money(top.points) : cash(top.prize)), h('span', {}, `${t('إجابات صحيحة')}: ${top.correct} · ${t('النقاط')}: ${money(top.points)}`), h('i', { class: 'sign', dir: 'ltr' }, SIGN))),
    multi && h('ol', { class: 'table' }, st.map((p, i) => h('li', {}, h('em', {}, i + 1), h('i', {}, p.avatar), h('b', {}, p.name), h('span', {}, `${p.correct} ${t('صحيحة')}`), h('strong', {}, cash(p.prize))))),
    h('div', { class: 'row' }, !game.mode.daily && h('button', { class: 'btn gold', id: 'again', 'data-first': true, onclick: tap(() => startGame(again)) }, t('جولة أخرى')), btn('btn', 'rank', t('الترتيب'), () => show('boards', { tab: game.s.mode === 'monthly' ? 'month' : game.s.mode === 'daily' ? 'day' : 'all' })), btn('btn', 'back', t('الرئيسية'), () => show('home', {}, { root: true }), { id: 'home' })),
    !rows.length && h('p', { class: 'bad' }, t('لم تُحفظ النتيجة')),
    h('details', { class: 'review' }, h('summary', { tabindex: 0 }, t('مراجعة الأسئلة')), all.map((l) => { const q = game.picker.get(l.q); return q && h('div', { class: l.ok ? 'ok' : 'no' }, h('p', {}, q.q), h('b', {}, `✓ ${q.a[0]}`), !l.ok && h('span', {}, `✗ ${l.a ?? t('انتهى الوقت')}`), q.e && h('small', {}, q.e)); })));
  return { el, start() { mood(big || multi ? 'win' : 'calm'); if (big || multi) { sfx('win'); sfx('applause2'); confetti(6000, 180); } else sfx('applause1', 0.8); setTimeout(() => el.isConnected && settings.autoplay && music('menu', { fade: 3 }), big || multi ? 13000 : 3500); focusFirst(); } };
}

/* ───── الترتيب ───── */
export function boards({ tab = 'all' } = {}) {
  const TABS = [['all', t('الأفضل جائزةً')], ['month', t('البطولة الشهرية')], ['day', t('تحدي اليوم')], ['past', t('أبطال الأشهر')]];
  const body = h('div', { class: 'board' }), note = h('p', { class: 'dim' });
  const table = (r, by) => (r.length ? h('ol', { class: 'table' }, r.slice(0, 50).map((x, i) => h('li', { class: i < 3 ? 'm' + (i + 1) : '' }, h('em', {}, i + 1), h('i', {}, x.avatar), h('b', {}, x.name), h('span', {}, `${x.rounds} ${t('جولة')}`), h('strong', {}, by === 'points' ? `${money(x.points)} ${t('نقطة')}` : cash(x.prize))))) : h('p', { class: 'empty' }, t('لا نتائج بعد. كن أول من يسجل اسمه هنا.')));
  async function draw() {
    $$('.tab', tabs).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === tab)));
    const rows = await store.results(), day = today(), month = day.slice(0, 7);
    const local = { all: () => store.rank(rows, 'prize'), month: () => store.rank(rows.filter((r) => r.mode === 'monthly' && r.month === month), 'points'), day: () => store.rank(rows.filter((r) => r.mode === 'daily' && r.day === day), 'prize') };
    let data, remote = false; const mine = tab;
    try { if (sync.online()) { data = tab === 'past' ? await sync.remoteTournaments() : await sync.board(tab, { month, day }[tab] ?? ''); remote = true; } } catch { /* نعرض المحلي */ }
    if (data == null) data = tab === 'past' ? await store.tournaments() : local[tab](); if (mine !== tab) return;
    note.textContent = remote ? t('ترتيب كل اللاعبين عبر الخادم') : t('ترتيب لاعبي هذا الجهاز');
    body.replaceChildren(tab === 'past' ? (data.length ? h('div', {}, data.map((m) => h('div', { class: 'champ' }, h('h3', {}, `🏆 ${m.month}`), table(m.standings.slice(0, 3), 'points')))) : h('p', { class: 'empty' }, t('تُحفظ بطولة كل شهر هنا بعد نهايته.'))) : table(data, tab === 'month' ? 'points' : 'prize'));
  }
  const tabs = h('div', { class: 'tabs' }, TABS.map(([id, n]) => h('button', { class: 'tab', 'data-t': id, onclick: tap(() => { tab = id; draw(); }) }, n)));
  draw(); return page(t('ترتيب اللاعبين'), tabs, note, body);
}

/* ───── السجل ───── */
export function log() {
  const body = h('div', {}); const ST = { won: t('فوز كامل'), lost: t('خسارة'), quit: t('انسحاب') };
  store.results().then((r) => { r.sort((a, b) => b.at - a.at); body.replaceChildren(r.length ? h('ol', { class: 'table log' }, r.slice(0, 200).map((x) => h('li', {}, h('i', {}, x.avatar), h('b', {}, x.name, h('small', {}, `${t(modeName(x.mode))} · ${new Date(x.at).toLocaleString('ar-DZ', { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' })}`)), h('span', { class: x.status }, `${ST[x.status]} · ${x.correct} ${t('صحيحة')}`), h('strong', {}, x.mode === 'endless' ? `${money(x.points)} ${t('نقطة')}` : cash(x.prize))))) : h('p', { class: 'empty' }, t('ستظهر جولاتك هنا بعد أول مسابقة.'))); });
  return page(t('سجل النتائج'), body);
}

/* ───── اللاعبون ───── */
export function editPlayer(p) {
  let av = p?.avatar ?? AVATARS[Math.floor(Math.random() * AVATARS.length)];
  const name = h('input', { type: 'text', maxlength: 24, value: p?.name ?? '', placeholder: t('اسم اللاعب'), 'aria-label': t('اسم اللاعب'), 'data-first': true, onkeydown: (e) => e.key === 'Enter' && save() });
  const pics = h('div', { class: 'avatars' }, AVATARS.map((a) => h('button', { 'aria-pressed': String(a === av), onclick: (e) => { av = a; $$('button', pics).forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, a)));
  async function save() { const n = name.value.trim(); if (!n) return name.focus(); const r = await store.savePlayer({ ...p, name: n, avatar: av }); if (p) sync.renamed(r); m.close(r); }
  const m = modal([h('h2', {}, p ? t('تعديل اللاعب') : t('لاعب جديد')), name, pics, h('div', { class: 'row' }, h('button', { class: 'btn gold', id: 'savep', onclick: save }, t('حفظ')), h('button', { class: 'btn', onclick: () => m.close(null) }, t('إلغاء')))], { cls: 'small', label: t('اللاعب') });
  return m.done;
}
export function people() {
  const list = h('div', { class: 'plist' });
  async function draw() {
    const a = await getActive(), ps = await store.players(), rank = new Map(store.rank(await store.results(), 'prize').map((r) => [r.playerId, r]));
    list.replaceChildren(...ps.map((p) => h('div', { class: 'prow' + (p.id === a.id ? ' on' : '') }, h('button', { class: 'person', 'aria-pressed': String(p.id === a.id), onclick: tap(async () => { await store.setSetting('activePlayer', p.id); draw(); }) }, h('i', {}, p.avatar), h('b', {}, p.name, h('small', {}, `${rank.get(p.id)?.rounds ?? 0} ${t('جولة')} · ${cash(rank.get(p.id)?.prize ?? 0)}`))),
      h('button', { class: 'round', 'aria-label': t('تعديل') + ' ' + p.name, onclick: tap(() => editPlayer(p).then(draw)) }, icon('edit')), ps.length > 1 && h('button', { class: 'round', 'aria-label': t('حذف') + ' ' + p.name, onclick: tap(async () => { if (await confirmBox(t('حذف اللاعب'), `${p.name}: ${t('ستُحذف كل نتائجه من هذا الجهاز.')}`, t('حذف'))) { await store.deletePlayer(p.id); draw(); } }) }, icon('trash')))));
  }
  draw(); return page(t('المتسابقون'), list, btn('btn gold', 'plus', t('لاعب جديد'), () => editPlayer().then(async (p) => { if (p) { await store.setSetting('activePlayer', p.id); draw(); } })));
}

/* ───── الإعدادات ───── */
export function prefs() {
  const set = async (k, v) => { await store.setSetting(k, v); if (['music', 'sfx', 'crowd', 'mute'].includes(k)) applyVolumes(); };
  const slide = (k, name, demo) => h('label', { class: 'opt' }, h('span', {}, name), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: String(settings[k]), oninput: (e) => { set(k, +e.target.value); $('output', e.target.parentElement).textContent = Math.round(e.target.value * 100) + '%'; }, onchange: () => demo && sfx(demo) }), h('output', {}, Math.round(settings[k] * 100) + '%'));
  const sw = (k, name, hint, get = () => settings[k], put = (v) => set(k, v)) => h('label', { class: 'opt' }, h('span', {}, name, hint && h('small', {}, hint)), h('input', { type: 'checkbox', class: 'switch', checked: get(), 'data-k': k, onchange: (e) => { put(e.target.checked); sfx('click'); } }));
  const seg = (k, name, opts, after) => h('div', { class: 'opt' }, h('span', {}, name), h('div', { class: 'seg' }, opts.map(([v, n]) => h('button', { 'aria-pressed': String(settings[k] === v), onclick: tap(async (e) => { const g = e.currentTarget.parentElement; await set(k, v); $$('button', g).forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === v))); after?.(); }) }, n))));
  const said = () => host.say('أهلاً بك في المليونير. أنا مقدّم المسابقة، وسأقرأ لك الأسئلة.', { cut: true, force: true });
  const slideV = h('label', { class: 'opt' }, h('span', {}, t('مستوى صوت المقدّم')), h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: String(settings.hostVolume), oninput: (e) => { set('hostVolume', +e.target.value); $('output', e.target.parentElement).textContent = Math.round(e.target.value * 100) + '%'; }, onchange: said }), h('output', {}, Math.round(settings.hostVolume * 100) + '%'));
  const vbox = h('div', { class: 'vbox' });
  const drawV = () => {
    const l = host.voices(), i = Math.max(0, l.indexOf(settings.hostVoice));
    vbox.replaceChildren(h('p', { class: l.length ? 'dim' : 'bad' }, l.length ? t('المقدّم جاهز. الآيات القرآنية تُعرض على الشاشة ولا يقرؤها الصوت الآلي.') : t('لا يوجد صوت عربي على هذا الجهاز. أضف اللغة العربية من إعدادات تحويل النص إلى كلام، ثم أعد فتح اللعبة.')),
      h('div', { class: 'row' }, l.length > 0 && btn('btn', 'voice', t('استماع'), said, { id: 'hear' }), l.length > 1 && btn('btn', 'swap', `${t('الصوت')} ${i + 1} ${t('من')} ${l.length}`, async () => { await set('hostVoice', l[(i + 1) % l.length]); drawV(); $('#voice')?.focus(); said(); }, { id: 'voice' }), !l.length && host.canInstall() && btn('btn', 'plus', t('تثبيت صوت عربي'), () => host.installVoice())));
  };
  host.onVoices(drawV); drawV();
  const off = h('p', { class: 'dim' }); offline().then((x) => (off.textContent = x));
  return page(t('الإعدادات'),
    h('section', {}, h('h2', {}, t('الصوت')), slide('music', t('الموسيقى')), slide('sfx', t('المؤثرات'), 'correct1'), slide('crowd', t('أصوات الجمهور'), 'applause1'), sw('mute', t('كتم الصوت')), h('label', { class: 'opt' }, h('span', {}, t('التشغيل التلقائي'), h('small', {}, t('موسيقى القائمة والافتتاحية'))), h('input', { type: 'checkbox', class: 'switch', checked: settings.autoplay, 'data-k': 'autoplay', onchange: async (e) => { await set('autoplay', e.target.checked); music(settings.autoplay ? 'menu' : null); } })), sw('quietQuran', t('صمت الموسيقى مع آيات القرآن'), t('لا موسيقى ولا تصفيق أثناء عرض الآيات'))),
    h('section', {}, h('h2', {}, t('مقدّم البرنامج')), sw('host', t('المقدّم يقرأ السؤال ويعلّق')), sw('hostOptions', t('قراءة الخيارات أيضاً'), t('مع المؤقت يقرأ السؤال وحده')), slideV, seg('hostRate', t('سرعة الكلام'), [[0.85, t('هادئة')], [1, t('عادية')], [1.15, t('سريعة')]], said), vbox),
    h('section', {}, h('h2', {}, t('المسابقة')), seg('timer', t('مؤقت السؤال'), [[0, t('بلا')], [30, '30 ث'], [60, '60 ث']]), sw('explain', t('شرح الإجابة بعد كل سؤال')), LIFELINES.map((l) => sw('life-' + l.id, t(l.name), '', () => settings.lifelines[l.id], (v) => set('lifelines', { ...settings.lifelines, [l.id]: v })))),
    h('section', {}, h('h2', {}, t('العرض')), seg('view', t('نسخة الشاشة'), [['auto', t('تلقائي')], ['phone', t('هاتف')], ['tv', t('تلفاز')]], () => { applyView(); }), sw('effects', t('المؤثرات الحركية'), t('أوقفها على الأجهزة الضعيفة'))),
    h('section', {}, h('h2', {}, t('البيانات')), off, h('div', { class: 'row' }, h('a', { class: 'btn', href: 'admin/' }, icon('lock'), t('لوحة الإدارة')), btn('btn', 'swap', t('تصفير الأسئلة التي شاهدتها'), async () => { if (await confirmBox(t('تصفير الأسئلة'), t('قد تظهر لك أسئلة سبق أن أجبت عنها.'), t('تصفير'))) { await store.db.tx('seen', (s) => { s.clear(); }); toast(t('تم')); } }))));
}
async function offline() {
  const n = `${money(app.questions.length)} ${t('سؤال محفوظ على الجهاز')}`; if (window.NATIVE) return `${n} · ${t('تعمل دون إنترنت')}`;
  try { const keys = await caches.keys(), k = keys.find((x) => x.startsWith('mln-')); if (k && await (await caches.open(k)).match('__warm')) return `${n} · ${t('جاهزة للعمل دون إنترنت')}`; } catch { /* غير مدعوم */ }
  return `${n} · ${t('تُحمَّل ملفات العمل دون إنترنت في الخلفية')}`;
}

/* ───── طريقة اللعب ───── */
export function help() {
  const safe = settings.ladder.map((s, i) => (s.safe ? i + 1 : 0)).filter(Boolean).join('، ');
  const it = (ic, a, b) => h('li', {}, icon(ic), h('div', {}, h('b', {}, a), h('p', {}, b)));
  return page(t('طريقة اللعب'), h('ul', { class: 'how', tabindex: 0 },
    it('trophy', t('الهدف'), `${t('أجب عن')} ${settings.ladder.length} ${t('سؤالاً متدرجة الصعوبة حتى')} ${cash(settings.ladder.at(-1).amount)}.`),
    it('lock', t('التثبيت'), t('اختر إجابة ثم ثبّتها. يمكنك التراجع قبل التثبيت، ولا رجعة بعده.')),
    it('star', t('المستويات الآمنة'), `${t('عند الأسئلة')} ${safe}. ${t('إن أخطأت بعدها عدت إلى جائزة آخر مستوى آمن.')}`),
    it('exit', t('الانسحاب'), t('انسحب في أي سؤال قبل تثبيت جوابك واحتفظ برصيدك الحالي.')),
    it('people', t('المساعدات'), t('حذف إجابتين، رأي الجمهور، مكالمة صديق لثلاثين ثانية، وتغيير السؤال. كل واحدة مرة في الجولة. الجمهور والصديق قد يخطئان.')),
    it('crown', t('النقاط'), t('كل إجابة صحيحة تمنح نقاطاً حسب صعوبتها وسرعتك، وتُنصَّف عند استعمال مساعدة. مجموعها يحدد ترتيب البطولة الشهرية.')),
    it('voice', t('المقدّم'), t('يقرأ السؤال والخيارات بصوت عربي ويعلّق على إجاباتك. زر مكبر الصوت يعيد القراءة، ومن الإعدادات توقفه أو تغيّر صوته وسرعته.')),
    it('settings', t('التحكم'), t('المس الشاشة، أو استعمل الأسهم وزر الموافقة في جهاز التحكم، أو المفاتيح من 1 إلى 4 لاختيار الإجابة.'))), h('p', { class: 'sign', dir: 'ltr' }, SIGN));
}
export { refresh };
