// بناء بنك الأسئلة: node tools/bank/build.mjs
// يجمع الأسئلة المحررة والمولدة من البيانات الموثقة، ثم يرفض أي مكرر أو سؤال معيب.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { normalize, tokens, hash, fingerprint, SimilarityIndex } from '../../web/js/core/text.js';
import { seeded, shuffle, int } from '../../web/js/core/rng.js';
import * as T from './tables.mjs';

const DIR = import.meta.dirname, OUT = path.join(DIR, '../../web/data');
const src = (f) => fs.readFileSync(path.join(DIR, 'sources', f), 'utf8');
const json = (f) => JSON.parse(src(f));
const raw = [], rejected = [];
const rnd = (key) => seeded('bank:' + key);
const names = new Intl.DisplayNames(['ar'], { type: 'region' }), langs = new Intl.DisplayNames(['ar'], { type: 'language' });
const cname = (iso) => T.COUNTRY_NAMES[iso] ?? names.of(iso).replace('أفريقيا', 'إفريقيا').replace('المملكة العربية السعودية', 'السعودية').replace('الإمارات العربية المتحدة', 'الإمارات');

/** fact: مفتاح المعلومة نفسها؛ يمنع سؤالين مختلفي الصياغة عن المعلومة الواحدة. */
const DZ = /الجزائر|جزائري|قسنطينة|وهران|تلمسان|سوناطراك/;
function add(q) {
  const tags = q.tags ?? [];
  if (q.status === 'curated' && !tags.includes('dz') && (q.cat.startsWith('dz_') || DZ.test(q.q + q.a[0]))) tags.push('dz');
  raw.push({ status: 'verified', ...q, tags });
}
function sample(rng, pool, n, ban) {
  const seen = new Set(ban.map(normalize)), out = [];
  for (const v of shuffle(rng, pool)) {
    if (seen.has(normalize(v))) continue;
    seen.add(normalize(v)); out.push(v);
    if (out.length === n) break;
  }
  return out;
}
const near = (rng, arr, i, w) => arr.filter((_, j) => j !== i && Math.abs(j - i) <= w);

/* ───────── 1. الأسئلة المحررة يدوياً ───────── */
for (const f of fs.readdirSync(path.join(DIR, 'curated')).sort()) {
  let mode = null, cat, tpl, ex, rows = [], extra = [];
  const flush = () => {
    const pool = [...new Set([...rows.map((r) => r.b), ...extra])];
    for (const { level, a, b } of rows) {
      const key = tpl + a, rng = rnd(key);
      const i = pool.indexOf(b);
      const isYear = /^\d+ ?(م|هـ)$/.test(b);
      let w = isYear ? years(rng, b, pool) : sample(rng, near(rng, pool, i, 7).length >= 3 ? near(rng, pool, i, 7) : pool, 3, [b]);
      add({ cat, level, q: tpl.replaceAll('{a}', a).replace('؟؟', '؟'), a: [b, ...w], e: ex.replaceAll('{a}', a).replaceAll('{b}', b), src: 'تحرير المشروع', status: 'curated', fact: `cur:${hash(key)}` });
    }
    rows = []; extra = [];
  };
  for (const line of fs.readFileSync(path.join(DIR, 'curated', f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (line.startsWith('T|')) { flush(); [, cat, tpl, ex] = line.split('|'); mode = 'T'; continue; }
    if (line.startsWith('M|')) { flush(); cat = line.split('|')[1].trim(); mode = 'M'; continue; }
    if (mode === 'T') {
      if (line.startsWith('+')) { extra = line.slice(1).split(',').map((s) => s.trim()); continue; }
      const m = line.match(/^(\d) (.+) = (.+)$/);
      if (!m) throw new Error(`${f}: سطر غير مفهوم: ${line}`);
      rows.push({ level: +m[1], a: m[2].trim(), b: m[3].trim() });
    } else {
      const p = line.split('|').map((s) => s.trim());
      if (p.length !== 7) throw new Error(`${f}: عدد حقول خاطئ (${p.length}): ${line}`);
      add({ cat, level: +p[0], q: p[1], a: p.slice(2, 6), e: p[6], src: 'تحرير المشروع', status: 'curated', fact: `cur:${hash(p[1])}` });
    }
  }
  flush();
}
function years(rng, b, pool) {
  const [, n, u] = b.match(/^(\d+) ?(م|هـ)$/), y = +n, sep = b.includes(' ') ? ' ' : '';
  const real = pool.filter((p) => p !== b && Math.abs(parseInt(p) - y) <= 30 && parseInt(p) !== y);
  const out = sample(rng, real, 3, [b]);
  for (let d = 1; out.length < 3; d++) for (const c of [y + d * 2 + int(rng, 2), y - d * 3]) if (c > 0 && out.length < 3 && !out.some((o) => parseInt(o) === c)) out.push(c + sep + u);
  return out;
}

/* ───────── 2. الدول ───────── */
const SRC_C = 'mledoze/countries (ODbL)';
const all = json('countries.json'), byA3 = Object.fromEntries(all.map((c) => [c.a3, c]));
const C = all.filter((c) => (c.un || ['VA', 'PS'].includes(c.iso)) && c.iso !== 'IL').map((c) => ({ ...c, name: cname(c.iso) }));
const byIso = Object.fromEntries(C.map((c) => [c.iso, c]));
const cap = {};
for (const e of T.CAPITALS.split(/\s+/)) { const [iso, r] = e.split(':'), [n, l] = r.split('*'); cap[iso] = { n: n.replaceAll('_', ' '), l: +l }; }
const fame = (iso) => cap[iso]?.l ?? 3;
const dzTag = (iso) => (iso === 'DZ' ? ['dz'] : []);
const REGION = { Africa: 'إفريقيا', Europe: 'أوروبا', Asia: 'آسيا', Oceania: 'أوقيانوسيا', Americas: 'الأمريكتان' };
const clamp = (n) => Math.max(1, Math.min(5, n));

for (const c of C) {
  const k = cap[c.iso], rng = rnd('c' + c.iso);
  const peers = C.filter((x) => x !== c && x.region === c.region), sub = C.filter((x) => x !== c && x.sub === c.sub);
  if (k) {
    const pool = (sub.length > 5 ? sub : peers).map((x) => cap[x.iso]?.n).filter(Boolean);
    const self = normalize(c.name) === normalize(k.n) || normalize(k.n).includes(normalize(c.name));
    if (!self) add({ cat: 'capitals', level: k.l, q: `ما عاصمة ${c.name}؟`, a: [k.n, ...sample(rng, pool, 3, [k.n])], e: c.iso === 'PS' ? 'القدس هي عاصمة دولة فلسطين كما أُعلن في الجزائر يوم 15 نوفمبر 1988.' : `${k.n} هي عاصمة ${c.name}.`, src: SRC_C, fact: 'capital:' + c.iso, tags: dzTag(c.iso) });
  }
  // العلم (علم أفغانستان محل خلاف دولي فاستُبعد)
  if (c.iso !== 'AF') add({ cat: 'capitals', level: clamp(fame(c.iso)), q: 'لأي دولة هذا العلم؟', image: `flags/${c.iso.toLowerCase()}.webp`, a: [c.name, ...sample(rng, (sub.length > 5 ? sub : peers).map((x) => x.name), 3, [c.name])], e: `هذا علم ${c.name}.`, src: 'lipis/flag-icons (MIT)', fact: 'flag:' + c.iso });
  // القارة
  if (REGION[c.region] && !['TR', 'RU', 'EG', 'KZ', 'AZ', 'GE', 'AM', 'CY', 'TL', 'ID'].includes(c.iso) && fame(c.iso) > 1)
    add({ cat: 'geography', level: clamp(fame(c.iso) - 1), q: `في أي قارة تقع دولة ${c.name}؟`, a: [REGION[c.region], ...sample(rng, Object.values(REGION), 3, [REGION[c.region]])], e: `تقع ${c.name} في ${REGION[c.region].replace('الأمريكتان', 'الأمريكتين')}.`, src: SRC_C, fact: 'region:' + c.iso });
  // العملة والرمز
  if (c.cur.length === 1 && T.CURRENCY[c.cur[0]] && c.iso !== 'PS') {
    const cn = T.CURRENCY[c.cur[0]], code = c.cur[0];
    add({ cat: 'economy', level: fame(c.iso), q: `ما العملة الرسمية المتداولة في ${c.name}؟`, a: [cn, ...sample(rng, Object.values(T.CURRENCY).filter((v) => !v.includes(cn) && !cn.includes(v)), 3, [cn])], e: `عملة ${c.name} هي ${cn} (${code}).`, src: SRC_C, fact: 'currency:' + c.iso, tags: dzTag(c.iso) });
    if (code.slice(0, 2) === c.iso && !['USD'].includes(code)) {
      const codes = Object.keys(T.CURRENCY).filter((x) => x[0] === code[0] || x[2] === code[2]);
      add({ cat: 'economy', level: clamp(fame(c.iso) + 2), q: `ما الرمز الدولي (ISO 4217) لعملة ${c.name}؟`, a: [code, ...sample(rng, codes, 3, [code])], e: `الرمز الدولي لعملة ${c.name} هو ${code}.`, src: SRC_C, fact: 'iso4217:' + c.iso, tags: dzTag(c.iso) });
    }
  }
  if (c.tld[0]) add({ cat: 'sci_tech', level: clamp(fame(c.iso) + 1), q: `ما نطاق الإنترنت الوطني (ccTLD) الخاص بدولة ${c.name}؟`, a: [c.tld[0], ...sample(rng, C.filter((x) => x.tld[0]?.[1] === c.tld[0][1] || x.region === c.region).map((x) => x.tld[0]).filter(Boolean), 3, [c.tld[0]]).map(String)], e: `النطاق الوطني لدولة ${c.name} هو ${c.tld[0]}`, src: SRC_C, fact: 'tld:' + c.iso, tags: dzTag(c.iso) });
  const idd = c.idds === 1 && c.idd !== '+1' && !['RU', 'KZ', 'VA', 'IT', 'PS'].includes(c.iso) && c.idd.length <= 5 ? '00' + c.idd.slice(1) : null;
  if (idd) add({ cat: 'general', level: clamp(fame(c.iso) + (c.iso === 'DZ' ? 0 : 2)), q: `ما رمز الاتصال الهاتفي الدولي لدولة ${c.name}؟`, a: [idd, ...sample(rng, peers.filter((x) => x.idds === 1 && x.idd.length === c.idd.length).map((x) => '00' + x.idd.slice(1)).concat('00' + (+c.idd.slice(1) + 3), '00' + (+c.idd.slice(1) + 5), '00' + (+c.idd.slice(1) - 4)), 3, [idd])], e: `رمز الاتصال الدولي لدولة ${c.name} هو ${idd}.`, src: SRC_C, fact: 'idd:' + c.iso, tags: dzTag(c.iso) });
  // الجوار
  const nb = c.borders.map((b) => byA3[b]).filter((x) => byIso[x?.iso]).map((x) => byIso[x.iso]);
  if (nb.length >= 3) {
    const no = shuffle(rng, sub.concat(peers)).find((x) => !c.borders.includes(x.a3) && !x.borders.includes(c.a3) && !(c.iso === 'FR' && ['BR', 'SR', 'NL'].includes(x.iso)));
    const three = shuffle(rng, nb).slice(0, 3);
    if (no) add({ cat: 'geography', level: clamp(fame(c.iso) + 1), q: `أي دولة من هذه الدول لا تشترك في حدود برية مع ${c.name}؟`, a: [no.name, ...three.map((x) => x.name)], e: `${c.name} تجاور ${three.map((x) => x.name).join(' و')}، ولا حدود برية لها مع ${no.name}.`, src: SRC_C, fact: 'borders:' + c.iso, tags: dzTag(c.iso) });
  } else if (nb.length === 1 && c.borders.length === 1 && c.iso !== 'CA') {
    add({ cat: 'geography', level: 4, q: `ما الدولة الوحيدة التي لها حدود برية مع ${c.name}؟`, a: [nb[0].name, ...sample(rng, sub.concat(peers.slice(0, 8)).map((x) => x.name), 3, [nb[0].name])], e: `لا تحد ${c.name} براً سوى ${nb[0].name}.`, src: SRC_C, fact: 'borders:' + c.iso });
  }
  if (c.land) {
    const sea = shuffle(rng, peers.filter((x) => !x.land && !['KZ', 'AZ', 'TM'].includes(x.iso) && fame(x.iso) <= 4)).slice(0, 3);
    if (sea.length === 3 && !['KZ', 'AZ', 'TM', 'UZ'].includes(c.iso)) add({ cat: 'geography', level: clamp(fame(c.iso) + 1), q: `أي هذه الدول حبيسة لا تطل على أي بحر: ${shuffle(rng, [c, ...sea]).map((x) => x.name).join('، ')}؟`, a: [c.name, ...sea.map((x) => x.name)], e: `${c.name} دولة حبيسة بلا سواحل بحرية.`, src: SRC_C, fact: 'landlocked:' + c.iso });
  }
  if (c.lang.length === 1 && !['PS', 'US', 'AU', 'GB', 'MX', 'VA', 'ML', 'BF', 'NE'].includes(c.iso)) { // مالي وبوركينا فاسو والنيجر ألغت رسمية الفرنسية حديثاً
    const L = { ara: 'ar', fra: 'fr', eng: 'en', spa: 'es', por: 'pt', deu: 'de' }, ln = (x) => langs.of(L[x] ?? new Intl.Locale(x).language);
    const l = c.iso === 'AT' ? 'الألمانية' : ln(c.lang[0]);
    if (/[\u0600-\u06ff]/.test(l) && !normalize(c.name).startsWith(normalize(l).slice(2, 5)) && !normalize(l).includes(normalize(c.name).replace(/^ال/, '').slice(0, 4)))
      add({ cat: 'general', level: clamp(fame(c.iso)), q: `ما اللغة الرسمية في ${c.name}؟`, a: [l, ...sample(rng, ['الفرنسية', 'الإنجليزية', 'الإسبانية', 'البرتغالية', 'العربية', 'الألمانية', 'الهولندية', 'الروسية'], 3, [l])], e: `اللغة الرسمية في ${c.name} هي ${l}.`, src: SRC_C, fact: 'lang:' + c.iso });
  }
}
{ // مقارنة المساحات
  const big = C.filter((c) => c.area > 20000 && !['CN', 'US'].includes(c.iso)).sort((a, b) => b.area - a.area), used = new Set();
  for (let n = 0; n < 2000 && used.size < 90; n++) {
    const rng = rnd('area' + n), four = shuffle(rng, big).slice(0, 4).sort((a, b) => b.area - a.area);
    const ratio = four[0].area / four[1].area, first = four[0].iso;
    if (ratio < 1.25 || ratio > 4 || used.has(first)) continue;
    used.add(first);
    add({ cat: 'geography', level: ratio > 2.5 ? 3 : ratio > 1.7 ? 4 : 5, q: `أي هذه الدول أكبر مساحة: ${shuffle(rng, four).map((x) => x.name).join('، ')}؟`, a: four.map((x) => x.name), e: `مساحة ${four[0].name} نحو ${Math.round(four[0].area).toLocaleString('en')} كم²، تليها ${four[1].name} بنحو ${Math.round(four[1].area).toLocaleString('en')} كم².`, src: SRC_C, fact: 'area:' + first });
  }
}
// المدن
for (const block of T.CITIES.split(/[|\n]/)) {
  const [iso, list] = block.split(':'), c = all.find((x) => x.iso === iso), nm = cname(iso);
  const nearC = C.filter((x) => x.iso !== iso && x.sub === c.sub), pool = nearC.length >= 6 ? nearC : C.filter((x) => x.iso !== iso && x.region === c.region);
  list.split('،').forEach((city, i, arr) => {
    const rng = rnd('city' + city);
    add({ cat: i % 2 ? 'geography' : 'capitals', level: clamp((fame(iso) === 1 ? 1 : 2) + Math.floor(i / 2.5)), q: `في أي دولة تقع مدينة ${city.replace(/ (السنغالية|الإيفوارية|البيلاروسية|الكوبية|النيوزيلندية)$/, '')}؟`, a: [nm, ...sample(rng, pool.map((x) => x.name), 3, [nm])], e: `تقع مدينة ${city} في ${nm}.`, src: 'تحرير المشروع', status: 'curated', fact: 'city:' + city });
  });
}

/* ───────── 3. الجزائر: الولايات والبلديات ───────── */
{
  const S = 'test-bit-sys/algeria-geo (MIT) عن الجريدة الرسمية', { wilayas, communes } = json('algeria.json'), W = Object.fromEntries(wilayas.map((w) => [w[0], w[1]]));
  wilayas.forEach(([code, name, era], i) => {
    const rng = rnd('w' + code);
    add({ cat: 'geography', level: era === 48 ? (['16', '31', '25', '09', '15', '19'].includes(code) ? 1 : i < 30 ? 2 : 3) : era === 58 ? 4 : 5, q: era === 69 ? `ما الولاية الجزائرية التي تحمل الرقم ${code} وفق تقسيم 69 ولاية؟` : `ما الولاية الجزائرية التي تحمل الرقم ${code}؟`, a: [name, ...sample(rng, near(rng, wilayas, i, 8).map((w) => w[1]), 3, [name])], e: `الرقم الإداري ${code} هو رقم ولاية ${name}.`, src: S, fact: 'wilaya:' + code, tags: ['dz'] });
  });
  const bareName = (x) => tokens(x).join(' ');
  const cnt = {}; for (const c of communes) cnt[bareName(c[0])] = (cnt[bareName(c[0])] ?? 0) + 1;
  const wn = new Set(wilayas.map((w) => normalize(w[1])));
  const cen = {}; for (const [, w, la, lo] of communes) if (la) (cen[w] ??= []).push([la, lo]);
  for (const w in cen) cen[w] = [0, 1].map((k) => cen[w].reduce((s, p) => s + p[k], 0) / cen[w].length);
  for (const [name, w, la, lo, seat] of communes) {
    const n = normalize(name);
    if (cnt[bareName(name)] > 1 || wn.has(n) || n.includes(normalize(W[w])) || !la) continue;
    const rng = rnd('com' + name);
    const order = Object.keys(cen).filter((x) => x !== w).sort((a, b) => Math.hypot(cen[a][0] - la, cen[a][1] - lo) - Math.hypot(cen[b][0] - la, cen[b][1] - lo));
    const pool = seat ? order.slice(0, 14) : order.slice(0, 6);
    add({ cat: 'geography', level: seat ? 3 : +w % 2 ? 4 : 5, q: `إلى أي ولاية جزائرية تتبع بلدية ${name} وفق تقسيم 69 ولاية؟`, a: [W[w], ...sample(rng, pool.map((x) => W[x]), 3, [W[w]])], e: `بلدية ${name} تابعة لولاية ${W[w]} (رقم ${w}) في التقسيم الإداري الحالي ذي 69 ولاية.`, src: S, fact: `commune:${w}:${n}`, tags: ['dz', 'commune'] });
  }
}

/* ───────── 4. القرآن الكريم ───────── */
{
  const S = 'quran-json (مصحف المدينة برواية حفص)', Q = json('quran.json').map((x) => ({ ...x, name: { الانسان: 'الإنسان', ابراهيم: 'إبراهيم', الإنفطار: 'الانفطار', الإنشقاق: 'الانشقاق' }[x.name] ?? x.name }));
  const all = Q.flatMap((s) => s.v.map((t) => [s.n, bare(t)])), count = new Map();
  function bare(t) { return normalize(t.replace(/ٱ/g, 'ا').replace(/ٰ/g, '')); }
  for (const [, t] of all) count.set(t, (count.get(t) ?? 0) + 1);
  const joined = Q.map((s) => ' ' + s.v.map(bare).join(' ') + ' ');
  const known = { 1: 1, 2: 3, 3: 4, 12: 3, 18: 3, 19: 3, 20: 4, 24: 4, 31: 3, 36: 2, 48: 4, 49: 3, 55: 2, 56: 3, 62: 4, 67: 2, 73: 3, 74: 4, 75: 4, 76: 4 };
  Q.forEach((s, i) => {
    const rng = rnd('sura' + s.n), nm = Q.map((x) => x.name);
    add({ cat: 'quran', level: s.n > 100 || s.n < 5 ? 3 : s.v.length > 99 ? 4 : 5, q: `كم عدد آيات سورة ${s.name} في المصحف برواية حفص؟`, a: [String(s.v.length), ...sample(rng, [-7, -5, -3, -2, 2, 3, 4, 6, 9].map((d) => s.v.length + d).filter((x) => x > 2).map(String), 3, [String(s.v.length)])], e: `عدد آيات سورة ${s.name} هو ${s.v.length} حسب العدّ الكوفي.`, src: S, fact: 'ayat:' + s.n });
    if (i < 113) add({ cat: 'quran', level: s.n > 92 ? 2 : s.n < 8 ? 2 : s.n > 77 ? 3 : 4, q: `ما السورة التي تأتي بعد سورة ${s.name} مباشرة في ترتيب المصحف؟`, a: [nm[i + 1], ...sample(rng, near(rng, nm, i, 6).filter((x) => x !== nm[i]), 3, [nm[i + 1]])], e: `ترتيب سورة ${s.name} في المصحف ${s.n}، وتليها سورة ${nm[i + 1]}.`, src: S, fact: 'order:' + s.n });
    let ok = [];
    s.v.forEach((t, j) => {
      const b = bare(t), wc = b.split(' ').length;
      if (wc < 4 || wc > 15 || count.get(b) > 1) return;
      if (joined.some((x, k) => k !== i && x.includes(' ' + b + ' '))) return; // آية واردة في سورة أخرى
      if (b.split(' ').includes(normalize(s.name)) || b.split(' ').includes('ال' + normalize(s.name))) return;
      ok.push([t, j + 1]);
    });
    ok = shuffle(rng, ok).slice(0, s.n > 77 ? 30 : 34);
    for (const [t, j] of ok) {
      const lvl = s.n > 93 ? 1 : s.n > 86 ? 2 : s.n > 77 ? 3 : known[s.n] ?? (s.n < 40 ? 4 : 5);
      const pool = s.n > 77 ? nm.slice(77) : s.n > 49 ? nm.slice(49, 77) : near(rng, nm.slice(0, 50), i, 15);
      add({ cat: 'quran', level: lvl, kind: 'verse', q: `في أي سورة وردت هذه الآية الكريمة: ﴿${t.trim()}﴾؟`, a: [s.name, ...sample(rng, pool, 3, [s.name])], e: `الآية رقم ${j} من سورة ${s.name}.`, src: S, fact: `verse:${s.n}:${j}` });
    }
  });
}

/* ───────── 5. المباريات ───────── */
{
  const S = 'martj42/international_results (CC0)', rows = src('matches.csv').trim().split('\n').slice(1).map((l) => { const [date, h, a, hs, as, t, city, so] = l.match(/("[^"]*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '')); return { date, y: +date.slice(0, 4), h, a, hs: +hs, as: +as, t, city, so }; });
  const iso = {}; for (const c of all) iso[new Intl.DisplayNames(['en'], { type: 'region' }).of(c.iso)] = c.iso;
  const team = (n, m) => {
    if (n === 'Germany' && m.y >= 1950 && m.date < '1990-10-03') return 'ألمانيا الغربية';
    if (n === 'Russia' && m.y < 1992) return 'الاتحاد السوفييتي';
    if (n === 'DR Congo' && m.y > 1971 && m.y < 1997) return 'زائير';
    if (n === 'Yugoslavia' && m.y > 1992) return 'يوغوسلافيا';
    if (n === 'Serbia' && m.y > 2002 && m.y < 2007) return 'صربيا والجبل الأسود';
    if (n === 'Czechoslovakia' || T.TEAMS[n]) return T.TEAMS[n];
    const i = iso[n]; if (!i) throw new Error('منتخب بلا اسم عربي: ' + n);
    return cname(i);
  };
  const edition = { 'African Cup of Nations': { 2022: 2021, 2024: 2023, 2026: 2025 }, 'UEFA Euro': { 2021: 2020 }, 'AFC Asian Cup': { 2024: 2023 } };
  const LAB = { 'FIFA World Cup': ['كأس العالم', 'world_cup'], 'African Cup of Nations': ['كأس أمم إفريقيا', 'afcon'], 'UEFA Euro': ['كأس أوروبا للأمم', 'world_sports'], 'Copa América': ['كوبا أمريكا', 'world_sports'], 'AFC Asian Cup': ['كأس آسيا', 'world_sports'], 'Arab Cup': ['كأس العرب', 'world_sports'] };
  const key = (m) => [m.h, m.a].sort().join('~') + m.t + m.y, dup = {}, last = {}, per = {};
  for (const m of rows) { dup[key(m)] = (dup[key(m)] ?? 0) + 1; if (LAB[m.t]) { const e = m.t + (edition[m.t]?.[m.y] ?? m.y); m.ed = e; (per[e] ??= []).push(m); } }
  const quota = { world_sports: 1000, dz_football: 420 }, seen = { world_sports: 0, dz_football: 0 };
  // الأحدث أولاً حتى تكون الحصة من البطولات المعروفة
  for (const m of [...rows].reverse()) {
    if (dup[key(m)] > 1 || [m.h, m.a].includes('Israel')) continue;
    if (m.ed === 'African Cup of Nations2025' && m.date === '2026-01-18') continue; // نتيجة محل نزاع قانوني
    if (['2014-07-08Brazil', '2014-06-22South Korea'].includes(m.date + m.h)) continue; // لهما سؤال محرر عن النتيجة نفسها
    const dz = m.h === 'Algeria' || m.a === 'Algeria';
    let label, cat, lvl;
    const year = edition[m.t]?.[m.y] ?? m.y;
    if (LAB[m.t]) {
      if (m.t === 'Copa América' && m.y < 1975) continue;
      [label, cat] = LAB[m.t]; label += ` ${year}`;
      const ms = per[m.ed], idx = ms.length - ms.indexOf(m); // 1 = المباراة الأخيرة (النهائي غالباً)
      const fin = idx === 1 && m.y !== 1950 && m.t !== 'Copa América' && !(m.t === 'African Cup of Nations' && [1959, 1976].includes(m.y));
      lvl = fin && m.y >= 1998 ? 2 : fin ? 3 : m.y >= 2006 ? (idx <= 8 ? 3 : 4) : m.y >= 1986 ? 4 : 5;
      if (dz) lvl = Math.max(1, m.y >= 2009 || m.y === 1982 ? lvl - 1 : lvl);
      if (fin && ms.length > 1) label = `نهائي ${label}`;
    } else if (dz) {
      cat = 'dz_football';
      if (/World Cup qual/.test(m.t)) label = 'تصفيات كأس العالم'; else if (/Nations qual/.test(m.t)) label = 'تصفيات كأس أمم إفريقيا'; else if (m.t === 'Friendly' && m.y >= 1980) label = 'مباراة ودية'; else continue;
      label += ` سنة ${m.y}`; lvl = m.y >= 2018 ? 3 : m.y >= 2008 ? 4 : 5;
    } else continue;
    if (quota[cat] && ++seen[cat] > quota[cat]) continue;
    const H = team(m.h, m), A = team(m.a, m), rng = rnd('m' + m.date + m.h + m.a);
    const win = m.hs === m.as ? null : m.hs > m.as ? [H, A, m.hs, m.as, m.h, m.a] : [A, H, m.as, m.hs, m.a, m.h];
    const so = m.so ? `، ثم حسمتها ركلات الترجيح لصالح ${team(m.so, m)}` : '';
    const e = `${win ? `فازت ${win[0]} على ${win[1]} بنتيجة ${win[2]}-${win[3]}` : `تعادل ${H} و${A} ${m.hs}-${m.as}`}${so} (${label}، بتاريخ ${m.date}).`.replace('فازت', 'فاز منتخب');
    const base = { cat, level: clamp(lvl), e, src: S, fact: `match:${m.date}:${m.h}:${m.a}`, tags: dz ? ['dz'] : [] };
    const ms = m.ed ? per[m.ed] : null;
    const unique = win && ms && ms.filter((x) => (x.h === win[5] && x.as > x.hs && x.as === win[2] && x.hs === win[3]) || (x.a === win[5] && x.hs > x.as && x.hs === win[2] && x.as === win[3])).length === 1;
    if (unique && !label.startsWith('نهائي') && int(rng, 5) < 3) {
      const beat = new Set(ms.filter((x) => x.h === win[5] || x.a === win[5]).filter((x) => (x.h === win[5] ? x.as > x.hs : x.hs > x.as)).flatMap((x) => [x.h, x.a]));
      const pool = [...new Set(ms.flatMap((x) => [x.h, x.a]))].filter((x) => !beat.has(x) && x !== win[5] && x !== 'Israel').map((x) => team(x, m));
      if (pool.length >= 3) { add({ ...base, q: `أي منتخب فاز على ${win[1]} بنتيجة ${win[2]}-${win[3]} في ${label}؟`, a: [win[0], ...sample(rng, pool, 3, [win[0], win[1]])] }); continue; }
    }
    const res = (x, y) => (x === y ? `تعادل ${x}-${y}` : x > y ? `فوز ${H} ${x}-${y}` : `فوز ${A} ${y}-${x}`);
    const right = res(m.hs, m.as), cand = [[1, 0], [0, 1], [2, 1], [1, 2], [2, 0], [0, 2], [1, 1], [0, 0], [3, 1], [1, 3], [2, 2], [3, 0], [0, 3], [3, 2]].filter(([x, y]) => Math.abs(x - m.hs) + Math.abs(y - m.as) <= 3 || m.hs + m.as > 5).map(([x, y]) => res(x, y));
    add({ ...base, q: `كيف انتهت مباراة ${H} و${A} في ${label}${m.so ? ' قبل ركلات الترجيح' : ''}؟`, a: [right, ...sample(rng, cand, 3, [right])] });
  }
}

/* ───────── 6. العناصر الكيميائية ───────── */
{
  const S = 'Bowserinator/Periodic-Table-JSON (CC BY-SA 3.0)', E = json('elements.json');
  const easy = new Set([1, 2, 6, 7, 8, 11, 13, 16, 17, 20, 26, 29, 30, 47, 53, 79, 80, 82, 92]);
  E.forEach(([n, sym, fam, , , ph], i) => {
    const nm = T.ELEMENTS[i], l = easy.has(n) ? 1 : n <= 36 ? 2 : n <= 56 || (n >= 72 && n <= 94) ? 3 : 4, rng = rnd('el' + n);
    add({ cat: 'sci_facts', level: l + (l > 1 && int(rng, 2)), q: `ما الرمز الكيميائي لعنصر ال${nm}؟`, a: [sym, ...sample(rng, E.filter((x) => x[1] !== sym && (x[1][0] === sym[0] || Math.abs(x[0] - n) < 4)).map((x) => x[1]), 3, []).filter((x) => x !== sym)], e: `رمز ال${nm} هو ${sym} وعدده الذري ${n}.`, src: S, fact: 'symbol:' + n });
    add({ cat: n % 2 ? 'sci_facts' : 'sci_tech', level: clamp(l + 1 + (n > 60 ? 1 : 0)), q: `ما العنصر الكيميائي الذي عدده الذري ${n}؟`, a: ['ال' + nm, ...sample(rng, near(rng, T.ELEMENTS, i, 6).map((x) => 'ال' + x), 3, ['ال' + nm])], e: `العنصر رقم ${n} في الجدول الدوري هو ال${nm} (${sym}).`, src: S, fact: 'number:' + n });
    if (T.ELEMENT_FAMILY[fam] && n < 104) { const f = T.ELEMENT_FAMILY[fam]; add({ cat: n % 2 ? 'sci_tech' : 'sci_facts', level: clamp(l + 1), q: `إلى أي عائلة من الجدول الدوري ينتمي عنصر ال${nm}؟`, a: [f, ...sample(rng, Object.values(T.ELEMENT_FAMILY).filter((x) => !(fam === 'transition metal' && /تينيدات|ثانيدات/.test(x)) && !(/anide|inide/.test(fam) && x === 'الفلزات الانتقالية')), 3, [f])], e: `ينتمي ال${nm} إلى ${f}.`, src: S, fact: 'family:' + n }); }
  });
}

/* ───────── 7. الألغاز الحسابية والمنطقية (محسوبة) ───────── */
{
  const S = 'محسوب آلياً', DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
  const num = (rng, v, spread = 0) => { const s = spread || Math.max(2, Math.round(Math.abs(v) * 0.15)); return sample(rng, [-3, -2, -1, 1, 2, 3].flatMap((d) => [v + d * Math.max(1, Math.round(s / 2)), v + d]).filter((x) => x > 0 && x !== v).map(String), 3, [String(v)]); };
  const P = (id, level, q, ans, e, wrong) => { const rng = rnd('pz' + id); add({ cat: 'puzzles', level, q, a: [String(ans), ...(wrong ?? num(rng, ans))], e, src: S, fact: 'pz:' + id }); };
  const seq = (a) => a.join('، ') + '، …';
  for (let i = 0; i < 40; i++) {
    const r = rnd('gen' + i), n = (lo, hi) => lo + int(r, hi - lo + 1);
    let a = n(3, 60), d = n(3, 19); let s = [0, 1, 2, 3].map((k) => a + k * d);
    P(`ar${a}-${d}`, 1, `ما العدد التالي في المتتالية: ${seq(s)}؟`, a + 4 * d, `يزداد كل حد بمقدار ${d}.`);
    a = n(2, 9); d = n(2, 4); s = [0, 1, 2, 3].map((k) => a * d ** k);
    P(`ge${a}-${d}`, 2, `ما العدد التالي في المتتالية الهندسية: ${seq(s)}؟`, a * d ** 4, `يُضرب كل حد في ${d}.`);
    a = n(1, 9); let b = n(2, 12); s = [a, b]; while (s.length < 6) s.push(s.at(-1) + s.at(-2));
    P(`fi${a}-${b}`, 3, `كل حد مجموع الحدين السابقين له، فما الحد التالي: ${seq(s)}؟`, s[4] + s[5], `${s[4]} + ${s[5]} = ${s[4] + s[5]}.`);
    a = n(2, 30); s = [0, 1, 2, 3, 4].map((k) => (k + a) ** 2);
    P(`sq${a}`, 3, `ما العدد التالي في هذه المتتالية: ${seq(s)}؟`, (a + 5) ** 2, `هي مربعات الأعداد المتتالية ابتداءً من ${a}.`);
    a = n(1, 9); d = n(1, 9); s = [a]; for (let k = 1; k < 5; k++) s.push(s.at(-1) + d + 2 * k);
    P(`q2${a}-${d}`, 4, `ما العدد التالي حين يكبر الفرق بين الحدود بانتظام: ${seq(s)}؟`, s[4] + d + 10, `الفروق ${s.slice(1).map((x, k) => x - s[k]).join('، ')} ثم ${d + 10}.`);
    a = n(2, 7); b = n(1, 9); s = [a]; for (let k = 1; k < 5; k++) s.push(s.at(-1) * 2 + b);
    P(`db${a}-${b}`, 5, `اكتشف القاعدة وحدد العدد التالي: ${seq(s)}؟`, s[4] * 2 + b, `كل حد يساوي ضعف السابق مضافاً إليه ${b}.`);
    a = n(12, 49); b = n(11, 29);
    P(`mu${a}-${b}`, 2, `كم يساوي حاصل ضرب ${a} في ${b}؟`, a * b, `${a} × ${b} = ${a * b}.`);
    d = n(2, 19) * 5; b = n(3, 40) * 100;
    P(`pc${d}-${b}`, 2, `كم تساوي نسبة ${d}% من ${b}؟`, (d * b) / 100, `${b} × ${d} ÷ 100 = ${(d * b) / 100}.`);
    a = n(10, 90) * 100; d = n(1, 9) * 5;
    P(`ds${a}-${d}`, 3, `سلعة ثمنها ${a} دج خُفّض بنسبة ${d}%، فكم يصبح ثمنها بالدينار؟`, (a * (100 - d)) / 100, `التخفيض ${(a * d) / 100} دج، والباقي ${(a * (100 - d)) / 100} دج.`);
    a = n(20, 400); b = int(r, 7);
    { const t = DAYS[(b + a) % 7]; P(`dy${a}-${b}`, a > 100 ? 5 : 4, `إذا كان اليوم ${DAYS[b]}، فأي يوم سيكون بعد ${a} يوماً؟`, t, `باقي قسمة ${a} على 7 هو ${a % 7}.`, sample(r, DAYS, 3, [t])); }
    a = n(4, 14); d = n(3, 8); b = n(2, 4);
    P(`ag${a}-${d}-${b}`, 4, `عمر الأب يساوي ${b + 1} أضعاف عمر ابنه، والفرق بينهما ${a * b} سنة، فكم عمر الابن؟`, a, `الفرق يساوي ${b} أضعاف عمر الابن، أي ${a * b} ÷ ${b} = ${a}.`);
    a = n(4, 12) * 10; b = n(3, 9);
    P(`sp${a}-${b}`, 1, `سيارة تسير بسرعة ${a} كم/س، فكم كيلومتراً تقطع في ${b} ساعات؟`, a * b, `المسافة = السرعة × الزمن = ${a * b} كم.`);
    a = n(3, 10); b = n(11, 24);
    { const g = (x, y) => (y ? g(y, x % y) : x), lcm = (a * b) / g(a, b); if (lcm !== b) P(`lc${a}-${b}`, 4, `ضوءان يومضان معاً ثم أحدهما كل ${a} ثوانٍ والآخر كل ${b} ثانية، فبعد كم ثانية يومضان معاً من جديد؟`, lcm, `المضاعف المشترك الأصغر للعددين ${a} و${b} هو ${lcm}.`); }
    a = n(11, 40);
    P(`hs${a}`, 4, `التقى ${a} شخصاً وصافح كل منهم الآخرين مرة واحدة، فكم مصافحة جرت؟`, (a * (a - 1)) / 2, `${a} × ${a - 1} ÷ 2 = ${(a * (a - 1)) / 2}.`);
    a = n(10, 120);
    P(`sm${a}`, 5, `ما مجموع الأعداد الصحيحة من 1 إلى ${a}؟`, (a * (a + 1)) / 2, `${a} × ${a + 1} ÷ 2 = ${(a * (a + 1)) / 2}.`);
    a = n(5, 20);
    P(`pg${a}`, 5, `كم درجة مجموع الزوايا الداخلية لمضلع محدب عدد أضلاعه ${a}؟`, (a - 2) * 180, `(${a} - 2) × 180 = ${(a - 2) * 180}.`, sample(r, [a - 1, a, a - 3, a + 1].map((x) => String(x * 180)), 3, []));
    a = n(12, 45);
    P(`cu${a}`, 1, `كم يساوي مربع العدد ${a}؟`, a * a, `${a} × ${a} = ${a * a}.`);
    { const h = n(1, 12), m = n(0, 11) * 5; let x = Math.abs(h * 30 + m / 2 - m * 6) % 360; x = Math.min(x, 360 - x); P(`ck${h}-${m}`, 5, `كم درجة قياس الزاوية الصغرى بين عقربي الساعة عند ${h}:${String(m).padStart(2, '0')}؟`, x, `عقرب الساعات عند ${(h % 12) * 30 + m / 2}° وعقرب الدقائق عند ${m * 6}°.`, sample(r, [x + 15, x + 30, Math.abs(x - 15) + 2.5, x + 7.5, x + 22.5].map(String), 3, [String(x)])); }
    a = n(3, 9); b = n(2, 5);
    P(`wk${a}-${b}`, 3, `ينجز ${a} عمال عملاً في ${b * 2} أيام، فكم يوماً يحتاج عامل واحد لإنجازه بالوتيرة نفسها؟`, a * b * 2, `${a} × ${b * 2} = ${a * b * 2} يوماً.`);
    a = n(20, 99); b = n(3, 9);
    P(`eq${a}-${b}`, 2, `فكرت في عدد، ضربته في ${b} ثم أضفت ${a} فحصلت على ${b * (i + 4) + a}، فما العدد؟`, i + 4, `(${b * (i + 4) + a} - ${a}) ÷ ${b} = ${i + 4}.`);
  }
  // الأعداد الرومانية
  const rom = (n) => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce((s, [v, c]) => { while (n >= v) { s += c; n -= v; } return s; }, '');
  for (const [i, v] of [4, 6, 9, 11, 14, 15, 19, 21, 24, 29, 34, 38, 40, 44, 49, 54, 60, 66, 79, 88, 90, 94, 99, 105, 140, 149, 190, 240, 299, 400, 444, 490, 550, 640, 776, 900, 999, 1066, 1453, 1492, 1830, 1954, 1962, 1999, 2026].entries()) {
    const rng = rnd('rom' + v);
    add({ cat: 'ancient', level: clamp(1 + Math.floor(i / 9)), q: `ما قيمة العدد الروماني ${rom(v)}؟`, a: [String(v), ...num(rng, v, v > 100 ? 20 : 4)], e: `${rom(v)} يساوي ${v}.`, src: S, fact: 'roman:' + v });
  }
}

/* ───────── التحقق والرفض ───────── */
const cats = new Set(T.CATEGORIES.map((c) => c[0])), fps = new Map(), facts = new Set(), sim = new SimilarityIndex(), bank = [];
const reject = (q, why) => rejected.push({ why, q: q.q, a: q.a });
for (const q of raw) {
  q.q = q.q.replace(/\s+/g, ' ').trim();
  if (!cats.has(q.cat)) throw new Error('قسم مجهول: ' + q.cat);
  if (!(q.level >= 1 && q.level <= 5)) { reject(q, 'مستوى'); continue; }
  if (q.a.length !== 4 || q.a.some((x) => !String(x).trim())) { reject(q, 'عدد الإجابات'); continue; }
  if (new Set(q.a.map((x) => (/^[A-Za-z.]+$/.test(x) ? x : normalize(x)))).size !== 4) { reject(q, 'إجابات متطابقة'); continue; }
  const fp = fingerprint(q.q, q.image);
  if (fps.has(fp)) { reject(q, 'بصمة مكررة'); continue; }
  if (facts.has(q.fact)) { reject(q, 'معلومة مكررة'); continue; }
  if (q.status === 'curated') {
    const s = sim.similar(q.q, q.a[0], { image: q.image ?? '' });
    if (s.length) { reject(q, 'تشابه مع: ' + bank[s[0].id].q); continue; }
  }
  sim.add(bank.length, q.q, q.a[0], q.image ?? '');
  fps.set(fp, 1); facts.add(q.fact);
  q.id = 'q' + hash(q.fact); q.fp = fp; bank.push(q);
}
if (new Set(bank.map((q) => q.id)).size !== bank.length) throw new Error('تصادم معرفات');

const S = [...new Set(bank.map((q) => q.src))];
const pack = {
  format: 1, count: bank.length, version: hash(JSON.stringify(bank.map((q) => [q.id, q.q, q.a, q.level, q.e]))),
  categories: T.CATEGORIES.map(([id, name, icon], i) => ({ id, name, icon, sort: i + 1 })), sources: S,
  // [id, cat, level, سؤال, [صحيح, خطأ×3], شرح, مصدر, حالة, وسوم, صورة, نوع, معلومة]
  questions: bank.map((q) => [q.id, q.cat, q.level, q.q, q.a, q.e, S.indexOf(q.src), q.status, q.tags, q.image ?? '', q.kind ?? '', q.fact]),
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'bank.json'), '{' + Object.entries(pack).map(([k, v]) => k === 'questions' ? `"questions":[\n${v.map((r) => JSON.stringify(r)).join(',\n')}\n]` : `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n') + '}\n');
fs.writeFileSync(path.join(OUT, 'bank.version.json'), JSON.stringify({ version: pack.version, count: bank.length }) + '\n');
fs.writeFileSync(path.join(DIR, 'rejected.json'), JSON.stringify(rejected, null, 1));
const tab = {}; for (const q of bank) ((tab[q.cat] ??= [0, 0, 0, 0, 0, 0])[q.level]++, tab[q.cat][0]++);
console.table(Object.fromEntries(T.CATEGORIES.map(([c]) => [c, tab[c]])));
const why = {}; for (const r of rejected) why[r.why.split(':')[0]] = (why[r.why.split(':')[0]] ?? 0) + 1;
console.log('المجموع', bank.length, '| محرر', bank.filter((q) => q.status === 'curated').length, '| مرفوض', why, '| gz', (gzipSync(fs.readFileSync(path.join(OUT, 'bank.json'))).length / 1e6).toFixed(2), 'MB');
