import { PUSH_MUTE } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { errorText } from '../lib/api';
import {
  BRAVE_HOW,
  isBrave,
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
import { Icon } from './common';

type Tone = 'accent' | 'lav' | 'leaf' | 'sun' | 'plain';
/** The bell list's tile colours. */
const TONE = { accent: 'sky', lav: 'lav', leaf: 'mint', sun: 'peach', plain: 'plain' } as const;
type Choice = readonly [bit: number, icon: string, tone: Tone, label: string, hint: string];
/** The choices in groups: same bits as ever, only the look changed. */
const groups: readonly (readonly [title: string, rows: readonly Choice[]])[] = [
  [
    'สายและการเรียก',
    [
      [PUSH_MUTE.calls, 'phone', 'sun', 'เรียกและโทรหาฉัน', 'เมื่อมีคนโทรหา เรียก หรือเคาะประตู แม้แท็บอยู่ข้างหลัง'],
      [PUSH_MUTE.invites, 'invite', 'sun', 'ชวนเล่นเกมและชวนเข้าวง', 'เมื่อมีคนชวนเล่นเกมหรือชวนคุยกลุ่ม แม้แท็บอยู่ข้างหลัง'],
    ],
  ],
  [
    'ข้อความถึงฉัน',
    [
      [PUSH_MUTE.direct, 'chat', 'accent', 'ข้อความส่วนตัว', 'แชทตัวต่อตัวและกลุ่มส่วนตัว'],
      [PUSH_MUTE.activity, 'at', 'accent', 'ตอบกลับและกล่าวถึง', 'เมื่อมีคน @ ถึงคุณหรือตอบเธรดที่ติดตาม'],
    ],
  ],
  [
    'ห้องแชทและบอร์ด',
    [
      [PUSH_MUTE.rooms, 'list', 'lav', 'ข้อความในห้องแชท', 'ทุกห้องที่ไม่ปิดเสียง ตั้งค่าแยกที่กระดิ่งด้านบนของแชท'],
      [PUSH_MUTE.notes, 'note', 'lav', 'ความคิดเห็นในโน้ตของฉัน', 'เมื่อมีคนแสดงความเห็นหรือตอบความเห็นของคุณ'],
    ],
  ],
  [
    'นัดและกิจกรรม',
    [
      [PUSH_MUTE.events, 'calendar', 'leaf', 'นัดวง', 'เมื่อมีคนชวนและก่อนเริ่มนัด'],
      [PUSH_MUTE.daily, 'clock', 'leaf', 'Daily standup', 'ถึงเวลาเริ่มรอบของทีม'],
      [PUSH_MUTE.loans, 'coin', 'sun', 'ยืมชิป', 'มีคนขอยืมหรือคืนชิป'],
    ],
  ],
  [
    'ความเป็นส่วนตัว',
    [[PUSH_MUTE.preview, 'eye', 'plain', 'แสดงข้อความในแจ้งเตือน', 'ปิดแล้วจะแสดงแค่ “มีการแจ้งเตือนใหม่” (ชื่อคนโทรก็ซ่อนด้วย)']],
  ],
];

/** One row of a settings card: icon, bold label, a one-line hint and the switch. */
export function SettingRow(props: {
  icon: string;
  tone?: Tone;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label class="nsrow">
      <span class={`bp-ic t-${TONE[props.tone ?? 'plain']}`}>
        <Icon name={props.icon} />
      </span>
      <span class="bp-t">
        <b>{props.label}</b>
        <small>{props.hint}</small>
      </span>
      <input
        type="checkbox"
        class="tg"
        aria-label={props.label}
        disabled={props.disabled}
        checked={props.checked}
        onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)}
      />
    </label>
  );
}

/** A titled card of rows. */
export function SettingGroup(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="nsgrp">
      <h6>{props.title}</h6>
      <div class="nscard">{props.children}</div>
    </section>
  );
}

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
    <div class={`pushsw${support !== 'ok' || !asked ? ' off' : ''}`}>
      {support === 'ok' ? (
        <>
          <div class="nshero">
            <span class="bp-ic t-mint">
              <Icon name="bell" />
            </span>
            <span class="bp-t">
              <b>แจ้งเตือนบนเครื่องนี้</b>
              <small>เด้งขึ้นแม้ไม่ได้เปิดบ้าน · บ้านนี้เท่านั้น</small>
            </span>
            <input
              type="checkbox"
              class="tg big"
              aria-label="แจ้งเตือนบนเครื่องนี้"
              disabled={busy}
              checked={asked}
              onChange={(e) => toggle((e.target as HTMLInputElement).checked)}
            />
          </div>
          {isBrave() && !asked && <p class="nsnote">ใช้ Brave: ถ้าเปิดแล้วขึ้นว่ารับแจ้งเตือนไม่ได้ {BRAVE_HOW}</p>}
        </>
      ) : (
        <div class="nshero warn">
          <span class="bp-ic t-mint">
            <Icon name="bell" />
          </span>
          <span class="bp-t">
            <b>แจ้งเตือนบนเครื่องนี้</b>
            <small>
              {support === 'ios'
                ? 'iPhone และ iPad ตั้งแต่ iOS 16.4 ต้องเพิ่มตั้งวงลงหน้าจอโฮมก่อน กดแชร์ → เพิ่มไปยังหน้าจอโฮม แล้วเปิดจากไอคอนนั้นเพื่อรับแจ้งเตือนแม้ปิดแอป'
                : support === 'blocked'
                  ? 'เบราว์เซอร์บล็อกการแจ้งเตือน กดไอคอนข้างที่อยู่เว็บแล้วอนุญาตการแจ้งเตือน'
                  : 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ ลองเปิดตั้งวงในหน้าต่างปกติหรือเบราว์เซอร์อื่น'}
            </small>
          </span>
        </div>
      )}
      {/* every choice is always there; they work once this device can be notified */}
      {support === 'ok' && !asked && <p class="nsnote">เปิดแจ้งเตือนบนเครื่องนี้ก่อน แล้วเลือกชนิดที่ต้องการได้</p>}
      {support !== 'ok' && <p class="nsnote">ตัวเลือกด้านล่างใช้ได้หลังเครื่องนี้รับแจ้งเตือนได้</p>}
      {groups.map(([title, rows]) => (
        <SettingGroup key={title} title={title}>
          {rows.map(([bit, icon, tone, label, hint]) => (
            <SettingRow
              key={bit}
              icon={icon}
              tone={tone}
              label={label}
              hint={hint}
              checked={!(muted & bit)}
              disabled={busy || support !== 'ok' || !asked}
              onChange={(enabled) => change(bit, enabled)}
            />
          ))}
        </SettingGroup>
      ))}
      {asked && (
        <button
          type="button"
          class="btn sm nstest"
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
    </div>
  );
}
