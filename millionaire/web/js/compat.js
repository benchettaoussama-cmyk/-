/* متصفحات التلفاز تتأخر سنوات: يكمل ما ينقصها (من كروميوم 83). يُحمَّل قبل اللعبة، ويُكتب بلغة قديمة عمداً. */
(function () {
  function add(o, k, f) { if (o && !o[k]) Object.defineProperty(o, k, { value: f, writable: true, configurable: true }); }
  function at(n) { n = Math.trunc(n) || 0; return this[n < 0 ? this.length + n : n]; }
  add(Array.prototype, 'at', at); add(String.prototype, 'at', at);
  add(String.prototype, 'replaceAll', function (a, b) {
    if (a instanceof RegExp) return this.replace(a, b);
    return this.split(a).join(b);
  });
  [Element, Document, DocumentFragment].forEach(function (C) {
    add(C.prototype, 'replaceChildren', function () { while (this.lastChild) this.removeChild(this.lastChild); this.append.apply(this, arguments); });
  });
  if (window.crypto) add(crypto, 'randomUUID', function () {
    var b = crypto.getRandomValues(new Uint8Array(16)), s = '', i;
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    for (i = 0; i < 16; i++) s += (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + (b[i] + 256).toString(16).slice(1);
    return s;
  });
  if (window.AbortSignal) add(AbortSignal, 'timeout', function (ms) { var c = new AbortController(); setTimeout(function () { c.abort(); }, ms); return c.signal; });
})();
