import { isAppleApp, isWindowsApp } from './standalone';

/** Someone calls or asks for you: the words the Mac and Windows apps show on the system notification. */
export type CallKind = 'call' | 'poke' | 'knock' | 'invite' | 'missed';
export interface CallMessage {
  kind: CallKind;
  /** The sender's display name. */
  who: string;
  /** When it happened (ms). */
  at: number;
}

type Handler = { postMessage(message: unknown): void };
interface Bridges {
  webkit?: { messageHandlers?: { tangwongCall?: Handler } };
  chrome?: { webview?: Handler };
}

/**
 * Tell the Mac or Windows app to raise a system notification and bring its window forward. Inside those apps the page
 * has no Web Push, and a Notification is not enough to pull the window up. Returns whether a message was sent; in a
 * browser, the Android app or the iPhone app nothing is sent and the web notices do the work. The app checks that the
 * message comes from our own house page and builds the words itself, so only these three fields are passed.
 */
export function tellNativeCall(m: CallMessage): boolean {
  const w = window as unknown as Bridges;
  const handler = isAppleApp()
    ? w.webkit?.messageHandlers?.tangwongCall
    : isWindowsApp()
      ? w.chrome?.webview
      : undefined;
  if (!handler) return false;
  try {
    handler.postMessage({ kind: m.kind, who: m.who.slice(0, 40), at: m.at });
    return true;
  } catch {
    // an app without the bridge (an older build): the page's own notices remain
    return false;
  }
}
