import { TK_MAX_PROJECTS, TK_MAX_PROJECTS_PER_PERSON, type TkBoardSummary, type TkProject } from '@tangwong/protocol';
import type { TaskBoards, TaskMsg } from './tasks';

/*
 * Projects of the task boards (ADR 0050): boards kept together under a name, with dates. A project has no members of
 * its own: a person sees it when they see one of its boards, or made it, so its name tells nobody about a board they
 * may not see. Its progress is counted on the page from the boards that person sees.
 *
 * Whoever made it, the owner and the co-owners of the house may change, close and delete it, and so may the admins of a
 * board in it that its maker made too (of any board in it, once the maker has left the house). A board that somebody puts
 * into it themselves gives them no say over the project.
 */

type ProjectRow = {
  id: number;
  name: string;
  descr: string;
  color: string;
  start: string;
  due: string;
  closed: number | null;
  by: string;
};

const rowOf = (t: TaskBoards, id: number) =>
  t.sql.exec<ProjectRow>('SELECT * FROM tk_projects WHERE id = ?', id).toArray()[0];

/** Each person's projects, from the boards they were just found to see. */
export function projectsFor(t: TaskBoards, lists: Map<string, TkBoardSummary[]>): Map<string, TkProject[]> {
  const out = new Map<string, TkProject[]>();
  const rows = t.sql.exec<ProjectRow>('SELECT * FROM tk_projects ORDER BY id').toArray();
  if (!rows.length) return out;
  const maker = new Map(
    t.sql
      .exec<{ id: number; by: string }>('SELECT id, by FROM tk_boards WHERE project IS NOT NULL')
      .toArray()
      .map((b) => [b.id, b.by]),
  );
  const left = new Set(rows.filter((p) => !t.h.isMember(p.by)));
  for (const [uid, boards] of lists) {
    let admin: boolean | undefined;
    const seen: TkProject[] = [];
    for (const p of rows) {
      const inside = boards.filter((b) => b.project === p.id);
      if (!inside.length && p.by !== uid) continue;
      let mine = p.by === uid || inside.some((b) => b.role === 'admin' && (left.has(p) || maker.get(b.id) === p.by));
      if (!mine) {
        admin ??= t.h.isHouseAdmin(uid);
        mine = admin;
      }
      seen.push({
        id: p.id,
        name: p.name,
        desc: p.descr,
        color: p.color,
        start: p.start,
        due: p.due,
        ...(p.closed ? { closed: p.closed } : {}),
        mine,
      });
    }
    out.set(uid, seen);
  }
  return out;
}

const boardsIn = (t: TaskBoards, project: number, uid: string) =>
  t.sql
    .exec<{ role: string | null; by: string }>(
      `SELECT m.role, b.by FROM tk_boards b LEFT JOIN tk_members m ON m.board = b.id AND m.uid = ?
       WHERE b.project = ? AND (m.role IS NOT NULL OR (b.vis = 'house' AND b.closed IS NULL))`,
      uid,
      project,
    )
    .toArray();

/** Projects nobody can see any more go: no board is in them, and whoever made them is not in the house. */
export function dropLostProjects(t: TaskBoards) {
  const empty = t.sql
    .exec<{ id: number; by: string }>(
      'SELECT id, by FROM tk_projects WHERE id NOT IN (SELECT project FROM tk_boards WHERE project IS NOT NULL)',
    )
    .toArray();
  for (const p of empty) if (!t.h.isMember(p.by)) t.sql.exec('DELETE FROM tk_projects WHERE id = ?', p.id);
}

/** May this person put a board of theirs into the project: they see it. */
export function seesProject(t: TaskBoards, uid: string, id: number): boolean {
  const p = rowOf(t, id);
  return !!p && t.h.isMember(uid) && (p.by === uid || boardsIn(t, id, uid).length > 0);
}

export function projectMsg(
  t: TaskBoards,
  ws: WebSocket,
  uid: string,
  m: Extract<TaskMsg, { t: `tk.project.${string}` }>,
) {
  if (m.t === 'tk.project.add') {
    if (m.start && m.due && m.due < m.start) return t.err(ws, 'tk_bad_target');
    const full = () => t.count('SELECT COUNT(*) AS n FROM tk_projects') >= TK_MAX_PROJECTS;
    if (full()) dropLostProjects(t);
    // one member cannot fill the house with projects that nobody else sees
    const theirs = t.count('SELECT COUNT(*) AS n FROM tk_projects WHERE by = ?', uid);
    if (full() || theirs >= TK_MAX_PROJECTS_PER_PERSON) return t.err(ws, 'tk_limit');
    const { id } = t.sql
      .exec<{ id: number }>(
        'INSERT INTO tk_projects(name, descr, color, start, due, by, at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        m.name,
        m.desc ?? '',
        m.color ?? '',
        m.start ?? '',
        m.due ?? '',
        uid,
        t.h.now(),
      )
      .one();
    t.tellMine(uid);
    return t.h.send(ws, { v: 1, t: 'tk.project.created', id, ...(m.ref === undefined ? {} : { ref: m.ref }) });
  }
  const p = rowOf(t, m.id);
  const inside = p ? boardsIn(t, p.id, uid) : [];
  if (!p || (p.by !== uid && !inside.length)) return t.err(ws, 'tk_not_found');
  const left = !t.h.isMember(p.by);
  const leads = inside.some((b) => b.role === 'admin' && (left || b.by === p.by));
  if (p.by !== uid && !leads && !t.h.isHouseAdmin(uid)) return t.err(ws, 'tk_not_allowed');
  if (m.t === 'tk.project.del')
    t.h.tx(() => {
      t.sql.exec('UPDATE tk_boards SET project = NULL WHERE project = ?', p.id);
      t.sql.exec('DELETE FROM tk_projects WHERE id = ?', p.id);
    });
  else {
    const start = m.start ?? p.start;
    const due = m.due ?? p.due;
    if (start && due && due < start) return t.err(ws, 'tk_bad_target');
    t.sql.exec(
      'UPDATE tk_projects SET name = ?, descr = ?, color = ?, start = ?, due = ?, closed = ? WHERE id = ?',
      m.name ?? p.name,
      m.desc ?? p.descr,
      m.color ?? p.color,
      start,
      due,
      m.closed === undefined ? p.closed : m.closed ? (p.closed ?? t.h.now()) : null,
      p.id,
    );
  }
  t.refreshLists();
}
