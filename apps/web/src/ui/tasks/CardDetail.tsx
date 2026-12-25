import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  archived,
  attachError,
  type Board,
  blank,
  boards,
  type Card,
  COLORS,
  type Comment,
  clone,
  colName,
  coverUrl,
  dueState,
  type Field,
  type FieldValue,
  type FileMeta,
  files,
  findBoard,
  fmt,
  IMG2,
  isAdmin,
  isMember,
  itemDue,
  type Link,
  type LogEntry,
  labelOf,
  log,
  logText,
  ME,
  memberIds,
  newFileId,
  since,
  touch,
  uid,
  useRev,
} from './data';
import { Av, Inline, Lb, PickList, Sheet, StorageBar, say, ui } from './parts';

const md = (t: string) =>
  t.split(/(@\S+)/g).map((p, i) =>
    p.startsWith('@') ? (
      <span key={`${i}${p}`} class="tk-mention">
        {p}
      </span>
    ) : (
      p
    ),
  );

/** A field value as the card back and the table edit it: text, number, date, tick box or a choice. */
export function FieldInput({ f, k, onChange }: { f: Field; k: Card; onChange?: () => void }) {
  const v = k.fields[f.id];
  const set = (x: FieldValue) => {
    k.fields[f.id] = x;
    log(k, 'field', { id: f.id });
    touch();
    onChange?.();
  };
  if (f.type === 'check')
    return (
      <input type="checkbox" aria-label={f.name} checked={v === true} onChange={(e) => set(e.currentTarget.checked)} />
    );
  if (f.type === 'drop')
    return (
      <select class="tk-in" aria-label={f.name} value={String(v ?? '')} onChange={(e) => set(e.currentTarget.value)}>
        <option value="">—</option>
        {f.opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    );
  if (f.type === 'number')
    return (
      <input
        class="tk-in"
        aria-label={f.name}
        type="number"
        value={String(v ?? '')}
        onChange={(e) => set(Number(e.currentTarget.value))}
      />
    );
  if (f.type === 'date')
    return (
      <input
        class="tk-in"
        aria-label={f.name}
        type="date"
        value={String(v ?? '')}
        onChange={(e) => set(e.currentTarget.value)}
      />
    );
  return (
    <input
      class="tk-in"
      aria-label={f.name}
      type="text"
      value={String(v ?? '')}
      onChange={(e) => set(e.currentTarget.value)}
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
  return (
    <Sheet title="คนรับผิดชอบ" onClose={() => (ui.pick.value = null)}>
      <PickList
        items={memberIds(b)}
        label={(m) => m}
        on={(m) => k.who.includes(m)}
        lead={(m) => <Av name={m} />}
        placeholder="ค้นหาสมาชิกบอร์ด"
        onPick={(m) => {
          if (k.who.includes(m)) k.who = k.who.filter((w) => w !== m);
          else {
            k.who.push(m);
            log(k, 'assign', { uid: m });
          }
          touch();
        }}
      />
      <p class="tk-hint">เลือกได้หลายคน คนที่ไม่อยู่ในบอร์ดต้องเชิญเข้าบอร์ดก่อน</p>
      {!k.who.includes(ME) && (
        <button
          type="button"
          class="btn sm"
          onClick={() => {
            k.who.push(ME);
            log(k, 'assign', { uid: ME });
            touch();
          }}
        >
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
                  b.labels = b.labels.filter((x) => x !== cur);
                  for (const c of b.cards) c.lbs = c.lbs.filter((x) => x !== cur.id);
                  touch();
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
                if (cur) {
                  cur.name = name;
                  cur.color = color;
                } else {
                  const id = uid('l');
                  b.labels.push({ id, name, color });
                  k.lbs.push(id);
                }
                touch();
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
        onPick={(l) => {
          k.lbs = k.lbs.includes(l.id) ? k.lbs.filter((i) => i !== l.id) : [...k.lbs, l.id];
          touch();
        }}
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
              k.start = '';
              k.due = '';
              touch();
              ui.pick.value = null;
            }}
          >
            เอาวันที่ออก
          </button>
          <button
            type="button"
            class="btn sm primary"
            onClick={() => {
              k.start = s;
              k.due = d;
              k.dueTime = tm;
              k.rem = rem;
              k.rep = rep;
              log(k, 'due', { due: d });
              touch();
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
      <p class="tk-hint">สีบนการ์ด: เทา = อีกนาน · เหลือง = ภายใน 24 ชม. · แดง = เลยกำหนด · เขียว = เสร็จแล้ว</p>
    </Sheet>
  );
}

function CoverPick({ k }: { k: Card }) {
  const size = k.cover?.size ?? 'half';
  const set = (cover: Card['cover']) => {
    k.cover = cover;
    touch();
  };
  return (
    <Sheet
      title="ปกการ์ด"
      onClose={() => (ui.pick.value = null)}
      foot={
        k.cover && (
          <button type="button" class="btn sm" onClick={() => set(null)}>
            เอาปกออก
          </button>
        )
      }
    >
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
      <div class="tk-swatches">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            class={`tk-sw${k.cover?.val === c ? ' on' : ''}`}
            style={{ background: c }}
            aria-label={`ปกสี ${c}`}
            onClick={() => set({ type: 'color', val: c, size })}
          />
        ))}
      </div>
      <div class="tk-swatches">
        {k.att
          .map((id) => files.get(id))
          .filter((f): f is FileMeta => !!f && f.kind === 'img' && !!f.url)
          .map((f) => (
            <button
              key={f.id}
              type="button"
              class={`tk-thumb${k.cover?.val === f.id ? ' on' : ''}`}
              style={{ backgroundImage: `url("${f.url}")` }}
              aria-label={`ปกจาก ${f.name}`}
              onClick={() => set({ type: 'img', val: f.id, size })}
            />
          ))}
      </div>
    </Sheet>
  );
}

function MovePick({ b, k }: { b: Board; k: Card }) {
  const [bid, setBid] = useState(b.id);
  const [cid, setCid] = useState(k.col);
  const bb = findBoard(bid) ?? b;
  const col = bb.cols.some((c) => c.id === cid) ? cid : (bb.cols[0]?.id ?? '');
  const n = bb.cards.filter((x) => x.col === col && x !== k).length;
  const [pos, setPos] = useState(String(b.cards.filter((x) => x.col === k.col).indexOf(k) + 1));
  const go = (where: 'top' | 'bottom' | 'pos') => {
    const from = k.col;
    b.cards.splice(b.cards.indexOf(k), 1);
    k.col = col;
    k.pos = '';
    const same = bb.cards.filter((x) => x.col === col);
    const p = where === 'top' ? 0 : where === 'bottom' ? same.length : Number(pos) - 1;
    const at = same[p];
    if (at) bb.cards.splice(bb.cards.indexOf(at), 0, k);
    else bb.cards.push(k);
    if (bb !== b) {
      k.who = k.who.filter((w) => isMember(bb, w));
      k.lbs = [];
      ui.board.value = bb.id;
      say(`ย้ายไปบอร์ด ${bb.name} แล้ว คนที่ไม่อยู่ในบอร์ดนั้นถูกเอาออกจากการ์ด`);
    }
    log(k, 'moved', { from, to: col, n: p + 1 });
    ui.pick.value = null;
    touch();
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
              const c = clone(k);
              c.id = uid('k');
              c.title += ' (สำเนา)';
              c.log = [{ by: ME, kind: 'copied', data: { title: k.title }, at: Date.now() }];
              b.cards.splice(b.cards.indexOf(k) + 1, 0, c);
              ui.pick.value = null;
              say('คัดลอกการ์ดแล้ว');
              touch();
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
      <div class="tk-two">
        <label class="tk-field">
          บอร์ด
          <select class="tk-in" value={bid} onChange={(e) => setBid(e.currentTarget.value)}>
            {boards.value.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label class="tk-field">
          คอลัมน์
          <select class="tk-in" value={col} onChange={(e) => setCid(e.currentTarget.value)}>
            {bb.cols.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label class="tk-field">
          ลำดับ
          <select class="tk-in" value={pos} onChange={(e) => setPos(e.currentTarget.value)}>
            {Array.from({ length: n + 1 }, (_, i) => (
              <option key={`p${i}`} value={String(i + 1)}>
                {i + 1}
                {i === 0 ? ' (บนสุด)' : i === n ? ' (ล่างสุด)' : ''}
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
      <p class="tk-hint">หรือลากการ์ดขึ้นลงในคอลัมน์ได้เลย เส้นสีม่วงบอกตำแหน่งที่จะวาง</p>
    </Sheet>
  );
}

function AttachPick({ k }: { k: Card }) {
  const [link, setLink] = useState('');
  const [txt, setTxt] = useState('');
  const [error, setError] = useState('');
  const add = (a: Link) => {
    k.links.push(a);
    log(k, 'attachlink');
    ui.pick.value = null;
    touch();
  };
  const others = boards.value.flatMap((bb) => bb.cards.filter((c) => c !== k).map((c) => ({ bb, c })));
  const hits = others.filter(({ c }) => !link || /^https?:/.test(link) || c.title.includes(link)).slice(0, 6);
  return (
    <Sheet
      title="แนบ"
      onClose={() => (ui.pick.value = null)}
      foot={
        <button
          type="button"
          class="btn sm primary"
          onClick={() => {
            if (!/^https:\/\//.test(link.trim())) return say('ลิงก์ต้องขึ้นต้นด้วย https://');
            add({
              kind: 'link',
              url: link.trim(),
              name:
                txt.trim() ||
                link
                  .trim()
                  .replace(/^https:\/\//, '')
                  .split('/')[0] ||
                link,
            });
          }}
        >
          แนบลิงก์
        </button>
      }
    >
      <label class="btn sm tk-file">
        <Icon name="clip" /> เลือกไฟล์ (รูป วิดีโอ เอกสาร)
        <input
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const picked = Array.from(e.currentTarget.files ?? []);
            let n = 0;
            for (const f of picked) {
              const err = attachError(f);
              if (err) {
                setError(err);
                continue;
              }
              const kind = f.type.startsWith('image/') ? 'img' : f.type.startsWith('video/') ? 'video' : 'file';
              // the file becomes an opaque id on the card; its bytes belong to the later files ADR
              const id = newFileId();
              files.set(id, { id, kind, name: f.name, url: URL.createObjectURL(f), size: f.size });
              k.att.push(id);
              if (kind === 'img' && !k.cover) k.cover = { type: 'img', val: id, size: 'half' };
              n++;
            }
            if (n) {
              log(k, 'attach');
              ui.pick.value = null;
              touch();
            }
          }}
        />
      </label>
      {error && (
        <p class="tk-error" role="alert">
          {error}
        </p>
      )}
      <StorageBar />
      <p class="tk-hint">วิดีโอเล่นในการ์ดได้เลย (ตัวอย่างนี้ยังไม่ได้อัปโหลดจริง)</p>
      <input
        class="tk-in"
        placeholder="วางลิงก์ หรือพิมพ์ค้นการ์ด"
        aria-label="ลิงก์หรือค้นการ์ด"
        value={link}
        onInput={(e) => setLink(e.currentTarget.value)}
      />
      <input
        class="tk-in"
        placeholder="ชื่อที่จะแสดง (ไม่ใส่ก็ได้)"
        aria-label="ชื่อที่จะแสดง"
        value={txt}
        onInput={(e) => setTxt(e.currentTarget.value)}
      />
      <div class="tk-plist">
        {hits.map(({ bb, c }) => (
          <button
            key={c.id}
            type="button"
            class="tk-pitem tk-pmain"
            onClick={() => add({ kind: 'card', name: '', boardId: bb.id, cardId: c.id })}
          >
            <span class="tk-t2">
              {c.title}
              <small>
                {bb.name} · {colName(bb, c.col)}
              </small>
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function SharePick({ b, k }: { b: Board; k: Card }) {
  return (
    <Sheet
      title="แชร์การ์ด"
      onClose={() => (ui.pick.value = null)}
      foot={
        <button
          type="button"
          class="btn sm primary"
          onClick={() => {
            ui.pick.value = null;
            say('ส่งเข้าแชทแล้ว');
          }}
        >
          ส่ง
        </button>
      }
    >
      <button
        type="button"
        class="btn sm"
        onClick={() => {
          navigator.clipboard?.writeText(`/h/บ้านเรา/งาน/${b.id}/${k.id}`).catch(() => undefined);
          ui.pick.value = null;
          say('คัดลอกลิงก์แล้ว เปิดลิงก์จะเข้าบ้านแล้วเปิดการ์ดนี้ทันที');
        }}
      >
        <Icon name="link" /> คัดลอกลิงก์การ์ด
      </button>
      <label class="tk-field">
        หรือส่งเข้าแชท
        <select class="tk-in">
          <option># ทั่วไป</option>
          <option># settlement</option>
          <option>แชทส่วนตัว: ตุ่น</option>
        </select>
      </label>
      <div class="tk-chatcard">
        <b>{k.title}</b>
        <small>
          {b.name} · {colName(b, k.col)}
          {k.due ? ` · ครบ ${fmt(k.due)}` : ''}
        </small>
      </div>
      <p class="tk-hint">คนที่ไม่อยู่ในบอร์ดจะเห็นแค่ "การ์ดในบอร์ดที่คุณไม่ได้อยู่"</p>
    </Sheet>
  );
}

function Checklist({ b, k }: { b: Board; k: Card }) {
  const [text, setText] = useState('');
  const [split, setSplit] = useState<number | null>(null);
  const done = k.ck.filter((x) => x.d).length;
  return (
    <div>
      {k.ck.length > 0 && (
        <div class="tk-pbar" role="img" aria-label={`ทำแล้ว ${done} จาก ${k.ck.length}`}>
          <i style={{ width: `${Math.round((done / k.ck.length) * 100)}%` }} />
        </div>
      )}
      {k.ck.map((it, i) => {
        if (k.hideDone && it.d) return null;
        const ds = itemDue(it);
        return (
          <div key={`${i}${it.t}`} class={`tk-ck${it.d ? ' done' : ''}`}>
            <input
              type="checkbox"
              aria-label={it.t}
              checked={it.d}
              onChange={(e) => {
                it.d = e.currentTarget.checked;
                k.activeAt = Date.now();
                touch();
              }}
            />
            <span class="tk-ck-t">{it.t}</span>
            <select
              class="tk-in sm"
              aria-label={`คนรับผิดชอบ ${it.t}`}
              value={it.who ?? ''}
              onChange={(e) => {
                it.who = e.currentTarget.value || undefined;
                touch();
              }}
            >
              <option value="">ไม่มีคน</option>
              {memberIds(b).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <input
              class={`tk-in sm due ${ds}`}
              type="date"
              aria-label={`วันครบ ${it.t}`}
              value={it.due ?? ''}
              onChange={(e) => {
                it.due = e.currentTarget.value || undefined;
                touch();
              }}
            />
            <button type="button" class="tk-lnk" onClick={() => setSplit(split === i ? null : i)}>
              แยกเป็นการ์ด
            </button>
            {split === i && (
              <div class="tk-confirm" role="alert">
                แยก "{it.t}" ออกเป็นการ์ดใหม่? รายการนี้จะหายจากเช็กลิสต์ และมีการ์ดใหม่ขึ้นใต้การ์ดนี้
                <button
                  type="button"
                  class="btn sm primary"
                  onClick={() => {
                    k.ck.splice(i, 1);
                    b.cards.splice(
                      b.cards.indexOf(k) + 1,
                      0,
                      blank(k.col, it.t, {
                        who: it.who ? [it.who] : [],
                        due: it.due ?? '',
                        log: [{ by: ME, kind: 'fromcheck', data: { title: k.title }, at: Date.now() }],
                      }),
                    );
                    setSplit(null);
                    touch();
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
      <textarea
        class="tk-in"
        rows={2}
        placeholder="รายการใหม่ วางหลายบรรทัดได้ ได้รายการละบรรทัด"
        aria-label="รายการเช็กลิสต์ใหม่"
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <div class="tk-row">
        <button
          type="button"
          class="btn sm"
          disabled={!text.trim()}
          onClick={() => {
            for (const t of text.split('\n').filter((x) => x.trim()))
              k.ck.push({ id: uid('i'), t: t.trim(), d: false, pos: '' });
            setText('');
            touch();
          }}
        >
          + เพิ่มรายการ
        </button>
        {k.ck.some((x) => x.d) && (
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              k.hideDone = !k.hideDone;
              touch();
            }}
          >
            {k.hideDone ? 'แสดงที่ทำแล้ว' : 'ซ่อนที่ทำแล้ว'}
          </button>
        )}
      </div>
    </div>
  );
}

type Att = FileMeta | Link;
function AttRow({ k, a }: { k: Card; a: Att }) {
  const remove = () => {
    if ('id' in a) k.att = k.att.filter((id) => id !== a.id);
    else k.links.splice(k.links.indexOf(a), 1);
  };
  const fid = 'id' in a ? a.id : '';
  if (a.kind === 'card') {
    const bb = findBoard(a.boardId ?? '');
    const c = bb?.cards.find((x) => x.id === a.cardId);
    if (!bb || !c)
      return (
        <div class="tk-att">
          <b>การ์ดในบอร์ดที่คุณไม่ได้อยู่</b>
        </div>
      );
    return (
      <div class="tk-att">
        <button
          type="button"
          class="tk-minicard"
          onClick={() => {
            ui.board.value = bb.id;
            ui.open.value = c.id;
            ui.pick.value = null;
          }}
        >
          <small>
            {bb.name} · {colName(bb, c.col)}
          </small>
          <b>{c.title}</b>
        </button>
        <button
          type="button"
          class="tk-lnk"
          onClick={() => {
            remove();
            touch();
          }}
        >
          ลบ
        </button>
      </div>
    );
  }
  const isCover = !!fid && k.cover?.val === fid;
  return (
    <div class="tk-att">
      {a.kind === 'img' ? (
        <img src={a.url} alt="" />
      ) : (
        <span class="tk-filei">{a.kind === 'video' ? '▶' : a.kind === 'link' ? <Icon name="link" /> : 'ไฟล์'}</span>
      )}
      <div class="tk-att-b">
        <Inline
          id={`att:${fid || a.name}`}
          value={a.name}
          onSave={(v) => {
            log(k, 'filerename', { name: v });
            a.name = v;
            touch();
          }}
          tag="b"
        />
        {a.kind === 'link' ? (
          <a href={a.url} target="_blank" rel="noopener noreferrer">
            {a.url}
          </a>
        ) : (
          <small>{a.kind === 'img' ? 'รูป' : a.kind === 'video' ? 'วิดีโอ' : a.kind === 'file' ? 'ไฟล์' : ''}</small>
        )}
        <span class="tk-row">
          {a.kind === 'img' && (
            <button
              type="button"
              class="tk-lnk"
              onClick={() => {
                k.cover = isCover ? null : { type: 'img', val: fid, size: 'half' };
                touch();
              }}
            >
              {isCover ? 'เอาออกจากปก' : 'ตั้งเป็นปก'}
            </button>
          )}
          <button
            type="button"
            class="tk-lnk"
            onClick={() => {
              remove();
              if (isCover) k.cover = null;
              touch();
            }}
          >
            ลบ
          </button>
        </span>
      </div>
    </div>
  );
}

function Comments({ b, k }: { b: Board; k: Card }) {
  const [text, setText] = useState('');
  const [img, setImg] = useState('');
  const [edit, setEdit] = useState<{ c: Comment; t: string } | null>(null);
  return (
    <div>
      <div class="tk-composer">
        <textarea
          class="tk-in"
          rows={2}
          placeholder="เขียนความคิดเห็น พิมพ์ @ เพื่อเรียกคน วางรูปได้"
          aria-label="ความคิดเห็นใหม่"
          value={text}
          onInput={(e) => setText(e.currentTarget.value)}
          onPaste={(e) => {
            const it = Array.from(e.clipboardData?.items ?? []).find((x) => x.type.startsWith('image/'));
            const f = it?.getAsFile();
            if (f) {
              e.preventDefault();
              setImg(URL.createObjectURL(f));
            }
          }}
        />
        {img && (
          <div class="tk-cprev">
            <img src={img} alt="" />
            <button type="button" class="icon-btn" aria-label="เอารูปออก" onClick={() => setImg('')}>
              <Icon name="close" />
            </button>
          </div>
        )}
        <div class="tk-row tk-between">
          <span class="tk-row">
            <label class="btn sm">
              <Icon name="image" /> รูป
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  if (f) setImg(URL.createObjectURL(f));
                }}
              />
            </label>
            <button type="button" class="btn sm" onClick={() => setImg(IMG2)}>
              ใส่รูปตัวอย่าง
            </button>
          </span>
          <button
            type="button"
            class="btn sm primary"
            disabled={!text && !img}
            onClick={() => {
              let att: string | undefined;
              if (img) {
                att = newFileId();
                files.set(att, { id: att, kind: 'img', name: 'image', url: img });
              }
              k.com.unshift({ id: uid('m'), by: ME, t: text, ...(att ? { att } : {}), at: Date.now(), rx: [] });
              k.activeAt = Date.now();
              setText('');
              setImg('');
              touch();
            }}
          >
            ส่ง
          </button>
        </div>
      </div>
      {(
        [...k.com.map((c) => ({ c, g: undefined })), ...k.log.map((g) => ({ g, c: undefined }))] as {
          c?: Comment;
          g?: LogEntry;
        }[]
      ).map((x, i) => {
        if (x.g)
          return (
            <div key={`g${i}`} class="tk-act">
              <b>{x.g.by} </b>
              {logText(b, x.g)}
              <small>{since(x.g.at)}</small>
            </div>
          );
        const c = x.c as Comment;
        return (
          <div key={`c${i}`} class="tk-act">
            <div class="tk-row">
              <Av name={c.by} size="sm" />
              <b>{c.by}</b>
              <small>
                {since(c.at)}
                {c.editedAt ? ' · แก้ไขแล้ว' : ''}
              </small>
            </div>
            {edit?.c === c ? (
              <div>
                <textarea
                  class="tk-in"
                  rows={2}
                  aria-label="แก้ความคิดเห็น"
                  value={edit.t}
                  onInput={(e) => setEdit({ c, t: e.currentTarget.value })}
                />
                <div class="tk-row">
                  <button
                    type="button"
                    class="btn sm primary"
                    onClick={() => {
                      c.t = edit.t;
                      c.editedAt = Date.now();
                      setEdit(null);
                      touch();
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
              c.t && <p>{md(c.t)}</p>
            )}
            {c.att && <img class="tk-cimg" src={files.get(c.att)?.url} alt="" />}
            <div class="tk-row">
              {[...new Set(c.rx.map((r) => r.emoji))].map((e) => {
                const n = c.rx.filter((r) => r.emoji === e).length;
                return (
                  <button
                    key={e}
                    type="button"
                    class="tk-chip"
                    onClick={() => {
                      const mine = c.rx.some((r) => r.uid === ME && r.emoji === e);
                      c.rx = mine
                        ? c.rx.filter((r) => !(r.uid === ME && r.emoji === e))
                        : [...c.rx, { uid: ME, emoji: e }];
                      touch();
                    }}
                  >
                    {e} {n}
                  </button>
                );
              })}
              <button
                type="button"
                class="tk-chip"
                title="ใส่อีโมจิ"
                onClick={() => {
                  const used = new Set(c.rx.map((r) => r.emoji));
                  const e = ['👍', '🎉', '👀', '❤️'].find((x) => !used.has(x)) ?? '👍';
                  if (!c.rx.some((r) => r.uid === ME && r.emoji === e)) c.rx = [...c.rx, { uid: ME, emoji: e }];
                  touch();
                }}
              >
                ☺ +
              </button>
              {c.by === ME && (
                <>
                  <button type="button" class="tk-lnk" onClick={() => setEdit({ c, t: c.t })}>
                    แก้
                  </button>
                  <button
                    type="button"
                    class="tk-lnk"
                    onClick={() => {
                      k.com = k.com.filter((y) => y !== c);
                      touch();
                    }}
                  >
                    ลบ
                  </button>
                </>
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
    if (v === '') delete k.fields[f.id];
    else k.fields[f.id] = f.type === 'number' ? Number(v) : v;
    log(k, 'field', { id: f.id });
    touch();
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
          if (o === cur) delete k.fields[f.id];
          else k.fields[f.id] = o;
          log(k, 'field', { id: f.id });
          ui.pick.value = null;
          touch();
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
  const pk = ui.pick.value;
  const editing = ui.field.value;
  const ds = dueState(k);
  const stop = () => {
    ui.field.value = null;
    touch();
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
        <button type="button" class="tk-rowbtn" aria-label={name} onClick={onOpen} />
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
      touch();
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
      return prow(f.id, f.name, t || <span class="tk-muted">—</span>, () => {
        if (k.fields[f.id] === true) delete k.fields[f.id];
        else k.fields[f.id] = true;
        log(k, 'field', { id: f.id });
        touch();
      });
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
                {w}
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
      {more && isAdmin(b, ME) && (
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
  const close = () => {
    ui.open.value = null;
    ui.pick.value = null;
    ui.field.value = null;
  };
  const col = b.cols.find((c) => c.id === k.col);
  const pos = b.cards.filter((x) => x.col === k.col).indexOf(k) + 1;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop closes it; Escape is handled by the dialog
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the preview card
    <div class="tk-over" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="tk-card" role="dialog" aria-label={k.title}>
        <button type="button" class="icon-btn tk-x" aria-label="ปิดการ์ด" onClick={close}>
          <Icon name="close" />
        </button>
        <div class="tk-card-l">
          {k.cover &&
            (k.cover.type === 'img' ? (
              <div class="tk-mcov" style={{ backgroundImage: `url("${coverUrl(k.cover)}")` }} />
            ) : (
              <div class="tk-mcov color" style={{ background: k.cover.val }} />
            ))}
          <div class="tk-top">
            <button
              type="button"
              class="tk-chip"
              aria-pressed={!!k.watch}
              onClick={() => {
                k.watch = !k.watch;
                touch();
              }}
            >
              {k.watch ? 'กำลังติดตาม' : 'ติดตาม'}
            </button>
            <button type="button" class="tk-chip" onClick={() => (ui.pick.value = pk === 'share' ? null : 'share')}>
              แชร์
            </button>
            <button
              type="button"
              class="tk-chip"
              onClick={() => {
                const t = clone(k);
                t.id = uid('t');
                t.done = false;
                t.who = [];
                t.due = '';
                b.templates.push(t);
                say('ทำเป็นเทมเพลตแล้ว เลือกใช้ได้ที่ "สร้างจากเทมเพลต" ท้ายคอลัมน์');
              }}
            >
              ทำเป็นเทมเพลต
            </button>
            <button
              type="button"
              class="tk-chip"
              onClick={() => {
                b.cards.splice(b.cards.indexOf(k), 1);
                k.archivedAt = Date.now();
                archived.push({ b: b.id, k });
                close();
                touch();
              }}
            >
              เก็บเข้าคลัง
            </button>
          </div>
          <div class="tk-title">
            <button
              type="button"
              class={`tk-cbx big${k.done ? ' on' : ''}`}
              aria-label={k.done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จ'}
              onClick={() => {
                k.done = !k.done;
                log(k, 'done', { done: k.done });
                touch();
              }}
            >
              {k.done && <Icon name="check" />}
            </button>
            <Inline
              id="card"
              tag="h3"
              value={k.title}
              onSave={(v) => {
                log(k, 'rename', { title: v });
                k.title = v;
                touch();
              }}
            />
          </div>
          <p class="tk-where">
            อยู่ในคอลัมน์{' '}
            <button type="button" class="tk-lnk" onClick={() => (ui.pick.value = 'move')}>
              {col?.name}
            </button>{' '}
            · ลำดับที่ {pos}
          </p>
          <PropList b={b} k={k} />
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
          {pk === 'cover' && <CoverPick k={k} />}
          {pk === 'move' && <MovePick b={b} k={k} />}
          {pk === 'attach' && <AttachPick k={k} />}
          {pk === 'share' && <SharePick b={b} k={k} />}
          <h6>รายละเอียด</h6>
          <textarea
            class="tk-in"
            rows={3}
            placeholder="รายละเอียด ใส่ลิงก์ หรือ @ชื่อ ได้"
            aria-label="รายละเอียด"
            value={k.desc}
            onChange={(e) => {
              k.desc = e.currentTarget.value;
              touch();
            }}
          />
          <h6>เช็กลิสต์ {k.ck.length ? `${k.ck.filter((x) => x.d).length}/${k.ck.length}` : ''}</h6>
          <Checklist b={b} k={k} />
          <h6>ไฟล์แนบ {k.att.length + k.links.length || ''}</h6>
          <div class="tk-atts">
            {[...k.att.map((id) => files.get(id)).filter((f): f is FileMeta => !!f), ...k.links].map((a) => (
              <AttRow key={'id' in a ? a.id : `${a.kind}${a.name}${a.url ?? ''}${a.cardId ?? ''}`} k={k} a={a} />
            ))}
          </div>
        </div>
        <div class="tk-card-r">
          <h6>ความคิดเห็นและประวัติ</h6>
          <Comments b={b} k={k} />
        </div>
      </div>
    </div>
  );
}
