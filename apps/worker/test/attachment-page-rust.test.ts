import { env, runInDurableObject } from 'cloudflare:test';
import type { FileItem, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it, vi } from 'vitest';
import { messageCount, seedAttachments } from '../scripts/attachment-fixtures';
import { attachmentPage } from '../src/attachment-page';
import { ITEM_PAGE } from '../src/projections-rust';
import type { SpaceDO } from '../src/space-do';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

type Request = Parameters<typeof attachmentPage>[3] & { ch?: number; dm?: string };

// Reconstruct the expected list from the fixture rules without sorting or querying SQLite.
function expected(m: Request) {
  const rows: [number, FileItem['kind'], string, string | undefined][] = [];
  for (let index = 1; index <= messageCount; index++) {
    const i = m.sort === 'old' ? index : messageCount + 1 - index;
    if (m.q && i % 3 === 0) continue;
    const id = i + 10000;
    if (!m.dm && i % 11 && i % 13) {
      const kind = i % 2 ? 'file' : 'media';
      if (m.kind === 'all' || m.kind === kind) rows.push([id, kind, `chat${i}`, undefined]);
      if (m.kind === 'all' || m.kind === 'link')
        for (const prefix of ['z', 'a']) rows.push([id, 'link', `chat${i}`, `https://example.com/${prefix}${id}`]);
    }
    if (m.ch === undefined && i % 5 && (m.kind === 'all' || m.kind === 'link'))
      rows.push([id, 'link', `dm${i}`, `https://example.com/d${id}`]);
  }
  return rows;
}

it('applies ACLs and literal searches before deep pagination, preserving ties across files, room and DM links', async () => {
  const a = await signup('คนแรก');
  const b = await signup('คนถัดมา');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const client = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, b.cookie);
  try {
    await client.next('welcome');
    await runInDurableObject(stub, (_o: SpaceDO, state) => {
      const [first, second] = a.uid < b.uid ? [a.uid, b.uid] : [b.uid, a.uid];
      seedAttachments((q, ...args) => state.storage.sql.exec(q, ...args), first, second);
    });
    let req = 0;
    for (const sort of ['old', 'new'] as const) {
      const variants: Request[] = [
        { kind: 'all', sort, offset: 127 },
        { kind: 'all', sort, offset: 128 },
        { kind: 'all', sort, offset: 2048 },
        { kind: 'all', sort, offset: 256, ch: 0, q: 'find%_' },
        { kind: 'link', sort, offset: 128, q: 'find%_' },
        { kind: 'link', sort, offset: 256, dm: a.uid },
        { kind: 'media', sort, offset: 128 },
        { kind: 'file', sort, offset: 128 },
        { kind: 'all', sort, offset: 100000 },
      ];
      for (const m of variants) {
        client.send({ t: 'items', req: ++req, ...m });
        const actual = await client.next('items', (msg) => msg.req === req);
        const rows = expected(m);
        expect(actual.items.map((r) => [r.msg.id, r.kind, r.msg.text, r.link?.url])).toEqual(
          rows.slice(m.offset, m.offset + ITEM_PAGE),
        );
        expect(actual.more).toBe(rows.length > m.offset + ITEM_PAGE);
        expect(actual.counts).toBeUndefined();
        for (const r of actual.items) {
          if (r.msg.text.startsWith('dm')) expect(r.with).toBe(a.uid);
          else expect(r.ch).toBe(0);
          if (r.kind === 'link') expect(r.msg.file).toBeUndefined();
          else expect(r.msg.file?.id).toBe(`f${r.msg.id - 10000}`);
        }
      }
    }
  } finally {
    client.ws.close();
  }
});

it('counts every combined bind and falls back to bounded cursors for large or legacy room scopes', async () => {
  const owner = await signup('เจ้าของ');
  const house = await newHouse(owner.cookie);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  await runInDurableObject(stub, (_o: SpaceDO, state) => {
    const sql = state.storage.sql;
    seedAttachments((q, ...args) => sql.exec(q, ...args), 'a', 'b');
    const dm = { sql: '(l.a = ? OR l.b = ?)', args: ['a', 'a'] };
    const exec = vi.spyOn(sql, 'exec');
    try {
      for (const [rooms, filter, union] of [
        [48, false, true],
        [49, false, false],
        [45, true, true],
        [46, true, false],
        [101, true, false],
      ] as const) {
        const ids = Array.from({ length: rooms }, (_, i) => i);
        const m: Request = { kind: 'all', sort: 'new', offset: 256, ...(filter ? { q: 'find%_' } : {}) };
        exec.mockClear();
        const { page } = attachmentPage(sql, [0, ...ids, 0], dm, m);
        expect(exec.mock.calls).toHaveLength(union ? 1 : 3);
        expect(exec.mock.calls.some(([query]) => query.includes('UNION ALL'))).toBe(union);
        expect(exec.mock.calls.every((args) => args.length - 1 <= 100)).toBe(true);
        expect(page.map((row) => [row.id, row.file === null ? row.url : undefined])).toEqual(
          expected(m)
            .slice(m.offset, m.offset + ITEM_PAGE + 1)
            .map(([id, , , url]) => [id, url]),
        );
      }
      const first = { kind: 'all', sort: 'old', offset: 0 } as const;
      expect(
        attachmentPage(
          sql,
          Array.from({ length: 101 }, (_, i) => i),
          dm,
          first,
        ).counts,
      ).toEqual(attachmentPage(sql, [0], dm, first).counts);
      expect(attachmentPage(sql, [], dm, { ...first, kind: 'file' }).page).toEqual([]);
    } finally {
      exec.mockRestore();
    }
  });
});
