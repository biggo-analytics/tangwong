import { PUSH_MUTE } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { errorText } from '../lib/api';
import {
  PushError,
  pushAsked,
  pushInfo,
  pushMuted,
  pushSupport,
  refreshPush,
  setPushMuted,
  testPush,
  turnOffPush,
  turnOnPush,
} from '../lib/push';
import { toast } from '../lib/store';
import { Toggle } from './common';

const choices = [
  [PUSH_MUTE.direct, 'ข้อความส่วนตัว'],
  [PUSH_MUTE.activity, 'ตอบกลับและกล่าวถึง'],
  [PUSH_MUTE.rooms, 'แจ้งเตือนข้อความในห้องบนมือถือ'],
  [PUSH_MUTE.notes, 'ความคิดเห็นในโน้ตบนบอร์ด'],
  [PUSH_MUTE.events, 'นัดวง'],
  [PUSH_MUTE.daily, 'Daily standup'],
  [PUSH_MUTE.loans, 'ยืมชิป'],
  [PUSH_MUTE.preview, 'แสดงข้อความในแจ้งเตือน (ปิดเพื่อซ่อนข้อความ)'],
] as const;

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
export function PushSwitch({ house, open }: { house: string; open?: boolean }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [asked, setAsked] = useState(() => pushAsked(house));
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(() => pushMuted(house));
  const change = (bit: number, enabled: boolean) => {
    if (busy) return;
    const next = enabled ? muted & ~bit : muted | bit;
    setBusy(true);
    setPushMuted(house, next)
      .then(() => setMuted(next))
      .catch(say)
      .finally(() => setBusy(false));
  };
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
          <p class="fine">
            นัดวง Daily standup ข้อความส่วนตัว ข้อความในห้อง คนที่ตอบหรือกล่าวถึงคุณ และเรื่องยืมชิป เฉพาะบ้านนี้ ในเครื่องนี้
            ห้องที่ปิดเสียงไว้จะไม่แจ้งเตือน
          </p>
          {asked && (
            <details style={{ width: '100%' }} open={open}>
              <summary>เลือกการแจ้งเตือน</summary>
              {choices.map(([bit, label]) => (
                <Toggle
                  key={bit}
                  label={label}
                  checked={!(muted & bit)}
                  disabled={busy}
                  onChange={(enabled) => change(bit, enabled)}
                />
              ))}
            </details>
          )}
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
            ? 'บน iPhone/iPad ต้องเพิ่มตั้งวงลงหน้าจอโฮมก่อน (ปุ่มแชร์ → เพิ่มไปยังหน้าจอโฮม) แล้วเปิดจากไอคอนนั้น แจ้งเตือนข้อความจึงจะมาตอนปิดแอปได้ ใช้ได้ตั้งแต่ iOS 16.4 ส่วน Android (Chrome) ได้รับแจ้งเตือนแม้ปิดแท็บ'
            : support === 'blocked'
              ? 'เบราว์เซอร์บล็อกการแจ้งเตือนของเว็บนี้อยู่ เปิดได้ที่การตั้งค่าเว็บไซต์ (ไอคอนข้างช่องที่อยู่เว็บ)'
              : 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ (เช่น หน้าต่างส่วนตัวของ Firefox) ลองเปิดตั้งวงในเบราว์เซอร์ปกติ'}
        </p>
      )}
    </div>
  );
}
