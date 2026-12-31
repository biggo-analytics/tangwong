/*
 * House roles (like Discord's): the owner makes roles, each a name, a colour and a set of permissions, and gives them to
 * members. A member may hold several roles and gets the union of their permissions. The owner always has everything
 * and is the only one who edits roles, hands the house over or deletes it.
 */
import * as v from 'valibot';

/** The things a role can allow. Anything not listed here (roles, transfer, delete, LINE link...) is the owner's alone. */
export const PERMS = [
  'decor',
  'build',
  'tables',
  'desk',
  'chat',
  'channels.private',
  'board',
  // leave requests (ADR 0043): the order of this list is the order of the role editor, so they sit with the other "ดูแล"
  'forms',
  'leave.approve',
  'leave.all',
  'seeall',
  'kick',
  'assign',
] as const;
export type Perm = (typeof PERMS)[number];
/** The leave permissions start with the owner only: no existing role and not the default helper role gets them. */
const LEAVE_PERMS: readonly Perm[] = ['forms', 'leave.approve', 'leave.all'];

export type PermTier = 'g' | 'y' | 'r';
export interface PermInfo {
  id: Perm;
  /** Thai name, and what it allows. */
  name: string;
  desc: string;
}
/** The permissions in three tiers (green: undoable, yellow: touches other people's things, red: people and privacy). */
export const PERM_TIERS: { tier: PermTier; name: string; sub: string; perms: PermInfo[] }[] = [
  {
    tier: 'g',
    name: 'ทั่วไป',
    sub: 'แก้คืนได้',
    perms: [
      { id: 'decor', name: 'แต่งบ้าน', desc: 'วาง ย้าย ลบของในบ้าน' },
      { id: 'build', name: 'สร้างและปรับห้อง', desc: 'สร้าง ปรับขนาด ลบห้อง ยกห้องให้คน' },
      { id: 'tables', name: 'จัดวงเกม', desc: 'เพิ่ม ลบ ตั้งกติกาวง' },
    ],
  },
  {
    tier: 'y',
    name: 'ดูแล',
    sub: 'จัดการสิ่งที่สมาชิกสร้าง',
    perms: [
      { id: 'desk', name: 'ดูแลโต๊ะทำงาน', desc: 'เปลี่ยนผู้ใช้หรือคืนโต๊ะของสมาชิก' },
      { id: 'chat', name: 'ดูแลแชท', desc: 'แก้ไขหรือลบห้องแชท ลบข้อความและถอนหมุดของคนอื่น' },
      { id: 'channels.private', name: 'สร้างห้องแชทส่วนตัว', desc: 'เลือกสมาชิกห้องได้ ผู้มีสิทธิ์อ่านทุกห้องยังเห็นห้องนี้' },
      { id: 'board', name: 'ดูแลบอร์ด โน้ต ไฟล์', desc: 'ลบของที่คนอื่นโพสต์ แก้และลบนัดในปฏิทิน' },
      { id: 'forms', name: 'จัดการฟอร์ม', desc: 'ตั้งประเภทการลา ผู้อนุมัติ หัวหน้า ห้องที่ลงการ์ด และปฏิทินของบ้าน ไม่เห็นคำขอของใคร' },
      { id: 'leave.approve', name: 'อนุมัติการลา', desc: 'ถูกตั้งเป็นผู้อนุมัติในสายอนุมัติการลา' },
      { id: 'leave.all', name: 'ดูการลาทั้งหมด', desc: 'เห็นว่าใครลาวันไหนทั้งบ้าน ไม่เห็นเหตุผลการลา' },
    ],
  },
  {
    tier: 'r',
    name: 'ต้องไว้ใจ',
    sub: 'เรื่องคนและความเป็นส่วนตัว',
    perms: [
      { id: 'seeall', name: 'เห็นห้องแชทลับทุกห้อง', desc: 'อ่านได้แม้ไม่ได้เข้าร่วม ยกเว้นแชทส่วนตัวและกลุ่มส่วนตัว' },
      { id: 'kick', name: 'เชิญคนออก', desc: 'ตัดการเชื่อมต่อ ห้ามกลับเข้าด้วยลิงก์เดิม' },
      { id: 'assign', name: 'ติดบทบาทให้คนอื่น', desc: 'เฉพาะบทบาทที่สิทธิ์ไม่เกินของตัวเอง' },
    ],
  },
];

/** The colours the owner picks from (a custom #rrggbb is fine too). */
export const ROLE_COLORS = [
  '#4a4fe0',
  '#1fa2c4',
  '#14b8a6',
  '#2f9e6b',
  '#84cc16',
  '#e5a93b',
  '#f97316',
  '#d9534f',
  '#ec4899',
  '#9b59b6',
  '#8b5e3c',
  '#64748b',
] as const;

export const MAX_ROLES = 20;
export const ROLE_NAME_MAX = 24;
export const ROLE_ID = /^[a-z0-9]{1,16}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const CONTROL = /\p{Cc}/u;

/** Ids of the two roles every house starts with (and that houses from before roles were given on migration). */
export const HELPER_ROLE_ID = 'helper';
export const DECORATOR_ROLE_ID = 'decorator';

/** Reserved membership marker. Its hyphen excludes it from ordinary role assignment and role creation. */
export const CO_OWNER_ROLE_ID = 'co-owner';
export const CoOwnerSchema = v.strictObject({ on: v.boolean() });
const DELEGABLE: readonly Perm[] = ['decor', 'build', 'tables', 'desk'];
const CO_OWNER_PERMS: readonly Perm[] = [...DELEGABLE, 'kick', 'assign'];

export interface RoleDef {
  id: string;
  name: string;
  /** '#rrggbb', lower case. */
  color: string;
  perms: Perm[];
  /** Anyone may write @this-role (`<@r_ID>`) and tell its members. Set by the owner; absent means off. */
  mentionable?: true | undefined;
}

/** Group mentions: `<@here>` (members who are connected) and `<@r_ID>` (a mentionable role). */
export const MENTION_HERE = 'here';
const ROLE_MENTION = /^r_([a-z0-9]{1,16})$/;
export const roleMention = (id: string) => `r_${id}`;
/** The role id inside a mention token, or undefined when the token is not a role mention. */
export const roleOfMention = (token: string): string | undefined => ROLE_MENTION.exec(token)?.[1];

/**
 * The roles a new house starts with, and the ones existing houses get when moved to roles. The helper role holds
 * everything but `assign`: a former mod could not hand out roles before, and must not gain that by the move.
 */
export const DEFAULT_ROLES: RoleDef[] = [
  {
    id: HELPER_ROLE_ID,
    name: 'ผู้ช่วยดูแล',
    color: '#4a4fe0',
    perms: PERMS.filter((p) => p !== 'assign' && !LEAVE_PERMS.includes(p)),
  },
  { id: DECORATOR_ROLE_ID, name: 'ช่างตกแต่ง', color: '#2f9e6b', perms: ['decor'] },
];

/** What the owner sends to make or change a role (the id is in the URL). */
export const RoleInputSchema = v.object({
  name: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, 'bad_role_name'),
    v.maxLength(ROLE_NAME_MAX, 'bad_role_name'),
    v.check((s) => !CONTROL.test(s), 'bad_role_name'),
  ),
  color: v.pipe(
    v.string(),
    v.regex(COLOR, 'bad_color'),
    v.transform((s) => s.toLowerCase()),
  ),
  perms: v.pipe(
    v.array(v.picklist(PERMS), 'bad_perms'),
    v.maxLength(PERMS.length, 'bad_perms'),
    v.transform((l) => PERMS.filter((p) => l.includes(p))),
  ),
  mentionable: v.optional(
    v.pipe(
      v.boolean(),
      v.transform((on) => (on ? (true as const) : undefined)),
    ),
  ),
});
export type RoleInput = v.InferOutput<typeof RoleInputSchema>;

/** Assigning a role to a member (or taking it off): a role id. */
export const RoleIdSchema = v.pipe(v.string(), v.regex(ROLE_ID));

/** Does this set of roles allow `perm`? The owner (who holds no roles) is checked by the caller: `owner` is always true. */
export function permsOf(roles: readonly RoleDef[], ids: readonly string[]): Set<Perm> {
  const out = new Set<Perm>(ids.includes(CO_OWNER_ROLE_ID) ? CO_OWNER_PERMS : []);
  for (const r of roles) if (r.id !== CO_OWNER_ROLE_ID && ids.includes(r.id)) for (const p of r.perms) out.add(p);
  return out;
}

/** May someone holding `own` hand out (or take away) a role with these permissions? Only when it is nothing beyond their own. */
export const canGrant = (own: ReadonlySet<Perm>, role: Pick<RoleDef, 'perms'>) => role.perms.every((p) => own.has(p));

// Limit delegation to routine tasks, even if a separate role grants access to private channels.
export const canDelegateRole = (own: ReadonlySet<Perm>, role: Pick<RoleDef, 'perms'>, coOwner: boolean) =>
  canGrant(own, role) && (!coOwner || role.perms.every((p) => DELEGABLE.includes(p)));

/** A role id that is not taken (the two defaults keep their fixed ids). */
export function newRoleId(taken: readonly string[], random: () => number = Math.random): string {
  for (;;) {
    const id = Array.from({ length: 8 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(random() * 36)]).join(
      '',
    );
    if (!taken.includes(id)) return id;
  }
}
