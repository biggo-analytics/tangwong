import { useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  type Att,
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
  dueState,
  type Field,
  type FieldValue,
  findBoard,
  fmt,
  IMG2,
  itemDue,
  labelOf,
  log,
  ME,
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
    log(k, `ตั้ง ${f.name}`);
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
  if (f.type === 'check') return f.name;
  if (f.type === 'date') return `${f.name}: ${fmt(String(v))}`;
  return `${f.name}: ${v}`;
}

function WhoPick({ b, k }: { b: Board; k: Card }) {
  return (
    <Sheet title="คนรับผิดชอบ" onClose={() => (ui.pick.value = null)}>
      <PickList
        items={b.members}
        label={(m) => m}
        on={(m) => k.who.includes(m)}
        lead={(m) => <Av name={m} />}
        placeholder="ค้นหาสมาชิกบอร์ด"
        onPick={(m) => {
          if (k.who.includes(m)) k.who = k.who.filter((w) => w !== m);
          else {
            k.who.push(m);
            log(k, `มอบหมายให้ ${m}`);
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
            log(k, 'รับงานนี้');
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
              log(k, `ตั้งวันครบกำหนด ${d ? fmt(d) : '-'}`);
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
          .filter((a) => a.kind === 'img' && a.url)
          .map((a) => (
            <button
              key={a.url}
              type="button"
              class={`tk-thumb${k.cover?.val === a.url ? ' on' : ''}`}
              style={{ backgroundImage: `url("${a.url}")` }}
              aria-label={`ปกจาก ${a.name}`}
              onClick={() => set({ type: 'img', val: a.url ?? '', size })}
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
    const from = colName(b, k.col);
    b.cards.splice(b.cards.indexOf(k), 1);
    k.col = col;
    const same = bb.cards.filter((x) => x.col === col);
    const p = where === 'top' ? 0 : where === 'bottom' ? same.length : Number(pos) - 1;
    const at = same[p];
    if (at) bb.cards.splice(bb.cards.indexOf(at), 0, k);
    else bb.cards.push(k);
    if (bb !== b) {
      k.who = k.who.filter((w) => bb.members.includes(w));
      k.lbs = [];
      ui.board.value = bb.id;
      say(`ย้ายไปบอร์ด ${bb.name} แล้ว คนที่ไม่อยู่ในบอร์ดนั้นถูกเอาออกจากการ์ด`);
    }
    log(k, `ย้ายจาก ${from} ไป ${colName(bb, col)} ลำดับที่ ${p + 1}`);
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
              c.log = [[ME, `คัดลอกจาก "${k.title}"`, 'เมื่อกี้']];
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
  const add = (a: Att, msg: string) => {
    k.att.push(a);
    if (a.kind === 'img' && a.url && !k.cover) k.cover = { type: 'img', val: a.url, size: 'half' };
    log(k, msg);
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
            add(
              {
                kind: 'link',
                url: link.trim(),
                name:
                  txt.trim() ||
                  link
                    .trim()
                    .replace(/^https:\/\//, '')
                    .split('/')[0] ||
                  link,
              },
              'แนบลิงก์',
            );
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
            const files = Array.from(e.currentTarget.files ?? []);
            let n = 0;
            for (const f of files) {
              const err = attachError(f);
              if (err) {
                setError(err);
                continue;
              }
              const kind = f.type.startsWith('image/') ? 'img' : f.type.startsWith('video/') ? 'video' : 'file';
              k.att.push({ kind, name: f.name, url: URL.createObjectURL(f), size: f.size });
              if (kind === 'img' && !k.cover) k.cover = { type: 'img', val: k.att.at(-1)?.url ?? '', size: 'half' };
              n++;
            }
            if (n) {
              log(k, 'แนบไฟล์');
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
            onClick={() => add({ kind: 'card', name: '', boardId: bb.id, cardId: c.id }, `แนบการ์ด "${c.title}"`)}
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
                k.active = Date.now();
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
              {b.members.map((m) => (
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
                        log: [[ME, `สร้างจากเช็กลิสต์ของ "${k.title}"`, 'เมื่อกี้']],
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
            for (const t of text.split('\n').filter((x) => x.trim())) k.ck.push({ t: t.trim(), d: false });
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

function AttRow({ k, a, i }: { k: Card; a: Att; i: number }) {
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
            k.att.splice(i, 1);
            touch();
          }}
        >
          ลบ
        </button>
      </div>
    );
  }
  const isCover = k.cover?.val === a.url;
  return (
    <div class="tk-att">
      {a.kind === 'img' ? (
        <img src={a.url} alt="" />
      ) : (
        <span class="tk-filei">{a.kind === 'video' ? '▶' : a.kind === 'link' ? <Icon name="link" /> : 'ไฟล์'}</span>
      )}
      <div class="tk-att-b">
        <Inline
          id={`att:${i}`}
          value={a.name}
          onSave={(v) => {
            log(k, `เปลี่ยนชื่อไฟล์เป็น ${v}`);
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
          <small>{{ img: 'รูป', video: 'วิดีโอ', file: 'ไฟล์', link: '', card: '' }[a.kind]}</small>
        )}
        <span class="tk-row">
          {a.kind === 'img' && (
            <button
              type="button"
              class="tk-lnk"
              onClick={() => {
                k.cover = isCover ? null : { type: 'img', val: a.url ?? '', size: 'half' };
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
              k.att.splice(i, 1);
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

function Comments({ k }: { k: Card }) {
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
              k.com.unshift({ w: ME, t: text, img: img || undefined, ts: 'เมื่อกี้', rx: {} });
              k.active = Date.now();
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
          g?: [string, string, string];
        }[]
      ).map((x, i) => {
        if (x.g)
          return (
            <div key={`g${i}`} class="tk-act">
              <b>{x.g[0]} </b>
              {x.g[1]}
              <small>{x.g[2]}</small>
            </div>
          );
        const c = x.c as Comment;
        return (
          <div key={`c${i}`} class="tk-act">
            <div class="tk-row">
              <Av name={c.w} size="sm" />
              <b>{c.w}</b>
              <small>
                {c.ts}
                {c.edited ? ' · แก้ไขแล้ว' : ''}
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
                      c.edited = true;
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
            {c.img && <img class="tk-cimg" src={c.img} alt="" />}
            <div class="tk-row">
              {Object.entries(c.rx).map(
                ([e, n]) =>
                  n > 0 && (
                    <button
                      key={e}
                      type="button"
                      class="tk-chip"
                      onClick={() => {
                        c.rx[e] = n - 1;
                        touch();
                      }}
                    >
                      {e} {n}
                    </button>
                  ),
              )}
              <button
                type="button"
                class="tk-chip"
                title="ใส่อีโมจิ"
                onClick={() => {
                  const e = ['👍', '🎉', '👀', '❤️'][Object.keys(c.rx).length % 4] ?? '👍';
                  c.rx[e] = (c.rx[e] ?? 0) + 1;
                  touch();
                }}
              >
                ☺ +
              </button>
              {c.w === ME && (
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

const PICKS: [string, string][] = [
  ['who', 'คน'],
  ['lbs', 'ป้าย'],
  ['dates', 'วันที่'],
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
  };
  const col = b.cols.find((c) => c.id === k.col);
  const pos = b.cards.filter((x) => x.col === k.col).indexOf(k) + 1;
  const ds = dueState(k);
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
              <div class="tk-mcov" style={{ backgroundImage: `url("${k.cover.val}")` }} />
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
                archived.push({ b: b.id, k, at: Date.now() });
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
                log(k, k.done ? 'ทำเครื่องหมายว่าเสร็จ' : 'เปิดงานใหม่');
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
                log(k, `เปลี่ยนชื่อเป็น "${v}"`);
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
          {pk === 'who' && <WhoPick b={b} k={k} />}
          {pk === 'lbs' && <LabelPick b={b} k={k} />}
          {pk === 'dates' && <DatesPick k={k} />}
          {pk === 'cover' && <CoverPick k={k} />}
          {pk === 'move' && <MovePick b={b} k={k} />}
          {pk === 'attach' && <AttachPick k={k} />}
          {pk === 'share' && <SharePick b={b} k={k} />}
          <div class="tk-trio">
            <div class="tk-tcol">
              <h6>คนรับผิดชอบ</h6>
              <div class="tk-row">
                {k.who.map((w) => (
                  <span key={w} class="tk-tag">
                    <Av name={w} size="sm" />
                    {w}
                  </span>
                ))}
                <button type="button" class="tk-chip" aria-label="เพิ่มคน" onClick={() => (ui.pick.value = 'who')}>
                  +
                </button>
              </div>
            </div>
            <div class="tk-tcol">
              <h6>ป้าย</h6>
              <div class="tk-row">
                {k.lbs.map((id) => {
                  const l = labelOf(b, id);
                  return l && <Lb key={id} name={l.name} color={l.color} />;
                })}
                <button type="button" class="tk-chip" aria-label="เพิ่มป้าย" onClick={() => (ui.pick.value = 'lbs')}>
                  +
                </button>
              </div>
            </div>
            <div class="tk-tcol">
              <h6>วันที่</h6>
              <div class="tk-row">
                {k.start || k.due ? (
                  <button
                    type="button"
                    class={`tk-chip due ${ds}`}
                    aria-label="วันที่ของการ์ด"
                    onClick={() => (ui.pick.value = 'dates')}
                  >
                    <Icon name="calendar" />
                    {k.start ? `${fmt(k.start)} – ` : ''}
                    {k.due ? `${fmt(k.due)}${k.dueTime ? ` ${k.dueTime}` : ''}` : ''}
                    {ds === 'late' ? ' · เลยกำหนด' : ds === 'soon' ? ' · ใกล้ครบ' : ds === 'done' ? ' · เสร็จแล้ว' : ''}
                  </button>
                ) : (
                  <button type="button" class="tk-chip" aria-label="เพิ่มวันที่" onClick={() => (ui.pick.value = 'dates')}>
                    +
                  </button>
                )}
              </div>
            </div>
          </div>
          {b.fields.length > 0 && (
            <>
              <h6>
                ฟิลด์ของบอร์ด{' '}
                <button type="button" class="tk-lnk" onClick={() => (ui.dialog.value = { kind: 'fields' })}>
                  แก้ฟิลด์
                </button>
              </h6>
              <div class="tk-fields">
                {b.fields.map((f) => (
                  <div key={f.id} class="tk-field">
                    <span>{f.name}</span>
                    <FieldInput f={f} k={k} />
                  </div>
                ))}
              </div>
            </>
          )}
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
          <h6>ไฟล์แนบ {k.att.length || ''}</h6>
          <div class="tk-atts">
            {k.att.map((a, i) => (
              <AttRow key={`${i}${a.name}${a.url ?? ''}`} k={k} a={a} i={i} />
            ))}
          </div>
        </div>
        <div class="tk-card-r">
          <h6>ความคิดเห็นและประวัติ</h6>
          <Comments k={k} />
        </div>
      </div>
    </div>
  );
}
