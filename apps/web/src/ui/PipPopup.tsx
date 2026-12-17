import { effect, type ReadonlySignal, signal } from '@preact/signals';
import { render } from 'preact';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { whoHearsMe } from '../world/hearing';
import { ensurePerson } from '../world/people';
import { Icon, Portrait } from './common';

/** The Document Picture-in-Picture API (Chrome and Edge on desktop): a small always-on-top window. */
type PipApi = { requestWindow(opts?: { width?: number; height?: number }): Promise<Window>; window: Window | null };
const pipApi = (): PipApi | undefined =>
  (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;

/** False in Safari and Firefox, where the "pop out" button is not shown. */
export const PIP_SUPPORTED = typeof window !== 'undefined' && 'documentPictureInPicture' in window;

/** True while the mini window is open (the house measures who is talking only then, or in a meeting). */
export const pipOpen = signal(false);

/** Faces shown in the bar before the rest fold into "+N". */
const MAX_FACES = 5;

type Props = {
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  houseName: string;
  self: { uid: string; name: string; look: Parameters<typeof ensurePerson>[2] };
  /** The sids the world plays for me (who hears me), and whether I am in the house call. */
  hearing: { nearby: ReadonlySignal<number[]>; inCall: ReadonlySignal<boolean> };
  onBack: () => void;
};

type Face = { key: string; pid: string; name: string; mic: boolean; talking: boolean };

/** The mini window: a big mic switch, who is in the house (faces with a mic badge), and a way back to the tab. */
function PipBar({ house, media, mesh, houseName, self, hearing, onBack }: Props) {
  const on = media.mic.value;
  const speaking = mesh.speaking.value;
  const faces: Face[] = [
    {
      key: 'me',
      pid: ensurePerson(self.uid, self.name, self.look),
      name: `${self.name} (คุณ)`,
      mic: on,
      talking: on && media.loud.value,
    },
    ...whoHearsMe(house.roster.value, hearing.nearby.value, hearing.inCall.value).map((e) => ({
      key: String(e.sid),
      pid: ensurePerson(e.uid, e.name, e.look),
      name: e.name,
      mic: e.mic,
      talking: e.mic && speaking.has(e.sid),
    })),
  ];
  const talker = faces.find((f) => f.talking);
  const shown = faces.slice(0, MAX_FACES);
  const more = faces.length - shown.length;
  return (
    <div class="pipb">
      <button
        type="button"
        class={`pipb-mic ${on ? 'on' : 'off'}`}
        aria-label={on ? 'ปิดไมค์' : 'เปิดไมค์'}
        aria-pressed={on}
        onClick={() => void media.setMic(!media.mic.value)}
      >
        <Icon name={on ? 'mic' : 'micOff'} />
        <span>{on ? 'เปิดอยู่' : 'ปิดอยู่'}</span>
      </button>
      <div class="pipb-mid">
        <b>{houseName}</b>
        <span class="pipb-sub">
          คุยอยู่ด้วย {faces.length - 1} คน{talker ? ` · ${talker.key === 'me' ? 'คุณ' : talker.name} กำลังพูด` : ''}
        </span>
        <ul class="pipb-faces" aria-label="คนในบ้านตอนนี้">
          {shown.map((f) => (
            <li key={f.key} class={f.talking ? 'talk' : ''} title={`${f.name} · ${f.mic ? 'เปิดไมค์' : 'ปิดไมค์'}`}>
              <Portrait pid={f.pid} />
              <span class={`pipb-badge ${f.mic ? 'on' : 'off'}`}>
                <Icon name={f.mic ? 'mic' : 'micOff'} />
              </span>
            </li>
          ))}
          {more > 0 && <li class="pipb-more">+{more}</li>}
        </ul>
      </div>
      <button type="button" class="pipb-back" onClick={onBack}>
        <Icon name="back" />
        <span>กลับ</span>
      </button>
    </div>
  );
}

/** Copy the page's styles into the mini window, which starts empty. */
function copyStyles(from: Document, to: Document) {
  for (const sheet of Array.from(from.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join('\n');
      const el = to.createElement('style');
      el.textContent = css;
      to.head.append(el);
    } catch {
      // a cross-origin sheet (the fonts) cannot be read: link it instead
      if (sheet.href) {
        const link = to.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        to.head.append(link);
      }
    }
  }
}

type OpenProps = Omit<Props, 'onBack'>;

/** Open the mini window unless it is already open. Needs a click (Chrome allows it only on a user gesture). */
export async function openPip(props: OpenProps): Promise<boolean> {
  const api = pipApi();
  if (!api) return false;
  if (api.window) return true;
  const pip = await api.requestWindow({ width: 380, height: 120 });
  copyStyles(document, pip.document);
  pip.document.title = 'ตั้งวง';
  pip.document.documentElement.dataset.mode = document.documentElement.dataset.mode ?? '';
  pip.document.body.classList.add('pip-body');
  const back = () => {
    window.focus();
    pip.close();
  };
  render(<PipBar {...props} onBack={back} />, pip.document.body);
  pipOpen.value = true;
  pip.addEventListener('pagehide', () => {
    render(null, pip.document.body);
    pipOpen.value = false;
  });
  return true;
}

/** Close the mini window if it is open (leaving the house: it would keep showing a house that is gone). */
export function closePip() {
  pipApi()?.window?.close();
}

/** Open the mini window, or close it when it is already open. Returns false when the browser cannot. */
export async function togglePip(props: OpenProps): Promise<boolean> {
  const api = pipApi();
  if (!api) return false;
  if (api.window) {
    api.window.close();
    return true;
  }
  return openPip(props);
}

/**
 * Pop the mini window out only when I leave the tab with my mic on, and close it when I come back. Chrome calls
 * the "enterpictureinpicture" handler on a tab switch while the page uses the mic, and only if the site setting
 * "Automatic picture-in-picture" allows it (a page cannot open the window by itself without a click). Switching to
 * another app does not count. Returns a cleanup.
 */
export function autoPip(props: () => OpenProps, micOn: () => boolean): () => void {
  const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
  if (!pipApi() || !session) return () => {};
  // Chrome only offers the automatic window to a page that says its mic is live, so keep it told
  const stopMic = effect(() => {
    const on = props().media.mic.value;
    try {
      (session as unknown as { setMicrophoneActive?(on: boolean): void }).setMicrophoneActive?.(on);
    } catch {
      // not supported
    }
  });
  let auto = false;
  const enter = () => {
    if (!micOn()) return;
    void openPip(props())
      .then((ok) => {
        if (ok) auto = true;
      })
      .catch(() => {});
  };
  const back = () => {
    if (document.visibilityState !== 'visible' || !auto) return;
    auto = false;
    pipApi()?.window?.close();
  };
  try {
    session.setActionHandler('enterpictureinpicture' as MediaSessionAction, enter);
  } catch {
    return () => {};
  }
  document.addEventListener('visibilitychange', back);
  try {
    // the mic button Chrome shows for a call
    session.setActionHandler('togglemicrophone' as MediaSessionAction, () => {
      const { media } = props();
      void media.setMic(!media.mic.value);
    });
  } catch {
    // not supported
  }
  return () => {
    stopMic();
    document.removeEventListener('visibilitychange', back);
    try {
      session.setActionHandler('togglemicrophone' as MediaSessionAction, null);
    } catch {
      // not supported
    }
    try {
      session.setActionHandler('enterpictureinpicture' as MediaSessionAction, null);
    } catch {
      // not supported
    }
  };
}
