import { signal } from '@preact/signals';
import { SIGN_IN_NAMES, SIGN_IN_PROVIDERS, type SignInProvider } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { finishSignOut } from '../lib/sign-out';
import { me, toast } from '../lib/store';
import { ConfirmButton, Icon } from './common';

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
    'ผูกบัญชีแล้ว เข้าจากเครื่องอื่นด้วยปุ่มเดียวกันจะเป็นคนเดิม บ้านและชิปตามไปด้วย',
    'Account linked. Use the same sign-in on another device to keep your houses and chips.',
  ],
  existing: ['เข้าบัญชีเดิมที่เคยผูกไว้แล้ว', 'Signed in to your linked account.'],
  new: [
    'สร้างบัญชีใหม่แล้ว เข้าจากเครื่องอื่นด้วยปุ่มเดียวกันจะเป็นคนเดิม',
    'Account created. Use the same sign-in on your other devices.',
  ],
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

/** Home card: link this device's profile to a sign-in so it works on every device; see and undo links. */
export function AccountCard({ compact = false }: { compact?: boolean }) {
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
  if (!cur || (!offered(p).length && !links?.length)) return null;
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
          : t('ยกเลิกผูกแล้ว ตอนนี้บัญชีใช้ได้เฉพาะในเครื่องนี้', 'Unlinked. This account now works only on this device.'),
      );
      const updated = await api.me();
      if (me.peek()?.uid !== cur.uid) return;
      me.value = updated;
      if (updated?.uid === cur.uid) await load();
    } catch (e) {
      toast(errorText(e));
    }
  };
  const account = (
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
              `ผูกไว้ ${links.length} บัญชี เข้าจากเครื่องอื่นด้วยบัญชีไหนก็ได้ จะได้บ้านและชิปชุดเดิม`,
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
                    <em class="dim">
                      {t('ยังไม่มีอีเมล เข้าด้วยบัญชีนี้อีกครั้งเพื่อแสดง', 'Sign in again to see your email address.')}
                    </em>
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
              'รวมเครื่องนี้ด้วย อุปกรณ์อื่นจะออกจากระบบเมื่อส่งคำขอหรือเชื่อมต่อใหม่',
              'This includes the current device. Other devices will be signed out on their next request or reconnect.',
            )}
          </p>
        </>
      ) : (
        <p class="muted">
          {t(
            'ตอนนี้เป็นบัญชีในเครื่องนี้เท่านั้น ผูกไว้เพื่อใช้ต่อในมือถือหรือเครื่องอื่นได้',
            'This account works on this device. Link a sign-in to use it elsewhere.',
          )}
        </p>
      )}
      <SignInButtons next="/" label={links?.length ? t('ผูกเพิ่มกับ', 'Also link with') : t('ผูกกับ', 'Link with')} />
      <p class="fine">
        {t(
          'เราขอเพียงชื่อที่แสดงและรหัสผู้ใช้ (Google ให้อีเมลด้วย ซึ่งแสดงให้คุณเห็นในรายการนี้เท่านั้น) ไม่ขอรายชื่อเพื่อน และไม่โพสต์อะไรแทนคุณ',
          'We request your display name and user ID. Google also provides your email, visible only to you here. We never request your contacts or post on your behalf.',
        )}
      </p>
    </div>
  );
  if (!compact) return account;
  return (
    <details
      class="lobby-account"
      onToggle={(e) => {
        if (!e.currentTarget.open) setSure(null);
      }}
    >
      <summary>
        <Icon name="gear" />
        {t('จัดการบัญชี', 'Manage account')}
        <Icon name="down" />
      </summary>
      {account}
    </details>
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
          ผูกกลุ่มแล้ว: บอทจะโพสต์เมื่อมีนัดใหม่ และเตือนก่อนเริ่ม 30 นาที{' '}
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
        <p class="muted">เจ้าของบ้านหรือผู้ช่วยดูแลผูกกลุ่ม LINE ได้ เพื่อให้บอทเตือนนัดในกลุ่ม</p>
      )}
    </section>
  );
}
