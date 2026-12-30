import { focusNow, Icon } from '../common';
import {
  type Board,
  boards,
  colName,
  dueState,
  dueText,
  type Filter,
  filterCount,
  findBoard,
  hits,
  type Label,
  labelOf,
  ME,
  memberIds,
  NO_FILTER,
  nameOf,
  people,
  roster,
  tk,
  useRev,
  visible,
} from './data';
import { Av, Avs, Check, Lb, ui } from './parts';
import { hasQuery, OPERATOR_HELP, parseQuery, passes, sorter, toServer } from './query';

/* Finding cards: the filter of a board, and the search over every board I can see. */

const DUES = [
  ['late', 'เลยกำหนด'],
  ['day', 'ครบภายใน 24 ชั่วโมง'],
  ['week', 'ครบภายใน 7 วัน'],
  ['month', 'ครบภายใน 1 เดือน'],
  ['none', 'ไม่มีวันครบกำหนด'],
] as const;
const STATES = [
  ['', 'ทุกสถานะ'],
  ['open', 'ยังไม่เสร็จ'],
  ['done', 'ทำเสร็จแล้ว'],
] as const;
const ACTS = [
  ['', 'ทั้งหมด'],
  ['w1', 'มีความเคลื่อนไหวใน 1 สัปดาห์'],
  ['w2', 'ใน 2 สัปดาห์'],
  ['w4', 'ใน 4 สัปดาห์'],
  ['idle', 'ไม่ขยับเกิน 4 สัปดาห์'],
] as const;

/** The 6-category filter, for one board or (with the union of everyone and every label) for the global search. */
export function FilterPanel(p: { f: Filter; onChange: (f: Filter) => void; members: string[]; labels: Label[] }) {
  const { f, onChange, members, labels } = p;
  const set = (x: Partial<Filter>) => onChange({ ...f, ...x });
  const tog = (arr: string[], v: string, on: boolean) => (on ? [...arr, v] : arr.filter((x) => x !== v));
  return (
    <div class="tk-fpanel">
      <fieldset class="tk-fsec">
        <legend>คำค้น และคน</legend>
        <input
          class="tk-in"
          placeholder="คำในชื่อการ์ด ใส่หลายคำได้"
          aria-label="คำค้นในบอร์ด"
          data-first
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
        {DUES.map(([k, t]) => (
          <Check key={k} label={t} on={f.due.includes(k)} set={(v) => set({ due: tog(f.due, k, v) })} />
        ))}
        <hr />
        {STATES.map(([k, t]) => (
          <Check key={k} type="radio" name="tkst" label={t} on={f.status === k} set={() => set({ status: k })} />
        ))}
      </fieldset>
      <fieldset class="tk-fsec">
        <legend>ความเคลื่อนไหว และวิธีจับคู่</legend>
        {ACTS.map(([k, t]) => (
          <Check key={k} type="radio" name="tkact" label={t} on={f.act === k} set={() => set({ act: k })} />
        ))}
        <hr />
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

let searchTimer: ReturnType<typeof setTimeout> | undefined;
const world = () => ({ boards: boards.value, people: roster.value, me: ME });
/** Look for something in every board. Words and operators go to the server a moment after the last key. */
export function find(q: string) {
  ui.gq.value = q;
  clearTimeout(searchTimer);
  const p = parseQuery(q);
  if (!hasQuery(p)) return;
  const plan = toServer(p, world());
  searchTimer = setTimeout(() => tk().search(plan.q, plan.f, plan.sort, plan.dir), 250);
}
export function SearchBox({ focus }: { focus?: boolean }) {
  return (
    <label class="tk-search">
      <Icon name="search" />
      <input
        placeholder="ค้นการ์ด เช่น @ฉัน"
        title={OPERATOR_HELP.map(([a, b]) => `${a}  ${b}`).join('\n')}
        aria-label="ค้นทุกการ์ดทุกบอร์ด"
        // the box moved here from the board's bar while it was being typed in
        ref={focus ? focusNow : undefined}
        value={ui.gq.value}
        onInput={(e) => find(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !ui.gq.value) return;
          e.preventDefault();
          e.stopPropagation();
          leave();
        }}
      />
      {ui.gq.value && (
        <button type="button" class="tk-ib sm" aria-label="ล้างคำค้น" onClick={leave}>
          <Icon name="close" />
        </button>
      )}
    </label>
  );
}
function leave() {
  ui.gq.value = '';
  ui.sfOpen.value = false;
  ui.sf.value = { ...NO_FILTER };
  ui.sboard.value = '';
}

/** Global search labels are the union over boards, told apart by name and colour. */
const lbKey = (l: Label) => `${l.name}|${l.color}`;
function globalLabels(): Label[] {
  const seen = new Map<string, Label>();
  // of a board that is not open here, the labels on the cards found are known
  for (const bb of [...boards.value, ...hits().map((h) => h.bb)])
    for (const l of bb.labels) if (!seen.has(lbKey(l))) seen.set(lbKey(l), { ...l, id: lbKey(l) });
  return [...seen.values()];
}
/** The search filter as one board sees it: ticked label keys become that board's label ids. */
function forBoard(f: Filter, bb: Board, key: boolean): Filter {
  if (!key || !f.lbs.length) return f;
  const ids = bb.labels.filter((l) => f.lbs.includes(lbKey(l))).map((l) => l.id);
  return { ...f, lbs: ids.length ? ids : ['-none-'] };
}

function SearchFilter() {
  const picked = findBoard(ui.sboard.value);
  const one = picked && (hits().find((h) => h.bb.id === picked.id)?.bb ?? picked);
  const members = one?.loaded ? memberIds(one) : people();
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

/** Ready-made searches, for those who do not know the operators. */
const READY = [
  ['งานของฉันที่ยังไม่เสร็จ', '@ฉัน is:open sort:due'],
  ['เลยกำหนดแล้ว', 'due:late is:open'],
  ['ครบใน 7 วัน', 'due:week is:open sort:due'],
  ['ยังไม่มีคนรับ', '-has:who is:open'],
] as const;

export function Results() {
  useRev();
  const n = filterCount(ui.sf.value) + (ui.sboard.value ? 1 : 0);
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
      <div class="tk-row tk-ready">
        {READY.map(([t, q]) => (
          <button key={q} type="button" class="tk-chip sm" aria-pressed={ui.gq.value === q} onClick={() => find(q)}>
            {t}
          </button>
        ))}
      </div>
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
            <Icon name="sliders" /> ตัวกรอง{n ? ` · ${n}` : ''}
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
          <button type="button" class="tk-chip" onClick={leave}>
            ปิดผลค้นหา
          </button>
        </span>
      </div>
      {ui.sfOpen.value && <SearchFilter />}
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
            </small>
          </span>
          <span class="tk-row">
            {c.lbs.map((id) => {
              const l = labelOf(bb, id);
              return l && <Lb key={id} name={l.name} color={l.color} />;
            })}
            {c.due && <span class={`tk-m due ${dueState(c)}`}>{dueText(c.due, c.dueTime)}</span>}
            <Avs names={c.who} max={4} />
          </span>
        </button>
      ))}
    </div>
  );
}
