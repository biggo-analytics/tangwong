import { useSignal } from '@preact/signals';
import { gameInfoOfTable } from '@tangwong/games';
import { INVITE_TTL_MS, RESET_TTL_MS, type TableSummary } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import * as A from '../art/art.js';
import { activeTable } from '../games/kit/active';
import { invitePicker, resetReq } from '../lib/game-invite';
import type { HouseSession } from '../lib/house';
import { t } from '../lib/i18n';
import { me, toast } from '../lib/store';
import { STATUS_TEXT } from '../world/engine';
import { ensurePerson } from '../world/people';
import '../styles/game-invite.css';
import { Icon, Portrait } from './common';

/**
 * The sound of a game invitation: the sound chosen in the mixer's "ชวนเล่นเกม" row, on that row's level, ringing again
 * every 1.8 s while the window is open. `stopInvite` ends it (accepting, declining, cancelling or running out of time).
 */
const ringInvite = () => A.SFX.ring(INVITE_TTL_MS, 'invite');
const stopInvite = () => A.SFX.stopRing('invite');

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
          'กระดานและคะแนนชนะของทุกคนที่โต๊ะนี้จะล้างเป็น 0 คนที่นั่งอยู่ยังนั่งที่เดิม',
          'The board and everyone’s wins at this table go back to 0. People keep their seats.',
        )}
        {chips && (
          <small>
            {t('เกมที่ใช้ชิป: ชิปที่ลงในตานี้คืนให้ทุกคน', 'Chip games: the chips put in this round go back to everyone.')}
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
export function GameInviteLayer(p: { house: HouseSession; talkBusy: boolean; onGo: (table: string) => void }) {
  const { house } = p;
  const queue = useSignal<Pending[]>([]);
  const out = useSignal<{ to: number; table: string } | null>(null);
  const nameOf = (sid: number) => house.ents.get(sid)?.name ?? t('เพื่อน', 'A friend');
  const summaryOf = (table: string) => house.tables.value.find((x) => x.table === table);

  const cancelOut = (say?: string) => {
    const o = out.peek();
    if (!o) return;
    out.value = null;
    if (house.ents.has(o.to)) house.send({ t: 'game.invite', to: o.to, table: o.table, op: 'end' });
    if (say) toast(say);
  };
  const ask = (to: number, table: string) => {
    cancelOut();
    out.value = { to, table };
    invitePicker.value = null;
    house.send({ t: 'game.invite', to, table, op: 'ask' });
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
      } else if (out.peek()?.to === from) {
        const o = out.peek()!;
        out.value = null;
        if (op === 'no') toast(t(`${nameOf(from)} ยังไม่สะดวกเล่นตอนนี้`, `${nameOf(from)} can’t play right now`));
        else
          toast(
            t(`${nameOf(from)} กำลังมาที่${tableLabel(o.table, summaryOf(o.table))}`, `${nameOf(from)} is on the way`),
          );
      }
    };
    house.onInviteError = (code, reason) => {
      out.value = null;
      if (code === 'invite_wait')
        toast(t(`ชวนบ่อยไปหน่อย รออีก ${reason ?? ''} วินาที`, `Too soon, wait ${reason ?? ''} s`));
      else if (code === 'no_table') toast(t('ไม่พบโต๊ะนี้แล้ว', 'That table is gone'));
      else toast(t('เพื่อนคนนี้ออกจากบ้านไปแล้ว', 'That friend has left the house'));
    };
    return () => {
      house.onGameInvite = undefined;
      house.onInviteError = undefined;
    };
  }, [house]);

  // my own invitation withdraws itself after INVITE_TTL_MS
  useEffect(() => {
    const o = out.value;
    if (!o) return;
    const id = setTimeout(
      () => cancelOut(t('ไม่มีคนตอบ ยกเลิกการชวนแล้ว', 'No answer, invitation cancelled')),
      INVITE_TTL_MS,
    );
    return () => clearTimeout(id);
  }, [out.value]);

  // somebody who left the house takes their invitation (or my invitation to them) with them
  useEffect(() => {
    const here = (sid: number) => house.roster.value.some((x) => x.sid === sid);
    if (queue.peek().some((x) => !here(x.from))) queue.value = queue.peek().filter((x) => here(x.from));
    const o = out.peek();
    if (o && !here(o.to)) {
      out.value = null;
      toast(t('เพื่อนออกจากบ้านไปแล้ว ยกเลิกการชวน', 'They left the house, invitation cancelled'));
    }
  }, [house.roster.value]);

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
    house.send({ t: 'game.invite', to: h.from, table: h.table, op: yes ? 'yes' : 'no' });
    if (yes) p.onGo(h.table);
  };

  const table = invitePicker.value;
  const target = table ? summaryOf(table) : undefined;
  const people = house.roster.value.filter((x) => x.uid !== me.value?.uid);
  const o = out.value;
  const oe = o ? house.ents.get(o.to) : undefined;
  const he = shown ? house.ents.get(shown.from) : undefined;
  return (
    <>
      {table && !o && (
        <Dlg label={t('ชวนเพื่อนมาเล่น', 'Invite a friend')} onClose={() => (invitePicker.value = null)}>
          <h4>{t(`ชวนใครมาเล่น${tableLabel(table, target)}?`, `Invite someone to ${tableLabel(table, target)}`)}</h4>
          <p>{t('คนที่อยู่ในบ้านตอนนี้', 'People in the house now')}</p>
          {people.length === 0 && (
            <p class="gi-empty">{t('ตอนนี้ไม่มีใครอยู่ในบ้านนอกจากคุณ', 'Nobody else is here right now')}</p>
          )}
          <ul class="gi-list">
            {people.map((x) => {
              const there = !!target?.players.some((y) => y.uid === x.uid);
              const busy =
                x.pair || x.call
                  ? t('กำลังคุยอยู่', 'In a conversation')
                  : x.status === 'free'
                    ? t('ว่าง', 'Free')
                    : STATUS_TEXT[x.status];
              return (
                <li key={x.sid}>
                  <Portrait pid={ensurePerson(x.uid, x.name, x.look)} class="gi-por" />
                  <span class="gi-nm">
                    {x.name}
                    <small>{there ? t('อยู่ที่โต๊ะนี้แล้ว', 'Already at this table') : busy}</small>
                  </span>
                  <button type="button" class="gi-mini" disabled={there} onClick={() => ask(x.sid, table)}>
                    {there ? t('อยู่แล้ว', 'Here') : t('ชวน', 'Invite')}
                  </button>
                </li>
              );
            })}
          </ul>
          <div class="gi-row">
            <button type="button" class="gi-btn" data-initial-focus onClick={() => (invitePicker.value = null)}>
              {t('ปิด', 'Close')}
            </button>
          </div>
        </Dlg>
      )}
      {o && (
        <Dlg label={t('กำลังชวนเพื่อน', 'Inviting a friend')}>
          <div class="gi-av gi-ring">{oe && <Portrait pid={ensurePerson(oe.uid, oe.name, oe.look)} />}</div>
          <h4>{t(`กำลังชวน ${nameOf(o.to)}…`, `Inviting ${nameOf(o.to)}…`)}</h4>
          <GameChip text={tableLabel(o.table, summaryOf(o.table))} />
          <p>
            {t('รอเพื่อนตอบ ถ้าไม่ตอบใน 30 วินาทีจะยกเลิกเอง', 'Waiting for an answer. It cancels itself after 30 seconds.')}
          </p>
          <div class="gi-row">
            <button
              type="button"
              class="gi-btn danger"
              data-initial-focus
              onClick={() => cancelOut(t('ยกเลิกการชวนแล้ว', 'Invitation cancelled'))}
            >
              {t('ยกเลิกการชวน', 'Cancel invitation')}
            </button>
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
            'ถ้าทุกคนที่นั่งอยู่ตกลง กระดานและคะแนนชนะจะล้างเป็น 0',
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
