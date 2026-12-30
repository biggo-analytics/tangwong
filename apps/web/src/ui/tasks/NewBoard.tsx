import { TK_KITS, type TkKit } from '@tangwong/protocol';
import { TK_KIT_INFO } from '@tangwong/protocol/task-logic';
import { useState } from 'preact/hooks';
import { Icon } from '../common';
import '../../styles/task-new.css';
import { type Board, boards, ME, nameOf, people, projects, tk } from './data';
import { Av, Check, PickList, Sheet, ui } from './parts';
import { Scene } from './Scene';

/** A tiny board: its columns over its view, each with a few cards. */
function Preview({ lists, color, seed }: { lists: number; color: string; seed: string }) {
  return (
    <span class="tk-kitp" aria-hidden="true">
      <Scene color={color} seed={seed} px={2} />
      {Array.from({ length: Math.min(Math.max(lists, 1), 6) }, (_, i) => (
        <i key={i} style={{ '--n': lists ? [3, 2, 3, 1, 2, 1][i] : 0 }} />
      ))}
    </span>
  );
}

/** Make a board: from a ready-made one (a sprint board unless something else is picked) or from a board of the house. */
export function NewBoard({ project: start }: { project?: number | undefined }) {
  const [name, setName] = useState('');
  const [from, setFrom] = useState<TkKit | `b${string}`>('agile');
  const [vis, setVis] = useState<Board['vis']>('members');
  const [members, setMembers] = useState<string[]>([]);
  const [project, setProject] = useState(start ? String(start) : '');
  const close = () => (ui.dialog.value = null);
  const mine = boards.value.filter((x) => x.role !== null && !x.closed);
  const own = mine.filter((x) => x.tpl);
  const rest = mine.filter((x) => !x.tpl);
  const copy = from.startsWith('b') && from !== 'bugs' && from !== 'blank' ? from.slice(1) : null;
  const make = (e: Event) => {
    e.preventDefault();
    const title = name.trim();
    if (!title) return;
    const at = project ? Number(project) : undefined;
    if (copy) tk().copyBoard(Number(copy), title, false, at);
    else tk().addBoard(title, { kit: from as TkKit, vis, members, ...(at ? { project: at } : {}) });
    close();
  };
  const option = (key: TkKit | `b${string}`, title: string, about: string, color: string, lists: number) => (
    <label key={key} class="tk-kit">
      <input type="radio" name="tk-kit" checked={from === key} onChange={() => setFrom(key)} />
      <Preview lists={lists} color={color} seed={key.replace(/^b(?=\d)/, '')} />
      <span class="tk-kitt">
        <b>
          {title}
          {key === 'agile' && <em>แนะนำ</em>}
        </b>
        <small>{about}</small>
      </span>
    </label>
  );
  return (
    <Sheet
      title="สร้างบอร์ดใหม่"
      sub="เลือกแบบที่ใกล้เคียง แล้วปรับได้ทุกอย่าง"
      icon="kanban"
      size="md"
      onClose={close}
      foot={
        <>
          <button type="button" class="btn" onClick={close}>
            ยกเลิก
          </button>
          <button type="submit" form="tk-new" class="btn primary" disabled={!name.trim()}>
            สร้าง
          </button>
        </>
      }
    >
      <form id="tk-new" class="tk-newb" onSubmit={make}>
        <label class="tk-field">
          ชื่อบอร์ด
          <input
            class="tk-in"
            data-initial-focus
            maxLength={100}
            placeholder="เช่น เว็บใหม่ของทีม"
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
          />
        </label>
        <fieldset class="tk-kits">
          <legend>เริ่มจาก</legend>
          {TK_KITS.map((k) => {
            const i = TK_KIT_INFO[k];
            return option(k, i.name, i.about, i.color, i.lists.length);
          })}
          {own.map((x) => option(`b${x.id}`, x.name, 'เทมเพลตของบ้านนี้', x.color, 4))}
        </fieldset>
        {rest.length > 0 && (
          <label class="tk-field">
            หรือใช้โครงของบอร์ดที่มีอยู่
            <select
              class="tk-in"
              value={rest.some((x) => x.id === copy) ? (copy as string) : ''}
              onChange={(e) => setFrom(e.currentTarget.value ? `b${e.currentTarget.value}` : 'agile')}
            >
              <option value="">ไม่ใช้</option>
              {rest.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {projects.value.some((p) => !p.closed) && (
          <label class="tk-field">
            โปรเจกต์
            <select class="tk-in" value={project} onChange={(e) => setProject(e.currentTarget.value)}>
              <option value="">ไม่อยู่ในโปรเจกต์</option>
              {projects.value
                .filter((p) => !p.closed)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
        )}
        {copy ? (
          <p class="tk-hint">คัดลอกคอลัมน์ ป้าย ฟิลด์ คำสั่งอัตโนมัติ และการ์ดเทมเพลต เชิญคนเข้าบอร์ดได้หลังสร้าง</p>
        ) : (
          <>
            <Check
              label="ให้ทุกคนในบ้านเห็นบอร์ดนี้ (แก้ได้เฉพาะคนในบอร์ด)"
              on={vis === 'house'}
              set={(v) => setVis(v ? 'house' : 'members')}
            />
            <details class="tk-more">
              <summary>
                <Icon name="userplus" /> ชวนคนเข้าบอร์ด{members.length ? ` · ${members.length} คน` : ''}
              </summary>
              <PickList
                items={people().filter((m) => m !== ME)}
                label={(m) => nameOf(m)}
                on={(m) => members.includes(m)}
                lead={(m) => <Av name={m} />}
                placeholder="ค้นหาคนในบ้าน"
                onPick={(m) => setMembers(members.includes(m) ? members.filter((x) => x !== m) : [...members, m])}
              />
            </details>
          </>
        )}
      </form>
    </Sheet>
  );
}
