import {
  badgeProgress,
  HOUSE_BADGES,
  HOUSE_LEVELS,
  type HouseBadge,
  type HouseJournal,
  houseDay,
  houseDayStart,
  houseLevel,
  type Member,
} from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { ensurePerson } from '../world/people';
import { Icon, Modal, Portrait } from './common';

const badges = {
  first: {
    name: 'ก้าวเข้าวง',
    description: 'ร่วมกิจกรรมครั้งแรก',
    color: '#4ba980',
    shape: 'M7 1h2v2h2v2h2v2h2v2h-2v5H9v-4H7v4H3V9H1V7h2V5h2V3h2z',
  },
  thanks: {
    name: 'ส่งต่อหัวใจ',
    description: 'ขอบคุณเพื่อนครั้งแรก',
    color: '#ed697d',
    shape: 'M3 3h4v2h2V3h4v2h2v5h-2v2h-2v2H9v1H7v-1H5v-2H3v-2H1V5h2z',
  },
  host: {
    name: 'คนเปิดวง',
    description: 'มีเพื่อนตอบรับนัดของคุณ',
    color: '#d97b43',
    shape: 'M2 3h2V1h2v2h4V1h2v2h2v11H2zM4 7v5h8V7zM6 8h4v3H6z',
  },
  notes: {
    name: 'เพื่อนฝากโน้ต',
    description: 'ฝากโน้ตบนบอร์ด 3 วัน',
    color: '#c19230',
    shape: 'M2 2h12v9h-3v3H2zM4 5v1h8V5zM4 8v1h6V8z',
  },
  music: {
    name: 'ดีเจประจำบ้าน',
    description: 'เพิ่มเพลงในบ้าน 3 วัน',
    color: '#8b73db',
    shape: 'M5 3h4V2h6v10h-1v1h-4v-1H9v-2h1V9h3V5H9v1H7v7H6v1H2v-1H1v-2h1v-1h3z',
  },
  games: {
    name: 'คู่หูร่วมเกม',
    description: 'เริ่มเกมกับเพื่อน 3 วัน',
    color: '#508fe6',
    shape: 'M3 4h10v2h2v7h-3v-2H4v2H1V6h2zM4 6v1H3v1h1v1h1V8h1V7H5V6zM10 7v2h2V7z',
  },
  kind: {
    name: 'น้ำใจงาม',
    description: 'ได้รับคำขอบคุณ 3 วัน',
    color: '#d6599a',
    shape: 'M6 1h4v3h3v3h2v3h-2v2h-3v3H6v-3H3v-2H1V7h2V4h3zM6 6v4h4V6z',
  },
  hundred: {
    name: 'ร้อยวันด้วยกัน',
    description: 'อยู่บ้านนี้ครบ 100 วัน',
    color: '#1b9eac',
    shape: 'M7 1h2v2h1v2h5v2h-2v2h-2v2h1v3H9v-2H7v2H4v-3h1V9H3V7H1V5h5V3h1z',
  },
} satisfies Record<HouseBadge, { name: string; description: string; color: string; shape: string }>;

const date = new Intl.DateTimeFormat('th-TH', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Bangkok',
});
const dayText = (day: number) => date.format(houseDayStart(day));

/** A single wake-up at Thai midnight while a relevant dialog is open, including after a suspended tab resumes. */
export function useHouseDay(house: HouseSession, open: boolean) {
  const [, refresh] = useState(0);
  const today = houseDay(house.serverNow());
  useEffect(() => {
    if (!open) return;
    const update = () => refresh(houseDay(house.serverNow()));
    const timer = setTimeout(update, Math.max(1, houseDayStart(today + 1) - house.serverNow() + 50));
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [house, open, today]);
  return today;
}

/** Original grid-aligned pin artwork. The small version also appears in the member list. */
function Pin({ badge }: { badge: HouseBadge }) {
  const item = badges[badge];
  return (
    <svg class="journal-pin" viewBox="0 0 28 32" aria-hidden="true" shape-rendering="crispEdges">
      <path fill="#352f54" d="M6 19h16v11h-4v-2h-3v-2h-2v2h-3v2H6z" />
      <path fill={item.color} d="M8 20h12v8h-2v-2h-3v-2h-2v2h-3v2H8z" />
      <path fill="#352f54" d="M8 1h12v2h4v4h2v12h-2v3h-4v2H8v-2H4v-3H2V7h2V3h4z" />
      <path fill={item.color} d="M8 3h12v2h2v2h2v11h-2v2h-3v2H9v-2H6v-2H4V7h2V5h2z" />
      <path fill="#fff7d9" d="M10 5h8v1h3v3h1v7h-2v2h-2v2h-8v-2H8v-2H6V9h1V6h3z" />
      <path fill={item.color} fill-rule="evenodd" transform="translate(6 4)" d={item.shape} />
      <path fill="white" d="M5 5h3v2H5zM8 3h3v2H8zM22 16h2v2h-2z" />
    </svg>
  );
}

export function WornBadge({ badge }: { badge?: HouseBadge }) {
  if (!badge || !HOUSE_BADGES.includes(badge)) return null;
  return (
    <span class="journal-worn">
      <Pin badge={badge} />
      {badges[badge].name}
    </span>
  );
}

/** The little house is decorative; the actual progress and dates are always readable as text. */
function NightHouse() {
  return (
    <svg class="journal-scene" viewBox="0 0 80 44" aria-hidden="true" shape-rendering="crispEdges">
      <path
        fill="#fceca8"
        d="M15 7h3V5h5v2h-3v5h3v2h3v2h-7v-2h-3v-2h-1zM39 4h1v1h1v1h-1v1h-1V6h-1V5h1zM66 10h1v1h1v1h-1v1h-1v-1h-1v-1h1zM28 18h1v1h-1zM8 22h2v2H8zM57 3h1v1h-1z"
      />
      <path fill="#737cc4" d="M1 37h8v-3h5v-3h4v-3h5v-2h5v2h4v3h5v2h17v-3h5v-3h6v-3h5v3h5v3h5v14H1z" />
      <path fill="#1f3058" d="M5 43v-4h7v-3h8v-3h3v-3h4v3h6v3h28v-5h4v-2h3v-4h3v3h2v3h3v3h4v10H5z" />
      <path fill="#352941" d="M34 21h25v17H34zM52 10h5v8h-5z" />
      <path fill="#ffda93" d="M36 22h21v14H36z" />
      <path fill="#d28573" d="M36 25h21v2H36zM38 29h5v7h-5zM49 29h6v5h-6z" />
      <path fill="#392e53" d="M31 21h3v-3h3v-3h3v-3h3v-2h7v2h3v3h3v3h3v3h3v4H31z" />
      <path fill="#f2706b" d="M34 21h2v-2h3v-3h3v-2h3v-2h4v2h2v2h3v3h3v2h2v2H34z" />
      <path fill="#ffaf86" d="M36 19h3v2h-3zM39 16h3v2h-3zM42 14h3v2h-3zM45 12h4v2h-4z" />
      <path fill="#513c5c" d="M40 28h5v9h-5zM49 28h6v6h-6zM44 17h5v5h-5z" />
      <path fill="#fff8b3" d="M45 18h3v3h-3zM50 29h4v4h-4zM43 32h1v1h-1zM28 35h1v1h-1zM64 36h1v1h-1z" />
      <path fill="#c89587" d="M39 37h7v2h-7zM36 40h7v1h-7zM32 42h8v2h-8z" />
      <path fill="#55b6a0" d="M20 36h2v-4h3v-3h2v3h3v4h2v2H20zM58 37v-3h3v-3h3v3h3v3zM70 41h3v-3h4v3h3v3H70z" />
    </svg>
  );
}

export function JournalModal({
  house,
  journal,
  member,
  alone,
  onClose,
  onVisit,
}: {
  house: HouseSession;
  journal: HouseJournal;
  member: Member;
  alone: boolean;
  onClose: () => void;
  onVisit: (page: 'members' | 'board') => void;
}) {
  const today = useHouseDay(house, true);
  const joined = houseDay(member.joined);
  const days = journal.active?.days ?? 0;
  const { number, current, next } = houseLevel(days);
  const entries = HOUSE_BADGES.map((badge) => ({
    badge,
    ...badges[badge],
    ...badgeProgress(journal, badge, joined, today),
  }));
  const memories = entries
    .flatMap((e) => (e.earned === undefined ? [] : [{ badge: e.badge, name: e.name, day: e.earned }]))
    .sort((a, b) => b.day - a.day);
  const [history, setHistory] = useState(false);
  const worn = house.memberBadges.value[member.uid];
  const connected = house.status.value === 'open';
  const sent = (journal.lastThanks ?? -1) >= today;
  return (
    <Modal open title="สมุดประจำบ้าน" icon="star" size="md" sheet sub={house.house.value?.name} onClose={onClose}>
      <div class="journal">
        <section class="journal-cover" aria-label="ระดับประจำบ้าน">
          <NightHouse />
          <div class="journal-profile">
            <Portrait pid={ensurePerson(member.uid, member.name, member.look)} />
            <div>
              <p>
                {member.name} · อยู่ด้วยกัน{today > joined ? `มา ${today - joined} วัน` : 'วันแรก'}
              </p>
              <h3>
                <span>ระดับ {number}</span> {current.name}
              </h3>
            </div>
          </div>
          <div class="journal-meter">
            <p>
              <strong>ร่วมกิจกรรม {days} วัน</strong>
              {next ? (
                <span>
                  อีก {next.days - days} วันถึง “{next.name}”
                </span>
              ) : (
                <span>ถึงระดับสูงสุดแล้ว</span>
              )}
            </p>
            <progress
              aria-label="วันที่ร่วมกิจกรรมในระดับนี้"
              value={next ? days - current.days : 1}
              max={next ? next.days - current.days : 1}
            />
          </div>
        </section>
        <details class="journal-guide">
          <summary>{journal.active?.last === today ? 'นับวันนี้แล้ว' : 'สะสมวันอย่างไร'} · เว้นวันได้ ระดับไม่ลด</summary>
          <p>
            คุยในแชททั้งบ้าน ฝากโน้ต เพิ่มเพลง ตั้งนัดล่วงหน้า ตอบนัดเพื่อน เริ่มเกมกับเพื่อน หรือส่งคำขอบคุณ ทำอย่างใดอย่างหนึ่งก็นับ 1 วัน
            ตัดรอบเที่ยงคืนเวลาไทย
          </p>
          <p>นับกิจกรรมตั้งแต่เริ่มมีสมุด ส่วนวันครบรอบนับจากวันที่เข้าบ้าน ระดับและเข็มกลัดไม่มีผลต่อชิปหรือสิทธิ์ในบ้าน</p>
          <p>{HOUSE_LEVELS.map((level) => `${level.name} ${level.days} วัน`).join(' · ')}</p>
        </details>
        {journal.kind?.last === today && (
          <p class="journal-kind" role="status">
            <Icon name="heart" /> วันนี้มีเพื่อนส่งคำขอบคุณให้คุณ
          </p>
        )}
        <fieldset class="journal-choice" aria-label="เลือกหน้าสมุด">
          <button type="button" aria-pressed={!history} onClick={() => setHistory(false)}>
            เข็มกลัด {memories.length}/{entries.length}
          </button>
          <button type="button" aria-pressed={history} onClick={() => setHistory(true)}>
            ความทรงจำ
          </button>
        </fieldset>
        {history ? (
          <ol class="journal-history">
            {memories.map((m) => (
              <li key={m.badge}>
                <Pin badge={m.badge} />
                <div>
                  <strong>{m.name}</strong>
                  <p>{badges[m.badge].description}</p>
                </div>
                <time>{dayText(m.day)}</time>
              </li>
            ))}
            <li>
              <Icon name="house" />
              <div>
                <strong>วันแรกที่เข้าบ้าน</strong>
                <p>เริ่มเรื่องราวของเราที่นี่</p>
              </div>
              <time>{dayText(joined)}</time>
            </li>
          </ol>
        ) : (
          <>
            <p class="journal-shared" aria-live="polite">
              {worn && HOUSE_BADGES.includes(worn) ? (
                <>
                  เพื่อนเห็นเข็มกลัด <WornBadge badge={worn} /> ในรายชื่อสมาชิก
                </>
              ) : (
                'สมุดนี้เห็นเฉพาะคุณ เลือกติดเข็มกลัดให้เพื่อนเห็นได้ 1 อัน'
              )}
            </p>
            <ul class="journal-shelf">
              {entries.map(({ badge, name, goal, count, earned }) => {
                const locked = earned === undefined;
                const selected = badge === worn;
                return (
                  <li key={badge} class={locked ? 'locked' : selected ? 'worn' : ''}>
                    <Pin badge={badge} />
                    <strong>{name}</strong>
                    <small>{badges[badge].description}</small>
                    {locked ? (
                      <span>{goal > 1 ? `${count} / ${goal} วัน` : 'ยังไม่ได้รับ'}</span>
                    ) : (
                      <button
                        class={selected ? 'btn sm primary' : 'btn sm'}
                        type="button"
                        disabled={!connected}
                        aria-pressed={selected}
                        aria-label={`${selected ? 'ถอด' : 'ติด'}เข็มกลัด ${name}`}
                        onClick={() => house.send({ t: 'journal.pin', badge: selected ? null : badge })}
                      >
                        {selected ? 'ถอดออก' : 'ติดเข็มกลัด'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <div class="journal-footer">
          <p>
            {!connected
              ? 'กำลังเชื่อมต่อกับบ้านอีกครั้ง'
              : alone
                ? 'ฝากโน้ตต้อนรับเพื่อนคนแรกไว้บนบอร์ดได้เลย'
                : sent
                  ? 'วันนี้ส่งคำขอบคุณแล้ว'
                  : 'ส่งคำขอบคุณให้เพื่อนได้วันละ 1 คน โดยไม่แสดงชื่อคุณ'}
          </p>
          <button type="button" class="btn sm" onClick={() => onVisit(alone ? 'board' : 'members')}>
            {alone ? 'ไปที่บอร์ด' : sent ? 'ดูสมาชิก' : 'เลือกเพื่อน'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
