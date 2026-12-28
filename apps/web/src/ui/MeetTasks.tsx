import { cardPerson, dayKey, type Item, type MeetView, thaiDay } from '@tangwong/meeting';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { storeGet, storeSet } from '../lib/util';
import { Icon, Modal, Portrait } from './common';
import { Pick } from './LeaveKit';
import '../styles/meet-tasks.css';

// The meeting room's action items: grouped by the day they were written, and sent from here to a task board.

type Pid = (uid: string, name: string) => string;

/** Ask where the sent items are whenever the set of them changes, or a board moved one. */
function useLinks(house: HouseSession, meet: MeetView) {
  const zone = house.meetAt.value;
  const cards = meet.todo.map((i) => i.card ?? '').join();
  const stale = house.meetStale.value;
  const open = house.status.value === 'open';
  useEffect(() => {
    if (open && meet.todo.some((i) => i.card)) house.send({ t: 'mt.links' });
  }, [house, zone, cards, stale, open]);
  const got = house.meetLinks.value;
  return new Map((got?.zone === zone ? got.links : []).map((l) => [l.item, l]));
}

/** A task-board error while I am here (the board screen may never have been opened). */
function useTaskError(house: HouseSession) {
  const code = house.tasks.error.value;
  useEffect(() => {
    if (!code) return;
    house.tasks.error.value = null;
    toast(
      code === 'tk_not_member'
        ? 'คุณไม่ได้เป็นสมาชิกบอร์ดนี้'
        : code === 'tk_limit'
          ? 'บอร์ดเต็มแล้ว สร้างการ์ดเพิ่มไม่ได้'
          : 'ส่งไปบอร์ดไม่ได้ ลองเลือกคอลัมน์ใหม่',
    );
  }, [house, code]);
}

export function TaskItems(props: {
  house: HouseSession;
  meet: MeetView;
  uid: string;
  staff: boolean;
  pid: Pid;
  onOpenCard?: (board: number, card: number) => void;
}) {
  const { house, meet, uid, staff } = props;
  const links = useLinks(house, meet);
  useTaskError(house);
  const [sending, setSending] = useState<number[] | null>(null);
  const today = dayKey(house.serverNow());
  const days = new Map<string, Item[]>();
  for (const item of [...meet.todo].sort((a, b) => dayKey(b.at).localeCompare(dayKey(a.at)))) {
    const key = dayKey(item.at);
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  return (
    <>
      {[...days].map(([day, items]) => (
        <section key={day} class="mtk-day">
          <header>
            <h4>{day === today ? `วันนี้ · ${thaiDay(day)}` : thaiDay(day)}</h4>
            {day === today && items.some((i) => !i.card) && (
              <button type="button" class="mtk-all" onClick={() => setSending(items.map((i) => i.id))}>
                <Icon name="send" />
                ส่งทั้งหมดของวันนี้
              </button>
            )}
          </header>
          <ul class="ml-items mtk-items" aria-label={day === today ? 'งาน' : `งาน ${thaiDay(day)}`}>
            {items.map((i) => {
              const link = links.get(i.id);
              return (
                <li key={i.id} class={i.done && !i.card ? 'done' : ''}>
                  {i.card ? (
                    <div class="mtk-t">
                      <Icon name="kanban" />
                      <span>{i.text}</span>
                    </div>
                  ) : (
                    <label class="mtk-t">
                      <input
                        type="checkbox"
                        checked={i.done}
                        onChange={(e) =>
                          house.send({ t: 'mt.done', id: i.id, done: (e.target as HTMLInputElement).checked })
                        }
                      />
                      <span>{i.text}</span>
                    </label>
                  )}
                  <small>
                    {i.who ? `${i.who} · ` : ''}
                    จดโดย {i.name}
                    {i.due && (
                      <b class="mtk-due">
                        <Icon name="calendar" />
                        ส่ง {thaiDay(i.due)}
                      </b>
                    )}
                  </small>
                  {i.card &&
                    (link ? (
                      <button type="button" class="mtk-link" onClick={() => props.onOpenCard?.(link.board, link.card)}>
                        อยู่ในบอร์ด {link.boardName} · {link.listName || 'เก็บเข้าคลังแล้ว'}
                        <Icon name="chev" />
                      </button>
                    ) : (
                      <small class="mtk-sent">ส่งไปบอร์ดแล้ว</small>
                    ))}
                  <div class="mtk-acts">
                    {!i.card && (
                      <button
                        type="button"
                        class="icon-btn mtk-go"
                        aria-label={`ส่ง ${i.text} ไปบอร์ด`}
                        onClick={() => setSending([i.id])}
                      >
                        <Icon name="send" />
                      </button>
                    )}
                    {(i.uid === uid || staff) && (
                      <button
                        type="button"
                        class="icon-btn"
                        aria-label={`ลบ ${i.text}`}
                        onClick={() => {
                          house.send({ t: 'mt.del', id: i.id });
                          if (i.card) toast('ลบจากห้องประชุมแล้ว การ์ดในบอร์ดยังอยู่');
                        }}
                      >
                        <Icon name="trash" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {sending && (
        <SendDialog
          house={house}
          items={meet.todo.filter((i) => sending.includes(i.id))}
          pid={props.pid}
          onClose={() => setSending(null)}
        />
      )}
    </>
  );
}

const lastKey = (house: string) => `tw-meet-board:${house}`;

const lastChoice = (house: string) => storeGet<{ board?: number; list?: number }>(lastKey(house), {});

function SendDialog(props: { house: HouseSession; items: Item[]; pid: Pid; onClose: () => void }) {
  const { house, items } = props;
  const [board, setBoard] = useState(() => lastChoice(house.id).board);
  const [list, setList] = useState(() => lastChoice(house.id).list);
  // a ticked item can be sent too, but has to be switched on
  const [on, setOn] = useState<Record<number, boolean>>({});
  useEffect(() => house.send({ t: 'mt.targets' }), [house]);
  const boards = house.meetTargets.value;
  const b = boards?.find((x) => x.id === board) ?? boards?.[0];
  const col = b?.lists.find((x) => x.id === list) ?? b?.lists[0];
  const nameOf = (uid: string) => b?.members.find((m) => m.uid === uid)?.name ?? '';
  const chosen = items.filter((i) => !i.card && (on[i.id] ?? !i.done));
  const days = new Map<string, Item[]>();
  for (const i of items) days.set(dayKey(i.at), [...(days.get(dayKey(i.at)) ?? []), i]);
  const today = dayKey(house.serverNow());
  const send = () => {
    if (!b || !col || !chosen.length) return;
    storeSet(lastKey(house.id), { board: b.id, list: col.id });
    house.send({ t: 'mt.send', list: col.id, ids: chosen.map((i) => i.id) });
    props.onClose();
  };
  return (
    <Modal open sheet size="sm" title="ส่งไปบอร์ด" onClose={props.onClose}>
      <div class="mtk-send">
        {!boards ? (
          <p class="muted">กำลังโหลดบอร์ด…</p>
        ) : !b ? (
          <p class="muted">คุณยังไม่ได้เป็นสมาชิกบอร์ดไหน สร้างบอร์ดใหม่ในหน้า “งาน” หรือขอให้ผู้ดูแลบอร์ดเพิ่มคุณก่อน</p>
        ) : (
          <>
            <div class="mtk-row">
              บอร์ด
              <Pick
                label="บอร์ด"
                icon="chev"
                value={b.name}
                items={boards.map((x) => ({ id: String(x.id), text: x.name, on: x.id === b.id }))}
                onPick={(id) => {
                  setBoard(Number(id));
                  setList(undefined);
                }}
              />
            </div>
            <div class="mtk-row">
              คอลัมน์
              <Pick
                label="คอลัมน์"
                icon="chev"
                value={col?.name ?? 'บอร์ดนี้ยังไม่มีคอลัมน์'}
                items={b.lists.map((x) => ({ id: String(x.id), text: x.name, on: x.id === col?.id }))}
                onPick={(id) => setList(Number(id))}
              />
            </div>
            {[...days].map(([day, rows]) => (
              <section key={day}>
                <h4>{day === today ? `วันนี้ · ${thaiDay(day)}` : thaiDay(day)}</h4>
                {rows.map((i) => {
                  if (i.card)
                    return (
                      <div key={i.id} class="mtk-row sent">
                        <span>{i.text}</span>
                        <small>ส่งแล้ว</small>
                      </div>
                    );
                  const person = cardPerson(i, b.members);
                  return (
                    <label key={i.id} class="mtk-row">
                      <span>
                        {i.text}
                        <small class="mtk-who">
                          {person ? (
                            <>
                              <Portrait pid={props.pid(person, nameOf(person))} />
                              {nameOf(person)}
                            </>
                          ) : i.who ? (
                            `${i.who} · ใส่ในรายละเอียด`
                          ) : (
                            'ยังไม่มีคนทำ'
                          )}
                          {i.due && ` · ครบกำหนด ${thaiDay(i.due)}`}
                        </small>
                      </span>
                      <input
                        type="checkbox"
                        class="tg"
                        aria-label={`ส่ง ${i.text}`}
                        checked={on[i.id] ?? !i.done}
                        onChange={(e) => setOn({ ...on, [i.id]: (e.target as HTMLInputElement).checked })}
                      />
                    </label>
                  );
                })}
              </section>
            ))}
            <button type="button" class="btn primary" disabled={!col || !chosen.length} onClick={send}>
              สร้าง {chosen.length} การ์ด
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
