// แท็บ "อบรม": งานอบรมสำหรับบุคคลภายนอก — สร้างลิงก์/QR ให้ผู้เข้าอบรม แล้วรับใบงาน PDF กลับเข้าระบบ (ไม่ผ่าน LINE)
import { h, mount, loading, errorBox, toast, actionButton, modal, fmtDate, fmtSize, driveUrl } from '../ui.js';
import { call } from '../api.js';
import { DEMO } from '../auth.js';
import { loadQr, drawQr } from './checkin.js';
import { loadXlsx } from './teacher.js';

let openId = null; // งานอบรมที่เปิดดูผลงานอยู่

const linkOf = (w) => {
  const u = new URL(`materials/${w.page}/index.html`, location.href);
  u.search = '';
  u.searchParams.set('w', w.id);
  if (DEMO) u.searchParams.set('demo', '');
  else u.searchParams.set('openExternalBrowser', '1'); // เปิดจาก LINE → เบราว์เซอร์ปกติ (บันทึก PDF ได้)
  return u.href.replace(/demo=(&|$)/, 'demo$1');
};
const thDate = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('th-TH', { dateStyle: 'medium' }) : '');

/** หน้า "งานอบรม" — แยกจากรายวิชา (ไม่มีชื่อวิชาและแท็บของวิชา) */
export function renderWorkshopsPage(root, ctx) {
  const body = h('div');
  mount(root,
    ctx.me.expired ? h('div', { class: 'banner bad' }, `สมาชิกหมดอายุเมื่อ ${ctx.me.expiresAt} — ดูข้อมูลได้อย่างเดียว ติดต่อผู้ดูแลระบบเพื่อต่ออายุ`) : null,
    h('div', { style: 'margin-bottom:1rem' },
      h('h1', {}, 'งานอบรม'),
      h('div', { class: 'muted small' }, 'สำหรับบุคคลภายนอก เช่น ผู้ประกอบการ · แยกจากรายวิชา ไม่ใช้รายชื่อนักศึกษา ผู้เข้าอบรมไม่ต้องล็อกอิน')),
    body);
  renderWorkshops(body, ctx).catch((e) => mount(body, errorBox(e)));
}

export async function renderWorkshops(body, ctx) {
  mount(body, loading());
  const { pages, workshops } = await call('listWorkshops');
  const reload = () => renderWorkshops(body, ctx);
  const detail = h('div');
  mount(body, h('div', { class: 'stack' },
    h('section', { class: 'card' },
      h('div', { class: 'row' },
        h('h2', { style: 'margin:0' }, `งานอบรม (${workshops.length})`),
        h('span', { class: 'spacer' }),
        h('button', { class: 'primary', onclick: async () => { if (await workshopForm(null, pages)) reload(); } }, '+ สร้างงานอบรม')),
      h('p', { class: 'muted small' }, 'ผู้เข้าอบรมไม่ต้องมีบัญชี: แจกลิงก์หรือ QR → ทำใบงานในหน้าสื่อ → กด "ส่งให้วิทยากร" ได้ PDF เข้า Drive และคำตอบเข้าระบบ · ส่งซ้ำจากเครื่องเดิม = แทนที่ฉบับเก่า'),
      workshops.length ? h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'งานอบรม'), h('th', {}, 'วันที่'), h('th', {}, 'สถานะ'), h('th', { class: 'num' }, 'ส่งแล้ว'), h('th', {}))),
        h('tbody', {}, workshops.map((w) => h('tr', {},
          h('td', {}, h('div', {}, h('b', {}, w.title)), h('div', { class: 'muted small' }, [w.place, w.pageLabel].filter(Boolean).join(' · '))),
          h('td', { class: 'nowrap' }, thDate(w.date) || '—'),
          h('td', {}, w.open ? h('span', { class: 'chip ok' }, 'เปิดรับ') : h('span', { class: 'chip' }, 'ปิดรับ')),
          h('td', { class: 'num' }, String(w.submissions)),
          h('td', { class: 'nowrap' },
            h('button', { class: 'sm primary', onclick: () => { openId = w.id; showDetail(detail, w.id, pages, reload); } }, 'ผลงาน'),
            h('button', { class: 'sm', onclick: () => shareBox(w) }, 'ลิงก์ / QR'),
            actionButton(w.open ? 'ปิดรับ' : 'เปิดรับ', async () => {
              await call('saveWorkshop', { ...w, open: !w.open });
              toast(w.open ? 'ปิดรับผลงานแล้ว' : 'เปิดรับผลงานแล้ว');
              reload();
            }, { class: 'sm ghost' })))))))
        : h('p', { class: 'muted' }, 'ยังไม่มีงานอบรม กด "+ สร้างงานอบรม" แล้วเลือกหน้าสื่อ')),
    detail));
  if (openId && workshops.some((w) => w.id === openId)) showDetail(detail, openId, pages, reload);
}

async function showDetail(holder, id, pages, reloadList) {
  mount(holder, h('section', { class: 'card' }, loading()));
  const { workshop: w, submissions: subs } = await call('workshopSubmissions', { id });
  const close = () => { openId = null; mount(holder); };
  mount(holder, h('section', { class: 'card' },
    h('div', { class: 'row' },
      h('h2', { style: 'margin:0' }, `${w.title} · ส่งแล้ว ${subs.length} ราย`),
      h('span', { class: 'spacer' }),
      subs.length ? actionButton('ดาวน์โหลด Excel', () => exportXlsx(w, subs), { class: 'sm' }) : null,
      h('button', { class: 'sm', onclick: async () => { if (await workshopForm(w, pages)) { reloadList(); } } }, 'แก้ไข'),
      h('button', { class: 'sm ghost danger', onclick: async () => { if (await deleteBox(w, subs.length)) { close(); reloadList(); } } }, 'ลบ'),
      h('button', { class: 'sm ghost', onclick: close }, 'ปิด')),
    w.note ? h('p', { class: 'muted small' }, w.note) : null,
    DEMO ? h('p', { class: 'muted small' }, 'โหมดทดลอง: ไม่ได้เก็บไฟล์ PDF จริง ลิงก์ไฟล์จึงเปิดไม่ได้') : null,
    subs.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'ผู้เข้าอบรม'), h('th', {}, 'อำเภอ'), h('th', {}, 'ไฟล์'), h('th', {}, 'ส่งล่าสุด'), h('th', {}))),
      h('tbody', {}, subs.map((s) => h('tr', {},
        h('td', {}, h('div', {}, h('b', {}, s.business)), h('div', { class: 'muted small' }, s.name, s.phone ? ' · ' + s.phone : '')),
        h('td', {}, s.district || '—'),
        h('td', {}, s.files.map((f) => h('div', { class: 'small' },
          h('a', { href: driveUrl(f.id), target: '_blank', rel: 'noopener' }, f.kind === 'report' ? '📄 ใบงาน PDF' : '📎 ' + f.name.replace(/^.*\) /, '')),
          ` (${fmtSize(f.size)})`))),
        h('td', { class: 'nowrap small' }, fmtDate(s.updatedAt), s.count > 1 ? h('div', { class: 'muted' }, `ส่ง ${s.count} ครั้ง`) : null),
        h('td', {}, h('button', { class: 'sm', onclick: () => answersBox(s) }, 'ดูคำตอบ')))))))
      : h('p', { class: 'muted' }, 'ยังไม่มีผลงาน · กด "ลิงก์ / QR" เพื่อแจกผู้เข้าอบรม')));
  holder.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const LABELS = [['a1', 'สรุปกิจการ'], ['S', 'จุดแข็ง (S)'], ['W', 'จุดอ่อน (W)'], ['O', 'โอกาส (O)'], ['T', 'อุปสรรค (T)'],
  ['SO', 'SO รุก'], ['WO', 'WO ปรับ'], ['ST', 'ST ตั้งรับ'], ['WT', 'WT ระวัง'], ['idea', 'ประสบการณ์ท่องเที่ยว'], ['promo', 'ข้อความแนะนำกิจการ']];
const INFO = [['type', 'ประเภท'], ['product', 'สินค้า/บริการ'], ['customer', 'ลูกค้า'], ['channel', 'ช่องทาง'], ['facts', 'จุดเด่น'], ['problem', 'ปัญหา'],
  ['nearby', 'ของดีใกล้กิจการ'], ['season', 'ฤดูกาล'], ['resources', 'คนและงบ'], ['goal', 'เป้าหมาย 1 ปี']];
const planText = (plan) => (plan || []).map((r, i) => `${i + 1}. ${r[0]}${r[1] ? ' · ' + r[1] : ''}${r[2] ? ' · เสร็จ ' + r[2] : ''}${r[3] ? ' · วัดผล ' + r[3] : ''}`).join('\n');

function answersBox(s) {
  const d = s.data || {};
  const info = d.info || {};
  const a = d.answers || {};
  const block = (label, text) => (text ? h('div', { style: 'margin-bottom:.75rem' }, h('div', { class: 'small muted' }, label), h('div', { style: 'white-space:pre-wrap' }, text)) : null);
  return modal(`${s.business} · ${s.name}`, h('div', { style: 'max-height:65vh;overflow:auto' },
    INFO.map(([k, l]) => block(l, info[k])),
    LABELS.map(([k, l]) => block(l, a[k])),
    block('แผน 30 วัน', planText(d.plan))));
}

async function exportXlsx(w, subs) {
  const XLSX = await loadXlsx();
  const head = ['ส่งล่าสุด', 'ชื่อ', 'กิจการ', 'อำเภอ', 'โทร', ...INFO.map(([, l]) => l), ...LABELS.map(([, l]) => l), 'แผน 30 วัน', 'ใบงาน PDF'];
  const rows = subs.map((s) => {
    const d = s.data || {};
    const rep = s.files.find((f) => f.kind === 'report');
    return [fmtDate(s.updatedAt), s.name, s.business, s.district, s.phone,
      ...INFO.map(([k]) => (d.info || {})[k] || ''), ...LABELS.map(([k]) => (d.answers || {})[k] || ''), planText(d.plan), rep ? driveUrl(rep.id) : ''];
  });
  const ws = XLSX.utils.aoa_to_sheet([[w.title + (w.date ? ' · ' + thDate(w.date) : '')], [], head, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ผลงาน');
  XLSX.writeFile(wb, `อบรม-${w.title}`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) + '.xlsx');
}

function workshopForm(w, pages) {
  const f = {
    title: h('input', { value: w?.title || '', maxlength: 200, placeholder: 'เช่น อบรม SWOT ผู้ประกอบการ อ.แม่สะเรียง' }),
    place: h('input', { value: w?.place || '', maxlength: 200, placeholder: 'สถานที่ (ไม่บังคับ)' }),
    date: h('input', { type: 'date', value: w?.date || '' }),
    page: h('select', {}, pages.map((p) => h('option', { value: p.id, selected: (w?.page || pages[0].id) === p.id }, p.label))),
    note: h('textarea', { value: w?.note || '', maxlength: 1000, placeholder: 'บันทึกสำหรับตัวเอง (ผู้เข้าอบรมไม่เห็น)', style: 'min-height:60px' })
  };
  const field = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  return modal(w ? 'แก้ไขงานอบรม' : 'สร้างงานอบรม', h('div', { class: 'form' },
    field('ชื่องานอบรม (ผู้เข้าอบรมเห็น)', f.title),
    h('div', { class: 'form-2' }, field('วันที่', f.date), field('สถานที่', f.place)),
    field('หน้าสื่อ / ใบงาน', f.page),
    field('บันทึก', f.note)),
  [{
    label: 'บันทึก',
    run: async () => {
      const saved = await call('saveWorkshop', { id: w?.id, title: f.title.value.trim(), place: f.place.value.trim(), date: f.date.value, page: f.page.value, note: f.note.value.trim() });
      toast('บันทึกแล้ว');
      if (!w) shareBox(saved);
      return saved;
    }
  }]);
}

async function shareBox(w) {
  const url = linkOf(w);
  const canvas = h('canvas', { class: 'qr', style: 'width:min(320px,70vw);height:auto;display:block;margin:0 auto', role: 'img', 'aria-label': 'QR ไปหน้าใบงาน' });
  const box = modal(`ลิงก์ให้ผู้เข้าอบรม · ${w.title}`, h('div', { class: 'stack' },
    canvas,
    h('input', { value: url, readonly: true, style: 'width:100%', onfocus: (e) => e.target.select() }),
    h('div', { class: 'row' },
      actionButton('คัดลอกลิงก์', async () => { await navigator.clipboard.writeText(url); toast('คัดลอกลิงก์แล้ว'); }, { class: 'sm' }),
      h('a', { class: 'btn sm', href: url, target: '_blank', rel: 'noopener' }, 'เปิดหน้าใบงาน'),
      h('button', { class: 'sm', onclick: () => canvas.requestFullscreen?.() }, 'QR เต็มจอ')),
    h('p', { class: 'muted small' }, 'ขึ้น QR บนจอให้สแกน หรือส่งลิงก์ในกลุ่ม LINE · เปิดจาก LINE แล้วจะไปที่เบราว์เซอร์ปกติ · ปิดรับเมื่อจบงาน')));
  try { drawQr(await loadQr(), canvas, url); } catch (e) { canvas.replaceWith(h('p', { class: 'muted' }, e.message)); }
  return box;
}

function deleteBox(w, count) {
  const confirm = h('input', { placeholder: w.title });
  return modal('ลบงานอบรม', h('div', { class: 'form' },
    h('p', {}, count ? `มีผลงาน ${count} ชิ้น ไฟล์ PDF จะถูกย้ายไปถังขยะของ Drive และคำตอบจะหายจากระบบ — ดาวน์โหลด Excel เก็บไว้ก่อน` : 'ยังไม่มีผลงาน ลบได้เลย'),
    count ? h('label', { class: 'field' }, h('span', {}, 'พิมพ์ชื่องานอบรมเพื่อยืนยัน'), confirm) : null),
  [{ label: 'ลบงานอบรม', class: 'danger', run: async () => { await call('deleteWorkshop', { id: w.id, confirm: confirm.value.trim() }); toast('ลบแล้ว'); } }]);
}
