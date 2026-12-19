import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import { External, type Panel, People, when } from './shared';

function Review({ view, uid, send, item }: Panel & { item: { id: string; at: number; url: string } }) {
  const [title, write] = useState('');
  const [owner, assign] = useState(uid);
  const [due, schedule] = useState('');
  return (
    <div class="th-card">
      <div class="th-bar">
        <External url={item.url}>ตรวจข้อความใน Slack ↗</External>
        <small>{when(item.at)}</small>
      </div>
      <label class="th-field">
        ชื่องานที่แชร์กับทีม
        <input maxLength={140} value={title} onInput={(e) => write(e.currentTarget.value)} />
      </label>
      <div class="th-row">
        <People view={view} value={owner} set={assign} />
        <label class="th-field">
          กำหนดส่ง
          <input type="date" value={due} onInput={(e) => schedule(e.currentTarget.value)} />
        </label>
      </div>
      <div class="th-row">
        <ConfirmButton
          class="th-btn th-primary"
          label="สร้างงานพร้อมลิงก์"
          confirm="ยืนยันแชร์ลิงก์กับทีม"
          disabled={!title.trim()}
          onConfirm={() => void send({ kind: 'inbox', id: item.id, task: { title, owner, due } })}
        />
        <ConfirmButton
          class="th-btn"
          label="นำออก"
          confirm="ยืนยันนำลิงก์ออก"
          onConfirm={() => void send({ kind: 'inbox', id: item.id })}
        />
      </div>
    </div>
  );
}

export function SlackInbox(props: Panel) {
  const { view } = props;
  if (!view.admin || !view.inbox?.length) return null;
  return (
    <section class="th-stack">
      <h3>ข้อความที่รอคัดกรอง · {view.inbox.length}</h3>
      <small>เปิดข้อความด้วยบัญชี Slack ที่มีสิทธิ์ อ่านแล้วตั้งชื่องานเอง ระบบเก็บเฉพาะลิงก์ที่รอตรวจไม่เกิน 24 ชั่วโมง</small>
      {view.inbox.map((item) => (
        <Review key={item.id} item={item} {...props} />
      ))}
    </section>
  );
}
