import { useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  type Board,
  type Card,
  canAdmin,
  canEdit,
  dueState,
  dueText,
  type Field,
  fmt,
  type Item,
  itemDue,
  labelOf,
  memberIds,
  nameOf,
  tk,
} from './data';
import { DateMenu, LabelMenu, PointsMenu, SprintMenu, WhoMenu } from './menus';
import { Av, Lb, Menu, MenuItem, ui } from './parts';
import { valueText } from './values';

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

const none = (text: string, icon?: string) => (
  <span class="tk-nopill">
    {icon && <Icon name={icon} />}
    {text}
  </span>
);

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

/** One custom field's editor: a choice list, or a box with OK and clear. */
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
            {k.due ? dueText(k.due, k.dueTime) : k.start ? 'ไม่มีวันส่ง' : ''}
            {k.rep ? ` · ${k.rep}` : ''}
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
      {(b.agile || k.pts !== undefined) &&
        pill(
          'pts',
          'แต้ม',
          k.pts === undefined ? none('ยังไม่ให้แต้ม') : <span class="tk-pts">{k.pts}</span>,
          (close) => <PointsMenu k={k} close={close} />,
          true,
        )}
      {b.agile &&
        !k.tpl &&
        pill(
          'sprint',
          'Sprint',
          k.sprint === undefined ? (
            none('ยังไม่อยู่ในรอบ')
          ) : (
            <span>{b.sprints.find((s) => s.id === k.sprint)?.name ?? '…'}</span>
          ),
          (close) => <SprintMenu b={b} k={k} close={close} />,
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
                  ...(b.agile
                    ? ([
                        ['pts', 'แต้ม', 'trophy'],
                        ['sprint', 'Sprint', 'flag'],
                      ] as const)
                    : []),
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
