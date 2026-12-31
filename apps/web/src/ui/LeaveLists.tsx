import type { LvReq, LvState, Member } from '@tangwong/protocol';
import { LV_BULK_MAX } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { Icon } from './common';
import { Card2, DatePick, days, Pick, Row, range, useAct } from './LeaveKit';
import { Card, memberName, typeName } from './LeaveParts';

// The lists of the leave window (ADR 0043, ADR 0056): my own requests, and what waits for my answer.

/** Still to be answered, or still to come. */
const ahead = (r: LvReq, today: string) => r.status === 'wait' || !!r.undo || (r.status === 'ok' && r.to >= today);

export function Mine(props: {
  house: HouseSession;
  st: LvState;
  onOpen: (id: number) => void;
  onEdit: (r: LvReq) => void;
}) {
  const { house, st, onOpen } = props;
  const { busy, act } = useAct(house);
  const adj = (st.adjusts ?? []).filter((a) => a.period === st.year && a.uid === house.uid);
  const groups: [string, LvReq[]][] = [
    ['ที่กำลังดำเนินการและกำลังจะถึง', st.mine.filter((r) => ahead(r, st.today))],
    ['ที่ผ่านมา', st.mine.filter((r) => !ahead(r, st.today))],
  ];
  return (
    <>
      {adj.length > 0 && (
        <Card2 title="การปรับวันลาของคุณ">
          {adj.map((a) => (
            <div key={`${a.type}-${a.period}`} class="lvrow">
              <span class="lvl">
                <b>
                  {typeName(st, a.type)} {a.days > 0 ? '+' : ''}
                  {a.days} วัน
                </b>
                <small>
                  {a.reason} · โดย {a.by}
                </small>
              </span>
            </div>
          ))}
        </Card2>
      )}
      {!st.mine.length && <p class="lvempty">ยังไม่มีคำขอ ไปที่แท็บ ขอลา</p>}
      {groups.map(
        ([title, list]) =>
          list.length > 0 && (
            <section key={title} class="lvlist">
              <h6>{title}</h6>
              {list.map((r) => (
                <Card key={r.id} r={r} st={st} onOpen={onOpen}>
                  {r.status === 'wait' && (
                    <div class="lvacts">
                      {r.back && (
                        <button type="button" class="btn primary lvsmall" onClick={() => props.onEdit(r)}>
                          แก้ไขแล้วส่งใหม่
                        </button>
                      )}
                      <button
                        type="button"
                        class="btn lvsmall"
                        disabled={busy}
                        onClick={() => act({ op: 'cancel', id: r.id }, 'ยกเลิกคำขอแล้ว')}
                      >
                        {busy ? 'กำลังยกเลิก…' : 'ยกเลิกคำขอ'}
                      </button>
                    </div>
                  )}
                </Card>
              ))}
            </section>
          ),
      )}
    </>
  );
}

/** Who answers in my place for some days, and in whose place I answer today. */
function StandIn({ house, st, members }: { house: HouseSession; st: LvState; members: Member[] }) {
  const [open, setOpen] = useState(false);
  const [uid, setUid] = useState('');
  const [from, setFrom] = useState(st.today);
  const [to, setTo] = useState(st.today);
  const { busy, act } = useAct(house);
  const sub = st.sub;
  const could = members.filter(
    (m) => m.uid !== house.uid && (m.role === 'owner' || house.permsOf(m.uid).has('leave.approve')),
  );
  return (
    <Card2>
      <button type="button" class="lvopt" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="swap" />
        <span class="lvl">
          <b>ผู้อนุมัติแทน</b>
          <small>
            {sub ? `${memberName(members, sub.uid)} ตอบแทนคุณ ${range(sub.from, sub.to)}` : 'ตั้งไว้ช่วงที่คุณไม่อยู่ คำขอจะไม่ค้าง'}
          </small>
        </span>
        <i class={open ? 'lvchev open' : 'lvchev'}>
          <Icon name="chev" />
        </i>
      </button>
      {!!st.stands?.length && <p class="lvnone">วันนี้คุณตอบแทน {st.stands.join(', ')}</p>}
      {open && (
        <Row label="คนที่ตอบแทน" icon="friends">
          <Pick
            label="คนที่ตอบแทน"
            value={uid ? memberName(members, uid) : 'เลือกคน'}
            search
            empty="ยังไม่มีคนอื่นที่มีสิทธิ์ อนุมัติการลา"
            foot="แสดงเฉพาะคนที่มีสิทธิ์ “อนุมัติการลา” คุณยังตอบเองได้ตามปกติ"
            items={could.map((m) => ({ id: m.uid, text: m.name, on: m.uid === uid }))}
            onPick={setUid}
          />
        </Row>
      )}
      {open && (
        <Row label="ตั้งแต่" icon="calendar">
          <DatePick
            label="วันเริ่มตอบแทน"
            value={from}
            onPick={(v) => {
              setFrom(v);
              if (to < v) setTo(v);
            }}
          />
        </Row>
      )}
      {open && (
        <Row label="ถึง" icon="calendar">
          <DatePick
            label="วันสุดท้ายที่ตอบแทน"
            value={to}
            onPick={(v) => {
              setTo(v);
              if (v < from) setFrom(v);
            }}
          />
        </Row>
      )}
      {open && (
        <div class="lvacts lvpad">
          <button
            type="button"
            class="btn primary lvsmall"
            disabled={busy || !uid || to < st.today}
            onClick={() =>
              act({ op: 'sub', uid, from, to }, `ให้ ${memberName(members, uid)} ตอบแทนแล้ว`, () => setOpen(false))
            }
          >
            {busy ? 'กำลังบันทึก…' : 'บันทึก'}
          </button>
          {sub && (
            <button
              type="button"
              class="btn lvsmall"
              disabled={busy}
              onClick={() => act({ op: 'sub', uid: null }, 'ไม่มีคนตอบแทนแล้ว', () => setOpen(false))}
            >
              เลิกให้ตอบแทน
            </button>
          )}
        </div>
      )}
    </Card2>
  );
}

export function Inbox(props: { house: HouseSession; st: LvState; members: Member[]; onOpen: (id: number) => void }) {
  const { house, st, members, onOpen } = props;
  const [refusing, setRefusing] = useState<number | null>(null);
  const [note, setNote] = useState('');
  /** The ticked requests while several are answered at once. */
  const [some, setSome] = useState<number[] | null>(null);
  const { busy, act } = useAct(house);
  const list = st.inbox;
  const undos = st.undos ?? [];
  const ticked = (some ?? []).filter((id) => list.some((r) => r.id === id));
  return (
    <>
      <StandIn house={house} st={st} members={members} />
      {!list.length && !undos.length && (
        <div class="lvdone">
          <Icon name="check" />
          <b>ไม่มีคำขอรออนุมัติ</b>
          <small>มีคำขอใหม่เมื่อไร ระบบจะแจ้งที่กระดิ่ง ที่มือถือ และทางอีเมลถ้าคุณเปิดไว้</small>
        </div>
      )}
      {list.length > 1 && (
        <div class="lvacts lvbulk">
          {some ? (
            <>
              <button
                type="button"
                class="btn primary lvsmall"
                disabled={busy || !ticked.length}
                onClick={() =>
                  act({ op: 'bulk', ids: ticked.slice(0, LV_BULK_MAX) }, `อนุมัติแล้ว ${ticked.length} คำขอ`, () =>
                    setSome(null),
                  )
                }
              >
                {busy ? 'กำลังบันทึก…' : `อนุมัติที่เลือก ${ticked.length} คำขอ`}
              </button>
              <button
                type="button"
                class="btn lvsmall"
                onClick={() => setSome(ticked.length < list.length ? list.map((r) => r.id).slice(0, LV_BULK_MAX) : [])}
              >
                {ticked.length < list.length ? 'เลือกทั้งหมด' : 'ไม่เลือกเลย'}
              </button>
              <button type="button" class="btn lvsmall" onClick={() => setSome(null)}>
                เลิกเลือก
              </button>
            </>
          ) : (
            <button type="button" class="btn lvsmall" onClick={() => setSome([])}>
              <Icon name="checkbox" /> อนุมัติหลายคำขอพร้อมกัน
            </button>
          )}
        </div>
      )}
      {list.map((r) => (
        <Card
          key={r.id}
          r={r}
          st={st}
          who
          onOpen={onOpen}
          mark={
            some && (
              <input
                type="checkbox"
                class="lvtick"
                aria-label={`เลือกคำขอของ ${r.name}`}
                checked={some.includes(r.id)}
                onChange={() => setSome(some.includes(r.id) ? some.filter((x) => x !== r.id) : [...some, r.id])}
              />
            )
          }
        >
          {r.left !== undefined && (
            <p class="lvstep">
              {r.name}เหลือ{typeName(st, r.type)} {days(r.left + r.mins)} วัน → หลังลา {days(r.left)} วัน
            </p>
          )}
          {!some &&
            (refusing === r.id ? (
              <div class="lvrefuse">
                <input
                  class="lvfind"
                  aria-label="เหตุผลที่ไม่อนุมัติ"
                  value={note}
                  maxLength={300}
                  placeholder="เหตุผลที่ไม่อนุมัติ (ไม่ใส่ก็ได้)"
                  onInput={(e) => setNote((e.target as HTMLInputElement).value)}
                />
                <button
                  type="button"
                  class="btn lvsmall"
                  disabled={busy}
                  onClick={() =>
                    act(
                      { op: 'decide', id: r.id, ok: false, ...(note.trim() ? { note: note.trim() } : {}) },
                      `ไม่อนุมัติคำขอของ ${r.name} แล้ว`,
                      () => {
                        setRefusing(null);
                        setNote('');
                      },
                    )
                  }
                >
                  {busy ? 'กำลังบันทึก…' : 'ยืนยันไม่อนุมัติ'}
                </button>
              </div>
            ) : (
              <div class="lvacts">
                <button
                  type="button"
                  class="btn primary lvsmall"
                  disabled={busy}
                  onClick={() => act({ op: 'decide', id: r.id, ok: true }, `อนุมัติคำขอของ ${r.name} แล้ว`)}
                >
                  {busy ? 'กำลังบันทึก…' : 'อนุมัติ'}
                </button>
                <button type="button" class="btn lvsmall" disabled={busy} onClick={() => setRefusing(r.id)}>
                  ไม่อนุมัติ
                </button>
                <button type="button" class="btn lvsmall" onClick={() => onOpen(r.id)}>
                  ดูทั้งหมด
                </button>
              </div>
            ))}
        </Card>
      ))}
      {undos.length > 0 && (
        <section class="lvlist">
          <h6>ขอยกเลิกวันลาที่อนุมัติไปแล้ว</h6>
          {undos.map((r) => (
            <Card key={r.id} r={r} st={st} who onOpen={onOpen}>
              <div class="lvacts">
                <button
                  type="button"
                  class="btn primary lvsmall"
                  disabled={busy}
                  onClick={() => act({ op: 'undo', id: r.id, ok: true }, `ยกเลิกวันลาของ ${r.name} แล้ว`)}
                >
                  ให้ยกเลิก
                </button>
                <button type="button" class="btn lvsmall" onClick={() => onOpen(r.id)}>
                  ดูทั้งหมด
                </button>
              </div>
            </Card>
          ))}
        </section>
      )}
    </>
  );
}
