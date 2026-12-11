const test = require('node:test');
const assert = require('node:assert');
const { loadBackend } = require('./backend');

const T = 'teacher@demo.ac.th';
const T2 = 'teacher2@demo.ac.th';
const PDF = Buffer.from('%PDF-1.4\n% test\n').toString('base64');
const TOKEN = 'tok_abcdefghijklmnopqrstuvwxyz';

function setup() {
  const b = loadBackend();
  const w = b.ok(T, 'saveWorkshop', { title: 'SWOT แม่สะเรียง', place: 'แม่สะเรียง', date: '2026-12-20', page: 'swot-mhs' });
  const submit = (extra = {}) => b.call(null, 'workshopSubmit', {
    id: w.id, token: TOKEN, name: 'นางสมศรี ใจดี', business: 'โฮมสเตย์ริมยวม', district: 'แม่สะเรียง',
    data: { S: 'วิวแม่น้ำ' }, files: [{ name: 'report.pdf', kind: 'report', b64: PDF }], ...extra
  });
  return { ...b, w, submit };
}

test('teacher creates a workshop; info is public', () => {
  const { call, w } = setup();
  assert.ok(w.id.length >= 10);
  assert.strictEqual(w.open, true);
  const info = call(null, 'workshopInfo', { id: w.id });
  assert.ok(info.ok);
  assert.strictEqual(info.data.title, 'SWOT แม่สะเรียง');
  assert.strictEqual(call(null, 'workshopInfo', { id: 'nope' }).ok, false);
});

test('participant submits without login, resubmit replaces', () => {
  const { ok, submit, db, w } = setup();
  const r1 = submit();
  assert.ok(r1.ok, r1.error);
  assert.strictEqual(r1.data.replaced, false);
  const first = ok(T, 'workshopSubmissions', { id: w.id }).submissions;
  assert.strictEqual(first.length, 1);
  assert.strictEqual(first[0].data.S, 'วิวแม่น้ำ');
  assert.strictEqual(first[0].files[0].kind, 'report');
  assert.ok(!('tokenHash' in first[0]));
  const oldFile = first[0].files[0].id;

  const r2 = submit({ data: { S: 'แก้แล้ว' } });
  assert.ok(r2.ok, r2.error);
  assert.strictEqual(r2.data.replaced, true);
  const second = ok(T, 'workshopSubmissions', { id: w.id }).submissions;
  assert.strictEqual(second.length, 1);
  assert.strictEqual(second[0].data.S, 'แก้แล้ว');
  assert.strictEqual(second[0].count, 2);
  assert.strictEqual(db()._files[oldFile].trashed, true);

  // อีกเครื่อง (token อื่น) = อีกคน
  assert.ok(submit({ token: 'another_token_123456789' }).ok);
  assert.strictEqual(ok(T, 'workshopSubmissions', { id: w.id }).submissions.length, 2);
  assert.strictEqual(ok(T, 'listWorkshops').workshops[0].submissions, 2);
});

test('rejects non-PDF, missing name, closed workshop', () => {
  const { ok, submit, w } = setup();
  assert.match(submit({ files: [{ name: 'x.pdf', b64: Buffer.from('hello world').toString('base64') }] }).error, /PDF/);
  assert.match(submit({ name: '' }).error, /ชื่อ/);
  assert.match(submit({ files: [] }).error, /PDF/);
  assert.match(submit({ token: 'short' }).error, /ไม่ถูกต้อง/);
  ok(T, 'saveWorkshop', { id: w.id, title: w.title, page: 'swot-mhs', open: false });
  assert.match(submit().error, /ปิดรับ/);
});

test('only the owner sees or edits a workshop', () => {
  const { call, w, submit } = setup();
  submit();
  assert.strictEqual(call(T2, 'listWorkshops').data.workshops.length, 0);
  assert.match(call(T2, 'workshopSubmissions', { id: w.id }).error, /ไม่พบ/);
  assert.match(call(T2, 'saveWorkshop', { id: w.id, title: 'x', page: 'swot-mhs' }).error, /ไม่พบ/);
  assert.match(call(T2, 'deleteWorkshop', { id: w.id }).error, /ไม่พบ/);
  // ไม่ล็อกอิน เรียกคำสั่งอาจารย์ไม่ได้
  assert.strictEqual(call(null, 'workshopSubmissions', { id: w.id }).ok, false);
  assert.strictEqual(call(null, 'listWorkshops').ok, false);
});

test('delete needs title confirmation once there are submissions', () => {
  const { call, ok, w, submit, db } = setup();
  submit();
  assert.match(call(T, 'deleteWorkshop', { id: w.id }).error, /ยืนยัน/);
  const r = ok(T, 'deleteWorkshop', { id: w.id, confirm: w.title });
  assert.strictEqual(r.removed, 1);
  assert.strictEqual(db().WorkshopSubmissions.length, 0);
  assert.strictEqual(call(null, 'workshopInfo', { id: w.id }).ok, false);
});

test('rejects unknown page and bad date', () => {
  const { call } = setup();
  assert.match(call(T, 'saveWorkshop', { title: 'x', page: '../evil' }).error, /ไม่รู้จัก/);
  assert.match(call(T, 'saveWorkshop', { title: 'x', page: 'swot-mhs', date: 'tomorrow' }).error, /วันที่/);
});
