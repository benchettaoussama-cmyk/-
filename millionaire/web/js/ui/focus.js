// تنقل مكاني بالأسهم: جهاز تحكم التلفاز ولوحة المفاتيح.
import { $$ } from './dom.js';
const SEL = 'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea,a[href],[tabindex="0"]';
const scope = () => $$('.modal').at(-1) ?? document.getElementById('screen');
const visible = (e) => e.offsetParent !== null && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
export const focusables = (r = scope()) => $$(SEL, r).filter(visible);
export function focusFirst(r = scope()) { const l = focusables(r); (l.find((e) => e.hasAttribute('data-first')) ?? l[0])?.focus({ preventScroll: true }); }

function move(dir) {
  const a = document.activeElement, list = focusables();
  if (!list.includes(a)) return focusFirst();
  const A = a.getBoundingClientRect(), ax = A.x + A.width / 2, ay = A.y + A.height / 2;
  let best = null, score = Infinity;
  for (const e of list) {
    if (e === a) continue;
    const B = e.getBoundingClientRect(), dx = B.x + B.width / 2 - ax, dy = B.y + B.height / 2 - ay;
    const horiz = dir === 'left' || dir === 'right', main = { left: -dx, right: dx, up: -dy, down: dy }[dir];
    if (main <= 2) continue;
    // المسافة الجانبية بين الحواف لا المراكز، حتى لا تظلم الأزرار العريضة
    const side = horiz ? Math.max(0, B.top - A.bottom, A.top - B.bottom) : Math.max(0, B.left - A.right, A.left - B.right);
    const edge = Math.max(0, horiz ? (dir === 'left' ? A.left - B.right : B.left - A.right) : (dir === 'up' ? A.top - B.bottom : B.top - A.bottom));
    const s = edge + side * 4 + Math.abs(horiz ? dy : dx) * 0.15 + main * 0.05 + (side ? 400 : 0); // ما يحاذي العنصر الحالي أولى
    if (s < score) { score = s; best = e; }
  }
  best?.focus({ preventScroll: true }); best?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}
const KEY = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const CODE = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
const BACK = new Set(['Escape', 'GoBack', 'BrowserBack', 'XF86Back', 'Back']);
export function initFocus({ onBack, onKey }) {
  addEventListener('keydown', (e) => {
    const inText = e.target.matches?.('input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea');
    const dir = KEY[e.key] ?? CODE[e.keyCode];
    document.documentElement.classList.add('keys');
    // 10009 سامسونغ، 461 إل جي
    if (BACK.has(e.key) || e.keyCode === 10009 || e.keyCode === 461 || (e.key === 'Backspace' && !inText)) { e.preventDefault(); return onBack(); }
    if (dir) {
      if (inText && (dir === 'left' || dir === 'right')) return;
      if (e.target.matches?.('textarea,select')) return;
      if (e.target.type === 'range' && (dir === 'left' || dir === 'right')) return;
      e.preventDefault(); return move(dir);
    }
    if (e.key === 'Enter' && e.target.type === 'checkbox') { e.preventDefault(); return e.target.click(); }
    if (!inText && !e.ctrlKey && !e.metaKey && !e.altKey && onKey(e)) e.preventDefault();
  });
  addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'), true);
}
