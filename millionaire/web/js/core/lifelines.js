// وسائل المساعدة. كل دالة تأخذ مواضع الخيارات الظاهرة وموضع الصحيح وترجع النتيجة فقط.
import { shuffle, int } from './rng.js';

/** يحذف خاطئتين ويبقي الصحيحة وخاطئة واحدة. */
export function fifty(rng, correct) {
  return shuffle(rng, [0, 1, 2, 3].filter((i) => i !== correct)).slice(0, 2);
}

// احتمال أن تكون الأغلبية أو الصديق على صواب حسب المستوى
const CROWD = [0, 0.95, 0.85, 0.7, 0.55, 0.42];
const FRIEND = [0, 0.95, 0.88, 0.74, 0.58, 0.45];

/** أصوات الجمهور: مجموعها 100 بالضبط، والصحيح مرجّح غير مضمون. */
export function audience(rng, correct, level, open = [0, 1, 2, 3]) {
  const wrong = open.filter((i) => i !== correct);
  const leader = rng() < CROWD[level] ? correct : wrong[int(rng, wrong.length)];
  const w = [0, 0, 0, 0];
  for (const i of open) w[i] = 0.35 + rng() * 0.65;
  const second = Math.max(...open.filter((i) => i !== leader).map((i) => w[i]));
  // كلما صعب السؤال تقاربت الأصوات
  w[leader] = second * (1.15 + (6 - level) * (0.2 + rng() * 0.45));
  if (leader !== correct) w[correct] = Math.max(w[correct], second * 0.75);
  const sum = w.reduce((a, b) => a + b, 0), exact = w.map((x) => (x / sum) * 100), out = exact.map(Math.floor);
  // توزيع البواقي على الأكبر كسراً حتى يكتمل 100
  const order = [...open].sort((a, b) => (exact[b] % 1) - (exact[a] % 1));
  for (let rest = 100 - out.reduce((a, b) => a + b, 0), k = 0; rest > 0; rest--, k++) out[order[k % order.length]]++;
  return out;
}

export const FRIENDS = [
  { id: 'prof', name: 'الأستاذ مراد', job: 'أستاذ تاريخ وأدب', cats: ['dz_history', 'dz_revolution', 'islamic_history', 'historical_figures', 'ancient', 'literature', 'general'] },
  { id: 'doc', name: 'الدكتورة أمينة', job: 'طبيبة وباحثة', cats: ['medicine', 'sci_facts', 'sci_tech', 'inventions', 'animals_nature', 'puzzles'] },
  { id: 'imam', name: 'الشيخ عبد الرحمن', job: 'إمام ومعلم قرآن', cats: ['quran', 'seerah', 'prophets', 'islamic_history', 'literature'] },
  { id: 'fan', name: 'كريم', job: 'صحفي رياضي ورحالة', cats: ['world_sports', 'dz_football', 'world_cup', 'afcon', 'geography', 'capitals', 'economy', 'arts_cinema', 'misc'] },
];

/** رأي الصديق ونسبة ثقته. المختص أدق وأوثق، ولا أحد معصوم. */
export function phone(rng, friendId, correct, level, cat, open = [0, 1, 2, 3]) {
  const f = FRIENDS.find((x) => x.id === friendId) ?? FRIENDS[0];
  const expert = f.cats.includes(cat);
  const p = Math.min(0.96, FRIEND[level] + (expert ? 0.12 : -0.08));
  const right = rng() < p, wrong = open.filter((i) => i !== correct);
  const pick = right ? correct : wrong[int(rng, wrong.length)];
  const base = (expert ? 82 : 66) - level * 5 + (right ? 8 : -8);
  return { friend: f.id, pick, confidence: Math.max(25, Math.min(97, Math.round(base + rng() * 20))) };
}
