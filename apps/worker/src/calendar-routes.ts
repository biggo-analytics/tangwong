import { lvDayNumber } from '@tangwong/protocol';
import type { Context, Hono } from 'hono';
import { HOUSE_ID, member, space } from './access';
import { type App, fail, limitNetwork } from './http';

/*
 * The calendar as a file for other calendar programs (ADR 0057). Such a program cannot sign in, so it reads an address
 * with a secret in it: whoever knows that address sees what its owner has to do with, until the owner makes a new one.
 */

const SECRET = /^([0-9a-f]{48})\.ics$/;

function file(c: Context<App>, text: string, name: string, attach: boolean) {
  return c.body(text, 200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': `${attach ? 'attachment' : 'inline'}; filename="${name}.ics"`,
    'Cache-Control': 'private, no-cache',
  });
}

export function calendarRoutes(app: Hono<App>) {
  app.get('/api/cal/:id/:file', async (c) => {
    const id = c.req.param('id');
    const secret = SECRET.exec(c.req.param('file'))?.[1];
    if (!secret || !HOUSE_ID.test(id)) throw fail(404, 'no_calendar');
    // these programs run on a few servers for everybody, so each house has a limit of its own there
    await limitNetwork(c, `cal:${id}`);
    const text = await space(c, id).calendarFeed(secret, new URL(c.req.url).origin);
    if (text === null) throw fail(404, 'no_calendar');
    return file(c, text, 'tangwong', false);
  });

  app.get('/api/houses/:id/cal/:item', async (c) => {
    const { s, id } = await member(c);
    const item = c.req.param('item');
    const own = c.req.query('own');
    if (!/^\d{1,15}$/.test(item) || (own !== undefined && lvDayNumber(own) === undefined)) throw fail(404, 'no_item');
    const text = await space(c, id).calendarFile(s.uid, Number(item), own, new URL(c.req.url).origin);
    if (text === null) throw fail(404, 'no_item');
    return file(c, text, `tangwong-${item}`, true);
  });
}
