import {
  type AuditEntry,
  CO_OWNER_ROLE_ID,
  DEFAULT_LOOK,
  DEFAULT_ROLES,
  HELPER_ROLE_ID,
  type Member,
  type Role,
} from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { MembersModal } from '../src/ui/Members';

const uid = 'current';
const user = { uid, name: 'ปอ', look: DEFAULT_LOOK };
const entry: AuditEntry = {
  id: 1,
  at: 1700000000000,
  actor: uid,
  action: 'role.grant',
  target: 'former',
  role: HELPER_ROLE_ID,
};
const fetchLog = vi.fn<typeof fetch>();
let root: HTMLDivElement;
let house: HouseSession;

beforeEach(() => {
  root = document.createElement('div');
  document.body.append(root);
  house = new HouseSession('abcdefghij', uid);
  house.roleDefs.value = DEFAULT_ROLES;
  house.memberRoles.value = { [uid]: [HELPER_ROLE_ID] };
  me.value = user;
  vi.stubGlobal('fetch', fetchLog.mockReset());
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  me.value = undefined;
  vi.unstubAllGlobals();
});

const mount = (role: Role, members: Member[] = []) =>
  act(() =>
    render(
      h(MembersModal, {
        open: true,
        house,
        houseId: house.id,
        houseName: 'ทีม',
        members,
        role,
        online: new Set<string>(),
        onJournal: () => {},
        onClose: () => {},
        onChanged: () => {},
      }),
      root,
    ),
  );
const button = (text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
const click = (name: string) => act(() => button(name)!.click());

async function expand() {
  await mount('owner');
  await click('ตั้งค่าบ้าน');
  await vi.waitFor(() => expect(button('ประวัติความปลอดภัย')).toBeDefined());
  expect(fetchLog).not.toHaveBeenCalled();
  await click('ประวัติความปลอดภัย');
  await vi.waitFor(() => expect(fetchLog).toHaveBeenCalledOnce());
}

it('only fetches on demand and resolves current names with a stable id fallback', async () => {
  fetchLog.mockResolvedValueOnce(Response.json({ entries: [entry] }));
  await expand();
  await mount('owner', [{ ...user, joined: 0, role: 'owner' }]);
  expect(fetchLog).toHaveBeenCalledWith(
    '/api/houses/abcdefghij/security-log',
    expect.objectContaining({ method: 'GET', cache: 'no-store' }),
  );
  await vi.waitFor(() => expect(root.querySelector('ol')?.textContent).toMatch(/ปอ มอบบทบาท.*ผู้ช่วยดูแล.*former/));
  await click('ประวัติความปลอดภัย');
  expect(root.querySelector('ol')).toBeNull();
});

it('shows an empty result and clears previous data when a refresh is denied', async () => {
  fetchLog
    .mockResolvedValueOnce(Response.json({ entries: [] }))
    .mockResolvedValueOnce(Response.json({ entries: [entry] }))
    .mockResolvedValueOnce(Response.json({ error: 'owner_only' }, { status: 403 }));
  await expand();
  await vi.waitFor(() => expect(root.textContent).toContain('ยังไม่มีประวัติ'));
  await click('รีเฟรช');
  await vi.waitFor(() => expect(root.textContent).toContain('former'));
  await click('รีเฟรช');
  await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toBe('เฉพาะเจ้าของบ้าน'));
  expect(root.textContent).not.toContain('former');
});

it('rejects a malformed result and can retry', async () => {
  fetchLog
    .mockResolvedValueOnce(Response.json({ entries: [{}] }))
    .mockResolvedValueOnce(Response.json({ entries: [] }));
  await expand();
  await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toContain('ได้รับข้อมูลไม่ครบ'));
  await click('ลองอีกครั้ง');
  await vi.waitFor(() => expect(root.textContent).toContain('ยังไม่มีประวัติ'));
});

it('hides history from helpers and cancels an open request on loss of ownership', async () => {
  await mount('member');
  expect(button('ตั้งค่าบ้าน')).toBeUndefined();
  expect(button('ประวัติความปลอดภัย')).toBeUndefined();
  fetchLog.mockImplementationOnce(
    (_path, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  await expand();
  const signal = fetchLog.mock.calls[0]![1]!.signal!;
  expect(signal.aborted).toBe(false);
  await mount('member');
  expect(signal.aborted).toBe(true);
  expect(button('ประวัติความปลอดภัย')).toBeUndefined();
  expect(root.querySelector('[role="alert"]')).toBeNull();
});

it('distinguishes appointments and revocations from ordinary grants with the same display name', async () => {
  house.roleDefs.value = [{ ...DEFAULT_ROLES[0]!, name: 'เจ้าของร่วม' }];
  fetchLog.mockResolvedValueOnce(
    Response.json({
      entries: [
        entry,
        { ...entry, id: 2, role: CO_OWNER_ROLE_ID },
        { ...entry, id: 3, role: CO_OWNER_ROLE_ID, action: 'role.revoke' },
      ],
    }),
  );
  await expand();
  await mount(
    'owner',
    ['former', 'other'].map((uid) => ({ ...user, uid, joined: 0, role: 'member' })),
  );
  await vi.waitFor(() => expect(root.querySelectorAll('ol li')).toHaveLength(3));
  expect(root.querySelector('ol')?.textContent).toContain('ปอ · former');
  expect([...root.querySelectorAll('ol li strong')].map((n) => n.textContent)).toEqual([
    'มอบบทบาท',
    'แต่งตั้งเจ้าของร่วม',
    'ถอดเจ้าของร่วม',
  ]);
});
