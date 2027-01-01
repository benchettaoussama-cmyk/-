// تحويل أكواد الأشعة تحت الحمراء إلى نبضات. الصيغة المختصرة: "بروتوكول:عنوان:أمر" بالنظام الست عشري
(function (g) {
  'use strict';
  const bitsLSB = (v, n) => { const o = []; for (let i = 0; i < n; i++) o.push(Math.floor(v / 2 ** i) % 2); return o; };
  const bitsMSB = (v, n) => bitsLSB(v, n).reverse();
  const inv = (v, n) => 2 ** n - 1 - (v % 2 ** n);
  const sum = a => a.reduce((x, y) => x + y, 0);

  // ترميز مسافة النبضة: رأس ثم بتات ثم نبضة ختام
  const dist = (hm, hs, m, s0, s1, bits) => { const o = [hm, hs]; for (const b of bits) o.push(m, b ? s1 : s0); o.push(m); return o; };
  // مانشستر: يستقبل مستويات متتالية [مستوى, مدة] ويدمج المتشابه
  const levels = list => {
    const o = []; let last = 0;
    for (const [l, d] of list) { if (!l && !o.length) continue; if (l === last) o[o.length - 1] += d; else { o.push(d); last = l; } }
    if (o.length % 2 === 0) o.pop();
    return o;
  };
  const necBits = (a, c) => [...bitsLSB(a, 16), ...bitsLSB(c, 16)];
  const nec = (bits, hold) => {
    const f = dist(9000, 4500, 560, 560, 1690, bits);
    for (let i = 0; i < hold; i++) f.push(i ? 97190 : 110000 - sum(f), 9000, 2250, 560);
    return f;
  };
  const times = (f, n, period) => { const o = f.slice(), gap = Math.max(8000, period - sum(f)); for (let i = 1; i < n; i++) o.push(gap, ...f); return o; };

  const P = {
    N: (a, c, t, h) => ({ f: 38000, p: nec(necBits(a + inv(a, 8) * 256, c + inv(c, 8) * 256), h) }),
    X: (a, c, t, h) => ({ f: 38000, p: nec(necBits(a, c), h) }),
    Q: (a, c, t, h) => ({ f: 38000, p: nec([...bitsLSB(a, 13), ...bitsLSB(inv(a, 13), 13), ...bitsLSB(c, 8), ...bitsLSB(inv(c, 8), 8)], h) }),
    S: (a, c, t, h) => ({ f: 38000, p: times(dist(4500, 4500, 550, 550, 1650, necBits(a * 257, c + inv(c, 8) * 256)), 1 + h, 108000) }),
    R: (a, c, t, h) => {
      const b = [1, c & 64 ? 0 : 1, t & 1, ...bitsMSB(a, 5), ...bitsMSB(c & 63, 6)];
      return { f: 36000, p: times(levels(b.flatMap(x => x ? [[0, 889], [1, 889]] : [[1, 889], [0, 889]])), 2 + h, 114000) };
    },
    6: (a, c, t, h) => {
      const b = [1, 0, 0, 0, t & 1, ...bitsMSB(a, 8), ...bitsMSB(c, 8)];
      const l = [[1, 2666], [0, 889]];
      b.forEach((x, i) => { const d = i === 4 ? 889 : 444; l.push([x ? 1 : 0, d], [x ? 0 : 1, d]); });
      return { f: 36000, p: times(levels(l), 1 + h, 107000) };
    },
    K: (a, c, t, h) => {
      const id = Math.floor(a / 2 ** 24) & 3, v = Math.floor(a / 256) & 0xffff, g1 = (a >> 4) & 15, g2 = a & 15;
      const d = [v & 255, v >> 8]; let x = d[0] ^ d[1]; x = (x & 15) ^ (x >> 4);
      d.push(x | g1 << 4, g2 | (c & 15) << 4, id << 6 | (c >> 4) & 63); d.push(d[2] ^ d[3] ^ d[4]);
      return { f: 37000, p: times(dist(3456, 1728, 432, 432, 1296, d.flatMap(y => bitsLSB(y, 8))), 1 + h, 130000) };
    },
    A: (a, c, t, h) => ({ f: 38000, p: times(dist(4000, 4000, 500, 1000, 2000, [...bitsLSB(a, 4), ...bitsLSB(c, 8), ...bitsLSB(inv(a, 4), 4), ...bitsLSB(inv(c, 8), 8)]), 2 + h, 0) }),
    P: (a, c, t, h) => { const f = dist(8500, 4225, 500, 500, 1500, [...necBits(a + inv(a, 8) * 256, c + inv(c, 8) * 256), 0]); return { f: 40000, p: times(f, 2 + h, sum(f) + 26000) }; },
  };
  const sirc = n => (a, c, t, h) => {
    const f = [2400, 600]; for (const b of [...bitsLSB(c, 7), ...bitsLSB(a, n)]) f.push(b ? 1200 : 600, 600); f.pop();
    return { f: 40000, p: times(f, 3 + h, 45000) };
  };
  Object.assign(P, { C: sirc(5), D: sirc(8), E: sirc(13) });

  // الأكواد المسجلة خاماً: "Wتردد;مدد مميزة;تسلسل" والتسلسل حرف لكل مدة
  const raw = (s, h) => {
    const [fr, d, q] = s.slice(1).split(';'), dur = d.split(',').map(Number);
    const p = [...q].map(ch => dur[parseInt(ch, 36)]); if (p.length % 2 === 0) p.pop();
    return { f: +fr, p: times(p, sum(p) < 150000 ? 2 + h : 1, sum(p) + 40000) };
  };

  /** كود مختصر -> {f: التردد, p: النبضات بالميكروثانية}. hold: عدد مرات التكرار عند الضغط المطوّل */
  function encode(code, toggle = 0, hold = 0) {
    if (code[0] === 'W') return raw(code, hold);
    const [p, a, c] = code.split(':');
    if (!P[p]) throw new Error('بروتوكول غير معروف ' + p);
    return P[p](parseInt(a, 16), parseInt(c, 16), toggle, hold);
  }
  g.IrCodec = { encode };
  if (typeof module !== 'undefined') module.exports = g.IrCodec;
})(typeof window !== 'undefined' ? window : globalThis);
