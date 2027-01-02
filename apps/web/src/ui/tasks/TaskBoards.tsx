import { effect } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { lazyOf } from '../../lib/lazy';
import { TaskStore } from '../../lib/tasks';
import { Icon, Modal } from '../common';
import '../../styles/tasks.css';
import { BoardHead, BoardView, Tools } from './Board';
import { type Board, bind, findBoard, findCard, NO_FILTER, tk, useRev, whyShut, withDetail } from './data';
import { sent } from './drag';
import { Home } from './Home';
import { KeysHelp, useKeys } from './Keys';
import { say, ui, useAside } from './parts';
import { Results, SearchBox } from './Search';

/* What opens over a board loads on its own: the card, the rarely used windows and the sprint's. */
const loadCard = () => import('./TaskCard').then((m) => m.TaskCard);
const TaskCard = lazyOf(loadCard, null);
const TaskTools = lazyOf(() => import('./TaskTools').then((m) => m.TaskTools), null);
const SprintDialog = lazyOf(() => import('./TaskViews').then((m) => m.SprintDialog), null);

/** The window that is open over the boards, whatever file it is in. */
function Dialogs({ b }: { b: Board | undefined }) {
  const d = ui.dialog.value;
  if (!d) return null;
  if (d.kind === 'keys') return <KeysHelp />;
  if (d.kind !== 'sprint') return <TaskTools b={b} />;
  const sprint = b?.sprints.find((s) => s.id === d.id);
  return b && sprint ? <SprintDialog b={b} sprint={sprint} step={d.step} /> : null;
}

/** True on a screen up to this wide. */
function useUpTo(width: number) {
  const query = `(max-width: ${width}px)`;
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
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

const TOAST_MS = 5000;
function Toast() {
  const t = ui.toast.value;
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => (ui.toast.value = null), t.act ? TOAST_MS * 1.6 : TOAST_MS);
    return () => clearTimeout(timer);
  }, [t]);
  if (!t) return null;
  return (
    <p class="tk-toast" role="status">
      {t.text}
      {t.act && (
        <button
          type="button"
          class="tk-lnk"
          onClick={() => {
            t.act?.run();
            ui.toast.value = null;
          }}
        >
          {t.act.label}
        </button>
      )}
      <button type="button" class="icon-btn" aria-label="ปิดข้อความ" onClick={() => (ui.toast.value = null)}>
        <Icon name="close" />
      </button>
    </p>
  );
}

function Body({ open, onClose }: { open: boolean; onClose: () => void }) {
  useRev();
  const narrow = useUpTo(720);
  // the controls leave the thin bar for a row of their own well before a phone: a tablet or a small window has no room
  const row = useUpTo(1280);
  const t = tk();
  const bid = ui.board.value;
  const cid = ui.open.value;
  const b = findBoard(bid);
  const onBoard = !ui.gq.value && !!b;
  useKeys(open && onBoard ? b : undefined);
  // the list is asked for whenever it is on screen: its counts are not sent with every change of every board
  useEffect(() => {
    if (!bid) t.loadBoards();
  }, [t, bid]);
  // open the board on screen (and close the one before), and the open card
  useEffect(() => {
    if (!bid) return;
    ui.f.value = { ...NO_FILTER };
    ui.filterOpen.value = false;
    ui.adding.value = null;
    ui.quick.value = null;
    t.openBoard(Number(bid));
    // the card window will be wanted soon: it is fetched while nothing else is going on
    const soon = setTimeout(() => void loadCard().catch(() => {}), 1200);
    return () => {
      clearTimeout(soon);
      t.closeBoard(Number(bid));
    };
  }, [t, bid]);
  // what is open may be a mirror: its window shows the card itself, from a board that is opened behind this one
  const face = findCard(b, cid);
  const m = face?.mirror;
  const home = m?.card && m.board !== bid ? findBoard(m.board) : undefined;
  useAside(home?.id);
  const real = m?.card ? findCard(home ?? b, m.card) : m ? undefined : face;
  const id = m ? m.card : cid;
  useEffect(() => {
    if (!id) return;
    t.openCard(Number(id));
    return () => t.closeCard();
  }, [t, id]);
  const coming = !!home && !home.loaded;
  const shut = face?.mirror && !real && !coming ? whyShut(face) || 'เปิดการ์ดต้นทางไม่ได้ในตอนนี้' : '';
  useEffect(() => {
    if (!shut) return;
    ui.open.value = null;
    say(shut);
  }, [shut]);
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
        ui.open.value = g.card ? String(g.card) : null;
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
        sent.value = null; // a refused move goes back to where it was
        say(ERRORS[code] ?? 'ทำรายการนี้ไม่ได้');
      }),
    [t],
  );
  useEffect(
    () =>
      effect(() => {
        const cards = t.unruled.value;
        if (!cards) return;
        t.unruled.value = 0;
        say(`การ์ดเยอะเกินไปสำหรับครั้งเดียว คำสั่งอัตโนมัติยังไม่ได้ทำกับอีก ${cards} การ์ด`);
      }),
    [t],
  );
  const k = real && withDetail(real, t.detail.value);
  return (
    <Modal
      panel
      open={open}
      onClose={onClose}
      icon="check"
      title="งาน"
      sub="บอร์ดงานของทีม"
      barStart={onBoard && b ? <BoardHead b={b} /> : undefined}
      barEnd={onBoard && b && !row ? <Tools b={b} narrow={false} /> : undefined}
    >
      <div class="tk">
        {ui.gq.value ? (
          <div class="tk-home">
            <div class="tk-bar">
              <b class="tk-ttl">ค้นหา</b>
              <span class="tk-sp" />
              <SearchBox focus />
            </div>
            <Results />
          </div>
        ) : b ? (
          <BoardView b={b} narrow={narrow} row={row} />
        ) : (
          <Home narrow={narrow} />
        )}
        {b && k && <TaskCard b={home ?? b} k={k} via={m && face} />}
        {coming && (
          <p class="tk-opening" role="status">
            กำลังเปิดการ์ดจากบอร์ด “{home.name}”
          </p>
        )}
        <Dialogs b={b} />
        <Toast />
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
  tk_closed: 'บอร์ดนี้ปิดแล้ว ต้องเปิดอีกครั้งก่อนจึงจะแก้ได้',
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
  bind(house.tasks.openStore(TaskStore), house.uid, members, house);
  return <Body open={open} onClose={onClose} />;
}
