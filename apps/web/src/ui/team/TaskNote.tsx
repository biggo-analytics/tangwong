import type { TeamTask } from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { statuses } from './shared';

const prompts = {
  มติที่ประชุม: 'ข้อสรุปที่ยืนยันและเหตุผล',
  ส่งต่องาน: 'ขั้นตอนที่ผู้รับช่วงต้องทำต่อ',
  รายงานเหตุ: 'ผลกระทบ สาเหตุที่ยืนยัน และวิธีป้องกัน',
};
type Category = keyof typeof prompts;
export type TaskNote = { source: string; updated: number; title: string; body: string; category: Category };

/** Local draft. Avoid copying URLs, identities, private messages or voice into a permanent record. */
function prepare(task: TeamTask, category: Category): TaskNote {
  const lines = [
    `งาน · ${task.title}`,
    `สถานะ · ${statuses[task.status]}`,
    task.due && `กำหนดส่ง · ${task.due}`,
    task.result && `ผลล่าสุด · ${task.result}`,
    task.blocker && `ปัญหา · ${task.blocker}`,
    task.remaining && `งานที่เหลือ · ${task.remaining}`,
  ];
  return {
    source: task.id,
    updated: task.updated,
    title: task.title.slice(0, 100).replace(/\p{Cs}$/u, ''),
    category,
    body: `${lines.filter(Boolean).join('\n')}\n\n${prompts[category]}\n`,
  };
}

export function TaskNotePicker({ tasks, onDraft }: { tasks: TeamTask[]; onDraft: (draft: TaskNote) => void }) {
  const [id, select] = useState('');
  const [category, set] = useState<Category>('มติที่ประชุม');
  const task = tasks.find((t) => t.id === id);
  return (
    <details class="th-card th-tint">
      <summary>สร้างร่างจากงานในโครงการ</summary>
      <div class="th-row">
        <label class="th-field">
          เลือกงาน
          <select value={id} onChange={(e) => select(e.currentTarget.value)}>
            <option value="">เลือกงานต้นทาง</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} · {statuses[t.status]}
              </option>
            ))}
          </select>
        </label>
        <label class="th-field">
          ชนิดร่าง
          <select value={category} onChange={(e) => set(e.currentTarget.value as Category)}>
            {Object.keys(prompts).map((key) => (
              <option key={key}>{key}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!task} class="th-btn" onClick={() => task && onDraft(prepare(task, category))}>
          ตรวจร่าง
        </button>
      </div>
    </details>
  );
}
