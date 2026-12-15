import { render } from 'preact';
import './styles/app.css';
import './styles/extra.css';
import './styles/journal.css';
import './styles/themes.css';
import { lazyScreen } from './lib/lazy-screen';
import { App } from './ui/App';

const monitor = /^\/admin\/?$/.test(location.pathname);
const Screen = monitor ? lazyScreen('หน้าติดตามระบบ', () => import('./ui/Monitor').then((m) => m.Monitor)) : App;
render(<Screen />, document.getElementById('root')!);

if (!monitor && 'serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
