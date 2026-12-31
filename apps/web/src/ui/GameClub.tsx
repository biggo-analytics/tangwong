import { legalMoves } from '@tangwong/games';
import type { ClubAction, ClubEvent, ClubMatch, ClubView, Member } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { ConfirmButton, Toggle } from './common';
import '../styles/game-club.css';

type Send = (action: ClubAction) => void;
const names = { xo: 'โอเอ็กซ์', hos: 'หมากฮอสไทย' };
const when = (at: number) =>
  new Date(at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Board({
  match,
  event,
  uid,
  busy,
  send,
}: {
  match: ClubMatch;
  event: ClubEvent;
  uid: string;
  busy: boolean;
  send: Send;
}) {
  const [path, setPath] = useState<number[]>([]);
  const state = match.state;
  const xo = 'line' in state;
  const mine = !match.winner && state.turn !== null && match.players[state.turn] === uid;
  const turn = { id: event.id, round: event.rounds.length - 1, revision: match.revision };
  const options =
    !xo && mine && state.turn !== null
      ? legalMoves(state.board, state.turn).filter((m) => path.every((s, i) => m.path[i] === s))
      : [];
  const play = (i: number) => {
    if (xo) return send({ t: 'play', ...turn, path: [i] });
    if (path.includes(i) && !options.some((m) => m.path[path.length] === i)) return setPath([]);
    const next = [...path, i];
    if (options.some((m) => m.path[path.length] === i && m.path.length === next.length))
      send({ t: 'play', ...turn, path: next });
    else setPath(next);
  };
  const seat = match.players.indexOf(uid);
  return (
    <div class="club-play">
      {!match.winner && (
        <p>
          <strong>{mine ? 'ถึงตาคุณ' : 'รออีกฝ่ายเดิน'}</strong> · คุณคือ {xo ? (seat ? 'O' : 'X') : seat ? 'สีแดง' : 'สีครีม'} ·
          ถึง {when(match.due)}
        </p>
      )}
      {!match.winner && state.round > 1 && <small>เสมอ เริ่มกระดานที่ {state.round} โดยสลับคนเริ่ม</small>}
      <div class={`club-board ${xo ? 'xo' : 'hos'}`}>
        {state.board.map((cell, i) => {
          const allowed = mine && (xo ? !cell : options.some((m) => m.path[path.length] === i));
          const piece = xo ? ['', 'X', 'O'][cell] : ['', 'ครีม', 'แดง', 'ฮอสครีม', 'ฮอสแดง'][cell];
          return (
            <button
              key={i}
              type="button"
              aria-label={`ช่อง ${i + 1} ${piece || 'ว่าง'}`}
              disabled={busy || (!allowed && !path.includes(i))}
              class={`${xo && state.line?.includes(i) ? 'win' : ''} ${path.includes(i) ? 'picked' : ''} ${allowed ? 'target' : ''} ${(Math.floor(i / 8) + i) % 2 ? 'dark' : ''}`}
              onClick={() => play(i)}
            >
              {xo ? piece : cell ? <span class={cell % 2 ? 'cream' : 'red'}>{cell > 2 ? '★' : ''}</span> : null}
            </button>
          );
        })}
      </div>
      {!match.winner && (
        <div class="club-row">
          {!xo && mine && (
            <small>{path.length ? 'เลือกจุดลงต่อจนครบ กดตัวเดิมเพื่อยกเลิก' : 'เลือกหมากที่มีขอบ แล้วเลือกช่องลง'}</small>
          )}
          <ConfirmButton
            label="ยอมแพ้"
            confirm="ยืนยันยอมแพ้"
            disabled={busy}
            onConfirm={() => send({ t: 'resign', ...turn })}
          />
        </div>
      )}
    </div>
  );
}

interface EventProps {
  event: ClubEvent;
  uid: string;
  name: (uid: string) => string;
  send: Send;
  busy: boolean;
}

function EventCard({ event: e, uid, name, send, busy }: EventProps) {
  const [review, setReview] = useState('');
  const joined = e.accepted.includes(uid);
  const current = e.rounds.at(-1)?.find((m) => m.players.includes(uid));
  return (
    <section class="club-box">
      <h3>
        {names[e.game]} · {e.invited.length > 2 ? `ทัวร์นาเมนต์ ${e.invited.length} คน` : 'เกมคู่'} · {e.hours} ชม./ตา
      </h3>
      <p class="fine">
        {name(e.invited[0]!)} ชวนเมื่อ {when(e.created)}
      </p>
      {e.champion && <p class="club-winner">🏆 ผู้ชนะ {name(e.champion)}</p>}
      {!e.rounds.length && (
        <>
          <p>
            ตอบรับแล้ว {e.accepted.length}/{e.invited.length} · เริ่มเมื่อครบทุกคน
          </p>
          <p>{e.invited.map((u) => `${name(u)}${e.accepted.includes(u) ? ' ✓' : ''}`).join(' · ')}</p>
          <div class="club-row">
            {!joined && (
              <button
                type="button"
                class="btn sm primary"
                disabled={busy}
                onClick={() => send({ t: 'accept', id: e.id })}
              >
                ตอบรับ
              </button>
            )}
            <ConfirmButton
              label={joined ? 'ยกเลิกคำชวน' : 'ปฏิเสธ'}
              confirm="ยกเลิกทั้งวง"
              disabled={busy}
              onConfirm={() => send({ t: 'decline', id: e.id })}
            />
          </div>
        </>
      )}
      {e.rounds.map((round, i) => (
        <div key={i} class="club-round">
          <b>{round.length === 1 ? (e.invited.length === 2 ? 'คู่เล่น' : 'รอบชิงชนะเลิศ') : `รอบ ${i + 1}`}</b>
          {round.map((m) => (
            <div class="club-row" key={m.players[0]}>
              <span>
                {name(m.players[0])} กับ {name(m.players[1])}
              </span>
              <small>
                {m.winner
                  ? `${name(m.winner)} ชนะ${m.reason === 'timeout' ? ' (หมดเวลา)' : m.reason === 'resign' ? ' (อีกฝ่ายยอมแพ้)' : ''}`
                  : `ตา ${name(m.players[m.state.turn!])}`}
              </small>
              {m.winner && (
                <div class="club-last">
                  <button
                    class="btn sm"
                    type="button"
                    aria-expanded={review === i + m.players[0]}
                    onClick={() => setReview(review === i + m.players[0] ? '' : i + m.players[0])}
                  >
                    {review === i + m.players[0] ? 'ซ่อนกระดาน' : 'ดูกระดานสุดท้าย'}
                  </button>
                  {review === i + m.players[0] && <Board match={m} event={e} uid={uid} busy send={send} />}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
      {current && !current.winner && (
        <Board
          key={`${e.rounds.length}:${current.revision}`}
          match={current}
          event={e}
          uid={uid}
          busy={busy}
          send={send}
        />
      )}
    </section>
  );
}

export function GameClub({ house, members, back }: { house: HouseSession; members: Member[]; back: () => void }) {
  const [view, setView] = useState<ClubView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'mine' | 'new' | 'block'>('mine');
  const [game, setGame] = useState<ClubEvent['game']>('xo');
  const [hours, setHours] = useState<ClubEvent['hours']>(24);
  const [selected, setInvite] = useState<string[]>([]);
  const seq = useRef(0);
  const revision = house.clubRevision.value;
  const uid = house.uid;
  const people = members.filter((m) => m.uid !== uid);
  const invite = selected.filter((u) => people.some((m) => m.uid === u) && !view?.blocked.includes(u));
  const former = view?.blocked.filter((u) => !people.some((m) => m.uid === u)) ?? [];
  const name = (u: string) => members.find((m) => m.uid === u)?.name ?? 'สมาชิก';
  const read = async () => {
    const request = ++seq.current;
    try {
      const latest = await api.gameClub(house.id);
      if (request === seq.current) setView(latest);
    } catch (e) {
      if (request === seq.current) setError(errorText(e));
    }
  };
  useEffect(() => {
    if (!busy) void read();
  }, [revision, house.status.value]);
  const send = async (a: ClubAction) => {
    if (busy) return;
    seq.current++;
    setBusy(true);
    setError('');
    try {
      const result = await api.gameClub(house.id, a);
      setView(result);
      if (a.t === 'create') {
        setTab('mine');
        setInvite([]);
      }
      if (a.t === 'block') setInvite(invite.filter((u) => u !== a.uid));
    } catch (e) {
      setError(errorText(e));
      void read();
    } finally {
      setBusy(false);
      if (house.clubRevision.peek() !== revision) void read();
    }
  };
  return (
    <>
      <nav class="gallery-tools club-nav">
        <button type="button" class="btn sm" onClick={back}>
          ‹ วงเกม
        </button>
        <div class="club-row">
          {(
            [
              ['mine', 'เกมของฉัน'],
              ['new', 'ชวนเล่น'],
              ['block', 'บล็อกผู้เล่น'],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              class={`btn sm ${tab === key ? 'primary' : ''}`}
              aria-pressed={tab === key}
              onClick={() => {
                setTab(key);
                setError('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </nav>
      <div class="gallery-scroll" key={tab}>
        <div class="club-content">
          {error && (
            <p role="alert">
              {error}{' '}
              <button
                type="button"
                class="btn sm"
                onClick={() => {
                  setError('');
                  void read();
                }}
              >
                โหลดใหม่
              </button>
            </p>
          )}
          {!view && !error && <p>กำลังโหลด…</p>}
          {view && tab === 'mine' && (
            <>
              {!view.events.length && (
                <div class="club-box">
                  <h3>เล่นตาต่อไปได้แม้เพื่อนไม่ออนไลน์</h3>
                  <p>ชวนเพื่อนเล่นโอเอ็กซ์หรือหมากฮอสไทยแบบตัวต่อตัว หรือจัดทัวร์นาเมนต์ 4 หรือ 8 คน</p>
                  <button class="btn sm primary" type="button" onClick={() => setTab('new')}>
                    ชวนเล่นเกมแรก
                  </button>
                </div>
              )}
              {view.events.map((e) => (
                <EventCard key={e.id} event={e} uid={uid} name={name} send={send} busy={busy} />
              ))}
            </>
          )}
          {view && tab === 'new' && (
            <section class="club-box">
              <h3>ชวนเพื่อนเข้าวงส่วนตัว</h3>
              <p>เลือกเพื่อน 1 คนเพื่อเล่นเป็นคู่ หรือ 3 หรือ 7 คนเพื่อแข่งแบบแพ้คัดออก ระบบจับคู่ตามลำดับที่เลือก คุณอยู่คู่แรก</p>
              <div class="club-row">
                <label class="field">
                  เกม
                  <select value={game} onChange={(e) => setGame(e.currentTarget.value === 'hos' ? 'hos' : 'xo')}>
                    <option value="xo">โอเอ็กซ์</option>
                    <option value="hos">หมากฮอสไทย</option>
                  </select>
                </label>
                <label class="field">
                  เวลาเดินแต่ละตา
                  <select value={hours} onChange={(e) => setHours(e.currentTarget.value === '72' ? 72 : 24)}>
                    <option value="24">24 ชั่วโมง</option>
                    <option value="72">72 ชั่วโมง</option>
                  </select>
                </label>
              </div>
              <div class="club-picker rtoggles">
                {people
                  .filter((m) => !view.blocked.includes(m.uid))
                  .map((m) => (
                    <Toggle
                      key={m.uid}
                      label={m.name}
                      checked={invite.includes(m.uid)}
                      disabled={invite.length >= 7 && !invite.includes(m.uid)}
                      onChange={(on) => setInvite(on ? [...invite, m.uid] : invite.filter((u) => u !== m.uid))}
                    />
                  ))}
              </div>
              {invite.length > 0 ? (
                <p>ลำดับผู้เล่น · {[uid, ...invite].map(name).join(' → ')}</p>
              ) : (
                <p class="fine">เลือกเพื่อนในบ้านเพื่อเริ่ม ถ้ายังไม่มีเพื่อน ให้ชวนเข้าบ้านก่อน</p>
              )}
              <p class="fine">คำชวนมีอายุ 7 วัน ทุกคนต้องตอบรับก่อนเริ่ม ตาที่หมดเวลาแพ้ทันที ถ้าเสมอจะสลับคนเริ่ม ไม่ใช้ชิป</p>
              <button
                type="button"
                disabled={busy || ![1, 3, 7].includes(invite.length)}
                class="btn primary"
                onClick={() => send({ t: 'create', game, hours, invite })}
              >
                {invite.length > 1 ? `ชวนแข่งทัวร์นาเมนต์ ${invite.length + 1} คน` : 'ส่งคำชวน'}
              </button>
            </section>
          )}
          {view && tab === 'block' && (
            <section class="club-box">
              <h3>บล็อกคำชวนเล่นเกม</h3>
              <p>หยุดคำชวนเข้าวงระหว่างคุณสองคนและการสร้างเกมข้ามวันร่วมกัน คำชวนข้ามวันที่ค้างอยู่ด้วยกันจะถูกยกเลิก เกมที่เริ่มแล้วเล่นต่อได้</p>
              <p class="fine">หากต้องการห้ามเข้าหรือดูโต๊ะเกมสด ให้ผู้มีสิทธิ์จัดวงเกมแก้สิทธิ์เข้าวงที่โต๊ะนั้น</p>
              {people.map((m) => (
                <Toggle
                  key={m.uid}
                  label={m.name}
                  disabled={busy}
                  checked={view.blocked.includes(m.uid)}
                  onChange={(on) => send({ t: 'block', uid: m.uid, on })}
                />
              ))}
              {former.map((u) => (
                <Toggle
                  key={u}
                  label={`สมาชิกที่ออกไปแล้ว · ${u.slice(-6)}`}
                  disabled={busy}
                  checked
                  onChange={() => send({ t: 'block', uid: u, on: false })}
                />
              ))}
              {!people.length && !former.length && <p>ยังไม่มีสมาชิกคนอื่น</p>}
              <p class="fine">ถ้าคนที่บล็อกออกจากบ้านแล้วกลับมา การบล็อกยังมีผล</p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
