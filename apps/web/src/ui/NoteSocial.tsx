import { type Member, NOTE_COMMENT_MAX, type Note, type NoteComment } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { clock, day } from '../lib/util';
import { NoteBody } from './BoardCards';
import { Icon } from './common';

/** Hearts and the comment thread under a board note. */
export function NoteSocial({
  house,
  note,
  self,
  staff,
  names,
}: {
  house: HouseSession;
  note: Note;
  self: string;
  staff: boolean;
  names: Map<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // opened from a bell notice: show this note's comments and bring the card into view
  const wanted = house.openNote.value === note.id;
  useEffect(() => {
    if (!wanted) return;
    house.openNote.value = null;
    setOpen(true);
    if (!house.threads.peek()[note.id]) house.send({ t: 'note.comments', id: note.id });
    box.current?.scrollIntoView?.({ block: 'center' });
  }, [wanted, house, note.id]);
  const hearts = note.hearts ?? [];
  const liked = hearts.includes(self);
  const nameOf = (uid: string) => (uid === self ? 'คุณ' : (names.get(uid) ?? 'สมาชิก'));
  const toggle = () => {
    setOpen(!open);
    if (!open && !house.threads.value[note.id]) house.send({ t: 'note.comments', id: note.id });
  };
  return (
    <div class="bs" ref={box}>
      <div class="bs-bar">
        <button
          type="button"
          class="bs-heart"
          aria-pressed={liked}
          aria-label={liked ? 'เอาหัวใจออก' : 'ให้หัวใจ'}
          onClick={() => house.send({ t: 'note.heart', id: note.id, on: !liked })}
        >
          <Icon name="heart" />
        </button>
        {hearts.length > 0 && (
          <button type="button" class="bs-count" aria-expanded={who} onClick={() => setWho(!who)}>
            {liked ? `คุณและอีก ${hearts.length - 1} คน` : `${hearts.length} คน`}
          </button>
        )}
        <button type="button" class="bs-toggle" aria-expanded={open} onClick={toggle}>
          <Icon name="chat" /> ความคิดเห็น {note.comments ?? 0}
        </button>
      </div>
      {who && hearts.length > 0 && (
        <ul class="bs-who" aria-label="คนที่ให้หัวใจ">
          {hearts.map((u) => (
            <li key={u}>{nameOf(u)}</li>
          ))}
        </ul>
      )}
      {open && <Thread house={house} note={note} self={self} staff={staff} />}
    </div>
  );
}

function Thread({ house, note, self, staff }: { house: HouseSession; note: Note; self: string; staff: boolean }) {
  const items = house.threads.value[note.id];
  const [replyTo, setReplyTo] = useState<number | null>(null);
  if (!items) return <p class="bs-empty">กำลังโหลด…</p>;
  const top = items.filter((c) => !c.replyTo);
  const repliesOf = (id: number) => items.filter((c) => c.replyTo === id);
  const may = (c: NoteComment) => c.uid === self || note.uid === self || staff;
  const row = (c: NoteComment, reply: boolean) => (
    <li key={c.id} class={`bs-c${reply ? ' re' : ''}`}>
      {c.gone ? (
        <i class="bs-gone">ความคิดเห็นถูกลบ</i>
      ) : (
        <>
          <b>{c.uid === self ? 'คุณ' : c.name}</b>{' '}
          <time>
            {day(c.at)} {clock(c.at)}
          </time>
          <p class="bs-text">
            <NoteBody text={c.text} />
          </p>
          <span class="bs-acts">
            <button type="button" onClick={() => setReplyTo(c.replyTo ?? c.id)}>
              ตอบกลับ
            </button>
            {may(c) && (
              <button type="button" onClick={() => house.send({ t: 'note.comment.del', id: c.id })}>
                ลบ
              </button>
            )}
          </span>
        </>
      )}
      {!reply && repliesOf(c.id).length > 0 && <ul>{repliesOf(c.id).map((r) => row(r, true))}</ul>}
      {!reply && replyTo === c.id && (
        <Composer house={house} note={note.id} replyTo={c.id} onDone={() => setReplyTo(null)} />
      )}
    </li>
  );
  return (
    <div class="bs-thread">
      {top.length === 0 && <p class="bs-empty">ยังไม่มีความคิดเห็น</p>}
      <ul>{top.map((c) => row(c, false))}</ul>
      <Composer house={house} note={note.id} />
    </div>
  );
}

function Composer({
  house,
  note,
  replyTo,
  onDone,
}: {
  house: HouseSession;
  note: number;
  replyTo?: number;
  onDone?: () => void;
}) {
  const [text, setText] = useState('');
  const send = () => {
    const t = text.trim();
    if (!t) return;
    house.send({ t: 'note.comment.add', id: note, text: t, ...(replyTo ? { replyTo } : {}) });
    setText('');
    onDone?.();
  };
  return (
    <form
      class="bs-form"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <textarea
        rows={2}
        maxLength={NOTE_COMMENT_MAX}
        value={text}
        placeholder={replyTo ? 'ตอบกลับ…' : 'เขียนความคิดเห็น…'}
        aria-label={replyTo ? 'ตอบกลับ' : 'ความคิดเห็น'}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <button type="submit" class="btn sm" disabled={!text.trim()}>
        ส่ง
      </button>
    </form>
  );
}

export type { Member };
