import { env, runInDurableObject } from 'cloudflare:test';
import type { FeedHit } from '@tangwong/protocol/team';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { newHouse, signup } from './helpers';

const sha = 'a'.repeat(40);
const hit = (card: Partial<FeedHit['card']> & { ref: string }, rest: Partial<FeedHit> = {}): FeedHit => ({
  card: { kind: 'ci', state: 'bad', title: 'CI ล้ม', links: [], ...card },
  branch: 'main',
  defaultBranch: 'main',
  ...rest,
});

it('keeps one GitHub card per PR or run in the room chat, updates it in place, caps new cards, and erases a person’s level', async () => {
  const a = await signup('เจ้าของ');
  const house = await newHouse(a.cookie, 'บ้านฟีด');
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  await runInDurableObject(stub, async (o: SpaceDO, state) => {
    const space = o as unknown as {
      feedOn: (zone: string) => boolean;
      githubFeed: (zone: string, h: FeedHit) => void;
      meetChat: (
        zone: string,
        viewer: string,
      ) => { msgs: { id: number; uid: string; card?: { state: string; lines?: string[] } }[] };
    };
    // the connection to GitHub is operator configuration; here the room is simply treated as connected
    space.feedOn = () => true;
    const rows = () =>
      state.storage.sql.exec("SELECT id, ref, card FROM meet_chat WHERE uid = 'sys:github' ORDER BY id").toArray();
    space.githubFeed('meet', hit({ ref: `ci:${sha}`, state: 'run', title: 'CI กำลังรัน' }));
    expect(rows()).toHaveLength(0); // CI pass/run is off by default
    space.githubFeed('meet', hit({ ref: `ci:${sha}`, lines: ['a.spec'] }));
    space.githubFeed('meet', hit({ ref: `ci:${sha}`, lines: ['b.spec'] }));
    expect(rows()).toHaveLength(1);
    const msgs = space.meetChat('meet', a.uid).msgs;
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ uid: 'sys:github', card: { state: 'bad', lines: ['a.spec', 'b.spec'] } });
    // a failure on another branch is filtered out by the default mode (main + PRs)
    space.githubFeed('meet', hit({ ref: 'ci:other' }, { branch: 'feat/x' }));
    expect(rows()).toHaveLength(1);
    space.githubFeed('meet', hit({ ref: 'ci:other' }, { branch: 'feat/x', pr: 3 }));
    expect(rows()).toHaveLength(2);
    // new cards per minute are capped, replacements are not
    for (let i = 0; i < 30; i++)
      space.githubFeed('meet', hit({ ref: `deploy:${i}`, kind: 'deploy', title: 'deploy ล้ม' }));
    expect(rows().length).toBeLessThanOrEqual(13);
    const before = rows().length;
    space.githubFeed('meet', hit({ ref: `ci:${sha}`, lines: ['c.spec'] }));
    expect(rows()).toHaveLength(before);
    // a person's level is theirs: forget-me and leaving remove it
    state.storage.sql.exec("INSERT INTO gh_feed_pref(uid, zone, level) VALUES (?, 'meet', 'fail')", a.uid);
    (o as unknown as { forgetPush: (u: string, w: boolean) => void }).forgetPush(a.uid, true);
    expect(state.storage.sql.exec('SELECT COUNT(*) AS n FROM gh_feed_pref').one().n).toBe(0);
  });
});
