import {
  TK_MAX_BOARDS,
  TK_MAX_BOARDS_PER_PERSON,
  TK_MAX_CARDS_ACTIVE,
  TK_MAX_LISTS,
  TK_NAME_MAX,
} from '@tangwong/protocol';
import { stageOf } from '@tangwong/protocol/task-logic';
import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { ApiError, api, errorText } from '../../../lib/api';
import { Icon } from '../../common';
import { type Board, fmt, houseId, isLocked, labelsOf, nameOf, projects, roster, tk } from '../data';
import { SwitchRow, say } from '../parts';
import { close, Named, n, Part, Pick, Seg, Switches, Tool } from './kit';
import { type Choice, matchPeople, type Plan, readBoard, rulesFor, textOf, toImport } from './read';

/* A board as a file, and a file as a new board. The file is read here, on this device: only what the board needs is sent. */

/** The most the server takes for one board. */
const SEND_MAX = 6 * 1024 * 1024;
/** A file larger than this is no board; reading it would only freeze the page. */
const FILE_MAX = 80 * 1024 * 1024;
const thai = (x: number) => x.toLocaleString('th-TH');
const WHY: Record<string, string> = {
  tk_boards_full: `คุณสร้างบอร์ดครบ ${TK_MAX_BOARDS_PER_PERSON} บอร์ด หรือบ้านนี้มีครบ ${TK_MAX_BOARDS} บอร์ดแล้ว ปิดหรือลบบอร์ดที่ไม่ใช้ก่อน`,
  tk_limit: 'การ์ดในบ้านนี้เต็มแล้ว ลบบอร์ดเก่าหรือการ์ดในคลังก่อน',
  board_too_large: 'บอร์ดนี้ใหญ่เกินไป ลองไม่เอาความคิดเห็นหรือของในคลังมา',
  bad_board: 'มีบางอย่างในไฟล์นี้ที่ตั้งวงรับไม่ได้',
};

export function InOut({ b }: { b: Board | undefined }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [prints, setPrints] = useState(0);
  useEffect(() => {
    if (prints) window.print();
  }, [prints]);
  const open = async (file: File | undefined) => {
    if (!file || busy) return;
    setError('');
    setBusy(true);
    const got =
      file.size > FILE_MAX
        ? null
        : await file
            .arrayBuffer()
            .then((x) => readBoard(textOf(x), file.name))
            .catch(() => null);
    setBusy(false);
    if (got) setPlan(got);
    else setError(`อ่าน “${file.name}” ไม่ได้ ใช้ไฟล์ JSON ที่ส่งออกจาก Trello หรือตั้งวง หรือไฟล์ CSV`);
  };
  // a file may land anywhere while this window is open: the browser would show it in the place of the page
  useEffect(() => {
    const drag = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files') || (e.type === 'dragleave' && e.relatedTarget)) return;
      e.preventDefault();
      if (plan) return;
      setOver(e.type === 'dragover');
      if (e.type === 'drop') open(e.dataTransfer.files[0]);
    };
    const kinds = ['dragover', 'dragleave', 'drop'] as const;
    for (const k of kinds) addEventListener(k, drag);
    return () => {
      for (const k of kinds) removeEventListener(k, drag);
    };
  });
  if (plan) return <Preview plan={plan} onBack={() => setPlan(null)} />;
  const way = (icon: string, title: string, about: string, go: ComponentChildren) => (
    <li>
      <span class="tkt-tile">
        <Icon name={icon} />
      </span>
      <span class="tkt-said">
        <b>{title}</b>
        <small>{about}</small>
      </span>
      {go}
    </li>
  );
  const file = (format: 'csv' | 'json') => (
    <a
      class="btn sm"
      href={api.boardExportUrl(houseId(), n(b!.id), format)}
      download
      aria-label={`ดาวน์โหลด ${format.toUpperCase()}`}
    >
      <Icon name="download" /> ดาวน์โหลด
    </a>
  );
  return (
    <Tool title={b ? 'นำเข้า ส่งออก และพิมพ์' : 'นำเข้าบอร์ด'} sub={b?.name ?? 'จาก Trello ตั้งวง หรือตาราง'} icon="swap">
      {b && (
        <Part title="ส่งออกบอร์ดนี้">
          <ul class="tkt-rows">
            {way('list', 'ตาราง (CSV)', 'การ์ดละแถว เปิดใน Excel หรือ Google Sheets', file('csv'))}
            {way('pack', 'ไฟล์สำรอง (JSON)', 'ทั้งบอร์ด นำเข้ากลับเป็นบอร์ดใหม่ได้ ไม่รวมไฟล์แนบ', file('json'))}
            {way(
              'note',
              'พิมพ์หรือบันทึกเป็น PDF',
              'รายการการ์ดแยกตามคอลัมน์',
              <button type="button" class="btn sm" onClick={() => setPrints(prints + 1)}>
                <Icon name="eye" /> พิมพ์
              </button>,
            )}
          </ul>
        </Part>
      )}
      <Part title={b ? 'นำเข้าเป็นบอร์ดใหม่' : 'เลือกไฟล์'}>
        <label class={`tkt-drop${over ? ' over' : ''}`}>
          <input
            type="file"
            class="sr-only"
            accept=".json,.csv,.tsv,.txt,application/json,text/csv"
            disabled={busy}
            onChange={(e) => {
              open(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
          <Icon name="folder" />
          <b>
            {busy ? (
              'กำลังอ่านไฟล์…'
            ) : (
              <>
                เลือกไฟล์<span> หรือลากมาวางที่นี่</span>
              </>
            )}
          </b>
          <small>JSON จาก Trello หรือตั้งวง หรือตาราง CSV</small>
        </label>
        {error && (
          <p class="tkt-bad" role="alert">
            {error}
          </p>
        )}
        <details class="tkt-how">
          <summary>เอาไฟล์ออกจาก Trello ยังไง</summary>
          <ol>
            <li>เปิดบอร์ดใน Trello บนคอมพิวเตอร์ แล้วเปิดเมนูของบอร์ดมุมขวาบน</li>
            <li>เลือก Print, export, and share แล้วเลือก Export as JSON</li>
            <li>บันทึกไฟล์นั้นไว้ แล้วเลือกที่นี่</li>
          </ol>
          <p>ไฟล์ถูกอ่านในเครื่องของคุณ ตั้งวงไม่ได้ขอบัญชี Trello และคุณได้ดูก่อนสร้างบอร์ด</p>
        </details>
      </Part>
      {b && prints > 0 && createPortal(<Paper b={b} />, document.body)}
    </Tool>
  );
}

function Preview({ plan, onBack }: { plan: Plan; onBack: () => void }) {
  const people = roster.value;
  const [o, setO] = useState<Choice>(() => ({
    name: plan.name,
    vis: 'members',
    who: matchPeople(plan.people, people),
    archived: false,
    comments: true,
    finish: true,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (v: Partial<Choice>) => setO({ ...o, ...v });
  const out = useMemo(() => toImport(plan, o), [plan, o]);
  const { lost: rulesLost, less: rulesLess } = useMemo(() => rulesFor(plan, o), [plan, o]);
  const noRoom = plan.over?.cards.filter((c) => o.archived || !c.arch) ?? [];
  const sum = (f: (c: (typeof out.cards)[number]) => number) => out.cards.reduce((s, c) => s + f(c), 0);
  const old = plan.lists.filter((l) => l.arch).length;
  const stored = plan.cards.filter((c) => c.arch || plan.lists[c.list - 1]?.arch).length;
  const said = plan.cards.reduce((s, c) => s + (c.comments?.length ?? 0), 0);
  const doneIn = out.lists.flatMap((l, i) => (stageOf(l) === 'done' ? [i + 1] : []));
  const willFinish = out.cards.filter((c) => !c.done && !c.tpl && doneIn.includes(c.list)).length;
  const lost = plan.people.filter((p) => !o.who[p]).length;
  const live = out.cards.filter((c) => !c.arch && !c.tpl).length;
  const over = live > TK_MAX_CARDS_ACTIVE;
  const facts: [number, string][] = [
    [out.lists.length, 'คอลัมน์'],
    [out.cards.length, 'การ์ด'],
    [plan.labels.length, 'ป้าย'],
    [sum((c) => ('checks' in c ? (c.checks as unknown[]).length : 0)), 'เช็กลิสต์'],
    [sum((c) => ('comments' in c ? (c.comments as unknown[]).length : 0)), 'ความคิดเห็น'],
    [plan.fields.length, 'ฟิลด์'],
    [plan.sprints.length, 'Sprint'],
    ['rules' in out ? (out.rules as unknown[]).length : 0, 'คำสั่งอัตโนมัติ'],
  ];
  const notes = [
    noRoom.length > 0 &&
      `บอร์ดหนึ่งมีได้ ${TK_MAX_LISTS} คอลัมน์ การ์ด ${thai(noRoom.length)} ใบจากอีก ${thai(new Set(noRoom.map((c) => c.list)).size)} คอลัมน์จะไปรวมอยู่ใน “${plan.over!.into}”`,
    rulesLost > 0 && `คำสั่งอัตโนมัติ ${thai(rulesLost)} ข้อไม่ได้มาด้วย เพราะใช้คอลัมน์หรือคนที่ไม่ได้เอามา`,
    rulesLess > 0 && `คำสั่งอัตโนมัติ ${thai(rulesLess)} ข้อจะทำได้ไม่ครบเหมือนเดิม เพราะบางส่วนใช้คอลัมน์หรือคนที่ไม่ได้เอามา`,
    plan.files > 0 &&
      (plan.from === 'trello'
        ? `ไฟล์แนบ ${thai(plan.files)} ไฟล์ไม่ได้มาด้วย การ์ดมีลิงก์ไปไฟล์ใน Trello แทน`
        : `ไฟล์แนบ ${thai(plan.files)} ไฟล์ไม่ได้มาด้วย`),
    plan.cut > 0 && `ข้อความ ${thai(plan.cut)} แห่งยาวเกินไป จะถูกตัดให้สั้นลง`,
    plan.old && 'Trello ใส่ในไฟล์แค่กิจกรรมล่าสุด 1,000 อย่าง ความคิดเห็นเก่ากว่านั้นจึงไม่มีมา',
    o.comments && said > 0 && 'ความคิดเห็นจะเป็นชื่อคุณ โดยมีชื่อคนเขียนเดิมกับวันที่อยู่ในข้อความ',
    lost > 0 && `การ์ดของ ${thai(lost)} คนที่ไม่ได้เลือกจะไม่มีคนรับผิดชอบ`,
  ].filter((x) => x !== false);
  const make = async () => {
    const body = JSON.stringify(out);
    if (new Blob([body]).size > SEND_MAX) return setError(WHY.board_too_large!);
    setBusy(true);
    setError('');
    try {
      const id = await api.importBoard(houseId(), body);
      close();
      tk().created.value = id;
      say(`นำเข้า “${out.name}” แล้ว`);
    } catch (e) {
      setBusy(false);
      setError((e instanceof ApiError && WHY[e.code]) || errorText(e));
    }
  };
  return (
    <Tool
      title="ดูก่อนนำเข้า"
      sub={{ trello: 'จาก Trello', tangwong: 'จากไฟล์ของตั้งวง', csv: 'จากตาราง CSV' }[plan.from]}
      icon="swap"
      size="md"
      back={busy ? undefined : onBack}
      foot={
        <>
          {(over || error) && (
            <p class="tkt-bad tkt-why" role="alert">
              {over ? `บอร์ดหนึ่งมีการ์ดได้ไม่เกิน ${thai(TK_MAX_CARDS_ACTIVE)} ใบ ไฟล์นี้มี ${thai(live)} ใบ` : error}
            </p>
          )}
          <button type="button" class="btn" disabled={busy} onClick={onBack}>
            เลือกไฟล์อื่น
          </button>
          <button type="button" class="btn primary" disabled={busy || over || !o.name.trim()} onClick={make}>
            {busy ? 'กำลังสร้างบอร์ด…' : `สร้างบอร์ด ${thai(out.cards.length)} การ์ด`}
          </button>
        </>
      }
    >
      <ul class="tkt-facts">
        {facts.map(([count, label]) =>
          count ? (
            <li key={label}>
              <b>{thai(count)}</b> {label}
            </li>
          ) : null,
        )}
      </ul>
      <ol class="tkt-lanes" aria-label="คอลัมน์ในบอร์ดใหม่">
        {out.lists.map((l, i) => (
          // two columns may have one name: their place is what they are
          <li key={i}>
            <span>{l.name}</span>
            <em>{thai(out.cards.filter((c) => c.list === i + 1).length)}</em>
          </li>
        ))}
      </ol>
      <div class="tkt-two">
        <Named label="ชื่อบอร์ด">
          <input
            class="tk-in"
            maxLength={TK_NAME_MAX}
            value={o.name}
            onInput={(e) => set({ name: e.currentTarget.value })}
          />
        </Named>
        {projects.value.some((p) => !p.closed) && (
          <div class="tk-field">
            โปรเจกต์
            <Pick
              label="โปรเจกต์"
              value={o.project ? String(o.project) : ''}
              options={[
                { v: '', t: 'ไม่อยู่ในโปรเจกต์' },
                ...projects.value.filter((p) => !p.closed).map((p) => ({ v: String(p.id), t: p.name })),
              ]}
              onPick={(v) => {
                const { project: _, ...rest } = o;
                setO(v ? { ...rest, project: Number(v) } : rest);
              }}
            />
          </div>
        )}
      </div>
      <Seg
        label="ใครเห็นบอร์ดนี้"
        value={o.vis}
        options={[
          ['members', 'เฉพาะคนในบอร์ด'],
          ['house', 'ทุกคนในบ้านเห็น'],
        ]}
        onPick={(vis) => set({ vis })}
      />
      <Switches label="เอาอะไรมาบ้าง">
        {(stored > 0 || old > 0) && (
          <SwitchRow
            icon="pack"
            label="เอาของในคลังมาด้วย"
            sub={`การ์ด ${thai(stored)} ใบ คอลัมน์ ${thai(old)} อัน`}
            on={o.archived}
            onChange={(archived) => set({ archived })}
          />
        )}
        {said > 0 && (
          <SwitchRow
            icon="chat"
            label="เอาความคิดเห็นมาด้วย"
            sub={`${thai(said)} ข้อความ`}
            on={o.comments}
            onChange={(comments) => set({ comments })}
          />
        )}
        {(willFinish > 0 || !o.finish) && plan.from !== 'tangwong' && (
          <SwitchRow
            icon="check"
            label="การ์ดในคอลัมน์งานเสร็จถือว่าเสร็จแล้ว"
            sub={
              o.finish
                ? `จะติ๊กเสร็จให้ ${thai(willFinish)} ใบใน ${doneIn.map((i) => out.lists[i - 1]!.name).join(', ')}`
                : 'การ์ดเหล่านั้นจะยังนับว่าค้างอยู่'
            }
            on={o.finish}
            onChange={(finish) => set({ finish })}
          />
        )}
      </Switches>
      {plan.people.length > 0 && (
        <Part title="ใครเป็นใครในบ้านนี้">
          <p class="tk-hint">คนที่เลือกจะเข้าบอร์ดใหม่ และการ์ดของเขายังเป็นของเขา</p>
          <ul class="tkt-match">
            {plan.people.map((p) => (
              <li key={p}>
                <span>{p}</span>
                <i aria-hidden="true">→</i>
                <Pick
                  label={`${p} คือใครในบ้าน`}
                  value={o.who[p] ?? ''}
                  options={[{ v: '', t: 'ไม่ใส่คน' }, ...people.map((m) => ({ v: m.uid, t: m.name }))]}
                  onPick={(uid) => set({ who: { ...o.who, [p]: uid } })}
                />
              </li>
            ))}
          </ul>
        </Part>
      )}
      {notes.length > 0 && (
        <ul class="tkt-notes">
          {notes.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
    </Tool>
  );
}

/** The board on paper: every column with its cards, what a printed page can say. Only printing shows it. */
function Paper({ b }: { b: Board }) {
  // a board knows the cards of its archived columns too
  const cards = b.cards.filter((x) => !isLocked(x) && b.cols.some((c) => c.id === x.col));
  return (
    <article class="tkt-print">
      <h1>{b.name}</h1>
      {b.desc && <p>{b.desc}</p>}
      <p>
        {cards.length} การ์ด เสร็จแล้ว {cards.filter((c) => c.done).length} · พิมพ์เมื่อ{' '}
        {new Date().toLocaleDateString('th-TH', { dateStyle: 'long' })}
      </p>
      {b.cols.map((c) => {
        const mine = cards.filter((x) => x.col === c.id);
        return (
          <section key={c.id}>
            <h2>
              {c.name} ({mine.length})
            </h2>
            <ul>
              {mine.map((k) => (
                <li key={k.id}>
                  <i>{k.done ? '☑' : '☐'}</i>
                  <span>
                    {k.title}
                    <small>
                      {[
                        labelsOf(b, k)
                          .flatMap((l) => l.name || [])
                          .join(', '),
                        k.who.map(nameOf).join(', '),
                        k.due && `ครบ ${fmt(k.due)}${k.dueTime ? ` ${k.dueTime}` : ''}`,
                        k.pts !== undefined && `${k.pts} แต้ม`,
                        k.ckN && k.ckN[1] > 0 && `เช็กลิสต์ ${k.ckN[0]}/${k.ckN[1]}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </article>
  );
}
