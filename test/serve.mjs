// ทดสอบทั้งระบบบนเครื่อง ไม่แตะ Google จริง: ระบบ Login กลางตัวจริง (repo eadmin บนตัวจำลอง gas_sim) + MailAddon.gs + Code.gs ของเว็บนี้
// บนตัวจำลอง Google ในไฟล์นี้ + หน้าเว็บบน origin เดียวกันแบบ GitHub Pages (/app/, /eadmin/, /recordmeeting/)
// ใช้: EADMIN_DIR=../eadmin APP_DIR=../app node test/serve.mjs   ทุกคนและทุกประชุมในไฟล์นี้แต่งขึ้น
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import vm from 'node:vm'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ME = path.join(HERE, '..'), EAD = process.env.EADMIN_DIR || path.join(ME, '..', 'eadmin'), APP = process.env.APP_DIR || path.join(ME, '..', 'app'), J = JSON.stringify;
const { startSim, fourFiles, SETUP4, BIRTH, idGov, DB, HEAD } = await import(path.join(EAD, 'test/gas_sim.mjs'));
/* ระบบ Login + ช่องอีเมล (คอลัมน์ R) */
const files = fourFiles(), MAILS = { chan_t: 'chan@example.com', thana_t: 'thana@example.com', phum_s: 'phum@example.com' };
files[DB].sheets[0].rows.forEach((r) => { if (r[0] === HEAD[0]) { while (r.length < 17) r.push(''); r[17] = 'อีเมล'; } else if (r.length > 5) { while (r.length < 18) r.push(''); r[17] = MAILS[r[11]] || ''; } });
export const sim = await startSim({ files });
sim.run(fs.readFileSync(path.join(ME, 'eadmin-addon/MailAddon.gs'), 'utf8'));
export const post = (op, o) => sim.post(Object.assign({ v: 1, op }, o || {}));
const clock = () => Date.now() + sim.offset;

/* ---------- ตัวจำลอง Sheets / Drive / Mail ---------- */
export const G = { books: {}, folders: {}, files: {}, mails: [], logs: [], triggers: [], quota: 100, failCopy: false };
const isD = (v) => Object.prototype.toString.call(v) === '[object Date]', cell = (v) => (v && v.rich ? v.text : isD(v) ? new Date(+v) : v === undefined ? '' : v);
const mk = (rows) => ({ rows: rows || [], fmt: {}, val: {}, hidR: {}, hidC: {}, maxR: 60, maxC: 26, hidden: false });
const cp = (s) => ({ ...mk(s.rows.map((r) => (r || []).map((v) => (v && v.rich ? { ...v } : v)))), fmt: { ...s.fmt }, val: { ...s.val }, hidR: { ...s.hidR }, hidC: { ...s.hidC }, maxR: s.maxR, maxC: s.maxC, hidden: s.hidden });
function sheet(b, n) {
  const s = () => b.tabs.find((t) => t.name === n.name).s, lastR = () => { let i = s().rows.length; while (i && !(s().rows[i - 1] || []).some((v) => v !== '' && v != null)) i--; return i; }, lastC = () => s().rows.reduce((m, r) => { let i = (r || []).length; while (i && (r[i - 1] === '' || r[i - 1] == null)) i--; return Math.max(m, i); }, 0);
  const range = (r, c, nr = 1, nc = 1) => {
    if (r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > s().maxR || c + nc - 1 > s().maxC) throw new Error(`range นอกชีต ${r},${c},${nr},${nc}`);
    const each = (f) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f(r + i, c + j, i, j); }, put = (R, C, v) => {
      const k = R + ',' + C, rule = s().val[k]; if (typeof v === 'string') { if (v[0] === "'") v = v.slice(1); else if (v[0] === '=') v = '#FORMULA'; else if (s().fmt[k] !== '@' && /^-?\d+(\.\d+)?$/.test(v)) v = Number(v); }
      if (rule && v !== '' && ((rule.list && !rule.list.includes(v)) || (rule.a && !(isD(v) && v >= rule.a && +v <= +rule.b + 864e5)))) throw new Error('The data you entered in cell violates the data validation rules set on this cell: ' + v);
      (s().rows[R - 1] = s().rows[R - 1] || [])[C - 1] = v; };
    const api = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell((s().rows[r - 1 + i] || [])[c - 1 + j]))),
      setValues(v) { if (v.length !== nr || v.some((x) => x.length !== nc)) throw new Error('ขนาดไม่ตรง'); each((R, C, i, j) => put(R, C, v[i][j])); return api; }, setValue(v) { each((R, C) => put(R, C, v)); return api; },
      setNumberFormat(f) { each((R, C) => { s().fmt[R + ',' + C] = f; }); return api; }, setFontWeight: () => api, setBackground: () => api, setFontColor: () => api, clearContent() { each((R, C) => put(R, C, '')); return api; },
      getRichTextValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => ((v) => ({ getLinkUrl: () => (v && v.rich ? v.link || null : null) }))((s().rows[r - 1 + i] || [])[c - 1 + j]))), setRichTextValue(v) { put(r, c, ''); s().rows[r - 1][c - 1] = { rich: 1, ...v }; return api; },
      getDataValidation: () => s().val[r + ',' + c] || null, setDataValidation(v) { each((R, C) => { s().val[R + ',' + C] = v; }); return api; },
      copyTo(to, type) { each((R, C, i, j) => { const k = R + ',' + C, q = (to._r + i) + ',' + (to._c + j); if (type === 'V') s().val[q] = s().val[k]; else s().fmt[q] = s().fmt[k]; }); }, _r: r, _c: c,
    }; return api;
  };
  const o = { _n: n, getName: () => n.name, setName(x) { if (b.tabs.some((t) => t !== n && t.name === x)) throw new Error('ชื่อซ้ำ'); n.name = x; return o; }, getIndex: () => b.tabs.indexOf(n) + 1, getRange: range, getDataRange: () => range(1, 1, Math.max(1, lastR()), Math.max(1, lastC())), getLastRow: lastR, getLastColumn: lastC, getMaxRows: () => s().maxR, getMaxColumns: () => s().maxC,
    insertRowsAfter(a, k) { s().maxR += k; }, insertColumnsAfter(a, k) { const q = s(); q.maxC += k; for (const r of q.rows) if (r && r.length > a) r.splice(a, 0, ...Array(k).fill('')); for (const m of ['fmt', 'val']) { const o2 = {}; for (const [p, v] of Object.entries(q[m])) { const [R, C] = p.split(',').map(Number); o2[R + ',' + (C > a ? C + k : C)] = v; if (C === a) for (let j = 1; j <= k; j++) o2[R + ',' + (C + j)] = v; } q[m] = o2; } q.hidC = Object.fromEntries(Object.keys(q.hidC).map((C) => [+C > a ? +C + k : C, 1])); }, setColumnWidths(a, k, w) { if (a + k - 1 > s().maxC || !w) throw new Error('กว้าง'); }, setFrozenRows() {}, hideSheet() { s().hidden = true; }, hideColumns(c) { s().hidC[c] = 1; }, hideRows(r) { s().hidR[r] = 1; }, showRows(r, k = 1) { for (let i = 0; i < k; i++) delete s().hidR[r + i]; },
    deleteRow(r) { s().rows.splice(r - 1, 1); s().maxR--; }, copyTo(bk) { const t = { name: 'Copy of ' + n.name, s: cp(s()) }; bk._b.tabs.push(t); return sheet(bk._b, t); } };
  return o;
}
const book = (id) => { const b = G.books[id]; if (!b) throw new Error('ไม่พบไฟล์ ' + id); return { _b: b, getSheets: () => b.tabs.map((t) => sheet(b, t)), getNumSheets: () => b.tabs.length, getSheetByName: (n) => { const t = b.tabs.find((x) => x.name === n); return t ? sheet(b, t) : null; }, insertSheet: (n) => { const t = { name: n, s: mk() }; b.tabs.push(t); return sheet(b, t); }, deleteSheet: (x) => b.tabs.splice(b.tabs.indexOf(x._n), 1), setActiveSheet: (x) => { b.act = x._n; }, moveActiveSheet: (i) => { b.tabs.splice(b.tabs.indexOf(b.act), 1); b.tabs.splice(i - 1, 0, b.act); } }; };
const iter = (a) => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; };
let made = 0;
const file = (id) => { const f = G.files[id]; if (!f) throw new Error('ไม่พบไฟล์ ' + id); return { getId: () => id, getName: () => f.name, getSize: () => f.size, getMimeType: () => f.mime || 'application/pdf', getLastUpdated: () => new Date(f.at), getDateCreated: () => new Date(f.made), getDescription: () => f.desc || null, setDescription(d) { f.desc = d; return this; }, setTrashed(t) { f.trash = t; }, isTrashed: () => !!f.trash, getParents: () => iter([{ getId: () => f.parent }]), getBlob: () => ({ name: f.name, getContentType: () => f.mime || 'application/pdf', getBytes: () => Array.from(Buffer.from(f.body || '%PDF-1.4 test')) }), getAs: () => ({ getContentType: () => 'application/pdf', getBytes: () => Array.from(Buffer.from('%PDF-1.4 doc')) }), makeCopy(name, to) { if (G.failCopy) throw new Error('พื้นที่เต็ม'); const k = 'COPY' + crypto.randomBytes(14).toString('hex'); G.files[k] = { name, size: f.size, mime: f.mime, at: clock(), made: clock() + (++made) / 1000, parent: to.getId() }; if (G.books[id]) G.books[k] = { tabs: G.books[id].tabs.map((t) => ({ name: t.name, s: cp(t.s) })) }; return file(k); } }; };
const revs = (id) => { const f = G.files[id]; if (!f) throw new Error('no file'); if (!f.revs) { f.revs = [{ id: 'R1' + id.slice(-4), body: f.body || '%PDF-1.4 test', keep: false }]; } return f.revs; };
// บริการ Drive v3 (advanced service) เท่าที่ใช้  G.noDrive: ยังไม่ได้เปิดบริการ
const DriveSvc = { Files: { get: (id) => ({ headRevisionId: revs(id).at(-1).id }), update: (res, id, blob, o) => { if (G.failSwap) throw new Error('API ล่ม'); const f = G.files[id], L = revs(id); f.body = Buffer.from(blob.bytes.map((x) => (x + 256) % 256)).toString('latin1'); f.size = blob.bytes.length; f.at = clock(); L.push({ id: 'R' + (L.length + 1) + id.slice(-4), body: f.body, keep: !!o.keepRevisionForever }); return { id }; } }, Revisions: { update: (r, id, rev) => { revs(id).find((x) => x.id === rev).keep = r.keepForever; } } };
const box = { Drive: DriveSvc, console: { log() {}, error: (s) => G.logs.push(String(s)) },
  SpreadsheetApp: { openById: book, flush() {}, CopyPasteType: { PASTE_FORMAT: 'F', PASTE_DATA_VALIDATION: 'V' }, newRichTextValue: () => { const v = {}; const o = { setText(t) { v.text = t; return o; }, setLinkUrl(u) { v.link = u; return o; }, build: () => v }; return o; }, newDataValidation: () => { const v = {}; const o = { requireValueInList(l) { v.list = Array.from(l); return o; }, requireDateBetween(a, b) { v.a = a; v.b = b; return o; }, setAllowInvalid: () => o, setHelpText: () => o, build: () => v }; return o; } },
  DriveApp: { getFolderById: (id) => { if (!G.folders[id]) throw new Error('ไม่พบโฟลเดอร์ ' + id); return { getId: () => id, getName: () => G.folders[id], createFile: (b) => { const k = 'UPLD' + crypto.randomBytes(14).toString('hex'); G.files[k] = { name: b.name, size: b.bytes.length, mime: b.mime, body: Buffer.from(b.bytes.map((x) => (x + 256) % 256)).toString('latin1'), at: clock(), made: clock(), parent: id }; return file(k); }, getFilesByName: (n) => iter(Object.keys(G.files).filter((k) => G.files[k].parent === id && G.files[k].name === n && !G.files[k].trash).map(file)), getFiles: () => iter(Object.keys(G.files).filter((k) => G.files[k].parent === id && !G.files[k].trash).map(file)) }; }, getFileById: file },
  MailApp: { getRemainingDailyQuota: () => G.quota, sendEmail: (m) => { G.mails.push(m); } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { if (Buffer.byteLength(String(v)) > 9000) throw new Error('ค่ายาวเกิน'); props[k] = String(v); }, getProperties: () => ({ ...props }), deleteProperty: (k) => { delete props[k]; } }) }, CacheService: { getScriptCache: () => ({ get: (k) => { const e = cache.get(k); return e && e.u > clock() ? e.v : null; }, put: (k, v, s) => cache.set(k, { v, u: clock() + s * 1000 }) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, ContentService: { MimeType: { JSON: 'j' }, createTextOutput: (s) => ({ setMimeType() { return this; }, getContent: () => s }) }, Logger: { log: (s) => G.logs.push(String(s)) },
  ScriptApp: { getOAuthToken: () => 'TOKEN', getProjectTriggers: () => G.triggers.slice(), deleteTrigger: (t) => G.triggers.splice(G.triggers.indexOf(t), 1), newTrigger: (fn) => { const t = { fn, getHandlerFunction: () => fn }; for (const k of ['timeBased', 'everyMinutes', 'forSpreadsheet', 'onEdit']) t[k] = () => t; t.create = () => { G.triggers.push(t); return t; }; return t; } },
  UrlFetchApp: { fetch: (u, o) => { const m = /drive\/v3\/files\/([^/]+)\/revisions\/([^?]+)\?alt=media$/.exec(u); if (m) { const v = o.headers.Authorization === 'Bearer TOKEN' && revs(m[1]).find((x) => x.id === m[2]); return { getResponseCode: () => (v ? 200 : 404), getBlob: () => ({ getContentType: () => 'application/octet-stream', getBytes: () => Array.from(Buffer.from(v.body, 'latin1')) }) }; } if (u !== sim.backendUrl) throw new Error('url'); const r = J(sim.post(JSON.parse(o.payload))); return { getContentText: () => r }; } },
  Utilities: { DigestAlgorithm: { SHA_256: 's' }, computeDigest: (a, t) => Array.from(crypto.createHash('sha256').update(String(t)).digest()), newBlob: (bytes, mime, name) => ({ bytes, mime, name }), base64Decode: (s) => { if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('bad'); return Array.from(Buffer.from(s, 'base64')).map((x) => (x > 127 ? x - 256 : x)); }, base64Encode: (b) => Buffer.from(b).toString('base64'), getUuid: () => crypto.randomUUID(), parseDate: (s) => new Date(s.replace(' ', 'T') + ':00+07:00'),
    formatDate: (d, tz, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value])); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace(/^H$/, String(+p.hour)); } } };
export const props = {}; const cache = new Map(); export const ctx = vm.createContext(box); ctx.__clock = clock;
vm.runInContext('(function(){const R=Date;function D(...a){return a.length?new R(...a):new R(__clock())}D.prototype=R.prototype;D.now=()=>__clock();D.UTC=R.UTC;D.parse=R.parse;globalThis.Date=D})()', ctx);
vm.runInContext(fs.readFileSync(path.join(ME, 'apps-script/Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
export const run = (c) => vm.runInContext(c, ctx);

/* ---------- ชีตตัวอย่าง: หัวตารางเหมือนของจริง ข้อมูลแต่งขึ้น วันที่นับจากวันนี้ ---------- */
export const SID = 'SHEETSIM' + 'a'.repeat(30), BID = 'BACKUPSIM' + 'b'.repeat(30), SRC = 'SUMMARYSIM' + 'c'.repeat(30), DST = 'MIRRORSIM' + 'd'.repeat(30);
export const plus = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date(clock() + n * 864e5)); export const th = (s) => run('th_(' + J(s) + ')'); const real = (s) => new Date(s + 'T00:00:00+07:00');
G.folders[BID] = 'Backup'; G.folders[SRC] = 'ประชุม กลุ่ม หนึ่ง.'; G.folders[DST] = 'Backup ประชุม ก';
const H1 = ['ลำดับ', 'ชื่อประชุม\n(กดชื่อสีฟ้าเพื่อเปิดไฟล์)', 'วันที่ประชุม', 'เวลาเริ่มประชุม', 'สถานที่', 'ผลการประชุม', 'เลื่อนเป็นวันที่', 'สรุประชุม', 'ได้รับสรุปประชุมเมื่อ', 'ผู้เข้าประชุม', 'หมายเหตุ'], H2 = [...H1.slice(0, 5), 'กำหนดส่งสไลด์', 'ส่งสไลด์', 'ส่งสไลด์เมื่อ', ...H1.slice(5)];
const linked = (t, id) => ({ rich: 1, text: t, link: `https://drive.google.com/file/d/${id}/view` });
G.files['PDFSIM' + 'e'.repeat(30)] = { name: 'สรุป 1.pdf', size: 1000, at: clock(), made: clock(), parent: SRC };
G.books[SID] = { tabs: [
  { name: 'กลุ่มหนึ่ง', s: mk([H1, [1, linked('ประชุม กลุ่มหนึ่ง ครั้งที่ 1/69', 'PDFSIM' + 'e'.repeat(30)), real(plus(-40)), '', '', 'เรียบร้อย', '', 'ได้รับเรียบร้อย', th(plus(-30)), 'น.อ.ธนา ทดลองกิจ', ''], [2, 'ประชุม กลุ่มหนึ่ง ครั้งที่ 2/69', real(plus(-10)), '', '', 'เรียบร้อย', '', 'ยังไม่ได้รับ', '', 'น.ต.ภูมิ สาธิตพงศ์', '']]) },
  { name: 'กลุ่มสอง', s: mk([H2, [1, 'ประชุม กลุ่มสอง ครั้งที่ 1/70', real(plus(12)), '', '', th(plus(3)), 'ยังไม่ส่ง', '', 'รอประชุม', '', 'ยังไม่ได้รับ', '', 'น.อ.ธนา ทดลองกิจ', '']]) },
  { name: 'ประวัติการเลื่อน', s: mk([['กลุ่ม', 'ชื่อประชุม', 'เลื่อนครั้งที่', 'จากวันที่', 'เวลาเดิม', 'เป็นวันที่', 'เวลาใหม่', 'เหตุผล', 'ผู้บันทึก', 'บันทึกเมื่อ']]) }] };
G.files[SID] = { name: 'รวมประชุม', size: 0, mime: 'application/vnd.google-apps.spreadsheet', at: clock(), made: clock(), parent: 'root' };
export const tab = (n, id = SID) => G.books[id].tabs.find((t) => t.name === n)?.s;

/* ---------- เว็บ ---------- */
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/api/exec' && req.method === 'POST') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { const o = ctx.doPost({ postData: { contents: b } }).getContent(); setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(o); }, 60); }); return; }
  if (p === '/test' && req.method === 'POST') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', async () => { let o; try { o = await new Function('T', 'return (async()=>{' + b + '})()')(T); } catch (e) { o = { error: String(e.stack) }; } res.end(J(o ?? null)); }); return; }
  if (p.endsWith('/')) p += 'index.html'; const js = (s) => { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(s); };
  if (p === '/eadmin/assets/config.js') return js('window.EADMIN_CONFIG = ' + J({ backendUrl: sim.backendUrl }) + ';'); if (p === '/recordmeeting/config.js') return js('window.MEETING_CONFIG = ' + J({ webCode: 'WEB16', apiUrl: ORIGIN + '/api/exec' }) + ';');
  const f = [['/eadmin/', path.join(EAD, 'docs')], ['/app/', APP], ['/recordmeeting/', ME]].filter(([a]) => p.startsWith(a)).map(([a, d]) => path.join(d, path.normalize(p.slice(a.length))))[0];
  if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg' }[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});
await new Promise((r) => srv.listen(Number(process.env.PORT || 0), '127.0.0.1', r)); export const ORIGIN = 'http://127.0.0.1:' + srv.address().port; export const close = () => { srv.closeAllConnections(); srv.close(); sim.close(); };

/* ---------- บัญชี: chan = Admin หลัก, weera = Admin, thana = Editor, phum = Viewer, somchai = ไม่มีสิทธิ์ ---------- */
sim.setup({ ...SETUP4, superAdmin: 'chan_t', firstAdmins: ['chan_t'], siteUrl: ORIGIN + '/eadmin/' });
const tok = (l) => /#token=([\w-]+)/.exec(l)[1], PW = { chan_t: 'Main-Admin-Pass-01', thana_t: 'Editor-Password-05', phum_s: 'Viewer-Password-03', weera_t: 'Admin-Password-07', somchai_t: 'Tech-Password-09' }, N = { chan_t: 8, thana_t: 3, phum_s: 5, weera_t: 6, somchai_t: 9 };
const live = {};      // หนึ่งบัญชีหนึ่งอุปกรณ์: ใช้ session เดิมจนกว่าจะหมดอายุ
export const login = (u) => { if (live[u] && post('me', { session: live[u].token }).ok) return live[u]; const r = post('login', { username: u, password: PW[u], idGov: String(idGov(N[u])), birth: BIRTH }); if (!r.ok) throw new Error(u + J(r)); return (live[u] = { token: r.session, exp: r.expiresAt, user: r.user }); };
post('link.use', { token: tok(sim.firstLinks().find((l) => l.startsWith('chan_t'))), password: PW.chan_t, birth: BIRTH });
const A = login('chan_t').token, ref = (u) => post('admin.list', { session: A }).people.find((p) => p.username === u).ref, must = (r) => { if (!r.ok) throw new Error(J(r)); return r; };
must(post('admin.webList', { session: A, act: 'add', code: 'WEB16', name: 'บันทึกประชุม', link: 'https://example.github.io/recordmeeting/' }));
for (const u of ['thana_t', 'phum_s', 'weera_t', 'somchai_t']) { const g = must(post('admin.link', { session: A, ref: ref(u), role: u === 'weera_t' ? 'Admin' : 'User', end: '' })); must(post('link.use', { token: g.token, password: PW[u], birth: BIRTH })); }
for (const [u, r] of [['thana_t', 'Editor'], ['phum_s', 'Viewer'], ['weera_t', 'Admin']]) { const g = post('admin.web', { session: A, ref: ref(u), web: { WEB16: r } }); if (!g.ok && u !== 'weera_t') throw new Error(J(g)); }
sim.run('makeMailKey()'); const mailKey = sim.logs.filter((l) => /^mailKey: /.test(l)).pop().slice(9);
run(`loginUrlOk_=()=>true;Object.assign(SETUP,${J({ sheet: 'https://docs.google.com/spreadsheets/d/' + SID + '/edit', backupFolder: 'https://drive.google.com/drive/folders/' + BID, loginUrl: sim.backendUrl, mailKey, team: ['น.อ.ธนา ทดลองกิจ', 'น.ต.ภูมิ สาธิตพงศ์', 'ร.ท.วีระ ทดสอบการ'], mirror: [{ from: SRC, to: DST }] })});setup()`);
export const passOf = (u) => post('web.enter', { session: login(u).token, web: 'WEB16' }).pass; export const api = (pass, action, o) => JSON.parse(ctx.doPost({ postData: { contents: J({ action, pass, ...o }) } }).getContent());
const T = { sim, G, run, tab, plus, th, api, passOf, login, props, SID, BID, SRC, DST, DB, post };
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) console.log(J({ origin: ORIGIN, setup: G.logs, sessions: Object.fromEntries(Object.keys(PW).map((u) => [u, login(u)])) }));
