/*
 * SWOT ส่งเสริมการท่องเที่ยว แม่ฮ่องสอนตอนล่าง — ใบงานออนไลน์สำหรับผู้ประกอบการ
 * กรอกข้อมูลกิจการ → คำสั่ง AI 8 ขั้น (ขั้นหลังดึงคำตอบขั้นก่อนมาใส่ให้เอง) → วางคำตอบ
 * → เบราว์เซอร์วาดใบงานลง canvas แล้วรวมเป็น PDF (ไม่ใช้ไลบรารีภายนอก ภาษาไทยออกถูกเพราะเบราว์เซอร์วาดตัวอักษรเอง)
 * → ส่ง PDF + คำตอบ (JSON) เข้าระบบ CMRUScoreSaver ผ่านคำสั่ง workshopSubmit (ไม่ต้องล็อกอิน)
 *
 * ลิงก์จากวิทยากร: index.html?w=<รหัสงานอบรม> · โหมดทดลอง: เติม &demo (ใช้ข้อมูลทดลองเดียวกับหน้าระบบ)
 */
(function () {
  'use strict';
  const { store, checklist, esc, $, $$ } = Lesson;
  const qs = new URLSearchParams(location.search);
  const DEMO = qs.has('demo');

  /* ---------- งานอบรม + token ของเครื่องนี้ ---------- */
  const wsId = (qs.get('w') || store.get('w', '') || '').replace(/[^\w-]/g, '').slice(0, 40);
  if (qs.get('w')) store.set('w', wsId);
  let token = store.get('token', '');
  if (!/^[\w-]{20,80}$/.test(token)) {
    const b = new Uint8Array(24);
    crypto.getRandomValues(b);
    token = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    store.set('token', token);
  }
  let workshop = null;

  /* ---------- เรียกระบบ ---------- */
  let demoReady;
  function loadDemo() {
    const files = ['js/grade.js', 'server/Code.js', 'server/Db.js', 'server/Auth.js', 'server/Api.js', 'server/Upload.js', 'server/Groups.js',
      'server/Syllabus.js', 'server/Board.js', 'server/Dashboard.js', 'server/Leave.js', 'server/CheckIn.js', 'server/Teachers.js',
      'server/Workshop.js', 'server/Setup.js', 'js/mock/memory-backend.js'];
    demoReady = demoReady || files.reduce((p, f) => p.then(() => new Promise((ok, bad) => {
      const s = document.createElement('script');
      s.src = '../../' + f;
      s.onload = ok;
      s.onerror = () => bad(new Error('โหลด ' + f + ' ไม่ได้'));
      document.head.append(s);
    })), Promise.resolve());
    return demoReady;
  }
  async function api(action, payload) {
    let res;
    if (DEMO) {
      await loadDemo();
      res = JSON.parse(JSON.stringify(window.handleRequest_({ action, payload })));
    } else {
      const url = window.APP_CONFIG && window.APP_CONFIG.apiUrl;
      if (!url) throw new Error('ยังไม่ได้ตั้งค่าระบบ');
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, payload }) });
      if (!r.ok) throw new Error('เชื่อมต่อระบบไม่ได้ (' + r.status + ')');
      res = await r.json();
    }
    if (!res.ok) throw new Error(res.error);
    return res.data;
  }

  /* ---------- ข้อมูลกิจการ ---------- */
  const DISTRICTS = ['แม่สะเรียง', 'แม่ลาน้อย', 'สบเมย', 'ขุนยวม', 'อื่น ๆ'];
  const TYPES = ['ที่พัก / โฮมสเตย์', 'ร้านอาหาร / คาเฟ่', 'ของฝาก / OTOP / อาหารแปรรูป', 'ผ้าทอ / หัตถกรรม', 'นำเที่ยว / รถรับส่ง / กิจกรรม', 'เกษตร / ฟาร์มท่องเที่ยว', 'อื่น ๆ'];
  const F = [
    { k: 'name', l: 'ชื่อ-นามสกุล ผู้เข้าอบรม', h: 'เช่น นางสมศรี ใจดี', t: 1, need: 1 },
    { k: 'business', l: 'ชื่อกิจการ', h: 'เช่น บ้านสวนริมยวม', t: 1, need: 1 },
    { k: 'district', l: 'อำเภอ', sel: DISTRICTS },
    { k: 'type', l: 'ประเภทกิจการ', sel: TYPES },
    { k: 'phone', l: 'เบอร์โทร (ไม่บังคับ)', h: 'ให้วิทยากรติดต่อกลับได้', t: 1 },
    { k: 'product', l: 'ขายอะไร / ให้บริการอะไร', h: 'เช่น ห้องพัก 4 ห้อง อาหารเช้า พาเดินสวน', t: 1 },
    { k: 'customer', l: 'ลูกค้าตอนนี้คือใคร', h: 'เช่น ข้าราชการมาประชุม นักท่องเที่ยวขับรถผ่าน', t: 1 },
    { k: 'channel', l: 'ลูกค้ารู้จักและจองทางไหน', h: 'เช่น ปากต่อปาก เพจ Facebook โทรจอง', t: 1 },
    { k: 'facts', l: 'จุดเด่นที่ยืนยันได้', s: 'ของจริง ที่ลูกค้าชม หรือมีหลักฐาน', h: 'เช่น บ้านไม้ติดแม่น้ำ อาหารปลูกเอง เจ้าของเล่าเรื่องชุมชนได้', t: 2, full: 1 },
    { k: 'problem', l: 'ปัญหาที่เจอตอนนี้', h: 'เช่น คนจองน้อยช่วงหน้าฝน ไม่มีรูปสวย ๆ ลงเพจ', t: 2 },
    { k: 'nearby', l: 'ของดีหรือที่เที่ยวใกล้กิจการ', h: 'เช่น วัด ตลาดเช้า น้ำตก หมู่บ้านทอผ้า ร้านกาแฟเพื่อนบ้าน', t: 2 },
    { k: 'season', l: 'ช่วงไหนขายดี / ช่วงไหนเงียบ', h: 'เช่น ดี พ.ย.–ม.ค. · เงียบ มิ.ย.–ก.ย.', t: 1 },
    { k: 'resources', l: 'คนและงบที่มี', h: 'เช่น 2 คน งบ 5,000 บาท มีมือถือ', t: 1 },
    { k: 'goal', l: 'อยากเห็นกิจการเป็นอย่างไรใน 1 ปี', h: 'เช่น มีลูกค้าหน้าฝนเพิ่ม มีแพ็กเกจกับเพื่อนบ้าน', t: 2, full: 1 }
  ];
  const EX = {
    name: 'ตัวอย่าง ผู้ประกอบการ', business: 'บ้านสวนริมยวม (สมมติ)', district: 'แม่สะเรียง', type: 'ที่พัก / โฮมสเตย์', phone: '',
    product: 'ห้องพัก 4 ห้อง อาหารเช้าจากสวน พาเดินสวนและริมน้ำ',
    customer: 'ข้าราชการที่มาประชุม และนักท่องเที่ยวที่ขับรถผ่านไปทางเหนือ',
    channel: 'ปากต่อปาก เพจ Facebook ที่ไม่ค่อยได้โพสต์ โทรจอง',
    facts: 'บ้านไม้ติดแม่น้ำยวม ผักและผลไม้ปลูกเอง เจ้าของเป็นคนในพื้นที่ เล่าเรื่องชุมชนและทำอาหารพื้นบ้านได้ ลูกค้ามักชมเรื่องความสงบและอาหาร',
    problem: 'หน้าฝนแทบไม่มีคนจอง ลูกค้าพักคืนเดียวแล้วไปต่อ ไม่มีรูปสวยลงเพจ ไม่รับจองออนไลน์',
    nearby: 'วัดในตัวอำเภอ ตลาดเช้า กลุ่มทอผ้าในหมู่บ้านใกล้เคียง ร้านกาแฟของเพื่อนบ้าน',
    season: 'ดี พ.ย.–ม.ค. · เงียบ มิ.ย.–ก.ย. และช่วงหมอกควัน มี.ค.–เม.ย.',
    resources: '2 คน (สามีภรรยา) งบ 5,000 บาท มีสมาร์ตโฟน',
    goal: 'มีลูกค้าช่วงหน้าฝนเพิ่ม ลูกค้าพักนานขึ้นเป็น 2 คืน มีแพ็กเกจร่วมกับกลุ่มทอผ้าและร้านกาแฟ'
  };
  let D = store.get('data', {});
  const val = (k) => String(D[k] || '').trim();

  $('#form').innerHTML = F.map((f) => `<div class="${f.full ? 'full' : ''}"><label for="f-${f.k}">${f.l}${f.s ? `<small>${f.s}</small>` : ''}</label>${
    f.sel ? `<select id="f-${f.k}" data-k="${f.k}"><option value="">— เลือก —</option>${f.sel.map((o) => `<option>${esc(o)}</option>`).join('')}</select>`
      : f.t === 2 ? `<textarea id="f-${f.k}" data-k="${f.k}" placeholder="${f.h}"></textarea>`
        : `<input type="text" id="f-${f.k}" data-k="${f.k}" placeholder="${f.h}">`}</div>`).join('');
  const fillForm = () => F.forEach((f) => { $('#f-' + f.k).value = D[f.k] || ''; });
  fillForm();
  let st;
  const onForm = (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    D[k] = e.target.value;
    store.set('data', D);
    renderPrompts();
    renderProgress();
    clearTimeout(st);
    $('#savedMsg').textContent = 'บันทึกแล้ว ✓';
    st = setTimeout(() => { $('#savedMsg').textContent = ''; }, 1600);
  };
  $('#form').addEventListener('input', onForm);
  $('#form').addEventListener('change', onForm);
  $('#exBtn').onclick = () => {
    D = Object.assign({}, EX, { name: val('name') || EX.name, phone: val('phone') });
    store.set('data', D);
    fillForm();
    renderPrompts();
    renderProgress();
    toast('ใส่ตัวอย่างแล้ว ลองเลื่อนลงไปดูคำสั่งขั้นที่ 1');
  };

  /* ---------- คำตอบในใบงาน ---------- */
  let A = store.get('answers', {});
  const ans = (k) => String(A[k] || '').trim();
  const PCOLS = ['งานที่จะทำ', 'ใครทำ', 'เสร็จเมื่อไร', 'วัดผลอย่างไร'];
  let PL = store.get('plan', [['', '', '', ''], ['', '', '', ''], ['', '', '', ''], ['', '', '', ''], ['', '', '', '']]);

  const who = () => [val('business'), val('type') && `(${val('type')})`, val('district') && `อ.${val('district').replace(/^อ\.?/, '')} จ.แม่ฮ่องสอน`].filter(Boolean).join(' ');
  const brief = () => ans('a1') || [val('product'), val('facts')].filter(Boolean).join(' · ');
  const END = ' ตอบเป็นภาษาไทยง่าย ๆ เป็นข้อสั้น ๆ ไม่เกินข้อละ 2 บรรทัด ใช้เฉพาะข้อมูลที่ฉันให้ ข้อไหนเดาหรือไม่แน่ใจให้เขียนกำกับว่า (ต้องตรวจสอบ) ห้ามแต่งตัวเลข รางวัล หรือรีวิว';

  /* ข้อความในคำสั่ง: string = ข้อความคงที่ · [ชื่อช่อง, ค่า] = ข้อมูลของท่าน (ว่าง = แดง) */
  const STEPS = [
    { n: 1, t: 'สรุปกิจการให้ชัด', why: 'ให้ AI ช่วยเรียบเรียงกิจการของท่านเป็น 5 บรรทัด และถามข้อมูลที่ยังขาด ใช้เป็นฐานของทุกขั้นถัดไป',
      parts: () => ['คุณเป็นที่ปรึกษาธุรกิจท่องเที่ยวชุมชนในจังหวัดแม่ฮ่องสอน ช่วยสรุปกิจการของฉัน กิจการ: ', ['ชื่อ/ประเภท/อำเภอ', who()],
        ' ขาย/ให้บริการ: ', ['สินค้าหรือบริการ', val('product')], ' ลูกค้าตอนนี้: ', ['ลูกค้า', val('customer')], ' ช่องทาง: ', ['ช่องทาง', val('channel')],
        ' จุดเด่นที่ยืนยันได้: ', ['จุดเด่น', val('facts')], ' ปัญหา: ', ['ปัญหา', val('problem')], ' เป้าหมาย 1 ปี: ', ['เป้าหมาย', val('goal')],
        ' สรุปเป็น 5 บรรทัด: กิจการคืออะไร ลูกค้าคือใคร เด่นตรงไหน ติดอะไร อยากไปทางไหน แล้วถามคำถามที่ยังขาดไม่เกิน 3 ข้อ', END],
      fields: [{ k: 'a1', l: 'สรุปกิจการ 5 บรรทัด', s: 'วางคำตอบจาก AI แล้วแก้ให้ตรงความจริง (ตอบคำถามที่ AI ถามไว้ในช่องนี้ได้เลย)' }] },
    { n: 2, t: 'จุดแข็ง (S)', why: 'สิ่งที่กิจการทำได้ดีหรือมีแต่เรา และนักท่องเที่ยวได้ประโยชน์อะไร',
      parts: () => ['คุณเป็นที่ปรึกษาธุรกิจท่องเที่ยวชุมชน กิจการของฉันคือ ', ['สรุปกิจการ (ขั้น 1)', brief()], ' จุดเด่นที่ยืนยันได้: ', ['จุดเด่น', val('facts')],
        ' ช่วยหาจุดแข็ง (Strength) 5 ข้อ ที่เป็นเรื่องภายในกิจการเอง เช่น ฝีมือ คน วัตถุดิบ ทำเล เรื่องราว ความสัมพันธ์กับชุมชน เรียงจากสำคัญที่สุด แต่ละข้อบอกด้วยว่านักท่องเที่ยวได้ประโยชน์อะไร', END],
      fields: [{ k: 'S', l: 'จุดแข็ง (S) ของกิจการ', s: 'เก็บเฉพาะข้อที่จริง ลบข้อที่ไม่ใช่ เติมข้อที่ AI ไม่รู้' }] },
    { n: 3, t: 'จุดอ่อน (W)', why: 'สิ่งที่เรายังขาด พร้อมวิธีแก้เล็ก ๆ ที่ทำได้เอง',
      parts: () => ['คุณเป็นที่ปรึกษาธุรกิจท่องเที่ยวชุมชน กิจการของฉันคือ ', ['สรุปกิจการ (ขั้น 1)', brief()], ' ปัญหาที่เจอ: ', ['ปัญหา', val('problem')], ' คนและงบที่มี: ', ['คนและงบ', val('resources')],
        ' ช่วยหาจุดอ่อน (Weakness) 5 ข้อ ที่เป็นเรื่องภายในกิจการ เช่น คน เงินทุน ความรู้ออนไลน์ มาตรฐาน ภาษา การรับจอง แต่ละข้อให้วิธีแก้เล็ก ๆ 1 วิธีที่ทำได้ภายใน 1 เดือนด้วยงบน้อย', END],
      fields: [{ k: 'W', l: 'จุดอ่อน (W) ของกิจการ', s: 'จุดอ่อนไม่ใช่เรื่องน่าอาย เขียนตามจริง วิทยากรจะช่วยคิดต่อได้' }] },
    { n: 4, t: 'โอกาส (O) จากการท่องเที่ยว', why: 'สิ่งข้างนอกที่ช่วยกิจการ เช่น นักท่องเที่ยวกลุ่มใหม่ ฤดูกาล เส้นทาง และของดีรอบตัว',
      parts: () => ['คุณเป็นที่ปรึกษาการท่องเที่ยวในแม่ฮ่องสอนตอนล่าง (แม่สะเรียง แม่ลาน้อย สบเมย) กิจการของฉันคือ ', ['สรุปกิจการ (ขั้น 1)', brief()],
        ' ของดีและที่เที่ยวใกล้กิจการ: ', ['ของดีใกล้กิจการ', val('nearby')], ' ช่วงขายดี/เงียบ: ', ['ฤดูกาล', val('season')],
        ' ช่วยหาโอกาส (Opportunity) 5 ข้อ ที่เป็นเรื่องภายนอกกิจการ เช่น นักท่องเที่ยวกลุ่มที่ยังไม่ได้ขาย (สายธรรมชาติ สายวัฒนธรรม ทำงานทางไกล ครอบครัว ต่างชาติ) การท่องเที่ยวชุมชน การรวมกลุ่มกับกิจการใกล้เคียง ช่องทางออนไลน์ และโครงการของรัฐที่อาจช่วยได้ แต่ละข้อบอกว่าจะใช้โอกาสนี้อย่างไร และควรไปตรวจข้อมูลกับหน่วยงานใด', END],
      fields: [{ k: 'O', l: 'โอกาส (O) ที่ใช้ได้จริง', s: 'ข้อไหนเกี่ยวกับพื้นที่ ให้ตรวจกับคนในชุมชนหรือหน่วยงานก่อน' }] },
    { n: 5, t: 'อุปสรรค (T)', why: 'สิ่งข้างนอกที่ทำให้ยาก และวิธีเตรียมรับมือ',
      parts: () => ['คุณเป็นที่ปรึกษาการท่องเที่ยวในแม่ฮ่องสอนตอนล่าง กิจการของฉันคือ ', ['สรุปกิจการ (ขั้น 1)', brief()], ' ช่วงขายดี/เงียบ: ', ['ฤดูกาล', val('season')], ' ปัญหาที่เจอ: ', ['ปัญหา', val('problem')],
        ' ช่วยหาอุปสรรค (Threat) 5 ข้อ ที่เป็นเรื่องภายนอกกิจการ เช่น หน้าฝนและการเดินทาง หมอกควัน ระยะทาง คู่แข่ง ค่าใช้จ่ายที่สูงขึ้น กฎระเบียบ หรือพฤติกรรมนักท่องเที่ยวที่เปลี่ยนไป แต่ละข้อบอกระดับผลกระทบ (มาก/กลาง/น้อย) และวิธีรับมือ 1 วิธี', END],
      fields: [{ k: 'T', l: 'อุปสรรค (T) ที่ต้องเตรียมรับมือ' }] },
    { n: 6, t: 'จับคู่เป็นกลยุทธ์ (TOWS)', why: 'เอา SWOT ขั้น 2–5 มาจับคู่ ได้กลยุทธ์ 4 แบบ คำสั่งนี้ดึงคำตอบของท่านมาใส่ให้แล้ว',
      parts: () => ['คุณเป็นที่ปรึกษาธุรกิจท่องเที่ยวชุมชน นี่คือ SWOT ของ ', ['ชื่อกิจการ', val('business')], '\nจุดแข็ง: ', ['S (ขั้น 2)', ans('S')], '\nจุดอ่อน: ', ['W (ขั้น 3)', ans('W')],
        '\nโอกาส: ', ['O (ขั้น 4)', ans('O')], '\nอุปสรรค: ', ['T (ขั้น 5)', ans('T')], '\nคนและงบที่มี: ', ['คนและงบ', val('resources')],
        '\nช่วยจับคู่เป็นกลยุทธ์ 4 แบบ แบบละ 2 ข้อ: SO ใช้จุดแข็งคว้าโอกาส · WO อาศัยโอกาสแก้จุดอ่อน · ST ใช้จุดแข็งรับมืออุปสรรค · WT ลดจุดอ่อนและเลี่ยงอุปสรรค ทุกข้อต้องทำได้จริงกับคนและงบที่มี แล้วบอกว่าข้อไหนควรทำก่อนเพราะอะไร', END],
      fields: [{ k: 'SO', l: 'SO รุก · ใช้จุดแข็งคว้าโอกาส', c: 'S' }, { k: 'WO', l: 'WO ปรับ · อาศัยโอกาสแก้จุดอ่อน', c: 'O' },
        { k: 'ST', l: 'ST ตั้งรับ · ใช้จุดแข็งรับมืออุปสรรค', c: 'W' }, { k: 'WT', l: 'WT ระวัง · ลดจุดอ่อน เลี่ยงอุปสรรค', c: 'T' }] },
    { n: 7, t: 'ต่อยอดการท่องเที่ยว', why: 'ออกแบบประสบการณ์ที่นักท่องเที่ยวจ่ายเงินได้ ร่วมกับคนอื่นในชุมชน พร้อมข้อความแนะนำกิจการ',
      parts: () => ['คุณเป็นนักออกแบบการท่องเที่ยวชุมชนในแม่ฮ่องสอนตอนล่าง กิจการของฉันคือ ', ['สรุปกิจการ (ขั้น 1)', brief()], ' ของดีใกล้กิจการ: ', ['ของดีใกล้กิจการ', val('nearby')],
        ' กลยุทธ์ที่เลือก: ', ['SO/WO (ขั้น 6)', [ans('SO'), ans('WO')].filter(Boolean).join(' / ')],
        ' ช่วยออกแบบประสบการณ์ท่องเที่ยว 3 แบบ ที่กิจการของฉันทำได้ร่วมกับคนหรือกิจการอื่นในชุมชน เช่น เส้นทางครึ่งวัน กิจกรรมลงมือทำ ชุดของฝาก หรือแพ็กเกจพัก 2 คืน แต่ละแบบบอกชื่อ กิจกรรม ใช้เวลา ใครร่วมได้ และต้นทุนที่ต้องคำนวณเอง แล้วเขียนข้อความแนะนำกิจการสำหรับนักท่องเที่ยว 3–4 บรรทัด จากข้อมูลจริงเท่านั้น', END],
      fields: [{ k: 'idea', l: 'ประสบการณ์ท่องเที่ยวที่จะลองทำ', s: 'เลือก 1–3 แบบที่ทำได้จริง' }, { k: 'promo', l: 'ข้อความแนะนำกิจการสำหรับนักท่องเที่ยว', s: 'ใช้ลงเพจ ป้าย หรือส่งให้ททท./อำเภอได้ ตรวจให้ตรงความจริง' }] },
    { n: 8, t: 'แผนลงมือ 30 วัน', why: 'เปลี่ยนกลยุทธ์เป็นงานที่ทำได้ภายในเดือนนี้ ไม่เกิน 5 งาน แล้วสรุปลงตาราง',
      parts: () => ['คุณเป็นโค้ชธุรกิจที่เข้าใจผู้ประกอบการรายเล็ก กิจการของฉันคือ ', ['ชื่อกิจการ', val('business')], ' คนและงบที่มี: ', ['คนและงบ', val('resources')],
        ' กลยุทธ์: ', ['กลยุทธ์ (ขั้น 6)', ['SO ' + ans('SO'), 'WO ' + ans('WO'), 'ST ' + ans('ST'), 'WT ' + ans('WT')].filter((x) => x.length > 3).join(' · ')],
        ' ประสบการณ์ท่องเที่ยวที่จะลองทำ: ', ['ขั้น 7', ans('idea')],
        ' ช่วยทำแผน 30 วัน ไม่เกิน 5 งาน เรียงตามลำดับที่ควรทำ แต่ละงานบอก ทำอะไร ใครทำ เสร็จภายในวันที่เท่าไรนับจากวันนี้ ใช้งบเท่าไร และวัดผลอย่างไร (เช่น จำนวนคนจอง จำนวนโพสต์ ยอดขาย) ทำเป็นตาราง', END],
      fields: [] }
  ];

  const pText = (p) => p.parts().map((x) => (typeof x === 'string' ? x : (x[1] || `[${x[0]}]`))).join('');
  const pHtml = (p) => p.parts().map((x) => (typeof x === 'string' ? esc(x).replace(/\n/g, '<br>') : (x[1] ? `<mark>${esc(x[1])}</mark>` : `<span class="miss">[${esc(x[0])}]</span>`))).join('');
  const pMissing = (p) => p.parts().filter((x) => typeof x !== 'string' && !x[1]).map((x) => x[0]);

  $$('.step').forEach((el) => {
    const p = STEPS[+el.dataset.step - 1];
    el.innerHTML = `<div class="step-head"><span class="step-num">ขั้นที่ ${p.n}/8</span><h2 style="margin:0">${p.t}</h2></div>
      <p class="lead">${p.why}</p><div class="pbox"></div>
      ${p.fields.map((f) => `<div class="f ${f.c || f.k}"><label for="a-${f.k}">${f.l}${f.s ? `<small>${f.s}</small>` : ''}</label><textarea id="a-${f.k}" data-a="${f.k}" placeholder="วางคำตอบจาก AI ที่นี่ แล้วแก้ให้ตรงความจริง"></textarea></div>`).join('')}`;
  });
  $$('[data-a]').forEach((t) => { t.value = A[t.dataset.a] || ''; });

  function renderPrompts() {
    $$('.step').forEach((el) => {
      const p = STEPS[+el.dataset.step - 1];
      const miss = pMissing(p);
      el.querySelector('.pbox').innerHTML = `<div class="prompt"><div class="ph"><span class="pn">คำสั่งขั้นที่ ${p.n}</span><span class="pt">${p.t}</span></div>
        <div class="body">${pHtml(p)}</div>
        <div class="acts noprint"><button class="big-btn" type="button" data-copy="${p.n}">คัดลอกคำสั่ง</button><a class="big-btn ghost" href="https://chatgpt.com" target="_blank" rel="noopener">เปิด ChatGPT</a><a class="big-btn ghost" href="https://gemini.google.com" target="_blank" rel="noopener">เปิด Gemini</a></div>
        ${miss.length ? `<p class="gap">ช่องสีแดงยังไม่มีข้อมูล: ${miss.map(esc).join(', ')} · กรอกในข้อมูลกิจการหรือขั้นก่อนหน้า หรือคัดลอกไปแล้วพิมพ์เติมใน AI ก็ได้</p>` : '<p class="small">ข้อความสีเหลืองมาจากข้อมูลและคำตอบของท่าน</p>'}</div>`;
    });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-copy]');
    if (b) copy(pText(STEPS[+b.dataset.copy - 1]), 'คัดลอกแล้ว ✓ เปิด ChatGPT หรือ Gemini แล้ววาง (กดค้างที่ช่องพิมพ์ แล้วเลือก “วาง”)');
  });
  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.a;
    if (!k) return;
    A[k] = e.target.value;
    store.set('answers', A);
    renderPrompts();
    renderProgress();
  });

  /* แผน 30 วัน */
  $('#plan').innerHTML = `<tr>${PCOLS.map((c) => `<th>${c}</th>`).join('')}</tr>` + PL.map((r, i) => `<tr>${r.map((v, j) => `<td><input type="text" aria-label="${PCOLS[j]} แถว ${i + 1}" data-r="${i}" data-c="${j}" value="${esc(v)}"></td>`).join('')}</tr>`).join('');
  $('#plan').addEventListener('input', (e) => {
    const t = e.target;
    PL[+t.dataset.r][+t.dataset.c] = t.value;
    store.set('plan', PL);
    renderProgress();
  });
  const planRows = () => PL.filter((r) => r[0].trim());

  /* ---------- ตรวจก่อนส่ง ---------- */
  checklist($('#ethic'), ['ข้อมูลกิจการเป็นความจริง', 'ลบหรือแก้ข้อที่ AI เดาผิดแล้ว', 'ข้อมูลพื้นที่ (สถานที่ เทศกาล ตัวเลข) ตรวจแล้ว หรือเขียนว่าต้องตรวจสอบ', 'ไม่มีรีวิว รางวัล หรือตัวเลขที่แต่งขึ้น', 'แผน 30 วันทำได้จริงกับคนและงบที่มี'], { key: 'ethic', done: 'พร้อมส่งแล้ว ✓' });
  const PARTS = [
    ['mine', 'ชื่อและชื่อกิจการ', () => val('name') && val('business')],
    ['s1', 'ขั้น 1 สรุปกิจการ', () => ans('a1')], ['s2', 'ขั้น 2 จุดแข็ง', () => ans('S')], ['s3', 'ขั้น 3 จุดอ่อน', () => ans('W')],
    ['s4', 'ขั้น 4 โอกาส', () => ans('O')], ['s5', 'ขั้น 5 อุปสรรค', () => ans('T')],
    ['s6', 'ขั้น 6 กลยุทธ์', () => ans('SO') || ans('WO') || ans('ST') || ans('WT')],
    ['s7', 'ขั้น 7 ท่องเที่ยว', () => ans('idea') || ans('promo')], ['s8', 'ขั้น 8 แผน 30 วัน', () => planRows().length]
  ];
  function renderProgress() {
    $('#progress').innerHTML = PARTS.map(([id, l, f]) => `<a href="#${id}" class="${f() ? 'ok' : 'no'}">${l}</a>`).join('');
  }

  /* ---------- คัดลอก + แจ้งเตือน ---------- */
  let tt;
  function toast(m) {
    const t = $('#toast');
    t.textContent = m;
    t.classList.add('on');
    clearTimeout(tt);
    tt = setTimeout(() => t.classList.remove('on'), 3800);
  }
  async function copy(text, msg) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (err) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove();
      } catch (e2) { ok = false; }
    }
    toast(ok ? msg : 'คัดลอกไม่สำเร็จ ให้กดค้างที่ข้อความแล้วเลือกคัดลอกเอง');
  }

  /* ================= สร้าง PDF ================= */
  // A4 ที่ 150 dpi → 1240 × 1754 px · แต่ละหน้าเป็นภาพ JPEG ใน PDF
  const PW = 1240, PH = 1754, M = 96, FOOT = 70;
  const FONT = '"Noto Sans Thai", "Sarabun", "Leelawadee UI", "Thonburi", sans-serif';
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  const tokens = (s) => (seg ? Array.from(seg.segment(s), (x) => x.segment) : Array.from(s));

  function wrap(g, text, maxW) {
    const out = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach((para) => {
      let line = '';
      tokens(para).forEach((w) => {
        if (g.measureText(line + w).width <= maxW || !line) {
          if (!line && g.measureText(w).width > maxW) {
            // คำเดียวยาวเกินบรรทัด (เช่น ลิงก์) → ตัดทีละตัวอักษร
            Array.from(w).forEach((ch) => {
              if (g.measureText(line + ch).width > maxW && line) { out.push(line); line = ''; }
              line += ch;
            });
          } else line += w;
        } else {
          out.push(line.trimEnd());
          line = w.trimStart();
        }
      });
      out.push(line.trimEnd());
    });
    while (out.length > 1 && !out[out.length - 1]) out.pop();
    return out;
  }

  function makePages() {
    const pages = [];
    let g, y;
    const font = (size, bold) => { g.font = `${bold ? 700 : 400} ${size}px ${FONT}`; };
    const newPage = () => {
      const c = document.createElement('canvas');
      c.width = PW; c.height = PH;
      g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, PW, PH);
      g.textBaseline = 'top';
      pages.push(c);
      y = M;
    };
    const room = (h) => { if (y + h > PH - M - FOOT) newPage(); };
    const text = (s, size, opt = {}) => {
      font(size, opt.bold);
      const lh = Math.round(size * (opt.lh || 1.6));
      const x = M + (opt.indent || 0);
      wrap(g, s, PW - M * 2 - (opt.indent || 0)).forEach((ln) => {
        room(lh);
        g.fillStyle = opt.color || '#16171c';
        g.fillText(ln, x, y);
        y += lh;
      });
    };
    const heading = (s, color) => {
      room(110);
      y += 22;
      g.fillStyle = color || '#5a46d6';
      g.fillRect(M, y + 6, 10, 38);
      font(34, true);
      g.fillStyle = '#16171c';
      g.fillText(s, M + 26, y + 2);
      y += 62;
    };
    // ตาราง 2×2 (SWOT / TOWS) — ถ้าสูงเกินหน้าเดียว ใช้แบบเรียงลงมาแทน
    const grid = (title, cells) => {
      const gap = 18, pad = 20, cw = (PW - M * 2 - gap) / 2, size = 24, lh = 38;
      font(size, false);
      const body = cells.map((c) => wrap(g, c.text || '—', cw - pad * 2));
      const rowH = [0, 2].map((i) => Math.max(body[i].length, body[i + 1].length) * lh + 64 + pad * 2);
      const total = rowH[0] + rowH[1] + gap + 84;
      if (total > PH - M * 2 - FOOT) {
        heading(title);
        cells.forEach((c) => { text(c.label, 26, { bold: true, color: c.color }); text(c.text || '—', 24, { lh: 1.55 }); y += 10; });
        return;
      }
      room(total);
      heading(title);
      [0, 2].forEach((i, r) => {
        [0, 1].forEach((j) => {
          const c = cells[i + j], x = M + j * (cw + gap), h = rowH[r];
          g.fillStyle = c.bg; g.fillRect(x, y, cw, h);
          g.strokeStyle = c.color; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, cw - 3, h - 3);
          font(27, true); g.fillStyle = c.color; g.fillText(c.label, x + pad, y + pad);
          font(size, false); g.fillStyle = '#16171c';
          body[i + j].forEach((ln, k) => g.fillText(ln, x + pad, y + pad + 52 + k * lh));
        });
        y += rowH[r] + gap;
      });
    };

    newPage();
    // หัวกระดาษ
    g.fillStyle = '#5a46d6'; g.fillRect(0, 0, PW, 14);
    font(24, true); g.fillStyle = '#5a46d6';
    g.fillText('ใบงาน SWOT เพื่อส่งเสริมการท่องเที่ยว · แม่ฮ่องสอนตอนล่าง', M, y); y += 44;
    text(val('business') || 'ชื่อกิจการ', 50, { bold: true, lh: 1.35 });
    text([val('name'), val('type'), val('district') && 'อ.' + val('district')].filter(Boolean).join(' · '), 26, { color: '#33353f' });
    if (workshop) text(`${workshop.title}${workshop.date ? ' · ' + thaiDate(workshop.date) : ''}${workshop.place ? ' · ' + workshop.place : ''}`, 22, { color: '#4a4d59' });
    text('ทำเมื่อ ' + new Date().toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short' }), 22, { color: '#4a4d59' });
    g.fillStyle = '#cfd2df'; g.fillRect(M, y + 10, PW - M * 2, 3); y += 30;

    heading('ข้อมูลกิจการ');
    F.filter((f) => !['name', 'business', 'district', 'type', 'phone'].includes(f.k) && val(f.k)).forEach((f) => {
      text(f.l, 23, { bold: true, color: '#4a4d59', lh: 1.45 });
      text(val(f.k), 24, { lh: 1.55 });
      y += 6;
    });
    if (ans('a1')) { heading('1. สรุปกิจการ'); text(ans('a1'), 24, { lh: 1.6 }); }
    grid('SWOT ของกิจการ', [
      { label: 'S · จุดแข็ง', text: ans('S'), color: '#17693d', bg: '#e9f6ef' }, { label: 'W · จุดอ่อน', text: ans('W'), color: '#9a5a00', bg: '#fdf1e4' },
      { label: 'O · โอกาส', text: ans('O'), color: '#2f5fd0', bg: '#e8f0fd' }, { label: 'T · อุปสรรค', text: ans('T'), color: '#b8321f', bg: '#fdecea' }]);
    if (ans('SO') || ans('WO') || ans('ST') || ans('WT')) {
      grid('กลยุทธ์ (TOWS)', [
        { label: 'SO รุก', text: ans('SO'), color: '#17693d', bg: '#f1f9f4' }, { label: 'WO ปรับ', text: ans('WO'), color: '#2f5fd0', bg: '#f0f5fe' },
        { label: 'ST ตั้งรับ', text: ans('ST'), color: '#9a5a00', bg: '#fef6ec' }, { label: 'WT ระวัง', text: ans('WT'), color: '#b8321f', bg: '#fdf2f0' }]);
    }
    if (ans('idea')) { heading('ประสบการณ์ท่องเที่ยวที่จะลองทำ', '#0b7a7f'); text(ans('idea'), 24, { lh: 1.6 }); }
    if (ans('promo')) { heading('ข้อความแนะนำกิจการ', '#0b7a7f'); text(ans('promo'), 24, { lh: 1.6 }); }
    if (planRows().length) {
      heading('แผน 30 วัน', '#b8321f');
      planRows().forEach((r, i) => {
        text(`${i + 1}. ${r[0]}`, 25, { bold: true, lh: 1.5 });
        const more = [r[1] && 'ใครทำ: ' + r[1], r[2] && 'เสร็จ: ' + r[2], r[3] && 'วัดผล: ' + r[3]].filter(Boolean).join(' · ');
        if (more) text(more, 23, { indent: 34, color: '#33353f', lh: 1.5 });
        y += 6;
      });
    }
    // ท้ายกระดาษทุกหน้า
    pages.forEach((c, i) => {
      const x = c.getContext('2d');
      x.font = `400 20px ${FONT}`; x.fillStyle = '#80838f'; x.textBaseline = 'top';
      x.fillText(`${val('business')} · ${val('name')}`.slice(0, 80), M, PH - M + 10);
      const t = `หน้า ${i + 1}/${pages.length}`;
      x.fillText(t, PW - M - x.measureText(t).width, PH - M + 10);
    });
    return pages;
  }

  function thaiDate(iso) {
    const d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('th-TH', { dateStyle: 'long' });
  }

  const jpeg = (c) => new Promise((ok, bad) => c.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a)), bad) : bad(new Error('สร้างภาพไม่ได้'))), 'image/jpeg', 0.85));

  /** PDF 1.4: หน้า A4 ละ 1 ภาพ JPEG เต็มหน้า */
  function pdfFromJpegs(imgs) {
    const enc = new TextEncoder();
    const chunks = [];
    const offs = [];
    let len = 0;
    const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); len += b.length; };
    put('%PDF-1.4\n%âãÏÓ\n');
    const n = imgs.length;
    const obj = (id, s) => { offs[id] = len; put(`${id} 0 obj\n${s}\nendobj\n`); };
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Count ${n} /Kids [${imgs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
    imgs.forEach((img, i) => {
      const p = 3 + i * 3;
      obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
      const cs = 'q 595.28 0 0 841.89 0 0 cm /Im0 Do Q';
      obj(p + 1, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
      offs[p + 2] = len;
      put(`${p + 2} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${PW} /Height ${PH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`);
      put(img);
      put('\nendstream\nendobj\n');
    });
    const total = 3 + n * 3;
    const xref = len;
    put(`xref\n0 ${total}\n0000000000 65535 f \n` + offs.slice(1, total).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
    put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len);
    let at = 0;
    chunks.forEach((c) => { out.set(c, at); at += c.length; });
    return out;
  }

  async function buildPdf() {
    try {
      await Promise.all(['400', '700'].map((w) => document.fonts.load(`${w} 24px "Noto Sans Thai"`, 'กขคabc123')));
    } catch (e) { /* ใช้ฟอนต์ของเครื่อง */ }
    const pages = makePages();
    const imgs = [];
    for (const c of pages) imgs.push(await jpeg(c));
    return new Blob([pdfFromJpegs(imgs)], { type: 'application/pdf' });
  }

  const fileName = () => `ใบงาน SWOT ${val('business') || 'กิจการ'} ${val('name')}`.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 100) + '.pdf';
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function withBusy(btn, label, fn) {
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = label;
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
  }

  $('#viewBtn').onclick = (e) => withBusy(e.currentTarget, 'กำลังสร้าง PDF…', async () => {
    const url = URL.createObjectURL(await buildPdf());
    const w = window.open(url, '_blank');
    if (!w) location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }).catch((err) => toast(err.message));
  $('#saveBtn').onclick = (e) => withBusy(e.currentTarget, 'กำลังสร้าง PDF…', async () => {
    const url = URL.createObjectURL(await buildPdf());
    const a = document.createElement('a');
    a.href = url; a.download = fileName();
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('บันทึก PDF แล้ว ✓ ดูได้ในโฟลเดอร์ดาวน์โหลด');
  }).catch((err) => toast(err.message));

  /* ไฟล์แนบ */
  let extras = [];
  $('#extra').onchange = (e) => {
    const list = Array.from(e.target.files || []);
    extras = [];
    const msg = [];
    list.forEach((f) => {
      if (extras.length >= 2) return msg.push(`ข้าม ${f.name}: แนบได้ 2 ไฟล์`);
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return msg.push(`ข้าม ${f.name}: ไม่ใช่ PDF`);
      if (f.size > 8 * 1048576) return msg.push(`ข้าม ${f.name}: ใหญ่เกิน 8 MB`);
      extras.push(f);
    });
    $('#extraList').textContent = [...extras.map((f) => '📎 ' + f.name), ...msg].join(' · ');
  };

  const setMsg = (m, cls) => { const el = $('#sendMsg'); el.textContent = m; el.className = 'sendmsg ' + (cls || ''); };
  $('#sendBtn').onclick = (e) => {
    if (!workshop) return setMsg(wsId ? 'เชื่อมต่อระบบไม่ได้ ลองโหลดหน้าใหม่' : 'หน้านี้ยังไม่ได้เปิดจากลิงก์ของวิทยากร จึงส่งเข้าระบบไม่ได้ ใช้ปุ่ม “บันทึก PDF ลงเครื่อง” แทน', 'bad');
    if (!workshop.open) return setMsg('งานอบรมนี้ปิดรับผลงานแล้ว ติดต่อวิทยากร', 'bad');
    if (!val('name') || !val('business')) { setMsg('ใส่ชื่อ-นามสกุล และชื่อกิจการก่อนส่ง', 'bad'); return $('#f-' + (val('name') ? 'business' : 'name')).focus(); }
    if (!$('#consent').checked) { setMsg('ติ๊กยินยอมก่อนส่ง', 'bad'); return $('#consentBox').scrollIntoView({ block: 'center' }); }
    withBusy(e.currentTarget, 'กำลังส่ง…', async () => {
      setMsg('กำลังสร้าง PDF และส่งเข้าระบบ อย่าเพิ่งปิดหน้านี้…');
      const report = new Uint8Array(await (await buildPdf()).arrayBuffer());
      const files = [{ name: fileName(), kind: 'report', b64: b64(report) }];
      for (const f of extras) files.push({ name: f.name, kind: 'extra', b64: b64(new Uint8Array(await f.arrayBuffer())) });
      const r = await api('workshopSubmit', {
        id: workshop.id, token, name: val('name'), business: val('business'), district: val('district'), phone: val('phone'),
        data: { info: Object.fromEntries(F.map((f) => [f.k, val(f.k)])), answers: A, plan: planRows() }, files
      });
      store.set('sentAt', r.submittedAt);
      setMsg(`ส่งเรียบร้อย ✓ ${new Date(r.submittedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}${r.replaced ? ' (แทนที่ฉบับก่อนหน้าแล้ว)' : ''} · แก้แล้วกดส่งใหม่ได้ ระบบจะเก็บฉบับล่าสุด`, 'ok');
      toast('ส่งให้วิทยากรเรียบร้อย ✓');
    }).catch((err) => setMsg('ส่งไม่สำเร็จ: ' + err.message + ' · ลองกดส่งอีกครั้ง หรือบันทึก PDF ลงเครื่องไว้ก่อน', 'bad'));
  };

  /* ---------- โหลดข้อมูลงานอบรม ---------- */
  async function loadWorkshop() {
    const ban = $('#wsBanner');
    if (!wsId) {
      $('#sendWhere').textContent = 'หน้านี้ไม่ได้เปิดจากลิงก์ของวิทยากร จึงส่งเข้าระบบไม่ได้ ทำใบงานได้ตามปกติ แล้วใช้ปุ่ม “บันทึก PDF ลงเครื่อง”';
      return;
    }
    try {
      workshop = await api('workshopInfo', { id: wsId, token });
      ban.hidden = false;
      ban.className = 'wsbanner' + (workshop.open ? '' : ' bad');
      ban.innerHTML = `<b>${esc(workshop.title)}</b>${workshop.date ? ' · ' + esc(thaiDate(workshop.date)) : ''}${workshop.place ? ' · ' + esc(workshop.place) : ''}${workshop.open ? '' : '<br>ปิดรับผลงานแล้ว'}`;
      $('#sendWhere').innerHTML = `ส่งเข้า <b>${esc(workshop.title)}</b> ระบบสร้าง PDF จากใบงานในหน้านี้ให้เอง ${workshop.submittedAt ? `<br><span class="chkdone">เครื่องนี้ส่งแล้วเมื่อ ${esc(new Date(workshop.submittedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }))} — ส่งใหม่ได้ ระบบเก็บฉบับล่าสุด</span>` : ''}`;
    } catch (err) {
      ban.hidden = false;
      ban.className = 'wsbanner bad';
      ban.textContent = err.message;
      $('#sendWhere').textContent = 'ยังเชื่อมต่องานอบรมไม่ได้: ' + err.message;
    }
  }

  /* ล้างข้อมูล */
  let clrArm = false;
  $('#clrBtn').onclick = () => {
    if (!clrArm) {
      clrArm = true;
      $('#clrBtn').textContent = 'แตะอีกครั้งเพื่อยืนยันการล้าง';
      setTimeout(() => { clrArm = false; $('#clrBtn').textContent = 'ล้างข้อมูลทั้งหมด'; }, 4000);
      return;
    }
    ['data', 'answers', 'plan', 'ethic', 'sentAt'].forEach((k) => store.remove(k));
    location.reload();
  };

  /* ปุ่มขยายตัวอักษร */
  const big = store.get('big', false);
  document.documentElement.classList.toggle('big', big);

  renderPrompts();
  renderProgress();
  Lesson.init();
  const fb = document.createElement('button');
  fb.id = 'fontBtn'; fb.type = 'button'; fb.textContent = 'ก+';
  fb.setAttribute('aria-label', 'ขยายตัวอักษร'); fb.setAttribute('aria-pressed', String(big));
  fb.onclick = () => {
    const on = !document.documentElement.classList.contains('big');
    document.documentElement.classList.toggle('big', on);
    fb.setAttribute('aria-pressed', String(on));
    store.set('big', on);
  };
  $('#top').appendChild(fb);
  loadWorkshop();

  window.SwotPage = { buildPdf }; // ใช้ทดสอบ
})();
