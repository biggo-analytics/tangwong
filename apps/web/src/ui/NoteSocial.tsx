import { type Member, NOTE_COMMENT_MAX, type Note, type NoteComment } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { dragHasFiles, imagesFrom } from '../lib/paste-images';
import { shrinkImage } from '../lib/shrink-image';
import { toast } from '../lib/store';
import { clock, day } from '../lib/util';
import { openViewer, type ViewImage } from '../lib/viewer';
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
          {c.text && (
            <p class="bs-text">
              <NoteBody text={c.text} />
            </p>
          )}
          {c.pic && <CommentPic house={house} c={c} pic={c.pic} />}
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

/** The small picture under a comment; a tap opens it in the viewer. */
function CommentPic({ house, c, pic }: { house: HouseSession; c: NoteComment; pic: string }) {
  const image: ViewImage = {
    house: house.id,
    file: { id: pic, name: 'รูปในความคิดเห็น', type: 'image/jpeg', size: 0, uid: c.uid, by: c.name, at: c.at },
    who: c.name,
    at: c.at,
  };
  return (
    <button
      type="button"
      class="bs-pic"
      aria-label="ดูรูปในความคิดเห็น"
      onClick={(e) => openViewer([image], pic, image, e.currentTarget)}
    >
      <img src={api.fileUrl(house.id, pic)} alt="" loading="lazy" decoding="async" />
    </button>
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
  const [pic, setPic] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // the object URL is released when the picture goes
  useEffect(() => () => (pic ? URL.revokeObjectURL(pic.url) : undefined), [pic]);
  const take = (data: Pick<DataTransfer, 'files' | 'items'> | null | undefined) => {
    const got = imagesFrom(data, 1)[0];
    if (got) setPic({ blob: got, url: URL.createObjectURL(got), name: got.name || 'รูป' });
    return !!got;
  };
  const send = async () => {
    const t = text.trim();
    if ((!t && !pic) || busy) return;
    const reply = replyTo ? { replyTo } : {};
    if (!pic) {
      house.send({ t: 'note.comment.add', id: note, text: t, ...reply });
      setText('');
      return onDone?.();
    }
    if (house.status.peek() !== 'open') return toast('ยังไม่ได้เชื่อมต่อ ความคิดเห็นและรูปของคุณยังอยู่ ลองกดส่งอีกครั้ง');
    setBusy(true);
    let id = '';
    let sent = false;
    try {
      // drawn again before it is sent, so the camera's place, time and device are gone
      const blob = await shrinkImage(pic.blob);
      const file = new File([blob], `${pic.name.replace(/\.[^.]*$/, '') || 'รูป'}.jpg`, { type: blob.type });
      id = (await api.upload(house.id, file, { quiet: true })).id;
      house.send({ t: 'note.comment.add', id: note, text: t, pic: id, ...reply });
      sent = true;
      setText('');
      setPic(null);
      onDone?.();
    } catch (err) {
      toast(`อัปโหลดรูปไม่สำเร็จ ${errorText(err)} ความคิดเห็นและรูปของคุณยังอยู่ ลองกดส่งอีกครั้ง`);
    } finally {
      // an uploaded picture is visible to the whole house: take it back when the comment was not sent
      if (!sent && id) await api.deleteFile(house.id, id).catch(() => toast('ลบรูปที่อัปโหลดไม่ครบ ตรวจรายการไฟล์ของบ้าน'));
      setBusy(false);
    }
  };
  return (
    <form
      class="bs-form"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      onDragOver={(e) => {
        if (dragHasFiles(e.dataTransfer)) e.preventDefault();
      }}
      onDrop={(e) => {
        if (dragHasFiles(e.dataTransfer)) {
          e.preventDefault();
          take(e.dataTransfer);
        }
      }}
    >
      <div class="bs-in">
        {pic && (
          <span class="bs-thumb">
            <img src={pic.url} alt="" />
            <button type="button" aria-label="เอารูปออก" onClick={() => setPic(null)}>
              ×
            </button>
          </span>
        )}
        <textarea
          rows={2}
          maxLength={NOTE_COMMENT_MAX}
          value={text}
          placeholder={replyTo ? 'ตอบกลับ…' : pic ? 'เขียนความคิดเห็น (ไม่ใส่ก็ได้ถ้ามีรูป)' : 'เขียนความคิดเห็น…'}
          aria-label={replyTo ? 'ตอบกลับ' : 'ความคิดเห็น'}
          onInput={(e) => setText(e.currentTarget.value)}
          onPaste={(e) => {
            if (take(e.clipboardData)) e.preventDefault();
          }}
        />
      </div>
      <button
        type="button"
        class="btn sm ghost"
        aria-label="แนบรูป"
        title="แนบรูป"
        onClick={() => picker.current?.click()}
      >
        <Icon name="image" />
      </button>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const input = e.currentTarget;
          take({ files: input.files as FileList, items: [] as unknown as DataTransferItemList });
          input.value = '';
        }}
      />
      <button type="submit" class="btn sm" disabled={busy || (!text.trim() && !pic)}>
        {busy ? '…' : 'ส่ง'}
      </button>
    </form>
  );
}

export type { Member };
