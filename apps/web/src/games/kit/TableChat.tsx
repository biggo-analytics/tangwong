import type { TableChat } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../../ui/common';

/** The longest line the table accepts. */
const MAX = 300;

/**
 * "แชทในวง": the chat only people at this table see (seated or watching), kept by the table for whoever joins late.
 * On a wide screen it is a column beside the game; on a phone a bottom sheet that folds to one line with the last
 * message and the number of lines you have not read. The game screen owns `open` (it lays out around it) and
 * styles the classes (spy.css); other games can reuse it the same way.
 */
export function TableChatPanel(p: {
  lines: TableChat[];
  /** My uid, to tell my lines from the others'. */
  me: string;
  open: boolean;
  onToggle: () => void;
  onSend: (text: string) => void;
}) {
  const [text, setText] = useState('');
  const [seen, setSeen] = useState(0);
  const log = useRef<HTMLUListElement>(null);
  const last = p.lines[p.lines.length - 1];
  const lastId = last?.id ?? 0;

  useEffect(() => {
    if (p.open) setSeen(lastId);
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [p.open, lastId]);

  const unread = p.open ? 0 : p.lines.filter((m) => m.id > seen && m.uid !== p.me).length;
  const send = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    p.onSend(t);
    setText('');
  };

  return (
    <aside class="spy-chat" data-open={p.open ? 'true' : 'false'} aria-label="แชทในวง">
      <div class="spy-ch">
        <Icon name="chat" />
        <b>แชทในวง</b>
        <span class="spy-only">เห็นเฉพาะคนในวงนี้</span>
        <span class="spy-last">{last ? `${last.uid === p.me ? 'คุณ' : last.name}: ${last.text}` : 'ยังไม่มีข้อความ'}</span>
        {unread > 0 && (
          <em class="spy-new" role="status" aria-label={`ข้อความใหม่ ${unread}`}>
            {unread}
          </em>
        )}
        <button type="button" class="spy-fold-btn" aria-expanded={p.open} onClick={p.onToggle}>
          {p.open ? 'ย่อ ▾' : 'เปิด ▴'}
        </button>
      </div>
      <ul class="spy-log" ref={log} aria-live="polite">
        {p.lines.length === 0 && <li class="spy-sys">ยังไม่มีข้อความ ทักทายเพื่อนในวงได้เลย</li>}
        {p.lines.map((m) => (
          <li class={`spy-msg${m.uid === p.me ? ' me' : ''}`} key={m.id}>
            <small>{m.name}</small>
            {m.text}
          </li>
        ))}
      </ul>
      <form class="spy-in" onSubmit={send}>
        <input
          type="text"
          placeholder="พิมพ์คุยในวง…"
          maxLength={MAX}
          aria-label="พิมพ์ข้อความ"
          value={text}
          onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
          enterKeyHint="send"
        />
        <button type="submit" class="spy-btn primary sm" disabled={!text.trim()}>
          ส่ง
        </button>
      </form>
    </aside>
  );
}
