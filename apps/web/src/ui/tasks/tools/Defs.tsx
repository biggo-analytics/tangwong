import { TK_MAX_FIELDS, TK_MAX_LABELS, TK_MAX_OPTIONS, TK_NAME_MAX, type TkFieldType } from '@tangwong/protocol';
import { useRef, useState } from 'preact/hooks';
import { Icon } from '../../common';
import { type Board, COLORS, chipStyle, type Field, type Label, ownCards, tk, useRev } from '../data';
import { SavedText } from '../parts';
import { Ask, Empty, edits, first, Hues, IconButton, manages, n, Pick, Tool } from './kit';

/* What the cards of a board can carry: its labels and its fields. */

const cardsOf = (b: Board) => [...ownCards(b), ...b.away, ...b.templates];
/** A name for who may only read it. */
const Name = (p: { children: string; sub?: string }) => (
  <span class="tkt-said">
    <b>{p.children}</b>
    {p.sub && <small>{p.sub}</small>}
  </span>
);

export function Labels({ b }: { b: Board }) {
  useRev();
  const [open, setOpen] = useState('');
  const [ask, setAsk] = useState('');
  const [name, setName] = useState('');
  const box = useRef<HTMLInputElement>(null);
  // the first colour no label has yet
  const free = COLORS.find((c) => !b.labels.some((l) => l.color === c)) ?? COLORS[b.labels.length % COLORS.length]!;
  const [hue, setHue] = useState('');
  const edit = edits(b);
  const uses = (l: Label) => cardsOf(b).filter((c) => c.lbs.includes(l.id)).length;
  return (
    <Tool title="ป้าย" sub={b.name} icon="tag">
      {b.labels.length ? (
        <ul class="tkt-rows">
          {b.labels.map((l) => {
            const count = uses(l);
            return (
              <li key={l.id} class="wrap">
                {ask === l.id ? (
                  <Ask
                    text={`ลบป้าย “${l.name || 'ไม่มีชื่อ'}”${count ? ` ออกจากการ์ด ${count} ใบ` : ''}?`}
                    yes="ลบป้าย"
                    onNo={() => setAsk('')}
                    onYes={() => {
                      setAsk('');
                      tk().send({ t: 'tk.label.del', id: n(l.id) });
                    }}
                  />
                ) : (
                  <>
                    {edit ? (
                      <>
                        <button
                          type="button"
                          class="tkt-dot"
                          style={chipStyle(l.color)}
                          aria-expanded={open === l.id}
                          aria-label={`เปลี่ยนสีของป้าย ${l.name || 'ไม่มีชื่อ'}`}
                          title="เปลี่ยนสี"
                          onClick={() => setOpen(open === l.id ? '' : l.id)}
                        >
                          <Icon name="tag" />
                        </button>
                        <SavedText
                          label={`ชื่อป้าย ${l.name}`}
                          placeholder="ไม่มีชื่อ"
                          value={l.name}
                          onSave={(v) =>
                            tk().send({ t: 'tk.label.edit', id: n(l.id), name: v.trim().slice(0, TK_NAME_MAX) })
                          }
                        />
                      </>
                    ) : (
                      <>
                        <span class="tkt-dot" style={chipStyle(l.color)}>
                          <Icon name="tag" />
                        </span>
                        <Name>{l.name || 'ไม่มีชื่อ'}</Name>
                      </>
                    )}
                    <small class="tkt-count">{count ? `${count} การ์ด` : 'ยังไม่ใช้'}</small>
                    {edit && (
                      <IconButton
                        icon="trash"
                        danger
                        label={`ลบป้าย ${l.name || 'ไม่มีชื่อ'}`}
                        onClick={() => setAsk(l.id)}
                      />
                    )}
                    {open === l.id && (
                      <Hues
                        label="สีของป้าย"
                        value={l.color}
                        onPick={(color) => {
                          tk().send({ t: 'tk.label.edit', id: n(l.id), color });
                          setOpen('');
                        }}
                      />
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty icon="tag">ป้ายช่วยแยกประเภทงานด้วยสี เช่น ด่วน บั๊ก หรือชื่อทีม</Empty>
      )}
      {edit && b.labels.length < TK_MAX_LABELS && (
        <form
          class="tkt-box"
          onSubmit={(e) => {
            e.preventDefault();
            tk().send({ t: 'tk.label.add', board: n(b.id), name: name.trim(), color: hue || free });
            setName('');
            setHue('');
            box.current?.focus();
          }}
        >
          <div class="tkt-line">
            <span class="tkt-dot" style={chipStyle(hue || free)}>
              <Icon name="tag" />
            </span>
            <input
              ref={box}
              class="tk-in"
              {...first()}
              aria-label="ชื่อป้ายใหม่"
              placeholder="ป้ายใหม่"
              maxLength={TK_NAME_MAX}
              value={name}
              onInput={(e) => setName(e.currentTarget.value)}
            />
            <button type="submit" class="btn primary" disabled={!name.trim()}>
              เพิ่ม
            </button>
          </div>
          <Hues label="สีของป้ายใหม่" value={hue || free} onPick={setHue} />
        </form>
      )}
    </Tool>
  );
}

const TYPES: Record<TkFieldType, [name: string, icon: string]> = {
  text: ['ข้อความ', 'note'],
  number: ['ตัวเลข', 'poll'],
  date: ['วันที่', 'calendar'],
  check: ['ช่องติ๊ก', 'checkbox'],
  drop: ['ตัวเลือก', 'list'],
};

/** The choices of a field, one a row. */
function Options({ f }: { f: Field }) {
  const [draft, setDraft] = useState('');
  const save = (opts: string[]) => tk().send({ t: 'tk.field.edit', id: n(f.id), opts });
  const add = () => {
    const v = draft.trim();
    if (v && !f.opts.includes(v)) save([...f.opts, v]);
    setDraft('');
  };
  return (
    <ul class="tkt-opts">
      {f.opts.map((o, i) => (
        <li key={o}>
          <SavedText
            label={`ตัวเลือกที่ ${i + 1}`}
            value={o}
            onSave={(v) => {
              const to = v.trim().slice(0, TK_NAME_MAX);
              if (to && !f.opts.includes(to)) save(f.opts.map((x) => (x === o ? to : x)));
            }}
          />
          <IconButton icon="close" label={`เอา ${o} ออก`} onClick={() => save(f.opts.filter((x) => x !== o))} />
        </li>
      ))}
      {f.opts.length < TK_MAX_OPTIONS && (
        <li>
          <input
            class="tk-in"
            aria-label={`เพิ่มตัวเลือกของ ${f.name}`}
            placeholder="+ เพิ่มตัวเลือก แล้วกด Enter"
            maxLength={TK_NAME_MAX}
            value={draft}
            onInput={(e) => setDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.isComposing) return;
              e.preventDefault();
              add();
            }}
            onBlur={add}
          />
        </li>
      )}
    </ul>
  );
}

export function Fields({ b }: { b: Board }) {
  useRev();
  const admin = manages(b);
  const [ask, setAsk] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<TkFieldType>('text');
  const box = useRef<HTMLInputElement>(null);
  const uses = (f: Field) => cardsOf(b).filter((c) => c.fields[f.id] !== undefined).length;
  return (
    <Tool title="ฟิลด์ของบอร์ด" sub={b.name} icon="sliders">
      <p class="tk-hint">ช่องที่ทุกการ์ดในบอร์ดมีเหมือนกัน เช่น งบ ลูกค้า หรือลิงก์งาน กรอกได้ในการ์ดและมุมมองตาราง</p>
      {b.fields.length > 0 && (
        <ul class="tkt-rows">
          {b.fields.map((f) => (
            <li key={f.id} class="wrap">
              {ask === f.id ? (
                <Ask
                  text={`ลบฟิลด์ “${f.name}”${uses(f) ? ` กับค่าในการ์ด ${uses(f)} ใบ` : ''}? กู้คืนไม่ได้`}
                  yes="ลบฟิลด์"
                  onNo={() => setAsk('')}
                  onYes={() => {
                    setAsk('');
                    tk().send({ t: 'tk.field.del', id: n(f.id) });
                  }}
                />
              ) : (
                <>
                  <span class="tkt-tile" title={TYPES[f.type][0]}>
                    <Icon name={TYPES[f.type][1]} />
                  </span>
                  {admin ? (
                    <SavedText
                      label={`ชื่อฟิลด์ ${f.name}`}
                      value={f.name}
                      onSave={(v) =>
                        v.trim() && tk().send({ t: 'tk.field.edit', id: n(f.id), name: v.trim().slice(0, TK_NAME_MAX) })
                      }
                    />
                  ) : (
                    <Name sub={f.opts.join(' · ')}>{f.name}</Name>
                  )}
                  <small class="tkt-count">{TYPES[f.type][0]}</small>
                  {admin && <IconButton icon="trash" danger label={`ลบฟิลด์ ${f.name}`} onClick={() => setAsk(f.id)} />}
                  {admin && (
                    <label class="tkt-front">
                      <button
                        type="button"
                        class="tk-sx"
                        role="switch"
                        aria-checked={f.front}
                        aria-label={`แสดง ${f.name} บนหน้าการ์ด`}
                        onClick={() => tk().send({ t: 'tk.field.edit', id: n(f.id), front: !f.front })}
                      />
                      แสดงบนหน้าการ์ด
                    </label>
                  )}
                  {admin && f.type === 'drop' && <Options f={f} />}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {!b.fields.length && <Empty icon="sliders">บอร์ดนี้ยังไม่มีฟิลด์ของตัวเอง</Empty>}
      {admin
        ? b.fields.length < TK_MAX_FIELDS && (
            <form
              class="tkt-box"
              onSubmit={(e) => {
                e.preventDefault();
                tk().send({ t: 'tk.field.add', board: n(b.id), name: name.trim(), type });
                setName('');
                box.current?.focus();
              }}
            >
              <div class="tkt-line">
                <input
                  ref={box}
                  class="tk-in"
                  {...first()}
                  aria-label="ชื่อฟิลด์ใหม่"
                  placeholder="ฟิลด์ใหม่"
                  maxLength={TK_NAME_MAX}
                  value={name}
                  onInput={(e) => setName(e.currentTarget.value)}
                />
                <Pick
                  label="ชนิดของฟิลด์ใหม่"
                  value={type}
                  options={Object.entries(TYPES).map(([v, [t]]) => ({ v, t }))}
                  onPick={(v) => setType(v as TkFieldType)}
                />
                <button type="submit" class="btn primary" disabled={!name.trim()}>
                  เพิ่ม
                </button>
              </div>
              <p class="tk-hint">สร้างแล้วเปลี่ยนชนิดไม่ได้</p>
            </form>
          )
        : !b.closed && <p class="tk-hint">เฉพาะผู้ดูแลบอร์ดเพิ่มหรือแก้ฟิลด์ได้</p>}
    </Tool>
  );
}
