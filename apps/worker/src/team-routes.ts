import { TeamRequestSchema } from '@tangwong/protocol/team';
import type { Context, Hono } from 'hono';
import * as v from 'valibot';
import { member, space } from './access';
import { availabilityStart } from './calendar';
import { type App, fail, grantRevoked, limit, TEAM_SHORTCUT } from './http';
import { verifySlackShortcut, verifyTeamHook } from './team-integrations';

const path = '/api/houses/:id/team/:zone';
const hook = '/api/team/hooks/:provider/:house/:zone';

async function serve(c: Context<App>) {
  const zone = c.req.param('zone') ?? '';
  if (!/^(meet|rm[1-9]\d{0,15})$/.test(zone) || (zone !== 'meet' && !Number.isSafeInteger(Number(zone.slice(2)))))
    throw fail(404, 'no_room');
  const { id, s } = await member(c);
  const write = c.req.method === 'POST';
  await limit(c, write ? 'team-write' : 'team-read');
  const input = write ? v.safeParse(TeamRequestSchema, await c.req.json().catch(() => null)) : undefined;
  if (input && !input.success) throw fail(400, 'ข้อมูลไม่ครบหรือรูปแบบไม่ถูกต้อง');
  if (write) {
    const grant = c.get('grant');
    if (!grant || (await grantRevoked(c.env, s.uid, grant))) throw fail(403, 'expired');
  }
  const result = await space(c, id).team(s.uid, zone, input?.output);
  if ('error' in result) throw fail(result.status, result.error);
  return c.json(result.view);
}

export function teamRoutes(app: Hono<App>) {
  app.get('/api/houses/:id/team-executive', async (c) => {
    const { id, s } = await member(c);
    await limit(c, 'team-executive');
    return c.json(await space(c, id).teamExecutive(s.uid));
  });
  app.get('/api/houses/:id/team-overview', async (c) => {
    const { id, s } = await member(c);
    await limit(c, 'team-overview');
    return c.json(await space(c, id).teamOverview(s.uid));
  });
  app.post(TEAM_SHORTCUT, async (c) => {
    await limit(c, 'slack-shortcut');
    const item = await verifySlackShortcut(c.env.TEAM_INTEGRATIONS, c.req.raw.headers, await c.req.text());
    if (!item) throw fail(403, 'not_allowed');
    const ok = await space(c, item.house).teamShortcut(item.zone, item.id, item.url);
    return c.body(null, ok ? 200 : 403);
  });
  app.post('/api/houses/:id/team/:zone/availability', availabilityStart);
  app.get('/api/team/availability/shared', (c) => c.text('แชร์เวลาว่างแล้ว ปิดแท็บนี้และกลับไปที่พื้นที่ทีมได้เลย'));
  app.get('/api/team/availability/cancelled', (c) => c.text('ยังไม่ได้แชร์เวลาว่าง โปรดกลับไปที่พื้นที่ทีม โหลดข้อมูลใหม่และลองอีกครั้ง'));
  app.get(path, serve);
  app.post(path, serve);
  // Hono maps HEAD to GET. Trello checks callback reachability without a signed payload.
  app.get(hook, (c) => c.body(null, c.req.method === 'HEAD' && c.req.param('provider') === 'trello' ? 200 : 404));
  app.post(hook, async (c) => {
    await limit(c, 'team-hook');
    const event = await verifyTeamHook(c.env.TEAM_INTEGRATIONS, c.req.url, c.req.raw.headers, await c.req.text());
    if (!event) throw fail(403, 'not_allowed');
    await space(c, event.house).teamEvent(event.zone, event.provider, event.id, event.feed);
    return c.body(null, 204);
  });
}
