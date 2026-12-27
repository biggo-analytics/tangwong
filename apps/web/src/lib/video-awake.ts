// Avoid idle lock while presenting or sending video. Never keep an audio-only call or a hidden screen awake.
export function keepVideoVisible() {
  if (!navigator.wakeLock) return;
  let lock: WakeLockSentinel | undefined;
  let stopped = false;
  let pending = false;
  const release = () => {
    void lock?.release().catch(() => {});
    lock = undefined;
  };
  const sync = async () => {
    if (stopped || document.hidden) return release();
    if (pending || (lock && !lock.released)) return;
    pending = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      if (stopped || document.hidden) release();
    } catch {
      // The OS can decline in low-power mode. No retries until a foreground event.
    } finally {
      pending = false;
    }
  };
  document.addEventListener('visibilitychange', sync);
  addEventListener('tw:active', sync);
  void sync();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', sync);
    removeEventListener('tw:active', sync);
    release();
  };
}
