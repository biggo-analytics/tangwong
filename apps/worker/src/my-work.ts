import type { AssignedCard, AssignedProject, WorkInbox } from '@tangwong/protocol/team';
import { projectAllowance } from './team-entitlements';

const PAGE = 250;

/** Read across projects and boards without opening a board or requesting a full project.
 * Scope at the time of the SQL read (the HTTP membership check happened on an earlier turn).
 * Keep the budgets separate so that checklists on one board cannot hide the person's project work. */
export function workInbox(sql: SqlStorage, uid: string, owner: string, builtIn: boolean, now: number): WorkInbox {
  if (!sql.exec('SELECT 1 FROM members WHERE uid=? AND banned=0', uid).toArray().length)
    return { cards: [], projects: [], truncated: false };

  // A mirror never grants access to its source. Keep checklist access at the same level as tk.items.mine.
  const cards = sql
    .exec<AssignedCard>(
      `WITH assigned AS (
      SELECT card,0 AS item FROM tk_card_members WHERE uid=?1
      UNION ALL
      SELECT card,id AS item FROM tk_items WHERE who=?1 AND done=0
    )
    SELECT b.name AS name, c.board AS board, c.id AS card, a.item AS item,
      COALESCE(i.text,c.title) AS title, COALESCE(i.due,c.due) AS due
    FROM assigned a JOIN tk_cards c ON c.id=a.card
      JOIN tk_boards b ON b.id=c.board
      JOIN tk_lists l ON l.id=c.list AND l.board=c.board
      LEFT JOIN tk_items i ON i.id=a.item
    WHERE b.closed IS NULL AND b.tpl=0 AND c.arch IS NULL AND c.tpl=0 AND c.mirror IS NULL
      AND l.arch IS NULL AND (a.item!=0 OR c.done=0)
      AND ((a.item=0 AND b.vis='house') OR EXISTS (SELECT 1 FROM tk_members m WHERE m.uid=?1 AND m.board=c.board))
    ORDER BY (COALESCE(i.due,c.due)=''),due,c.id,a.item LIMIT ?2`,
      uid,
      PAGE + 1,
    )
    .toArray();

  const allowance = projectAllowance(sql, now);
  const zones = allowance ? JSON.stringify(allowance.zones) : null;
  const projects =
    allowance && (!allowance.features.includes('work') || !allowance.zones.length)
      ? []
      : sql
          .exec<AssignedProject>(
            `SELECT p.zone, p.body->>'$.name' AS name, t.value->>'$.id' AS id, t.value->>'$.title' AS title,
      t.value->>'$.status' AS status, t.value->>'$.due' AS due
    FROM team_projects p LEFT JOIN rooms r ON r.id=p.room
    JOIN json_each(p.body,'$.tasks') t
    WHERE ((p.zone='meet' AND ?1=1) OR (r.meet=1 AND r.deleted_at IS NULL))
      AND (?2 IS NULL OR p.zone IN (SELECT value FROM json_each(?2)))
      AND (?3=1 OR EXISTS(SELECT 1 FROM json_each(p.body,'$.access') a WHERE a.value->>'$.uid'=?4))
      AND 'work' IN (SELECT value FROM json_each(p.body,'$.enabled'))
      AND t.value->>'$.status'!='done'
      AND (t.value->>'$.owner'=?4 OR (?5=1 AND t.value->>'$.helper'=?4
        AND 'help' IN (SELECT value FROM json_each(p.body,'$.enabled'))))
    ORDER BY (t.value->>'$.due'=''),due,p.zone,id LIMIT ?6`,
            Number(builtIn),
            zones,
            Number(uid === owner),
            uid,
            Number(!allowance || allowance.features.includes('help')),
            PAGE + 1,
          )
          .toArray();
  return {
    cards: cards.slice(0, PAGE),
    projects: projects.slice(0, PAGE),
    truncated: cards.length > PAGE || projects.length > PAGE,
  };
}
