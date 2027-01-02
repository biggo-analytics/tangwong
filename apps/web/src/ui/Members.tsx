import {
  CO_OWNER_ROLE_ID,
  canDelegateRole,
  canGrant,
  houseTheme,
  type Member,
  type Role,
  type RoleDef,
} from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { lazyScreen } from '../lib/lazy-screen';
import { owedLine } from '../lib/loans';
import { forgetHouse, me, navigate, toast } from '../lib/store';
import { ensurePerson } from '../world/people';
import { ConfirmButton, Icon, Modal, OffMark, Portrait, useOutsideClose } from './common';
import { FightSettings } from './Fight';
import { ExpandRow, GoRow, SettingsGroup } from './HouseRows';
import { useHouseDay, WornBadge } from './Journal';
import type { RolesDraft } from './RolesPanel';
import { ThemePicker } from './ThemePicker';
import '../styles/members.css';

const GithubHouse = lazyOf(() => import('./GithubRooms').then((m) => m.GithubHouse));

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
  const text = `มาเจอกันที่บ้าน ${houseName} ในตั้งวง ลิงก์เข้าบ้านใช้ได้ ${days} วัน ${url}`;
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
        <p class="fine">ลิงก์หมดอายุตามเวลาที่เลือก และเมื่อเชิญใครออกจากบ้าน ลิงก์ชวนที่สร้างไว้ก่อนหน้านั้นจะใช้ไม่ได้ทุกลิงก์</p>
      </div>
    </Modal>
  );
}

const OWNER_COLOR = '#e5a93b';
const AiReadSwitch = lazyScreen(
  'การเข้าถึงของ AI',
  async () => (await import('./AiReadSwitch')).AiReadSwitch,
  undefined,
  'panel',
);
const RolesTab = lazyScreen('บทบาท', () => import('./RolesPanel').then((m) => m.RolesTab), undefined, 'panel');
const CoOwner = lazyScreen('สิทธิ์เจ้าของร่วม', () => import('./CoOwner').then((m) => m.CoOwner), undefined, 'panel');
const SecurityLog = lazyScreen('ประวัติความปลอดภัย', () => import('./SecurityLog').then((m) => m.SecurityLog));

type Tab = 'members' | 'roles' | 'settings';

// A role name is free text, never a system badge.
export const roleName = (r: RoleDef) =>
  r.name === 'เจ้าของร่วม' || r.name === 'เจ้าของบ้าน' ? `บทบาท · ${r.name}` : r.name;

/** Match SpaceDO.mayActOn in both the map and the member list. */
export function mayManageMember(house: HouseSession, uid: string) {
  const theirs = house.permsOf(uid);
  return !theirs.has('kick') && !theirs.has('assign') && canGrant(house.permsOf(house.uid), { perms: [...theirs] });
}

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
  /** Call them (in the house or away), or write to them. */
  onCall?: (uid: string, name: string) => void;
  onChat?: (uid: string) => void;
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
  const [search, setSearch] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [manage, setManage] = useState<string | null>(null);
  /** The offline member whose name was tapped. */
  const [picked, setPicked] = useState<Member | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    actions.current?.parentElement?.scrollIntoView?.({ block: 'nearest' });
  }, [manage]);
  const [pickFor, setPickFor] = useState<string | null>(null);
  useOutsideClose(pickFor !== null, () => setPickFor(null), '.rpick, .rchip.new');
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<RolesDraft>({ view: 'list', sel: 'owner', edits: {} });
  const [review, setReview] = useState<{ uid: string; name: string; on: boolean } | null>(null);
  const info = house.house.value;
  const owner = props.role === 'owner' && (!info || info.owner === self.uid);
  const members = props.open ? props.members : [];
  const coOwner = !owner && house.isCoOwner();
  const connected = house.status.value === 'open';
  const theme = houseTheme(info?.theme);
  const primary = (member: Member) => (info ? info.owner === member.uid : member.role === 'owner');
  const mine = house.permsOf(self.uid);
  const defs = house.roleDefs.value.filter((r) => r.id !== CO_OWNER_ROLE_ID);
  const shown: Tab = owner || (coOwner && tab === 'settings') ? tab : 'members';
  // Re-evaluate on every broadcast. A disconnected, demoted or renamed member needs a fresh review.
  const reviewing =
    review &&
    house.id === props.houseId &&
    info?.owner === self.uid &&
    props.open &&
    shown === 'members' &&
    owner &&
    connected &&
    house.role.value === 'owner' &&
    house.isCoOwner(review.uid) !== review.on &&
    members.some((m) => m.uid === review.uid && m.name === review.name && !primary(m));
  useEffect(() => {
    if (review && !reviewing) setReview(null);
  }, [review, reviewing]);
  useEffect(() => {
    if (!props.open || shown !== 'members') {
      setManage(null);
      setPickFor(null);
    }
    if (!props.open) {
      setSearch('');
      setOnlineOnly(false);
    }
  }, [props.open, shown]);
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const m of members) {
    if (seen.has(m.name)) repeated.add(m.name);
    seen.add(m.name);
  }
  const grantable = (r: RoleDef) => owner || (mine.has('assign') && canDelegateRole(mine, r, coOwner));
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
  const tabs: [Tab, string, string][] = [['members', 'สมาชิก', 'friends']];
  if (owner) tabs.push(['roles', 'บทบาท', 'shield']);
  if (owner || coOwner) tabs.push(['settings', 'ตั้งค่าบ้าน', 'gear']);
  const online = (m: Member) => m.uid === self.uid || props.online.has(m.uid);
  const query = search.trim().toLowerCase();
  const rows = members.filter((m) => {
    if (onlineOnly && !online(m)) return false;
    if (!query || m.name.toLowerCase().includes(query)) return true;
    if (primary(m) && 'เจ้าของบ้าน'.includes(query)) return true;
    if (house.isCoOwner(m.uid) && 'เจ้าของร่วม'.includes(query)) return true;
    return defs.some((r) => house.memberRoles.value[m.uid]?.includes(r.id) && r.name.toLowerCase().includes(query));
  });
  const membersDialog = (
    <Modal
      panel
      open={props.open}
      onClose={props.onClose}
      icon="friends"
      title="สมาชิกในบ้าน"
      sub={`ทั้งหมด ${members.length} คน · ออนไลน์ ${members.filter(online).length} คน`}
      size="md"
      sheet
    >
      {tabs.length > 1 && (
        <div class="tabs rl-tabs" role="tablist" aria-label="หมวดของสมาชิกในบ้าน">
          {tabs.map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              role="tab"
              tabIndex={shown === k ? 0 : -1}
              aria-selected={shown === k}
              onClick={() => setTab(k)}
            >
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </div>
      )}
      {picked && props.open && (
        <Modal open onClose={() => setPicked(null)} title={picked.name} sub="ออฟไลน์" size="sm" sheet>
          <div class="member-reach">
            <button
              type="button"
              class="btn primary"
              disabled={!connected}
              onClick={() => {
                setPicked(null);
                props.onCall?.(picked.uid, picked.name);
              }}
            >
              <Icon name="phone" />
              โทรหา (ส่งแจ้งเตือนไปที่เครื่องของเขา)
            </button>
            <button
              type="button"
              class="btn"
              onClick={() => {
                setPicked(null);
                props.onChat?.(picked.uid);
              }}
            >
              <Icon name="chat" />
              ส่งข้อความส่วนตัว
            </button>
          </div>
        </Modal>
      )}
      {shown === 'members' && (
        <>
          <div class="member-tools">
            <label>
              <Icon name="search" />
              <input
                ref={field}
                type="search"
                placeholder="ค้นหาชื่อหรือบทบาท"
                aria-label="ค้นหาชื่อหรือบทบาท"
                value={search}
                onInput={(e) => setSearch(e.currentTarget.value)}
              />
            </label>
            <button
              type="button"
              class="btn sm"
              aria-pressed={onlineOnly}
              aria-label="เฉพาะคนออนไลน์"
              onClick={() => setOnlineOnly(!onlineOnly)}
            >
              <i />
              ออนไลน์
            </button>
          </div>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Members without actions can still scroll the list with a keyboard. */}
          <ul class="members roster" aria-label="รายชื่อสมาชิก" tabIndex={0}>
            {rows.length === 0 && (
              <li class="member-empty">
                <span role="status">{members.length ? 'ไม่พบสมาชิกที่ตรงกัน' : 'กำลังโหลดสมาชิก…'}</span>
                {members.length > 0 && (
                  <button
                    type="button"
                    class="btn sm"
                    onClick={() => {
                      setSearch('');
                      setOnlineOnly(false);
                      field.current?.focus();
                    }}
                  >
                    แสดงทั้งหมด
                  </button>
                )}
              </li>
            )}
            {rows.map((m) => {
              const identity = repeated.has(m.name) ? `${m.name} รหัสสมาชิก ${m.uid}` : m.name;
              const isOwner = primary(m);
              const appointed = !isOwner && house.isCoOwner(m.uid);
              const mayAct = !isOwner && m.uid !== self.uid && (owner || mayManageMember(house, m.uid));
              const canKick = mayAct && mine.has('kick');
              const mayAssign = mayAct && (owner || mine.has('assign'));
              const held = defs.filter((r) => (house.memberRoles.value[m.uid] ?? []).includes(r.id));
              const addable = mayAssign ? defs.filter((r) => !held.some((h) => h.id === r.id) && grantable(r)) : [];
              const owed = m.uid === self.uid ? '' : owedLine(props.houseId, self.uid, m.uid);
              const canManage = canKick || (owner && mayAct);
              return (
                <li key={m.uid} class="mrow" data-online={online(m)}>
                  <Portrait pid={ensurePerson(m.uid, m.name, m.look)} />
                  <div class="member-id">
                    {props.onCall && !online(m) ? (
                      <button type="button" class="member-name" onClick={() => setPicked(m)}>
                        <bdi>{m.name}</bdi>
                      </button>
                    ) : (
                      <bdi>{m.name}</bdi>
                    )}
                    {m.uid === self.uid && <em>คุณ</em>}
                    <OffMark house={house} uid={m.uid} />
                    <span>{online(m) ? 'ออนไลน์' : 'ออฟไลน์'}</span>
                    {owed && <small>{owed}</small>}
                    {repeated.has(m.name) && (
                      <small>
                        รหัสสมาชิก <bdi>{m.uid}</bdi>
                      </small>
                    )}
                    {journal && <WornBadge badge={house.memberBadges.value[m.uid]} />}
                  </div>
                  <div class="mroles">
                    {isOwner && <RoleChip color={OWNER_COLOR} name="เจ้าของบ้าน" />}
                    {appointed && (
                      <span class="rchip static co-owner">
                        <Icon name="shield" />
                        เจ้าของร่วม
                      </span>
                    )}
                    {held.map((r) => (
                      <RoleChip
                        key={r.id}
                        color={r.color}
                        name={roleName(r)}
                        onRemove={mayAssign && grantable(r) ? () => setHeld(m.uid, r.id, false) : undefined}
                      />
                    ))}
                    {mayAssign && addable.length > 0 && (
                      <button
                        type="button"
                        class="rchip new"
                        aria-expanded={pickFor === m.uid}
                        aria-label={`เพิ่มบทบาทให้ ${identity}`}
                        onClick={() => setPickFor(pickFor === m.uid ? null : m.uid)}
                      >
                        + บทบาท
                      </button>
                    )}
                  </div>
                  <div class="member-actions">
                    {props.onCall && m.uid !== self.uid && (
                      <button
                        type="button"
                        class={`btn sm call-member${online(m) ? '' : ' primary'}`}
                        aria-label={`โทรหา ${identity}`}
                        disabled={!connected}
                        onClick={() => props.onCall?.(m.uid, m.name)}
                      >
                        <Icon name="phone" />
                      </button>
                    )}
                    {journal && m.uid !== self.uid && !thanked && connected && (
                      <ConfirmButton
                        class="btn sm journal-thank"
                        icon="heart"
                        label="ขอบคุณ"
                        aria={`ขอบคุณ ${identity}`}
                        confirm="ยืนยันส่งคำขอบคุณ"
                        onConfirm={() => house.send({ t: 'journal.thank', to: m.uid })}
                      />
                    )}
                    {canManage && (
                      <button
                        type="button"
                        class="btn sm manage-member"
                        aria-expanded={manage === m.uid}
                        aria-label={`จัดการสมาชิก ${identity}`}
                        onClick={() => setManage(manage === m.uid ? null : m.uid)}
                      >
                        <span>จัดการ</span>
                        <Icon name="more" />
                      </button>
                    )}
                  </div>
                  {pickFor === m.uid && addable.length > 0 && (
                    <div class="rpick" role="menu" aria-label={`บทบาทที่ติดให้ ${identity} ได้`}>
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
                          {roleName(r)}
                        </button>
                      ))}
                    </div>
                  )}
                  {manage === m.uid && canManage && (
                    <div ref={actions} class="member-manage">
                      {owner && mayAct && (
                        <div>
                          <p>เจ้าของร่วมช่วยดูแลบ้านได้ คุณยังเป็นเจ้าของ</p>
                          <button
                            type="button"
                            class="btn sm"
                            disabled={!connected}
                            aria-haspopup="dialog"
                            onClick={() => setReview({ uid: m.uid, name: m.name, on: !appointed })}
                          >
                            {appointed ? 'ถอดเจ้าของร่วม' : 'ตั้งเจ้าของร่วม'}
                          </button>
                        </div>
                      )}
                      {owner && mayAct && (
                        <div>
                          <p>
                            เมื่อโอนบ้าน เจ้าของร่วมทุกคนจะเสียสิทธิ์เจ้าของร่วม เจ้าของใหม่เข้าถึงทุกโครงการ
                            ระบบจะลบสิทธิ์ทีมและบันทึกเวลาของคุณทุกห้อง
                          </p>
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
                        </div>
                      )}
                      {canKick && (
                        <div>
                          <p>
                            สมาชิกจะออกทันที และลิงก์ชวนที่สร้างไว้ก่อนหน้านี้จะใช้ไม่ได้ทุกลิงก์ ระบบจะลบบันทึกเวลาทุกห้องของคนนี้
                            รวมถึงเวลาที่อนุมัติแล้ว ยอดต้นทุนจึงเปลี่ยนไป
                          </p>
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
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {journal && (
            <div class="journal-members">
              <button type="button" class="btn sm" onClick={props.onJournal}>
                <Icon name="star" />
                สมุดประจำบ้านของฉัน
              </button>
              <span aria-live="polite">{thanked ? 'ส่งคำขอบคุณแล้ววันนี้' : 'ขอบคุณได้วันละ 1 คน ผู้รับจะไม่เห็นชื่อคุณ'}</span>
            </div>
          )}
        </>
      )}
      {shown === 'roles' && <RolesTab house={house} ownerColor={OWNER_COLOR} draft={draft} setDraft={setDraft} />}
      {shown === 'settings' && (
        <div class="rl-settings">
          <ThemePicker current={theme} houseId={props.houseId} online={connected} />
          {owner && (
            <div class="hs-gh">
              <GithubHouse house={house} houseId={props.houseId} />
            </div>
          )}
          <AiReadSwitch on={!!info?.aiRead} houseId={props.houseId} online={connected} />
          <FightSettings rules={info?.fight} houseId={props.houseId} online={connected} />
          {owner && (
            <>
              <SettingsGroup title="เจ้าของบ้าน">
                <GoRow
                  icon="invite"
                  name="โอนบ้านให้คนอื่น"
                  note="ไปเลือกคนที่แท็บสมาชิก กดจัดการ แล้วเลือกให้เป็นเจ้าของ"
                  onClick={() => setTab('members')}
                />
                <ExpandRow
                  key={props.houseId}
                  icon="shield"
                  label={
                    <>
                      <b>ประวัติความปลอดภัย</b>
                      <small>ใครเปลี่ยนบทบาทหรือสมาชิก ใน 30 วัน</small>
                    </>
                  }
                >
                  <SecurityLog houseId={props.houseId} members={props.members} roles={defs} />
                </ExpandRow>
              </SettingsGroup>
              <SettingsGroup title="ลบบ้าน">
                <ExpandRow
                  icon="trash"
                  danger
                  label={
                    <>
                      <b>ลบบ้านถาวร</b>
                      <small>ลบทุกอย่างในบ้าน กู้คืนไม่ได้</small>
                    </>
                  }
                >
                  <form class="hs-del" onSubmit={removeHouse}>
                    <p>ทุกคนจะออกจากบ้านทันที สมาชิก แชท ข้อความส่วนตัว บอร์ด นัด โต๊ะ ชิป และไฟล์ทั้งหมดจะถูกลบ</p>
                    <label>
                      <span>
                        พิมพ์ชื่อบ้าน <b>{props.houseName}</b> เพื่อยืนยัน
                      </span>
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
                </ExpandRow>
              </SettingsGroup>
            </>
          )}
        </div>
      )}
    </Modal>
  );
  return (
    <>
      {membersDialog}
      {reviewing && review && (
        <Modal
          open
          title={review.on ? 'ตั้งเจ้าของร่วม' : 'ถอดเจ้าของร่วม'}
          icon="shield"
          size="sm"
          sheet
          onClose={() => setReview(null)}
        >
          <CoOwner
            key={review.uid}
            house={house}
            {...review}
            close={() => setReview((current) => (current === review ? null : current))}
          />
        </Modal>
      )}
    </>
  );
}
