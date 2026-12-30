import { TK_PTS_MAX } from '@tangwong/protocol';
import { dayOf, plusDays, TK_REMIND_DEFAULT, TK_REMINDERS, TK_REPEATS } from '@tangwong/protocol/task-logic';
import { useState } from 'preact/hooks';
import { Icon } from '../common';
import { type Board, type Card, COLORS, labelOf, ME, memberIds, nameOf, ownCards, tk } from './data';
import { Av, Lb, MenuItem, Select } from './parts';

/*
 * What a card is given: people, labels, dates, points and a sprint. The same lists open under the fields of the card
 * window and from the quick menu of a card on the board.
 */

const n = (id: string) => Number(id);
const edit = (k: Card, f: Record<string, unknown>) => tk().editCard(n(k.id), f);

export function WhoMenu({ b, k }: { b: Board; k: Card }) {
  const all = memberIds(b);
  const row = (m: string) => {
    const on = k.who.includes(m);
    return (
      <MenuItem
        key={m}
        role="option"
        checked={on}
        icon={<Av name={m} size="sm" />}
        onPick={() => edit(k, { who: on ? k.who.filter((w) => w !== m) : [...k.who, m] })}
      >
        {nameOf(m)}
        {m === ME && ' (ฉัน)'}
      </MenuItem>
    );
  };
  return (
    <>
      <div class="tk-pgrp">เลือกได้หลายคน</div>
      <div class="tk-pscroll">{[...all].sort((x, y) => (y === ME ? 1 : 0) - (x === ME ? 1 : 0)).map(row)}</div>
    </>
  );
}

/** Make a label, or change or delete one, inside the labels popover. */
function LabelForm({ b, k, id, back }: { b: Board; k: Card; id: string; back: () => void }) {
  const cur = id === 'new' ? undefined : labelOf(b, id);
  const [name, setName] = useState(cur?.name ?? '');
  const [color, setColor] = useState(cur?.color ?? COLORS[b.labels.length % COLORS.length] ?? '');
  const [ask, setAsk] = useState(false);
  const used = cur ? [...ownCards(b), ...b.away].filter((c) => c.lbs.includes(cur.id)).length : 0;
  return (
    <div class="tk-pform" data-card-label={k.id}>
      <label class="tk-field">
        ชื่อป้าย
        <input
          class="tk-in"
          value={name}
          maxLength={100}
          placeholder="ชื่อป้าย (เว้นว่างได้)"
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </label>
      <fieldset class="tk-swatches">
        <legend class="tk-faint">สี</legend>
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            class={`tk-sw${c === color ? ' on' : ''}`}
            style={{ background: c }}
            aria-label={`สี ${c}`}
            aria-pressed={c === color}
            onClick={() => setColor(c)}
          />
        ))}
      </fieldset>
      {ask && cur ? (
        <div class="tk-confirm" role="alert">
          ลบ “{cur.name || 'ป้ายไม่มีชื่อ'}” ออกจาก {used} การ์ด?
          <button
            type="button"
            class="btn sm danger"
            onClick={() => {
              tk().send({ t: 'tk.label.del', id: n(cur.id) });
              back();
            }}
          >
            ลบป้าย
          </button>
          <button type="button" class="btn sm" onClick={() => setAsk(false)}>
            ยกเลิก
          </button>
        </div>
      ) : (
        <div class="tk-pfoot">
          {cur && (
            <button type="button" class="btn sm ghost" onClick={() => setAsk(true)}>
              <Icon name="trash" /> ลบป้าย
            </button>
          )}
          <span class="tk-sp" />
          <button type="button" class="btn sm" onClick={back}>
            กลับ
          </button>
          <button
            type="button"
            class="btn sm primary"
            onClick={() => {
              if (cur) tk().send({ t: 'tk.label.edit', id: n(cur.id), name: name.trim(), color });
              else tk().send({ t: 'tk.label.add', board: n(b.id), name: name.trim(), color });
              back();
            }}
          >
            บันทึก
          </button>
        </div>
      )}
    </div>
  );
}

export function LabelMenu({ b, k }: { b: Board; k: Card }) {
  const [on, setOn] = useState<string | null>(null);
  const [q, setQ] = useState('');
  if (on) return <LabelForm b={b} k={k} id={on} back={() => setOn(null)} />;
  const toggle = (id: string) =>
    edit(k, { lbs: (k.lbs.includes(id) ? k.lbs.filter((i) => i !== id) : [...k.lbs, id]).map(Number) });
  return (
    <>
      {b.labels.length > 8 && (
        <input
          class="tk-in"
          placeholder="ค้นหาป้าย"
          aria-label="ค้นหาป้าย"
          value={q}
          onInput={(e) => setQ(e.currentTarget.value)}
        />
      )}
      <div class="tk-pgrp">เลือกได้หลายป้าย</div>
      <div class="tk-pscroll">
        {b.labels
          .filter((l) => l.name.toLowerCase().includes(q.trim().toLowerCase()))
          .map((l) => (
            <div key={l.id} class="tk-lrow">
              <MenuItem role="option" checked={k.lbs.includes(l.id)} onPick={() => toggle(l.id)}>
                <Lb name={l.name || '(ไม่มีชื่อ)'} color={l.color} />
              </MenuItem>
              <button type="button" class="tk-ib" aria-label={`แก้ป้าย ${l.name}`} onClick={() => setOn(l.id)}>
                <Icon name="pencil" />
              </button>
            </div>
          ))}
      </div>
      <hr />
      <MenuItem icon={<Icon name="plus" />} onPick={() => setOn('new')}>
        สร้างป้ายใหม่
      </MenuItem>
    </>
  );
}

/** The first choice of the repeat list: not at all. */
const NEVER = TK_REPEATS[0] ?? '';

export function DateMenu({ k, close }: { k: Card; close: () => void }) {
  const [s, setS] = useState(k.start);
  const [d, setD] = useState(k.due);
  const [tm, setTm] = useState(k.dueTime ?? '');
  const [rem, setRem] = useState(k.rem ?? TK_REMIND_DEFAULT);
  const [rep, setRep] = useState(k.rep || NEVER);
  const today = dayOf(Date.now());
  // Friday of this week, or of the next one from Friday on
  const friday = plusDays(today, ((5 - new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) + 1);
  const wrong = !!s && !!d && s > d;
  return (
    <div class="tk-pform">
      <fieldset class="tk-quick" aria-label="เลือกวันส่งเร็วๆ">
        {(
          [
            ['วันนี้', today],
            ['พรุ่งนี้', plusDays(today, 1)],
            ['วันศุกร์', friday],
            ['อีก 1 สัปดาห์', plusDays(today, 7)],
          ] as const
        ).map(([t, day]) => (
          <button key={t} type="button" class="tk-chip sm" aria-pressed={d === day} onClick={() => setD(day)}>
            {t}
          </button>
        ))}
      </fieldset>
      <div class="tk-two">
        <label class="tk-field">
          วันเริ่ม
          <input
            class={`tk-in${s ? '' : ' none'}`}
            type="date"
            value={s}
            onInput={(e) => setS(e.currentTarget.value)}
          />
        </label>
        <label class="tk-field">
          วันส่ง
          <input
            class={`tk-in${d ? '' : ' none'}`}
            type="date"
            value={d}
            onInput={(e) => setD(e.currentTarget.value)}
          />
        </label>
        <label class="tk-field">
          เวลา (เว้นว่างได้)
          <input
            class={`tk-in${tm ? '' : ' none'}`}
            type="time"
            value={tm}
            disabled={!d}
            onInput={(e) => setTm(e.currentTarget.value)}
          />
        </label>
        <div class="tk-field">
          เตือน
          <Select label="เตือน" value={rem} options={[...TK_REMINDERS]} onPick={setRem} />
        </div>
      </div>
      <div class="tk-field">
        ทำซ้ำ
        <Select label="ทำซ้ำ" value={rep} options={[...TK_REPEATS]} onPick={setRep} />
      </div>
      {rep !== NEVER && <p class="tk-hint">{d ? 'พอติ๊กเสร็จ ระบบจะสร้างการ์ดใบถัดไปให้เอง' : 'ต้องมีวันส่งก่อน จึงจะทำซ้ำได้'}</p>}
      {wrong && (
        <p class="tk-error" role="alert">
          วันเริ่มอยู่หลังวันส่ง
        </p>
      )}
      <div class="tk-pfoot">
        {(k.start || k.due) && (
          <button
            type="button"
            class="btn sm ghost"
            onClick={() => {
              edit(k, { start: '', due: '' });
              close();
            }}
          >
            <Icon name="trash" /> เอาวันที่ออก
          </button>
        )}
        <span class="tk-sp" />
        <button
          type="button"
          class="btn sm primary"
          disabled={wrong}
          onClick={() => {
            edit(k, { start: s, due: d, dueTime: d ? tm : '', rem, rep });
            close();
          }}
        >
          ตกลง
        </button>
      </div>
    </div>
  );
}

const POINTS = [0, 0.5, 1, 2, 3, 5, 8, 13, 21];
/** Story points: the usual scale, or any number. */
export function PointsMenu({ k, close }: { k: Card; close: () => void }) {
  const [v, setV] = useState(k.pts === undefined ? '' : String(k.pts));
  const set = (pts: number | null) => {
    edit(k, { pts });
    close();
  };
  const num = Number(v);
  const ok = v.trim() !== '' && num >= 0 && num <= TK_PTS_MAX;
  return (
    <div class="tk-pform tk-ptsf">
      <p class="tk-hint">งานหนักแค่ไหนเมื่อเทียบกับงานอื่น ไม่ใช่จำนวนชั่วโมง</p>
      <fieldset class="tk-quick" aria-label="แต้ม">
        {POINTS.map((p) => (
          <button key={p} type="button" class="tk-chip sm" aria-pressed={k.pts === p} onClick={() => set(p)}>
            {p}
          </button>
        ))}
      </fieldset>
      <form
        class="tk-pfoot"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) set(num);
        }}
      >
        <input
          class="tk-in"
          type="number"
          min={0}
          max={TK_PTS_MAX}
          step="0.5"
          aria-label="แต้มอื่น"
          placeholder="แต้มอื่น"
          value={v}
          onInput={(e) => setV(e.currentTarget.value)}
        />
        <button type="submit" class="btn sm primary" disabled={!ok}>
          ตกลง
        </button>
        {k.pts !== undefined && (
          <button type="button" class="btn sm ghost" onClick={() => set(null)}>
            ไม่มีแต้ม
          </button>
        )}
      </form>
    </div>
  );
}

/** The sprints a card can still go into. */
export function SprintMenu({ b, k, close }: { b: Board; k: Card; close: () => void }) {
  const set = (sprint: number | null) => {
    edit(k, { sprint });
    close();
  };
  const open = b.sprints.filter((s) => s.state !== 'done' || s.id === k.sprint);
  return (
    <div class="tk-pscroll">
      <MenuItem role="option" checked={k.sprint === undefined} onPick={() => set(null)}>
        ไม่อยู่ใน Sprint
      </MenuItem>
      {open.map((s) => (
        <MenuItem key={s.id} role="option" checked={k.sprint === s.id} onPick={() => set(s.id)}>
          {s.name}
          {s.state === 'on' ? ' (กำลังทำ)' : s.state === 'done' ? ' (จบแล้ว)' : ''}
        </MenuItem>
      ))}
    </div>
  );
}
