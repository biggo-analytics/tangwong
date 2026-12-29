import { describe, expect, it } from 'vitest';
import {
  isDeskItem,
  KNOCK_WAIT_MS,
  PASS_MS,
  PLATE_MAX,
  PREFABS,
  parseMessage,
  plateText,
  SpaceClientSchema,
} from '../src/index';

const parse = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o }), 4000);

describe('room ownership messages', () => {
  it('accepts every ownership operation and the knock and answer', () => {
    for (const op of ['claim', 'give', 'release', 'lock', 'unlock', 'plate', 'transfer', 'accept', 'decline'])
      expect(parse({ t: 'room.own', id: 3, op, to: 'u1', text: 'ห้องต้น', swap: true }).ok).toBe(true);
    expect(parse({ t: 'room.knock', id: 3 }).ok).toBe(true);
    expect(parse({ t: 'room.answer', id: 3, sid: 7, allow: false }).ok).toBe(true);
  });
  it('refuses unknown operations, bad ids, long or control-character plates', () => {
    expect(parse({ t: 'room.own', id: 3, op: 'steal' }).ok).toBe(false);
    expect(parse({ t: 'room.own', id: 0, op: 'claim' }).ok).toBe(false);
    expect(parse({ t: 'room.own', id: 3, op: 'plate', text: 'ก'.repeat(PLATE_MAX + 1) }).ok).toBe(false);
    expect(parse({ t: 'room.own', id: 3, op: 'plate', text: 'a\u0007b' }).ok).toBe(false);
    expect(parse({ t: 'room.knock' }).ok).toBe(false);
    expect(parse({ t: 'room.answer', id: 3, sid: 7 }).ok).toBe(false);
  });
});

describe('door plates', () => {
  it('reads "ว่าง · ให้จอง" for a vacant room, "ห้องของ<name>" for an owned one and the owner\'s own plate when set', () => {
    const room = { id: 1, name: 'ห้องส่วนตัว (ทำงาน)' };
    expect(plateText(room)).toBe('ว่าง · ให้จอง');
    expect(plateText({ ...room, owner: 'u', ownerName: 'แพรว' })).toBe('ห้องของแพรว');
    expect(plateText({ ...room, owner: 'u', ownerName: 'แพรว', plate: 'ห้องอ่านหนังสือ' })).toBe('ห้องอ่านหนังสือ');
  });
  it('the times are the decided ones: 5 minutes to walk in, 1 minute before knocking again', () => {
    expect(PASS_MS).toBe(5 * 60_000);
    expect(KNOCK_WAIT_MS).toBe(60_000);
  });
  it('only the five private ready-made rooms can have an owner', () => {
    expect(PREFABS.filter((p) => p.private && !/-cl?$/.test(p.id)).map((p) => p.id)).toEqual([
      'private-work',
      'private-rest',
      'private-suite',
      'farm-private',
      'space-private',
    ]);
  });
});

describe('desk messages', () => {
  it('accepts sit, stand and the desk ownership operations', () => {
    expect(parse({ t: 'desk.sit', id: 12 }).ok).toBe(true);
    expect(parse({ t: 'desk.stand' }).ok).toBe(true);
    for (const op of ['claim', 'release', 'give', 'transfer', 'accept', 'decline'])
      expect(parse({ t: 'desk.own', id: 12, op, to: 'u1', swap: true }).ok).toBe(true);
    expect(parse({ t: 'desk.own', id: 12, op: 'lock' }).ok).toBe(false);
    expect(parse({ t: 'desk.sit', id: 0 }).ok).toBe(false);
  });
  it('knows an office chair, and "work" is a status the house can set', () => {
    expect(isDeskItem('office-chair-grey')).toBe(true);
    expect(isDeskItem('sofa-grey')).toBe(false);
    expect(
      parse({
        t: 'state',
        zone: 'rm1',
        status: 'work',
        mic: false,
        cam: false,
        share: false,
        sit: true,
        lock: false,
        call: false,
      }).ok,
    ).toBe(true);
  });
});
