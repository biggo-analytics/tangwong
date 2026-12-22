import { afterEach, expect, it, vi } from 'vitest';
import { mediaNotice, mediaNotificationPermission, requestMediaNotification } from '../src/lib/media-notice';

const text = 'ไมค์ยังเปิดอยู่';
function browser(permission: NotificationPermission = 'granted') {
  const postMessage = vi.fn();
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller: { postMessage } } });
  const requestPermission = vi.fn(async () => 'granted');
  const shown: Notice[] = [];
  class Notice {
    static permission = permission;
    static requestPermission = requestPermission;
    onclick?: () => void;
    onerror?: () => void;
    close = vi.fn();
    constructor(
      readonly title: string,
      readonly options: NotificationOptions,
    ) {
      shown.push(this);
    }
  }
  vi.stubGlobal('Notification', Notice);
  return { postMessage, requestPermission, shown };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

it('does not request permission from a reminder and tolerates unsupported or blocked notifications', async () => {
  vi.stubGlobal('Notification', undefined);
  expect(mediaNotificationPermission()).toBe('unsupported');
  expect(await requestMediaNotification()).toBe('unsupported');
  mediaNotice(text)();
  const { shown, requestPermission, postMessage } = browser('denied');
  expect(await requestMediaNotification()).toBe('denied');
  mediaNotice(text)();
  expect(requestPermission).not.toHaveBeenCalled();
  expect(shown).toHaveLength(0);
  expect(postMessage).not.toHaveBeenCalled();
});

it('asks directly on the settings gesture, tolerating a dismissed or failed permission prompt', async () => {
  const { requestPermission } = browser('default');
  mediaNotice(text)();
  expect(requestPermission).not.toHaveBeenCalled();
  const pending = requestMediaNotification();
  expect(requestPermission).toHaveBeenCalledOnce();
  expect(await pending).toBe('granted');
  requestPermission.mockRejectedValueOnce(new Error());
  expect(await requestMediaNotification()).toBe('default');
});

it('closes only its own desktop reminder and focuses this window on click', () => {
  const { shown, postMessage } = browser();
  const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
  const close = mediaNotice(text);
  const closeNext = mediaNotice(text);
  expect(shown[0]).toMatchObject({ title: 'ตั้งวง', options: { body: text, lang: 'th' } });
  expect(shown[0]?.options.data).toBeUndefined();
  shown[0]?.close.mockImplementationOnce(() => {
    throw new Error();
  });
  close();
  close();
  shown[0]?.onerror?.();
  shown[0]?.onclick?.();
  expect(focus).not.toHaveBeenCalled();
  expect(shown[0]?.close).toHaveBeenCalledOnce();
  expect(shown[1]?.close).not.toHaveBeenCalled();
  shown[1]?.onclick?.();
  closeNext();
  expect(shown[1]?.close).toHaveBeenCalledOnce();
  expect(focus).toHaveBeenCalledOnce();
  expect(postMessage).not.toHaveBeenCalled();
});

it('uses independent ids on mobile, also when desktop notifications fail asynchronously', () => {
  const { shown, postMessage } = browser();
  const close = mediaNotice(text);
  shown[0]?.onerror?.();
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission: vi.fn() });
  const closeNext = mediaNotice(text);
  closeNext();
  close();
  const first = postMessage.mock.calls[0]?.[0];
  const second = postMessage.mock.calls[1]?.[0];
  expect(first).toEqual({ type: 'tw:media', id: expect.any(Number), body: text });
  expect(second.id).not.toBe(first.id);
  expect(postMessage.mock.calls).toEqual([[first], [second], [{ ...second, body: '' }], [{ ...first, body: '' }]]);
  postMessage.mockImplementation(() => {
    throw new Error();
  });
  expect(() => mediaNotice(text)()).not.toThrow();
});
