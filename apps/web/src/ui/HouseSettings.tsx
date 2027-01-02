import { houseTheme, type Member, type RoleDef } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { lazyScreen } from '../lib/lazy-screen';
import { forgetHouse, navigate, toast } from '../lib/store';
import { AiReadSwitch } from './AiReadSwitch';
import { FightSettings } from './FightSettings';
import { ExpandRow, GoRow, SettingsGroup } from './HouseRows';
import { ThemePicker } from './ThemePicker';

const GithubHouse = lazyOf(() => import('./GithubRooms').then((m) => m.GithubHouse));
const SecurityLog = lazyScreen('ประวัติความปลอดภัย', () => import('./SecurityLog').then((m) => m.SecurityLog));

export function HouseSettings(props: {
  house: HouseSession;
  houseId: string;
  houseName: string;
  owner: boolean;
  members: Member[];
  roles: RoleDef[];
  onMembers: () => void;
}) {
  const { house, owner } = props;
  const info = house.house.value;
  const connected = house.status.value === 'open';
  const theme = houseTheme(info?.theme);
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);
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
              onClick={props.onMembers}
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
              <SecurityLog houseId={props.houseId} members={props.members} roles={props.roles} />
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
  );
}
