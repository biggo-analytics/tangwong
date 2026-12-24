import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { linkify } from '../lib/chat-links';

/** What the server will store for this text: line breaks as \n, trimmed. */
export const noteText = (raw: string) => raw.replace(/\r\n?/g, '\n').trim();
/** A note with more lines or characters than this folds behind "อ่านต่อ" (the card measures too when it can). */
const NOTE_FOLD_LINES = 8;
const NOTE_FOLD_CHARS = 160;

/** A note's text: line breaks kept, https links clickable (built as elements, never HTML), long notes folded. */
export function NoteText({ text, class: cls }: { text: string; class?: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(() => text.split('\n').length > NOTE_FOLD_LINES || text.length > NOTE_FOLD_CHARS);
  const el = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const p = el.current;
    // a folded card that really overflows is long; one that fits is not (no layout, as in tests, keeps the guess)
    if (p && !open && p.clientHeight > 0) setLong(p.scrollHeight > p.clientHeight + 1);
  }, [text, open]);
  return (
    <>
      <p ref={el} class={[cls, long && !open ? 'folded' : ''].filter(Boolean).join(' ') || undefined}>
        {linkify(text).map((part) =>
          typeof part === 'string' ? (
            part
          ) : part.url.startsWith('https://') ? (
            <a href={part.url} target="_blank" rel="noopener noreferrer">
              {part.url}
            </a>
          ) : (
            part.url
          ),
        )}
      </p>
      {(long || open) && (
        <button type="button" class="nmore" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'ย่อ' : 'อ่านต่อ'}
        </button>
      )}
    </>
  );
}
