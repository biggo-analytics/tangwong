import { TK_ATT_MAX, TK_VIDEO_TYPES, type TkFile } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { errorText } from '../../lib/api';
import { addTaskFile } from '../../lib/task-files';
import { Icon } from '../common';
import {
  type Board,
  boards,
  type Card,
  COLORS,
  type Comment,
  canAdmin,
  canEdit,
  coverUrl,
  dueState,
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
  labelOf,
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
import { cardLink } from './link';
import { Av, Inline, Lb, PickList, SavedText, Sheet, say, ui } from './parts';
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

function WhoPick({ b, k }: { b: Board; k: Card }) {
  const set = (who: string[]) => tk().editCard(n(k.id), { who });
  return (
    <Sheet title="คนรับผิดชอบ" onClose={() => (ui.pick.value = null)}>
      <PickList
        items={memberIds(b)}
        label={(m) => nameOf(m)}
        on={(m) => k.who.includes(m)}
        lead={(m) => <Av name={m} />}
        placeholder="ค้นหาสมาชิกบอร์ด"
        onPick={(m) => set(k.who.includes(m) ? k.who.filter((w) => w !== m) : [...k.who, m])}
      />
      <p class="tk-hint">เลือกได้หลายคน ถ้ายังไม่อยู่ในบอร์ด ให้เชิญก่อน</p>
      {!k.who.includes(ME) && (
        <button type="button" class="btn sm" onClick={() => set([...k.who, ME])}>
          รับงานนี้เอง
        </button>
      )}
    </Sheet>
  );
}

function LabelPick({ b, k }: { b: Board; k: Card }) {
  const [edit, setEdit] = useState<string | null>(null);
  const cur = edit && edit !== 'new' ? labelOf(b, edit) : undefined;
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0] ?? '');
  const open = (id: string) => {
    const l = id === 'new' ? undefined : labelOf(b, id);
    setName(l?.name ?? '');
    setColor(l?.color ?? COLORS[0] ?? '');
    setEdit(id);
  };
  if (edit)
    return (
      <Sheet
        title={edit === 'new' ? 'สร้างป้ายใหม่' : 'แก้ป้าย'}
        onClose={() => setEdit(null)}
        foot={
          <>
            {cur && (
              <button
                type="button"
                class="btn sm"
                onClick={() => {
                  tk().send({ t: 'tk.label.del', id: n(cur.id) });
                  setEdit(null);
                }}
              >
                ลบป้ายออกจากทุกการ์ด
              </button>
            )}
            <button type="button" class="btn sm" onClick={() => setEdit(null)}>
              กลับ
            </button>
            <button
              type="button"
              class="btn sm primary"
              onClick={() => {
                if (cur) tk().send({ t: 'tk.label.edit', id: n(cur.id), name: name.trim(), color });
                else tk().send({ t: 'tk.label.add', board: n(b.id), name: name.trim(), color });
                setEdit(null);
              }}
            >
              บันทึก
            </button>
          </>
        }
      >
        <label class="tk-field">
          ชื่อ
          <input
            class="tk-in"
            value={name}
            placeholder="ชื่อป้าย (เว้นว่างได้)"
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <div class="tk-swatches">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              class={`tk-sw${c === color ? ' on' : ''}`}
              style={{ background: c }}
              aria-label={`สี ${c}`}
              onClick={() => setColor(c)}
            />
          ))}
        </div>
      </Sheet>
    );
  return (
    <Sheet title="ป้าย" onClose={() => (ui.pick.value = null)}>
      <PickList
        items={b.labels}
        label={(l) => l.name || '(ไม่มีชื่อ)'}
        on={(l) => k.lbs.includes(l.id)}
        lead={(l) => <Lb name={l.name} color={l.color} />}
        tail={(l) => (
          <button type="button" class="tk-lnk" onClick={() => open(l.id)}>
            แก้
          </button>
        )}
        placeholder="ค้นหาป้าย"
        onPick={(l) =>
          tk().editCard(n(k.id), {
            lbs: (k.lbs.includes(l.id) ? k.lbs.filter((i) => i !== l.id) : [...k.lbs, l.id]).map(Number),
          })
        }
      />
      <button type="button" class="btn sm" onClick={() => open('new')}>
        + สร้างป้ายใหม่
      </button>
    </Sheet>
  );
}

function DatesPick({ k }: { k: Card }) {
  const [s, setS] = useState(k.start);
  const [d, setD] = useState(k.due);
  const [tm, setTm] = useState(k.dueTime ?? '18:00');
  const [rem, setRem] = useState(k.rem ?? 'ก่อน 1 วัน');
  const [rep, setRep] = useState(k.rep ?? 'ไม่ทำซ้ำ');
  return (
    <Sheet
      title="วันที่"
      onClose={() => (ui.pick.value = null)}
      foot={
        <>
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              tk().editCard(n(k.id), { start: '', due: '' });
              ui.pick.value = null;
            }}
          >
            เอาวันที่ออก
          </button>
          <button
            type="button"
            class="btn sm primary"
            onClick={() => {
              tk().editCard(n(k.id), { start: s, due: d, dueTime: tm, rem, rep });
              ui.pick.value = null;
            }}
          >
            บันทึก
          </button>
        </>
      }
    >
      <div class="tk-two">
        <label class="tk-field">
          วันเริ่ม
          <input class="tk-in" type="date" value={s} onInput={(e) => setS(e.currentTarget.value)} />
        </label>
        <label class="tk-field">
          วันครบกำหนด
          <input class="tk-in" type="date" value={d} onInput={(e) => setD(e.currentTarget.value)} />
        </label>
        <label class="tk-field">
          เวลา
          <input class="tk-in" type="time" value={tm} onInput={(e) => setTm(e.currentTarget.value)} />
        </label>
        <label class="tk-field">
          เตือน
          <select class="tk-in" value={rem} onChange={(e) => setRem(e.currentTarget.value)}>
            {['ไม่เตือน', 'ตอนครบกำหนด', 'ก่อน 1 ชม.', 'ก่อน 1 วัน', 'ก่อน 2 วัน'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      <label class="tk-field">
        ทำซ้ำ
        <select class="tk-in" value={rep} onChange={(e) => setRep(e.currentTarget.value)}>
          {['ไม่ทำซ้ำ', 'ทุกวัน', 'ทุกสัปดาห์', 'ทุกเดือน'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <p class="tk-hint">สีเทายังไม่ใกล้กำหนด · เหลืองเหลือไม่เกิน 24 ชม. · แดงเลยกำหนด · เขียวเสร็จแล้ว</p>
    </Sheet>
  );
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

/** One field's value as text for the property list. */
function valueText(f: Field, k: Card): string {
  const v = k.fields[f.id];
  if (v === undefined || v === '' || v === false) return '';
  if (f.type === 'check') return '✓';
  if (f.type === 'date') return fmt(String(v));
  return String(v);
}
const isUrl = (t: string) => /^https?:\/\//.test(t);

/** An input for one field that saves on blur or Enter and cancels on Esc (a select or a date saves when chosen). */
function FieldEdit({ f, k, done }: { f: Field; k: Card; done: () => void }) {
  const [draft, setDraft] = useState(String(k.fields[f.id] ?? ''));
  const over = useRef(false); // Enter, blur and Esc all end the edit once
  const save = (raw: string) => {
    if (over.current) return;
    over.current = true;
    const v = raw.trim();
    if (String(k.fields[f.id] ?? '') !== v)
      tk().setValue(Number(k.id), Number(f.id), v === '' ? null : f.type === 'number' ? Number(v) : v);
    done();
  };
  const keys = (e: { key: string; stopPropagation(): void }) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      over.current = true;
      done();
    } else if (e.key === 'Enter' && f.type !== 'drop') save(draft);
  };
  const focus = (el: { focus(): void } | null) => {
    el?.focus();
  };
  if (f.type === 'drop')
    return (
      <select
        ref={focus}
        class="tk-in"
        aria-label={f.name}
        value={draft}
        onChange={(e) => save(e.currentTarget.value)}
        onBlur={() => save(draft)}
        onKeyDown={keys}
      >
        <option value="">—</option>
        {f.opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    );
  return (
    <input
      ref={focus}
      class="tk-in"
      aria-label={f.name}
      type={(f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text') as 'text'}
      value={draft}
      onInput={(e) => setDraft(e.currentTarget.value)}
      onBlur={() => save(draft)}
      onKeyDown={keys}
    />
  );
}

/** A dropdown field: one choice from its options, a tick on the current one; picking the current one clears it. */
function DropPick({ f, k }: { f: Field; k: Card }) {
  const cur = String(k.fields[f.id] ?? '');
  return (
    <Sheet title={f.name} onClose={() => (ui.pick.value = null)}>
      <PickList
        items={f.opts}
        label={(o) => o}
        on={(o) => o === cur}
        placeholder="ค้นหาตัวเลือก"
        onPick={(o) => {
          tk().setValue(Number(k.id), Number(f.id), o === cur ? null : o);
          ui.pick.value = null;
        }}
      />
    </Sheet>
  );
}

/**
 * The card's properties as ONE vertical list (label | value): people, labels and date always, then each custom field
 * with a value, then "+ ฟิลด์" for the empty ones. A click anywhere on a row opens its picker or editor right under it.
 */
function PropList({ b, k }: { b: Board; k: Card }) {
  const [more, setMore] = useState(false);
  const edit = canEdit(b);
  const pk = ui.pick.value;
  const editing = ui.field.value;
  const ds = dueState(k);
  const stop = () => {
    ui.field.value = null;
  };
  /** A row whose whole area is a button (a stretched overlay); `value` only shows, clicks fall through to the overlay. */
  const prow = (
    key: string,
    name: string,
    value: ComponentChildren,
    onOpen: () => void,
    extra?: ComponentChildren,
    pop?: ComponentChildren,
  ) => (
    <div key={key} class="tk-pwrap">
      <div class="tk-prow">
        <button type="button" class="tk-rowbtn" aria-label={name} disabled={!edit} onClick={onOpen} />
        <span class="tk-pname">{name}</span>
        <span class="tk-pval">{value}</span>
        {extra}
      </div>
      {pop && (
        <div class="tk-pop" role="dialog" aria-label={name}>
          {pop}
        </div>
      )}
    </div>
  );
  // a dropdown floats over the content: an outside press or Esc closes it
  useEffect(() => {
    if (!pk || !/^(who|lbs|dates|field:)/.test(pk)) return;
    const down = (e: Event) => {
      const t = e.target as Element;
      if (!t.closest('.tk-pop') && !t.closest('.tk-rowbtn')) ui.pick.value = null;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      ui.pick.value = null;
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key, true);
    };
  }, [pk]);
  const none = <span class="tk-muted">ยังไม่มี</span>;
  const toggle = (id: string) => () => {
    ui.field.value = null;
    ui.pick.value = pk === id ? null : id;
  };
  const fieldRow = (f: Field) => {
    const t = valueText(f, k);
    const open = () => {
      ui.pick.value = null;
      ui.field.value = f.id;
    };
    if (f.type === 'drop')
      return prow(
        f.id,
        f.name,
        t || <span class="tk-muted">—</span>,
        () => {
          ui.field.value = null;
          ui.pick.value = pk === `field:${f.id}` ? null : `field:${f.id}`;
        },
        undefined,
        pk === `field:${f.id}` && <DropPick f={f} k={k} />,
      );
    if (editing === f.id)
      return (
        <div key={f.id} class="tk-prow editing">
          <span class="tk-pname">{f.name}</span>
          <FieldEdit f={f} k={k} done={stop} />
        </div>
      );
    if (f.type === 'check')
      return prow(f.id, f.name, t || <span class="tk-muted">—</span>, () =>
        tk().setValue(Number(k.id), Number(f.id), k.fields[f.id] === true ? null : true),
      );
    if (t && isUrl(t))
      return prow(
        f.id,
        f.name,
        <a href={t} target="_blank" rel="noopener noreferrer" title={t}>
          {t}
        </a>,
        open,
        <button type="button" class="tk-lnk tk-pedit" aria-label={`แก้ ${f.name}`} onClick={open}>
          <Icon name="pencil" />
        </button>,
      );
    return prow(f.id, f.name, t || <span class="tk-muted">—</span>, open);
  };
  const filled = b.fields.filter((f) => valueText(f, k));
  const empty = b.fields.filter((f) => !valueText(f, k));
  return (
    <div class="tk-props">
      {prow(
        'who',
        'คนรับผิดชอบ',
        k.who.length ? (
          <span class="tk-wrap">
            {k.who.map((w) => (
              <span key={w} class="tk-tag">
                <Av name={w} size="sm" />
                {nameOf(w)}
              </span>
            ))}
          </span>
        ) : (
          none
        ),
        toggle('who'),
        undefined,
        pk === 'who' && <WhoPick b={b} k={k} />,
      )}
      {prow(
        'lbs',
        'ป้าย',
        k.lbs.length ? (
          <span class="tk-wrap">
            {k.lbs.map((id) => {
              const l = labelOf(b, id);
              return l && <Lb key={id} name={l.name} color={l.color} />;
            })}
          </span>
        ) : (
          none
        ),
        toggle('lbs'),
        undefined,
        pk === 'lbs' && <LabelPick b={b} k={k} />,
      )}
      {prow(
        'dates',
        'วันที่',
        k.start || k.due ? (
          <span class={`tk-chip due ${ds}`}>
            <Icon name="calendar" />
            {k.start ? `${fmt(k.start)} – ` : ''}
            {k.due ? `${fmt(k.due)}${k.dueTime ? ` ${k.dueTime}` : ''}` : ''}
            {ds === 'late' ? ' · เลยกำหนด' : ds === 'soon' ? ' · ใกล้ครบ' : ds === 'done' ? ' · เสร็จแล้ว' : ''}
          </span>
        ) : (
          none
        ),
        toggle('dates'),
        undefined,
        pk === 'dates' && <DatesPick k={k} />,
      )}
      {filled.map(fieldRow)}
      {(more || empty.some((f) => f.id === editing || `field:${f.id}` === pk)) && empty.map(fieldRow)}
      {b.fields.length > 0 && empty.length > 0 && (
        <button type="button" class="tk-add" aria-expanded={more} onClick={() => setMore(!more)}>
          + ฟิลด์
        </button>
      )}
      {(more || empty.length === 0) && canAdmin(b) && (
        <button type="button" class="tk-add" onClick={() => (ui.dialog.value = { kind: 'fields' })}>
          แก้ฟิลด์
        </button>
      )}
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
          <PropList b={b} k={k} />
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
