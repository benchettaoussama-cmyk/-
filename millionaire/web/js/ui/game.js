// شاشة المسابقة: تعرض حالة المحرك وتدير الإيقاع الدرامي.
import { h, add, $, $$, t, rich, sleep, HAS_AR } from './dom.js';
import { icon } from './icons.js';
import { modal, confirmBox, topModal } from './modal.js';
import { focusFirst } from './focus.js';
import { mood, confetti, banner, reduced } from './stage.js';
import { music, ambience, sfx, hush, preload } from './audio.js';
import * as host from './host.js';
import { line, readQuestion, speakable, amount, ordinal, LETTER } from '../core/speech.js';
import { LIFELINES, LEVELS, MODES, money } from '../core/modes.js';
import { FRIENDS } from '../core/lifelines.js';
import * as store from '../db/store.js';
import { settings } from '../db/store.js';

export const LETTERS = ['أ', 'ب', 'ج', 'د'];
const AID_ICON = { audience: 'people', phone: 'phone', swap: 'swap' };
export const cash = (n) => `${money(n)} ${settings.currency}`;

export function gameScreen(game, cats, { onOver }) {
  const s = () => game.s, catName = Object.fromEntries(cats.map((c) => [c.id, c])), endless = game.mode.endless;
  let alive = true, busy = false, timer;
  const el = {
    num: h('b'), prize: h('b'), cat: h('span', { class: 'chip' }), lvl: h('span', { class: 'chip lvl' }), clock: h('div', { class: 'clock', role: 'timer' }), who: h('div', { class: 'who' }),
    aids: h('div', { class: 'aids' }), q: h('div', { class: 'qtext' }), img: h('div', { class: 'qimg' }), answers: h('div', { class: 'answers' }), foot: h('div', { class: 'foot', 'aria-live': 'polite' }), ladder: h('ol', { class: 'ladder', 'aria-label': t('سلم الجوائز') }), strip: h('div', { class: 'strip', 'aria-hidden': 'true' }),
  };
  const root = h('section', { class: 'game' + (endless ? ' endless' : '') },
    h('header', { class: 'gtop' },
      h('div', { class: 'stat' }, h('small', {}, t('السؤال')), el.num), h('div', { class: 'stat gold' }, h('small', {}, endless ? t('النقاط') : t('الرصيد الحالي')), el.prize), el.aids,
      h('div', { class: 'gbtns' }, h('button', { class: 'round', id: 'say', hidden: !host.hostOn(), 'aria-label': t('إعادة قراءة السؤال'), onclick: () => read(true) }, icon('voice')), !endless && h('button', { class: 'round only-phone', 'aria-label': t('سلم الجوائز'), onclick: showLadder }, icon('ladder')), h('button', { class: 'round', id: 'quit', 'aria-label': t('انسحاب'), onclick: askQuit }, icon('exit')))),
    el.strip,
    h('div', { class: 'gmain' }, el.who, h('div', { class: 'qbox' }, h('div', { class: 'qmeta' }, el.cat, el.clock, el.lvl), h('div', { class: 'qbody' }, el.img, el.q)), el.answers, el.foot),
    !endless && el.ladder);

  /* ── الرسم ── */
  function ladderRows(p) {
    return s().ladder.map((r, i) => h('li', { class: [r.safe && 'safe', i === p.pos && p.status === 'playing' && 'now', i < p.pos && 'done'].filter(Boolean).join(' '), 'aria-current': i === p.pos ? 'step' : null }, h('span', {}, i + 1), h('b', {}, cash(r.amount)))).reverse();
  }
  function drawAids() {
    el.aids.replaceChildren(...LIFELINES.filter((l) => s().lifelines[l.id]).map((l) => {
      const used = game.player.used[l.id];
      return h('button', { class: 'aid' + (used ? ' used' : ''), id: 'aid-' + l.id, disabled: !game.canUse(l.id) || busy, 'aria-label': t(l.name) + (used ? ` (${t('مستعملة')})` : ''), onclick: () => useAid(l.id) }, l.id === 'fifty' ? h('b', { dir: 'ltr' }, '50:50') : icon(AID_ICON[l.id]), h('small', {}, t(l.id === 'fifty' ? 'حذف إجابتين' : l.short)));
    }));
  }
  function drawTime() {
    const c = s().cur; el.clock.hidden = c.timeLeft === null; if (c.timeLeft === null) return;
    el.clock.textContent = c.timeLeft; el.clock.style.setProperty('--p', c.timeLeft / s().timer); el.clock.classList.toggle('hot', c.timeLeft <= 5);
  }
  function fit() { // يصغّر الخط حتى يتسع السؤال دون تمرير
    const box = el.q.parentElement; let k = 1; el.q.style.setProperty('--k', k);
    while (k > 0.5 && (box.scrollHeight > box.clientHeight + 2 || el.q.scrollWidth > el.q.clientWidth + 2)) { k -= 0.06; el.q.style.setProperty('--k', k); }
    for (const b of $$('.ans', el.answers)) { let j = 1; const x = $('.at', b); x.style.setProperty('--k', j); while (j > 0.55 && (x.scrollHeight > b.clientHeight - 4 || x.scrollWidth > x.clientWidth + 1)) { j -= 0.07; x.style.setProperty('--k', j); } }
  }
  function draw(animate) {
    const v = game.view(), p = game.player, c = catName[v.cat];
    el.num.textContent = endless ? v.number : `${v.number} ${t('من')} ${game.total}`;
    el.prize.textContent = endless ? money(p.points) : cash(p.prize);
    el.cat.replaceChildren(icon(c?.icon), c?.name ?? ''); el.lvl.textContent = t(LEVELS[v.level]); el.lvl.dataset.l = v.level;
    el.who.hidden = s().players.length < 2;
    el.who.replaceChildren(...s().players.map((x, i) => h('span', { class: [i === s().turn && 'now', x.status !== 'playing' && 'out'].filter(Boolean).join(' ') }, x.avatar + ' ' + x.name, h('small', {}, cash(x.prize)))));
    el.q.replaceChildren(...rich(v.text)); el.q.classList.toggle('isverse', v.kind === 'verse');
    el.img.hidden = !v.image; el.img.replaceChildren(...(v.image ? [h('img', { src: v.image, alt: t('صورة السؤال') })] : []));
    el.answers.replaceChildren(...v.options.map((text, i) => h('button', { class: 'ans', 'data-i': i, style: { '--n': i }, onclick: () => pick(i) }, h('i', {}, LETTERS[i]), h('span', { class: 'at', dir: HAS_AR.test(text) ? 'rtl' : 'ltr' }, rich(text)), h('em', {}))));
    if (!endless) el.ladder.replaceChildren(...ladderRows(p));
    el.strip.replaceChildren(...(endless ? [] : s().ladder.map((r, i) => h('i', { class: [r.safe && 'safe', i === p.pos && 'now', i < p.pos && 'done'].filter(Boolean).join(' ') }))));
    drawAids(); drawTime(); marks(); foot(); fit();
    if (animate) { root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter'); }
  }
  function marks() {
    const v = game.view(); root.dataset.phase = v.phase;
    $$('.ans', el.answers).forEach((b, i) => {
      b.classList.toggle('gone', v.removed.includes(i)); b.classList.toggle('sel', v.picked === i);
      b.classList.toggle('good', v.correct === i); b.classList.toggle('bad', v.correct !== undefined && v.picked === i && !v.ok);
      b.disabled = v.phase !== 'question' || v.removed.includes(i); b.setAttribute('aria-pressed', String(v.picked === i));
      const call = v.call?.pick === i ? '📞' : '';
      $('em', b).textContent = [call, v.votes && !v.removed.includes(i) ? v.votes[i] + '%' : ''].filter(Boolean).join(' ');
    });
  }
  function foot() {
    const v = game.view(); el.foot.className = 'foot';
    if (v.phase === 'question' && v.picked !== null) add(clear(), [h('span', { class: 'ask' }, t('هل هذا جوابك النهائي؟')), h('button', { class: 'btn gold', id: 'confirm', onclick: lock }, icon('lock'), t('تثبيت الجواب')), h('button', { class: 'btn', id: 'undo', onclick: undo }, t('تراجع'))]);
    else if (v.phase === 'question') add(clear(), h('span', { class: 'hint' }, t('اختر إجابة واحدة ثم ثبّتها')));
    else if (v.phase === 'locked') add(clear(), h('span', { class: 'ask pulse' }, t('تم التثبيت…')));
    else if (v.phase === 'revealed') {
      const quit = game.player.status === 'quit', ok = v.ok, timeout = !quit && v.picked === null;
      el.foot.classList.add('done', ok ? 'ok' : 'no');
      add(clear(), [h('div', { class: 'why' }, h('strong', {}, quit ? t('انسحاب موفق') : ok ? t('إجابة صحيحة!') : timeout ? t('انتهى الوقت') : t('إجابة خاطئة')), !quit && settings.explain && h('p', {}, rich(v.explain)), !quit && settings.explain && v.source && h('small', {}, `${t('المصدر')}: ${v.source}`)), h('button', { class: 'btn gold', id: 'next', onclick: next }, nextLabel())]);
    }
  }
  const clear = () => (el.foot.replaceChildren(), el.foot);
  const nextLabel = () => (s().players.some((p) => p.status === 'playing') ? (s().players.length > 1 ? t('الدور التالي') : t('السؤال التالي')) : t('عرض النتيجة'));

  /* ── الإيقاع ── */
  const tier = () => (endless ? Math.min(5, 1 + Math.floor(game.player.pos / 5)) : Math.min(5, 1 + Math.floor((game.player.pos / game.total) * 5)));
  const quiet = () => settings.quietQuran && game.question.kind === 'verse';
  const bedOn = () => { music(quiet() ? null : 'bed' + tier()); ambience('murmur'); };
  const save = () => store.saveRound(s()).catch((e) => console.error(e));

  const worth = (n) => (endless ? '' : amount(n, settings.currency));
  /** مع المؤقت يقرأ السؤال وحده حتى لا يضيع الوقت، وزر الإعادة يقرأ كل شيء. */
  function read(again) { if (s().phase === 'question' && !busy) host.say(readQuestion(game.view(), again || (settings.hostOptions && !s().timer)), { cut: again }); }
  async function present() {
    if (!alive) return;
    busy = true; mood(tier() >= 4 ? 'tense' : 'calm'); draw(false); root.classList.add('wait'); save();
    const p = game.player, turn = s().players.length > 1 ? `${p.avatar} ${p.name}` : t('السؤال') + ' ' + (p.pos + 1);
    host.say([p.pos === 0 && s().turn === 0 && line('first'), s().players.length > 1 && `${p.name}، تفضل.`, !endless && game.isLast ? `السؤال الأخير، مقابل ${worth(s().ladder.at(-1).amount)}.` : ordinal(p.pos + 1) + (endless ? '.' : `، مقابل ${worth(s().ladder[p.pos].amount)}.`)], { cut: true });
    if (!endless && game.isLast) { hush(); sfx('final'); mood('tense'); await banner(t('السؤال الأخير'), cash(s().ladder.at(-1).amount), 'grand', reduced() ? 1200 : 4200); } else { sfx('transition'); await banner(turn, endless ? money(p.points) : cash(s().ladder[p.pos].amount), '', 1050); }
    if (!alive) return;
    root.classList.remove('wait'); busy = false; draw(true); bedOn(); focusFirst(el.answers); run(); read();
    preload('select', 'lock', 'suspense', 'correct1', 'correct2', 'wrong', 'applause1', 'ooh', 'bed' + Math.min(5, tier() + 1));
  }
  function run() {
    clearInterval(timer); if (s().cur.timeLeft === null || s().phase !== 'question') return;
    timer = setInterval(() => {
      if (busy) return; // يتوقف أثناء المساعدات فقط، لا عند فتح النوافذ أو مغادرة الشاشة
      const out = game.tick(1); drawTime(); if (s().cur.timeLeft <= 5) sfx('tick'); if (out) timeUp(); else if (s().cur.timeLeft % 3 === 0) save();
    }, 1000);
  }
  async function timeUp() { clearInterval(timer); await save(); marks(); foot(); hush(); sfx('timeout'); await sleep(900); if (alive) reveal(); }
  function pick(i) {
    if (busy || !game.select(i)) return;
    host.say(line('sure'), { cut: true });
    sfx('select'); marks(); foot(); fit(); $('#confirm')?.focus({ preventScroll: true });
  }
  function undo() { host.stop(); const i = s().cur.picked; game.unselect(); marks(); foot(); $(`[data-i="${i}"]`, el.answers)?.focus(); }
  async function lock() {
    if (busy || !game.confirm()) return;
    clearInterval(timer); busy = true; mood('lock'); marks(); foot(); drawAids(); hush(0.15); sfx('lock'); host.stop(); if (tier() >= 2 && !reduced()) host.say(line('lock'));
    await save(); // التثبيت محفوظ قبل الكشف، فلا يفيد إغلاق اللعبة
    const long = tier() >= 2 && !reduced(); await sleep(reduced() ? 500 : 700);
    if (long && !quiet()) sfx('suspense');
    await sleep(reduced() ? 300 : long ? (tier() >= 4 ? 4200 : 3000) : 900);
    if (alive) reveal();
  }
  async function reveal() {
    busy = true; const p = game.player, before = p.pos, q = game.question, ok = game.reveal(); hush(0.1);
    if (ok === null) { busy = false; return; }
    store.recordAnswer(p.id, q.id, ok).catch(console.error); save(); marks(); foot(); drawAids();
    host.stop(); host.say(ok ? [line(p.status === 'won' ? 'won' : 'right'), !endless && `رصيدك الآن ${worth(p.prize)}.`, !endless && s().ladder[before].safe && p.status !== 'won' && 'وصلت إلى مستوى آمن.'] : [line(s().cur.picked === null ? 'timeout' : 'wrong'), `الإجابة الصحيحة: ${speakable(q.a[0])}.`]);
    if (ok) {
      const safe = !endless && s().ladder[before].safe, won = p.status === 'won';
      mood('win'); sfx(won ? 'win' : safe ? 'correct2' : 'correct1'); if (!quiet()) sfx(won || safe ? 'applause2' : 'applause1', 0.9);
      el.prize.textContent = endless ? money(p.points) : cash(p.prize); el.prize.classList.add('bump');
      if (!endless) { el.ladder.replaceChildren(...ladderRows(p)); }
      if (safe || won) confetti(won ? 7000 : 2800, won ? 200 : 110);
      if (safe && !won) { await sleep(700); if (alive) await banner(t('مستوى آمن'), cash(p.prize), 'safe', 1900); }
    } else { mood('lose'); sfx('wrong'); if (!quiet()) sfx('ooh'); }
    busy = false; el.prize.classList.remove('bump'); fit(); $('#next')?.focus({ preventScroll: true });
  }
  async function next() {
    if (busy || !game.next()) return;
    host.stop();
    hush(0.3);
    if (game.over) { alive = false; clearInterval(timer); ambience(null); return onOver(); }
    present();
  }
  async function askQuit() {
    if (busy) return;
    if (s().phase !== 'question') return next();
    const p = game.player;
    if (!(await confirmBox(t('الانسحاب'), t('ستغادر بهذا الرصيد:') + ' ' + (endless ? money(p.points) : cash(p.prize)), t('نعم، أنسحب'), t('أواصل اللعب'))) || !game.quit()) return;
    clearInterval(timer); hush(); host.say(line('quit'), { cut: true }); sfx('walkaway'); sfx('applause1'); mood('calm'); save(); marks(); foot(); drawAids(); $('#next')?.focus();
  }

  /* ── المساعدات ── */
  async function useAid(id) {
    if (busy || !game.canUse(id)) return;
    let arg; if (id === 'phone' && !(arg = await chooseFriend())) return;
    if (busy || !game.canUse(id)) return;
    busy = true; const qid = s().cur.qid, out = game.use(id, arg);
    if (!out) { busy = false; return; }
    host.say(line(id), { cut: true });
    store.recordLifeline(s().id, game.player.id, id, qid).catch(console.error); await save(); drawAids(); foot();
    if (id === 'fifty') { sfx('fifty'); marks(); await sleep(500); }
    if (id === 'swap') { store.markSeen(game.player.id, qid).catch(console.error); sfx('swap'); root.classList.add('swap'); await sleep(reduced() ? 0 : 380); root.classList.remove('swap'); draw(true); bedOn(); }
    if (id === 'audience') await showAudience(out);
    if (id === 'phone') await showCall(out);
    if (!alive) return;
    marks(); fit(); busy = false; drawAids(); run(); focusFirst(el.answers); if (id === 'swap') read();
  }
  async function showAudience(votes) {
    music('audience'); sfx('applause1', 0.7);
    const gone = s().cur.removed, bars = votes.map((v, i) => h('div', { class: 'bar' + (gone.includes(i) ? ' gone' : '') }, h('b', {}, '…'), h('div', {}, h('i')), h('span', {}, LETTERS[i])));
    const m = modal([h('h2', {}, icon('people'), t('رأي الجمهور')), h('div', { class: 'bars' }, bars), h('p', { class: 'dim' }, t('يصوّت الجمهور الآن…')), h('button', { class: 'btn gold', disabled: true, onclick: () => m.close() }, t('شكراً للجمهور'))], { cls: 'aud', label: t('رأي الجمهور'), onBack: () => !$('button', m.el).disabled && m.close() });
    if (!reduced()) for (let k = 0; k < 9 && alive; k++) { bars.forEach((b, i) => !gone.includes(i) && $('i', b).style.setProperty('--v', 0.1 + Math.random() * 0.6)); await sleep(260); }
    const top = Math.max(...votes); bars.forEach((b, i) => { $('i', b).style.setProperty('--v', votes[i] / 100); $('b', b).textContent = votes[i] + '%'; b.classList.toggle('top', votes[i] === top); });
    host.say(`أغلبية الجمهور مع الجواب ${LETTER[votes.indexOf(top)]}.`); sfx('applause2', 0.7); $('.dim', m.el).textContent = t('الأغلبية قد تصيب وقد تخطئ، والقرار لك.'); $('button', m.el).disabled = false; focusFirst(m.el);
    await m.done; bedOn();
  }
  function chooseFriend() {
    const m = modal([h('h2', {}, icon('phone'), t('بمن تريد الاتصال؟')), h('div', { class: 'friends' }, FRIENDS.map((f) => h('button', { class: 'friend', onclick: () => m.close(f.id) }, h('b', {}, f.name), h('small', {}, t(f.job))))), h('button', { class: 'btn', onclick: () => m.close(null) }, t('إلغاء'))], { label: t('الاتصال بصديق') });
    return m.done;
  }
  async function showCall({ friend, pick, confidence }) {
    const f = FRIENDS.find((x) => x.id === friend), v = game.view(), said = h('div', { class: 'said', 'aria-live': 'polite' }), count = h('div', { class: 'count' }, '30');
    const sure = confidence >= 80 ? t('أنا شبه متأكد') : confidence >= 60 ? t('أميل بقوة') : confidence >= 45 ? t('أظن') : t('لست متأكداً، لكن أخمّن');
    let end = false; const m = modal([h('h2', {}, icon('phone'), f.name), h('p', { class: 'dim' }, t(f.job)), count, said, h('button', { class: 'btn gold', onclick: () => m.close() }, t('إنهاء المكالمة'))], { cls: 'call', label: t('مكالمة') });
    m.done.then(() => (end = true));
    const say = (who, x) => { said.append(h('p', { class: who }, x)); said.scrollTop = 1e6; };
    music(null, { out: 0.2 }); sfx('ring'); say('me', t('جارٍ الاتصال…')); await sleep(2600); if (end || !alive) return bedOn();
    music('clock'); const lines = { 30: ['me', `${t('مرحباً')} ${f.name}، ${t('أحتاج مساعدتك في هذا السؤال.')}`], 27: ['him', t('أهلاً! أسمعك جيداً، تفضل.')], 24: ['me', t('قرأت عليه السؤال والخيارات…')], 20: ['him', t('دعني أفكر قليلاً…')], 14: ['him', `${sure}: ${LETTERS[pick]} – ${v.options[pick]}`], 11: ['him', `${t('ثقتي')} ${confidence}%`], 3: ['him', t('بالتوفيق!')] };
    for (let n = 30; n >= 0 && !end && alive; n--) { count.textContent = n; count.style.setProperty('--p', n / 30); if (lines[n]) say(...lines[n]); if (n <= 5) sfx('tick'); await Promise.race([sleep(1000), m.done]); }
    m.close(); if (alive) bedOn();
  }
  function showLadder() { const m = modal([h('h2', {}, t('سلم الجوائز')), h('ol', { class: 'ladder big' }, ladderRows(game.player)), h('button', { class: 'btn', onclick: () => m.close() }, t('إغلاق'))], { label: t('سلم الجوائز') }); $('.now', m.el)?.scrollIntoView({ block: 'center' }); }

  const onSize = () => fit(), onHide = () => { if (alive && document.hidden) save(); };
  addEventListener('resize', onSize); document.addEventListener('visibilitychange', onHide);
  return {
    el: root,
    start() { // جولة جديدة أو مستأنفة
      if (s().phase === 'question') return present();
      draw(); if (s().phase === 'locked') reveal(); else { busy = false; $('#next')?.focus(); }
    },
    back: askQuit, paint: draw, get busy() { return busy; },
    key(e) {
      if (/^[rق]$/i.test(e.key) && !topModal()) { read(true); return true; }
      const i = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3, 'أ': 0, 'ش': 0, 'ب': 1, 'لا': 1, 'ج': 2, 'ؤ': 2, 'د': 3, 'ي': 3 }[e.key.toLowerCase?.()];
      if (i === undefined || topModal()) return false; pick(i); return true;
    },
    destroy() { alive = false; host.stop(); clearInterval(timer); hush(); ambience(null); removeEventListener('resize', onSize); document.removeEventListener('visibilitychange', onHide); },
  };
}
export const modeName = (m) => MODES[m]?.name ?? m;
