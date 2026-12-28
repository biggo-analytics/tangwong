import { signal } from '@preact/signals';
import { SIGN_IN_NAMES, SIGN_IN_PROVIDERS, type SignInProvider } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { finishSignOut } from '../lib/sign-out';
import { me, toast } from '../lib/store';
import { ConfirmButton, Icon } from './common';
import { SettingGroup } from './Push';
import '../styles/account-panel.css';

type Providers = Partial<Record<SignInProvider, boolean>>;
const providers = signal<Providers | null>(null);
let requested = false;

function useProviders(): Providers | null {
  useEffect(() => {
    if (requested) return;
    requested = true;
    api
      .providers()
      .then((p) => {
        providers.value = p;
      })
      .catch(() => {
        providers.value = {};
      });
  }, []);
  return providers.value;
}

/** The providers this server offers, in button order. */
const offered = (p: Providers | null): SignInProvider[] => (p ? SIGN_IN_PROVIDERS.filter((k) => p[k]) : []);

export function useSignInAvailable() {
  return offered(useProviders()).length > 0;
}

const LOGIN_RESULT: Record<string, [string, string]> = {
  failed: ['เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง', 'Sign-in failed. Try again.'],
  cancelled: ['ยกเลิกการเข้าสู่ระบบแล้ว', 'Sign-in cancelled.'],
  expired: ['หน้าเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง', 'Sign-in expired. Try again.'],
  linked: [
    'ผูกบัญชีแล้ว ใช้บัญชีนี้บนเครื่องอื่นได้ บ้านและชิปยังอยู่ครบ',
    'Account linked. Use the same sign-in on another device to keep your houses and chips.',
  ],
  existing: ['เข้าบัญชีเดิมที่เคยผูกไว้แล้ว', 'Signed in to your linked account.'],
  new: ['สร้างบัญชีแล้ว ใช้บัญชีนี้เข้าสู่ระบบบนเครื่องอื่นได้', 'Account created. Use the same sign-in on your other devices.'],
};

/** Show the result of a sign-in redirect (`/?login=…`) once, then tidy the address bar. */
export function useLoginResult() {
  useEffect(() => {
    const url = new URL(location.href);
    const code = url.searchParams.get('login');
    if (!code) return;
    toast(t(...(Object.hasOwn(LOGIN_RESULT, code) ? LOGIN_RESULT[code]! : LOGIN_RESULT.failed!)));
    url.searchParams.delete('login');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, []);
}

/** "Continue with LINE / Google / …" links. Hidden when the server has no providers configured. */
export function SignInButtons({ next, label = t('เข้าด้วย', 'Continue with') }: { next: string; label?: string }) {
  const list = offered(useProviders());
  if (!list.length) return null;
  return (
    <div class="signin">
      {list.map((k) => (
        <a key={k} class={`btn ${k}`} href={`/api/auth/${k}/start?next=${encodeURIComponent(next)}`}>
          {label} {SIGN_IN_NAMES[k]}
        </a>
      ))}
    </div>
  );
}

/** The linked sign-ins of this profile and what can be done with them; shared by the home card and the account panel. */
function useAccount() {
  const p = useProviders();
  const cur = me.value;
  const [links, setLinks] = useState<Awaited<ReturnType<typeof api.links>> | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setLinks(null);
    setFailed(false);
    try {
      const result = await api.links();
      if (me.peek()?.uid === cur?.uid) setLinks(result);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    if (cur) void load();
  }, [cur?.uid]);
  const logoutAll = async () => {
    try {
      await api.logoutAll();
      finishSignOut();
    } catch {
      toast(t('ลงชื่อออกทุกอุปกรณ์ไม่สำเร็จ ลองอีกครั้ง', 'Could not sign out all devices. Try again.'));
    }
  };
  const unlink = async (id: string) => {
    try {
      const r = await api.unlink(id);
      setSure(null);
      toast(
        r.left
          ? t('ยกเลิกผูกแล้ว', 'Unlinked.')
          : t('ยกเลิกผูกแล้ว บัญชีนี้ใช้ได้เฉพาะเครื่องนี้', 'Unlinked. This account now works only on this device.'),
      );
      const updated = await api.me();
      if (me.peek()?.uid !== cur?.uid) return;
      me.value = updated;
      if (updated?.uid === cur?.uid) await load();
    } catch (e) {
      toast(errorText(e));
    }
  };
  /** Nothing to show when the server offers no sign-in and none is linked. */
  const hidden = !cur || (!offered(p).length && !links?.length);
  return { p, links, sure, setSure, failed, load, logoutAll, unlink, hidden };
}

const PRIVACY_NOTE = () =>
  t(
    'เราใช้ชื่อที่แสดงและรหัสผู้ใช้ อีเมลจาก Google แสดงให้คุณเห็นที่นี่เท่านั้น เราไม่ขอรายชื่อเพื่อนหรือโพสต์แทนคุณ',
    'We request your display name and user ID. Google also provides your email, visible only to you here. We never request your contacts or post on your behalf.',
  );

const linkedOn = (at: number) =>
  `${t('ผูกเมื่อ', 'Linked')} ${new Date(at).toLocaleDateString(t('th-TH', 'en-GB'), { day: 'numeric', month: 'short' })}`;

/** Home card for a profile with no house yet: link this device's profile to a sign-in; see and undo links. */
export function AccountCard() {
  const { links, sure, setSure, failed, load, logoutAll, unlink, hidden } = useAccount();
  if (hidden) return null;
  return (
    <div class="px home-card account">
      <h2>{t('บัญชี', 'Account')}</h2>
      {failed ? (
        <button class="btn sm" type="button" onClick={load}>
          {t('โหลดบัญชีที่ผูกไว้ไม่ได้ ลองอีกครั้ง', 'Could not load linked accounts. Try again.')}
        </button>
      ) : !links ? (
        <p role="status">{t('กำลังโหลด…', 'Loading…')}</p>
      ) : links.length > 0 ? (
        <>
          <p>
            {t(
              `ผูกไว้ ${links.length} บัญชี ใช้บัญชีใดก็ได้บนเครื่องอื่น บ้านและชิปยังอยู่ครบ`,
              'Use any linked account on another device to access your houses and chips.',
            )}
          </p>
          <ul class="links">
            {links.map((l, i) => (
              <li key={l.id}>
                <span>{l.label ?? t(`บัญชีที่ ${i + 1}`, `Account ${i + 1}`)}</span>
                {l.email ? (
                  <em>{l.email}</em>
                ) : (
                  // only Google gives an email; links made before it was asked for show it after the next sign-in
                  l.provider === 'google' && (
                    <em class="dim">{t('เข้าสู่ระบบอีกครั้งเพื่อแสดงอีเมล', 'Sign in again to see your email address.')}</em>
                  )
                )}
                <small>
                  {SIGN_IN_NAMES[l.provider] ?? l.provider} · {t('ผูกเมื่อ', 'Linked')}{' '}
                  {new Date(l.at).toLocaleDateString(t('th-TH', 'en-GB'), { day: 'numeric', month: 'short' })}
                </small>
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
              </li>
            ))}
          </ul>
          <ConfirmButton
            label={t('ลงชื่อออกทุกอุปกรณ์', 'Sign out all devices')}
            confirm={t('ยืนยันลงชื่อออกทุกอุปกรณ์', 'Confirm sign out all devices')}
            onConfirm={logoutAll}
          />
          <p class="fine">
            {t(
              'เครื่องนี้จะออกทันที เครื่องอื่นจะออกเมื่อส่งคำขอหรือเชื่อมต่อใหม่',
              'This includes the current device. Other devices will be signed out on their next request or reconnect.',
            )}
          </p>
        </>
      ) : (
        <p class="muted">
          {t(
            'ตอนนี้ใช้ได้เฉพาะเครื่องนี้ ผูกบัญชีเพื่อใช้ต่อบนเครื่องอื่น',
            'This account works on this device. Link a sign-in to use it elsewhere.',
          )}
        </p>
      )}
      <SignInButtons next="/" label={links?.length ? t('ผูกเพิ่มกับ', 'Also link with') : t('ผูกกับ', 'Link with')} />
      <p class="fine">{PRIVACY_NOTE()}</p>
    </div>
  );
}

/**
 * "Profile and account" window body, laid out like the notification settings: the profile row, then the sign-ins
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

/** Schedule modal section: link the house to a LINE group for new-game posts and 30-minute reminders. */
export function LineGroupLink({ house, staff }: { house: string; staff: boolean }) {
  const [info, setInfo] = useState<{ enabled: boolean; linked: boolean } | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const load = () =>
    api
      .line(house)
      .then(setInfo)
      .catch(() => setInfo(null));
  useEffect(() => {
    void load();
  }, [house]);
  if (!info?.enabled) return null;
  return (
    <section class="linegroup">
      <h3>แจ้งเตือนเข้ากลุ่ม LINE</h3>
      {info.linked ? (
        <p>
          ผูกกลุ่มแล้ว บอทจะแจ้งนัดใหม่และเตือนก่อนเริ่ม 30 นาที{' '}
          {staff && (
            <ConfirmButton
              class="btn sm ghost"
              label="เลิกผูก"
              confirm="เลิกผูกเลย?"
              onConfirm={() =>
                void api
                  .lineUnlink(house)
                  .then(load)
                  .catch((e) => toast(errorText(e)))
              }
            />
          )}
        </p>
      ) : staff ? (
        code ? (
          <ol>
            <li>เพิ่มบัญชี LINE ทางการของตั้งวง (บอท) เข้ากลุ่มเพื่อน</li>
            <li>
              พิมพ์ในกลุ่ม: <b class="code">ตั้งวง {code}</b>
            </li>
            <li>รหัสใช้ได้ครั้งเดียว ภายใน 30 นาที</li>
            <li>
              <button type="button" class="btn sm" onClick={() => void load()}>
                เช็กสถานะ
              </button>
            </li>
          </ol>
        ) : (
          <p>
            ให้บอทโพสต์นัดและเตือนเพื่อนในกลุ่ม LINE อัตโนมัติ{' '}
            <button
              type="button"
              class="btn sm primary"
              onClick={() =>
                void api
                  .lineLink(house)
                  .then((r) => setCode(r.code))
                  .catch((e) => toast(errorText(e)))
              }
            >
              ผูกกลุ่ม LINE
            </button>
          </p>
        )
      ) : (
        <p class="muted">ให้เจ้าของบ้านหรือผู้ช่วยดูแลผูกกลุ่ม LINE เพื่อรับแจ้งเตือนนัด</p>
      )}
    </section>
  );
}
