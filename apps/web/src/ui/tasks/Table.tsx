import { useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  type Board,
  type Card,
  canEdit,
  colColor,
  dueState,
  type Filter,
  isLocked,
  labelsOf,
  mayEditCard,
  memberIds,
  nameOf,
  placeCard,
  shown,
  tk,
} from './data';
import { Av, Avs, Check, Drop, Inline, Lb, ui } from './parts';
import { FieldInput, valueText } from './values';

const n = (id: string) => Number(id);
type SortKey = 'title' | 'col' | 'due' | 'created' | 'pts' | 'who';

/** The table view: a row per card, every cell edited in place; sort by a header, the same filter applies. */
export function TableView({ b, f }: { b: Board; f: Filter }) {
  const edit = canEdit(b);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'col', dir: 1 });
  const place = new Map(b.cols.map((c, i) => [c.id, i]));
  const worth = (k: Card): string | number => {
    switch (sort.key) {
      case 'title':
        return k.title;
      case 'col':
        return place.get(k.col) ?? 999;
      case 'due':
        return k.due ? `${k.due} ${k.dueTime ?? '99'}` : '9999';
      case 'pts':
        return k.pts ?? -1;
      case 'who':
        return k.who[0] ? nameOf(k.who[0]) : '\uffff';
      default:
        return k.createdAt;
    }
  };
  const rows = b.cards
    .filter((k) => !isLocked(k) && shown(b, k, f))
    .map((k) => [worth(k), k] as const)
    .sort(([x], [y]) => (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'th')) * sort.dir)
    .map(([, k]) => k);
  const th = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => setSort({ key, dir: sort.key === key && sort.dir === 1 ? -1 : 1 })}>
        {label} {sort.key === key ? (sort.dir === 1 ? '▲' : '▼') : ''}
      </button>
    </th>
  );
  const sprints = b.sprints.filter((s) => s.state !== 'done');
  return (
    <div class="tk-table-w">
      <table class="tk-table">
        <thead>
          <tr>
            <th aria-label="เสร็จ" />
            {th('title', 'การ์ด')}
            {th('col', 'คอลัมน์')}
            {th('who', 'คน')}
            <th>ป้าย</th>
            {th('due', 'ครบกำหนด')}
            {b.agile && th('pts', 'แต้ม')}
            {b.agile && <th>Sprint</th>}
            {b.fields.map((fl) => (
              <th key={fl.id}>{fl.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => {
            // of a mirror only its place, its days and its tick are changed from here
            const own = edit && !k.mirror;
            const labels = labelsOf(b, k);
            const names = labels.length > 0 && (
              <span class="tk-lbs">
                {labels.map((l) => (
                  <Lb key={l.id} name={l.name} color={l.color} />
                ))}
              </span>
            );
            const none = <span class="tk-faint">—</span>;
            const people = k.who.length > 0 && <Avs names={k.who} max={4} />;
            return (
              <tr key={k.id} class={k.done ? 'isdone' : ''}>
                <td>
                  <button
                    type="button"
                    class={`tk-cbx${k.done ? ' on' : ''}`}
                    aria-label={k.done ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จ'}
                    disabled={!mayEditCard(b, k)}
                    onClick={() => tk().editCard(n(k.id), { done: !k.done })}
                  >
                    {k.done && <Icon name="check" />}
                  </button>
                </td>
                <td class="tk-tname">
                  <div>
                    {k.mirror && <Icon name="mirror" />}
                    {own ? (
                      <Inline id={`row:${k.id}`} value={k.title} onSave={(v) => tk().editCard(n(k.id), { title: v })} />
                    ) : (
                      <span>{k.title}</span>
                    )}
                    <button type="button" class="tk-lnk" onClick={() => (ui.open.value = k.id)}>
                      เปิด
                    </button>
                  </div>
                </td>
                <td>
                  <span class="tk-tcol" style={{ '--tkc': colColor(b.cols.find((c) => c.id === k.col)) }}>
                    <i class="tk-stage" />
                    <select
                      class="tk-in sm"
                      aria-label="คอลัมน์"
                      value={k.col}
                      disabled={!edit}
                      onChange={(e) => placeCard(b, k.id, e.currentTarget.value, null, true)}
                    >
                      {b.cols.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </span>
                </td>
                <td>
                  {k.mirror ? (
                    people || none
                  ) : (
                    <Drop title="เลือกคน" label={people || <span class="tk-faint">+ คน</span>}>
                      {memberIds(b).map((m) => (
                        <Check
                          key={m}
                          label={
                            <>
                              <Av name={m} size="sm" /> {nameOf(m)}
                            </>
                          }
                          on={k.who.includes(m)}
                          set={(v) => tk().editCard(n(k.id), { who: v ? [...k.who, m] : k.who.filter((w) => w !== m) })}
                        />
                      ))}
                    </Drop>
                  )}
                </td>
                <td>
                  {k.mirror ? (
                    names || none
                  ) : (
                    <Drop title="เลือกป้าย" label={names || <span class="tk-faint">+ ป้าย</span>}>
                      {b.labels.map((l) => (
                        <Check
                          key={l.id}
                          label={<Lb name={l.name} color={l.color} />}
                          on={k.lbs.includes(l.id)}
                          set={(v) =>
                            tk().editCard(n(k.id), {
                              lbs: (v ? [...k.lbs, l.id] : k.lbs.filter((x) => x !== l.id)).map(Number),
                            })
                          }
                        />
                      ))}
                    </Drop>
                  )}
                </td>
                <td>
                  <input
                    class={`tk-in sm due ${k.due ? dueState(k) : 'none'}`}
                    type="date"
                    aria-label="วันครบกำหนด"
                    value={k.due}
                    disabled={!mayEditCard(b, k)}
                    onChange={(e) => tk().editCard(n(k.id), { due: e.currentTarget.value })}
                  />
                </td>
                {b.agile && k.mirror && <td colSpan={2}>{none}</td>}
                {b.agile && !k.mirror && (
                  <td>
                    <input
                      key={`${k.id}:${k.pts}`}
                      class="tk-in sm num"
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      aria-label="แต้ม"
                      defaultValue={k.pts ?? ''}
                      disabled={!edit}
                      onBlur={(e) => {
                        const v = e.currentTarget.value.trim();
                        const pts = v === '' ? null : Math.min(Math.max(Number(v) || 0, 0), 100);
                        if (pts !== (k.pts ?? null)) tk().editCard(n(k.id), { pts });
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    />
                  </td>
                )}
                {b.agile && !k.mirror && (
                  <td>
                    <select
                      class="tk-in sm"
                      aria-label="Sprint"
                      value={k.sprint ?? ''}
                      disabled={!edit}
                      onChange={(e) =>
                        tk().editCard(n(k.id), { sprint: e.currentTarget.value ? n(e.currentTarget.value) : null })
                      }
                    >
                      <option value="">—</option>
                      {(sprints.some((s) => s.id === k.sprint) || k.sprint === undefined
                        ? sprints
                        : [...sprints, ...b.sprints.filter((s) => s.id === k.sprint)]
                      ).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </td>
                )}
                {b.fields.map((fl) => (
                  <td key={fl.id}>
                    {k.mirror ? valueText(fl, k) || none : <FieldInput f={fl} k={k} disabled={!edit} />}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && <p class="tk-empty">{b.cards.length ? 'ไม่มีการ์ดที่ตรงตัวกรอง' : 'บอร์ดนี้ยังไม่มีการ์ด'}</p>}
    </div>
  );
}
