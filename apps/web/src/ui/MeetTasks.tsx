import { dayKey, type Item, type MeetView, thaiDay } from '@tangwong/meeting';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { toast } from '../lib/store';
import { Icon } from './common';
import '../styles/meet-tasks.css';

// The meeting room's action items: grouped by the day they were written, and sent from here to a task board.

type Pid = (uid: string, name: string) => string;

// The dialog (and the pick lists it shares with the leave window) loads when it is first opened.
const SendDialog = lazyOf(() => import('./MeetSend').then((m) => m.SendDialog), null);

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
