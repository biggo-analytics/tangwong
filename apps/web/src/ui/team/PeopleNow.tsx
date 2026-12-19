import type { ProviderData } from '@tangwong/protocol/team';
import { Icon } from '../common';
import type { TeamProps } from './OpenTeam';
import type { Panel } from './shared';

type Props = TeamProps & Pick<Panel, 'view' | 'uid'>;
type Pull = NonNullable<ProviderData['github']>['pulls'][number];

// Presence is advisory. A member can open the same house in more than one tab.
function candidates({ house, view, uid }: Props) {
  if (house.status.value !== 'open') return [];
  const roster = house.roster.value;
  return view.people.flatMap((person) => {
    if (person.uid === uid) return [];
    const tabs = roster.filter((p) => p.uid === person.uid);
    const peer = tabs.find((p) => p.status === 'free');
    const busy = tabs.some(
      (p) => p.pair || p.call || p.share || p.status === 'busy' || p.status === 'focus' || p.status === 'meeting',
    );
    return peer && !busy ? [{ ...person, sid: peer.sid }] : [];
  });
}

export function HelpMeeting(props: Props) {
  const { view, talk, enter } = props;
  const available = candidates(props);
  return (
    <div class="th-card th-tint">
      <div class="th-bar">
        <h3>เพื่อนร่วมทีมที่แสดงสถานะว่าง · {available.length}</h3>
        {enter && (
          <button type="button" class="th-btn th-primary th-row" onClick={() => enter(view.zone)}>
            <Icon name="meet" />
            เข้าห้องเพื่อช่วยกัน
          </button>
        )}
      </div>
      {!!available.length && (
        <div class="th-row">
          {available.map((p) =>
            talk ? (
              <button key={p.uid} type="button" class="th-btn th-row" onClick={() => talk(p.sid)}>
                <Icon name="phone" />
                ชวน {p.name} คุยส่วนตัว
              </button>
            ) : (
              <span class="th-badge" data-state="done" key={p.uid}>
                {p.name}
              </span>
            ),
          )}
        </div>
      )}
      {enter && <small>การเข้าห้องอาจเปิดไมค์ตามการตั้งค่าและไม่ส่งคำเชิญ สมาชิกบ้านที่อยู่ในห้องอาจได้ยินเสียงคุณ</small>}
    </div>
  );
}

export function Reviewers(props: Props & { pull: Pull }) {
  const { pull, view } = props;
  if (pull.state !== 'เปิด') return null;
  const requested = pull.requestedReviewers?.map((r) => r.toLowerCase()) ?? [];
  const matches = candidates(props).filter((p) => {
    const login = p.github?.toLowerCase();
    // A duplicate or unverified username must never decide access, assignment or notification.
    return (
      login &&
      login !== pull.author.toLowerCase() &&
      requested.includes(login) &&
      view.people.filter((other) => other.github?.toLowerCase() === login).length === 1
    );
  });
  if (!matches.length) return null;
  return <small>ผู้รีวิวที่อาจว่าง · {matches.map((p) => p.name).join(' · ')} (เทียบจากชื่อบัญชีที่กรอกเอง)</small>;
}
