import { afterEach, describe, expect, it, vi } from 'vitest';
import { tellNativeCall } from '../src/lib/native-call';

const msg = { kind: 'call', who: 'ตุ่น', at: 1700000000000 } as const;
const ua = (v: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(v);

describe('tellNativeCall', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(window, 'webkit');
    Reflect.deleteProperty(window, 'chrome');
  });

  it('sends the three fields to the Mac app', () => {
    const postMessage = vi.fn();
    ua('Mozilla/5.0 (Macintosh) TangWongApple/1');
    Object.assign(window, { webkit: { messageHandlers: { tangwongCall: { postMessage } } } });
    expect(tellNativeCall({ ...msg, who: 'ก'.repeat(80) })).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ kind: 'call', who: 'ก'.repeat(40), at: msg.at });
  });

  it('sends the same message to the Windows app', () => {
    const postMessage = vi.fn();
    ua('Mozilla/5.0 (Windows NT 10.0) TangWongWindows/1');
    Object.assign(window, { chrome: { webview: { postMessage } } });
    expect(tellNativeCall({ ...msg, kind: 'missed' })).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ kind: 'missed', who: 'ตุ่น', at: msg.at });
  });

  it('sends nothing in a browser, the Android app, or an app build without the bridge', () => {
    const postMessage = vi.fn();
    Object.assign(window, {
      webkit: { messageHandlers: { tangwongCall: { postMessage } } },
      chrome: { webview: { postMessage } },
    });
    ua('Mozilla/5.0 Chrome/120');
    expect(tellNativeCall(msg)).toBe(false);
    ua('Mozilla/5.0 TangWongAndroid/1');
    expect(tellNativeCall(msg)).toBe(false);
    expect(postMessage).not.toHaveBeenCalled();
    ua('Mozilla/5.0 TangWongApple/1');
    Reflect.deleteProperty(window, 'webkit');
    expect(tellNativeCall(msg)).toBe(false);
  });

  it('never throws if the app refuses the message', () => {
    ua('Mozilla/5.0 TangWongApple/1');
    Object.assign(window, {
      webkit: {
        messageHandlers: {
          tangwongCall: {
            postMessage: () => {
              throw new Error('gone');
            },
          },
        },
      },
    });
    expect(tellNativeCall(msg)).toBe(false);
  });
});
