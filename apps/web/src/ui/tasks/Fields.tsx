import { useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  type Board,
  type Card,
  COLORS,
  canAdmin,
  canEdit,
  dueState,
  type Field,
  fmt,
  type Item,
  itemDue,
  labelOf,
  memberIds,
  nameOf,
  tk,
} from './data';
import { Av, Lb, Menu, MenuItem, Select, ui } from './parts';

const n = (id: string) => Number(id);

/* What a card's fields look like in the card window: one row of "label: value" buttons, each opening its own popover. */

/** Which fields a person hid from the row of a board (only on this device). */
function useHidden(board: string): [string[], (key: string) => void] {
  const key = `tk-hide:${board}`;
  const read = (): string[] => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  const [hid, setHid] = useState(read);
  return [
    hid,
    (f) => {
      const next = hid.includes(f) ? hid.filter((x) => x !== f) : [...hid, f];
      setHid(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // storage may be full or off: the choice just lasts until the card closes
      }
    },
  ];
}

export function valueText(f: Field, k: Card): string {
  const v = k.fields[f.id];
  if (v === undefined || v === '' || v === false) return '';
  if (f.type === 'check') return '✓';
  if (f.type === 'date') return fmt(String(v));
  return String(v);
}

const none = (text: string, icon?: string) => (
  <span class="tk-nopill">
    {icon && <Icon name={icon} />}
    {text}
  </span>
);

function WhoMenu({ b, k }: { b: Board; k: Card }) {
  const set = (who: string[]) => tk().editCard(n(k.id), { who });
  return (
    <>
      <div class="tk-pgrp">เลือกได้หลายคน</div>
      <div class="tk-pscroll">
        {memberIds(b).map((m) => {
          const on = k.who.includes(m);
          return (
            <MenuItem
              key={m}
              role="option"
              checked={on}
              icon={<Av name={m} size="sm" />}
              onPick={() => set(on ? k.who.filter((w) => w !== m) : [...k.who, m])}
            >
              {nameOf(m)}
            </MenuItem>
          );
        })}
      </div>
    </>
  );
}

/** Make a label, or change or delete one, inside the labels popover. */
function LabelForm({ b, id, back }: { b: Board; id: string; back: () => void }) {
  const cur = id === 'new' ? undefined : labelOf(b, id);
  const [name, setName] = useState(cur?.name ?? '');
  const [color, setColor] = useState(cur?.color ?? COLORS[0] ?? '');
  return (
    <div class="tk-pform">
      <label class="tk-field">
        ชื่อป้าย
        <input
          class="tk-in"
          value={name}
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
      <div class="tk-pfoot">
        {cur && (
          <button
            type="button"
            class="btn sm ghost"
            onClick={() => {
              tk().send({ t: 'tk.label.del', id: n(cur.id) });
              back();
            }}
          >
            <Icon name="trash" /> ลบป้ายจากทุกการ์ด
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
    </div>
  );
}

function LabelMenu({ b, k }: { b: Board; k: Card }) {
  const [edit, setEdit] = useState<string | null>(null);
  if (edit) return <LabelForm b={b} id={edit} back={() => setEdit(null)} />;
  const toggle = (id: string) =>
    tk().editCard(n(k.id), {
      lbs: (k.lbs.includes(id) ? k.lbs.filter((i) => i !== id) : [...k.lbs, id]).map(Number),
    });
  return (
    <>
      <div class="tk-pgrp">เลือกได้หลายป้าย</div>
      <div class="tk-pscroll">
        {b.labels.map((l) => (
          <div key={l.id} class="tk-lrow">
            <MenuItem role="option" checked={k.lbs.includes(l.id)} onPick={() => toggle(l.id)}>
              <Lb name={l.name || '(ไม่มีชื่อ)'} color={l.color} />
            </MenuItem>
            <button type="button" class="tk-ib" aria-label={`แก้ป้าย ${l.name}`} onClick={() => setEdit(l.id)}>
              <Icon name="pencil" />
            </button>
          </div>
        ))}
      </div>
      <hr />
      <MenuItem icon={<Icon name="plus" />} onPick={() => setEdit('new')}>
        สร้างป้ายใหม่
      </MenuItem>
    </>
  );
}

const REMINDERS = ['ไม่เตือน', 'ตอนครบกำหนด', 'ก่อน 1 ชม.', 'ก่อน 1 วัน', 'ก่อน 2 วัน'];
const REPEATS = ['ไม่ทำซ้ำ', 'ทุกวัน', 'ทุกสัปดาห์', 'ทุกเดือน'];

function DateMenu({ k, close }: { k: Card; close: () => void }) {
  const [s, setS] = useState(k.start);
  const [d, setD] = useState(k.due);
  const [tm, setTm] = useState(k.dueTime ?? '18:00');
  const [rem, setRem] = useState(k.rem ?? 'ก่อน 1 วัน');
  const [rep, setRep] = useState(k.rep ?? 'ไม่ทำซ้ำ');
  return (
    <div class="tk-pform">
      <div class="tk-two">
        <label class="tk-field">
          วันเริ่ม
          <input class="tk-in" type="date" value={s} onInput={(e) => setS(e.currentTarget.value)} />
        </label>
        <label class="tk-field">
          วันส่ง
          <input class="tk-in" type="date" value={d} onInput={(e) => setD(e.currentTarget.value)} />
        </label>
        <label class="tk-field">
          เวลา
          <input class="tk-in" type="time" value={tm} onInput={(e) => setTm(e.currentTarget.value)} />
        </label>
        <div class="tk-field">
          เตือน
          <Select label="เตือน" value={rem} options={REMINDERS} onPick={setRem} />
        </div>
      </div>
      <div class="tk-field">
        ทำซ้ำ
        <Select label="ทำซ้ำ" value={rep} options={REPEATS} onPick={setRep} />
      </div>
      <div class="tk-pfoot">
        <button
          type="button"
          class="btn sm ghost"
          onClick={() => {
            tk().editCard(n(k.id), { start: '', due: '' });
            close();
          }}
        >
          <Icon name="trash" /> ไม่มีวันที่
        </button>
        <span class="tk-sp" />
        <button
          type="button"
          class="btn sm primary"
          onClick={() => {
            tk().editCard(n(k.id), { start: s, due: d, dueTime: tm, rem, rep });
            close();
          }}
        >
          ตกลง
        </button>
      </div>
    </div>
  );
}

/** One custom field's editor: a choice list, or a box with OK and clear. */
/** The person on one checklist item: the same list as the card's people, but one at a time. */
export function ItemWho({ b, it, edit }: { b: Board; it: Item; edit: boolean }) {
  const set = (who: string | null) => tk().send({ t: 'tk.item.edit', id: n(it.id), who });
  return (
    <Menu
      title={`คนรับผิดชอบ ${it.t}`}
      class="tk-ib sm"
      role="listbox"
      disabled={!edit}
      label={
        it.who ? (
          <Av name={it.who} size="sm" />
        ) : (
          <span class="tk-noav">
            <Icon name="friends" />
          </span>
        )
      }
    >
      {(close) => (
        <div class="tk-pscroll">
          <MenuItem
            role="option"
            checked={!it.who}
            onPick={() => {
              set(null);
              close();
            }}
          >
            ไม่มีคน
          </MenuItem>
          {memberIds(b).map((m) => (
            <MenuItem
              key={m}
              role="option"
              checked={it.who === m}
              icon={<Av name={m} size="sm" />}
              onPick={() => {
                set(m);
                close();
              }}
            >
              {nameOf(m)}
            </MenuItem>
          ))}
        </div>
      )}
    </Menu>
  );
}

/** The due day of one checklist item, as a small chip that opens a date box. */
export function ItemDate({ it, edit }: { it: Item; edit: boolean }) {
  const [d, setD] = useState(it.due ?? '');
  const ds = itemDue(it);
  const save = (due: string | null, close: () => void) => {
    tk().send({ t: 'tk.item.edit', id: n(it.id), due });
    close();
  };
  return (
    <Menu
      title={`วันครบ ${it.t}`}
      class={`tk-dchip ${ds}`}
      role="dialog"
      disabled={!edit}
      label={it.due ? fmt(it.due) : <Icon name="calendar" />}
    >
      {(close) => (
        <div class="tk-pform">
          <input
            class="tk-in"
            type="date"
            aria-label={`วันครบ ${it.t}`}
            value={d}
            onInput={(e) => setD(e.currentTarget.value)}
          />
          <div class="tk-pfoot">
            <button type="button" class="btn sm ghost" onClick={() => save(null, close)}>
              ไม่มีวันที่
            </button>
            <span class="tk-sp" />
            <button type="button" class="btn sm primary" onClick={() => save(d || null, close)}>
              ตกลง
            </button>
          </div>
        </div>
      )}
    </Menu>
  );
}

function FieldMenu({ f, k, close }: { f: Field; k: Card; close: () => void }) {
  const cur = String(k.fields[f.id] ?? '');
  const [draft, setDraft] = useState(cur);
  const set = (v: string | number | null) => tk().setValue(n(k.id), n(f.id), v);
  if (f.type === 'drop')
    return (
      <div class="tk-pscroll">
        {f.opts.map((o) => (
          <MenuItem
            key={o}
            role="option"
            checked={o === cur}
            onPick={() => {
              set(o === cur ? null : o);
              close();
            }}
          >
            {o}
          </MenuItem>
        ))}
      </div>
    );
  const save = () => {
    const v = draft.trim();
    if (v !== cur) set(v === '' ? null : f.type === 'number' ? Number(v) : v);
    close();
  };
  return (
    <div class="tk-pform">
      <label class="tk-field">
        {f.name}
        <input
          class="tk-in"
          type={(f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text') as 'text'}
          value={draft}
          onInput={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
      </label>
      <div class="tk-pfoot">
        <button
          type="button"
          class="btn sm ghost"
          onClick={() => {
            set(null);
            close();
          }}
        >
          <Icon name="trash" /> ล้างค่า
        </button>
        <span class="tk-sp" />
        <button type="button" class="btn sm primary" onClick={save}>
          ตกลง
        </button>
      </div>
    </div>
  );
}

/**
 * The card's fields in one wrapping row: people, labels and dates, then each custom field. Each is a button that opens
 * its own popover (people and labels stay open while ticked); "แก้ฟิลด์" hides or shows them and adds a new one.
 */
export function FieldRow({ b, k }: { b: Board; k: Card }) {
  const edit = canEdit(b);
  const [hid, toggleHidden] = useHidden(b.id);
  const ds = dueState(k);
  const pill = (
    key: string,
    name: string,
    value: preact.ComponentChildren,
    menu: (close: () => void) => preact.ComponentChildren,
    wide = false,
  ) =>
    !hid.includes(key) && (
      <Menu
        key={key}
        title={name}
        class="tk-hi"
        role={wide ? 'dialog' : 'listbox'}
        disabled={!edit}
        label={
          <>
            <span class="tk-hk">{name}</span>
            {value}
          </>
        }
      >
        {menu}
      </Menu>
    );
  const customs = b.fields.filter((f) => !hid.includes(f.id));
  return (
    <div class="tk-frow">
      {pill(
        'who',
        'คนรับผิดชอบ',
        k.who.length ? (
          <span class="tk-avs">
            {k.who.map((w) => (
              <Av key={w} name={w} size="sm" />
            ))}
          </span>
        ) : (
          <span class="tk-noav">
            <Icon name="friends" />
          </span>
        ),
        () => (
          <WhoMenu b={b} k={k} />
        ),
      )}
      {pill(
        'lbs',
        'ป้าย',
        k.lbs.length ? (
          <span class="tk-wrap">
            {k.lbs.map((id) => {
              const l = labelOf(b, id);
              return l && <Lb key={id} name={l.name} color={l.color} />;
            })}
          </span>
        ) : (
          none('ไม่มีป้าย')
        ),
        () => (
          <LabelMenu b={b} k={k} />
        ),
      )}
      {pill(
        'dates',
        'วันที่',
        k.start || k.due ? (
          <span class={`tk-dv ${ds}`}>
            {k.start ? `${fmt(k.start)} – ` : ''}
            {k.due ? `${fmt(k.due)}${k.dueTime ? ` ${k.dueTime}` : ''}` : ''}
            {ds === 'late' ? ' · เลยกำหนด' : ds === 'soon' ? ' · ใกล้ครบ' : ''}
          </span>
        ) : (
          none('ไม่มีกำหนด', 'calendar')
        ),
        (close) => (
          <DateMenu k={k} close={close} />
        ),
        true,
      )}
      {customs.map((f) =>
        f.type === 'check' ? (
          <button
            key={f.id}
            type="button"
            class="tk-hi"
            role="switch"
            aria-checked={k.fields[f.id] === true}
            disabled={!edit}
            onClick={() => tk().setValue(n(k.id), n(f.id), k.fields[f.id] === true ? null : true)}
          >
            <span class="tk-hk">{f.name}</span>
            {k.fields[f.id] === true ? <Icon name="check" /> : none('ยังไม่ติ๊ก')}
          </button>
        ) : (
          pill(
            f.id,
            f.name,
            valueText(f, k) ? <span>{valueText(f, k)}</span> : none('ยังไม่มี'),
            (close) => <FieldMenu f={f} k={k} close={close} />,
            f.type !== 'drop',
          )
        ),
      )}
      {edit && (
        <Menu
          title="แก้ฟิลด์"
          class="tk-lnk tk-fedit"
          right
          label={
            <>
              <Icon name="sliders" /> แก้ฟิลด์
            </>
          }
        >
          {(close) => (
            <>
              <div class="tk-pgrp">ฟิลด์ที่แสดงในการ์ดนี้</div>
              {(
                [
                  ['who', 'คนรับผิดชอบ', 'friends'],
                  ['lbs', 'ป้าย', 'tag'],
                  ['dates', 'วันที่', 'calendar'],
                  ...b.fields.map((f) => [f.id, f.name, 'flag'] as const),
                ] as const
              ).map(([key, name, icon]) => (
                <MenuItem
                  key={key}
                  icon={<Icon name={icon} />}
                  on={!hid.includes(key)}
                  onPick={() => toggleHidden(key)}
                >
                  {name}
                </MenuItem>
              ))}
              {canAdmin(b) && (
                <>
                  <hr />
                  <MenuItem
                    icon={<Icon name="plus" />}
                    onPick={() => {
                      ui.dialog.value = { kind: 'fields' };
                      close();
                    }}
                  >
                    เพิ่มฟิลด์ใหม่
                  </MenuItem>
                </>
              )}
            </>
          )}
        </Menu>
      )}
    </div>
  );
}
