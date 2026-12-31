import { dayKey, thaiDay } from '@tangwong/meeting';
import { type TeamTask, teamReferences } from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import { Intake } from './Intake';
import { Column, drag, External, late, type Panel, People, person, statuses, when } from './shared';

type Row = Panel & { task: TeamTask };
type Status = Exclude<TeamTask['status'], 'planned'>;
const states = Object.keys(statuses) as TeamTask['status'][];
const own = (p: Row) => p.view.admin || p.task.owner === p.uid;
const complete = (t: TeamTask, today: string) =>
  t.status === 'done' && dayKey(t.completedAt ?? t.reportedAt ?? t.updated) === today;

function Report({ task: t, send, move, close }: Row & { move: Status; close: () => void }) {
  const [status, set] = useState(move);
  const [result, setResult] = useState(t.result);
  const [remaining, setNext] = useState(t.remaining);
  const [blocker, setBlock] = useState(t.blocker);
  const done = status === 'done';
  return (
    <form
      class="th-card th-tint"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await send({
            kind: 'report',
            id: t.id,
            status,
            result,
            remaining: done ? '' : remaining,
            blocker: status === 'blocked' ? blocker : '',
          })
        )
          close();
      }}
    >
      <b>{t.title}</b>
      <label class="th-field">
        สถานะงาน
        <select value={status} onChange={(e) => set(e.currentTarget.value as Status)}>
          <option value="working">กำลังทำ</option>
          <option value="review">รอตรวจ</option>
          <option value="blocked">ติดปัญหา</option>
          <option value="done">เสร็จแล้ว</option>
        </select>
      </label>
      <label class="th-field">
        ผลที่ทำได้{done && ' *'}
        <textarea value={result} required={done} maxLength={300} onInput={(e) => setResult(e.currentTarget.value)} />
      </label>
      {!done && (
        <label class="th-field">
          สิ่งที่ต้องทำต่อ *
          <textarea value={remaining} required maxLength={300} onInput={(e) => setNext(e.currentTarget.value)} />
        </label>
      )}
      {status === 'blocked' && (
        <label class="th-field">
          ปัญหาที่พบ *
          <textarea value={blocker} required maxLength={300} onInput={(e) => setBlock(e.currentTarget.value)} />
        </label>
      )}
      {done && t.help && <small>เมื่อปิดงาน ระบบจะปิดคำขอช่วยด้วย</small>}
      <div class="th-row">
        <button class="th-btn th-primary" type="submit">
          บันทึกผล
        </button>
        <button class="th-btn" type="button" onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

function Request({ task: t, send, close }: Row & { close: () => void }) {
  const [text, set] = useState('');
  return (
    <form
      class="th-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await send({ kind: 'help', id: t.id, text: text.trim() })) close();
      }}
    >
      <label class="th-field">
        อยากให้ช่วยเรื่องอะไร
        <textarea maxLength={300} value={text} onInput={(e) => set(e.currentTarget.value)} required />
      </label>
      <div class="th-row">
        <button class="th-btn th-primary" type="submit" disabled={!text.trim()}>
          ส่งคำขอช่วย
        </button>
        <button class="th-btn" type="button" onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

function Assignment({ task: t, view, send, close }: Row & { close: () => void }) {
  const [owner, set] = useState(t.owner);
  return (
    <form
      class="th-stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await send({ kind: 'assign', id: t.id, uid: owner })) close();
      }}
    >
      <People view={view} value={owner} set={set} />
      {t.help && <small>เมื่อเปลี่ยนผู้รับผิดชอบ คำขอช่วยเดิมจะปิดลง</small>}
      <div class="th-row">
        <button class="th-btn th-primary" type="submit" disabled={!owner || owner === t.owner}>
          ยืนยันมอบหมาย
        </button>
        <button class="th-btn" type="button" onClick={close}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

function Sources({ task, view }: Row) {
  const { trello, github } = view.data;
  return (
    <>
      {!task.source && task.url && <External url={task.url} />}
      {teamReferences(task).map(({ source, url }) => {
        if (!url)
          return (
            <small key={source}>
              {source.startsWith('meeting:') ? 'จากที่ประชุม' : 'รับเรื่อง'} #{source.split(':')[1]}
            </small>
          );
        const card = trello?.cards.find((c) => c.url === url);
        const pull = github?.pulls.find((p) => p.url === url);
        const list = card && trello?.lists.find((l) => l.id === card.list);
        const label = pull
          ? `PR #${pull.number} · ${pull.review} · CI ${pull.checks}`
          : list
            ? `Trello · ${list.name}`
            : undefined;
        const stale = pull ? view.stale.includes('github') : card && view.stale.includes('trello');
        return (
          <External key={source} url={url}>
            {stale && label ? `ข้อมูลเดิม · ${label}` : label}
          </External>
        );
      })}
    </>
  );
}

function Task(props: Row & { board?: boolean }) {
  const { task: t, view, uid, today, send } = props;
  const [edit, set] = useState<'report' | 'help' | 'assign'>();
  const close = () => set(undefined);
  const can = own(props);
  const help = view.enabled.includes('help') && t.status !== 'done';
  return (
    <article class="th-card" {...drag(t.id, !!props.board && can && !edit)}>
      <div class="th-bar">
        <span class="th-badge" data-state={t.status}>
          {statuses[t.status]}
        </span>
        <small>{person(view, t.owner)}</small>
      </div>
      <h4>{t.title}</h4>
      <div class="th-row">
        {t.due && (
          <small class={late(t, today) ? 'th-danger' : ''}>
            {late(t, today) ? 'เลยกำหนด' : 'ส่ง'} {thaiDay(t.due)}
          </small>
        )}
        {t.planDay === today && <small>แผนวันนี้</small>}
        <Sources {...props} />
      </div>
      {t.result && <p class="th-tall">ผล · {t.result}</p>}
      {t.remaining && <p class="th-tall">ทำต่อ · {t.remaining}</p>}
      {t.blocker && <p class="th-tall th-danger">{t.blocker}</p>}
      {help && t.help && (
        <div class="th-card th-tint">
          <p class="th-tall">ขอคนช่วย · {t.help}</p>
          {t.helper && <b>ผู้ช่วย · {person(view, t.helper)}</b>}
          <div class="th-row">
            {uid !== t.owner && (!t.helper || t.helper === uid) && (
              <button class="th-btn" type="button" onClick={() => void send({ kind: 'assist', id: t.id })}>
                {t.helper ? 'ถอนตัว' : 'รับช่วย'}
              </button>
            )}
            {can && (
              <ConfirmButton
                class="th-btn"
                label="ปิดคำขอ"
                confirm="ยืนยันปิดคำขอ"
                onConfirm={() => void send({ kind: 'help', id: t.id, text: '' })}
              />
            )}
          </div>
        </div>
      )}
      <small>แก้ไขล่าสุด {when(t.updated)}</small>
      {can &&
        (!edit ? (
          <div class="th-row">
            <button class="th-btn" type="button" onClick={() => set('report')}>
              {t.status === 'done' ? 'ทบทวนผล' : 'รายงานผล'}
            </button>
            {help && !t.help && (
              <button class="th-btn" type="button" onClick={() => set('help')}>
                ขอผู้ช่วย
              </button>
            )}
            {view.people.length > 1 && (
              <button class="th-btn" type="button" onClick={() => set('assign')}>
                มอบหมาย
              </button>
            )}
            <ConfirmButton
              class="th-btn th-danger"
              label="ลบงาน"
              confirm="ยืนยันลบงาน"
              onConfirm={() => void send({ kind: 'delete', id: t.id })}
            />
          </div>
        ) : edit === 'report' ? (
          <Report {...props} move={t.status === 'planned' ? 'working' : t.status} close={close} />
        ) : edit === 'help' && help ? (
          <Request {...props} close={close} />
        ) : (
          edit === 'assign' && <Assignment {...props} close={close} />
        ))}
    </article>
  );
}

function Cards(props: Panel & { items: TeamTask[]; board?: boolean }) {
  const { items, board } = props;
  const [move, set] = useState<{ task: TeamTask; status: Status }>();
  const card = (t: TeamTask) => <Task {...props} key={`${t.id}:${t.updated}`} task={t} />;
  if (!items.length) return <p class="th-muted">ยังไม่มีงานในรายการนี้</p>;
  if (!board) return <div class="th-grid">{items.map(card)}</div>;
  const active = move && items.find((t) => t.id === move.task.id && t.updated === move.task.updated);
  return (
    <>
      <small>ลากการ์ดไปสถานะใหม่แล้วบันทึกผล หรือกด “รายงานผล” บนการ์ด</small>
      {active && move && (
        <Report
          key={`${active.id}:${move.status}`}
          {...props}
          task={active}
          move={move.status}
          close={() => set(undefined)}
        />
      )}
      <div class="th-columns">
        {states.map((s) => {
          const matches = items.filter((t) => t.status === s);
          return (
            <Column
              key={s}
              title={statuses[s]}
              state={s}
              count={matches.length}
              drop={
                s === 'planned'
                  ? undefined
                  : (id) => {
                      const task = items.find((t) => t.id === id);
                      if (task && task.status !== s && own({ ...props, task })) set({ task, status: s });
                    }
              }
            >
              {matches.map(card)}
            </Column>
          );
        })}
      </div>
    </>
  );
}

function Morning(props: Panel) {
  const { view, send, uid, today } = props;
  const list = view.tasks.filter((t) => t.owner === uid && t.status !== 'done');
  const [picked, set] = useState<string[]>([]);
  const ids = picked.filter((id) => list.some((t) => t.id === id));
  return (
    <div class="th-stack">
      <Intake {...props} />
      <p>งานใหม่อยู่ในแผนวันนี้แล้ว เลือกงานค้างมาทำต่อได้โดยไม่เปลี่ยนกำหนดส่ง</p>
      {list.map((t) => (
        <label key={t.id} class="th-card">
          <span class="th-row">
            <input
              type="checkbox"
              checked={t.planDay === today || ids.includes(t.id)}
              disabled={t.planDay === today}
              onChange={(e) => set(e.currentTarget.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))}
            />
            <b>{t.title}</b>
            <small>
              {statuses[t.status]} {t.due && `· ส่ง ${thaiDay(t.due)}`}
            </small>
          </span>
          {t.remaining && <small>{t.remaining}</small>}
        </label>
      ))}
      {!!ids.length && (
        <button
          type="button"
          class="th-btn th-primary"
          disabled={ids.length > 100}
          onClick={async () => {
            if (await send({ kind: 'plan', ids })) set([]);
          }}
        >
          ยืนยันแผนเช้า {ids.length} งาน
        </button>
      )}
      {ids.length > 100 && <small>เลือกได้ครั้งละ 100 งาน</small>}
    </div>
  );
}

export function Work(props: Panel & { mode: 'morning' | 'evening' | 'help' | 'work'; task?: string }) {
  const { view, uid, mode, today } = props;
  const [mine, setMine] = useState(mode !== 'help');
  const [target, focus] = useState(mode === 'work' ? props.task : undefined);
  const [board, setBoard] = useState(false);
  const [query, search] = useState('');
  const [filter, choose] = useState('');
  const tasks = view.tasks.filter(
    (t) =>
      (!mine || t.owner === uid || t.helper === uid) &&
      (mode !== 'help' || t.help) &&
      (mode !== 'evening' || t.status !== 'done' || complete(t, today)) &&
      (!filter ||
        (filter === 'late'
          ? late(t, today)
          : filter === 'pending'
            ? t.status !== 'done' && (!t.reportedAt || dayKey(t.reportedAt) !== today)
            : filter === t.status)) &&
      (!query.trim() ||
        [t.title, t.result, t.remaining, t.blocker, t.help, person(view, t.owner)]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  );
  if (mode === 'morning') return <Morning {...props} />;
  if (target)
    return (
      <div class="th-stack">
        <button class="th-btn" type="button" onClick={() => focus(undefined)}>
          ดูงานอื่นในโครงการ
        </button>
        <Cards {...props} items={tasks.filter((t) => t.id === target)} />
      </div>
    );
  return (
    <div class="th-stack">
      {mode === 'work' && <Intake {...props} />}
      {mode === 'help' && <p>เจ้าของงานขอคนช่วยได้จากการ์ดงาน และยังเป็นผู้รับผิดชอบ</p>}
      {mode === 'evening' && <p>ตรวจงานที่ยังเปิดและงานที่ปิดวันนี้ พร้อมผลและขั้นตอนถัดไปก่อนส่งสรุป</p>}
      <div class="th-bar">
        <div class="th-row">
          <button type="button" class="th-btn" aria-pressed={mine} onClick={() => setMine(true)}>
            เกี่ยวกับฉัน
          </button>
          <button type="button" class="th-btn" aria-pressed={!mine} onClick={() => setMine(false)}>
            ทั้งทีม
          </button>
        </div>
        <div class="th-row">
          <span class="th-muted">{tasks.length} งาน</span>
          <button type="button" aria-pressed={board} class="th-btn" onClick={() => setBoard(!board)}>
            {board ? 'ดูรายการ' : 'ดูบอร์ด'}
          </button>
        </div>
      </div>
      <div class="th-row">
        <input
          aria-label="ค้นงาน"
          placeholder="ค้นชื่องานหรือผู้รับผิดชอบ"
          value={query}
          onInput={(e) => search(e.currentTarget.value)}
        />
        <select aria-label="กรองตามสถานะ" value={filter} onChange={(e) => choose(e.currentTarget.value)}>
          <option value="">ทุกสถานะ</option>
          <option value="late">เลยกำหนด</option>
          <option value="pending">ยังไม่ได้รายงานวันนี้</option>
          {states.map((s) => (
            <option key={s} value={s}>
              {statuses[s]}
            </option>
          ))}
        </select>
      </div>
      <Cards {...props} items={tasks} board={board} />
    </div>
  );
}

export function Dashboard(props: Panel) {
  const { view: v, today, open } = props;
  const active = v.tasks.filter((t) => t.status !== 'done');
  const blocked = active.filter((t) => t.status === 'blocked');
  const finished = v.tasks.filter((t) => complete(t, today));
  const overdue = active.filter((t) => late(t, today));
  const progress = v.tasks.length ? Math.round(((v.tasks.length - active.length) * 100) / v.tasks.length) : 0;
  return (
    <div class="th-stack">
      {v.enabled.includes('work') && (
        <>
          <div class="th-metrics">
            <button type="button" onClick={() => open('work')}>
              <b>{active.length}</b>งานค้าง
            </button>
            <div>
              <b>{blocked.length}</b>ติดปัญหา
            </div>
            <div>
              <b class={overdue.length ? 'th-danger' : ''}>{overdue.length}</b>เลยกำหนด
            </div>
            <div>
              <b class="th-good">{finished.length}</b>ปิดวันนี้
            </div>
            {v.enabled.includes('help') && (
              <button type="button" onClick={() => open('help')}>
                <b>{active.filter((t) => t.help && !t.helper).length}</b>รอคนช่วย
              </button>
            )}
          </div>
          {!!v.tasks.length && (
            <div class="th-card">
              <div class="th-bar">
                <b>ความคืบหน้าโครงการ</b>
                <span>
                  ปิดแล้ว {v.tasks.length - active.length} จาก {v.tasks.length} งาน · {progress}%
                </span>
              </div>
              <progress max={100} value={progress} aria-label="ความคืบหน้าโครงการ" />
              {v.people.map((p) => {
                const tasks = active.filter((t) => t.owner === p.uid);
                return (
                  <div class="th-bar" key={p.uid}>
                    <b>{p.name}</b>
                    <small>
                      ค้าง {tasks.length} · ติดปัญหา {tasks.filter((t) => t.status === 'blocked').length} · ปิดวันนี้{' '}
                      {finished.filter((t) => t.owner === p.uid).length}
                    </small>
                  </div>
                );
              })}
            </div>
          )}
          <h3>กำหนดส่งใกล้ที่สุด</h3>
          <Cards
            {...props}
            items={active
              .filter((t) => t.due)
              .sort((a, b) => a.due.localeCompare(b.due))
              .slice(0, 4)}
          />
        </>
      )}
      <div class="th-metrics">
        {v.data.trello && (
          <button type="button" onClick={() => open('trello')}>
            <b>{v.data.trello.cards.length}</b>การ์ด Trello
          </button>
        )}
        {v.data.github && (
          <button type="button" onClick={() => open('github')}>
            <b>{v.data.github.pulls.filter((p) => p.state === 'เปิด').length}</b>PR ที่เปิด
          </button>
        )}
      </div>
      <h3>สมาชิก · {v.people.length} คน</h3>
      <div class="th-row">
        {v.people.map((p) => (
          <span class="th-badge" key={p.uid}>
            {p.name}
            {p.admin ? ' · ผู้ดูแล' : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
