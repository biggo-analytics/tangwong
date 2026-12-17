import { useEffect, useState } from 'preact/hooks';
import { loadFurniture } from '../art/furniture';
import { api } from '../lib/api';
import { appDescription, language, t } from '../lib/i18n';
import { lazyScreen } from '../lib/lazy-screen';
import { watchSignOut } from '../lib/sign-out';
import { watchPreloadErrors } from '../lib/stale-build';
import { me, route, toasts, watchTheme } from '../lib/store';
import { watchViewport } from '../lib/viewport';
import { DisplayOptions } from './DisplayOptions';
import { Home } from './Home';
import { ImageViewer } from './ImageViewer';
import { Privacy, PrivacyLink } from './Privacy';
import { ProfileForm } from './Profile';
import { SignInButtons, useLoginResult } from './SignIn';
import { StaleBar } from './StaleBar';

// Keep the canvas, WebRTC and game screens off the sign-in and home routes.
const HouseApp = lazyScreen('บ้าน', async () => {
  await loadFurniture();
  return (await import('./House')).HouseApp;
});

export function App() {
  useLoginResult();
  useEffect(watchViewport, []);
  useEffect(watchSignOut, []);
  useEffect(watchTheme, []);
  useEffect(watchPreloadErrors, []);
  const [sessionFailed, setSessionFailed] = useState(false);
  useEffect(() => {
    if (sessionFailed || me.peek() !== undefined) return;
    const controller = new AbortController();
    // A late response must never replace a newer account or a deliberate sign-out.
    const current = () => !controller.signal.aborted && me.peek() === undefined;
    api.me(controller.signal).then(
      (session) => {
        if (current()) me.value = session;
      },
      () => {
        if (current()) setSessionFailed(true);
      },
    );
    return () => controller.abort();
  }, [sessionFailed]);

  const r = route.value;
  // The house and privacy notice currently use Thai. Announce their content correctly to readers.
  const lang = r.name === 'privacy' || (r.name === 'house' && me.value) ? 'th' : language.value;
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  let page = null;
  if (r.name === 'privacy') page = <Privacy />;
  else if (me.value === undefined)
    page = (
      <main class="center-page">
        {sessionFailed ? (
          <div class="px notice-card">
            <h2>{t('ตรวจสอบสถานะการเข้าสู่ระบบไม่ได้', 'Could not check your sign-in status')}</h2>
            <p role="alert">{t('ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง', 'Check your connection and try again.')}</p>
            <button type="button" class="btn primary" onClick={() => setSessionFailed(false)}>
              {t('ลองอีกครั้ง', 'Try again')}
            </button>
            <DisplayOptions />
            <PrivacyLink />
          </div>
        ) : (
          <p class="muted" role="status">
            {t('กำลังโหลด…', 'Loading…')}
          </p>
        )}
      </main>
    );
  else if (!me.value)
    page = (
      <main class="center-page onboard">
        <div class="onboard-intro">
          <img src="/icons/icon-192.png" alt="" width={72} height={72} />
          <h1>{t('ตั้งวง', 'TangWong')}</h1>
          <p>{appDescription()}</p>
          {r.name === 'house' && (
            <p class="pill live">
              {t('มีคนชวนคุณเข้าบ้าน ตั้งชื่อก่อนแล้วเข้าได้เลย', 'You have an invitation. Enter a name to join the house.')}
            </p>
          )}
        </div>
        <DisplayOptions />
        <ProfileForm title={t('คุณชื่ออะไร', 'What is your name?')} />
        <div class="onboard-or">
          <SignInButtons next={location.pathname + location.search} />
        </div>
        <p class="fine centered">
          {t('ตั้งชื่อแล้วระบบจะจำคุณด้วยคุกกี้ในเครื่องนี้ อ่านรายละเอียดที่', 'Your browser saves your profile in a cookie. Read our')}{' '}
          <PrivacyLink />
        </p>
      </main>
    );
  else if (r.name === 'house') page = <HouseApp key={r.id} id={r.id} invite={r.invite} />;
  else page = <Home />;

  return (
    <>
      {page}
      <ImageViewer />
      <StaleBar />
      <div id="toasts" role="status" aria-live="polite">
        {toasts.value.map((t) => (
          <div class="toast" key={t.id}>
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
