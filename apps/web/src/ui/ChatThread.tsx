import type { ChatMsg, DmMsg, Member, ThreadSummary } from '@tangwong/protocol';
import { type ComponentChildren, Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { dayKey } from '../lib/day-label';
import type { HouseSession } from '../lib/house';
import { type Block, type Inline, mentionLabel, mentionsMe, parseMarkdown } from '../lib/markdown';
import { clock, day } from '../lib/util';
import { Ico } from './ChatActions';
import { Composer } from './ChatComposer';
import { Portrait } from './common';
import { DayLine, useCurrentDay, useDayTick } from './DayLine';

type Line = ChatMsg | DmMsg;

/**
 * Keep the newest line in view through rotation, keyboard resize or the last message growing (a reaction, a picture
 * that loads) only when the reader was already at the end.
 *
 * "At the end" is judged on the layout from before the change: a browser may clamp the scroll position when the list
 * grows and deliver that scroll event late, after the next resize, so a scroll event seen on a different layout is
 * not taken as the reader moving.
 */
export function followLatestOnResize(list: HTMLElement | null, remember?: { current: (() => void) | null }) {
  if (!list) return;
  const read = () => ({ top: list.scrollTop, sh: list.scrollHeight, ch: list.clientHeight });
  // a few pixels of slack for rounding; a list that fits has nothing to scroll, so it is at its end
  const atEnd = (r: { top: number; sh: number; ch: number }) => {
    const max = Math.max(0, r.sh - r.ch);
    return Math.min(r.top, max) >= max - 8;
  };
  let seen = read();
  // Paging explicitly captures and restores the reader's position. A resize can
  // arrive before either scroll event or change the layout the event sees.
  if (remember)
    remember.current = () => {
      seen = read();
    };
  // the list itself resizing always counts; a line counts only when a line it already had changed height
  // (the first report of a line just added, for example older pages above, is not growth)
  const heights = new Map<Element, number>();
  const watched = new Set<Element>();
  const observer = new ResizeObserver((entries) => {
    let moved = false;
    for (const e of entries) {
      if (e.target === list) {
        moved = true;
        continue;
      }
      const before = heights.get(e.target);
      heights.set(e.target, e.contentRect.height);
      if (before !== undefined && before !== e.contentRect.height) moved = true;
    }
    if (moved && atEnd(seen)) list.scrollTop = list.scrollHeight;
    seen = read();
  });
  observer.observe(list);
  const watch = () => {
    for (const c of Array.from(list.children)) {
      if (watched.has(c)) continue;
      watched.add(c);
      observer.observe(c);
    }
  };
  watch();
  const added = new MutationObserver(watch);
  added.observe(list, { childList: true });
  const onScroll = () => {
    const now = read();
    if (now.sh === seen.sh && now.ch === seen.ch) seen = now;
  };
  list.addEventListener('scroll', onScroll);
  return () => {
    if (remember) remember.current = null;
    observer.disconnect();
    added.disconnect();
    heights.clear();
    list.removeEventListener('scroll', onScroll);
  };
}

/** A message body: Markdown turned into elements (never HTML), mentions highlighted, links opened safely. */
export function Md(props: {
  text: string;
  names: (uid: string) => string;
  self: string;
  onLink: (url: string) => boolean;
}) {
  const inline = (nodes: Inline[], k = ''): ComponentChildren =>
    nodes.map((n, i) => {
      const key = `${k}${i}`;
      switch (n.t) {
        case 'text':
          return n.v;
        case 'br':
          return <br key={key} />;
        case 'b':
          return <strong key={key}>{inline(n.c, key)}</strong>;
        case 'i':
          return <em key={key}>{inline(n.c, key)}</em>;
        case 's':
          return <s key={key}>{inline(n.c, key)}</s>;
        case 'code':
          return (
            <code key={key} class="icode">
              {n.v}
            </code>
          );
        case 'mention':
          return (
            <span key={key} class={`mention${mentionsMe(n.uid, props.self) ? ' me' : ''}`}>
              @{mentionLabel(n.uid, props.names)}
            </span>
          );
        case 'a':
          return (
            <a
              key={key}
              href={n.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (props.onLink(n.href)) e.preventDefault();
              }}
            >
              {inline(n.c, key)}
            </a>
          );
        default:
          return null;
      }
    });
  const block = (b: Block, i: number): ComponentChildren => {
    switch (b.t) {
      case 'p':
        return <p key={i}>{inline(b.c, `p${i}`)}</p>;
      case 'quote':
        return <blockquote key={i}>{inline(b.c, `q${i}`)}</blockquote>;
      case 'pre':
        return (
          <pre key={i}>
            <code>{b.v}</code>
          </pre>
        );
      case 'ul':
        return (
          <ul key={i} class="mdl">
            {b.items.map((it, j) => (
              <li key={j}>{inline(it, `u${i}-${j}`)}</li>
            ))}
          </ul>
        );
      case 'ol':
        return (
          <ol key={i} class="mdl">
            {b.items.map((it, j) => (
              <li key={j}>{inline(it, `o${i}-${j}`)}</li>
            ))}
          </ol>
        );
    }
  };
  return <div class="md">{parseMarkdown(props.text).map(block)}</div>;
}

/** "3 ตอบกลับ" with the faces of the last repliers, under the parent message. */
export function ThreadSum(props: { th: ThreadSummary; pidOf: (uid: string) => string; onOpen: () => void }) {
  return (
    <button type="button" class="thsum" onClick={props.onOpen}>
      <span class="thav">
        {props.th.by.map((u) => (
          <Portrait key={u} pid={props.pidOf(u)} />
        ))}
      </span>
      <b>{props.th.n} ตอบกลับ</b>
      <small>
        ล่าสุด {day(props.th.last)} {clock(props.th.last)}
      </small>
    </button>
  );
}

/** The thread on the right of the chat panel (the whole panel on a phone): parent, replies and a box to answer. */
export function ThreadPanel(props: {
  house: HouseSession;
  storeKey: string;
  label: string;
  people: Member[];
  groups?: { uid: string; name: string; sub: string }[];
  attach: boolean;
  where: { ch?: number; dm?: string; parent: number };
  following: boolean;
  /** Draws one message (the same as in the room). */
  renderMsg: (m: Line, all: Line[]) => ComponentChildren;
  onFollow: (on: boolean) => void;
  onRead: () => void;
  onSend: (text: string, also: boolean) => void;
  onClose: () => void;
}) {
  useDayTick();
  const data = props.house.threadStore.value[props.storeKey];
  const [also, setAlso] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  useCurrentDay(list);
  const n = data?.msgs.length ?? 0;
  // root and replies: the picture viewer walks through the pictures of the thread
  const all: Line[] = [...(data?.root ? [data.root] : []), ...(data?.msgs ?? [])];
  // newest reply into view, and what is on screen counts as read
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
    if (n) props.onRead();
  }, [n, props.storeKey]);
  useEffect(() => followLatestOnResize(list.current), [props.storeKey]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && props.onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  return (
    <aside class="cthread" aria-label="เธรด">
      <header>
        <span class="ctitle">
          <span class="chash">
            <Ico n="thread" />
          </span>
          <span>
            <h3>เธรด</h3>
            <small>{props.label}</small>
          </span>
        </span>
        <button
          type="button"
          class="icon-btn"
          aria-pressed={props.following}
          aria-label={props.following ? 'เลิกรับแจ้งเตือนเธรดนี้' : 'รับแจ้งเตือนเมื่อมีคำตอบใหม่'}
          title={props.following ? 'กำลังรับแจ้งเตือนเมื่อมีคำตอบใหม่ (กดเพื่อเลิก)' : 'รับแจ้งเตือนเมื่อมีคำตอบใหม่'}
          onClick={() => props.onFollow(!props.following)}
        >
          <Ico n={props.following ? 'bell' : 'bellOff'} />
        </button>
        <button type="button" class="icon-btn" aria-label="ปิดเธรด" onClick={props.onClose}>
          <Ico n="close" />
        </button>
      </header>
      <ul class="tlist" ref={list} aria-live="polite">
        {!data && <li class="sys">กำลังโหลด…</li>}
        {data && !data.root && <li class="sys">ข้อความต้นเรื่องถูกลบไปแล้ว</li>}
        {data?.root && (
          <Fragment key="root">
            <DayLine at={data.root.at} />
            {props.renderMsg(data.root, all)}
          </Fragment>
        )}
        {data && (
          <li class="thdiv">
            <span>{n ? `${n} ตอบกลับ` : 'ยังไม่มีคำตอบ'}</span>
          </li>
        )}
        {data?.msgs.map((m, i) => (
          <Fragment key={m.id}>
            {dayKey((i ? data.msgs[i - 1] : data.root)?.at ?? 0) !== dayKey(m.at) && <DayLine at={m.at} />}
            {props.renderMsg(m, all)}
          </Fragment>
        ))}
      </ul>
      <Composer
        key={props.storeKey}
        house={props.house}
        draftKey={`thr:${props.storeKey}`}
        label="ตอบในเธรด"
        placeholder="ตอบในเธรด…"
        people={props.people}
        all={props.attach}
        groups={props.groups}
        attach={props.attach}
        where={props.where}
        autoFocus
        extra={
          <label class="alsobox">
            <input type="checkbox" checked={also} onChange={(e) => setAlso((e.target as HTMLInputElement).checked)} />
            ส่งไปที่ห้องด้วย
          </label>
        }
        onSend={(t) => props.onSend(t, also)}
      />
    </aside>
  );
}
