import { safeParse } from 'valibot';
import { expect, it } from 'vitest';
import { SpaceClientSchema } from '../src/index';

const ok = (m: unknown) => safeParse(SpaceClientSchema, m).success;

it('accepts reminder messages and refuses times or ids that are not positive whole numbers', () => {
  expect(ok({ v: 1, t: 'msg.remind', id: 3, at: 1_800_000_000_000 })).toBe(true);
  expect(ok({ v: 1, t: 'msg.remind', ch: 2, id: 3, at: 5 })).toBe(true);
  expect(ok({ v: 1, t: 'remind.cancel', id: 1 })).toBe(true);
  expect(ok({ v: 1, t: 'remind.list' })).toBe(true);
  for (const at of [0, -1, 1.5, '5', undefined]) expect(ok({ v: 1, t: 'msg.remind', id: 3, at })).toBe(false);
  expect(ok({ v: 1, t: 'remind.cancel', id: 0 })).toBe(false);
});
