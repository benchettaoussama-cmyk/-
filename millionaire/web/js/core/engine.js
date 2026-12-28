// محرك اللعبة: آلة حالات خالصة بلا أي اعتماد على الواجهة أو التخزين.
// الحالة كائن JSON كامل، فيمكن حفظها واستئنافها في أي لحظة.
import { hash } from './text.js';
import { seeded, secure, shuffle, weighted } from './rng.js';
import { MODES, levelFor } from './modes.js';
import * as aid from './lifelines.js';

/** يختار سؤالاً: التصنيف أولاً بالتساوي ثم عائلة السؤال، فلا تطغى العائلات الضخمة. */
export class Picker {
  constructor(questions, seen = new Set()) {
    this.byId = new Map(questions.map((q) => [q.id, q]));
    this.seen = seen; // ما رآه اللاعب في جولات سابقة
    this.byLevel = [[], [], [], [], [], []];
    for (const q of questions) this.byLevel[q.level]?.push(q);
  }
  get(id) { return this.byId.get(id); }
  pick({ rng, level, filter = null, cats = null, exclude, fresh = true }) {
    const ok = (q) => !exclude.has(q.id) && (!cats?.length || cats.includes(q.cat)) && (!filter || filter(q));
    // المستوى المطلوب أولاً ثم الأقرب إليه؛ وغير المرئي سابقاً قبل المرئي
    const near = [1, 2, 3, 4, 5].sort((a, b) => Math.abs(a - level) - Math.abs(b - level) || a - b);
    for (const l of near) {
      const all = this.byLevel[l].filter(ok);
      if (!all.length) continue;
      const unseen = fresh ? all.filter((q) => !this.seen.has(q.id)) : all;
      const groups = {};
      for (const q of unseen.length ? unseen : all) { const g = (groups[q.cat] = groups[q.cat] ?? {}), k = q.fact?.split(':')[0] ?? 'admin'; (g[k] = g[k] ?? []).push(q); }
      const fam = groups[weighted(rng, Object.keys(groups).sort(), () => 1)];
      const list = fam[weighted(rng, Object.keys(fam).sort(), (k) => Math.min(8, Math.sqrt(fam[k].length)))];
      return list[Math.floor(rng() * list.length)];
    }
    return null;
  }
}

const newPlayer = (p) => ({ id: p.id, name: p.name, avatar: p.avatar ?? '', pos: 0, prize: 0, points: 0, correct: 0, status: 'playing', used: {}, log: [] });

export class Game {
  constructor(state, picker) { this.s = state; this.picker = picker; }

  static create({ mode, players, ladder, picker, cats = null, level = 0, timer = 0, lifelines = {}, seed = null, now = Date.now() }) {
    const m = MODES[mode];
    if (!m) throw new Error('نمط غير معروف: ' + mode);
    if (!players?.length || (m.multi && players.length < 2)) throw new Error('عدد اللاعبين غير كافٍ');
    const g = new Game({
      v: 1, id: hash(mode + now + Math.random()), mode, seed, startedAt: now, endedAt: null,
      cats: m.choose ? cats : null, level: m.choose ? level : 0, timer: m.timer ?? timer,
      lifelines: Object.fromEntries(['fifty', 'audience', 'phone', 'swap'].map((k) => [k, lifelines[k] !== false])),
      ladder: m.endless ? null : ladder, players: (m.multi ? players : players.slice(0, 1)).map(newPlayer), turn: 0, usedIds: [], cur: null, phase: 'question',
    }, picker);
    g._draw();
    return g;
  }

  get player() { return this.s.players[this.s.turn]; }
  get mode() { return MODES[this.s.mode]; }
  get total() { return this.s.ladder?.length ?? Infinity; }
  get question() { return this.picker.get(this.s.cur.qid); }
  get isLast() { return this.player.pos === this.total - 1; }

  _rng(tag) { return this.s.seed ? seeded(`${this.s.seed}:${tag}:${this.s.usedIds.length}`) : secure; }

  _draw(level = levelFor(this.s.mode, this.player.pos, this.total, this.s.level)) {
    const rng = this._rng('draw');
    const q = this.picker.pick({ rng, level, filter: this.mode.filter, cats: this.s.cats, exclude: new Set(this.s.usedIds), fresh: !this.s.seed });
    if (!q) return false;
    this.s.usedIds.push(q.id);
    this.s.cur = { qid: q.id, perm: shuffle(rng, [0, 1, 2, 3]), removed: [], picked: null, aids: [], votes: null, call: null, timeLeft: this.s.timer || null, ok: null };
    this.s.phase = 'question';
    return true;
  }

  /** ما يجوز للواجهة عرضه: لا يحوي موضع الإجابة الصحيحة إلا بعد الكشف. */
  view() {
    const { cur, phase } = this.s, q = this.question, open = phase === 'revealed' || phase === 'over';
    return {
      id: q.id, cat: q.cat, level: q.level, text: q.q, image: q.image, kind: q.kind, number: this.player.pos + 1, options: cur.perm.map((i) => q.a[i]),
      removed: cur.removed, picked: cur.picked, votes: cur.votes, call: cur.call, timeLeft: cur.timeLeft, phase, aids: cur.aids,
      ...(open && cur.ok !== null ? { correct: cur.perm.indexOf(0), ok: cur.ok, explain: q.e, source: q.src } : {}),
    };
  }

  select(i) {
    if (this.s.phase !== 'question' || !(i >= 0 && i < 4) || this.s.cur.removed.includes(i)) return false;
    this.s.cur.picked = i;
    return true;
  }
  unselect() { if (this.s.phase === 'question') this.s.cur.picked = null; }

  /** تثبيت الجواب: لا رجعة بعده. */
  confirm() {
    if (this.s.phase !== 'question' || this.s.cur.picked === null) return false;
    this.s.phase = 'locked';
    return true;
  }

  canUse(id) { return this.s.phase === 'question' && this.s.lifelines[id] && !this.player.used[id]; }

  /** يستعمل مساعدة مرة واحدة في الجولة. */
  use(id, arg) {
    if (!this.canUse(id)) return null;
    const { cur } = this.s, q = this.question, correct = cur.perm.indexOf(0), rng = this._rng(id);
    const open = [0, 1, 2, 3].filter((i) => !cur.removed.includes(i));
    let out;
    if (id === 'fifty') { out = cur.removed = aid.fifty(rng, correct); cur.picked = null; }
    else if (id === 'audience') out = cur.votes = aid.audience(rng, correct, q.level, open);
    else if (id === 'phone') out = cur.call = aid.phone(rng, arg, correct, q.level, q.cat, open);
    else if (id === 'swap') {
      const old = this.s.cur;
      this.player.used.swap = true;
      if (!this._draw(q.level)) { this.s.cur = old; this.player.used.swap = false; return null; }
      this.s.cur.aids = [...old.aids, 'swap'];
      this.player.log.push({ q: old.qid, skipped: true });
      return this.view();
    } else return null;
    this.player.used[id] = true; cur.aids.push(id);
    return out;
  }

  /** يمرر الوقت بالثواني. يرجع true عند النفاد. */
  tick(sec = 1) {
    const { cur, phase } = this.s;
    if (phase !== 'question' || cur.timeLeft === null) return false;
    cur.timeLeft = Math.max(0, cur.timeLeft - sec);
    if (cur.timeLeft > 0) return false;
    cur.picked = null; this.s.phase = 'locked';
    return true;
  }

  /** كشف النتيجة بعد التثبيت أو نفاد الوقت. */
  reveal() {
    if (this.s.phase !== 'locked') return null;
    const { cur } = this.s, p = this.player, q = this.question;
    const choice = cur.picked === null ? null : q.a[cur.perm[cur.picked]];
    cur.ok = cur.picked !== null && cur.perm[cur.picked] === 0;
    p.log.push({ q: q.id, a: choice, ok: cur.ok, aids: cur.aids });
    if (cur.ok) {
      const bonus = this.s.timer ? Math.round((cur.timeLeft / this.s.timer) * 50) : 0;
      p.points += Math.round(q.level * (100 + bonus) * (cur.aids.length ? 0.5 : 1));
      p.pos++; p.correct++;
      p.prize = this.s.ladder ? this.s.ladder[p.pos - 1].amount : p.points;
      if (p.pos >= this.total) p.status = 'won';
    } else {
      p.status = 'lost';
      p.prize = this.s.ladder ? this.safeAmount(p) : p.points;
    }
    this.s.phase = 'revealed';
    return cur.ok;
  }

  safeAmount(p = this.player) {
    let amount = 0;
    for (let i = 0; i < p.pos; i++) if (this.s.ladder[i].safe) amount = this.s.ladder[i].amount;
    return amount;
  }

  /** الانسحاب بالجائزة الحالية، قبل تثبيت الجواب فقط. */
  quit() {
    if (this.s.phase !== 'question') return false;
    this.player.status = 'quit'; this.player.log.push({ q: this.s.cur.qid, quit: true });
    this.s.phase = 'revealed';
    return true;
  }

  /** بعد معالجة السؤال: دور اللاعب التالي أو نهاية الجولة. */
  next(now = Date.now()) {
    if (this.s.phase !== 'revealed') return false;
    const n = this.s.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.s.turn + k) % n;
      if (this.s.players[i].status !== 'playing') continue;
      this.s.turn = i;
      if (this._draw()) return true;
      this.s.players.forEach((p) => { if (p.status === 'playing') p.status = 'won'; }); // نفد البنك
      break;
    }
    this.s.phase = 'over'; this.s.endedAt = now;
    return true;
  }

  get over() { return this.s.phase === 'over'; }
  standings() { return [...this.s.players].sort((a, b) => b.prize - a.prize || b.points - a.points); }
}
