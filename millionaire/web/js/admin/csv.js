// CSV وJSON: قراءة وكتابة بنك الأسئلة.
export const COLS = ['id', 'cat', 'level', 'question', 'correct', 'wrong1', 'wrong2', 'wrong3', 'explanation', 'source', 'status'];
export function parseCSV(text) {
  text = text.replace(/^\ufeff/, ''); const first = text.split('\n', 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
// المعادلات في إكسل: خلية تبدأ بهذه الرموز تُسبق بفاصلة عليا، وتزال عند الاستيراد
const guard = (s) => (/^[=+@\t\r]|^-(?![\d.]+$)/.test(s) ? "'" + s : s), unguard = (s) => s.replace(/^'(?=[=+@\-\t\r])/, '');
const esc = (v) => { const s = guard(String(v ?? '')); return /[",\n\r;\t]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export const toCSV = (qs) => '\ufeff' + [COLS, ...qs.map((q) => [q.id, q.cat, q.level, q.q, ...q.a, q.e, q.src, q.status])].map((r) => r.map(esc).join(',')).join('\r\n');
const LEVEL = { سهل: 1, متوسط: 2, صعب: 3, خبير: 4, عبقري: 5 };
/** يرجع أسئلة بصيغة موحدة. cats: يقبل معرف التصنيف أو اسمه العربي. */
export function fromFile(name, text, cats) {
  const byName = new Map(cats.flatMap((c) => [[c.id, c.id], [c.name, c.id]])), norm = (o) => ({ ...o, cat: byName.get(String(o.cat).trim()) ?? o.cat, level: LEVEL[o.level] ?? +o.level, status: ['verified', 'curated', 'review'].includes(o.status) ? o.status : 'review' });
  if (/\.json$/i.test(name) || /^\s*[[{]/.test(text)) {
    const j = JSON.parse(text), list = Array.isArray(j) ? j : j.questions; if (!Array.isArray(list)) throw new Error('لا توجد قائمة أسئلة في الملف');
    return list.map((q) => (Array.isArray(q) ? { id: q[0], cat: q[1], level: q[2], q: q[3], a: q[4], e: q[5], src: j.sources?.[q[6]] ?? '', status: q[7], tags: q[8], image: q[9], kind: q[10], fact: q[11] }
      : { ...q, q: q.q ?? q.question, a: q.a ?? q.answers ?? [q.correct, q.wrong1, q.wrong2, q.wrong3], e: q.e ?? q.explanation ?? '', src: q.src ?? q.source ?? '' })).map(norm);
  }
  const [head, ...rows] = parseCSV(text), ix = COLS.map((c) => head.findIndex((x) => x.trim().toLowerCase() === c));
  const miss = COLS.slice(1, 8).filter((_, i) => ix[i + 1] < 0); if (miss.length) throw new Error('أعمدة ناقصة: ' + miss.join('، '));
  return rows.map((r) => { const g = (i) => (ix[i] < 0 ? '' : unguard((r[ix[i]] ?? '').trim())); return norm({ id: g(0) || undefined, cat: g(1), level: g(2), q: g(3), a: [4, 5, 6, 7].map(g), e: g(8), src: g(9), status: g(10) }); });
}
