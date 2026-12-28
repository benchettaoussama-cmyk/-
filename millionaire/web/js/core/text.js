// أدوات النص العربي: التطبيع، البصمة، وكشف التشابه. تعمل في المتصفح وNode.

const DIACRITICS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u08d3-\u08ff\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const DIGITS = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9 };

/** يوحّد رسم الحروف ويحذف التشكيل وعلامات الترقيم. */
export function normalize(text) {
  return String(text).normalize('NFKC').toLowerCase()
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => DIGITS[d])
    .replace(/(\d)[,٬](?=\d{3})/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const STOP = new Set(('ما من هو هي في الي علي عن اي ماذا الذي التي هل كم متي اين مع او ثم هذا هذه ذلك تلك كان كانت يكون تكون بعد قبل عند '
  + 'اسم سنه عام مدينه دوله بلد هما الذين به بها له لها كل بين يسمي تسمي يعرف تعرف حسب تقريبا').split(' ').map(normalize));

/** كلمات ذات معنى: بلا أدوات استفهام ولا «ال» التعريف. */
export function tokens(text) {
  return normalize(text).split(' ').filter((w) => w && !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/^(وال|بال|كال|ال|لل)/, '') : w));
}

/** تجزئة حتمية من 53 بتاً (cyrb53) في 11 محرفاً. */
export function hash(str) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
}

/** بصمة السؤال: لا تتأثر بترتيب الكلمات ولا بالتشكيل ولا بأدوات الاستفهام. */
export function fingerprint(question, image = '') {
  const w = tokens(question);
  // المتتاليات الحسابية يهم فيها الترتيب
  const key = w.filter((x) => /^\d/.test(x)).length > 2 ? w : [...w].sort();
  return hash(key.join(' ') + '|' + (image ?? ''));
}

/** فهرس مقلوب لكشف الأسئلة المعاد صياغتها. */
export class SimilarityIndex {
  constructor() { this.docs = new Map(); this.inv = new Map(); }
  add(id, question, answer, image = '') {
    this.remove(id);
    const set = new Set(tokens(question));
    this.docs.set(id, { set, answer: normalize(answer), image });
    for (const w of set) { if (!this.inv.has(w)) this.inv.set(w, new Set()); this.inv.get(w).add(id); }
  }
  remove(id) {
    const d = this.docs.get(id);
    if (!d) return;
    for (const w of d.set) this.inv.get(w)?.delete(id);
    this.docs.delete(id);
  }
  /** الأسئلة ذات الجواب نفسه والصياغة المتقاربة، أو ذات الكلمات نفسها تماماً. */
  similar(question, answer, { image = '', threshold = 0.65, exclude = null } = {}) {
    const set = new Set(tokens(question)), ans = normalize(answer), hits = new Map(), out = [];
    // الكلمات الشائعة جداً لا تميز سؤالاً عن آخر، فنبدأ من الأندر
    for (const w of [...set].sort((a, b) => (this.inv.get(a)?.size ?? 0) - (this.inv.get(b)?.size ?? 0)).slice(0, Math.max(3, Math.ceil(set.size * 0.7)))) {
      for (const id of this.inv.get(w) ?? []) hits.set(id, 1);
    }
    for (const id of hits.keys()) {
      if (id === exclude) continue;
      const d = this.docs.get(id);
      if (d.image !== image) continue;
      let inter = 0; for (const w of set) if (d.set.has(w)) inter++;
      const score = inter / (set.size + d.set.size - inter);
      // اختلاف الأعداد (سنة، نتيجة) يعني سؤالاً مختلفاً فعلاً
      if (score < 1 && [...set].some((w) => /^\d+$/.test(w) && !d.set.has(w)) && [...d.set].some((w) => /^\d+$/.test(w) && !set.has(w))) continue;
      if (score === 1 || (d.answer === ans && score >= threshold)) out.push({ id, score });
    }
    return out.sort((a, b) => b.score - a.score);
  }
}
