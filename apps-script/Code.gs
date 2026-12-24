/**
 * บันทึกการประชุม ฝูง.602: ระบบหลังบ้าน (Google Apps Script)
 * ------------------------------------------------------------------
 * ติดตั้งเป็นโปรเจกต์แยก (script.google.com) ด้วยบัญชีที่เป็นเจ้าของชีตและโฟลเดอร์สำรอง ดู SETUP_TH.md
 *
 * - ใครเข้าได้และทำอะไรได้ ตัดสินโดยระบบ Login กลาง (repo eadmin) ทุกคำขอ: หน้าเว็บส่ง "บัตรผ่าน" (pass) มา ที่นี่ถาม web.check
 *   Viewer ดูได้ / Editor เพิ่มและแก้ได้ / Admin ลบ กู้คืน และตั้งค่าได้ การซ่อนปุ่มในหน้าเว็บเป็นแค่ความสะดวก
 * - ข้อมูลอยู่ในชีตที่คนอ่านและแก้เองได้ หาคอลัมน์จากชื่อหัวตาราง และหาแถวจากคอลัมน์ "รหัส" จึงแทรกหรือสลับได้
 * - แท็บ "สั่งการ" เก็บข้อสั่งการของแต่ละประชุม Viewer ดูได้ Editor เพิ่มและแก้ได้ Admin ลบได้
 * - ทุก 15 นาที (tick): ใส่รหัสให้แถวใหม่ที่คนพิมพ์ในชีต ลงผลประชุมอัตโนมัติ ส่งอีเมลเตือน และทำสำเนารายวัน
 */

/* ====================== กรอกในหน้า Apps Script เท่านั้น (ห้าม commit ค่าจริง) ====================== */
const SETUP = {
  sheet: '',          // ลิงก์ชีต "รวมประชุม"
  backupFolder: '',   // ลิงก์โฟลเดอร์สำรองข้อมูล
  loginUrl: '',       // ที่อยู่ระบบหลังบ้านของระบบ Login (ค่าเดียวกับ backendUrl ใน eadmin/docs/assets/config.js)
  mailKey: '',        // รหัสจากฟังก์ชัน makeMailKey ในโปรเจกต์ eadmin (ไฟล์ eadmin-addon/MailAddon.gs)
  // สำเนาไฟล์สรุปประชุม: ไฟล์ที่ลงโฟลเดอร์ from ถูกคัดลอกไป to ภายใน 15 นาที เช่น [{ from: 'ลิงก์โฟลเดอร์ประชุม', to: 'ลิงก์โฟลเดอร์สำรอง' }]
  mirror: [],
  team: [],           // (ครั้งแรกเท่านั้น) รายชื่อประจำ เช่น ['น.ต.สมชาย ใจดี'] เพิ่มทีหลังในหน้าตั้งค่าได้
  ordTo: [],          // ผู้รับอีเมล "มีสั่งการใหม่" และ "สรุปข้อค้าง" นอกจาก Admin เช่น ['น.ต.สมชาย ใจดี'] ใช้จนกว่าจะมีการบันทึกในหน้าตั้งค่า
};

const CFG = {
  WEB_CODE: 'WEB16',  // ต้องตรงกับ webCode ใน config.js และรหัสเว็บในหน้า Admin ของ eadmin
  TZ: 'Asia/Bangkok',
  KEEP: 20,           // สำเนาก่อนการแก้ไขล่าสุด
  DAILY: 30,          // สำเนารายวัน
  CHECK_SEC: 60,      // คำขออ่าน: ถามระบบ Login ซ้ำทุก 60 วินาที การแก้ไขถามใหม่ทุกครั้ง
  HUB: 'https://rtaf602.github.io/app/',
};

const OK = 'เรียบร้อย', WAIT = 'รอประชุม', MOVED = 'เลื่อน', CANCEL = 'ยกเลิก', BASE_ST = [WAIT, OK, MOVED, CANCEL];
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DOW = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
// หัวคอลัมน์: ชื่อแรกคือชื่อที่ใช้ตอนสร้างใหม่ ชื่อถัดไปคือชื่อเก่าที่ยังอ่านได้ (เทียบเฉพาะบรรทัดแรกของหัว)
const COLS = {
  no: ['ลำดับ'], name: ['ชื่อประชุม'], date: ['วันที่ประชุม'], time: ['เวลาเริ่มประชุม'], place: ['สถานที่'], due: ['กำหนดส่งสไลด์'], slide: ['ส่งสไลด์'], sent: ['ส่งสไลด์เมื่อ'],
  res: ['ผลการประชุม'], moved: ['เลื่อนเป็นวันที่'], sum: ['สรุปประชุม', 'สรุประชุม'], got: ['ได้รับสรุปประชุมเมื่อ'], ppl: ['ผู้เข้าประชุม'], note: ['หมายเหตุ'],
  id: ['รหัส'], touch: ['แก้ล่าสุดเมื่อ'], by: ['แก้โดย'], auto: ['ลงผลอัตโนมัติ'], del: ['ลบเมื่อ'],
};
const NEED = ['name', 'date', 'res', 'sum', 'got', 'ppl', 'note'], SYS = ['id', 'touch', 'by', 'auto', 'del'], SLIDE = ['due', 'slide', 'sent'];
const TAB = { moves: 'ประวัติการเลื่อน', cfg: 'ระบบ (ห้ามแก้)', slog: 'ประวัติการตั้งค่า', use: 'ประวัติการใช้งาน', mail: 'อีเมลที่ส่งแล้ว', files: 'ไฟล์ประชุม', fh: 'ประวัติไฟล์', ord: 'สั่งการ', oh: 'ประวัติสั่งการ' };
const HEAD = {
  moves: ['กลุ่ม', 'ชื่อประชุม', 'เลื่อนครั้งที่', 'จากวันที่', 'เวลาเดิม', 'เป็นวันที่', 'เวลาใหม่', 'เหตุผล', 'ผู้บันทึก', 'บันทึกเมื่อ', 'กำหนดส่งสไลด์เดิม', 'กำหนดส่งสไลด์ใหม่', 'รหัส'],
  cfg: ['คีย์', 'ค่า'], slog: ['เมื่อ', 'ผู้แก้', 'รายการ'], use: ['เมื่อ', 'ผู้ใช้', 'สิทธิ์', 'การกระทำ', 'รายการ'], mail: ['เมื่อ', 'เรื่อง', 'คีย์', 'ถึง', 'ผล'],
  files: ['รหัส', 'ชื่อประชุม', 'ชื่อไฟล์', 'ลิงก์', 'สถานะ', 'ผู้ใส่', 'ใส่เมื่อ', 'รหัสฉบับ'],
  fh: ['เมื่อ', 'รหัส', 'ชื่อประชุม', 'การกระทำ', 'ชื่อไฟล์', 'ฉบับที่', 'ผู้ทำ', 'สิทธิ์'],
  oh: ['เมื่อ', 'รหัส', 'การประชุม', 'ข้อ', 'รายการ', 'ผู้ทำ', 'สิทธิ์'],
};

/* =========================== HTTP =========================== */
function doGet() { return json_({ ok: true, app: 'recordmeeting602' }); }
function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = Object.prototype.hasOwnProperty.call(API, req.action) ? API[req.action] : null;
    if (!fn) throw err_('bad_action', 'ไม่รู้จักคำสั่งนี้ ให้โหลดหน้าเว็บใหม่');
    return json_(fn(req, auth_(req.pass, req.action !== 'sync')));
  } catch (x) {
    if (!x || !x.code) { console.error(x && x.stack ? x.stack : String(x)); trouble_('คำขอจากหน้าเว็บทำไม่สำเร็จ', x); }
    return json_({ error: { code: (x && x.code) || 'server', message: x && x.code ? x.message : 'ระบบหลังบ้านมีปัญหา ลองใหม่อีกครั้ง ถ้ายังไม่ได้ให้แจ้ง Admin' } });
  }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function err_(code, message) { const e = new Error(message); e.code = code; return e; }
function need_(ok, message) { if (!ok) throw err_('bad_request', message); }
function admin_(u) { if (u.role !== 'Admin') throw err_('forbidden', 'ทำได้เฉพาะ Admin'); }
function editor_(u) { if (u.role !== 'Admin' && u.role !== 'Editor') throw err_('forbidden', 'บัญชีนี้ดูได้อย่างเดียว'); }

const API = {
  sync: function (r, u) {
    const v = ver_(), out = { ok: true, ver: v, me: me_(u) };
    if (Number(r.ver) !== v) Object.assign(out, view_(load_(), u));
    return out;
  },
  save: function (r, u) {
    editor_(u);
    const res = lock_(function () { return save_(r, u); });
    const ask = !res.conflict && hold_(res);
    return Object.assign({ ok: true, ask: ask, ver: ver_(), me: me_(u), conflict: res.conflict || null, id: res.rec ? res.rec.id : '' }, res.conflict ? {} : view_(load_()));
  },
  // ส่งอีเมลที่รออยู่ของประชุมนี้เลย (Editor ขึ้นไป) t: m = ประชุม, o = สั่งการ
  sendHeld: function (r, u) { editor_(u); const n = heldMails_((r.t === 'o' ? OQ : HQ) + String(r.id || '-')); return Object.assign({ ok: true, n: n, ver: ver_() }, view_(load_())); },
  // สั่งการ: เพิ่มได้หลายข้อในครั้งเดียว
  ordAdd: function (r, u) { editor_(u); return ordDone_(lock_(function () { return ordAdd_(r, u); })); },
  ordSave: function (r, u) { editor_(u); const o = lock_(function () { return ordSave_(r, u); }); return o.conflict ? Object.assign({ ok: true, conflict: o.conflict, ver: ver_() }, view_(load_())) : ordDone_(o); },
  ordDel: function (r, u) { admin_(u); ordMark_(r.id, u, true); return Object.assign({ ok: true, ver: ver_() }, view_(load_())); },
  ordUndel: function (r, u) { admin_(u); const n = ordMark_(r.id, u, false); tellAdmins_('set', { who: u, L: ['[สั่งการ] กู้คืนข้อที่ลบ: ' + n] }); return Object.assign({ ok: true, ver: ver_() }, view_(load_())); },
  ordHist: function (r, u) { editor_(u); const id = String(r.id || ''), sh = book_().getSheetByName(TAB.oh); if (!id || !sh || sh.getLastRow() < 2) return { ok: true, hist: [] }; return { ok: true, hist: sh.getRange(2, 1, sh.getLastRow() - 1, HEAD.oh.length).getValues().filter(function (q) { return String(q[1]) === id; }).reverse().slice(0, 60).map(function (q) { return { at: String(q[0]), what: String(q[4]), who: String(q[5]) }; }) }; },
  del: function (r, u) { admin_(u); return mark_(r.id, u, true); },
  undel: function (r, u) {
    admin_(u); const out = mark_(r.id, u, false);
    tellAdmins_('set', { who: u, L: ['กู้คืนรายการที่ลบ: ' + out.name] }); return out;
  },
  // ข้อมูลสำหรับหน้าตั้งค่า
  admin: function (r, u) {
    admin_(u); const D = load_();
    return { ok: true, deleted: D.recs.filter(function (x) { return x.del; }).map(pub_), backups: backups_(), slog: tail_(TAB.slog, 30), plan: plan_(D), ordDel: ords_(D).filter(function (o) { return o.del; }).map(function (o) { return Object.assign(pubOrd_(o), { name: o.rec.name, when: at_(o.del) }); }).reverse() };
  },
  cfg: function (r, u) {
    admin_(u);
    const L = lock_(function () { return saveCfg_(r, u); });
    if (L.length) tellAdmins_('set', { who: u, L: L });
    return Object.assign({ ok: true, ver: ver_() }, view_(load_()));
  },
  restore: function (r, u) {
    admin_(u); const name = lock_(function () { return restore_(String(r.id || ''), u); });
    tellAdmins_('set', { who: u, L: ['ย้อนข้อมูลจากสำเนา: ' + name] });
    return Object.assign({ ok: true, ver: ver_() }, view_(load_()));
  },
  // คนใน LOGIN DATABASE: ค้นด้วยคำบางส่วน (q) หรือถามด้วยชื่อเต็ม (names) อีเมลส่งให้เฉพาะ Admin (ตรวจที่ eadmin)
  people: function (r, u) {
    editor_(u);
    return { ok: true, people: login_('web.people', { pass: r.pass, web: CFG.WEB_CODE, q: String(r.q || '').slice(0, 60), names: (r.names || []).slice(0, 80) }).people };
  },
  mail: function (r, u) {
    admin_(u);
    const m = login_('web.mailSet', { pass: r.pass, web: CFG.WEB_CODE, ref: r.ref, email: String(r.email || '').trim() });
    log_(u, 'อีเมล', (m.old ? 'แก้ไข' : 'เพิ่ม') + 'อีเมลของ ' + m.rank + m.name);
    const info = { who: u, p: m, now: Date.now() };
    tellAdmins_('mnew', info);
    if (m.old) send_([m.old], compose_('mold', info), 'mold');
    return { ok: true, person: m };
  },
  preview: function (r, u) {
    admin_(u); const D = load_(), cfg = cleanCfg_(r.cfg, D.cfg);
    if (r.ord) return { ok: true, mail: ordSample_(OTOP.some(function (t) { return t[0] === r.k; }) ? r.k : 'odue', D, cfg.ord), plan: ordPlan_(D, cfg.ord).map(function (p) { return { day: p.day, k: p.k, n: p.L.length, names: p.L.map(function (o) { return o.rec.name; }).filter(function (v, i, a) { return a.indexOf(v) === i; }), to: toText_(cfg.ord.ntf[p.k]) }; }) };
    return { ok: true, mail: sample_(String(r.k), D, cfg, u), plan: plan_({ cfg: cfg, recs: D.recs }) };
  },
  // เปิดไฟล์สรุปประชุมผ่านเว็บ (Viewer ขึ้นไป): ไม่ต้องแชร์ใน Drive ส่งเฉพาะไฟล์ของประชุมที่ยังไม่ถูกลบ และอยู่ในโฟลเดอร์ประชุม
  file: function (r, u) {
    const x = load_().recs.filter(function (q) { return q.id && q.id === String(r.id || '') && !q.del; })[0]; if (!x || !(x.link || r.fid)) throw err_('not_found', 'ไม่พบไฟล์ของประชุมนี้ ให้โหลดหน้าใหม่');
    const fid = String(r.fid || ''), e = fid ? x.files.filter(function (q) { return q.id === fid; })[0] : x.main; if (!e) throw err_('not_found', 'ไฟล์นี้ไม่ได้อยู่ในประชุมนี้แล้ว ให้โหลดหน้าใหม่');
    const f = summary_(e.link), n = Number(r.ver) || 0; let b, old = '';
    if (n) { editor_(u); const v = e.vers[n - 1]; if (!v || !v.rev) throw err_('not_found', 'ไม่พบฉบับเก่านี้ ให้โหลดหน้าใหม่'); b = revision_(e.id, v.rev); old = ' ฉบับที่ ' + n; }
    else b = /^application\/vnd\.google-apps\./.test(f.getMimeType()) ? f.getAs('application/pdf') : f.getBlob();
    log_(u, n ? 'เปิดฉบับเก่า' : 'เปิดไฟล์', x.name + ' (' + f.getName() + old + ')');
    return { ok: true, name: f.getName(), mime: n ? f.getMimeType() : b.getContentType(), data: Utilities.base64Encode(b.getBytes()) };
  },
  // อัปไฟล์ (Editor ขึ้นไป): เพิ่ม หรือแทนไฟล์เดิม fid ว่าง = ไฟล์หลัก
  upload: function (r, u) {
    editor_(u); const o = upload_(r, u, r.mode === 'replace'); if (o.got) notify_('got', o.rec, o.cfg);
    return Object.assign({ ok: true, ver: ver_(), got: o.got }, view_(load_()));
  },
  // ประวัติไฟล์ของประชุม (Editor ขึ้นไป) ใหม่ก่อน
  fhist: function (r, u) {
    editor_(u); const id = live_(load_(), r.id).id;
    return { ok: true, hist: tail_(TAB.fh, 5000).filter(function (q) { return String(q[1]) === id; }).slice(0, 100).map(function (q) { return { at: String(q[0]), what: String(q[3]), name: String(q[4]), n: String(q[5]), who: String(q[6]) }; }) };
  },
  // เอาไฟล์ออกจากประชุม (fid ว่าง = ไฟล์หลัก) ไฟล์ยังอยู่ใน Drive  ถ้าเอาไฟล์หลักออก ไฟล์ถัดไปขึ้นมาเป็นไฟล์หลักแทน
  unfile: function (r, u) {
    admin_(u);
    const o = lock_(function () {
      trySync_(String(r.id || '')); const D = load_(), x = live_(D, r.id), fid = String(r.fid || ''), e = fid ? x.files.filter(function (q) { return q.id === fid; })[0] : x.main; if (!e || String(r.cur || '') !== e.id) throw err_('conflict', 'ไฟล์นี้ถูกเปลี่ยนหรือเอาออกไปแล้ว ให้โหลดหน้าใหม่');
      const name = e.name || 'ไฟล์สรุปประชุม'; backup_('เอาไฟล์ออก ' + x.name); if (e.row) fileState_(D, e.row, F_OUT);
      if (!fid) { const next = x.files[0]; if (next) fileState_(D, next.row, F_MAIN); x.link = next ? next.link : ''; x.by = who_(u); writeRec_(D, x, ['link']); }
      dropCells_(D, x); trySync_(x.id); bump_(); fileLog_(u, x, 'เอาออก', name, ''); log_(u, 'เอาไฟล์ออก', x.name + ' (' + name + ')'); return { x: x, name: name, on: D.cfg.ntf.file.on };
    });
    if (o.on) tellAdmins_('fout', { x: o.x, name: o.name, who: u });
    return Object.assign({ ok: true, ver: ver_() }, view_(load_()));
  },
  exported: function (r, u) { editor_(u); log_(u, 'ส่งออก', String(r.file || '').slice(0, 200)); return { ok: true }; },
};

// ไฟล์จากลิงก์ในรายการประชุม: รับเฉพาะไฟล์ที่อยู่ในโฟลเดอร์ประชุม (SETUP.mirror ช่อง from) ลิงก์ไปไฟล์อื่นในบัญชีเจ้าของ เช่น ชีต จึงเปิดหรือแนบไม่ได้
const FILE_MAX = 25 * 1048576;
function summary_(link) {
  const m = /[-\w]{25,}/.exec(String(link || '')), ok = JSON.parse(prop_('MIRROR') || '[]').map(function (q) { return q.from; }); let f = null, inside = false;
  if (m) { try { f = DriveApp.getFileById(m[0]); const p = f.getParents(); while (p.hasNext()) if (ok.indexOf(p.next().getId()) >= 0) inside = true; if (f.isTrashed()) f = null; } catch (e) { f = null; } }
  if (!f) throw err_('file_gone', 'ไม่พบไฟล์นี้ใน Google Drive ให้แจ้ง Admin');
  if (!inside) throw err_('file_outside', 'ไฟล์นี้ไม่ได้อยู่ในโฟลเดอร์ประชุม จึงเปิดผ่านเว็บไม่ได้ ให้แจ้ง Admin');
  if (f.getSize() > FILE_MAX) throw err_('file_big', 'ไฟล์ใหญ่เกิน 25 MB เปิดผ่านเว็บไม่ได้ ให้แจ้ง Admin');
  return f;
}

/* =========================== อัปไฟล์ ===========================
   ไฟล์ลงโฟลเดอร์ประชุมของกลุ่มนั้นในนามเจ้าของสคริปต์ 
   เพิ่ม = ไฟล์ใหม่  แทน = ไฟล์เดิม ชื่อเดิม ลิงก์เดิม เปลี่ยนแค่เนื้อหา ฉบับก่อนหน้าตั้งให้ Google Drive เก็บถาวร (Manage versions)
   แท็บ "ไฟล์ประชุม" จดไฟล์และฉบับทั้งหมด  แท็บ "ประวัติไฟล์" จดว่าใครทำอะไรเมื่อไร (ต่อท้ายอย่างเดียว) */
const F_MAIN = 'ไฟล์หลัก', F_MORE = 'ไฟล์เพิ่มเติม', F_OLD = 'ถูกแทนแล้ว', F_OUT = 'เอาออกแล้ว', UP_MAX = 20 * 1048576, UP_DAY = 60;
function live_(D, id) { const x = D.recs.filter(function (q) { return q.id && q.id === String(id || '') && !q.del; })[0]; if (!x) throw err_('not_found', 'ไม่พบการประชุมนี้ ให้โหลดหน้าใหม่'); return x; }
function fileLog_(u, x, what, name, n) { append_(TAB.fh, HEAD.fh, [at_(Date.now()), x.id, x.name, what, name, n, who_(u), u.role || '']); }
// บริการ Drive (advanced service ใน appsscript.json) ใช้เฉพาะการแทนไฟล์และเปิดฉบับเก่า
function drive_() { if (typeof Drive === 'undefined') throw err_('no_drive', 'ยังไม่ได้เปิดบริการ Drive ให้ Admin วาง appsscript.json ใหม่ แล้ว Deploy'); return Drive; }
function revision_(id, rev) {
  drive_(); const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '/revisions/' + encodeURIComponent(rev) + '?alt=media', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw err_('file_gone', 'เปิดฉบับเก่าจาก Google Drive ไม่ได้ ให้แจ้ง Admin'); return r.getBlob();
}
// เปลี่ยนเนื้อหาไฟล์เดิม คืนรหัสของฉบับก่อนหน้า (ตั้งให้เก็บถาวรก่อนแทนเสมอ ถ้าตั้งไม่ได้จะไม่แทน)
function swap_(e, k, bytes) {
  const f = summary_(e.link), mime = f.getMimeType(), S = drive_(); if (mime !== k[0]) throw err_('bad_request', 'ไฟล์ที่มาแทนต้องเป็นชนิดเดียวกับไฟล์เดิม (' + ({ 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPG' }[mime] || 'ชนิดอื่น') + ') ให้ใช้ "เพิ่มไฟล์ใหม่" แทน');
  const rev = S.Files.get(e.id, { fields: 'headRevisionId' }).headRevisionId; S.Revisions.update({ keepForever: true }, e.id, rev);
  S.Files.update({}, e.id, Utilities.newBlob(bytes, k[0], f.getName()), { keepRevisionForever: true, fields: 'id,headRevisionId' }); return rev;
}
function fileState_(D, row, st) { D.ss.getSheetByName(TAB.files).getRange(row, 5).setValue(st); }
// ชนิดไฟล์ดูจากเนื้อไฟล์ ไม่เชื่อชื่อหรือชนิดที่ส่งมา
function kind_(b) {
  const h = [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return ((b[i] || 0) + 256) % 256; }), is = function (a) { return a.every(function (v, i) { return h[i] === v; }); };
  return is([0x25, 0x50, 0x44, 0x46, 0x2d]) ? ['application/pdf', '.pdf'] : is([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? ['image/png', '.png'] : is([0xff, 0xd8, 0xff]) ? ['image/jpeg', '.jpg'] : null;
}
// โฟลเดอร์ของกลุ่ม: โฟลเดอร์ใน SETUP.mirror (from) ที่ชื่อมีชื่อกลุ่มอยู่ เช่น กลุ่ม "บน.6" กับโฟลเดอร์ "ประชุม บน.6"
function groupFolder_(g) {
  const sq = function (s) { return String(s).replace(/[\s.]/g, ''); }, L = JSON.parse(prop_('MIRROR') || '[]').map(function (m) { return DriveApp.getFolderById(m.from); }).filter(function (f) { return sq(f.getName()).indexOf(sq(g.name)) >= 0; });
  if (L.length !== 1) throw err_('no_folder', 'ยังไม่มีโฟลเดอร์ของกลุ่ม "' + g.name + '" ให้ Admin เพิ่มใน SETUP.mirror แล้ว Run setup'); return L[0];
}
function upload_(r, u, rep) {
  const raw = String(r.data || ''); need_(raw, 'เลือกไฟล์ก่อน'); need_(raw.length <= UP_MAX * 4 / 3 + 8, 'ไฟล์ใหญ่เกิน 20 MB');
  let bytes; try { bytes = Utilities.base64Decode(raw); } catch (e) { throw err_('bad_request', 'อ่านไฟล์ไม่ได้ ลองเลือกไฟล์ใหม่'); }
  const k = kind_(bytes); need_(k, 'รับเฉพาะไฟล์ PDF และรูป (JPG, PNG)');
  const D0 = load_(), x0 = live_(D0, r.id), dir = rep ? null : groupFolder_(D0.cfg.groups.filter(function (g) { return g.id === x0.g; })[0]);
  lock_(function () { const t = today_(), q = JSON.parse(prop_('UPLOADS') || '{}'), n = q.d === t ? q.n : 0; if (n >= UP_DAY) throw err_('too_many', 'วันนี้อัปครบ ' + UP_DAY + ' ไฟล์แล้ว ลองใหม่พรุ่งนี้'); setProp_('UPLOADS', JSON.stringify({ d: t, n: n + 1 })); });
  // ชื่อไฟล์ตามที่คนอัปใส่ ตัดเฉพาะอักขระควบคุม และเติมนามสกุลให้ตรงกับชนิดไฟล์ถ้าไม่มี
  let name = String(r.name || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180) || 'ไฟล์ประชุม';
  if (!(k[1] === '.jpg' ? /\.jpe?g$/i : new RegExp('\\' + k[1] + '$', 'i')).test(name)) name += k[1];
  let made = null, out = null;
  try {
    lock_(function () {
      const D = load_(), x = live_(D, r.id), fid = String(r.fid || ''), e = rep ? (fid ? x.files.filter(function (q) { return q.id === fid; })[0] : x.main) : null, main = rep ? !fid : !x.link;
      if (rep && (!e || Number(r.n) !== e.vers.length + 1 || String(r.cur || '') !== e.id)) throw err_('conflict', 'มีคนเปลี่ยนไฟล์นี้ไปแล้ว ให้โหลดหน้าใหม่แล้วดูฉบับล่าสุดก่อน');
      backup_((rep ? 'แทนไฟล์ ' : 'เพิ่มไฟล์ ') + x.name); if (!D.ss.getSheetByName(TAB.files)) makeTab_(D.ss, TAB.files, HEAD.files);
      let got = false; const now = at_(Date.now()), me = who_(u);
      if (rep) {
        const rev = swap_(e, k, bytes); name = e.name || DriveApp.getFileById(e.id).getName();
        append_(TAB.files, HEAD.files, [x.id, x.name, name, e.link, F_OLD, e.who, e.at, rev]);
        if (e.row) D.ss.getSheetByName(TAB.files).getRange(e.row, 6, 1, 2).setNumberFormat('@').setValues([[text_(me), now]]); else append_(TAB.files, HEAD.files, [x.id, x.name, name, e.link, F_MAIN, me, now, '']);
      } else {
        made = dir.createFile(Utilities.newBlob(bytes, k[0], name)); const link = 'https://drive.google.com/file/d/' + made.getId() + '/view';
        append_(TAB.files, HEAD.files, [x.id, x.name, name, link, main ? F_MAIN : F_MORE, me, now, '']);
        // ไฟล์แรกของประชุมที่ผ่านมาแล้ว = ได้รับสรุปแล้ว  ไม่แตะ touch เพื่อให้การลงผลอัตโนมัติยังทำงาน
        got = main && x.sum !== 'got' && x.res !== CANCEL && when_(x) <= today_();
        if (main) { x.link = link; x.by = me; if (got) { x.sum = 'got'; x.got = today_(); } writeRec_(D, x, got ? ['link', 'sum', 'got'] : ['link']); }
      }
      made = null; trySync_(x.id);
      if (!got && D.cfg.ntf.file.on) queue_(x.id, { name: name, rep: rep ? 1 : 0, who: me, at: Date.now() });
      out = { rec: x, cfg: D.cfg, got: got };
      bump_(); fileLog_(u, x, rep ? 'แทนไฟล์' : 'เพิ่มไฟล์', name, rep ? e.vers.length + 2 : 1); log_(u, rep ? 'แทนไฟล์' : 'เพิ่มไฟล์', x.name + ' (' + name + ')');
    });
  } catch (e) { if (made) { try { made.setTrashed(true); } catch (z) { /* เหลือไฟล์ไว้ใน Drive */ } } throw e; }
  return out;
}
// รออีเมลเรื่องไฟล์: เก็บไว้ก่อน แล้วส่งรวมประชุมละฉบับตอน tick (ไม่เกิน 15 นาที)
const FQ = 'FQ:';
function queue_(id, ev) {
  try { const q = JSON.parse(prop_(FQ + id) || '{"n":0,"L":[]}'); q.n++; ev.name = ev.name.slice(0, 100); if (q.L.length < 8) q.L.push(ev); setProp_(FQ + id, JSON.stringify(q)); } catch (e) { console.error(String(e)); }
}
function fileMails_() {
  const P = PropertiesService.getScriptProperties(), all = lock_(function () { const o = P.getProperties(), out = {}; Object.keys(o).forEach(function (k) { if (k.indexOf(FQ) === 0) { out[k.slice(FQ.length)] = JSON.parse(o[k]); P.deleteProperty(k); } }); return out; }), ids = Object.keys(all);
  if (!ids.length) return; const D = load_();
  ids.forEach(function (id) { const x = D.recs.filter(function (q) { return q.id === id && !q.del; })[0]; if (x) notify_('file', x, D.cfg, all[id]); });
}

/* =========================== ผู้ใช้ (ระบบ Login กลาง) =========================== */
function me_(u) { return { rank: u.rank, name: u.name, role: u.role }; }
function who_(u) { return (u.rank || '') + u.name; }
function login_(op, body) {
  const url = prop_('LOGIN_URL'); if (!url) throw err_('not_ready', 'ยังไม่ได้ตั้งค่าระบบหลังบ้าน (Run setup)');
  let j;
  try { j = JSON.parse(UrlFetchApp.fetch(url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(Object.assign({ v: 1, op: op }, body)), muteHttpExceptions: true }).getContentText()); }
  catch (e) { throw err_('busy', 'ติดต่อระบบ Login กลางไม่ได้ ลองใหม่อีกครั้ง'); }
  if (!j || !j.ok) {
    const x = (j && j.error) || {};
    if (x.code === 'bad_request' && /^web\.(people|mailSet|mails)$/.test(op)) throw err_('no_addon', 'ระบบ Login กลางยังไม่มีส่วนอีเมล ให้ Admin ติดตั้งไฟล์ MailAddon.gs');
    throw err_(x.code || 'auth', x.message || 'ยังไม่ได้เข้าสู่ระบบ');
  }
  return j;
}
function auth_(pass, fresh) {
  pass = String(pass || ''); if (!pass || pass.length > 4000) throw err_('auth', 'ยังไม่ได้เข้าสู่ระบบ');
  const cache = CacheService.getScriptCache(), key = 'p:' + Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pass));
  if (!fresh) { const hit = cache.get(key); if (hit) return JSON.parse(hit); }
  const r = login_('web.check', { pass: pass, web: CFG.WEB_CODE }), u = { rank: r.user.rank || '', name: r.user.name || '', user: r.user.username, role: r.role };
  if (['Admin', 'Editor', 'Viewer'].indexOf(u.role) < 0) throw err_('no_web', 'บัญชีนี้ไม่มีสิทธิ์ใช้งานเว็บนี้ ให้ติดต่อ Admin');
  cache.put(key, JSON.stringify(u), CFG.CHECK_SEC);
  return u;
}

/* =========================== วันและเวลา =========================== */
const pad_ = function (n) { return ('0' + n).slice(-2); };
function iso_(d) { return Utilities.formatDate(d, CFG.TZ, 'yyyy-MM-dd'); }
function today_() { return iso_(new Date()); }
function utc_(s) { const a = s.split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1, a[2])); }
function addDays_(s, n) { const d = utc_(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function be2_(s) { return pad_((Number(s.slice(0, 4)) + 543) % 100); }
function th_(s) { const d = utc_(s); return DOW[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + be2_(s); }
function at_(ms) { const d = new Date(ms); return th_(iso_(d)) + ' ' + Utilities.formatDate(d, CFG.TZ, 'HH:mm') + ' น.'; }
function stamp_() { const d = new Date(), s = iso_(d); return be2_(s) + s.slice(5, 7) + s.slice(8) + ' ' + Utilities.formatDate(d, CFG.TZ, 'HHmm') + 'TH-LT'; }
function isIso_(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && utc_(s).toISOString().slice(0, 10) === s; }
// วันที่ในช่องของชีต: วันที่จริง หรือข้อความแบบไทย เช่น "จันทร์ 28 ธ.ค.69"
function readDate_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : iso_(v);
  const m = /(\d{1,2})\s*(ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.)\s*(\d{2,4})/.exec(String(v || ''));
  if (!m) return '';
  let y = Number(m[3]); if (y < 100) y += 2500; y -= 543;
  const s = y + '-' + pad_(MON.indexOf(m[2]) + 1) + '-' + pad_(m[1]);
  return isIso_(s) ? s : '';
}
function readTime_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, CFG.TZ, 'HH:mm');
  const m = /(\d{1,2})[:.](\d{2})/.exec(String(v || '')); return m && +m[1] < 24 && +m[2] < 60 ? pad_(m[1]) + ':' + m[2] : '';
}
function when_(x) { return x.moves.length ? x.moves[x.moves.length - 1].to : x.date; }

/* =========================== คน: ยศแยกจากชื่อ =========================== */
const RANKS = 'พล.อ.อ. พล.อ.ท. พล.อ.ต. น.อ. น.ท. น.ต. ร.อ. ร.ท. ร.ต. พ.อ.อ. พ.อ.ท. พ.อ.ต. จ.อ. จ.ท. จ.ต.'.split(' ').reduce(function (a, r) { return a.concat(r + 'หญิง', r); }, []).concat('นาย', 'นาง', 'น.ส.').sort(function (a, b) { return b.length - a.length; });
function person_(t) { t = String(t || '').trim().replace(/\s+/g, ' '); const r = RANKS.filter(function (k) { return t.indexOf(k) === 0; })[0]; return r ? { r: r, n: t.slice(r.length).trim() } : { r: '', n: t }; }
function people_(t) { return String(t || '').split(/[\n,]+/).map(person_).filter(function (p) { return p.n; }); }

/* =========================== อ่านชีต =========================== */
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, String(v)); }
function book_() { const id = prop_('SHEET_ID'); if (!id) throw err_('not_ready', 'ยังไม่ได้ตั้งค่าระบบหลังบ้าน (Run setup)'); return SpreadsheetApp.openById(id); }
function ver_() { return Number(prop_('VER') || 1); }
function bump_() { setProp_('VER', ver_() + 1); }
function head_(v) { return String(v || '').split('\n')[0].replace(/\s+/g, ''); }
function cols_(row) { const c = {}; Object.keys(COLS).forEach(function (k) { const names = COLS[k].map(head_); for (let i = 0; i < row.length; i++) if (names.indexOf(head_(row[i])) >= 0) { c[k] = i; break; } }); c.files = []; row.forEach(function (h, i) { const m = /^ไฟล์ที่(\d+)$/.exec(head_(h)); if (m && +m[1] > 0) c.files[+m[1] - 1] = i; }); if (Array.from(c.files).some(function (i) { return i === undefined; })) c.files = []; return c; }
function readCfg_(ss) {
  const sh = ss.getSheetByName(TAB.cfg), row = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().filter(function (r) { return r[0] === 'cfg'; })[0] : null;
  if (!row) throw err_('not_ready', 'ไม่พบการตั้งค่าในแท็บ "' + TAB.cfg + '" ให้ Run setup');
  const cfg = JSON.parse(row[1]), first = firstNtf_(); TOPICS.forEach(function (t) { if (!cfg.ntf[t[0]]) cfg.ntf[t[0]] = first[t[0]]; });      // เรื่องแจ้งเตือนที่เพิ่มภายหลัง
  if (cfg.wait === undefined) cfg.wait = 2; if (!cfg.ord) cfg.ord = firstOrd_();
  return cfg;
}
function writeCfg_(ss, cfg) { ss.getSheetByName(TAB.cfg).getRange(2, 1, 1, 2).setValues([['cfg', JSON.stringify(cfg)]]); }
function load_() {
  const ss = book_(), cfg = readCfg_(ss), D = { ss: ss, cfg: cfg, recs: [], tabs: {} }, mv = {};
  const ms = ss.getSheetByName(TAB.moves), mr = ms && ms.getLastRow() > 1 ? ms.getRange(2, 1, ms.getLastRow() - 1, HEAD.moves.length).getValues() : [];
  mr.forEach(function (r) { const id = String(r[12] || ''); if (!id || !readDate_(r[5])) return; (mv[id] = mv[id] || []).push({ n: Number(r[2]) || 0, t0: readTime_(r[4]), to: readDate_(r[5]), time: readTime_(r[6]), why: String(r[7] || ''), who: String(r[8] || ''), at: String(r[9] || ''), due0: readDate_(r[10]), due1: readDate_(r[11]) }); });
  Object.keys(mv).forEach(function (k) { mv[k].sort(function (a, b) { return a.n - b.n; }); });
  const fs = ss.getSheetByName(TAB.files), fr = fs && fs.getLastRow() > 1 ? fs.getRange(2, 1, fs.getLastRow() - 1, HEAD.files.length).getValues() : [], fl = {};
  fr.forEach(function (r, i) { const id = String(r[0] || ''), m = /[-\w]{25,}/.exec(String(r[3] || '')); if (id && m && [F_MAIN, F_MORE, F_OLD].indexOf(r[4]) >= 0) (fl[id] = fl[id] || []).push({ id: m[0], name: String(r[2] || ''), link: String(r[3]), who: String(r[5] || ''), at: String(r[6] || ''), rev: String(r[7] || ''), st: r[4], row: i + 2 }); });
  cfg.groups.forEach(function (g) {
    const sh = ss.getSheetByName(g.id); if (!sh) throw err_('sheet_broken', 'ไม่พบแท็บ "' + g.id + '" ในชีต ให้แจ้ง Admin');
    const rng = sh.getDataRange(), v = rng.getValues(), c = cols_(v[0] || []);
    const miss = NEED.concat(SYS, g.sl ? SLIDE : []).filter(function (k) { return c[k] === undefined; });
    if (miss.length) throw err_('sheet_broken', 'แท็บ "' + g.id + '" ไม่มีหัวตาราง: ' + miss.map(function (k) { return COLS[k][0]; }).join(', ') + ' ให้แจ้ง Admin');
    const links = v.length > 1 ? sh.getRange(1, c.name + 1, v.length, 1).getRichTextValues() : [], F = c.files, f0 = Math.min.apply(null, F), rich = v.length > 1 && F.length ? sh.getRange(1, f0 + 1, v.length, Math.max.apply(null, F) - f0 + 1).getRichTextValues() : [];
    const urlAt = function (i, k) { const q = rich[i] && rich[i][F[k] - f0], t = String(v[i][F[k]] || '').trim(); return (q && q.getLinkUrl()) || (/^https:\/\/\S+$/.test(t) ? t : ''); };
    D.tabs[g.id] = { sh: sh, c: c, n: v.length };
    for (let i = 1; i < v.length; i++) {
      const r = v[i], name = String(r[c.name] || '').trim(); if (!name) continue;
      const get = function (k) { return c[k] === undefined ? '' : r[c[k]]; }, id = String(get('id') || ''), sl = String(get('slide') || '').trim();
      const x = { id: id, g: g.id, name: name, date: readDate_(get('date')), time: readTime_(get('time')), place: String(get('place') || '').trim(), res: String(get('res') || '').trim() || WAIT,
        due: g.sl ? readDate_(get('due')) : '', slide: g.sl ? (sl === OK ? OK : 'wait') : '', sent: g.sl ? readDate_(get('sent')) : '', sum: /^ได้รับ/.test(String(get('sum')).trim()) ? 'got' : 'wait', got: readDate_(get('got')),
        ppl: people_(get('ppl')), note: String(get('note') || '').trim(), link: (F.length && urlAt(i, 0)) || (links[i] && links[i][0] && links[i][0].getLinkUrl()) || '', cells: F.map(function (q, k) { return { url: urlAt(i, k), text: String(r[q] || '') }; }), nameLink: !!(links[i] && links[i][0] && links[i][0].getLinkUrl()),
        touch: Number(get('touch')) || 0, by: String(get('by') || ''), auto: Number(get('auto')) || 0, del: Number(get('del')) || 0, row: i + 1, movedCell: readDate_(get('moved')) };
      x.moves = (mv[id] || []).map(function (m) { return { to: m.to, time: m.time, why: m.why, who: m.who, at: m.at, due0: m.due0, due1: m.due1 }; }); x.t0 = mv[id] ? mv[id][0].t0 : '';
      const own = fl[id] || [], cur = function (st) { return own.filter(function (q) { return q.st === st; }); }, vers = function (fid) { return cur(F_OLD).filter(function (q) { return q.id === fid; }); };      // vers: ฉบับเก่า เรียงจากฉบับที่ 1
      x.main = cur(F_MAIN).filter(function (q) { return x.link.indexOf(q.id) >= 0; })[0] || null; if (x.main) x.main.vers = vers(x.main.id); else if (x.link) { const m = /[-\w]{25,}/.exec(x.link); const nm = x.cells.length && x.cells[0].url === x.link ? x.cells[0].text : ''; x.main = { id: m ? m[0] : '', name: nm === 'เปิดไฟล์' || /^https:/.test(nm) ? '' : nm, link: x.link, who: '', at: '', row: 0, vers: m ? vers(m[0]) : [] }; }
      x.files = cur(F_MORE).filter(function (q) { return !x.main || q.id !== x.main.id; }); x.files.forEach(function (q) { q.vers = vers(q.id); });
      D.recs.push(x);
    }
  });
  return D;
}
function pubFile_(q) { return { id: q.id, name: q.name, who: q.who, at: q.at, n: q.vers.length + 1, old: q.vers.map(function (v, i) { return { n: i + 1, who: v.who, at: v.at }; }).reverse() }; }
function pub_(x) { const o = Object.assign({}, x); delete o.row; delete o.movedCell; delete o.cells; delete o.nameLink; o.main = x.main ? pubFile_(x.main) : null; o.files = x.files.map(pubFile_); return o; }
// ฉบับเก่าของไฟล์ส่งให้เฉพาะ Editor ขึ้นไป (คำสั่งอื่นที่เรียกโดยไม่ส่ง u ผ่าน editor_ หรือ admin_ มาแล้ว)
function view_(D, u) { const see = !u || u.role === 'Admin' || u.role === 'Editor'; return { recs: D.recs.filter(function (x) { return !x.del && x.id && x.date; }).map(function (x) { const o = pub_(x); if (!see) { if (o.main) o.main.old = []; o.files.forEach(function (f) { f.old = []; }); } return o; }), cfg: D.cfg, orders: liveOrds_(D).map(pubOrd_), held: see ? held_(D) : [] }; }

/* =========================== เขียนชีต =========================== */
function lock_(fn) { const l = LockService.getScriptLock(); if (!l.tryLock(28000)) throw err_('busy', 'มีคนกำลังบันทึกอยู่ ลองใหม่อีกครั้ง'); try { const out = fn(); SpreadsheetApp.flush(); return out; } finally { l.releaseLock(); } }
function text_(v) { v = String(v === null || v === undefined ? '' : v); return v.charAt(0) === '=' ? "'" + v : v; }      // ข้อความที่ขึ้นต้นด้วย = ต้องไม่กลายเป็นสูตร
function setText_(cell, v) { cell.setNumberFormat('@').setValue(text_(v)); }
function setDate_(cell, s) { if (!s) { cell.setValue(''); return; } cell.setNumberFormat('dddd d mmm"' + be2_(s) + '"').setValue(Utilities.parseDate(s + ' 12:00', CFG.TZ, 'yyyy-MM-dd HH:mm')); }
const KEYS = ['name', 'g', 'date', 'time', 'place', 'res', 'moves', 'due', 'slide', 'sent', 'sum', 'got', 'ppl', 'link', 'note'];
function eq_(a, b) { const n = function (v) { return JSON.stringify(v === null || v === undefined ? '' : v); }; return n(a) === n(b); }
function core_(k, v) { return k === 'moves' ? (v || []).map(function (m) { return [m.to, m.time || '', m.why || '', m.due0 || '', m.due1 || '']; }) : k === 'ppl' ? (v || []).map(function (p) { return [p.r || '', p.n]; }) : v; }
function changed_(a, b) { return KEYS.filter(function (k) { return !eq_(core_(k, a[k]), core_(k, b[k])); }); }
function writeRec_(D, x, keys) {
  const T = D.tabs[x.g], c = T.c, cell = function (k) { return T.sh.getRange(x.row, c[k] + 1); }, on = function (k) { return keys.indexOf(k) >= 0 && c[k] !== undefined; };
  if (on('name') || keys.indexOf('link') >= 0) { const F = c.files.length, b = SpreadsheetApp.newRichTextValue().setText(x.name); if (x.link && !F) b.setLinkUrl(x.link); cell('name').setRichTextValue(b.build()); if (F) putLink_(T.sh.getRange(x.row, c.files[0] + 1), x.link ? { url: x.link, text: (x.main && x.link.indexOf(x.main.id) >= 0 && x.main.name) || 'เปิดไฟล์' } : null); }
  if (on('date')) setDate_(cell('date'), x.date);
  if (on('time')) setText_(cell('time'), x.time ? x.time + ' น.' : '');
  if (on('place')) setText_(cell('place'), x.place);
  if (on('due')) setText_(cell('due'), x.due ? th_(x.due) : '');
  if (on('slide')) cell('slide').setValue(x.slide === OK ? OK : 'ยังไม่ส่ง');
  if (on('sent')) setText_(cell('sent'), x.sent ? th_(x.sent) : '');
  if (on('res')) cell('res').setValue(x.res);
  if (keys.indexOf('moves') >= 0 && c.moved !== undefined) setDate_(cell('moved'), x.moves.length ? when_(x) : '');
  if (on('sum')) cell('sum').setValue(x.sum === 'got' ? 'ได้รับเรียบร้อย' : 'ยังไม่ได้รับ');
  if (on('got')) setText_(cell('got'), x.got ? th_(x.got) : '');
  if (on('ppl')) setText_(cell('ppl'), x.ppl.map(function (p) { return (p.r || '') + p.n; }).join('\n'));
  if (on('note')) setText_(cell('note'), x.note);
  SYS.forEach(function (k) { setText_(cell(k), x[k] || ''); });
}
/* ช่อง "ไฟล์ที่ 1..n" ในชีต: ช่องที่ 1 คือไฟล์หลัก ช่องถัดไปคือไฟล์เพิ่มเติมจากแท็บ "ไฟล์ประชุม"  คนวางลิงก์ในช่องว่างเองได้ ระบบรับเข้ารายการให้ */
const FILE_COLS = 5;
function putLink_(cell, f) { if (!f) { cell.setValue(''); return; } cell.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(f.text).setLinkUrl(f.url).build()); }
// ล้างช่องไฟล์ก่อนเขียนใหม่ ไม่อย่างนั้นไฟล์ที่เพิ่งเอาออกจะถูกนับเป็นลิงก์ที่คนวางเอง
function dropCells_(D, x) { const T = D.tabs[x.g]; T.c.files.slice(1).forEach(function (i) { T.sh.getRange(x.row, i + 1).setValue(''); }); }
function addFileCols_(T, n) {
  const have = T.c.files.length; if (have >= n) return; const at = have ? T.c.files[have - 1] : T.c.note; T.sh.insertColumnsAfter(at + 1, n - have);
  for (let i = have; i < n; i++) T.sh.getRange(1, at + 2 + i - have).setValue('ไฟล์ที่ ' + (i + 1) + '\n(กดเพื่อเปิด)');
  T.sh.setColumnWidths(at + 2, n - have, 170); if (!have) T.sh.getRange(1, T.c.name + 1).setValue(COLS.name[0]);
}
function fileName_(link) { const m = /[-\w]{25,}/.exec(link); try { return DriveApp.getFileById(m[0]).getName(); } catch (e) { return 'เปิดไฟล์'; } }
// ให้ช่องไฟล์ในชีตตรงกับรายการไฟล์ ids ว่าง = ทุกประชุม  คืนจำนวนที่แก้
function syncFiles_(ids) {
  let D = load_(), n = 0; const want = function (x) { return !x.del && x.id && (!ids || ids.indexOf(x.id) >= 0); };
  D.recs.filter(want).forEach(function (x) {
    const known = x.files.map(function (f) { return f.id; }).concat(x.main ? [x.main.id] : []);
    x.cells.slice(1).forEach(function (q) { const m = /[-\w]{25,}/.exec(q.url); if (!m || known.indexOf(m[0]) >= 0) return; known.push(m[0]); if (!D.ss.getSheetByName(TAB.files)) makeTab_(D.ss, TAB.files, HEAD.files);
      let name = q.text; if (!name || /^https:/.test(name)) name = fileName_(q.url);
      append_(TAB.files, HEAD.files, [x.id, x.name, name, q.url, x.link ? F_MORE : F_MAIN, 'ใส่ในชีต', at_(Date.now()), '']); fileLog_({ rank: '', name: 'ใส่ในชีต' }, x, 'ใส่ลิงก์', name, ''); if (!x.link) { x.link = q.url; putLink_(D.tabs[x.g].sh.getRange(x.row, D.tabs[x.g].c.files[0] + 1), { url: q.url, text: name }); } n++; });
  });
  if (n) { SpreadsheetApp.flush(); D = load_(); }
  let grew = false; Object.keys(D.tabs).forEach(function (g) { const T = D.tabs[g], most = D.recs.reduce(function (m, x) { return x.g === g && !x.del ? Math.max(m, (x.link ? 1 : 0) + x.files.length) : m; }, FILE_COLS); if (T.c.files.length < most) { addFileCols_(T, most); grew = true; } });
  if (grew) { n++; SpreadsheetApp.flush(); D = load_(); }
  D.recs.filter(want).forEach(function (x) {
    const T = D.tabs[x.g], L = (x.link ? [{ url: x.link, text: (x.main && x.main.name) || fileName_(x.link) }] : []).concat(x.files.map(function (f) { return { url: f.link, text: f.name || fileName_(f.link) }; }));
    x.cells.forEach(function (q, k) { const f = L[k]; if (f ? q.url === f.url && q.text === f.text : !q.url && !q.text) return; putLink_(T.sh.getRange(x.row, T.c.files[k] + 1), f); n++; });
    if (x.nameLink) { T.sh.getRange(x.row, T.c.name + 1).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(x.name).setLinkUrl(null).build()); n++; }
  });
  SpreadsheetApp.flush(); return n;
}
// ช่องในชีตเป็นแค่ตัวช่วยเปิดไฟล์: ถ้าเขียนไม่สำเร็จ งานหลักยังสำเร็จ และรอบทุก 15 นาทีจะเขียนให้ใหม่
function trySync_(id) { try { SpreadsheetApp.flush(); syncFiles_([id]); } catch (e) { trouble_('เขียนช่องไฟล์ในชีตไม่สำเร็จ', e); } }
function newRow_(D, g) {
  const T = D.tabs[g], sh = T.sh, names = sh.getRange(1, T.c.name + 1, T.n, 1).getValues(); let last = 1;
  names.forEach(function (r, i) { if (String(r[0]).trim()) last = i + 1; });
  const row = last + 1, w = sh.getLastColumn(); if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 50);
  if (last > 1 && !sh.getRange(row, T.c.res + 1).getDataValidation()) { const from = sh.getRange(last, 1, 1, w), to = sh.getRange(row, 1, 1, w); from.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false); from.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false); }
  if (T.c.no !== undefined) { const no = sh.getRange(1, T.c.no + 1, T.n, 1).getValues().reduce(function (m, r) { return Math.max(m, Number(r[0]) || 0); }, 0); sh.getRange(row, T.c.no + 1).setValue(no + 1); }
  T.n = Math.max(T.n, row); return row;
}
function writeMoves_(D, x) {
  const sh = D.ss.getSheetByName(TAB.moves), n = sh.getLastRow();
  if (n > 1) { const ids = sh.getRange(2, 13, n - 1, 1).getValues(); for (let i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === x.id) sh.deleteRow(i + 2); }
  if (!x.moves.length) return;
  const g = D.cfg.groups.filter(function (q) { return q.id === x.g; })[0];
  const rows = x.moves.map(function (m, i) { const p = i ? x.moves[i - 1] : { to: x.date, time: x.t0 }; return [g.name, x.name, i + 1, th_(p.to), p.time ? p.time + ' น.' : '', th_(m.to), m.time ? m.time + ' น.' : '', m.why || '', m.who || '', m.at || '', m.due0 ? th_(m.due0) : '', m.due1 ? th_(m.due1) : '', x.id].map(text_); });
  sh.getRange(room_(sh, rows.length), 1, rows.length, HEAD.moves.length).setNumberFormat('@').setValues(rows);
}
function newId_() { return 'M' + stamp_().slice(0, 6) + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 8); }
// แถวว่างต่อท้ายของแท็บ ขยายแท็บเองเมื่อเต็ม (แท็บใหม่ของ Google มี 1,000 แถว)
function room_(sh, n) { const at = sh.getLastRow() + 1, more = at + n - 1 - sh.getMaxRows(); if (more > 0) sh.insertRowsAfter(sh.getMaxRows(), more + 200); return at; }
function append_(tab, head, row) { const ss = book_(); const sh = ss.getSheetByName(tab) || makeTab_(ss, tab, head); sh.getRange(room_(sh, 1), 1, 1, row.length).setNumberFormat('@').setValues([row.map(text_)]); }
function log_(u, what, item) { append_(TAB.use, HEAD.use, [at_(Date.now()), who_(u), u.role || '', what, item]); }
function tail_(tab, n) { const sh = book_().getSheetByName(tab), l = sh ? sh.getLastRow() : 0; if (l < 2) return []; const k = Math.min(n, l - 1); return sh.getRange(l - k + 1, 1, k, sh.getLastColumn()).getValues().reverse(); }

function clean_(D, n, cur, u) {
  const s = function (v, m) { return String(v === null || v === undefined ? '' : v).trim().slice(0, m); }, d = function (v, l) { v = v || ''; need_(!v || isIso_(v), l + ' ไม่ถูกต้อง'); return v; };
  const g = D.cfg.groups.filter(function (q) { return q.id === n.g; })[0]; need_(g, 'ไม่พบกลุ่มประชุมนี้ ให้โหลดหน้าใหม่');
  const x = { g: g.id, name: s(n.name, 300), date: d(n.date, 'วันที่ประชุม'), time: s(n.time, 5), place: s(n.place, 200), res: s(n.res, 60), due: d(n.due, 'กำหนดส่งสไลด์'), slide: n.slide === OK ? OK : 'wait', sent: d(n.sent, 'วันที่ส่งสไลด์'), sum: n.sum === 'got' ? 'got' : 'wait', got: d(n.got, 'วันที่ได้รับสรุป'), note: s(n.note, 2000), link: s(n.link, 600) };
  need_(x.name, 'ใส่ชื่อประชุมก่อน'); need_(x.date, 'เลือกวันที่ประชุมให้ครบ'); need_(!x.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time), 'เวลาเริ่มประชุมไม่ถูกต้อง');
  need_(D.cfg.st.indexOf(x.res) >= 0 || (cur && cur.res === x.res), 'ผลการประชุมนี้ไม่อยู่ในตัวเลือก ให้โหลดหน้าใหม่'); need_(!x.link || /^https:\/\/[^\s"<>]+$/i.test(x.link), 'ลิงก์ไฟล์ต้องขึ้นต้นด้วย https://');
  x.ppl = (Array.isArray(n.ppl) ? n.ppl : []).slice(0, 60).map(function (p) { return { r: s(p && p.r, 20), n: s(p && p.n, 120).replace(/[\n,]+/g, ' ') }; }).filter(function (p) { return p.n; });
  const old = cur ? cur.moves : [], mv = (Array.isArray(n.moves) ? n.moves : []).slice(0, 60);
  x.moves = mv.map(function (m, i) { const o = old[i]; if (o && eq_(core_('moves', [o]), core_('moves', [m]))) return o; need_(isIso_(m.to), 'วันที่เลื่อนไม่ถูกต้อง'); return { to: m.to, time: s(m.time, 5), why: s(m.why, 300), who: who_(u), at: at_(Date.now()), due0: d(m.due0, 'กำหนดส่งสไลด์เดิม'), due1: d(m.due1, 'กำหนดส่งสไลด์ใหม่') }; });
  need_(x.res !== MOVED || x.moves.length, 'เลือกวันที่ที่เลื่อนไป');
  x.t0 = cur && cur.moves.length ? cur.t0 : cur ? cur.time : '';
  if (!g.sl) { x.due = ''; x.slide = ''; x.sent = ''; } if (x.slide !== OK) x.sent = ''; if (x.sum !== 'got') x.got = '';
  const t = today_(); need_(!x.got || x.got <= t || (cur && cur.got === x.got), 'วันที่ได้รับสรุปยังมาไม่ถึง'); need_(!x.got || x.got >= when_(x) || (cur && cur.got === x.got), 'วันที่ได้รับสรุปต้องไม่ก่อนวันประชุม'); need_(!x.sent || x.sent <= t, 'วันที่ส่งสไลด์ยังมาไม่ถึง');
  return x;
}
function save_(r, u) {
  const D = load_(), id = String(r.id || ''), cur = id ? D.recs.filter(function (x) { return x.id === id; })[0] : null;
  if (id && (!cur || cur.del)) return { conflict: { id: id, del: 1 } };
  if (cur && changed_(r.was || {}, cur).length) return { conflict: pub_(cur) };                  // มีคนแก้หลังจากที่หน้านี้เปิด: ให้คนเลือกก่อน
  const x = clean_(D, r.now || {}, cur, u), ch = cur ? changed_(cur, x) : KEYS.slice();
  if (cur && !ch.length) return { rec: cur, cfg: D.cfg };
  if (cur && cur.link && u.role !== 'Admin') need_(x.link === cur.link, 'ลบหรือเปลี่ยนไฟล์ที่ใส่ไว้แล้ว ทำได้เฉพาะ Admin');
  const moved = x.moves.length > (cur ? cur.moves.length : 0), what = (moved ? 'เลื่อน ' : cur ? 'แก้ไข ' : 'เพิ่ม ') + x.name;
  backup_(what);
  x.id = id || newId_(); x.touch = Date.now(); x.by = who_(u); x.auto = 0; x.del = 0;
  let keys = ch;
  if (cur && cur.g === x.g) x.row = cur.row; else { if (cur) { D.tabs[cur.g].sh.deleteRow(cur.row); } x.row = newRow_(D, x.g); keys = KEYS.slice(); }
  writeRec_(D, x, keys);
  if (ch.indexOf('moves') >= 0 || (cur && x.moves.length && (ch.indexOf('name') >= 0 || ch.indexOf('date') >= 0 || ch.indexOf('g') >= 0))) writeMoves_(D, x);
  if (ch.indexOf('link') >= 0 || ch.indexOf('g') >= 0) trySync_(x.id);
  if ((cur ? cur.link : '') !== x.link) fileLog_(u, x, !x.link ? 'เอาลิงก์ออก' : cur && cur.link ? 'เปลี่ยนลิงก์' : 'ใส่ลิงก์', x.link || (cur && cur.main && cur.main.name) || (cur ? cur.link : ''), '');
  bump_(); log_(u, moved ? 'เลื่อน' : cur ? 'แก้ไข' : 'เพิ่ม', x.name + (cur ? ' (' + ch.map(function (k) { return k === 'moves' ? 'การเลื่อน' : k === 'g' ? 'กลุ่ม' : k === 'link' ? 'ไฟล์' : COLS[k][0]; }).join(', ') + ')' : ''));
  const ev = moved || (cur && ((cur.time && ch.indexOf('time') >= 0) || (cur.place && ch.indexOf('place') >= 0))) ? 'move' : cur && x.sum === 'got' && cur.sum !== 'got' ? 'got' : '';
  return { rec: x, cfg: D.cfg, ev: ev, chg: true, old: cur ? heldKey_(cur) : '' };
}
function mark_(id, u, del) {
  const name = lock_(function () {
    const D = load_(), x = D.recs.filter(function (q) { return q.id === String(id || ''); })[0]; if (!x || !!x.del === del) throw err_('not_found', 'ไม่พบรายการนี้ ให้โหลดหน้าใหม่');
    backup_((del ? 'ลบ ' : 'กู้คืน ') + x.name); x.del = del ? Date.now() : 0; x.touch = Date.now(); x.by = who_(u); writeRec_(D, x, []);
    const sh = D.tabs[x.g].sh; if (del) sh.hideRows(x.row); else sh.showRows(x.row);                 // แถวยังอยู่ในชีต แค่ซ่อนไว้
    bump_(); log_(u, del ? 'ลบ' : 'กู้คืน', x.name); return x.name;
  });
  return Object.assign({ ok: true, ver: ver_(), name: name }, view_(load_()));
}

/* =========================== การตั้งค่า =========================== */
const TOPICS = [['due', 'ถึงกำหนดส่งสไลด์', 1], ['meet', 'ถึงวันประชุม', 1], ['got', 'ได้รับสรุปประชุมแล้ว', 0], ['move', 'เลื่อน หรือเปลี่ยนเวลา สถานที่', 0], ['file', 'มีไฟล์ใหม่ หรือแทนไฟล์', 0], ['err', 'ระบบมีปัญหา', 0]];
const AUTO_H = { 0: 'ทันทีที่ถึงเวลาเริ่ม', 1: '1 ชั่วโมงหลังเวลาเริ่ม', 2: '2 ชั่วโมงหลังเวลาเริ่ม', 3: '3 ชั่วโมงหลังเวลาเริ่ม', day: 'สิ้นวันประชุม' };
function firstNtf_() { return { due: { on: true, days: 3, onday: true, to: ['admin', 'att'] }, meet: { on: true, days: 1, onday: true, to: ['att'] }, got: { on: true, to: ['admin'], att: false }, move: { on: true, to: ['admin', 'att'] }, file: { on: true, to: ['admin', 'att'] }, err: { on: true, to: ['admin'] } }; }
function cleanCfg_(n, old) {
  n = n || {}; const s = function (v, m) { return String(v || '').trim().slice(0, m); }, uniq = function (a, k) { const seen = {}; return a.filter(function (x) { const q = k(x); if (!q || seen[q]) return false; seen[q] = 1; return true; }); };
  const c = { team: uniq((n.team || []).slice(0, 80).map(function (p) { return { r: s(p.r, 20), n: s(p.n, 120) }; }), function (p) { return p.n; }), st: uniq(BASE_ST.concat((n.st || []).map(function (x) { return s(x, 60); })), function (x) { return x; }).slice(0, 20), places: uniq((n.places || []).map(function (x) { return s(x, 200); }), function (x) { return x; }).slice(0, 60) };
  c.groups = uniq((n.groups || []).slice(0, 20).map(function (g) { const o = old.groups.filter(function (q) { return q.id === g.id; })[0]; if (o) return o; const nm = s(g.name, 60).replace(/[:\\\/?*\[\]']/g, ''); return { id: nm, name: nm, pre: 'ประชุม ' + nm + ' ครั้งที่', sl: !!g.sl, isNew: true }; }), function (g) { return g.id; }); need_(c.groups.length, 'ต้องมีกลุ่มประชุมอย่างน้อย 1 กลุ่ม');
  const a = n.auto || {}; c.auto = { on: !!a.on, h: Object.prototype.hasOwnProperty.call(AUTO_H, a.h) ? String(a.h) : '2' };
  c.wait = int_(n.wait, 0, 24, 2); c.ord = cleanOrdCfg_(n.ord, old.ord || firstOrd_());
  c.ntf = {}; TOPICS.forEach(function (t) { const k = t[0], q = (n.ntf || {})[k] || firstNtf_()[k], o = { on: !!q.on, to: uniq((q.to || []).map(function (x) { return s(x, 130); }), function (x) { return x; }).filter(function (x) { return /^(admin|att|team|p:.+)$/.test(x) && !(k === 'err' && (x === 'att' || x === 'team')); }).slice(0, 60) }; if (t[2]) { o.days = Math.min(30, Math.max(0, Math.round(Number(q.days)) || 0)); o.onday = !!q.onday; } if (k === 'got') o.att = !!q.att; c.ntf[k] = o; });
  return c;
}
function toText_(n) { return n.to.map(function (k) { return { admin: 'Admin', att: 'ผู้เข้าประชุม', team: 'รายชื่อประจำทุกคน' }[k] || k.slice(2); }).join(', '); }
function cfgDiff_(a, b) {
  const L = [], ad = function (x, y, k, l) { const has = function (z, v) { return z.some(function (o) { return k(o) === k(v); }); }; y.forEach(function (v) { if (!has(x, v)) L.push('เพิ่ม' + l + ': ' + k(v)); }); x.forEach(function (v) { if (!has(y, v)) L.push('เอา' + l + 'ออก: ' + k(v)); }); }, id = function (x) { return x; }, nm = function (p) { return p.n; };
  if (a.wait !== b.wait) L.push('รอก่อนส่งอีเมล: ' + a.wait + ' เป็น ' + b.wait + ' ชั่วโมง');
  ad(a.team, b.team, nm, 'รายชื่อประจำ'); b.team.forEach(function (p) { const o = a.team.filter(function (x) { return x.n === p.n; })[0]; if (o && o.r !== p.r) L.push('เปลี่ยนยศ ' + p.n + ': ' + o.r + ' เป็น ' + p.r); });
  const both = function (x, y) { return x.filter(function (p) { return y.some(function (q) { return q.n === p.n; }); }).map(nm).join('|'); }; if (both(a.team, b.team) !== both(b.team, a.team)) L.push('เปลี่ยนลำดับรายชื่อประจำ');
  ad(a.groups, b.groups, function (g) { return g.name; }, 'กลุ่มประชุม'); ad(a.st, b.st, id, 'ตัวเลือกผลการประชุม'); ad(a.places, b.places, id, 'สถานที่ประชุม');
  const au = function (z) { return z.auto.on ? 'เปิด ' + AUTO_H[z.auto.h] : 'ปิด'; }; if (au(a) !== au(b)) L.push('ลงผลประชุมอัตโนมัติ: ' + au(a) + ' เป็น ' + au(b));
  TOPICS.forEach(function (t) { const o = a.ntf[t[0]], n = b.ntf[t[0]], l = '"' + t[1] + '"'; if (o.on !== n.on) L.push('แจ้งเตือน ' + l + ': ' + (n.on ? 'เปิด' : 'ปิด')); if (o.days !== n.days) L.push('แจ้งเตือน ' + l + ': ล่วงหน้า ' + o.days + ' เป็น ' + n.days + ' วัน'); if (o.onday !== n.onday) L.push('แจ้งเตือน ' + l + ': ' + (n.onday ? 'เตือนซ้ำ' : 'ไม่เตือนซ้ำ') + 'ในวันนั้น'); if (!!o.att !== !!n.att) L.push(l + ': ' + (n.att ? 'แนบ' : 'ไม่แนบ') + 'ไฟล์สรุปไปกับอีเมล'); if (o.to.slice().sort().join() !== n.to.slice().sort().join()) L.push('ผู้รับ ' + l + ': ' + (toText_(o) || 'ไม่มี') + ' เป็น ' + (toText_(n) || 'ไม่มี')); });
  return L.concat(ordDiff_(a.ord, b.ord));
}
function saveCfg_(r, u) {
  const D = load_(), old = D.cfg; if (!eq_(cleanCfg_(r.was, old), cleanCfg_(old, old))) throw err_('conflict', 'มี Admin อีกคนแก้การตั้งค่าไปแล้ว ให้โหลดหน้าใหม่แล้วแก้อีกครั้ง');
  const c = cleanCfg_(r.cfg, old), L = cfgDiff_(old, c); if (!L.length) return [];
  old.groups.forEach(function (g) { if (!c.groups.some(function (q) { return q.id === g.id; })) need_(!D.recs.some(function (x) { return x.g === g.id; }), 'กลุ่ม "' + g.name + '" ยังมีประชุมอยู่ เอาออกไม่ได้'); });
  old.st.forEach(function (x) { if (c.st.indexOf(x) < 0) need_(!D.recs.some(function (q) { return q.res === x; }), 'ตัวเลือก "' + x + '" ยังใช้อยู่ เอาออกไม่ได้'); });
  backup_('แก้หน้าตั้งค่า');
  c.groups.forEach(function (g) { if (!g.isNew) return; delete g.isNew; const taken = Object.keys(TAB).some(function (k) { return TAB[k] === g.id; }); need_(!taken, 'ใช้ชื่อกลุ่มนี้ไม่ได้'); groupTab_(D.ss, g, old); });
  if (!eq_(c.st, old.st)) { const rule = SpreadsheetApp.newDataValidation().requireValueInList(c.st, true).setAllowInvalid(false).build(); c.groups.forEach(function (g) { const sh = D.ss.getSheetByName(g.id), k = cols_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]); sh.getRange(2, k.res + 1, sh.getMaxRows() - 1, 1).setDataValidation(rule); }); }
  writeCfg_(D.ss, c); bump_(); append_(TAB.slog, HEAD.slog, [at_(Date.now()), who_(u), L.join('\n')]);
  return L;
}
// แท็บของกลุ่มใหม่: ลอกหัวตารางและรูปแบบจากกลุ่มที่มี (หรือไม่มี) สไลด์เหมือนกัน
function groupTab_(ss, g, old) {
  const has = ss.getSheetByName(g.id); if (has) { sysCols_(has); return; }
  const like = old.groups.filter(function (q) { return q.sl === g.sl; })[0] || old.groups[0], src = ss.getSheetByName(like.id), sh = src.copyTo(ss); sh.setName(g.id);
  if (sh.getMaxRows() > 1) { const body = sh.getRange(2, 1, sh.getMaxRows() - 1, sh.getMaxColumns()); body.clearContent(); sh.showRows(2, sh.getMaxRows() - 1); }
  const c = cols_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
  if (g.sl) SLIDE.forEach(function (k) { if (c[k] === undefined) sh.getRange(1, sh.getLastColumn() + 1).setValue(COLS[k][0]); });
  sysCols_(sh);
}

/* =========================== สำเนา =========================== */
const MARK = { edit: 'recordmeeting:edit', daily: 'recordmeeting:daily' };
function copies_(mark) { const it = DriveApp.getFolderById(prop_('BACKUP_ID')).getFiles(), out = []; while (it.hasNext()) { const f = it.next(); if (f.getDescription() === mark) out.push(f); } return out.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); }); }
function copy_(name, mark, keep) { const f = DriveApp.getFileById(prop_('SHEET_ID')).makeCopy(name, DriveApp.getFolderById(prop_('BACKUP_ID'))); f.setDescription(mark); copies_(mark).slice(keep).forEach(function (x) { x.setTrashed(true); }); }      // ลบเฉพาะสำเนาที่ระบบนี้สร้างเอง
function backup_(what) { try { copy_(stamp_() + ' ก่อน' + what.replace(/[\\\/]/g, '.').slice(0, 120), MARK.edit, CFG.KEEP); setProp_('LAST_COPY', Date.now()); } catch (e) { trouble_('สำรองข้อมูลไม่สำเร็จ', e); } }
function backups_() { return copies_(MARK.edit).concat(copies_(MARK.daily)).map(function (f) { return { id: f.getId(), name: f.getName(), at: at_(f.getDateCreated().getTime()) }; }); }
function restore_(id, u) {
  const f = copies_(MARK.edit).concat(copies_(MARK.daily)).filter(function (x) { return x.getId() === id; })[0]; if (!f) throw err_('not_found', 'ไม่พบสำเนานี้ ให้โหลดหน้าใหม่');
  const name = f.getName(), src = SpreadsheetApp.openById(id), cfg = readCfg_(src); backup_('ย้อนข้อมูล');
  const ss = book_(), swap = cfg.groups.map(function (g) { return g.id; }).concat(TAB.moves, TAB.cfg); [TAB.files, TAB.ord].forEach(function (k) { if (src.getSheetByName(k)) swap.push(k); }); swap.forEach(function (t) { if (!src.getSheetByName(t)) throw err_('bad_request', 'สำเนานี้ไม่ครบ ใช้ย้อนข้อมูลไม่ได้'); });
  swap.forEach(function (t) { const now = ss.getSheetByName(t), at = now ? now.getIndex() : ss.getNumSheets() + 1, nw = src.getSheetByName(t).copyTo(ss); if (now) ss.deleteSheet(now); nw.setName(t); ss.setActiveSheet(nw); ss.moveActiveSheet(Math.min(at, ss.getNumSheets())); if (t === TAB.cfg) nw.hideSheet(); });
  bump_(); log_(u, 'ย้อนข้อมูล', name); return name;
}

// ไฟล์สรุปประชุมที่ลงโฟลเดอร์: คัดลอกไปโฟลเดอร์สำรอง ไม่ลบอะไรในโฟลเดอร์สำรอง ไฟล์ที่ถูกแก้หรือลบในโฟลเดอร์หลักจึงยังมีสำเนาเดิม
function mirror_() {
  let n = 0;
  JSON.parse(prop_('MIRROR') || '[]').forEach(function (m) {
    const to = DriveApp.getFolderById(m.to), have = {}, names = {}, a = to.getFiles(), b = DriveApp.getFolderById(m.from).getFiles();
    while (a.hasNext()) { const f = a.next(); names[f.getName()] = 1; const d = f.getDescription() || ''; if (f.getSize() > 0 && d.indexOf('recordmeeting:') !== 0) have[f.getName() + '|' + f.getSize()] = 1; have[d] = 1; }
    while (b.hasNext() && n < 20) {
      const f = b.next(); if (f.getMimeType() === 'application/vnd.google-apps.shortcut') continue; const key = 'recordmeeting:' + f.getId() + '|' + f.getLastUpdated().getTime(); if (have[key] || (f.getSize() > 0 && have[f.getName() + '|' + f.getSize()])) continue;
      const name = names[f.getName()] ? f.getName().replace(/(\.[^.]+)?$/, ' (' + stamp_() + ')$1') : f.getName(); f.makeCopy(name, to).setDescription(key); names[name] = 1; n++;
    }
  });
  return n;
}

/* =========================== งานทุก 15 นาที =========================== */
function onSheetEdit() { bump_(); }                                                              // มีคนแก้ในชีต: หน้าเว็บที่เปิดอยู่โหลดข้อมูลใหม่
function tick() {
  try { mirror_(); } catch (e) { trouble_('สำรองไฟล์สรุปประชุมไม่สำเร็จ', e); }
  try {
    let D2;
    lock_(function () { let D = load_(); const old = Object.keys(D.tabs).some(function (g) { return !D.tabs[g].c.files.length; }); if (old) backup_('เพิ่มช่องไฟล์ในชีต'); let n = tidy_(D); SpreadsheetApp.flush(); n += syncFiles_(); D = load_(); if (n + autoDone_(D) + ordTidy_(D)) bump_(); });
    fileMails_(); heldMails_(); years_(); D2 = load_(); reminders_(D2); ordReminders_(D2);
    const d = today_(); if (prop_('DAILY') !== d && Number(Utilities.formatDate(new Date(), CFG.TZ, 'H')) >= 1) { copy_(stamp_() + ' สำเนารายวัน', MARK.daily, CFG.DAILY); setProp_('DAILY', d); }
  } catch (e) { trouble_(e && e.code === 'sheet_broken' ? 'หัวตารางในชีตไม่ครบ' : 'งานอัตโนมัติทำไม่สำเร็จ', e); }
}
// แถวที่คนพิมพ์เองในชีต: ใส่รหัส (รหัสซ้ำเพราะคัดลอกแถว: แถวหลังได้รหัสใหม่) และเก็บการเลื่อนที่กรอกในชีตลงประวัติ
function tidy_(D) {
  const seen = {}; let n = 0;
  D.recs.forEach(function (x) {
    const T = D.tabs[x.g];
    if (!x.id || seen[x.id]) { x.id = newId_(); x.moves = []; x.main = null; x.files = []; x.t0 = ''; setText_(T.sh.getRange(x.row, T.c.id + 1), x.id); n++; } seen[x.id] = 1;
    if (x.movedCell && x.date && x.movedCell !== when_(x)) { if (!x.moves.length) x.t0 = x.time; x.moves.push({ to: x.movedCell, time: x.time, why: '', who: 'แก้ในชีต', at: at_(Date.now()), due0: '', due1: '' }); writeMoves_(D, x); n++; }
  });
  return n;
}
function doneAt_(x, a) { const s = when_(x); if (a.h === 'day' || !x.time) return Utilities.parseDate(addDays_(s, 1) + ' 00:00', CFG.TZ, 'yyyy-MM-dd HH:mm').getTime(); return Utilities.parseDate(s + ' ' + x.time, CFG.TZ, 'yyyy-MM-dd HH:mm').getTime() + Number(a.h) * 3600000; }
function autoDone_(D) {
  const a = D.cfg.auto, now = Date.now(); if (!a.on) return 0;
  const L = D.recs.filter(function (x) { return !x.del && x.date && (x.res === WAIT || x.res === MOVED) && doneAt_(x, a) <= now && x.touch < doneAt_(x, a); }); if (!L.length) return 0;
  backup_('ลงผลอัตโนมัติ'); L.forEach(function (x) { x.res = OK; x.auto = now; writeRec_(D, x, ['res']); log_({ rank: '', name: 'ระบบ' }, 'ลงผลอัตโนมัติ', x.name); }); return L.length;
}
// ปฏิทินในชีตรับปีนี้ ปีที่แล้ว และอีก 2 ปีข้างหน้า เลื่อนให้เองทุกปี
function years_() {
  const y = Number(today_().slice(0, 4)); if (prop_('YEARS') === String(y)) return; const D = load_();
  const rule = SpreadsheetApp.newDataValidation().requireDateBetween(new Date(Date.UTC(Math.min(2026, y - 1), 0, 1)), new Date(Date.UTC(y + 2, 11, 31))).setAllowInvalid(false).setHelpText('ดับเบิลคลิกที่ช่องเพื่อเลือกวันที่จากปฏิทิน').build();
  Object.keys(D.tabs).forEach(function (g) { const T = D.tabs[g]; ['date', 'moved'].forEach(function (k) { if (T.c[k] !== undefined) T.sh.getRange(2, T.c[k] + 1, T.sh.getMaxRows() - 1, 1).setDataValidation(rule); }); D.recs.forEach(function (x) { if (x.g !== g) return; if (x.date) T.sh.getRange(x.row, T.c.date + 1).setNumberFormat('dddd d mmm"' + be2_(x.date) + '"'); if (x.moves.length && T.c.moved !== undefined) T.sh.getRange(x.row, T.c.moved + 1).setNumberFormat('dddd d mmm"' + be2_(when_(x)) + '"'); }); });
  setProp_('YEARS', y);
}

/* =========================== อีเมล =========================== */
function plan_(D) {
  const o = [], t = today_();
  D.recs.forEach(function (x) {
    if (x.del || !x.date || x.res === CANCEL) return;
    [['due', x.slide === 'wait' && x.due], ['meet', (x.res === WAIT || x.res === MOVED) && when_(x)]].forEach(function (q) {
      const n = D.cfg.ntf[q[0]], d = q[1]; if (!d || !n.on || !n.to.length) return; const days = [];
      if (n.days) days.push([addDays_(d, -n.days), n.days]); if (n.onday || !n.days) days.push([d, 0]);
      days.forEach(function (v) { if (v[0] >= t) o.push({ day: v[0], left: v[1], k: q[0], id: x.id, name: x.name, target: d, noatt: n.to.indexOf('att') >= 0 && !x.ppl.length, to: toText_(n) }); });
    });
  });
  return o.sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
}
function reminders_(D) {
  if (Number(Utilities.formatDate(new Date(), CFG.TZ, 'H')) < 7) return; const t = today_(), due = plan_(D).filter(function (p) { return p.day === t; }); if (!due.length) return;
  const sent = {}; tail_(TAB.mail, 400).forEach(function (r) { sent[String(r[2])] = 1; });
  due.forEach(function (p) { const key = [p.k, p.id, p.target, p.left].join('|'); if (sent[key]) return; const x = D.recs.filter(function (q) { return q.id === p.id; })[0]; deliver_(p.k, x, D.cfg, key, compose_(p.k, { x: x, left: p.left, cfg: D.cfg })); });
}
function notify_(k, x, cfg, q) { const n = cfg.ntf[k]; if (!n.on || !n.to.length) return; deliver_(k, x, cfg, [k, x.id, Date.now()].join('|'), compose_(k, { x: x, cfg: cfg, q: q })); }
function book2_(names) { const r = login_('web.mails', { key: prop_('MAIL_KEY') || '', web: CFG.WEB_CODE, names: names }); return { by: r.people || {}, admins: r.admins || [] }; }
// ส่งถึงผู้รับของเรื่องนั้น ถ้าไม่เหลือใครที่มีอีเมล (เช่น ยังไม่ได้ใส่ผู้เข้าประชุม) ส่งถึง Admin แทน
function deliver_(k, x, cfg, key, mail) {
  let to = [], res = 'ส่งแล้ว';
  try {
    const n = cfg.ntf[k], names = []; n.to.forEach(function (q) { if (q === 'att') (x ? x.ppl : []).forEach(function (p) { names.push(p.n); }); else if (q === 'team') cfg.team.forEach(function (p) { names.push(p.n); }); else if (q.indexOf('p:') === 0) names.push(q.slice(2)); });
    const b = book2_(names); names.forEach(function (v) { if (b.by[v]) to.push(b.by[v]); }); if (n.to.indexOf('admin') >= 0 || !to.length) to = to.concat(b.admins);
    to = to.filter(function (v, i) { return v && to.indexOf(v) === i; }); if (!to.length) res = 'ไม่มีผู้รับที่มีอีเมล'; else send_(to, mail, k);
  } catch (e) { res = 'ส่งไม่สำเร็จ: ' + (e && e.message ? e.message : e); if (k !== 'err') trouble_('ส่งอีเมลไม่สำเร็จ', e); }
  append_(TAB.mail, HEAD.mail, [at_(Date.now()), mail.subject, key, to.length + ' คน', res]);
}
function send_(to, m) {
  if (MailApp.getRemainingDailyQuota() < to.length) throw new Error('โควตาอีเมลของวันนี้หมดแล้ว');
  to.forEach(function (a) { MailApp.sendEmail(Object.assign({ to: a, subject: m.subject, body: m.text, htmlBody: m.html, name: 'OPS 602 บันทึกการประชุม' }, m.file ? { attachments: [m.file] } : {})); });      // แยกฉบับ ผู้รับไม่เห็นอีเมลของกันและกัน
}
function tellAdmins_(k, info) { try { const a = book2_([]).admins; if (a.length) send_(a, compose_(k, info), k); append_(TAB.mail, HEAD.mail, [at_(Date.now()), compose_(k, info).subject, k + '|' + Date.now(), a.length + ' คน', a.length ? 'ส่งแล้ว' : 'ไม่มีผู้รับที่มีอีเมล']); } catch (e) { console.error(String(e)); try { append_(TAB.mail, HEAD.mail, [at_(Date.now()), k, k + '|' + Date.now(), '0 คน', 'ส่งไม่สำเร็จ: ' + (e.message || e)]); } catch (x) { /* บันทึกไม่ได้ */ } } }
// แจ้งปัญหา: เรื่องเดิมไม่ส่งซ้ำภายใน 6 ชั่วโมง
function trouble_(what, e) {
  try {
    console.error(what + ': ' + (e && e.stack ? e.stack : e)); const c = CacheService.getScriptCache(), key = 'err:' + what; if (c.get(key)) return; c.put(key, '1', 21600);
    const cfg = readCfg_(book_()); if (cfg.ntf.err.on) deliver_('err', null, cfg, 'err|' + Date.now(), compose_('err', { what: what, detail: e && e.message ? e.message : String(e || '') }));
  } catch (x) { console.error(String(x)); }
}
function esc_(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
function compose_(k, i) {
  const x = i.x, w = x && when_(x), left = i.left === undefined ? '' : i.left ? 'อีก ' + i.left + ' วัน ' : 'วันนี้ ', sn = x ? x.name.replace(/^ประชุม\s*/, '') : '', tm = x && x.time ? x.time + ' น.' : '', TP = x ? [['เวลาเริ่ม', tm || 'ยังไม่ได้ใส่'], ['สถานที่', x.place || 'ยังไม่ได้ใส่']] : []; let s, p, r = [], e = '', hi = 'ผู้เกี่ยวข้อง', file = null, fname = '';
  if (k === 'due') { s = left + 'ครบกำหนดส่งสไลด์ ' + x.name + ' วัน' + th_(x.due); p = 'ถึงเวลาเตรียมส่งสไลด์สำหรับการประชุมครั้งนี้ ในระบบยังไม่ได้ลงว่าส่งแล้ว'; r = [['การประชุม', x.name], ['กำหนดส่งสไลด์', th_(x.due)], ['วันประชุม', th_(w) + (tm ? ' ' + tm : '')]]; e = 'ถ้าส่งแล้ว เข้าไปกด "ส่งแล้ววันนี้" จะได้ไม่มีการเตือนซ้ำ'; }
  if (k === 'meet') { s = left + 'ประชุม ' + sn + ' วัน' + th_(w) + (tm ? ' ' + tm : ''); p = 'การประชุมครั้งนี้จะมีขึ้นในวัน' + th_(w) + (tm ? ' เวลา ' + tm : '') + ' (' + left.trim() + ')'; r = [['การประชุม', x.name], ['วันประชุม', th_(w)]].concat(TP, [['ผู้เข้าประชุม', x.ppl.map(function (q) { return q.r + q.n; }).join(', ') || 'ยังไม่ได้ใส่']]); e = 'ถ้าเข้าประชุมไม่ได้ กรุณาแจ้ง Admin'; }
  if (k === 'got') { const att = i.cfg.ntf.got.att; if (att && x.link) { fname = 'ไฟล์สรุปที่ใส่ไว้ในรายการนี้'; if (!i.sample) { fname = ''; try { const f = summary_(x.link); if (f.getSize() < 20 * 1048576) { file = f.getBlob(); fname = f.getName(); } } catch (z) { console.error(String(z)); } } } s = 'ได้รับสรุปประชุมแล้ว ' + sn; p = fname ? 'สรุปประชุมครั้งนี้มาถึงแล้ว ตามไฟล์ที่แนบมา' : 'สรุปประชุมครั้งนี้มาถึงแล้ว เปิดอ่านได้ในระบบ'; r = [['การประชุม', x.name], ['วันประชุม', th_(w)], ['ได้รับสรุปเมื่อ', x.got ? th_(x.got) : 'ยังไม่ได้ใส่']]; e = fname ? 'ไฟล์นี้ใช้ภายในหน่วย กรุณาไม่ส่งต่อ' : 'ไฟล์สรุปไม่ได้แนบมาด้วย ต้องเข้าสู่ระบบเพื่อเปิดดู'; }
  if (k === 'move') { const m = x.moves[x.moves.length - 1]; s = m ? 'เลื่อนประชุม ' + sn + ' เป็น ' + th_(w) + (tm ? ' ' + tm : '') : 'เปลี่ยนเวลาหรือสถานที่ประชุม ' + sn; p = m ? 'การประชุมนี้เปลี่ยนวัน กรุณาปรับกำหนดการของท่าน' : 'การประชุมนี้เปลี่ยนเวลาหรือสถานที่ กรุณาดูข้อมูลล่าสุด'; r = [['การประชุม', x.name]].concat(m ? [['จากวันที่', th_(x.moves.length > 1 ? x.moves[x.moves.length - 2].to : x.date)], ['เป็นวันที่', th_(w)]] : [['วันประชุม', th_(w)]], TP, m && m.due1 ? [['กำหนดส่งสไลด์', 'เลื่อนจาก ' + th_(m.due0) + ' เป็น ' + th_(m.due1)]] : [], m ? [['เหตุผล', m.why || 'ไม่ได้ระบุ']] : []); if (m && !m.due1 && x.slide === 'wait' && x.due) e = 'กำหนดส่งสไลด์ยังเป็น ' + th_(x.due) + ' ไม่ได้เลื่อนตาม'; }
  if (k === 'file') { const L = i.q.L, rep = L.filter(function (f) { return f.rep; }).length, more = i.q.n - L.length; s = (rep === L.length ? 'แทนไฟล์' : rep ? 'มีไฟล์ใหม่และแทนไฟล์' : 'มีไฟล์ใหม่') + ' ' + x.name; p = 'มีการอัปไฟล์ของการประชุมนี้ เข้าสู่ระบบเพื่อเปิดดู'; r = [['การประชุม', x.name], ['วันประชุม', th_(w)]].concat(L.map(function (f) { return [f.rep ? 'แทนไฟล์' : 'เพิ่มไฟล์', f.name + (f.rep ? ' (ฉบับใหม่)' : '') + '\nโดย ' + f.who + ' ' + at_(f.at)]; }), more > 0 ? [['อื่นๆ', 'อีก ' + more + ' ไฟล์']] : []); e = rep ? 'เปิดจากระบบจะได้ฉบับล่าสุด ฉบับเก่ายังเก็บไว้' : 'ไฟล์ไม่ได้แนบมาด้วย ต้องเข้าสู่ระบบเพื่อเปิดดู'; }
  if (k === 'fout') { hi = 'Admin'; s = 'เอาไฟล์ออกจาก ' + x.name; p = 'ไฟล์นี้ไม่แสดงในระบบแล้ว แต่ยังอยู่ใน Google Drive'; r = [['การประชุม', x.name], ['ไฟล์', i.name], ['เอาออกโดย', who_(i.who)], ['เมื่อ', at_(Date.now())]]; e = 'ถ้าไม่ทราบเรื่องนี้ ให้ตรวจในแท็บ "ไฟล์ประชุม" ของชีต'; }
  if (k === 'err') { hi = 'Admin'; s = 'ระบบบันทึกการประชุมมีปัญหา: ' + i.what; p = 'ระบบแจ้งปัญหานี้ให้อัตโนมัติ เรื่องเดียวกันจะไม่ส่งซ้ำภายใน 6 ชั่วโมง'; r = [['ปัญหา', i.what], ['รายละเอียด', String(i.detail || '').slice(0, 300)], ['เกิดเมื่อ', at_(Date.now())]]; e = 'ถ้าเกี่ยวกับสำเนา ให้ตรวจว่าโฟลเดอร์สำรองยังอยู่และพื้นที่ Google Drive ยังไม่เต็ม'; }
  if (k === 'set') { hi = 'Admin'; s = 'มีการแก้ไขหน้าตั้งค่า ระบบบันทึกการประชุม'; p = 'การแก้ไขต่อไปนี้มีผลแล้ว'; r = [['แก้ไขโดย', who_(i.who)], ['เมื่อ', at_(Date.now())], ['รายการ', i.L.join('\n')]]; e = 'ถ้าไม่ทราบเรื่องการแก้ไขนี้ ให้เข้าไปตรวจในหน้าตั้งค่า'; }
  if (k === 'mnew') { hi = 'Admin'; s = 'มีการ' + (i.p.old ? 'แก้ไข' : 'เพิ่ม') + 'อีเมลของ ' + i.p.rank + i.p.name; p = 'อีเมลใน LOGIN DATABASE ของบุคคลนี้ถูก' + (i.p.old ? 'เปลี่ยน' : 'เพิ่ม'); r = [['เจ้าของอีเมล', i.p.rank + i.p.name]].concat(i.p.old ? [['จาก', i.p.old]] : [], [[i.p.old ? 'เป็น' : 'อีเมล', i.p.now], ['แก้ไขโดย', who_(i.who)], ['เมื่อ', at_(Date.now())]]); e = 'ถ้าไม่ทราบเรื่องการแก้ไขนี้ ให้ตรวจสอบกับเจ้าของอีเมลทันที'; }
  if (k === 'mold') { hi = 'ท่านเจ้าของอีเมล'; s = 'อีเมลรับข้อมูลการประชุมของท่านถูกเปลี่ยน'; p = 'จากนี้ข้อมูลการประชุมจะส่งไปที่อีเมลใหม่ และจะไม่ส่งมาที่อีเมลนี้อีก'; r = [['อีเมลใหม่', i.p.now], ['เปลี่ยนเมื่อ', at_(Date.now())]]; e = 'หากประสงค์จะใช้อีเมลเดิม กรุณาแจ้ง Admin'; }
  const foot = 'อีเมลนี้ส่งอัตโนมัติจากระบบบันทึกการประชุม ฝูง.602 ไม่ต้องตอบกลับ', P = 'margin:0 0 12px;', td = 'padding:3px 14px 3px 0;vertical-align:top;';
  const html = '<div style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.6;color:#0b1f38;max-width:560px;border:1px solid #cfc5b0;border-top:4px solid #bd9148;padding:18px"><p style="' + P + '">เรียน ' + esc_(hi) + '</p><p style="' + P + '">' + esc_(p) + '</p><table style="border-collapse:collapse;width:100%;border-top:1px solid #cfc5b0;border-bottom:1px solid #cfc5b0;margin:0 0 12px">' + r.map(function (q) { return '<tr><td style="' + td + 'color:#434d5a;white-space:nowrap">' + esc_(q[0]) + '</td><td style="' + td + '">' + esc_(q[1]).replace(/\n/g, '<br>') + '</td></tr>'; }).join('') + '</table>' + (e ? '<p style="' + P + '">' + esc_(e) + '</p>' : '') + '<p style="margin:0 0 14px"><a href="' + CFG.HUB + '" style="display:inline-block;background:#0f2a4a;color:#ffffff;text-decoration:none;padding:10px 18px;font-weight:bold">เปิดระบบ OPS 602</a></p><p style="margin:0;font-size:13px;color:#434d5a">' + foot + '</p></div>';
  return { subject: '[OPS 602] ' + s, html: html, text: ['เรียน ' + hi, '', p, ''].concat(r.map(function (q) { return q[0] + ': ' + q[1]; }), ['', e, '', 'เปิดระบบ OPS 602: ' + CFG.HUB, foot]).join('\n'), file: file, fname: fname };
}
function sample_(k, D, cfg, u) {
  const L = D.recs.filter(function (x) { return !x.del && x.date; }), t = today_(), one = function (f) { return L.filter(f)[0]; }, base = one(function (x) { return x.res === WAIT || x.res === MOVED; }) || L[0] || { name: 'ประชุม (ตัวอย่าง)', date: t, moves: [], ppl: [], time: '', place: '', slide: 'wait', due: t };
  let x = Object.assign({}, k === 'got' ? one(function (q) { return q.got; }) || base : k === 'due' ? one(function (q) { return q.slide === 'wait' && q.due; }) || base : k === 'move' ? one(function (q) { return q.moves.length; }) || base : base);
  if (k === 'due' && !x.due) x.due = addDays_(when_(x), -7); if (k === 'move' && !x.moves.length) x.moves = [{ to: addDays_(x.date, 7), why: 'ตัวอย่าง', due0: x.due, due1: x.due ? addDays_(x.due, 7) : '' }];
  const p = { rank: 'น.ต.', name: 'ตัวอย่าง ทดสอบ', old: 'old.address@example.com', now: 'new.address@example.com' }, m = compose_(k, { x: x, cfg: cfg, left: (cfg.ntf[k] || {}).days, sample: true, who: u, p: p, L: ['แจ้งเตือน "ถึงกำหนดส่งสไลด์": ล่วงหน้า 3 เป็น 5 วัน'], what: 'สำรองข้อมูลไม่สำเร็จ', detail: 'ตัวอย่างข้อความ', name: 'เอกสารแนบ.pdf', q: { n: 2, L: [{ name: 'เอกสารแนบ.pdf', rep: 0, who: who_(u), at: Date.now() }, { name: 'สรุปประชุม.pdf', rep: 1, who: who_(u), at: Date.now() }] } });
  return { to: { set: 'Admin ทุกคน', fout: 'Admin ทุกคน', mnew: 'Admin ทุกคน', mold: 'อีเมลเดิมของเจ้าของ' }[k] || toText_(cfg.ntf[k]) || 'ยังไม่ได้เลือกผู้รับ', subject: m.subject, html: m.html, fname: m.fname };
}

/* =========================== สั่งการจากการประชุม =========================== */
// แท็บ "สั่งการ" แถวละ 1 ข้อ แก้ข้อความ สถานะ และผลในชีตเองได้ หาคอลัมน์จากหัวตาราง หาแถวจาก "รหัส" แถวที่ไม่มีรหัสระบบไม่อ่าน
const OC = { g: 'กลุ่ม', name: 'การประชุม', d: 'วันที่ประชุม', no: 'ข้อ', c: 'ผู้สั่งการ', x: 'เรื่องสั่งการ', u: 'ผู้ปฏิบัติ', s: 'สถานะ', du: 'กำหนดเสร็จ', r: 'ผลการปฏิบัติ', add: 'เพิ่มโดย', by: 'แก้โดย', at: 'แก้ล่าสุดเมื่อ', del: 'ลบเมื่อ', m: 'รหัสประชุม', id: 'รหัส' };
const OS_WAIT = 'อยู่ระหว่างดำเนินการ', OS_DONE = 'ดำเนินการเรียบร้อย', OUNITS = ['ฝูง.602', 'ฝูงบิน บน.6', 'นขต.บน.6'], OKEYS = ['m', 'c', 'x', 'u', 's', 'du', 'r'];
const OTOP = [['onew', 'มีสั่งการใหม่'], ['odue', 'ใกล้ครบกำหนด'], ['olate', 'เลยกำหนดแล้วยังไม่เสร็จ'], ['odone', 'ดำเนินการเรียบร้อยแล้ว'], ['osum', 'สรุปข้อค้างประจำสัปดาห์']];
function units_(v) { const seen = {}; return String(v || '').split(/[\n,]+/).map(function (q) { return q.trim().slice(0, 60); }).filter(function (q) { if (!q || seen[q]) return false; seen[q] = 1; return true; }).slice(0, 12); }
function ocols_(sh) {
  const h = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(function (v) { return String(v).split('\n')[0].trim(); }), c = {}, miss = [];
  Object.keys(OC).forEach(function (k) { c[k] = h.indexOf(OC[k]); if (c[k] < 0) miss.push(OC[k]); });
  if (miss.length) throw err_('sheet_broken', 'แท็บ "' + TAB.ord + '" ไม่มีหัวตาราง: ' + miss.join(', ') + ' ให้แจ้ง Admin'); return c;
}
// ทุกข้อของประชุมที่ยังไม่ถูกลบ เรียงตามแถวในชีต  o.rec = ประชุมของข้อนั้น
function ords_(D) {
  if (D.ord) return D.ord; const sh = D.ss.getSheetByName(TAB.ord); D.ord = []; if (!sh || sh.getLastRow() < 2) return D.ord;
  const c = ocols_(sh), by = {}; D.recs.forEach(function (x) { if (x.id && !x.del) by[x.id] = x; });
  sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues().forEach(function (r, i) {
    const t = function (k) { return String(r[c[k]] === null || r[c[k]] === undefined ? '' : r[c[k]]).trim(); }, rec = by[t('m')]; if (!t('id') || !rec) return;
    D.ord.push({ id: t('id'), m: t('m'), no: Number(t('no')) || 0, c: t('c'), x: t('x'), u: units_(t('u')).join(', '), s: t('s') || OS_WAIT, du: readDate_(r[c.du]), r: t('r'), by: t('by'), at: t('at'), del: Number(t('del')) || 0, row: i + 2, rec: rec, old: t('name') !== rec.name || t('g') !== rec.g || t('d') !== th_(when_(rec)) });
  });
  return D.ord;
}
function pubOrd_(o) { const q = Object.assign({}, o); delete q.row; delete q.rec; delete q.old; return q; }
function liveOrds_(D) { return ords_(D).filter(function (o) { return !o.del && o.rec.date; }); }
function cleanOrd_(D, n) {
  const s = function (v, m) { return String(v === null || v === undefined ? '' : v).trim().slice(0, m); }; n = n || {};
  const o = { m: s(n.m, 60), c: s(n.c, 120).replace(/\s+/g, ' '), x: s(n.x, 2000), u: units_(n.u).join(', '), s: s(n.s, 40) || OS_WAIT, du: n.du || '', r: s(n.r, 1000) };
  o.rec = D.recs.filter(function (x) { return x.id === o.m && !x.del && x.date; })[0]; if (!o.rec) throw err_('not_found', 'ไม่พบการประชุมนี้ ให้โหลดหน้าใหม่');
  need_(o.c, 'ใส่ผู้สั่งการก่อน'); need_(o.x, 'พิมพ์เรื่องสั่งการก่อน'); need_(o.u, 'เลือกผู้ปฏิบัติก่อน'); need_(!o.du || isIso_(o.du), 'กำหนดเสร็จไม่ถูกต้อง'); return o;
}
function nextNo_(D, m) { return ords_(D).reduce(function (a, o) { return o.m === m ? Math.max(a, o.no) : a; }, 0) + 1; }      // นับข้อที่ลบด้วย เลขข้อเดิมจึงไม่เปลี่ยน
function ordCells_(o) { return { g: o.rec.g, name: o.rec.name, d: th_(when_(o.rec)), no: o.no, c: o.c, x: o.x, u: units_(o.u).join('\n'), s: o.s, du: o.du ? th_(o.du) : '', r: o.r, add: o.add, by: o.by, at: o.at, del: o.del || '', m: o.m, id: o.id }; }
function writeOrd_(sh, o, keys) { const c = ocols_(sh), v = ordCells_(o); keys.forEach(function (k) { setText_(sh.getRange(o.row, c[k] + 1), v[k]); }); }
function ordTab_(ss) {
  let sh = ss.getSheetByName(TAB.ord); if (sh) return sh;
  const head = Object.keys(OC).map(function (k) { return OC[k]; }); sh = makeTab_(ss, TAB.ord, head); [90, 230, 120, 45, 140, 420, 140, 160, 120, 260].forEach(function (w, i) { sh.setColumnWidths(i + 1, 1, w); }); ['del', 'm', 'id'].forEach(function (k) { sh.hideColumns(head.indexOf(OC[k]) + 1); }); return sh;
}
function ordLog_(u, o, what) { append_(TAB.oh, HEAD.oh, [at_(Date.now()), o.id, o.rec.name, o.no, what, who_(u), u.role || '']); }
function ordAdd_(r, u) {
  const D = load_(), L = (Array.isArray(r.L) ? r.L : []).slice(0, 60).map(function (n) { return cleanOrd_(D, n); }); need_(L.length, 'พิมพ์เรื่องสั่งการก่อน');
  backup_('เพิ่มสั่งการ ' + L.length + ' ข้อ ' + L[0].rec.name); const sh = ordTab_(D.ss), c = ocols_(sh), w = sh.getLastColumn(), no = {}, at = at_(Date.now());
  const rows = L.map(function (o) { no[o.m] = no[o.m] ? no[o.m] + 1 : nextNo_(D, o.m); o.no = no[o.m]; o.id = 'S' + newId_().slice(1); o.add = o.by = who_(u); o.at = at; o.del = 0; const v = ordCells_(o), a = Array(w).fill(''); Object.keys(c).forEach(function (k) { a[c[k]] = text_(v[k]); }); return a; });
  sh.getRange(room_(sh, rows.length), 1, rows.length, w).setNumberFormat('@').setValues(rows);
  L.forEach(function (o) { ordLog_(u, o, 'เพิ่ม'); }); bump_(); log_(u, 'เพิ่มสั่งการ', L[0].rec.name + ' (' + L.length + ' ข้อ)');
  return ordHold_(L.filter(function (o) { return ordMine_(o, D.cfg.ord); }).map(function (o) { return [o, 'onew']; }), D);
}
// หลังปล่อย lock: ส่งที่ต้องส่งทันที แล้วคืนข้อมูลล่าสุด
function ordDone_(o) { ['onew', 'odone'].forEach(function (k) { const L = (o.now || []).filter(function (a) { return a[1] === k; }).map(function (a) { return a[0]; }), n = o.D.cfg.ord.ntf[k]; if (L.length && n.on && n.to.length) deliverO_(k, L, o.D.cfg, k + '|' + Date.now()); }); return Object.assign({ ok: true, ask: o.ask || '', ver: ver_() }, view_(load_())); }
function ordSame_(a, b) { return OKEYS.every(function (k) { return String((a || {})[k] || '') === String(b[k] || ''); }); }
function ordSave_(r, u) {
  const D = load_(), cur = ords_(D).filter(function (o) { return o.id === String(r.id || ''); })[0]; if (!cur || cur.del) throw err_('not_found', 'ข้อนี้ถูกลบแล้ว ให้โหลดหน้าใหม่');
  if (!ordSame_(r.was, cur)) return { conflict: pubOrd_(cur) };
  const o = cleanOrd_(D, r.now), ch = OKEYS.filter(function (k) { return o[k] !== cur[k]; }); if (!ch.length) return { D: D };
  backup_('แก้ไขสั่งการ ' + cur.rec.name + ' ข้อ ' + cur.no); Object.assign(o, { id: cur.id, row: cur.row, no: o.m === cur.m ? cur.no : nextNo_(D, o.m), by: who_(u), at: at_(Date.now()), del: 0 });
  writeOrd_(D.ss.getSheetByName(TAB.ord), o, ch.concat('by', 'at', o.m === cur.m ? [] : ['g', 'name', 'd', 'no']));
  const W = []; if (o.s !== cur.s) W.push('เปลี่ยนสถานะ ' + cur.s + ' เป็น ' + o.s); if (o.r !== cur.r) W.push('ผลการปฏิบัติ: ' + (o.r || 'ลบออก')); if (o.du !== cur.du) W.push('กำหนดเสร็จ: ' + (o.du ? th_(o.du) : 'ไม่มี'));
  if (o.x !== cur.x) W.push('เรื่องสั่งการ เดิม: ' + cur.x); if (o.c !== cur.c) W.push('ผู้สั่งการ เดิม: ' + cur.c); if (o.u !== cur.u) W.push('ผู้ปฏิบัติ เดิม: ' + cur.u); if (o.m !== cur.m) W.push('ย้ายจาก ' + cur.rec.name + ' ข้อ ' + cur.no);
  ordLog_(u, o, W.join(' / ')); bump_(); log_(u, 'แก้ไขสั่งการ', o.rec.name + ' ข้อ ' + o.no); D.ord = null;
  return ordHold_([[o, o.s === OS_DONE && cur.s !== OS_DONE && ordMine_(o, D.cfg.ord) ? 'odone' : '', cur.m]], D);
}
function ordMark_(id, u, del) {
  return lock_(function () {
    const D = load_(), o = ords_(D).filter(function (q) { return q.id === String(id || ''); })[0]; if (!o || !!o.del === del) throw err_('not_found', 'ไม่พบข้อนี้ ให้โหลดหน้าใหม่');
    const t = (del ? 'ลบ' : 'กู้คืน'), sh = D.ss.getSheetByName(TAB.ord); backup_(t + 'สั่งการ ' + o.rec.name + ' ข้อ ' + o.no); o.del = del ? Date.now() : 0; o.by = who_(u); o.at = at_(Date.now()); writeOrd_(sh, o, ['del', 'by', 'at']);
    if (del) sh.hideRows(o.row); else sh.showRows(o.row); ordLog_(u, o, t); bump_(); log_(u, t + 'สั่งการ', o.rec.name + ' ข้อ ' + o.no); return o.rec.name + ' ข้อ ' + o.no;
  });
}
// ชื่อ กลุ่ม และวันของประชุมในแท็บสั่งการ ให้ตรงกับรายการประชุม (เลื่อนหรือเปลี่ยนชื่อภายหลัง)
function ordTidy_(D) { const L = ords_(D).filter(function (o) { return o.old && o.rec.date; }); if (L.length) { const sh = D.ss.getSheetByName(TAB.ord); L.forEach(function (o) { writeOrd_(sh, o, ['g', 'name', 'd']); }); } return L.length; }

/* ---------- ตั้งค่าของสั่งการ (cfg.ord) ---------- */
function firstOrd_() {
  const P = (SETUP.ordTo || []).map(person_).filter(function (p) { return p.n; }).map(function (p) { return 'p:' + p.n; });
  return { who: ['ผบ.บน.6', 'รอง ผบ.บน.6', 'เสธ.บน.6'], units: OUNITS.slice(), cts: ['รับทราบ'], watch: OUNITS.slice(), txt: true, wait: 2, ntf: { onew: { on: true, to: ['admin', 'att'].concat(P) }, odue: { on: true, days: 3, onday: true, to: ['admin', 'att'] }, olate: { on: true, every: 7, to: ['admin', 'att'] }, odone: { on: true, to: ['admin', 'att'] }, osum: { on: true, wd: 0, to: ['admin'].concat(P) } } };
}
function int_(v, a, b, d) { v = Math.round(Number(v)); return isNaN(v) ? d : Math.min(b, Math.max(a, v)); }
function cleanOrdCfg_(n, F) {
  n = n || F; const list = function (a, k) { return units_((Array.isArray(a) ? a : []).map(function (v) { return String(v).replace(/[\n,]+/g, ' '); }).slice(0, 12).join('\n')); };
  const c = { who: list(n.who), units: units_(OUNITS.concat(list(n.units)).join('\n')), cts: list(n.cts).map(function (v) { return v.slice(0, 40); }).filter(function (v) { return v !== OS_WAIT && v !== OS_DONE; }), txt: !!n.txt, wait: int_(n.wait, 0, 24, 2), ntf: {} };
  c.watch = c.units.concat('*').filter(function (v) { return (n.watch || []).indexOf(v) >= 0; });
  OTOP.forEach(function (t) { const k = t[0], q = (n.ntf || {})[k] || F.ntf[k], seen = {}, o = { on: !!q.on, to: (q.to || []).map(function (v) { return String(v).trim().slice(0, 130); }).filter(function (v) { if (seen[v] || !/^(admin|att|team|p:.+)$/.test(v) || (k === 'osum' && v === 'att')) return false; seen[v] = 1; return true; }).slice(0, 60) }; if (k === 'odue') { o.days = int_(q.days, 0, 30, 3); o.onday = !!q.onday; } if (k === 'olate') o.every = int_(q.every, 1, 30, 7); if (k === 'osum') o.wd = int_(q.wd, 0, 6, 0); c.ntf[k] = o; });
  return c;
}
function ordDiff_(a, b) {
  const L = [], P = '[สั่งการ] ', nm = function (v) { return v === '*' ? 'หน่วยอื่นที่พิมพ์เอง' : v; }, ad = function (k, l) { b[k].forEach(function (v) { if (a[k].indexOf(v) < 0) L.push(P + 'เพิ่ม' + l + ': ' + nm(v)); }); a[k].forEach(function (v) { if (b[k].indexOf(v) < 0) L.push(P + 'เอา' + l + 'ออก: ' + nm(v)); }); };
  ad('who', 'ผู้สั่งการ'); ad('units', 'ปุ่มผู้ปฏิบัติ'); ad('cts', 'สถานะที่กำหนดเอง'); ad('watch', 'หน่วยที่เตือนทางอีเมล'); if (!eq_(a.who, b.who) && !L.length) L.push(P + 'เปลี่ยนลำดับผู้สั่งการ');
  if (a.wait !== b.wait) L.push(P + 'รอก่อนส่งอีเมล: ' + a.wait + ' เป็น ' + b.wait + ' ชั่วโมง'); if (a.txt !== b.txt) L.push(P + 'ใส่เรื่องสั่งการในอีเมล: ' + (b.txt ? 'เปิด' : 'ปิด'));
  OTOP.forEach(function (t) { const x = a.ntf[t[0]], y = b.ntf[t[0]], q = P + 'แจ้งเตือน "' + t[1] + '": '; if (x.on !== y.on) L.push(q + (y.on ? 'เปิด' : 'ปิด')); if (x.days !== y.days) L.push(q + 'ล่วงหน้า ' + x.days + ' เป็น ' + y.days + ' วัน'); if (x.onday !== y.onday) L.push(q + (y.onday ? 'เตือน' : 'ไม่เตือน') + 'ในวันครบกำหนด'); if (x.every !== y.every) L.push(q + 'เตือนซ้ำทุก ' + x.every + ' เป็น ' + y.every + ' วัน'); if (x.wd !== y.wd) L.push(q + 'ส่งวัน' + DOW[x.wd] + ' เป็นวัน' + DOW[y.wd]); if (!eq_(x.to.slice().sort(), y.to.slice().sort())) L.push(q + 'ส่งถึง ' + (toText_(y) || 'ไม่มีผู้รับ')); });
  return L;
}

/* ---------- อีเมลที่รอส่ง: รอก่อนส่งตามที่ตั้งไว้ เผื่อแก้ไข ส่งตามข้อมูลล่าสุดตอนส่ง ----------
   HQ:<รหัสประชุม> = เลื่อน/เปลี่ยนเวลา สถานที่ และได้รับสรุป   OQ:<รหัสประชุม> = สั่งการใหม่ และเรียบร้อยแล้ว */
const HQ = 'HQ:', OQ = 'OQ:', HOUR = 3600000;
function heldKey_(x) { return [when_(x), x.time, x.place].join('|'); }
function hold_(res) {
  const x = res.rec, had = JSON.parse(prop_(HQ + x.id) || 'null'); if (!res.chg || (!res.ev && !had)) return false;
  if (!res.cfg.wait) { if (res.ev) notify_(res.ev, x, res.cfg); return false; }
  const q = had || { k: {} }; if (res.ev && q.k[res.ev] === undefined) q.k[res.ev] = res.old; q.t = Date.now(); setProp_(HQ + x.id, JSON.stringify(q)); return true;
}
// L = [[ข้อ, เรื่อง ('' = แค่แก้ไข), รหัสประชุมเดิม]]  คืน { ask, now } now = ต้องส่งทันที (ทำนอก lock)
function ordHold_(L, D) {
  const cfg = D.cfg.ord, now = L.filter(function (a) { return a[1] && !cfg.wait; }); if (!cfg.wait) return { D: D, now: now }; const Q = {}, get = function (m) { return (Q[m] = Q[m] || JSON.parse(prop_(OQ + m) || '{"i":{}}')); }; let ask = '';
  L.forEach(function (a) { const o = a[0], from = a[2] || o.m, k = get(from).i[o.id] || a[1]; if (!k) return; if (from !== o.m) delete get(from).i[o.id]; const q = get(o.m); q.i[o.id] = k; q.t = Date.now(); ask = o.m; });
  if (ask) Object.keys(Q).forEach(function (m) { if (Object.keys(Q[m].i).length) setProp_(OQ + m, JSON.stringify(Q[m])); else PropertiesService.getScriptProperties().deleteProperty(OQ + m); });
  return { D: D, ask: ask, now: [] };
}
function heldOf_(x, q, cfg) { return ['move', 'got'].filter(function (k) { const n = cfg.ntf[k]; return q.k[k] !== undefined && n.on && n.to.length && (k === 'got' ? x.sum === 'got' : heldKey_(x) !== q.k[k]); }); }
function ordHeldOf_(D, m, q, k) { const c = D.cfg.ord, n = c.ntf[k]; return !n.on || !n.to.length ? [] : liveOrds_(D).filter(function (o) { return o.m === m && q.i[o.id] === k && ordMine_(o, c) && (k !== 'odone' || o.s === OS_DONE); }); }
function held_(D) {
  const P = PropertiesService.getScriptProperties().getProperties(), out = [];
  D.recs.forEach(function (x) {
    if (x.del || !x.id) return; const h = P[HQ + x.id] && JSON.parse(P[HQ + x.id]), o = P[OQ + x.id] && JSON.parse(P[OQ + x.id]);
    if (h) { const k = heldOf_(x, h, D.cfg); if (k.length) out.push({ t: 'm', id: x.id, at: h.t + D.cfg.wait * HOUR, k: k }); }
    if (o) { const a = ordHeldOf_(D, x.id, o, 'onew').length, b = ordHeldOf_(D, x.id, o, 'odone').length; if (a + b) out.push({ t: 'o', id: x.id, at: o.t + D.cfg.ord.wait * HOUR, a: a, b: b }); }
  });
  return out;
}
// key = ส่งรายการนั้นเลย  ไม่ใส่ = ส่งเฉพาะที่ครบเวลา
function heldMails_(key) {
  const P = PropertiesService.getScriptProperties(), D = load_(), now = Date.now(); let n = 0;
  const all = lock_(function () { const o = P.getProperties(), out = []; Object.keys(o).forEach(function (k) { const h = k.indexOf(HQ) === 0; if (!h && k.indexOf(OQ) !== 0) return; const q = JSON.parse(o[k]); if (key ? k !== key : q.t + (h ? D.cfg.wait : D.cfg.ord.wait) * HOUR > now) return; P.deleteProperty(k); out.push([h, k.slice(3), q]); }); return out; });
  all.forEach(function (a) {
    if (a[0]) { const x = D.recs.filter(function (z) { return z.id === a[1] && !z.del; })[0]; if (x) heldOf_(x, a[2], D.cfg).forEach(function (k) { notify_(k, x, D.cfg); n++; }); return; }
    ['onew', 'odone'].forEach(function (k) { const L = ordHeldOf_(D, a[1], a[2], k); if (L.length) { deliverO_(k, L, D.cfg, k + '|' + now + '|' + a[1]); n++; } });
  });
  if (all.length) bump_(); return n;
}

/* ---------- อีเมลของสั่งการ ---------- */
function ordMine_(o, c) { return units_(o.u).some(function (v) { return c.watch.indexOf(c.units.indexOf(v) >= 0 ? v : '*') >= 0; }); }      // เตือนเฉพาะข้อของหน่วยที่เลือก
// อีเมลตามกำหนดตั้งแต่วันนี้ไป 1 รายการ = 1 เรื่องของ 1 วัน
function ordPlan_(D, c, only) {
  const t = today_(), R = {}, N = c.ntf, A = liveOrds_(D).filter(function (o) { return o.s === OS_WAIT && ordMine_(o, c); }), put = function (d, k, o, left) { if (d < t || (only && d !== only)) return; const q = [d, k, left].join('|'); (R[q] = R[q] || { day: d, k: k, left: left, L: [] }).L.push(o); }, gap = function (a, b) { return Math.round((utc_(b) - utc_(a)) / 86400000); };
  A.forEach(function (o) {
    if (!o.du) return; if (N.odue.on) { if (N.odue.days) put(addDays_(o.du, -N.odue.days), 'odue', o, N.odue.days); if (N.odue.onday || !N.odue.days) put(o.du, 'odue', o, 0); }
    if (N.olate.on) { const g = gap(addDays_(o.du, 1), t); put(addDays_(o.du, 1 + (g > 0 ? Math.ceil(g / N.olate.every) * N.olate.every : 0)), 'olate', o, 0); }
  });
  if (N.osum.on) { let d = t; while (utc_(d).getUTCDay() !== N.osum.wd) d = addDays_(d, 1); A.forEach(function (o) { put(d, 'osum', o, 0); }); }
  return Object.keys(R).map(function (q) { return R[q]; }).filter(function (p) { return N[p.k].to.length; }).sort(function (a, b) { return a.day < b.day ? -1 : a.day > b.day ? 1 : 0; });
}
function ordReminders_(D) {
  if (Number(Utilities.formatDate(new Date(), CFG.TZ, 'H')) < 7) return; const t = today_(), jobs = ordPlan_(D, D.cfg.ord, t); if (!jobs.length) return;
  const sent = {}; tail_(TAB.mail, 400).forEach(function (r) { const a = String(r[2]).split('|'); if (a[1] === t && a[3]) a[3].split(',').forEach(function (i) { sent[[a[0], a[2], i].join('|')] = 1; }); });
  jobs.forEach(function (p) { const L = p.L.filter(function (o) { return !sent[[p.k, p.left, o.id].join('|')] && !(p.k === 'osum' && sent['osum|0|*']); }); if (L.length) deliverO_(p.k, L, D.cfg, [p.k, t, p.left, p.k === 'osum' ? '*' : L.map(function (o) { return o.id; }).join(',')].join('|'), p.left); });
}
// ผู้รับแต่ละคนได้ฉบับเดียว รวมเฉพาะข้อที่เกี่ยวกับเขา  ข้อที่ไม่มีใครมีอีเมล ส่งถึง Admin แทน
function deliverO_(k, L, cfg, key, left) {
  let res = 'ส่งแล้ว', to = {}; const c = cfg.ord, one = composeO_(k, L, c, left).subject;
  try {
    const n = c.ntf[k], names = L.map(function (o) { const a = []; n.to.forEach(function (q) { if (q === 'att') o.rec.ppl.forEach(function (p) { a.push(p.n); }); else if (q === 'team') cfg.team.forEach(function (p) { a.push(p.n); }); else if (q.indexOf('p:') === 0) a.push(q.slice(2)); }); return a; });
    const b = book2_([].concat.apply([], names).filter(function (v, i, a) { return a.indexOf(v) === i; }));
    L.forEach(function (o, i) { let m = names[i].map(function (v) { return b.by[v]; }).filter(Boolean); if (n.to.indexOf('admin') >= 0 || !m.length) m = m.concat(b.admins); m.filter(function (v, j) { return v && m.indexOf(v) === j; }).forEach(function (v) { (to[v] = to[v] || []).push(o); }); });
    const A = Object.keys(to); if (!A.length) res = 'ไม่มีผู้รับที่มีอีเมล'; if (MailApp.getRemainingDailyQuota() < A.length) throw new Error('โควตาอีเมลของวันนี้หมดแล้ว');
    A.forEach(function (v) { send_([v], composeO_(k, to[v], c, left)); });
  } catch (e) { res = 'ส่งไม่สำเร็จ: ' + (e && e.message ? e.message : e); trouble_('ส่งอีเมลไม่สำเร็จ', e); }
  append_(TAB.mail, HEAD.mail, [at_(Date.now()), one, key, Object.keys(to).length + ' คน', res]);
}
function composeO_(k, L, c, left) {
  const n = L.length, t = today_(), late = function (o) { return o.s === OS_WAIT && o.du && o.du < t; }, mt = L.every(function (o) { return o.m === L[0].m; }) ? ' จาก' + L[0].rec.name : '';
  const W = { onew: ['มีสั่งการใหม่ ' + n + ' ข้อ' + mt, 'มีข้อสั่งการใหม่ที่เกี่ยวข้องกับท่าน', 'เข้าสู่ระบบเพื่อดูรายละเอียดและลงผลการปฏิบัติ'], odue: [(left ? 'อีก ' + left + ' วัน ' : 'วันนี้ ') + 'ครบกำหนดสั่งการ ' + n + ' ข้อ', 'ข้อสั่งการต่อไปนี้ใกล้ครบกำหนด และยังอยู่ระหว่างดำเนินการ', 'ถ้าทำเสร็จแล้ว เข้าไปเปลี่ยนสถานะเป็น "' + OS_DONE + '" จะได้ไม่มีการเตือนซ้ำ'], olate: ['เลยกำหนดสั่งการ ' + n + ' ข้อ', 'ข้อสั่งการต่อไปนี้เลยกำหนดแล้ว และยังอยู่ระหว่างดำเนินการ', 'ระบบจะเตือนซ้ำทุก ' + c.ntf.olate.every + ' วัน จนกว่าจะเปลี่ยนสถานะ'], odone: ['ดำเนินการเรียบร้อย ' + n + ' ข้อ' + mt, 'ข้อสั่งการต่อไปนี้ดำเนินการเรียบร้อยแล้ว', ''], osum: ['สรุปสั่งการที่ยังค้าง ' + n + ' ข้อ', 'รายการที่ยังอยู่ระหว่างดำเนินการ เลยกำหนดแล้ว ' + L.filter(late).length + ' ข้อ', ''] }[k];
  const foot = 'อีเมลนี้ส่งอัตโนมัติจากระบบบันทึกการประชุม ฝูง.602 ไม่ต้องตอบกลับ', no = c.txt ? '' : 'อีเมลนี้ไม่มีเนื้อเรื่องสั่งการ ต้องเข้าสู่ระบบเพื่อเปิดดู', P = 'margin:0 0 12px;', td = 'padding:2px 14px 2px 0;vertical-align:top;';
  const rows = L.map(function (o) { return { h: o.rec.name + ' ข้อ ' + o.no, r: [['เรื่องสั่งการ', c.txt ? o.x : ''], ['ผู้สั่งการ', o.c], ['ผู้ปฏิบัติ', o.u], ['สถานะ', o.s], ['กำหนดเสร็จ', o.du ? th_(o.du) + (late(o) ? ' (เลยกำหนด)' : '') : '', late(o)], ['ผลการปฏิบัติ', c.txt ? o.r : '']].filter(function (q) { return q[1]; }) }; });
  const html = '<div style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.6;color:#0b1f38;max-width:560px;border:1px solid #cfc5b0;border-top:4px solid #bd9148;padding:18px"><p style="' + P + '">เรียน ผู้เกี่ยวข้อง</p><p style="' + P + '">' + esc_(W[1]) + '</p><table style="border-collapse:collapse;width:100%;border-bottom:1px solid #cfc5b0;margin:0 0 12px">' + rows.map(function (q) { return '<tr><td colspan="2" style="padding:10px 0 2px;border-top:1px solid #cfc5b0;font-weight:bold">' + esc_(q.h) + '</td></tr>' + q.r.map(function (z) { return '<tr><td style="' + td + 'color:#434d5a;white-space:nowrap">' + z[0] + '</td><td style="' + td + (z[2] ? 'color:#a3231b' : '') + '">' + esc_(z[1]).replace(/\n/g, '<br>') + '</td></tr>'; }).join('') + '<tr><td colspan="2" style="height:8px"></td></tr>'; }).join('') + '</table>' + [no, W[2]].filter(Boolean).map(function (q) { return '<p style="' + P + '">' + esc_(q) + '</p>'; }).join('') + '<p style="margin:0 0 14px"><a href="' + CFG.HUB + '" style="display:inline-block;background:#0f2a4a;color:#ffffff;text-decoration:none;padding:10px 18px;font-weight:bold">เปิดระบบ OPS 602</a></p><p style="margin:0;font-size:13px;color:#434d5a">' + foot + '</p></div>';
  return { subject: '[OPS 602] ' + W[0], html: html, text: ['เรียน ผู้เกี่ยวข้อง', '', W[1]].concat([].concat.apply([], rows.map(function (q) { return ['', q.h].concat(q.r.map(function (z) { return z[0] + ': ' + z[1]; })); })), ['', no, W[2], '', 'เปิดระบบ OPS 602: ' + CFG.HUB, foot]).join('\n') };
}
function ordSample_(k, D, c) {
  const t = today_(), A = liveOrds_(D).filter(function (o) { return ordMine_(o, c); }), late = function (o) { return o.s === OS_WAIT && o.du && o.du < t; }, pick = { onew: A.slice(-2), odue: A.filter(function (o) { return o.s === OS_WAIT && o.du >= t; }).slice(0, 1), olate: A.filter(late).slice(0, 3), odone: A.filter(function (o) { return o.s === OS_DONE; }).slice(-1), osum: A.filter(function (o) { return o.s === OS_WAIT; }).slice(0, 5) }[k] || [];
  const L = pick.length ? pick : [{ m: '-', no: 1, c: 'ผบ.บน.6', x: 'ตัวอย่างเรื่องสั่งการ', u: OUNITS[0], s: k === 'odone' ? OS_DONE : OS_WAIT, du: k === 'olate' ? addDays_(t, -1) : addDays_(t, c.ntf.odue.days), r: k === 'odone' ? 'ตัวอย่างผลการปฏิบัติ' : '', rec: { name: 'ประชุม (ตัวอย่าง)' } }], m = composeO_(k, L, c, c.ntf.odue.days);
  return { to: toText_(c.ntf[k]) || 'ยังไม่ได้เลือกผู้รับ', subject: m.subject, html: m.html };
}

/* =========================== ติดตั้ง =========================== */
function fileId_(s) { const m = /[-\w]{25,}/.exec(String(s || '')); return m ? m[0] : ''; }
function loginUrlOk_(u) { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u); }
function makeTab_(ss, name, head) { const sh = ss.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#1f3864').setFontColor('#ffffff'); sh.setFrozenRows(1); return sh; }
function sysCols_(sh) {
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0], c = cols_(h); let n = sh.getLastColumn();
  SYS.forEach(function (k) { if (c[k] !== undefined) return; n++; if (n > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), 1); sh.getRange(1, n).setValue(COLS[k][0]); sh.getRange(2, n, sh.getMaxRows() - 1, 1).setNumberFormat('@'); sh.hideColumns(n); });
}
// Run ครั้งแรก และทุกครั้งที่แก้ SETUP (Run ซ้ำได้ ไม่ลบข้อมูล)
function setup() {
  const sid = fileId_(SETUP.sheet), fid = fileId_(SETUP.backupFolder);
  if (!sid) throw new Error('ใส่ลิงก์ชีต "รวมประชุม" ในช่อง SETUP.sheet'); if (!fid) throw new Error('ใส่ลิงก์โฟลเดอร์สำรองในช่อง SETUP.backupFolder');
  if (!loginUrlOk_(SETUP.loginUrl)) throw new Error('SETUP.loginUrl ต้องเป็นที่อยู่ Web app ของ eadmin ที่ลงท้ายด้วย /exec');
  const mirror = SETUP.mirror.map(function (m) { const o = { from: fileId_(m.from), to: fileId_(m.to) }; if (!o.from || !o.to || o.from === o.to) throw new Error('SETUP.mirror: ใส่ลิงก์โฟลเดอร์ from และ to ให้ครบ และต้องไม่ใช่โฟลเดอร์เดียวกัน'); DriveApp.getFolderById(o.from).getName(); DriveApp.getFolderById(o.to).getName(); return o; });
  const ss = SpreadsheetApp.openById(sid); DriveApp.getFolderById(fid).getName();
  setProp_('SHEET_ID', sid); setProp_('BACKUP_ID', fid); setProp_('LOGIN_URL', SETUP.loginUrl); if (SETUP.mailKey) setProp_('MAIL_KEY', SETUP.mailKey); setProp_('MIRROR', JSON.stringify(mirror));
  copy_(stamp_() + ' ก่อนติดตั้งระบบ', MARK.edit, CFG.KEEP);
  ['moves', 'cfg', 'slog', 'use', 'mail'].forEach(function (k) { const sh = ss.getSheetByName(TAB[k]) || makeTab_(ss, TAB[k], HEAD[k]); if (k === 'moves') sh.getRange(1, 1, 1, HEAD.moves.length).setValues([HEAD.moves]); if (k === 'cfg') sh.hideSheet(); });
  let cfg = null; try { cfg = readCfg_(ss); } catch (e) { /* ครั้งแรก */ }
  if (!cfg) {
    const own = Object.keys(TAB).map(function (k) { return TAB[k]; }), groups = [], team = [];
    ss.getSheets().forEach(function (sh) { if (own.indexOf(sh.getName()) >= 0 || !sh.getLastRow()) return; const v = sh.getDataRange().getValues(), c = cols_(v[0]); if (c.name === undefined || c.date === undefined) return; const g = sh.getName(), first = String((v[1] || [])[c.name] || ''), m = /^(.*ครั้งที่)/.exec(first); groups.push({ id: g, name: g, pre: m ? m[1] : 'ประชุม ' + g + ' ครั้งที่', sl: c.slide !== undefined }); v.slice(1).forEach(function (r) { if (c.ppl !== undefined) people_(r[c.ppl]).forEach(function (p) { team.push(p); }); }); });
    if (!groups.length) throw new Error('ไม่พบแท็บที่มีหัวตาราง "ชื่อประชุม" และ "วันที่ประชุม"');
    cfg = cleanCfg_({ groups: groups, team: SETUP.team.map(person_).concat(team), st: BASE_ST, places: [], auto: { on: true, h: '2' }, ntf: firstNtf_() }, { groups: groups }); writeCfg_(ss, cfg);
  }
  cfg.groups.forEach(function (g) { sysCols_(ss.getSheetByName(g.id)); }); SpreadsheetApp.flush();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['tick', 'onSheetEdit'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(15).create(); ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss).onEdit().create();
  lock_(function () { const D = load_(); tidy_(D); SpreadsheetApp.flush(); syncFiles_(); bump_(); }); years_();
  const D = load_(), bad = D.recs.filter(function (x) { return !x.date; }); let mail = 'ยังไม่ได้ใส่ mailKey';
  if (prop_('MAIL_KEY')) { try { mail = 'Admin ที่มีอีเมล ' + book2_([]).admins.length + ' คน'; } catch (e) { mail = e.message; } } MailApp.getRemainingDailyQuota();
  Logger.log('ตั้งค่าเสร็จแล้ว: ' + D.recs.length + ' ประชุม ใน ' + cfg.groups.length + ' กลุ่ม / อีเมล: ' + mail + (bad.length ? ' / อ่านวันที่ไม่ได้: ' + bad.map(function (x) { return x.name; }).join(', ') : ''));
}
