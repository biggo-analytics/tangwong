import '../styles/gh-card.css';
import type { MeetCard as GithubCard } from '@tangwong/meeting';
import { clock } from '../lib/util';

const CARD_STATE: Record<GithubCard['state'], string> = { run: 'กำลังทำงาน', ok: 'สำเร็จ', bad: 'ไม่สำเร็จ', info: '' };

/**
 * A message from GitHub: one card per PR or run, replaced in place when the status changes. Never a person.
 * In a chat room it names its repository; in a meeting room fed by several rooms, `origin` names the room it came from.
 */
export function FeedCardRow({
  m,
  card,
  repo,
  origin,
}: {
  m: { at: number };
  card: GithubCard;
  repo?: string;
  origin?: string;
}) {
  return (
    <li class={`gcard ${card.state}`}>
      <header>
        <b>GitHub</b>
        {repo && <span class="gsrc">{repo.split('/')[1] ?? repo}</span>}
        {origin && <span class="gsrc">{origin}</span>}
        <time>{clock(m.at)}</time>
      </header>
      <div class="gcard-body">
        <b>{card.title}</b>
        {CARD_STATE[card.state] && <span class="gpill">{CARD_STATE[card.state]}</span>}
        {card.detail && <p>{card.detail}</p>}
        {!!card.lines?.length && (
          <ul>
            {card.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        <div class="gacts">
          {card.links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">
              {l.label}
            </a>
          ))}
        </div>
      </div>
    </li>
  );
}
