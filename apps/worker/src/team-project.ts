import { dayKey, type MeetState } from '@tangwong/meeting';
import {
  applyAutomation,
  applyExtra,
  applyResources,
  dropResourceTask,
  type ExtraContext,
  eraseAutomation,
  eraseExtras,
  eraseResources,
  hasTeamSource,
  initialAutomation,
  initialExtras,
  initialResources,
  MAX_TEAM_REFERENCES,
  type ProviderData,
  personalExtra,
  restrictAutomation,
  type TeamAction,
  type TeamFeature,
  type TeamLink,
  type TeamPerson,
  type TeamProvider,
  type TeamTask,
  type TeamView,
  teamReferences,
  viewExtras,
  viewResources,
} from '@tangwong/protocol/team';
import { bytes as scratch, wasm } from './wasm';

interface ProjectTask extends TeamTask {
  // Erasure must still find content after a reassignment. Never expose this list.
  authors: string[];
}
export interface Project {
  revision: number;
  name: string;
  namedBy?: string;
  enabled: TeamFeature[];
  access: { uid: string; admin: boolean }[];
  identities: { uid: string; github: string; trello: string }[];
  tasks: ProjectTask[];
  links: (TeamLink & { by: string })[];
  extras: TeamView['extras'];
  audit: TeamView['audit'];
  automation?: TeamView['automation'];
  resources?: TeamView['resources'];
}

export const DENIED = 'ไม่มีสิทธิ์เข้าถึงรายการนี้';
export const DISABLED = 'ผู้ดูแลห้องยังไม่ได้เปิดฟีเจอร์นี้';
export const CONFLICT = 'ข้อมูลเปลี่ยนแล้ว โปรดตรวจข้อมูลล่าสุดก่อนบันทึก';
export function initialProject(): Project {
  return {
    revision: 0,
    name: 'พื้นที่ทีม',
    enabled: [],
    access: [],
    identities: [],
    tasks: [],
    links: [],
    extras: initialExtras(),
    audit: [],
  };
}

export interface ProjectContext extends ExtraContext {
  owner: string;
  zone: string;
  names: Map<string, string>;
  id: () => string;
  todos: () => MeetState['todo'];
  data: ProviderData;
}

export function projectAccess(project: Project, uid: string, owner: string, names: Map<string, string>) {
  if (!names.has(uid)) return;
  const role = project.access.find((r) => r.uid === uid);
  if (uid !== owner && !role) return;
  const members = [owner, ...project.access.filter((r) => r.uid !== owner && names.has(r.uid)).map((r) => r.uid)];
  return { admin: uid === owner || !!role?.admin, members };
}

export function projectView(
  p: Project,
  ctx: ProjectContext,
  providers: TeamProvider[],
  writable: TeamProvider[],
  stale: TeamProvider[],
): TeamView {
  const { uid, zone, admin, names, owner, members, enabled } = ctx;
  const people: TeamPerson[] = members.map((person) => {
    const row = p.identities.find((r) => r.uid === person);
    return {
      uid: person,
      name: names.get(person)!,
      admin: person === owner || !!p.access.find((r) => r.uid === person)?.admin,
      ...(row?.github && enabled.includes('github') ? { github: row.github } : {}),
      ...(row?.trello && enabled.includes('trello') ? { trello: row.trello } : {}),
    };
  });
  const tasks = enabled.includes('work')
    ? p.tasks.map(({ authors: _, ...item }) => {
        if (!enabled.includes('search')) delete item.resolutions;
        if (!enabled.includes('help')) {
          item.help = '';
          delete item.helper;
        }
        if (item.related) item.related = item.related.filter((link) => enabled.includes(link.source.split(':')[0]!));
        if (item.source && !enabled.includes(item.source.split(':')[0]!)) {
          delete item.source;
          delete item.url;
        }
        return item;
      })
    : [];
  const active = (provider: TeamProvider) => enabled.includes(provider) && providers.includes(provider);
  return {
    zone,
    admin,
    owner: uid === owner,
    name: p.name,
    revision: p.revision,
    enabled: p.enabled.filter((f) => enabled.includes(f)),
    people,
    tasks,
    links: enabled.includes('room') ? p.links.map(({ by: _, ...link }) => link) : [],
    audit: admin ? p.audit : [],
    extras: viewExtras(p.extras, ctx),
    ...(ctx.admin && enabled.includes('automation') ? { automation: p.automation ?? initialAutomation() } : {}),
    ...(enabled.includes('work') && (enabled.includes('timesheet') || enabled.includes('workload'))
      ? { resources: viewResources(p.resources ?? initialResources(), { ...ctx, tasks }) }
      : {}),
    providers: admin ? providers : providers.filter(active),
    writable: admin ? writable : [],
    data: {
      ...(active('trello') && ctx.data.trello ? { trello: ctx.data.trello } : {}),
      ...(active('github') && ctx.data.github ? { github: ctx.data.github } : {}),
    },
    stale: stale.filter(active),
  };
}

/** Called on ACL removal, departure, and personal erasure, including in temporarily deleted rooms. */
export function removeProjectMember(p: Project, uid: string, erase: boolean): Project {
  const next = {
    ...p,
    access: p.access.filter((a) => a.uid !== uid),
    identities: p.identities.filter((a) => a.uid !== uid),
    tasks: p.tasks
      .filter((item) => !erase || !item.authors.includes(uid))
      .map((item) => {
        if (item.helper !== uid) return item;
        const copy = { ...item };
        delete copy.helper;
        return copy;
      }),
  };
  if (p.automation) next.automation = eraseAutomation(p.automation, uid);
  if (p.resources) {
    const resources = eraseResources(p.resources, uid);
    const retained = new Set(next.tasks.map((t) => t.id));
    next.resources = { ...resources, estimates: resources.estimates.filter((e) => retained.has(e.task)) };
  }
  next.extras = { ...p.extras, entries: p.extras.entries.filter((e) => e.uid !== uid || !personalExtra(e.feature)) };
  if (erase) {
    if (p.namedBy === uid) {
      next.name = 'พื้นที่ทีม';
      delete next.namedBy;
    }
    next.audit = p.audit.filter((e) => e.uid !== uid);
    next.links = p.links.filter((e) => e.by !== uid);
    next.extras = eraseExtras(p.extras, uid);
  }
  return next;
}

const missing = 'ไม่พบงานต้นทางในห้องนี้ โปรดโหลดข้อมูลอีกครั้ง';
function linkSource(
  p: Project,
  ctx: ProjectContext,
  source: string,
  owner: string,
): { source: string; url?: string; original?: string } | string {
  const [key, type, n] = source.split(':');
  if (!ctx.enabled.includes(key!)) return DISABLED;
  let url: string | undefined;
  let original: string | undefined;
  if (key === 'support') {
    const ticket = p.extras.entries.find((e) => e.id === Number(type) && e.feature === 'support');
    if (ticket?.feature !== 'support' || ticket.stage === 2) return missing;
    original = ticket.uid;
    url = ticket.link;
  } else if (key === 'meeting') {
    const todo = ctx.todos().find((t) => t.id === Number(type));
    if (!todo || todo.done) return missing;
    original = todo.uid;
    if (todo.assignee && todo.assignee !== owner) return 'กรุณาให้ผู้ที่ได้รับมอบหมายรับงานนี้';
  } else {
    if (key === 'trello') url = ctx.data.trello?.cards.find((c) => c.id === type)?.url;
    else {
      const items = type === 'pr' ? ctx.data.github?.pulls : ctx.data.github?.issues;
      source = `github:${type === 'pr' ? 'pr:' : 'issue:'}${n ?? type}`;
      url = items?.find((i) => i.number === Number(n ?? type))?.url;
    }
    if (!url) return missing;
  }
  if (p.tasks.some((t) => hasTeamSource(t, source, url))) return 'งานนี้มีอยู่แล้วในโครงการ';
  return { source, original, ...(url ? { url } : {}) };
}

/** Only elapsed durations cross the Wasm boundary. Keep absolute server times on the host. */
function reportClocks(item: TeamTask, status: TeamTask['status'], now: number) {
  const age = (at?: number) => (at === undefined ? Number.NaN : now - at);
  wasm.team_report(
    status === 'done' ? 2 : status === 'blocked' ? 1 : 0,
    Number(item.status === 'done'),
    age(item.startedAt),
    age(item.blockedSince),
    item.blockedMs ?? Number.NaN,
    age(item.completedAt),
    age(item.reportedAt),
  );
  const buf = scratch();
  const view = new DataView(buf.buffer, buf.byteOffset, 32);
  const keys = ['startedAt', 'blockedSince', 'blockedMs', 'completedAt'] as const;
  for (const [index, key] of keys.entries()) {
    const elapsed = view.getFloat64(index * 8, true);
    if (Number.isNaN(elapsed)) delete item[key];
    else item[key] = key === 'blockedMs' ? elapsed : now - elapsed;
  }
}

type LocalAction = Exclude<TeamAction, { kind: 'provider' | 'inbox' }>;
const bytes = (data: unknown) => new TextEncoder().encode(JSON.stringify(data)).byteLength;
/** Work with the private project only. Never broadcast a project task to house-wide daily work. */
export function localChange(p: Project, a: LocalAction, ctx: ProjectContext): Project | string {
  const { admin, uid, owner, now, members, names, enabled } = ctx;
  switch (a.kind) {
    case 'withdrawSlots':
      return enabled.includes('availability') ? p : DISABLED;
    case 'configure':
      if (!admin) return DENIED;
      return {
        ...p,
        ...(p.automation ? { automation: restrictAutomation(p.automation, a.enabled) } : {}),
        name: a.name,
        namedBy: p.name !== a.name ? uid : p.namedBy,
        enabled: [...new Set(a.enabled)],
      };
    case 'access': {
      if (!admin || a.uid === owner || !names.has(a.uid)) return DENIED;
      const old = p.access.find((r) => r.uid === a.uid);
      if ((old?.admin || a.role === 'admin') && uid !== owner) return DENIED;
      if (a.role === 'remove') return removeProjectMember(p, a.uid, false);
      if (!old && p.access.length >= 99) return 'สมาชิกห้องครบ 100 คนแล้ว';
      return {
        ...p,
        ...(p.automation && old?.admin && a.role === 'member'
          ? { automation: eraseAutomation(p.automation, a.uid) }
          : {}),
        access: [...p.access.filter((r) => r.uid !== a.uid), { uid: a.uid, admin: a.role === 'admin' }],
      };
    }
    case 'identity': {
      if ((a.github && !enabled.includes('github')) || (a.trello && !enabled.includes('trello'))) return DISABLED;
      const old = p.identities.find((i) => i.uid === uid);
      return {
        ...p,
        identities: [
          ...p.identities.filter((i) => i.uid !== uid),
          {
            uid,
            github: enabled.includes('github') ? a.github : (old?.github ?? ''),
            trello: enabled.includes('trello') ? a.trello : (old?.trello ?? ''),
          },
        ],
      };
    }
    case 'resource': {
      if (!enabled.includes('work')) return DISABLED;
      const resources = applyResources(p.resources ?? initialResources(), a.action, { ...ctx, tasks: p.tasks });
      if (typeof resources === 'string') return resources;
      if (bytes(resources) > 480 * 1024) return 'พื้นที่บันทึกเวลาห้องนี้เต็มแล้ว';
      return { ...p, resources };
    }
    case 'automation': {
      if (!admin || !enabled.includes('automation')) return DENIED;
      const automation = applyAutomation(p.automation ?? initialAutomation(), a.action, ctx);
      return typeof automation === 'string' ? automation : { ...p, automation };
    }
    case 'extra': {
      const extras = applyExtra(p.extras, a.action, ctx);
      if (typeof extras === 'string') return extras;
      if (bytes(extras) > 800 * 1024) return 'ข้อมูลเต็ม โปรดลบรายการที่ไม่ใช้ก่อน';
      if (a.action.kind !== 'remove') return { ...p, extras };
      const source = `support:${a.action.id}`;
      return {
        ...p,
        extras,
        tasks: p.tasks.map((t) => {
          if (t.source !== source)
            return t.related?.some((r) => r.source === source)
              ? { ...t, related: t.related.filter((r) => r.source !== source) }
              : t;
          const { source: _, url: _url, ...rest } = t;
          return rest;
        }),
      };
    }
    case 'link':
    case 'unlink': {
      if (!admin) return DENIED;
      if (!enabled.includes('room')) return DISABLED;
      if (a.kind === 'unlink') return { ...p, links: p.links.filter((l) => l.id !== a.id) };
      if (p.links.length >= 30) return 'ลิงก์เต็มแล้ว';
      return { ...p, links: [...p.links, { id: ctx.id(), title: a.title, url: a.url, by: uid }] };
    }
  }
  if (!enabled.includes('work')) return DISABLED;
  if (a.kind === 'create') {
    if (!members.includes(a.owner) || (!admin && uid !== a.owner)) return DENIED;
    if (p.tasks.length >= 300) return 'โครงการมีงานครบ 300 รายการแล้ว โปรดลบงานที่ไม่ใช้';
    const linked = a.source
      ? linkSource(p, ctx, a.source, a.owner)
      : { ...(a.url ? { url: a.url } : {}), original: undefined };
    if (typeof linked === 'string') return linked;
    const { original, ...link } = linked;
    const task: ProjectTask = {
      ...link,
      id: ctx.id(),
      title: a.title,
      owner: a.owner,
      due: a.due,
      authors: [...new Set([uid, a.owner, original ?? uid])],
      status: 'planned',
      planDay: dayKey(now),
      created: now,
      updated: now,
      help: '',
      remaining: '',
      result: '',
      blocker: '',
    };
    return { ...p, tasks: [task, ...p.tasks] };
  }
  if (a.kind === 'plan') {
    if (!enabled.includes('morning')) return DISABLED;
    const ids = new Set(a.ids);
    const selected = p.tasks.filter((t) => ids.has(t.id));
    if (selected.length !== ids.size || selected.some((t) => t.owner !== uid || t.status === 'done')) return DENIED;
    return { ...p, tasks: p.tasks.map((t) => (ids.has(t.id) ? { ...t, planDay: dayKey(now), updated: now } : t)) };
  }
  const previous = p.tasks.find((t) => t.id === a.id);
  if (!previous || (!admin && previous.owner !== uid && a.kind !== 'assist')) return DENIED;
  if (a.kind === 'delete')
    return {
      ...p,
      ...(p.resources ? { resources: dropResourceTask(p.resources, a.id) } : {}),
      tasks: p.tasks.filter((t) => t.id !== a.id),
    };
  const item = { ...previous, updated: now };
  const clearHelp = () => {
    item.help = '';
    delete item.helper;
  };
  switch (a.kind) {
    case 'attach': {
      if (teamReferences(item).length >= MAX_TEAM_REFERENCES) return 'งานนี้เชื่อมต้นทางครบจำนวนแล้ว';
      const linked = linkSource(p, ctx, a.source, item.owner);
      if (typeof linked === 'string') return linked;
      const { original, ...link } = linked;
      if (item.source || item.url) item.related = [...(item.related ?? []), link];
      else Object.assign(item, link);
      if (original) item.authors = [...item.authors, original];
      break;
    }
    case 'assign':
      if (!members.includes(a.uid)) return DENIED;
      item.owner = a.uid;
      clearHelp();
      break;
    case 'report':
      if (a.status === 'done') {
        if (!a.result) return 'กรุณาระบุผลงานก่อนปิด';
        clearHelp();
      } else if (!a.remaining || (a.status === 'blocked' && !a.blocker)) return 'กรุณาระบุงานที่เหลือและปัญหาหากมี';
      // Status intervals come from the server. A repeated blocked report must not reset the clock.
      reportClocks(item, a.status, now);
      if (
        enabled.includes('search') &&
        item.status === 'blocked' &&
        a.status !== 'blocked' &&
        item.blocker &&
        a.result
      ) {
        item.resolutions = [{ problem: item.blocker, result: a.result, at: now }, ...(item.resolutions ?? [])].slice(
          0,
          3,
        );
      }
      item.status = a.status;
      item.reportedAt = now;
      item.result = a.result;
      item.remaining = a.status === 'done' ? '' : a.remaining;
      item.blocker = a.status === 'blocked' ? a.blocker : '';
      break;
    case 'help':
    case 'assist':
      if (!enabled.includes('help')) return DISABLED;
      if (item.status === 'done') return 'งานนี้เสร็จแล้ว';
      if (a.kind === 'help') {
        clearHelp();
        item.help = a.text;
      } else if (item.helper === uid) delete item.helper;
      else if (item.helper || !item.help || item.owner === uid) return DENIED;
      else item.helper = uid;
      break;
  }
  if (a.kind !== 'assist') item.authors = [...new Set([...item.authors, uid, item.owner])];
  return { ...p, tasks: p.tasks.map((t) => (t.id === item.id ? item : t)) };
}
