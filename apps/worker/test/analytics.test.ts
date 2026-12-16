import { env } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { analyticsOf } from '../src/analytics';
import { api, json, LOOK } from './helpers';

const withGa = (id: string) => ({ ...env, GA_MEASUREMENT_ID: id }) as Env;

it('hands the Measurement ID and a keyed hash of the member to the client, never the id itself', async () => {
  const a = await analyticsOf(withGa(' G-ABC123XYZ '), 'u_member_one');
  expect(a.analytics?.id).toBe('G-ABC123XYZ');
  expect(a.analytics?.user).toMatch(/^[\w-]{22}$/);
  expect(a.analytics?.user).not.toContain('member');
  // stable for one person, different for another
  expect((await analyticsOf(withGa('G-ABC123XYZ'), 'u_member_one')).analytics?.user).toBe(a.analytics?.user);
  expect((await analyticsOf(withGa('G-ABC123XYZ'), 'u_member_two')).analytics?.user).not.toBe(a.analytics?.user);
  // a different session secret (another deployment) gives unrelated ids
  const other = { ...withGa('G-ABC123XYZ'), SESSION_SECRET: 'test-secret-another-deployment-0123456789' } as Env;
  expect((await analyticsOf(other, 'u_member_one')).analytics?.user).not.toBe(a.analytics?.user);
  expect(await analyticsOf(withGa('G-ABC123XYZ'), undefined)).toEqual({ analytics: { id: 'G-ABC123XYZ' } });
});

it('stays off without a valid Measurement ID', async () => {
  for (const id of ['', 'UA-1234-1', 'G-', 'G-abc"><script>', 'G-ABCDEFGHIJKLMNOPQRSTU'])
    expect(await analyticsOf(withGa(id), 'u1')).toEqual({});
  expect(await analyticsOf(env as Env, 'u1')).toEqual({});
  // this test Worker has no Measurement ID: the session answers carry no analytics settings
  expect(await json(api('/api/me'))).toEqual({ me: null });
  const created = await json<Record<string, unknown>>(api('/api/me', { body: { name: 'นับไม่ได้', look: LOOK } }));
  expect(created).not.toHaveProperty('analytics');
});
