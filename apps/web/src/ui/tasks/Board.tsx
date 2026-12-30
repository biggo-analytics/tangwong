import { dayOf, daysBetween } from '@tangwong/protocol/task-logic';
import { useEffect, useState } from 'preact/hooks';
import { lazyOf } from '../../lib/lazy';
import { Icon } from '../common';
import { Column, NewColumn } from './Column';
import {
  type Board,
  type Card,
  canAdmin,
  canEdit,
  type Filter,
  filterCount,
  fmt,
  inSprint,
  labelNames,
  ME,
  memberIds,
  NO_FILTER,
  setLabelNames,
  setView,
  shown,
  sprintNow,
  tk,
  type View,
} from './data';
import { held, reorder, sent, settle, spot } from './drag';
import { Bar, Star } from './Home';
import { Avs, type Dialog, Inline, Menu, MenuItem, Sheet, showColumn, ui } from './parts';
import { Quick } from './Quick';
import { Scene } from './Scene';
import { FilterPanel, SearchBox } from './Search';
import { TableView } from './Table';

const TaskViews = lazyOf(() => import('./TaskViews').then((m) => m.TaskViews));

const n = (id: string) => Number(id);
const open = (d: Dialog) => (ui.dialog.value = d);
const VIEWS: [View, string, string][] = [
  ['board', 'บอร์ด', 'kanban'],
  ['table', 'ตาราง', 'list'],
  ['calendar', 'ปฏิทิน', 'calendar'],
  ['timeline', 'ไทม์ไลน์', 'clock'],
  ['dash', 'สรุป', 'poll'],
];

/** The thin bar's left side: back to the boards, the name, its star. */
export function BoardHead({ b }: { b: Board }) {
  return (
    <>
      <button type="button" class="tk-chip" aria-label="‹ บอร์ดทั้งหมด" onClick={() => (ui.board.value = null)}>
        ‹ <span class="tk-lbl">บอร์ดทั้งหมด</span>
      </button>
      {canAdmin(b) ? (
        <Inline
          id="board"
          tag="b"
          class="tk-ttl"
          value={b.name}
          onSave={(v) => tk().send({ t: 'tk.board.edit', board: n(b.id), name: v.slice(0, 100) })}
        />
      ) : (
        <b class="tk-ttl">{b.name}</b>
      )}
      <Star b={b} />
    </>
  );
}

/** Everything about the board that is not used every minute. */
function BoardMenu({ b, narrow }: { b: Board; narrow: boolean }) {
  const admin = canAdmin(b);
  return (
    <Menu label={<Icon name="more" />} title="เมนูบอร์ด" class="icon-btn" right>
      {(close) => {
        const row = (icon: string, text: string, d: Dialog) => (
          <MenuItem
            icon={<Icon name={icon} />}
            onPick={() => {
              close();
              open(d);
            }}
          >
            {text}
          </MenuItem>
        );
        return (
          <>
            {row('cog', 'ตั้งค่าบอร์ด', { kind: 'settings' })}
            {row('friends', admin ? 'คนในบอร์ดและเชิญคน' : 'คนในบอร์ด', { kind: 'members' })}
            {canEdit(b) && row('tag', 'ป้าย', { kind: 'labels' })}
            {admin && row('sliders', 'ฟิลด์ของการ์ด', { kind: 'fields' })}
            {row('sparkle', 'คำสั่งอัตโนมัติ', { kind: 'rules' })}
            <hr />
            {row('clock', 'ความเคลื่อนไหว', { kind: 'activity' })}
            {row('pack', 'คลัง', { kind: 'archive' })}
            {row('swap', 'นำเข้า ส่งออก และพิมพ์', { kind: 'io' })}
            <hr />
            <MenuItem
              icon={<Icon name="eye" />}
              on={b.watch}
              onPick={() => tk().send({ t: 'tk.board.watch', board: n(b.id), on: !b.watch })}
            >
              ติดตามบอร์ด
            </MenuItem>
            <MenuItem icon={<Icon name="tag" />} on={labelNames.value} onPick={() => setLabelNames(!labelNames.value)}>
              แสดงชื่อป้ายบนการ์ด
            </MenuItem>
            {!narrow && row('grid', 'ปุ่มลัดแป้นพิมพ์', { kind: 'keys' })}
          </>
        );
      }}
    </Menu>
  );
}

/** The commands of the board: its own buttons, and the way to make more. */
function Commands({ b }: { b: Board }) {
  const run = b.rules.filter((r) => r.trig.on === 'board' && !r.off);
  if (!run.length || !canEdit(b)) return null;
  return (
    <Menu
      label={
        <>
          <Icon name="sparkle" /> <span class="tk-lbl">คำสั่ง</span>
        </>
      }
      title="คำสั่งของบอร์ด"
      class="tk-chip"
      right
    >
      {(close) => (
        <>
          {run.map((r) => (
            <MenuItem
              key={r.id}
              icon={<Icon name="play" />}
              onPick={() => {
                tk().send({ t: 'tk.rule.run', id: r.id });
                close();
              }}
            >
              {r.name}
            </MenuItem>
          ))}
          <hr />
          <MenuItem
            icon={<Icon name="cog" />}
            onPick={() => {
              close();
              open({ kind: 'rules' });
            }}
          >
            ตั้งค่าคำสั่งอัตโนมัติ
          </MenuItem>
        </>
      )}
    </Menu>
  );
}

/** The board's controls: view, search, people, my cards, filters, the menu. */
export function Tools({ b, narrow }: { b: Board; narrow: boolean }) {
  const f = ui.f.value;
  const n2 = filterCount(f);
  const mine = f.who.length === 1 && f.who[0] === ME;
  const people = (
    <button
      type="button"
      class="tk-people"
      aria-label={canAdmin(b) ? 'เชิญคน' : 'คนในบอร์ด'}
      title={canAdmin(b) ? 'คนในบอร์ด เชิญคนเพิ่มได้' : 'คนในบอร์ด'}
      onClick={() => open({ kind: 'members' })}
    >
      <Avs names={memberIds(b)} max={narrow ? 3 : 5} />
      <Icon name="userplus" />
    </button>
  );
  return (
    <>
      <fieldset class="tk-seg tk-views" aria-label="มุมมอง">
        {VIEWS.map(([v, t, icon]) => (
          <button
            key={v}
            type="button"
            aria-label={t}
            title={t}
            aria-pressed={b.view === v}
            onClick={() => setView(b.id, v)}
          >
            <Icon name={icon} />
            {b.view === v && <span>{t}</span>}
          </button>
        ))}
      </fieldset>
      {/* a phone's row scrolls sideways: what is pressed most comes first there, and the search box last */}
      {!narrow && (
        <>
          <SearchBox />
          {people}
        </>
      )}
      <button
        type="button"
        class="tk-chip"
        aria-pressed={mine}
        title="ดูเฉพาะงานของฉัน (Q)"
        onClick={() => (ui.f.value = { ...f, who: mine ? [] : [ME] })}
      >
        งานของฉัน
      </button>
      <button
        type="button"
        class={`tk-chip${n2 ? ' hot' : ''}`}
        aria-expanded={ui.filterOpen.value}
        title="ตัวกรอง (F)"
        onClick={() => (ui.filterOpen.value = !ui.filterOpen.value)}
      >
        <Icon name="sliders" /> ตัวกรอง{n2 ? ` · ${n2}` : ''}
      </button>
      <Commands b={b} />
      {narrow && people}
      <BoardMenu b={b} narrow={narrow} />
      {narrow && <SearchBox />}
    </>
  );
}

/** Points and cards of the sprint, finished ones that were archived meanwhile included. */
function sums(b: Board, id: number) {
  const s = b.sprints.find((x) => x.id === id);
  const inIt = inSprint(b, id);
  const past = s?.past ?? [];
  const add = (xs: Card[]) => Math.round(xs.reduce((x, k) => x + (k.pts ?? 0), 0) * 10) / 10;
  const old = past.reduce((x, [p]) => x + p, 0);
  const done = inIt.filter((k) => k.done);
  return {
    cards: inIt.length + past.length,
    done: done.length + past.length,
    pts: add(inIt) + old,
    donePts: add(done) + old,
  };
}

/** How much of the sprint's time is over, in percent. */
const spent = (start: string, end: string, today: string) =>
  Math.min(100, Math.max(0, Math.round(((daysBetween(start, today) + 1) / (daysBetween(start, end) + 1)) * 100)));

/** The sprint on a board that works in rounds: its goal, how far it is, and the next thing to do with it. */
function SprintBar({ b, f, narrow }: { b: Board; f: Filter; narrow: boolean }) {
  const s = sprintNow(b);
  // on a phone it is one line until it is asked for: the cards need the room
  const [more, setMore] = useState(false);
  const full = !narrow || more;
  const edit = canEdit(b);
  if (!s)
    return (
      <div class="tk-spr">
        <span class="tk-spri">
          <Icon name="flag" />
        </span>
        <span class="tk-sprn">ยังไม่มี Sprint</span>
        <span class="tk-sp" />
        {edit && (
          <button
            type="button"
            class="btn sm primary"
            onClick={() => tk().send({ t: 'tk.sprint.add', board: n(b.id) })}
          >
            สร้าง Sprint
          </button>
        )}
      </div>
    );
  const sum = sums(b, s.id);
  const today = dayOf(Date.now());
  const on = s.state === 'on';
  const left = s.end ? daysBetween(today, s.end) : null;
  const next = b.sprints.find((x) => x.state === 'plan' && x.id !== s.id);
  const plan = (id: number) => open({ kind: 'sprint', id, step: 'plan' });
  const time = !on
    ? s.start && s.end
      ? `${fmt(s.start)} – ${fmt(s.end)}`
      : 'ยังไม่เริ่ม'
    : left === null
      ? ''
      : left > 0
        ? `เหลือ ${left} วัน`
        : left === 0
          ? 'วันสุดท้าย'
          : `เลยมา ${-left} วัน`;
  const gone = on && s.start && s.end ? spent(s.start, s.end, today) : null;
  return (
    <section class={`tk-spr${on ? ' on' : ''}${full ? '' : ' slim'}`} aria-label="Sprint">
      <span class="tk-spri">
        <Icon name="flag" />
      </span>
      <span class="tk-sprh">
        <button type="button" class="tk-sprn" disabled={!edit} title="ดูและแก้ Sprint" onClick={() => plan(s.id)}>
          {s.name}
        </button>
        {time && (full || on) && (
          <span class={`tk-m${on && left !== null ? (left < 0 ? ' due late' : left < 2 ? ' due soon' : ' due') : ''}`}>
            {time}
          </span>
        )}
        {full && s.goal && (
          <span class="tk-sprg" title={s.goal}>
            {s.goal}
          </span>
        )}
      </span>
      <span class="tk-sprp">
        <span class="tk-sprb">
          <Bar done={sum.pts ? sum.donePts : sum.done} all={sum.pts || sum.cards} unit={sum.pts ? 'แต้ม' : 'การ์ด'} />
          {gone !== null && <i style={{ left: `${gone}%` }} title={`เวลาของ Sprint ผ่านไปแล้ว ${gone}%`} />}
        </span>
        {(full || on) && (
          <small>
            {sum.pts > 0 && `${sum.donePts}/${sum.pts} แต้ม`}
            {full && sum.pts > 0 && ' · '}
            {(full || !sum.pts) && `${sum.done}/${sum.cards} การ์ด`}
          </small>
        )}
      </span>
      {full && (
        <fieldset class="tk-seg sm" aria-label="การ์ดที่แสดง">
          {(
            [
              ['', 'ทั้งหมด'],
              ['in', 'ใน Sprint'],
              ['out', 'นอก Sprint'],
            ] as const
          ).map(([v, t]) => (
            <button
              key={v}
              type="button"
              aria-pressed={f.sprint === v}
              onClick={() => (ui.f.value = { ...ui.f.value, sprint: v })}
            >
              {t}
            </button>
          ))}
        </fieldset>
      )}
      {edit && !on && (
        <button type="button" class="btn sm primary" onClick={() => plan(s.id)}>
          วางแผน Sprint
        </button>
      )}
      {edit && on && (full || (left !== null && left <= 0)) && (
        <button type="button" class="btn sm" onClick={() => open({ kind: 'sprint', id: s.id, step: 'end' })}>
          จบ Sprint
        </button>
      )}
      {edit && on && full && next && (
        <button type="button" class="tk-lnk" onClick={() => plan(next.id)}>
          วางแผนรอบถัดไป
        </button>
      )}
      {narrow && (
        <button
          type="button"
          class="tk-ib tk-sprm"
          aria-label="รายละเอียด Sprint"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          <Icon name="down" />
        </button>
      )}
    </section>
  );
}

function Columns({ b, f, narrow }: { b: Board; f: Filter; narrow: boolean }) {
  const h = held.value;
  const s = sent.value?.kind === 'col' ? sent.value : null;
  const moving = s ? b.cols.find((c) => c.id === s.id) : undefined;
  useEffect(() => {
    if (moving) settle(moving.pos);
  }, [moving?.pos]);
  const cols = s ? reorder(b.cols, moving, s.before) : b.cols;
  const at = h?.kind === 'col' ? spot.value : null;
  const gap = at && h && <div key="gap" class="tk-colgap" style={{ width: `${h.w}px`, height: `${h.h}px` }} />;
  return (
    <>
      {narrow && cols.length > 2 && (
        <nav class="tk-jump" aria-label="ไปที่คอลัมน์">
          {cols.map((c) => (
            <button key={c.id} type="button" onClick={() => showColumn(c.id)}>
              {c.name} <small>{b.cards.filter((k) => k.col === c.id).length}</small>
            </button>
          ))}
        </nav>
      )}
      <div
        class={`tk-cols${h ? ' dragging' : ''}`}
        // while something is carried the finger moves it and not the board
        onTouchMove={(e) => {
          if (held.peek() && e.cancelable) e.preventDefault();
        }}
      >
        {cols.flatMap((c) => [...(gap && at.before === c.id ? [gap] : []), <Column key={c.id} b={b} c={c} f={f} />])}
        {gap && at.before === null && gap}
        {canEdit(b) && <NewColumn b={b} />}
      </div>
      <Quick b={b} />
    </>
  );
}

/** The board before its cards are here: columns and cards without words. */
const Loading = () => (
  <div class="tk-wait" role="status" aria-label="กำลังโหลดบอร์ด">
    {[3, 2, 4, 1].map((cards, i) => (
      <span key={i}>
        {Array.from({ length: cards + 1 }, (_, k) => (
          <i key={k} />
        ))}
      </span>
    ))}
  </div>
);

export function BoardView({ b, narrow, row }: { b: Board; narrow: boolean; row: boolean }) {
  const f = ui.f.value;
  const n2 = filterCount(f);
  const seen = n2 ? b.cards.filter((k) => shown(b, k, f)).length : b.cards.length;
  const panel = <FilterPanel f={f} onChange={(v) => (ui.f.value = v)} members={memberIds(b)} labels={b.labels} />;
  return (
    <div class="tk-board">
      <span class="tk-wash" aria-hidden="true">
        <Scene color={b.color} seed={b.id} px={3} />
      </span>
      {row && (
        <div class="tk-tools">
          <Tools b={b} narrow={narrow} />
        </div>
      )}
      {b.closed ? (
        <p class="tk-note">
          บอร์ดนี้ปิดแล้ว ดูได้แต่แก้ไม่ได้
          {canAdmin(b) && (
            <button
              type="button"
              class="btn sm"
              onClick={() => tk().send({ t: 'tk.board.close', board: n(b.id), on: false })}
            >
              เปิดอีกครั้ง
            </button>
          )}
        </p>
      ) : (
        b.role === null && (
          <p class="tk-note">
            ทุกคนในบ้านดูบอร์ดนี้ได้ เข้าร่วมก่อนจึงแก้ไขได้
            <button
              type="button"
              class="btn primary sm"
              onClick={() => tk().send({ t: 'tk.board.join', board: n(b.id) })}
            >
              เข้าร่วมบอร์ด
            </button>
          </p>
        )
      )}
      {b.loaded && b.agile && b.view !== 'dash' && <SprintBar b={b} f={f} narrow={narrow} />}
      {ui.filterOpen.value &&
        (narrow ? (
          <Sheet
            title="ตัวกรอง"
            sub={b.name}
            icon="sliders"
            onClose={() => (ui.filterOpen.value = false)}
            foot={
              <>
                <button
                  type="button"
                  class="btn"
                  disabled={!n2}
                  onClick={() => (ui.f.value = { ...NO_FILTER, mode: f.mode })}
                >
                  ล้างทั้งหมด
                </button>
                <button type="button" class="btn primary" onClick={() => (ui.filterOpen.value = false)}>
                  ดูการ์ด {seen} ใบ
                </button>
              </>
            }
          >
            {panel}
          </Sheet>
        ) : (
          panel
        ))}
      {n2 > 0 && (
        <p class="tk-note">
          แสดง {seen} จาก {b.cards.length} การ์ด
          <button
            type="button"
            class="tk-lnk"
            title="ล้างตัวกรอง (Shift+X)"
            onClick={() => (ui.f.value = { ...NO_FILTER, mode: f.mode })}
          >
            ล้างตัวกรอง
          </button>
        </p>
      )}
      {!b.loaded ? (
        <Loading />
      ) : b.view === 'table' ? (
        <TableView b={b} f={f} />
      ) : b.view === 'board' ? (
        <Columns b={b} f={f} narrow={narrow} />
      ) : (
        <TaskViews b={b} f={f} narrow={narrow} />
      )}
    </div>
  );
}
