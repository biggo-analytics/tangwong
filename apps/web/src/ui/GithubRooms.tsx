import { MEET_ZONE, type MeetChat } from '@tangwong/meeting';
import type { Channel, GhMeet, GhRoomFeed } from '@tangwong/protocol';
import { FEED_LEVELS, type FeedConfig, type FeedLevel } from '@tangwong/protocol/team';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import '../styles/gh-chat.css';
import { Icon, useOutsideClose } from './common';
import { SettingGroup } from './Push';

export { FeedCardRow, FeedGroup } from './FeedCard';

// GitHub in the chat rooms (ADR 0040): the owner's list of repositories in the house settings, and, per chat room,
// which of them the room hears from and what each one reports.

const short = (repo: string) => repo.split('/')[1] ?? repo;
const LEVEL_TEXT: Record<FeedLevel, string> = { off: 'ปิด', fail: 'เฉพาะที่ไม่ผ่าน', all: 'ทุกอย่าง' };
const BRANCH_TEXT: Record<FeedConfig['branches'], [string, string]> = {
  'main-prs': ['main + PR', 'main และทุก PR'],
  main: ['เฉพาะ main', ''],
  custom: ['กำหนดเอง', 'เช่น release/*'],
};
const SWITCHES: ['pr' | 'review' | 'ciFail' | 'ciPass' | 'deploy' | 'push', string, string][] = [
  ['pr', 'PR เปิด / merge', ''],
  ['review', 'รีวิว', 'อนุมัติ หรือขอให้แก้'],
  ['ciFail', 'CI ล้ม', ''],
  ['ciPass', 'CI ผ่าน', ''],
  ['deploy', 'deploy', 'สำเร็จหรือไม่สำเร็จ'],
  ['push', 'push ตรงเข้า branch', ''],
];
const summary = (cfg: FeedConfig) =>
  [
    ...SWITCHES.filter(([k]) => cfg[k]).map(([, text]) => text),
    cfg.branches === 'custom' && cfg.pattern ? cfg.pattern : BRANCH_TEXT[cfg.branches][0],
  ].join(' · ');

/** A dropdown that opens a popover list under its button (not a native select). */
function Pick(props: {
  label: string;
  value: string;
  items: { id: string; text: string; hint?: string; on: boolean }[];
  onPick: (id: string) => void;
  /** Keep the list open after a pick (several can be ticked). */
  multi?: boolean;
  icon?: string;
  empty?: string;
  /** Open the list above the button (a button at the bottom of a panel). */
  up?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  return (
    <div class="ghpick" ref={box}>
      <button
        type="button"
        class="ghdd"
        aria-label={props.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {props.icon && <Icon name={props.icon} />}
        <b>{props.value}</b>
        <Icon name="down" />
      </button>
      {open && (
        <div
          class={props.up ? 'ghpop up' : 'ghpop'}
          role="listbox"
          aria-label={props.label}
          aria-multiselectable={props.multi || undefined}
        >
          {!props.items.length && <p class="muted">{props.empty ?? 'ไม่มีรายการ'}</p>}
          {props.items.map((i) => (
            <button
              type="button"
              role="option"
              aria-selected={i.on}
              class={i.on ? 'on' : ''}
              key={i.id}
              onClick={() => {
                props.onPick(i.id);
                if (!props.multi) setOpen(false);
              }}
            >
              <span>
                {i.text}
                {i.hint && <small>{i.hint}</small>}
              </span>
              {i.on && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Feed(props: { house: HouseSession; ch: number; feed: GhRoomFeed; manage: boolean }) {
  const { house, ch, feed, manage } = props;
  const [open, setOpen] = useState(false);
  const set = (next: Partial<FeedConfig>) =>
    house.send({ t: 'gh', action: { op: 'cfg', ch, repo: feed.repo, cfg: { ...feed.cfg, ...next } } });
  return (
    <div class={`ghacc${open ? ' open' : ''}`}>
      <button type="button" class="ghah" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="ghic">
          <Icon name="link" />
        </span>
        <span class="ghnm">
          <b>{short(feed.repo)}</b>
          <small>{summary(feed.cfg)}</small>
        </span>
        <span class="ghchev">
          <Icon name="down" />
        </span>
      </button>
      {open && (
        <div class="ghab">
          <div class="nscard">
            {SWITCHES.map(([k, label, hint]) => (
              <label class="nsrow ghsw" key={k}>
                <span class="bp-t">
                  <b>{label}</b>
                  {hint && <small>{hint}</small>}
                </span>
                <input
                  type="checkbox"
                  class="tg"
                  aria-label={label}
                  disabled={!manage}
                  checked={feed.cfg[k]}
                  onChange={(e) => set({ [k]: e.currentTarget.checked })}
                />
              </label>
            ))}
            <div class="nsrow ghbranch">
              <span class="bp-t">
                <b>branch</b>
              </span>
              {manage ? (
                <Pick
                  label="branch ที่แสดง"
                  value={BRANCH_TEXT[feed.cfg.branches][0]}
                  items={(Object.keys(BRANCH_TEXT) as FeedConfig['branches'][]).map((k) => ({
                    id: k,
                    text: BRANCH_TEXT[k][0],
                    hint: BRANCH_TEXT[k][1],
                    on: feed.cfg.branches === k,
                  }))}
                  onPick={(k) => set({ branches: k as FeedConfig['branches'] })}
                />
              ) : (
                <span>{BRANCH_TEXT[feed.cfg.branches][0]}</span>
              )}
            </div>
            {manage && feed.cfg.branches === 'custom' && (
              <input
                class="ghpattern"
                aria-label="ชื่อ branch (คั่นด้วยจุลภาค)"
                placeholder="release/*, hotfix"
                maxLength={100}
                pattern="[A-Za-z0-9._/*,\-]*"
                value={feed.cfg.pattern}
                onChange={(e) => set({ pattern: e.currentTarget.value.replace(/\s/g, '') })}
              />
            )}
            {manage && (
              <button
                type="button"
                class="ghdel"
                onClick={() => house.send({ t: 'gh', action: { op: 'del', ch, repo: feed.repo } })}
              >
                <Icon name="trash" />
                ลบ {short(feed.repo)} ออกจากห้องนี้
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Only on a test server (`GhState.sample`): posts made-up news, so the cards can be seen without GitHub. */
function SampleNews({ house, repo }: { house: HouseSession; repo: string }) {
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api.githubSample(house.id, repo);
      toast('ส่งแล้ว กดยกเลิกเพื่อกลับไปดูในห้องแชท');
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="ghsample">
      <button type="button" class="btn" disabled={busy} onClick={() => void send()}>
        <Icon name="send" />
        ส่งอัปเดตตัวอย่าง
      </button>
      <small>มีเฉพาะเครื่องทดลอง ข่าวขึ้นตามสวิตช์ของ {short(repo)} ถ้าอยากเห็น push ให้เปิดสวิตช์ push ก่อน</small>
    </div>
  );
}

/** In a chat room's settings: the repositories this room hears from, each with its own switches. */
export function GithubRoomFeeds({ house, room }: { house: HouseSession; room: Channel }) {
  useEffect(() => {
    house.send({ t: 'gh', action: { op: 'state', ch: room.id } });
  }, [room.id]);
  const gh = house.gh.value;
  const rm = gh?.room?.ch === room.id ? gh.room : undefined;
  if (!gh || !rm || (!rm.feeds.length && !rm.manage)) return null;
  const left = gh.repos.filter((r) => !r.lost && !rm.feeds.some((f) => f.repo === r.repo));
  return (
    <section class="ghfeeds" aria-label="ข้อความจาก GitHub">
      <h6>ห้องนี้รับจาก GitHub</h6>
      {rm.feeds.map((f) => (
        <Feed key={f.repo} house={house} ch={room.id} feed={f} manage={rm.manage} />
      ))}
      {rm.manage && (
        <Pick
          label={rm.feeds.length ? 'รับจาก repo อื่น' : 'เพิ่ม repo'}
          value={rm.feeds.length ? 'รับจาก repo อื่น' : 'เพิ่ม repo'}
          icon="plus"
          items={left.map((r) => ({ id: r.repo, text: r.repo, on: false }))}
          empty={gh.repos.length ? 'เพิ่มคลังโค้ดของบ้านครบแล้ว' : 'เจ้าของบ้านเชื่อม GitHub ได้ในการตั้งค่าบ้าน'}
          onPick={(repo) => house.send({ t: 'gh', action: { op: 'add', ch: room.id, repo } })}
        />
      )}
      {gh.sample && !!rm.feeds.length && <SampleNews house={house} repo={rm.feeds[0]!.repo} />}
      {!!rm.feeds.length && (
        <div class="ghlevel">
          <span>แจ้งเตือนฉัน</span>
          <Pick
            label="แจ้งเตือนฉันเรื่อง GitHub ของห้องนี้"
            value={LEVEL_TEXT[rm.level]}
            items={FEED_LEVELS.map((l) => ({ id: l, text: LEVEL_TEXT[l], on: rm.level === l }))}
            onPick={(l) => house.send({ t: 'gh', action: { op: 'level', ch: room.id, level: l as FeedLevel } })}
          />
        </div>
      )}
    </section>
  );
}

// where GitHub picks the repositories of the app, per house, for when the settings are closed and opened again
export function GithubHouse({ house, houseId }: { house: HouseSession; houseId: string }) {
  const [busy, setBusy] = useState(false);
  // pressed step 2: the sign-in tab is open
  const [asked, setAsked] = useState(false);
  // pressed step 1: the GitHub page is open
  const [went, setWent] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [sure, setSure] = useState('');
  useEffect(() => {
    house.send({ t: 'gh', action: { op: 'state' } });
  }, [houseId]);
  const gh = house.gh.value;
  const reload = () => house.send({ t: 'gh', action: { op: 'state' } });
  // after GitHub: coming back to this tab loads what it offered, without another press
  useEffect(() => {
    if (!asked && !went) return;
    window.addEventListener('focus', reload);
    // the tab GitHub used may close without this one hearing of it: ask again for two minutes
    let left = asked ? 40 : 0;
    const poll = setInterval(() => {
      if (left-- > 0) reload();
    }, 3000);
    return () => {
      window.removeEventListener('focus', reload);
      clearInterval(poll);
    };
  }, [asked, went]);
  if (!gh || gh.room || (!gh.canConnect && !gh.repos.length)) return null;
  const start = async () => {
    setBusy(true);
    // the tab opens in the press itself (a tab opened later is blocked), then goes to GitHub
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const r = await api.githubStart(houseId);
      setAsked(true);
      setWent(false);
      if (tab) tab.location.href = r.url;
    } catch (e) {
      tab?.close();
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const offered = gh.offered ?? [];
  // three looks: nothing fetched yet, fetched with new repositories, fetched with nothing new
  const fresh = offered.length > 0;
  const none = !fresh && !!gh.pulled && !went;
  const one = !fresh && !went;
  const two = !fresh && went;
  const row = (children: ComponentChildren, key: string) => (
    <div class="nsrow ghrepo" key={key}>
      {children}
    </div>
  );
  return (
    <SettingGroup title="GitHub">
      <p class="ghhelp">บ้านอ่านได้อย่างเดียว ใช้ดูอัปเดต PR, CI และ deploy ในห้องแชท</p>
      {gh.repos.map((r) =>
        row(
          <>
            <span class="ghic">
              <Icon name="link" />
            </span>
            <span class="bp-t">
              <b>{r.repo}</b>
              <small>{r.rooms ? `ใช้ใน ${r.rooms} ห้อง` : 'ยังไม่มีห้องใช้'}</small>
            </span>
            <span class={`ghbadge${r.lost ? ' bad' : ''}`}>{r.lost ? 'ขาดการเชื่อม' : 'เชื่อมแล้ว'}</span>
            {sure === r.repo ? (
              <button
                type="button"
                class="btn sm stop"
                onClick={() => {
                  house.send({ t: 'gh', action: { op: 'forget', repo: r.repo } });
                  setSure('');
                }}
              >
                ยืนยันเอาออก
              </button>
            ) : (
              gh.canConnect && (
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={`เอา ${r.repo} ออกจากบ้าน`}
                  title="เอาออกจากบ้าน"
                  onClick={() => setSure(r.repo)}
                >
                  <Icon name="trash" />
                </button>
              )
            )}
          </>,
          r.repo,
        ),
      )}
      {gh.canConnect && (
        <>
          <div class="nsrow ghstep">
            <span class={`ghnu${one ? ' on' : ''}`}>{went ? <Icon name="check" /> : 1}</span>
            <div class="ghsb">
              <b>อนุญาตในหน้า GitHub</b>
              <p>
                {two
                  ? 'เปิดหน้า GitHub ในแท็บใหม่แล้ว ติ๊กเสร็จให้กลับมากดขั้น 2'
                  : 'ติ๊ก repo ที่ให้ตั้งวงอ่านได้ ถ้าเคยติ๊กไว้แล้วข้ามไปขั้น 2 ได้เลย'}
              </p>
              {gh.install ? (
                <a
                  class={`btn sm${one ? ' primary' : ''}`}
                  href={gh.install}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setWent(true)}
                >
                  <Icon name="link" />
                  ไปติ๊กที่ GitHub
                </a>
              ) : (
                <button type="button" class="btn sm" disabled>
                  <Icon name="link" />
                  ไปติ๊กที่ GitHub
                </button>
              )}
            </div>
          </div>
          <div class="nsrow ghstep">
            <span class={`ghnu${two || fresh || busy ? ' on' : ''}`}>2</span>
            <div class="ghsb" aria-live="polite">
              <b>เลือกเข้าบ้าน</b>
              <p>ดึงชื่อ repo ที่ติ๊กไว้มาให้เลือก</p>
              <button
                type="button"
                class={`btn sm${two ? ' primary' : ''}`}
                disabled={busy}
                onClick={() => void start()}
              >
                <Icon name="download" />
                {busy ? 'กำลังดึงรายชื่อ' : fresh || none ? 'ดึงรายชื่ออีกครั้ง' : 'ดึงรายชื่อมาเลือก'}
              </button>
              {fresh && (
                <div class="ghoffer">
                  <p>เจอ repo ใหม่ {offered.length} อัน เลือกอันที่จะเพิ่ม</p>
                  {offered.map((repo) => (
                    <label key={repo}>
                      <input
                        type="checkbox"
                        checked={ticked.includes(repo)}
                        onChange={() =>
                          setTicked(ticked.includes(repo) ? ticked.filter((x) => x !== repo) : [...ticked, repo])
                        }
                      />
                      {repo}
                    </label>
                  ))}
                  <button
                    type="button"
                    class="btn sm primary"
                    disabled={!ticked.length}
                    onClick={() => {
                      house.send({ t: 'gh', action: { op: 'pick', repos: ticked } });
                      setTicked([]);
                    }}
                  >
                    {ticked.length ? `เพิ่ม ${ticked.length} repo เข้าบ้าน` : 'ติ๊กอย่างน้อย 1 อัน'}
                  </button>
                  <small>รายชื่อนี้ใช้ได้ 10 นาที ถ้าหมดเวลาให้ดึงใหม่</small>
                </div>
              )}
              {none && (
                <div class="ghoffer">
                  <p>ดึงแล้ว ไม่มี repo ใหม่</p>
                  <p>ถ้ายังไม่เห็นอันที่ต้องการ ให้กลับไปติ๊กในขั้น 1 แล้วดึงอีกครั้ง บัญชี GitHub ของคุณต้องมีสิทธิ์เขียน repo นั้นด้วย</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </SettingGroup>
  );
}

const FEED_SWITCHES: [keyof FeedConfig & ('pr' | 'review' | 'ciFail' | 'ciPass' | 'deploy' | 'push'), string][] = [
  ['pr', 'PR เปิด / merge'],
  ['review', 'รีวิว (อนุมัติ / ขอแก้)'],
  ['ciFail', 'CI ล้ม'],
  ['ciPass', 'CI ผ่าน'],
  ['deploy', 'deploy สำเร็จ / ล้ม'],
  ['push', 'push ตรงเข้า branch'],
];

/** In a room with GitHub connected: what reaches me, and (for the room's admins) what the room shows. */
export function FeedControls({ house }: { house: HouseSession }) {
  const room = house.meetAt.value;
  const at = room === MEET_ZONE ? {} : { room };
  const f = house.feeds.value[room];
  // the drawer is only for people the room's project is open to; the others never learn that a feed exists
  if (!f?.on || !f.member) return null;
  const setCfg = (next: Partial<FeedConfig>) => house.send({ t: 'mt.feed.set', cfg: { ...f.cfg, ...next }, ...at });
  return (
    <details class="gfeed">
      <summary>ข้อความจาก GitHub</summary>
      <label class="gfeed-row">
        แจ้งเตือนฉัน
        <select
          aria-label="ข้อความจาก GitHub"
          value={f.level}
          onChange={(e) => house.send({ t: 'mt.feed.level', level: e.currentTarget.value as FeedLevel, ...at })}
        >
          {FEED_LEVELS.map((l) => (
            <option key={l} value={l}>
              {LEVEL_TEXT[l]}
            </option>
          ))}
        </select>
      </label>
      {f.admin ? (
        <fieldset class="gfeed-admin">
          <legend>ห้องนี้แสดง (ผู้ดูแลตั้งได้)</legend>
          {FEED_SWITCHES.map(([k, text]) => (
            <label class="gfeed-row" key={k}>
              {text}
              <input type="checkbox" checked={f.cfg[k]} onChange={(e) => setCfg({ [k]: e.currentTarget.checked })} />
            </label>
          ))}
          <label class="gfeed-row">
            branch
            <select
              aria-label="branch ที่แสดง"
              value={f.cfg.branches}
              onChange={(e) => setCfg({ branches: e.currentTarget.value as FeedConfig['branches'] })}
            >
              <option value="main">เฉพาะ branch หลัก</option>
              <option value="main-prs">branch หลัก + ทุก PR</option>
              <option value="custom">กำหนดเอง</option>
            </select>
          </label>
          {f.cfg.branches === 'custom' && (
            <input
              aria-label="ชื่อ branch (คั่นด้วยจุลภาค)"
              placeholder="release/*, hotfix"
              maxLength={100}
              pattern="[A-Za-z0-9._/*,\- ]*"
              value={f.cfg.pattern}
              onChange={(e) => setCfg({ pattern: e.currentTarget.value.replace(/\s/g, '') })}
            />
          )}
        </fieldset>
      ) : (
        <small>ผู้ดูแลห้องเลือกได้ว่าจะแสดงเหตุการณ์ใด</small>
      )}
    </details>
  );
}

/** In the meeting room's chat: which chat room's GitHub cards to show (all, one room, or none). */
export function GhFilter(props: {
  messages: readonly MeetChat[];
  value: 'all' | 'hide' | number;
  onChange: (v: 'all' | 'hide' | number) => void;
}) {
  const { messages: all, value, onChange } = props;
  const origins = [...new Map(all.flatMap((m) => (m.src ? [[m.src.ch, m.src.name] as const] : []))).entries()].map(
    ([ch, name]) => ({ ch, name }),
  );
  const text =
    value === 'all'
      ? 'ทั้งหมด'
      : value === 'hide'
        ? 'ซ่อนการ์ด GitHub'
        : `# ${origins.find((o) => o.ch === value)?.name ?? ''}`;
  return (
    <div class="ghfilter">
      <span>GitHub</span>
      <Pick
        label="กรองการ์ด GitHub"
        value={text}
        items={[
          { id: 'all', text: 'ทั้งหมด', on: value === 'all' },
          ...origins.map((o) => ({ id: String(o.ch), text: `# ${o.name}`, on: value === o.ch })),
          { id: 'hide', text: 'ซ่อนการ์ด GitHub', on: value === 'hide' },
        ]}
        onPick={(id) => onChange(id === 'all' || id === 'hide' ? id : Number(id))}
      />
    </div>
  );
}

/** In a meeting room's settings (the people who run it): which chat rooms' GitHub cards it shows. */
export function GithubMeet({ house, meet }: { house: HouseSession; meet: GhMeet }) {
  const set = (chs: number[]) =>
    house.send({ t: 'gh', action: { op: 'mset', ...(meet.room === MEET_ZONE ? {} : { room: meet.room }), chs } });
  return (
    <div class="ghmeet">
      <span>แสดงการ์ดจาก</span>
      <Pick
        label="แสดงการ์ดจากห้องแชท"
        value={meet.chs.length ? `${meet.chs.length} ห้อง` : 'ไม่แสดง'}
        multi
        up
        items={meet.rooms.map((r) => ({ id: String(r.ch), text: `# ${r.name}`, on: meet.chs.includes(r.ch) }))}
        onPick={(id) => {
          const ch = Number(id);
          set(meet.chs.includes(ch) ? meet.chs.filter((c) => c !== ch) : [...meet.chs, ch]);
        }}
      />
    </div>
  );
}
