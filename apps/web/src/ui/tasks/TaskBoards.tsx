import { effect, signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { TaskStore } from '../../lib/tasks';
import { Icon, Modal } from '../common';
import '../../styles/tasks.css';
import { CardDetail, FieldInput, fieldText } from './CardDetail';
import {
  BOARD_SETS,
  type Board,
  bind,
  boards,
  type Card,
  canAdmin,
  canDelete,
  canEdit,
  colName,
  coverUrl,
  dueState,
  type Field,
  type Filter,
  filterCount,
  findBoard,
  fmt,
  fmtTs,
  folded,
  hits,
  isAdmin,
  isMember,
  isMine,
  type Label,
  labelOf,
  ME,
  memberIds,
  NO_FILTER,
  nameOf,
  people,
  placeCard,
  roster,
  tk,
  useRev,
  views,
  visible,
  withDetail,
} from './data';
import { Av, Avs, Check, Drop, Inline, Lb, Menu, MenuItem, PickList, Sheet, say, ui } from './parts';
import { hasQuery, OPERATOR_HELP, parseQuery, passes, sorter, toServer } from './query';

const n = (id: string) => Number(id);
let dragCard: string | null = null;
let dragCol: string | null = null;
const over = signal<{ col: string; id: string | null; after: boolean } | null>(null);

/** Focus a box when it appears. It is not written inline: a new function would take the focus on every redraw. */
const focusOnce = (el: HTMLElement | null) => el?.focus();

/** A card as it sits in a column: cover, labels, done circle, due badge, icons, the soonest checklist item, avatars. */
function CardFront({ b, k }: { b: Board; k: Card }) {
  useRev(); // a component that reads signals skips a redraw when its props are the same objects
  const ds = dueState(k);
  const [done, total] = k.ckN;
  const edit = canEdit(b);
  const front = b.fields.filter((f) => f.front && fieldText(f, k));
  const drop = over.value;
  const line = drop?.id === k.id;
  if (k.cover?.size === 'full')
    return (
      <>
        {line && !drop?.after && <div class="tk-dropline" />}
        <button
          type="button"
          class={`tk-kc full${k.done ? ' isdone' : ''}`}
          draggable={edit}
          style={
            k.cover.type === 'img'
              ? { background: `center/cover url("${coverUrl(k.cover)}")` }
              : { backgroundColor: k.cover.val }
          }
          onClick={() => (ui.open.value = k.id)}
          onDragStart={() => (dragCard = k.id)}
        >
          <span class="tk-fullt">{k.title}</span>
        </button>
        {line && drop?.after && <div class="tk-dropline" />}
      </>
    );
  return (
    <>
      {line && !drop?.after && <div class="tk-dropline" />}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a draggable card; its title is the button */}
      <div
        class={`tk-kc${k.done ? ' isdone' : ''}`}
        draggable={edit}
        data-card={k.id}
        onDragStart={(e) => {
          dragCard = k.id;
          e.dataTransfer?.setData('text/plain', 'card');
        }}
        onDragEnd={() => {
          dragCard = null;
          over.value = null;
        }}
        onDragOver={(e) => {
          if (!dragCard) return;
          e.preventDefault();
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          over.value = { col: k.col, id: k.id, after: e.clientY > r.top + r.height / 2 };
        }}
        onDrop={(e) => {
          if (!dragCard || !edit) return;
          e.preventDefault();
          e.stopPropagation();
          placeCard(b, dragCard, k.col, k.id, !!over.value?.after);
          dragCard = null;
          over.value = null;
        }}
      >
        {k.cover &&
          (k.cover.type === 'img' ? (
            <img class="tk-cov" src={coverUrl(k.cover)} alt="" />
          ) : (
            <span class="tk-covc" style={{ backgroundColor: k.cover.val }} />
          ))}
        {k.lbs.length > 0 && (
          <span class="tk-lbs">
            {k.lbs.map((id) => {
              const l = labelOf(b, id);
              return l && <Lb key={id} name={l.name} color={l.color} />;
            })}
          </span>
        )}
        <span class="tk-krow">
          <button
            type="button"
            class={`tk-cbx${k.done ? ' on' : ''}`}
            aria-label={k.done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จ'}
            disabled={!edit}
            onClick={() => tk().editCard(n(k.id), { done: !k.done })}
          >
            {k.done && <Icon name="check" />}
          </button>
          <button type="button" class="tk-open" onClick={() => (ui.open.value = k.id)}>
            {k.title}
          </button>
        </span>
        {front.length > 0 && (
          <span class="tk-ffront">
            {front.map((f) => (
              <span key={f.id} class="tk-fchip">
                {fieldText(f, k)}
              </span>
            ))}
          </span>
        )}
        {k.next && (
          <span
            class={`tk-next${k.next.due && dueState({ due: k.next.due, done: false }) ? ` ${dueState({ due: k.next.due, done: false })}` : ''}`}
          >
            ถัดไป: {k.next.t}
            {k.next.due ? ` · ${fmt(k.next.due)}` : ''}
          </span>
        )}
        <span class="tk-meta">
          {k.due && (
            <span class={`tk-m due ${ds}`}>
              <Icon name="calendar" />
              {fmt(k.due)}
            </span>
          )}
          {k.hasDesc && <Icon name="note" />}
          {total > 0 && (
            <span class={`tk-m${done === total ? ' ok' : ''}`}>
              <Icon name="check" />
              {done}/{total}
            </span>
          )}
          {k.comN > 0 && (
            <span class="tk-m">
              <Icon name="chat" />
              {k.comN}
            </span>
          )}
          {k.att.length > 0 && (
            <span class="tk-m">
              <Icon name="clip" />
              {k.att.length}
            </span>
          )}
          <span class="tk-sp" />
          <Avs names={k.who} />
        </span>
      </div>
      {line && drop?.after && <div class="tk-dropline" />}
    </>
  );
}

function TemplateMenu({ b, col, close }: { b: Board; col: string; close: () => void }) {
  return (
    <Sheet title="สร้างจากเทมเพลต" sub={b.name} icon="copy" onClose={close}>
      {b.templates.length ? (
        <div class="tk-plist">
          {b.templates.map((t) => (
            <button
              key={t.id}
              type="button"
              class="tk-pitem tk-pmain"
              onClick={() => {
                tk().addCard(n(col), t.title, undefined, n(t.id));
                close();
              }}
            >
              <span class="tk-t2">
                {t.title}
                <small>
                  {t.ckN[1] ? `เช็กลิสต์ ${t.ckN[1]} ข้อ · ` : ''}
                  {t.lbs.length ? `ป้าย ${t.lbs.length}` : 'ไม่มีป้าย'}
                </small>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p class="tk-empty">ยังไม่มีเทมเพลต เปิดการ์ดแล้วกด "ทำเป็นเทมเพลต"</p>
      )}
    </Sheet>
  );
}

function Column({ b, c, f }: { b: Board; c: Board['cols'][number]; f: Filter }) {
  useRev();
  const [adding, setAdding] = useState<string | null>(null);
  const [tpl, setTpl] = useState(false);
  const edit = canEdit(b);
  const list = b.cards.filter((k) => k.col === c.id);
  const shown = list.filter((k) => visible(k, f) && (!f.who.includes(ME) || f.who.length > 1 || isMine(k)));
  const drop = over.value;
  return (
    <section
      class={`tk-col${c.collapsed ? ' collapsed' : ''}${drop?.col === c.id && !drop.id ? ' over' : ''}`}
      aria-label={c.name}
      onDragOver={(e) => {
        if (dragCard || dragCol) e.preventDefault();
        if (dragCard) over.value = { col: c.id, id: null, after: true };
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (!edit) return;
        if (dragCol) {
          const from = b.cols.findIndex((x) => x.id === dragCol);
          const to = b.cols.indexOf(c);
          if (from >= 0 && from !== to) {
            // the list goes after the neighbour that ends up before it
            const rest = b.cols.filter((x) => x.id !== dragCol);
            const at = rest.indexOf(c) + (from < to ? 0 : -1);
            const after = at < 0 ? null : (rest[at] as Board['cols'][number]).id;
            tk().send({ t: 'tk.list.move', id: n(dragCol), after: after === null ? null : n(after) });
          }
          dragCol = null;
        } else if (dragCard) {
          placeCard(b, dragCard, c.id, null, true);
          dragCard = null;
          over.value = null;
        }
      }}
    >
      <div class="tk-colh">
        <h4 draggable={edit} onDragStart={() => (dragCol = c.id)} title={edit ? 'ลากหัวคอลัมน์เพื่อย้ายคอลัมน์' : undefined}>
          {edit && (
            <span class="tk-grip" aria-hidden="true">
              ⋮⋮
            </span>
          )}
          <Inline
            id={`col:${c.id}`}
            value={c.name}
            onSave={(v) => tk().send({ t: 'tk.list.edit', id: n(c.id), name: v })}
          />
          <small>{list.length}</small>
        </h4>
        <Menu label={<Icon name="more" />} title={`เมนูคอลัมน์ ${c.name}`} right disabled={!edit}>
          {(close) => <ColMenu b={b} c={c} close={close} />}
        </Menu>
      </div>
      {!c.collapsed && (
        <div class="tk-cbody">
          {shown.map((k) => (
            <CardFront key={k.id} b={b} k={k} />
          ))}
          {list.length > 0 && !shown.length && <p class="tk-hint">ซ่อนตามตัวกรอง {list.length} ใบ</p>}
          {adding !== null ? (
            <form
              class="tk-addform"
              onSubmit={(e) => {
                e.preventDefault();
                if (adding.trim()) tk().addCard(n(c.id), adding.trim());
                setAdding(null);
              }}
            >
              <input
                class="tk-in"
                ref={focusOnce}
                aria-label="ชื่อการ์ด"
                placeholder="ชื่อการ์ด"
                value={adding}
                onInput={(e) => setAdding(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Escape' && setAdding(null)}
              />
              <button type="submit" class="btn sm primary">
                เพิ่ม
              </button>
            </form>
          ) : (
            edit && (
              <div class="tk-addrow">
                <button type="button" class="tk-add" onClick={() => setAdding('')}>
                  + เพิ่มการ์ด
                </button>
                <button type="button" class="tk-add" aria-expanded={tpl} onClick={() => setTpl(!tpl)}>
                  สร้างจากเทมเพลต
                </button>
              </div>
            )
          )}
          {tpl && <TemplateMenu b={b} col={c.id} close={() => setTpl(false)} />}
        </div>
      )}
    </section>
  );
}

/** The 6-category filter, for one board or (with the union of everyone and every label) for the global search. */
function FilterPanel({
  f,
  onChange,
  members,
  labels,
}: {
  f: Filter;
  onChange: (f: Filter) => void;
  members: string[];
  labels: Label[];
}) {
  const set = (p: Partial<Filter>) => onChange({ ...f, ...p });
  const tog = (arr: string[], v: string, on: boolean) => (on ? [...arr, v] : arr.filter((x) => x !== v));
  return (
    <div class="tk-fpanel">
      <fieldset class="tk-fsec">
        <legend>คำค้น และคน</legend>
        <input
          class="tk-in"
          placeholder="คำในชื่อการ์ด ใส่หลายคำได้"
          aria-label="คำค้นในบอร์ด"
          value={f.q}
          onInput={(e) => set({ q: e.currentTarget.value })}
        />
        <Check label="ไม่มีคนรับผิดชอบ" on={f.noWho} set={(v) => set({ noWho: v })} />
        {members.map((m) => (
          <Check
            key={m}
            label={
              <>
                <Av name={m} size="sm" /> {nameOf(m)}
              </>
            }
            on={f.who.includes(m)}
            set={(v) => set({ who: tog(f.who, m, v) })}
          />
        ))}
      </fieldset>
      <fieldset class="tk-fsec">
        <legend>ป้าย</legend>
        <Check label="ไม่มีป้าย" on={f.noLb} set={(v) => set({ noLb: v })} />
        {labels.map((l) => (
          <Check
            key={l.id}
            label={<Lb name={l.name || 'ไม่มีชื่อ'} color={l.color} />}
            on={f.lbs.includes(l.id)}
            set={(v) => set({ lbs: tog(f.lbs, l.id, v) })}
          />
        ))}
      </fieldset>
      <fieldset class="tk-fsec">
        <legend>วันครบกำหนด และสถานะ</legend>
        {(
          [
            ['late', 'เลยกำหนด'],
            ['day', 'ครบภายในวันนี้'],
            ['week', 'ครบภายใน 7 วัน'],
            ['month', 'ครบภายในเดือนนี้'],
            ['none', 'ไม่มีวันครบกำหนด'],
          ] as const
        ).map(([k, t]) => (
          <Check key={k} label={t} on={f.due.includes(k)} set={(v) => set({ due: tog(f.due, k, v) })} />
        ))}
        {(
          [
            ['', 'ทุกสถานะ'],
            ['done', 'ทำเสร็จแล้ว'],
            ['open', 'ยังไม่เสร็จ'],
          ] as const
        ).map(([k, t]) => (
          <Check key={k} type="radio" name="tkst" label={t} on={f.status === k} set={() => set({ status: k })} />
        ))}
      </fieldset>
      <fieldset class="tk-fsec">
        <legend>ความเคลื่อนไหว และวิธีจับคู่</legend>
        {(
          [
            ['', 'ทั้งหมด'],
            ['w1', 'มีความเคลื่อนไหวใน 1 สัปดาห์'],
            ['w2', 'ใน 2 สัปดาห์'],
            ['w4', 'ใน 4 สัปดาห์'],
            ['idle', 'ไม่ขยับเกิน 4 สัปดาห์'],
          ] as const
        ).map(([k, t]) => (
          <Check key={k} type="radio" name="tkact" label={t} on={f.act === k} set={() => set({ act: k })} />
        ))}
        <Check
          type="radio"
          name="tkmode"
          label="ตรงอย่างน้อยหนึ่งอย่างในแต่ละหมวด"
          on={f.mode === 'any'}
          set={() => set({ mode: 'any' })}
        />
        <Check
          type="radio"
          name="tkmode"
          label="ต้องตรงทุกอย่างที่เลือก"
          on={f.mode === 'all'}
          set={() => set({ mode: 'all' })}
        />
      </fieldset>
    </div>
  );
}

/** Global search labels are the union over boards, told apart by name and colour. */
const lbKey = (l: Label) => `${l.name}|${l.color}`;
function globalLabels(): Label[] {
  const seen = new Map<string, Label>();
  for (const bb of boards.value)
    for (const l of bb.labels) if (!seen.has(lbKey(l))) seen.set(lbKey(l), { ...l, id: lbKey(l) });
  return [...seen.values()];
}
/** The search filter as one board sees it: ticked label keys become that board's label ids. */
function forBoard(f: Filter, bb: Board, key: boolean): Filter {
  if (!key || !f.lbs.length) return f;
  const ids = bb.labels.filter((l) => f.lbs.includes(lbKey(l))).map((l) => l.id);
  return { ...f, lbs: ids.length ? ids : ['-none-'] };
}
const searchCount = () => filterCount(ui.sf.value) + (ui.sboard.value ? 1 : 0);

function SearchFilter() {
  const one = findBoard(ui.sboard.value);
  const members = one ? memberIds(one) : people();
  const labels = one ? one.labels : globalLabels();
  return (
    <div class="tk-sfilter">
      <label class="tk-field tk-sboard">
        <span>ค้นในบอร์ด</span>
        <select
          class="tk-in"
          aria-label="เลือกบอร์ดที่ค้น"
          value={ui.sboard.value}
          onChange={(e) => {
            ui.sboard.value = e.currentTarget.value;
            ui.sf.value = { ...ui.sf.value, who: [], lbs: [], noWho: false, noLb: false };
          }}
        >
          <option value="">ทุกบอร์ดที่คุณอยู่</option>
          {boards.value.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <FilterPanel f={ui.sf.value} onChange={(v) => (ui.sf.value = v)} members={members} labels={labels} />
    </div>
  );
}

function Results() {
  useRev();
  const n = searchCount();
  const f = ui.sf.value;
  const p = parseQuery(ui.gq.value);
  const plan = toServer(p, world());
  const cx = { me: ME, nameOf };
  const order = sorter(p);
  // the server did what it could (across every board I can see); what is left is checked here
  const left = { ...p, ops: plan.rest };
  const list = hits()
    .filter(
      (h) =>
        (!ui.sboard.value || h.bb.id === ui.sboard.value) &&
        passes(left, h.c, h.bb, cx) &&
        visible(h.c, forBoard(f, h.bb, !ui.sboard.value)),
    )
    .sort(order ?? (() => 0));
  return (
    <div class="tk-gres">
      <div class="tk-row tk-between">
        <b>
          ผลค้นหา {list.length} การ์ด{' '}
          {ui.sboard.value ? `ในบอร์ด ${findBoard(ui.sboard.value)?.name ?? ''}` : 'จากทุกบอร์ดที่คุณอยู่'}
          {n > 0 && ` · ใช้ตัวกรอง ${n}`}
        </b>
        <span class="tk-row">
          <button
            type="button"
            class={`tk-chip${n ? ' hot' : ''}`}
            aria-expanded={ui.sfOpen.value}
            onClick={() => (ui.sfOpen.value = !ui.sfOpen.value)}
          >
            <Icon name="list" /> ตัวกรอง{n ? ` · ${n}` : ''}
          </button>
          {n > 0 && (
            <button
              type="button"
              class="tk-chip"
              onClick={() => {
                ui.sf.value = { ...NO_FILTER };
                ui.sboard.value = '';
              }}
            >
              ล้างตัวกรอง
            </button>
          )}
          <button
            type="button"
            class="tk-chip"
            onClick={() => {
              ui.gq.value = '';
              ui.sfOpen.value = false;
              ui.sf.value = { ...NO_FILTER };
              ui.sboard.value = '';
            }}
          >
            ปิดผลค้นหา
          </button>
        </span>
      </div>
      {ui.sfOpen.value && <SearchFilter />}
      {!hasQuery(p) || p.ops.length === 0 ? null : (
        <p class="tk-hint">
          ตัวดำเนินการ: {p.ops.map((o) => `${o.neg ? '-' : ''}${o.key}:${o.val}`).join(' ')}
          {p.sort ? ` sort:${p.sort.dir < 0 ? '-' : ''}${p.sort.key}` : ''} · ค้นข้ามทุกบอร์ดที่คุณเห็น
        </p>
      )}
      {!list.length && <p class="tk-empty">ไม่พบการ์ด ลองเปลี่ยนคำค้นหรือลดเงื่อนไข</p>}
      {list.map(({ bb, c }) => (
        <button
          key={c.id}
          type="button"
          class="tk-gitem"
          onClick={() => {
            ui.board.value = bb.id;
            ui.gq.value = '';
            ui.open.value = c.id;
          }}
        >
          <span class={`tk-cbx${c.done ? ' on' : ''}`}>{c.done && <Icon name="check" />}</span>
          <span class="tk-t2">
            <b>{c.title}</b>
            <small>
              {bb.name}
              {colName(bb, c.col) ? ` · ${colName(bb, c.col)}` : ''}
              {c.due ? ` · ครบ ${fmt(c.due)}` : ''}
            </small>
          </span>
          <span class="tk-row">
            {c.lbs.map((id) => {
              const l = labelOf(bb, id);
              return l && <Lb key={id} name={l.name} color={l.color} />;
            })}
            <Avs names={c.who} />
          </span>
        </button>
      ))}
    </div>
  );
}

type SortKey = 'title' | 'col' | 'due' | 'created';
/** The table view: a row per card, every cell edited in place; sort by a header, the same filter applies. */
function TableView({ b, f }: { b: Board; f: Filter }) {
  const edit = canEdit(b);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'col', dir: 1 });
  const rows = b.cards
    .filter((k) => visible(k, f) && (!f.who.includes(ME) || f.who.length > 1 || isMine(k)))
    .sort((x, y) => {
      const a =
        sort.key === 'title'
          ? x.title
          : sort.key === 'col'
            ? String(b.cols.findIndex((c) => c.id === x.col)).padStart(3, '0')
            : sort.key === 'due'
              ? x.due || '9999'
              : String(x.createdAt);
      const c =
        sort.key === 'title'
          ? y.title
          : sort.key === 'col'
            ? String(b.cols.findIndex((c2) => c2.id === y.col)).padStart(3, '0')
            : sort.key === 'due'
              ? y.due || '9999'
              : String(y.createdAt);
      return a.localeCompare(c, 'th') * sort.dir;
    });
  const th = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => setSort({ key, dir: sort.key === key && sort.dir === 1 ? -1 : 1 })}>
        {label} {sort.key === key ? (sort.dir === 1 ? '▲' : '▼') : ''}
      </button>
    </th>
  );
  return (
    <div class="tk-table-w">
      <table class="tk-table">
        <thead>
          <tr>
            <th aria-label="เสร็จ" />
            {th('title', 'การ์ด')}
            {th('col', 'คอลัมน์')}
            <th>คน</th>
            <th>ป้าย</th>
            {th('due', 'ครบกำหนด')}
            {b.fields.map((fl) => (
              <th key={fl.id}>{fl.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k.id} class={k.done ? 'isdone' : ''}>
              <td>
                <button
                  type="button"
                  class={`tk-cbx${k.done ? ' on' : ''}`}
                  aria-label="ทำเครื่องหมายว่าเสร็จ"
                  disabled={!edit}
                  onClick={() => tk().editCard(n(k.id), { done: !k.done })}
                >
                  {k.done && <Icon name="check" />}
                </button>
              </td>
              <td class="tk-tname">
                <Inline id={`row:${k.id}`} value={k.title} onSave={(v) => tk().editCard(n(k.id), { title: v })} />
                <button type="button" class="tk-lnk" onClick={() => (ui.open.value = k.id)}>
                  เปิด
                </button>
              </td>
              <td>
                <select
                  class="tk-in sm"
                  aria-label="คอลัมน์"
                  value={k.col}
                  disabled={!edit}
                  onChange={(e) => {
                    placeCard(b, k.id, e.currentTarget.value, null, true);
                  }}
                >
                  {b.cols.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <Drop title="เลือกคน" label={k.who.length ? <Avs names={k.who} /> : <span class="tk-faint">+ คน</span>}>
                  {memberIds(b).map((m) => (
                    <Check
                      key={m}
                      label={
                        <>
                          <Av name={m} size="sm" /> {nameOf(m)}
                        </>
                      }
                      on={k.who.includes(m)}
                      set={(v) => tk().editCard(n(k.id), { who: v ? [...k.who, m] : k.who.filter((w) => w !== m) })}
                    />
                  ))}
                </Drop>
              </td>
              <td>
                <Drop
                  title="เลือกป้าย"
                  label={
                    k.lbs.length ? (
                      <span class="tk-lbs">
                        {k.lbs.map((id) => {
                          const l = labelOf(b, id);
                          return l && <Lb key={id} name={l.name} color={l.color} />;
                        })}
                      </span>
                    ) : (
                      <span class="tk-faint">+ ป้าย</span>
                    )
                  }
                >
                  {b.labels.map((l) => (
                    <Check
                      key={l.id}
                      label={<Lb name={l.name} color={l.color} />}
                      on={k.lbs.includes(l.id)}
                      set={(v) =>
                        tk().editCard(n(k.id), {
                          lbs: (v ? [...k.lbs, l.id] : k.lbs.filter((x) => x !== l.id)).map(Number),
                        })
                      }
                    />
                  ))}
                </Drop>
              </td>
              <td>
                <input
                  class={`tk-in sm due ${dueState(k)}`}
                  type="date"
                  aria-label="วันครบกำหนด"
                  value={k.due}
                  disabled={!edit}
                  onChange={(e) => tk().editCard(n(k.id), { due: e.currentTarget.value })}
                />
              </td>
              {b.fields.map((fl) => (
                <td key={fl.id}>
                  <FieldInput f={fl} k={k} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p class="tk-empty">ไม่มีการ์ดที่ตรงตัวกรอง</p>}
    </div>
  );
}

function FieldEditor({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const admin = canAdmin(b);
  const edit = (f: Field, p: Record<string, unknown>) => tk().send({ t: 'tk.field.edit', id: n(f.id), ...p });
  const TYPES = { text: 'ข้อความ', number: 'ตัวเลข', date: 'วันที่', check: 'ช่องติ๊ก', drop: 'ตัวเลือก' } as const;
  return (
    <Sheet
      title="ฟิลด์ของบอร์ด"
      sub={b.name}
      icon="sliders"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      {b.fields.map((f) => (
        <div key={f.id} class="tk-fedrow">
          <input
            class="tk-in"
            aria-label="ชื่อฟิลด์"
            defaultValue={f.name}
            disabled={!admin}
            onBlur={(e) => {
              const name = e.currentTarget.value.trim();
              if (name && name !== f.name) edit(f, { name });
            }}
          />
          <span class="tk-faint">{TYPES[f.type]}</span>
          {f.type === 'drop' && (
            <input
              class="tk-in"
              aria-label="ตัวเลือก คั่นด้วยจุลภาค"
              placeholder="ตัวเลือก คั่นด้วย ,"
              defaultValue={f.opts.join(', ')}
              disabled={!admin}
              onBlur={(e) => {
                const opts = e.currentTarget.value
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean);
                if (opts.join() !== f.opts.join()) edit(f, { opts });
              }}
            />
          )}
          <Check label="โชว์หน้าการ์ด" on={f.front} set={(v) => admin && edit(f, { front: v })} />
          {admin && (
            <button type="button" class="tk-lnk" onClick={() => tk().send({ t: 'tk.field.del', id: n(f.id) })}>
              ลบ
            </button>
          )}
        </div>
      ))}
      {admin ? (
        <div class="tk-row">
          <select class="tk-in sm" id="tk-newtype" aria-label="ชนิดฟิลด์ใหม่">
            {Object.entries(TYPES).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              const type = (document.getElementById('tk-newtype') as HTMLSelectElement | null)?.value ?? 'text';
              tk().send({ t: 'tk.field.add', board: n(b.id), name: 'ฟิลด์ใหม่', type });
            }}
          >
            + เพิ่มฟิลด์
          </button>
        </div>
      ) : (
        <p class="tk-hint">เฉพาะผู้ดูแลบอร์ดเพิ่มหรือแก้ฟิลด์ได้</p>
      )}
      <p class="tk-hint">
        ฟิลด์ใช้ได้ทุกการ์ดในบอร์ด กรอกในการ์ดหรือมุมมองตาราง เลือก “โชว์หน้าการ์ด” เพื่อแสดงในคอลัมน์ สร้างแล้วเปลี่ยนชนิดไม่ได้
      </p>
    </Sheet>
  );
}

/** What can be done with a whole column, under its ⋯ button. Moving or archiving every card asks one step further. */
function ColMenu({ b, c, close }: { b: Board; c: Board['cols'][number]; close: () => void }) {
  const list = b.cards.filter((k) => k.col === c.id);
  const others = b.cols.filter((x) => x !== c);
  const [step, setStep] = useState<'all' | 'move' | 'archive'>('all');
  const back = (
    <MenuItem icon={<Icon name="back" />} onPick={() => setStep('all')}>
      ย้อนกลับ
    </MenuItem>
  );
  if (step === 'move')
    return (
      <>
        {back}
        <div class="tk-pgrp">ย้ายการ์ด {list.length} ใบไปต่อท้ายคอลัมน์</div>
        <div class="tk-pscroll">
          {others.map((o) => (
            <MenuItem
              key={o.id}
              onPick={() => {
                tk().clearList(n(c.id), n(o.id));
                say(`ย้ายการ์ด ${list.length} ใบไป “${o.name}” แล้ว`);
                close();
              }}
            >
              {o.name}
            </MenuItem>
          ))}
        </div>
      </>
    );
  if (step === 'archive')
    return (
      <>
        {back}
        <div class="tk-pgrp">เก็บการ์ด {list.length} ใบเข้าคลัง? นำกลับได้ในคลัง</div>
        <MenuItem
          danger
          icon={<Icon name="pack" />}
          onPick={() => {
            tk().clearList(n(c.id));
            say(`เก็บการ์ด ${list.length} ใบเข้าคลังแล้ว`);
            close();
          }}
        >
          เก็บทั้งหมด
        </MenuItem>
      </>
    );
  return (
    <>
      <MenuItem
        icon={<Icon name="pencil" />}
        onPick={() => {
          close();
          ui.editing.value = `col:${c.id}`;
        }}
      >
        เปลี่ยนชื่อ
      </MenuItem>
      <MenuItem
        icon={<Icon name={c.collapsed ? 'maximize' : 'minimize'} />}
        onPick={() => {
          const f = new Set(folded.value);
          if (!f.delete(c.id)) f.add(c.id);
          folded.value = f;
          close();
        }}
      >
        {c.collapsed ? 'ขยายคอลัมน์' : 'ย่อคอลัมน์'}
      </MenuItem>
      <MenuItem
        icon={<Icon name="copy" />}
        onPick={() => {
          tk().copyList(n(c.id));
          say(`คัดลอกคอลัมน์ “${c.name}” แล้ว`);
          close();
        }}
      >
        คัดลอกคอลัมน์ (พร้อมการ์ด)
      </MenuItem>
      <hr />
      <div class="tk-pgrp">เรียงการ์ด</div>
      {(
        [
          ['ชื่อ ก → ฮ', 'title', 1],
          ['ชื่อ ฮ → ก', 'title', -1],
          ['วันครบ ใกล้ก่อน', 'due', 1],
          ['วันครบ ไกลก่อน', 'due', -1],
        ] as const
      ).map(([label, by, dir]) => (
        <MenuItem
          key={label}
          icon={<Icon name="swap" />}
          disabled={list.length < 2}
          onPick={() => {
            tk().sortList(n(c.id), by, dir);
            say(`เรียงการ์ดในคอลัมน์ “${c.name}” ตาม${by === 'title' ? 'ชื่อ' : 'วันครบ'}แล้ว`);
            close();
          }}
        >
          เรียงตาม{label}
        </MenuItem>
      ))}
      <hr />
      <MenuItem icon={<Icon name="send" />} disabled={!list.length || !others.length} onPick={() => setStep('move')}>
        ย้ายการ์ดทั้งหมดไป…
      </MenuItem>
      <MenuItem icon={<Icon name="pack" />} disabled={!list.length} onPick={() => setStep('archive')}>
        เก็บการ์ดทั้งหมดเข้าคลัง
      </MenuItem>
      <MenuItem
        danger
        icon={<Icon name="pack" />}
        onPick={() => {
          tk().send({ t: 'tk.list.archive', id: n(c.id) });
          say(`เก็บคอลัมน์ “${c.name}” เข้าคลังแล้ว นำกลับได้ในคลัง`);
          close();
        }}
      >
        เก็บทั้งคอลัมน์เข้าคลัง
      </MenuItem>
    </>
  );
}

function ArchiveBox({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const [tab, setTab] = useState<'cards' | 'lists'>('cards');
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState<string | null>(null);
  useEffect(() => {
    tk().loadArchive(n(b.id));
  }, [b.id]);
  const edit = canEdit(b);
  const word = q.trim().toLowerCase();
  const cards = (b.archive?.cards ?? []).filter((c) => c.title.toLowerCase().includes(word));
  const lists = (b.archive?.cols ?? []).filter((c) => c.name.toLowerCase().includes(word));
  const again = () => tk().loadArchive(n(b.id));
  const restoreCard = (k: Card) => {
    tk().send({ t: 'tk.card.restore', id: n(k.id) });
    say(`นำการ์ด “${k.title}” กลับแล้ว`);
    again();
  };
  const deleteCard = (k: Card) => {
    tk().send({ t: 'tk.card.del', id: n(k.id) });
    setAsk(null);
    say('ลบการ์ดถาวรแล้ว');
  };
  const restoreList = (c: Board['cols'][number]) => {
    tk().send({ t: 'tk.list.restore', id: n(c.id) });
    say(`นำคอลัมน์ “${c.name}” กลับพร้อมการ์ดแล้ว`);
    again();
  };
  const deleteList = (c: Board['cols'][number]) => {
    tk().send({ t: 'tk.list.del', id: n(c.id) });
    setAsk(null);
    say('ลบคอลัมน์ถาวรแล้ว');
  };
  return (
    <Sheet
      title="คลังของบอร์ด"
      sub={b.name}
      icon="pack"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      <div class="tk-row tk-between">
        <fieldset class="tk-seg" aria-label="ประเภทในคลัง">
          <button type="button" aria-pressed={tab === 'cards'} onClick={() => setTab('cards')}>
            การ์ด {b.archive ? b.archive.cards.length : ''}
          </button>
          <button type="button" aria-pressed={tab === 'lists'} onClick={() => setTab('lists')}>
            คอลัมน์ {b.archive ? b.archive.cols.length : ''}
          </button>
        </fieldset>
        <label class="tk-search">
          <Icon name="search" />
          <input
            placeholder={tab === 'cards' ? 'ค้นชื่อการ์ดในคลัง' : 'ค้นชื่อคอลัมน์ในคลัง'}
            aria-label="ค้นในคลัง"
            value={q}
            onInput={(e) => setQ(e.currentTarget.value)}
          />
        </label>
      </div>
      {tab === 'cards' &&
        (cards.length ? (
          <div class="tk-plist">
            {cards.map((c) => (
              <div key={c.id} class="tk-pitem tk-arch">
                <span class="tk-t2">
                  <b>{c.title}</b>
                  <small>
                    {b.name} · {colName(b, c.col) || 'คอลัมน์ที่ถูกเก็บ'} · เก็บเมื่อ {fmtTs(c.archivedAt ?? 0)}
                  </small>
                </span>
                {ask === `k${c.id}` ? (
                  <span class="tk-confirm" role="alert">
                    ลบ “{c.title}” ถาวร? กู้คืนไม่ได้
                    <button type="button" class="btn sm danger" onClick={() => deleteCard(c)}>
                      ลบถาวร
                    </button>
                    <button type="button" class="btn sm" onClick={() => setAsk(null)}>
                      ยกเลิก
                    </button>
                  </span>
                ) : (
                  <>
                    {edit && (
                      <button type="button" class="tk-lnk" onClick={() => restoreCard(c)}>
                        นำกลับ
                      </button>
                    )}
                    {canDelete(b, c) && (
                      <button type="button" class="tk-lnk danger" onClick={() => setAsk(`k${c.id}`)}>
                        ลบถาวร
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p class="tk-empty">{q ? 'ไม่พบการ์ดในคลังที่ตรงกับคำค้น' : 'ยังไม่มีการ์ดในคลัง'}</p>
        ))}
      {tab === 'lists' &&
        (lists.length ? (
          <div class="tk-plist">
            {lists.map((c) => (
              <div key={c.id} class="tk-pitem tk-arch">
                <span class="tk-t2">
                  <b>{c.name}</b>
                  <small>
                    {b.name} · เก็บเมื่อ {fmtTs(c.archivedAt ?? 0)}
                  </small>
                </span>
                {ask === `c${c.id}` ? (
                  <span class="tk-confirm" role="alert">
                    ลบคอลัมน์ “{c.name}” กับการ์ดในนั้นถาวร?
                    <button type="button" class="btn sm danger" onClick={() => deleteList(c)}>
                      ลบถาวร
                    </button>
                    <button type="button" class="btn sm" onClick={() => setAsk(null)}>
                      ยกเลิก
                    </button>
                  </span>
                ) : (
                  <>
                    {edit && (
                      <button type="button" class="tk-lnk" onClick={() => restoreList(c)}>
                        นำกลับ
                      </button>
                    )}
                    {canAdmin(b) && (
                      <button type="button" class="tk-lnk danger" onClick={() => setAsk(`c${c.id}`)}>
                        ลบถาวร
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p class="tk-empty">{q ? 'ไม่พบคอลัมน์ในคลังที่ตรงกับคำค้น' : 'ยังไม่มีคอลัมน์ในคลัง'}</p>
        ))}
      <p class="tk-hint">นำของในคลังกลับได้ทุกเมื่อ ลบถาวรได้ที่นี่เท่านั้น ผู้ดูแลบอร์ดลบได้ทั้งการ์ดและคอลัมน์ คนสร้างการ์ดลบการ์ดของตนได้</p>
    </Sheet>
  );
}

function MembersBox({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const admin = canAdmin(b);
  const set = (uid: string, role: 'admin' | 'member' | 'none') =>
    tk().send({ t: 'tk.board.member', board: n(b.id), uid, role });
  return (
    <Sheet
      title="คนในบอร์ด"
      sub={b.name}
      icon="friends"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      <PickList
        items={people()}
        label={(m) => nameOf(m)}
        on={(m) => isMember(b, m)}
        lead={(m) => <Av name={m} />}
        tail={(m) =>
          isMember(b, m) ? (
            admin && m !== ME ? (
              <button type="button" class="tk-lnk" onClick={() => set(m, isAdmin(b, m) ? 'member' : 'admin')}>
                {isAdmin(b, m) ? 'ผู้ดูแลบอร์ด · ทำเป็นสมาชิก' : 'สมาชิก · ทำเป็นผู้ดูแล'}
              </button>
            ) : (
              <small>{isAdmin(b, m) ? 'ผู้ดูแลบอร์ด' : 'สมาชิก'}</small>
            )
          ) : null
        }
        placeholder="ค้นหาคนในบ้าน"
        onPick={(m) => {
          if (!admin || m === ME) return;
          set(m, isMember(b, m) ? 'none' : 'member');
        }}
      />
      <p class="tk-hint">
        {admin ? '' : 'เฉพาะผู้ดูแลบอร์ดเชิญหรือเอาคนออกได้ · '}
        สมาชิกเพิ่ม แก้ไข และย้ายการ์ดได้ ผู้ดูแลบอร์ดแก้ชื่อ จัดการฟิลด์ เชิญคน และลบบอร์ดได้ คนนอกบอร์ดจะเห็นเฉพาะบอร์ดที่เปิดให้ทั้งบ้านดู
      </p>
    </Sheet>
  );
}

function BoardSettings({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const admin = canAdmin(b);
  const [ask, setAsk] = useState(false);
  const edit = (p: Record<string, unknown>) => tk().send({ t: 'tk.board.edit', board: n(b.id), ...p });
  return (
    <Sheet
      title="ตั้งค่าบอร์ด"
      sub={b.name}
      icon="cog"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      <div class="tk-row">
        <button type="button" class="btn sm" onClick={() => (ui.dialog.value = { kind: 'fields' })}>
          ฟิลด์ของบอร์ด ({b.fields.length})
        </button>
        <button type="button" class="btn sm" onClick={() => (ui.dialog.value = { kind: 'members' })}>
          คนในบอร์ด ({b.members.length})
        </button>
        <button
          type="button"
          class="btn sm"
          onClick={() => say(`มีเทมเพลตการ์ด ${b.templates.length} ใบ เปิดการ์ดแล้วกด "ทำเป็นเทมเพลต" เพื่อเพิ่ม`)}
        >
          เทมเพลตการ์ด ({b.templates.length})
        </button>
      </div>
      {canEdit(b) && (
        <div class="tk-row">
          <Check
            label="ติดตามบอร์ดนี้ (แจ้งเมื่อมีการ์ดใหม่)"
            on={b.watch}
            set={(v) => tk().send({ t: 'tk.board.watch', board: n(b.id), on: v })}
          />
        </div>
      )}
      {admin && (
        <>
          <label class="tk-field">
            ใครเห็นบอร์ด
            <select class="tk-in" value={b.vis} onChange={(e) => edit({ vis: e.currentTarget.value })}>
              <option value="members">เฉพาะคนในบอร์ด</option>
              <option value="house">ทุกคนในบ้านเห็น แก้ได้เฉพาะคนในบอร์ด</option>
            </select>
          </label>
          <Check label="ใช้บอร์ดนี้เป็นเทมเพลตของบอร์ด" on={b.tpl} set={(v) => edit({ tpl: v })} />
        </>
      )}
      <div class="tk-row">
        <button
          type="button"
          class="btn sm"
          onClick={() => {
            tk().copyBoard(n(b.id), `${b.name} (สำเนา)`, false);
            close();
            ui.board.value = null;
          }}
        >
          ทำสำเนาโครงบอร์ด
        </button>
        {isMember(b, ME) && !admin && (
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              tk().send({ t: 'tk.board.leave', board: n(b.id) });
              close();
              ui.board.value = null;
            }}
          >
            ออกจากบอร์ด
          </button>
        )}
        {admin && !ask && (
          <button type="button" class="btn sm danger" onClick={() => setAsk(true)}>
            ลบบอร์ด
          </button>
        )}
      </div>
      {ask && (
        <div class="tk-confirm" role="alert">
          ลบบอร์ด “{b.name}” พร้อมทุกการ์ดถาวร? กู้คืนไม่ได้
          <button
            type="button"
            class="btn sm danger"
            onClick={() => {
              tk().send({ t: 'tk.board.del', board: n(b.id) });
              close();
              ui.board.value = null;
            }}
          >
            ลบถาวร
          </button>
          <button type="button" class="btn sm" onClick={() => setAsk(false)}>
            ยกเลิก
          </button>
        </div>
      )}
    </Sheet>
  );
}

const GRADIENTS = [
  'linear-gradient(135deg,#e9a23b,#e0745a)',
  'linear-gradient(135deg,#3a8fd8,#9a62d6)',
  'linear-gradient(135deg,#2c9d6a,#14a3a3)',
  'linear-gradient(135deg,#d6458f,#9a62d6)',
  'linear-gradient(135deg,#5b6472,#3a8fd8)',
];
function NewBoard() {
  const [name, setName] = useState('');
  const [tpl, setTpl] = useState('s0');
  const [vis, setVis] = useState<Board['vis']>('members');
  const [members, setMembers] = useState<string[]>([]);
  const close = () => (ui.dialog.value = null);
  const from = tpl.startsWith('s') ? null : tpl;
  return (
    <Sheet
      title="สร้างบอร์ดใหม่"
      icon="grid"
      onClose={close}
      foot={
        <>
          <button type="button" class="btn" onClick={close}>
            ยกเลิก
          </button>
          <button
            type="button"
            class="btn primary"
            disabled={!name.trim()}
            onClick={() => {
              if (from) tk().copyBoard(n(from), name.trim(), false);
              else
                tk().addBoard(
                  name.trim(),
                  { color: GRADIENTS[boards.value.length % GRADIENTS.length], vis, members },
                  BOARD_SETS[tpl] ?? [],
                );
              close();
            }}
          >
            สร้าง
          </button>
        </>
      }
    >
      <label class="tk-field">
        ชื่อบอร์ด
        <input
          class="tk-in"
          placeholder="เช่น โปรเจกต์ลูกค้า A"
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
      </label>
      <label class="tk-field">
        เริ่มจาก
        <select class="tk-in" value={tpl} onChange={(e) => setTpl(e.currentTarget.value)}>
          <option value="s0">รอทำ · กำลังทำ · รอตรวจ · เสร็จแล้ว</option>
          <option value="s1">ไอเดีย · กำลังทำ · เสร็จแล้ว</option>
          <option value="s2">ว่างเปล่า</option>
          {boards.value
            .filter((x) => x.role !== null)
            .map((x) => (
              <option key={x.id} value={x.id}>
                เทมเพลต: โครงของบอร์ด {x.name} (คอลัมน์ ป้าย ฟิลด์ การ์ดเทมเพลต)
              </option>
            ))}
        </select>
      </label>
      {!from && (
        <>
          <h6>คนในบอร์ด ({members.length + 1})</h6>
          <PickList
            items={people().filter((m) => m !== ME)}
            label={(m) => nameOf(m)}
            on={(m) => members.includes(m)}
            lead={(m) => <Av name={m} />}
            placeholder="ค้นหาคนในบ้าน"
            onPick={(m) => setMembers(members.includes(m) ? members.filter((x) => x !== m) : [...members, m])}
          />
          <label class="tk-field">
            ใครเห็นบอร์ด
            <select class="tk-in" value={vis} onChange={(e) => setVis(e.currentTarget.value as Board['vis'])}>
              <option value="members">เฉพาะคนในบอร์ด</option>
              <option value="house">ทุกคนในบ้านเห็น แก้ได้เฉพาะคนในบอร์ด</option>
            </select>
          </label>
        </>
      )}
      {from && <p class="tk-hint">คัดลอกคอลัมน์ ป้าย ฟิลด์ และการ์ดเทมเพลต เชิญคนเข้าบอร์ดได้หลังสร้าง</p>}
    </Sheet>
  );
}

/** The thin bar's left side: back to the boards, the name, who is on it. */
function BoardHead({ b }: { b: Board }) {
  useRev();
  const admin = canAdmin(b);
  return (
    <>
      <button type="button" class="tk-chip" aria-label="‹ บอร์ดทั้งหมด" onClick={() => (ui.board.value = null)}>
        ‹ <span class="tk-lbl">บอร์ดทั้งหมด</span>
      </button>
      {admin ? (
        <Inline
          id="board"
          tag="b"
          class="tk-ttl"
          value={b.name}
          onSave={(v) => tk().send({ t: 'tk.board.edit', board: n(b.id), name: v })}
        />
      ) : (
        <b class="tk-ttl">{b.name}</b>
      )}
      <Avs names={memberIds(b)} />
      <button
        type="button"
        class="tk-chip"
        aria-label={admin ? 'เชิญคน' : 'คนในบอร์ด'}
        onClick={() => (ui.dialog.value = { kind: 'members' })}
      >
        <Icon name="userplus" /> <span class="tk-lbl">{admin ? 'เชิญคน' : 'คนในบอร์ด'}</span>
      </button>
      {b.role === null && (
        <button type="button" class="tk-chip hot" onClick={() => tk().send({ t: 'tk.board.join', board: n(b.id) })}>
          เข้าร่วมบอร์ด
        </button>
      )}
    </>
  );
}

/** The board's controls: view, search, archive, my items, filters, settings. */
function Tools({ b, narrow }: { b: Board; narrow?: boolean }) {
  useRev();
  const f = ui.f.value;
  const n2 = filterCount(f);
  const mine = f.who.length === 1 && f.who[0] === ME;
  const setView = (view: Board['view']) => (views.value = { ...views.value, [b.id]: view });
  const archive = (
    <button type="button" class="tk-chip" onClick={() => (ui.dialog.value = { kind: 'archive' })}>
      คลัง
    </button>
  );
  return (
    <>
      <fieldset class="tk-seg" aria-label="มุมมอง">
        <button type="button" aria-pressed={b.view === 'board'} onClick={() => setView('board')}>
          <Icon name="grid" /> บอร์ด
        </button>
        <button type="button" aria-pressed={b.view === 'table'} onClick={() => setView('table')}>
          <Icon name="list" /> ตาราง
        </button>
      </fieldset>
      {/* a phone's row scrolls sideways: what is pressed most comes first there, and the search box last */}
      {!narrow && (
        <>
          <span class="tk-sp" />
          <SearchBox />
          {archive}
        </>
      )}
      <button
        type="button"
        class="tk-chip"
        aria-pressed={mine}
        onClick={() => (ui.f.value = { ...f, who: mine ? [] : [ME] })}
      >
        งานของฉัน
      </button>
      <button
        type="button"
        class={`tk-chip${n2 ? ' hot' : ''}`}
        aria-pressed={ui.filterOpen.value}
        onClick={() => (ui.filterOpen.value = !ui.filterOpen.value)}
      >
        <Icon name="list" /> ตัวกรอง{n2 ? ` · ${n2}` : ''}
      </button>
      {n2 > 0 && (
        <button type="button" class="tk-chip" onClick={() => (ui.f.value = { ...NO_FILTER, mode: f.mode })}>
          ล้างตัวกรอง
        </button>
      )}
      <button type="button" class="icon-btn" aria-label="ตั้งค่าบอร์ด" onClick={() => (ui.dialog.value = { kind: 'tpl' })}>
        <Icon name="cog" />
      </button>
      {narrow && (
        <>
          {archive}
          <SearchBox />
        </>
      )}
    </>
  );
}

/** True on a phone-width screen, where the controls leave the thin bar for a row of their own. */
function useNarrow() {
  const [on, set] = useState(() => matchMedia('(max-width: 720px)').matches);
  useEffect(() => {
    const m = matchMedia('(max-width: 720px)');
    const h = () => set(m.matches);
    h();
    m.addEventListener('change', h);
    addEventListener('resize', h);
    return () => {
      m.removeEventListener('change', h);
      removeEventListener('resize', h);
    };
  }, []);
  return on;
}

function BoardView({ b, narrow }: { b: Board; narrow: boolean }) {
  useRev(); // a component that reads signals skips a redraw when its props are the same objects
  const f = ui.f.value;
  const n2 = filterCount(f);
  const d = ui.dialog.value;
  return (
    <>
      {narrow && (
        <div class="tk-bar tk-tools">
          <Tools b={b} narrow />
        </div>
      )}
      {b.role === null && <p class="tk-hint">ทุกคนในบ้านดูบอร์ดนี้ได้ กด “เข้าร่วมบอร์ด” เพื่อแก้ไข</p>}
      {d?.kind === 'new' && <NewBoard />}
      {d?.kind === 'members' && <MembersBox b={b} />}
      {d?.kind === 'archive' && <ArchiveBox b={b} />}
      {d?.kind === 'fields' && <FieldEditor b={b} />}
      {d?.kind === 'tpl' && <BoardSettings b={b} />}
      {ui.filterOpen.value &&
        (narrow ? (
          <Sheet
            title="ตัวกรอง"
            sub={b.name}
            icon="list"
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
                  ดูการ์ด {b.cards.filter((k) => visible(k, f)).length} ใบ
                </button>
              </>
            }
          >
            <FilterPanel f={f} onChange={(v) => (ui.f.value = v)} members={memberIds(b)} labels={b.labels} />
          </Sheet>
        ) : (
          <FilterPanel f={f} onChange={(v) => (ui.f.value = v)} members={memberIds(b)} labels={b.labels} />
        ))}
      {n2 > 0 && (
        <p class="tk-hint">
          แสดง {b.cards.filter((k) => visible(k, f)).length} จาก {b.cards.length} การ์ด · ตัวกรองยังอยู่จนกว่าจะกดล้าง
        </p>
      )}
      {!b.loaded ? (
        <p class="tk-empty">กำลังโหลดบอร์ด…</p>
      ) : b.view === 'table' ? (
        <TableView b={b} f={f} />
      ) : (
        <div class="tk-cols">
          {b.cols.map((c) => (
            <Column key={c.id} b={b} c={c} f={f} />
          ))}
          {canEdit(b) && (
            <button type="button" class="tk-newcol" onClick={() => tk().addList(n(b.id), 'คอลัมน์ใหม่')}>
              + เพิ่มคอลัมน์
            </button>
          )}
        </div>
      )}
    </>
  );
}

let searchTimer: ReturnType<typeof setTimeout> | undefined;
const world = () => ({ boards: boards.value, people: roster.value, me: ME });
/** The words and the operators go to the server a moment after the last key; the filters then narrow what comes back. */
function askServer(q: string) {
  clearTimeout(searchTimer);
  const p = parseQuery(q);
  if (!hasQuery(p)) return;
  const plan = toServer(p, world());
  searchTimer = setTimeout(() => tk().search(plan.q, plan.f, plan.sort, plan.dir), 250);
}
function SearchBox() {
  return (
    <label class="tk-search">
      <Icon name="search" />
      <input
        placeholder="ค้นการ์ด เช่น @ฉัน"
        title={OPERATOR_HELP.map(([a, b]) => `${a}  ${b}`).join('\n')}
        aria-label="ค้นทุกการ์ดทุกบอร์ด"
        value={ui.gq.value}
        onInput={(e) => {
          ui.gq.value = e.currentTarget.value;
          askServer(e.currentTarget.value);
        }}
      />
    </label>
  );
}

/** The checklist items given to me, from every board; ticking one is the same message as in the card. */
function MyItems() {
  useRev();
  const t = tk();
  const items = t.myItems.value;
  useEffect(() => {
    t.loadMyItems();
  }, [t]);
  return (
    <div class="tk-my">
      <div class="tk-row tk-between">
        <b>รายการเช็กลิสต์ที่มอบให้ฉัน</b>
        <button type="button" class="tk-chip" onClick={() => (ui.myItems.value = false)}>
          ปิด
        </button>
      </div>
      {items === null && <p class="tk-empty">กำลังโหลด…</p>}
      {items?.length === 0 && <p class="tk-empty">ไม่มีรายการค้างที่มอบให้คุณ</p>}
      {items?.map((i) => {
        const bb = findBoard(String(i.board));
        const ds = i.due ? dueState({ due: i.due, done: false }) : '';
        return (
          <div key={i.item} class="tk-gitem">
            <input
              type="checkbox"
              aria-label={`ทำ ${i.text} เสร็จแล้ว`}
              onChange={() => {
                t.send({ t: 'tk.item.edit', id: i.item, done: true });
                t.loadMyItems();
              }}
            />
            <button
              type="button"
              class="tk-t2 tk-lnk"
              onClick={() => {
                ui.myItems.value = false;
                t.goTo(i.board, i.card);
              }}
            >
              <b>{i.text}</b>
              <small class={ds}>
                {bb?.name ?? `บอร์ด ${i.board}`}
                {i.due ? ` · ครบ ${fmt(i.due)}` : ''}
              </small>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function BoardList() {
  useRev();
  const d = ui.dialog.value;
  const list = tk().boards.value;
  return (
    <>
      <div class="tk-bar">
        <b class="tk-ttl">บอร์ดงาน</b>
        <small>บอร์ดของคุณและบอร์ดที่เปิดให้ทั้งบ้านดู</small>
        <span class="tk-sp" />
        <SearchBox />
      </div>
      {d?.kind === 'new' && <NewBoard />}
      <div class="tk-row">
        <button
          type="button"
          class="tk-chip"
          aria-pressed={ui.myItems.value}
          onClick={() => (ui.myItems.value = !ui.myItems.value)}
        >
          รายการเช็กลิสต์ของฉัน
        </button>
      </div>
      {ui.myItems.value && <MyItems />}
      {list === null ? (
        <p class="tk-empty">กำลังโหลด…</p>
      ) : (
        <div class="tk-blist">
          {boards.value.map((b) => (
            <button
              key={b.id}
              type="button"
              class="tk-bcard"
              style={{ background: b.color }}
              onClick={() => (ui.board.value = b.id)}
            >
              <span>{b.name}</span>
              <small>
                {b.count} การ์ด · {b.nMembers} คน{b.role === null ? ' · ดูอย่างเดียว' : ''}
              </small>
            </button>
          ))}
          <button type="button" class="tk-bcard new" onClick={() => (ui.dialog.value = { kind: 'new' })}>
            + สร้างบอร์ดใหม่
          </button>
        </div>
      )}
    </>
  );
}

function Body({ open, onClose }: { open: boolean; onClose: () => void }) {
  useRev();
  const narrow = useNarrow();
  const t = tk();
  const bid = ui.board.value;
  const cid = ui.open.value;
  useEffect(() => {
    t.loadBoards();
  }, [t]);
  // open the board on screen (and close the one before), and the open card
  useEffect(() => {
    if (!bid) return;
    t.openBoard(n(bid));
    return () => t.closeBoard(n(bid));
  }, [t, bid]);
  useEffect(() => {
    if (!cid) return;
    t.openCard(n(cid));
    return () => t.closeCard();
  }, [t, cid]);
  // a board I just made or copied
  useEffect(
    () =>
      effect(() => {
        const id = t.created.value;
        if (id === null) return;
        t.created.value = null;
        ui.board.value = String(id);
      }),
    [t],
  );
  // a clicked bell notice asks for a board and a card
  useEffect(
    () =>
      effect(() => {
        const g = t.goto.value;
        if (!g) return;
        t.goto.value = null;
        ui.board.value = String(g.board);
        ui.open.value = String(g.card);
        ui.gq.value = '';
      }),
    [t],
  );
  useEffect(
    () =>
      effect(() => {
        const code = t.error.value;
        if (!code) return;
        t.error.value = null;
        say(ERRORS[code] ?? 'ทำรายการนี้ไม่ได้');
      }),
    [t],
  );
  const b = findBoard(bid);
  const k0 = b?.cards.find((x) => x.id === cid) ?? b?.templates.find((x) => x.id === cid);
  const k = k0 && withDetail(k0, t.detail.value);
  const onBoard = !ui.gq.value && !!b;
  return (
    <Modal
      panel
      open={open}
      onClose={onClose}
      icon="check"
      title="งาน"
      sub="บอร์ดงานของทีม"
      barStart={onBoard && b ? <BoardHead b={b} /> : undefined}
      barEnd={onBoard && b && !narrow ? <Tools b={b} /> : undefined}
    >
      <div class="tk">
        {ui.gq.value ? (
          <>
            <div class="tk-bar">
              <b class="tk-ttl">ค้นหา</b>
              <span class="tk-sp" />
              <SearchBox />
            </div>
            <Results />
          </>
        ) : b ? (
          <BoardView b={b} narrow={narrow} />
        ) : (
          <BoardList />
        )}
        {b && k && <CardDetail b={b} k={k} />}
        {ui.toast.value && (
          <p class="tk-toast" role="status">
            {ui.toast.value}
            <button type="button" class="icon-btn" aria-label="ปิดข้อความ" onClick={() => (ui.toast.value = '')}>
              <Icon name="close" />
            </button>
          </p>
        )}
      </div>
    </Modal>
  );
}

const ERRORS: Record<string, string> = {
  tk_not_found: 'ไม่พบรายการนี้ อาจถูกลบแล้ว',
  tk_not_allowed: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  tk_limit: 'ครบจำนวนที่กำหนดแล้ว',
  tk_bad_target: 'ปลายทางไม่ถูกต้อง',
  tk_not_member: 'ต้องเป็นสมาชิกของบอร์ดก่อน',
  tk_bad_field: 'ค่าของฟิลด์ไม่ถูกต้อง',
};

/** The task boards: a full-width panel like the board panel, on the house's own data. */
export function TaskBoards({
  open,
  onClose,
  house,
  members,
}: {
  open: boolean;
  onClose: () => void;
  house: HouseSession;
  members: { uid: string; name: string }[];
}) {
  bind(house.tasks.openStore(TaskStore), house.uid, members);
  return <Body open={open} onClose={onClose} />;
}
