import { TK_ATT_MAX, TK_VIDEO_TYPES, type TkFile } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { errorText } from '../../lib/api';
import { addTaskFile } from '../../lib/task-files';
import { Icon } from '../common';
import {
  type Board,
  boards,
  type Card,
  type Comment,
  canAdmin,
  canEdit,
  coverUrl,
  type Field,
  type FieldValue,
  fileInfo,
  fileUrl,
  findBoard,
  fmt,
  fromWire,
  houseId,
  isImage,
  itemDue,
  type LogEntry,
  logText,
  ME,
  memberIds,
  nameOf,
  since,
  tk,
  toWire,
  uploaded,
  useRev,
} from './data';
import { FieldRow } from './Fields';
import { cardLink } from './link';
import { Av, Inline, SavedText, Sheet, say, ui } from './parts';
import { RichBox, RichDesc, RichView } from './Rich';

const n = (id: string) => Number(id);

/** A field value as the table edits it: text, number, date, tick box or a choice (an empty value clears it). */
export function FieldInput({ f, k, disabled }: { f: Field; k: Card; disabled?: boolean }) {
  const v = k.fields[f.id];
  const set = (x: FieldValue | null) => tk().setValue(n(k.id), n(f.id), x);
  if (f.type === 'check')
    return (
      <input
        type="checkbox"
        aria-label={f.name}
        checked={v === true}
        disabled={disabled}
        onChange={(e) => set(e.currentTarget.checked ? true : null)}
      />
    );
  if (f.type === 'drop')
    return (
      <select
        class="tk-in"
        aria-label={f.name}
        value={String(v ?? '')}
        disabled={disabled}
        onChange={(e) => set(e.currentTarget.value || null)}
      >
        <option value="">—</option>
        {f.opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    );
  return (
    <SavedText
      key={k.id}
      label={f.name}
      type={f.type === 'number' || f.type === 'date' ? f.type : 'text'}
      value={String(v ?? '')}
      disabled={disabled}
      onSave={(text) => {
        const raw = text.trim();
        set(raw === '' ? null : f.type === 'number' ? Number(raw) : raw);
      }}
    />
  );
}

/** How a field value reads on the card front. */
export function fieldText(f: Field, k: Card): string {
  const v = k.fields[f.id];
  if (v === undefined || v === '' || v === false) return '';
  if (f.type === 'check') return `${f.name} ✓`;
  if (f.type === 'date') return `${f.name}: ${fmt(String(v))}`;
  return `${f.name}: ${v}`;
}

/** A cover is a picture from the card's attachments; attachments are not open yet, so only size and removal work. */
const FILE_ACCEPT = `image/*,${TK_VIDEO_TYPES.join(',')},application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip`;
const sizeText = (n: number) =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/** A hidden file input and the button that opens it: shrinks a picture, uploads, and hands back the stored file. */
function useUpload(board: string, onDone: (f: TkFile) => void, accept = FILE_ACCEPT) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const input = (
    <input
      ref={ref}
      type="file"
      hidden
      accept={accept}
      data-testid="tk-upload"
      onChange={async (e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!file) return;
        setBusy(true);
        try {
          const f = await addTaskFile(houseId(), n(board), file);
          uploaded.value = { ...uploaded.value, [f.id]: f };
          onDone(f);
        } catch (err) {
          say(errorText(err));
        } finally {
          setBusy(false);
        }
      }}
    />
  );
  return { input, busy, pick: () => ref.current?.click() };
}

function CoverPick({ b, k }: { b: Board; k: Card }) {
  const size = k.cover?.size ?? 'half';
  const set = (cover: Card['cover']) => tk().editCard(n(k.id), { cover });
  const imgs = k.att.filter((id) => isImage(fileInfo(id)));
  const up = useUpload(
    b.id,
    (f) => {
      if (k.att.length < TK_ATT_MAX)
        tk().editCard(n(k.id), { att: [...k.att, f.id], cover: { type: 'img', val: f.id, size } });
      else say('แนบได้ไม่เกิน 20 ไฟล์ต่อการ์ด');
    },
    'image/*',
  );
  return (
    <Sheet title="ปกการ์ด" onClose={() => (ui.pick.value = null)}>
      {k.cover && (
        <>
          <fieldset class="tk-seg" aria-label="ขนาดปก">
            {(['half', 'full'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={size === v}
                onClick={() => k.cover && set({ ...k.cover, size: v })}
              >
                {v === 'half' ? 'ครึ่งการ์ด' : 'เต็มการ์ด'}
              </button>
            ))}
          </fieldset>
          <button type="button" class="btn sm" onClick={() => set(null)}>
            เอาปกออก
          </button>
        </>
      )}
      {imgs.length > 0 && (
        <fieldset class="tk-thumbs" aria-label="เลือกรูปปกจากไฟล์แนบ">
          {imgs.map((id) => (
            <button
              key={id}
              type="button"
              class={`tk-thumb${k.cover?.val === id ? ' on' : ''}`}
              aria-label={`ใช้ ${fileInfo(id)?.name ?? 'รูป'} เป็นปก`}
              onClick={() => set({ type: 'img', val: id, size })}
            >
              <img src={fileUrl(id)} alt="" />
            </button>
          ))}
        </fieldset>
      )}
      <button type="button" class="btn sm tk-file" disabled={up.busy} onClick={up.pick}>
        <Icon name="image" /> {up.busy ? 'กำลังอัปโหลด…' : 'อัปโหลดรูปปกใหม่'}
      </button>
      {up.input}
      <p class="tk-hint">ระบบจะย่อรูปก่อนอัปโหลดและแนบรูปไว้ในการ์ดด้วย</p>
    </Sheet>
  );
}

function MovePick({ b: from, k }: { b: Board; k: Card }) {
  // another board only for the card's maker or this board's admin (the server says tk_not_allowed otherwise)
  const far = canAdmin(from) || k.createdBy === ME;
  const [bid, setBid] = useState(from.id);
  const b = findBoard(bid) ?? from;
  const [cid, setCid] = useState(k.col);
  const same = b.id === from.id;
  const cols = b.cols;
  const cur = cols.some((c) => c.id === cid) ? cid : same ? k.col : (cols[0]?.id ?? '');
  const here = from.cards.filter((x) => x.col === k.col);
  const [pos, setPos] = useState(String(here.findIndex((x) => x.id === k.id) + 1));
  const rest = b.cards.filter((x) => x.col === cur && x.id !== k.id);
  useEffect(() => {
    if (!b.loaded) tk().openBoard(n(b.id));
  }, [b.id, b.loaded]);
  const go = (where: 'top' | 'bottom' | 'pos') => {
    if (!cur) return;
    const p =
      where === 'top' ? 0 : where === 'bottom' ? rest.length : Math.min(Math.max(Number(pos) - 1, 0), rest.length);
    const before = rest[p - 1];
    tk().send({
      t: 'tk.card.move',
      id: n(k.id),
      list: n(cur),
      ...(where === 'bottom' ? {} : { after: before ? n(before.id) : null }),
    });
    ui.pick.value = null;
    if (!same) ui.open.value = null;
    if (!same) say(`ย้ายการ์ดไปบอร์ด “${b.name}” แล้ว ป้ายและค่าฟิลด์ของบอร์ดนี้ไม่ไปด้วย`);
  };
  return (
    <Sheet
      title="ย้าย / เปลี่ยนลำดับ"
      onClose={() => (ui.pick.value = null)}
      foot={
        <>
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              tk().send({ t: 'tk.card.copy', id: n(k.id), list: n(cur), title: `${k.title} (สำเนา)`.slice(0, 200) });
              ui.pick.value = null;
              say('คัดลอกการ์ดแล้ว');
            }}
          >
            คัดลอกแทน
          </button>
          <button type="button" class="btn sm primary" onClick={() => go('pos')}>
            ย้าย
          </button>
        </>
      }
    >
      {far && (
        <label class="tk-field">
          บอร์ด
          <select
            class="tk-in"
            value={bid}
            aria-label="บอร์ดปลายทาง"
            onChange={(e) => {
              setBid(e.currentTarget.value);
              setCid('');
              setPos(e.currentTarget.value === from.id ? String(here.findIndex((x) => x.id === k.id) + 1) : '999');
            }}
          >
            {boards.value
              .filter((x) => x.role !== null || x.id === from.id)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <div class="tk-two">
        <label class="tk-field">
          คอลัมน์
          <select class="tk-in" value={cur} onChange={(e) => setCid(e.currentTarget.value)}>
            {cols.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label class="tk-field">
          ลำดับ
          <select
            class="tk-in"
            value={same ? pos : String(rest.length + 1)}
            onChange={(e) => setPos(e.currentTarget.value)}
          >
            {Array.from({ length: rest.length + 1 }, (_, i) => (
              <option key={`p${i}`} value={String(i + 1)}>
                {i + 1}
                {i === 0 ? ' (บนสุด)' : i === rest.length ? ' (ล่างสุด)' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div class="tk-row">
        <button type="button" class="btn sm" onClick={() => go('top')}>
          ↑ ย้ายไปบนสุด
        </button>
        <button type="button" class="btn sm" onClick={() => go('bottom')}>
          ↓ ย้ายไปล่างสุด
        </button>
      </div>
      <p class="tk-hint">ลากการ์ดขึ้นลงในคอลัมน์ได้ เส้นสีม่วงบอกตำแหน่งวาง</p>
    </Sheet>
  );
}

function AttachPick({ b, k }: { b: Board; k: Card }) {
  const full = k.att.length >= TK_ATT_MAX;
  const up = useUpload(b.id, (f) => {
    tk().editCard(n(k.id), { att: [...k.att, f.id] });
    say(`แนบ ${f.name} แล้ว`);
  });
  return (
    <Sheet title="แนบ" onClose={() => (ui.pick.value = null)}>
      <button type="button" class="btn sm tk-file" disabled={up.busy || full} onClick={up.pick}>
        <Icon name="clip" /> {up.busy ? 'กำลังอัปโหลด…' : 'เลือกไฟล์ (รูป วิดีโอ เอกสาร)'}
      </button>
      {up.input}
      <p class="tk-hint">
        {full
          ? `แนบครบ ${TK_ATT_MAX} ไฟล์แล้ว ลบอันเก่าก่อน`
          : 'รูปและเอกสารไม่เกิน 10 MB วิดีโอ MP4/WebM ไม่เกิน 25 MB รูปถูกย่อให้พอดีก่อนอัปโหลด'}
      </p>
    </Sheet>
  );
}

/** The files named by the card: a picture opens big, other files download; the cover and delete are for editors. */
function Attachments({ b, k }: { b: Board; k: Card }) {
  const edit = canEdit(b);
  if (!k.att.length) return null;
  return (
    <div class="tk-atts">
      <h6>ไฟล์แนบ {k.att.length}</h6>
      {k.att.map((id) => {
        const f = fileInfo(id);
        const img = isImage(f);
        const name = f?.name ?? 'ไฟล์แนบ';
        return (
          <div key={id} class="tk-att">
            {img ? (
              <a href={fileUrl(id)} target="_blank" rel="noopener noreferrer" aria-label={`เปิดรูป ${name}`}>
                <img class="tk-attimg" src={fileUrl(id)} alt={name} loading="lazy" />
              </a>
            ) : (
              <Icon name="clip" />
            )}
            <span class="tk-t2">
              <a href={`${fileUrl(id)}?dl=1`} download={name}>
                {name}
              </a>
              {f && <small>{sizeText(f.size)}</small>}
            </span>
            {edit && img && (
              <button
                type="button"
                class="tk-lnk"
                onClick={() =>
                  tk().editCard(n(k.id), { cover: { type: 'img', val: id, size: k.cover?.size ?? 'half' } })
                }
              >
                ใช้เป็นปก
              </button>
            )}
            {edit && (
              <button
                type="button"
                class="tk-lnk"
                aria-label={`เอา ${name} ออก`}
                onClick={() =>
                  tk().editCard(n(k.id), {
                    att: k.att.filter((x) => x !== id),
                    ...(k.cover?.val === id ? { cover: null } : {}),
                  })
                }
              >
                เอาออก
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Checklist({ b, k }: { b: Board; k: Card }) {
  const [text, setText] = useState('');
  const [split, setSplit] = useState<number | null>(null);
  const [hide, setHide] = useState(false);
  const edit = canEdit(b);
  const done = k.ck.filter((x) => x.d).length;
  const item = (id: string, p: Record<string, unknown>) => tk().send({ t: 'tk.item.edit', id: n(id), ...p });
  return (
    <div>
      {k.ck.length > 0 && (
        <div class="tk-pbar" role="img" aria-label={`ทำแล้ว ${done} จาก ${k.ck.length}`}>
          <i style={{ width: `${Math.round((done / k.ck.length) * 100)}%` }} />
        </div>
      )}
      {k.ck.map((it, i) => {
        if (hide && it.d) return null;
        const ds = itemDue(it);
        return (
          <div key={it.id} class={`tk-ck${it.d ? ' done' : ''}`}>
            <input
              type="checkbox"
              aria-label={it.t}
              checked={it.d}
              disabled={!edit}
              onChange={(e) => item(it.id, { done: e.currentTarget.checked })}
            />
            <span class="tk-ck-t">{it.t}</span>
            <select
              class="tk-in sm"
              aria-label={`คนรับผิดชอบ ${it.t}`}
              value={it.who ?? ''}
              disabled={!edit}
              onChange={(e) => item(it.id, { who: e.currentTarget.value || null })}
            >
              <option value="">ไม่มีคน</option>
              {memberIds(b).map((m) => (
                <option key={m} value={m}>
                  {nameOf(m)}
                </option>
              ))}
            </select>
            <input
              class={`tk-in sm due ${ds}`}
              type="date"
              aria-label={`วันครบ ${it.t}`}
              value={it.due ?? ''}
              disabled={!edit}
              onChange={(e) => item(it.id, { due: e.currentTarget.value || null })}
            />
            {edit && (
              <button type="button" class="tk-lnk" onClick={() => setSplit(split === i ? null : i)}>
                แยกเป็นการ์ด
              </button>
            )}
            {split === i && (
              <div class="tk-confirm" role="alert">
                แยก “{it.t}” เป็นการ์ดใหม่ไหม? ผู้รับผิดชอบและกำหนดส่งจะย้ายไปด้วย รายการนี้จะหายจากเช็กลิสต์
                <button
                  type="button"
                  class="btn sm primary"
                  onClick={() => {
                    tk().addCard(n(k.col), it.t.slice(0, 200), n(k.id), undefined, {
                      ...(it.who ? { who: [it.who] } : {}),
                      ...(it.due ? { due: it.due } : {}),
                    });
                    tk().send({ t: 'tk.item.del', id: n(it.id) });
                    setSplit(null);
                  }}
                >
                  แยก
                </button>
                <button type="button" class="btn sm" onClick={() => setSplit(null)}>
                  ยกเลิก
                </button>
              </div>
            )}
          </div>
        );
      })}
      {edit && (
        <textarea
          class="tk-in"
          rows={2}
          placeholder="วางได้หลายบรรทัด บรรทัดละ 1 รายการ"
          aria-label="รายการเช็กลิสต์ใหม่"
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
        />
      )}
      <div class="tk-row">
        {edit && (
          <button
            type="button"
            class="btn sm"
            disabled={!text.trim()}
            onClick={() => {
              tk().addItems(
                n(k.id),
                text
                  .split('\n')
                  .map((x) => x.trim().slice(0, 200))
                  .filter(Boolean),
                k.check ? n(k.check) : undefined,
              );
              setText('');
            }}
          >
            + เพิ่มรายการ
          </button>
        )}
        {k.ck.some((x) => x.d) && (
          <button type="button" class="btn sm" onClick={() => setHide(!hide)}>
            {hide ? 'แสดงที่ทำแล้ว' : 'ซ่อนที่ทำแล้ว'}
          </button>
        )}
      </div>
    </div>
  );
}

function Comments({ b, k }: { b: Board; k: Card }) {
  const [text, setText] = useState('');
  const [pic, setPic] = useState<TkFile | null>(null);
  const [edit, setEdit] = useState<{ c: Comment; t: string } | null>(null);
  const can = canEdit(b);
  const coms = [...k.com].sort((a, z) => z.at - a.at);
  const logs = [...k.log].sort((a, z) => z.at - a.at);
  return (
    <div>
      {can && (
        <div class="tk-composer">
          <RichBox
            value={text}
            onValue={setText}
            label="ความคิดเห็นใหม่"
            placeholder="แสดงความคิดเห็น พิมพ์ @ชื่อ เพื่อกล่าวถึง"
            board={b.id}
            rows={3}
            onFile={(f) => setPic(f)}
          />
          <div class="tk-row tk-between">
            <span class="tk-row">
              {pic && (
                <span class="tk-chip">
                  {pic.name}{' '}
                  <button type="button" class="tk-lnk" aria-label="เอารูปออกจากความคิดเห็น" onClick={() => setPic(null)}>
                    ✕
                  </button>
                </span>
              )}
            </span>
            <button
              type="button"
              class="btn sm primary"
              disabled={!text.trim()}
              onClick={() => {
                tk().addComment(n(k.id), toWire(text.trim()).slice(0, 4000), pic ? [pic.id] : undefined);
                setText('');
                setPic(null);
              }}
            >
              ส่ง
            </button>
          </div>
        </div>
      )}
      {(
        [...coms.map((c) => ({ c, g: undefined })), ...logs.map((g) => ({ g, c: undefined }))] as {
          c?: Comment;
          g?: LogEntry;
        }[]
      ).map((x, i) => {
        if (x.g)
          return (
            <div key={`g${i}`} class="tk-act">
              <b>{nameOf(x.g.by)} </b>
              {logText(b, x.g)}
              <small>{since(x.g.at)}</small>
            </div>
          );
        const c = x.c as Comment;
        return (
          <div key={`c${c.id}`} class="tk-act">
            <div class="tk-row">
              <Av name={c.by} size="sm" />
              <b>{nameOf(c.by)}</b>
              <small>
                {since(c.at)}
                {c.editedAt ? ' · แก้ไขแล้ว' : ''}
              </small>
            </div>
            {edit?.c.id === c.id ? (
              <div>
                <RichBox
                  value={edit.t}
                  onValue={(t) => setEdit({ c, t })}
                  label="แก้ความคิดเห็น"
                  board={b.id}
                  rows={3}
                  focus
                  onFile={() => {}}
                />
                <div class="tk-row">
                  <button
                    type="button"
                    class="btn sm primary"
                    disabled={!edit.t.trim()}
                    onClick={() => {
                      tk().send({ t: 'tk.com.edit', id: n(c.id), text: toWire(edit.t.trim()).slice(0, 4000) });
                      setEdit(null);
                    }}
                  >
                    บันทึก
                  </button>
                  <button type="button" class="btn sm" onClick={() => setEdit(null)}>
                    ยกเลิก
                  </button>
                </div>
              </div>
            ) : (
              c.t && <RichView text={fromWire(c.t)} />
            )}
            {c.att && (
              <a href={fileUrl(c.att)} target="_blank" rel="noopener noreferrer">
                <img
                  class="tk-attimg"
                  src={fileUrl(c.att)}
                  alt={fileInfo(c.att)?.name ?? 'รูปในความคิดเห็น'}
                  loading="lazy"
                />
              </a>
            )}
            <div class="tk-row">
              {[...new Set(c.rx.map((r) => r.emoji))].map((e) => (
                <button key={e} type="button" class="tk-chip" disabled={!can} onClick={() => tk().react(n(c.id), e)}>
                  {e} {c.rx.filter((r) => r.emoji === e).length}
                </button>
              ))}
              {can && (
                <button
                  type="button"
                  class="tk-chip"
                  title="ใส่อีโมจิ"
                  onClick={() => {
                    const used = new Set(c.rx.filter((r) => r.uid === ME).map((r) => r.emoji));
                    const e = ['👍', '🎉', '👀', '❤️'].find((y) => !used.has(y)) ?? '👍';
                    tk().react(n(c.id), e);
                  }}
                >
                  ☺ +
                </button>
              )}
              {c.by === ME && (
                <button type="button" class="tk-lnk" onClick={() => setEdit({ c, t: fromWire(c.t) })}>
                  แก้
                </button>
              )}
              {(c.by === ME || canAdmin(b)) && (
                <button type="button" class="tk-lnk" onClick={() => tk().send({ t: 'tk.com.del', id: n(c.id) })}>
                  ลบ
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const PICKS: [string, string][] = [
  ['cover', 'ปก'],
  ['move', 'ย้าย / ลำดับ'],
  ['attach', 'แนบ'],
];

/** The open card: everything about it in one place, with the pickers opening inline under the button row. */
export function CardDetail({ b, k }: { b: Board; k: Card }) {
  useRev();
  const pk = ui.pick.value;
  const edit = canEdit(b);
  const close = () => {
    ui.open.value = null;
    ui.pick.value = null;
    ui.field.value = null;
  };
  const col = b.cols.find((c) => c.id === k.col);
  const pos = b.cards.filter((x) => x.col === k.col).findIndex((x) => x.id === k.id) + 1;
  const cover = k.cover && coverUrl(k.cover);
  const pasted = useRef<string[]>([]);
  useEffect(() => {
    pasted.current = [];
  }, [k.att.join()]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop closes it; Escape is handled by the dialog
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the card
    <div class="tk-over" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="tk-card" role="dialog" aria-label={k.title}>
        <button type="button" class="icon-btn tk-x" aria-label="ปิดการ์ด" onClick={close}>
          <Icon name="close" />
        </button>
        <div class="tk-card-l">
          {cover && <div class="tk-mcov" style={{ backgroundImage: `url("${cover}")` }} />}
          <div class="tk-top">
            <button
              type="button"
              class="tk-chip"
              aria-pressed={!!k.watch}
              onClick={() => tk().send({ t: 'tk.watch', card: n(k.id), on: !k.watch })}
            >
              {k.watch ? 'กำลังติดตาม' : 'ติดตาม'}
            </button>
            <button
              type="button"
              class="tk-chip"
              onClick={() => {
                const url = cardLink(b.id, k.id);
                const done = () => say('คัดลอกลิงก์แล้ว สมาชิกบ้านที่มีสิทธิ์ดูบอร์ดจะเปิดการ์ดนี้ได้');
                if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => say(url));
                else say(url);
              }}
            >
              แชร์ลิงก์
            </button>
            {edit && (
              <button
                type="button"
                class="tk-chip"
                onClick={() => {
                  tk().editCard(n(k.id), { tpl: !k.tpl });
                  say(k.tpl ? 'เอาออกจากเทมเพลตแล้ว' : 'ทำเป็นเทมเพลตแล้ว เลือกใช้ได้ที่ "สร้างจากเทมเพลต" ท้ายคอลัมน์');
                }}
              >
                {k.tpl ? 'เลิกเป็นเทมเพลต' : 'ทำเป็นเทมเพลต'}
              </button>
            )}
            {edit && !k.tpl && (
              <button
                type="button"
                class="tk-chip"
                onClick={() => {
                  tk().send({ t: 'tk.card.archive', id: n(k.id) });
                  close();
                }}
              >
                เก็บเข้าคลัง
              </button>
            )}
          </div>
          <div class="tk-title">
            <button
              type="button"
              class={`tk-cbx big${k.done ? ' on' : ''}`}
              aria-label={k.done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จ'}
              disabled={!edit}
              onClick={() => tk().editCard(n(k.id), { done: !k.done })}
            >
              {k.done && <Icon name="check" />}
            </button>
            {edit ? (
              <Inline id="card" tag="h3" value={k.title} onSave={(v) => tk().editCard(n(k.id), { title: v })} />
            ) : (
              <h3>{k.title}</h3>
            )}
          </div>
          <p class="tk-where">
            อยู่ในคอลัมน์{' '}
            {edit ? (
              <button type="button" class="tk-lnk" onClick={() => (ui.pick.value = 'move')}>
                {col?.name}
              </button>
            ) : (
              col?.name
            )}{' '}
            {k.tpl ? '· เทมเพลตการ์ด' : `· ลำดับที่ ${pos}`}
          </p>
          <FieldRow b={b} k={k} />
          {edit && (
            <div class="tk-row tk-adds">
              {PICKS.map(([id, t]) => (
                <button
                  key={id}
                  type="button"
                  class="tk-chip"
                  aria-pressed={pk === id}
                  onClick={() => (ui.pick.value = pk === id ? null : id)}
                >
                  {id === 'attach' && <Icon name="clip" />} {t}
                </button>
              ))}
            </div>
          )}
          {pk === 'cover' && <CoverPick b={b} k={k} />}
          {pk === 'move' && <MovePick b={b} k={k} />}
          {pk === 'attach' && <AttachPick b={b} k={k} />}
          <Attachments b={b} k={k} />
          <h6>รายละเอียด</h6>
          <RichDesc
            key={k.id}
            label="รายละเอียด"
            placeholder="รายละเอียด ใส่ลิงก์ รูป หรือ @ชื่อ ได้"
            value={fromWire(k.desc)}
            disabled={!edit}
            board={b.id}
            onSave={(v) => tk().editCard(n(k.id), { desc: toWire(v).slice(0, 4000) })}
            onFile={(f) => {
              // two pictures pasted close together must both stay: add to what is already named, not to the last echo
              const have = [...new Set([...k.att, ...pasted.current])];
              if (have.length >= TK_ATT_MAX) return say(`แนบครบ ${TK_ATT_MAX} ไฟล์แล้ว`);
              pasted.current = [...have, f.id];
              tk().editCard(n(k.id), { att: pasted.current });
            }}
          />
          <h6>เช็กลิสต์ {k.ck.length ? `${k.ck.filter((x) => x.d).length}/${k.ck.length}` : ''}</h6>
          <Checklist b={b} k={k} />
        </div>
        <div class="tk-card-r">
          <h6>ความคิดเห็นและประวัติ</h6>
          <Comments b={b} k={k} />
        </div>
      </div>
    </div>
  );
}
