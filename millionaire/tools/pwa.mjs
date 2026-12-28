// يولّد web/sw.js من محتوى الموقع. شغّله بعد أي تعديل على ملفات web (يفعل CI ذلك تلقائياً).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const WEB = path.join(import.meta.dirname, '../web');
const files = fs.readdirSync(WEB, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => path.relative(WEB, path.join(d.parentPath, d.name)).replaceAll('\\', '/')).filter((f) => f !== 'sw.js').sort();
const v = crypto.createHash('sha256'); for (const f of files) v.update(f).update(fs.readFileSync(path.join(WEB, f)));
const tpl = fs.readFileSync(path.join(import.meta.dirname, 'sw.template.js'), 'utf8'); v.update(tpl);
const warm = files.filter((f) => /^(audio\/.*\.mp3|flags\/)/.test(f)), core = files.filter((f) => !warm.includes(f));
fs.writeFileSync(path.join(WEB, 'sw.js'), tpl.replace('__VERSION__', v.digest('hex').slice(0, 12)).replace('__CORE__', JSON.stringify(core)).replace('__WARM__', JSON.stringify(warm)));
console.log('sw.js:', core.length, 'أساسي،', warm.length, 'خلفي');
