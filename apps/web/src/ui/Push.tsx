import { PUSH_MUTE } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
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
import { Icon } from './common';

type Tone = 'accent' | 'lav' | 'leaf' | 'sun' | 'plain';
/** The bell list's tile colours. */
const TONE = { accent: 'sky', lav: 'lav', leaf: 'mint', sun: 'peach', plain: 'plain' } as const;
type Choice = readonly [bit: number, icon: string, tone: Tone, label: string, hint: string];
/** The choices in groups: same bits as ever, only the look changed. */
const groups: readonly (readonly [title: string, rows: readonly Choice[]])[] = [
  [
    'คนคุยกับฉัน',
    [
      [PUSH_MUTE.direct, 'chat', 'accent', 'ข้อความส่วนตัว', 'แชท 1 ต่อ 1 และแชทกลุ่ม'],
      [PUSH_MUTE.activity, 'at', 'accent', 'ตอบกลับและกล่าวถึง', 'มีคน @ ถึงคุณ หรือตอบในเธรดที่คุณติดตาม'],
    ],
  ],
  [
    'ห้องแชทและบอร์ด',
    [
      [PUSH_MUTE.rooms, 'list', 'lav', 'ข้อความในห้องแชท', 'ทุกห้องที่ไม่ได้ปิดเสียง ตั้งรายห้องได้ที่กระดิ่งหัวแชท'],
      [PUSH_MUTE.notes, 'note', 'lav', 'ความคิดเห็นในโน้ตของฉัน', 'มีคนแสดงความคิดเห็นหรือตอบความคิดเห็นของคุณ'],
    ],
  ],
  [
    'นัดและกิจกรรม',
    [
      [PUSH_MUTE.events, 'calendar', 'leaf', 'นัดวง', 'เตือนก่อนเริ่ม และมีคนชวน'],
      [PUSH_MUTE.daily, 'clock', 'leaf', 'Daily standup', 'ถึงเวลาเริ่มรอบของทีม'],
      [PUSH_MUTE.loans, 'coin', 'sun', 'ยืมชิป', 'มีคนขอยืมหรือคืนชิป'],
    ],
  ],
  ['ความเป็นส่วนตัว', [[PUSH_MUTE.preview, 'eye', 'plain', 'แสดงข้อความในแจ้งเตือน', 'ปิดแล้วจะขึ้นแค่ "มีการแจ้งเตือนใหม่"']]],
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
    <div class="pushsw">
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
          {asked &&
            groups.map(([title, rows]) => (
              <SettingGroup key={title} title={title}>
                {rows.map(([bit, icon, tone, label, hint]) => (
                  <SettingRow
                    key={bit}
                    icon={icon}
                    tone={tone}
                    label={label}
                    hint={hint}
                    checked={!(muted & bit)}
                    disabled={busy}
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
                ? 'บน iPhone/iPad ต้องเพิ่มตั้งวงลงหน้าจอโฮมก่อน (ปุ่มแชร์ → เพิ่มไปยังหน้าจอโฮม) แล้วเปิดจากไอคอนนั้น แจ้งเตือนข้อความจึงจะมาตอนปิดแอปได้ ใช้ได้ตั้งแต่ iOS 16.4 ส่วน Android (Chrome) ได้รับแจ้งเตือนแม้ปิดแท็บ'
                : support === 'blocked'
                  ? 'เบราว์เซอร์บล็อกการแจ้งเตือนของเว็บนี้อยู่ เปิดได้ที่การตั้งค่าเว็บไซต์ (ไอคอนข้างช่องที่อยู่เว็บ)'
                  : 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ (เช่น หน้าต่างส่วนตัวของ Firefox) ลองเปิดตั้งวงในเบราว์เซอร์ปกติ'}
            </small>
          </span>
        </div>
      )}
    </div>
  );
}
