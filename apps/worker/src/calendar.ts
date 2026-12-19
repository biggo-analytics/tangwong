import type { Context } from 'hono';
import * as v from 'valibot';
import { member, space } from './access';
import { type App, body, fail, grantRevoked, limit, me } from './http';
import { begin, enabled, exchange, flowCookie, type Provider } from './oauth';
import { googleSlots } from './team-availability';
import { providerStatus } from './upstream';

const callback = (c: Context<App>) => new URL('/api/auth/google/callback', c.req.url).href;
type Flow = Parameters<typeof exchange>[2];

/** A dedicated user gesture starts this flow. The separate scope is never included in ordinary sign-in. */
export async function calendarStart(c: Context<App>) {
  const { id, s } = await member(c);
  await limit(c, 'auth');
  if (!enabled(c.env, 'google')) throw fail(404, 'no_provider');
  const { booking } = await body(
    c,
    v.strictObject({ booking: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER)) }),
  );
  if (!(await space(c, id).calendarBooking(s.uid, booking))) throw fail(404, 'no_booking');
  const grant = c.get('grant');
  if (!grant) throw fail(401, 'no_session');
  const flow = await begin(c.env, 'google', callback(c), `/h/${id}`, Date.now(), grant.sid, undefined, {
    house: id,
    booking,
  });
  c.header('Set-Cookie', flowCookie(flow.cookie, new URL(c.req.url).protocol === 'https:'));
  return c.json({ url: flow.url });
}

/** Add exactly one event to the consenting person's primary calendar. Never request offline access or invite others. */
export async function calendarFinish(c: Context<App>, p: Provider, flow: Flow) {
  const code = c.req.query('code');
  const availability = flow.calendar?.availability;
  const done = (result: string) =>
    availability
      ? c.redirect(`/api/team/availability/${result === 'shared' ? 'shared' : 'cancelled'}`)
      : c.redirect(`${flow.next}?calendar=${result}`, 302);
  if (
    !flow.calendar ||
    p !== 'google' ||
    !code ||
    code.length > 2048 ||
    c.req.query('state') !== flow.s ||
    c.req.query('error')
  )
    return done('cancelled');
  await limit(c, 'auth-callback');
  const { house, booking } = flow.calendar;
  if (availability) {
    const { zone, revision } = availability;
    const uid = me(c).uid;
    const grant = c.get('grant');
    if (!grant) return done('cancelled');
    const stub = space(c, house);
    if (!(await stub.availability(uid, zone, revision))) return done('missing');
    try {
      const tokens = await exchange(c.env, p, flow, code, callback(c));
      if (!tokens?.access_token) return done('failed');
      const slots = await googleSlots(tokens.access_token, Date.now());
      if (!slots || (await grantRevoked(c.env, uid, grant))) return done('cancelled');
      return done((await stub.availability(uid, zone, revision, slots)) ? 'shared' : 'failed');
    } catch {
      return done('failed');
    }
  }
  const pending = await space(c, house).calendarBooking(me(c).uid, booking);
  if (!pending) return done('missing');
  try {
    const tokens = await exchange(c.env, p, flow, code, callback(c));
    if (!tokens?.access_token) return done('failed');
    // The organizer may have canceled while Google was exchanging the code.
    const item = await space(c, house).calendarBooking(me(c).uid, booking);
    if (!item) return done('missing');
    // Stable, opaque base32hex-compatible event ID makes retries safe across devices.
    const hash = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${new URL(c.req.url).origin}/${house}/${booking}/${item.start}`),
    );
    const id = [...new Uint8Array(hash)].map((n) => n.toString(16).padStart(2, '0')).join('');
    const status = await providerStatus('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        summary: item.title,
        location: item.room,
        description: new URL(flow.next, c.req.url).href,
        start: { dateTime: new Date(item.start).toISOString() },
        end: { dateTime: new Date(item.end).toISOString() },
      }),
    });
    return done(status === 409 ? 'exists' : status >= 200 && status < 300 ? 'added' : 'failed');
  } catch {
    return done('failed');
  }
}

export async function availabilityStart(c: Context<App>) {
  const { s, id } = await member(c);
  await limit(c, 'auth');
  const grant = c.get('grant');
  if (!grant || !enabled(c.env, 'google')) throw fail(404, 'no_provider');
  const zone = c.req.param('zone') ?? '';
  const { revision } = await body(c, v.strictObject({ revision: v.pipe(v.number(), v.safeInteger(), v.minValue(0)) }));
  if (!/^(meet|rm[1-9]\d{0,15})$/.test(zone) || !(await space(c, id).availability(s.uid, zone, revision)))
    throw fail(403, 'not_allowed');
  const flow = await begin(c.env, 'google', callback(c), `/h/${id}`, Date.now(), grant.sid, undefined, {
    house: id,
    booking: 0,
    availability: { zone, revision },
  });
  c.header('Set-Cookie', flowCookie(flow.cookie, new URL(c.req.url).protocol === 'https:'));
  return c.json({ url: flow.url });
}
