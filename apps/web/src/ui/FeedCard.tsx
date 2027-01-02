import '../styles/gh-card.css';
import type { MeetCard as GithubCard } from '@tangwong/meeting';
import { useState } from 'preact/hooks';
import { dayKey, dayLabel } from '../lib/day-label';
import { clock } from '../lib/util';

const CARD_STATE: Record<GithubCard['state'], string> = { run: 'กำลังทำงาน', ok: 'สำเร็จ', bad: 'ไม่สำเร็จ', info: '' };

/** "อัปเดต 11:29", with the day when that is not the day the card came; nothing when it would say the same minute. */
const updatedText = (at: number, updated: number | undefined, moved?: boolean) => {
  if (!updated) return '';
  const sameDay = dayKey(at) === dayKey(updated);
  if (!moved && sameDay && clock(at) === clock(updated)) return '';
  return `อัปเดต ${sameDay ? '' : `${dayLabel(updated)} `}${clock(updated)}`;
};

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
        {updatedText(m.at, card.updated) && <small>{updatedText(m.at, card.updated)}</small>}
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

// Stroke icons of the news rows (static markup, never made from a message).
const KIND_ICON: Record<GithubCard['kind'], string> = {
  pr: '<circle cx="6" cy="5.5" r="2.5"/><circle cx="6" cy="18.5" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M6 8v8M18 16V9a3.5 3.5 0 0 0-3.5-3.5H11M13.5 2.5l-3 3 3 3"/>',
  deploy: '<path d="M12 15.5V4M7.5 8.5L12 4l4.5 4.5M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/>',
  ci: '<path d="M4 6l1.5 1.5L8 5M4 12.5L5.5 14 8 11.5M4 19l1.5 1.5L8 18M12 6.5h8M12 13h8M12 19.5h8"/>',
  review:
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  push: '<circle cx="12" cy="12" r="3.2"/><path d="M3 12h5.8M15.2 12H21"/>',
};
const REPO_ICON = '<path d="M5 19V5.5A2.5 2.5 0 0 1 7.5 3H19v18H7a2 2 0 0 1 0-4h12"/>';
const OUT_ICON =
  '<path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>';
const KIND_TEXT: Record<GithubCard['kind'], string> = {
  pr: 'PR',
  deploy: 'deploy',
  ci: 'CI',
  review: 'รีวิว',
  push: 'push',
};
const Svg = ({ d, label }: { d: string; label?: string }) => (
  <svg
    class="ghsvg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
    focusable="false"
    // static markup from the constants above
    dangerouslySetInnerHTML={{ __html: d }}
  />
);

/** Two lines of a news row. A card from before the `name`, `word` and `meta` fields is drawn from its title and detail. */
export const feedRowText = (card: GithubCard) => {
  const fresh = card.name !== undefined || card.word !== undefined;
  return {
    name: card.name || card.title,
    word: card.word ?? (fresh ? '' : CARD_STATE[card.state]),
    rest: fresh ? (card.meta ?? '') : (card.detail ?? ''),
  };
};

type RowLine = { at: number; moved?: boolean; was?: number };

function FeedRow({ m, card }: { m: RowLine; card: GithubCard }) {
  const [open, setOpen] = useState(false);
  const { name, word, rest } = feedRowText(card);
  const updated = updatedText(m.at, card.updated ?? m.was, m.moved);
  return (
    <div class={`ghrow ${card.state}`}>
      <button type="button" class="ghr" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="ghk">
          <Svg d={KIND_ICON[card.kind]} label={KIND_TEXT[card.kind]} />
          <i />
        </span>
        <span class="ght">
          <b>{name}</b>
          <small>
            {word && <em>{word}</em>}
            {word && rest && ' · '}
            {rest}
          </small>
        </span>
        <span class="ghwhen">
          {!m.moved && <time>{clock(m.at)}</time>}
          {updated && <small>{updated}</small>}
        </span>
      </button>
      {open && (
        <div class="ghmore">
          {card.more && <p>{card.more}</p>}
          {!!card.lines?.length && (
            <ul>
              {card.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          <div class="ghbtns">
            {card.links.map((l) => (
              <a key={l.url} class="ghbtn" href={l.url} target="_blank" rel="noopener noreferrer">
                <Svg d={OUT_ICON} />
                {l.label}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * News from one repository that came one after another, as one block: the repository is named once, then a row of two
 * lines for each news item. The chat starts a new block when somebody writes in between or the repository changes.
 */
export function FeedGroup({
  repo,
  items,
}: {
  repo: string;
  items: { m: RowLine & { id: number }; card: GithubCard }[];
}) {
  return (
    <li class="ghgroup">
      <div class="ghgh">
        <Svg d={REPO_ICON} />
        <b>{repo.split('/')[1] ?? repo}</b>
        <span>GitHub · {items.length} อัปเดต</span>
      </div>
      {items.map((i) => (
        <FeedRow key={i.m.id} m={i.m} card={i.card} />
      ))}
    </li>
  );
}
