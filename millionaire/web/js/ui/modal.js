import { h, t, $$ } from './dom.js';
import { focusFirst } from './focus.js';
/** نافذة تحبس التركيز. ترجع {el, close, done}. */
export function modal(content, { cls = '', onBack, label = '' } = {}) {
  const prev = document.activeElement; let ok;
  const el = h('div', { class: 'modal ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, h('div', { class: 'sheet' }, content));
  const m = { el, done: new Promise((r) => (ok = r)), close(v) { if (!el.isConnected) return; el.remove(); if (prev?.isConnected) prev.focus({ preventScroll: true }); ok(v); }, back: () => (onBack ? onBack() : m.close(null)) };
  el.api = m; document.body.append(el); focusFirst(el); return m;
}
export const topModal = () => $$('.modal').at(-1)?.api ?? null;
export function confirmBox(title, text, yes, no = t('إلغاء')) {
  const m = modal([h('h2', {}, title), text && h('p', {}, text), h('div', { class: 'row' }, h('button', { class: 'btn gold', onclick: () => m.close(true) }, yes), h('button', { class: 'btn', 'data-first': true, onclick: () => m.close(false) }, no))], { cls: 'small', label: title });
  return m.done;
}
export function toast(msg, bad) { const e = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status' }, msg); document.body.append(e); setTimeout(() => e.remove(), 3200); }
