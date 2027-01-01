import { useSignal } from '@preact/signals';
import { gameInfoOfTable } from '@tangwong/games';
import { INVITE_GAP_MS, INVITE_TTL_MS, RESET_TTL_MS, type TableSummary } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import * as A from '../art/art.js';
import { activeTable } from '../games/kit/active';
import { dndNote, dndOn } from '../lib/dnd';
import { invitePicker, resetReq } from '../lib/game-invite';
import type { HouseSession } from '../lib/house';
import { t } from '../lib/i18n';
import { lazyOf } from '../lib/lazy';
import { me, toast } from '../lib/store';
import { STATUS_TEXT } from '../world/engine';
import { ensurePerson } from '../world/people';
import '../styles/game-invite.css';
import { Icon, Portrait } from './common';

const DestinationLinks = lazyOf(() => import('./DestinationLinks').then((m) => m.DestinationLinks), null);

/**
 * The sound of a game invitation: the sound chosen in the mixer's "ชวนเล่นเกม" row, on that row's level, ringing again
 * every 1.8 s while the window is open. `stopInvite` ends it (accepting, declining, cancelling or running out of time).
 */
const ringInvite = () => {
  if (!dndOn()) A.SFX.ring(INVITE_TTL_MS, 'invite');
};
const stopInvite = () => A.SFX.stopRing('invite');

const CHIP: Record<InviteState, () => string> = {
  ringing: () => t('กำลังเรียก…', 'Calling…'),
  yes: () => t('ตอบรับ', 'Accepted'),
  no: () => t('ไม่สะดวก', 'Can’t play'),
  timeout: () => t('ไม่ตอบ', 'No answer'),
  cancel: () => t('ยกเลิก', 'Cancelled'),
  left: () => t('ออกจากบ้าน', 'Left'),
};

const tableLabel = (table: string, summary?: TableSummary) => summary?.name ?? gameInfoOfTable(table)?.name ?? table;

/** A centred dialog over a dimmed backdrop; `Escape` calls `onClose` when given. */
export function Dlg(p: { label: string; onClose?: () => void; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    // an invitation focuses the window itself, so a stray Enter or Space cannot accept it
    (el?.querySelector<HTMLElement>('[data-initial-focus]') ?? el)?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && p.onClose) {
        e.preventDefault();
        p.onClose();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop is not a control
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape covers keyboard users
    <div
      class="modal-wrap gi-wrap"
      onClick={(e) => {
        if (e.target === e.currentTarget) p.onClose?.();
      }}
    >
      <div ref={box} tabIndex={-1} class="gi-card" role="dialog" aria-modal="true" aria-label={p.label}>
        {p.children}
      </div>
    </div>
  );
}

const GameChip = ({ text }: { text: string }) => (
  <div class="gi-game">
    <Icon name="cards" />
    {text}
  </div>
);

/** "เริ่มเกมใหม่ทั้งหมด?": the confirmation before the table is put back to a fresh game. */
export function ResetConfirm(p: { table: string; onClose: () => void }) {
  const chips = gameInfoOfTable(p.table)?.economy === 'chips';
  return (
    <Dlg label={t('เริ่มเกมใหม่ทั้งหมด?', 'Start the game over?')} onClose={p.onClose}>
      <div class="gi-av">
        <Icon name="restart" />
      </div>
      <h4>{t('เริ่มเกมใหม่ทั้งหมด?', 'Start the game over?')}</h4>
      <p class="gi-lead">
        <b>{t('ทุกคนที่นั่งอยู่ต้องตกลงก่อน', 'Everyone seated has to agree first')}</b>
      </p>
      <p>
        {t(
          'เริ่มกระดานใหม่ คะแนนชนะทุกคนที่โต๊ะนี้กลับเป็น 0 ที่นั่งยังเหมือนเดิม',
          'The board and everyone’s wins at this table go back to 0. People keep their seats.',
        )}
        {chips && (
          <small>
            {t(
              'เกมที่ใช้ชิป: ชิปที่แต่ละคนถืออยู่ไม่เปลี่ยน ผลของตาที่จบแล้วไม่ย้อน และแจกไพ่แล้วต้องเล่นให้จบตาก่อน',
              'Chip games: everyone keeps the chips they hold now. Finished rounds are not undone, and once the cards are dealt the round has to be finished first.',
            )}
          </small>
        )}
      </p>
      <div class="gi-row">
        <button type="button" class="gi-btn" data-initial-focus onClick={p.onClose}>
          {t('ไม่ใช่ตอนนี้', 'Not now')}
        </button>
        <button
          type="button"
          class="gi-btn danger"
          onClick={() => {
            activeTable.peek()?.send({ t: 'reset', op: 'ask' });
            p.onClose();
          }}
        >
          {t('เริ่มใหม่', 'Start over')}
        </button>
      </div>
    </Dlg>
  );
}

interface Pending {
  from: number;
  table: string;
  at: number;
}

/**
 * Game invitations for the house screen: the picker opened from a table's header, the "กำลังชวน…" window of the person
 * who asked, and the call-style window of the person asked. `talkBusy` is true while a private-talk or poke card is on
 * screen: an invitation that arrives then waits its turn (still within its 30 s) instead of stacking dialogs.
 */
/** How one invited person has answered. `cancel`, `timeout` and `left` end an invitation that got no answer. */
export type InviteState = 'ringing' | 'yes' | 'no' | 'timeout' | 'cancel' | 'left';
export interface Invited {
  to: number;
  state: InviteState;
}
/** An invitation that is out: one table, several people, each with an answer of their own. */
export interface InviteOut {
  table: string;
  at: number;
  list: Invited[];
}

/** How many more people can be invited: free seats of the table less the people already chosen. */
export const seatsLeft = (summary: TableSummary | undefined, chosen: number) =>
  summary ? Math.max(0, summary.seats - summary.players.length - chosen) : 0;

export function GameInviteLayer(p: {
  house: HouseSession;
  talkBusy: boolean;
  onGo: (table: string) => void;
  /** An invitation just rang, or I answered it (for the system notification). */
  onRung?: (from: number) => void;
  onAnswered?: (from: number) => void;
}) {
  const { house } = p;
  const queue = useSignal<Pending[]>([]);
  const out = useSignal<InviteOut | null>(null);
  /** The people ticked in the picker. */
  const chosen = useSignal<number[]>([]);
  // Session ids are local to this house. Wake up only at the next expiry, even if
  // the picker stays open and no other event causes it to render.
  const cooldowns = useSignal(new Map<number, number>());
  const deadlines = cooldowns.value;
  useEffect(() => {
    if (!deadlines.size) return;
    const timer = setTimeout(
      () => {
        const now = Date.now();
        cooldowns.value = new Map([...cooldowns.peek()].filter(([, until]) => until > now));
      },
      Math.max(0, Math.min(...deadlines.values()) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [deadlines]);
  const closePicker = () => {
    invitePicker.value = null;
    chosen.value = [];
  };
  const nameOf = (sid: number) => house.ents.get(sid)?.name ?? t('เพื่อน', 'A friend');
  const summaryOf = (table: string) => house.tables.value.find((x) => x.table === table);

  const mark = (to: number | 'ringing', state: InviteState) => {
    const o = out.peek();
    if (!o) return;
    out.value = {
      ...o,
      list: o.list.map((x) =>
        (to === 'ringing' ? x.state === 'ringing' : x.to === to && x.state === 'ringing') ? { ...x, state } : x,
      ),
    };
  };
  /** Withdraw every invitation nobody has answered yet. */
  const endRinging = (state: InviteState) => {
    const o = out.peek();
    if (!o) return;
    for (const x of o.list)
      if (x.state === 'ringing' && house.ents.has(x.to))
        house.send({ t: 'game.invite', to: x.to, table: o.table, op: 'end' });
    mark('ringing', state);
  };
  const cancelOut = (say?: string) => {
    endRinging('cancel');
    out.value = null;
    if (say) toast(say);
  };
  const ask = (sids: number[], table: string) => {
    if (out.peek()) cancelOut();
    const now = Date.now();
    closePicker();
    out.value = { table, at: now, list: sids.map((to) => ({ to, state: 'ringing' as const })) };
    const next = new Map(cooldowns.peek());
    for (const to of sids) next.set(to, now + INVITE_GAP_MS);
    cooldowns.value = next;
    for (const to of sids) house.send({ t: 'game.invite', to, table, op: 'ask' });
  };
  /** Once nobody is left to answer, the window closes and says how it went. */
  const settle = () => {
    const o = out.peek();
    if (!o || o.list.some((x) => x.state === 'ringing')) return;
    out.value = null;
    const yes = o.list.filter((x) => x.state === 'yes');
    if (yes.length)
      toast(
        yes.length === 1
          ? t(
              `${nameOf(yes[0]!.to)} กำลังมาที่${tableLabel(o.table, summaryOf(o.table))}`,
              `${nameOf(yes[0]!.to)} is on the way`,
            )
          : t(`${yes.length} คนกำลังมาที่โต๊ะ`, `${yes.length} people are on the way`),
      );
    else if (o.list.every((x) => x.state === 'no'))
      toast(
        o.list.length === 1
          ? t(`${nameOf(o.list[0]!.to)} ยังไม่สะดวกเล่นตอนนี้`, `${nameOf(o.list[0]!.to)} can’t play right now`)
          : t('ทุกคนยังไม่สะดวกเล่นตอนนี้', 'Nobody can play right now'),
      );
    else if (o.list.some((x) => x.state === 'timeout'))
      toast(t('ไม่มีคนตอบ ยกเลิกการชวนแล้ว', 'No answer, invitation cancelled'));
  };

  useEffect(() => {
    house.onGameInvite = (from, table, op) => {
      if (op === 'ask') {
        const mine = me.peek()?.uid;
        if (summaryOf(table)?.players.some((x) => x.uid === mine)) {
          // already at that table: nothing to answer, tell them so they are not left waiting
          house.send({ t: 'game.invite', to: from, table, op: 'yes' });
          return;
        }
        queue.value = [...queue.peek().filter((x) => x.from !== from), { from, table, at: Date.now() }];
      } else if (op === 'end') {
        queue.value = queue.peek().filter((x) => x.from !== from);
      } else if (out.peek()?.table === table && out.peek()?.list.some((x) => x.to === from && x.state === 'ringing')) {
        mark(from, op === 'no' ? 'no' : 'yes');
        settle();
      }
    };
    house.onInviteError = (code, reason) => {
      if (code === 'invite_wait')
        toast(t(`ชวนบ่อยไปหน่อย รออีก ${reason ?? ''} วินาที`, `Too soon, wait ${reason ?? ''} s`));
      else if (code === 'no_table') {
        out.value = null;
        toast(t('ไม่พบโต๊ะนี้แล้ว', 'That table is gone'));
      } else {
        // the house does not say which friend: whoever is no longer here has left
        const o = out.peek();
        if (o) {
          out.value = {
            ...o,
            list: o.list.map((x) => (x.state === 'ringing' && !house.ents.has(x.to) ? { ...x, state: 'left' } : x)),
          };
          settle();
        }
        toast(t('เพื่อนคนนี้ออกจากบ้านไปแล้ว', 'That friend has left the house'));
      }
    };
    return () => {
      house.onGameInvite = undefined;
      house.onInviteError = undefined;
    };
  }, [house]);

  // my invitations withdraw themselves after INVITE_TTL_MS
  const sentAt = out.value?.at;
  useEffect(() => {
    if (sentAt === undefined) return;
    const id = setTimeout(
      () => {
        endRinging('timeout');
        settle();
      },
      Math.max(0, sentAt + INVITE_TTL_MS - Date.now()),
    );
    return () => clearTimeout(id);
  }, [sentAt]);

  // somebody who left the house takes their invitation (or my invitation to them) with them
  useEffect(() => {
    const here = (sid: number) => house.roster.value.some((x) => x.sid === sid);
    if (queue.peek().some((x) => !here(x.from))) queue.value = queue.peek().filter((x) => here(x.from));
    const o = out.peek();
    if (o?.list.some((x) => x.state === 'ringing' && !here(x.to))) {
      out.value = {
        ...o,
        list: o.list.map((x) => (x.state === 'ringing' && !here(x.to) ? { ...x, state: 'left' } : x)),
      };
      toast(t('เพื่อนออกจากบ้านไปแล้ว ยกเลิกการชวน', 'They left the house, invitation cancelled'));
      settle();
    }
  }, [house.roster.value]);

  // the table filled up before everybody answered: the invitations that are left cannot be taken
  useEffect(() => {
    const o = out.peek();
    if (!o?.list.some((x) => x.state === 'ringing')) return;
    const summary = summaryOf(o.table);
    if (summary && summary.players.length >= summary.seats) {
      endRinging('cancel');
      toast(t('โต๊ะเต็มแล้ว ยกเลิกคำชวนที่ยังไม่ตอบ', 'The table is full, the other invitations are cancelled'));
      settle();
    }
  }, [house.tables.value]);

  const head = queue.value[0];
  const shown = head && !p.talkBusy ? head : undefined;
  // ring once when an invitation first appears, and drop one that has waited out its time
  const ringed = useRef('');
  useEffect(() => {
    if (!shown) return;
    const key = `${shown.from}:${shown.at}`;
    if (ringed.current !== key) {
      ringed.current = key;
      ringInvite();
      p.onRung?.(shown.from);
      house.notify(t(`${nameOf(shown.from)} ชวนเล่นเกม`, `${nameOf(shown.from)} invited you to a game`), 'invite', {
        who: nameOf(shown.from),
        uid: house.ents.get(shown.from)?.uid,
      });
    }
    return stopInvite;
  }, [shown?.from, shown?.at]);
  useEffect(() => {
    if (!head) return;
    const id = setTimeout(
      () => {
        queue.value = queue.peek().filter((x) => x !== head);
      },
      Math.max(0, head.at + INVITE_TTL_MS - Date.now()),
    );
    return () => clearTimeout(id);
  }, [head]);

  const answer = (yes: boolean) => {
    const h = shown;
    if (!h) return;
    queue.value = queue.peek().filter((x) => x !== h);
    p.onAnswered?.(h.from);
    house.send({ t: 'game.invite', to: h.from, table: h.table, op: yes ? 'yes' : 'no' });
    if (yes) p.onGo(h.table);
  };

  const table = invitePicker.value;
  const target = table ? summaryOf(table) : undefined;
  const people = house.roster.value.filter((x) => x.uid !== me.value?.uid);
  const o = out.value;
  const he = shown ? house.ents.get(shown.from) : undefined;
  // A player can leave or take a seat while the picker is open. Never send an
  // invitation to an unavailable player or for a seat that no longer exists.
  const seated = new Set(target?.players.map((player) => player.uid));
  const selected = chosen.value
    .filter((sid) => people.some((person) => person.sid === sid && !seated.has(person.uid)))
    .slice(0, seatsLeft(target, 0));
  useEffect(() => {
    if (selected.length !== chosen.peek().length) chosen.value = selected;
  }, [house.roster.value, target]);
  const free = seatsLeft(target, selected.length);
  const toggle = (sid: number) =>
    (chosen.value = chosen.peek().includes(sid) ? chosen.peek().filter((x) => x !== sid) : [...chosen.peek(), sid]);
  const ringing = o?.list.filter((x) => x.state === 'ringing').length ?? 0;
  const accepted = o?.list.filter((x) => x.state === 'yes').length ?? 0;
  return (
    <>
      {table && !o && (
        <Dlg label={t('ชวนเพื่อนมาเล่น', 'Invite a friend')} onClose={closePicker}>
          <h4>{t(`ชวนใครมาเล่น${tableLabel(table, target)}?`, `Invite someone to ${tableLabel(table, target)}`)}</h4>
          <DestinationLinks house={house} target={{ table }} />
          <p>{t('เลือกได้หลายคน คนที่อยู่ในบ้านตอนนี้', 'Pick several people who are in the house now')}</p>
          {people.length === 0 && (
            <p class="gi-empty">{t('ตอนนี้ไม่มีใครอยู่ในบ้านนอกจากคุณ', 'Nobody else is here right now')}</p>
          )}
          <ul class="gi-list">
            {people.map((x) => {
              const there = seated.has(x.uid);
              const on = selected.includes(x.sid);
              const recent = deadlines.has(x.sid);
              const quiet = dndNote(x.dnd);
              const blocked = there || recent || !!quiet || (!on && free <= 0);
              const busy =
                x.pair || x.call
                  ? t('กำลังคุยอยู่', 'In a conversation')
                  : x.status === 'free'
                    ? t('ว่าง', 'Free')
                    : STATUS_TEXT[x.status];
              return (
                <li key={x.sid}>
                  <label class={`gi-pick${blocked ? ' off' : ''}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={blocked}
                      aria-label={x.name}
                      onChange={() => toggle(x.sid)}
                    />
                    <Portrait pid={ensurePerson(x.uid, x.name, x.look)} class="gi-por" />
                    <span class="gi-nm">
                      {x.name}
                      <small>
                        {there
                          ? t('อยู่ที่โต๊ะนี้แล้ว', 'Already at this table')
                          : quiet
                            ? quiet
                            : recent
                              ? t('เพิ่งชวนไป รอสักครู่', 'Just invited, wait a moment')
                              : busy}
                      </small>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div class="gi-seats" aria-live="polite">
            {target
              ? t(`โต๊ะ ${target.seats} ที่ · เลือกได้อีก ${free} คน`, `${target.seats} seats · ${free} more can be picked`)
              : t('ไม่พบโต๊ะนี้', 'Table not found')}
          </div>
          <div class="gi-row">
            <button type="button" class="gi-btn" data-initial-focus onClick={closePicker}>
              {t('ปิด', 'Close')}
            </button>
            <button
              type="button"
              class="gi-btn yes"
              disabled={selected.length === 0}
              onClick={() => ask(selected, table)}
            >
              {t(`ชวน ${selected.length} คน`, `Invite ${selected.length}`)}
            </button>
          </div>
        </Dlg>
      )}
      {o && (
        <Dlg label={t('กำลังชวนเพื่อน', 'Inviting friends')}>
          <h4>{t(`กำลังชวน ${o.list.length} คน…`, `Inviting ${o.list.length} people…`)}</h4>
          <GameChip text={tableLabel(o.table, summaryOf(o.table))} />
          <ul class="gi-list gi-status">
            {o.list.map((x) => {
              const e = house.ents.get(x.to);
              return (
                <li key={x.to}>
                  {e && <Portrait pid={ensurePerson(e.uid, e.name, e.look)} class="gi-por" />}
                  <span class="gi-nm">{nameOf(x.to)}</span>
                  <span class={`gi-chip ${x.state}`}>{CHIP[x.state]()}</span>
                </li>
              );
            })}
          </ul>
          <p>
            {t('รอเพื่อนตอบ ถ้าไม่ตอบใน 30 วินาทีจะยกเลิกเอง', 'Waiting for answers. Each cancels itself after 30 seconds.')}
          </p>
          <div class="gi-row">
            <button
              type="button"
              class="gi-btn danger"
              data-initial-focus
              disabled={ringing === 0}
              onClick={() => {
                endRinging('cancel');
                settle();
              }}
            >
              {t('ยกเลิกที่ยังไม่ตอบ', 'Cancel the unanswered')}
            </button>
            {accepted > 0 && (
              <button
                type="button"
                class="gi-btn yes"
                onClick={() => {
                  endRinging('cancel');
                  out.value = null;
                  if (activeTable.peek()?.table !== o.table) p.onGo(o.table);
                }}
              >
                {t('ไปที่โต๊ะ', 'Go to the table')}
              </button>
            )}
          </div>
          <div class="gi-bar">
            <b />
          </div>
        </Dlg>
      )}
      {shown && (
        <Dlg label={t(`${nameOf(shown.from)} ชวนเล่นเกม`, `${nameOf(shown.from)} invites you to a game`)}>
          <div class="gi-av gi-ring">{he && <Portrait pid={ensurePerson(he.uid, he.name, he.look)} />}</div>
          <h4>{t(`${nameOf(shown.from)} ชวนเล่นเกม`, `${nameOf(shown.from)} invites you to play`)}</h4>
          <GameChip text={tableLabel(shown.table, summaryOf(shown.table))} />
          <div class="gi-row">
            <button type="button" class="gi-btn" onClick={() => answer(false)}>
              {t('ไม่สะดวก', 'Not now')}
            </button>
            <button type="button" class="gi-btn yes" onClick={() => answer(true)}>
              {t('ไปเล่น', 'Play')}
            </button>
          </div>
          <div class="gi-bar">
            <b />
          </div>
        </Dlg>
      )}
    </>
  );
}

/**
 * The two windows of a "start over" request, shown to the people seated at the table: the vote of everybody else
 * ("<name> ขอเริ่มเกมใหม่", ไม่ตกลง / ตกลง) and, for the asker (or a person who already agreed), the waiting window with
 * the answers so far. The server drops the request after RESET_TTL_MS; the bar only shows how long is left.
 */
export function ResetVote() {
  const req = resetReq.value;
  const mine = me.value?.uid;
  const you = req?.voters.find((x) => x.uid === mine);
  if (!req || !you) return null;
  const send = (op: 'yes' | 'no' | 'end') => activeTable.peek()?.send({ t: 'reset', op });
  const asker = req.voters.find((x) => x.uid === req.by)?.name ?? '';
  const yes = req.voters.filter((x) => x.yes).length;
  const count = t(`ตกลงแล้ว ${yes} จาก ${req.voters.length} คน`, `${yes} of ${req.voters.length} agreed`);
  // the bar starts where the server's clock is, not at full, for a person whose window opens late
  const left = Math.max(0, Math.min(RESET_TTL_MS, req.until - Date.now()));
  const bar = (
    <div class="gi-bar">
      <b style={{ animationDuration: `${left}ms` }} />
    </div>
  );
  if (!you.yes)
    return (
      <Dlg label={t(`${asker} ขอเริ่มเกมใหม่`, `${asker} asks to start over`)}>
        <div class="gi-av gi-ring">
          <Icon name="restart" />
        </div>
        <h4>{t(`${asker} ขอเริ่มเกมใหม่`, `${asker} wants to start over`)}</h4>
        <p>
          {t(
            'ถ้าทุกคนที่โต๊ะตกลง จะเริ่มกระดานใหม่และล้างคะแนนชนะเป็น 0',
            'If everyone seated agrees, the board and win counts go back to 0.',
          )}
        </p>
        <div class="gi-game">{count}</div>
        <div class="gi-row">
          <button type="button" class="gi-btn" onClick={() => send('no')}>
            {t('ไม่ตกลง', 'No')}
          </button>
          <button type="button" class="gi-btn yes" onClick={() => send('yes')}>
            {t('ตกลง', 'Agree')}
          </button>
        </div>
        <div class="gi-timer">{t('ถ้าไม่ครบใน 30 วินาทีจะยกเลิกเอง', 'Cancels itself after 30 seconds')}</div>
        {bar}
      </Dlg>
    );
  const waiting = req.voters.filter((x) => !x.yes);
  return (
    <Dlg label={t('รอทุกคนตกลง', 'Waiting for everyone')}>
      <div class="gi-av">
        <Icon name="restart" />
      </div>
      <h4>{t('รอทุกคนตกลง…', 'Waiting for everyone…')}</h4>
      <div class="gi-game">{count}</div>
      <div class="gi-wait">
        {waiting.map((x) => (
          <div key={x.uid}>{t(`${x.name} · รอตอบ`, `${x.name} · waiting`)}</div>
        ))}
      </div>
      {req.by === mine && (
        <div class="gi-row">
          <button type="button" class="gi-btn danger" data-initial-focus onClick={() => send('end')}>
            {t('ยกเลิกคำขอ', 'Cancel request')}
          </button>
        </div>
      )}
      {bar}
    </Dlg>
  );
}
