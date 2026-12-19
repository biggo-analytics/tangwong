import { dayKey, thaiDay } from '@tangwong/meeting';
import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import type { TeamProps } from './OpenTeam';
import { External, type Panel, person, statuses } from './shared';

export function ProjectLinks({ view, send, enter, house }: Panel & TeamProps) {
  const [title, set] = useState('');
  const [url, link] = useState('');
  const booking = house.office.value.bookings.filter((b) => b.zone === view.zone && b.end > house.serverNow());
  return (
    <section class="th-stack">
      <div class="th-bar">
        <span>
          {view.people.length} คน · นัดที่กำลังจะถึง {booking.length} รายการ
        </span>
        {enter && (
          <button type="button" class="th-btn" onClick={() => enter(view.zone)}>
            เข้าห้องประชุม
          </button>
        )}
      </div>
      <p class="th-muted">เก็บลิงก์เอกสาร งานออกแบบ และบอร์ดโครงการไว้ด้วยกัน สมาชิกยังต้องมีสิทธิ์ที่ต้นทาง</p>
      {view.admin && (
        <form
          class="th-card th-tint"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await send({ kind: 'link', title: title.trim(), url: url.trim() })) {
              set('');
              link('');
            }
          }}
        >
          <div class="th-row">
            <label class="th-field">
              ชื่อลิงก์
              <input maxLength={140} value={title} required onInput={(e) => set(e.currentTarget.value)} />
            </label>
            <label class="th-field">
              ลิงก์ HTTPS
              <input
                type="url"
                pattern="https://.+"
                maxLength={1024}
                placeholder="https://"
                value={url}
                required
                onInput={(e) => link(e.currentTarget.value)}
              />
            </label>
          </div>
          <small>สมาชิกทุกคนในทีมจะเห็นลิงก์ หลีกเลี่ยงการแนบลิงก์ที่มีรหัสผ่านหรือรหัสเข้าถึง</small>
          <div>
            <button class="th-btn th-primary" type="submit" disabled={!title.trim() || !url.trim()}>
              เพิ่มลิงก์
            </button>
          </div>
        </form>
      )}
      <div class="th-grid">
        {view.links.map((l) => (
          <div class="th-card" key={l.id}>
            <b>{l.title}</b>
            <div class="th-bar">
              <External url={l.url} />
              {view.admin && (
                <ConfirmButton
                  class="th-btn th-danger"
                  label="นำลิงก์ออก"
                  confirm="ยืนยันนำออก"
                  onConfirm={() => void send({ kind: 'unlink', id: l.id })}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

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
      {changed && <p class="th-danger">ข้อมูลทีมเปลี่ยนหลังแก้ร่าง ตรวจทานอีกครั้งหรือสร้างร่างใหม่</p>}
      {publish && (
        <p class="th-muted">
          ปลายทาง · {label} {destination} · {text.length}/2,500 ตัวอักษร ผู้รับอาจอยู่นอกทีม การลบข้อมูลในตั้งวงไม่ลบข้อความที่ส่งแล้ว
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
