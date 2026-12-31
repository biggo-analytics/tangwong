import { DEFAULT_STARTER, HouseNameSchema, type Starter } from '@tangwong/protocol';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as v from 'valibot';
import { ApiError, api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { lazyOf } from '../lib/lazy';
import { lazyScreen } from '../lib/lazy-screen';
import { syncLegacyHouses } from '../lib/my-houses';
import { finishSignOut } from '../lib/sign-out';
import { cacheHouses, type KnownHouse, knownHouses, me, mode, navigate, rememberHouse, toast } from '../lib/store';
import { storeGet, takeParam } from '../lib/util';
import { Support } from '../modules/support';
import { ensurePerson } from '../world/people';
import { AppDownloads, DownloadLink } from './AppDownloads';
import { Icon, Modal, Portrait } from './common';
import { DisplayOptions, InstallApp } from './DisplayOptions';
import { PrivacyLink } from './Privacy';
import { ProfileForm } from './Profile';
import { ProfileMenu } from './ProfileMenu';
import { PublicLinks } from './PublicLinks';
import { AccountCard } from './SignIn';
import { StartGoal } from './StartGoal';
import '../styles/landing.css';

const ConnectedApps = lazyScreen(
  'แอปที่เชื่อมต่อ',
  async () => (await import('./AiAccess')).ConnectedApps,
  undefined,
  'panel',
);
/** Landing page after sign-in: your houses, create a house, open an invite link. */
/** The "My account" window loads its own chunk the first time it opens. */
const AccountPanel = lazyOf(() => import('./AccountPanel').then((m) => m.AccountPanel));
/** The second step of making a house (the plan to start with) loads its own chunk when "ต่อไป" is pressed. */
const HousePicker = lazyOf(() => import('./HousePicker').then((m) => m.default));

export function Home() {
  const [settings, setSettings] = useState(false);
  const [editing, setEditing] = useState(false);
  // a mail about the account opens this window (?account=1)
  const [account, setAccount] = useState(() => takeParam('account'));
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
          <button
            type="button"
            class="btn lobby-toggle"
            aria-expanded={settings}
            onClick={() => setSettings(!settings)}
          >
            <Icon name="gear" /> {t('ตั้งค่า', 'Settings')}
          </button>
          <DisplayOptions hideInstall />
          <button type="button" class="btn" onClick={() => void logout()}>
            {t('ออกจากระบบ', 'Sign out')}
          </button>
        </div>
      </header>
      <div class="welcome-width lobby-body">
        {user && (
          <>
            <div class="lobby-title">
              <h1>
                <Icon name="house" /> {t('บ้านของฉัน', 'My houses')}
              </h1>
              <ProfileMenu
                name={user.name}
                portrait={<Portrait pid={ensurePerson(user.uid, user.name, user.look)} />}
                onProfile={() => setEditing(true)}
                onAccount={() => setAccount(true)}
                onSignOut={() => void logout()}
              />
            </div>
            <StartGoal />
            <MyHouses key={user.uid} uid={user.uid} />
          </>
        )}
      </div>
      <nav class="lobby-links">
        <DownloadLink />
        <PublicLinks />
        <Support />
      </nav>
      <AppDownloads>
        <InstallApp />
      </AppDownloads>
      <p class="fine centered">
        {t(
          'ชิปใช้ในเกมเท่านั้น ไม่มีมูลค่าเป็นเงิน ซื้อหรือแลกเป็นเงินไม่ได้',
          'Game chips have no cash value. They cannot be purchased or exchanged for money.',
        )}{' '}
        · <PrivacyLink>{t('ความเป็นส่วนตัวและการลบข้อมูล', 'Privacy and data deletion (Thai)')}</PrivacyLink>
      </p>
      <Modal
        open={account}
        onClose={() => setAccount(false)}
        icon="shield"
        title={t('บัญชีของฉัน', 'My account')}
        size="sm"
      >
        {user && (
          <AccountPanel
            name={user.name}
            portrait={<Portrait pid={ensurePerson(user.uid, user.name, user.look)} />}
            onEdit={() => {
              setAccount(false);
              setEditing(true);
            }}
          />
        )}
      </Modal>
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
  const [apps, setApps] = useState<Awaited<ReturnType<typeof api.mcpApps>>>([]);
  useEffect(() => {
    let active = true;
    void api.mcpApps().then(
      (items) => {
        if (active) setApps(items);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [uid]);
  const [more, setMore] = useState<KnownHouse[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'initial' | 'loading' | 'retry' | 'ready'>('initial');
  const request = useRef<AbortController | null>(null);
  const load = useCallback(
    async (cursor?: string) => {
      if (request.current) return;
      const controller = new AbortController();
      request.current = controller;
      const active = () => !controller.signal.aborted && me.peek()?.uid === uid;
      setState((current) => (current === 'initial' ? current : 'loading'));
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
  const known = knownHouses.value;
  const rows = useMemo(() => {
    const houses = new Map([...known, ...more].map((h) => [h.id, h]));
    // The membership date is not a visit. Sort only accessible houses by this profile's existing local history.
    const now = Date.now();
    return [...houses.values()]
      .map((h) => {
        const visit = storeGet<number>(`tw-visit-${uid}-${h.id}`, 0);
        return { ...h, visit: Number.isFinite(visit) && visit > 0 && visit <= now ? visit : 0 };
      })
      .sort((a, b) => b.visit - a.visit);
  }, [known, more, uid]);
  const scene = mode.value === 'night' ? '/icons/welcome-night.png' : '/icons/welcome-garden.png';
  const hasHouses = rows.length > 0;
  return (
    <>
      <section class="lobby-houses" aria-label={t('บ้านของฉัน', 'My houses')}>
        {hasHouses ? (
          <ul class="house-list">
            {rows.map((h, i) => (
              <li key={h.id}>
                <button
                  type="button"
                  class={i === 0 ? 'lobby-sky' : 'house-choice'}
                  onClick={() => navigate(`/h/${h.id}`)}
                >
                  {i === 0 ? (
                    <img class="lobby-scene" width={800} height={220} alt="" src={scene} />
                  ) : (
                    <img
                      width={64}
                      height={54}
                      src={h.role === 'owner' ? '/icons/lobby-owner.png' : '/icons/lobby-member.png'}
                      alt=""
                    />
                  )}
                  <span class="house-label">
                    <b dir="auto">{h.name}</b>
                    <span class="house-meta">
                      {i === 0 && h.visit > 0 && <span class="recent-house">{t('เข้าล่าสุด', 'Last visited')}</span>}
                      {h.role === 'owner' ? t('เจ้าของบ้าน', 'Owner') : t('สมาชิก', 'Member')}
                    </span>
                  </span>
                  {i === 0 ? (
                    <span class="welcome-button">
                      {t('เข้าบ้าน', 'Enter house')} <Icon name="play" />
                    </span>
                  ) : (
                    <Icon name="play" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : !next && state === 'ready' ? (
          <div class="lobby-sky lobby-empty">
            <img class="lobby-scene" width={800} height={220} alt="" src={scene} />
            <h2>{t('ยังไม่มีบ้าน', 'No houses yet')}</h2>
            <p>
              {t('สร้างบ้านหลังแรก หรือใช้ลิงก์ชวนจากเพื่อน', 'Create your first house or open an invitation from a friend.')}
            </p>
          </div>
        ) : null}
        {(state === 'initial' || state === 'loading') && <p role="status">{t('กำลังโหลดบ้าน…', 'Loading houses…')}</p>}
        {state === 'retry' && <p role="alert">{t('โหลดบ้านไม่สำเร็จ', 'Could not load houses.')}</p>}
        {(next || state === 'retry') && (
          <button type="button" class="btn" disabled={state === 'loading'} onClick={() => void load(next ?? undefined)}>
            {state === 'retry' ? t('ลองอีกครั้ง', 'Try again') : t('ดูบ้านเพิ่มเติม', 'Load more houses')}
          </button>
        )}
      </section>
      {(hasHouses || state !== 'initial') && (
        <>
          <HouseActions compact={hasHouses} />
          {!hasHouses && <AccountCard />}
          {apps.length > 0 && (
            <ConnectedApps apps={apps} onCut={(id) => setApps((prev) => prev.filter((app) => app.id !== id))} />
          )}
        </>
      )}
    </>
  );
}

/** A returning member can go straight home. First-time members can fill either form without another step. */
function HouseActions({ compact }: { compact: boolean }) {
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<'create' | 'invite' | null>(null);

  const [starter, setStarter] = useState<Starter>(DEFAULT_STARTER);
  const [picking, setPicking] = useState(false);
  const [nameError, setNameError] = useState('');
  const [error, setError] = useState('');

  // step one: the name. Step two (HousePicker) is a dialog of its own, so a first-time visitor keeps the name field on the page.
  const next = (e: Event) => {
    e.preventDefault();
    const parsed = v.safeParse(HouseNameSchema, name);
    if (!parsed.success)
      return setNameError(parsed.issues[0]?.message ?? t('ชื่อบ้านใช้ไม่ได้', 'Enter a house name of up to 40 characters.'));
    setNameError('');
    setError('');
    setAction(null);
    setPicking(true);
  };
  const backToName = () => {
    setPicking(false);
    setError('');
    if (compact) setAction('create');
  };
  const create = async () => {
    const parsed = v.safeParse(HouseNameSchema, name);
    if (!parsed.success) return backToName();
    setBusy(true);
    setError('');
    try {
      const user = me.peek();
      const h = await api.createHouse(parsed.output, starter);
      if (me.peek()?.uid !== user?.uid) return;
      rememberHouse({ id: h.id, name: h.name, role: h.role, at: Date.now() });
      navigate(`/h/${h.id}`);
      toast(
        t(
          `สร้าง${h.name}แล้ว แต่งเพิ่มได้ที่เมนู ห้อง แล้วกดจัดการ`,
          `${h.name} is ready. Decorate it from the Rooms menu, then press Manage.`,
        ),
        7000,
      );
    } catch (err) {
      // the dialog stays, with the plan that was chosen
      setError(errorText(err));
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
      toast(t('ลิงก์ชวนไม่ถูกต้อง วางลิงก์ให้ครบแล้วลองอีกครั้ง', 'Paste the full invitation link and try again.'));
    }
  };

  const createTitle = t('สร้างบ้านใหม่', 'Create a house');
  const inviteTitle = t('เข้าด้วยลิงก์ชวน', 'Join with a link');
  const createHint = t('ตั้งชื่อบ้าน เลือกแบบ แล้วส่งลิงก์ชวนเพื่อน', 'Name your house, pick a plan and invite friends by link.');
  const inviteHint = t('วางลิงก์ที่เพื่อนส่งมา', 'Paste the link your friend sent you.');
  const createForm = (
    <form class="home-card" onSubmit={next} noValidate>
      {!compact && (
        <>
          <img width={84} height={70} src="/icons/lobby-owner.png" alt="" />
          <h2>{createTitle}</h2>
          <p class="muted">{createHint}</p>
        </>
      )}
      <label class="field">
        {t('ชื่อบ้าน', 'House name')}
        <input
          data-initial-focus
          value={name}
          maxLength={40}
          placeholder={t('เช่น บ้านก๊วนปากซอย', 'For example, Our clubhouse')}
          aria-invalid={nameError ? 'true' : undefined}
          onInput={(e) => {
            setName((e.target as HTMLInputElement).value);
            setNameError('');
          }}
        />
      </label>
      {nameError && (
        <p class="field-error" role="alert">
          {nameError}
        </p>
      )}
      <button class="welcome-button" type="submit">
        {t('ต่อไป', 'Next')}
      </button>
    </form>
  );
  const inviteForm = (
    <form class="home-card" onSubmit={open}>
      {!compact && (
        <>
          <img width={84} height={70} src="/icons/lobby-invite.png" alt="" />
          <h2>{inviteTitle}</h2>
          <p class="muted">{inviteHint}</p>
        </>
      )}
      <label class="field">
        {t('ลิงก์ชวน', 'Invitation link')}
        <input
          data-initial-focus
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
  );
  if (!compact)
    return (
      <div class="lobby-actions">
        {createForm}
        {inviteForm}
        {picking && (
          <HousePicker
            name={name}
            value={starter}
            onChange={setStarter}
            busy={busy}
            error={error}
            onBack={backToName}
            onCreate={() => void create()}
          />
        )}
      </div>
    );
  return (
    <div class="lobby-actions">
      <button type="button" class="lobby-shortcut" aria-haspopup="dialog" onClick={() => setAction('create')}>
        <img width={64} height={54} src="/icons/lobby-owner.png" alt="" />
        <span>{createTitle}</span>
        <Icon name="plus" />
      </button>
      <button type="button" class="lobby-shortcut" aria-haspopup="dialog" onClick={() => setAction('invite')}>
        <img width={64} height={54} src="/icons/lobby-invite.png" alt="" />
        <span>{inviteTitle}</span>
        <Icon name="invite" />
      </button>
      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        icon={action === 'create' ? 'plus' : 'invite'}
        title={action === 'create' ? createTitle : inviteTitle}
        sub={action === 'create' ? createHint : inviteHint}
        size="sm"
      >
        {action === 'create' ? createForm : inviteForm}
      </Modal>
      {picking && (
        <HousePicker
          name={name}
          value={starter}
          onChange={setStarter}
          busy={busy}
          error={error}
          onBack={backToName}
          onCreate={() => void create()}
        />
      )}
    </div>
  );
}
