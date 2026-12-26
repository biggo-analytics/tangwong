import { TK_ATT_MAX, type TkFile } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../common';
import { AttachList, CopyWindow, CoverWindow, MoveWindow } from './CardWindows';
import {
  type Board,
  type Card,
  type Comment,
  canAdmin,
  canEdit,
  coverUrl,
  type Field,
  type FieldValue,
  fileInfo,
  fileUrl,
  fmt,
  fromWire,
  groupLog,
  itemDue,
  logText,
  ME,
  memberIds,
  nameOf,
  since,
  tk,
  toWire,
  useRev,
} from './data';
import { FieldRow } from './Fields';
import { cardLink } from './link';
import { Av, Inline, Menu, MenuItem, SavedText, say, ui } from './parts';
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
      {coms.map((c) => {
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
                  <Icon name="smile" />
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

/** What happened to the card, a person's run of the same change on one line that opens to show each time. */
function History({ b, k }: { b: Board; k: Card }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const groups = groupLog(k.log);
  if (!groups.length) return null;
  const hhmm = (at: number) => {
    const d = new Date(at);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  return (
    <div class="tk-hist">
      <h6>ประวัติ</h6>
      {groups.map((g) => {
        const key = `${g.entry.by}${g.entry.kind}${g.times[0]}`;
        return (
          <div key={key} class="tk-hl">
            <span class="tk-dot" />
            <div>
              <b>{nameOf(g.entry.by)} </b>
              {logText(b, g.entry)}
              {g.n > 1 && ` ${g.n} ครั้ง`}
              <small> {since(g.times[0] ?? 0)}</small>
              {g.n > 1 && (
                <button
                  type="button"
                  class="tk-lnk"
                  aria-expanded={!!open[key]}
                  onClick={() => setOpen({ ...open, [key]: !open[key] })}
                >
                  {open[key] ? 'ซ่อน' : 'ดูทั้งหมด'}
                </button>
              )}
              {open[key] && <small class="tk-hsub">{[...g.times].reverse().map(hhmm).join(' · ')}</small>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The open card: header with its menu, the fields, what it says, its files and checklist, and its talk on the right. */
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
  const cover = k.cover;
  const pasted = useRef<string[]>([]);
  useEffect(() => {
    pasted.current = [];
  }, [k.att.join()]);
  const share = () => {
    const url = cardLink(b.id, k.id);
    const done = () => say('คัดลอกลิงก์แล้ว สมาชิกบ้านที่มีสิทธิ์ดูบอร์ดจะเปิดการ์ดนี้ได้');
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => say(url));
    else say(url);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop closes it; Escape is handled by the dialog
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the card
    <div class="tk-over" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="tk-card" role="dialog" aria-label={k.title}>
        <header class="tk-chead">
          <button
            type="button"
            class={`tk-cbx big${k.done ? ' on' : ''}`}
            aria-label={k.done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จ'}
            disabled={!edit}
            onClick={() => tk().editCard(n(k.id), { done: !k.done })}
          >
            {k.done && <Icon name="check" />}
          </button>
          <div class="tk-ctitle">
            {edit ? (
              <Inline id="card" tag="h3" value={k.title} onSave={(v) => tk().editCard(n(k.id), { title: v })} />
            ) : (
              <h3>{k.title}</h3>
            )}
            <p class="tk-where">
              <Icon name="folder" /> อยู่ในคอลัมน์ {col?.name}
              {k.tpl ? ' · เทมเพลตการ์ด' : ''}
            </p>
          </div>
          <Menu label={<Icon name="more" />} title="เมนูการ์ด" class="tk-ib" right>
            {(shut) => (
              <>
                <MenuItem
                  icon={<Icon name="bell" />}
                  on={!!k.watch}
                  onPick={() => tk().send({ t: 'tk.watch', card: n(k.id), on: !k.watch })}
                >
                  ติดตามการ์ดนี้
                </MenuItem>
                <MenuItem
                  icon={<Icon name="link" />}
                  onPick={() => {
                    share();
                    shut();
                  }}
                >
                  แชร์ลิงก์
                </MenuItem>
                {edit && (
                  <>
                    <MenuItem
                      icon={<Icon name="copy" />}
                      onPick={() => {
                        ui.pick.value = 'copy';
                        shut();
                      }}
                    >
                      คัดลอก
                    </MenuItem>
                    <MenuItem
                      icon={<Icon name="swap" />}
                      onPick={() => {
                        ui.pick.value = 'move';
                        shut();
                      }}
                    >
                      ย้าย
                    </MenuItem>
                    <MenuItem
                      icon={<Icon name="cards" />}
                      onPick={() => {
                        tk().editCard(n(k.id), { tpl: !k.tpl });
                        say(k.tpl ? 'เอาออกจากเทมเพลตแล้ว' : 'ทำเป็นเทมเพลตแล้ว เลือกใช้ได้ที่ "สร้างจากเทมเพลต" ท้ายคอลัมน์');
                        shut();
                      }}
                    >
                      {k.tpl ? 'เลิกเป็นเทมเพลต' : 'ทำเป็นเทมเพลต'}
                    </MenuItem>
                    {!k.tpl && (
                      <>
                        <hr />
                        <MenuItem
                          danger
                          icon={<Icon name="pack" />}
                          onPick={() => {
                            tk().send({ t: 'tk.card.archive', id: n(k.id) });
                            close();
                          }}
                        >
                          เก็บเข้าคลัง
                        </MenuItem>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </Menu>
          <button type="button" class="tk-ib" aria-label="ปิดการ์ด" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        <div class="tk-ccols">
          <div class="tk-card-l">
            {cover && (
              <div
                class={`tk-mcov${cover.type === 'color' ? ' color' : ''}`}
                style={
                  cover.type === 'img'
                    ? { background: `center/cover url("${coverUrl(cover)}")` }
                    : { backgroundColor: cover.val }
                }
              />
            )}
            <FieldRow b={b} k={k} />
            {edit && (
              <div class="tk-tools" role="toolbar" aria-label="ตั้งค่าการ์ด">
                <button type="button" class="tk-tool" onClick={() => (ui.pick.value = 'cover')}>
                  <Icon name="image" /> ปก
                </button>
                <button type="button" class="tk-tool" onClick={() => (ui.pick.value = 'move')}>
                  <Icon name="swap" /> ย้าย / ลำดับ
                </button>
              </div>
            )}
            <section>
              <h6>
                <Icon name="note" /> รายละเอียด
              </h6>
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
            </section>
            <AttachList b={b} k={k} />
            <section>
              <h6>
                <Icon name="checkbox" /> เช็กลิสต์ {k.ck.length ? `${k.ck.filter((x) => x.d).length}/${k.ck.length}` : ''}
              </h6>
              <Checklist b={b} k={k} />
            </section>
          </div>
          <aside class="tk-card-r">
            <h6>ความคิดเห็น</h6>
            <Comments b={b} k={k} />
            <History b={b} k={k} />
          </aside>
        </div>
        {pk === 'cover' && <CoverWindow b={b} k={k} />}
        {pk === 'move' && <MoveWindow b={b} k={k} />}
        {pk === 'copy' && <CopyWindow b={b} k={k} />}
      </div>
    </div>
  );
}
