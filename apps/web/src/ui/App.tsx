import { useEffect } from 'preact/hooks';
import { api } from '../lib/api';
import { lazyScreen } from '../lib/lazy-screen';
import { me, route, toasts } from '../lib/store';
import { Home } from './Home';
import { ImageViewer } from './ImageViewer';
import { Privacy, PrivacyLink } from './Privacy';
import { ProfileForm } from './Profile';
import { SignInButtons, useLoginResult } from './SignIn';

// Keep the canvas, WebRTC and game screens off the sign-in and home routes.
const HouseApp = lazyScreen('บ้าน', () => import('./House').then((m) => m.HouseApp));

export function App() {
  useLoginResult();
  useEffect(() => {
    api
      .me()
      .then((m) => {
        me.value = m;
      })
      .catch(() => {
        me.value = null;
      });
  }, []);

  const r = route.value;
  let page = null;
  if (r.name === 'privacy') page = <Privacy />;
  else if (me.value === undefined)
    page = (
      <main class="center-page">
        <p class="muted">กำลังโหลด…</p>
      </main>
    );
  else if (!me.value)
    page = (
      <main class="center-page onboard">
        <div class="onboard-intro">
          <img src="/icons/icon-192.png" alt="" width={72} height={72} />
          <h1>ตั้งวง</h1>
          <p>ออฟฟิศพิกเซลน่ารักให้ทีมและเพื่อนมานั่งทำงานด้วยกัน มีห้องส่วนตัวให้เคาะประตู ห้องประชุม แชท คุยเสียง วิดีโอ แชร์จอ และมุมพักเล่นไพ่</p>
          {r.name === 'house' && <p class="pill live">มีคนชวนคุณเข้าบ้าน ตั้งชื่อก่อนแล้วเข้าได้เลย</p>}
        </div>
        <ProfileForm title="คุณชื่ออะไร" />
        <div class="onboard-or">
          <SignInButtons next={location.pathname + location.search} />
        </div>
        <p class="fine centered">
          ตั้งชื่อแล้วระบบจะจำคุณด้วยคุกกี้ในเครื่องนี้ อ่านรายละเอียดที่ <PrivacyLink />
        </p>
      </main>
    );
  else if (r.name === 'house') page = <HouseApp key={r.id} id={r.id} invite={r.invite} />;
  else page = <Home />;

  return (
    <>
      {page}
      <ImageViewer />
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
