import {
  INLINE_IMAGE_TYPES,
  MAX_FILE_BYTES,
  type SocialAction,
  VOTE_NOTE_MAX,
  VOTE_OPTION_MAX,
  VOTE_OPTION_MIN,
  VOTE_QUESTION_MAX,
  type VoteView,
} from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { pollSide, setPollSide } from '../lib/poll-map';
import { chatRoom, toast } from '../lib/store';
import { useVisibleTick } from '../lib/visible-tick';
import '../styles/votes.css';
import { ConfirmButton, Icon } from './common';
import { AddedBy, AddOption, canDrop, DropOption, useFreshOptions } from './VoteAdd';

const DAY = 86_400_000;
const localTime = (at: number) => new Date(at + 7 * 3_600_000).toISOString().slice(0, 16);
const fromLocal = (input: string) => Date.parse(`${input}+07:00`);
const send = (house: HouseSession, action: SocialAction) => {
  if (house.status.peek() !== 'open') return toast('รอเชื่อมต่อบ้านอีกครั้ง');
  house.send({ t: 'social', action });
};
const MARK = { choice: 'poll', signup: 'hand', ask: 'help' } as const;
const KIND = { choice: 'ตัวเลือก', signup: 'ลงชื่อ', ask: 'ถามแบบไม่บอกชื่อ' } as const;

/** Only a plain https link is drawn as a link; the server checks it too. */
function safeLink(link: string | undefined): { href: string; host: string } | null {
  if (!link) return null;
  try {
    const u = new URL(link);
    return u.protocol === 'https:' && !u.username && !u.password ? { href: u.href, host: u.hostname } : null;
  } catch {
    return null;
  }
}

function left(until: number, now: number) {
  const ms = until - now;
  if (ms >= DAY) return `เหลือ ${Math.floor(ms / DAY)} วัน ${Math.floor((ms % DAY) / 3_600_000)} ชม.`;
  if (ms >= 3_600_000) return `เหลือ ${Math.floor(ms / 3_600_000)} ชม. ${Math.floor((ms % 3_600_000) / 60_000)} นาที`;
  return `เหลือ ${Math.max(1, Math.ceil(ms / 60_000))} นาที`;
}

const isOpen = (x: VoteView, now: number) => x.closedAt === undefined && x.closeAt > now;

/** Summary line of an item, for the list and the top of a card. */
export function voteSummary(x: VoteView, now: number) {
  const state = isOpen(x, now) ? left(x.closeAt, now) : 'ปิดแล้ว';
  if (x.type === 'choice') return `${KIND.choice} · ${state} · ${x.voters} คนโหวต${x.open ? ' · ใครก็เพิ่มตัวเลือกได้' : ''}`;
  if (x.type === 'signup') return `${KIND.signup} · ${state} · ${x.entries.length}${x.max ? `/${x.max}` : ''} คน`;
  return `${KIND.ask} · ${state} · ${x.questions.length} คำถาม`;
}

function Choice({ house, x, open }: { house: HouseSession; x: Extract<VoteView, { type: 'choice' }>; open: boolean }) {
  const [who, setWho] = useState(false);
  const top = Math.max(1, ...x.options.map((o) => o.count));
  const fresh = useFreshOptions(x);
  const manage = x.own || house.can('board');
  return (
    <div class="vote-body">
      {x.options.map((o) => {
        const link = safeLink(o.link);
        const win = !open && x.winners?.includes(o.id);
        return (
          <div key={o.id} class={`vote-opt${win ? ' win' : ''}`}>
            {o.pic && (
              <a href={api.fileUrl(house.id, o.pic)} target="_blank" rel="noopener noreferrer" class="vote-pic">
                <img src={api.fileUrl(house.id, o.pic)} alt="" loading="lazy" />
              </a>
            )}
            <div class="vote-row2">
              <button
                type="button"
                class="vote-pick"
                aria-pressed={o.voted}
                disabled={!open}
                onClick={() => send(house, { kind: 'choice.pick', id: x.id, opt: o.id, on: !o.voted })}
              >
                <span class="vote-name">
                  {o.voted ? '✓ ' : ''}
                  {win && (
                    <>
                      <Icon name="prize" />{' '}
                    </>
                  )}
                  {o.name}
                  <AddedBy o={o} fresh={fresh.has(o.id)} />
                </span>
                <b>{o.count}</b>
                <span class="vote-bar" aria-hidden="true">
                  <i style={{ width: `${(o.count / top) * 100}%` }} />
                </span>
              </button>
              {canDrop(x, o, manage, open) && <DropOption house={house} x={x} o={o} />}
            </div>
            {link && (
              <a class="vote-link" href={link.href} target="_blank" rel="noopener noreferrer nofollow">
                {link.host} ↗
              </a>
            )}
            {who && o.who && o.who.length > 0 && <small>{o.who.join(', ')}</small>}
          </div>
        );
      })}
      {open && x.open && <AddOption house={house} x={x} />}
      <small>
        {x.multi ? 'เลือกได้หลายข้อ' : 'เลือก 1 ข้อ'} · {x.voters} คนโหวตแล้ว
        {open ? ' · เปลี่ยนใจได้จนปิด' : ''}
        {x.named && x.voters > 0 && (
          <>
            {' · '}
            <button type="button" class="linkbtn" onClick={() => setWho(!who)}>
              {who ? 'ซ่อนชื่อ' : 'ดูว่าใครโหวต'}
            </button>
          </>
        )}
        {!x.named && ' · ไม่โชว์ชื่อคนโหวต'}
      </small>
    </div>
  );
}

function Signup({ house, x, open }: { house: HouseSession; x: Extract<VoteView, { type: 'signup' }>; open: boolean }) {
  const [note, setNote] = useState('');
  const full = !!x.max && x.entries.length >= x.max && !x.joined;
  return (
    <div class="vote-body">
      {x.entries.length === 0 && <small>ยังไม่มีใครลงชื่อ</small>}
      {x.entries.map((e, i) => (
        <p key={i} class={e.mine ? 'vote-me' : ''}>
          <b>{e.name}</b>
          {e.note && <> · {e.note}</>}
        </p>
      ))}
      {open && (
        <form
          class="vote-row"
          onSubmit={(e) => {
            e.preventDefault();
            send(house, { kind: 'signup.join', id: x.id, note });
            setNote('');
          }}
        >
          <input
            maxLength={VOTE_NOTE_MAX}
            placeholder="หมายเหตุสั้นๆ (ไม่ใส่ก็ได้)"
            aria-label="หมายเหตุ"
            value={note}
            onInput={(e) => setNote(e.currentTarget.value)}
          />
          <button type="submit" class="btn sm" disabled={full}>
            {full ? 'เต็มแล้ว' : x.joined ? 'แก้หมายเหตุ' : 'ลงชื่อ'}
          </button>
          {x.joined && (
            <button type="button" class="btn sm" onClick={() => send(house, { kind: 'signup.leave', id: x.id })}>
              ถอนชื่อ
            </button>
          )}
        </form>
      )}
    </div>
  );
}

function Ask({ house, x, open }: { house: HouseSession; x: Extract<VoteView, { type: 'ask' }>; open: boolean }) {
  const [text, setText] = useState('');
  const staff = x.own || house.can('board');
  return (
    <div class="vote-body">
      {x.questions.length === 0 && <small>ยังไม่มีคำถาม</small>}
      {x.questions.map((q) => (
        <div key={q.id} class="vote-q">
          <span>{q.text}</span>
          <button
            type="button"
            class="btn sm"
            aria-pressed={q.liked}
            aria-label={`ถูกใจคำถาม ${q.text}`}
            disabled={!open}
            onClick={() => send(house, { kind: 'ask.like', id: x.id, q: q.id, on: !q.liked })}
          >
            <Icon name="like" /> {q.likes}
          </button>
          {(q.mine || staff) && (
            <ConfirmButton
              label="ลบ"
              confirm="ยืนยันลบ"
              aria={`ลบคำถาม ${q.text}`}
              onConfirm={() => send(house, { kind: 'ask.del', id: x.id, q: q.id })}
            />
          )}
        </div>
      ))}
      {open && (
        <form
          class="vote-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            send(house, { kind: 'ask.post', id: x.id, text });
            setText('');
          }}
        >
          <input
            maxLength={VOTE_QUESTION_MAX}
            placeholder="พิมพ์คำถาม (ไม่โชว์ชื่อ)…"
            aria-label="คำถาม"
            value={text}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <button type="submit" class="btn sm" aria-label="ส่งคำถาม">
            ส่ง
          </button>
        </form>
      )}
      <small>ไม่โชว์ชื่อคนถามให้ใครเห็น รวมถึงคนสร้าง (เซิร์ฟเวอร์เก็บไว้เพื่อกันสแปมเท่านั้น)</small>
    </div>
  );
}

/** One item, live from the social view. Used in the list and as the card in chat. */
/** The switch that shows this vote as a card on everybody's map (one at a time: another vote replaces it). */
function OnMap({ house, id }: { house: HouseSession; id: number }) {
  const on = house.social.value.mapVote === id;
  return (
    <div class="vote-onmap">
      <span>
        แสดงบนแผนที่
        <small>ทุกคนในบ้านเห็นการ์ดนี้ที่มุมแผนที่ และโหวตได้ทันที</small>
      </span>
      <label class="vote-sw">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          aria-checked={on}
          aria-label="แสดงบนแผนที่"
          onChange={() => send(house, { kind: 'vote.map', id, on: !on })}
        />
        <i aria-hidden="true" />
      </label>
    </div>
  );
}

/** Which corner this device shows the map card in. */
function MapSide() {
  const side = pollSide.value;
  return (
    <div class="vote-onmap">
      <span>
        มุมที่แสดงการ์ดบนแผนที่
        <small>เฉพาะเครื่องนี้ แต่ละคนเลือกเองได้</small>
      </span>
      <fieldset class="vote-seg">
        <legend class="sr-only">มุมที่แสดงการ์ดบนแผนที่</legend>
        {(
          [
            ['l', 'ซ้าย'],
            ['r', 'ขวา'],
          ] as const
        ).map(([k, label]) => (
          <button type="button" key={k} aria-pressed={side === k} onClick={() => setPollSide(k)}>
            {label}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

function Item({ house, x, head }: { house: HouseSession; x: VoteView; head?: ComponentChildren }) {
  useVisibleTick(30_000);
  const now = house.serverNow();
  const open = isOpen(x, now);
  return (
    <>
      <h4>
        <Icon name={MARK[x.type]} /> {x.title}
      </h4>
      <small>
        โดย {x.by} · {voteSummary(x, now)}
      </small>
      {head}
      {x.type === 'choice' ? (
        <Choice house={house} x={x} open={open} />
      ) : x.type === 'signup' ? (
        <Signup house={house} x={x} open={open} />
      ) : (
        <Ask house={house} x={x} open={open} />
      )}
      {x.type === 'choice' && open && (x.own || house.can('board')) && <OnMap house={house} id={x.id} />}
      {(x.own || house.can('board')) && (
        <div class="social-line">
          {open && (
            <ConfirmButton
              label="ปิดก่อนเวลา"
              confirm="ยืนยันปิด"
              onConfirm={() => send(house, { kind: 'vote.close', id: x.id })}
            />
          )}
          <ConfirmButton label="ลบ" confirm="ยืนยันลบ" onConfirm={() => send(house, { kind: 'vote.del', id: x.id })} />
        </div>
      )}
    </>
  );
}

/** The card in a chat message: updates as people vote; shows a note when the item is gone. */
export function VoteCard({ house, id, title }: { house: HouseSession; id: number; title: string }) {
  const x = (house.social.value.votes ?? []).find((v) => v.id === id);
  if (!x)
    return (
      <div class="vote-card">
        <b>{title}</b>
        <small>รายการนี้ปิดไปนานแล้วหรือถูกลบแล้ว</small>
      </div>
    );
  return (
    <div class="vote-card">
      <Item house={house} x={x} />
    </div>
  );
}

type Draft = { name: string; link: string; pic: File | null };
const emptyDraft = (): Draft => ({ name: '', link: '', pic: null });
const DURATIONS = [1, 3, 7, 14] as const;

function Create({ house, type, done }: { house: HouseSession; type: 'choice' | 'signup' | 'ask'; done: () => void }) {
  const [title, setTitle] = useState('');
  const [options, setOptions] = useState<Draft[]>([emptyDraft(), emptyDraft()]);
  const [days, setDays] = useState<number>(1);
  const [custom, setCustom] = useState(() => localTime(house.serverNow() + 2 * DAY));
  const [multi, setMulti] = useState(false);
  const [named, setNamed] = useState(true);
  const [addable, setAddable] = useState(false);
  const [share, setShare] = useState(true);
  const [max, setMax] = useState('');
  const [busy, setBusy] = useState(false);
  const setOpt = (i: number, change: Partial<Draft>) =>
    setOptions(options.map((o, j) => (j === i ? { ...o, ...change } : o)));
  const submit = async (e: Event) => {
    e.preventDefault();
    const now = house.serverNow();
    const closeAt = days ? now + days * DAY : fromLocal(custom);
    if (!Number.isFinite(closeAt) || closeAt <= now + 60_000 || closeAt > now + 30 * DAY)
      return toast('เลือกเวลาปิดในอนาคต ภายใน 30 วัน');
    const base = { title, closeAt, share, ch: chatRoom.value };
    if (type === 'signup') {
      const n = Number(max);
      send(house, { kind: 'signup.new', ...base, ...(max && n >= 1 ? { max: Math.min(128, Math.floor(n)) } : {}) });
      return done();
    }
    if (type === 'ask') {
      send(house, { kind: 'ask.new', ...base });
      return done();
    }
    if (options.some((o) => safeLink(o.link) === null && o.link.trim() !== '')) return toast('ลิงก์ต้องขึ้นต้นด้วย https://');
    setBusy(true);
    try {
      const out = [];
      for (const o of options) {
        const pic = o.pic ? (await api.upload(house.id, o.pic, { quiet: true })).id : undefined;
        out.push({ name: o.name, ...(o.link.trim() ? { link: o.link.trim() } : {}), ...(pic ? { pic } : {}) });
      }
      send(house, { kind: 'choice.new', ...base, options: out, multi, named, ...(addable ? { open: true } : {}) });
      done();
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <h4>
        <Icon name={MARK[type]} /> {KIND[type]}
      </h4>
      <label>
        หัวข้อ
        <input required maxLength={80} value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
      </label>
      {type === 'choice' && (
        <>
          <small>ตัวเลือก (ใส่ชื่อ ลิงก์ และรูปได้)</small>
          {options.map((o, i) => (
            <div key={i} class="vote-draft">
              <input
                required
                maxLength={60}
                placeholder={`ตัวเลือกที่ ${i + 1}`}
                aria-label={`ชื่อตัวเลือกที่ ${i + 1}`}
                value={o.name}
                onInput={(e) => setOpt(i, { name: e.currentTarget.value })}
              />
              <input
                type="url"
                maxLength={300}
                placeholder="ลิงก์ https:// (ไม่ใส่ก็ได้)"
                aria-label={`ลิงก์ตัวเลือกที่ ${i + 1}`}
                value={o.link}
                onInput={(e) => setOpt(i, { link: e.currentTarget.value })}
              />
              <label class="vote-file">
                <Icon name="photo" /> {o.pic ? o.pic.name : 'รูป'}
                <input
                  type="file"
                  accept={INLINE_IMAGE_TYPES.join(',')}
                  aria-label={`รูปตัวเลือกที่ ${i + 1}`}
                  onChange={(e) => {
                    const f = e.currentTarget.files?.[0] ?? null;
                    if (f && f.size > MAX_FILE_BYTES) return toast('รูปใหญ่เกินไป');
                    setOpt(i, { pic: f });
                  }}
                />
              </label>
              {options.length > (addable ? 1 : VOTE_OPTION_MIN) && (
                <button
                  type="button"
                  class="btn sm"
                  aria-label={`ลบตัวเลือกที่ ${i + 1}`}
                  onClick={() => setOptions(options.filter((_, j) => j !== i))}
                >
                  ลบ
                </button>
              )}
            </div>
          ))}
          {options.length < VOTE_OPTION_MAX && (
            <button type="button" class="btn sm" onClick={() => setOptions([...options, emptyDraft()])}>
              ＋ เพิ่มตัวเลือก (สูงสุด {VOTE_OPTION_MAX})
            </button>
          )}
        </>
      )}
      {type === 'signup' && (
        <label>
          จำกัดจำนวนคน (ไม่ใส่ = ไม่จำกัด)
          <input type="number" min={1} max={128} value={max} onInput={(e) => setMax(e.currentTarget.value)} />
        </label>
      )}
      <small>เปิดกี่วัน</small>
      <div class="social-line">
        {DURATIONS.map((d) => (
          <button key={d} type="button" class="social-option" aria-pressed={days === d} onClick={() => setDays(d)}>
            {d} วัน
          </button>
        ))}
        <button type="button" class="social-option" aria-pressed={days === 0} onClick={() => setDays(0)}>
          กำหนดเอง
        </button>
      </div>
      {days === 0 && (
        <input
          type="datetime-local"
          required
          aria-label="เวลาปิด"
          min={localTime(house.serverNow())}
          max={localTime(house.serverNow() + 30 * DAY)}
          value={custom}
          onInput={(e) => setCustom(e.currentTarget.value)}
        />
      )}
      {type === 'choice' && (
        <>
          <label class="vote-check">
            <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.currentTarget.checked)} />
            เลือกได้หลายข้อ
          </label>
          <label class="vote-check">
            <input type="checkbox" checked={named} onChange={(e) => setNamed(e.currentTarget.checked)} />
            โชว์ชื่อคนโหวต
          </label>
          <label class="vote-check">
            <input type="checkbox" checked={addable} onChange={(e) => setAddable(e.currentTarget.checked)} />
            ให้คนอื่นเพิ่มตัวเลือกได้
          </label>
          {addable && <small>เปิดไว้แล้ว ใส่ตัวเลือกแค่ 1 ข้อก็ได้ (ปกติต้องอย่างน้อย 2) และรวมทั้งหมดได้ไม่เกิน 20 ข้อ</small>}
        </>
      )}
      <label class="vote-check">
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.currentTarget.checked)} />
        แชร์การ์ดเข้าแชทห้องนี้ด้วย
      </label>
      <small>ทุกคนในบ้านเห็นรายการโหวตนี้ในหน้ากิจกรรม แม้จะแชร์การ์ดเข้าห้องแชทที่จำกัดสมาชิก</small>
      <div class="social-line">
        <button type="submit" class="btn primary" disabled={busy}>
          {busy ? 'กำลังสร้าง…' : 'สร้างโหวต'}
        </button>
        <button type="button" class="btn" onClick={done}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

type Filter = 'all' | 'open' | 'closed';

/** The list of the tab "โหวต". `timePoll` is the older vote-for-a-time screen, shown unchanged. */
export function VotesPane({ house, timePoll }: { house: HouseSession; timePoll: () => ComponentChildren }) {
  useVisibleTick(30_000);
  const { votes = [], polls } = house.social.value;
  const now = house.serverNow();
  const [filter, setFilter] = useState<Filter>('all');
  const [mode, setMode] = useState<'list' | 'pick' | 'time' | 'choice' | 'signup' | 'ask'>('list');
  const [openId, setOpenId] = useState(0);
  if (mode === 'time')
    return (
      <>
        <button type="button" class="btn sm" onClick={() => setMode('list')}>
          ← รายการโหวต
        </button>
        {timePoll()}
      </>
    );
  if (mode === 'choice' || mode === 'signup' || mode === 'ask')
    return <Create house={house} type={mode} done={() => setMode('list')} />;
  const openCount = votes.filter((x) => isOpen(x, now)).length + polls.length;
  const shown = votes.filter((x) => filter === 'all' || isOpen(x, now) === (filter === 'open'));
  return (
    <>
      <MapSide />
      <div class="social-line">
        {(
          [
            ['all', 'ทั้งหมด'],
            ['open', `เปิดอยู่ ${openCount}`],
            ['closed', 'ปิดแล้ว'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            class="social-option"
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
        <button type="button" class="btn primary sm" onClick={() => setMode('pick')}>
          ＋ สร้างใหม่
        </button>
      </div>
      {mode === 'pick' && (
        <article>
          <h4>สร้างโหวตแบบไหน</h4>
          <div class="social-line">
            {(['choice', 'signup', 'ask'] as const).map((k) => (
              <button key={k} type="button" class="btn" onClick={() => setMode(k)}>
                <Icon name={MARK[k]} /> {KIND[k]}
              </button>
            ))}
            <button type="button" class="btn" onClick={() => setMode('time')}>
              <Icon name="calendar" /> เวลานัด
            </button>
          </div>
        </article>
      )}
      {filter !== 'closed' &&
        polls.map((p) => (
          <article key={`t${p.id}`}>
            <h4>
              <Icon name="calendar" /> {p.title}
            </h4>
            <small>เวลานัด (แบบเดิม) · โดย {p.name}</small>
            <button type="button" class="btn sm" onClick={() => setMode('time')}>
              เปิด
            </button>
          </article>
        ))}
      {shown.map((x) => (
        <article key={x.id} class="vote-item">
          {openId === x.id ? (
            <>
              <Item house={house} x={x} />
              <button type="button" class="btn sm" onClick={() => setOpenId(0)}>
                พับเก็บ
              </button>
            </>
          ) : (
            <button type="button" class="vote-head" onClick={() => setOpenId(x.id)}>
              <b>
                <Icon name={MARK[x.type]} /> {x.title}
              </b>
              <small>{voteSummary(x, now)}</small>
            </button>
          )}
        </article>
      ))}
      {shown.length === 0 && (filter === 'closed' || polls.length === 0) && (
        <p class="muted">ยังไม่มีรายการ กด ＋ สร้างใหม่ เพื่อเริ่มโหวต</p>
      )}
    </>
  );
}
