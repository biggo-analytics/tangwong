import { SELF } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { api, connect, newHouse, ORIGIN, signup, waitFor } from './helpers';

afterEach(() => vi.restoreAllMocks());
async function setup() {
  const { cookie } = await signup('มะลิ');
  const { id } = await newHouse(cookie);
  const path = `/api/houses/${id}`;
  const client = await connect<SpaceServerMsg>(`${path}/ws`, cookie);
  await client.next('welcome');
  const start = Date.now() + 60_000;
  client.send({ t: 'office', action: { kind: 'book', zone: 'meet', title: 'นัดคุย', start, end: start + 3600000 } });
  const booking = (await client.next('office.view')).view.bookings[0]!.id;
  const res = await api(`${path}/calendar`, { cookie, body: { booking } });
  expect(res.status).toBe(200);
  const { url } = (await res.json()) as { url: string };
  const params = new URL(url).searchParams;
  expect(params.get('scope')).toBe('https://www.googleapis.com/auth/calendar.events.owned');
  expect(params.get('code_challenge_method')).toBe('S256');
  expect(params.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/google/callback`);
  const flow = res.headers.get('Set-Cookie')!.split(';')[0]!;
  const callback = async (state = params.get('state'), session = cookie) => {
    const response = await SELF.fetch(`${ORIGIN}/api/auth/google/callback?code=ok&state=${state}`, {
      headers: { Cookie: `${flow}; ${session}` },
      redirect: 'manual',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Set-Cookie')).not.toContain('tw_session=');
    return response.headers.get('Location');
  };
  return { client, callback, start, id, cookie, path, booking };
}
it('exports one canonical booking only, with a deterministic Google event id and no guest list', async () => {
  const { client, callback, start, id } = await setup();
  const ids: string[] = [];
  let status = 200;
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input).endsWith('/token')) return Response.json({ access_token: 'test-only' });
    expect(input).toBe('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    expect(init?.method).toBe('POST');
    const payload = JSON.parse(String(init?.body));
    expect(payload).toEqual({
      id: expect.stringMatching(/^[a-f0-9]{64}$/),
      summary: 'นัดคุย',
      description: `${ORIGIN}/h/${id}`,
      location: 'ห้องประชุม',
      start: { dateTime: new Date(start).toISOString() },
      end: { dateTime: new Date(start + 3600000).toISOString() },
    });
    ids.push(payload.id);
    return new Response('{}', { status });
  });
  expect(await callback('bad')).toContain('calendar=cancelled');
  expect(fetch).not.toHaveBeenCalled();
  expect(await callback()).toContain('calendar=added');
  status = 409;
  expect(await callback()).toContain('calendar=exists');
  expect(ids[1]).toBe(ids[0]);
  status = 403;
  expect(await callback()).toContain('calendar=failed');
  fetch.mockRejectedValueOnce(new Error());
  expect(await callback()).toContain('calendar=failed');
  client.ws.close();
});
it('a canceled booking, mismatched session or invalid input cannot send calendar data', async () => {
  const { client, callback, path, booking, cookie } = await setup();
  const other = await signup('ทิว');
  expect((await api(`${path}/calendar`, { cookie: other.cookie, body: { booking } })).status).toBe(403);
  expect((await api(`${path}/calendar`, { cookie, body: { booking, title: 'แทนที่' } })).status).toBe(400);
  expect(await callback(undefined, other.cookie)).toContain('login=expired');
  client.send({ t: 'office', action: { kind: 'cancel', id: booking } });
  await client.next('office.view', (m) => !m.view.bookings.length);
  expect((await api(`${path}/calendar`, { cookie, body: { booking } })).status).toBe(404);
  const fetch = vi.spyOn(globalThis, 'fetch');
  expect(await callback()).toContain('calendar=missing');
  expect(fetch).not.toHaveBeenCalled();
  client.ws.close();
});
it('does not export a reservation canceled while Google is exchanging the code', async () => {
  const { client, callback, booking } = await setup();
  let started = false;
  let canceled = false;
  const provider = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    started = true;
    await waitFor(() => canceled);
    return Response.json({ access_token: 'temporary-test-value' });
  });
  const result = callback();
  await waitFor(() => started);
  client.send({ t: 'office', action: { kind: 'cancel', id: booking } });
  await client.next('office.view', (m) => !m.view.bookings.length);
  canceled = true;
  expect(await result).toContain('calendar=missing');
  expect(provider).toHaveBeenCalledTimes(1);
  client.ws.close();
});
