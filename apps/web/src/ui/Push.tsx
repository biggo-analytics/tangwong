import { useEffect, useState } from 'preact/hooks';
import { errorText } from '../lib/api';
import {
  PushError,
  pushAsked,
  pushInfo,
  pushSupport,
  refreshPush,
  testPush,
  turnOffPush,
  turnOnPush,
} from '../lib/push';
import { toast } from '../lib/store';
import { Toggle } from './common';

const say = (e: unknown) => toast(e instanceof PushError ? e.message : errorText(e), 4000);

/** Opening the house: a browser that turned notifications on here hands the house its subscription again. */
export function usePushRefresh(house: string) {
  useEffect(() => {
    refreshPush(house).catch(() => undefined);
  }, [house]);
}

/**
 * The bell popover's switch: notify this browser about this house while I am not in it (Web Push, ADR 0019).
 * Hidden when the server has no push key. Says plainly when this browser cannot do it.
 */
export function PushSwitch({ house }: { house: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [asked, setAsked] = useState(() => pushAsked(house));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    pushInfo(house).then((i) => live && setOn(i.on));
    return () => {
      live = false;
    };
  }, [house]);
  if (!on) return null;
  const support = pushSupport();
  const toggle = (want: boolean) => {
    if (busy) return;
    // the switch moves at once and goes back if it did not work
    setBusy(true);
    setAsked(want);
    (want ? turnOnPush(house) : turnOffPush(house))
      .then(() => toast(want ? 'เปิดแจ้งเตือนในเครื่องนี้แล้ว' : 'ปิดแจ้งเตือนในเครื่องนี้แล้ว'))
      .catch((e) => {
        setAsked(pushAsked(house));
        say(e);
      })
      .finally(() => setBusy(false));
  };
  return (
    <div class="pushsw">
      {support === 'ok' ? (
        <>
          <Toggle label="แจ้งเตือนตอนไม่ได้เปิดบ้าน" checked={asked} disabled={busy} onChange={toggle} />
          <p class="fine">นัดวง Daily standup ข้อความส่วนตัว คนที่ตอบหรือกล่าวถึงคุณ และเรื่องยืมชิป เฉพาะบ้านนี้ ในเครื่องนี้</p>
          {asked && (
            <button
              type="button"
              class="btn sm"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                testPush(house)
                  .then(() => toast('ส่งแล้ว ดูแจ้งเตือนของเครื่องนี้'))
                  .catch(say)
                  .finally(() => setBusy(false));
              }}
            >
              ส่งทดสอบ
            </button>
          )}
        </>
      ) : (
        <p class="fine">
          แจ้งเตือนตอนไม่ได้เปิดบ้าน:{' '}
          {support === 'ios'
            ? 'บน iPhone/iPad ต้องเพิ่มตั้งวงลงหน้าจอโฮมก่อน (ปุ่มแชร์ → เพิ่มไปยังหน้าจอโฮม) แล้วเปิดจากไอคอนนั้น ใช้ได้ตั้งแต่ iOS 16.4'
            : support === 'blocked'
              ? 'เบราว์เซอร์บล็อกการแจ้งเตือนของเว็บนี้อยู่ เปิดได้ที่การตั้งค่าเว็บไซต์ (ไอคอนข้างช่องที่อยู่เว็บ)'
              : 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ (เช่น หน้าต่างส่วนตัวของ Firefox) ลองเปิดตั้งวงในเบราว์เซอร์ปกติ'}
        </p>
      )}
    </div>
  );
}
