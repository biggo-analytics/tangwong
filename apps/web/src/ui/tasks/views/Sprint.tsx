import { TK_SPRINT_DAYS, type TkSprint } from '@tangwong/protocol';
import { daysBetween, dueAt, plusDays, sprintStat, velocity } from '@tangwong/protocol/task-logic';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../common';
import { type Board, type Card, colName, fmt, inSprint, labelOf, ownCards, tk } from '../data';
import { Av, Check, Lb, Sheet, say, showColumn, ui } from '../parts';
import { today } from './kit';

const num = (n: number) => String(Math.round(n * 10) / 10);
const close = () => {
  ui.dialog.value = null;
};

/** Messages waiting for their turn: the server takes 20 a second, and a plan can change a hundred cards at once. */
const queue: { t: string; [k: string]: unknown }[] = [];
let pump: ReturnType<typeof setTimeout> | undefined;
function flush() {
  for (const m of queue.splice(0, 12)) tk().send(m);
  pump = queue.length ? setTimeout(flush, 800) : undefined;
}
const sendAll = (list: { t: string; [k: string]: unknown }[]) => {
  queue.push(...list);
  if (!pump) flush();
};

type Draft = { on: boolean; pts: string };
const ptsOf = (v: string) => {
  const n = Math.round(Number(v) * 2) / 2;
  return v.trim() === '' || !Number.isFinite(n) ? undefined : Math.min(Math.max(n, 0), 100);
};

function CardRow(p: { b: Board; k: Card; d: Draft; onChange: (d: Draft) => void }) {
  const { b, k, d } = p;
  return (
    <div class={`tkv-prow${d.on ? ' on' : ''}`}>
      <label>
        <input type="checkbox" checked={d.on} onChange={(e) => p.onChange({ ...d, on: e.currentTarget.checked })} />
        <span class="tkv-pt">
          {k.done && <Icon name="check" />}
          {k.title}
          {k.lbs.slice(0, 3).map((l) => {
            const lb = labelOf(b, l);
            return lb && <Lb key={l} name={lb.name} color={lb.color} />;
          })}
        </span>
      </label>
      {k.who.slice(0, 2).map((u) => (
        <Av key={u} name={u} size="sm" />
      ))}
      <input
        class="tk-in tkv-ptin"
        type="number"
        inputMode="decimal"
        min={0}
        max={100}
        step={0.5}
        placeholder="แต้ม"
        aria-label={`แต้มของ ${k.title}`}
        value={d.pts}
        onInput={(e) => p.onChange({ ...d, pts: e.currentTarget.value })}
      />
    </div>
  );
}

const LENGTHS = [1, 2, 3, 4];
/** Plan a sprint: its name, goal and days, and the cards that go in. Nothing is sent before a button is pressed. */
function Plan({ b, sprint }: { b: Board; sprint: TkSprint }) {
  const on = sprint.state === 'on';
  const over = sprint.state === 'done';
  const other = b.sprints.find((s) => s.state === 'on' && s.id !== sprint.id);
  const now = today();
  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal);
  const [start, setStart] = useState(sprint.start || now);
  const [end, setEnd] = useState(sprint.end || plusDays(sprint.start || now, 13));
  const [q, setQ] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const was = (k: Card): Draft => ({ on: k.sprint === sprint.id, pts: k.pts === undefined ? '' : String(k.pts) });
  const get = (k: Card) => drafts[k.id] ?? was(k);
  const set = (k: Card, d: Draft) => setDrafts({ ...drafts, [k.id]: d });

  const kind = new Map(b.cols.map((c) => [c.id, c.kind]));
  const store = b.cols.find((c) => c.kind === 'backlog');
  /** Where the work of a sprint begins. */
  const todo = b.cols.find((c) => c.kind === 'todo') ?? b.cols.find((c) => c.kind !== 'backlog' && c.kind !== 'done');
  const shelf = store?.name ?? 'คลังงาน';
  const place = new Map(b.cols.map((c, i) => [c.id, i]));
  const mine = inSprint(b, sprint.id).sort(
    (x, y) => Number(x.done) - Number(y.done) || (place.get(x.col) ?? 0) - (place.get(y.col) ?? 0),
  );
  const free = ownCards(b).filter((k) => k.sprint === undefined && !k.done && kind.get(k.col) !== 'done');
  const found = (list: Card[]) => list.filter((k) => !q || k.title.toLowerCase().includes(q.toLowerCase()));
  const backlog = free.filter((k) => kind.get(k.col) === 'backlog');
  const rest = free.filter((k) => kind.get(k.col) !== 'backlog');
  const picked = [...mine, ...free].filter((k) => get(k).on);
  const past = sprint.past ?? [];
  const pts = picked.reduce((n, k) => n + (ptsOf(get(k).pts) ?? 0), 0) + past.reduce((n, [p]) => n + p, 0);
  const blank = picked.filter((k) => ptsOf(get(k).pts) === undefined).length;
  const speed = velocity(b.sprints);
  const tooMuch = !!speed && pts > speed.pts;
  const order = dueAt(start) !== null && dueAt(end) !== null && end >= start;
  const long = order && daysBetween(start, end) >= TK_SPRINT_DAYS;
  const bad = !name.trim() || !order || long;
  const days = bad ? 0 : daysBetween(start, end) + 1;

  /** What the plan changes, as messages: only for what is not as it was. */
  const edits = () => {
    const out: { t: string; [k: string]: unknown }[] = [];
    const about = {
      ...(name.trim() === sprint.name ? {} : { name: name.trim() }),
      ...(goal.trim() === sprint.goal ? {} : { goal: goal.trim() }),
      ...(over || start === sprint.start ? {} : { start }),
      ...(over || end === sprint.end ? {} : { end }),
    };
    if (Object.keys(about).length) out.push({ t: 'tk.sprint.edit', id: sprint.id, ...about });
    for (const k of [...mine, ...free]) {
      const d = get(k);
      const w = was(k);
      const id = Number(k.id);
      const p = ptsOf(d.pts);
      const inBacklog = kind.get(k.col) === 'backlog';
      const turned = d.on !== w.on;
      out.push(
        ...(p !== k.pts || (turned && !(on && d.on && inBacklog))
          ? [
              {
                t: 'tk.card.edit',
                id,
                ...(p === k.pts ? {} : { pts: p ?? null }),
                ...(turned && !(on && d.on && inBacklog) ? { sprint: d.on ? sprint.id : null } : {}),
              },
            ]
          : []),
      );
      // into a sprint that runs: out of the backlog to where work begins; and back when it is taken out
      if (turned && on && d.on && inBacklog && todo) out.push({ t: 'tk.card.move', id, list: Number(todo.id) });
      if (turned && !d.on && !inBacklog && !k.done && store)
        out.push({ t: 'tk.card.move', id, list: Number(store.id) });
    }
    return out;
  };
  const save = () => {
    if (bad) return;
    const list = edits();
    sendAll(list);
    close();
    if (list.length) say(`บันทึก ${name.trim()} แล้ว`);
  };
  const begin = () => {
    if (bad) return;
    sendAll([
      ...edits().filter((m) => m.t !== 'tk.card.edit' || 'pts' in m || m.sprint === null),
      { t: 'tk.sprint.start', id: sprint.id, cards: picked.slice(0, 200).map((k) => Number(k.id)) },
    ]);
    close();
    say(`เริ่ม ${name.trim()} แล้ว`);
    // the cards have just moved there: a phone shows one column at a time
    if (todo) showColumn(todo.id);
  };
  const part = (title: string, list: Card[], none: string) => {
    const seen = found(list);
    const all = seen.length > 0 && seen.every((k) => get(k).on);
    return (
      <fieldset class="tkv-pgroup">
        <legend>
          {title} <span class="tkv-n">{list.length}</span>
          {seen.length > 1 && (
            <button
              type="button"
              class="tk-lnk"
              onClick={() =>
                setDrafts({ ...drafts, ...Object.fromEntries(seen.map((k) => [k.id, { ...get(k), on: !all }])) })
              }
            >
              {all ? 'ไม่เลือกเลย' : 'เลือกทั้งหมด'}
            </button>
          )}
        </legend>
        {seen.map((k) => (
          <CardRow key={k.id} b={b} k={k} d={get(k)} onChange={(d) => set(k, d)} />
        ))}
        {!seen.length && <p class="tkv-none">{q ? 'ไม่พบการ์ด' : none}</p>}
      </fieldset>
    );
  };
  return (
    <Sheet
      title={on ? `แก้แผน ${sprint.name}` : `วางแผน ${sprint.name}`}
      sub={b.name}
      icon="flag"
      size="md"
      onClose={close}
      foot={
        <>
          <button type="button" class="btn" onClick={close}>
            ยกเลิก
          </button>
          <button type="button" class={`btn${on || other || over ? ' primary' : ''}`} disabled={bad} onClick={save}>
            บันทึกแผน
          </button>
          {sprint.state === 'plan' && !other && (
            <button type="button" class="btn primary" disabled={bad || !picked.length} onClick={begin}>
              <Icon name="play" /> เริ่ม Sprint
            </button>
          )}
        </>
      }
    >
      <div class="tkv-plan">
        <div class="tk-two">
          <label class="tk-field">
            ชื่อ
            <input class="tk-in" maxLength={100} value={name} onInput={(e) => setName(e.currentTarget.value)} />
          </label>
          <label class="tk-field">
            เป้าหมาย
            <input
              class="tk-in"
              maxLength={300}
              placeholder="จบรอบนี้แล้วอยากได้อะไร"
              value={goal}
              onInput={(e) => setGoal(e.currentTarget.value)}
            />
          </label>
        </div>
        {!over && (
          <div class="tkv-when2">
            <label class="tk-field">
              เริ่ม
              <input
                class="tk-in"
                type="date"
                value={start}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  // moving the first day takes the length along
                  if (dueAt(v) !== null && !bad) setEnd(plusDays(v, days - 1));
                  setStart(v);
                }}
              />
            </label>
            <label class="tk-field">
              จบ
              <input class="tk-in" type="date" value={end} min={start} onInput={(e) => setEnd(e.currentTarget.value)} />
            </label>
            <fieldset class="tk-seg tkv-seg" aria-label="ยาวกี่สัปดาห์">
              {LENGTHS.map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={days === w * 7}
                  disabled={dueAt(start) === null}
                  onClick={() => setEnd(plusDays(start, w * 7 - 1))}
                >
                  {w} สัปดาห์
                </button>
              ))}
            </fieldset>
          </div>
        )}
        {bad && name.trim() !== '' && <p class="tk-error">{long ? 'รอบหนึ่งยาวได้ไม่เกิน 1 ปี' : 'วันจบต้องไม่มาก่อนวันเริ่ม'}</p>}
        {other && !on && !over && <p class="tk-hint">{other.name} กำลังทำอยู่ วางแผนไว้ก่อนได้ แล้วเริ่มเมื่อจบรอบนั้น</p>}
        <div class={`tkv-sum${tooMuch ? ' over' : ''}`} role="status">
          <b>
            {picked.length + past.length} การ์ด · {num(pts)} แต้ม
          </b>
          {speed ? (
            <>
              <span class="tkv-load" aria-hidden="true">
                <i style={{ width: `${Math.min(pts / Math.max(speed.pts * 1.5, pts, 1), 1) * 100}%` }} />
                <em style={{ left: `${(speed.pts / Math.max(speed.pts * 1.5, pts, 1)) * 100}%` }} />
              </span>
              <span>
                {tooMuch
                  ? `ทีมทำได้เฉลี่ย ${num(speed.pts)} แต้มต่อรอบ แผนนี้เกินมา ${num(pts - speed.pts)} แต้ม`
                  : `ทีมทำได้เฉลี่ย ${num(speed.pts)} แต้มต่อรอบ`}
              </span>
            </>
          ) : (
            <span>จบรอบแรกแล้วจะรู้ว่าทีมทำได้กี่แต้มต่อรอบ</span>
          )}
          {blank > 0 && <span>{blank} ใบยังไม่มีแต้ม</span>}
        </div>
        {b.cards.length > 12 && (
          <label class="tk-search tkv-find">
            <Icon name="search" />
            <input
              placeholder="ค้นหาการ์ด"
              aria-label="ค้นหาการ์ดในแผน"
              value={q}
              onInput={(e) => setQ(e.currentTarget.value)}
            />
          </label>
        )}
        {part('อยู่ใน Sprint นี้', mine, `ยังไม่มีการ์ด เลือกจาก ${shelf} ข้างล่าง`)}
        {part(shelf, backlog, `ไม่มีการ์ดใน ${shelf}`)}
        {rest.length > 0 && part('ยังไม่อยู่ใน Sprint ไหน', rest, '')}
      </div>
    </Sheet>
  );
}

/** Finish the running sprint: what was done, where the rest goes, and whether the finished cards are put away. */
function End({ b, sprint }: { b: Board; sprint: TkSprint }) {
  const [rest, setRest] = useState<'next' | 'backlog'>('next');
  const [archive, setArchive] = useState(true);
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  const cards = inSprint(b, sprint.id);
  const past = sprint.past ?? [];
  const stat = sprintStat(
    [
      ...cards.map((k) => ({ pts: k.pts, doneAt: k.done ? (k.doneAt ?? Date.now()) : null })),
      ...past.map(([pts, doneAt]) => ({ pts, doneAt })),
    ],
    '',
    '',
  );
  const open = cards.filter((k) => !k.done);
  const done = cards.filter((k) => k.done);
  const next = b.sprints.filter((s) => s.state === 'plan').sort((x, y) => (x.start < y.start ? -1 : 1))[0];
  const store = b.cols.find((c) => c.kind === 'backlog');
  const share = stat.pts ? stat.donePts / stat.pts : stat.cards ? stat.done / stat.cards : 0;
  const list = (title: string, ks: Card[], icon: string) =>
    ks.length > 0 && (
      <details class="tkv-endl" open={ks === open && ks.length <= 6}>
        <summary>
          <Icon name={icon} /> {title} {ks.length} ใบ
        </summary>
        <ul>
          {ks.map((k) => (
            <li key={k.id}>
              <span>{k.title}</span>
              <small>
                {colName(b, k.col)}
                {k.pts !== undefined && ` · ${num(k.pts)} แต้ม`}
              </small>
            </li>
          ))}
        </ul>
      </details>
    );
  return (
    <Sheet
      title={`จบ ${sprint.name}`}
      sub={sprint.start && sprint.end ? `${fmt(sprint.start)} – ${fmt(sprint.end)}` : b.name}
      icon="flag"
      onClose={close}
      foot={
        <>
          <button type="button" class="btn" onClick={close}>
            ยังไม่จบ
          </button>
          <button
            ref={go}
            type="button"
            class="btn primary"
            onClick={() => {
              tk().send({ t: 'tk.sprint.end', id: sprint.id, rest, ...(archive && done.length ? { archive } : {}) });
              close();
              say(`จบ ${sprint.name} แล้ว เสร็จ ${stat.done} จาก ${stat.cards} การ์ด`);
            }}
          >
            <Icon name="flag" /> จบ Sprint
          </button>
        </>
      }
    >
      <div class="tkv-plan">
        <div class="tkv-tiles">
          <div class="tkv-tile">
            <span>การ์ดที่เสร็จ</span>
            <b>
              {stat.done}
              <small> / {stat.cards}</small>
            </b>
          </div>
          <div class="tkv-tile">
            <span>แต้มที่ทำได้</span>
            <b>
              {num(stat.donePts)}
              <small> / {num(stat.pts)}</small>
            </b>
          </div>
        </div>
        <div class="tkv-prog" aria-hidden="true">
          <i style={{ width: `${share * 100}%` }} />
        </div>
        {sprint.goal && <p class="tkv-goal">{sprint.goal}</p>}
        {list('ยังไม่เสร็จ', open, 'clock')}
        {list('เสร็จแล้ว', done, 'check')}
        {open.length > 0 && (
          <fieldset class="tkv-pgroup">
            <legend>งานที่ยังไม่เสร็จไปไหนต่อ</legend>
            <Check
              type="radio"
              name="tkv-rest"
              on={rest === 'next'}
              set={() => setRest('next')}
              label={next ? `ไปรอบถัดไป (${next.name})` : 'ไปรอบถัดไป (สร้าง Sprint ใหม่ให้)'}
            />
            <Check
              type="radio"
              name="tkv-rest"
              on={rest === 'backlog'}
              set={() => setRest('backlog')}
              label={store ? `กลับไปที่ ${store.name}` : 'เอาออกจาก Sprint'}
            />
          </fieldset>
        )}
        {done.length > 0 && (
          <Check on={archive} set={setArchive} label={`เก็บการ์ดที่เสร็จ ${done.length} ใบเข้าคลัง (เปิดดูและนำกลับได้)`} />
        )}
      </div>
    </Sheet>
  );
}

export const SprintWindow = ({ b, sprint, step }: { b: Board; sprint: TkSprint; step: 'plan' | 'end' }) =>
  step === 'end' ? <End b={b} sprint={sprint} /> : <Plan key={sprint.id} b={b} sprint={sprint} />;
