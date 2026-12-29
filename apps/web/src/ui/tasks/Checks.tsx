import { TK_MAX_CHECKS } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { Icon } from '../common';
import { type Board, type Card, type CheckList, canEdit, type Item, tk } from './data';
import { ItemDate, ItemWho } from './Fields';
import { Inline, Menu, MenuItem, ui } from './parts';

/* The checklists of the open card: as many as it needs, each with its own progress. */

const n = (id: string) => Number(id);
/** Titles and items are 200 characters at most; several lines are one item each. */
const linesOf = (raw: string) =>
  raw
    .split('\n')
    .map((x) => x.replace(/^\s*(?:[-*•]|\[[ xX]?\])\s+/, '').trim())
    .filter(Boolean)
    .map((x) => x.slice(0, 200));

/** The box that adds items: Enter keeps it open for the next one, and pasted lines become one item each. */
function AddItem({ add }: { add: (lines: string[]) => void }) {
  const [text, setText] = useState('');
  const go = (raw: string) => {
    const lines = linesOf(raw);
    if (lines.length) add(lines);
    setText('');
  };
  return (
    <input
      class="tk-in tk-addrow"
      type="text"
      placeholder="+ เพิ่มรายการ"
      aria-label="รายการเช็กลิสต์ใหม่"
      value={text}
      onInput={(e) => setText(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          go(text);
        }
      }}
      onPaste={(e) => {
        const t = e.clipboardData?.getData('text') ?? '';
        if (!t.includes('\n')) return;
        e.preventDefault();
        go(t);
      }}
    />
  );
}

function Row({ b, k, c, it, i }: { b: Board; k: Card; c: CheckList; it: Item; i: number }) {
  const edit = canEdit(b);
  const send = (p: Record<string, unknown>) => tk().send({ t: 'tk.item.edit', id: n(it.id), ...p });
  /** After the item that ends up before it: null puts it first. */
  const move = (after: Item | undefined) =>
    tk().send({ t: 'tk.item.move', id: n(it.id), after: after ? n(after.id) : null });
  return (
    <div class={`tk-ck${it.d ? ' done' : ''}`}>
      <input
        type="checkbox"
        class="tk-cb"
        aria-label={it.t}
        checked={it.d}
        disabled={!edit}
        onChange={(e) => send({ done: e.currentTarget.checked })}
      />
      <span class="tk-ck-t">
        {edit ? (
          <Inline id={`item:${it.id}`} value={it.t} onSave={(text) => send({ text: text.slice(0, 200) })} />
        ) : (
          it.t
        )}
      </span>
      <ItemWho b={b} it={it} edit={edit} />
      <ItemDate it={it} edit={edit} />
      {edit && (
        <Menu label={<Icon name="more" />} title={`เมนูรายการ ${it.t}`} class="tk-ib sm" right>
          {(close) => {
            const row = (icon: string, text: string, go: () => void, off = false, danger = false) => (
              <MenuItem
                icon={<Icon name={icon} />}
                disabled={off}
                danger={danger}
                onPick={() => {
                  close();
                  go();
                }}
              >
                {text}
              </MenuItem>
            );
            return (
              <>
                {row('pencil', 'แก้ข้อความ', () => (ui.editing.value = `item:${it.id}`))}
                {row('up', 'เลื่อนขึ้น', () => move(c.items[i - 2]), i === 0)}
                {row('down', 'เลื่อนลง', () => move(c.items[i + 1]), i === c.items.length - 1)}
                {row('cards', 'แยกเป็นการ์ด', () => {
                  // the person and the date go with it, and the item leaves the checklist
                  tk().addCard(n(k.col), it.t.slice(0, 200), n(k.id), undefined, {
                    ...(it.who ? { who: [it.who] } : {}),
                    ...(it.due ? { due: it.due } : {}),
                  });
                  tk().send({ t: 'tk.item.del', id: n(it.id) });
                })}
                <hr />
                {row('trash', 'ลบรายการ', () => tk().send({ t: 'tk.item.del', id: n(it.id) }), false, true)}
              </>
            );
          }}
        </Menu>
      )}
    </div>
  );
}

function OneList({ b, k, c, i }: { b: Board; k: Card; c: CheckList; i: number }) {
  const [hide, setHide] = useState(false);
  const [ask, setAsk] = useState(false);
  const edit = canEdit(b);
  const done = c.items.filter((x) => x.d).length;
  const all = c.items.length;
  const pct = all ? Math.round((done / all) * 100) : 0;
  const move = (after: CheckList | undefined) =>
    tk().send({ t: 'tk.check.move', id: n(c.id), after: after ? n(after.id) : null });
  return (
    <section class="tk-cklist" aria-label={c.title}>
      <h6 class="tk-h6row">
        <Icon name="checkbox" />
        {edit ? (
          <Inline
            id={`check:${c.id}`}
            value={c.title}
            onSave={(v) => tk().send({ t: 'tk.check.edit', id: n(c.id), title: v.slice(0, 100) })}
          />
        ) : (
          c.title
        )}
        <span class="tk-faint">
          {done}/{all}
        </span>
        <span class="tk-sp" />
        {done > 0 && (
          <button type="button" class="tk-lnk" onClick={() => setHide(!hide)}>
            {hide ? `แสดงที่ทำแล้ว ${done}` : 'ซ่อนที่ทำแล้ว'}
          </button>
        )}
        {edit && (
          <Menu label={<Icon name="more" />} title={`เมนูเช็กลิสต์ ${c.title}`} class="tk-ib sm" right>
            {(close) => (
              <>
                <MenuItem
                  icon={<Icon name="up" />}
                  disabled={i === 0}
                  onPick={() => {
                    move(k.checks[i - 2]);
                    close();
                  }}
                >
                  เลื่อนขึ้น
                </MenuItem>
                <MenuItem
                  icon={<Icon name="down" />}
                  disabled={i === k.checks.length - 1}
                  onPick={() => {
                    move(k.checks[i + 1]);
                    close();
                  }}
                >
                  เลื่อนลง
                </MenuItem>
                <hr />
                <MenuItem
                  danger
                  icon={<Icon name="trash" />}
                  onPick={() => {
                    close();
                    if (all) setAsk(true);
                    else tk().send({ t: 'tk.check.del', id: n(c.id) });
                  }}
                >
                  ลบเช็กลิสต์
                </MenuItem>
              </>
            )}
          </Menu>
        )}
      </h6>
      {all > 0 && (
        <span class={`tk-pbar${done === all ? ' full' : ''}`} role="img" aria-label={`ทำแล้ว ${done} จาก ${all}`}>
          <i style={{ width: `${pct}%` }} />
        </span>
      )}
      {ask && (
        <div class="tk-confirm" role="alert">
          ลบเช็กลิสต์ “{c.title}” กับอีก {all} รายการ?
          <button
            type="button"
            class="btn sm danger"
            onClick={() => {
              tk().send({ t: 'tk.check.del', id: n(c.id) });
              setAsk(false);
            }}
          >
            ลบ
          </button>
          <button type="button" class="btn sm" onClick={() => setAsk(false)}>
            ยกเลิก
          </button>
        </div>
      )}
      {c.items.map((it, j) => (hide && it.d ? null : <Row key={it.id} b={b} k={k} c={c} it={it} i={j} />))}
      {edit && <AddItem add={(lines) => tk().addItems(n(k.id), lines, n(c.id))} />}
    </section>
  );
}

export function Checklists({ b, k }: { b: Board; k: Card }) {
  const edit = canEdit(b);
  if (!k.checks.length)
    return edit ? (
      <section class="tk-cklist">
        <h6>
          <Icon name="checkbox" /> เช็กลิสต์
        </h6>
        <AddItem add={(lines) => tk().addItems(n(k.id), lines)} />
      </section>
    ) : null;
  return (
    <>
      {k.checks.map((c, i) => (
        <OneList key={c.id} b={b} k={k} c={c} i={i} />
      ))}
      {edit && k.checks.length < TK_MAX_CHECKS && (
        <button
          type="button"
          class="btn sm ghost tk-newck"
          onClick={() => tk().send({ t: 'tk.check.add', card: n(k.id), title: `เช็กลิสต์ ${k.checks.length + 1}` })}
        >
          <Icon name="plus" /> เพิ่มเช็กลิสต์อีกชุด
        </button>
      )}
    </>
  );
}
