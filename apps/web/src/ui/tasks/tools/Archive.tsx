import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../../common';
import {
  type Board,
  type Card,
  type Col,
  canAdmin,
  canDelete,
  canEdit,
  colName,
  fmtTs,
  labelOf,
  tk,
  useRev,
} from '../data';
import { Lb, say } from '../parts';
import { Ask, Empty, n, Seg, Tool } from './kit';

/** Rows drawn at first: an archive can be long. */
const PAGE = 40;

/** What was put away: bring it back, or delete it for good (only from here). */
export function Archive({ b }: { b: Board }) {
  useRev();
  const [tab, setTab] = useState<'cards' | 'lists'>('cards');
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState('');
  const [show, setShow] = useState(PAGE);
  useEffect(() => {
    tk().loadArchive(n(b.id));
  }, [b.id]);
  const word = q.trim().toLowerCase();
  const all = b.archive;
  const newest = <T extends { archivedAt?: number }>(xs: T[]) =>
    [...xs].sort((x, y) => (y.archivedAt ?? 0) - (x.archivedAt ?? 0));
  const cards = newest(all?.cards ?? []).filter((c) => c.title.toLowerCase().includes(word));
  const lists = newest(all?.cols ?? []).filter((c) => c.name.toLowerCase().includes(word));
  const back = (t: 'tk.card.restore' | 'tk.list.restore', id: string, what: string) => {
    tk().send({ t, id: n(id) });
    say(`นำ${what}กลับแล้ว`);
    tk().loadArchive(n(b.id));
  };
  const gone = (t: 'tk.card.del' | 'tk.list.del', id: string) => {
    setAsk('');
    tk().send({ t, id: n(id) });
    tk().loadArchive(n(b.id));
  };
  const tools = (key: string, may: boolean, name: string, restore: () => void) => (
    <>
      {canEdit(b) && !b.closed && (
        <button type="button" class="btn sm" aria-label={`นำ ${name} กลับ`} onClick={restore}>
          <Icon name="restart" /> นำกลับ
        </button>
      )}
      {may && !b.closed && (
        <button
          type="button"
          class="tk-ib tkt-ib danger"
          aria-label={`ลบ ${name} ถาวร`}
          title="ลบถาวร"
          onClick={() => setAsk(key)}
        >
          <Icon name="trash" />
        </button>
      )}
    </>
  );
  const cardRow = (c: Card) =>
    ask === `k${c.id}` ? (
      <Ask
        text={`ลบการ์ด “${c.title}” ถาวร? กู้คืนไม่ได้`}
        yes="ลบถาวร"
        onNo={() => setAsk('')}
        onYes={() => gone('tk.card.del', c.id)}
      />
    ) : (
      <>
        <span class="tkt-said">
          <b>{c.title}</b>
          <small>
            {c.done && 'เสร็จแล้ว · '}
            {colName(b, c.col) || 'คอลัมน์ที่ถูกเก็บ'} · เก็บเมื่อ {fmtTs(c.archivedAt ?? 0)}
          </small>
          {c.lbs.length > 0 && (
            <span class="tkt-lbs">
              {c.lbs.map((id) => {
                const l = labelOf(b, id);
                return l && <Lb key={id} name={l.name} color={l.color} />;
              })}
            </span>
          )}
        </span>
        {tools(`k${c.id}`, canDelete(b, c), c.title, () => back('tk.card.restore', c.id, 'การ์ด'))}
      </>
    );
  const listRow = (c: Col) =>
    ask === `c${c.id}` ? (
      <Ask
        text={`ลบคอลัมน์ “${c.name}” กับการ์ดในนั้นถาวร? กู้คืนไม่ได้`}
        yes="ลบถาวร"
        onNo={() => setAsk('')}
        onYes={() => gone('tk.list.del', c.id)}
      />
    ) : (
      <>
        <span class="tkt-said">
          <b>{c.name}</b>
          <small>เก็บเมื่อ {fmtTs(c.archivedAt ?? 0)}</small>
        </span>
        {tools(`c${c.id}`, canAdmin(b), c.name, () => back('tk.list.restore', c.id, 'คอลัมน์พร้อมการ์ด'))}
      </>
    );
  const rows = tab === 'cards' ? cards : lists;
  return (
    <Tool title="คลังของบอร์ด" sub={b.name} icon="pack">
      <div class="tkt-line tkt-top">
        <Seg
          label="ในคลัง"
          value={tab}
          options={[
            ['cards', `การ์ด${all ? ` ${all.cards.length}` : ''}`],
            ['lists', `คอลัมน์${all ? ` ${all.cols.length}` : ''}`],
          ]}
          onPick={(v) => {
            setTab(v);
            setAsk('');
            setShow(PAGE);
          }}
        />
        <label class="tk-search">
          <Icon name="search" />
          <input
            data-initial-focus
            type="search"
            placeholder="ค้นหาในคลัง"
            aria-label="ค้นหาในคลัง"
            value={q}
            onInput={(e) => setQ(e.currentTarget.value)}
          />
        </label>
      </div>
      {!all ? (
        <p class="tk-empty">กำลังเปิดคลัง…</p>
      ) : rows.length ? (
        <ul class="tkt-rows">
          {tab === 'cards'
            ? cards.slice(0, show).map((c) => <li key={c.id}>{cardRow(c)}</li>)
            : lists.slice(0, show).map((c) => <li key={c.id}>{listRow(c)}</li>)}
        </ul>
      ) : (
        <Empty icon="pack">
          {word ? 'ไม่พบชื่อนี้ในคลัง' : tab === 'cards' ? 'ยังไม่มีการ์ดในคลัง การ์ดที่เก็บจะมาอยู่ที่นี่' : 'ยังไม่มีคอลัมน์ในคลัง'}
        </Empty>
      )}
      {rows.length > show && (
        <button type="button" class="btn sm tkt-more" onClick={() => setShow(show + PAGE)}>
          ดูอีก {Math.min(PAGE, rows.length - show)} จาก {rows.length - show}
        </button>
      )}
    </Tool>
  );
}
