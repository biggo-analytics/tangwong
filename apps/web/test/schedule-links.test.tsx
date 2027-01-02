import { CO_OWNER_ROLE_ID, DEFAULT_LOOK } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../src/lib/api';
import { HouseSession } from '../src/lib/house';
import { me, toasts } from '../src/lib/store';
import { destinationUrl, eventShare } from '../src/ui/DestinationLinks';
import { NextEvent } from '../src/ui/NextEvent';
import { ScheduleModal } from '../src/ui/Schedule';
import { StandupReview } from '../src/ui/StandupReview';

const host = document.createElement('div');
let house: HouseSession;
beforeEach(() => {
  document.body.append(host);
  me.value = { uid: 'tester', name: 'เจ้าของ', look: DEFAULT_LOOK };
  house = new HouseSession('abcdef0123', 'tester');
  house.status.value = 'open';
  house.sid.value = 4;
  house.map.value = 'v1';
});
afterEach(async () => {
  await act(() => render(null, host));
  house.close();
  me.value = undefined;
  toasts.value = [];
  host.remove();
  vi.restoreAllMocks();
});

it('only opens an existing meeting after confirmation and shows a clear message for deleted meetings', async () => {
  const join = vi.fn();
  const show = (link: string) =>
    act(() =>
      render(<ScheduleModal house={house} members={[]} link={link} ready onJoin={join} onClose={vi.fn()} />, host),
    );
  await show('meet=rm99');
  expect(host.textContent).toContain('ไม่พบห้องหรือโต๊ะนี้แล้ว');
  await show('meet=meet');
  expect(join).not.toHaveBeenCalled();
  await act(() => host.querySelector<HTMLButtonElement>('button.primary')!.click());
  expect(join).toHaveBeenCalledWith({ meet: 'meet' });
  expect(destinationUrl(house.id, { table: 'dum-2' })).toBe(`${location.origin}/h/abcdef0123?table=dum-2`);
});

it('puts the shared occurrence first, shares no membership token, and shows the FIFO position', async () => {
  const first = {
    id: 1,
    uid: 'host',
    name: 'เพื่อน',
    game: 'meeting' as const,
    at: Date.now() + 5000,
    note: '',
    rsvp: { host: 'yes' as const },
  };
  house.events.value = [first, { ...first, id: 2, capacity: 1, waiting: ['peer', 'tester'], target: { meet: 'meet' } }];
  await act(() =>
    render(<ScheduleModal house={house} members={[]} link="event=2" ready onJoin={vi.fn()} onClose={vi.fn()} />, host),
  );
  const card = host.querySelector('article.ev')!;
  expect(card.textContent).toContain('คิวที่ 2');
  const url = new URL(card.querySelector('a')!.href);
  expect(url.searchParams.get('text')).toContain('/h/abcdef0123?event=2');
  expect(url.searchParams.get('text')).not.toContain('invite');
  expect(card.querySelector<HTMLButtonElement>('button.primary')!.disabled).toBe(true);
});

it('explains unavailable group delivery without blocking manual sharing or granting co-owners setup rights', async () => {
  vi.spyOn(api, 'line')
    .mockResolvedValueOnce({ enabled: false, linked: false })
    .mockResolvedValue({ enabled: true, linked: false });
  house.house.value = { id: house.id, owner: house.uid, name: 'บ้าน', created: 0 };
  house.role.value = 'owner';
  house.events.value = [
    { id: 7, uid: house.uid, name: 'เจ้าของ', at: Date.now() + 60000, game: 'meeting', rsvp: {}, note: '' },
  ];
  await act(() =>
    render(<ScheduleModal house={house} members={[]} link="event=7" ready onJoin={vi.fn()} onClose={vi.fn()} />, host),
  );
  await act(() => Promise.resolve());
  const group = () => host.querySelector('.linegroup')!;
  expect(group().textContent).toContain('ระบบยังไม่เปิดบอท LINE');
  expect(group().querySelector('button')).toBeNull();
  const share = new URL(host.querySelector<HTMLAnchorElement>('.ev-acts a')!.href);
  expect(share.hostname).toBe('social-plugins.line.me');
  expect(share.searchParams.get('text')).toContain('/h/abcdef0123?event=7');
  await act(() => {
    house.role.value = 'member';
    house.house.value = { ...house.house.value!, owner: 'other' };
    house.memberRoles.value = { [house.uid]: [CO_OWNER_ROLE_ID] };
  });
  await act(() => Promise.resolve());
  expect(house.isCoOwner()).toBe(true);
  expect(group().textContent).toContain('เฉพาะเจ้าของบ้าน');
  expect(group().querySelector('button')).toBeNull();
});

it('shows the exact LINE payload before approving and refuses oversized edits', async () => {
  vi.spyOn(api, 'previewStandup').mockResolvedValue({
    header: 'หัวข้อ',
    text: 'ร่าง',
    canSend: true,
    partial: false,
    revision: 'rev',
    clips: 1,
    speakers: 1,
  });
  const send = vi.spyOn(api, 'sendStandup').mockResolvedValue({ ok: true, sent: true });
  const close = vi.fn();
  await act(async () => {
    render(<StandupReview line house={house} close={close} interval={{ startedAt: 10, endedAt: 20 }} />, host);
    await Promise.resolve();
  });
  await vi.waitFor(() => expect(document.querySelector('.su-review textarea')).not.toBeNull());
  const primary = () => document.querySelector<HTMLButtonElement>('.su-review button.primary')!;
  const edit = (value: string) =>
    act(() => {
      const textarea = document.querySelector('.su-review textarea') as HTMLTextAreaElement;
      textarea.value = value;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
  await edit('ก'.repeat(4900));
  expect(primary().disabled).toBe(true);
  await edit(' ตรวจแล้ว ');
  await act(() => primary().click());
  expect(send).not.toHaveBeenCalled();
  expect(document.querySelector('.su-review pre')?.textContent).toBe('หัวข้อ\n\nตรวจแล้ว');
  expect(primary().textContent).toContain('ยืนยันส่งไป LINE');
  await act(async () => {
    primary().click();
    await Promise.resolve();
  });
  expect(send).toHaveBeenCalledWith(
    house.id,
    expect.objectContaining({ provider: 'line', revision: 'rev', action: 'meeting-send', text: 'ตรวจแล้ว' }),
  );
  expect(close).toHaveBeenCalledTimes(1);
});

it('keeps a now-private table out of LINE shares and only resolves its member link when admitted', async () => {
  const table = {
    table: 'dum-1',
    name: 'โต๊ะลับ',
    game: 'dummy',
    private: true as const,
    seats: 4,
    live: false,
    round: 0,
    phase: 'waiting',
    players: [],
    rules: {},
    next: null,
  };
  house.tables.value = [table];
  house.events.value = [
    {
      id: 5,
      uid: 'host',
      name: 'เพื่อน',
      game: 'dummy',
      at: Date.now() + 5000,
      note: 'นัด & มา',
      rsvp: { host: 'yes' },
      target: { table: table.table },
    },
  ];
  const show = (link: string) =>
    act(() =>
      render(<ScheduleModal house={house} members={[]} link={link} ready onJoin={vi.fn()} onClose={vi.fn()} />, host),
    );
  await show('event=5');
  const card = host.querySelector('article.ev')!;
  expect(card.textContent).not.toContain(table.name);
  expect(card.querySelector('button.primary')).toBeNull();
  const text = new URL(card.querySelector('a')!.href).searchParams.get('text');
  expect(text).not.toContain(table.name);
  expect(text).toContain('นัด & มา');
  expect(text).toContain('?event=5');
  await show('table=dum-1');
  expect(host.querySelector('.sched-form button.primary')?.textContent).toContain(table.name);
  await act(() => {
    house.tables.value = [{ ...table, locked: true }];
  });
  expect(host.querySelector('.sched-form button.primary')).toBeNull();
});

it('opens the upcoming sidebar occurrence even when older events are still listed', async () => {
  const now = Date.now();
  const old = { id: 6, uid: 'tester', name: 'เจ้าของ', at: now - 3600000, game: 'meeting' as const, rsvp: {}, note: '' };
  house.events.value = [old, { ...old, id: 7, at: now + 60000 }];
  const open = vi.fn();
  await act(() => render(<NextEvent house={house} onOpen={open} />, host));
  await act(() => host.querySelector<HTMLButtonElement>('button.nextev')!.click());
  expect(open).toHaveBeenCalledWith(7);
});

it('keeps the Thai message and exact occurrence through mobile LINE and desktop web sharing', () => {
  const text = 'นัด QA + ทีม & ฝ่าย #1 https://tangwong.test/h/abcdef0123?event=21';
  for (const [agent, base] of [
    ['Mozilla/5.0 (Linux; Android 14)', 'https://line.me/R/share'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', 'https://line.me/R/share'],
    ['Mozilla/5.0 (Windows NT 10.0)', 'https://social-plugins.line.me/lineit/share'],
  ] as const) {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agent);
    const url = new URL(eventShare(text));
    expect(url.origin + url.pathname).toBe(base);
    expect(url.searchParams.get('text')).toBe(text);
    expect(url.search).toContain('%20');
    expect(url.search).not.toContain('+');
    vi.restoreAllMocks();
  }
});
