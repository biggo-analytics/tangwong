import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  CO_OWNER_ROLE_ID,
  CoOwnerSchema,
  canDelegateRole,
  canGrant,
  DEFAULT_ROLES,
  MENTION_HERE,
  newRoleId,
  PERM_TIERS,
  PERMS,
  parseMessage,
  permsOf,
  ROLE_COLORS,
  ROLE_ID,
  ROLE_NAME_MAX,
  RoleInputSchema,
  roleMention,
  roleOfMention,
  SpaceClientSchema,
} from '../src/index';

const input = (o: object) => v.safeParse(RoleInputSchema, { name: 'ช่าง', color: '#4a4fe0', perms: [], ...o });

describe('role definitions', () => {
  it('the tiers list each of the thirteen permissions exactly once', () => {
    expect(PERM_TIERS.flatMap((t) => t.perms.map((p) => p.id))).toEqual([...PERMS]);
    expect(PERMS).toHaveLength(13);
  });

  it('the colour presets are valid colours, and so are the default roles', () => {
    expect(ROLE_COLORS).toHaveLength(12);
    for (const c of ROLE_COLORS) expect(input({ color: c }).success).toBe(true);
    for (const r of DEFAULT_ROLES) {
      expect(ROLE_ID.test(r.id)).toBe(true);
      expect(input({ name: r.name, color: r.color, perms: r.perms }).success).toBe(true);
    }
  });

  it('trims the name and keeps it to 1..24 characters without control characters', () => {
    const ok = input({ name: '  เจ้ามือ  ' });
    expect(ok.success && ok.output.name).toBe('เจ้ามือ');
    expect(input({ name: 'a'.repeat(ROLE_NAME_MAX) }).success).toBe(true);
    expect(input({ name: 'a'.repeat(ROLE_NAME_MAX + 1) }).success).toBe(false);
    expect(input({ name: '' }).success).toBe(false);
    expect(input({ name: ' \t ' }).success).toBe(false);
    expect(input({ name: 'a\nb' }).success).toBe(false);
    expect(input({ name: 'a\u0007b' }).success).toBe(false);
    expect(input({ name: 5 as never }).success).toBe(false);
  });

  it('takes only #rrggbb colours, lower-cased', () => {
    const ok = input({ color: '#ABCDEF' });
    expect(ok.success && ok.output.color).toBe('#abcdef');
    for (const c of ['red', '#fff', '#12345g', '4a4fe0', '#4a4fe0 ', 'rgb(0,0,0)'])
      expect(input({ color: c }).success).toBe(false);
  });

  it('takes known permissions, once each, in the order of the tiers', () => {
    const ok = input({ perms: ['kick', 'decor', 'kick'] });
    expect(ok.success && ok.output.perms).toEqual(['decor', 'kick']);
    expect(input({ perms: ['fly'] }).success).toBe(false);
    expect(input({ perms: 'decor' as never }).success).toBe(false);
    expect(input({ perms: [...PERMS, ...PERMS, 'decor'] }).success).toBe(false);
  });
});

describe('what roles allow', () => {
  const roles = [
    { id: 'a', name: 'A', color: '#000000', perms: ['decor', 'chat'] as const },
    { id: 'b', name: 'B', color: '#000000', perms: ['chat', 'kick'] as const },
  ].map((r) => ({ ...r, perms: [...r.perms] }));

  it('the permissions of several roles are their union, and roles that do not exist add nothing', () => {
    expect([...permsOf(roles, ['a', 'b'])].sort()).toEqual(['chat', 'decor', 'kick']);
    expect([...permsOf(roles, ['b', 'gone'])].sort()).toEqual(['chat', 'kick']);
    expect(permsOf(roles, []).size).toBe(0);
  });

  it('a role may be handed out only when none of its permissions goes beyond your own', () => {
    const own = permsOf(roles, ['a']);
    expect(canGrant(own, { perms: ['decor'] })).toBe(true);
    expect(canGrant(own, { perms: ['decor', 'chat'] })).toBe(true);
    expect(canGrant(own, { perms: [] })).toBe(true);
    expect(canGrant(own, { perms: ['decor', 'kick'] })).toBe(false);
  });

  it('role ids are short lower-case words that do not clash', () => {
    const taken = ['x1'];
    const id = newRoleId(taken);
    expect(ROLE_ID.test(id)).toBe(true);
    // a random source that first gives a taken id is asked again
    let n = 0;
    const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
    expect(newRoleId(['aaaaaaaa'], () => seq[n++] ?? 0.9)).toBe('ssssssss');
  });
});

describe('messages', () => {
  it('the old member.decor message is gone', () => {
    const r = parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'member.decor', uid: 'u', on: true }), 4000);
    expect(r.ok).toBe(false);
  });
});

describe('co-owner appointments', () => {
  it('reserves the marker for an explicit boolean owner action', () => {
    expect(ROLE_ID.test(CO_OWNER_ROLE_ID)).toBe(false);
    for (const on of [true, false]) expect(v.is(CoOwnerSchema, { on })).toBe(true);
    for (const data of [{}, { on: 1 }, { on: 'true' }, { on: true, uid: 'me' }, { on: true, role: 'owner' }])
      expect(v.is(CoOwnerSchema, data)).toBe(false);
  });
  it('grants only house management, independently of role names and other permissions', () => {
    const defs = [{ id: 'mock', name: 'เจ้าของร่วม', color: '#111111', perms: ['board' as const] }];
    expect([...permsOf(defs, ['mock'])]).toEqual(['board']);
    const rights = permsOf([], [CO_OWNER_ROLE_ID]);
    expect([...rights].sort()).toEqual(['assign', 'build', 'decor', 'desk', 'kick', 'tables']);
    expect(permsOf(defs, [CO_OWNER_ROLE_ID, 'mock']).has('board')).toBe(true);
    expect(canDelegateRole(rights, { perms: ['build', 'decor'] }, true)).toBe(true);
    for (const perm of ['kick', 'assign', 'seeall', 'chat', 'board'] as const)
      expect(canDelegateRole(new Set([...rights, perm]), { perms: [perm] }, true)).toBe(false);
    expect(canDelegateRole(rights, { perms: ['kick'] }, false)).toBe(true);
  });
});

describe('group mention tokens', () => {
  it('builds and reads role mentions and accepts the mentionable flag', () => {
    expect(MENTION_HERE).toBe('here');
    expect(roleMention('abc123')).toBe('r_abc123');
    expect(roleOfMention('r_abc123')).toBe('abc123');
    for (const t of ['all', 'here', 'uAbcdefghijklmnopqrst', 'r_', 'r_ABC', 'r_a-b', 'r_12345678901234567'])
      expect(roleOfMention(t)).toBeUndefined();
    const base = { name: 'ทีม', color: '#4A4FE0', perms: [] };
    expect(v.parse(RoleInputSchema, { ...base, mentionable: true }).mentionable).toBe(true);
    expect(v.parse(RoleInputSchema, { ...base, mentionable: false }).mentionable).toBeUndefined();
    expect(v.parse(RoleInputSchema, base).mentionable).toBeUndefined();
    expect(v.safeParse(RoleInputSchema, { ...base, mentionable: 'yes' }).success).toBe(false);
  });
});
