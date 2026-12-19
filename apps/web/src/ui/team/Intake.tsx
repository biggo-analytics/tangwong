import { hasTeamSource, MAX_TEAM_REFERENCES, type TeamTask, teamReferences } from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { type Panel, People, person, statuses } from './shared';

type IntakeProps = Pick<Panel, 'view' | 'uid' | 'send'>;
type Origin = { source: string; title: string; url?: string; owner?: string; due?: string };

function Form({ view, uid, send, from, close }: IntakeProps & { from?: Origin; close: () => void }) {
  const [title, write] = useState(from?.title.slice(0, 140) ?? '');
  const [owner, assign] = useState(from?.owner ?? uid);
  const [due, schedule] = useState(from?.due ?? '');
  const [url, link] = useState('');
  const [id, choose] = useState('');
  const canOwn = (task: TeamTask) =>
    teamReferences(task).length < MAX_TEAM_REFERENCES &&
    (!from?.owner || from.owner === task.owner) &&
    (view.admin || task.owner === uid);
  const candidates = view.tasks.filter(canOwn);
  const save = async () => {
    const address = from?.url || url.trim();
    const target = address ? { url: address } : {};
    const ok =
      id && from
        ? await send({ kind: 'attach', id, source: from.source, ...target })
        : await send({
            kind: 'create',
            title: title.trim(),
            owner,
            due,
            ...target,
            ...(from ? { source: from.source } : {}),
          });
    if (ok) close();
  };
  return (
    <form
      class="th-card th-tint"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {from && <small>ติดตามในห้องนี้เท่านั้น การบันทึกและปิดงานจะไม่เปลี่ยนสถานะที่ต้นทาง</small>}
      {from && !!candidates.length && (
        <label class="th-field">
          วิธีติดตาม
          <select value={id} onChange={(e) => choose(e.currentTarget.value)}>
            <option value="">สร้างงานใหม่</option>
            {candidates.map((t) => (
              <option value={t.id} key={t.id}>
                ผูกกับ {t.title} · {person(view, t.owner)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!id && (
        <>
          <label class="th-field">
            ชื่องาน
            <input value={title} required maxLength={140} onInput={(e) => write(e.currentTarget.value)} />
          </label>
          <div class="th-row">
            {view.admin && !from?.owner ? (
              <People view={view} value={owner} set={assign} />
            ) : (
              <span>ผู้รับผิดชอบ · {person(view, owner)}</span>
            )}
            <label class="th-field">
              กำหนดส่ง
              <input type="date" max="9999-12-31" value={due} onInput={(e) => schedule(e.currentTarget.value)} />
            </label>
          </div>
          {!from && (
            <label class="th-field">
              ลิงก์อ้างอิง
              <input
                type="url"
                placeholder="https://"
                maxLength={1024}
                pattern="https://.+"
                value={url}
                onInput={(e) => link(e.currentTarget.value)}
              />
            </label>
          )}
        </>
      )}
      <div class="th-row">
        <button
          type="submit"
          class="th-btn th-primary"
          disabled={id ? !candidates.some((t) => t.id === id) : !title.trim()}
        >
          {id ? 'ยืนยันผูกงาน' : 'บันทึกงาน'}
        </button>
        <button type="button" class="th-btn" onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

export function Intake(props: IntakeProps & { from?: Origin }) {
  const { view, uid, from } = props;
  const [open, setOpen] = useState(false);
  if (!view.enabled.includes('work')) return null;
  const linked = from && view.tasks.find((t) => hasTeamSource(t, from.source, from.url));
  if (linked)
    return (
      <p>
        <span class="th-badge" data-state={linked.status}>
          {statuses[linked.status]}
        </span>{' '}
        {linked.title} · {person(view, linked.owner)}
      </p>
    );
  if (from?.owner && !view.people.some((p) => p.uid === from.owner)) return <small>ผู้รับงานยังไม่ได้เข้าทีม</small>;
  if (from?.owner && !view.admin && from.owner !== uid) return <small>ผู้รับงานหรือผู้ดูแลเพิ่มงานนี้ได้</small>;
  return open ? (
    <Form {...props} close={() => setOpen(false)} />
  ) : (
    <div>
      <button type="button" class={from ? 'th-btn' : 'th-btn th-primary'} onClick={() => setOpen(true)}>
        {from ? 'ติดตามงานนี้' : '+ เพิ่มงาน'}
      </button>
    </div>
  );
}

export function MeetingIntake(props: Panel & { house: HouseSession }) {
  const { view, house } = props;
  const items = house.viewOf(view.zone)?.todo.filter((i) => !i.done) ?? [];
  return (
    <div class="th-stack">
      <p class="th-muted">เลือกงานที่ตกลงในห้องประชุม สมาชิกทั้งบ้านยังเห็นรายการต้นทาง ชื่อที่ไม่ได้ผูกกับบัญชีต้องเลือกผู้รับผิดชอบอีกครั้ง</p>
      {items.length ? (
        items.map((item) => (
          <div class="th-card" key={item.id}>
            <b>{item.text}</b>
            <small>
              {item.who ? `ผู้รับงาน · ${item.who} · ` : ''}บันทึกโดย {item.name}
            </small>
            <Intake {...props} from={{ title: item.text, source: `meeting:${item.id}`, owner: item.assignee }} />
          </div>
        ))
      ) : (
        <p>ยังไม่มีงานค้างในแท็บงานของห้องประชุม</p>
      )}
    </div>
  );
}
