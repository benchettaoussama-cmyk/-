// غلاف ويندوز: يقدم مجلد web على بروتوكول app:// ثابت، فتبقى قاعدة البيانات محفوظة وتعمل اللعبة دون إنترنت.
const { app, BrowserWindow, protocol, net, shell, session } = require('electron');
const path = require('node:path'), fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const WEB = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '../web');
const smoke = process.argv.find((a) => a.startsWith('--smoke=')); // اختبار آلي: يفتح اللعبة ويلتقط صورة ثم يخرج
if (smoke) app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'mln-')));

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(async () => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url); let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(WEB, p);
    if (u.host !== 'game' || !f.startsWith(WEB + path.sep) || !fs.existsSync(f)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(f).href);
  });
  session.defaultSession.setPermissionRequestHandler((_, name, ok) => ok(['fullscreen', 'screen-wake-lock'].includes(name)));
  const win = new BrowserWindow({ width: 1280, height: 760, minWidth: 380, minHeight: 560, backgroundColor: '#030716', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' } });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://game/')) e.preventDefault(); });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.focus(); });
  await win.loadURL('app://game/index.html');
  if (!smoke) return;
  try {
    const out = await win.webContents.executeJavaScript(`(async () => {
      const until = async (f) => { for (let i = 0; i < 300; i++) { const x = f(); if (x) return x; await new Promise((r) => setTimeout(r, 200)); } throw new Error('timeout ' + f); };
      (await until(() => document.querySelector('#enter'))).click(); (await until(() => document.querySelector('#start'))).click(); (await until(() => document.querySelector('#go'))).click();
      await until(() => { const g = document.querySelector('.game'); return g?.dataset.phase === 'question' && !g.classList.contains('wait'); }); await new Promise((r) => setTimeout(r, 1500));
      return { questions: __app.app.questions.length, answers: document.querySelectorAll('.ans').length, music: __app.audioState() }; })()`);
    if (out.questions < 10000 || out.answers !== 4) throw new Error(JSON.stringify(out));
    fs.writeFileSync(smoke.slice(8), (await win.webContents.capturePage()).toPNG()); fs.writeFileSync(smoke.slice(8) + '.json', JSON.stringify(out)); app.exit(0);
  } catch (e) { fs.writeFileSync(smoke.slice(8) + '.json', String(e)); app.exit(1); }
});
app.on('window-all-closed', () => app.quit());
