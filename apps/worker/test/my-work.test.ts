import { env, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { workInbox } from '../src/my-work';
import { migrateHouse } from '../src/space-schema';
import { enrollHouse } from '../src/subscriptions';
import { initialProject } from '../src/team-project';
import { saveProject } from '../src/team-store';

it('limits the unified inbox to active, visible assignments including checklists and enabled help', async () => {
  const stub = env.SPACE.get(env.SPACE.idFromName(crypto.randomUUID()));
  await runInDurableObject(stub, async (_, state) => {
    migrateHouse(state.storage);
    const sql = state.storage.sql;
    const owner = 'owner';
    const member = 'member';
    const read = () => workInbox(sql, member, owner, true, Date.now());
    for (const uid of [owner, member])
      sql.exec("INSERT INTO members(uid,name,role,look,joined) VALUES (?,?,'member','{}',1)", uid, uid);
    sql.exec("INSERT INTO tk_boards(id,name,at) VALUES(1,'Design',1)");
    sql.exec("INSERT INTO tk_lists(id,board,name,pos) VALUES(1,1,'Todo','a')");
    sql.exec(
      "INSERT INTO tk_cards(id,board,list,title,pos,created,active,descr) VALUES(1,1,1,'Review','a',1,1,'private notes')",
    );
    sql.exec("INSERT INTO tk_card_members(card,uid) VALUES (1,'member')");
    sql.exec("INSERT INTO tk_items(chk,card,text,who,due,pos) VALUES (1,1,'Proofread','member','2026-01-02','a')");
    expect(read().cards).toEqual([]);
    sql.exec("INSERT INTO tk_members(board,uid) VALUES(1,'member')");
    expect(read().cards).toEqual([
      { board: 1, card: 1, item: 1, name: 'Design', title: 'Proofread', due: '2026-01-02' },
      { board: 1, card: 1, item: 0, name: 'Design', title: 'Review', due: '' },
    ]);
    sql.exec('UPDATE tk_cards SET done=1');
    expect(read().cards.map((c) => c.item)).toEqual([1]);
    sql.exec('UPDATE tk_cards SET done=0,mirror=42');
    expect(read().cards).toEqual([]);
    sql.exec('UPDATE tk_cards SET mirror=NULL,arch=2');
    expect(read().cards).toEqual([]);
    sql.exec('UPDATE tk_cards SET arch=NULL');
    sql.exec('UPDATE tk_boards SET closed=1');
    expect(read().cards).toEqual([]);
    sql.exec('UPDATE tk_boards SET closed=NULL');
    const p = initialProject();
    p.enabled = ['work'];
    p.tasks = [
      {
        id: 't1',
        owner: member,
        title: 'Pitch',
        due: '',
        status: 'blocked',
        planDay: '',
        result: '',
        remaining: '',
        blocker: '',
        help: '',
        updated: 1,
        created: 1,
        authors: [owner],
      },
    ];
    const refresh = () => {
      saveProject(sql, 'meet', p);
      return read().projects;
    };
    expect(refresh()).toEqual([]);
    p.access.push({ uid: member, admin: false });
    expect(refresh()).toEqual([{ zone: 'meet', name: p.name, id: 't1', title: 'Pitch', due: '', status: 'blocked' }]);
    expect(workInbox(sql, member, owner, false, Date.now()).projects).toEqual([]);
    p.tasks[0]!.owner = owner;
    p.tasks[0]!.helper = member;
    expect(refresh()).toEqual([]);
    p.enabled.push('help');
    expect(refresh()).toHaveLength(1);
    p.enabled = ['help'];
    expect(refresh()).toEqual([]);
    p.enabled = ['work', 'help'];
    p.tasks[0]!.status = 'done';
    expect(refresh()).toEqual([]);
    p.tasks[0]!.status = 'working';
    expect(refresh()).toHaveLength(1);
    sql.exec("INSERT INTO rooms(id,name,x,y,w,h,by,at,meet) VALUES (71,'team',1,1,16,24,?,1,1)", owner);
    saveProject(sql, 'rm71', p);
    expect(read().projects.map((r) => r.zone)).toEqual(['meet', 'rm71']);
    sql.exec('UPDATE rooms SET deleted_at=1 WHERE id=71');
    expect(read().projects.map((r) => r.zone)).toEqual(['meet']);
    sql.exec("INSERT OR REPLACE INTO kv(k,v) VALUES('map','v1')");
    enrollHouse(sql);
    // Free includes work but pauses help. Only the owner can still see the assignment.
    expect(read().projects).toEqual([]);
    expect(workInbox(sql, owner, owner, true, Date.now()).projects).toHaveLength(1);
    sql.exec("UPDATE members SET banned=1 WHERE uid='member'");
    expect(read()).toEqual({ cards: [], projects: [], truncated: false });
  });
});
