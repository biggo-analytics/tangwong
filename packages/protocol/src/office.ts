import * as v from 'valibot';
import type { ActivityContext } from './activity';

const MINUTE = 60_000;
/** A meeting room of a house: the built-in one, or a built room. */
export const OFFICE_ZONE = /^(meet|rm\d{1,16})$/;
const id = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
const short = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
export const OfficeActionSchema = v.variant('kind', [
  v.strictObject({
    kind: v.literal('start'),
    work: v.picklist([15, 25, 45]),
    rest: v.picklist([5, 10, 15]),
    rounds: v.picklist([1, 2, 3, 4]),
  }),
  v.strictObject({ kind: v.literal('join'), id, on: v.boolean() }),
  v.strictObject({ kind: v.literal('stop'), id }),
  v.strictObject({ kind: v.literal('help'), text: short(60) }),
  v.strictObject({ kind: v.literal('clear') }),
  v.strictObject({
    kind: v.literal('book'),
    zone: v.pipe(v.string(), v.regex(OFFICE_ZONE)),
    title: short(80),
    start: id,
    end: id,
  }),
  v.strictObject({ kind: v.literal('cancel'), id }),
  v.strictObject({ kind: v.literal('attend'), id, on: v.boolean() }),
  v.strictObject({ kind: v.literal('present'), title: short(80) }),
  v.strictObject({ kind: v.literal('end'), id }),
  v.strictObject({ kind: v.literal('ask'), id, text: short(180) }),
  v.strictObject({ kind: v.literal('answer'), id, question: id, text: short(240) }),
]);
export type OfficeAction = v.InferOutput<typeof OfficeActionSchema>;

interface Person {
  uid: string;
  name: string;
}
export interface OfficeTimer extends Person {
  id: number;
  start: number;
  work: number;
  rest: number;
  rounds: number;
  participants: Person[];
}
export interface OfficeBooking extends Person {
  id: number;
  zone: string;
  title: string;
  start: number;
  end: number;
  attendees: string[];
}
export interface OfficeQuestion extends Person {
  id: number;
  text: string;
  answer?: string;
}
export interface OfficeStage extends Person {
  id: number;
  zone: string;
  title: string;
  until: number;
  questions: OfficeQuestion[];
  booking?: number;
}
export interface OfficeView {
  timer: OfficeTimer | null;
  help: (Person & { text: string; until: number })[];
  bookings: OfficeBooking[];
  stages: OfficeStage[];
}
export interface OfficeState extends OfficeView {
  seq: number;
}

export function initialOffice(): OfficeState {
  return { seq: 0, timer: null, help: [], bookings: [], stages: [] };
}

/** Derive all shifts from one server timestamp. No alarms, intervals or writes at work/break boundaries. */
export function officePhase(timer: OfficeTimer | null, now: number) {
  if (!timer) return null;
  const cycle = (timer.work + timer.rest) * MINUTE;
  const elapsed = Math.max(0, now - timer.start);
  const index = Math.floor(elapsed / cycle);
  if (index >= timer.rounds) return null;
  const resting = elapsed % cycle >= timer.work * MINUTE;
  const until = timer.start + index * cycle + (resting ? cycle : timer.work * MINUTE);
  return { round: index + 1, resting, until, seconds: Math.ceil((until - now) / 1000) };
}

function currentOffice(state: OfficeState, now: number): OfficeState {
  return {
    seq: state.seq,
    timer: officePhase(state.timer, now) ? state.timer : null,
    bookings: state.bookings.filter((b) => b.end > now),
    help: state.help.filter((h) => h.until > now),
    stages: state.stages.filter((s) => s.until > now),
  };
}

/** Call with the zone verified by the server for this socket, even when one user has several tabs. */
export function viewOffice(state: OfficeState, _uid: string, now: number, zone = ''): OfficeView {
  const { timer, bookings, help, stages } = currentOffice(state, now);
  return { timer, bookings, help, stages: stages.map((s) => (s.zone === zone ? s : { ...s, questions: [] })) };
}

export function eraseOffice(state: OfficeState, uid: string): OfficeState {
  const keep = (p: Person) => p.uid !== uid;
  const timer =
    state.timer && keep(state.timer) ? { ...state.timer, participants: state.timer.participants.filter(keep) } : null;
  return {
    seq: state.seq,
    timer,
    help: state.help.filter(keep),
    bookings: state.bookings.filter(keep).map((b) => ({ ...b, attendees: b.attendees.filter((u) => u !== uid) })),
    stages: state.stages.filter(keep).map((s) => ({ ...s, questions: s.questions.filter(keep) })),
  };
}

export function officeOverlap(bookings: OfficeBooking[], zone: string, start: number, end: number) {
  return bookings.some((b) => b.zone === zone && start < b.end && end > b.start);
}

/** Ordered snapshot on success, or a reason in validation order. */
export type BookingPlan = (bookings: OfficeBooking[], booking: OfficeBooking) => OfficeBooking[] | 'overlap' | 'limit';

export const planBooking: BookingPlan = (bookings, booking) => {
  if (officeOverlap(bookings, booking.zone, booking.start, booking.end)) return 'overlap';
  if (bookings.length >= 60 || bookings.filter((b) => b.uid === booking.uid).length >= 12) return 'limit';
  return [...bookings, booking].sort((a, b) => a.start - b.start);
};

export function applyOffice(
  state: OfficeState,
  action: OfficeAction,
  ctx: ActivityContext,
  plan: BookingPlan = planBooking,
): OfficeState | string {
  const { uid, name, now, zone, staff, meetingZones } = ctx;
  const by = { uid, name };
  const s = currentOffice(state, now);
  // Removed rooms cannot be entered. Drop obsolete rows on the next edit.
  s.bookings = s.bookings.filter((b) => meetingZones.includes(b.zone));
  s.stages = s.stages.filter((st) => meetingZones.includes(st.zone));
  const seq = s.seq + 1;
  const { timer, bookings, help, stages } = s;
  const stage = stages.find((st) => st.zone === zone);
  const expired = 'กิจกรรมนี้จบแล้ว';
  const denied = 'คุณไม่มีสิทธิ์ทำรายการนี้';
  switch (action.kind) {
    case 'start': {
      if (timer) return 'มีรอบทำงานอยู่แล้ว กดเข้าร่วมได้เลย';
      const { work, rest, rounds } = action;
      return { ...s, seq, timer: { id: seq, ...by, work, rest, rounds, start: now, participants: [by] } };
    }
    case 'join': {
      if (!timer || timer.id !== action.id) return expired;
      if (timer.uid === uid && !action.on) return 'ถ้าคุณเริ่มรอบนี้ ให้กดจบรอบ';
      const participants = timer.participants.filter((p) => p.uid !== uid);
      if (action.on) {
        if (participants.length >= 100) return 'รอบนี้มีคนครบแล้ว';
        participants.push(by);
      }
      return { ...s, timer: { ...timer, participants } };
    }
    case 'stop':
      if (!timer || timer.id !== action.id) return expired;
      if (!staff && timer.uid !== uid && ctx.online.includes(timer.uid)) return denied;
      return { ...s, timer: null };
    case 'help':
    case 'clear': {
      const signs = help.filter((p) => p.uid !== uid);
      if (action.kind === 'help') {
        if (signs.length >= 100) return 'ป้ายเต็มแล้ว ลองอีกครั้งภายหลัง';
        signs.push({ ...by, text: action.text, until: now + 30 * MINUTE });
      }
      return { ...s, help: signs };
    }
    case 'book': {
      const { title, start, end, zone: room } = action;
      if (!meetingZones.includes(room)) return 'ไม่พบห้องประชุม';
      if (start < now || start > now + 180 * 24 * 60 * MINUTE) return 'เลือกเวลาในอนาคตไม่เกิน 180 วัน';
      if (end - start < 15 * MINUTE || end - start > 240 * MINUTE) return 'จองห้องได้ตั้งแต่ 15 นาทีถึง 4 ชั่วโมง';
      const planned = plan(bookings, { ...by, id: seq, zone: room, title, start, end, attendees: [uid] });
      if (planned === 'overlap') return 'มีคนจองห้องนี้แล้ว เลือกเวลาอื่น';
      if (planned === 'limit') return 'ตารางจองเต็มแล้ว';
      return { ...s, seq, bookings: planned };
    }
    case 'cancel':
    case 'attend': {
      const b = bookings.find((b) => b.id === action.id);
      if (!b) return 'ไม่พบการจองนี้';
      if (action.kind === 'cancel') {
        if (b.uid !== uid && !staff) return denied;
        return {
          ...s,
          bookings: bookings.filter((r) => r.id !== b.id),
          stages: stages.filter((st) => st.booking !== b.id),
        };
      }
      if (uid === b.uid) return 'ผู้จองอยู่ในรายชื่อแล้ว';
      const attendees = b.attendees.filter((u) => u !== uid);
      if (action.on) {
        if (attendees.length >= 100) return 'ผู้เข้าร่วมครบแล้ว';
        attendees.push(uid);
      }
      return { ...s, bookings: bookings.map((r) => (r.id === b.id ? { ...b, attendees } : r)) };
    }
    case 'present': {
      if (!meetingZones.includes(zone)) return 'เข้าห้องประชุมก่อนเปิดเวที';
      if (stage) return 'ห้องนี้เปิดเวทีอยู่แล้ว';
      const reserved = !staff && bookings.find((b) => b.uid === uid && b.zone === zone && b.start <= now);
      if (!staff && !reserved) return 'เปิดเวทีได้เฉพาะผู้จองช่วงนี้หรือผู้มีสิทธิ์สร้างห้อง';
      if (stages.length >= 4 || stages.some((st) => st.uid === uid)) return 'ปิดเวทีเดิมก่อนเปิดเวทีใหม่';
      const next = {
        id: seq,
        ...by,
        zone,
        title: action.title,
        until: reserved ? Math.min(reserved.end, now + 180 * MINUTE) : now + 180 * MINUTE,
        questions: [],
        ...(reserved ? { booking: reserved.id } : {}),
      };
      return { ...s, seq, stages: [...stages, next] };
    }
    case 'end': {
      const st = stages.find((st) => st.id === action.id);
      if (!st) return expired;
      if (!staff && uid !== st.uid && (st.zone !== zone || (ctx.inZone ?? ctx.online).includes(st.uid))) return denied;
      return { ...s, stages: stages.filter((row) => row.id !== st.id) };
    }
    case 'ask':
    case 'answer': {
      if (!stage || stage.id !== action.id) return 'เข้าห้องสัมมนาก่อนส่งคำถามหรือคำตอบ';
      let questions = stage.questions;
      if (action.kind === 'ask') {
        if (stage.uid === uid) return 'ผู้บรรยายตอบคำถามได้ที่รายการคำถาม';
        if (questions.filter((q) => q.uid === uid && !q.answer).length >= 2) return 'รอผู้บรรยายตอบคำถามก่อนนะ';
        if (questions.length >= 20) {
          const answered = questions.find((q) => q.answer);
          if (!answered) return 'คิวคำถามเต็มแล้ว';
          questions = questions.filter((q) => q.id !== answered.id);
        }
        questions = [...questions, { ...by, id: seq, text: action.text }];
      } else {
        if (stage.uid !== uid) return denied;
        if (!questions.some((q) => q.id === action.question && !q.answer)) return 'ไม่พบคำถามที่รอตอบ';
        questions = questions.map((q) => (q.id === action.question ? { ...q, answer: action.text } : q));
      }
      return { ...s, seq, stages: stages.map((row) => (row.id === stage.id ? { ...row, questions } : row)) };
    }
  }
}
