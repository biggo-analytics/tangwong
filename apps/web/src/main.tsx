import { render } from 'preact';
import './styles/app.css';
import './styles/extra.css';
import './styles/meeting.css';
import './styles/music.css';
import './styles/journal.css';
import './styles/themes.css';
import { App } from './ui/App';

render(<App />, document.getElementById('root')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
