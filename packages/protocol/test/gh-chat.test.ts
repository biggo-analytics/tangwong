import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { GhActionSchema, SpaceClientSchema } from '../src';
import { DEFAULT_FEED } from '../src/team-feed';

const ok = (a: unknown) => v.safeParse(GhActionSchema, a).success;

describe('gh actions', () => {
  it('takes the known operations and nothing else', () => {
    expect(ok({ op: 'state' })).toBe(true);
    expect(ok({ op: 'state', ch: 3 })).toBe(true);
    expect(ok({ op: 'pick', repos: ['acme/web'] })).toBe(true);
    expect(ok({ op: 'add', ch: 1, repo: 'acme/web' })).toBe(true);
    expect(ok({ op: 'cfg', ch: 1, repo: 'acme/web', cfg: DEFAULT_FEED })).toBe(true);
    expect(ok({ op: 'del', ch: 1, repo: 'acme/web' })).toBe(true);
    expect(ok({ op: 'level', ch: 1, level: 'fail' })).toBe(true);
    expect(ok({ op: 'level', ch: 1, level: 'loud' })).toBe(false);
    expect(ok({ op: 'add', ch: 1, repo: 'acme/web', extra: 1 })).toBe(false);
  });
  it('refuses a malformed repository and too long a pick', () => {
    for (const repo of ['acme', 'a b/c', 'x/y/z', '', '../etc/passwd', `${'a'.repeat(101)}/b`])
      expect(ok({ op: 'add', ch: 1, repo })).toBe(false);
    expect(ok({ op: 'pick', repos: Array.from({ length: 31 }, (_, i) => `a/r${i}`) })).toBe(false);
    expect(ok({ op: 'add', ch: 0, repo: 'a/b' })).toBe(false);
  });
  it('travels in the house message', () => {
    expect(v.safeParse(SpaceClientSchema, { v: 1, t: 'gh', action: { op: 'state' } }).success).toBe(true);
    expect(v.safeParse(SpaceClientSchema, { v: 1, t: 'gh', action: { op: 'nope' } }).success).toBe(false);
  });
});
