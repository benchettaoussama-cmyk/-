// ينسخ الخطوط المرخصة (OFL) إلى الموقع حتى يعمل دون إنترنت.
import fs from 'node:fs';
const nm = new URL('../node_modules/@fontsource/', import.meta.url), out = new URL('../web/fonts/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const want = [
  ['Reem Kufi', 'reem-kufi', [500, 700], ['arabic', 'latin']],
  ['IBM Plex Sans Arabic', 'ibm-plex-sans-arabic', [400, 600, 700], ['arabic', 'latin']],
  ['Amiri Quran', 'amiri-quran', [400], ['arabic']],
];
const RANGE = { arabic: 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC', latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+2000-200B,U+2012-206F,U+2070-209F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215' };
let css = '/* مولّد بواسطة tools/fonts.mjs */\n';
for (const [family, dir, weights, subs] of want) for (const w of weights) for (const s of subs) {
  const f = `${dir}-${s}-${w}-normal.woff2`;
  fs.copyFileSync(new URL(`${dir}/files/${f}`, nm), new URL(f, out));
  css += `@font-face{font-family:'${family}';font-weight:${w};font-style:normal;font-display:swap;src:url('./${f}') format('woff2');unicode-range:${RANGE[s]}}\n`;
}
fs.writeFileSync(new URL('fonts.css', out), css);
