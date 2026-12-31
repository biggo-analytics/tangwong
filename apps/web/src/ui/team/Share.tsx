import { dayKey, thaiDay } from '@tangwong/meeting';
import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import { type Panel, person, statuses } from './shared';

type Mode = 'slack' | 'line' | 'morning' | 'evening';
function report({ view, today }: Panel, mode: Mode) {
  const tasks = view.tasks.filter((t) =>
    mode === 'line'
      ? t.status === 'blocked'
      : mode === 'morning'
        ? t.planDay === today && t.status !== 'done'
        : t.status !== 'done' || dayKey(t.completedAt ?? t.reportedAt ?? t.updated) === today,
  );
  const title = { slack: 'สรุปงาน', line: 'แจ้งเหตุ', morning: 'แผนเช้า', evening: 'สรุปเย็น' }[mode];
  const lines = tasks.map((t) => {
    const updated = t.reportedAt && dayKey(t.reportedAt) === today;
    return [
      `• ${person(view, t.owner)} · ${t.title} · ${statuses[t.status]}`,
      t.due && `ส่ง ${thaiDay(t.due)}`,
      mode === 'evening' && !updated && 'ยังไม่ได้รายงานวันนี้',
      updated && mode !== 'line' && mode !== 'morning' && t.result,
      mode !== 'line' && t.remaining && `ทำต่อ · ${t.remaining}`,
      t.blocker && `ปัญหา · ${t.blocker}`,
    ]
      .filter(Boolean)
      .join('\n');
  });
  return lines.length ? [`${title} · ${view.name} · ${thaiDay(today)}`, ...lines].join('\n') : '';
}

export function Share(props: Panel & { mode: Mode }) {
  const { view, send, mode } = props;
  const isLine = mode === 'line';
  const service = isLine ? 'line' : 'slack';
  const label = isLine ? 'LINE' : 'Slack';
  const available = view.enabled.includes(service) && view.providers.includes(service);
  const publish = available && view.admin && view.writable.includes(service);
  const [draft, write] = useState<{ text: string; revision: number }>();
  const [copied, setCopied] = useState('');
  const text = draft?.text ?? report(props, mode);
  const edit = (next: string) => {
    write({ text: next, revision: draft?.revision ?? view.revision });
    setCopied('');
  };
  const changed = draft?.text && draft.revision !== view.revision;
  const destination = view.destinations?.[service];
  return (
    <div class="th-card">
      <div class="th-bar">
        <h3>{isLine ? 'ร่างแจ้งเหตุจากงานที่ติดปัญหา' : 'ร่างสรุปงานของทีม'}</h3>
        {draft && (
          <button
            type="button"
            class="th-btn"
            onClick={() => {
              write(undefined);
              setCopied('');
            }}
          >
            สร้างร่างใหม่
          </button>
        )}
      </div>
      <label class="th-field">
        ตรวจข้อความก่อนแชร์
        <textarea
          rows={7}
          placeholder={isLine ? 'ระบุเหตุ ผลกระทบ และผู้ประสานงาน' : 'พิมพ์สรุปของทีม'}
          value={text}
          onInput={(e) => edit(e.currentTarget.value)}
        />
      </label>
      {changed && <p class="th-danger">ข้อมูลทีมเปลี่ยนแล้ว ตรวจร่างอีกครั้งหรือสร้างร่างใหม่</p>}
      {publish && (
        <p class="th-muted">
          ปลายทาง · {label} {destination} · {text.length}/2,500 ตัวอักษร ผู้รับอาจอยู่นอกทีม ลบข้อมูลในตั้งวงแล้วข้อความที่ส่งยังอยู่
        </p>
      )}
      {view.enabled.includes(service) && !available && <small>ยังไม่ได้เชื่อม {label} กับห้องนี้</small>}
      {available && !publish && <small>เฉพาะผู้ดูแลที่ได้รับสิทธิ์ส่งข้อความไปยัง {label} ได้</small>}
      <div class="th-row">
        <button
          type="button"
          class="th-btn"
          disabled={!text.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied('คัดลอกแล้ว');
            } catch {
              setCopied('เลือกข้อความแล้วคัดลอกด้วยตนเอง');
            }
          }}
        >
          คัดลอกร่าง
        </button>
        {publish && (
          <ConfirmButton
            key={`${view.revision}:${destination}:${text}`}
            class="th-btn th-primary"
            label={`ส่งไป ${label}`}
            confirm={`ยืนยันส่งไป ${label}`}
            disabled={!text.trim() || text.length > 2500}
            onConfirm={async () => {
              if (
                await send({ kind: 'provider', action: { op: isLine ? 'lineAlert' : 'slackSend', text: text.trim() } })
              )
                edit('');
            }}
          />
        )}
        <small role="status">{copied}</small>
      </div>
    </div>
  );
}
