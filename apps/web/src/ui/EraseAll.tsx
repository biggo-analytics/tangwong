import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { forgetAnalytics } from '../lib/analytics';
import { ApiError, api, errorText } from '../lib/api';
import { syncLegacyHouses } from '../lib/my-houses';
import { endPush, pushHouses } from '../lib/push';
import { finishSignOut } from '../lib/sign-out';
import { knownHouses, me, navigate, toast } from '../lib/store';
import { ConfirmButton } from './common';

// Erasure can outlive the page if the user leaves and reopens it during a slow request.
const erasing = signal(false);

/** Only examine the full index after explicit confirmation, before the first irreversible request. */
export function EraseAll({ uid }: { uid: string }) {
  const [owner, setOwner] = useState('');
  const owned =
    owner ||
    knownHouses.value
      .filter((h) => h.role === 'owner')
      .map((h) => h.name)
      .join(', ');
  const run = async () => {
    // A sign-out in another tab can interrupt a slow series of requests. Never continue as a different user.
    const active = () => me.peek()?.uid === uid;
    if (erasing.peek() || !active()) return;
    erasing.value = true;
    try {
      await syncLegacyHouses(uid);
      let cursor: string | undefined;
      do {
        if (!active()) return;
        const page = await api.myHouses(cursor);
        if (!active()) return;
        if (page.uid !== uid) throw new ApiError(409, 'account_changed');
        const own = page.houses.find((h) => h.role === 'owner');
        if (own) {
          setOwner(own.name);
          return;
        }
        cursor = page.next ?? undefined;
      } while (cursor);
      // The Worker also checks every operation, including erased or hidden memberships.
      while (await api.eraseNextHouse(uid)) {
        if (!active()) return;
      }
      if (!active()) return;
      await api.deleteAccount(uid);
      if (!active()) return;
      // the houses dropped this browser's notifications with the rest; end the subscription itself too
      if (pushHouses().length) {
        await endPush();
        if (!active()) return;
      }
      forgetAnalytics();
      try {
        // everything the site keeps in the browser: `tw-…`, and `tk-…` of the task boards
        for (const store of [localStorage, sessionStorage])
          for (const k of Object.keys(store)) if (/^t[wk]-/.test(k)) store.removeItem(k);
      } catch {
        // storage disabled: nothing was kept there
      }
      finishSignOut(true);
      toast('ลบข้อมูลของคุณแล้ว');
      navigate('/');
    } catch (e) {
      if (active()) toast(errorText(e));
    } finally {
      erasing.value = false;
    }
  };
  return (
    <section class="px home-card erase-all" aria-labelledby="erase-all">
      <h2 id="erase-all">ลบข้อมูลของฉันทั้งหมด</h2>
      <p>คุณจะออกจากทุกบ้านที่ผูกกับบัญชีนี้ ข้อมูลที่ลบแล้วกู้คืนไม่ได้</p>
      <ul>
        <li>ลบแชทของคุณ รวมถึงแชทห้องประชุม โต๊ะเกม ข้อความส่วนตัว โน้ตบนบอร์ดและโต๊ะ นัดที่ตั้งและการตอบนัด</li>
        <li>ลบบทถอดเสียงของคุณ อัปเดตและรายการที่คุณเขียนในห้องประชุม ไฟล์ที่แชร์ รวมถึงรูปและไฟล์ที่ส่งหรือรับในข้อความส่วนตัว</li>
        <li>ลบสมุดประจำบ้าน เข็มกลัด รายชื่อของคุณในตารางลีก การแจ้งเตือน และค่าเสียงแจ้งเตือนของแต่ละห้องแชทและแชทส่วนตัว</li>
        <li>
          ลบชื่อ หน้าตาที่บันทึกไว้ รายงานปัญหา คำตอบ และรูปที่ทีมงานแนบ ยกเลิกการผูกบัญชีทั้งหมด ล้างการตั้งค่าเครื่องนี้ และเพิกถอนสิทธิ์ทุกเครื่อง
        </li>
      </ul>
      <p class="fine">
        ก่อนลบบัญชี ระบบจะตรวจว่าคุณเป็นเจ้าของบ้านใดบ้าง แล้วลบข้อมูลทีละบ้าน รวมถึงบ้านที่คุณเคยออกหรือถูกเชิญออก หากหยุดกลางทาง
        กดยืนยันอีกครั้งเพื่อทำต่อ
      </p>
      <p class="fine">ถ้าไม่เห็นบ้านเก่า ให้เปิดลิงก์เดิมหรือติดต่อผู้ให้บริการก่อนลบ เพื่อตรวจข้อมูลที่ยังไม่ผูกกับบัญชี</p>
      {owned.length > 0 ? (
        <p class="warn">คุณยังเป็นเจ้าของบ้าน {owned} โปรดเข้าไปที่ สมาชิก แล้วโอนบ้านให้สมาชิกคนอื่นหรือลบบ้านก่อน</p>
      ) : (
        <ConfirmButton
          class="btn danger"
          disabled={erasing.value}
          label={erasing.value ? 'กำลังลบ…' : 'ลบข้อมูลของฉันทั้งหมด'}
          confirm="กดอีกครั้งเพื่อลบ (ย้อนกลับไม่ได้)"
          onConfirm={() => void run()}
        />
      )}
    </section>
  );
}
