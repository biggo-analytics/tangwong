import { isNativeApp } from './standalone';

type Permission = NotificationPermission | 'unsupported';

/** Local reminders never create a push subscription or contact a house. */
export function mediaNotificationPermission(): Permission {
  if (isNativeApp() || typeof Notification === 'undefined' || !Notification.requestPermission) return 'unsupported';
  return Notification.permission;
}

/** Only called by a user gesture in settings, never by a reminder. */
export async function requestMediaNotification(): Promise<Permission> {
  const current = mediaNotificationPermission();
  if (current !== 'default') return current;
  try {
    return await Notification.requestPermission();
  } catch {
    return mediaNotificationPermission();
  }
}

let sequence = 0;

/** Only pass device status here. The lock screen must never show names, links or meeting content. */
export function mediaNotice(text: string): () => void {
  if (!text || mediaNotificationPermission() !== 'granted') return () => {};
  let closed = false;
  let dismiss: () => void;
  const close = () => {
    if (closed) return;
    closed = true;
    try {
      dismiss();
    } catch {
      // A failed notification cleanup must never interrupt a media shutdown.
    }
  };
  // Some mobile browsers only support persistent notifications through an active service worker.
  const mobile = () => {
    if (closed) return;
    const id = ++sequence;
    const send = (body: string) => {
      try {
        navigator.serviceWorker?.controller?.postMessage({ type: 'tw:media', id, body });
      } catch {
        // The in-page warning remains available if the worker has gone away.
      }
    };
    dismiss = () => send('');
    send(text);
  };
  try {
    const notice = new Notification('ตั้งวง', { body: text, lang: 'th', icon: '/icons/icon-192.png' });
    dismiss = () => notice.close();
    notice.onclick = () => {
      if (closed) return;
      close();
      window.focus();
    };
    notice.onerror = mobile;
  } catch {
    mobile();
  }
  return close;
}
