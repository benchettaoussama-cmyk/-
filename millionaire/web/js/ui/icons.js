// أيقونات خطية موحدة 24×24
const P = {
  voice: 'M4 9.500v5h4l5 4v-13l-5 4zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11',
  play: 'M8 5v14l11-7z', trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8', bolt: 'M13 3 5 14h6l-1 7 8-11h-6z',
  flag: 'M5 21V4M5 5c4-2 8 2 14 0v9c-6 2-10-2-14 0', mosque: 'M4 21v-7c0-4 8-6 8-10 0 4 8 6 8 10v7zM9.5 21v-3a2.5 2.5 0 0 1 5 0v3', ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8l4 3-1.5 4.500h-5L8 11zM12 3v5M20.5 10 16 11M17.5 19l-3-3.500M6.5 19l3-3.500M3.5 10 8 11',
  atom: 'M12 13.500a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M12 7c5 0 9 2.2 9 5s-4 5-9 5-9-2.2-9-5 4-5 9-5M7.7 9.500c2.5-4.3 6.4-6.7 8.8-5.300s2.3 6-.2 10.3-6.4 6.7-8.8 5.3-2.3-6 .2-10.3',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.500a3.2 3.2 0 0 1 0 6.200M18 14.500c2 .8 3.5 2.5 3.5 5.5', calendar: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  crown: 'M3 8l4 4 5-7 5 7 4-4-2 11H5zM5 21h14', infinity: 'M12 12c-2-3-4-4-6-4a4 4 0 0 0 0 8c2 0 4-1 6-4s4-4 6-4a4 4 0 0 1 0 8c-2 0-4-1-6-4', phone: 'M6 3h3l2 5-2.5 1.500a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3',
  swap: 'M4 9h13l-4-4M20 15H7l4 4', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4', help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.500a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.700M12 17v.1',
  history: 'M4 12a8 8 0 1 1 2.5 5.800M4 20v-4h4M12 8v4l3 2', rank: 'M4 21v-8h5v8M9.5 21V6h5v15M15 21V10h5v11M3 21h18', back: 'M9 5l7 7-7 7', exit: 'M14 4H5v16h9M10 12h11M18 8l4 4-4 4', sound: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11', mute: 'M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4',
  ladder: 'M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3.5 2', check: 'M5 12.500l4.5 4.500L19 7', x: 'M6 6l12 12M18 6L6 18', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7', plus: 'M12 5v14M5 12h14', lock: 'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', trash: 'M5 7h14M10 7V4h4v3M7 7l1 14h8l1-14', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', star: 'M12 3l2.7 5.7 6.3.9-4.5 4.4 1 6.200L12 17.3 6.5 20.200l1-6.200L3 9.600l6.3-.9z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9S9 6 12 3', landmark: 'M3 9l9-5 9 5zM5 9v9M10 9v9M14 9v9M19 9v9M3 21h18M4 18h16', mountain: 'M2 20l7-13 4 7 2-3 7 9zM16 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3', medal: 'M8 3l4 6 4-6M12 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12M12 13v4', cup: 'M8 3h8v7a4 4 0 0 1-8 0zM12 14v4M8 21h8l-1-3H9z', book: 'M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2v14', crescent: 'M19 15A8.5 8.5 0 1 1 11 3.500a7 7 0 0 0 8 11.500M17 5l.7 1.6 1.6.7-1.6.7L17 9.6 16.3 8l-1.6-.7 1.6-.7z', lamp: 'M9 4h6l2 5-2 9H9L7 9zM12 2v2M8 21h8M12 9v4', chip: 'M7 7h10v10H7zM10 10h4v4h-4zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4', heart: 'M12 20S4 15 4 9a4 4 0 0 1 8-1.500A4 4 0 0 1 20 9c0 6-8 11-8 11M7 11h3l1.5-2.500L13 13l1-2h3', bulb: 'M9 17h6M10 21h4M8 14a6 6 0 1 1 8 0c-.8.8-1 1.5-1 3H9c0-1.5-.2-2.2-1-3', pen: 'M4 20c1-6 6-14 16-16-1 8-7 12-12 12M4 20l6-7', pin: 'M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12M12 11.500a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5', puzzle: 'M4 8h4.500a2 2 0 1 1 4 0H17v4.500a2 2 0 1 1 0 4V21H4zM17 8h3', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.500h4M4 14.500h4M16 9.500h4M16 14.500h4', coins: 'M9 10c3.3 0 6-1.3 6-3S12.3 4 9 4 3 5.3 3 7s2.7 3 6 3M3 7v5c0 1.7 2.7 3 6 3M3 12v5c0 1.7 2.7 3 6 3M15 20c3.3 0 6-1.3 6-3s-2.7-3-6-3-6 1.3-6 3 2.7 3 6 3M21 17v-4c0-1.7-2.7-3-6-3', paw: 'M12 12c-3 0-5.5 3-5.5 5.500S9 20 12 20s5.5 0 5.5-2.500S15 12 12 12M5 12v-1.500M9 8V6M15 8V6M19 12v-1.5', column: 'M6 4h12v3H6zM8 7v11M12 7v11M16 7v11M5 18h14v3H5z', gift: 'M4 9h16v4H4zM6 13v8h12v-8M12 9v12M12 9C9 9 7 7.5 7.5 5.500S11 5 12 9c1-4 4-5.5 4.5-3.500S15 9 12 9',
};
const NS = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', P[name] ?? P.star); s.append(p); return s;
}
/** نجمة ثمانية (خاتم): علامة اللعبة. */
export const STAR8 = (() => { const p = []; for (let i = 0; i < 16; i++) { const r = i % 2 ? 36.6 : 48, a = (i * Math.PI) / 8 - Math.PI / 2; p.push(`${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`); } return p.join(' '); })();
export function logo() {
  const d = document.createElement('div'); d.className = 'logo'; d.setAttribute('role', 'img'); d.setAttribute('aria-label', 'المليونير – تحدي المعرفة');
  // محتوى ثابت من المشروع نفسه
  d.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1bf"/><stop offset=".45" stop-color="#f0b93a"/><stop offset="1" stop-color="#8a5510"/></linearGradient><radialGradient id="lb" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#1c5fd6"/><stop offset=".6" stop-color="#0a1c5c"/><stop offset="1" stop-color="#030716"/></radialGradient></defs>
  <polygon points="${STAR8}" fill="url(#lg)"/><g transform="translate(50 50) scale(.9) translate(-50 -50)"><polygon points="${STAR8}" fill="url(#lb)" stroke="#59b8ff" stroke-width=".8"/></g>
  <g fill="none" stroke="url(#lg)" stroke-width="1.1"><circle cx="50" cy="50" r="29"/><rect x="29.5" y="29.5" width="41" height="41"/><rect x="29.5" y="29.5" width="41" height="41" transform="rotate(45 50 50)"/></g>
  <text x="50" y="62" text-anchor="middle" font-family="Reem Kufi" font-weight="700" font-size="34" fill="url(#lg)" class="q">؟</text></svg><div class="logo-t"><b>المليونير</b><span>تحدي المعرفة</span></div>`;
  return d;
}
