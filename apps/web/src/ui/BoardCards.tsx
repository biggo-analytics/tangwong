import { BOARD_NOTE_MAX, type Member, NOTE_PICS, type Note } from '@tangwong/protocol';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { linkify } from '../lib/chat-links';
import type { HouseSession } from '../lib/house';
import {
  NOTE_FILTERS,
  type NoteFilter,
  noteBlocks,
  noteLinks,
  noteMatches,
  sortNotes,
  toggleBullets,
} from '../lib/note-view';
import { dragHasFiles, imagesFrom, pasteKey, touchOnly } from '../lib/paste-images';
import { shrinkImage } from '../lib/shrink-image';
import { me, toast } from '../lib/store';
import { clock, day } from '../lib/util';
import { openViewer, type ViewImage } from '../lib/viewer';
import { ensurePerson } from '../world/people';
import { Icon, Portrait } from './common';
import { NoteSocial } from './NoteSocial';
import { noteText } from './NoteText';
import { useNoteDraft } from './note-draft';
import { SketchPad } from './SketchPad';

export const NOTE_COLORS = ['#FFE58A', '#FFC2CF', '#BFE3FF', '#C9F2C7', '#E3D4FF'];
export const NOTE_NAMES = ['เหลือง', 'ชมพู', 'ฟ้า', 'เขียว', 'ม่วง'];
/** Show "n/500" from this length on. */
const NOTE_COUNT_FROM = 400;
const FOLD_LINES = 8;
const FOLD_CHARS = 160;
/** A sketch is a PNG and is only shrunk when it would be larger than this. */
const SKETCH_BYTES = 500_000;

const Linked = ({ text }: { text: string }) => (
  <>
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
  </>
);

/** The words of a note: paragraphs with their line breaks, lines starting with "- " or "• " as a list, long ones folded. */
export function NoteBody({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(() => text.split('\n').length > FOLD_LINES || text.length > FOLD_CHARS);
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const d = el.current;
    if (d && !open && d.clientHeight > 0) setLong(d.scrollHeight > d.clientHeight + 1);
  }, [text, open]);
  return (
    <>
      <div ref={el} class={`bc-text${long && !open ? ' folded' : ''}`}>
        {noteBlocks(text).map((b, i) =>
          b.kind === 'list' ? (
            <ul key={i}>
              {b.items.map((x, j) => (
                <li key={j}>
                  <Linked text={x} />
                </li>
              ))}
            </ul>
          ) : (
            <p key={i}>
              <Linked text={b.text} />
            </p>
          ),
        )}
      </div>
      {(long || open) && (
        <button type="button" class="nmore" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'ย่อ' : 'อ่านต่อ'}
        </button>
      )}
    </>
  );
}

const DEFAULT_LOOK = { skin: 2, hair: 1, style: 'short', shirt: 7, pattern: 'none' } as const;

function Card({
  house,
  note,
  self,
  staff,
  look,
  names,
}: {
  house: HouseSession;
  note: Note;
  self: string;
  staff: boolean;
  look: Member['look'] | undefined;
  names: Map<string, string>;
}) {
  const mine = note.uid === self;
  const links = noteLinks(note.text);
  const pics = note.pics ?? [];
  const images: ViewImage[] = pics.map((id) => ({
    house: house.id,
    file: { id, name: 'รูปในโน้ต', type: 'image/jpeg', size: 0, uid: note.uid, by: note.name, at: note.at },
    who: note.name,
    at: note.at,
  }));
  const pid = ensurePerson(note.uid, note.name, look ?? DEFAULT_LOOK);
  return (
    <article
      class={`bc${note.pinned ? ' pinned' : ''}${!note.text && pics.length ? ' photo' : ''}`}
      style={{ '--c': NOTE_COLORS[note.color] ?? NOTE_COLORS[0] }}
    >
      {note.pinned && (
        <span class="bc-pin">
          <Icon name="pushpin" /> ปักหมุด
        </span>
      )}
      <header class="bc-head">
        <Portrait pid={pid} class="bc-por" />
        <b>{mine ? 'คุณ' : note.name}</b>
        <time>
          {day(note.at)} {clock(note.at)}
        </time>
        {(mine || staff) && (
          <span class="bc-acts">
            <button
              type="button"
              aria-pressed={!!note.pinned}
              aria-label={note.pinned ? 'เอาหมุดออก' : 'ปักหมุดโน้ต'}
              title={note.pinned ? 'เอาหมุดออก' : 'ปักหมุด'}
              onClick={() => house.send({ t: 'note.pin', id: note.id, on: !note.pinned })}
            >
              <Icon name="pushpin" />
            </button>
            <button
              type="button"
              aria-label="ลบโน้ต"
              title="ลบโน้ต"
              onClick={() => house.send({ t: 'note.del', id: note.id })}
            >
              <Icon name="close" />
            </button>
          </span>
        )}
      </header>
      {note.text && <NoteBody text={note.text} />}
      {pics.length > 0 && (
        <div class={`bc-pics n${pics.length}`}>
          {pics.map((id) => (
            <button
              type="button"
              key={id}
              aria-label="ดูรูป"
              onClick={(e) => openViewer(images, id, images[0]!, e.currentTarget)}
            >
              <img src={api.fileUrl(house.id, id)} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      )}
      {links.map((l) => (
        <a class="bc-link" key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">
          <Icon name="link" />
          <span>
            <b>{l.host}</b>
            {l.path && <small>{l.path}</small>}
          </span>
        </a>
      ))}
      <NoteSocial house={house} note={note} self={self} staff={staff} names={names} />
    </article>
  );
}

/** `sketch`: drawn here on a canvas (so it carries no metadata); every other picture is re-drawn before it is sent. */
type Draft = { id: number; blob: Blob; url: string; name: string; sketch: boolean };
let draftSeq = 0;

export function Notes({ house, members = [] }: { house: HouseSession; members?: Member[] }) {
  const self = me.value!;
  const { text, setText, begin, pending } = useNoteDraft(house, self.uid, house.notes.value, 'board');
  const [color, setColor] = useState(0);
  const [pics, setPics] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [sketch, setSketch] = useState(false);
  const [drag, setDrag] = useState(false);
  const [filter, setFilter] = useState<NoteFilter>('all');
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const staff = house.can('board');
  const len = noteText(text).length;
  const over = len > BOARD_NOTE_MAX;

  // object URLs are released when a draft goes
  const urls = useRef<string[]>([]);
  useEffect(() => {
    const keep = new Set(pics.map((p) => p.url));
    for (const u of urls.current) if (!keep.has(u)) URL.revokeObjectURL(u);
    urls.current = [...keep];
  }, [pics]);
  useEffect(
    () => () => {
      for (const u of urls.current) URL.revokeObjectURL(u);
    },
    [],
  );

  const addPics = (blobs: Blob[], names: string[] = [], sketch = false) => {
    const room = NOTE_PICS - pics.length;
    if (room <= 0) return toast(`แนบรูปได้ไม่เกิน ${NOTE_PICS} รูปต่อโน้ต`);
    if (blobs.length > room) toast(`แนบรูปได้ไม่เกิน ${NOTE_PICS} รูปต่อโน้ต ใส่ให้ ${room} รูปแรก`);
    setPics((cur) => [
      ...cur,
      ...blobs.slice(0, room).map((blob, i) => ({
        id: ++draftSeq,
        blob,
        url: URL.createObjectURL(blob),
        name: names[i] ?? 'รูป',
        sketch,
      })),
    ]);
  };
  const take = (data: Pick<DataTransfer, 'files' | 'items'> | null | undefined) => {
    const got = imagesFrom(data, NOTE_PICS);
    if (got.length)
      addPics(
        got,
        got.map((f) => f.name || 'รูป'),
      );
    return got.length > 0;
  };

  const add = async (e: Event) => {
    e.preventDefault();
    const t = noteText(text);
    // words, pictures or both: only nothing at all is refused
    if (!t && !pics.length) return toast('เขียนอะไรหรือแนบรูปสักหน่อยก่อนแปะ');
    if (t.length > BOARD_NOTE_MAX)
      return toast(
        `โน้ตยาวไป ${t.length} ตัวอักษร แปะได้ไม่เกิน ${BOARD_NOTE_MAX} ตัว ตัดออกอีก ${t.length - BOARD_NOTE_MAX} ตัว`,
      );
    if (busy || pending) return;
    if (!pics.length) {
      if (!begin(t)) return;
      return house.send({ t: 'note.add', text: t, color });
    }
    if (house.status.peek() !== 'open') return toast('ยังไม่ได้เชื่อมต่อ โน้ตและรูปของคุณยังอยู่ ลองกดแปะอีกครั้ง');
    setBusy(true);
    const ids: string[] = [];
    let sent = false;
    try {
      for (const p of pics) {
        const blob = p.sketch && p.blob.size <= SKETCH_BYTES ? p.blob : await shrinkImage(p.blob);
        const file = new File(
          [blob],
          `${p.name.replace(/\.[^.]*$/, '') || 'รูป'}.${blob.type === 'image/png' ? 'png' : 'jpg'}`,
          {
            type: blob.type,
          },
        );
        ids.push((await api.upload(house.id, file, { quiet: true })).id);
      }
      // Editing the caption or attaching another image while the request is in flight must preserve that draft.
      const submitted = new Set(pics.map((p) => p.id));
      const onConfirmed = () => setPics((cur) => cur.filter((p) => !submitted.has(p.id)));
      if (!begin(t, { ids, onConfirmed })) return;
      house.send({ t: 'note.add', text: t, color, pics: ids });
      sent = true;
    } catch (err) {
      toast(`อัปโหลดรูปไม่สำเร็จ ${errorText(err)} โน้ตและรูปของคุณยังอยู่ ลองกดแปะอีกครั้ง`);
    } finally {
      // A quiet upload is already visible to the whole house. Clean up partial uploads only before sending.
      if (!sent && ids.length) {
        const cleanup = await Promise.allSettled(ids.map((id) => api.deleteFile(house.id, id)));
        if (cleanup.some((r) => r.status === 'rejected')) toast('ลบรูปที่อัปโหลดไม่ครบ ตรวจรายการไฟล์ของบ้านเพื่อลบรูปที่เหลือ');
      }
      setBusy(false);
    }
  };

  const bullets = () => {
    const a = area.current;
    const r = toggleBullets(text, a?.selectionStart ?? text.length, a?.selectionEnd ?? text.length);
    setText(r.text);
    requestAnimationFrame(() => {
      a?.focus();
      a?.setSelectionRange(r.start, r.end);
    });
  };

  const looks = new Map(members.map((m) => [m.uid, m.look]));
  for (const p of house.roster.value) if (!looks.has(p.uid)) looks.set(p.uid, p.look);
  if (!looks.has(self.uid)) looks.set(self.uid, self.look);
  const names = new Map<string, string>([
    ...members.map((m) => [m.uid, m.name] as const),
    ...house.roster.value.map((p) => [p.uid, p.name] as const),
  ]);
  const all = sortNotes(house.notes.value);
  const shown = all.filter((n) => noteMatches(n, filter, self.uid));
  const pinned = shown.filter((n) => n.pinned);
  const rest = shown.filter((n) => !n.pinned);
  const full = pics.length >= NOTE_PICS;
  const hint = touchOnly() ? 'แตะ “รูป” เพื่อเลือกรูป' : `วางรูปได้เลย (${pasteKey()}V) หรือลากรูปมาวาง`;

  return (
    <section class="bpane bcards">
      <form
        class={`bc-form${drag ? ' drag' : ''}`}
        onSubmit={add}
        onDragOver={(e) => {
          if (dragHasFiles(e.dataTransfer)) {
            e.preventDefault();
            setDrag(true);
          }
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          setDrag(false);
          if (dragHasFiles(e.dataTransfer)) {
            e.preventDefault();
            take(e.dataTransfer);
          }
        }}
      >
        <div class="ntext">
          <textarea
            ref={area}
            aria-label="ข้อความบนบอร์ด"
            value={text}
            rows={3}
            aria-invalid={over}
            placeholder={
              pics.length ? 'เขียนโน้ตแปะบอร์ด (ไม่ใส่ก็ได้ถ้ามีรูป)' : 'เขียนโน้ตแปะบอร์ด เช่น พรุ่งนี้ใครว่างตั้งวงบ้าง (ขึ้นบรรทัดใหม่ได้)'
            }
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
            onPaste={(e) => {
              if (take(e.clipboardData)) e.preventDefault();
            }}
          />
          {len >= NOTE_COUNT_FROM && (
            <small class={over ? 'ncount over' : 'ncount'} role="status">
              {len}/{BOARD_NOTE_MAX}
              {over && ` ยาวเกิน ${len - BOARD_NOTE_MAX} ตัว ตัดออกก่อนแปะ`}
            </small>
          )}
        </div>
        {pics.length > 0 && (
          <ul class="bc-drafts">
            {pics.map((p) => (
              <li key={p.id}>
                <img src={p.url} alt="" />
                <button
                  type="button"
                  aria-label="เอารูปออก"
                  onClick={() => setPics((cur) => cur.filter((x) => x.id !== p.id))}
                >
                  <Icon name="close" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div class="bc-tools">
          <button type="button" class="btn sm ghost" onClick={bullets} title="ขึ้นต้นบรรทัดด้วยจุด">
            <Icon name="list" /> รายการ
          </button>
          <button type="button" class="btn sm ghost" disabled={full} onClick={() => picker.current?.click()}>
            <Icon name="image" /> รูป
          </button>
          <button type="button" class="btn sm ghost" disabled={full} onClick={() => setSketch(true)}>
            <Icon name="pen" /> สเก็ตช์
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const input = e.currentTarget;
              take({ files: input.files as FileList, items: [] as unknown as DataTransferItemList });
              input.value = '';
            }}
          />
          <span class="ncolors">
            {NOTE_COLORS.map((c, i) => (
              <button
                type="button"
                key={c}
                style={{ '--c': c }}
                aria-pressed={color === i}
                aria-label={`สี${NOTE_NAMES[i]}`}
                onClick={() => setColor(i)}
              />
            ))}
          </span>
          <button class="btn primary" type="submit" disabled={pending || busy}>
            {busy ? 'กำลังอัปโหลด…' : 'แปะโน้ต'}
          </button>
        </div>
        <small class="muted bc-hint">
          {hint} · แนบได้ {NOTE_PICS} รูป
        </small>
      </form>
      {sketch && (
        <SketchPad
          onDone={(blob) => {
            setSketch(false);
            addPics([blob], ['สเก็ตช์'], true);
          }}
          onCancel={() => setSketch(false)}
        />
      )}
      <div class="bc-filters" role="toolbar" aria-label="กรองโน้ต">
        {NOTE_FILTERS.map(([k, label]) => (
          <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>
      {all.length === 0 && <p class="muted">บอร์ดยังว่าง แปะโน้ตแรกเลย</p>}
      {all.length > 0 && shown.length === 0 && <p class="muted">ไม่มีโน้ตที่ตรงกับตัวกรองนี้</p>}
      <div class="bc-grid">
        {[...pinned, ...rest].map((n) => (
          <Card key={n.id} house={house} note={n} self={self.uid} staff={staff} look={looks.get(n.uid)} names={names} />
        ))}
      </div>
    </section>
  );
}
