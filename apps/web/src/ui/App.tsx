import { useEffect, useState } from 'preact/hooks';
import { loadFurniture } from '../art/furniture';
import { api } from '../lib/api';
import { language, t } from '../lib/i18n';
import { lazyOf } from '../lib/lazy';
import { lazyScreen } from '../lib/lazy-screen';
import { needsNewLook } from '../lib/new-look';
import { watchSignOut } from '../lib/sign-out';
import { watchPreloadErrors } from '../lib/stale-build';
import { me, route, toasts, watchTheme } from '../lib/store';
import { watchViewport } from '../lib/viewport';
import { DisplayOptions } from './DisplayOptions';
import { Home } from './Home';
import { ImageViewer } from './ImageViewer';
import { Landing } from './Landing';
import { Privacy, PrivacyLink } from './Privacy';
import { useLoginResult } from './SignIn';
import { StaleBar } from './StaleBar';

// Classic-avatar migration is a one-time prompt. Never fetch it for new profiles or guests.
const NewLook = lazyOf(() => import('./NewLook').then((m) => m.NewLook), null);

// Keep the canvas, WebRTC and game screens off the sign-in and home routes.
const ConnectPage = lazyScreen('หน้าขอสิทธิ์', async () => (await import('./AiAccess')).ConnectPage);
const Pricing = lazyScreen('หน้าแพ็กเกจและราคา', async () => (await import('./Pricing')).Pricing);
const Updates = lazyScreen('หน้ามีอะไรใหม่', async () => (await import('./Updates')).Updates);
const Visit = lazyScreen('ห้องรอ', async () => {
  // The shared house and game modules read the furniture catalogue at import time.
  await loadFurniture();
  return (await import('./Visit')).Visit;
});
const HouseApp = lazyScreen('บ้าน', async () => {
  // Production can place browser-wasm in the House chunk. Either dynamic import can
  // evaluate tree sprites immediately, even when a cached module outruns the catalogue.
  await loadFurniture();
  void import('../lib/browser-wasm').then(
    (m) => m.worldWasm(),
    () => {},
  );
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
  else if (r.name === 'pricing') page = <Pricing />;
  else if (r.name === 'updates') page = <Updates />;
  else if (me.value === undefined)
    page = (
      <main class="center-page">
        {sessionFailed ? (
          <div class="px notice-card">
            <h2>{t('ตรวจสอบการเข้าสู่ระบบไม่ได้', 'Could not check your sign-in status')}</h2>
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
  else if (!me.value) page = <Landing invited={r.name === 'house'} />;
  else if (r.name === 'connect') page = <ConnectPage key={me.value.uid} />;
  else if (r.name === 'house') {
    const code = new URLSearchParams(location.search).get('visit');
    page = code ? <Visit key={code} id={r.id} code={code} /> : <HouseApp key={r.id} id={r.id} invite={r.invite} />;
  } else page = <Home />;

  return (
    <>
      {page}
      <ImageViewer />
      {me.value &&
        needsNewLook(me.value.look) &&
        !(r.name === 'house' && new URLSearchParams(location.search).has('visit')) && <NewLook key={me.value.uid} />}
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
