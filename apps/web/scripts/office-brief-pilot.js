// Fictional meeting data. No microphone, storage or backend.
const el = (id) => document.getElementById(id);
const initial = [
  {
    topic: 'ระบบสมาชิก',
    owner: 'ต้น',
    title: 'ทดสอบเข้าสู่ระบบบนมือถือ',
    due: 'วันนี้ 16:00',
    plan: 'ตรวจทั้ง Android และ iOS แล้วส่งผลให้ทีมเว็บ',
    report: 'Android ผ่านแล้ว เหลือ iOS ซึ่งยังไม่มีสิทธิ์ทดสอบ',
    help: 'ขอให้เมย์เพิ่มสิทธิ์ในเครื่องทดสอบ iOS',
    source: 'ผมรับทดสอบมือถือให้ครบทั้งสองระบบ ส่งผลวันนี้ก่อนสี่โมง',
    state: 'ติดปัญหา',
  },
  {
    topic: 'ระบบสมาชิก',
    owner: 'แพรว',
    title: 'แก้หน้าเว็บหลังเข้าสู่ระบบ',
    due: 'วันนี้ 15:00',
    plan: 'ให้เว็บกลับหน้าที่เปิดค้างไว้',
    report: 'ทดสอบกลับหน้าเดิมผ่านแล้ว รอผลจากมือถือก่อนเปิดใช้ร่วมกัน',
    source: 'ส่วนหน้าเว็บเดี๋ยวแก้ให้ก่อนบ่ายสามค่ะ',
    state: 'เสร็จแล้ว',
  },
  {
    topic: 'รายงาน',
    owner: 'เมย์',
    title: 'ตรวจยอดในรายงานประจำสัปดาห์',
    due: '18 ธ.ค. 12:00',
    plan: 'เทียบกับยอดต้นทางก่อนส่งรายงาน',
    report: 'ตรวจวันทำงานครบแล้ว เหลือตกลงว่าจะนับวันหยุดอย่างไร',
    help: 'ขอเจ้าของผลิตภัณฑ์ยืนยันว่าจะรวมวันหยุดหรือไม่',
    source: 'จะสรุปตัวเลขให้พรุ่งนี้ก่อนเที่ยง ขอเช็กยอดวันหยุดด้วย',
    state: 'กำลังทำ',
  },
  {
    topic: 'รายงาน',
    owner: 'นัท',
    title: 'ส่งตัวอย่างไฟล์ให้ทีมทดสอบ',
    due: 'รอยืนยันกำหนดส่ง',
    plan: 'เตรียมไฟล์ที่ไม่มีข้อมูลลูกค้าจริง',
    report: 'ยังไม่มีรายงานความคืบหน้า',
    source: 'ตัวอย่างข้อมูลผมรับเอง เดี๋ยวแจ้งเวลาอีกที',
    state: 'ยังไม่อัปเดต',
  },
];
let rows, pm, selected;

function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
function button(text, action, className) {
  const node = element('button', text, className);
  node.type = 'button';
  node.onclick = action;
  return node;
}
function state(row) {
  if (!pm) return 'วางแผนแล้ว';
  if (row.done) return 'เสร็จแล้ว';
  if (row.helped) return 'มีคนรับช่วย';
  return row.asked ? 'รอคนช่วย' : row.state;
}
function select(row, reveal = false) {
  selected = row;
  render();
  if (reveal || matchMedia('(max-width: 760px)').matches) el('code').scrollIntoView({ block: 'center' });
}
let question;
function answer() {
  if (!question) return 'ลองเลือกคำถาม ระบบจะแสดงคำตอบตัวอย่างตามสถานะงานในรอบนี้';
  const [mobile, , report, sample] = rows;
  const cleared = pm && mobile.done;
  if (question === 'whatif') {
    if (cleared) return 'งานมือถือปิดแล้ว ไม่มีงานที่รอผล iOS ในรายการนี้ (TW-01)';
    if (!pm) return 'ต้นต้องแจ้งแพรวว่าจะส่งผลทดสอบช้าลง ส่วนวันเปิดใช้ยังรอข้อสรุปจากห้องทดสอบ (TW-01, TW-02)';
    return 'จำลองผลกระทบ · ต้นส่งผล iOS ช้าลง → แพรวปิดงานเว็บได้ แต่ทีมเว็บต้องรอเปิดใช้ร่วมกัน หัวข้อรายงานยังเดินต่อได้ กำหนดส่งจริงยังคงเดิม (TW-01, TW-02)';
  }
  if (question === 'decision') {
    if (!pm) return 'รอผลทดสอบจากต้นและแพรว ยังไม่มีมติเปิดใช้ในรอบเช้า (TW-01, TW-02)';
    const note = cleared ? 'ทั้งสองงานปิดแล้ว ยังไม่มีการยืนยันว่าเปิดใช้จริง' : 'เว็บผ่านแล้ว ฝั่งมือถือยังรอผล iOS';
    return `ห้องทดสอบตกลงให้ผ่านทั้งมือถือและเว็บก่อนเปิดใช้ · ${note} (TW-01, TW-02)`;
  }
  if (question === 'impact') {
    if (pm && !cleared && !mobile.helped) return 'ช่วยต้นตรวจสิทธิ์ iOS ก่อน งานนี้ทำให้ทีมเว็บรอเปิดใช้ไปด้วย (TW-01, TW-02)';
    if (pm && !cleared) return 'เมย์รับช่วยเรื่อง iOS แล้ว นัดตรวจอีกที 17:30 น. ยังไม่มีผลทดสอบใหม่ (TW-01)';
    if (!pm) return 'ช่วยนัทตรวจว่าตัวอย่างไฟล์ไม่มีข้อมูลลูกค้า แล้วนัดเวลาส่งให้ทีมทดสอบ (TW-04)';
    if (!report.done && !report.helped) return 'ช่วยยืนยันนิยามยอดวันหยุดให้เมย์ ก่อนส่งตัวเลขพรุ่งนี้เที่ยง (TW-03)';
    return 'ยังไม่มีเรื่องขอความช่วยเหลือที่รอคนรับ';
  }
  if (!pm) return 'ยังไม่มีผลรอบเย็น ลองกลับมาดูหลังทีมอัปเดต';
  return (
    [
      !mobile.done && 'ผลทดสอบ iOS เป็นอย่างไร (TW-01)',
      !report.done && 'สรุปยอดวันหยุดทันเที่ยงไหม (TW-03)',
      !sample.done && 'นัทสะดวกส่งไฟล์เมื่อไร (TW-04)',
    ]
      .filter(Boolean)
      .join(' · ') || 'งานที่ทีมยืนยันปิดครบแล้ว'
  );
}
for (const item of el('questions').children)
  item.onclick = () => {
    question = item.id;
    render();
  };
function render() {
  for (const item of el('questions').children) item.setAttribute('aria-pressed', String(question === item.id));
  el('answer').textContent = answer();
  el('release').textContent = pm ? '11:30 · ทีมตกลงให้ทดสอบครบทั้งมือถือและเว็บก่อนเปิดใช้' : 'ทีมกำลังคุยกันว่าจะใช้ผลทดสอบใดบ้าง';
  el('holiday').textContent = !pm
    ? 'เมย์จะตรวจยอดและแจ้งประเด็นที่ต้องตกลง'
    : rows[2].done
      ? 'เมย์ปิดงานตรวจยอดแล้ว ยังไม่มีการแชร์นิยามที่ใช้'
      : rows[2].helped
        ? 'เจ้าของผลิตภัณฑ์รับเรื่องแล้ว'
        : 'ยังรอเจ้าของผลิตภัณฑ์ยืนยันนิยามตัวเลข';
  el('am').setAttribute('aria-pressed', String(!pm));
  el('pm').setAttribute('aria-pressed', String(pm));
  const pending = rows.filter((row) => state(row) !== 'เสร็จแล้ว');
  const blocked = pending.filter((row) => row.state === 'ติดปัญหา');
  el('headline').textContent = pm
    ? `เสร็จแล้ว ${rows.length - pending.length} จาก ${rows.length} งาน · รอติดตาม ${pending.length} งาน`
    : '4 งาน · 2 หัวข้อ · 1 งานรอนัดส่ง';
  el('hint').textContent = pm
    ? blocked.length
      ? blocked[0].helped
        ? 'เมย์รับตรวจสิทธิ์แล้ว ยังรอผลทดสอบ iOS ก่อนเปิดใช้'
        : 'งานมือถือยังติดสิทธิ์ทดสอบ จึงยังเปิดใช้งานพร้อมเว็บไม่ได้'
      : 'แผนรอบเช้ายังอยู่ เลือกงานเพื่อดูว่ามีอะไรเปลี่ยนไป'
    : 'ต้นและแพรวแยกกันทดสอบมือถือกับเว็บ ก่อนเปิดใช้ระบบสมาชิก';
  el('next').textContent = pm ? (blocked.length ? 'ดูงานที่ติดปัญหา' : 'ย้อนดูแผนเช้า') : 'จำลองการตามงานตอนเย็น →';
  el('next').onclick = () => {
    if (pm && blocked.length) return select(blocked[0], true);
    pm = !pm;
    select(rows[0]);
  };
  const group = el('group').value;
  const groups = new Map();
  for (const row of rows) {
    const label = group === 'status' ? state(row) : row[group];
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(row);
  }
  const tasks = el('tasks');
  tasks.replaceChildren();
  for (const [name, items] of groups) {
    tasks.append(element('h3', `${name} · ${items.length}`));
    for (const row of items) {
      const idx = rows.indexOf(row);
      const status = state(row);
      const card = button('', () => select(row), 'card');
      card.setAttribute('aria-pressed', String(row === selected));
      const body = element('div', '');
      body.append(element('b', row.title), element('small', `${row.owner} · ${row.due}`));
      card.append(
        element('span', row.owner.match(/[ก-ฮ]/)[0], `avatar c${idx}`),
        body,
        element(
          'span',
          status,
          `tag ${status === 'เสร็จแล้ว' ? 'ok' : ['ติดปัญหา', 'รอคนช่วย'].includes(status) ? 'bad' : ''}`,
        ),
      );
      tasks.append(card);
    }
  }
  const row = selected;
  el('code').textContent = `TW-0${rows.indexOf(row) + 1} / ${row.topic}`;
  el('task').textContent = row.title;
  el('owner').textContent = `${row.owner} · ${row.due}`;
  el('source').textContent = `“${row.source}”`;
  const timeline = el('events');
  timeline.replaceChildren();
  const event = (time, text) => timeline.append(element('b', time), element('p', text));
  event('09:15 · แผนที่ยืนยัน', row.plan);
  if (pm) {
    if (row.topic === 'ระบบสมาชิก') event('11:30 · มติห้องทดสอบ', 'เปิดใช้เมื่อทั้งมือถือและเว็บผ่าน เพื่อให้ผู้ใช้เข้าได้จากทุกเครื่อง');
    event('17:00 · ผลที่แจ้ง', row.report);
    if (row.asked) event('17:05 · ขอความช่วยเหลือ', row.help);
    if (row.helped)
      event('17:10 · รับเรื่องแล้ว', row === rows[0] ? 'เมย์จะตรวจสิทธิ์ให้ก่อน 17:30 น.' : 'เจ้าของผลิตภัณฑ์รับตรวจนิยามยอดแล้ว');
    if (row.done) event('17:45 · เจ้าของยืนยัน', 'เสร็จแล้ว ปิดงานและคำขอช่วย');
  }
  const actions = el('actions');
  actions.replaceChildren();
  if (pm && state(row) !== 'เสร็จแล้ว') {
    if (row.help && !row.helped)
      actions.append(
        button(
          row.asked ? 'จำลองคนรับช่วย' : 'ลองขอคนช่วย',
          () => {
            if (row.asked) row.helped = true;
            else row.asked = true;
            render();
          },
          'primary',
        ),
      );
    actions.append(
      button('ยืนยันว่างานเสร็จแล้ว', () => {
        row.done = true;
        render();
      }),
    );
  }
}
function reset() {
  question = null;
  rows = structuredClone(initial);
  pm = false;
  el('group').value = 'topic';
  selected = rows[0];
  render();
}
el('am').onclick = () => {
  pm = false;
  render();
};
el('pm').onclick = () => {
  pm = true;
  render();
};
el('reset').onclick = reset;
el('group').onchange = render;
el('related').onclick = () => select(rows[0], true);
el('why').onclick = () => select(rows[2], true);
reset();
