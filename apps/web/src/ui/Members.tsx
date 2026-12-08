import { HELPER_ROLE_ID, type Member, type Role } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { owedLine } from '../lib/loans';
import { forgetHouse, me, navigate, toast } from '../lib/store';
import { ensurePerson } from '../world/people';
import { ConfirmButton, Icon, Modal, Portrait } from './common';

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

const roleText = (house: HouseSession, m: Member) => {
  if (m.role === 'owner') return 'เจ้าของบ้าน';
  const held = house.memberRoles.value[m.uid] ?? [];
  return house.roleDefs.value.find((r) => held.includes(r.id))?.name ?? 'สมาชิก';
};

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
}) {
  const self = me.value!;
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);
  const owner = props.role === 'owner';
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
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      icon="friends"
      title="สมาชิกในบ้าน"
      sub="เจ้าของบ้านตั้งผู้ช่วยดูแลได้ ผู้ช่วยเชิญคนป่วนออกได้"
      size="md"
    >
      <ul class="members">
        {props.members.map((m) => {
          const canKick =
            m.uid !== self.uid &&
            m.role !== 'owner' &&
            props.house.can('kick') &&
            (owner || !props.house.permsOf(m.uid).has('kick'));
          const helper = (props.house.memberRoles.value[m.uid] ?? []).includes(HELPER_ROLE_ID);
          const owed = m.uid === self.uid ? '' : owedLine(props.houseId, self.uid, m.uid);
          return (
            <li key={m.uid}>
              <Portrait pid={ensurePerson(m.uid, m.name, m.look)} />
              <div class="pinfo">
                <b>
                  {m.name}
                  {m.uid === self.uid && <em>คุณ</em>}
                </b>
                <span>
                  {roleText(props.house, m)} · {props.online.has(m.uid) || m.uid === self.uid ? 'ออนไลน์' : 'ออฟไลน์'}
                  {owed && ` · ${owed}`}
                </span>
              </div>
              {props.role === 'owner' && m.role !== 'owner' && (
                <button
                  type="button"
                  class="btn sm"
                  onClick={() =>
                    void api
                      .setMemberRole(props.houseId, m.uid, HELPER_ROLE_ID, !helper)
                      .catch((e) => toast(errorText(e)))
                  }
                >
                  {helper ? 'ถอดผู้ช่วย' : 'ตั้งเป็นผู้ช่วย'}
                </button>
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
        {owner && ' · โอนบ้านให้คนอื่นแล้ว คุณจะเป็นผู้ช่วยดูแลและออกจากบ้านได้'}
      </p>
      {owner && (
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
      )}
    </Modal>
  );
}
