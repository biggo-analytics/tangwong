import { isAndroidApp, isAppleApp, isWindowsApp } from './standalone';

type Failure = 'script_error' | 'render_failed' | 'unhandled_rejection' | 'chunk_failed' | 'unexpected_exit_reported';

// Read only our own version token. Older shells have just the original product marker.
function client() {
  const match = /\bTwBuild\/(ios|macos|android|windows)\/(\d{1,3}\.\d{1,3}\.\d{1,3})\b/.exec(navigator.userAgent);
  if (match) return { platform: match[1], app_version: match[2] };
  if (isAndroidApp()) return { platform: 'android' };
  if (isWindowsApp()) return { platform: 'windows' };
  if (isAppleApp()) return { platform: /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'ios' : 'macos' };
  return { platform: 'web' };
}

export function diagnostics(build: string) {
  const { platform, app_version } = client();
  // Leave three events for the native process. One tab shares its allowance across reloads.
  const max = platform === 'web' ? 5 : 2;
  const key = 'tw-diagnostics';
  let sent = new Set<string>();
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (saved?.build === build && Array.isArray(saved.codes)) sent = new Set(saved.codes);
  } catch {
    /* Private browsing can disable storage. */
  }
  function remember(code: string) {
    sent.add(code);
    try {
      sessionStorage.setItem(key, JSON.stringify({ build, codes: [...sent] }));
    } catch {
      /* In-memory limits still apply. */
    }
  }
  function payload(code: Failure) {
    return { platform, app_version, build, source: code === 'unexpected_exit_reported' ? 'manual' : 'web', code };
  }
  function available(code: Failure) {
    return (
      /^\d{1,13}$/.test(build) &&
      import.meta.env.VITE_CLIENT_ERRORS !== 'off' &&
      !sent.has('paused') &&
      !sent.has(code) &&
      sent.size < max
    );
  }
  async function send(code: Failure) {
    if (!available(code)) return false;
    remember(code);
    try {
      const response = await fetch('/api/client-errors', {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'origin',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload(code)),
        signal: AbortSignal.timeout(4000),
      });
      if (response.status === 410 || response.status === 429 || response.status >= 500) remember('paused');
      return response.status === 204;
    } catch {
      return false;
    }
  }
  function listen() {
    const script = () => void send('script_error');
    const rejection = () => void send('unhandled_rejection');
    const chunk = () => void send('chunk_failed');
    addEventListener('error', script);
    addEventListener('unhandledrejection', rejection);
    addEventListener('vite:preloadError', chunk);
    return () => {
      removeEventListener('error', script);
      removeEventListener('unhandledrejection', rejection);
      removeEventListener('vite:preloadError', chunk);
    };
  }
  return { send, listen, payload, available };
}

export const clientErrors = diagnostics(String(import.meta.env.TW_BUILD));
