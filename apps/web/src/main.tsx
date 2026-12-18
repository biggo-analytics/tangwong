import { render } from 'preact';
import './styles/app.css';
import './styles/extra.css';
import './styles/journal.css';
import './styles/themes.css';
import { lazyScreen } from './lib/lazy-screen';
import { watchReleases } from './lib/stale-build';
import { App } from './ui/App';
import { StaleBar } from './ui/StaleBar';

const monitor = /^\/admin\/?$/.test(location.pathname);
const Screen = monitor ? lazyScreen('หน้าติดตามระบบ', () => import('./ui/Monitor').then((m) => m.Monitor)) : App;
render(
  <>
    <Screen />
    {monitor && <StaleBar />}
  </>,
  document.getElementById('root')!,
);

if (import.meta.env.PROD) watchReleases(import.meta.env.TW_BUILD);
if (!monitor && 'serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  });
}
