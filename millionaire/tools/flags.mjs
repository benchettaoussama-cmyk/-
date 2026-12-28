// يحوّل أعلام flag-icons (MIT) إلى WebP للدول المستعملة في البنك.
import fs from 'node:fs';
import sharp from 'sharp';
const bank = JSON.parse(fs.readFileSync(new URL('../web/data/bank.json', import.meta.url)));
const out = new URL('../web/flags/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const need = new Set(bank.questions.map((q) => q[9]).filter((f) => f.startsWith('flags/')));
for (const f of need) {
  const iso = f.slice(6, 8);
  const svg = new URL(`../node_modules/flag-icons/flags/4x3/${iso}.svg`, import.meta.url);
  await sharp(fs.readFileSync(svg), { density: 144 }).resize(480, 360).webp({ quality: 86 }).toFile(new URL(`${iso}.webp`, out).pathname);
}
console.log(need.size, 'علماً');
