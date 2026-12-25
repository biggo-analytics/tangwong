import type { TeamConnector, TeamView } from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import { person, when } from './shared';

const names = { github: 'GitHub', trello: 'Trello' } as const;
const things = { github: 'repository', trello: 'บอร์ด' } as const;
type Reply = { url?: string; install?: string; choices?: { id: string; label: string }[]; error?: string };

function Connection({ view, house, provider }: { view: TeamView; house: string; provider: TeamConnector }) {
  const [links, open] = useState<Reply>();
  const [choices, set] = useState<Reply['choices']>();
  const [choice, pick] = useState('');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const current = view.connections?.[provider];
  const name = names[provider];
  const thing = things[provider];

  async function post(body: object): Promise<Reply | undefined> {
    wait(true);
    fail('');
    try {
      const res = await fetch(
        `/api/houses/${encodeURIComponent(house)}/team/${encodeURIComponent(view.zone)}/connect`,
        {
          method: 'POST',
          credentials: 'same-origin',
          mode: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider, ...body }),
        },
      );
      const data = (await res.json()) as Reply;
      if (res.ok) return data;
      fail(data.error && /[ก-๙]/.test(data.error) ? data.error : 'ทำรายการไม่ได้ กรุณาลองใหม่');
    } catch {
      fail('ติดต่อระบบไม่ได้ กรุณาลองใหม่');
    } finally {
      wait(false);
    }
  }
  // The room reloads by itself after a pick or a disconnect, over the house socket.
  async function done(body: object) {
    if (await post(body)) {
      open(undefined);
      set(undefined);
      pick('');
    }
  }

  const connected = current?.source === 'room' && !current.lost;
  return (
    <section class="th-card th-stack" aria-label={`เชื่อม ${name}`}>
      <div class="th-bar">
        <h3>{name}</h3>
        <span class="th-badge" data-state={current?.source === 'room' && current.lost ? 'blocked' : undefined}>
          {!current || current.source === 'dropped'
            ? 'ยังไม่ได้เชื่อม'
            : current.source === 'room' && current.lost
              ? 'การเชื่อมหลุด'
              : 'เชื่อมแล้ว'}
        </span>
      </div>
      {current?.source === 'operator' && <p>ตั้งค่าโดยผู้ดูแลระบบ</p>}
      {current?.source === 'dropped' && (
        <div class="th-row">
          <button type="button" class="th-btn" disabled={busy} onClick={() => void done({ op: 'disconnect' })}>
            รับทราบ
          </button>
        </div>
      )}
      {current?.source === 'room' && (
        <>
          <p>
            {thing} <b>{current.label}</b>
            <br />
            <small>
              เชื่อมโดย {person(view, current.uid)} · {when(current.at)} · อ่านอย่างเดียว
            </small>
          </p>
          {current.lost && <p role="alert">ผู้ให้บริการไม่อนุญาตให้อ่าน {thing} นี้แล้ว เชื่อมใหม่อีกครั้ง</p>}
          <div class="th-row">
            <ConfirmButton
              class="th-btn th-danger"
              label={`ตัดการเชื่อม ${name}`}
              confirm="ยืนยันตัดการเชื่อมและลบข้อมูลที่นำเข้า"
              onConfirm={() => void done({ op: 'disconnect' })}
            />
          </div>
        </>
      )}
      {current?.source !== 'operator' && !connected && view.connectable?.includes(provider) && (
        <>
          {!view.enabled.includes(provider) ? (
            <small>เปิดเครื่องมือ {name} ด้านบนและกดบันทึกก่อน</small>
          ) : !links ? (
            <div class="th-row">
              <button
                type="button"
                class="th-btn th-primary"
                disabled={busy}
                onClick={async () => open(await post({ op: 'start' }))}
              >
                เชื่อม {name}
              </button>
            </div>
          ) : (
            <>
              <small>ทุกคนในทีมห้องนี้จะเห็นข้อมูลที่นำเข้า แม้ไม่มีสิทธิ์ที่ {name}</small>
              <div class="th-row">
                <a class="th-btn" href={links.url} target="_blank" rel="noreferrer">
                  เปิด {name} เพื่ออนุญาต ↗
                </a>
                {links.install && (
                  <a href={links.install} target="_blank" rel="noreferrer">
                    ติดตั้งแอปให้ repository ↗
                  </a>
                )}
                <button
                  type="button"
                  class="th-btn th-primary"
                  disabled={busy}
                  onClick={async () => set((await post({ op: 'choices' }))?.choices)}
                >
                  เลือก{thing === 'บอร์ด' ? thing : ` ${thing}`}
                </button>
              </div>
            </>
          )}
          {choices && (
            <div class="th-row">
              <select aria-label={`เลือก ${name}`} value={choice} onChange={(e) => pick(e.currentTarget.value)}>
                <option value="">เลือกจากรายการ</option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                class="th-btn th-primary"
                disabled={busy || !choice}
                onClick={() => void done({ op: 'pick', choice })}
              >
                ใช้รายการนี้
              </button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

const why = {
  left: 'ผู้เชื่อมออกจากบ้าน',
  role: 'ผู้เชื่อมไม่ได้เป็นผู้ดูแลห้องแล้ว',
} as const;
/** Shown across the team space, not only in settings, until someone reconnects or dismisses it. */
export function ConnectionNotices({ view }: { view: TeamView }) {
  return (
    <>
      {(['github', 'trello'] as const).map((p) => {
        const current = view.connections?.[p];
        return (
          current?.source === 'dropped' && (
            <p class="th-card" role="alert" key={p}>
              {names[p]}: การเชื่อมต่อถูกยกเลิกเพราะ{why[current.reason]} กรุณาเชื่อมใหม่
            </p>
          )
        );
      })}
    </>
  );
}

export function Connections({ view, house }: { view: TeamView; house: string }) {
  const shown = (['github', 'trello'] as const).filter((p) => view.connectable?.includes(p) || view.connections?.[p]);
  if (!shown.length) return null;
  return (
    <section class="th-stack">
      <h3>การเชื่อมเครื่องมือภายนอก</h3>
      <div class="th-grid">
        {shown.map((p) => (
          <Connection key={`${view.zone}-${p}`} view={view} house={house} provider={p} />
        ))}
      </div>
    </section>
  );
}
