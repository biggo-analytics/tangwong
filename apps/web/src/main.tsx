import { render } from 'preact';
import './styles/app.css';
import './styles/extra.css';
import './styles/journal.css';
import './styles/themes.css';
import './styles/controls.css';
import './styles/panel.css';
import { lazyScreen } from './lib/lazy-screen';
import { watchReleases } from './lib/stale-build';
import { App } from './ui/App';
import { StaleBar } from './ui/StaleBar';

const root = document.getElementById('root')!;
// In a customizable select the focused option receives real key events. Keep arrows, Space,
// Enter and Escape in the list, away from map shortcuts, push-to-talk and enclosing dialogs.
// Leave native behavior and keyup intact so a held movement or talk key can still be released.
root.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLOptionElement) event.stopPropagation();
});

const monitor = /^\/admin\/?$/.test(location.pathname);
const Screen = monitor ? lazyScreen('หน้าติดตามระบบ', () => import('./ui/Monitor').then((m) => m.Monitor)) : App;
render(
  <>
    <Screen />
    {monitor && <StaleBar />}
  </>,
  root,
);

if (import.meta.env.PROD) watchReleases(import.meta.env.TW_BUILD);
if (!monitor && 'serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  });
}
