import { thaiDay } from '@tangwong/meeting';
import { DEFAULT_LOOK, type Member, TK_STAGES, TK_TITLE_MAX, type TkStage } from '@tangwong/protocol';
import {
  listFor,
  MEET_OPS,
  MEET_TEXT_MAX,
  type MeetChoice,
  type MeetMode,
  type MeetOp,
  type MeetPlan,
  type MeetPlanInfo,
  type MeetPlanItem,
  type MeetPlanRequest,
  type MeetWhy,
} from '@tangwong/protocol/meet-plan';
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ApiError, api } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { clock, storeGet, storeSet } from '../lib/util';
import { ensurePerson } from '../world/people';
import { ConfirmButton, Icon, Modal, Portrait } from './common';
import { DatePick, Pick } from './LeaveKit';
import { heardAt, planError } from './MeetPlan';
import '../styles/meet-plan-dialog.css';

// What a meeting means for the task board (ADR 0051): the window to check a plan, put it on the board and take it
// back, and the window that links a meeting room to a board. Both load when they are first opened.

const KIND: Record<MeetOp, { text: string; icon: string }> = {
  new: { text: 'งานใหม่', icon: 'plus' },
  done: { text: 'เสร็จแล้ว', icon: 'check' },
  progress: { text: 'คืบหน้า', icon: 'chev' },
  blocked: { text: 'ติดปัญหา', icon: 'flag' },
  help: { text: 'มีคนช่วยเพิ่ม', icon: 'userplus' },
  due: { text: 'เปลี่ยนกำหนด', icon: 'calendar' },
  assign: { text: 'เปลี่ยนคนทำ', icon: 'swap' },
  reopen: { text: 'กลับมาทำต่อ', icon: 'restart' },
  cancel: { text: 'เก็บการ์ด', icon: 'folder' },
};
const WHY: Record<MeetWhy, string> = {
  unsure: 'ผู้ช่วยไม่แน่ใจ',
  who: 'ไม่แน่ใจว่าใครทำ',
  nobody: 'ยังไม่มีคนรับ',
  member: 'คนทำยังไม่อยู่ในบอร์ด',
  card: 'อาจหมายถึงการ์ดอื่น',
  similar: 'มีการ์ดคล้ายกันอยู่แล้ว',
  due: 'วันที่ไม่แน่ชัด',
  open: 'ถามไว้ แต่ยังไม่มีคนตอบ',
  other: 'คนอื่นเป็นคนพูด',
  conflict: 'ในประชุมพูดไว้สองแบบ',
  number: 'มีตัวเลขที่ไม่ได้ยินในประชุม',
  finished: 'เสร็จไปแล้ว และยังไม่มีการ์ด',
  cancel: 'ผู้ช่วยไม่เก็บการ์ดเอง',
};
/** Reasons a person settles by choosing somebody, a card or a day. */
const FIX: MeetWhy[] = ['who', 'nobody', 'member', 'card', 'due'];
/** Changes that say who does the work. */
const TAKES: MeetOp[] = ['new', 'assign', 'help'];

type Edit = Omit<MeetChoice, 'n' | 'on'>;
type Tab = 'open' | 'on' | 'off';
const TABS: [Tab, string][] = [
  ['open', 'รอตรวจ'],
  ['on', 'ลงบอร์ดแล้ว'],
  ['off', 'ไม่ลงบอร์ด'],
];
const tabOf = (i: MeetPlanItem): Tab => (i.state === 'undone' ? 'off' : i.state);

/** A line with what the person changed in it, as the server will take it. */
export function edited(i: MeetPlanItem, e: Edit | undefined, plan: Pick<MeetPlan, 'cards'>): MeetPlanItem {
  if (!e) return i;
  const { card, ...rest } = e;
  const line: MeetPlanItem = { ...i, ...rest };
  if (!card || card === i.card) return line;
  if (i.op === 'new') {
    line.op = line.who.length ? 'assign' : line.due ? 'due' : 'progress';
    if (!e.stage) delete line.stage;
  }
  line.card = card;
  line.title = plan.cards.find((c) => c.id === card)?.title ?? i.title;
  delete line.from;
  return line;
}

/** Lines under the person they belong to: mine first, the ones nobody took last. */
export function byPerson(items: MeetPlanItem[], self: string): [string, MeetPlanItem[]][] {
  const groups = new Map<string, MeetPlanItem[]>();
  for (const i of items) {
    const uid = i.op === 'new' || i.op === 'assign' ? (i.who[0] ?? '') : i.uid;
    groups.set(uid, [...(groups.get(uid) ?? []), i]);
  }
  const rank = (uid: string) => (uid === self ? 0 : uid ? 1 : 2);
  return [...groups].sort(([a], [b]) => rank(a) - rank(b));
}

/** What a person chose and put right but has not sent: closing the window loses none of it. */
interface Draft {
  picks: Record<number, boolean>;
  edits: Record<number, Edit>;
}
const drafts = new Map<string, Draft>();
const FRESH: Draft = { picks: {}, edits: {} };

const app = () => document.getElementById('app') ?? document.body;

export function MeetPlanDialog(props: {
  house: HouseSession;
  plan: number;
  members: Member[];
  onOpenCard: (board: number, card: number) => void;
  onClose: () => void;
}) {
  return createPortal(<PlanWindow key={props.plan} {...props} />, app());
}

function PlanWindow({
  house,
  plan: id,
  members,
  onOpenCard,
  onClose,
}: {
  house: HouseSession;
  plan: number;
  members: Member[];
  onOpenCard: (board: number, card: number) => void;
  onClose: () => void;
}) {
  const [plan, setPlan] = useState<MeetPlan | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const own = `${house.id}:${id}`;
  const [{ picks, edits }, setDraft] = useState(() => drafts.get(own) ?? FRESH);
  const draft = (next: Draft) => {
    if (next === FRESH) drafts.delete(own);
    else drafts.set(own, next);
    setDraft(next);
  };
  /** What the last press here did, said once above the list. */
  const [did, setDid] = useState<{ tab: Tab; text: string } | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  const planned = house.meetPlanned.value;
  const turn = !plan || planned?.zone === plan.room ? planned?.n : undefined;
  const online = house.status.value === 'open';

  useEffect(() => {
    // the answer to a press here already holds what the house is telling everybody about
    if (!online || sending.current) return;
    let live = true;
    api.meetPlan(house.id, { action: 'get', plan: id }).then(
      (p) => {
        if (!live) return;
        setPlan(p);
        setError('');
      },
      (e) => {
        // a plan that is on the screen stays there: only reading it again failed
        if (live && !plan) setError(planError(e));
      },
    );
    return () => {
      live = false;
    };
  }, [house, id, online, turn]);

  const nameOf = (uid: string) =>
    members.find((m) => m.uid === uid)?.name ??
    house.roster.value.find((p) => p.uid === uid)?.name ??
    plan?.members.find((m) => m.uid === uid)?.name ??
    'คนที่ออกไปแล้ว';
  const pid = (uid: string) =>
    ensurePerson(
      uid,
      nameOf(uid),
      house.roster.value.find((p) => p.uid === uid)?.look ?? members.find((m) => m.uid === uid)?.look ?? DEFAULT_LOOK,
    );
  const items = plan?.items ?? [];
  const count = (t: Tab) => items.filter((i) => tabOf(i) === t).length;
  const now: Tab = tab ?? (count('open') ? 'open' : count('on') ? 'on' : 'off');
  const tabs = TABS.filter(([k]) => count(k) || k === now);
  const rows = items.filter((i) => tabOf(i) === now);
  const isOn = (i: MeetPlanItem) => picks[i.n] ?? (i.state === 'open' && i.sure);
  const chosen = rows.filter(isOn);

  const send = async (m: Extract<MeetPlanRequest, { action: 'apply' | 'undo' }>, then: Tab | null) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await api.meetPlan(house.id, m);
      setPlan(next);
      draft(FRESH);
      setTab(then);
      const added = next.on - (plan?.on ?? 0);
      setDid(
        m.action === 'undo'
          ? { tab: 'off', text: 'เลิกทำแล้ว การ์ดกลับไปเหมือนก่อนประชุม' }
          : added > 0
            ? { tab: 'on', text: `ลงบอร์ดแล้ว ${added} รายการ และแจ้งคนที่เกี่ยวข้องแล้ว` }
            : null,
      );
      if (then) top.current?.closest('.modal')?.scrollTo?.({ top: 0 });
    } catch (e) {
      setError(
        e instanceof ApiError && e.code === 'not_board_admin'
          ? 'คนทำบางคนยังไม่อยู่ในบอร์ด เลือกคนอื่น หรือให้ผู้ดูแลบอร์ดกดลงบอร์ด'
          : planError(e),
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const apply = () =>
    send(
      {
        action: 'apply',
        plan: id,
        // what is left out of a fresh plan is decided too; something left out before stays as it is
        items: (now === 'open' ? rows : chosen).map((i) => ({
          n: i.n,
          on: isOn(i),
          ...(isOn(i) ? edits[i.n] : {}),
        })),
      },
      chosen.length ? 'on' : null,
    );
  // whoever puts a line right wants it on the board
  const change = (n: number, e: Edit) =>
    draft({ picks: { ...picks, [n]: true }, edits: { ...edits, [n]: { ...edits[n], ...e } } });
  const toCard = (card: number) => {
    onClose();
    if (plan) onOpenCard(plan.board, card);
  };

  const sub = plan
    ? `${plan.roomName} · ${heardAt(plan, house.serverNow())} น. · บอร์ด ${plan.boardName}`
    : 'จากประชุมถึงบอร์ดงาน';
  const reading = plan?.state === 'run' || plan?.state === 'wait';
  return (
    <Modal open sheet size="md" icon="sparkle" title="งานจากประชุม" sub={sub} onClose={onClose}>
      <div class="mp" ref={top}>
        {!plan ? (
          <p class="mp-empty" role="status">
            {error || 'กำลังโหลด…'}
          </p>
        ) : !items.length ? (
          <p class="mp-empty" role="status">
            {reading
              ? 'ผู้ช่วยกำลังอ่านประชุม เสร็จแล้วรายการจะขึ้นที่นี่เอง'
              : plan.state === 'fail'
                ? 'ผู้ช่วยยังไม่พร้อม บอร์ดยังเหมือนเดิม กดลองใหม่ได้ในห้องประชุม'
                : 'ไม่พบเรื่องที่ต้องลงบอร์ดในประชุมนี้'}
          </p>
        ) : (
          <>
            <Kinds items={items} />
            {plan.partial && <p class="mp-note">มีบางช่วงของประชุมที่ผู้ช่วยอ่านไม่ได้ อาจมีงานตกหล่น</p>}
            {tabs.length > 1 && (
              <div class="tabs mp-tabs" role="tablist" aria-label="รายการจากประชุม">
                {tabs.map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={k === now} onClick={() => setTab(k)}>
                    {label}
                    <span>{count(k)}</span>
                  </button>
                ))}
              </div>
            )}
            {now === 'open' && plan.mode === 'auto' && plan.on > 0 && (
              <p class="mp-note">ลงบอร์ดให้แล้ว {plan.on} รายการ ที่เหลือผู้ช่วยยังไม่แน่ใจ เลยรอคุณดูก่อน</p>
            )}
            {did?.tab === now && (
              <p class="mp-did" role="status">
                <Icon name={now === 'on' ? 'check' : 'restart'} />
                {did.text}
              </p>
            )}
            {rows.length === 0 && <p class="mp-empty">ไม่มีรายการ</p>}
            {byPerson(rows, house.uid).map(([uid, mine]) => (
              <section key={uid} class="mp-person" aria-label={uid ? nameOf(uid) : 'ยังไม่มีคนทำ'}>
                <h3>
                  {uid ? <Portrait pid={pid(uid)} /> : <Icon name="help" />}
                  {uid ? nameOf(uid) : 'ยังไม่มีคนทำ'}
                  {uid === house.uid && <small>คุณ</small>}
                </h3>
                <ul>
                  {mine.map((i) => (
                    <Row
                      key={i.n}
                      item={i}
                      line={i.state === 'on' ? i : edited(i, edits[i.n], plan)}
                      fixed={!!edits[i.n]}
                      plan={plan}
                      on={isOn(i)}
                      busy={busy}
                      self={house.uid}
                      people={members}
                      nameOf={nameOf}
                      onPick={(on) => draft({ picks: { ...picks, [i.n]: on }, edits })}
                      onEdit={(e) => change(i.n, e)}
                      onUndo={() => void send({ action: 'undo', plan: id, n: i.n }, null)}
                      onCard={toCard}
                    />
                  ))}
                </ul>
              </section>
            ))}
            <footer class="mp-foot">
              {error && <p role="alert">{error}</p>}
              {now === 'on' ? (
                <>
                  {rows.length > 1 ? (
                    <ConfirmButton
                      class="btn"
                      disabled={busy}
                      label="เลิกทำทั้งหมด"
                      confirm={`กดอีกครั้งเพื่อเลิกทำ ${rows.length} รายการ`}
                      onConfirm={() => void send({ action: 'undo', plan: id }, 'off')}
                    />
                  ) : (
                    <span />
                  )}
                  <button type="button" class="btn primary" onClick={onClose}>
                    เรียบร้อย
                  </button>
                </>
              ) : (
                <>
                  <small>
                    {!chosen.length
                      ? 'เปิดสวิตช์ของรายการที่จะลงบอร์ด'
                      : chosen.length < rows.length && now === 'open'
                        ? `อีก ${rows.length - chosen.length} รายการจะไม่ลงบอร์ด`
                        : 'ลงบอร์ดแล้วเลิกทำได้'}
                  </small>
                  {chosen.length || now === 'off' ? (
                    <button
                      type="button"
                      class="btn primary"
                      disabled={busy || !online || !chosen.length}
                      onClick={() => void apply()}
                    >
                      {busy ? 'กำลังลงบอร์ด…' : chosen.length ? `ลงบอร์ด ${chosen.length} รายการ` : 'ลงบอร์ด'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      class="btn"
                      disabled={busy || !online || !rows.length}
                      onClick={() => void apply()}
                    >
                      {rows.length > 1 ? `ไม่ลงบอร์ดทั้ง ${rows.length} รายการ` : 'ไม่ลงบอร์ด'}
                    </button>
                  )}
                </>
              )}
            </footer>
          </>
        )}
      </div>
    </Modal>
  );
}

/** How many changes of each kind the meeting held. */
function Kinds({ items }: { items: MeetPlanItem[] }) {
  return (
    <ul class="mp-kinds" aria-label="สรุปตามชนิด">
      {MEET_OPS.map((op) => [op, items.filter((i) => i.op === op).length] as const)
        .filter(([, n]) => n)
        .map(([op, n]) => (
          <li key={op} class={`k-${op}`}>
            <Icon name={KIND[op].icon} />
            {KIND[op].text} <b>{n}</b>
          </li>
        ))}
    </ul>
  );
}

function Row(props: {
  item: MeetPlanItem;
  line: MeetPlanItem;
  /** The person changed something in it, so what the assistant was unsure of is settled. */
  fixed: boolean;
  plan: MeetPlan;
  on: boolean;
  busy: boolean;
  self: string;
  people: Member[];
  nameOf: (uid: string) => string;
  onPick: (on: boolean) => void;
  onEdit: (e: Edit) => void;
  onUndo: () => void;
  onCard: (card: number) => void;
}) {
  const { item, line, plan, nameOf } = props;
  const [open, setOpen] = useState<'heard' | 'edit' | null>(null);
  const applied = item.state === 'on';
  const why = item.state === 'open' && !props.fixed ? (item.why ?? []) : [];
  const flip = (what: 'heard' | 'edit') => setOpen(open === what ? null : what);
  return (
    <li class={`mp-row k-${line.op}${why.length ? ' check' : ''}${applied || props.on ? ' on' : ''}`}>
      <span class="mp-ic">
        <Icon name={applied ? 'check' : KIND[line.op].icon} />
      </span>
      <div class="mp-body">
        <small class="mp-kind">{KIND[line.op].text}</small>
        <b class="mp-title">{line.title}</b>
        <Change line={line} plan={plan} nameOf={nameOf} />
        {line.text && line.text !== line.title && <p class="mp-text">{line.text}</p>}
        {why.length > 0 && (
          <div class="mp-why">
            <Icon name="help" />
            <span>
              <b>ควรตรวจ</b>{' '}
              {why
                .map((w) =>
                  w === 'who' && item.call
                    ? `ไม่แน่ใจว่า “${item.call}” คือใคร`
                    : w === 'due' && item.said
                      ? `อ่านวันที่จาก “${item.said}” ไม่ออก`
                      : WHY[w],
                )
                .join(' · ')}
              {/* the break comes after both spaces, so a link on a line of its own starts at the edge */}
              {'\u00a0 '}
              {item.like && (
                <button type="button" onClick={() => props.onEdit({ card: item.like!.card })}>
                  ใช้การ์ด “{item.like.title}”
                </button>
              )}
              {TAKES.includes(line.op) && why.some((w) => w === 'nobody' || w === 'who') && (
                <button type="button" onClick={() => props.onEdit({ who: [props.self] })}>
                  ฉันรับเอง
                </button>
              )}
              {why.some((w) => FIX.includes(w)) && open !== 'edit' && (
                <button type="button" onClick={() => setOpen('edit')}>
                  เลือกเอง
                </button>
              )}
            </span>
          </div>
        )}
        {item.kept && <p class="mp-note">มีคนแก้การ์ดต่อแล้ว ส่วนนั้นยังอยู่เหมือนเดิม</p>}
        <div class="mp-acts">
          <button type="button" aria-expanded={open === 'heard'} onClick={() => flip('heard')}>
            <Icon name="chat" />
            ดูคำพูด
          </button>
          {applied ? (
            <>
              {item.card && item.op !== 'cancel' && (
                <button type="button" onClick={() => props.onCard(item.card!)}>
                  <Icon name="kanban" />
                  เปิดการ์ด
                </button>
              )}
              <button type="button" disabled={props.busy} onClick={props.onUndo}>
                <Icon name="restart" />
                เลิกทำ
              </button>
            </>
          ) : (
            <button type="button" aria-expanded={open === 'edit'} onClick={() => flip('edit')}>
              <Icon name="pencil" />
              แก้ไข
            </button>
          )}
        </div>
      </div>
      {applied ? (
        <span class="mp-ok">ลงแล้ว</span>
      ) : (
        <input
          type="checkbox"
          class="tg"
          aria-label={`ลงบอร์ด ${KIND[line.op].text} ${line.title}`}
          checked={props.on}
          disabled={props.busy}
          onChange={(e) => props.onPick((e.target as HTMLInputElement).checked)}
        />
      )}
      {open === 'heard' && (
        <ul class="mp-heard" aria-label="คำพูดในประชุม">
          {item.heard.length ? (
            item.heard.map((h, k) => (
              <li key={k}>
                <time dateTime={new Date(h.at).toISOString()}>{clock(h.at)}</time>
                <span>
                  <b>{nameOf(h.uid)}</b>
                  <q>{h.text}</q>
                </span>
              </li>
            ))
          ) : (
            <li>บทถอดเสียงของช่วงนี้ถูกลบไปแล้ว</li>
          )}
        </ul>
      )}
      {open === 'edit' && !applied && (
        <Editor item={item} line={line} plan={plan} people={props.people} nameOf={nameOf} onEdit={props.onEdit} />
      )}
    </li>
  );
}

const Arrow = () => <span class="mp-to">→</span>;

/** What the line does to the card, in as few words as it takes. */
function Change({ line, plan, nameOf }: { line: MeetPlanItem; plan: MeetPlan; nameOf: (uid: string) => string }) {
  const { op, from } = line;
  const names = (who: string[]) => who.map(nameOf).join(', ') || 'ยังไม่มีคนทำ';
  const target: TkStage | undefined =
    op === 'done' ? 'done' : op === 'reopen' ? line.stage || 'doing' : op === 'new' ? line.stage || 'todo' : line.stage;
  const list = target ? listFor(plan.lists, target)?.name : undefined;
  const parts = [];
  if (op === 'new') parts.push(<b key="who">{names(line.who)}</b>);
  if (op === 'assign')
    parts.push(
      <span key="who">
        {from && (
          <>
            {names(from.who)} <Arrow />{' '}
          </>
        )}
        <b>{names(line.who)}</b>
      </span>,
    );
  if (op === 'help')
    parts.push(
      <span key="who">
        เพิ่ม <b>{names(line.who)}</b>
      </span>,
    );
  if (op === 'blocked') parts.push(<b key="stuck">ติดป้าย “ติดปัญหา”</b>);
  if (op === 'cancel') parts.push(<b key="arch">เก็บเข้าคลัง</b>);
  if (list && (op === 'new' || list !== from?.list))
    parts.push(
      <span key="list">
        {from?.list && (
          <>
            {from.list} <Arrow />{' '}
          </>
        )}
        <b>{list}</b>
      </span>,
    );
  if (line.due && line.due !== from?.due)
    parts.push(
      <span key="due">
        {from?.due ? (
          <>
            {thaiDay(from.due)} <Arrow />{' '}
          </>
        ) : (
          'ส่ง '
        )}
        <b>{thaiDay(line.due)}</b>
      </span>,
    );
  if (!parts.length) parts.push(<span key="note">เขียนลงในการ์ด</span>);
  return <p class="mp-change">{parts}</p>;
}

/** One line of text, kept as it is typed. Left empty it is what the assistant wrote. */
function Words(props: { label: string; value: string; first: string; max: number; onEdit: (value: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label class="mp-field">
      {props.label}
      <input
        type="text"
        maxLength={props.max}
        value={typed ?? props.value}
        onInput={(e) => {
          setTyped(e.currentTarget.value);
          props.onEdit(e.currentTarget.value.trim() || props.first);
        }}
        onBlur={() => setTyped(null)}
      />
    </label>
  );
}

/** Everything a person can put right in a line before it goes to the board. */
function Editor(props: {
  item: MeetPlanItem;
  line: MeetPlanItem;
  plan: MeetPlan;
  people: Member[];
  nameOf: (uid: string) => string;
  onEdit: (e: Edit) => void;
}) {
  const { item, line, plan, nameOf, onEdit } = props;
  const isNew = line.op === 'new';
  const people = [
    ...plan.members.map((m) => m.uid),
    ...props.people.filter((p) => !plan.members.some((m) => m.uid === p.uid)).map((p) => p.uid),
  ];
  const stages = TK_STAGES.filter((s) => s && plan.lists.some((l) => l.stage === s));
  const moves = isNew || line.op === 'progress' || line.op === 'reopen';
  const stage = line.stage || (isNew ? 'todo' : '');
  return (
    <div class="mp-edit">
      {isNew && (
        <Words
          label="ชื่อการ์ด"
          value={line.title}
          first={item.title}
          max={TK_TITLE_MAX}
          onEdit={(title) => onEdit({ title })}
        />
      )}
      <Words
        label={isNew ? 'รายละเอียด' : 'ข้อความในการ์ด'}
        value={line.text}
        first={item.text}
        max={MEET_TEXT_MAX}
        onEdit={(text) => onEdit({ text })}
      />
      {TAKES.includes(line.op) && (
        <div class="mp-field">
          {line.op === 'help' ? 'คนช่วย' : 'คนทำ'}
          <Pick
            label={line.op === 'help' ? 'คนช่วย' : 'คนทำ'}
            multi
            search={people.length > 8}
            value={line.who.map(nameOf).join(', ') || 'ยังไม่มีคนทำ'}
            items={people.map((uid) => ({
              id: uid,
              text: nameOf(uid),
              on: line.who.includes(uid),
              ...(plan.members.some((m) => m.uid === uid) ? {} : { hint: 'ยังไม่อยู่ในบอร์ด' }),
            }))}
            onPick={(uid) =>
              onEdit({
                who: line.who.includes(uid) ? line.who.filter((u) => u !== uid) : [...line.who, uid].slice(-8),
              })
            }
          />
        </div>
      )}
      {line.op !== 'cancel' && line.op !== 'done' && (
        <div class="mp-field">
          วันครบกำหนด
          <DatePick
            label="วันครบกำหนด"
            empty={isNew ? 'ไม่มีกำหนด' : 'ไม่เปลี่ยน'}
            value={line.due ?? ''}
            onPick={(due) => onEdit({ due })}
          />
        </div>
      )}
      {moves && stages.length > 0 && (
        <div class="mp-field">
          คอลัมน์
          <Pick
            label="คอลัมน์"
            value={(stage && listFor(plan.lists, stage)?.name) || 'ไม่ย้าย'}
            items={stages.map((s) => ({ id: s, text: listFor(plan.lists, s)?.name ?? '', on: s === stage }))}
            onPick={(s) => onEdit({ stage: s as TkStage })}
          />
        </div>
      )}
      <div class="mp-field">
        {item.op === 'new' ? 'รวมกับการ์ดที่มีอยู่' : 'การ์ด'}
        <Pick
          label={item.op === 'new' ? 'รวมกับการ์ดที่มีอยู่' : 'การ์ด'}
          search
          empty="ไม่พบการ์ด"
          value={line.card ? line.title : 'ไม่รวม'}
          items={[
            ...(item.op === 'new' ? [{ id: '0', text: 'ไม่รวม สร้างการ์ดใหม่', on: !line.card }] : []),
            ...plan.cards.map((c) => ({ id: String(c.id), text: c.title, on: c.id === line.card })),
          ]}
          onPick={(c) => onEdit({ card: Number(c) || undefined })}
        />
      </div>
    </div>
  );
}

const lastBoard = (house: string) => `tw-meet-link:${house}`;

/** Which board a meeting room feeds, and whether certain changes go there by themselves. */
export function MeetLinkDialog(props: {
  house: HouseSession;
  info: MeetPlanInfo;
  onInfo: (info: MeetPlanInfo) => void;
  onClose: () => void;
}) {
  return createPortal(<LinkWindow {...props} />, app());
}

function LinkWindow({
  house,
  info,
  onInfo,
  onClose,
}: {
  house: HouseSession;
  info: MeetPlanInfo;
  onInfo: (info: MeetPlanInfo) => void;
  onClose: () => void;
}) {
  const linked = info.link?.board;
  const [id, setId] = useState(() => linked?.id ?? storeGet<number>(lastBoard(house.id), 0));
  const [want, setWant] = useState<MeetMode>(info.link?.mode ?? 'auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const board = info.boards.find((b) => b.id === id) ?? info.boards[0];
  const mode: MeetMode = board?.admin ? want : 'ask';
  const at = { room: house.meetAt.value, sid: house.sid.value };
  const ask = async (m: Extract<MeetPlanRequest, { action: 'link' | 'unlink' }>, done: string) => {
    setBusy(true);
    setError('');
    try {
      onInfo(await api.meetPlan(house.id, m));
      if (m.action === 'link') storeSet(lastBoard(house.id), m.board);
      toast(done);
      onClose();
    } catch (e) {
      setError(planError(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      sheet
      size="sm"
      icon="kanban"
      title="เชื่อมประชุมกับบอร์ด"
      sub="คุยกันตามปกติ การ์ดของแต่ละคนอัปเดตให้เอง"
      onClose={onClose}
    >
      <div class="mp">
        {!board ? (
          <p class="mp-empty">คุณยังไม่ได้อยู่ในบอร์ดไหน สร้างบอร์ดในหน้า “งาน” ก่อน แล้วกลับมาเชื่อมที่นี่</p>
        ) : (
          <>
            <ul class="mp-eg" aria-label="ตัวอย่าง">
              <li>
                <q>แพรวทำป้ายงานวิ่งนะ ภายในพรุ่งนี้</q>
                <span>
                  <b>การ์ดใหม่</b> ของแพรว ส่งพรุ่งนี้
                </span>
              </li>
              <li>
                <q>หน้าเข้าสู่ระบบแก้เสร็จแล้ว</q>
                <span>
                  ย้ายไป <b>เสร็จแล้ว</b>
                </span>
              </li>
              <li>
                <q>ส่งอีเมลไม่ได้ โดเมนโดนบล็อก</q>
                <span>
                  ติดป้าย <b>ติดปัญหา</b>
                </span>
              </li>
            </ul>
            <fieldset class="mp-pick">
              <legend>บอร์ด</legend>
              <div class="mp-boards">
                {info.boards.map((b) => (
                  <label key={b.id} class={b === board ? 'on' : ''}>
                    <input type="radio" name="mp-board" checked={b === board} onChange={() => setId(b.id)} />
                    <i class="mp-dot" style={{ background: b.color }} />
                    <span>{b.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset class="mp-pick">
              <legend>เมื่อประชุมจบ</legend>
              <label class={mode === 'auto' ? 'on' : ''}>
                <input
                  type="radio"
                  name="mp-mode"
                  checked={mode === 'auto'}
                  disabled={!board.admin}
                  onChange={() => setWant('auto')}
                />
                <span>
                  <b>ลงบอร์ดให้เลย</b>
                  <small>
                    {board.admin ? 'เรื่องที่ชัดเจนขึ้นบอร์ดทันทีและเลิกทำได้ เรื่องที่ไม่แน่ใจรอคุณตรวจ' : 'เฉพาะผู้ดูแลบอร์ดที่เปิดได้'}
                  </small>
                </span>
              </label>
              <label class={mode === 'ask' ? 'on' : ''}>
                <input type="radio" name="mp-mode" checked={mode === 'ask'} onChange={() => setWant('ask')} />
                <span>
                  <b>ให้ฉันตรวจก่อน</b>
                  <small>ทุกรายการรอคุณกดลงบอร์ด</small>
                </span>
              </label>
            </fieldset>
            <p class="mp-note">
              หลังประชุม ระบบส่งบทถอดเสียง ชื่อคนในประชุมและในบอร์ด กับชื่อการ์ดของบอร์ดนี้ให้ AI บนเครื่องของตั้งวงอ่าน แล้วไม่เก็บไว้ที่นั่น
              คำพูดเดิมเห็นเฉพาะคนในบอร์ดที่อยู่ในประชุม
            </p>
            <footer class="mp-foot">
              {error && <p role="alert">{error}</p>}
              {linked ? (
                <ConfirmButton
                  class="btn"
                  disabled={busy}
                  label="เลิกเชื่อม"
                  confirm="กดอีกครั้งเพื่อเลิกเชื่อม"
                  onConfirm={() => void ask({ action: 'unlink', ...at }, 'เลิกเชื่อมบอร์ดแล้ว')}
                />
              ) : (
                <span />
              )}
              <button
                type="button"
                class="btn primary"
                data-initial-focus
                disabled={busy || house.status.value !== 'open'}
                onClick={() => void ask({ action: 'link', ...at, board: board.id, mode }, `เชื่อมกับ ${board.name} แล้ว`)}
              >
                {linked ? 'บันทึก' : 'เชื่อมบอร์ด'}
              </button>
            </footer>
          </>
        )}
      </div>
    </Modal>
  );
}
