import type {
  AnalyticsConfig,
  AuditEntry,
  BankView,
  ClubAction,
  ClubView,
  HouseInfo,
  HouseTheme,
  HouseView,
  LeagueRow,
  LoanView,
  Look,
  Me,
  MusicVideo,
  MyReport,
  PushInfo,
  PushSubscriptionJson,
  RoleDef,
  RoleInput,
  RoundRecord,
  SharedFile,
  SignInProvider,
  StandupPreview,
  StandupReviewRequest,
  TableAccess,
  TableSummary,
  TkFile,
} from '@tangwong/protocol';
import { DEFAULT_STARTER, LOAN_MAX_OPEN, LOAN_MAX_PAIR, ProfileSchema, type Starter } from '@tangwong/protocol';
import type { FestivalMode } from '@tangwong/protocol/festival';
import type { MeetPlan, MeetPlanInfo, MeetPlanRequest } from '@tangwong/protocol/meet-plan';
import type { SubscriptionRequest, SubscriptionView } from '@tangwong/protocol/plans';
import { is } from 'valibot';
import { startAnalytics } from './analytics';
import { type KnownHouse, validHouse } from './house-summary';
import { isAndroidApp, isWindowsApp } from './standalone';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

const MESSAGES: Record<string, string> = {
  feature_paused: 'ผู้ดูแลปิดฟีเจอร์นี้ชั่วคราว ลองใหม่ภายหลัง',
  report_limit: 'ส่งรายงานครบแล้ว ลองใหม่ภายหลัง',
  image_too_large: 'รูปใหญ่เกินไป',
  image_not_jpeg: 'ใช้รูปนี้ไม่ได้',
  no_session: 'ต้องตั้งชื่อก่อนเข้าบ้าน',
  plan_members_full: 'สมาชิกเต็มตามแพ็กเกจแล้ว ติดต่อเจ้าของบ้าน',
  not_member: 'ยังไม่ได้เป็นสมาชิก ขอลิงก์ชวนจากคนในบ้าน',
  bad_invite: 'ลิงก์ชวนใช้ไม่ได้หรือหมดอายุ ขอลิงก์ใหม่จากคนในบ้าน',
  banned: 'คุณถูกเชิญออกจากบ้านนี้แล้ว',
  no_house: 'ไม่พบบ้านนี้',
  rate_limited: 'ทำรายการถี่เกินไป รอสักครู่แล้วลองใหม่',
  insufficient: 'ชิปไม่พอ',
  no_member: 'ไม่พบสมาชิกคนนี้',
  not_allowed: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  no_link: 'ไม่พบบัญชีที่ผูกไว้ อาจยกเลิกแล้ว',
  too_many_channels: 'ห้องแชตเต็มแล้ว ลบห้องเก่าก่อน',
  too_many_decor: 'ของแต่งบ้านเต็มแล้ว ลบชิ้นเก่าก่อน',
  no_decor: 'ไม่พบของชิ้นนี้ อาจถูกลบแล้ว',
  no_channel: 'ไม่พบห้องแชตนี้ อาจถูกลบแล้ว',
  owner_only: 'เฉพาะเจ้าของบ้าน',
  no_role: 'ไม่พบบทบาทนี้ อาจถูกลบแล้ว',
  name_taken: 'มีบทบาทชื่อนี้แล้ว',
  too_many_roles: 'บทบาทเต็มแล้ว ลบบทบาทเก่าก่อน',
  bad_role_name: 'ใช้ชื่อบทบาท 1–24 ตัวอักษร',
  bad_color: 'สีไม่ถูกต้อง',
  bad_perms: 'สิทธิ์ไม่ถูกต้อง',
  owner_cannot_leave: 'เจ้าของบ้านออกจากบ้านตัวเองไม่ได้',
  account_changed: 'บัญชีเปลี่ยนแล้ว โหลดหน้าใหม่',
  houses_pending: 'ยังมีข้อมูลบ้านค้างอยู่ ตรวจสอบแล้วลองใหม่',
  cannot_remove_owner: 'เชิญเจ้าของบ้านออกไม่ได้',
  bad_origin: 'ระบบไม่รับคำขอจากเว็บอื่น',
  internal: 'ระบบขัดข้อง ลองใหม่อีกครั้ง',
  file_too_large: 'ไฟล์ใหญ่เกิน 10 MB',
  quota_full: 'พื้นที่ไฟล์ของบ้านเต็ม ลบไฟล์เก่าในแผงไฟล์ก่อน',
  empty_file: 'ไฟล์ว่าง ส่งไม่ได้',
  video_too_large: 'วิดีโอใหญ่เกิน 25 MB',
  site_full: 'พื้นที่ไฟล์ของระบบเต็ม ส่งไฟล์ใหม่ไม่ได้ แต่ยังเปิดไฟล์เดิมได้',
  tk_quota_full: 'พื้นที่ไฟล์แนบของบ้านเต็ม ลบไฟล์แนบจากการ์ดเก่าก่อน',
  tk_not_member: 'เฉพาะสมาชิกบอร์ดที่แนบไฟล์ได้',
  tk_not_found: 'ไม่พบบอร์ดนี้ อาจถูกลบไปแล้ว',
  temporarily_unavailable: 'ระบบไม่ว่าง รอสักครู่แล้วลองใหม่',
  server_misconfigured: 'ระบบยังไม่พร้อม แจ้งผู้ดูแล',
  bad_destination: 'ไม่พบปลายทางไฟล์ เลือกห้องหรือเธรดใหม่',
  bad_name: 'ชื่อไฟล์ใช้ไม่ได้ ลองเปลี่ยนชื่อ',
  no_file: 'ไม่พบไฟล์นี้ อาจถูกลบไปแล้ว',
  binary_required: 'ส่งไฟล์ไม่สำเร็จ',
  line_disabled: 'ยังไม่ได้ตั้งค่า LINE bot ของระบบ',
  name_mismatch: 'ชื่อบ้านไม่ตรง พิมพ์ให้ตรงทุกตัวอักษร',
  network: 'ต่อเน็ตไม่ได้ ลองใหม่อีกครั้ง',
  timeout: 'การเชื่อมต่อหมดเวลา ตรวจสอบผลของรายการก่อนลองใหม่',
  invalid_response: 'ได้รับข้อมูลไม่ครบ ตรวจสอบผลของรายการก่อนลองใหม่',
  no_table: 'ไม่พบวงนี้ อาจถูกปิดไปแล้ว',
  club_size: 'เลือกเพื่อน 1 คนสำหรับเกมคู่ หรือ 3 หรือ 7 คนสำหรับการแข่งขัน',
  club_changed: 'เกมเปลี่ยนไปแล้ว ตรวจสอบตาเล่นล่าสุดอีกครั้ง',
  club_move: 'เดินแบบนี้ไม่ได้ เลือกช่องที่เล่นได้',
  club_unavailable: 'บางคนในรายชื่อนี้เล่นด้วยกันไม่ได้ เลือกกลุ่มใหม่อีกครั้ง',
  club_full: 'รายการเต็มแล้ว รอให้เกมจบหรือยกเลิกคำชวนที่ค้างอยู่',
  too_many_tables: 'วงประเภทนี้ครบแล้ว (ป๊อกเด้งได้ 4 วง ดัมมี่ได้ 2 วง)',
  last_table: 'บ้านต้องมีอย่างน้อย 1 วง',
  set_table: 'วงนี้มีโต๊ะวางอยู่ ลบโต๊ะในบ้านก่อนจึงจะปิดวงได้',
  in_round: 'วงนี้กำลังเล่นอยู่ รอจบตานี้ก่อน',
  bet_order: 'ลงต่ำสุดต้องไม่มากกว่าลงสูงสุด',
  bet_over_buyin: 'ลงสูงสุดต้องไม่เกินชิปที่ใช้นั่ง',
  too_many_seated: 'ที่นั่งใหม่ไม่พอสำหรับคนที่นั่งอยู่ ให้บางคนลุกก่อน',
  bad_rules: 'กติกาไม่ถูกต้อง',
  group_full: 'กลุ่มคุยเต็มแล้ว (สูงสุด 8 คน รวมคนที่ชวนไว้)',
  not_invited: 'ไม่ได้รับเชิญเข้ากลุ่มนี้ หรือกลุ่มจบไปแล้ว',
  bad_video: 'ลิงก์ YouTube ไม่ถูกต้อง',
  bad_playlist: 'ลิงก์เพลย์ลิสต์ YouTube ไม่ถูกต้อง',
  playlist_unavailable: 'อ่านเพลย์ลิสต์ไม่ได้ อาจเป็นรายการส่วนตัวหรือมิกซ์เฉพาะบุคคลของ YouTube',
  music_unavailable: 'เพลงนี้เล่นนอก YouTube ไม่ได้ หรือหาวิดีโอไม่เจอ',
  music_lookup_failed: 'ติดต่อ YouTube ไม่ได้ ลองอีกครั้ง',
  music_search_failed: 'ค้นหาไม่สำเร็จ ลองใหม่หรือวางลิงก์ YouTube',
  daily_limit: 'วันนี้ใช้ครบจำนวนแล้ว ลองใหม่พรุ่งนี้',
  music_quota: 'วันนี้ค้นหาเพลงครบโควตาแล้ว ใช้ลิงก์ YouTube แทนได้',
  push_off: 'เว็บนี้ยังไม่ได้เปิดระบบแจ้งเตือน',
  push_service: 'ตั้งวงยังส่งแจ้งเตือนผ่านเบราว์เซอร์นี้ไม่ได้ ลอง Chrome, Edge, Firefox หรือ Safari',
  push_full: 'บ้านนี้มีเครื่องที่รับแจ้งเตือนครบแล้ว',
  push_failed: 'เบราว์เซอร์ปฏิเสธการแจ้งเตือน ลองปิดแล้วเปิดแจ้งเตือนใหม่',
  no_push: 'เครื่องนี้ยังไม่ได้เปิดแจ้งเตือนในบ้านนี้',
  bad_keys: 'ข้อมูลแจ้งเตือนของเบราว์เซอร์ไม่ถูกต้อง ลองอีกครั้ง',
  bad_endpoint: 'ข้อมูลแจ้งเตือนของเบราว์เซอร์ไม่ถูกต้อง ลองอีกครั้ง',
  bad_amount: 'จำนวนชิปไม่ถูกต้อง',
  bad_accounts: 'ยืมหรือโอนให้ตัวเองไม่ได้',
  bad_days: 'เลือกวันคืนใหม่',
  no_loan: 'ไม่พบรายการยืมนี้',
  bad_key: 'ส่งรายการนี้แล้ว ตรวจผลก่อนลองใหม่',
  loan_waiting: 'ยังรอเพื่อนคนนี้ตอบข้อเสนอเดิม',
  loan_pair_limit: `ยืมกันค้างอยู่ครบ ${LOAN_MAX_PAIR} รายการแล้ว ให้คืนก่อน`,
  loan_limit: `คุณมีรายการยืมค้างครบ ${LOAN_MAX_OPEN} รายการแล้ว`,
  loan_limit_them: 'เพื่อนคนนี้มีรายการยืมค้างครบแล้ว',
  loan_closed: 'รายการนี้ปิดไปแล้ว',
  loan_expired: 'ข้อเสนอนี้หมดเวลาแล้ว',
  lender_short: 'คนให้ยืมมีชิปไม่พอแล้ว',
  lender_left: 'คนให้ยืมออกจากบ้านไปแล้ว',
  nudge_wait: 'ทวงได้วันละครั้ง',
};
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return Object.hasOwn(MESSAGES, e.code) ? MESSAGES[e.code]! : e.code;
  return e instanceof Error ? e.message : String(e);
}

const REQUEST_TIMEOUT_MS = 20_000;
// A 10 MB file can take almost three minutes to send over a 512 kbps uplink.
const UPLOAD_TIMEOUT_MS = 180_000;
// a 25 MB video takes about seven minutes on such an uplink
const VIDEO_TIMEOUT_MS = 480_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Keep one deadline through the response body. Never replay a write whose result is unknown. */
export async function request<T>(path: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS) {
  if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
  const controller = new AbortController();
  const abort = () => controller.abort();
  init.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  try {
    const res = await fetch(path, {
      ...init,
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
    });
    const data: unknown = await res.json().catch(() => null);
    if (controller.signal.aborted) throw controller.signal.reason;
    if (!res.ok) {
      const code = isObject(data) && typeof data.error === 'string' ? data.error : '';
      throw new ApiError(res.status, /^[a-z][a-z0-9_]{0,63}$/.test(code) ? code : `http_${res.status}`);
    }
    // Even a 200 can be a proxy login page, a truncated response, or the SPA fallback.
    if (!isObject(data) || 'error' in data) throw new ApiError(res.status, 'invalid_response');
    return { data: data as T, status: res.status };
  } catch (error) {
    if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, controller.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', abort);
  }
}

/** For the calls of a screen that loads by itself: they stay in its own chunk. */
export async function req<T>(
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  body?: unknown,
  timeoutMs?: number,
): Promise<T> {
  const { data } = await request<T>(
    path,
    {
      method,
      headers: method !== 'GET' ? { 'Content-Type': 'application/json' } : undefined,
      body: method !== 'GET' ? JSON.stringify(body ?? {}) : undefined,
    },
    timeoutMs,
  );
  return data;
}

const h = (id: string) => `/api/houses/${encodeURIComponent(id)}`;

async function uploadFile(
  id: string,
  file: File,
  where: { ch?: number; dm?: string; parent?: number; quiet?: boolean } = {},
): Promise<SharedFile> {
  const q = new URLSearchParams({ name: file.name || 'file', type: file.type || 'application/octet-stream' });
  if (where.quiet) q.set('quiet', '1');
  if (where.ch) q.set('ch', String(where.ch));
  if (where.dm) q.set('dm', where.dm);
  if (where.parent) q.set('parent', String(where.parent));
  const { data, status } = await request<{ file: SharedFile }>(
    `${h(id)}/files?${q}`,
    { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file },
    UPLOAD_TIMEOUT_MS,
  );
  if (!isObject(data.file) || typeof data.file.id !== 'string' || !data.file.id)
    throw new ApiError(status, 'invalid_response');
  return data.file;
}

/** One attachment of a task board: the raw bytes, named and typed in the query. */
async function uploadTaskFile(id: string, board: number, body: Blob, name: string): Promise<TkFile> {
  const q = new URLSearchParams({ board: String(board), name, type: body.type || 'application/octet-stream' });
  const { data, status } = await request<{ file: TkFile }>(
    `${h(id)}/task-files?${q}`,
    { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body },
    VIDEO_TIMEOUT_MS,
  );
  if (!isObject(data.file) || typeof data.file.id !== 'string') throw new ApiError(status, 'invalid_response');
  return data.file;
}

/** Make a board out of what the page read from a file. Raw bytes, as uploads are: it is longer than a JSON call may be. */
async function importBoard(id: string, board: string): Promise<number> {
  const { data, status } = await request<{ board: number }>(
    `${h(id)}/task-files?import`,
    { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: board },
    UPLOAD_TIMEOUT_MS,
  );
  if (!Number.isSafeInteger(data.board)) throw new ApiError(status, 'invalid_response');
  return data.board;
}

export const api = {
  uploadTaskFile,
  importBoard,
  /** A board as a file: a spreadsheet (csv), or everything a new board can be made from (json). */
  boardExportUrl: (id: string, board: number, format: 'csv' | 'json') =>
    `${h(id)}/tasks/boards/${board}/export?format=${format}`,
  taskFileUsage: (id: string) =>
    req<{ used: number; quota: number; warn: boolean }>('GET', `${h(id)}/task-files/usage`),
  taskFileUrl: (id: string, fid: string, download = false) =>
    `${h(id)}/task-files/${encodeURIComponent(fid)}${download ? '?dl=1' : ''}`,
  previewStandup: (id: string, round: Extract<StandupReviewRequest, { action: 'preview' | 'meeting-preview' }>) =>
    req<StandupPreview>('POST', `${h(id)}/standup-review`, round, round.ai ? 115_000 : undefined),
  sendStandup: (id: string, review: Extract<StandupReviewRequest, { action: 'send' | 'meeting-send' }>) =>
    req<{ ok: true; sent?: boolean }>('POST', `${h(id)}/standup-review`, review),
  /** What a meeting means for the room's task board (ADR 0051): the room's state, or one plan. */
  meetPlan: <T extends MeetPlanRequest>(id: string, m: T) =>
    req<T['action'] extends 'get' | 'apply' | 'undo' ? MeetPlan : MeetPlanInfo>('POST', `${h(id)}/meet-plan`, m),
  /** This person's own reports: what is waiting (no text) and what was closed, with the team's reply. */
  myReports: () => req<{ reports: MyReport[] }>('GET', '/api/reports/mine'),
  report: (category: string, message: string) => req<{ id: string }>('POST', '/api/reports', { category, message }),
  /** One shrunk JPEG for a report this person just sent (see `shrinkImage`). */
  reportImage: (id: string, image: Blob) =>
    request(
      `/api/reports/${encodeURIComponent(id)}/images`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'image/jpeg' },
        body: image,
      },
      UPLOAD_TIMEOUT_MS,
    ),
  me: async (signal?: AbortSignal): Promise<Me | null> => {
    const { data, status } = await request<{ me: Me | null; analytics?: AnalyticsConfig }>('/api/me', {
      method: 'GET',
      signal,
    });
    startAnalytics(data.analytics);
    // Only an explicit null means that the browser has no session.
    const m = data.me;
    if (m === null || (isObject(m) && typeof m.uid === 'string' && m.uid && is(ProfileSchema, m))) return m;
    throw new ApiError(status, 'invalid_response');
  },
  saveMe: (name: string, look: Look) =>
    req<{ me: Me; analytics?: AnalyticsConfig }>('POST', '/api/me', { name, look }).then((r) => {
      startAnalytics(r.analytics);
      return r.me;
    }),
  logout: () => req('POST', '/api/logout'),
  logoutAll: () => req('POST', '/api/logout/all', {}),
  eraseNextHouse: async (uid: string) => {
    const r = await req<{ ok: true; more: boolean }>('POST', '/api/me/erase-houses', { uid });
    if (r.ok !== true || typeof r.more !== 'boolean') throw new ApiError(200, 'invalid_response');
    return r.more;
  },
  deleteAccount: async (uid: string) => {
    const r = await req<{ ok: true }>('POST', '/api/me/delete', { uid });
    if (r.ok !== true) throw new ApiError(200, 'invalid_response');
    return r;
  },
  /** The sign-ins (LINE, Google, …) linked to this account. */
  links: () =>
    req<{
      links: { id: string; provider: SignInProvider; label: string | null; email: string | null; at: number }[];
    }>('GET', '/api/me/links').then((r) => r.links),
  unlink: (id: string) => req<{ ok: true; left: number }>('POST', `/api/me/links/${id}/delete`, {}),
  /** Read-only AI connections (ADR 0036). */
  mcpConsent: (q: string) =>
    req<{ client: { name: string; host: string }; houses: { id: string; name: string }[]; deny: string }>(
      'GET',
      `/api/mcp/consent?${q}`,
    ),
  mcpAuthorize: (b: {
    client_id: string;
    redirect_uri: string;
    state?: string;
    code_challenge: string;
    houses: string[];
  }) => req<{ redirect: string }>('POST', '/api/mcp/authorize', b),
  mcpApps: () =>
    req<{
      apps: { id: string; name: string; at: number; last: number; houses: { id: string; name: string }[] }[];
    }>('GET', '/api/me/mcp-apps').then((r) => r.apps),
  mcpDisconnect: (id: string) => req<{ ok: true }>('POST', `/api/me/mcp-apps/${id}/delete`, {}),
  setHouseFight: (id: string, set: { on?: boolean; meet?: boolean; work?: boolean }) =>
    req<{ ok: true }>('PATCH', `${h(id)}/fight`, set),
  setAiRead: (id: string, on: boolean) => req<{ ok: true }>('PATCH', `${h(id)}/ai-read`, { on }),
  aiAudit: (id: string) =>
    req<{ rows: { at: number; who: string; app: string; tool: string }[] }>('GET', `${h(id)}/ai-audit`).then(
      (r) => r.rows,
    ),
  about: () => req<{ app: string; contact: string | null }>('GET', '/api/about'),
  myHouses: async (cursor?: string, signal?: AbortSignal) => {
    const path = `/api/me/houses${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`;
    const { data, status } = await request<{ uid: string; houses: KnownHouse[]; next: string | null }>(path, {
      method: 'GET',
      signal,
    });
    if (
      !data.uid ||
      typeof data.uid !== 'string' ||
      !Array.isArray(data.houses) ||
      data.houses.length > 20 ||
      !data.houses.every(validHouse) ||
      (data.next !== null && (!data.next || typeof data.next !== 'string' || data.next === cursor))
    )
      throw new ApiError(status, 'invalid_response');
    return data;
  },
  rememberLegacy: (ids: string[], signal?: AbortSignal) =>
    request<{ ok: true; uid: string }>('/api/me/houses/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
      signal,
    }).then(({ data }) => data),
  /** The picker always sends a plan, including the default. Omission identifies an older client. */
  createHouse: (name: string, starter: Starter = DEFAULT_STARTER) =>
    req<{ house: HouseView }>('POST', '/api/houses', { name, starter }).then((r) => r.house),
  house: (id: string) => req<{ house: HouseView }>('GET', h(id)).then((r) => r.house),
  join: (id: string, invite: string) =>
    req<{ house: HouseView }>('POST', `${h(id)}/join`, { invite }).then((r) => r.house),
  invite: (id: string, days = 7) => req<{ invite: string; url: string }>('POST', `${h(id)}/invite`, { days }),
  leave: (id: string) => req('POST', `${h(id)}/leave`),
  /** Leave and erase my chat, notes, events, replies, files and league rows in this house. */
  forgetMe: (id: string) => req<{ ok: true; files: number }>('POST', `${h(id)}/forget-me`),
  renameHouse: (id: string, name: string) => req<{ house: HouseInfo }>('PATCH', `${h(id)}`, { name }),
  subscription: (id: string, signal: AbortSignal, input?: SubscriptionRequest) =>
    request<SubscriptionView>(`${h(id)}/subscription`, {
      method: input ? 'POST' : 'GET',
      headers: input ? { 'Content-Type': 'application/json' } : undefined,
      body: input ? JSON.stringify(input) : undefined,
      signal,
    }).then(({ data }) => data),
  securityLog: (id: string, signal: AbortSignal) =>
    request<{ entries: AuditEntry[] }>(`${h(id)}/security-log`, { method: 'GET', signal }).then(
      ({ data }) => data.entries,
    ),
  setFestival: (id: string, mode: FestivalMode) => req<{ ok: true }>('PATCH', `${h(id)}/festival`, { mode }),
  addFestivalItem: (id: string, key: string, item: 0 | 1 | 2) =>
    req<{ ok: true }>('POST', `${h(id)}/festival`, { key, item }),
  setHouseTheme: (id: string, theme: HouseTheme) => req<{ ok: true }>('PATCH', `${h(id)}/theme`, { theme }),
  setCoOwner: (id: string, uid: string, on: boolean) =>
    req<{ ok: true }>('POST', `${h(id)}/members/${encodeURIComponent(uid)}/co-owner`, { on }),
  transferHouse: (id: string, to: string) => req('POST', `${h(id)}/transfer`, { to }),
  deleteHouse: (id: string, name: string) => req('POST', `${h(id)}/delete`, { name }),
  kick: (id: string, uid: string) => req('POST', `${h(id)}/members/${uid}/kick`),
  /** Make a role (owner). */
  createRole: (id: string, role: RoleInput) =>
    req<{ role: RoleDef }>('POST', `${h(id)}/roles`, role).then((r) => r.role),
  updateRole: (id: string, rid: string, role: RoleInput) =>
    req<{ role: RoleDef }>('POST', `${h(id)}/roles/${rid}`, role).then((r) => r.role),
  deleteRole: (id: string, rid: string) => req('POST', `${h(id)}/roles/${rid}/delete`),
  /** Give a role to a member or take it off (owner, or a holder of the assign permission). */
  /** The owner starts the house's GitHub link (ADR 0040): where to sign in, and where to install the app. */
  githubStart: (id: string) => req<{ url: string; install?: string }>('POST', `${h(id)}/github/start`),
  /** Test servers only (`GhState.sample`): made-up news for a repository of the house. */
  githubSample: (id: string, repo: string) => req('POST', `${h(id)}/github/fake-news`, { repo, part: 'sample' }),
  setMemberRole: (id: string, uid: string, role: string, on: boolean) =>
    req('POST', `${h(id)}/members/${uid}/roles`, { role, on }),
  ice: (id: string) => req<{ iceServers: RTCIceServer[] }>('GET', `${h(id)}/ice`).then((r) => r.iceServers),
  bank: (id: string) => req<BankView>('GET', `${h(id)}/bank`),
  /** Poll only the balance. An older Worker may still include the full history. */
  balance: async (id: string) => {
    const { data, status } = await request<{ balance: number }>(`${h(id)}/bank?view=balance`, { method: 'GET' });
    if (!Number.isSafeInteger(data.balance)) throw new ApiError(status, 'invalid_response');
    return { balance: data.balance };
  },
  salary: (id: string) => req<{ balance: number }>('POST', `${h(id)}/bank/salary`),
  transfer: (id: string, to: string, amount: number, key: string, memo?: string) =>
    req<{ balance: number }>('POST', `${h(id)}/bank/transfer`, { to, amount, key, memo }),
  league: (id: string) => req<{ league: LeagueRow[] }>('GET', `${h(id)}/league`).then((r) => r.league),
  /** My chip loans in this house (open ones first) and the server's clock. */
  loans: (id: string) => req<{ loans: LoanView[]; now: number }>('GET', `${h(id)}/loans`),
  offerLoan: (id: string, to: string, amount: number, days: number, key: string) =>
    req<{ loan: LoanView }>('POST', `${h(id)}/loans`, { to, amount, days, key }).then((r) => r.loan),
  /** accept: take the offer (chips move) · cancel: take my offer back or say no · nudge: ทวง · forgive: let it go */
  loanStep: (id: string, loan: string, step: 'accept' | 'cancel' | 'nudge' | 'forgive') =>
    req<{ loan: LoanView; balance?: number }>('POST', `${h(id)}/loans/${encodeURIComponent(loan)}/${step}`),
  repayLoan: (id: string, loan: string, amount: number, key: string) =>
    req<{ loan: LoanView; balance: number }>('POST', `${h(id)}/loans/${encodeURIComponent(loan)}/repay`, {
      amount,
      key,
    }),
  /** Which sign-ins this server offers. An older server may leave out providers it does not know. */
  providers: () => req<Partial<Record<SignInProvider, boolean>>>('GET', '/api/auth/providers'),
  line: (id: string) => req<{ enabled: boolean; linked: boolean }>('GET', `${h(id)}/line`),
  lineLink: (id: string) => req<{ code: string; expiresInMin: number }>('POST', `${h(id)}/line/link`),
  lineUnlink: (id: string) => req('POST', `${h(id)}/line/unlink`),
  /** Web Push: whether this server sends notifications, and the key a browser subscribes with. */
  pushInfo: (id: string) => req<PushInfo>('GET', `${h(id)}/push`),
  pushOn: (id: string, sub: PushSubscriptionJSON | PushSubscriptionJson) => req('POST', `${h(id)}/push`, sub),
  pushOff: (id: string, endpoint: string) => req('POST', `${h(id)}/push/delete`, { endpoint }),
  pushTest: (id: string, endpoint: string) => req('POST', `${h(id)}/push/test`, { endpoint }),
  /** Title and channel of a YouTube video id (the house asks YouTube for us). */
  musicLookup: (id: string, vid: string) =>
    req<{ video: MusicVideo }>('GET', `${h(id)}/music/lookup?v=${encodeURIComponent(vid)}`).then((r) => r.video),
  /** The first songs of a YouTube playlist (the house asks YouTube for us); `total` is how long the playlist is. */
  musicPlaylist: (id: string, list: string) =>
    req<{ videos: MusicVideo[]; total: number }>('GET', `${h(id)}/music/playlist?list=${encodeURIComponent(list)}`),
  /** Search by words; with no words it only says whether search is on (`on`). */
  musicSearch: (id: string, q: string) =>
    req<{ on: boolean; results: MusicVideo[] }>('GET', `${h(id)}/music/search?q=${encodeURIComponent(q)}`),
  upload: uploadFile,
  files: (id: string) => req<{ files: SharedFile[]; used: number; quota?: number }>('GET', `${h(id)}/files`),
  deleteFile: (id: string, fid: string) => req('POST', `${h(id)}/files/${fid}/delete`),
  /**
   * `v=2` is a fresh URL, so older, week-long immutable caches cannot bypass the new permission check. The Android and
   * Windows apps that people have installed (0.1.2 and 0.1.0) save a file only from an address without a query, so there
   * a download goes without one. Those apps are younger than that change: their caches hold nothing older.
   */
  fileUrl: (id: string, fid: string, download = false) => {
    const url = `${h(id)}/files/${fid}`;
    if (!download) return `${url}?v=2`;
    return isAndroidApp() || isWindowsApp() ? url : `${url}?v=2&dl=1`;
  },
  gameClub: (id: string, action?: ClubAction) => req<ClubView>(action ? 'POST' : 'GET', `${h(id)}/game-club`, action),
  addTable: (id: string, game: string, name: string | undefined, rules: object, access?: TableAccess) =>
    req<{ table: TableSummary }>('POST', `${h(id)}/tables`, { game, name, rules, access }).then((r) => r.table),
  /** Rules changed during a round come back `pending`: they start when the round ends. */
  editTable: (id: string, table: string, change: { name?: string; rules?: object; access?: TableAccess }) =>
    req<{ table: TableSummary; pending: boolean }>('POST', `${h(id)}/tables/${table}`, change),
  removeTable: (id: string, table: string) => req('POST', `${h(id)}/tables/${table}/delete`),
  rounds: (id: string, table: string) =>
    req<{ rounds: RoundRecord[] }>('GET', `${h(id)}/tables/${table}/rounds?limit=20`).then((r) => r.rounds),
};
