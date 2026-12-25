import { dayKey } from '@tangwong/meeting';
import type { ProviderAction, ProviderData } from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { ConfirmButton, Icon } from '../common';
import { Intake } from './Intake';
import type { TeamProps } from './OpenTeam';
import { Reviewers } from './PeopleNow';
import { availability } from './Settings';
import { Column, drag, External, type Panel, when } from './shared';

type Board = NonNullable<ProviderData['trello']>;
type Repo = NonNullable<ProviderData['github']>;
type Service = 'trello' | 'github';
const user = (props: Panel) => props.view.people.find((p) => p.uid === props.uid);
const same = (username?: string) => (candidate: string) =>
  !!username && candidate.toLowerCase() === username.toLowerCase();
const myPull = (pull: Repo['pulls'][number], login?: string) =>
  same(login)(pull.author) || pull.requestedReviewers?.some(same(login));

function Identity({ view, send, uid }: Panel) {
  const me = view.people.find((p) => p.uid === uid);
  const [github, login] = useState(me?.github ?? '');
  const [trello, set] = useState(me?.trello ?? '');
  return (
    <details class="th-card">
      <summary>ชื่อบัญชีสำหรับกรองงานของฉัน</summary>
      <form
        class="th-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void send({ kind: 'identity', github, trello });
        }}
      >
        <small>กรอกชื่อผู้ใช้โดยไม่ใส่ @ สมาชิกทีมเห็นชื่อนี้ ใช้กรองรายการเท่านั้น การกรอกชื่อไม่ให้สิทธิ์เพิ่ม ลบชื่อแล้วบันทึกเพื่อเลิกกรอง</small>
        <div class="th-row">
          {view.enabled.includes('github') && (
            <label class="th-field">
              ชื่อผู้ใช้ GitHub
              <input
                value={github}
                pattern={'[A-Za-z0-9\\-]*'}
                maxLength={39}
                onInput={(e) => login(e.currentTarget.value)}
              />
            </label>
          )}
          {view.enabled.includes('trello') && (
            <label class="th-field">
              ชื่อผู้ใช้ Trello
              <input
                value={trello}
                pattern={'[A-Za-z0-9_\\-]*'}
                maxLength={64}
                onInput={(e) => set(e.currentTarget.value)}
              />
            </label>
          )}
        </div>
        <div>
          <button type="submit" class="th-btn">
            บันทึกชื่อบัญชี
          </button>
        </div>
      </form>
    </details>
  );
}

export function ConnectedWork(props: Panel) {
  const { view } = props;
  if (!view.enabled.includes('trello') && !view.enabled.includes('github')) return null;
  const me = user(props);
  const trello = view.data.trello?.cards.filter((c) => c.members.some(same(me?.trello))) ?? [];
  const issues = view.data.github?.issues.filter((i) => i.assignees.some(same(me?.github))) ?? [];
  const pulls = view.data.github?.pulls.filter((p) => myPull(p, me?.github) && ['เปิด', 'ร่าง'].includes(p.state)) ?? [];
  return (
    <section class="th-stack">
      <h3>งานของฉันจากเครื่องมือที่เชื่อม</h3>
      <Identity key={`${me?.github}:${me?.trello}`} {...props} />
      {(view.data.trello?.limited || view.data.github?.limited || !!view.stale.length) && (
        <small>รายการอาจไม่ครบหรือยังไม่เป็นปัจจุบัน ตรวจที่ต้นทางก่อนสรุป</small>
      )}
      {trello.map((c) => (
        <div class="th-card" key={c.id}>
          <External url={c.url}>Trello · {c.title}</External>
        </div>
      ))}
      {issues.map((i) => (
        <div class="th-card" key={i.number}>
          <External url={i.url}>
            Issue #{i.number} · {i.title}
          </External>
        </div>
      ))}
      {pulls.map((p) => (
        <div class="th-card" key={p.number}>
          <External url={p.url}>
            PR #{p.number} · {p.title}
          </External>
          <small>
            {p.requestedReviewers?.some(same(me?.github)) ? 'รอคุณรีวิว' : p.review} · CI {p.checks}
          </small>
        </div>
      ))}
      {trello.length + issues.length + pulls.length === 0 && <small>ยังไม่มีงานที่ตรงกับชื่อบัญชี ลองดึงข้อมูลในหน้าเครื่องมือ</small>}
    </section>
  );
}

function Publish({ send, view, service }: Panel & { service: Service }) {
  const [title, setTitle] = useState('');
  const [body, write] = useState('');
  const [due, setDue] = useState('');
  const [list, pick] = useState('');
  const card = service === 'trello';
  const target = card ? view.data.trello?.name : view.data.github?.repo;
  const label = card ? 'การ์ด Trello' : ' GitHub Issue';
  const action: ProviderAction = card
    ? { op: 'trelloCreate', title: title.trim(), list, ...(due ? { due } : {}) }
    : { op: 'githubCreate', title: title.trim(), body };
  return (
    <details class="th-card">
      <summary>สร้าง{label}</summary>
      <div class="th-stack">
        <p class="th-muted">เผยแพร่ไปยัง {target} · ตรวจสิทธิ์ผู้รับก่อนใส่ข้อมูลของทีม</p>
        <label class="th-field">
          หัวข้อ
          <input maxLength={140} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
        </label>
        {card ? (
          <div class="th-row">
            <label class="th-field">
              รายการปลายทาง
              <select value={list} onChange={(e) => pick(e.currentTarget.value)}>
                <option value="">เลือกรายการ</option>
                {view.data.trello?.lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <label class="th-field">
              กำหนดส่ง 17.00 น. เวลาไทย
              <input type="date" max="9999-12-31" value={due} onInput={(e) => setDue(e.currentTarget.value)} />
            </label>
          </div>
        ) : (
          <label class="th-field">
            รายละเอียด
            <textarea value={body} rows={4} maxLength={2000} onInput={(e) => write(e.currentTarget.value)} />
          </label>
        )}
        <div>
          <ConfirmButton
            key={JSON.stringify([target, action])}
            class="th-btn th-primary"
            label={`เผยแพร่${label}`}
            confirm={`ยืนยันสร้าง${label}`}
            disabled={!title.trim() || (card && !view.data.trello?.lists.some((l) => l.id === list))}
            onConfirm={async () => {
              if (await send({ kind: 'provider', action })) {
                setTitle('');
                setDue('');
                write('');
                pick('');
              }
            }}
          />
        </div>
      </div>
    </details>
  );
}

function CardEdit({ card, board, send }: Pick<Panel, 'send'> & { card: Board['cards'][number]; board: Board }) {
  const [title, setTitle] = useState(card.title);
  const [desc, setDesc] = useState('');
  const [list, setList] = useState(card.list);
  const [due, setDue] = useState(card.due ? dayKey(Date.parse(card.due)) : '');
  const had = card.due ? dayKey(Date.parse(card.due)) : '';
  const change: ProviderAction = {
    op: 'trelloEdit',
    card: card.id,
    ...(title.trim() !== card.title ? { title: title.trim() } : {}),
    ...(desc.trim() ? { desc: desc.trim() } : {}),
    ...(list !== card.list ? { list } : {}),
    ...(due !== had ? { due: due || null } : {}),
  };
  const changed = Object.keys(change).length > 2;
  return (
    <details>
      <summary>แก้ไขการ์ด</summary>
      <div class="th-stack">
        <label class="th-field">
          ชื่อการ์ด
          <input maxLength={140} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
        </label>
        <label class="th-field">
          ตั้งคำอธิบายใหม่ (เว้นว่างถ้าไม่แก้ ไม่แสดงคำอธิบายเดิม)
          <textarea rows={3} maxLength={2000} value={desc} onInput={(e) => setDesc(e.currentTarget.value)} />
        </label>
        <div class="th-row">
          <label class="th-field">
            รายการ
            <select value={list} onChange={(e) => setList(e.currentTarget.value)}>
              {board.lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label class="th-field">
            กำหนดส่ง 17.00 น. เวลาไทย
            <input type="date" max="9999-12-31" value={due} onInput={(e) => setDue(e.currentTarget.value)} />
          </label>
        </div>
        <div class="th-row">
          <ConfirmButton
            key={JSON.stringify(change)}
            class="th-btn th-primary"
            label="บันทึกการแก้ไข"
            confirm="ยืนยันแก้ใน Trello"
            disabled={!changed || !title.trim()}
            onConfirm={() => {
              void send({ kind: 'provider', action: change });
            }}
          />
          <ConfirmButton
            class="th-btn"
            label="เก็บการ์ดถาวร"
            confirm="ยืนยัน เก็บการ์ด (กู้คืนได้ใน Trello)"
            onConfirm={() => {
              void send({ kind: 'provider', action: { op: 'trelloArchive', card: card.id } });
            }}
          />
        </div>
        <small>เก็บถาวรไม่ใช่การลบ การ์ดจะหายจากบอร์ด กู้คืนได้ในเมนู “รายการที่เก็บถาวร” ของ Trello</small>
      </div>
    </details>
  );
}

function Trello(props: Panel & { board: Board; writable: boolean }) {
  const { board, send, writable } = props;
  const me = user(props)?.trello;
  const [mine, toggle] = useState(false);
  const [query, search] = useState('');
  const [moving, move] = useState<{ card: string; list: string }>();
  const filtered = board.cards.filter(
    (c) => (!mine || c.members.some(same(me))) && c.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const chosen = board.cards.find((c) => c.id === moving?.card);
  const to = board.lists.find((l) => l.id === moving?.list);
  return (
    <>
      <div class="th-bar">
        <External url={board.url}>{board.name}</External>
        <div class="th-row">
          <input
            type="search"
            placeholder="ค้นหาการ์ด"
            aria-label="ค้นหาการ์ด"
            value={query}
            onInput={(e) => search(e.currentTarget.value)}
          />
          {me && (
            <button type="button" class="th-btn" aria-pressed={mine} onClick={() => toggle(!mine)}>
              เฉพาะของฉัน
            </button>
          )}
        </div>
      </div>
      {writable && <small>ลากการ์ดหรือเลือกคอลัมน์ปลายทาง แล้วกดยืนยันเพื่ออัปเดตใน Trello</small>}
      {writable && chosen && to && chosen.list !== to.id && (
        <div class="th-card th-tint">
          <p>
            ย้าย “{chosen.title}” ไปยัง “{to.name}” บนบอร์ด {board.name}
          </p>
          <div class="th-row">
            <button
              class="th-btn th-primary"
              type="button"
              onClick={async () => {
                if (await send({ kind: 'provider', action: { op: 'trelloMove', card: chosen.id, list: to.id } }))
                  move(undefined);
              }}
            >
              ยืนยันย้ายใน Trello
            </button>
            <button type="button" class="th-btn" onClick={() => move(undefined)}>
              ยกเลิก
            </button>
          </div>
        </div>
      )}
      <div class="th-columns">
        {board.lists.map((l) => {
          const cards = filtered.filter((c) => c.list === l.id);
          return (
            <Column
              title={l.name}
              count={cards.length}
              key={l.id}
              drop={writable ? (card) => move({ card, list: l.id }) : undefined}
            >
              {cards.map((c) => (
                <article class="th-card" key={c.id} {...drag(c.id, writable)}>
                  <b>
                    <External url={c.url}>{c.title}</External>
                  </b>
                  {c.due && <small>ส่ง {when(Date.parse(c.due))}</small>}
                  {!!c.members.length && <small>{c.members.join(' · ')}</small>}
                  {!!c.checks.length && (
                    <details>
                      <summary>
                        เช็กลิสต์ · {c.checks.filter((item) => item.done).length}/{c.checks.length}
                      </summary>
                      <div class="th-stack">
                        {c.checks.map((item) => (
                          <div class="th-stack" key={item.id}>
                            <span>
                              <Icon name={item.done ? 'checkbox' : 'box'} /> {item.title}
                            </span>
                            {writable && (
                              <ConfirmButton
                                class="th-btn"
                                label={item.done ? 'ยกเลิกเครื่องหมาย' : 'ทำเสร็จแล้ว'}
                                confirm="ยืนยันแก้ใน Trello"
                                onConfirm={() =>
                                  void send({
                                    kind: 'provider',
                                    action: { op: 'trelloCheck', card: c.id, item: item.id, done: !item.done },
                                  })
                                }
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  {writable && (
                    <label class="th-field">
                      ย้ายการ์ด
                      <select
                        value={moving?.card === c.id ? moving.list : l.id}
                        onChange={(e) => move({ card: c.id, list: e.currentTarget.value })}
                      >
                        {board.lists.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {writable && (
                    <CardEdit key={`${c.id}:${c.title}:${c.list}:${c.due}`} card={c} board={board} send={send} />
                  )}
                  <Intake
                    {...props}
                    from={{
                      source: `trello:${c.id}`,
                      title: c.title,
                      url: c.url,
                      due: c.due ? dayKey(Date.parse(c.due)) : '',
                    }}
                  />
                </article>
              ))}
            </Column>
          );
        })}
      </div>
    </>
  );
}

function Commits({
  repo,
  send,
  view,
  query,
  matches,
}: Panel & { repo: Repo; query: string; matches: (n: number, s: string) => boolean }) {
  const [open, setOpen] = useState('');
  const base = `https://github.com/${repo.repo}`;
  const rows = (repo.commits ?? []).filter(
    (c) => !query.trim() || matches(c.pr ?? 0, `${c.title} ${c.author} ${c.sha}`),
  );
  if (!repo.commits) return <p class="th-muted">ยังไม่มีรายการ commit กด “ดึงข้อมูลจาก GitHub” อีกครั้ง</p>;
  return (
    <section class="th-stack">
      <h3>
        Commit ล่าสุดของ {repo.branch ?? 'branch หลัก'} · {rows.length}
      </h3>
      {rows.map((c) => {
        const files = repo.commitFiles?.sha === c.sha ? repo.commitFiles : undefined;
        return (
          <article class="th-card" key={c.sha}>
            <h4>
              <External url={`${base}/commit/${c.sha}`}>
                {c.sha.slice(0, 7)} · {c.title}
              </External>
            </h4>
            <small>
              {c.author || 'ไม่ทราบผู้เขียน'} · {when(Date.parse(c.at))}
              {c.pr ? (
                <>
                  {' '}
                  · จาก <External url={`${base}/pull/${c.pr}`}>PR #{c.pr}</External>
                </>
              ) : null}
            </small>
            <div class="th-row">
              <button
                type="button"
                class="th-btn"
                aria-expanded={open === c.sha}
                onClick={() => {
                  setOpen(open === c.sha ? '' : c.sha);
                  if (open !== c.sha && !files)
                    void send({ kind: 'provider', action: { op: 'githubCommit', sha: c.sha } });
                }}
              >
                {open === c.sha ? 'ซ่อนไฟล์ที่แก้' : 'ดูไฟล์ที่แก้'}
              </button>
            </div>
            {open === c.sha && files && (
              <div class="th-stack">
                <small>
                  {files.total} ไฟล์ · +{files.additions} −{files.deletions}
                </small>
                {files.files.map((f) => (
                  <small key={f.name}>
                    {f.name} · +{f.add} −{f.del}
                  </small>
                ))}
                {files.total > files.files.length && <small>… อีก {files.total - files.files.length} ไฟล์</small>}
                <External url={`${base}/commit/${c.sha}`}>เปิดใน GitHub</External>
              </div>
            )}
            {open === c.sha && !files && <small>กำลังโหลดไฟล์ที่แก้ หรือเปิดดูใน GitHub</small>}
          </article>
        );
      })}
      {view.data.github?.limited && <small>แสดงเพียงบางรายการ</small>}
    </section>
  );
}

function GitHub(props: Panel & TeamProps & { repo: Repo }) {
  const { repo } = props;
  const login = user(props)?.github;
  const [filter, set] = useState('all');
  const [tab, setTab] = useState<'all' | 'issue' | 'pr' | 'commit'>('all');
  const [query, search] = useState('');
  const matches = (n: number, s: string) => `#${n} ${s}`.toLowerCase().includes(query.trim().toLowerCase());
  const pulls = repo.pulls.filter(
    (p) =>
      matches(p.number, p.title) &&
      (filter === 'mine'
        ? myPull(p, login)
        : filter === 'review'
          ? p.requestedReviewers?.some(same(login))
          : filter === 'failed'
            ? ['ไม่ผ่าน', 'เกิดข้อผิดพลาด'].includes(p.checks)
            : filter === 'open'
              ? p.state === 'เปิด'
              : true),
  );
  const issues = repo.issues.filter(
    (i) => matches(i.number, i.title) && (filter !== 'mine' || i.assignees.some(same(login))),
  );
  return (
    <>
      <div class="th-bar">
        <External url={`https://github.com/${repo.repo}`}>{repo.repo}</External>
        <div class="th-row">
          <input
            type="search"
            aria-label="ค้นหาใน GitHub"
            placeholder="ชื่อหรือหมายเลข"
            value={query}
            onInput={(e) => search(e.currentTarget.value)}
          />
          <select aria-label="กรอง GitHub" value={filter} onChange={(e) => set(e.currentTarget.value)}>
            <option value="all">ทั้งหมด</option>
            <option value="open">ยังเปิดอยู่</option>
            <option value="failed">CI ไม่ผ่าน</option>
            {login && <option value="mine">เกี่ยวกับฉัน</option>}
            {login && <option value="review">รอฉันรีวิว</option>}
          </select>
        </div>
      </div>
      <fieldset class="th-row th-tabs" aria-label="มุมมอง GitHub">
        {(
          [
            ['all', 'ทั้งหมด'],
            ['issue', `Issue ${repo.issues.length}`],
            ['pr', `PR ${repo.pulls.length}`],
            ['commit', 'Commit'],
          ] as const
        ).map(([k, name]) => (
          <button type="button" class="th-btn" key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {name}
          </button>
        ))}
      </fieldset>
      {tab === 'commit' && <Commits {...props} repo={repo} query={query} matches={matches} />}
      {tab !== 'commit' && tab !== 'issue' && <h3>Pull Request · {pulls.length}</h3>}
      <div class="th-grid" hidden={tab === 'commit' || tab === 'issue'}>
        {pulls.map((p) => (
          <article class="th-card" key={p.number}>
            <h4>
              <External url={p.url}>
                #{p.number} · {p.title}
              </External>
            </h4>
            <small>
              {p.author} · {p.state} · {p.sha.slice(0, 8)}
            </small>
            <div class="th-row">
              <span>{p.review}</span>
              <span
                class="th-badge"
                data-state={
                  p.checks === 'สำเร็จ' ? 'done' : ['ไม่ผ่าน', 'เกิดข้อผิดพลาด'].includes(p.checks) ? 'blocked' : ''
                }
              >
                CI {p.checks}
              </span>
            </div>
            {!!p.requestedReviewers?.length && <small>รอรีวิวจาก {p.requestedReviewers.join(' · ')}</small>}
            {!!p.requestedReviewers?.length && <Reviewers {...props} pull={p} />}
            {p.createdAt && (
              <small>
                เปิด {when(Date.parse(p.createdAt))}
                {p.mergedAt && ` · รวม ${when(Date.parse(p.mergedAt))}`}
              </small>
            )}
            <Intake {...props} from={{ title: p.title, source: `github:pr:${p.number}`, url: p.url }} />
          </article>
        ))}
      </div>
      {tab !== 'commit' && tab !== 'pr' && filter !== 'review' && filter !== 'failed' && (
        <>
          <h3>Issue ที่เปิด · {issues.length}</h3>
          <div class="th-grid">
            {issues.map((i) => (
              <article class="th-card" key={i.number}>
                <h4>
                  <External url={i.url}>
                    #{i.number} · {i.title}
                  </External>
                </h4>
                {!!i.assignees.length && <small>ผู้รับงาน · {i.assignees.join(' · ')}</small>}
                <Intake {...props} from={{ title: i.title, source: `github:issue:${i.number}`, url: i.url }} />
              </article>
            ))}
          </div>
        </>
      )}
      {tab !== 'commit' && !!repo.deployments.length && (
        <>
          <h3>การติดตั้งล่าสุด</h3>
          {repo.deployments.map((d, i) => (
            <div key={`${d.environment}-${d.sha}-${i}`} class="th-bar">
              <b>{d.environment}</b>
              <small>
                {d.sha.slice(0, 8)} · {d.state}
              </small>
            </div>
          ))}
        </>
      )}
    </>
  );
}

export function Provider(props: Panel & TeamProps & { service: Service }) {
  const { view, service, send } = props;
  const me = user(props);
  const label = service === 'github' ? 'GitHub' : 'Trello';
  const configured = view.providers.includes(service);
  const stale = view.stale.includes(service);
  const data = view.data[service];
  const writable = !stale && view.admin && view.writable.includes(service);
  return (
    <section class="th-stack">
      <div class="th-bar">
        <small>
          {availability(view, service)}
          {view.destinations?.[service] && ` · ${view.destinations[service]}`}
        </small>
        {configured && (
          <button
            type="button"
            class="th-btn"
            onClick={() =>
              void send({ kind: 'provider', action: { op: service === 'github' ? 'githubSync' : 'trelloSync' } })
            }
          >
            ดึงข้อมูลจาก {label}
          </button>
        )}
      </div>
      {!configured && <p>ผู้ดูแลระบบต้องกำหนดปลายทางสำหรับห้องนี้ก่อน ห้ามวางโทเคนหรือรหัสผ่านในแชท</p>}
      {configured && (
        <>
          <Identity {...props} key={`${me?.github}:${me?.trello}`} />
          {(stale || data?.limited) && (
            <p class="th-danger">
              {stale && 'ข้อมูลอาจเปลี่ยนแล้ว ดึงข้อมูลใหม่ก่อนแก้ไข '}
              {data?.limited && 'แสดงเพียงบางรายการ ดูทั้งหมดที่ต้นทาง'}
            </p>
          )}
          {writable && data && <Publish {...props} />}
          {service === 'trello' && view.data.trello && (
            <Trello {...props} board={view.data.trello} writable={writable} />
          )}
          {service === 'github' && view.data.github && <GitHub {...props} repo={view.data.github} />}
        </>
      )}
    </section>
  );
}
