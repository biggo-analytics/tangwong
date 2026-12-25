import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { Icon, Modal } from '../common';
import '../../styles/tasks.css';
import { CardDetail, FieldInput, fieldText } from './CardDetail';
import {
  archived,
  type Board,
  blank,
  boards,
  type Card,
  clone,
  colName,
  dueState,
  type Field,
  type Filter,
  filterCount,
  findBoard,
  fmt,
  isMine,
  labelOf,
  log,
  ME,
  NO_FILTER,
  newBoard,
  nextItem,
  OPS,
  PEOPLE,
  placeCard,
  search,
  storage,
  touch,
  uid,
  useRev,
  visible,
} from './data';
import { Av, Avs, Check, Drop, Inline, Lb, PickList, Sheet, StorageBar, say, ui } from './parts';

let dragCard: string | null = null;
let dragCol: string | null = null;
const over = signal<{ col: string; id: string | null; after: boolean } | null>(null);

/** A card as it sits in a column: cover, labels, done circle, due badge, icons, the soonest checklist item, avatars. */
function CardFront({ b, k }: { b: Board; k: Card }) {
  useRev(); // a component that reads signals skips a redraw when its props are the same objects
  const ds = dueState(k);
  const done = k.ck.filter((x) => x.d).length;
  const next = nextItem(k);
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
          draggable
          style={{ background: k.cover.type === 'img' ? `center/cover url("${k.cover.val}")` : k.cover.val }}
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
        draggable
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
          if (!dragCard) return;
          e.preventDefault();
          e.stopPropagation();
          placeCard(b, dragCard, k.col, k.id, !!over.value?.after);
          dragCard = null;
          over.value = null;
        }}
      >
        {k.cover &&
          (k.cover.type === 'img' ? (
            <img class="tk-cov" src={k.cover.val} alt="" />
          ) : (
            <span class="tk-covc" style={{ background: k.cover.val }} />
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
            onClick={() => {
              k.done = !k.done;
              log(k, k.done ? 'ทำเครื่องหมายว่าเสร็จ' : 'เปิดงานใหม่');
              touch();
            }}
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
        {next && (
          <span class={`tk-next due ${dueState({ due: next.due ?? '', done: false })}`}>
            <Icon name="check" /> {next.t} · {next.who ? `${next.who} · ` : ''}
            {next.due ? fmt(next.due) : ''}
          </span>
        )}
        <span class="tk-meta">
          {k.due && (
            <span class={`tk-m due ${ds}`}>
              <Icon name="calendar" />
              {fmt(k.due)}
            </span>
          )}
          {k.desc && <Icon name="note" />}
          {k.ck.length > 0 && (
            <span class={`tk-m${done === k.ck.length ? ' ok' : ''}`}>
              <Icon name="check" />
              {done}/{k.ck.length}
            </span>
          )}
          {k.com.length > 0 && (
            <span class="tk-m">
              <Icon name="chat" />
              {k.com.length}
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
    <Sheet title="สร้างจากเทมเพลต" onClose={close}>
      {b.templates.length ? (
        <div class="tk-plist">
          {b.templates.map((t) => (
            <button
              key={t.id}
              type="button"
              class="tk-pitem tk-pmain"
              onClick={() => {
                const c = clone(t);
                c.id = uid('k');
                c.col = col;
                c.created = Date.now();
                c.active = Date.now();
                c.log = [[ME, `สร้างจากเทมเพลต "${t.title}"`, 'เมื่อกี้']];
                b.cards.push(c);
                close();
                touch();
              }}
            >
              <span class="tk-t2">
                {t.title}
                <small>
                  {t.ck.length ? `เช็กลิสต์ ${t.ck.length} ข้อ · ` : ''}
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
        if (dragCol) {
          const from = b.cols.findIndex((x) => x.id === dragCol);
          const m = b.cols.splice(from, 1)[0];
          if (m) b.cols.splice(b.cols.indexOf(c) + (from < b.cols.indexOf(c) ? 1 : 0), 0, m);
          dragCol = null;
          touch();
        } else if (dragCard) {
          placeCard(b, dragCard, c.id, null, true);
          dragCard = null;
          over.value = null;
        }
      }}
    >
      <h4 draggable onDragStart={() => (dragCol = c.id)} title="ลากหัวคอลัมน์เพื่อย้ายคอลัมน์">
        <span class="tk-grip" aria-hidden="true">
          ⋮⋮
        </span>
        <Inline
          id={`col:${c.id}`}
          value={c.name}
          onSave={(v) => {
            c.name = v;
            touch();
          }}
        />
        <small>{list.length}</small>
        <span class="tk-sp" />
        <button
          type="button"
          class="icon-btn"
          aria-label={`เมนูคอลัมน์ ${c.name}`}
          onClick={() => (ui.dialog.value = { kind: 'col', col: c.id })}
        >
          <Icon name="more" />
        </button>
      </h4>
      {!c.collapsed && (
        <>
          {shown.map((k) => (
            <CardFront key={k.id} b={b} k={k} />
          ))}
          {list.length > 0 && !shown.length && <p class="tk-hint">ซ่อนตามตัวกรอง {list.length} ใบ</p>}
          {adding !== null ? (
            <form
              class="tk-addform"
              onSubmit={(e) => {
                e.preventDefault();
                if (adding.trim()) b.cards.push(blank(c.id, adding.trim()));
                setAdding(null);
                touch();
              }}
            >
              <input
                class="tk-in"
                ref={(el) => el?.focus()}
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
            <div class="tk-addrow">
              <button type="button" class="tk-add" onClick={() => setAdding('')}>
                + เพิ่มการ์ด
              </button>
              <button type="button" class="tk-add" aria-expanded={tpl} onClick={() => setTpl(!tpl)}>
                สร้างจากเทมเพลต
              </button>
            </div>
          )}
          {tpl && <TemplateMenu b={b} col={c.id} close={() => setTpl(false)} />}
        </>
      )}
    </section>
  );
}

function FilterPanel({ b }: { b: Board }) {
  const f = ui.f.value;
  const set = (p: Partial<Filter>) => (ui.f.value = { ...f, ...p });
  const tog = (arr: string[], v: string, on: boolean) => (on ? [...arr, v] : arr.filter((x) => x !== v));
  return (
    <div class="tk-fpanel">
      <fieldset class="tk-fsec">
        <legend>คำค้น และคน</legend>
        <input
          class="tk-in"
          placeholder="คำในชื่อหรือรายละเอียด ใส่หลายคำได้"
          aria-label="คำค้นในบอร์ด"
          value={f.q}
          onInput={(e) => set({ q: e.currentTarget.value })}
        />
        <Check label="ไม่มีคนรับผิดชอบ" on={f.noWho} set={(v) => set({ noWho: v })} />
        {b.members.map((m) => (
          <Check
            key={m}
            label={
              <>
                <Av name={m} size="sm" /> {m}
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
        {b.labels.map((l) => (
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

function Results() {
  const hits = search(ui.gq.value.trim());
  return (
    <div class="tk-gres">
      <div class="tk-row tk-between">
        <b>ผลค้นหา {hits.length} การ์ด จากทุกบอร์ดที่คุณอยู่</b>
        <button type="button" class="tk-chip" onClick={() => (ui.gq.value = '')}>
          ปิดผลค้นหา
        </button>
      </div>
      <div class="tk-row">
        {OPS.map(([o, t]) => (
          <button
            key={o}
            type="button"
            class="tk-chip sm"
            title={t}
            onClick={() => (ui.gq.value = `${ui.gq.value} ${o}`.trim())}
          >
            {o} <small>{t}</small>
          </button>
        ))}
      </div>
      {!hits.length && <p class="tk-empty">ไม่พบการ์ด ลองคำอื่น หรือเอาบางเงื่อนไขออก</p>}
      {hits.map(({ bb, c, arch }) => (
        <button
          key={c.id}
          type="button"
          class="tk-gitem"
          onClick={() => {
            ui.board.value = bb.id;
            ui.gq.value = '';
            if (arch) ui.dialog.value = { kind: 'archive' };
            else ui.open.value = c.id;
          }}
        >
          <span class={`tk-cbx${c.done ? ' on' : ''}`}>{c.done && <Icon name="check" />}</span>
          <span class="tk-t2">
            <b>{c.title}</b>
            <small>
              {bb.name} · {colName(bb, c.col)}
              {arch ? ' · ในคลัง' : ''}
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

function MyItems({ b }: { b: Board }) {
  const items = b.cards.flatMap((k) => k.ck.map((it) => ({ k, it })).filter(({ it }) => !it.d && it.who === ME));
  if (!items.length) return null;
  return (
    <div class="tk-mine">
      <b>รายการเช็กลิสต์ที่มอบให้คุณ {items.length}</b>
      {items
        .sort((a, c) => (a.it.due ?? '9999').localeCompare(c.it.due ?? '9999'))
        .map(({ k, it }) => (
          <button key={`${k.id}${it.t}`} type="button" class="tk-gitem" onClick={() => (ui.open.value = k.id)}>
            <span class="tk-cbx" />
            <span class="tk-t2">
              <b>{it.t}</b>
              <small>
                {k.title} · {colName(b, k.col)}
              </small>
            </span>
            {it.due && <span class={`tk-m due ${dueState({ due: it.due, done: false })}`}>{fmt(it.due)}</span>}
          </button>
        ))}
    </div>
  );
}

type SortKey = 'title' | 'col' | 'due' | 'created';
/** The table view: a row per card, every cell edited in place; sort by a header, the same filter applies. */
function TableView({ b, f }: { b: Board; f: Filter }) {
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
              : String(x.created);
      const c =
        sort.key === 'title'
          ? y.title
          : sort.key === 'col'
            ? String(b.cols.findIndex((c2) => c2.id === y.col)).padStart(3, '0')
            : sort.key === 'due'
              ? y.due || '9999'
              : String(y.created);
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
                  onClick={() => {
                    k.done = !k.done;
                    log(k, k.done ? 'ทำเครื่องหมายว่าเสร็จ' : 'เปิดงานใหม่');
                    touch();
                  }}
                >
                  {k.done && <Icon name="check" />}
                </button>
              </td>
              <td class="tk-tname">
                <Inline
                  id={`row:${k.id}`}
                  value={k.title}
                  onSave={(v) => {
                    log(k, `เปลี่ยนชื่อเป็น "${v}"`);
                    k.title = v;
                    touch();
                  }}
                />
                <button type="button" class="tk-lnk" onClick={() => (ui.open.value = k.id)}>
                  เปิด
                </button>
              </td>
              <td>
                <select
                  class="tk-in sm"
                  aria-label="คอลัมน์"
                  value={k.col}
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
                  {b.members.map((m) => (
                    <Check
                      key={m}
                      label={
                        <>
                          <Av name={m} size="sm" /> {m}
                        </>
                      }
                      on={k.who.includes(m)}
                      set={(v) => {
                        k.who = v ? [...k.who, m] : k.who.filter((w) => w !== m);
                        log(k, `มอบหมายให้ ${m}`);
                        touch();
                      }}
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
                      set={(v) => {
                        k.lbs = v ? [...k.lbs, l.id] : k.lbs.filter((x) => x !== l.id);
                        touch();
                      }}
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
                  onChange={(e) => {
                    k.due = e.currentTarget.value;
                    log(k, `ตั้งวันครบกำหนด ${k.due ? fmt(k.due) : '-'}`);
                    touch();
                  }}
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
  return (
    <Sheet
      title={`ฟิลด์ของบอร์ด ${b.name}`}
      onClose={close}
      foot={
        <button type="button" class="btn sm primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      {b.fields.map((f) => (
        <div key={f.id} class="tk-frow">
          <input
            class="tk-in"
            aria-label="ชื่อฟิลด์"
            value={f.name}
            onInput={(e) => {
              f.name = e.currentTarget.value;
              touch();
            }}
          />
          <select
            class="tk-in sm"
            aria-label="ชนิดฟิลด์"
            value={f.type}
            onChange={(e) => {
              f.type = e.currentTarget.value as Field['type'];
              touch();
            }}
          >
            <option value="text">ข้อความ</option>
            <option value="number">ตัวเลข</option>
            <option value="date">วันที่</option>
            <option value="check">ช่องติ๊ก</option>
            <option value="drop">ตัวเลือก</option>
          </select>
          {f.type === 'drop' && (
            <input
              class="tk-in"
              aria-label="ตัวเลือก คั่นด้วยจุลภาค"
              placeholder="ตัวเลือก คั่นด้วย ,"
              value={f.opts.join(', ')}
              onChange={(e) => {
                f.opts = e.currentTarget.value
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean);
                touch();
              }}
            />
          )}
          <Check
            label="โชว์หน้าการ์ด"
            on={f.front}
            set={(v) => {
              f.front = v;
              touch();
            }}
          />
          <button
            type="button"
            class="tk-lnk"
            onClick={() => {
              b.fields = b.fields.filter((x) => x !== f);
              touch();
            }}
          >
            ลบ
          </button>
        </div>
      ))}
      <button
        type="button"
        class="btn sm"
        onClick={() => {
          b.fields.push({ id: uid('f'), name: 'ฟิลด์ใหม่', type: 'text', opts: [], front: false });
          touch();
        }}
      >
        + เพิ่มฟิลด์
      </button>
      <p class="tk-hint">ฟิลด์เป็นของทั้งบอร์ด ทุกการ์ดกรอกได้ที่หลังการ์ดและในมุมมองตาราง ติ๊ก "โชว์หน้าการ์ด" เพื่อให้เห็นในคอลัมน์</p>
    </Sheet>
  );
}

function ColMenu({ b, c }: { b: Board; c: Board['cols'][number] }) {
  const close = () => (ui.dialog.value = null);
  const list = b.cards.filter((k) => k.col === c.id);
  const [confirm, setConfirm] = useState(false);
  const sortBy = (fn: (a: Card, z: Card) => number, t: string) => {
    const rest = b.cards.filter((k) => k.col !== c.id);
    b.cards = [...rest, ...list.sort(fn)];
    say(`เรียงตาม${t}แล้ว`);
    close();
    touch();
  };
  return (
    <Sheet title={`คอลัมน์ ${c.name}`} onClose={close}>
      <div class="tk-mlist">
        <button
          type="button"
          onClick={() => {
            close();
            ui.editing.value = `col:${c.id}`;
          }}
        >
          เปลี่ยนชื่อ
        </button>
        <button type="button" onClick={() => sortBy((a, z) => a.title.localeCompare(z.title, 'th'), 'ชื่อ')}>
          เรียงตามชื่อ ก–ฮ
        </button>
        <button
          type="button"
          onClick={() => sortBy((a, z) => (a.due || '9999').localeCompare(z.due || '9999'), 'วันครบกำหนด')}
        >
          เรียงตามวันครบกำหนด
        </button>
        <button type="button" onClick={() => sortBy((a, z) => z.created - a.created, 'วันที่สร้าง')}>
          เรียงตามวันที่สร้าง (ใหม่สุดก่อน)
        </button>
        <button
          type="button"
          onClick={() => {
            c.collapsed = !c.collapsed;
            close();
            touch();
          }}
        >
          {c.collapsed ? 'ขยายคอลัมน์' : 'ย่อคอลัมน์'}
        </button>
        <button
          type="button"
          onClick={() => {
            const id = uid('c');
            b.cols.splice(b.cols.indexOf(c) + 1, 0, { id, name: `${c.name} (สำเนา)` });
            for (const k of list) b.cards.push({ ...clone(k), id: uid('k'), col: id });
            close();
            touch();
          }}
        >
          คัดลอกคอลัมน์
        </button>
        <button type="button" onClick={() => setConfirm(true)}>
          เก็บการ์ดทั้งหมดเข้าคลัง
        </button>
        <button
          type="button"
          onClick={() => {
            if (list.length) return say('ย้ายหรือเก็บการ์ดออกก่อนจึงลบคอลัมน์ได้');
            b.cols = b.cols.filter((x) => x !== c);
            close();
            touch();
          }}
        >
          ลบคอลัมน์
        </button>
      </div>
      {confirm && (
        <div class="tk-confirm" role="alert">
          เก็บการ์ด {list.length} ใบเข้าคลัง?
          <button
            type="button"
            class="btn sm primary"
            onClick={() => {
              for (const k of list) archived.push({ b: b.id, k });
              b.cards = b.cards.filter((k) => k.col !== c.id);
              close();
              touch();
            }}
          >
            เก็บ
          </button>
          <button type="button" class="btn sm" onClick={() => setConfirm(false)}>
            ยกเลิก
          </button>
        </div>
      )}
      <label class="tk-field">
        ย้ายการ์ดทั้งหมดไป
        <select
          class="tk-in"
          value=""
          onChange={(e) => {
            const to = e.currentTarget.value;
            if (!to) return;
            for (const k of list) {
              k.col = to;
              log(k, 'ย้ายทั้งคอลัมน์');
            }
            close();
            touch();
          }}
        >
          <option value="">เลือกคอลัมน์…</option>
          {b.cols
            .filter((x) => x !== c)
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
        </select>
      </label>
      <p class="tk-hint">ลากที่หัวคอลัมน์ (⋮⋮) เพื่อย้ายคอลัมน์ซ้ายขวา</p>
    </Sheet>
  );
}

function ArchiveBox({ b }: { b: Board }) {
  const list = archived.filter((a) => a.b === b.id);
  const close = () => (ui.dialog.value = null);
  return (
    <Sheet
      title={`คลังของบอร์ด ${b.name}`}
      onClose={close}
      foot={
        <button type="button" class="btn sm primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      {list.length ? (
        <div class="tk-plist">
          {list.map((a) => (
            <div key={a.k.id} class="tk-pitem">
              <span class="tk-t2">{a.k.title}</span>
              <button
                type="button"
                class="tk-lnk"
                onClick={() => {
                  b.cards.push(a.k);
                  archived.splice(archived.indexOf(a), 1);
                  log(a.k, 'นำกลับจากคลัง');
                  touch();
                }}
              >
                นำกลับ
              </button>
              <button
                type="button"
                class="tk-lnk"
                onClick={() => {
                  archived.splice(archived.indexOf(a), 1);
                  touch();
                }}
              >
                ลบถาวร
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p class="tk-empty">ยังไม่มีการ์ดในคลัง</p>
      )}
      <p class="tk-hint">การ์ดในคลังไม่หาย ค้นได้ด้วย is:archived ลบถาวรได้จากที่นี่เท่านั้น</p>
    </Sheet>
  );
}

function MembersBox({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  return (
    <Sheet
      title={`คนในบอร์ด ${b.name}`}
      onClose={close}
      foot={
        <button type="button" class="btn sm primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      <PickList
        items={[...PEOPLE]}
        label={(m) => m}
        on={(m) => b.members.includes(m)}
        lead={(m) => <Av name={m} />}
        tail={(m) => <small>{m === ME ? 'ผู้ดูแลบอร์ด' : b.members.includes(m) ? 'สมาชิก' : ''}</small>}
        placeholder="ค้นหาคนในบ้าน"
        onPick={(m) => {
          if (m === ME) return;
          b.members = b.members.includes(m) ? b.members.filter((x) => x !== m) : [...b.members, m];
          touch();
        }}
      />
      <p class="tk-hint">สมาชิก: เพิ่ม แก้ ย้ายการ์ด · ผู้ดูแลบอร์ด: แก้คอลัมน์ ป้าย เชิญคน ลบบอร์ด คนที่ไม่อยู่ในบอร์ดจะไม่เห็นบอร์ดนี้</p>
    </Sheet>
  );
}

function BoardSettings({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  return (
    <Sheet
      title={`ตั้งค่าบอร์ด ${b.name}`}
      onClose={close}
      foot={
        <button type="button" class="btn sm primary" onClick={close}>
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
          onClick={() => {
            b.templates.length ? undefined : undefined;
            say(`มีเทมเพลตการ์ด ${b.templates.length} ใบ เปิดการ์ดแล้วกด "ทำเป็นเทมเพลต" เพื่อเพิ่ม`);
          }}
        >
          เทมเพลตการ์ด ({b.templates.length})
        </button>
      </div>
      <h6>ที่เก็บไฟล์ของบ้าน</h6>
      <StorageBar admin />
      <div class="tk-row">
        <small>ลองดูตอนเต็ม:</small>
        <button
          type="button"
          class="tk-chip sm"
          onClick={() => {
            storage.value = { ...storage.value, usedMB: 1900 };
          }}
        >
          บ้านใกล้เต็ม 93%
        </button>
        <button
          type="button"
          class="tk-chip sm"
          onClick={() => {
            storage.value = { ...storage.value, usedMB: 2040 };
          }}
        >
          บ้านเต็ม
        </button>
        <button
          type="button"
          class="tk-chip sm"
          onClick={() => {
            storage.value = { ...storage.value, globalMB: 7300 };
          }}
        >
          ระบบ 70%
        </button>
        <button
          type="button"
          class="tk-chip sm"
          onClick={() => {
            storage.value = { ...storage.value, globalMB: 9300 };
          }}
        >
          ระบบ 90%
        </button>
        <button
          type="button"
          class="tk-chip sm"
          onClick={() => {
            storage.value = { ...storage.value, globalMB: 9800 };
          }}
        >
          ระบบหยุดรับ
        </button>
        <button
          type="button"
          class="tk-chip sm"
          onClick={() => {
            storage.value = { usedMB: 410, globalMB: 3174 };
          }}
        >
          คืนค่า
        </button>
      </div>
    </Sheet>
  );
}

function NewBoard() {
  const [name, setName] = useState('');
  const [tpl, setTpl] = useState('s0');
  const [vis, setVis] = useState<Board['vis']>('members');
  const [members, setMembers] = useState<string[]>([ME]);
  const close = () => (ui.dialog.value = null);
  return (
    <Sheet
      title="สร้างบอร์ดใหม่"
      onClose={close}
      foot={
        <>
          <button type="button" class="btn sm" onClick={close}>
            ยกเลิก
          </button>
          <button
            type="button"
            class="btn sm primary"
            disabled={!name.trim()}
            onClick={() => {
              const nb = newBoard(name.trim(), members, tpl, vis);
              ui.board.value = nb.id;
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
          {boards.value.map((x) => (
            <option key={x.id} value={x.id}>
              เทมเพลต: โครงของบอร์ด {x.name} (คอลัมน์ ป้าย ฟิลด์ การ์ดเทมเพลต)
            </option>
          ))}
        </select>
      </label>
      <h6>คนในบอร์ด ({members.length})</h6>
      <PickList
        items={[...PEOPLE]}
        label={(m) => m}
        on={(m) => members.includes(m)}
        lead={(m) => <Av name={m} />}
        placeholder="ค้นหาคนในบ้าน"
        onPick={(m) => m !== ME && setMembers(members.includes(m) ? members.filter((x) => x !== m) : [...members, m])}
      />
      <label class="tk-field">
        ใครเห็นบอร์ด
        <select class="tk-in" value={vis} onChange={(e) => setVis(e.currentTarget.value as Board['vis'])}>
          <option value="members">เฉพาะคนในบอร์ด</option>
          <option value="house">ทุกคนในบ้านเห็น แก้ได้เฉพาะคนในบอร์ด</option>
        </select>
      </label>
    </Sheet>
  );
}

function BoardView({ b }: { b: Board }) {
  useRev(); // a component that reads signals skips a redraw when its props are the same objects
  const f = ui.f.value;
  const n = filterCount(f);
  const mine = f.who.length === 1 && f.who[0] === ME;
  const arch = archived.filter((a) => a.b === b.id).length;
  const d = ui.dialog.value;
  const setView = (view: Board['view']) => {
    b.view = view;
    touch();
  };
  return (
    <>
      <div class="tk-bar">
        <button type="button" class="tk-chip" onClick={() => (ui.board.value = null)}>
          ‹ บอร์ดทั้งหมด
        </button>
        <Inline
          id="board"
          tag="b"
          class="tk-ttl"
          value={b.name}
          onSave={(v) => {
            b.name = v;
            touch();
          }}
        />
        <Avs names={b.members} />
        <button type="button" class="tk-chip" onClick={() => (ui.dialog.value = { kind: 'members' })}>
          <Icon name="userplus" /> เชิญคน
        </button>
        <fieldset class="tk-seg" aria-label="มุมมอง">
          <button type="button" aria-pressed={b.view === 'board'} onClick={() => setView('board')}>
            <Icon name="grid" /> บอร์ด
          </button>
          <button type="button" aria-pressed={b.view === 'table'} onClick={() => setView('table')}>
            <Icon name="list" /> ตาราง
          </button>
        </fieldset>
        <span class="tk-sp" />
        <SearchBox />
        <button type="button" class="tk-chip" onClick={() => (ui.dialog.value = { kind: 'archive' })}>
          คลัง{arch ? ` · ${arch}` : ''}
        </button>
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
          class={`tk-chip${n ? ' hot' : ''}`}
          aria-pressed={ui.filterOpen.value}
          onClick={() => (ui.filterOpen.value = !ui.filterOpen.value)}
        >
          <Icon name="list" /> ตัวกรอง{n ? ` · ${n}` : ''}
        </button>
        {n > 0 && (
          <button type="button" class="tk-chip" onClick={() => (ui.f.value = { ...NO_FILTER, mode: f.mode })}>
            ล้างตัวกรอง
          </button>
        )}
        <button
          type="button"
          class="icon-btn"
          aria-label="ตั้งค่าบอร์ด"
          onClick={() => (ui.dialog.value = { kind: 'tpl' })}
        >
          <Icon name="cog" />
        </button>
      </div>
      {d?.kind === 'new' && <NewBoard />}
      {d?.kind === 'members' && <MembersBox b={b} />}
      {d?.kind === 'archive' && <ArchiveBox b={b} />}
      {d?.kind === 'fields' && <FieldEditor b={b} />}
      {d?.kind === 'tpl' && <BoardSettings b={b} />}
      {d?.kind === 'col' && b.cols.find((c) => c.id === d.col) && (
        <ColMenu b={b} c={b.cols.find((c) => c.id === d.col) as Board['cols'][number]} />
      )}
      {ui.filterOpen.value && <FilterPanel b={b} />}
      {n > 0 && (
        <p class="tk-hint">
          แสดง {b.cards.filter((k) => visible(k, f)).length} จาก {b.cards.length} การ์ด · ตัวกรองยังอยู่จนกว่าจะกดล้าง
        </p>
      )}
      {mine && <MyItems b={b} />}
      {b.view === 'table' ? (
        <TableView b={b} f={f} />
      ) : (
        <div class="tk-cols">
          {b.cols.map((c) => (
            <Column key={c.id} b={b} c={c} f={f} />
          ))}
          <button
            type="button"
            class="tk-newcol"
            onClick={() => {
              b.cols.push({ id: uid('c'), name: 'คอลัมน์ใหม่' });
              ui.editing.value = `col:${b.cols.at(-1)?.id}`;
              touch();
            }}
          >
            + เพิ่มคอลัมน์
          </button>
        </div>
      )}
    </>
  );
}

function SearchBox() {
  return (
    <label class="tk-search">
      <Icon name="search" />
      <input
        placeholder="ค้นทุกการ์ดทุกบอร์ด เช่น @มด due:week"
        aria-label="ค้นทุกการ์ดทุกบอร์ด"
        value={ui.gq.value}
        onInput={(e) => (ui.gq.value = e.currentTarget.value)}
      />
    </label>
  );
}

function BoardList() {
  const d = ui.dialog.value;
  return (
    <>
      <div class="tk-bar">
        <b class="tk-ttl">บอร์ดงาน</b>
        <small>เห็นเฉพาะบอร์ดที่คุณเป็นสมาชิก</small>
        <span class="tk-sp" />
        <SearchBox />
      </div>
      {d?.kind === 'new' && <NewBoard />}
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
              {b.cards.length} การ์ด · {b.members.length} คน
            </small>
          </button>
        ))}
        <button type="button" class="tk-bcard new" onClick={() => (ui.dialog.value = { kind: 'new' })}>
          + สร้างบอร์ดใหม่
        </button>
      </div>
    </>
  );
}

function Body() {
  useRev();
  const b = findBoard(ui.board.value);
  const k = b?.cards.find((x) => x.id === ui.open.value);
  return (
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
        <BoardView b={b} />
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
  );
}

/** The task boards PREVIEW: a full-width panel like the board panel, all on fake in-memory data. */
export function TaskBoards({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} icon="check" title="งาน" sub="บอร์ดงานของทีม ตัวอย่างหน้าตา ข้อมูลในหน้านี้เป็นข้อมูลจำลอง">
      <Body />
    </Modal>
  );
}
