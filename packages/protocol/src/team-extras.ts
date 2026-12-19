import { dayKey } from '@tangwong/meeting';
import * as v from 'valibot';

export const EXTRA_FEATURES = [
  'release',
  'knowledge',
  'support',
  'calendar',
  'content',
  'leave',
  'overtime',
  'crm',
  'hiring',
  'checkin',
] as const;
export type ExtraFeature = (typeof EXTRA_FEATURES)[number];
export const extraLabels: Record<ExtraFeature, string> = {
  release: 'ตรวจรุ่น',
  knowledge: 'คลังความรู้',
  support: 'รับเรื่อง',
  calendar: 'ปฏิทิน',
  content: 'แผนเนื้อหา',
  leave: 'การลา',
  overtime: 'ล่วงเวลา',
  crm: 'ดีลและใบเสนอราคา',
  hiring: 'การรับสมัคร',
  checkin: 'เช็กอิน',
};

export const releaseSteps = [
  'ตรวจและอนุมัติ PR',
  'ผ่าน Unit Test',
  'ผ่าน Integration Test',
  'สร้างรุ่นสำเร็จ',
  'ติดตั้งบน DEV',
  'ผ่าน QA',
  'ผ่าน UAT',
  'ทบทวนการเปลี่ยนฐานข้อมูล',
  'ตรวจสอบข้อมูลสำรอง',
  'ยืนยันแผนย้อนกลับ',
  'อนุมัติขึ้น Production',
  'ติดตั้งบน Production',
  'ผ่าน Smoke Test',
] as const;
export const releaseApproval = 10;
export const knowledgeCategories = ['คู่มือ', 'มติที่ประชุม', 'ส่งต่องาน', 'รายงานประชุม', 'รายงานเหตุ', 'คำถามที่พบบ่อย'] as const;
export const extraStages = {
  content: ['ร่าง', 'รอตรวจ', 'อนุมัติแล้ว', 'เผยแพร่แล้ว'],
  crm: ['เริ่มคุย', 'เสนอราคา', 'ตกลงแล้ว', 'ยุติดีล'],
  hiring: ['รับเรื่อง', 'คัดกรอง', 'สัมภาษณ์', 'เสนอเข้าทำงาน', 'ปิดรับ'],
} as const;
const text = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max), v.regex(/^[^\p{Cc}]*$/u));
const title = text(100);
// Only a link for the user's browser, never fetched by the Worker.
const url = v.pipe(
  text(320),
  v.check((value) => {
    if (!/^https:\/\/[^/\\\s]/.test(value)) return false;
    try {
      const parsed = new URL(value);
      return !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }),
);
const number = (low: number, high: number) => v.pipe(v.number(), v.integer(), v.minValue(low), v.maxValue(high));
const id = number(1, Number.MAX_SAFE_INTEGER);
const timestamp = number(946684800000, 4102444799999);
const span = { start: timestamp, end: timestamp };
const meeting = { title, link: v.optional(url), ...span };
const paragraph = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(1800),
  v.check((value) => !/\p{Cc}/u.test(value.replaceAll('\n', ''))),
);
export const ExtraDraftSchema = v.variant('feature', [
  v.strictObject({
    feature: v.literal('release'),
    title,
    sha: v.optional(v.pipe(v.string(), v.regex(/^[a-f0-9]{40}$/))),
  }),
  v.strictObject({
    feature: v.literal('knowledge'),
    title,
    category: v.picklist(knowledgeCategories),
    body: paragraph,
    link: v.optional(url),
  }),
  v.strictObject({
    feature: v.literal('support'),
    title,
    feedback: v.boolean(),
    slaHours: number(1, 720),
    body: paragraph,
    link: v.optional(url),
  }),
  v.strictObject({ feature: v.literal('calendar'), ...meeting }),
  v.strictObject({ feature: v.literal('content'), ...meeting, page: text(60) }),
  v.strictObject({ feature: v.literal('leave'), ...span }),
  v.strictObject({ feature: v.literal('overtime'), ...span }),
  v.strictObject({
    feature: v.literal('crm'),
    title,
    scope: text(300),
    satang: number(1, 999999999999),
    expires: timestamp,
  }),
  v.strictObject({ feature: v.literal('hiring'), title, code: v.pipe(text(32), v.regex(/^[A-Za-z0-9_-]+$/)) }),
  // No location, accuracy, device identifier, free text or client-supplied time.
  v.strictObject({ feature: v.literal('checkin'), mode: v.picklist(['office', 'wfh']) }),
]);
export type ExtraDraft = v.InferOutput<typeof ExtraDraftSchema>;
// A shared workplace that the administrator enters manually. Never a check-in observation.
const officeSite = v.strictObject({
  latE4: number(-900000, 900000),
  lonE4: number(-1800000, 1800000),
  radius: number(10, 5000),
});
export type OfficeSite = v.InferOutput<typeof officeSite>;
export const ExtraActionSchema = v.variant('kind', [
  v.strictObject({ kind: v.literal('site'), site: v.nullable(officeSite) }),
  v.strictObject({ kind: v.literal('create'), draft: ExtraDraftSchema }),
  v.strictObject({ kind: v.literal('edit'), id, draft: ExtraDraftSchema }),
  v.strictObject({ kind: v.literal('remove'), id }),
  v.strictObject({ kind: v.literal('verify'), id, step: number(0, releaseSteps.length - 1), evidence: url }),
  v.strictObject({ kind: v.literal('stage'), id, to: number(1, 4) }),
  v.strictObject({ kind: v.literal('claim'), id }),
  v.strictObject({ kind: v.literal('resolve'), id, reply: text(400) }),
  v.strictObject({ kind: v.literal('decide'), id, approved: v.boolean() }),
  v.strictObject({ kind: v.literal('checkout'), id }),
]);
export type ExtraAction = v.InferOutput<typeof ExtraActionSchema>;
export type ExtraEntry = ExtraDraft & {
  id: number;
  uid: string;
  created: number;
  updated: number;
  stage: number;
  evidence?: { by: string; at: number; url: string }[];
  handler?: string;
  reply?: string;
  reviewer?: string;
};
export type ExtraState = { seq: number; entries: ExtraEntry[]; site?: OfficeSite };
export type ExtraContext = { uid: string; admin: boolean; now: number; members: string[]; enabled: readonly string[] };
export const initialExtras = (): ExtraState => ({ seq: 0, entries: [] });
export const adminExtra = (f: ExtraFeature) => f === 'crm' || f === 'hiring';
export const personalExtra = (f: ExtraFeature) => f === 'leave' || f === 'overtime' || f === 'checkin';
const allowed = (feature: ExtraFeature, ctx: ExtraContext) =>
  ctx.enabled.includes(feature) && (ctx.admin || (!adminExtra(feature) && ctx.members.includes(ctx.uid)));
const visible = (entry: ExtraEntry, ctx: ExtraContext) =>
  allowed(entry.feature, ctx) && (!personalExtra(entry.feature) || ctx.admin || entry.uid === ctx.uid);

/** Only send visible rows. The sequence counter is private to the reducer. */
export function viewExtras(state: ExtraState, ctx: ExtraContext): ExtraState {
  return {
    seq: 0,
    entries: state.entries.filter((e) => visible(e, ctx)),
    ...(state.site && allowed('checkin', ctx) ? { site: state.site } : {}),
  };
}

export function eraseExtras(state: ExtraState, uid: string): ExtraState {
  const entries = state.entries
    .filter((e) => e.uid !== uid)
    .map((entry) => {
      if (entry.handler === uid || entry.reviewer === uid) {
        const clean = { ...entry, stage: 0 };
        delete clean.handler;
        delete clean.reply;
        delete clean.reviewer;
        return clean;
      }
      const at = entry.evidence?.findIndex((item) => item.by === uid) ?? -1;
      // A release cannot retain a later approval when its prerequisite was erased.
      if (at >= 0) return { ...entry, stage: at, evidence: entry.evidence!.slice(0, at) };
      return entry;
    });
  return { ...state, entries };
}

const denied = 'ไม่พบรายการนี้หรือคุณไม่มีสิทธิ์ทำรายการ';
const day = 86_400_000;
/** Return the first same-length slot after conflicts in the shared project calendar.
 * Personal schedules are deliberately excluded even when the viewer is an approver. */
export function teamSlot(entries: ExtraEntry[], start: number, end: number, skip?: number) {
  const events = entries
    .filter((e): e is Extract<ExtraEntry, { feature: 'calendar' }> => e.feature === 'calendar' && e.id !== skip)
    .sort((a, b) => a.start - b.start);
  const duration = end - start;
  let next = start;
  for (const e of events) {
    if (e.start >= next + duration) break;
    next = Math.max(next, e.end);
  }
  return { start: next, end: next + duration };
}
function validateDraft(d: ExtraDraft, entries: ExtraEntry[], ctx: ExtraContext, skip?: number): string | undefined {
  if ('start' in d) {
    if (d.start >= d.end || d.end - d.start > (d.feature === 'overtime' ? 1 : 366) * day)
      return 'ตรวจช่วงเวลาเริ่มและสิ้นสุดอีกครั้ง';
    if (d.feature === 'calendar' && teamSlot(entries, d.start, d.end, skip).start !== d.start)
      return 'เวลาซ้อนกับนัดของโครงการ โปรดเลือกช่วงว่าง';
    if (
      personalExtra(d.feature) &&
      entries.some(
        (e) =>
          e.uid === ctx.uid &&
          (e.feature === 'leave' || e.feature === 'overtime') &&
          e.stage !== 2 &&
          e.start < d.end &&
          d.start < e.end,
      )
    )
      return 'เวลาซ้อนกับคำขอเดิมของคุณ';
  }
  if (d.feature === 'crm' && d.expires <= ctx.now) return 'ระบุวันหมดอายุในอนาคต';
  if (
    d.feature === 'checkin' &&
    entries.some((e) => e.uid === ctx.uid && e.feature === 'checkin' && dayKey(e.created) === dayKey(ctx.now))
  )
    return 'คุณเช็กอินวันนี้แล้ว';
}
export function canEditExtra(entry: ExtraEntry, uid: string) {
  return (
    entry.uid === uid &&
    (entry.feature === 'knowledge' ||
      entry.feature === 'calendar' ||
      (entry.stage === 0 &&
        (entry.feature === 'content' ||
          entry.feature === 'crm' ||
          entry.feature === 'hiring' ||
          entry.feature === 'support')))
  );
}
/** Computes legal workflow steps for both the server and the UI. An author never approves their own content. */
export function nextExtraStages(entry: ExtraEntry, uid: string, admin: boolean): number[] {
  const { feature, stage } = entry;
  if (feature === 'content' && stage === 1) return admin && entry.uid !== uid ? [2] : [];
  if (!admin && entry.uid !== uid) return [];
  if (feature === 'crm') return stage === 0 ? [1, 3] : stage === 1 ? [2, 3] : [];
  if (feature === 'hiring') return stage < 3 ? [stage + 1, 4] : stage === 3 ? [4] : [];
  return feature === 'content' && stage < 3 ? [stage + 1] : [];
}
export function canClaimSupport(entry: ExtraEntry, members: readonly string[]) {
  return (
    entry.feature === 'support' &&
    (entry.stage === 0 || (entry.stage === 1 && (!entry.handler || !members.includes(entry.handler))))
  );
}

export function canVerifyRelease(entry: ExtraEntry, uid: string, admin: boolean) {
  if (entry.feature !== 'release' || entry.stage >= releaseSteps.length) return false;
  return entry.stage === releaseApproval ? admin && entry.uid !== uid : admin || entry.uid === uid;
}

export function applyExtra(state: ExtraState, action: ExtraAction, ctx: ExtraContext): ExtraState | string {
  const { uid, admin, now } = ctx;
  if (action.kind === 'site') {
    if (!admin || !allowed('checkin', ctx)) return denied;
    return action.site ? { ...state, site: action.site } : { entries: state.entries, seq: state.seq };
  }
  if (action.kind === 'create') {
    const { draft } = action;
    if (!allowed(draft.feature, ctx)) return denied;
    const error = validateDraft(draft, state.entries, ctx);
    if (error) return error;
    const limit = draft.feature === 'checkin' ? 500 : draft.feature === 'release' ? 20 : 80;
    if (state.entries.filter((e) => e.feature === draft.feature).length >= limit)
      return 'รายการเต็มแล้ว โปรดลบรายการที่ไม่ใช้ก่อน';
    const id = state.seq + 1;
    return {
      ...state,
      seq: id,
      entries: [{ ...draft, id, uid, created: now, updated: now, stage: 0 }, ...state.entries],
    };
  }
  const item = state.entries.find((e) => e.id === action.id);
  if (!item || !visible(item, ctx)) return denied;
  const owner = item.uid === uid;
  const change = (next: ExtraEntry): ExtraState => ({
    ...state,
    entries: state.entries.map((e) => (e === item ? { ...next, updated: now } : e)),
  });
  switch (action.kind) {
    case 'remove':
      if (!owner && !admin) return denied;
      return { ...state, entries: state.entries.filter((e) => e !== item) };
    case 'edit': {
      if (!canEditExtra(item, uid) || action.draft.feature !== item.feature) return denied;
      const error = validateDraft(action.draft, state.entries, ctx, item.id);
      if (error) return error;
      return change({ ...action.draft, id: item.id, uid, created: item.created, updated: now, stage: 0 });
    }
    case 'verify':
      if (!canVerifyRelease(item, uid, admin) || action.step !== item.stage) return denied;
      return change({
        ...item,
        evidence: [...(item.evidence ?? []), { by: uid, at: now, url: action.evidence }],
        stage: item.stage + 1,
      });
    case 'decide':
      if (!admin || owner || item.stage !== 0 || (item.feature !== 'leave' && item.feature !== 'overtime'))
        return denied;
      return change({ ...item, reviewer: uid, stage: action.approved ? 1 : 2 });
    case 'claim':
      if (!canClaimSupport(item, ctx.members)) return denied;
      return change({ ...item, handler: uid, stage: 1 });
    case 'resolve':
      if (item.feature !== 'support' || item.stage !== 1 || item.handler !== uid) return denied;
      return change({ ...item, reply: action.reply, stage: 2 });
    case 'checkout':
      if (!owner || item.feature !== 'checkin' || item.stage !== 0 || dayKey(item.created) !== dayKey(now))
        return denied;
      return change({ ...item, stage: 1 });
    case 'stage':
      if (!nextExtraStages(item, uid, admin).includes(action.to)) return denied;
      if (item.feature === 'crm' && action.to !== 3 && item.expires <= now) return 'ใบเสนอราคาหมดอายุแล้ว';
      return change({
        ...item,
        stage: action.to,
        ...(item.feature === 'content' && action.to === 2 ? { reviewer: uid } : {}),
      });
  }
}
