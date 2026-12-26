import { useSignal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';

export function CoOwner({
  house,
  uid,
  name,
  on,
  close,
}: {
  house: HouseSession;
  uid: string;
  name: string;
  on: boolean;
  close: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const pending = useSignal(false);
  const submit = async () => {
    if (
      pending.value ||
      (on && !checked) ||
      house.status.value !== 'open' ||
      house.role.value !== 'owner' ||
      house.house.value?.owner !== house.uid ||
      house.isCoOwner(uid) === on
    )
      return;
    pending.value = true;
    setError('');
    try {
      const result = await api.setCoOwner(house.id, uid, on);
      if (result.ok !== true) throw new Error('ยังยืนยันผลไม่ได้ ตรวจสิทธิ์ที่รายชื่อสมาชิก');
      toast(on ? 'ตั้งเจ้าของร่วมแล้ว' : 'ถอดสิทธิ์เจ้าของร่วมแล้ว');
      close();
    } catch (e) {
      setError(errorText(e));
    } finally {
      pending.value = false;
    }
  };

  return (
    <div class="invite" style={{ overflowWrap: 'anywhere' }}>
      <div>
        <h3>
          <bdi>{name}</bdi>
        </h3>
        <p class="fine">
          รหัสสมาชิก <bdi>{uid}</bdi>
        </p>
      </div>
      {on ? (
        <>
          <p>คุณยังเป็นเจ้าของบ้าน เจ้าของร่วมเปลี่ยนธีมและเทศกาล เปิดหรือปิดสิทธิ์อ่านของ AI และดูประวัติการใช้ AI ได้ทันที</p>
          <p>เจ้าของร่วมแต่งบ้าน สร้างและปรับห้อง จัดวงเกม และดูแลโต๊ะทำงานได้ มอบหรือถอนบทบาทได้เฉพาะที่มีสิทธิ์ใน 4 ด้านนี้</p>
          <p>
            <strong>เชิญสมาชิกออกและปลดล็อกห้องประชุมจากนอกห้องได้</strong> การเชิญออกจะลบบันทึกเวลาของสมาชิกคนนั้นทุกห้อง
          </p>
          <p>สมาชิกยังมีบทบาทเดิม ไม่ได้สิทธิ์เพิ่มในการอ่านแชทลับ จัดการแพ็กเกจ สร้างบทบาท ตั้งเจ้าของร่วม โอนหรือลบบ้าน</p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
            <input
              type="checkbox"
              checked={checked}
              disabled={pending.value}
              onChange={(e) => setChecked(e.currentTarget.checked)}
            />
            ตรวจสอบสมาชิกและขอบเขตสิทธิ์แล้ว
          </label>
        </>
      ) : (
        <p>สิทธิ์เจ้าของร่วมจะสิ้นสุดทันที สมาชิกยังอยู่ในบ้านและใช้สิทธิ์อื่นได้</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div class="row">
        <button type="button" class="btn" disabled={pending.value} onClick={close}>
          ยกเลิก
        </button>
        <button
          type="button"
          class={on ? 'btn primary' : 'btn stop'}
          disabled={pending.value || (on && !checked)}
          onClick={submit}
        >
          {pending.value ? 'กำลังบันทึก…' : on ? 'ยืนยันแต่งตั้ง' : 'ยืนยันถอดสิทธิ์'}
        </button>
      </div>
    </div>
  );
}
