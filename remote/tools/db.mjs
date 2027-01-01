// يبني قاعدة الريموتات web/db.json من مستودع Flipper-IRDB.  node tools/db.mjs <مجلد Flipper-IRDB>
import fs from 'node:fs';
import path from 'node:path';
const ROOT = process.argv[2];

const DIRS = { TVs: 'tv', Cable_Boxes: 'sat', 'DVB-T': 'sat', Streaming_Devices: 'sat', Projectors: 'proj', SoundBars: 'audio', Speakers: 'audio',
  Audio_and_Video_Receivers: 'audio', CD_Players: 'audio', 'Blu-Ray': 'dvd', DVD_Players: 'dvd', Fans: 'fan', LED_Lighting: 'light' };
const PROTO = { NEC: 'N', NECext: 'X', NEC42: 'Q', Samsung32: 'S', RC5: 'R', RC5X: 'R', RC6: '6', Kaseikyo: 'K', RCA: 'A', Pioneer: 'P', SIRC: 'C', SIRC15: 'D', SIRC20: 'E' };

// الأسماء الموحّدة للأزرار وما يقابلها في الملفات (بعد التصغير وحذف الرموز)
const KEYS = {
  power: 'power|pwr|tvpwr|tvpower|powertoggle|onoff|poweronoff|pow|powertv|standby|standbyon|onstandby|powerstandby', power_on: 'poweron|on|discreteon', power_off: 'poweroff|off|discreteoff',
  'vol+': 'vol+|volup|volumeup|volume+|v+', 'vol-': 'vol-|voldn|voldown|volumedown|volume-|v-', mute: 'mute|muting|mutetoggle',
  'ch+': 'ch+|chup|channelup|channel+|chnext|prog+|programup|progup|program+|pr+|p+|channelnext|pup', 'ch-': 'ch-|chdn|chdown|channeldown|channel-|chprev|prog-|programdown|progdown|program-|pr-|p-|channelprev|pdown',
  up: 'up|uparrow|cursorup|arrowup|navup|upcursor', down: 'down|dnarrow|downarrow|cursordown|arrowdown|navdown|dn', left: 'left|leftarrow|cursorleft|arrowleft|navleft', right: 'right|rightarrow|cursorright|arrowright|navright',
  ok: 'ok|enter|select|cursorenter|navok|center|okselect|okenter|entr|menuselect', menu: 'menu|smartmenu|mainmenu|menumain|tvmenu|settings|setup', home: 'home|smarthub|smart|smarttv|apps|hub',
  back: 'back|return|ret|backreturn', exit: 'exit|cancel|quit|clear', info: 'info|display|information|disp', input: 'input|source|inputsource|avtv|tvav|tv/av|av|tv/video|sources|inputselect|tvvideo',
  guide: 'guide|epg|tvguide|programguide', list: 'list|chlist|channellist', fav: 'fav|favorite|favorites|favourite', last: 'last|recall|prevch|prech|previouschannel|jump|lastchannel|flashback', radio: 'tv/radio|tvradio|radio|radiotv',
  sub: 'subtitle|subtitles|sub|subt|cc|caption', audio: 'audio|lang|language|sap|mts', text: 'text|teletext|txt|tt|ttx', aspect: 'aspect|zoom|aspectratio|ratio|format|pmode|picturesize|wide', sleep: 'sleep|sleeptimer', timer: 'timer',
  red: 'red', green: 'green', yellow: 'yellow', blue: 'blue', play: 'play|playpause|play/pause', pause: 'pause', stop: 'stop', rew: 'rew|rewind|rw|fastrewind|rscan|fastback|scan-', ff: 'ff|ffwd|fastforward|fwd|forward|fastfo|fscan|scan+', prev: 'prev|previous|skip-|skipback|rtrk|skip<<|prevtrack', next: 'next|skip+|skipforward|ftrk|skip>>|nexttrack',
  rec: 'rec|record', eject: 'eject|openclose|open/close', netflix: 'netflix', youtube: 'youtube', freeze: 'freeze|still', hdmi1: 'hdmi1', hdmi2: 'hdmi2', usb: 'usb',
};
for (let i = 0; i < 10; i++) KEYS[i] = `${i}|num${i}|digit${i}|key${i}|n${i}|number${i}|btn${i}`;
const CANON = new Map(Object.entries(KEYS).flatMap(([k, v]) => v.split('|').map(x => [x, k])));
const canon = n => CANON.get(n.toLowerCase().replace(/[\s_().]/g, '')) || CANON.get(n.toLowerCase().replace(/[\s_().-]/g, ''));
const le = s => s.trim().split(/\s+/).map(h => parseInt(h, 16)).reduce((v, b, i) => v + b * 256 ** i, 0);

function rawCode(freq, data) {
  const d = data.trim().split(/\s+/).map(Number).filter(x => x > 0);
  const cut = d.findIndex((x, i) => i % 2 && x > 18000); // إطار واحد يكفي والتكرار علينا
  let q = cut > 12 ? d.slice(0, cut) : d;
  if (q.length % 2 === 0) q = q.slice(0, -1);
  if (q.length < 11 || q.length > 260 || Math.max(...q) > 60000 || q.reduce((a, b) => a + b, 0) > 600000) return null;
  const groups = [];
  for (const x of [...new Set(q)].sort((a, b) => a - b)) { const l = groups.at(-1); if (l && x < l[0] * 1.22 + 20) l.push(x); else groups.push([x]); }
  if (groups.length > 30) return null;
  const count = new Map(); q.forEach(x => count.set(x, (count.get(x) || 0) + 1));
  const avg = groups.map(l => { let s = 0, n = 0; l.forEach(x => { s += x * count.get(x); n += count.get(x); }); return Math.round(s / n / 10) * 10; });
  return `W${Math.round(freq / 1000) * 1000};${avg};${q.map(x => groups.findIndex(l => x <= l.at(-1)).toString(36)).join('')}`;
}
function parse(file) {
  const keys = {}, extra = {}; let cur = null;
  const flush = () => {
    if (!cur?.name) return; let code;
    if (cur.type === 'parsed' && PROTO[cur.protocol]) {
      let p = PROTO[cur.protocol], a = le(cur.address || '0'), c = le(cur.command || '0');
      if (cur.protocol === 'RC5X') c |= 64;
      if (p === 'X' && a < 65536 && ((a & 255) ^ (a >> 8)) === 255 && ((c & 255) ^ (c >> 8)) === 255) { p = 'N'; a &= 255; c &= 255; }
      code = `${p}:${a.toString(16)}:${c.toString(16)}`;
    } else if (cur.type === 'raw' && cur.data) code = rawCode(Math.min(56000, Math.max(30000, +cur.frequency || 38000)), cur.data);
    if (!code) return;
    const k = canon(cur.name);
    if (k) keys[k] ??= code; else if (!/^unknown/i.test(cur.name) && cur.name.length < 18) extra[cur.name.replace(/_/g, ' ').trim()] ??= code;
  };
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^(\w+):\s*(.*)$/); if (!m) continue;
    if (m[1] === 'name') { flush(); cur = { name: m[2].trim() }; } else if (cur) cur[m[1]] = m[2];
  }
  flush();
  return { keys, extra };
}

// نوع الجهاز في القسم المحوّل يُستنتج من الاسم، ثم من الأزرار المميزة
const WORDS = [['ac', /air.?cond/i], [null, /tuner.*(am|fm)|cassette|tape|jukebox|switch|lighting|drapery|camera|dv.?cam|karaoke|game|vcr|laser|vhs|printer|cable matters|robot|navibot/i], ['proj', /projector|\bprojection|dlp|hd-ila|\bvpl|beamer/i], ['sat', /satel|\bsat\b|\bdss\b|set.?top|\bstb|cable.?box|digital.?cable|dvb|\bhdtv tuner|\bdvr\b|pvr|hddvr|decoder|digibox|iptv/i],
  ['dvd', /dvd|blu.?ray|\bbd\b/i], ['audio', /receiver|amplif|preamp|surround|sound.?bar|soundbar|speaker|home.?theat|processor|\bavr|hi.?fi|mini system|\bcd\b/i], ['tv', /\btv\b|television|plasma|\blcd\b|\bled tv|hdtv|monitor|\bhd\b/i]];
const SATBRANDS = new Set(`ab-com airtel amino amstrad arion astra atlas avanit azbox az-america beyonwiz bluetech clarke-tech cobra comag coolstream cristor-atlas digiquest directv dish dream dreambox duosat echolite echostar edision eurostar evo eycos fortecstar foxtel freesky ftemaximal geant gigablue globalsat globo golden-media goldmaster gospell hb-digital hirschmann homecast humax icecrypt id-digital inverto kaon kathrein koscom mag maxtor megasat mirage nazabox octagon openbox opticum orange orbitech pace palcom protek qviart sagem sagemcom sky skymaster smart star-sat starmax starsat startrack starcom storex strong summit superbox swisscom tata-sky technisat technomate technosat technotrend telestar telesystem telsky tiger tocom topfield triax truman twinhan unitymedia vantage venton viark visionsat vodafone vu+ wisi xoro xtrend youmax zodiac`.split(' '));
const bkey = b => b.toLowerCase().replace(/[\s_]+/g, '-');
function guess(rel, brand, keys) {
  const s = rel.replace(/_/g, ' ').replace(/\//g, ' / ');
  for (const [t, re] of WORDS) if (re.test(s)) return t;
  if (SATBRANDS.has(bkey(brand))) return 'sat';
  const has = k => +(k in keys), sat = has('radio') + has('fav') + has('guide') + has('list'), tv = has('input') * 2 + has('aspect') + has('hdmi1') * 2 + has('text');
  if (!has('power') || !has('ch+') && !(8 in keys)) return null;
  if (has('ch+') && has('vol+') && tv >= 2 && tv > sat) return 'tv';
  return null;
}
const ACR = new Set('LG TCL JVC RCA NEC AOC BBK SEG GPX GVA CCE BGH AEG AMC BPL HP BT UMC SVA NAD FPD PDI OK AWA KEF JBL SMSL DSTV ARRIS MAG MSI ID HB'.split(' '));
const FIX = { 'star-sat': 'StarSat', starsat: 'StarSat', geant: 'Géant', 'cristor-atlas': 'Cristor Atlas', 'bang-olufsen': 'Bang & Olufsen', 'bang-&-olufsen': 'Bang & Olufsen', 'vu+': 'VU+', 'harman-hardon': 'Harman Kardon', benq: 'BenQ', viewsonic: 'ViewSonic', blitzwolf: 'BlitzWolf' };
const pretty = b => FIX[bkey(b)] || b.replace(/[_]+/g, ' ').trim().split(' ').map(w => ACR.has(w.toUpperCase()) ? w.toUpperCase() : w === w.toUpperCase() && w.length > 2 || w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w).join(' ');

const remotes = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!e.name.startsWith('.')) walk(p); continue; }
    if (!e.name.endsWith('.ir')) continue;
    const r = path.relative(ROOT, p).split(path.sep), conv = r[0] === '_Converted_';
    if (!conv && !DIRS[r[0]]) continue;
    if (conv && r.length < 5) continue;
    const brand = conv ? r[3] : r.length > 2 ? r[1] : r[1].split('_')[0];
    const { keys, extra } = parse(p);
    const type = conv ? guess(r.slice(3).join('/').replace(/\.ir$/, ''), brand, keys) : DIRS[r[0]];
    if (!type || type === 'ac') continue;
    const generic = type === 'light' || type === 'fan', n = Object.keys(keys).length;
    if (generic ? n + Object.keys(extra).length < 3 : n < 5 || !(keys.power || keys.power_off || keys.power_on)) continue;
    if (!conv) { const x = Object.entries(extra).slice(0, generic ? 44 : 16); if (x.length) keys.x = Object.fromEntries(x); }
    const model = r.at(-1).replace(/\.ir$/, '').replace(/_/g, ' ');
    remotes.push({ t: type, b: [pretty(brand)], m: /^-?\d+ -?\d+$/.test(model) ? '' : model.replace(new RegExp('^' + brand.replace(/[^\w]/g, '.').replace(/_/g, '.') + '[ -]*', 'i'), '').slice(0, 32), k: keys, w: 1, src: conv ? 0 : 1 });
  }
})(ROOT);

// دمج المتطابق: ريموت كل أزراره موجودة بالأكواد نفسها في ريموت أكبر يُضم إليه
const out = {}; let total = 0;
for (const type of ['tv', 'sat', 'proj', 'audio', 'dvd', 'fan', 'light']) {
  const list = remotes.filter(r => r.t === type).sort((a, b) => Object.keys(b.k).length - Object.keys(a.k).length || b.src - a.src);
  const byCode = new Map(), kept = [];
  for (const r of list) {
    const ks = Object.entries(r.k).filter(([k]) => k !== 'x');
    const host = ks.length && (byCode.get(ks[0].join()) || []).find(h => ks.every(([k, v]) => h.k[k] === v) && !(r.k.x && !h.k.x));
    if (host) { host.w++; if (!host.b.includes(r.b[0])) host.b.push(r.b[0]); continue; }
    kept.push(r); ks.forEach(e => { const s = e.join(); byCode.has(s) ? byCode.get(s).push(r) : byCode.set(s, [r]); });
  }
  out[type] = kept.map(({ b, m, k, w }) => ({ b, m, w, k })); total += kept.length;
  console.log(type, list.length, '->', kept.length, 'أكواد تشغيل مختلفة:', new Set(kept.map(r => r.k.power || r.k.power_on)).size, 'ماركات:', new Set(kept.flatMap(r => r.b)).size);
}
const json = JSON.stringify(out);
fs.writeFileSync(new URL('../web/db.json', import.meta.url), json);
console.log('ريموتات:', total, 'حجم:', (json.length / 1e6).toFixed(2), 'MB');
