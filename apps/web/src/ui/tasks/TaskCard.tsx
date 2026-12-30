import { TK_ATT_MAX, type TkFile } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon, useDialog } from '../common';
import '../../styles/task-card.css';
import { AttachList, CopyWindow, CoverWindow, MirrorWindow, MoveWindow } from './CardWindows';
import { Checklists } from './Checks';
import {
  type Board,
  type Card,
  type Comment,
  canAdmin,
  canEdit,
  coverUrl,
  fileInfo,
  fileUrl,
  findBoard,
  fromWire,
  groupLog,
  logText,
  ME,
  nameOf,
  placeCard,
  since,
  tk,
  toWire,
} from './data';
import { FieldRow } from './Fields';
import { Links } from './Links';
import { Av, Dropdown, Inline, Menu, MenuItem, say, ui } from './parts';
import { archive, copyLink } from './Quick';
import { RichBox, RichDesc, RichView } from './Rich';
import { Scene } from './Scene';

/* The open card. It loads on its own the first time a card is opened (and quietly before that, see TaskBoards.tsx). */

const n = (id: string) => Number(id);

const EMOJI = ['👍', '❤️', '🎉', '😂', '👀', '🙏', '✅', '🔥', '💯', '🚀', '🤔', '😢'];

/** The reactions of a comment, and the button that adds one. */
function Reactions({ c, can }: { c: Comment; can: boolean }) {
  const by = new Map<string, string[]>();
  for (const r of c.rx) by.set(r.emoji, [...(by.get(r.emoji) ?? []), r.uid]);
  return (
    <>
      {[...by].map(([e, who]) => (
        <button
          key={e}
          type="button"
          class="tk-chip sm"
          aria-pressed={who.includes(ME)}
          title={who.map(nameOf).join(', ')}
          disabled={!can}
          onClick={() => tk().react(n(c.id), e)}
        >
          {e} {who.length}
        </button>
      ))}
      {can && (
        <Menu label={<Icon name="smile" />} title="ใส่อีโมจิ" class="tk-ib sm">
          {(close) => (
            <div class="tk-emojis">
              {EMOJI.map((e) => (
                <button
                  key={e}
                  type="button"
                  class="tk-emo"
                  aria-label={`ใส่ ${e}`}
                  onClick={() => {
                    tk().react(n(c.id), e);
                    close();
                  }}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </Menu>
      )}
    </>
  );
}

function OneComment({ b, c }: { b: Board; c: Comment }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const can = canEdit(b);
  return (
    <div class="tk-act">
      <div class="tk-row">
        <Av name={c.by} size="sm" />
        <b>{nameOf(c.by)}</b>
        <small title={new Date(c.at).toLocaleString('th-TH')}>
          {since(c.at)}
          {c.editedAt ? ' · แก้ไขแล้ว' : ''}
        </small>
      </div>
      {edit !== null ? (
        <div>
          <RichBox value={edit} onValue={setEdit} label="แก้ความคิดเห็น" board={b.id} rows={3} focus onFile={() => {}} />
          <div class="tk-row">
            <button
              type="button"
              class="btn sm primary"
              disabled={!edit.trim()}
              onClick={() => {
                tk().send({ t: 'tk.com.edit', id: n(c.id), text: toWire(edit.trim()).slice(0, 4000) });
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
          <img class="tk-attimg" src={fileUrl(c.att)} alt={fileInfo(c.att)?.name ?? 'รูปในความคิดเห็น'} loading="lazy" />
        </a>
      )}
      <div class="tk-row">
        <Reactions c={c} can={can} />
        {can && c.by === ME && edit === null && (
          <button type="button" class="tk-lnk" onClick={() => setEdit(fromWire(c.t))}>
            แก้
          </button>
        )}
        {can &&
          (c.by === ME || canAdmin(b)) &&
          (ask ? (
            <>
              <button type="button" class="tk-lnk danger" onClick={() => tk().send({ t: 'tk.com.del', id: n(c.id) })}>
                ยืนยันลบ
              </button>
              <button type="button" class="tk-lnk" onClick={() => setAsk(false)}>
                ไม่ลบ
              </button>
            </>
          ) : (
            <button type="button" class="tk-lnk" onClick={() => setAsk(true)}>
              ลบ
            </button>
          ))}
      </div>
    </div>
  );
}

function Composer({ b, k }: { b: Board; k: Card }) {
  const [text, setText] = useState('');
  const [pic, setPic] = useState<TkFile | null>(null);
  // one line until somebody writes in it; then it keeps its size, so no button moves away from under the pointer
  const [open, setOpen] = useState(false);
  return (
    <div class={`tk-composer${open || pic ? '' : ' slim'}`} onFocusIn={() => setOpen(true)}>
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
            <span class="tk-chip sm">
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
  );
}

const hhmm = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** One line of history: a person's run of the same change is one line that opens to show each time. */
function Happened({ b, g }: { b: Board; g: ReturnType<typeof groupLog>[number] }) {
  const [open, setOpen] = useState(false);
  return (
    <div class="tk-hl">
      <Av name={g.entry.by} size="sm" />
      <div>
        <b>{nameOf(g.entry.by)} </b>
        {logText(b, g.entry)}
        {g.n > 1 && ` ${g.n} ครั้ง`}
        <small title={new Date(g.times[0] ?? 0).toLocaleString('th-TH')}> {since(g.times[0] ?? 0)}</small>
        {g.n > 1 && (
          <button type="button" class="tk-lnk" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'ซ่อน' : 'ดูทั้งหมด'}
          </button>
        )}
        {open && <small class="tk-hsub">{[...g.times].reverse().map(hhmm).join(' · ')}</small>}
      </div>
    </div>
  );
}

/** What people said and what happened, newest first, in one line of time. */
function Feed({ b, k }: { b: Board; k: Card }) {
  const [show, setShow] = useState<'all' | 'com' | 'log'>('all');
  // a comment is in the list itself: the line that says it was written would only repeat it
  const past = show === 'com' ? [] : groupLog(k.log.filter((e) => e.kind !== 'comment.add'));
  const rows = [
    ...(show === 'log' ? [] : k.com.map((c) => ({ at: c.at, key: `c${c.id}`, el: <OneComment b={b} c={c} /> }))),
    ...past.map((g) => ({
      at: g.times[0] ?? 0,
      key: `${g.entry.by}${g.entry.kind}${g.times[0]}`,
      el: <Happened b={b} g={g} />,
    })),
  ].sort((x, y) => y.at - x.at);
  return (
    <>
      <h6 class="tk-h6row">
        ความคิดเห็นและความเคลื่อนไหว
        <span class="tk-sp" />
      </h6>
      {canEdit(b) && <Composer b={b} k={k} />}
      <fieldset class="tk-seg sm" aria-label="แสดงอะไรบ้าง">
        {(
          [
            ['all', 'ทั้งหมด'],
            ['com', `ความคิดเห็น${k.comTotal ? ` ${k.comTotal}` : ''}`],
            ['log', 'ประวัติ'],
          ] as const
        ).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={show === v} onClick={() => setShow(v)}>
            {t}
          </button>
        ))}
      </fieldset>
      <div class="tk-feed">
        {rows.map((r) => (
          <div key={r.key}>{r.el}</div>
        ))}
        {k.comTotal > k.com.length && show !== 'log' && (
          <p class="tk-hint">
            แสดง {k.com.length} ความคิดเห็นล่าสุด จากทั้งหมด {k.comTotal}
          </p>
        )}
        {!rows.length && <p class="tk-hint">ยังไม่มีอะไรในการ์ดนี้</p>}
      </div>
    </>
  );
}

/** What can be put on the card in one press, and the buttons its board has made for itself. */
function Tools({ b, k }: { b: Board; k: Card }) {
  const run = b.rules.filter((r) => r.trig.on === 'button' && !r.off);
  const mine = k.who.includes(ME);
  const voted = k.voters.includes(ME);
  const tool = (icon: string, text: string, go: () => void, on?: boolean) => (
    <button type="button" class="tk-tool" aria-pressed={on} onClick={go}>
      <Icon name={icon} /> {text}
    </button>
  );
  return (
    <div class="tk-ctools" role="toolbar" aria-label="ตั้งค่าการ์ด">
      {!mine && tool('userplus', 'ใส่ชื่อฉัน', () => tk().editCard(n(k.id), { who: [...k.who, ME] }))}
      {tool('image', 'ปก', () => (ui.pick.value = 'cover'))}
      {tool('link', 'แนบลิงก์', () => (ui.pick.value = 'link'))}
      {tool('swap', 'ย้าย / ลำดับ', () => (ui.pick.value = 'move'))}
      {tool('like', voted ? 'โหวตแล้ว' : 'โหวต', () => tk().send({ t: 'tk.card.vote', id: n(k.id), on: !voted }), voted)}
      {k.voters.length > 0 && (
        <small class="tk-voters" title={k.voters.map(nameOf).join(', ')}>
          {k.voters.length} โหวต
        </small>
      )}
      {!k.tpl &&
        run.map((r) => (
          <button
            key={r.id}
            type="button"
            class="tk-tool cmd"
            title="คำสั่งของบอร์ดนี้"
            onClick={() => tk().send({ t: 'tk.rule.run', id: r.id, card: n(k.id) })}
          >
            <Icon name="sparkle" /> {r.name}
          </button>
        ))}
    </div>
  );
}

function CardMenu({ b, k, via, close }: { b: Board; k: Card; via: Card | undefined; close: () => void }) {
  const edit = canEdit(b);
  return (
    <Menu label={<Icon name="more" />} title="เมนูการ์ด" class="tk-ib" right>
      {(shut) => {
        const row = (icon: string, text: string, go: () => void) => (
          <MenuItem
            icon={<Icon name={icon} />}
            onPick={() => {
              shut();
              go();
            }}
          >
            {text}
          </MenuItem>
        );
        return (
          <>
            <MenuItem icon={<Icon name="eye" />} on={!!k.watch} onPick={() => tk().watchCard(n(k.id), !k.watch)}>
              ติดตามการ์ดนี้
            </MenuItem>
            {row('link', 'แชร์ลิงก์', () => copyLink(b, k))}
            {!k.tpl && row('mirror', 'ทำการ์ดเงาในอีกที่', () => (ui.pick.value = 'mirror'))}
            {via &&
              canEdit(findBoard(ui.board.value) ?? b) &&
              row('close', 'เอาการ์ดเงาออกจากบอร์ดนี้', () => {
                archive(via);
                close();
              })}
            {edit && (
              <>
                {row('copy', 'คัดลอก', () => (ui.pick.value = 'copy'))}
                {row('swap', 'ย้าย', () => (ui.pick.value = 'move'))}
                {row('cards', k.tpl ? 'เลิกเป็นเทมเพลต' : 'ทำเป็นเทมเพลต', () => {
                  tk().editCard(n(k.id), { tpl: !k.tpl });
                  say(k.tpl ? 'เอาออกจากเทมเพลตแล้ว' : 'ทำเป็นเทมเพลตแล้ว เลือกใช้ได้ที่ปุ่ม "สร้างจากเทมเพลต" ท้ายคอลัมน์');
                })}
                {!k.tpl && (
                  <>
                    <hr />
                    <MenuItem
                      danger
                      icon={<Icon name="pack" />}
                      onPick={() => {
                        archive(k);
                        close();
                      }}
                    >
                      {via ? 'เก็บการ์ดต้นทางเข้าคลัง' : 'เก็บเข้าคลัง'}
                    </MenuItem>
                  </>
                )}
              </>
            )}
          </>
        );
      }}
    </Menu>
  );
}

/**
 * The open card: its place and name, its fields, what it says, its files and checklists, and its talk on the right.
 * `via` is the mirror it was opened from; the board is the one that the card itself is on.
 */
export function TaskCard({ b, k, via }: { b: Board; k: Card; via?: Card | undefined }) {
  const pk = ui.pick.value;
  const edit = canEdit(b);
  const close = () => {
    ui.open.value = null;
    ui.pick.value = null;
    ui.field.value = null;
  };
  const col = b.cols.find((c) => c.id === k.col);
  const cover = k.cover;
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, true, close);
  const pasted = useRef<string[]>([]);
  useEffect(() => {
    pasted.current = [];
  }, [k.att.join()]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop closes it; Escape is handled by the dialog
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the card
    <div class="tk-over" onClick={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={box}
        class="tk-card"
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-label={k.title}
        onKeyDown={(e) => {
          // Escape leaves the box being typed in first: what is in it is not lost with the card
          if (e.key !== 'Escape' || e.defaultPrevented || !(e.target as Element).matches('input, textarea')) return;
          e.preventDefault();
          (e.target as HTMLElement).blur();
          box.current?.focus();
        }}
      >
        <header class="tk-chead">
          <span class="tk-chview" aria-hidden="true">
            <Scene color={b.color} seed={b.id} px={2} />
          </span>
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
            <div class="tk-where">
              {k.tpl ? (
                <>
                  <Icon name="cards" /> <span class="tk-istpl">เทมเพลตการ์ด ใช้สร้างการ์ดใหม่ที่ท้ายคอลัมน์</span>
                </>
              ) : (
                <>
                  อยู่ในคอลัมน์{' '}
                  {edit ? (
                    <Dropdown
                      label="ย้ายไปคอลัมน์"
                      class="tk-wheresel"
                      value={k.col}
                      options={b.cols.map((c) => ({ v: c.id, t: c.name }))}
                      onPick={(to) => to !== k.col && placeCard(b, k.id, to, null, true)}
                    />
                  ) : (
                    <b>{col?.name}</b>
                  )}
                </>
              )}
            </div>
          </div>
          <CardMenu b={b} k={k} via={via} close={close} />
          <button type="button" class="tk-ib" aria-label="ปิดการ์ด" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {b.id !== ui.board.value && (
          <p class="tk-via">
            <Icon name="mirror" />
            <span>
              การ์ดนี้อยู่ที่บอร์ด <b>{b.name}</b> แก้ที่นี่แล้วที่นั่นเปลี่ยนด้วย
            </span>
            <button
              type="button"
              class="tk-lnk"
              onClick={() => {
                close();
                ui.board.value = b.id;
              }}
            >
              ไปที่บอร์ด
            </button>
          </p>
        )}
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
            {edit && <Tools b={b} k={k} />}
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
            <Checklists b={b} k={k} />
            <Links b={b} k={k} />
            <AttachList b={b} k={k} />
            <p class="tk-hint">
              สร้างโดย {nameOf(k.createdBy)} {since(k.createdAt)}
              {k.doneAt ? ` · เสร็จ ${since(k.doneAt)}` : ''}
            </p>
          </div>
          <aside class="tk-card-r">
            <Feed b={b} k={k} />
          </aside>
        </div>
        {pk === 'cover' && <CoverWindow b={b} k={k} />}
        {pk === 'move' && <MoveWindow b={b} k={k} />}
        {pk === 'copy' && <CopyWindow b={b} k={k} />}
        {pk === 'mirror' && <MirrorWindow b={b} k={k} />}
      </div>
    </div>
  );
}
