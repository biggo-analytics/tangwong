import { effect, type ReadonlySignal, signal } from '@preact/signals';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { type LocalMedia, type MediaKind, mediaDuration } from '../lib/media';
import { MediaAnchor } from '../lib/media-anchor';
import type { MediaPrivacy } from '../lib/media-privacy';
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
  privacy: MediaPrivacy;
  mesh: Mesh;
  houseName: string;
  self: { uid: string; name: string; look: Parameters<typeof ensurePerson>[2] };
  /** The sids the world plays for me (who hears me), and whether I am in the house call. */
  hearing: { nearby: ReadonlySignal<number[]>; inCall: ReadonlySignal<boolean> };
  pip: Window;
  onBack: () => void;
};

type Face = { key: string; pid: string; name: string; mic: boolean; talking: boolean };

/** Keep the timers on the visible window. The main page may be suspended in the background. */
function PipBar({ house, media, privacy, mesh, houseName, self, hearing, pip, onBack }: Props) {
  const on = media.mic.value;
  const cam = media.cam.value;
  const share = media.share.value;
  const active = on || cam || share;
  const reminder = active ? privacy.reminder.value : null;
  const seconds = reminder?.deadline ? Math.max(0, Math.ceil((reminder.deadline - Date.now()) / 1000)) : null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = pip.setInterval(() => tick((n) => n + 1), 1000);
    return () => pip.clearInterval(timer);
  }, [pip, active]);
  const elapsed = (kind: MediaKind) => mediaDuration(Date.now() - media.startedAt(kind));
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
      <div class="pipb-top">
        <button
          type="button"
          class={`pipb-mic ${on ? 'on' : 'off'}`}
          aria-label={on ? 'ปิดไมค์' : 'เปิดไมค์'}
          aria-pressed={on}
          onClick={() => (on ? privacy.off('mic') : void media.setMic(true))}
        >
          <Icon name={on ? 'mic' : 'micOff'} />
          <span>{on ? 'ปิดไมค์' : 'เปิดไมค์'}</span>
          {on && <small>{elapsed('mic')}</small>}
        </button>
        <div class="pipb-mid">
          <b class={reminder ? 'pipb-message' : ''} title={reminder?.text ?? houseName}>
            {seconds === null ? (
              (reminder?.text ?? houseName)
            ) : (
              <span class="pipb-count" role="timer">
                จะปิดทั้งหมดใน {seconds} วินาที
              </span>
            )}
          </b>
          <span class="pipb-sub">
            คุยอยู่ด้วย {faces.length - 1} คน{talker ? ` · ${talker.key === 'me' ? 'คุณ' : talker.name} กำลังพูด` : ''}
          </span>
          {reminder && !reminder.until ? (
            <div class="pipb-actions">
              <button type="button" onClick={() => privacy.acknowledge()}>
                ยังใช้งานอยู่
              </button>
              <button type="button" onClick={() => privacy.acknowledge(true)}>
                เตือนอีก 5 นาที
              </button>
            </div>
          ) : (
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
          )}
        </div>
        <button type="button" class="pipb-back" onClick={onBack}>
          <Icon name="back" />
          <span>กลับ</span>
        </button>
      </div>
      {active && (
        <div class="pipb-stop">
          {cam && (
            <button type="button" aria-label="ปิดกล้อง" onClick={() => privacy.off('cam')}>
              <Icon name="cam" /> ปิดกล้อง
              <small>{elapsed('cam')}</small>
            </button>
          )}
          {share && (
            <button type="button" aria-label="หยุดแชร์จอ" onClick={() => privacy.off('share')}>
              <Icon name="screen" /> หยุดแชร์จอ
              <small>{elapsed('share')}</small>
            </button>
          )}
          <button type="button" class="pipb-stop-all" onClick={() => media.stopBroadcast()}>
            ปิดทั้งหมด
          </button>
        </div>
      )}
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

type OpenProps = Omit<Props, 'onBack' | 'pip'>;
let request = 0;

/** Open the mini window unless it is already open. Needs a click (Chrome allows it only on a user gesture). */
export async function openPip(props: OpenProps): Promise<boolean> {
  const api = pipApi();
  if (!api) return false;
  if (api.window) return true;
  const id = ++request;
  const pip = await api.requestWindow({ width: 396, height: 176 });
  // The visit can end while the browser is creating a window.
  if (id !== request) {
    pip.close();
    return false;
  }
  copyStyles(document, pip.document);
  pip.document.title = 'ตั้งวง';
  pip.document.documentElement.lang = 'th';
  pip.document.documentElement.dataset.mode = document.documentElement.dataset.mode ?? '';
  pip.document.body.classList.add('pip-body');
  const back = () => {
    window.focus();
    pip.close();
  };
  render(<PipBar {...props} pip={pip} onBack={back} />, pip.document.body);
  pipOpen.value = true;
  pip.addEventListener(
    'pagehide',
    () => {
      render(null, pip.document.body);
      if (!api.window || api.window === pip) pipOpen.value = false;
    },
    { once: true },
  );
  return true;
}

/** Close the mini window if it is open (leaving the house: it would keep showing a house that is gone). */
export function closePip() {
  request++;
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

/** The browser decides when a tab switch qualifies for automatic PiP. Do not claim an inactive device. */
export function autoPip(props: () => OpenProps, music?: ReadonlySignal<boolean>): () => void {
  const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
  const api = pipApi();
  if (!api || !session) return () => {};
  let auto = false;
  const enter = () => {
    const current = props();
    const { media } = current;
    if (api.window || auto || !(media.mic.value || media.cam.value || media.share.value)) return;
    auto = true;
    void openPip(current).catch(() => {
      auto = false;
    });
  };
  const back = () => {
    if (document.visibilityState !== 'visible' || !auto) return;
    auto = false;
    closePip();
  };
  try {
    session.setActionHandler('enterpictureinpicture' as MediaSessionAction, enter);
  } catch {
    return () => {};
  }
  const capture = session as MediaSession & {
    setMicrophoneActive?(on: boolean): void;
    setCameraActive?(on: boolean): void;
  };
  const report = (kind: 'setMicrophoneActive' | 'setCameraActive', on: boolean) => {
    try {
      capture[kind]?.(on);
    } catch {
      // Some browsers support PiP without capture status.
    }
  };
  const stopMic = effect(() => report('setMicrophoneActive', props().media.mic.value));
  // with the house music on, keep this page the one Chrome sends the mini-window action to (see media-anchor.ts)
  const anchor = new MediaAnchor();
  const stopAnchor = effect(() => {
    const { media } = props();
    const live = media.mic.value || media.cam.value || media.share.value;
    if (live && music?.value) anchor.start();
    else anchor.stop();
  });
  const stopCam = effect(() => report('setCameraActive', props().media.cam.value));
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
    stopCam();
    stopAnchor();
    anchor.stop();
    report('setMicrophoneActive', false);
    report('setCameraActive', false);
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
