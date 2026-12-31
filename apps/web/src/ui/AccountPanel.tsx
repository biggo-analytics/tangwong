import { SIGN_IN_NAMES } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import '../styles/account-panel.css';
import { t } from '../lib/i18n';
import { ConfirmButton, Icon } from './common';
import { MailSettings } from './MailSettings';
import { linkedOn, offered, PRIVACY_NOTE, SettingGroup, useAccount } from './SignIn';

/**
 * "My account" window body, laid out like the notification settings: the profile row, then the sign-ins
 * linked to this profile and how to add or undo them, then the security group. The sign-in groups follow the card's rules.
 */
export function AccountPanel(p: { name: string; portrait: ComponentChildren; onEdit: () => void }) {
  const { p: providers, links, sure, setSure, failed, load, logoutAll, unlink, hidden } = useAccount();
  const offeredNow = offered(providers);
  const googleInvolved = offeredNow.includes('google') || !!links?.some((l) => l.provider === 'google');
  return (
    <div class="bp-set acct-panel">
      <button
        type="button"
        class="nshero"
        aria-label={`${p.name} · ${t('แก้ชื่อและหน้าตา', 'Edit name and appearance')}`}
        onClick={p.onEdit}
      >
        {p.portrait}
        <span class="bp-t">
          <b dir="auto">{p.name}</b>
          <small>{t('แก้ชื่อและหน้าตา', 'Edit name and appearance')}</small>
        </span>
        <span class="chev" aria-hidden="true">
          <Icon name="chev" />
        </span>
      </button>
      {!hidden && (
        <SettingGroup title={t('การเข้าสู่ระบบ', 'Sign-in')}>
          {failed ? (
            <button type="button" class="nsrow" onClick={load}>
              <span class="bp-ic t-sky">
                <Icon name="restart" />
              </span>
              <span class="bp-t">
                <b>{t('โหลดบัญชีที่ผูกไว้ไม่ได้ ลองอีกครั้ง', 'Could not load linked accounts. Try again.')}</b>
              </span>
            </button>
          ) : !links ? (
            <div class="nsrow" role="status">
              <span class="bp-t">{t('กำลังโหลด…', 'Loading…')}</span>
            </div>
          ) : links.length > 0 ? (
            links.map((l, i) => (
              <div class="nsrow" key={l.id}>
                <span class={`bp-ic ${l.provider === 'google' ? 't-sky' : 't-mint'}`}>
                  <Icon name={l.provider === 'google' ? 'at' : 'link'} />
                </span>
                <span class="bp-t">
                  <b>{l.label ?? t(`บัญชีที่ ${i + 1}`, `Account ${i + 1}`)}</b>
                  <small>
                    {SIGN_IN_NAMES[l.provider] ?? l.provider}
                    {l.email
                      ? ` · ${l.email}`
                      : l.provider === 'google'
                        ? ` · ${t('เข้าสู่ระบบอีกครั้งเพื่อแสดงอีเมล', 'Sign in again to see your email address.')}`
                        : ''}
                    {` · ${linkedOn(l.at)}`}
                  </small>
                </span>
                {sure === l.id ? (
                  <button type="button" class="btn sm stop" onClick={() => void unlink(l.id)}>
                    {links.length === 1
                      ? t('ยืนยัน (จะเหลือแค่เครื่องนี้)', 'Confirm (this device only)')
                      : t('ยืนยันยกเลิก', 'Confirm unlink')}
                  </button>
                ) : (
                  <button type="button" class="btn sm" onClick={() => setSure(l.id)}>
                    {t('ยกเลิกผูก', 'Unlink')}
                  </button>
                )}
              </div>
            ))
          ) : (
            <div class="nsrow">
              <span class="bp-ic t-sky">
                <Icon name="link" />
              </span>
              <span class="bp-t">
                <small>
                  {t(
                    'ตอนนี้ใช้ได้เฉพาะเครื่องนี้ ผูกบัญชีเพื่อใช้ต่อบนเครื่องอื่น',
                    'This account works on this device. Link a sign-in to use it elsewhere.',
                  )}
                </small>
              </span>
            </div>
          )}
          {offeredNow.map((k) => (
            <a class="nsrow nslink-row" key={k} href={`/api/auth/${k}/start?next=${encodeURIComponent('/')}`}>
              <span class="bp-ic t-plain">
                <Icon name="plus" />
              </span>
              <span class="bp-t">
                <b>
                  {links?.length ? t('ผูกเพิ่มกับ', 'Also link with') : t('ผูกกับ', 'Link with')} {SIGN_IN_NAMES[k]}
                </b>
              </span>
              <span class="chev" aria-hidden="true">
                <Icon name="chev" />
              </span>
            </a>
          ))}
          {googleInvolved && (
            <div class="nsrow">
              <span class="bp-ic t-lav">
                <Icon name="help" />
              </span>
              <span class="bp-t">
                <b>{t('เปลี่ยนอีเมล', 'Change your email')}</b>
                <small>
                  {t(
                    'ผูกบัญชี Google ใหม่ก่อน แล้วค่อยยกเลิกผูกอันเดิม',
                    'Link the new Google account first, then unlink the old one.',
                  )}
                </small>
              </span>
            </div>
          )}
        </SettingGroup>
      )}
      <MailSettings />
      {!hidden && !!links?.length && (
        <SettingGroup title={t('ความปลอดภัย', 'Security')}>
          <div class="nsrow">
            <span class="bp-ic t-peach">
              <Icon name="door" />
            </span>
            <span class="bp-t">
              <b>{t('ลงชื่อออกทุกอุปกรณ์', 'Sign out all devices')}</b>
              <small>
                {t(
                  'เครื่องนี้จะออกทันที เครื่องอื่นจะออกเมื่อส่งคำขอหรือเชื่อมต่อใหม่',
                  'This includes the current device. Other devices will be signed out on their next request or reconnect.',
                )}
              </small>
            </span>
            <ConfirmButton
              label={t('ออกเลย', 'Sign out')}
              aria={t('ลงชื่อออกทุกอุปกรณ์', 'Sign out all devices')}
              confirm={t('ยืนยัน', 'Confirm')}
              onConfirm={logoutAll}
            />
          </div>
        </SettingGroup>
      )}
      {!hidden && <p class="fine">{PRIVACY_NOTE()}</p>}
    </div>
  );
}
