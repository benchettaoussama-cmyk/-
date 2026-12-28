// أدوات بناء الواجهة. النصوص تُدرج دائماً كنص، لا كـHTML، فلا يمكن لسؤال مستورد حقن شيفرة.
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') for (const [a, b] of Object.entries(v)) a.startsWith('--') ? e.style.setProperty(a, b) : (e.style[a] = b);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids);
  return e;
}
export function add(e, kids) { for (const k of [kids].flat(9)) if (k != null && k !== false) e.append(k); return e; }
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const HAS_AR = /[\u0600-\u06ff]/;

/** نص سؤال: الآيات بخط المصحف، والعمليات الحسابية والنتائج من اليسار إلى اليمين. */
export function rich(text) {
  const out = [], re = /(﴿[^﴾]*﴾)|([\d(][\d\s×÷=+\-().,²:%]*[×÷=+\-:][\d\s×÷=+\-().,²:%]*[\d)²%])/g;
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(m[1] ? h('span', { class: 'verse' }, m[1]) : h('bdi', { dir: 'ltr' }, m[2]));
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/* ── الترجمة: المفتاح هو النص العربي نفسه. لإضافة لغة: أضف قاموساً في js/i18n ثم سجله هنا. ── */
const DICT = { ar: null, fr: () => import('../i18n/fr.js'), en: () => import('../i18n/en.js') };
let dict = {};
export async function setLang(l) {
  dict = DICT[l] ? (await DICT[l]()).default : {};
  document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
}
export const t = (s, v) => { let x = dict[s] ?? s; if (v) for (const k in v) x = x.replaceAll(`{${k}}`, v[k]); return x; };
