import { canGrant, houseTheme, type Member, type Role, type RoleDef } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { lazyScreen } from '../lib/lazy-screen';
import { owedLine } from '../lib/loans';
import { forgetHouse, me, navigate, toast } from '../lib/store';
import { ensurePerson } from '../world/people';
import { ConfirmButton, Icon, Modal, Portrait, useOutsideClose } from './common';
import { useHouseDay, WornBadge } from './Journal';
import { OWNER_COLOR, RolesTab, useRolesDraft } from './RolesPanel';
import { ThemePicker } from './ThemePicker';

export function InviteModal({
  open,
  houseId,
  houseName,
  onClose,
}: {
  open: boolean;
  houseId: string;
  houseName: string;
  onClose: () => void;
}) {
  const [days, setDays] = useState(7);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!open) return;
    setUrl('');
    api
      .invite(houseId, days)
      .then((r) => setUrl(r.url))
      .catch((e) => toast(errorText(e)));
  }, [open, days]);
  const text = `มาล้อมวงที่ ${houseName} ใน ตั้งวง กัน กดลิงก์นี้เพื่อเข้าบ้าน (ใช้ได้ ${days} วัน): ${url}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('คัดลอกลิงก์ชวนแล้ว');
    } catch {
      toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วคัดลอกเอง');
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="invite"
      title="ชวนเพื่อนเข้าบ้าน"
      sub="ใครมีลิงก์นี้ก็เข้าบ้านได้ ส่งเฉพาะคนในก๊วน"
      size="sm"
    >
      <div class="invite">
        <label class="field">
          ลิงก์ชวน
          <input readOnly value={url || 'กำลังสร้างลิงก์…'} onFocus={(e) => (e.target as HTMLInputElement).select()} />
        </label>
        <label class="field">
          ใช้ได้นาน
          <select value={String(days)} onChange={(e) => setDays(Number((e.target as HTMLSelectElement).value))}>
            <option value="1">1 วัน</option>
            <option value="7">7 วัน</option>
            <option value="30">30 วัน</option>
          </select>
        </label>
        <div class="row">
          <button type="button" class="btn primary" disabled={!url} onClick={() => void copy()}>
            คัดลอกลิงก์
          </button>
          <a
            class="btn"
            target="_blank"
            rel="noopener noreferrer"
            href={url ? `https://line.me/R/share?text=${encodeURIComponent(text)}` : undefined}
          >
            ส่งทาง LINE
          </a>
          {'share' in navigator && (
            <button
              type="button"
              class="btn"
              disabled={!url}
              onClick={() => void navigator.share({ title: 'ตั้งวง', text, url }).catch(() => undefined)}
            >
              แชร์
            </button>
          )}
        </div>
        <p class="fine">ลิงก์หมดอายุเองตามเวลาที่เลือก ถ้าเชิญใครออกจากบ้าน เขาจะใช้ลิงก์เดิมกลับเข้ามาไม่ได้</p>
      </div>
    </Modal>
  );
}

const SecurityLog = lazyScreen('ประวัติความปลอดภัย', () => import('./SecurityLog').then((m) => m.SecurityLog));

function SecurityHistory(props: { houseId: string; members: Member[]; roles: RoleDef[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="shield" /> ประวัติความปลอดภัย
      </button>
      {open && <SecurityLog {...props} />}
    </>
  );
}

type Tab = 'members' | 'roles' | 'settings';

/** A role as a small coloured chip; `onRemove` adds the × that takes it off. */
function RoleChip(props: { color: string; name: string; onRemove?: () => void }) {
  return (
    <span class="rchip static" style={{ '--rc': props.color }}>
      <i />
      {props.name}
      {props.onRemove && (
        <button type="button" class="rx" aria-label={`ถอดบทบาท ${props.name}`} onClick={props.onRemove}>
          ×
        </button>
      )}
    </span>
  );
}

export function MembersModal(props: {
  house: HouseSession;
  open: boolean;
  houseId: string;
  houseName: string;
  members: Member[];
  role: Role;
  online: Set<string>;
  onClose: () => void;
  onChanged: () => void;
  onJournal: () => void;
}) {
  const self = me.value!;
  const house = props.house;
  const journal = props.open ? house.journal.value : undefined;
  const today = useHouseDay(house, !!journal);
  const thanked = (journal?.lastThanks ?? -1) >= today;
  const [tab, setTab] = useState<Tab>('members');
  const [pickFor, setPickFor] = useState<string | null>(null);
  useOutsideClose(pickFor !== null, () => setPickFor(null), '.rpick, .rchip.new');
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);
  const { draft, setDraft } = useRolesDraft(house);
  const owner = props.role === 'owner';
  const theme = houseTheme(house.house.value?.theme);
  const mine = house.permsOf(self.uid);
  const defs = house.roleDefs.value;
  // the owner sees the other tabs; if the house changed hands while one was open, fall back to the member list
  const shown: Tab = owner ? tab : 'members';
  /** May I give or take this role? The owner any, a holder of assign the roles within their own permissions. */
  const grantable = (r: RoleDef) => owner || (mine.has('assign') && canGrant(mine, r));
  const setHeld = (uid: string, rid: string, on: boolean) =>
    void api.setMemberRole(props.houseId, uid, rid, on).catch((e) => toast(errorText(e)));
  const removeHouse = async (e: Event) => {
    e.preventDefault();
    if (confirmName.trim() !== props.houseName) return toast('พิมพ์ชื่อบ้านให้ตรงก่อน');
    setBusy(true);
    try {
      await api.deleteHouse(props.houseId, confirmName.trim());
      forgetHouse(props.houseId);
      toast('ลบบ้านแล้ว');
      navigate('/');
    } catch (err) {
      toast(errorText(err));
      setBusy(false);
    }
  };
  const tabs: [Tab, string][] = owner
    ? [
        ['members', 'สมาชิก'],
        ['roles', 'บทบาท'],
        ['settings', 'ตั้งค่าบ้าน'],
      ]
    : [['members', 'สมาชิก']];
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      icon="friends"
      title="สมาชิกในบ้าน"
      sub="เจ้าของบ้านสร้างบทบาทและติดให้สมาชิกได้ ผู้ที่ได้สิทธิ์เชิญออกเชิญคนป่วนออกได้"
      size="md"
      sheet
    >
      {tabs.length > 1 && (
        <div class="tabs rl-tabs" role="tablist" aria-label="หมวดของสมาชิกในบ้าน">
          {tabs.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={shown === k} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {shown === 'members' && (
        <>
          {journal && (
            <div class="journal-members">
              <button type="button" class="btn sm" onClick={props.onJournal}>
                <Icon name="star" />
                สมุดประจำบ้านของฉัน
              </button>
              <span aria-live="polite">{thanked ? 'ส่งคำขอบคุณแล้ววันนี้' : 'ขอบคุณเพื่อนได้วันละ 1 คน ผู้รับจะไม่เห็นชื่อคุณ'}</span>
            </div>
          )}
          <ul class="members">
            {props.members.map((m) => {
              const isOwner = m.role === 'owner';
              const canKick =
                m.uid !== self.uid && !isOwner && mine.has('kick') && (owner || !house.permsOf(m.uid).has('kick'));
              const held = defs.filter((r) => (house.memberRoles.value[m.uid] ?? []).includes(r.id));
              const addable = isOwner ? [] : defs.filter((r) => !held.some((h) => h.id === r.id) && grantable(r));
              const mayAssign = !isOwner && (owner || mine.has('assign'));
              const owed = m.uid === self.uid ? '' : owedLine(props.houseId, self.uid, m.uid);
              return (
                <li key={m.uid} class="mrow">
                  <Portrait pid={ensurePerson(m.uid, m.name, m.look)} />
                  <div class="pinfo">
                    <b>
                      {m.name}
                      {m.uid === self.uid && <em>คุณ</em>}
                    </b>
                    <span>
                      {props.online.has(m.uid) || m.uid === self.uid ? 'ออนไลน์' : 'ออฟไลน์'}
                      {owed && ` · ${owed}`}
                    </span>
                    {journal && <WornBadge badge={house.memberBadges.value[m.uid]} />}
                    <div class="mroles">
                      {isOwner && <RoleChip color={OWNER_COLOR} name="เจ้าของบ้าน" />}
                      {held.map((r) => (
                        <RoleChip
                          key={r.id}
                          color={r.color}
                          name={r.name}
                          onRemove={mayAssign && grantable(r) ? () => setHeld(m.uid, r.id, false) : undefined}
                        />
                      ))}
                      {mayAssign && addable.length > 0 && (
                        <button
                          type="button"
                          class="rchip new"
                          aria-expanded={pickFor === m.uid}
                          aria-label={`เพิ่มบทบาทให้ ${m.name}`}
                          onClick={() => setPickFor(pickFor === m.uid ? null : m.uid)}
                        >
                          + บทบาท
                        </button>
                      )}
                    </div>
                    {pickFor === m.uid && addable.length > 0 && (
                      <div class="rpick" role="menu" aria-label={`บทบาทที่ติดให้ ${m.name} ได้`}>
                        {addable.map((r) => (
                          <button
                            type="button"
                            role="menuitem"
                            key={r.id}
                            class="rchip"
                            style={{ '--rc': r.color }}
                            onClick={() => {
                              setPickFor(null);
                              setHeld(m.uid, r.id, true);
                            }}
                          >
                            <i />
                            {r.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {journal && m.uid !== self.uid && !thanked && house.status.value === 'open' && (
                    <ConfirmButton
                      class="btn sm journal-thank"
                      label="ขอบคุณ"
                      aria={`ขอบคุณ ${m.name}`}
                      confirm="ยืนยันส่งคำขอบคุณ"
                      onConfirm={() => house.send({ t: 'journal.thank', to: m.uid })}
                    />
                  )}
                  {owner && m.uid !== self.uid && (
                    <ConfirmButton
                      class="btn sm"
                      label="ให้เป็นเจ้าของ"
                      confirm={`ยืนยันให้ ${m.name}`}
                      onConfirm={() =>
                        void api
                          .transferHouse(props.houseId, m.uid)
                          .then(() => {
                            toast(`${m.name} เป็นเจ้าของบ้านแล้ว คุณเป็นผู้ช่วยดูแล`);
                            props.onChanged();
                          })
                          .catch((e) => toast(errorText(e)))
                      }
                    />
                  )}
                  {canKick && (
                    <ConfirmButton
                      class="btn sm stop"
                      label="เชิญออก"
                      confirm="ยืนยัน"
                      onConfirm={() =>
                        void api
                          .kick(props.houseId, m.uid)
                          .then(() => {
                            toast(`เชิญ ${m.name} ออกแล้ว`);
                            props.onChanged();
                          })
                          .catch((e) => toast(errorText(e)))
                      }
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <p class="fine pad">
            <Icon name="shield" /> คนที่ถูกเชิญออกจะถูกตัดการเชื่อมต่อทันทีและใช้ลิงก์ชวนเดิมกลับเข้ามาไม่ได้
            การเชิญออกจะลบบันทึกเวลาของสมาชิกทุกห้อง รวมทั้งเวลาที่อนุมัติแล้ว ทำให้ยอดต้นทุนเปลี่ยนไป
            {owner && ' เมื่อโอนบ้าน เจ้าของใหม่จะเข้าถึงทุกโครงการ สิทธิ์ทีมและบันทึกเวลาของคุณทุกห้องจะถูกลบ'}
          </p>
        </>
      )}
      {shown === 'roles' && <RolesTab house={house} draft={draft} setDraft={setDraft} />}
      {shown === 'settings' && (
        <div class="rl-settings">
          <ThemePicker current={theme} houseId={props.houseId} online={house.status.value === 'open'} />
          <p class="fine">
            <Icon name="shield" /> โอนบ้านให้คนอื่นได้ที่ปุ่ม "ให้เป็นเจ้าของ" ในแท็บสมาชิก แล้วคุณจะเป็นผู้ช่วยดูแลและออกจากบ้านได้
          </p>
          <SecurityHistory key={props.houseId} houseId={props.houseId} members={props.members} roles={defs} />
          <form class="danger" onSubmit={removeHouse}>
            <h3>ลบบ้านนี้ถาวร</h3>
            <p>ลบสมาชิก แชท ข้อความส่วนตัว บอร์ด นัด โต๊ะ ชิป และไฟล์ทั้งหมดของบ้าน กู้คืนไม่ได้ ทุกคนจะหลุดออกทันที</p>
            <label>
              พิมพ์ชื่อบ้าน <b>{props.houseName}</b> เพื่อยืนยัน
              <input
                value={confirmName}
                autoComplete="off"
                onInput={(e) => setConfirmName((e.target as HTMLInputElement).value)}
              />
            </label>
            <button class="btn stop" type="submit" disabled={busy || confirmName.trim() !== props.houseName}>
              ลบบ้านถาวร
            </button>
          </form>
        </div>
      )}
    </Modal>
  );
}
