import { dayKey, MEET_ZONE, thaiDay } from '@tangwong/meeting';
import { type Member, roomZone } from '@tangwong/protocol';
import {
  adminExtra,
  EXTRA_FEATURES,
  providerOf,
  type TeamAction,
  type TeamFeature,
  type TeamView,
  teamLabels,
} from '@tangwong/protocol/team';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { lazyOf } from '../../lib/lazy';
import { useVisibleTick } from '../../lib/visible-tick';
import { Icon } from '../common';
import { Availability } from './Availability';
import { ConnectionNotices } from './Connections';
import { Extras } from './Extras';
import { MeetingIntake } from './Intake';
import type { TeamProps } from './OpenTeam';
import { HelpMeeting } from './PeopleNow';
import { Portfolio } from './Portfolio';
import { ConnectedWork, Provider } from './Providers';
import { features, requiresWork, Settings } from './Settings';
import { Share } from './Share';
import { SlackInbox } from './SlackInbox';
import { External, type Panel, type Screen } from './shared';
import { Dashboard, Work } from './Work';
import './team.css';

const ProjectLinks = lazyOf(() => import('./ProjectLinks').then((m) => m.ProjectLinks));
const Automation = lazyOf(() => import('./Automation').then((m) => m.Automation));
const Resources = lazyOf(() => import('./Resources').then((m) => m.Resources));
const Executive = lazyOf(() => import('./Executive').then((m) => m.Executive));
const Intelligence = lazyOf(() => import('./Intelligence').then((m) => m.Intelligence));
const screenName = (key: Screen) => (key === 'settings' ? 'ตั้งค่าห้อง' : teamLabels[key]);
const icons: Record<TeamFeature, string> = {
  manager: 'bulb',
  search: 'search',
  automation: 'shuffle',
  workload: 'friends',
  timesheet: 'timer',
  executive: 'target',
  work: 'list',
  dashboard: 'target',
  meeting: 'meet',
  morning: 'sun',
  evening: 'moon',
  help: 'hand',
  room: 'folder',
  trello: 'desk',
  github: 'shuffle',
  slack: 'send',
  line: 'bell',
  release: 'check',
  knowledge: 'bulb',
  support: 'head',
  calendar: 'calendar',
  availability: 'timer',
  content: 'image',
  leave: 'coffee',
  overtime: 'live',
  crm: 'note',
  hiring: 'userplus',
  checkin: 'pin',
};
type Room = { zone: string; name: string };
type Props = TeamProps & { rooms: Room[]; switchTo: (value: string) => void };

/** Private views are never persisted in the PWA. Reads and writes are serialized per open room.
 * A socket invalidation during a request schedules one fresh read, never a retry of a write. */
function useRoom({ house, zone }: Props) {
  const [view, set] = useState<TeamView>();
  const [error, fail] = useState('');
  const [notice, note] = useState('');
  const [receipt, show] = useState<string>();
  const [busy, wait] = useState(false);
  const inFlight = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const notified = useRef(0);
  const revision = useRef(0);
  const destinations = useRef<TeamView['destinations']>(undefined);
  const run = useCallback(
    async function request(action?: TeamAction, retainError = false): Promise<boolean> {
      if (!['open', 'connecting', 'retrying'].includes(house.status.peek())) return false;
      if (inFlight.current) {
        if (!action) pending.current = true;
        return false;
      }
      const controller = new AbortController();
      inFlight.current = controller;
      wait(true);
      if (action) {
        note('');
        show(undefined);
      }
      const timeout = setTimeout(() => controller.abort(), 25_000);
      let success = false;
      const path = `/api/houses/${encodeURIComponent(house.id)}/team/${encodeURIComponent(zone)}`;
      try {
        const destination =
          action?.kind === 'provider' && !action.action.op.endsWith('Sync')
            ? destinations.current?.[providerOf(action.action)]
            : undefined;
        const response = await fetch(path, {
          method: action ? 'POST' : 'GET',
          credentials: 'same-origin',
          mode: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          headers: { 'X-TW-Viewer': house.uid, ...(action ? { 'Content-Type': 'application/json' } : {}) },
          signal: controller.signal,
          body: action ? JSON.stringify({ revision: revision.current, action, destination }) : undefined,
        });
        const data = (await response.json()) as TeamView & { error?: string };
        if (controller !== inFlight.current) return false;
        if (!response.ok || data.error) {
          if (!action || data.error === 'account_changed' || [401, 403, 404].includes(response.status)) {
            set(undefined);
            show(undefined);
            note('');
          }
          if (data.error === 'account_changed') {
            fail('บัญชีเปลี่ยนแล้ว โหลดหน้าใหม่');
            return false;
          }
          if (action && (action.kind === 'provider' || response.status === 409)) pending.current = true;
          fail(
            typeof data.error === 'string' && /[ก-๙]/.test(data.error)
              ? data.error
              : response.status === 403
                ? 'ยังไม่ได้อยู่ในทีมนี้ ขอให้ผู้ดูแลห้องเพิ่มคุณเข้าทีม'
                : response.status === 429
                  ? 'ทำรายการถี่เกินไป ลองอีกครั้งภายหลัง'
                  : 'ทำรายการไม่ได้ กรุณาลองใหม่',
          );
          return false;
        }
        if (
          data.zone !== zone ||
          !Array.isArray(data.enabled) ||
          !Array.isArray(data.people) ||
          !Number.isInteger(data.revision)
        )
          throw new Error();
        // A later change (including removal) can race an older GET. Do not show a stale
        // snapshot or reopen a document while the scheduled recheck is outstanding.
        if (!action && (pending.current || notified.current > data.revision)) return false;
        revision.current = data.revision;
        destinations.current = data.destinations;
        set(data);
        success = true;
        if (!retainError) fail('');
        if (action) {
          show(data.receipt);
          note(
            action.kind !== 'provider'
              ? 'บันทึกแล้ว'
              : action.action.op.endsWith('Sync')
                ? 'ดึงข้อมูลแล้ว'
                : 'ปลายทางรับรายการแล้ว',
          );
        }
        return true;
      } catch {
        if (controller !== inFlight.current) return false;
        if (!action) {
          set(undefined);
          show(undefined);
          note('');
        } else pending.current = true;
        fail(action ? 'ยังยืนยันผลไม่ได้ ตรวจสอบรายการล่าสุดและปลายทางก่อนส่งซ้ำ' : 'โหลดข้อมูลไม่ได้ กรุณาลองอีกครั้ง');
        return false;
      } finally {
        clearTimeout(timeout);
        if (controller === inFlight.current) {
          inFlight.current = null;
          wait(false);
          // A mutation can be echoed over the socket before its HTTP reply. Skip a
          // second download when that reply already contains the announced revision.
          const refresh = pending.current || notified.current > revision.current;
          notified.current = 0;
          if (refresh) {
            pending.current = false;
            void request(undefined, !!action && !success);
          }
        }
      }
    },
    [house, zone],
  );
  useEffect(() => {
    let first = true;
    const off = house.teamChanges.subscribe((change) => {
      if (!first && change?.zone === zone) {
        if (change.revision === undefined) void run();
        else if (change.revision > revision.current) {
          if (inFlight.current) notified.current = Math.max(change.revision, notified.current);
          else void run();
        }
      }
      first = false;
    });
    // A reconnect can skip a change, including removal from the project.
    const status = house.status.subscribe((s) => {
      if (s === 'open') void run();
      else if (s !== 'connecting' && s !== 'retrying') {
        inFlight.current?.abort();
        inFlight.current = null;
        pending.current = false;
        notified.current = 0;
        revision.current = 0;
        set(undefined);
        show(undefined);
        note('');
        wait(false);
      }
    });
    if (house.status.peek() === 'connecting' || house.status.peek() === 'retrying') void run();
    const resume = () => {
      if (!document.hidden) void run();
    };
    document.addEventListener('visibilitychange', resume);
    return () => {
      off();
      status();
      document.removeEventListener('visibilitychange', resume);
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [house, zone, run]);
  const refresh = () => {
    fail('');
    show(undefined);
    note('');
    void run();
  };
  return { view, busy, error, notice, receipt, refresh, send: run };
}

function ScreenBody(props: Panel & Props & { screen: Screen }) {
  const { view, screen } = props;
  if (screen !== 'settings' && requiresWork.includes(screen) && !view.enabled.includes('work'))
    return <p>เปิดงานของฉันในตั้งค่าห้องเพื่อใช้งานส่วนนี้</p>;
  switch (screen) {
    case 'automation':
      return view.admin ? <Automation {...props} /> : null;
    case 'executive':
      return view.admin ? <Executive {...props} /> : null;
    case 'workload':
    case 'timesheet':
      return <Resources {...props} feature={screen} />;
    case 'manager':
    case 'search':
      return <Intelligence {...props} feature={screen} />;
    case 'settings':
      return view.admin ? (
        <>
          <small>
            รหัสบ้าน {props.house.id} · รหัสห้อง {view.zone}
          </small>
          <Settings {...props} />
        </>
      ) : null;
    case 'work':
      return (
        <>
          <Work {...props} mode={screen} />
          <ConnectedWork {...props} />
        </>
      );
    case 'morning':
    case 'evening':
      return (
        <>
          <Work {...props} mode={screen} />
          <Share {...props} mode={screen} />
        </>
      );
    case 'help':
      return (
        <>
          <HelpMeeting {...props} />
          <Work {...props} mode={screen} />
        </>
      );
    case 'meeting':
      return <MeetingIntake {...props} />;
    case 'dashboard':
      return (
        <>
          <Dashboard {...props} />
          <Portfolio {...props} />
        </>
      );
    case 'room':
      return <ProjectLinks {...props} />;
    case 'availability':
      return <Availability {...props} />;
    case 'trello':
    case 'github':
      return <Provider {...props} service={screen} />;
    case 'slack':
      return (
        <>
          <Share {...props} mode={screen} />
          <SlackInbox {...props} />
        </>
      );
    case 'line':
      return <Share {...props} mode={screen} />;
    default:
      return <Extras view={view} uid={props.uid} feature={screen} send={props.send} />;
  }
}

function RoomTeam(props: Props) {
  const { house, zone, rooms, switchTo } = props;
  const { view, busy, error, notice, receipt, refresh, send } = useRoom(props);
  const [selected, open] = useState<Screen | undefined>(props.initial);
  useVisibleTick(60_000);
  const today = dayKey(house.serverNow());
  const visible = (f: TeamFeature) =>
    view?.enabled.includes(f) &&
    (!requiresWork.includes(f) || view.enabled.includes('work')) &&
    (view.admin ||
      (f !== 'automation' && f !== 'executive' && !EXTRA_FEATURES.some((extra) => extra === f && adminExtra(extra))));
  const menu: Screen[] = features.flatMap(([, items]) => items.filter(visible));
  if (view?.admin) menu.push('settings');
  const screen = selected && menu.includes(selected) ? selected : menu[0];
  return (
    <section class="team-hub" aria-label="พื้นที่ทีม">
      <div class="th-stack">
        <div class="th-bar">
          <div class="th-row">
            <select
              aria-label="ห้องของทีม"
              disabled={busy}
              value={zone}
              onChange={(e) => switchTo(e.currentTarget.value)}
            >
              {rooms.map((r) => (
                <option key={r.zone} value={r.zone}>
                  {r.name}
                </option>
              ))}
            </select>
            {view && (
              <>
                <b>{view.name}</b>
                <span class="th-badge">{view.owner ? 'เจ้าของบ้าน' : view.admin ? 'ผู้ดูแล' : 'สมาชิก'}</span>
              </>
            )}
          </div>
          <div class="th-row">
            <small>{thaiDay(today)} · เวลาไทย</small>
            <button type="button" class="th-btn" disabled={busy} onClick={refresh}>
              {busy ? 'กำลังโหลด…' : 'โหลดใหม่'}
            </button>
          </div>
        </div>
        {error ? (
          <div role="alert">
            {error}
            {!view && error.includes('สิทธิ์') && ' · เลือกห้องอื่นหรือขอให้ผู้ดูแลเพิ่มคุณเข้าทีม'}
          </div>
        ) : (
          notice && (
            <div class="th-row" role="status">
              <b class="th-good">{notice}</b>
              {receipt && <External url={receipt}>เปิดรายการ</External>}
            </div>
          )
        )}
      </div>
      {view && screen ? (
        <div class="th-panel">
          <nav class="th-rail" aria-label="เครื่องมือทีม">
            {features.map(
              ([title, items]) =>
                items.some(visible) && (
                  <div class="th-stack" key={title}>
                    <span class="th-muted">{title}</span>
                    {items.filter(visible).map((f) => (
                      <button
                        type="button"
                        key={f}
                        aria-current={screen === f ? 'page' : undefined}
                        onClick={() => open(f)}
                      >
                        <Icon name={icons[f]} />
                        {screenName(f)}
                      </button>
                    ))}
                  </div>
                ),
            )}
            {view.admin && (
              <button
                type="button"
                aria-current={screen === 'settings' ? 'page' : undefined}
                onClick={() => open('settings')}
              >
                <Icon name="gear" />
                ตั้งค่าห้อง
              </button>
            )}
          </nav>
          <select
            aria-label="เลือกเครื่องมือทีม"
            class="th-mobile"
            value={screen}
            onChange={(e) => open(e.currentTarget.value as Screen)}
          >
            {menu.map((f) => (
              <option key={f} value={f}>
                {screenName(f)}
              </option>
            ))}
          </select>
          <div class="th-scroll" key={JSON.stringify([screen, view.admin, view.enabled, view.destinations])}>
            <fieldset class="th-section th-stack" disabled={busy} aria-busy={busy}>
              <ConnectionNotices view={view} />
              {!EXTRA_FEATURES.some((extra) => extra === screen) && <h2>{screenName(screen)}</h2>}
              <ScreenBody
                {...props}
                uid={house.uid}
                today={today}
                screen={screen}
                open={open}
                view={view}
                send={send}
              />
              <details class="th-card th-tint">
                <summary>วิธีเริ่มต้นและคำถามที่พบบ่อย</summary>
                <div class="th-stack">
                  <p>
                    <b>เริ่มจากตรงไหน</b> เลือกห้องด้านบน ขอให้เจ้าของบ้านหรือผู้ดูแลเปิดเครื่องมือและเพิ่มสมาชิกในตั้งค่าห้อง บนมือถือ
                    เลือกเครื่องมือใต้ชื่อโครงการ
                  </p>
                  <p>
                    <b>ใครเห็นงาน</b> เฉพาะสมาชิกทีม ส่วนงานในห้องประชุมและติดตามงานรายวันยังเห็นได้ทั้งบ้าน
                  </p>
                  <p>
                    <b>ปิดงานที่นี่แล้วต้นทางเปลี่ยนไหม</b> ไม่เปลี่ยน ผู้ดูแลต้องยืนยันทุกครั้งที่แก้การ์ดใน Trello หรือสร้าง Issue ใน GitHub
                  </p>
                  <p>
                    <b>เมื่อไรระบบจะส่ง Slack เอง</b> กฎใหม่จะเก็บร่างไว้ก่อน เมื่อผู้ดูแลยืนยันช่องสำหรับกฎนั้น ระบบจะส่งประเภทเหตุการณ์
                    จำนวน และรหัสอ้างอิงไปยังช่องนั้นโดยไม่ถามอีก ปิดได้ที่กฎอัตโนมัติของห้อง
                  </p>
                  <p>
                    <b>ทำไมยังไม่มีข้อมูลจากระบบอื่น</b> ให้ผู้ดูแลระบบเชื่อมบริการกับห้องก่อน แล้วกดดึงข้อมูลในหน้า Trello หรือ GitHub
                  </p>
                </div>
              </details>
            </fieldset>
          </div>
        </div>
      ) : (
        view && <p>ผู้ดูแลยังไม่ได้เปิดเครื่องมือสำหรับห้องนี้</p>
      )}
    </section>
  );
}

export function TeamHub({
  house,
  initial,
  task,
  zone,
  members = [],
  enter,
  talk,
}: {
  house: TeamProps['house'];
  zone?: string;
  initial?: TeamProps['initial'];
  task?: string;
  members?: Member[];
  enter?: TeamProps['enter'];
  talk?: TeamProps['talk'];
}) {
  const rooms: Room[] = [
    ...(house.map.value === 'v1' ? [{ zone: MEET_ZONE, name: 'ห้องประชุม' }] : []),
    ...house.layout.value.rooms
      .filter((r) => r.meet)
      .map((r) => ({ zone: roomZone(r.id), name: r.name || `ห้องประชุม ${r.id}` })),
  ];
  const [selected, switchTo] = useState(zone);
  const current = rooms.find((r) => r.zone === selected) ?? (initial ? undefined : rooms[0]);
  if (!current && initial) return <section class="team-hub">ไม่พบห้องโครงการนี้แล้ว</section>;
  if (!current) return <section class="team-hub">เพิ่มห้องประชุมในบ้านก่อนเปิดพื้นที่ทีม</section>;
  return (
    <RoomTeam
      key={`${house.id}:${house.uid}:${current.zone}`}
      house={house}
      enter={enter}
      talk={talk}
      members={members}
      zone={current.zone}
      initial={current.zone === zone ? initial : undefined}
      task={current.zone === zone ? task : undefined}
      rooms={rooms}
      switchTo={switchTo}
    />
  );
}
