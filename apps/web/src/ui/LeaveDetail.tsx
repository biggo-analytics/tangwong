import { LV_FILES_MAX, type LvAct, type LvReq, type LvState, type Member } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { ConfirmButton, Icon } from './common';
import { Avatar, Card2, days, length, useAct } from './LeaveKit';
import { dayName, memberName, PAY_TEXT, Papers, Pill, stamp, stepText, thaiDay, typeName, when } from './LeaveParts';

// One leave request with everything about it (ADR 0056): the facts, its documents, who else is away, what happened to
// it so far and what comes next, and what this person can do with it now.

/** What happened, the colour of its mark and its picture. */
const ACTS: Record<LvAct, [text: string, tone: '' | 'ok' | 'no' | 'ask', icon: string]> = {
  new: ['ยื่นคำขอ', '', 'send'],
  auto: ['แจ้งลา', 'ok', 'check'],
  edit: ['แก้ไขแล้วส่งใหม่', '', 'pencil'],
  ok: ['อนุมัติ', 'ok', 'check'],
  no: ['ไม่อนุมัติ', 'no', 'close'],
  back: ['ส่งกลับให้แก้ไข', 'ask', 'back'],
  cancel: ['ยกเลิก', 'no', 'close'],
  undo: ['ขอยกเลิกวันลา', 'ask', 'restart'],
  undone: ['ยอมให้ยกเลิก', 'no', 'close'],
  kept: ['ไม่ยอมให้ยกเลิก', 'ok', 'check'],
  keep: ['เปลี่ยนใจ ไม่ยกเลิกแล้ว', 'ok', 'check'],
  remind: ['ระบบส่งเตือน', '', 'bell'],
  nudge: ['ฝากเตือนผู้อนุมัติ', '', 'bell'],
  rise: ['ขอให้เจ้าของบ้านช่วยตอบ', 'ask', 'up'],
  file: ['แนบเอกสาร', '', 'clip'],
  unfile: ['เอาเอกสารออก', '', 'clip'],
};

export function LeaveDetail(props: {
  house: HouseSession;
  st: LvState;
  id: number;
  members: Member[];
  onOpen: (id: number) => void;
  /** It is not there any more, or not for this person. */
  onGone: () => void;
  onEdit: (r: LvReq) => void;
}) {
  const { house, st, id, members } = props;
  const last = house.lvReq.value;
  const err = house.lvError.value;
  const seen = useRef(err);
  const say = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const { busy, act } = useAct(house);
  // asked for again whenever the house says that something about leave has changed
  useEffect(() => {
    house.send({ t: 'lv', action: { op: 'open', id } });
  }, [house, id, st]);
  useEffect(() => setNote(''), [id]);
  useEffect(() => {
    if (err !== seen.current && err?.code === 'lv_gone') props.onGone();
    seen.current = err;
  }, [err]);
  if (last?.req.id !== id) return <p class="lvempty">กำลังโหลด</p>;

  const { req: r, log, way, files, mates, returns } = last;
  const type = st.cfg.types.find((t) => t.id === r.type);
  const live = r.status === 'wait' || r.status === 'ok';
  const waits = (r.waits ?? []).map((uid) => memberName(members, uid)).join(' หรือ ');
  // leave that has begun is taken back by whoever approved it
  const begun = r.status === 'ok' && !r.auto && r.steps > 0 && r.from <= st.today;
  const nudged = log.some((l) => l.act === 'nudge' && thaiDay(l.at) === st.today);
  const next = [...st.inbox, ...(st.undos ?? [])].filter((x) => x.id !== id);
  const words = note.trim() ? { note: note.trim() } : {};
  const clear = () => setNote('');
  const word = (label: string, hint: string) => (
    <input
      ref={say}
      class="lvfind lvsay"
      aria-label={label}
      placeholder={hint}
      value={note}
      maxLength={300}
      onInput={(e) => setNote((e.target as HTMLInputElement).value)}
    />
  );
  const giveBack = () => {
    if (words.note) return act({ op: 'back', id, note: words.note }, `ส่งกลับให้ ${r.name} แก้ไขแล้ว`, clear);
    toast('เขียนก่อนว่าต้องแก้อะไร', 2500);
    say.current?.focus();
  };
  const facts: [string, string | undefined | false][] = [
    ['เหตุผล', r.reason],
    ['ฝากงานไว้กับ', r.cover && (r.cover === house.uid ? 'คุณ' : memberName(members, r.cover))],
    ['กลับมาทำงาน', live && returns && dayName(returns)],
    ['ค่าจ้าง', type?.pay && PAY_TEXT[type.pay]],
    ['วันลาที่เหลือ', r.left !== undefined && `${days(r.left)} วัน${live ? ' หลังลาครั้งนี้' : ''}`],
    ['ยื่นแทนโดย', r.filer],
    ['แจ้งให้รู้', r.auto && way.map((s) => stepText(s, members)).join(', ')],
  ];
  return (
    <>
      <div class="lvtop">
        <Avatar name={r.name} />
        <span class="lvl">
          <b>{r.name}</b>
          <small>
            {typeName(st, r.type)}
            {r.no ? ` · เลขที่ ${r.no}` : ''}
          </small>
        </span>
        <Pill r={r} />
        <p>
          <b>{when(r, true)}</b>
          <span>{length(r.mins)}</span>
        </p>
      </div>
      {r.back && (
        <p class="lvwarn" role="status">
          <b>{r.back.by} ขอให้แก้ไข</b>
          {r.back.note ? ` ${r.back.note}` : ''}
        </p>
      )}
      {r.undo && (
        <p class="lvwarn" role="status">
          <b>ขอยกเลิกวันลานี้</b>
          {r.undo.note ? ` ${r.undo.note}` : ''}
        </p>
      )}
      {r.needDoc && <p class="lvwarn">ลาประเภทนี้ต้องมีเอกสาร เช่น ใบรับรองแพทย์ ยังไม่ได้แนบ</p>}
      {facts.some(([, v]) => v) && (
        <dl class="lvfacts">
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
        </dl>
      )}
      {(files.length > 0 || (r.mine && live)) && (
        <Card2 title={files.length ? `เอกสาร ${files.length} จาก ${LV_FILES_MAX}` : 'เอกสาร'}>
          <Papers
            house={house}
            files={files}
            disabled={busy}
            onAdd={
              r.mine && live
                ? (more) => act({ op: 'file', id, files: more.map((f) => f.id) }, 'แนบเอกสารแล้ว')
                : undefined
            }
            onRemove={
              r.mine && r.status === 'wait' ? (f) => act({ op: 'file.del', file: f.id }, 'เอาเอกสารออกแล้ว') : undefined
            }
          />
        </Card2>
      )}
      {mates && live && (
        <Card2 title="คนอื่นที่ลาช่วงเดียวกัน">
          {!mates.length && <p class="lvnone">ไม่มีใครลาช่วงนี้</p>}
          {mates.map((m) => (
            <div key={`${m.uid}${m.from}${m.part}`} class="lvmate">
              <Avatar name={m.name} />
              <span class="lvl">
                <b>{m.name}</b>
                <small>
                  {when(m)}
                  {m.wait ? ' · ยังไม่อนุมัติ' : ''}
                </small>
              </span>
            </div>
          ))}
        </Card2>
      )}
      {log.length > 0 && (
        <Card2 title="ความคืบหน้า">
          <ol class="lvline">
            {log.map((l, i) => {
              const [text, tone, icon] = ACTS[l.act];
              return (
                <li key={i} class={tone}>
                  <i>
                    <Icon name={icon} />
                  </i>
                  <span class="lvl">
                    <b>
                      {text}
                      {l.act === 'ok' && r.steps > 1 ? ` ขั้นที่ ${(l.step ?? 0) + 1}` : ''}
                    </b>
                    <small>
                      {l.by ? `${l.by} · ` : ''}
                      {stamp(l.at)}
                    </small>
                    {l.note && <q>{l.note}</q>}
                  </span>
                </li>
              );
            })}
            {r.back ? (
              <Next text={`รอ ${r.name} แก้ไขแล้วส่งใหม่`} now />
            ) : r.undo ? (
              <Next text={`รอ ${waits} ตอบเรื่องยกเลิก`} now />
            ) : (
              r.status === 'wait' &&
              way
                .slice(r.step)
                .map((s, i) => (
                  <Next
                    key={i}
                    now={i === 0}
                    text={i ? stepText(s, members) : `รอ ${stepText(s, members)}`}
                    hint={r.steps > 1 ? `ขั้นที่ ${r.step + i + 1} จาก ${r.steps}` : ''}
                  />
                ))
            )}
          </ol>
        </Card2>
      )}
      {r.can && (
        <div class="lvanswer">
          {word(`ข้อความถึง ${r.name}`, `ข้อความถึง ${r.name}${r.undo ? '' : ' (ต้องเขียนถ้าส่งกลับ)'}`)}
          {r.undo ? (
            <div class="lvdo">
              <button
                type="button"
                class="btn primary"
                disabled={busy}
                onClick={() => act({ op: 'undo', id, ok: true, ...words }, `ยกเลิกวันลาของ ${r.name} แล้ว`, clear)}
              >
                ให้ยกเลิก
              </button>
              <button
                type="button"
                class="btn lvno"
                disabled={busy}
                onClick={() => act({ op: 'undo', id, ok: false, ...words }, 'วันลานี้ยังอยู่เหมือนเดิม', clear)}
              >
                ไม่ให้ยกเลิก
              </button>
            </div>
          ) : (
            <div class="lvdo">
              <button
                type="button"
                class="btn primary"
                disabled={busy}
                onClick={() => act({ op: 'decide', id, ok: true, ...words }, `อนุมัติคำขอของ ${r.name} แล้ว`, clear)}
              >
                <Icon name="check" /> อนุมัติ
              </button>
              <button type="button" class="btn" disabled={busy} onClick={giveBack}>
                ส่งกลับให้แก้ไข
              </button>
              <button
                type="button"
                class="btn lvno"
                disabled={busy}
                onClick={() => act({ op: 'decide', id, ok: false, ...words }, `ไม่อนุมัติคำขอของ ${r.name} แล้ว`, clear)}
              >
                ไม่อนุมัติ
              </button>
            </div>
          )}
        </div>
      )}
      {r.mine && r.status === 'ok' && !r.undo && word('เหตุผลที่ยกเลิก', 'เหตุผล ถ้าจะยกเลิก (ไม่ใส่ก็ได้)')}
      {r.mine && live && (
        <div class="lvdo">
          {r.status === 'wait' && (r.back || r.step === 0) && (
            <button
              type="button"
              class={r.back ? 'btn primary' : 'btn'}
              disabled={busy}
              onClick={() => props.onEdit(r)}
            >
              <Icon name="pencil" /> {r.back ? 'แก้ไขแล้วส่งใหม่' : 'แก้ไขคำขอ'}
            </button>
          )}
          {!!waits && (
            <button
              type="button"
              class="btn"
              disabled={busy || nudged}
              onClick={() => act({ op: 'nudge', id }, `เตือน ${waits} แล้ว`)}
            >
              <Icon name="bell" /> {nudged ? 'เตือนแล้ววันนี้' : 'เตือนผู้อนุมัติ'}
            </button>
          )}
          {r.undo ? (
            <button
              type="button"
              class="btn"
              disabled={busy}
              onClick={() => act({ op: 'keep', id }, 'วันลานี้ยังอยู่เหมือนเดิม')}
            >
              ไม่ยกเลิกแล้ว
            </button>
          ) : (
            <ConfirmButton
              class="btn lvno"
              disabled={busy}
              label={r.status === 'wait' ? 'ยกเลิกคำขอ' : begun ? 'ขอยกเลิกวันลา' : 'ยกเลิกวันลา'}
              confirm="กดอีกครั้งเพื่อยืนยัน"
              onConfirm={() =>
                act(
                  { op: 'cancel', id, ...words },
                  begun ? 'ส่งคำขอยกเลิกแล้ว รอผู้อนุมัติตอบ' : r.status === 'wait' ? 'ยกเลิกคำขอแล้ว' : 'ยกเลิกวันลาแล้ว',
                  clear,
                )
              }
            />
          )}
        </div>
      )}
      {!r.can && !r.mine && next[0] && (
        <button type="button" class="btn lvsend" onClick={() => props.onOpen(next[0]!.id)}>
          คำขอถัดไปที่รอคุณ ({next.length}) <Icon name="chev" />
        </button>
      )}
    </>
  );
}

/** What has not happened yet: what it waits for now, and the steps after that. */
function Next(props: { text: string; now?: boolean; hint?: string }) {
  return (
    <li class={props.now ? 'now' : 'later'}>
      <i />
      <span class="lvl">
        <b>{props.text}</b>
        {props.hint && <small>{props.hint}</small>}
      </span>
    </li>
  );
}
