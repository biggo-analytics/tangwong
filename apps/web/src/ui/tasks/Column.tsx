import { TK_MORE_CARDS, TK_STAGES, type TkStage } from '@tangwong/protocol';
import { dayOf } from '@tangwong/protocol/task-logic';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  type Board,
  boards,
  type Card,
  COLORS,
  type Col,
  canEdit,
  colColor,
  coverUrl,
  dueState,
  dueText,
  type Filter,
  findBoard,
  fmt,
  fold,
  frontOf,
  isLocked,
  labelNames,
  labelOf,
  labelsOf,
  type Mirror,
  mayEditCard,
  placeCard,
  setLabelNames,
  shown,
  tk,
  whyShut,
} from './data';
import { grab, held, reorder, send, sent, settle, spot } from './drag';
import { linkedCard } from './link';
import { Avs, Inline, Lb, Menu, MenuItem, Sheet, say, ui } from './parts';
import { openQuick } from './Quick';
import { Scene } from './Scene';
import { fieldText } from './values';

const n = (id: string) => Number(id);
/** Focus a box when it appears. It is not written inline: a new function would take the focus on every redraw. */
const focusOnce = (el: HTMLElement | null) => el?.focus();
/** The whole of it, with its button: the focus brings only the line that is typed in. */
const inSight = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'nearest' });
/** A card named --- is a line between groups of cards, with the text after it on the line. */
const LINE = /^(?:-{3,}|_{3,}|\*{3,}|—+)\s*(.*?)\s*[-_*—]*$/;

/** One small fact about a card: a picture, what it stands for, and a number or a few words. */
const Badge = (p: { icon: string; about: string; text?: string | number; kind?: string }) => (
  <span class={`tk-m ${p.kind ?? ''}`} title={p.about}>
    <Icon name={p.icon} />
    {p.text}
  </span>
);

/** Over a mirror: where its card is, in front of the view of that board. */
function From({ b, m }: { b: Board; m: Mirror }) {
  const home = findBoard(m.board);
  const place = [m.board === b.id ? '' : m.on, m.arch ? 'อยู่ในคลัง' : m.in].filter(Boolean).join(' · ');
  return (
    <span class="tk-from" title={`การ์ดเงา แก้แล้วการ์ดต้นทางเปลี่ยนด้วย: ${place}`}>
      {home && <Scene color={home.color} seed={home.id} px={2} />}
      <span>
        <Icon name="mirror" />
        <span class="sr-only">การ์ดเงาจาก </span>
        <b>{place}</b>
      </span>
    </span>
  );
}

/** A card as it sits in a column: cover, labels, done circle, badges, the next checklist item, people. */
function CardFront({ b, k }: { b: Board; k: Card }) {
  const edit = canEdit(b);
  const lifted = held.value?.kind === 'card' && held.value.id === k.id;
  // what cannot be opened still has a place: a tap asks what to do with that
  const open = () => {
    if (edit && whyShut(k)) openQuick(k.id);
    else ui.open.value = k.id;
  };
  const own = {
    'data-card': k.id,
    ...(edit
      ? {
          onPointerDown: (e: PointerEvent) =>
            grab(e, 'card', k.id, (to) => {
              send('card', k.id, to, `${k.col} ${k.pos}`);
              placeCard(b, k.id, to.col, to.before, false);
            }),
          onContextMenu: (e: MouseEvent) => {
            e.preventDefault();
            // a long press of a finger lifts the card instead
            if (!held.peek() && (e as PointerEvent).pointerType !== 'touch')
              openQuick(k.id, 'menu', { x: e.clientX, y: e.clientY });
          },
        }
      : {}),
  };
  const pencil = edit && (
    <button
      type="button"
      class="tk-qe"
      aria-label="แก้ไขด่วน"
      title="แก้ไขด่วน (E)"
      data-still
      onClick={() => openQuick(k.id)}
    >
      <Icon name="pencil" />
    </button>
  );
  if (isLocked(k))
    return (
      <div class={`tk-kc mirror locked${lifted ? ' lifted' : ''}`} {...own}>
        <button type="button" class="tk-open" onClick={open}>
          <Icon name="lock" /> การ์ดของบอร์ดที่คุณยังไม่ได้เข้า
        </button>
        {pencil}
      </div>
    );
  const line = LINE.exec(k.title);
  if (line)
    return (
      <div class={`tk-line${lifted ? ' lifted' : ''}`} {...own}>
        <button type="button" class="tk-open" aria-label={line[1] || 'เส้นคั่น'} onClick={open}>
          {line[1]}
        </button>
      </div>
    );
  const ds = dueState(k);
  const [done, total] = k.ckN;
  const full = k.cover?.size === 'full';
  const front = frontOf(b, k).filter((f) => fieldText(f, k));
  const nd = k.next?.due ? dueState({ due: k.next.due, done: false }) : '';
  const files = k.att.length + k.linkN;
  const names = labelNames.value;
  const labels = labelsOf(b, k);
  const later = k.start && !k.done && k.start > dayOf(Date.now());
  const facts = [
    k.watch && <Badge key="eye" icon="eye" about="คุณติดตามการ์ดนี้" />,
    later && !k.due && <Badge key="start" icon="clock" about="วันเริ่ม" text={`เริ่ม ${fmt(k.start)}`} />,
    k.due && (
      <Badge
        key="due"
        icon="calendar"
        about="วันส่ง"
        kind={`due ${ds}`}
        text={`${later ? `${fmt(k.start)} – ` : ''}${dueText(k.due, k.dueTime)}`}
      />
    ),
    k.hasDesc && <Badge key="desc" icon="note" about="มีรายละเอียด" />,
    total > 0 && (
      <Badge key="ck" icon="checkbox" about="เช็กลิสต์" kind={done === total ? 'ok' : ''} text={`${done}/${total}`} />
    ),
    k.comN > 0 && <Badge key="com" icon="chat" about="ความคิดเห็น" text={k.comN} />,
    files > 0 && <Badge key="files" icon="clip" about="ไฟล์และลิงก์" text={files} />,
    k.voteN > 0 && <Badge key="vote" icon="like" about="คะแนนโหวต" text={k.voteN} />,
  ].filter(Boolean);
  return (
    <div
      class={`tk-kc${k.mirror ? ' mirror' : ''}${k.done ? ' isdone' : ''}${lifted ? ' lifted' : ''}${full ? ' full' : ''}`}
      style={
        !full || !k.cover
          ? undefined
          : k.cover.type === 'img'
            ? { background: `center/cover url("${coverUrl(k.cover)}")` }
            : { backgroundColor: k.cover.val }
      }
      {...own}
    >
      {k.mirror && <From b={b} m={k.mirror} />}
      {!full &&
        k.cover &&
        (k.cover.type === 'img' ? (
          <img class="tk-cov" src={coverUrl(k.cover)} alt="" draggable={false} />
        ) : (
          <span class="tk-covc" style={{ backgroundColor: k.cover.val }} />
        ))}
      {!full && labels.length + front.length > 0 && (
        <span class="tk-ffront">
          {labels.length > 0 && (
            <button
              type="button"
              class={`tk-lbs${names ? '' : ' bars'}`}
              title={names ? 'ซ่อนชื่อป้าย' : 'แสดงชื่อป้าย'}
              aria-label={`ป้าย ${labels.map((l) => l.name || 'ไม่มีชื่อ').join(', ')}`}
              onClick={() => setLabelNames(!names)}
            >
              {labels.map((l) => (
                <Lb key={l.id} name={names ? l.name : ''} color={l.color} />
              ))}
            </button>
          )}
          {front.map((f) => (
            <span key={f.id} class="tk-fchip">
              {fieldText(f, k)}
            </span>
          ))}
        </span>
      )}
      <span class="tk-krow">
        {!full && (
          <button
            type="button"
            class={`tk-cbx${k.done ? ' on' : ''}`}
            aria-label={k.done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จ'}
            disabled={!mayEditCard(b, k)}
            onClick={() => tk().editCard(n(k.id), { done: !k.done })}
          >
            {k.done && <Icon name="check" />}
          </button>
        )}
        <button type="button" class="tk-open" onClick={open}>
          {k.title}
        </button>
      </span>
      {!full && k.next && (
        <span class={`tk-next ${nd}`} title={k.next.t}>
          {done > 0 && (
            <i class="tk-pbar" aria-hidden="true">
              <i style={{ width: `${(done / total) * 100}%` }} />
            </i>
          )}
          <span>
            ถัดไป: {k.next.t}
            {k.next.due ? ` · ${fmt(k.next.due)}` : ''}
          </span>
        </span>
      )}
      {(facts.length > 0 || k.pts !== undefined || k.who.length > 0) && (
        <span class="tk-meta">
          <span class="tk-facts">{facts}</span>
          {k.pts !== undefined && (
            <span class="tk-pts" title={`${k.pts} แต้ม`}>
              {k.pts}
            </span>
          )}
          <Avs names={k.who} max={4} />
        </span>
      )}
      {pencil}
    </div>
  );
}

function TemplateMenu({ b, col, close }: { b: Board; col: string; close: () => void }) {
  return (
    <Sheet title="สร้างจากเทมเพลต" sub={b.name} icon="copy" onClose={close}>
      {b.templates.length ? (
        <div class="tk-plist">
          {b.templates.map((t) => (
            <div key={t.id} class="tk-pitem">
              <button
                type="button"
                class="tk-pmain"
                onClick={() => {
                  tk().addCard(n(col), t.title, undefined, n(t.id));
                  close();
                }}
              >
                <span class="tk-t2">
                  {t.title}
                  <small>
                    {t.ckN[1] ? `เช็กลิสต์ ${t.ckN[1]} ข้อ · ` : ''}
                    {t.lbs.map((id) => labelOf(b, id)?.name || 'ไม่มีชื่อ').join(', ') || 'ไม่มีป้าย'}
                  </small>
                </span>
              </button>
              <button
                type="button"
                class="tk-ib"
                aria-label={`แก้เทมเพลต ${t.title}`}
                onClick={() => {
                  close();
                  ui.open.value = t.id;
                }}
              >
                <Icon name="pencil" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p class="tk-empty">ยังไม่มีเทมเพลต เปิดการ์ดแล้วกด "ทำเป็นเทมเพลต"</p>
      )}
    </Sheet>
  );
}

/**
 * The add-card box: Enter keeps it open for the next one; several lines are several cards unless told otherwise, and the
 * link of a card shows that card here.
 */
function AddCard({ c, top, f }: { c: Col; top: boolean; f: Filter }) {
  const [text, setText] = useState('');
  const [one, setOne] = useState(false);
  const lines = text
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
  const many = lines.length > 1 && !one;
  const linked = lines.length === 1 ? linkedCard(lines[0] as string) : null;
  const close = () => {
    ui.adding.value = null;
  };
  const go = () => {
    if (linked) {
      tk().mirrorCard(linked.card, n(c.id), top);
      return setText('');
    }
    const [first, ...rest] = many ? lines.map((x) => x.slice(0, 200)) : [lines.join(' ').slice(0, 200)];
    if (!first) return close();
    const more = rest.slice(0, TK_MORE_CARDS - 1);
    tk().addCard(n(c.id), first, top ? null : undefined, undefined, {
      ...(more.length ? { more } : {}),
      // what the board is filtered by goes on the new card, or it would vanish at once
      ...(f.who.length === 1 ? { who: f.who } : {}),
      ...(f.lbs.length === 1 ? { lbs: f.lbs.map(Number) } : {}),
    });
    const left = rest.slice(more.length);
    setText(left.join('\n'));
    if (more.length) say(`เพิ่ม ${more.length + 1} การ์ดแล้ว${left.length ? ` เหลืออีก ${left.length} กด Enter อีกครั้ง` : ''}`);
  };
  return (
    <form
      class="tk-addform"
      ref={inSight}
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
    >
      <textarea
        class="tk-in"
        ref={focusOnce}
        rows={Math.min(Math.max(text.split('\n').length, 2), 8)}
        aria-label="ชื่อการ์ด"
        placeholder="ชื่อการ์ด (วางหลายบรรทัดได้หลายการ์ด)"
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            e.preventDefault();
            close();
          }
          if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
          e.preventDefault();
          go();
        }}
      />
      {lines.length > 1 && (
        <label class="tk-fopt">
          <input type="checkbox" checked={one} onChange={(e) => setOne(e.currentTarget.checked)} />
          รวม {lines.length} บรรทัดเป็นการ์ดเดียว
        </label>
      )}
      {linked && <p class="tk-hint">ลิงก์ของการ์ดในบ้านนี้: จะได้การ์ดเงาที่เปลี่ยนไปพร้อมกับต้นทาง</p>}
      <span class="tk-row">
        <button type="submit" class="btn sm primary">
          {linked ? 'เพิ่มการ์ดเงา' : many ? `เพิ่ม ${lines.length} การ์ด` : 'เพิ่ม'}
        </button>
        <button type="button" class="tk-ib" aria-label="ปิดช่องเพิ่มการ์ด" onClick={close}>
          <Icon name="close" />
        </button>
      </span>
    </form>
  );
}

const STAGE_NAMES: Record<TkStage, [string, string]> = {
  '': ['ให้ระบบดูจากชื่อ', ''],
  backlog: ['Backlog', 'งานที่ยังไม่ถึงคิว'],
  todo: ['รอทำ', 'งานที่จะทำต่อไป'],
  doing: ['กำลังทำ', 'มีคนทำอยู่'],
  review: ['รอตรวจ', 'ทำแล้ว รอคนดู'],
  done: ['เสร็จแล้ว', 'การ์ดที่เข้ามาจะติ๊กเสร็จให้เอง'],
};

export function Column({ b, c, f }: { b: Board; c: Col; f: Filter }) {
  const [tpl, setTpl] = useState(false);
  const edit = canEdit(b);
  const box = useRef<HTMLDivElement>(null);
  // a card just let go is drawn where it landed until the server answers
  const s = sent.value?.kind === 'card' ? sent.value : null;
  const moving = s ? b.cards.find((k) => k.id === s.id) : undefined;
  let list = b.cards.filter((k) => k.col === c.id && k !== moving);
  if (s?.col === c.id) list = reorder(list, moving, s.before);
  useEffect(() => {
    if (moving) settle(`${moving.col} ${moving.pos}`);
  }, [moving?.col, moving?.pos]);
  const seen = list.filter((k) => shown(b, k, f));
  const h = held.value;
  const at = h?.kind === 'card' && spot.value?.col === c.id ? spot.value : null;
  const gap = at && h && <div key="gap" class="tk-gap" style={{ height: `${h.h}px` }} />;
  const adding = ui.adding.value?.col === c.id ? ui.adding.value : null;
  const over = c.lim > 0 && list.length > c.lim;
  const pts = b.agile ? list.reduce((x, k) => x + (k.pts ?? 0), 0) : 0;
  const lifted = h?.kind === 'col' && h.id === c.id;
  const drag = edit
    ? (e: PointerEvent) =>
        grab(e, 'col', c.id, (to) => {
          send('col', c.id, to, c.pos);
          const order = reorder(b.cols, c, to.before);
          const prev = order[order.indexOf(c) - 1];
          tk().send({ t: 'tk.list.move', id: n(c.id), after: prev ? n(prev.id) : null });
        })
    : undefined;
  const color = { '--tkc': colColor(c) };
  const own = c.color ? ' own' : '';
  if (c.collapsed)
    return (
      <section
        class={`tk-col collapsed${own}${lifted ? ' lifted' : ''}${at ? ' over' : ''}`}
        aria-label={c.name}
        data-col={c.id}
        style={color}
      >
        <button type="button" class="tk-fold" title="ขยายคอลัมน์" onPointerDown={drag} onClick={() => fold(c.id)}>
          <Icon name="maximize" />
          <i class="tk-stage" />
          <b>{c.name}</b>
          <small>{list.length}</small>
        </button>
      </section>
    );
  const add = adding && <AddCard key="add" c={c} top={adding.top} f={f} />;
  return (
    <section
      class={`tk-col${own}${over ? ' toomany' : ''}${lifted ? ' lifted' : ''}`}
      aria-label={c.name}
      data-col={c.id}
      style={color}
    >
      <div class="tk-colh" onPointerDown={drag}>
        <h4>
          <i class="tk-stage">{c.kind === 'done' && <Icon name="check" />}</i>
          {edit ? (
            <Inline
              id={`col:${c.id}`}
              value={c.name}
              onSave={(v) => tk().send({ t: 'tk.list.edit', id: n(c.id), name: v.slice(0, 100) })}
            />
          ) : (
            c.name
          )}
        </h4>
        <span
          class="tk-count"
          title={over ? `เกินจำนวนที่ตั้งไว้ (${c.lim})` : c.lim ? `ตั้งไว้ไม่เกิน ${c.lim} การ์ด` : undefined}
        >
          {list.length}
          {c.lim > 0 && `/${c.lim}`}
        </span>
        {pts > 0 && (
          <span class="tk-pts" title={`รวม ${pts} แต้ม`}>
            {Math.round(pts * 10) / 10}
          </span>
        )}
        {c.watch && <Badge icon="eye" about="คุณติดตามคอลัมน์นี้" />}
        {edit && (
          <Menu label={<Icon name="more" />} title={`เมนูคอลัมน์ ${c.name}`} right>
            {(close) => <ColMenu b={b} c={c} close={close} />}
          </Menu>
        )}
      </div>
      <div class="tk-cbody" ref={box}>
        {adding?.top && add}
        {seen.flatMap((k) => [...(gap && at.before === k.id ? [gap] : []), <CardFront key={k.id} b={b} k={k} />])}
        {gap && at.before === null && gap}
        {list.length > 0 && !seen.length && <p class="tk-hint">ซ่อนตามตัวกรอง {list.length} ใบ</p>}
        {adding && !adding.top && add}
      </div>
      {edit && !(adding && !adding.top) && (
        <div class="tk-addrow">
          <button type="button" class="tk-add" onClick={() => (ui.adding.value = { col: c.id, top: false })}>
            + เพิ่มการ์ด
          </button>
          {b.templates.length > 0 && (
            <button
              type="button"
              class="tk-ib"
              aria-label="สร้างจากเทมเพลต"
              title="สร้างจากเทมเพลต"
              aria-expanded={tpl}
              onClick={() => setTpl(!tpl)}
            >
              <Icon name="cards" />
            </button>
          )}
        </div>
      )}
      {tpl && <TemplateMenu b={b} col={c.id} close={() => setTpl(false)} />}
    </section>
  );
}

type Step = '' | 'move' | 'archive' | 'color' | 'lim' | 'stage' | 'send' | 'sort';
const SORTS = [
  ['ชื่อ ก → ฮ', 'title', 1],
  ['ชื่อ ฮ → ก', 'title', -1],
  ['วันครบ ใกล้ก่อน', 'due', 1],
  ['วันครบ ไกลก่อน', 'due', -1],
] as const;

/** What can be done with a whole column, under its ⋯ button; what needs a choice opens a second page of the menu. */
function ColMenu({ b, c, close }: { b: Board; c: Col; close: () => void }) {
  const list = b.cards.filter((k) => k.col === c.id);
  const others = b.cols.filter((x) => x.id !== c.id);
  const elsewhere = boards.value.filter((x) => x.role !== null && x.id !== b.id && !x.closed);
  const [step, setStep] = useState<Step>('');
  const [lim, setLim] = useState(String(c.lim || ''));
  const set = (p: Record<string, unknown>) => {
    tk().send({ t: 'tk.list.edit', id: n(c.id), ...p });
    close();
  };
  const at = b.cols.findIndex((x) => x.id === c.id);
  /** One place left or right: the way without dragging. */
  const shift = (by: 1 | -1) => {
    const prev = by > 0 ? b.cols[at + 1] : b.cols[at - 2];
    tk().send({ t: 'tk.list.move', id: n(c.id), after: prev ? n(prev.id) : null });
    close();
  };
  const row = (
    icon: string,
    text: string,
    run: () => void,
    o: { off?: boolean; danger?: boolean; tail?: string } = {},
  ) => (
    <MenuItem
      icon={<Icon name={icon} />}
      disabled={o.off}
      danger={o.danger}
      tail={o.tail ? <small>{o.tail}</small> : undefined}
      onPick={run}
    >
      {text}
    </MenuItem>
  );
  if (step) {
    const title: Record<Exclude<Step, ''>, string> = {
      move: `ย้ายการ์ด ${list.length} ใบไปต่อท้ายคอลัมน์`,
      archive: `เก็บการ์ด ${list.length} ใบเข้าคลัง? นำกลับได้ในคลัง`,
      color: 'สีคอลัมน์',
      lim: 'จำนวนการ์ดสูงสุดในคอลัมน์',
      stage: 'คอลัมน์นี้เป็นขั้นตอนไหน',
      send: 'ย้ายคอลัมน์พร้อมการ์ดไปบอร์ด',
      sort: 'เรียงการ์ด',
    };
    return (
      <>
        {row('back', 'ย้อนกลับ', () => setStep(''))}
        <div class="tk-pgrp">{title[step]}</div>
        {step === 'move' && (
          <div class="tk-pscroll">
            {others.map((o) => (
              <MenuItem
                key={o.id}
                onPick={() => {
                  tk().clearList(n(c.id), n(o.id));
                  say(`ย้ายการ์ด ${list.length} ใบไป “${o.name}” แล้ว`);
                  close();
                }}
              >
                {o.name}
              </MenuItem>
            ))}
          </div>
        )}
        {step === 'archive' &&
          row(
            'pack',
            'เก็บทั้งหมด',
            () => {
              tk().clearList(n(c.id));
              say(`เก็บการ์ด ${list.length} ใบเข้าคลังแล้ว`);
              close();
            },
            { danger: true },
          )}
        {step === 'color' && (
          <fieldset class="tk-swatches tk-pform" aria-label="สีคอลัมน์">
            <button type="button" class="tk-chip sm" aria-pressed={!c.color} onClick={() => set({ color: '' })}>
              ไม่มีสี
            </button>
            {COLORS.map((x) => (
              <button
                key={x}
                type="button"
                class={`tk-sw${x === c.color ? ' on' : ''}`}
                style={{ background: x }}
                aria-label={`สี ${x}`}
                aria-pressed={x === c.color}
                onClick={() => set({ color: x })}
              />
            ))}
          </fieldset>
        )}
        {step === 'lim' && (
          <form
            class="tk-pform"
            onSubmit={(e) => {
              e.preventDefault();
              set({ lim: Math.min(Math.max(Math.round(Number(lim) || 0), 0), 999) });
            }}
          >
            <p class="tk-hint">เกินเมื่อไรหัวคอลัมน์จะเปลี่ยนสี ช่วยไม่ให้ทำหลายงานพร้อมกันเกินไป</p>
            <span class="tk-row">
              <input
                class="tk-in sm"
                type="number"
                min={0}
                max={999}
                aria-label="จำนวนสูงสุด"
                placeholder="ไม่จำกัด"
                ref={focusOnce}
                value={lim}
                onInput={(e) => setLim(e.currentTarget.value)}
              />
              <button type="submit" class="btn sm primary">
                ตกลง
              </button>
              {c.lim > 0 && (
                <button type="button" class="btn sm" onClick={() => set({ lim: 0 })}>
                  ไม่จำกัด
                </button>
              )}
            </span>
          </form>
        )}
        {step === 'stage' &&
          TK_STAGES.map((x) => (
            <MenuItem
              key={x}
              checked={c.stage === x}
              onPick={() => set({ stage: x })}
              tail={<small>{x ? STAGE_NAMES[x][1] : c.kind ? STAGE_NAMES[c.kind][0] : ''}</small>}
            >
              {STAGE_NAMES[x][0]}
            </MenuItem>
          ))}
        {step === 'send' && (
          <div class="tk-pscroll">
            {elsewhere.map((o) => (
              <MenuItem
                key={o.id}
                onPick={() => {
                  tk().send({ t: 'tk.list.send', id: n(c.id), board: n(o.id) });
                  say(`ย้ายคอลัมน์ “${c.name}” ไปบอร์ด “${o.name}” แล้ว`);
                  close();
                }}
              >
                {o.name}
              </MenuItem>
            ))}
          </div>
        )}
        {step === 'sort' &&
          SORTS.map(([label, by, dir]) => (
            <MenuItem
              key={label}
              icon={<Icon name="swap" />}
              onPick={() => {
                tk().sortList(n(c.id), by, dir);
                say(`เรียงการ์ดในคอลัมน์ “${c.name}” ตาม${by === 'title' ? 'ชื่อ' : 'วันครบ'}แล้ว`);
                close();
              }}
            >
              เรียงตาม{label}
            </MenuItem>
          ))}
      </>
    );
  }
  return (
    <>
      {row('plus', 'เพิ่มการ์ดบนสุด', () => {
        ui.adding.value = { col: c.id, top: true };
        close();
      })}
      {row('pencil', 'เปลี่ยนชื่อ', () => {
        close();
        ui.editing.value = `col:${c.id}`;
      })}
      {row('minimize', 'ย่อคอลัมน์', () => {
        fold(c.id);
        close();
      })}
      <MenuItem
        icon={<Icon name="eye" />}
        on={c.watch}
        onPick={() => tk().send({ t: 'tk.list.watch', id: n(c.id), on: !c.watch })}
      >
        ติดตามคอลัมน์
      </MenuItem>
      <hr />
      {row('image', 'สีคอลัมน์', () => setStep('color'))}
      {row('flag', 'ใช้เป็นขั้นตอน', () => setStep('stage'), { tail: c.kind ? STAGE_NAMES[c.kind][0] : 'ไม่ระบุ' })}
      {row('sliders', 'จำนวนสูงสุด', () => setStep('lim'), { tail: c.lim ? String(c.lim) : 'ไม่จำกัด' })}
      {row('list', 'เรียงการ์ด', () => setStep('sort'), { off: list.length < 2 })}
      <hr />
      {row('left', 'เลื่อนไปทางซ้าย', () => shift(-1), { off: at <= 0 })}
      {row('right', 'เลื่อนไปทางขวา', () => shift(1), { off: at === b.cols.length - 1 })}
      {row('copy', 'คัดลอกคอลัมน์ (พร้อมการ์ด)', () => {
        tk().copyList(n(c.id));
        say(`คัดลอกคอลัมน์ “${c.name}” แล้ว`);
        close();
      })}
      {elsewhere.length > 0 && row('send', 'ย้ายไปบอร์ดอื่น…', () => setStep('send'))}
      {row('send', 'ย้ายการ์ดทั้งหมดไป…', () => setStep('move'), { off: !list.length || !others.length })}
      <hr />
      {row('pack', 'เก็บการ์ดทั้งหมดเข้าคลัง', () => setStep('archive'), { off: !list.length })}
      {row(
        'pack',
        'เก็บทั้งคอลัมน์เข้าคลัง',
        () => {
          tk().send({ t: 'tk.list.archive', id: n(c.id) });
          say(`เก็บคอลัมน์ “${c.name}” เข้าคลังแล้ว`, {
            label: 'เลิกทำ',
            run: () => tk().send({ t: 'tk.list.restore', id: n(c.id) }),
          });
          close();
        },
        { danger: true },
      )}
    </>
  );
}

/** The place at the end of the board for a new column: Enter keeps it open for the next one. */
export function NewColumn({ b }: { b: Board }) {
  const [name, setName] = useState<string | null>(b.cols.length ? null : '');
  if (name === null)
    return (
      <button type="button" class="tk-newcol" onClick={() => setName('')}>
        + เพิ่มคอลัมน์
      </button>
    );
  return (
    <form
      class="tk-newcol tk-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) tk().addList(n(b.id), name.trim().slice(0, 100));
        else setName(null);
        if (name.trim()) setName('');
      }}
    >
      <input
        class="tk-in"
        ref={focusOnce}
        maxLength={100}
        aria-label="ชื่อคอลัมน์ใหม่"
        placeholder="ชื่อคอลัมน์ เช่น รอทำ"
        value={name}
        onInput={(e) => setName(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.preventDefault();
          e.stopPropagation();
          setName(null);
        }}
      />
      <span class="tk-row">
        <button type="submit" class="btn sm primary">
          เพิ่ม
        </button>
        <button type="button" class="tk-ib" aria-label="ปิดช่องเพิ่มคอลัมน์" onClick={() => setName(null)}>
          <Icon name="close" />
        </button>
      </span>
    </form>
  );
}
