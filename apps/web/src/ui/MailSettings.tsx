import {
  MAIL_ADDRESS_MAX,
  MAIL_CODE_LENGTH,
  MAIL_TOPIC_TEXT,
  MAIL_TOPICS,
  type MailChoice,
  type MailTopic,
  type MailSettings as Settings,
} from '@tangwong/protocol/mail';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, errorText, req } from '../lib/api';
import { t } from '../lib/i18n';
import { toast } from '../lib/store';
import { ConfirmButton, Icon } from './common';
import { SettingGroup, SettingRow } from './SettingGroup';
import '../styles/mail-settings.css';

const LOOK: Record<MailTopic, [icon: string, tone: 'accent' | 'lav' | 'leaf' | 'sun', name: string, hint: string]> = {
  leave: ['calendar', 'accent', 'Leave', 'Requests that wait for you, answers to yours, and work left with you'],
  calendar: [
    'clock',
    'accent',
    'Appointments',
    'Invitations, changes, and your day in the morning if you asked for it',
  ],
  house: ['key', 'leaf', 'Houses and rights', 'When you become an owner, are removed, or a house is deleted'],
  report: ['help', 'sun', 'Your reports', 'When the team answers or closes a report of yours'],
};

const WRONG: Record<string, () => string> = {
  bad_address: () => t('อีเมลไม่ถูกต้อง ตรวจอีกครั้ง', 'Check the address.'),
  mail_address: () => t('ส่งไปที่อีเมลนี้ไม่ได้ ลองอีเมลอื่น', 'This address does not accept mail. Try another one.'),
  mail_wait: () => t('เพิ่งส่งรหัสไป รอสักครู่แล้วขอใหม่', 'A code was just sent. Wait a moment, then ask again.'),
  mail_many: () => t('วันนี้ส่งครบแล้ว ลองใหม่พรุ่งนี้', 'That was enough for today. Try again tomorrow.'),
  mail_failed: () => t('ส่งอีเมลไม่สำเร็จ ลองใหม่ภายหลัง', 'The mail could not be sent. Try again later.'),
  bad_code: () => t(`รหัสมีตัวเลข ${MAIL_CODE_LENGTH} หลัก`, `The code has ${MAIL_CODE_LENGTH} digits.`),
  mail_code_wrong: () => t('รหัสไม่ถูกต้อง', 'That is not the code.'),
  mail_code_old: () => t('รหัสนี้ใช้ไม่ได้แล้ว ขอรหัสใหม่', 'This code no longer works. Ask for a new one.'),
};
const say = (e: unknown) => (e instanceof ApiError && WRONG[e.code]?.()) || errorText(e);

/**
 * Notices by e-mail (ADR 0055): give an address, confirm it with the code that was sent there, choose what about. The
 * same for every house, so it is in "My account" and in the settings of the bell. Where the site sends no mail there is
 * nothing to see, except an address from before that can be removed.
 */
export function MailSettings({ house }: { house?: string }) {
  const [st, setSt] = useState<Settings | null>(null);
  const [typed, setTyped] = useState('');
  const [code, setCode] = useState('');
  const [other, setOther] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let live = true;
    req<Settings>('GET', '/api/me/email')
      .then((mine) => {
        if (!live) return;
        setSt(mine);
        setTyped(mine.suggest ?? '');
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const again = st?.pending?.again ?? 0;
  useEffect(() => {
    if (again <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [again]);
  if (!st || (!st.on && !st.address)) return null;

  const call = async (path: string, body: object, then?: (mine: Settings) => void) => {
    if (busy) return;
    setBusy(true);
    setWrong('');
    try {
      const mine = await req<Settings>('POST', `/api/me/email${path}`, body);
      setSt(mine);
      setNow(Date.now());
      then?.(mine);
    } catch (e) {
      setWrong(say(e));
    } finally {
      setBusy(false);
    }
  };
  const ask = (address: string) =>
    call('', { address }, () => {
      setOther(false);
      setCode('');
    });
  const choose = (choice: MailChoice) => call('/topics', choice);
  const wait = Math.ceil((again - now) / 1000);
  const waiting = st.on && st.pending && !other;
  const asking = st.on && !waiting && (!st.address || other);

  return (
    <SettingGroup title={t('แจ้งเตือนทางอีเมล', 'Notices by e-mail')}>
      {waiting && (
        <form
          class="mailset-form"
          onSubmit={(e) => {
            e.preventDefault();
            void call('/confirm', { code: code.trim() }, () => {
              setCode('');
              toast(t('ยืนยันอีเมลแล้ว', 'Address confirmed'));
            });
          }}
        >
          <label class="field">
            <b>{t('ใส่รหัสจากอีเมล', 'Enter the code from the mail')}</b>
            <small>
              {t(
                `ส่งไปที่ ${st.pending!.address} แล้ว ใช้ได้ 15 นาที ถ้าไม่เห็น ลองดูในกล่องสแปม`,
                `Sent to ${st.pending!.address}. It works for 15 minutes. Not there? Look in the spam folder.`,
              )}
            </small>
            <input
              class="mailset-code"
              value={code}
              inputMode="numeric"
              autocomplete="one-time-code"
              maxLength={MAIL_CODE_LENGTH}
              required
              onInput={(e) => setCode(e.currentTarget.value.replace(/\D/g, ''))}
            />
          </label>
          <div class="mailset-act">
            <button type="submit" class="btn sm primary" disabled={busy || code.length !== MAIL_CODE_LENGTH}>
              {t('ยืนยัน', 'Confirm')}
            </button>
            <button type="button" class="btn sm" disabled={busy || wait > 0} onClick={() => ask(st.pending!.address)}>
              {wait > 0 ? t(`ส่งใหม่ได้ใน ${wait} วินาที`, `Send again in ${wait} s`) : t('ส่งรหัสใหม่', 'Send again')}
            </button>
            <button
              type="button"
              class="btn sm"
              disabled={busy}
              onClick={() => {
                setWrong('');
                setTyped('');
                setOther(true);
              }}
            >
              {t('ใช้อีเมลอื่น', 'Another address')}
            </button>
          </div>
        </form>
      )}
      {asking && (
        <form
          class="mailset-form"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(typed.trim());
          }}
        >
          <label class="field">
            <b>{t('อีเมลที่จะรับแจ้งเตือน', 'Where to send notices')}</b>
            <small>
              {t('เราจะส่งรหัสไปให้ยืนยันก่อน คนอื่นไม่เห็นอีเมลนี้', 'We send a code there first. Nobody else sees the address.')}
            </small>
            <input
              type="email"
              autocomplete="email"
              maxLength={MAIL_ADDRESS_MAX}
              required
              value={typed}
              onInput={(e) => setTyped(e.currentTarget.value)}
            />
          </label>
          <div class="mailset-act">
            <button type="submit" class="btn sm primary" disabled={busy || !typed.trim()}>
              {t('ส่งรหัส', 'Send the code')}
            </button>
            {other && (
              <button type="button" class="btn sm" onClick={() => setOther(false)}>
                {t('ยกเลิก', 'Cancel')}
              </button>
            )}
          </div>
        </form>
      )}
      {wrong && (
        <p class="mailset-wrong" role="alert">
          {wrong}
        </p>
      )}
      {st.address && (
        <div class="nsrow mailset-mine">
          <span class={`bp-ic t-${st.trouble ? 'peach' : 'mint'}`}>
            <Icon name="at" />
          </span>
          <span class="bp-t">
            <b dir="ltr">
              {st.address.slice(0, st.address.lastIndexOf('@'))}
              <wbr />
              {st.address.slice(st.address.lastIndexOf('@'))}
            </b>
            <small>
              {!st.on
                ? t('ตอนนี้เว็บหยุดส่งอีเมลทั้งหมด', 'This site sends no mail at the moment.')
                : st.trouble
                  ? t(
                      'อีเมลนี้รับไม่ได้ จึงหยุดส่งไว้ก่อน ยืนยันใหม่หรือเปลี่ยนอีเมล',
                      'Mail to it came back, so nothing is sent now. Confirm it again or change it.',
                    )
                  : t('ยืนยันแล้ว เห็นได้แค่คุณ', 'Confirmed. Only you see it.')}
            </small>
          </span>
        </div>
      )}
      {st.address && !waiting && !other && (
        <div class="mailset-act mailset-own">
          {st.on && (
            <>
              {st.trouble ? (
                <button type="button" class="btn sm primary" disabled={busy} onClick={() => ask(st.address!)}>
                  {t('ยืนยันใหม่', 'Confirm again')}
                </button>
              ) : (
                <button
                  type="button"
                  class="btn sm"
                  disabled={busy}
                  onClick={() => call('/test', {}, () => toast(t('ส่งแล้ว ดูในกล่องจดหมาย', 'Sent. Look in your inbox.')))}
                >
                  {t('ลองส่ง', 'Send a test')}
                </button>
              )}
              <button
                type="button"
                class="btn sm"
                disabled={busy}
                onClick={() => {
                  setWrong('');
                  setTyped('');
                  setOther(true);
                }}
              >
                {t('เปลี่ยนอีเมล', 'Change')}
              </button>
            </>
          )}
          <ConfirmButton
            label={t('เอาออก', 'Remove')}
            aria={t('เอาอีเมลออก', 'Remove the address')}
            confirm={t('ยืนยันเอาออก', 'Remove it')}
            onConfirm={() => call('/remove', {}, () => setTyped(''))}
          />
        </div>
      )}
      {st.on &&
        st.address &&
        MAIL_TOPICS.map((topic) => {
          const [icon, tone, name, hint] = LOOK[topic];
          return (
            <SettingRow
              key={topic}
              icon={icon}
              tone={tone}
              label={t(MAIL_TOPIC_TEXT[topic][0], name)}
              hint={t(MAIL_TOPIC_TEXT[topic][1], hint)}
              checked={st.topics[topic]}
              disabled={busy}
              onChange={(on) => choose({ topics: { [topic]: on } })}
            />
          );
        })}
      {st.on && st.address && house && (
        <SettingRow
          icon="house"
          tone="accent"
          label={t('รับอีเมลจากบ้านนี้', 'Mail from this house')}
          hint={t('ปิดแล้วบ้านอื่นยังส่งเหมือนเดิม', 'Other houses still send when this is off')}
          checked={!st.quiet.includes(house)}
          disabled={busy}
          onChange={(on) => choose({ house: { id: house, on } })}
        />
      )}
    </SettingGroup>
  );
}
