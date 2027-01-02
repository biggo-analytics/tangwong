import { CO_OWNER_ROLE_ID, DEFAULT_LOOK, DEFAULT_ROLES, type Member } from '@tangwong/protocol';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { MembersModal } from '../src/ui/Members';

const root = document.createElement('div');
const request = vi.fn<typeof fetch>();
const member = (uid: string, name: string): Member => ({ uid, name, look: DEFAULT_LOOK, joined: 0, role: 'member' });
const list = [member('primary', 'เจ้าบ้าน'), member('second', 'เพื่อน'), member('third', 'เพื่อน')];
const noChange = () => {};
let house: HouseSession;
function Screen() {
  return (
    <MembersModal
      open
      house={house}
      houseId={house.id}
      houseName="บ้านทดสอบ"
      role={house.role.value}
      members={list}
      online={new Set()}
      onClose={noChange}
      onChanged={noChange}
      onJournal={noChange}
    />
  );
}
function mount(as: 'primary' | 'second' = 'primary') {
  house = new HouseSession('house', as);
  house.house.value = { id: 'house', name: 'บ้านทดสอบ', created: 0, owner: 'primary' };
  house.status.value = 'open';
  house.role.value = as === 'primary' ? 'owner' : 'member';
  house.roleDefs.value = [
    ...DEFAULT_ROLES,
    { id: 'custom', name: 'เจ้าของร่วม', color: '#000000', perms: ['decor'] },
    { id: 'inviteout', name: 'เชิญคนออก', color: '#000000', perms: ['kick'] },
    { id: 'visibility', name: 'ห้องลับ', color: '#000000', perms: ['seeall'] },
    { id: 'grant', name: 'จัดคน', color: '#000000', perms: ['assign'] },
  ];
  house.memberRoles.value = as === 'second' ? { second: [CO_OWNER_ROLE_ID] } : {};
  me.value = list.find((m) => m.uid === as)!;
  act(() => render(<Screen />, root));
}
beforeEach(() => {
  document.body.append(root);
  vi.stubGlobal(
    'fetch',
    request.mockReset().mockImplementation(async () => Response.json({ ok: true })),
  );
});
afterEach(() => {
  act(() => render(null, root));
  root.remove();
  me.value = undefined;
  vi.unstubAllGlobals();
});
const button = (label: string, el: Element = root) =>
  [...el.querySelectorAll('button')].find((b) => b.textContent === label);
const click = (label: string, el: Element = root) => act(() => button(label, el)!.click());
const row = (i: number) => root.querySelectorAll('.mrow')[i]!;
const review = () => root.querySelectorAll('[role="dialog"]')[1];
const check = () => review()!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
async function appoint() {
  if (!button('ตั้งเจ้าของร่วม', row(2))) await click('จัดการ', row(2));
  await click('ตั้งเจ้าของร่วม', row(2));
  await vi.waitFor(() => expect(button('ยืนยันแต่งตั้ง')).toBeDefined());
}

it('distinguishes same-name members and requires a checked, single-use confirmation for the correct uid', async () => {
  mount();
  expect(button('จัดการ', row(0))).toBeUndefined();
  expect(button('ตั้งเจ้าของร่วม', row(0))).toBeUndefined();
  expect(row(1).textContent).toContain('second');
  expect(row(2).textContent).toContain('third');
  expect(button('จัดการ', row(1))?.getAttribute('aria-label')).toContain('รหัสสมาชิก second');
  expect(button('จัดการ', row(2))?.getAttribute('aria-label')).toContain('รหัสสมาชิก third');
  await appoint();
  expect(review()?.textContent).toContain('third');
  expect(review()?.textContent).toContain('ปลดล็อกห้องประชุมจากนอกห้อง');
  expect(button('ยืนยันแต่งตั้ง')?.disabled).toBe(true);
  expect(request).not.toHaveBeenCalled();
  await act(() => check().click());
  const confirm = button('ยืนยันแต่งตั้ง')!;
  await act(() => {
    confirm.click();
    confirm.click();
  });
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/api/houses/house/members/third/co-owner',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ on: true }) }),
  );
  act(() => {
    house.memberRoles.value = { third: [CO_OWNER_ROLE_ID] };
  });
  expect(row(2).querySelector('.rchip.static')?.textContent).toBe('เจ้าของร่วม');
  await click('ถอดเจ้าของร่วม', row(2));
  await click('ยืนยันถอดสิทธิ์');
  expect(request).toHaveBeenLastCalledWith(
    '/api/houses/house/members/third/co-owner',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ on: false }) }),
  );
  act(() => {
    house.memberRoles.value = {};
  });
  expect(row(2).querySelector('.rchip.static')).toBeNull();
});
it('cancels an obsolete review on Escape, loss of connection, a concurrent appointment or transfer', async () => {
  mount();
  await appoint();
  await act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  expect(review()).toBeUndefined();
  await appoint();
  act(() => {
    house.status.value = 'retrying';
  });
  expect(review()).toBeUndefined();
  act(() => {
    house.status.value = 'open';
  });
  await appoint();
  act(() => {
    house.memberRoles.value = { third: [CO_OWNER_ROLE_ID] };
  });
  expect(review()).toBeUndefined();
  await click('ถอดเจ้าของร่วม', row(2));
  act(() => {
    house.role.value = 'member';
  });
  expect(review()).toBeUndefined();
  expect(button('ตั้งค่าบ้าน')).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
});
it('keeps a failed appointment unconfirmed and editable', async () => {
  mount();
  request.mockResolvedValueOnce(Response.json({ error: 'no_member' }, { status: 404 }));
  await appoint();
  await act(() => check().click());
  await click('ยืนยันแต่งตั้ง');
  await vi.waitFor(() => expect(review()?.querySelector('[role="alert"]')?.textContent).toContain('ไม่พบสมาชิก'));
  expect(button('ถอดเจ้าของร่วม')).toBeUndefined();
  await click('ยกเลิก');
  expect(review()).toBeUndefined();
});
const headings = () => [...root.querySelectorAll('.hs-group h4')].map((h) => h.textContent);
const opener = (text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('.hs-row')].find((b) => b.textContent?.includes(text))!;

it('orders the owner settings and deletes only after the exact house name', async () => {
  mount();
  await click('ตั้งค่าบ้าน');
  await vi.waitFor(() => expect(root.querySelector('[aria-label="ให้ AI อ่านข้อมูลบ้านนี้"]')).not.toBeNull());
  expect(headings()).toEqual(['หน้าตาบ้าน', 'ผู้ช่วย AI', 'การต่อสู้', 'เจ้าของบ้าน', 'ลบบ้าน']);
  expect(root.querySelector('.hs-del')).toBeNull();
  await act(() => opener('ลบบ้านถาวร').click());
  const submit = root.querySelector<HTMLButtonElement>('.hs-del button')!;
  const name = root.querySelector<HTMLInputElement>('.hs-del input')!;
  const type = (value: string) =>
    act(() => {
      name.value = value;
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
  expect(submit.disabled).toBe(true);
  await type('บ้านทด');
  expect(submit.disabled).toBe(true);
  await type('บ้านทดสอบ');
  expect(submit.disabled).toBe(false);
  expect(request).not.toHaveBeenCalled();
  await act(() => opener('โอนบ้านให้คนอื่น').click());
  expect(root.querySelector('.mrow')).not.toBeNull();
});
it('turns AI reading on from its switch and loads the use of assistants when opened', async () => {
  mount();
  await click('ตั้งค่าบ้าน');
  const toggle = () => root.querySelector<HTMLButtonElement>('[aria-label="ให้ AI อ่านข้อมูลบ้านนี้"]')!;
  await vi.waitFor(() => expect(toggle()).not.toBeNull());
  expect(toggle().getAttribute('aria-checked')).toBe('false');
  await act(() => toggle().click());
  expect(request).toHaveBeenLastCalledWith(
    '/api/houses/house/ai-read',
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ on: true }) }),
  );
  request.mockResolvedValueOnce(Response.json({ rows: [] }));
  await act(() => opener('ดูว่าใครใช้ผู้ช่วยตัวไหน').click());
  await vi.waitFor(() => expect(root.textContent).toContain('ยังไม่มีการใช้งาน'));
});
it('shows co-owners only theme settings and drops the tab immediately when rights are revoked', async () => {
  mount('second');
  expect(button('บทบาท')).toBeUndefined();
  await click('จัดการ', row(2));
  expect(button('เชิญออก', row(2))).toBeDefined();
  expect(button('ตั้งเจ้าของร่วม')).toBeUndefined();
  expect(button('ให้เป็นเจ้าของ')).toBeUndefined();
  await click('ตั้งค่าบ้าน');
  const theme = () => root.querySelector<HTMLButtonElement>('.hs-row[aria-expanded]');
  await vi.waitFor(() => expect(theme()).not.toBeNull());
  await act(() => theme()!.click());
  expect(root.querySelectorAll('input[name="house-theme"]')).toHaveLength(4);
  await vi.waitFor(() => expect(root.querySelector('[aria-label="ให้ AI อ่านข้อมูลบ้านนี้"]')).not.toBeNull());
  expect(headings()).toEqual(['หน้าตาบ้าน', 'ผู้ช่วย AI', 'การต่อสู้']);
  expect(root.textContent).not.toContain('ลบบ้านถาวร');
  expect(root.textContent).not.toContain('ประวัติความปลอดภัย');
  act(() => {
    house.memberRoles.value = { second: ['custom'] };
  });
  expect(button('ตั้งค่าบ้าน')).toBeUndefined();
  expect(root.querySelector('.theme-picker')).toBeNull();
  expect(row(1).textContent).toContain('บทบาท · เจ้าของร่วม');
  expect(row(1).querySelector('.rchip.static .ico')).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
it('only delegates routine roles even with independent permissions, and protects peers', async () => {
  mount('second');
  act(() => {
    house.memberRoles.value = { second: [CO_OWNER_ROLE_ID, 'visibility'] };
  });
  expect(row(0).querySelector('button')).toBeNull();
  await act(() => row(2).querySelector<HTMLButtonElement>('.rchip.new')!.click());
  const menu = row(2).querySelector('[role="menu"]')!;
  expect(menu.textContent).toContain('ช่างตกแต่ง');
  expect(menu.textContent).not.toContain('เชิญคนออก');
  expect(menu.textContent).not.toContain('จัดคน');
  expect(menu.textContent).not.toContain('ห้องลับ');
  for (const id of [CO_OWNER_ROLE_ID, 'inviteout', 'grant', 'helper']) {
    act(() => {
      house.memberRoles.value = { second: [CO_OWNER_ROLE_ID], third: [id] };
    });
    expect(row(2).querySelector('button')).toBeNull();
  }
});
it('keeps the owner role editor draft when switching tabs after a lazy load', async () => {
  mount();
  await click('บทบาท');
  await vi.waitFor(() => expect(button('+ บทบาทใหม่')).toBeDefined());
  await click('+ บทบาทใหม่');
  const field = root.querySelector<HTMLInputElement>('.rolesui input:not([type=checkbox])')!;
  act(() => {
    field.value = 'บทบาทใหม่';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('สมาชิก');
  await click('บทบาท');
  expect(root.querySelector<HTMLInputElement>('.rolesui input:not([type=checkbox])')?.value).toBe('บทบาทใหม่');
});

it('filters locally by role or name, retains duplicate IDs and intersects with live presence', async () => {
  mount();
  act(() => {
    house.memberRoles.value = { second: [CO_OWNER_ROLE_ID], third: ['decorator'] };
  });
  const field = root.querySelector<HTMLInputElement>('input[type="search"]')!;
  const search = (name: string) =>
    act(() => {
      field.value = name;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const rows = () => root.querySelectorAll('.mrow');
  expect(root.textContent).toContain('ทั้งหมด 3 คน · ออนไลน์ 1 คน');
  await search(' เพื่อน ');
  expect(rows()).toHaveLength(2);
  await search('เจ้าของร่วม');
  expect(rows()).toHaveLength(1);
  expect(row(0).textContent).toContain('second');
  await search('ช่างตกแต่ง');
  expect(row(0).textContent).toContain('third');
  await click('ออนไลน์');
  expect(rows()).toHaveLength(0);
  expect(root.textContent).toContain('ไม่พบสมาชิกที่ตรงกัน');
  await click('แสดงทั้งหมด');
  expect(rows()).toHaveLength(3);
  expect(document.activeElement).toBe(field);
  expect(request).not.toHaveBeenCalled();
});
