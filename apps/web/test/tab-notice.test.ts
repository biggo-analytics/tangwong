import { PUSH_MUTE } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { callTag, type HeardCall, type HeardChat, type NoticeState, tabNotice } from '../src/lib/tab-notice';

const house = { id: 'abc', name: 'บ้านเรา' };
const away: NoticeState = { focused: false, permission: 'granted', on: true, muted: 0, quiet: false };
const dm: HeardChat = { kind: 'dm', uid: 'u1', name: 'ก้อง', text: 'ว่างไหม' };
const room: HeardChat = {
  kind: 'room',
  ch: 3,
  room: 'ครัว',
  group: false,
  mention: false,
  uid: 'u1',
  name: 'ก้อง',
  text: 'กินข้าว',
};

describe('tab notice', () => {
  it('notifies a hidden or unfocused tab with what the push would say', () => {
    expect(tabNotice(house, dm, away)).toEqual({
      title: 'บ้านเรา',
      body: 'ก้อง ส่งข้อความส่วนตัว: ว่างไหม',
      tag: 'abc:d:u1',
      url: '/h/abc',
    });
    expect(tabNotice(house, room, away)).toEqual({
      title: 'บ้านเรา',
      body: 'ห้อง ครัว · ก้อง: กินข้าว',
      tag: 'abc:r:3',
      url: '/h/abc?ch=3',
    });
    expect(tabNotice(house, { ...room, group: true }, away)?.tag).toBe('abc:g:3');
    expect(tabNotice(house, { ...room, mention: true }, away)?.tag).toBe('abc:m:3:u1');
    expect(tabNotice(house, { ...room, mention: true, parent: 9 }, away)?.tag).toBe('abc:t:9');
  });

  it('says a picture or a file in words, not by its file name, like the push does', () => {
    const pic = { type: 'image/png' };
    const doc = { type: 'application/pdf' };
    expect(tabNotice(house, { ...dm, text: 'รูป.png', file: pic }, away)?.body).toBe('ก้อง ส่งรูปส่วนตัว');
    expect(tabNotice(house, { ...dm, text: 'a.pdf', file: doc }, away)?.body).toBe('ก้อง ส่งไฟล์ส่วนตัว');
    expect(tabNotice(house, { ...room, text: 'รูป.png', file: pic }, away)?.body).toBe('ห้อง ครัว · ก้อง: ส่งรูป');
    expect(tabNotice(house, { ...room, text: 'a.pdf', file: doc }, away)?.body).toBe('ห้อง ครัว · ก้อง: ส่งไฟล์');
    expect(tabNotice(house, { ...room, group: true, text: 'รูป.png', file: pic }, away)?.body).toBe('ก้อง: ส่งรูป');
    expect(tabNotice(house, { ...room, mention: true, text: 'รูป.png', file: pic }, away)?.body).toBe(
      'ก้อง กล่าวถึงคุณ: ส่งรูป',
    );
  });

  it('stays silent on a focused page, without permission, when off, or in do not disturb and focus', () => {
    for (const change of [
      { focused: true },
      { permission: 'default' as const },
      { permission: 'denied' as const },
      { on: false },
      { quiet: true },
    ])
      expect(tabNotice(house, dm, { ...away, ...change })).toBeNull();
  });

  it('follows the muted categories of this house', () => {
    expect(tabNotice(house, dm, { ...away, muted: PUSH_MUTE.direct })).toBeNull();
    expect(tabNotice(house, { ...room, group: true }, { ...away, muted: PUSH_MUTE.direct })).toBeNull();
    expect(tabNotice(house, { ...room, mention: true }, { ...away, muted: PUSH_MUTE.activity })).toBeNull();
    expect(tabNotice(house, room, { ...away, muted: PUSH_MUTE.rooms })).toBeNull();
    expect(tabNotice(house, dm, { ...away, muted: PUSH_MUTE.rooms })).not.toBeNull();
  });

  it('shows no names or text when previews are off', () => {
    const got = tabNotice(house, dm, { ...away, muted: PUSH_MUTE.preview });
    expect([got?.title, got?.body]).toEqual(['ตั้งวง', 'มีการแจ้งเตือนใหม่']);
  });
});

describe('a call, a knock or an invitation', () => {
  const house = { id: 'abc', name: 'บ้านก๊วน' };
  const state = { focused: false, permission: 'granted' as const, on: true, muted: 0, quiet: false };
  const call = (what: HeardCall['what']): HeardCall => ({ kind: 'call', what, uid: 'u1', name: 'ตุ่น' });

  it('says who and what, and keeps a waiting call apart from invitations', () => {
    expect(tabNotice(house, call('talk'), state)).toEqual({
      title: 'ตุ่น · โทรหาคุณ',
      body: 'ชวนคุยส่วนตัว ที่ บ้านก๊วน แตะเพื่อรับสาย',
      tag: 'abc:c:u1',
      url: '/h/abc',
      waits: true,
    });
    for (const what of ['poke', 'knock', 'room-knock', 'meet-knock'] as const)
      expect(tabNotice(house, call(what), state)).toMatchObject({ tag: 'abc:c:u1', waits: true });
    const missed = tabNotice(house, call('missed'), state);
    expect(missed?.title).toBe('สายที่ไม่ได้รับจากตุ่น');
    expect(missed?.waits).toBeUndefined();
    for (const what of ['game', 'group'] as const) {
      expect(tabNotice(house, call(what), state)).toMatchObject({ tag: 'abc:i:u1' });
      expect(callTag('abc', what, 'u1')).toBe('abc:i:u1');
    }
    expect(callTag('abc', 'talk', 'u1')).toBe('abc:c:u1');
  });

  it('has its own switch for calls and for invitations, and hides the name with the text', () => {
    expect(tabNotice(house, call('talk'), { ...state, muted: PUSH_MUTE.calls })).toBeNull();
    expect(tabNotice(house, call('game'), { ...state, muted: PUSH_MUTE.calls })).not.toBeNull();
    expect(tabNotice(house, call('game'), { ...state, muted: PUSH_MUTE.invites })).toBeNull();
    expect(tabNotice(house, call('talk'), { ...state, muted: PUSH_MUTE.preview })).toMatchObject({
      title: 'ตั้งวง',
      body: 'มีการแจ้งเตือนใหม่',
    });
    expect(tabNotice(house, call('talk'), { ...state, focused: true })).toBeNull();
  });
});
