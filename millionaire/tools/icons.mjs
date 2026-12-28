// يرسم أيقونات التطبيقات من شعار اللعبة نفسه. يتطلب playwright (NODE_PATH=$(npm root -g)).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(process.env.NODE_PATH ? process.env.NODE_PATH + '/' : import.meta.url)('playwright');
const ROOT = path.join(import.meta.dirname, '..');
const fonts = fs.readFileSync(ROOT + '/web/fonts/fonts.css', 'utf8').replace(/url\('\.\/([^']+)'\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(`${ROOT}/web/fonts/${f}`).toString('base64')})`);
const src = fs.readFileSync(ROOT + '/web/js/ui/icons.js', 'utf8').replaceAll('export ', '');
const css = `${fonts} body{margin:0;background:transparent} .b{position:relative;overflow:hidden;display:grid;place-items:center;color:#cfe3ff;font-family:'Reem Kufi'} .bg{background:radial-gradient(80% 80% at 50% 25%,#1b46b0,#071238 60%,#030716)} .logo{display:grid;justify-items:center} .logo-t{display:none}`;
const jobs = [];
const icon = (file, w, k, bg = true) => jobs.push([file, w, w, `<div class="b ${bg ? 'bg' : ''}" style="width:${w}px;height:${w}px"><div class="L" style="--s:${w * k}px"></div></div>`]);
icon('web/icons/icon-192.png', 192, 0.94, false); icon('web/icons/icon-512.png', 512, 0.94, false); icon('web/icons/maskable-512.png', 512, 0.66);
icon('desktop/icon.png', 512, 0.94, false);
for (const [d, s] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) icon(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`, s, 0.96, false);
icon('android/app/src/main/res/drawable-xxhdpi/ic_fg.png', 324, 0.56, false);
jobs.push(['android/app/src/tv/res/drawable-xhdpi/banner.png', 320, 180, `<div class="b bg" style="width:320px;height:180px;grid-auto-flow:column;gap:14px;direction:rtl"><div class="L" style="--s:118px"></div><div style="text-align:center"><b style="font-size:42px;color:#f4c55a;line-height:1.2">المليونير</b><br><span style="font:600 20px 'IBM Plex Sans Arabic'">تحدي المعرفة</span></div></div>`]);
const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', (e) => { throw e; });
for (const [file, w, h, html] of jobs) {
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(`<style>${css} .L svg{width:var(--s);height:var(--s)}</style>${html}<script>{${src};document.querySelectorAll('.L').forEach(e=>e.append(logo()))}</script>`);
  await p.evaluate(() => document.fonts.load('700 34px "Reem Kufi"', '؟').then(() => document.fonts.ready));
  fs.mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
  if (!(await p.evaluate(() => document.querySelector('.L svg')?.getBoundingClientRect().width))) throw new Error('شعار فارغ: ' + file);
  await p.screenshot({ path: path.join(ROOT, file), omitBackground: true });
}
await b.close(); console.log(jobs.length, 'أيقونة');
