import type { TkProject } from '@tangwong/protocol';
import { TK_KIT_INFO } from '@tangwong/protocol/task-logic';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { Icon } from '../common';
import { type Board, boards, dueState, findBoard, fmt, projects, tk, useRev } from './data';
import { ui } from './parts';
import { Scene } from './Scene';
import { find, SearchBox } from './Search';

/* The first screen: every board I can see, the starred ones first, then by project. */

/** The star of a board: mine alone, it brings the board to the top of the list. */
export function Star({ b }: { b: Board }) {
  return (
    <button
      type="button"
      class="tk-star"
      aria-pressed={b.star}
      aria-label={b.star ? 'เอาดาวออก' : 'ติดดาวบอร์ดนี้'}
      title={b.star ? 'เอาดาวออก' : 'ติดดาว ให้อยู่บนสุด'}
      onClick={() => tk().send({ t: 'tk.board.star', board: Number(b.id), on: !b.star })}
    >
      <Icon name="star" />
    </button>
  );
}

export const Bar = ({ done, all, unit }: { done: number; all: number; unit: string }) => (
  <span class={`tk-pbar${all && done >= all ? ' full' : ''}`} role="img" aria-label={`เสร็จ ${done} จาก ${all} ${unit}`}>
    <i style={{ width: `${all ? Math.min(100, Math.round((done / all) * 100)) : 0}%` }} />
  </span>
);

const part = (done: number, all: number) => (all ? Math.round((done / all) * 100) : 0);

/** A board under its own view; a small one is only the way there. */
function Tile({ b, small }: { b: Board; small?: boolean | undefined }) {
  return (
    <div class={`tk-tile${small ? ' small' : ''}`}>
      <button type="button" class="tk-bcard" onClick={() => (ui.board.value = b.id)}>
        <span class="tk-cover">
          <Scene color={b.color} seed={b.id} px={2} />
          {(b.agile || b.tpl) && !small && (
            <span class="tk-flags">
              {b.agile && <em>Sprint</em>}
              {b.tpl && <em>เทมเพลต</em>}
            </span>
          )}
        </span>
        <span class="tk-binfo">
          <span class="tk-bname">{b.name}</span>
          <small>
            {b.count} การ์ด · {b.nMembers} คน{b.role === null ? ' · ดูอย่างเดียว' : ''}
          </small>
          {!small && (
            <span class="tk-bprog">
              <Bar done={b.doneN} all={b.count} unit="การ์ด" />
              <small>{part(b.doneN, b.count)}%</small>
            </span>
          )}
        </span>
      </button>
      {!b.closed && <Star b={b} />}
    </div>
  );
}

const Grid = ({ list, small, children }: { list: Board[]; small?: boolean; children?: ComponentChildren }) => (
  <div class={`tk-blist${small ? ' small' : ''}`}>
    {list.map((b) => (
      <Tile key={b.id} b={b} small={small} />
    ))}
    {children}
  </div>
);

function Project({ p, list }: { p: TkProject; list: Board[] }) {
  const all = list.reduce((x, b) => x + b.count, 0);
  const done = list.reduce((x, b) => x + b.doneN, 0);
  const late = p.due && dueState({ due: p.due, done: false }) === 'late';
  return (
    <section class="tk-proj box" aria-label={`โปรเจกต์ ${p.name}`}>
      <header>
        <span class="tk-pdot" style={{ background: p.color || 'var(--accent)' }}>
          <Icon name="folder" />
        </span>
        <span class="tk-projn">
          <h3>{p.name}</h3>
          {p.desc && <p class="tk-hint">{p.desc}</p>}
        </span>
        {(p.start || p.due) && (
          <span class={`tk-m due${late ? ' late' : ''}`}>
            <Icon name="calendar" />
            {p.start ? fmt(p.start) : ''}
            {p.start && p.due ? ' – ' : ''}
            {p.due ? fmt(p.due) : ''}
          </span>
        )}
        <span class="tk-projp">
          <Bar done={done} all={all} unit="การ์ด" />
          <small>
            เสร็จ {done}/{all}
          </small>
        </span>
        {p.mine && (
          <button
            type="button"
            class="tk-ib"
            aria-label={`แก้โปรเจกต์ ${p.name}`}
            title="แก้โปรเจกต์"
            onClick={() => (ui.dialog.value = { kind: 'project', id: p.id })}
          >
            <Icon name="pencil" />
          </button>
        )}
      </header>
      <Grid list={list}>
        <button
          type="button"
          class="tk-bnew"
          aria-label={`เพิ่มบอร์ดใน ${p.name}`}
          onClick={() => (ui.dialog.value = { kind: 'new', project: p.id })}
        >
          <Icon name="plus" /> บอร์ดในโปรเจกต์นี้
        </button>
      </Grid>
    </section>
  );
}

/** The checklist items given to me, from every board; ticking one is the same message as in the card. */
function MyItems() {
  const t = tk();
  const items = t.myItems.value;
  useEffect(() => {
    t.loadMyItems();
  }, [t]);
  return (
    <div class="tk-my">
      <div class="tk-row tk-between">
        <b>รายการเช็กลิสต์ที่มอบให้ฉัน</b>
        <button type="button" class="tk-ib" aria-label="ปิดรายการ" onClick={() => (ui.myItems.value = false)}>
          <Icon name="close" />
        </button>
      </div>
      {items === null && <p class="tk-empty">กำลังโหลด…</p>}
      {items?.length === 0 && <p class="tk-empty">ไม่มีรายการค้างที่มอบให้คุณ</p>}
      {items?.map((i) => {
        const bb = findBoard(String(i.board));
        const ds = i.due ? dueState({ due: i.due, done: false }) : '';
        return (
          <div key={i.item} class="tk-gitem">
            <input
              type="checkbox"
              class="tk-cb"
              aria-label={`ทำ ${i.text} เสร็จแล้ว`}
              onChange={() => {
                t.send({ t: 'tk.item.edit', id: i.item, done: true });
                t.loadMyItems();
              }}
            />
            <button
              type="button"
              class="tk-t2"
              onClick={() => {
                ui.myItems.value = false;
                t.goTo(i.board, i.card);
              }}
            >
              <b>{i.text}</b>
              <small class={ds}>
                {bb?.name ?? `บอร์ด ${i.board}`}
                {i.due ? ` · ครบ ${fmt(i.due)}` : ''}
              </small>
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Nothing here yet: one press makes the board most teams want, with its first sprint. */
function First() {
  const kit = TK_KIT_INFO.agile;
  return (
    <div class="tk-first">
      <span class="tk-fview" aria-hidden="true">
        <Scene color={kit.color} seed="first" px={3} />
        <span class="tk-flow">
          {kit.lists.map((x, i) => (
            <span key={x} style={{ '--n': [3, 2, 2, 1, 1][i] }}>
              <b>{x}</b>
            </span>
          ))}
        </span>
      </span>
      <h3>เริ่มบอร์ดแรกของบ้าน</h3>
      <p>
        บอร์ด Agile Sprint พาทีมทำงานเป็นรอบสั้นๆ: เก็บงานไว้ใน Backlog เลือกงานเข้า Sprint แล้วลากไปจนเสร็จ มีแต้มงาน กราฟ
        และการ์ดตัวอย่างให้พร้อมใช้
      </p>
      <div class="tk-row">
        <button
          type="button"
          class="btn primary"
          onClick={() => tk().addBoard('งานของทีม', { kit: 'agile', vis: 'house' })}
        >
          สร้างบอร์ด Agile Sprint
        </button>
        <button type="button" class="btn" onClick={() => (ui.dialog.value = { kind: 'new' })}>
          เลือกแบบอื่น
        </button>
        <button type="button" class="btn" onClick={() => (ui.dialog.value = { kind: 'io' })}>
          นำเข้าจาก Trello
        </button>
      </div>
    </div>
  );
}

export function Home({ narrow }: { narrow: boolean }) {
  useRev();
  const loaded = tk().boards.value !== null;
  const all = boards.value;
  const live = all.filter((b) => !b.closed);
  const closed = all.filter((b) => b.closed);
  const now = projects.value.filter((p) => !p.closed);
  const past = projects.value.filter((p) => p.closed);
  const star = live.filter((b) => b.star);
  const of = (p: TkProject) => live.filter((b) => b.project === p.id);
  const rest = live.filter((b) => !now.some((p) => p.id === b.project));
  const sort = (xs: Board[]) => [...xs].sort((x, y) => Number(y.star) - Number(x.star));
  return (
    <div class="tk-home">
      <div class="tk-bar">
        <span class="tk-hi1">
          <b class="tk-ttl">บอร์ดงาน</b>
          {!narrow && <small>บอร์ดของคุณ และบอร์ดที่เปิดให้ทั้งบ้านดู</small>}
        </span>
        <SearchBox />
        <button type="button" class="btn primary" onClick={() => (ui.dialog.value = { kind: 'new' })}>
          <Icon name="plus" /> สร้างบอร์ดใหม่
        </button>
      </div>
      <div class="tk-row tk-homet">
        <button type="button" class="tk-chip" onClick={() => find('@ฉัน is:open sort:due')}>
          <Icon name="friends" /> การ์ดของฉัน
        </button>
        <button
          type="button"
          class="tk-chip"
          aria-pressed={ui.myItems.value}
          onClick={() => (ui.myItems.value = !ui.myItems.value)}
        >
          <Icon name="checkbox" /> รายการเช็กลิสต์ของฉัน
        </button>
        <span class="tk-sp" />
        <button type="button" class="tk-chip" onClick={() => (ui.dialog.value = { kind: 'project' })}>
          <Icon name="folder" /> สร้างโปรเจกต์
        </button>
        <button type="button" class="tk-chip" onClick={() => (ui.dialog.value = { kind: 'io' })}>
          <Icon name="download" /> นำเข้า
        </button>
      </div>
      {ui.myItems.value && <MyItems />}
      {!loaded ? (
        <p class="tk-empty">กำลังโหลด…</p>
      ) : (
        <>
          {!live.length && !now.length && <First />}
          {star.length > 0 && live.length > star.length && (
            <section class="tk-proj" aria-label="บอร์ดที่ติดดาว">
              <header>
                <Icon name="star" />
                <h3>ติดดาว</h3>
              </header>
              <Grid list={star} small />
            </section>
          )}
          {now.map((p) => (
            <Project key={p.id} p={p} list={of(p)} />
          ))}
          {rest.length > 0 && (
            <section class="tk-proj" aria-label="บอร์ด">
              {(now.length > 0 || star.length > 0) && (
                <header>
                  <Icon name="kanban" />
                  <h3>{now.length ? 'บอร์ดอื่น' : 'บอร์ดทั้งหมด'}</h3>
                </header>
              )}
              <Grid list={sort(rest)} />
            </section>
          )}
          {closed.length + past.length > 0 && (
            <details class="tk-closed">
              <summary>ปิดแล้ว {closed.length + past.length}</summary>
              {past.map((p) => (
                <div key={`p${p.id}`} class="tk-gitem">
                  <Icon name="folder" />
                  <span class="tk-t2">
                    <b>{p.name}</b>
                    <small>โปรเจกต์</small>
                  </span>
                  {p.mine && (
                    <button
                      type="button"
                      class="btn sm"
                      onClick={() => tk().send({ t: 'tk.project.edit', id: p.id, closed: false })}
                    >
                      เปิดอีกครั้ง
                    </button>
                  )}
                </div>
              ))}
              {closed.map((b) => (
                <div key={b.id} class="tk-gitem">
                  <Icon name="kanban" />
                  <button type="button" class="tk-t2" onClick={() => (ui.board.value = b.id)}>
                    <b>{b.name}</b>
                    <small>
                      เสร็จ {b.doneN} จาก {b.count} การ์ด
                    </small>
                  </button>
                  {b.role === 'admin' && (
                    <button
                      type="button"
                      class="btn sm"
                      onClick={() => tk().send({ t: 'tk.board.close', board: Number(b.id), on: false })}
                    >
                      เปิดอีกครั้ง
                    </button>
                  )}
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </div>
  );
}
