// تعريف أنماط اللعب وسلم الجوائز. إضافة نمط جديد = سطر جديد هنا.
export const LEVELS = ['', 'سهل', 'متوسط', 'صعب', 'خبير', 'عبقري'];

export const DEFAULT_LADDER = [100, 200, 300, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 1000000, 2000000, 4000000, 8000000, 16000000, 32000000]
  .map((amount, i) => ({ amount, safe: i === 4 || i === 9 || i === 14 }));

export const LIFELINES = [
  { id: 'fifty', name: 'حذف إجابتين', short: '50:50' },
  { id: 'audience', name: 'الاستعانة بالجمهور', short: 'الجمهور' },
  { id: 'phone', name: 'الاتصال بصديق', short: 'صديق' },
  { id: 'swap', name: 'تغيير السؤال', short: 'تغيير' },
];

const isDz = (q) => q.cat.startsWith('dz_') || q.tags.includes('dz');
const inCats = (...c) => (q) => c.includes(q.cat);

/** choose: هل يسمح باختيار التصنيف والصعوبة. timer: ثوانٍ مفروضة. levels: حصر الصعوبة. */
export const MODES = {
  classic: { name: 'المسابقة الكلاسيكية', icon: 'trophy', desc: '20 سؤالاً نحو الجائزة الكبرى', choose: true },
  speed: { name: 'تحدي السرعة', icon: 'bolt', desc: '15 ثانية فقط لكل سؤال', choose: true, timer: 15 },
  algeria: { name: 'تحدي الجزائر', icon: 'flag', desc: 'تاريخ وثقافة وجغرافيا الجزائر', filter: isDz },
  religion: { name: 'التحدي الديني', icon: 'mosque', desc: 'القرآن والسيرة والتاريخ الإسلامي', filter: inCats('quran', 'seerah', 'prophets', 'islamic_history') },
  sport: { name: 'التحدي الرياضي', icon: 'ball', desc: 'كرة القدم والأولمبياد والبطولات', filter: inCats('world_sports', 'dz_football', 'world_cup', 'afcon') },
  genius: { name: 'تحدي العباقرة', icon: 'atom', desc: 'أسئلة صعبة جداً من البداية', levels: [4, 5] },
  friends: { name: 'تحدي الأصدقاء', icon: 'people', desc: 'من لاعبين إلى ستة بالتناوب', choose: true, multi: true },
  daily: { name: 'التحدي اليومي', icon: 'calendar', desc: 'مجموعة واحدة للجميع كل يوم', daily: true },
  monthly: { name: 'البطولة الشهرية', icon: 'crown', desc: 'اجمع النقاط وتصدر ترتيب الشهر', timer: 45 },
  endless: { name: 'الوضع اللانهائي', icon: 'infinity', desc: 'استمر حتى أول إجابة خاطئة', choose: true, endless: true },
};

/** مستوى السؤال حسب موقعه في السلم، أياً كان طول السلم. */
export function levelFor(mode, pos, total, fixed) {
  if (fixed) return fixed;
  const m = MODES[mode];
  if (m.endless) return Math.min(5, 1 + Math.floor(pos / 5));
  const l = m.levels ?? [1, 2, 3, 4, 5];
  return l[Math.min(l.length - 1, Math.floor((pos / total) * l.length))];
}

/** التاريخ المحلي بصيغة YYYY-MM-DD */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const money = (n) => Number(n).toLocaleString('en-US');
