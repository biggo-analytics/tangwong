import { botsAllowed } from '@tangwong/games';
import type { TableSummary } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { invitePicker } from '../../lib/game-invite';
import { t } from '../../lib/i18n';
import { me } from '../../lib/store';
import { Icon } from '../../ui/common';
import { ResetConfirm, ResetVote } from '../../ui/GameInvite';
import { HowToButton } from '../../ui/HowToButton';
import type { TableVoice } from './types';
import { Watchers } from './Watchers';

/**
 * The top bar every table shares: back, the table's name, a status line, the game's own tools and the
 * rules button. `sub` is the game's status ("ตาที่ 3 · เจ้ามือ คุณ"); the bar adds the pending-rules,
 * people-only and reconnecting notes.
 */
export function TableHeader(p: {
  /** Shown until the house list says the table's name. */
  title: string;
  summary: TableSummary | undefined;
  sub: ComponentChildren;
  pending: boolean;
  offline: boolean;
  backLabel: string;
  onBack: () => void;
  openRules: () => void;
  /** The game draws its own วิธีเล่น button (stumps has a pictured one). */
  ownHelp?: boolean;
  /** My mic, from the house call: the bar shows a mic button so nobody has to leave the game to mute. */
  voice?: TableVoice;
  children?: ComponentChildren;
}) {
  const [resetting, setResetting] = useState(false);
  const seated = !!p.summary?.players?.some((x) => x.uid && x.uid === me.value?.uid);
  return (
    <>
      <header class="t-head">
        <button type="button" class="btn sm t-back" aria-label={p.backLabel} onClick={p.onBack}>
          <Icon name="back" />
          <span class="t-back-l">{p.backLabel}</span>
        </button>
        <div class="t-title">
          <h2>{p.summary?.name ?? p.title}</h2>
          <p>
            {p.sub}
            {p.pending && <em class="t-next"> · กติกาใหม่เริ่มตาหน้า</em>}
            {!botsAllowed(p.summary?.rules) && (
              <em class="t-nobots" title="เจ้าของบ้านหรือผู้ช่วยดูแลปิดการเติมบอทของวงนี้">
                {' '}
                · เล่นกับคนเท่านั้น
              </em>
            )}
            {p.offline && ' · กำลังต่อใหม่…'}
          </p>
        </div>
        <div class="t-tools">
          <Watchers summary={p.summary} />
          {p.voice && (
            <button
              type="button"
              class="t-mic"
              aria-pressed={p.voice.mic.value}
              aria-label={p.voice.mic.value ? 'ไมค์เปิด' : 'ไมค์ปิด'}
              title={p.voice.mic.value ? 'ปิดไมค์' : 'เปิดไมค์'}
              onClick={p.voice.toggleMic}
            >
              <Icon name={p.voice.mic.value ? 'mic' : 'micOff'} />
              <span class="t-mic-l">{p.voice.mic.value ? 'ไมค์เปิด' : 'ไมค์ปิด'}</span>
            </button>
          )}
          {p.children}
          {p.summary && !p.ownHelp && (
            <HowToButton game={p.summary.game} class="icon-btn">
              <Icon name="help" />
            </HowToButton>
          )}
          <button
            type="button"
            class="icon-btn gi-tool"
            data-invite
            title={t('ชวนเพื่อนมาเล่น', 'Invite a friend')}
            disabled={!p.summary}
            onClick={() => (invitePicker.value = p.summary?.table ?? null)}
          >
            <Icon name="invite" />
            <span class="gi-l">{t('ชวนเพื่อน', 'Invite')}</span>
          </button>
          {seated && (
            <button
              type="button"
              class="icon-btn gi-tool"
              data-restart
              title={t('เริ่มเกมใหม่', 'Start the game over')}
              onClick={() => setResetting(true)}
            >
              <Icon name="restart" />
              <span class="gi-l">{t('เริ่มใหม่', 'Start over')}</span>
            </button>
          )}
          <button
            type="button"
            class="icon-btn"
            title="กติกาวง"
            aria-label="กติกาวง"
            disabled={!p.summary}
            onClick={p.openRules}
          >
            <Icon name="gear" />
          </button>
        </div>
      </header>
      <ResetVote />
      {resetting && p.summary && <ResetConfirm table={p.summary.table} onClose={() => setResetting(false)} />}
    </>
  );
}
