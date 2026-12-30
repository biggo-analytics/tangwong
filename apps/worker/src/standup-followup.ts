import { dayKey, MEET_ZONE, type MeetState, STALE_STANDUP_MS, type Summary, type WorkItem } from '@tangwong/meeting';
import { roomZone } from '@tangwong/protocol';

type Round = Pick<Summary, 'day' | 'startedAt' | 'endedAt' | 'turns'>;
type Snapshot = {
  work: string;
  revision: number;
  at: number;
  owner: string;
  status: WorkItem['status'];
  closed: number | null;
};

const dayMs = 86_400_000;
const plain = (value: string) => value.replace(/\s+/gu, ' ').trim();
/** "ไม่มี", "-" and the like say that nothing is in the way. */
export const substantive = (text: string) => !/^(?:[-–—.]+|ไม่มี(?:ครับ|ค่ะ|ปัญหา)?|ไม่ติด|none|n\/a)?$/iu.test(plain(text));
const labels = { planned: 'อยู่ในแผน', working: 'กำลังทำ', blocked: 'ติดปัญหา', done: 'ปิดแล้ว' };

// A task retains the creation event plus the last 30 revisions. Read only the
// status timeline for the selected room and IDs. No historic free text, names or
// handoff notes leave storage. A stale preview cannot pick up subsequent edits.
function timelines(sql: SqlStorage, room: number | null, ids: string[], end: number) {
  const histories = new Map<string, Snapshot[]>();
  if (!ids.length) return histories;
  const rows = sql.exec<Snapshot>(
    `SELECT e.work, e.revision, json_extract(e.body,'$.at') AS at,
      json_extract(e.body,'$.item.owner.uid') AS owner, json_extract(e.body,'$.item.status') AS status,
      json_extract(e.body,'$.item.closedAt') AS closed
     FROM json_each(?) AS ids CROSS JOIN work_items i ON i.id = ids.value
     CROSS JOIN work_events e ON e.work = i.id
     WHERE i.room IS ? AND i.updated_at <= ? AND json_extract(e.body,'$.at') <= ?
     ORDER BY e.work, e.revision DESC LIMIT 3100`,
    JSON.stringify(ids),
    room,
    end,
    end,
  );
  for (const row of rows) {
    const history = histories.get(row.work) ?? [];
    history.push(row);
    histories.set(row.work, history);
  }
  return histories;
}

// Avoid comparing against the creation record across a trimmed/erased revision
// or attributing another owner's work to the recipient of a handoff.
function statusAt(history: Snapshot[], item: WorkItem, cutoff: number) {
  let revision = item.revision;
  for (const row of history) {
    if (row.revision !== revision-- || row.owner !== item.owner.uid) return;
    if (row.at <= cutoff) {
      if (row.status === 'done' && row.closed !== row.at) return;
      return row.status;
    }
  }
}

/** Read only after the caller verifies Daily access. State and eligible work
 * come from the same room as the draft. This never consumes ASR or chat. */
export function standupFollowup(
  sql: SqlStorage,
  zone: string,
  round: Round,
  state: Pick<MeetState, 'updates' | 'history'>,
  items: readonly WorkItem[],
): Map<string, string[]> {
  const lines = new Map<string, string[]>();
  const add = (uid: string, line: string) => {
    const list = lines.get(uid) ?? [];
    list.push(`• ${line}`);
    lines.set(uid, list);
  };
  const room = zone === MEET_ZONE ? null : Number(zone.slice(2));
  const { startedAt, endedAt, day } = round;
  const start = Date.parse(`${day}T00:00:00+07:00`);
  if (!(startedAt >= start && startedAt < start + dayMs && endedAt >= startedAt)) return lines;
  if (room !== null && (!Number.isSafeInteger(room) || room <= 0 || roomZone(room) !== zone)) return lines;
  const noon = start + dayMs / 2;
  const evening = startedAt >= noon;
  const morning = state.history
    .filter(
      (h) =>
        h.day === day &&
        h.startedAt >= start &&
        h.startedAt < noon &&
        h.endedAt <= startedAt &&
        h.endedAt >= h.startedAt &&
        h.endedAt - h.startedAt <= STALE_STANDUP_MS,
    )
    .sort((a, b) => b.endedAt - a.endedAt)[0];
  const cutoff = evening ? (morning?.endedAt ?? noon - 1) : start - 1;
  // Prioritize open work (capped at 100 for the whole house) on unusually busy days.
  const eligible = items.filter((item) => item.zone === zone && item.updatedAt <= endedAt);
  const selected = eligible
    .filter((item) => item.createdAt <= cutoff)
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
    .slice(0, 100);
  const histories = timelines(
    sql,
    room,
    selected.map((item) => item.id),
    endedAt,
  );
  for (const item of selected) {
    const history = histories.get(item.id);
    if (!history || history[0]?.status !== item.status) continue;
    if (
      item.status === 'done' &&
      !(
        item.closedAt !== undefined &&
        item.closedAt >= start &&
        item.closedAt < start + dayMs &&
        item.closedAt <= endedAt &&
        item.closedAt === history[0].at &&
        item.closedAt === history[0].closed
      )
    )
      continue;
    const prior = statusAt(history, item, start - 1);
    const am = evening ? statusAt(history, item, cutoff) : undefined;
    if (!prior && !am) continue;
    const uid = item.owner.uid;
    const title = plain(item.title);
    if ((prior && item.status !== prior) || (am && item.status !== am)) {
      const steps = [];
      if (prior) steps.push(`เมื่อวาน${prior === am ? 'และเช้า' : ''} ${labels[prior]}`);
      if (am && am !== prior) steps.push(`เช้า${am === item.status ? 'และเย็น' : ''} ${labels[am]}`);
      if (item.status !== am) steps.push(`${evening ? 'เย็น' : 'เช้า'} ${labels[item.status]}`);
      add(uid, `${title} — ${steps.join(' → ')}`);
    } else if (item.status !== 'done') {
      const period = evening ? noon : start;
      const reported =
        item.reportDay === day &&
        item.reportedAt !== undefined &&
        item.reportedAt >= period &&
        item.reportedAt <= endedAt;
      if (!reported && !(item.reportDay === day && item.reportedAt === undefined))
        add(
          uid,
          `${title} — ${prior ? 'ต่อจากเมื่อวาน' : 'ตามแผนเช้า'} · ไม่พบรายงาน${evening ? 'รอบเย็น' : 'เช้านี้'}ในรายการงาน`,
        );
      else if (prior) add(uid, `${title} — ต่อจากเมื่อวาน · ${labels[item.status]}`);
    }
  }

  // Daily forms overwrite earlier saves. Compare only retained fields. Silence
  // never implies a missed meeting, an unfinished task or a resolved blocker.
  const previous = dayKey(start - 1);
  const turns = new Set(round.turns.filter((turn) => !turn.skipped && turn.secs !== null).map((turn) => turn.uid));
  const owners = new Set(eligible.map((item) => item.owner.uid));
  const today = new Map(state.updates.filter((u) => u.day === day).map((u) => [u.uid, u]));
  const yesterday = new Map(
    state.updates.filter((u) => u.day === previous && u.at >= start - dayMs && u.at < start).map((u) => [u.uid, u]),
  );
  // Morning forms may have been replaced, but closed rounds preserve their blockers.
  const blockers = new Map(morning?.blockers.map((b) => [b.uid, plain(b.text)]));
  for (const [uid, current] of today) {
    if (current.at > endedAt || current.at < start) continue;
    const note = yesterday.get(uid);
    const repeated = [];
    if (substantive(current.blockers)) {
      const text = plain(current.blockers);
      if (note && text === plain(note.blockers)) repeated.push('เมื่อวาน');
      if (evening && morning && current.at >= noon && current.at > morning.endedAt && text === blockers.get(uid))
        repeated.push('รอบเช้า');
    }
    if (repeated.length) add(uid, `แจ้งปัญหาเดียวกับ${repeated.join('และ')}ในแบบฟอร์ม Daily`);
    else if (note && substantive(note.today) && plain(note.today) === plain(current.today))
      add(uid, 'แผนวันนี้ตรงกับแผนที่บันทึกไว้เมื่อวาน');
  }
  for (const [uid, note] of yesterday) {
    if (!today.has(uid) && turns.has(uid) && !owners.has(uid)) {
      const blocker = substantive(note.blockers);
      if (blocker || substantive(note.today))
        add(
          uid,
          `ติดตาม${blocker ? 'ปัญหา' : 'แผน'}เมื่อวาน — ${plain(blocker ? note.blockers : note.today)} · ไม่พบอัปเดต Daily วันนี้`,
        );
    }
  }
  return lines;
}
