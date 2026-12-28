import { cardPerson, dayKey, type Item, thaiDay } from '@tangwong/meeting';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { storeGet, storeSet } from '../lib/util';
import { Modal, Portrait } from './common';
import { DatePick, Pick } from './LeaveKit';
import '../styles/meet-send.css';

// What the meeting room's task tab loads on demand: the "send to a board" dialog and the wanted-by date.

type Pid = (uid: string, name: string) => string;

export function DueDate(props: { value: string; onPick: (day: string) => void }) {
  return <DatePick label="วันครบกำหนด" empty="วันที่" value={props.value} onPick={props.onPick} />;
}

const lastKey = (house: string) => `tw-meet-board:${house}`;

const lastChoice = (house: string) => storeGet<{ board?: number; list?: number }>(lastKey(house), {});

export function SendDialog(props: { house: HouseSession; items: Item[]; pid: Pid; onClose: () => void }) {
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
