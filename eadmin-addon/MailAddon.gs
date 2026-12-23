/**
 * ส่วนเสริมของระบบ Login กลาง (eadmin): ให้เว็บอื่นค้นยศและชื่อ และเพิ่มหรือแก้ "อีเมล" ช่องเดียว
 * วางเป็นไฟล์ใหม่ชื่อ MailAddon ในโปรเจกต์ Apps Script ของ eadmin (ไม่ต้องแก้ Code.gs) แล้ว Deploy เป็น New version
 * ไฟล์นี้ต้องอยู่ใต้ Code.gs ในรายการไฟล์
 *
 *  web.people   คนที่ใช้หน้าเว็บถาม (บัตรผ่าน): ได้ยศ ชื่อ และมีอีเมลหรือไม่ ส่วนอีเมลเต็มได้เฉพาะ Admin ของเว็บนั้น
 *  web.mailSet  Admin ของเว็บนั้นเพิ่มหรือแก้อีเมล: เขียนช่องอีเมลช่องเดียว และลง BACKLOG อีเมลของ Admin แก้ได้เฉพาะเจ้าตัวหรือ Admin หลัก
 *  web.mails    ระบบหลังบ้านของเว็บถามตอนส่งอีเมลเตือน (ไม่มีคน Login อยู่): ใช้กุญแจจาก makeMailKey ตอบเฉพาะชื่อที่ถาม และ Admin
 * ไม่ส่งเลขบัตร วันเกิด Username หรือข้อมูลรหัสผ่านในทุกคำตอบ
 */
const MAIL_COL = 'อีเมล', MAIL_KEY_PROP = 'MAIL_KEY_HASH';
const MAIL_RE = /^[A-Za-z0-9][A-Za-z0-9._%+\-]{0,63}@[A-Za-z0-9\-]+(\.[A-Za-z0-9\-]+)*\.[A-Za-z]{2,24}$/;

// Run ในหน้า Apps Script ของ eadmin: ได้กุญแจใหม่ใน Execution log คัดลอกไปใส่ SETUP.mailKey ของเว็บบันทึกการประชุม (กุญแจเดิมใช้ไม่ได้ทันที)
function makeMailKey() {
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty(MAIL_KEY_PROP, mailHash_(key));
  Logger.log('mailKey: ' + key);
}
function mailHash_(k) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(k)).map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join(''); }
function mailSq_(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
function mailCol_(ctx) {
  const v = db_(ctx).sh.getDataRange().getValues();
  for (let i = 0; i < Math.min(v.length, 10); i++) { const c = v[i].map(function (x) { return String(x).trim(); }).indexOf(MAIL_COL); if (c >= 0) return { c: c, v: v }; }
  throw err_('config_error', 'ไม่พบคอลัมน์ "' + MAIL_COL + '" ใน LOGIN DATABASE');
}
function mailOf_(M, p) { return String((M.v[p.row - 1] || [])[M.c] || '').trim(); }
function mailWho_(ctx, req) {
  const w = open_(ctx, 'webpass', req && req.pass), code = str_(req && req.web).toUpperCase();
  if (!w || !w.i || !w.s || !code || w.w !== code) throw err_('auth', MSG.auth);
  if (!(+w.e > ctx.now)) throw err_('auth', MSG.timeout);
  return webAuth_(ctx, req, code, true, { i: w.i, e: w.e, p: w.p, s: w.s });
}
// ชื่อเดียวกันหลายแถว: ใช้แถวที่มีบัญชี Login ก่อน
function mailByName_(ctx, name) { const q = mailSq_(name), L = db_(ctx).people.filter(function (p) { return mailSq_(p.name) === q; }); return L.filter(function (p) { return p.username; })[0] || L[0] || null; }

OPS['web.people'] = function (ctx, req) {
  const a = mailWho_(ctx, req); if (a.role !== 'Admin' && a.role !== 'Editor') throw err_('forbidden', 'บัญชีนี้ดูได้อย่างเดียว');
  const M = mailCol_(ctx), q = mailSq_(req.q); let L = [];
  if (Array.isArray(req.names) && req.names.length) L = req.names.slice(0, 80).map(function (n) { return mailByName_(ctx, n); }).filter(function (p) { return p; });
  else if (q.length >= 2) L = db_(ctx).people.filter(function (p) { return p.name && mailSq_(p.rank + p.name).indexOf(q) >= 0; }).slice(0, 12);
  return { people: L.map(function (p) { const m = mailOf_(M, p), o = { ref: ref_(ctx, p), rank: p.rank || '', name: p.name, has: !!m }; if (a.role === 'Admin') { o.email = m; o.admin = p.role === 'Admin' || isSuper_(ctx, p); } return o; }) };
};
OPS['web.mailSet'] = function (ctx, req) {
  const lock = LockService.getScriptLock(); try { lock.waitLock(28000); } catch (x) { throw err_('busy', BUSY); }
  try {
    const a = mailWho_(ctx, req); if (a.role !== 'Admin') throw err_('forbidden', 'แก้อีเมลได้เฉพาะ Admin');
    const t = byRef_(ctx, req.ref), M = mailCol_(ctx), email = String(req.email || '').trim(), old = mailOf_(M, t), up = isSuper_(ctx, a.p), self = a.p.idGov ? a.p.idGov === t.idGov : a.p.username === t.username;
    if ((t.role === 'Admin' || isSuper_(ctx, t)) && !up && !self) throw err_('forbidden', 'อีเมลของ Admin แก้ได้เฉพาะเจ้าตัวหรือ Admin หลัก');
    if (!MAIL_RE.test(email) || email.length > 120) throw err_('bad_email', 'รูปแบบอีเมลไม่ถูกต้อง'); if (email === old) throw err_('no_change', 'อีเมลนี้บันทึกไว้อยู่แล้ว');
    const own = db_(ctx).people.filter(function (p) { return p.row !== t.row && mailSq_(p.name) !== mailSq_(t.name) && mailOf_(M, p).toLowerCase() === email.toLowerCase(); })[0]; if (own) throw err_('mail_used', 'อีเมลนี้เป็นของ ' + full_(own) + ' อยู่แล้ว');
    ctx.db.sh.getRange(t.row, M.c + 1).setValue(email); ctx.dbDirty = true; forget_(ctx, t);
    backlog_(ctx, { action: 'CHANGE_EMAIL', event: old ? 'EMAIL_CHANGED' : 'EMAIL_ADDED', p: t, admin: a.p.username, note: (old ? old + ' → ' : '') + email + ' (' + a.web.name + ')' });
    SpreadsheetApp.flush(); try { finishBackup_(ctx); SpreadsheetApp.flush(); } catch (x) { console.error(x && x.stack ? x.stack : String(x)); }
    return { rank: t.rank || '', name: t.name, old: old, now: email };
  } finally { lock.releaseLock(); }
};
OPS['web.mails'] = function (ctx, req) {
  const want = ctx.props.getProperty(MAIL_KEY_PROP); if (!want || !same_(mailHash_(req.key), want)) throw err_('forbidden', 'กุญแจอีเมลไม่ถูกต้อง ให้ Run makeMailKey แล้วใส่ค่าใหม่');
  const M = mailCol_(ctx), code = str_(req.web).toUpperCase(), out = {}, w = webOf_(ctx, code); if (!w) throw err_('no_web', MSG.noWeb);
  (Array.isArray(req.names) ? req.names : []).slice(0, 200).forEach(function (n) { const p = mailByName_(ctx, n), m = p && mailOf_(M, p); if (m) out[n] = m; });
  const adm = db_(ctx).people.filter(function (p) { return p.username && canLogin_(p) && !over_(ctx, p) && webRole_(ctx, p, code) === 'Admin'; }).map(function (p) { return mailOf_(M, p); }).filter(function (m, i, L) { return m && L.indexOf(m) === i; });
  return { people: out, admins: adm };
};
