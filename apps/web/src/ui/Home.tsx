import { HouseNameSchema } from '@tangwong/protocol';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import * as v from 'valibot';
import { ApiError, api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { syncLegacyHouses } from '../lib/my-houses';
import { finishSignOut } from '../lib/sign-out';
import { cacheHouses, type KnownHouse, knownHouses, me, mode, navigate, rememberHouse, toast } from '../lib/store';
import { Support } from '../modules/support';
import { ensurePerson } from '../world/people';
import { Icon, Modal, Portrait } from './common';
import { DisplayOptions } from './DisplayOptions';
import { PrivacyLink } from './Privacy';
import { ProfileForm } from './Profile';
import { PublicLinks } from './PublicLinks';
import { AccountCard } from './SignIn';
import '../styles/landing.css';

/** Landing page after sign-in: your houses, create a house, open an invite link. */
export function Home() {
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const create = async (e: Event) => {
    e.preventDefault();
    const parsed = v.safeParse(HouseNameSchema, name);
    if (!parsed.success)
      return toast(t(parsed.issues[0]?.message ?? 'ชื่อบ้านใช้ไม่ได้', 'Enter a house name of up to 40 characters.'));
    setBusy(true);
    try {
      const user = me.peek();
      const h = await api.createHouse(parsed.output);
      if (me.peek()?.uid !== user?.uid) return;
      rememberHouse({ id: h.id, name: h.name, role: h.role, at: Date.now() });
      navigate(`/h/${h.id}`);
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const open = (e: Event) => {
    e.preventDefault();
    try {
      const u = new URL(link.trim(), location.origin);
      const m = /^\/h\/([a-z0-9]{10})\/?$/.exec(u.pathname);
      if (!m) throw new Error();
      navigate(`${u.pathname}${u.search}`);
    } catch {
      toast(t('ลิงก์ชวนไม่ถูกต้อง ลองคัดลอกมาใหม่ทั้งลิงก์', 'Paste the full invitation link and try again.'));
    }
  };

  const logout = async () => {
    try {
      await api.logout();
      finishSignOut();
    } catch {
      toast(
        t('ออกจากระบบไม่สำเร็จ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง', 'Sign-out failed. Check your connection and try again.'),
      );
    }
  };

  const user = me.value;
  return (
    <main class="home lobby">
      <header>
        <div class="welcome-width home-head">
          <div class="welcome-brand">
            <img src="/icons/welcome-house.png" alt="" width={44} height={44} />
            {t('ตั้งวง', 'TangWong')}
          </div>
          <PublicLinks />
          <DisplayOptions />
          <button type="button" class="btn" onClick={() => void logout()}>
            {t('ออกจากระบบ', 'Sign out')}
          </button>
        </div>
      </header>
      <div class="welcome-width lobby-body">
        {user && (
          <>
            <div class="lobby-sky">
              <img
                width={800}
                height={220}
                alt=""
                src={mode.value === 'night' ? '/icons/welcome-night.png' : '/icons/welcome-garden.png'}
              />
              <Portrait pid={ensurePerson(user.uid, user.name, user.look)} />
              <div>
                <h1>
                  {t('สวัสดี', 'Hello,')} <bdi>{user.name}</bdi>
                </h1>
                <button
                  type="button"
                  class="btn"
                  aria-label={`${user.name} · ${t('แก้โปรไฟล์', 'Edit profile')}`}
                  onClick={() => setEditing(true)}
                >
                  <Icon name="gear" /> {t('แก้โปรไฟล์', 'Edit profile')}
                </button>
              </div>
            </div>
            <MyHouses key={user.uid} uid={user.uid} />
          </>
        )}
        <form class="home-card" onSubmit={create}>
          <img width={84} height={70} src="/icons/lobby-owner.png" alt="" />
          <h2>{t('สร้างบ้านใหม่', 'Create a house')}</h2>
          <p class="muted">{t('ตั้งชื่อบ้าน แล้วชวนเพื่อนมาด้วยลิงก์', 'Name your house and invite friends by link.')}</p>
          <label class="field">
            {t('ชื่อบ้าน', 'House name')}
            <input
              value={name}
              maxLength={40}
              placeholder={t('เช่น บ้านก๊วนปากซอย', 'For example, Our clubhouse')}
              onInput={(e) => setName((e.target as HTMLInputElement).value)}
            />
          </label>
          <button class="welcome-button" type="submit" disabled={busy}>
            {busy ? t('กำลังสร้างบ้าน…', 'Creating…') : t('สร้างบ้าน', 'Create house')}
          </button>
        </form>
        <form class="home-card" onSubmit={open}>
          <img width={84} height={70} src="/icons/lobby-invite.png" alt="" />
          <h2>{t('มีลิงก์ชวน?', 'Have an invitation?')}</h2>
          <p class="muted">{t('วางลิงก์ที่เพื่อนส่งมา', 'Paste the link your friend sent you.')}</p>
          <label class="field">
            {t('ลิงก์ชวน', 'Invitation link')}
            <input
              value={link}
              inputMode="url"
              autoCapitalize="none"
              spellcheck={false}
              placeholder="https://…/h/…?invite=…"
              onInput={(e) => setLink((e.target as HTMLInputElement).value)}
            />
          </label>
          <button class="welcome-button" type="submit">
            {t('เข้าบ้าน', 'Join house')}
          </button>
        </form>
        <AccountCard />
      </div>
      <Support />
      <p class="fine centered">
        {t(
          'ชิปทุกเม็ดใช้ในเกมเท่านั้น ไม่มีมูลค่าเป็นเงิน เติมด้วยเงินจริงหรือแลกเป็นเงินไม่ได้',
          'Game chips have no cash value. They cannot be purchased or exchanged for money.',
        )}{' '}
        · <PrivacyLink>{t('ความเป็นส่วนตัวและการลบข้อมูล', 'Privacy and data deletion (Thai)')}</PrivacyLink>
      </p>
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        icon="gear"
        title={t('โปรไฟล์ของฉัน', 'My profile')}
        size="sm"
      >
        <ProfileForm title={t('ชื่อและหน้าตา', 'Name and appearance')} onDone={() => setEditing(false)} />
      </Modal>
    </main>
  );
}

/** Reload when coming back to Home. Only the first page is retained on this device. */
function MyHouses({ uid }: { uid: string }) {
  const [more, setMore] = useState<KnownHouse[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'retry' | 'ready'>('loading');
  const request = useRef<AbortController | null>(null);
  const load = useCallback(
    async (cursor?: string) => {
      if (request.current) return;
      const controller = new AbortController();
      request.current = controller;
      const active = () => !controller.signal.aborted && me.peek()?.uid === uid;
      setState('loading');
      try {
        if (!cursor) await syncLegacyHouses(uid, controller.signal);
        if (!active()) return;
        const page = await api.myHouses(cursor, controller.signal);
        if (!active()) return;
        if (page.uid !== uid) throw new ApiError(401, 'no_session');
        if (cursor) setMore((items) => items.concat(page.houses));
        else {
          cacheHouses(page.houses);
          setMore([]);
        }
        setNext(page.next);
        setState('ready');
      } catch (error) {
        if (!active()) return;
        if (error instanceof ApiError && error.status === 401) me.value = null;
        else {
          setNext(cursor ?? null);
          setState('retry');
        }
      } finally {
        request.current = null;
      }
    },
    [uid],
  );

  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.hidden || request.current) return;
      last = Date.now();
      void load();
    };
    const resume = () => {
      if (Date.now() - last > 15_000) refresh();
    };
    void load();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', refresh);
    return () => {
      request.current?.abort();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', refresh);
    };
  }, [load]);

  // A house can move between pages while a second device joins, leaves or revisits it.
  const rows = [...new Map([...knownHouses.value, ...more].map((h) => [h.id, h])).values()];
  return (
    <section class="lobby-houses">
      <h2>
        <Icon name="house" /> {t('บ้านของฉัน', 'My houses')}
      </h2>
      {rows.length > 0 ? (
        <ul class="house-list">
          {rows.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => navigate(`/h/${h.id}`)}>
                <img
                  width={72}
                  height={60}
                  src={h.role === 'owner' ? '/icons/lobby-owner.png' : '/icons/lobby-member.png'}
                  alt=""
                />
                <span class="house-label">
                  <b dir="auto">{h.name}</b>
                  <span>{h.role === 'owner' ? t('เจ้าของบ้าน', 'Owner') : t('สมาชิก', 'Member')}</span>
                </span>
                <Icon name="play" />
              </button>
            </li>
          ))}
        </ul>
      ) : !next && state === 'ready' ? (
        <p class="lobby-empty">
          <img src="/icons/welcome-decor.png" alt="" width={112} height={56} />
          {t(
            'ยังไม่มีบ้าน สร้างบ้านให้ก๊วน หรือเปิดลิงก์ชวนจากเพื่อน',
            'Create your first house or open an invitation from a friend.',
          )}
        </p>
      ) : null}
      {state === 'loading' && <p role="status">{t('กำลังโหลดบ้าน…', 'Loading houses…')}</p>}
      {state === 'retry' && <p role="alert">{t('โหลดบ้านไม่สำเร็จ', 'Could not load houses.')}</p>}
      {(next || state === 'retry') && (
        <button type="button" class="btn" disabled={state === 'loading'} onClick={() => void load(next ?? undefined)}>
          {state === 'retry' ? t('ลองอีกครั้ง', 'Try again') : t('ดูบ้านเพิ่มเติม', 'Load more houses')}
        </button>
      )}
    </section>
  );
}
