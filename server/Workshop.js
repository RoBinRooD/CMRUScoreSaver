/*
 * Workshop — งานอบรมสำหรับบุคคลภายนอก (เช่น ผู้ประกอบการ) ที่ไม่มีบัญชีมหาวิทยาลัย
 * อาจารย์สร้างงานอบรมในแท็บ "อบรม" → ได้ลิงก์/QR ไปหน้าสื่อ materials/<page>/index.html?w=<id>
 * ผู้เข้าอบรมทำใบงานในหน้าสื่อ เบราว์เซอร์สร้าง PDF แล้วส่งเข้าระบบโดยไม่ต้องล็อกอิน (workshopSubmit)
 * ไฟล์อยู่ใน Drive: <root>/อบรม/<ชื่องาน [id]>/ · คำตอบในใบงานเก็บเป็น JSON ในแท็บ WorkshopSubmissions
 *
 * id ของงานอบรมยาวและสุ่ม ใช้เป็นรหัสเข้าร่วม (ใครมีลิงก์ก็ส่งได้ จนกว่าอาจารย์ปิดรับ)
 * ส่งซ้ำจากเครื่องเดิม = แทนที่ของเดิม (เบราว์เซอร์จำ token สุ่มไว้ เก็บแค่ hash ในชีต)
 */

var WORKSHOP_PAGES = { 'swot-mhs': 'SWOT ส่งเสริมการท่องเที่ยว แม่ฮ่องสอนตอนล่าง' };
var WORKSHOP_MAX_FILE_MB = 12;
var WORKSHOP_MAX_TOTAL_MB = 20;
var WORKSHOP_MAX_FILES = 3;
var WORKSHOP_MAX_SUBMISSIONS = 400;
var WORKSHOP_DATA_MAX = 40000;          // ตัวอักษร — เซลล์ Google Sheet รับได้ 50,000

function workshopRow_(id) {
  return find_(rows_('Workshops'), function (r) { return r.id === id; });
}

function requireWorkshopOwner_(user, id) {
  requireTeacher_(user);
  var w = workshopRow_(str_(id, 40));
  if (!w || w.owner !== user.email) throw new Error('ไม่พบงานอบรมนี้');
  return w;
}

function workshopSubmissions_(id) {
  return rows_('WorkshopSubmissions').filter(function (r) { return r.workshopId === id; });
}

function workshopView_(w) {
  var subs = workshopSubmissions_(w.id);
  return {
    id: w.id, title: w.title, place: w.place, date: w.date, page: w.page, pageLabel: WORKSHOP_PAGES[w.page] || w.page,
    open: w.status === 'open', note: w.note, createdAt: w.createdAt,
    submissions: subs.length,
    lastAt: subs.reduce(function (m, s) { return s.updatedAt > m ? s.updatedAt : m; }, '')
  };
}

/* ---------- อาจารย์ ---------- */

function apiListWorkshops_(user) {
  requireTeacher_(user);
  return {
    pages: Object.keys(WORKSHOP_PAGES).map(function (k) { return { id: k, label: WORKSHOP_PAGES[k] }; }),
    workshops: rows_('Workshops').filter(function (w) { return w.owner === user.email; })
      .map(workshopView_)
      .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; })
  };
}

function apiSaveWorkshop_(user, p) {
  requireTeacher_(user);
  var title = str_(p.title, 200);
  if (!title) throw new Error('ใส่ชื่องานอบรม');
  var page = str_(p.page, 40);
  if (!hasOwn_(WORKSHOP_PAGES, page)) throw new Error('ไม่รู้จักหน้าสื่อ ' + page);
  var date = str_(p.date, 10);
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันที่ไม่ถูกต้อง');
  var w = p.id ? requireWorkshopOwner_(user, p.id) : null;
  if (!w) {
    if (rows_('Workshops').filter(function (x) { return x.owner === user.email; }).length >= 200) throw new Error('สร้างงานอบรมได้สูงสุด 200 งาน');
    w = { id: uid_('W') + uid_('').slice(0, 8), owner: user.email, createdAt: now_(), status: 'open' };
  }
  w.title = title;
  w.place = str_(p.place, 200);
  w.date = date;
  w.page = page;
  w.note = str_(p.note, 1000);
  if (p.open !== undefined) w.status = p.open ? 'open' : 'closed';
  if (w._row) update_('Workshops', w); else insert_('Workshops', w);
  return workshopView_(w);
}

function apiDeleteWorkshop_(user, p) {
  var w = requireWorkshopOwner_(user, p.id);
  var subs = workshopSubmissions_(w.id);
  if (subs.length && str_(p.confirm, 200) !== w.title) throw new Error('มีผลงานส่งเข้ามาแล้ว ' + subs.length + ' ชิ้น — พิมพ์ชื่องานอบรมให้ตรงเพื่อยืนยันการลบ');
  subs.forEach(function (s) { parseJson_(s.files, []).forEach(function (f) { trashFile_(f.id); }); });
  remove_('WorkshopSubmissions', function (r) { return r.workshopId === w.id; });
  remove_('Workshops', function (r) { return r.id === w.id; });
  return { removed: subs.length };
}

function apiWorkshopSubmissions_(user, p) {
  var w = requireWorkshopOwner_(user, p.id);
  return {
    workshop: workshopView_(w),
    submissions: workshopSubmissions_(w.id).map(function (s) {
      return {
        id: s.id, name: s.name, business: s.business, district: s.district, phone: s.phone,
        files: parseJson_(s.files, []), data: parseJson_(s.data, {}),
        submittedAt: s.submittedAt, updatedAt: s.updatedAt, count: Number(s.count) || 1
      };
    }).sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; })
  };
}

/* ---------- ผู้เข้าอบรม (ไม่ต้องล็อกอิน) ---------- */

function openWorkshop_(id) {
  var w = workshopRow_(str_(id, 40));
  if (!w) throw new Error('ไม่พบงานอบรมนี้ — ตรวจลิงก์อีกครั้ง หรือขอลิงก์ใหม่จากวิทยากร');
  return w;
}

function apiWorkshopInfo_(user, p) {
  var w = openWorkshop_(p.id);
  var mine = p.token ? workshopByToken_(w.id, String(p.token)) : null;
  return {
    id: w.id, title: w.title, place: w.place, date: w.date, page: w.page, open: w.status === 'open',
    submittedAt: mine ? mine.updatedAt : ''
  };
}

function workshopByToken_(workshopId, token) {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
  var h = checkinHash_('ws:' + token);
  return find_(rows_('WorkshopSubmissions'), function (r) { return r.workshopId === workshopId && r.tokenHash === h; });
}

/** base64 → byte[] ที่ขึ้นต้นด้วย %PDF */
function workshopPdfBytes_(b64) {
  b64 = String(b64 || '');
  if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) throw new Error('ไฟล์ไม่ถูกต้อง');
  var bytes = base64Bytes_(b64);
  if (!(bytes.length > 4 && bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70)) {
    throw new Error('รับเฉพาะไฟล์ PDF');
  }
  return bytes;
}

/**
 * { id, token, name, business, district, phone, data: {...}, files: [{ name, kind: 'report'|'extra', b64 }] }
 * สร้างไฟล์ใน Drive ก่อน (ช้า) แล้วค่อยเข้า lock เขียนแถว — คนส่งพร้อมกันทั้งห้องจะได้ไม่รอคิวนาน
 */
function apiWorkshopSubmit_(user, p) {
  var w = openWorkshop_(p.id);
  if (w.status !== 'open') throw new Error('งานอบรมนี้ปิดรับผลงานแล้ว — ติดต่อวิทยากร');
  var token = String(p.token || '');
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) throw new Error('คำขอไม่ถูกต้อง — โหลดหน้าใหม่แล้วลองอีกครั้ง');
  var name = str_(p.name, 200);
  var business = str_(p.business, 200);
  if (!name) throw new Error('ใส่ชื่อ-นามสกุลก่อนส่ง');
  if (!business) throw new Error('ใส่ชื่อกิจการก่อนส่ง');
  var files = Array.isArray(p.files) ? p.files : [];
  if (!files.length) throw new Error('ไม่มีไฟล์ PDF');
  if (files.length > WORKSHOP_MAX_FILES) throw new Error('ส่งได้สูงสุด ' + WORKSHOP_MAX_FILES + ' ไฟล์');
  var data = JSON.stringify(p.data && typeof p.data === 'object' ? p.data : {});
  if (data.length > WORKSHOP_DATA_MAX) throw new Error('ข้อความในใบงานยาวเกินไป ลองตัดให้สั้นลง');

  rateLimit_('ws_all', 1500, 3600, 'ระบบรับงานจำนวนมากอยู่ กรุณารอสักครู่แล้วลองใหม่')();
  rateLimit_('ws_' + w.id, 600, 3600, 'มีการส่งงานจำนวนมาก กรุณารอสักครู่แล้วลองใหม่')();
  rateLimit_('wst_' + checkinHash_(token), 20, 3600, 'ส่งบ่อยเกินไป กรุณารอสักครู่')();

  var total = 0;
  var blobs = files.map(function (f) {
    var bytes = workshopPdfBytes_(f && f.b64);
    if (bytes.length > WORKSHOP_MAX_FILE_MB * 1048576) throw new Error('ไฟล์ใหญ่เกิน ' + WORKSHOP_MAX_FILE_MB + ' MB');
    total += bytes.length;
    return { bytes: bytes, kind: f.kind === 'extra' ? 'extra' : 'report', name: safeName_(f.name).replace(/\.pdf$/i, '') };
  });
  if (total > WORKSHOP_MAX_TOTAL_MB * 1048576) throw new Error('ไฟล์รวมกันใหญ่เกิน ' + WORKSHOP_MAX_TOTAL_MB + ' MB');

  var who = safeName_(business + ' - ' + name);
  var folderId = workshopFolderId_(w);
  var saved = blobs.map(function (b, i) {
    var fname = b.kind === 'report' ? who + ' (ใบงาน).pdf' : who + ' (แนบ ' + i + ') ' + b.name + '.pdf';
    var f = saveWorkshopPdf_(folderId, fname, b.bytes, 'ผลงานอบรม ' + w.title + ' · ' + name + ' · ' + business);
    return { id: f.id, name: fname, size: b.bytes.length, kind: b.kind };
  });

  return withLock_(function () {
    resetCache_();
    var fresh = workshopRow_(w.id);
    if (!fresh || fresh.status !== 'open') {
      saved.forEach(function (f) { trashFile_(f.id); });
      throw new Error('งานอบรมนี้ปิดรับผลงานแล้ว — ติดต่อวิทยากร');
    }
    var row = workshopByToken_(w.id, token);
    if (!row && workshopSubmissions_(w.id).length >= WORKSHOP_MAX_SUBMISSIONS) {
      saved.forEach(function (f) { trashFile_(f.id); });
      throw new Error('งานอบรมนี้รับผลงานครบ ' + WORKSHOP_MAX_SUBMISSIONS + ' ชิ้นแล้ว');
    }
    var old = row ? parseJson_(row.files, []) : [];
    var at = now_();
    if (!row) row = { id: uid_('S'), workshopId: w.id, tokenHash: checkinHash_('ws:' + token), submittedAt: at, count: '0' };
    row.name = name;
    row.business = business;
    row.district = str_(p.district, 100);
    row.phone = str_(p.phone, 40);
    row.files = JSON.stringify(saved);
    row.data = data;
    row.updatedAt = at;
    row.count = String((Number(row.count) || 0) + 1);
    if (row._row) update_('WorkshopSubmissions', row); else insert_('WorkshopSubmissions', row);
    old.forEach(function (f) { trashFile_(f.id); });
    return { submittedAt: at, replaced: old.length > 0, files: saved.length };
  });
}

/* ---------- Google Drive (โหมดทดลองเขียนทับ) ---------- */

function base64Bytes_(b64) {
  return Utilities.base64Decode(b64);
}

/** <root>/อบรม/<ชื่องาน [id]> — แชร์ให้อาจารย์เจ้าของงาน (ถ้าไม่ใช่เจ้าของสคริปต์) */
function workshopFolderId_(w) {
  var root = settings_().rootFolderId;
  if (!root) throw new Error('ยังไม่ได้ตั้งค่า rootFolderId — รัน setup()');
  var id = ensureFolder_(ensureFolder_(root, 'อบรม'), safeName_(w.title + ' [' + w.id + ']'));
  var key = 'wsshare_' + id;
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty(key) && w.owner !== Session.getEffectiveUser().getEmail().toLowerCase()) {
    shareReader_(id, w.owner);
    props.setProperty(key, '1');
  }
  return id;
}

function saveWorkshopPdf_(folderId, name, bytes, description) {
  var file = DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(bytes, 'application/pdf', name));
  file.setDescription(description);
  return { id: file.getId() };
}
