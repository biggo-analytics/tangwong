import { TK_ABOUT_MAX, TK_MAX_PROJECTS, TK_NAME_MAX, type TkProject } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../common';
import { type Board, boards, canAdmin, projects, tk, useRev } from '../data';
import { SavedText, say, ui } from '../parts';
import { Ask, close, Empty, GROUNDS, go, Hues, IconButton, Named, n, Part, Pick, Tool } from './kit';

/** The two days of a project; the later one is not before the first. */
function Days(p: {
  start: string;
  due: string;
  disabled?: boolean;
  set: (v: { start?: string; due?: string }) => void;
}) {
  return (
    <>
      <div class="tkt-two">
        <Named label="เริ่ม">
          <input
            type="date"
            class="tk-in"
            value={p.start}
            max={p.due || undefined}
            disabled={p.disabled}
            onChange={(e) => p.set({ start: e.currentTarget.value })}
          />
        </Named>
        <Named label="กำหนดเสร็จ">
          <input
            type="date"
            class="tk-in"
            value={p.due}
            min={p.start || undefined}
            disabled={p.disabled}
            onChange={(e) => p.set({ due: e.currentTarget.value })}
          />
        </Named>
      </div>
      {!!p.start && !!p.due && p.due < p.start && (
        <p class="tkt-bad" role="alert">
          กำหนดเสร็จอยู่ก่อนวันเริ่ม
        </p>
      )}
    </>
  );
}

const BoardLine = ({ b, onRemove }: { b: Board; onRemove?: (() => void) | undefined }) => (
  <>
    <span class="tkt-paint" style={{ background: b.color }} />
    <span class="tkt-said">
      <b>{b.name}</b>
      <small>{b.count ? `เสร็จ ${b.doneN} จาก ${b.count} การ์ด` : 'ยังไม่มีการ์ด'}</small>
    </span>
    {onRemove && <IconButton icon="close" label={`เอา ${b.name} ออกจากโปรเจกต์`} onClick={onRemove} />}
  </>
);
/** Put a board in a project, or in none. */
const put = (board: string, project: number | null) => tk().send({ t: 'tk.board.edit', board: n(board), project });
/** Boards that I may put into a project. */
const loose = () => boards.value.filter((x) => canAdmin(x) && !x.closed && !x.project);

export function Project({ id, b }: { id?: number | undefined; b: Board | undefined }) {
  useRev();
  const p = projects.value.find((x) => x.id === id);
  if (id && !p)
    return (
      <Tool title="โปรเจกต์" icon="folder">
        <Empty icon="folder">ไม่พบโปรเจกต์นี้ อาจถูกลบไปแล้ว</Empty>
      </Tool>
    );
  return p ? <Change key={p.id} p={p} /> : <Make b={b} />;
}

function Make({ b }: { b: Board | undefined }) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [color, setColor] = useState<string>(GROUNDS[projects.value.length % GROUNDS.length]![0]);
  const [days, setDays] = useState({ start: '', due: '' });
  const [inside, setInside] = useState<string[]>(b && canAdmin(b) && !b.project ? [b.id] : []);
  const ref = useRef('');
  // the answer carries the id: the boards picked here go in, and the project opens to go on with
  const made = tk().projectMade.value;
  useEffect(() => {
    if (!made || made.ref !== ref.current) return;
    ref.current = '';
    for (const x of inside) put(x, made.id);
    say(`สร้างโปรเจกต์ “${name.trim()}” แล้ว`);
    if (b) go({ kind: 'settings' });
    else close();
  }, [made]);
  const bad = !name.trim() || (!!days.start && !!days.due && days.due < days.start);
  const full = projects.value.length >= TK_MAX_PROJECTS;
  const mine = loose();
  return (
    <Tool
      title="สร้างโปรเจกต์"
      sub="รวมหลายบอร์ดของงานเดียวกันไว้ด้วยกัน"
      icon="folder"
      foot={
        <>
          <button type="button" class="btn" onClick={close}>
            ยกเลิก
          </button>
          <button type="submit" form="tkt-project" class="btn primary" disabled={bad || full}>
            สร้าง
          </button>
        </>
      }
    >
      <form
        id="tkt-project"
        class="tkt-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (bad || ref.current) return;
          ref.current = tk().addProject({
            name: name.trim(),
            color,
            ...(desc.trim() ? { desc: desc.trim() } : {}),
            ...(days.start ? { start: days.start } : {}),
            ...(days.due ? { due: days.due } : {}),
          });
          // no answer (a refusal is a toast): the button works again
          setTimeout(() => (ref.current = ''), 5000);
        }}
      >
        <Named label="ชื่อโปรเจกต์">
          <input
            class="tk-in"
            data-initial-focus
            placeholder="เช่น เปิดตัวเว็บใหม่"
            maxLength={TK_NAME_MAX}
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </Named>
        <Named label="รายละเอียด">
          <textarea
            class="tk-in"
            rows={2}
            placeholder="เป้าหมายของงานนี้"
            maxLength={TK_ABOUT_MAX}
            value={desc}
            onInput={(e) => setDesc(e.currentTarget.value)}
          />
        </Named>
        <Days {...days} set={(v) => setDays({ ...days, ...v })} />
        <div class="tk-field">
          สี
          <Hues label="สีของโปรเจกต์" grounds value={color} onPick={setColor} />
        </div>
        {mine.length > 0 && (
          <fieldset class="tkt-ticks">
            <legend>บอร์ดในโปรเจกต์</legend>
            {mine.map((x) => (
              <label key={x.id}>
                <input
                  type="checkbox"
                  checked={inside.includes(x.id)}
                  onChange={() =>
                    setInside(inside.includes(x.id) ? inside.filter((y) => y !== x.id) : [...inside, x.id])
                  }
                />
                <BoardLine b={x} />
              </label>
            ))}
          </fieldset>
        )}
        {full && <p class="tkt-bad">บ้านนี้มีครบ {TK_MAX_PROJECTS} โปรเจกต์แล้ว ลบอันเก่าก่อน</p>}
      </form>
    </Tool>
  );
}

function Change({ p }: { p: TkProject }) {
  const [ask, setAsk] = useState(false);
  const edit = (v: Record<string, unknown>) => tk().send({ t: 'tk.project.edit', id: p.id, ...v });
  const inside = boards.value.filter((b) => b.project === p.id);
  const cards = inside.reduce((s, b) => s + b.count, 0);
  const done = inside.reduce((s, b) => s + b.doneN, 0);
  const pc = cards ? Math.round((done / cards) * 100) : 0;
  const [draft, setDraft] = useState({ start: p.start, due: p.due });
  useEffect(() => setDraft({ start: p.start, due: p.due }), [p.start, p.due]);
  const rest = loose();
  return (
    <Tool title={p.closed ? 'โปรเจกต์นี้ปิดแล้ว' : 'โปรเจกต์'} sub={p.name} icon="folder">
      <div class="tkt-prog">
        <b>{pc}%</b>
        <span>
          เสร็จ {done} จาก {cards} การ์ด ใน {inside.length} บอร์ด
        </span>
        <div
          class="tk-pbar"
          role="progressbar"
          aria-label="ความคืบหน้าของโปรเจกต์"
          aria-valuenow={pc}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <i style={{ width: `${pc}%` }} />
        </div>
      </div>
      {p.mine ? (
        <>
          <Named label="ชื่อโปรเจกต์">
            <SavedText
              label="ชื่อโปรเจกต์"
              value={p.name}
              onSave={(v) => v.trim() && edit({ name: v.trim().slice(0, TK_NAME_MAX) })}
            />
          </Named>
          <Named label="รายละเอียด">
            <SavedText
              multi
              label="รายละเอียดของโปรเจกต์"
              placeholder="เป้าหมายของงานนี้"
              value={p.desc}
              onSave={(v) => edit({ desc: v.slice(0, TK_ABOUT_MAX) })}
            />
          </Named>
          <Days
            {...draft}
            set={(v) => {
              const next = { ...draft, ...v };
              setDraft(next);
              if (!next.start || !next.due || next.due >= next.start) edit(next);
            }}
          />
          <div class="tk-field">
            สี
            <Hues label="สีของโปรเจกต์" grounds value={p.color} onPick={(color) => edit({ color })} />
          </div>
        </>
      ) : (
        p.desc && <p class="tkt-about">{p.desc}</p>
      )}
      <Part title="บอร์ดในโปรเจกต์">
        {inside.length > 0 ? (
          <ul class="tkt-rows">
            {inside.map((b) => (
              <li key={b.id}>
                <BoardLine b={b} onRemove={canAdmin(b) && !b.closed ? () => put(b.id, null) : undefined} />
              </li>
            ))}
          </ul>
        ) : (
          <p class="tk-hint">ยังไม่มีบอร์ดในโปรเจกต์นี้</p>
        )}
        {!p.closed && (
          <div class="tk-row">
            {rest.length > 0 && (
              <Pick
                label="เพิ่มบอร์ดที่มีอยู่"
                value=""
                none="เพิ่มบอร์ดที่มีอยู่…"
                options={rest.map((b) => ({ v: b.id, t: b.name }))}
                onPick={(v) => put(v, p.id)}
              />
            )}
            <button type="button" class="btn" onClick={() => (ui.dialog.value = { kind: 'new', project: p.id })}>
              <Icon name="plus" /> สร้างบอร์ดใหม่
            </button>
          </div>
        )}
      </Part>
      {p.mine &&
        (ask ? (
          <Ask
            text={`ลบโปรเจกต์ “${p.name}”? บอร์ดและการ์ดทั้งหมดยังอยู่ แค่ไม่ได้อยู่ในโปรเจกต์แล้ว`}
            yes="ลบโปรเจกต์"
            onNo={() => setAsk(false)}
            onYes={() => {
              tk().send({ t: 'tk.project.del', id: p.id });
              close();
            }}
          />
        ) : (
          <div class="tk-row">
            <button type="button" class="btn" onClick={() => edit({ closed: !p.closed })}>
              <Icon name={p.closed ? 'restart' : 'check'} /> {p.closed ? 'เปิดอีกครั้ง' : 'ปิดโปรเจกต์ (งานเสร็จแล้ว)'}
            </button>
            <button type="button" class="btn" onClick={() => setAsk(true)}>
              <Icon name="trash" /> ลบโปรเจกต์
            </button>
          </div>
        ))}
    </Tool>
  );
}
