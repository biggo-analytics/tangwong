import { dayKey, ITEM_TEXT_MAX, type MeetPerson, UPDATE_TEXT_MAX, validDaily } from './index';

export type WorkPerson = MeetPerson;
export type WorkStatus = 'planned' | 'working' | 'blocked' | 'done';

/** One confirmed plan. All calendar days are YYYY-MM-DD in Bangkok. */
export interface WorkItem {
  id: string;
  zone: string;
  owner: WorkPerson;
  title: string;
  /** Empty when no deadline was agreed. Carrying work forward never changes its deadline. */
  due: string;
  /** Optional HH:mm in Bangkok, only with an agreed deadline date. */
  dueTime?: string;
  planDay: string;
  createdAt: number;
  updatedAt: number;
  revision: number;
  status: WorkStatus;
  result: string;
  remaining: string;
  blocker: string;
  /** Empty until the first progress report. Compare with today to distinguish silence from progress. */
  reportDay: string;
  /** A helper accepting or carrying a task is not an evening progress report. */
  reportedAt?: number;
  help: string;
  target?: WorkPerson;
  helper?: WorkPerson;
  closedAt?: number;
  incident?: boolean;
  /** The current owner stays responsible until the recipient accepts. */
  handoff?: { target: WorkPerson; note: string };
}

export type WorkChange =
  | {
      kind: 'create';
      id: string;
      zone: string;
      title: string;
      due: string;
      dueTime?: string;
      blocker: string;
      incident?: boolean;
    }
  | {
      kind: 'report';
      id: string;
      revision: number;
      status: 'working' | 'blocked' | 'done';
      result: string;
      remaining: string;
      blocker: string;
      due: string;
      dueTime?: string;
    }
  | { kind: 'ask'; id: string; revision: number; help: string; target?: string }
  | { kind: 'handoff'; id: string; revision: number; target: string; note: string }
  | {
      kind: 'accept' | 'release' | 'cancel' | 'carry' | 'reopen' | 'remove' | 'takeover' | 'withdraw' | 'decline';
      id: string;
      revision: number;
    };

/** Snapshot after the change. The house keeps these separately from the list. */
export interface WorkEvent {
  kind: WorkChange['kind'];
  at: number;
  by: WorkPerson;
  item: WorkItem;
}

interface WorkCtx {
  now: number;
  by: WorkPerson;
  /** The house resolves a requested member ID to a current, active member. */
  target?: WorkPerson;
  board?: boolean;
}

type WorkResult = { ok: true; item: WorkItem | null } | { ok: false; error: string };
const fail = (error: string): WorkResult => ({ ok: false, error });
const ok = (item: WorkItem | null): WorkResult => ({ ok: true, item });

function validDay(day: string) {
  if (!day) return true;
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
}

function deadlineError(day: string, time?: string) {
  if (!validDay(day)) return 'วันกำหนดส่งไม่ถูกต้อง';
  if (time && !day) return 'ระบุวันกำหนดส่งก่อนเลือกเวลา';
  if (time && !validDaily(time)) return 'ระบุเวลาส่งแบบ 24 ชั่วโมง เช่น 09:30';
  return null;
}

const clean = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[^\P{Cc}\n]/gu, ' ')
    .trim();

function clearHelp(item: WorkItem) {
  item.help = '';
  delete item.target;
  delete item.helper;
}

/** Authenticate ownership and serialize edits against the last revision the actor saw. */
export function applyWork(current: WorkItem | null, action: WorkChange, ctx: WorkCtx): WorkResult {
  const { now, by } = ctx;
  if (action.kind === 'create') {
    if (current) return fail('งานนี้บันทึกแล้ว');
    const title = clean(action.title).replace(/\n/g, ' ');
    const blocker = clean(action.blocker);
    const due = action.due.trim();
    const dueTime = action.dueTime?.trim();
    if (!title || title.length > ITEM_TEXT_MAX) return fail('ระบุชื่องานไม่เกิน 140 ตัวอักษร');
    if (blocker.length > UPDATE_TEXT_MAX) return fail('ระบุปัญหาไม่เกิน 300 ตัวอักษร');
    if (action.incident && !blocker) return fail('ระบุอาการและผลกระทบของเหตุขัดข้อง');
    const error = deadlineError(due, dueTime);
    if (error) return fail(error);
    return ok({
      id: action.id,
      zone: action.zone,
      owner: by,
      title,
      due,
      ...(dueTime ? { dueTime } : {}),
      planDay: dayKey(now),
      createdAt: now,
      updatedAt: now,
      revision: 1,
      status: blocker ? 'blocked' : 'planned',
      result: '',
      remaining: '',
      blocker,
      reportDay: '',
      help: '',
      ...(action.incident ? { incident: true } : {}),
    });
  }
  if (!current || current.id !== action.id) return fail('ไม่พบงานนี้');
  if (current.revision !== action.revision) return fail('งานนี้มีการเปลี่ยนแปลงแล้ว กรุณาตรวจข้อมูลล่าสุดก่อนบันทึกอีกครั้ง');
  const owner = current.owner.uid === by.uid;
  if (action.kind === 'remove') return owner || ctx.board ? ok(null) : fail('เฉพาะเจ้าของงานหรือผู้ดูแลบอร์ดที่ลบงานได้');
  if (action.kind === 'takeover' || action.kind === 'decline') {
    if (current.handoff?.target.uid !== by.uid) return fail('เฉพาะผู้ที่ได้รับคำขอส่งต่องานเท่านั้นที่ตอบได้');
  } else if (!owner && action.kind !== 'accept' && action.kind !== 'release') {
    return fail('เฉพาะเจ้าของงานที่แก้ไขได้');
  }

  const item = { ...current, updatedAt: now, revision: current.revision + 1 };
  if (action.kind === 'reopen') {
    if (item.status !== 'done') return fail('งานนี้ยังไม่ปิด');
    delete item.closedAt;
    item.planDay = dayKey(now);
    item.status = 'working';
    item.reportDay = '';
    delete item.reportedAt;
    return ok(item);
  }
  if (item.status === 'done') return fail('งานนี้ปิดแล้ว');
  switch (action.kind) {
    case 'report': {
      const result = clean(action.result);
      const remaining = clean(action.remaining);
      const blocker = clean(action.blocker);
      const due = action.due.trim();
      // Older clients omit the field. Only a report for the same date keeps the previous time.
      const dueTime = action.dueTime?.trim() ?? (due === item.due ? item.dueTime : undefined);
      if (item.incident && !result) return fail('ระบุสิ่งที่ลองและผลที่ตรวจพบ');
      const error = deadlineError(due, dueTime);
      if (error) return fail(error);
      if ([result, remaining, blocker].some((text) => text.length > UPDATE_TEXT_MAX))
        return fail('แต่ละช่องยาวได้ไม่เกิน 300 ตัวอักษร');
      if (action.status === 'done') {
        if (!result) return fail('ระบุผลที่เสร็จก่อนปิดงาน');
        item.closedAt = now;
        clearHelp(item);
        delete item.handoff;
      } else {
        if (!remaining) return fail('ระบุสิ่งที่เหลือให้ทำต่อ');
        if (action.status === 'blocked' && !blocker) return fail('ระบุปัญหาที่ติดอยู่');
      }
      item.status = action.status;
      item.result = result;
      item.remaining = action.status === 'done' ? '' : remaining;
      item.blocker = action.status === 'done' ? '' : blocker;
      item.reportDay = dayKey(now);
      item.reportedAt = now;
      item.due = due;
      if (dueTime) item.dueTime = dueTime;
      else delete item.dueTime;
      break;
    }
    case 'ask': {
      const help = clean(action.help);
      if (!help || help.length > UPDATE_TEXT_MAX) return fail('ระบุเรื่องที่ต้องการให้ช่วยไม่เกิน 300 ตัวอักษร');
      if (item.help) return fail('ยกเลิกคำขอเดิมก่อนขอความช่วยเหลือใหม่');
      if (action.target !== undefined) {
        if (!ctx.target || ctx.target.uid !== action.target || ctx.target.uid === by.uid)
          return fail('เลือกสมาชิกคนอื่นที่ยังอยู่ในบ้าน');
        item.target = ctx.target;
      }
      item.help = help;
      break;
    }
    case 'accept':
      if (!item.help || item.helper) return fail('ไม่มีคำขอที่รอคนช่วย');
      if (owner || (item.target && item.target.uid !== by.uid)) return fail('คุณรับคำขอนี้ไม่ได้');
      item.helper = by;
      break;
    case 'release':
      if (item.helper?.uid !== by.uid) return fail('เฉพาะคนที่รับช่วยจึงจะถอนตัวได้');
      delete item.helper;
      break;
    case 'cancel':
      if (!item.help) return fail('ไม่มีคำขอให้ยกเลิก');
      clearHelp(item);
      break;
    case 'carry':
      if (item.planDay > dayKey(now)) return fail('ส่งต่องานนี้ไปพรุ่งนี้แล้ว');
      item.planDay = dayKey(now + 86_400_000);
      break;
    case 'handoff': {
      if (item.handoff) return fail('ถอนคำขอส่งต่องานเดิมก่อน');
      if (!ctx.target || ctx.target.uid !== action.target || ctx.target.uid === by.uid)
        return fail('เลือกผู้รับงานคนอื่นที่ยังอยู่ในบ้าน');
      const note = clean(action.note);
      if (!note || note.length > UPDATE_TEXT_MAX) return fail('ระบุรายละเอียดส่งต่องานไม่เกิน 300 ตัวอักษร');
      item.handoff = { target: ctx.target, note };
      break;
    }
    case 'withdraw':
      if (!item.handoff) return fail('ไม่มีคำขอส่งต่องานให้ถอน');
      delete item.handoff;
      break;
    case 'decline':
      delete item.handoff;
      break;
    case 'takeover':
      item.owner = by;
      clearHelp(item);
      delete item.handoff;
      break;
  }
  return ok(item);
}

/** Apply to current items and retained snapshots during the house's erasure flow. */
export function forgetWork(item: WorkItem, uid: string): WorkItem | null {
  if (item.owner.uid === uid) return null;
  if (item.target?.uid !== uid && item.helper?.uid !== uid && item.handoff?.target.uid !== uid) return item;
  const next = { ...item, revision: item.revision + 1 };
  if (item.target?.uid === uid) clearHelp(next);
  else if (item.helper?.uid === uid) delete next.helper;
  if (item.handoff?.target.uid === uid) delete next.handoff;
  return next;
}
