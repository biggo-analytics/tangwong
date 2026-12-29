import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../common';
import {
  type Board,
  type Card,
  canAdmin,
  canDelete,
  canEdit,
  colName,
  type Field,
  fmtTs,
  isAdmin,
  isMember,
  ME,
  nameOf,
  people,
  tk,
} from './data';
import { NewBoard } from './NewBoard';
import { Av, Check, PickList, Sheet, say, ui } from './parts';

/* The boards' tools: what is opened now and then, so it is loaded then and not with the boards. */

const n = (id: string) => Number(id);

function FieldEditor({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const admin = canAdmin(b);
  const edit = (f: Field, p: Record<string, unknown>) => tk().send({ t: 'tk.field.edit', id: n(f.id), ...p });
  const TYPES = { text: 'ข้อความ', number: 'ตัวเลข', date: 'วันที่', check: 'ช่องติ๊ก', drop: 'ตัวเลือก' } as const;
  return (
    <Sheet
      title="ฟิลด์ของบอร์ด"
      sub={b.name}
      icon="sliders"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      {b.fields.map((f) => (
        <div key={f.id} class="tk-fedrow">
          <input
            class="tk-in"
            aria-label="ชื่อฟิลด์"
            defaultValue={f.name}
            disabled={!admin}
            onBlur={(e) => {
              const name = e.currentTarget.value.trim();
              if (name && name !== f.name) edit(f, { name });
            }}
          />
          <span class="tk-faint">{TYPES[f.type]}</span>
          {f.type === 'drop' && (
            <input
              class="tk-in"
              aria-label="ตัวเลือก คั่นด้วยจุลภาค"
              placeholder="ตัวเลือก คั่นด้วย ,"
              defaultValue={f.opts.join(', ')}
              disabled={!admin}
              onBlur={(e) => {
                const opts = e.currentTarget.value
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean);
                if (opts.join() !== f.opts.join()) edit(f, { opts });
              }}
            />
          )}
          <Check label="โชว์หน้าการ์ด" on={f.front} set={(v) => admin && edit(f, { front: v })} />
          {admin && (
            <button type="button" class="tk-lnk" onClick={() => tk().send({ t: 'tk.field.del', id: n(f.id) })}>
              ลบ
            </button>
          )}
        </div>
      ))}
      {admin ? (
        <div class="tk-row">
          <select class="tk-in sm" id="tk-newtype" aria-label="ชนิดฟิลด์ใหม่">
            {Object.entries(TYPES).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              const type = (document.getElementById('tk-newtype') as HTMLSelectElement | null)?.value ?? 'text';
              tk().send({ t: 'tk.field.add', board: n(b.id), name: 'ฟิลด์ใหม่', type });
            }}
          >
            + เพิ่มฟิลด์
          </button>
        </div>
      ) : (
        <p class="tk-hint">เฉพาะผู้ดูแลบอร์ดเพิ่มหรือแก้ฟิลด์ได้</p>
      )}
      <p class="tk-hint">
        ฟิลด์ใช้ได้ทุกการ์ดในบอร์ด กรอกในการ์ดหรือมุมมองตาราง เลือก “โชว์หน้าการ์ด” เพื่อแสดงในคอลัมน์ สร้างแล้วเปลี่ยนชนิดไม่ได้
      </p>
    </Sheet>
  );
}

function ArchiveBox({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const [tab, setTab] = useState<'cards' | 'lists'>('cards');
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState<string | null>(null);
  useEffect(() => {
    tk().loadArchive(n(b.id));
  }, [b.id]);
  const edit = canEdit(b);
  const word = q.trim().toLowerCase();
  const cards = (b.archive?.cards ?? []).filter((c) => c.title.toLowerCase().includes(word));
  const lists = (b.archive?.cols ?? []).filter((c) => c.name.toLowerCase().includes(word));
  const again = () => tk().loadArchive(n(b.id));
  const restoreCard = (k: Card) => {
    tk().send({ t: 'tk.card.restore', id: n(k.id) });
    say(`นำการ์ด “${k.title}” กลับแล้ว`);
    again();
  };
  const deleteCard = (k: Card) => {
    tk().send({ t: 'tk.card.del', id: n(k.id) });
    setAsk(null);
    say('ลบการ์ดถาวรแล้ว');
  };
  const restoreList = (c: Board['cols'][number]) => {
    tk().send({ t: 'tk.list.restore', id: n(c.id) });
    say(`นำคอลัมน์ “${c.name}” กลับพร้อมการ์ดแล้ว`);
    again();
  };
  const deleteList = (c: Board['cols'][number]) => {
    tk().send({ t: 'tk.list.del', id: n(c.id) });
    setAsk(null);
    say('ลบคอลัมน์ถาวรแล้ว');
  };
  return (
    <Sheet
      title="คลังของบอร์ด"
      sub={b.name}
      icon="pack"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      <div class="tk-row tk-between">
        <fieldset class="tk-seg" aria-label="ประเภทในคลัง">
          <button type="button" aria-pressed={tab === 'cards'} onClick={() => setTab('cards')}>
            การ์ด {b.archive ? b.archive.cards.length : ''}
          </button>
          <button type="button" aria-pressed={tab === 'lists'} onClick={() => setTab('lists')}>
            คอลัมน์ {b.archive ? b.archive.cols.length : ''}
          </button>
        </fieldset>
        <label class="tk-search">
          <Icon name="search" />
          <input
            placeholder={tab === 'cards' ? 'ค้นชื่อการ์ดในคลัง' : 'ค้นชื่อคอลัมน์ในคลัง'}
            aria-label="ค้นในคลัง"
            value={q}
            onInput={(e) => setQ(e.currentTarget.value)}
          />
        </label>
      </div>
      {tab === 'cards' &&
        (cards.length ? (
          <div class="tk-plist">
            {cards.map((c) => (
              <div key={c.id} class="tk-pitem tk-arch">
                <span class="tk-t2">
                  <b>{c.title}</b>
                  <small>
                    {b.name} · {colName(b, c.col) || 'คอลัมน์ที่ถูกเก็บ'} · เก็บเมื่อ {fmtTs(c.archivedAt ?? 0)}
                  </small>
                </span>
                {ask === `k${c.id}` ? (
                  <span class="tk-confirm" role="alert">
                    ลบ “{c.title}” ถาวร? กู้คืนไม่ได้
                    <button type="button" class="btn sm danger" onClick={() => deleteCard(c)}>
                      ลบถาวร
                    </button>
                    <button type="button" class="btn sm" onClick={() => setAsk(null)}>
                      ยกเลิก
                    </button>
                  </span>
                ) : (
                  <>
                    {edit && (
                      <button type="button" class="tk-lnk" onClick={() => restoreCard(c)}>
                        นำกลับ
                      </button>
                    )}
                    {canDelete(b, c) && (
                      <button type="button" class="tk-lnk danger" onClick={() => setAsk(`k${c.id}`)}>
                        ลบถาวร
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p class="tk-empty">{q ? 'ไม่พบการ์ดในคลังที่ตรงกับคำค้น' : 'ยังไม่มีการ์ดในคลัง'}</p>
        ))}
      {tab === 'lists' &&
        (lists.length ? (
          <div class="tk-plist">
            {lists.map((c) => (
              <div key={c.id} class="tk-pitem tk-arch">
                <span class="tk-t2">
                  <b>{c.name}</b>
                  <small>
                    {b.name} · เก็บเมื่อ {fmtTs(c.archivedAt ?? 0)}
                  </small>
                </span>
                {ask === `c${c.id}` ? (
                  <span class="tk-confirm" role="alert">
                    ลบคอลัมน์ “{c.name}” กับการ์ดในนั้นถาวร?
                    <button type="button" class="btn sm danger" onClick={() => deleteList(c)}>
                      ลบถาวร
                    </button>
                    <button type="button" class="btn sm" onClick={() => setAsk(null)}>
                      ยกเลิก
                    </button>
                  </span>
                ) : (
                  <>
                    {edit && (
                      <button type="button" class="tk-lnk" onClick={() => restoreList(c)}>
                        นำกลับ
                      </button>
                    )}
                    {canAdmin(b) && (
                      <button type="button" class="tk-lnk danger" onClick={() => setAsk(`c${c.id}`)}>
                        ลบถาวร
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p class="tk-empty">{q ? 'ไม่พบคอลัมน์ในคลังที่ตรงกับคำค้น' : 'ยังไม่มีคอลัมน์ในคลัง'}</p>
        ))}
      <p class="tk-hint">นำของในคลังกลับได้ทุกเมื่อ ลบถาวรได้ที่นี่เท่านั้น ผู้ดูแลบอร์ดลบได้ทั้งการ์ดและคอลัมน์ คนสร้างการ์ดลบการ์ดของตนได้</p>
    </Sheet>
  );
}

function MembersBox({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const admin = canAdmin(b);
  const set = (uid: string, role: 'admin' | 'member' | 'none') =>
    tk().send({ t: 'tk.board.member', board: n(b.id), uid, role });
  return (
    <Sheet
      title="คนในบอร์ด"
      sub={b.name}
      icon="friends"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      <PickList
        items={people()}
        label={(m) => nameOf(m)}
        on={(m) => isMember(b, m)}
        lead={(m) => <Av name={m} />}
        tail={(m) =>
          isMember(b, m) ? (
            admin && m !== ME ? (
              <button type="button" class="tk-lnk" onClick={() => set(m, isAdmin(b, m) ? 'member' : 'admin')}>
                {isAdmin(b, m) ? 'ผู้ดูแลบอร์ด · ทำเป็นสมาชิก' : 'สมาชิก · ทำเป็นผู้ดูแล'}
              </button>
            ) : (
              <small>{isAdmin(b, m) ? 'ผู้ดูแลบอร์ด' : 'สมาชิก'}</small>
            )
          ) : null
        }
        placeholder="ค้นหาคนในบ้าน"
        onPick={(m) => {
          if (!admin || m === ME) return;
          set(m, isMember(b, m) ? 'none' : 'member');
        }}
      />
      <p class="tk-hint">
        {admin ? '' : 'เฉพาะผู้ดูแลบอร์ดเชิญหรือเอาคนออกได้ · '}
        สมาชิกเพิ่ม แก้ไข และย้ายการ์ดได้ ผู้ดูแลบอร์ดแก้ชื่อ จัดการฟิลด์ เชิญคน และลบบอร์ดได้ คนนอกบอร์ดจะเห็นเฉพาะบอร์ดที่เปิดให้ทั้งบ้านดู
      </p>
    </Sheet>
  );
}

function BoardSettings({ b }: { b: Board }) {
  const close = () => (ui.dialog.value = null);
  const admin = canAdmin(b);
  const [ask, setAsk] = useState(false);
  const edit = (p: Record<string, unknown>) => tk().send({ t: 'tk.board.edit', board: n(b.id), ...p });
  return (
    <Sheet
      title="ตั้งค่าบอร์ด"
      sub={b.name}
      icon="cog"
      onClose={close}
      foot={
        <button type="button" class="btn primary" onClick={close}>
          เสร็จ
        </button>
      }
    >
      <div class="tk-row">
        <button type="button" class="btn sm" onClick={() => (ui.dialog.value = { kind: 'fields' })}>
          ฟิลด์ของบอร์ด ({b.fields.length})
        </button>
        <button type="button" class="btn sm" onClick={() => (ui.dialog.value = { kind: 'members' })}>
          คนในบอร์ด ({b.members.length})
        </button>
        <button
          type="button"
          class="btn sm"
          onClick={() => say(`มีเทมเพลตการ์ด ${b.templates.length} ใบ เปิดการ์ดแล้วกด "ทำเป็นเทมเพลต" เพื่อเพิ่ม`)}
        >
          เทมเพลตการ์ด ({b.templates.length})
        </button>
      </div>
      {canEdit(b) && (
        <div class="tk-row">
          <Check
            label="ติดตามบอร์ดนี้ (แจ้งเมื่อมีการ์ดใหม่)"
            on={b.watch}
            set={(v) => tk().send({ t: 'tk.board.watch', board: n(b.id), on: v })}
          />
        </div>
      )}
      {admin && (
        <>
          <label class="tk-field">
            ใครเห็นบอร์ด
            <select class="tk-in" value={b.vis} onChange={(e) => edit({ vis: e.currentTarget.value })}>
              <option value="members">เฉพาะคนในบอร์ด</option>
              <option value="house">ทุกคนในบ้านเห็น แก้ได้เฉพาะคนในบอร์ด</option>
            </select>
          </label>
          <Check label="ใช้บอร์ดนี้เป็นเทมเพลตของบอร์ด" on={b.tpl} set={(v) => edit({ tpl: v })} />
        </>
      )}
      <div class="tk-row">
        <button
          type="button"
          class="btn sm"
          onClick={() => {
            tk().copyBoard(n(b.id), `${b.name} (สำเนา)`, false);
            close();
            ui.board.value = null;
          }}
        >
          ทำสำเนาโครงบอร์ด
        </button>
        {isMember(b, ME) && !admin && (
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              tk().send({ t: 'tk.board.leave', board: n(b.id) });
              close();
              ui.board.value = null;
            }}
          >
            ออกจากบอร์ด
          </button>
        )}
        {admin && !ask && (
          <button type="button" class="btn sm danger" onClick={() => setAsk(true)}>
            ลบบอร์ด
          </button>
        )}
      </div>
      {ask && (
        <div class="tk-confirm" role="alert">
          ลบบอร์ด “{b.name}” พร้อมทุกการ์ดถาวร? กู้คืนไม่ได้
          <button
            type="button"
            class="btn sm danger"
            onClick={() => {
              tk().send({ t: 'tk.board.del', board: n(b.id) });
              close();
              ui.board.value = null;
            }}
          >
            ลบถาวร
          </button>
          <button type="button" class="btn sm" onClick={() => setAsk(false)}>
            ยกเลิก
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** The tool that is open: `b` is the board on screen, or undefined on the list of boards. */
export function TaskTools({ b }: { b: Board | undefined }) {
  const d = ui.dialog.value;
  if (d?.kind === 'new') return <NewBoard project={d.project} />;
  if (!b) return null;
  if (d?.kind === 'members') return <MembersBox b={b} />;
  if (d?.kind === 'archive') return <ArchiveBox b={b} />;
  if (d?.kind === 'fields') return <FieldEditor b={b} />;
  if (d?.kind === 'settings') return <BoardSettings b={b} />;
  return null;
}
