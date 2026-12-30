import { TK_MAX_ACTS, TK_MAX_RULES, TK_NAME_MAX, TK_TITLE_MAX, type TkAct, type TkRule } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../common';
import { type Board, memberIds, nameOf, tk, useRev } from '../data';
import { Menu, MenuItem, say } from '../parts';
import { Ask, Empty, edits, IconButton, manages, n, type Option, Part, Pick, Seg, Tool } from './kit';
import { autoName, broken, type Draft, doAll, ideas, ownName, ruleText, starter, WEEK, whenText } from './say';

/* What a board does by itself: its rules and buttons as sentences, ready-made ones to add, and the editor. */

type Trig = TkRule['trig'];
const ICONS: Record<Trig['on'], string> = {
  button: 'target',
  board: 'play',
  add: 'plus',
  move: 'swap',
  done: 'check',
  undone: 'restart',
  label: 'tag',
  who: 'friends',
  checks: 'checkbox',
  due: 'flag',
  time: 'clock',
};

/** A rule as two lines: what sets it off, and what it does. */
const Said = ({ b, r, name }: { b: Board; r: Draft; name?: string }) => (
  <span class="tkt-said">
    <b>{name || whenText(b, r.trig)}</b>
    <small>{name ? ruleText(b, r) : doAll(b, r)}</small>
  </span>
);

export function Rules({ b }: { b: Board }) {
  useRev();
  const [edit, setEdit] = useState<Draft | TkRule | null>(null);
  const [ask, setAsk] = useState(0);
  const admin = manages(b);
  if (edit) return <Editor b={b} from={edit} onDone={() => setEdit(null)} />;
  const full = b.rules.length >= TK_MAX_RULES;
  const more = admin && !full ? ideas(b).slice(0, 6) : [];
  const add = (r: Draft) => tk().send({ t: 'tk.rule.add', board: n(b.id), ...r, name: r.name ?? autoName(b, r) });
  const row = (r: TkRule) =>
    ask === r.id ? (
      <Ask
        text={`ลบ “${ownName(r) || whenText(b, r.trig)}”? การ์ดที่ทำไปแล้วไม่เปลี่ยน`}
        yes="ลบ"
        onNo={() => setAsk(0)}
        onYes={() => {
          setAsk(0);
          tk().send({ t: 'tk.rule.del', id: r.id });
        }}
      />
    ) : (
      <>
        <span class="tkt-tile">
          <Icon name={ICONS[r.trig.on]} />
        </span>
        {admin ? (
          <button type="button" class="tkt-main" onClick={() => setEdit(r)}>
            <Said b={b} r={r} name={ownName(r)} />
          </button>
        ) : (
          <Said b={b} r={r} name={ownName(r)} />
        )}
        {broken(b, r) && <span class="tkt-bad">มีบางอย่างไม่อยู่บนบอร์ดแล้ว</span>}
        {r.trig.on === 'board' && edits(b) && !r.off && (
          <button
            type="button"
            class="btn sm tkt-run"
            onClick={() => {
              tk().send({ t: 'tk.rule.run', id: r.id });
              say(`สั่งงาน “${r.name}” แล้ว`);
            }}
          >
            กดเลย
          </button>
        )}
        {admin ? (
          <>
            <button
              type="button"
              class="tk-sx"
              role="switch"
              aria-checked={!r.off}
              aria-label={`เปิดใช้: ${ownName(r) || ruleText(b, r)}`}
              title={r.off ? 'ปิดอยู่' : 'เปิดอยู่'}
              onClick={() => tk().send({ t: 'tk.rule.edit', id: r.id, off: !r.off })}
            />
            <Menu label={<Icon name="more" />} title={`ตัวเลือกของ ${ownName(r) || whenText(b, r.trig)}`} right>
              {(done) => (
                <>
                  <MenuItem icon={<Icon name="pencil" />} onPick={() => setEdit(r)}>
                    แก้ไข
                  </MenuItem>
                  <MenuItem
                    icon={<Icon name="copy" />}
                    disabled={full}
                    onPick={() => {
                      done();
                      setEdit({ trig: r.trig, acts: r.acts });
                    }}
                  >
                    ทำอีกคำสั่งจากอันนี้
                  </MenuItem>
                  <MenuItem
                    icon={<Icon name="trash" />}
                    danger
                    onPick={() => {
                      done();
                      setAsk(r.id);
                    }}
                  >
                    ลบ
                  </MenuItem>
                </>
              )}
            </Menu>
          </>
        ) : (
          r.off && <small class="tk-faint">ปิดอยู่</small>
        )}
      </>
    );
  return (
    <Tool key="list" title="คำสั่งอัตโนมัติ" sub={b.name} icon="sparkle" size="md">
      <div class="tk-row tk-between">
        <p class="tk-hint">
          {b.closed
            ? 'บอร์ดนี้ปิดอยู่ คำสั่งทั้งหมดหยุดไว้จนกว่าจะเปิดอีกครั้ง'
            : admin
              ? 'ให้บอร์ดทำงานซ้ำๆ แทนคุณ ทำเองทันทีหรือทำเมื่อกดปุ่ม'
              : 'สิ่งที่บอร์ดนี้ทำให้เอง ผู้ดูแลบอร์ดเป็นคนตั้ง'}
        </p>
        {admin && (
          <button
            type="button"
            class="btn primary"
            data-initial-focus
            disabled={full}
            onClick={() => setEdit({ trig: { on: 'done' }, acts: [] })}
          >
            <Icon name="plus" /> สร้างคำสั่ง
          </button>
        )}
      </div>
      {b.rules.length ? (
        <ul class="tkt-rows">
          {b.rules.map((r) => (
            <li key={r.id} class={r.off ? 'off' : ''}>
              {row(r)}
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="sparkle">{admin ? 'ยังไม่มีคำสั่ง ลองเพิ่มจากที่แนะนำด้านล่าง' : 'บอร์ดนี้ยังไม่มีคำสั่งอัตโนมัติ'}</Empty>
      )}
      {full && <p class="tk-hint">ครบ {TK_MAX_RULES} คำสั่งแล้ว ลบอันเก่าก่อนเพิ่มใหม่</p>}
      {more.length > 0 && (
        <Part title="แนะนำสำหรับบอร์ดนี้">
          <ul class="tkt-rows idea">
            {more.map((r) => (
              <li key={ruleText(b, r)}>
                <span class="tkt-tile">
                  <Icon name={ICONS[r.trig.on]} />
                </span>
                <button type="button" class="tkt-main" title="ดูและปรับก่อนเพิ่ม" onClick={() => setEdit(r)}>
                  <Said b={b} r={r} name={r.name ?? ''} />
                </button>
                <button type="button" class="btn sm" aria-label={`เพิ่ม: ${ruleText(b, r)}`} onClick={() => add(r)}>
                  <Icon name="plus" /> เพิ่ม
                </button>
              </li>
            ))}
          </ul>
        </Part>
      )}
    </Tool>
  );
}

// ── the editor ──────────────────────────────────────────────────────────────────────────────────────────────────────

const EVENTS: [Trig['on'], string][] = [
  ['move', 'ย้ายการ์ดเข้าคอลัมน์'],
  ['add', 'มีการ์ดใหม่'],
  ['done', 'ติ๊กเสร็จ'],
  ['undone', 'เอาติ๊กเสร็จออก'],
  ['checks', 'ติ๊กเช็กลิสต์ครบทุกข้อ'],
  ['label', 'ติดป้าย'],
  ['who', 'มีคนรับผิดชอบ'],
  ['due', 'ใกล้หรือเลยกำหนด'],
];
const CARD = 'กับการ์ดใบนั้น';
const BOARD = 'กับบอร์ด';
/** What a rule can do, by the words people look for: "put on" and "take off" are two of them. */
const VERBS: [string, string, string][] = [
  ['move', 'ย้ายไปคอลัมน์', CARD],
  ['who+', 'มอบหมายให้', CARD],
  ['label+', 'ติดป้าย', CARD],
  ['due', 'ตั้งวันครบกำหนด', CARD],
  ['done+', 'ติ๊กว่าเสร็จ', CARD],
  ['check', 'เพิ่มเช็กลิสต์', CARD],
  ['comment', 'เขียนความคิดเห็น', CARD],
  ['archive', 'เก็บเข้าคลัง', CARD],
  ['who-', 'เอาคนออก', CARD],
  ['label-', 'เอาป้ายออก', CARD],
  ['due-', 'ลบวันครบกำหนด', CARD],
  ['done-', 'เอาติ๊กเสร็จออก', CARD],
  ['add', 'เพิ่มการ์ดใหม่', BOARD],
  ['sort', 'เรียงการ์ดในคอลัมน์', BOARD],
  ['clear', 'เก็บหรือย้ายทั้งคอลัมน์', BOARD],
];
const verbOf = (a: TkAct) => {
  if (a.do === 'due') return a.days === null ? 'due-' : 'due';
  return 'on' in a ? `${a.do}${a.on ? '+' : '-'}` : a.do;
};
const cardless = (on: Trig['on']) => on === 'board' || on === 'time';

function blank(b: Board, verb: string, on: Trig['on']): TkAct {
  const list = n(b.cols[0]?.id ?? '0');
  const put = verb.endsWith('+');
  switch (verb.replace(/[+-]$/, '')) {
    case 'move':
      return { do: 'move', list: n((b.cols.find((c) => c.kind === 'done') ?? b.cols.at(-1))?.id ?? '0'), top: true };
    case 'who':
      return { do: 'who', uid: on === 'due' ? (memberIds(b)[0] ?? 'me') : 'me', on: put };
    case 'label':
      return { do: 'label', label: n(b.labels[0]?.id ?? '0'), on: put };
    case 'due':
      return { do: 'due', days: verb === 'due-' ? null : 3 };
    case 'done':
      return { do: 'done', on: put };
    case 'check':
      return { do: 'check', title: 'เช็กลิสต์', items: [] };
    case 'comment':
      return { do: 'comment', text: '' };
    case 'archive':
      return { do: 'archive' };
    case 'sort':
      return { do: 'sort', list, by: 'due' };
    case 'clear':
      return { do: 'clear', list: n((b.cols.find((c) => c.kind === 'done') ?? b.cols.at(-1))?.id ?? '0') };
    default:
      return { do: 'add', list, title: '' };
  }
}

/** A number typed freely; what is no number in range waits until it is one. */
function Num(p: { label: string; value: number; min: number; max: number; onSet: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      class="tk-in tkt-num"
      inputMode="numeric"
      aria-label={p.label}
      min={p.min}
      max={p.max}
      value={draft ?? p.value}
      onInput={(e) => {
        const s = e.currentTarget.value;
        const v = Number(s);
        setDraft(s);
        if (s && Number.isInteger(v) && v >= p.min && v <= p.max) p.onSet(v);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

const columns = (b: Board): Option[] => b.cols.map((c) => ({ v: c.id, t: c.name }));
const labels = (b: Board): Option[] => b.labels.map((l) => ({ v: l.id, t: l.name || 'ไม่มีชื่อ' }));
const GONE = 'เลือกใหม่ อันเดิมถูกลบแล้ว';

function DuePick({ mins, set }: { mins: number; set: (mins: number) => void }) {
  const m = Math.abs(mins);
  const [unit, setUnit] = useState(m % 1440 === 0 ? 1440 : m % 60 === 0 ? 60 : 1);
  const side = Math.sign(mins);
  const count = Math.max(1, Math.round(m / unit));
  const to = (c: number, u: number, s: number) => set(s * Math.min(43_200, c * u));
  return (
    <>
      {side !== 0 && (
        <>
          <Num label="นานเท่าไร" value={count} min={1} max={43_200 / unit} onSet={(c) => to(c, unit, side)} />
          <Pick
            label="หน่วยเวลา"
            value={String(unit)}
            options={[
              { v: '1', t: 'นาที' },
              { v: '60', t: 'ชั่วโมง' },
              { v: '1440', t: 'วัน' },
            ]}
            onPick={(u) => {
              setUnit(Number(u));
              to(Math.min(count, 43_200 / Number(u)), Number(u), side);
            }}
          />
        </>
      )}
      <Pick
        label="ก่อนหรือหลังครบกำหนด"
        value={String(side)}
        options={[
          { v: '1', t: 'ก่อนครบกำหนด' },
          { v: '0', t: 'เมื่อถึงกำหนด' },
          { v: '-1', t: 'หลังครบกำหนด' },
        ]}
        onPick={(s) => (s === '0' ? set(0) : to(side ? count : 1, unit, Number(s)))}
      />
    </>
  );
}

function TimePick({ t, set }: { t: Extract<Trig, { on: 'time' }>; set: (t: Trig) => void }) {
  const how = t.md ? 'md' : t.wd ? 'wd' : 'day';
  const wd = t.wd ?? [];
  return (
    <>
      <div class="tkt-line">
        <Seg
          label="ทำซ้ำอย่างไร"
          value={how}
          options={[
            ['day', 'ทุกวัน'],
            ['wd', 'บางวัน'],
            ['md', 'ทุกเดือน'],
          ]}
          onPick={(k) => set({ on: 'time', time: t.time, ...(k === 'wd' ? { wd: [1] } : k === 'md' ? { md: 1 } : {}) })}
        />
        {how === 'md' && (
          <Pick
            label="วันที่ของเดือน"
            value={String(t.md)}
            options={Array.from({ length: 31 }, (_, i) => ({
              v: String(i + 1),
              t: i === 30 ? 'วันสุดท้ายของเดือน' : `วันที่ ${i + 1}`,
            }))}
            onPick={(md) => set({ on: 'time', time: t.time, md: Number(md) })}
          />
        )}
        <label class="tkt-at">
          เวลา
          <input
            type="time"
            class="tk-in"
            value={t.time}
            onInput={(e) => /^\d\d:\d\d$/.test(e.currentTarget.value) && set({ ...t, time: e.currentTarget.value })}
          />
        </label>
      </div>
      {how === 'wd' && (
        <fieldset class="tkt-week" aria-label="วันในสัปดาห์">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={wd.includes(d)}
              onClick={() => {
                const next = wd.includes(d) ? wd.filter((x) => x !== d) : [...wd, d];
                // one day at least: without any it would be every day
                if (next.length) set({ on: 'time', time: t.time, wd: next });
              }}
            >
              {WEEK[d]}
            </button>
          ))}
        </fieldset>
      )}
    </>
  );
}

function When({ b, trig, set }: { b: Board; trig: Trig; set: (t: Trig) => void }) {
  const kind = trig.on === 'time' ? 'time' : trig.on === 'button' || trig.on === 'board' ? 'press' : 'card';
  const events = EVENTS.filter(([on]) => on !== 'label' || b.labels.length > 0);
  const start = (on: string): Trig => {
    if (on === 'move') return { on, list: n((b.cols.find((c) => c.kind === 'doing') ?? b.cols[0])?.id ?? '0') };
    if (on === 'label') return { on, label: n(b.labels[0]?.id ?? '0') };
    if (on === 'due') return { on, mins: 1440 };
    if (on === 'time') return { on, time: '09:00', wd: [1] };
    return { on } as Trig;
  };
  return (
    <>
      <Seg
        label="เริ่มจากอะไร"
        value={kind}
        options={[
          ['card', 'เกิดกับการ์ด'],
          ['time', 'ถึงเวลา'],
          ['press', 'มีคนกดปุ่ม'],
        ]}
        onPick={(k) => k !== kind && set(start(k === 'card' ? 'move' : k === 'time' ? 'time' : 'button'))}
      />
      {kind === 'card' && (
        <div class="tkt-line">
          <Pick
            label="เกิดอะไรขึ้น"
            value={trig.on}
            options={events.map(([v, t]) => ({ v, t }))}
            onPick={(on) => set(start(on))}
          />
          {(trig.on === 'move' || trig.on === 'add') && (
            <Pick
              label="คอลัมน์"
              value={trig.list ? String(trig.list) : ''}
              none={GONE}
              options={[{ v: '', t: 'คอลัมน์ไหนก็ได้' }, ...columns(b)]}
              onPick={(l) => set(l ? { on: trig.on, list: n(l) } : { on: trig.on })}
            />
          )}
          {trig.on === 'label' && (
            <Pick
              label="ป้าย"
              value={String(trig.label)}
              none={GONE}
              options={labels(b)}
              onPick={(l) => set({ on: 'label', label: n(l) })}
            />
          )}
          {trig.on === 'due' && <DuePick mins={trig.mins} set={(mins) => set({ on: 'due', mins })} />}
        </div>
      )}
      {trig.on === 'time' && <TimePick t={trig} set={set} />}
      {kind === 'press' && (
        <>
          <Seg
            label="ปุ่มอยู่ที่ไหน"
            value={trig.on === 'board' ? 'board' : 'button'}
            options={[
              ['button', 'บนทุกการ์ด'],
              ['board', 'บนบอร์ด'],
            ]}
            onPick={(on) => set({ on })}
          />
          <p class="tk-hint">
            {trig.on === 'board' ? 'ปุ่มอยู่ในเมนูคำสั่งบนบอร์ด ทำกับทั้งคอลัมน์ได้' : 'ปุ่มอยู่ในการ์ดที่เปิด ทำกับการ์ดใบนั้น'}
          </p>
        </>
      )}
    </>
  );
}

function ActInputs({ b, a, on, set }: { b: Board; a: TkAct; on: Trig['on']; set: (a: TkAct) => void }) {
  const list = (label: string, value: number, pick: (l: number) => void) => (
    <Pick label={label} value={String(value)} none={GONE} options={columns(b)} onPick={(l) => pick(n(l))} />
  );
  switch (a.do) {
    case 'move':
      return (
        <>
          {list('ย้ายไปคอลัมน์', a.list, (l) => set({ ...a, list: l }))}
          <Pick
            label="ตำแหน่งในคอลัมน์"
            value={a.top ? 'top' : ''}
            options={[
              { v: 'top', t: 'บนสุด' },
              { v: '', t: 'ท้ายสุด' },
            ]}
            onPick={(top) => set({ do: 'move', list: a.list, ...(top ? { top: true } : {}) })}
          />
        </>
      );
    case 'label':
      return (
        <Pick
          label="ป้าย"
          value={String(a.label)}
          none={GONE}
          options={labels(b)}
          onPick={(l) => set({ ...a, label: n(l) })}
        />
      );
    case 'who':
      return (
        <Pick
          label="ใคร"
          value={a.uid}
          none="คนที่ออกจากบอร์ดแล้ว"
          options={[
            // when a due date comes nobody has done anything: there is no "the one who"
            ...(on === 'due' ? [] : [{ v: 'me', t: starter(on) }]),
            ...memberIds(b).map((u) => ({ v: u, t: nameOf(u) })),
          ]}
          onPick={(uid) => set({ ...a, uid })}
        />
      );
    case 'due':
      return a.days === null ? null : (
        <>
          <span>อีก</span>
          <Num label="อีกกี่วัน" value={a.days} min={0} max={365} onSet={(days) => set({ do: 'due', days })} />
          <span>วัน{a.days === 0 ? ' (วันนี้)' : ''}</span>
        </>
      );
    case 'check':
      return (
        <>
          <input
            class="tk-in"
            aria-label="ชื่อเช็กลิสต์"
            placeholder="ชื่อเช็กลิสต์"
            maxLength={TK_NAME_MAX}
            value={a.title}
            onInput={(e) => set({ ...a, title: e.currentTarget.value })}
          />
          <textarea
            class="tk-in"
            rows={3}
            aria-label="รายการ บรรทัดละข้อ"
            placeholder="รายการ บรรทัดละข้อ"
            defaultValue={a.items.join('\n')}
            onInput={(e) => {
              const items = e.currentTarget.value.split('\n').map((s) => s.trim().slice(0, TK_TITLE_MAX));
              set({ ...a, items: items.filter(Boolean).slice(0, 20) });
            }}
          />
        </>
      );
    case 'comment':
      return (
        <textarea
          class="tk-in"
          rows={2}
          maxLength={500}
          aria-label="ความคิดเห็น"
          placeholder="ข้อความที่จะเขียนในการ์ด"
          value={a.text}
          onInput={(e) => set({ do: 'comment', text: e.currentTarget.value })}
        />
      );
    case 'add':
      return (
        <>
          <input
            class="tk-in"
            aria-label="ชื่อการ์ดใหม่"
            placeholder="ชื่อการ์ดใหม่"
            maxLength={TK_TITLE_MAX}
            value={a.title}
            onInput={(e) => set({ ...a, title: e.currentTarget.value })}
          />
          {list('เพิ่มในคอลัมน์', a.list, (l) => set({ ...a, list: l }))}
        </>
      );
    case 'sort':
      return (
        <>
          {list('เรียงคอลัมน์', a.list, (l) => set({ ...a, list: l }))}
          <Pick
            label="เรียงตาม"
            value={a.by}
            options={[
              { v: 'due', t: 'ตามวันครบกำหนด' },
              { v: 'title', t: 'ตามชื่อ' },
            ]}
            onPick={(by) => set({ ...a, by: by as 'due' | 'title' })}
          />
        </>
      );
    case 'clear':
      return (
        <>
          {list('ทุกการ์ดในคอลัมน์', a.list, (l) => set({ do: 'clear', list: l }))}
          <Pick
            label="เอาไปไว้ที่ไหน"
            value={a.to ? String(a.to) : ''}
            none={GONE}
            options={[
              { v: '', t: 'เก็บเข้าคลัง' },
              ...columns(b).flatMap((c) => (c.v === String(a.list) ? [] : [{ v: c.v, t: `ย้ายไป ${c.t}` }])),
            ]}
            onPick={(to) => set({ do: 'clear', list: a.list, ...(to ? { to: n(to) } : {}) })}
          />
        </>
      );
    default:
      return null;
  }
}

/** Why an action cannot be saved yet. */
const lacks = (a: TkAct) =>
  a.do === 'check' || a.do === 'add' ? !a.title.trim() : a.do === 'comment' ? !a.text.trim() : false;

const Step = (p: { no: number; title: string; children: ComponentChildren }) => (
  <fieldset class="tkt-step">
    <legend>
      <i>{p.no}</i>
      {p.title}
    </legend>
    {p.children}
  </fieldset>
);

function Editor({ b, from, onDone }: { b: Board; from: Draft | TkRule; onDone: () => void }) {
  const id = 'id' in from ? from.id : 0;
  const [trig, setTrig] = useState<Trig>(from.trig);
  // what it does to a card, and what it does to the board: changing the trigger there and back loses neither
  const flat = cardless(from.trig.on);
  const first = from.acts.length ? from.acts : [blank(b, flat ? 'add' : 'move', from.trig.on)];
  const [onCard, setOnCard] = useState<TkAct[]>(flat ? [blank(b, 'move', 'done')] : first);
  const [onBoard, setOnBoard] = useState<TkAct[]>(flat ? first : [blank(b, 'add', 'time')]);
  const [name, setName] = useState('id' in from ? ownName(from) : (from.name ?? ''));
  const board = cardless(trig.on);
  const acts = board ? onBoard : onCard;
  const setActs = board ? setOnBoard : setOnCard;
  const fresh = useRef(-1);
  const sent = useRef('');
  const was = useRef(b.rules);
  // the server's answer closes the editor; a refusal is a toast, and nothing typed here is lost
  useEffect(() => {
    if (sent.current && b.rules !== was.current) onDone();
    was.current = b.rules;
  }, [b.rules]);

  const draft: Draft = { trig, acts };
  const missing = acts.findIndex(lacks);
  const dead = broken(b, draft);
  const save = (e: Event) => {
    e.preventDefault();
    if (missing >= 0 || dead || !acts.length) return;
    const clean = acts.map((a) =>
      'title' in a ? { ...a, title: a.title.trim() } : a.do === 'comment' ? { ...a, text: a.text.trim() } : a,
    );
    const r = { name: name.trim() || autoName(b, { trig, acts: clean }), trig, acts: clean };
    const now = JSON.stringify(r);
    if (sent.current === now) return; // pressed twice
    sent.current = now;
    setTimeout(() => (sent.current = sent.current === now ? '' : sent.current), 4000);
    tk().send(id ? { t: 'tk.rule.edit', id, ...r } : { t: 'tk.rule.add', board: n(b.id), ...r });
  };
  const change = (i: number, a: TkAct) => setActs(acts.map((x, j) => (j === i ? a : x)));
  const swap = (i: number, j: number) => {
    const next = [...acts];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setActs(next);
  };
  const verbs = VERBS.filter(([k, , g]) => (!board || g === BOARD) && (b.labels.length > 0 || !k.startsWith('label')));
  const button = trig.on === 'button' || trig.on === 'board';
  return (
    <Tool
      key="edit"
      title={id ? 'แก้คำสั่ง' : 'สร้างคำสั่ง'}
      sub={b.name}
      icon="sparkle"
      size="md"
      back={onDone}
      foot={
        <>
          <button type="button" class="btn" onClick={onDone}>
            ยกเลิก
          </button>
          <button type="submit" form="tkt-rule" class="btn primary" disabled={missing >= 0 || dead || !acts.length}>
            {id ? 'บันทึก' : 'สร้าง'}
          </button>
        </>
      }
    >
      <form id="tkt-rule" class="tkt-form" onSubmit={save}>
        <Step no={1} title="เมื่อไร">
          <When b={b} trig={trig} set={setTrig} />
        </Step>
        <Step no={2} title="ให้ทำอะไร">
          <ol class="tkt-acts">
            {acts.map((a, i) => (
              // an action has no id: its place and its kind are enough
              <li key={`${i}${a.do}`}>
                <div class="tkt-line">
                  <select
                    class="tk-in tkt-pick"
                    aria-label={`สิ่งที่ทำ ข้อ ${i + 1}`}
                    value={verbOf(a)}
                    ref={(el) => {
                      if (fresh.current !== i || !el) return;
                      fresh.current = -1;
                      el.focus();
                    }}
                    onChange={(e) => change(i, blank(b, e.currentTarget.value, trig.on))}
                  >
                    {[CARD, BOARD].map((g) => {
                      const mine = verbs.filter((x) => x[2] === g);
                      return (
                        mine.length > 0 && (
                          <optgroup key={g} label={g}>
                            {mine.map(([k, t]) => (
                              <option key={k} value={k}>
                                {t}
                              </option>
                            ))}
                          </optgroup>
                        )
                      );
                    })}
                  </select>
                  <ActInputs b={b} a={a} on={trig.on} set={(x) => change(i, x)} />
                </div>
                {acts.length > 1 && (
                  <span class="tkt-move">
                    <IconButton icon="up" label="ทำก่อน" disabled={!i} onClick={() => swap(i, i - 1)} />
                    <IconButton
                      icon="down"
                      label="ทำทีหลัง"
                      disabled={i === acts.length - 1}
                      onClick={() => swap(i, i + 1)}
                    />
                    <IconButton
                      icon="close"
                      label="เอาข้อนี้ออก"
                      onClick={() => setActs(acts.filter((_, j) => j !== i))}
                    />
                  </span>
                )}
              </li>
            ))}
          </ol>
          {acts.length < TK_MAX_ACTS && (
            <button
              type="button"
              class="btn sm tkt-more"
              onClick={() => {
                fresh.current = acts.length;
                const had = new Set(acts.map(verbOf));
                const next = verbs.find(([k]) => !had.has(k)) ?? verbs[0]!;
                setActs([...acts, blank(b, next[0], trig.on)]);
              }}
            >
              <Icon name="plus" /> แล้วทำอีกอย่าง
            </button>
          )}
        </Step>
        <Step no={3} title={button ? 'ชื่อบนปุ่ม' : 'ชื่อ'}>
          <input
            class="tk-in"
            aria-label={button ? 'ชื่อบนปุ่ม' : 'ชื่อคำสั่ง'}
            maxLength={TK_NAME_MAX}
            placeholder={button ? autoName(b, draft) : 'ไม่ใส่ก็ได้ จะใช้ประโยคด้านล่าง'}
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </Step>
        <p class="tkt-read" aria-live="polite">
          <Icon name={ICONS[trig.on]} />
          <span>
            {missing >= 0
              ? `เขียนข้อความในข้อ ${missing + 1} ก่อน`
              : dead
                ? 'เลือกคอลัมน์หรือป้ายที่ถูกลบไปแล้วใหม่'
                : ruleText(b, draft)}
          </span>
        </p>
      </form>
    </Tool>
  );
}
