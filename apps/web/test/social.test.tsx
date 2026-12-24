import {
  DEFAULT_LOOK,
  initialSocial,
  type Member,
  type SocialState,
  type SocialView,
  viewSocial,
} from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { forgetHouse, knownHouses, me, rememberHouse, toasts } from '../src/lib/store';
import { SocialActivities } from '../src/ui/SocialActivities';
import { lastVisit, SocialNotices } from '../src/ui/SocialNotices';

const root = document.createElement('div');
const now = 1_800_000_000_000;
const guest: Member = { uid: 'friend', name: 'เพื่อน', look: DEFAULT_LOOK, role: 'member', joined: 1 };
const base = { id: 1, uid: guest.uid, name: guest.name, at: now - 30_000 };
const gift = { ...base, item: 'coffee', to: 'self', note: 'หายเหนื่อยเร็ว ๆ', read: false } as const;

function setup() {
  const house = new HouseSession('abcdefghij', 'self');
  me.value = { uid: house.uid, name: 'ผู้รับ', look: DEFAULT_LOOK };
  rememberHouse({ id: house.id, name: 'บ้าน', role: 'owner', at: now });
  house.status.value = 'open';
  vi.spyOn(house, 'serverNow').mockReturnValue(now);
  const send = vi.spyOn(house, 'send').mockImplementation(() => {});
  const openTab = vi.fn();
  const enterTable = vi.fn();
  const state = (s: Partial<SocialState>): SocialView => viewSocial({ ...initialSocial(), ...s }, house.uid, now);
  const panel = (tab: string) =>
    act(() =>
      render(
        <SocialActivities
          openTab={openTab}
          tab={tab}
          enterTable={enterTable}
          members={[guest]}
          house={house}
          close={vi.fn()}
        />,
        root,
      ),
    );
  const notices = () =>
    act(() => render(<SocialNotices openTab={openTab} enterTable={enterTable} house={house} />, root));
  document.body.append(root);
  return { house, send, openTab, enterTable, panel, state, notices };
}

const button = (label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!;
const click = (label: string) =>
  act(() => {
    button(label).click();
  });
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  localStorage.clear();
  me.value = null;
  knownHouses.value = [];
  toasts.value = [];
  vi.restoreAllMocks();
});

it('records a confirmed visit even if the page closes before passive effects run', () => {
  const { house, openTab } = setup();
  const key = 'tw-visit-self-abcdefghij';
  // Intentionally inspect the synchronous commit without act() flushing pending effects.
  render(<SocialNotices house={house} openTab={openTab} />, root);
  expect(localStorage.getItem(key)).toBe(String(now));
  render(null, root);
  expect(localStorage.getItem(key)).toBe(String(now));
});

it('keeps a stable device-specific last visit while navigating and clears it after forgetting', async () => {
  const { house, panel, openTab, notices, state } = setup();
  const key = 'tw-visit-self-abcdefghij';
  localStorage.setItem(key, String(now - 40_000));
  house.social.value = state({ gifts: [gift] });
  house.chat.value = [
    { ...base, scope: 'all', text: 'ข้อความใหม่' },
    { ...base, id: 2, at: now - 50_000, scope: 'all', text: 'ข้อความเก่า' },
  ];
  house.notices.value = [{ kind: 'knock', at: now, id: 1, text: 'เคาะประตู' }];
  house.events.value = [{ ...base, at: now + 60_000, game: 'board', note: 'เกมของบ้าน', rsvp: {} }];
  await notices();
  expect(lastVisit(house)).toBe(now - 40_000);
  expect(localStorage.getItem(key)).toBe(String(now));
  expect(root.textContent).not.toContain(gift.note);
  await click('เปิดดู');
  expect(openTab).toHaveBeenCalledWith('gifts');
  await panel('catchup');
  expect(root.textContent).toContain('ข้อความใหม่');
  expect(root.textContent).not.toContain('ข้อความเก่า');
  expect(root.textContent).toContain('เคาะประตู');
  expect(root.textContent).toContain('เกมของบ้าน');
  expect(root.textContent).toContain('เพื่อน ฝากกาแฟไว้ให้');
  await click('ของฝากรอเปิด');
  expect(openTab).toHaveBeenCalledTimes(2);
  await notices();
  forgetHouse(house.id);
  await act(() => render(null, root));
  expect(localStorage.getItem(key)).toBeNull();
  expect(lastVisit(new HouseSession(house.id, 'another'))).toBe(0);
});

it('navigates to the invited table and counts the host only once', async () => {
  const { house, panel, state, notices, enterTable, send } = setup();
  const table = 'xo-1';
  house.tables.value = [
    {
      table,
      name: 'วงทดสอบ',
      game: 'xo',
      seats: 2,
      players: [],
      live: false,
      phase: 'waiting',
      round: 1,
      rules: {},
      next: null,
    },
  ];
  await panel('quick');
  await click('ชวนคนในบ้าน');
  expect(send).toHaveBeenCalledWith({ t: 'social', action: { kind: 'invite', table, target: 2 } });
  house.social.value = state({ invites: [{ ...base, table, target: 2, until: now + 120_000 }] });
  await notices();
  expect(root.textContent).toContain('ขาดอีก 1 คน');
  await click('เข้าวงเลย');
  expect(enterTable).toHaveBeenCalledWith(table);
  await panel('quick');
  await click('เข้าวงเลย');
  expect(enterTable).toHaveBeenCalledTimes(2);
});

it('never shows unopened notes in the inbox, and submits to the selected recipient only', async () => {
  const { house, state, panel, send } = setup();
  house.social.value = state({ gifts: [gift] });
  await panel('gifts');
  expect(root.textContent).not.toContain(gift.note);
  await click('เปิดของฝาก');
  expect(send).toHaveBeenCalledWith({ t: 'social', action: { kind: 'unwrap', id: 1 } });
  await act(() => {
    house.social.value = state({ gifts: [{ ...gift, read: true }] });
  });
  expect(root.textContent).toContain(gift.note);
  await click('ดอกไม้');
  await act(() => {
    const select = root.querySelector('select')!;
    select.value = guest.uid;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const note = root.querySelector('input')!;
    note.value = 'ขอบคุณ';
    note.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('ส่งของฝาก');
  expect(send).toHaveBeenLastCalledWith({
    t: 'social',
    action: { kind: 'gift', to: guest.uid, item: 'flower', note: 'ขอบคุณ' },
  });
  await act(() => {
    house.social.value = state({ gifts: [{ ...gift, id: 2, uid: house.uid, to: guest.uid }] });
  });
  expect(root.querySelector('input')?.value).toBe('');
  await panel('capsules');
  expect(root.querySelector('select')?.value).toBe('');
  expect(button('ปิดผนึกแคปซูล').disabled).toBe(true);
});

it('shows the camera only to willing participants, respects scene unlocks and can leave a photo', async () => {
  const { house, state, panel, openTab, send } = setup();
  await panel('photos');
  expect(root.querySelectorAll('option:disabled')).toHaveLength(3);
  await click('กระโดด');
  await click('ตั้งกล้องชวนเพื่อน');
  expect(send).toHaveBeenLastCalledWith({ t: 'social', action: { kind: 'photo', pose: 'jump', scene: 'park' } });
  const people = [{ ...guest, pose: 'stand' as const }];
  const camera = { ...base, scene: 'park' as const, snapAt: 0, people };
  await act(() => {
    house.social.value = state({ camera });
  });
  await click('ร่วมถ่ายรูป');
  expect(send).toHaveBeenLastCalledWith({ t: 'social', action: { kind: 'pose', id: 1, pose: 'jump' } });
  await act(() => {
    house.social.value = state({
      camera: { ...camera, people: [...people, { ...guest, uid: 'self', pose: 'jump' }], snapAt: now + 3000 },
    });
  });
  expect(root.textContent).toContain('ถ่ายใน 3 วินาที');
  await click('ออกจากรูป');
  expect(send).toHaveBeenLastCalledWith({ t: 'social', action: { kind: 'pose', id: 1, pose: null } });
  await act(() => {
    house.social.value = state({ album: [camera], contributions: { sea: [], night: ['one', 'two'], bloom: [] } });
  });
  expect(root.querySelectorAll('option:disabled')).toHaveLength(2);
  await panel('missions');
  await click('ไปถ่ายรูป');
  expect(openTab).toHaveBeenCalledWith('photos');
});

it('supports multi-select ballots and requires deliberate confirmation to create an event', async () => {
  const { house, panel, state, send } = setup();
  await panel('poll');
  await click('สร้างใหม่');
  await click('เวลานัด');
  await click('เพิ่มเวลา');
  expect(root.querySelectorAll('input[type=datetime-local]')).toHaveLength(3);
  await click('ลบ');
  expect(root.querySelectorAll('input[type=datetime-local]')).toHaveLength(2);
  const time = now + 30_000;
  const poll = {
    ...base,
    uid: 'self',
    title: 'นัดทดสอบ',
    slots: [
      { time, voters: ['friend'] },
      { time: now + 60_000, voters: [] },
    ],
  };
  await act(() => {
    house.social.value = state({ polls: [poll] });
  });
  await click('1 คน');
  expect(send).toHaveBeenLastCalledWith({ t: 'social', action: { kind: 'vote', id: 1, time, yes: true } });
  await click('ลงนัด');
  expect(send).toHaveBeenCalledTimes(1);
  await click('ยืนยันลงนัด');
  expect(send).toHaveBeenLastCalledWith({ t: 'social', action: { kind: 'schedule', id: 1, time } });
});
