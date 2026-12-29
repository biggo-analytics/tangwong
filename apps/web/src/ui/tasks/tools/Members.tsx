import { useState } from 'preact/hooks';
import { Icon } from '../../common';
import { type Board, canAdmin, isAdmin, isMember, ME, nameOf, people, tk, useRev } from '../data';
import { Av, Menu, MenuItem } from '../parts';
import { Ask, Empty, n, Part, Tool } from './kit';

/** Who is on the board, what they may do, and who could join from the house. */
export function Members({ b }: { b: Board }) {
  useRev();
  const admin = canAdmin(b);
  const [q, setQ] = useState('');
  const [ask, setAsk] = useState('');
  const set = (uid: string, role: 'admin' | 'member' | 'none') =>
    tk().send({ t: 'tk.board.member', board: n(b.id), uid, role });
  const word = q.trim().toLowerCase();
  const found = (uid: string) => nameOf(uid).toLowerCase().includes(word);
  // admins first, then by name; me on top of mine
  const rank = (uid: string) => (isAdmin(b, uid) ? 0 : 2) + (uid === ME ? 0 : 1);
  const inside = b.members
    .map((m) => m.uid)
    .filter(found)
    .sort((x, y) => rank(x) - rank(y) || nameOf(x).localeCompare(nameOf(y), 'th'));
  const outside = people()
    .filter((u) => !isMember(b, u) && found(u))
    .sort((x, y) => nameOf(x).localeCompare(nameOf(y), 'th'));
  const lone = b.members.filter((m) => m.role === 'admin').length < 2;
  const cards = (uid: string) => b.cards.filter((c) => c.who.includes(uid) && !c.done).length;
  const row = (uid: string) => {
    const boss = isAdmin(b, uid);
    const busy = cards(uid);
    if (ask === uid)
      return (
        <Ask
          text={`เอา ${nameOf(uid)} ออกจากบอร์ด?${busy ? ` การ์ดที่ยังไม่เสร็จ ${busy} ใบจะไม่มีคนนี้` : ''}`}
          yes="เอาออก"
          onNo={() => setAsk('')}
          onYes={() => {
            setAsk('');
            set(uid, 'none');
          }}
        />
      );
    return (
      <>
        <Av name={uid} />
        <span class="tkt-said">
          <b>
            {nameOf(uid)}
            {uid === ME && ' (คุณ)'}
          </b>
          <small>{busy ? `งานที่ยังไม่เสร็จ ${busy} ใบ` : 'ไม่มีงานค้าง'}</small>
        </span>
        {admin && !(boss && lone) ? (
          <Menu
            right
            class="tk-chip"
            title={`สิทธิ์ของ ${nameOf(uid)}`}
            label={
              <>
                {boss ? 'ผู้ดูแลบอร์ด' : 'สมาชิก'} <Icon name="down" />
              </>
            }
          >
            {(done) => (
              <>
                <MenuItem
                  checked={boss}
                  onPick={() => {
                    done();
                    if (!boss) set(uid, 'admin');
                  }}
                >
                  ผู้ดูแลบอร์ด
                </MenuItem>
                <MenuItem
                  checked={!boss}
                  onPick={() => {
                    done();
                    if (boss) set(uid, 'member');
                  }}
                >
                  สมาชิก
                </MenuItem>
                {uid !== ME && (
                  <>
                    <hr />
                    <MenuItem
                      danger
                      icon={<Icon name="close" />}
                      onPick={() => {
                        done();
                        setAsk(uid);
                      }}
                    >
                      เอาออกจากบอร์ด
                    </MenuItem>
                  </>
                )}
              </>
            )}
          </Menu>
        ) : (
          <small class="tk-faint" title={admin && lone ? 'ต้องมีผู้ดูแลอย่างน้อยหนึ่งคน' : undefined}>
            {boss ? 'ผู้ดูแลบอร์ด' : 'สมาชิก'}
          </small>
        )}
      </>
    );
  };
  return (
    <Tool title="คนในบอร์ด" sub={b.name} icon="friends">
      <label class="tk-search">
        <Icon name="search" />
        <input
          data-initial-focus
          type="search"
          placeholder="ค้นหาคนในบ้าน"
          aria-label="ค้นหาคนในบ้าน"
          value={q}
          onInput={(e) => setQ(e.currentTarget.value)}
        />
      </label>
      {inside.length > 0 && (
        <Part title={`อยู่ในบอร์ด ${b.members.length} คน`}>
          <ul class="tkt-rows">
            {inside.map((u) => (
              <li key={u}>{row(u)}</li>
            ))}
          </ul>
        </Part>
      )}
      {admin && outside.length > 0 && (
        <Part title="คนอื่นในบ้าน">
          <ul class="tkt-rows">
            {outside.map((u) => (
              <li key={u}>
                <Av name={u} />
                <span class="tkt-said">
                  <b>{nameOf(u)}</b>
                </span>
                <button
                  type="button"
                  class="btn sm"
                  aria-label={`เพิ่ม ${nameOf(u)} เข้าบอร์ด`}
                  onClick={() => set(u, 'member')}
                >
                  <Icon name="plus" /> เพิ่ม
                </button>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {!inside.length && !(admin && outside.length) && <Empty icon="friends">ไม่พบคนชื่อนี้ในบ้าน</Empty>}
      <p class="tk-hint">
        สมาชิกเพิ่ม แก้ และย้ายการ์ดได้ ผู้ดูแลบอร์ดจัดการคน ฟิลด์ คำสั่งอัตโนมัติ และปิดบอร์ดได้ด้วย
        {!admin && ' เฉพาะผู้ดูแลบอร์ดเชิญหรือเอาคนออกได้'}
      </p>
    </Tool>
  );
}
