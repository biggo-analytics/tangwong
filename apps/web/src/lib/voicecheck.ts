import type { LocalMedia } from './media';
import type { Mesh } from './rtc';

/** Switched on with `?voicecheck=1` (remembered in this browser) or `localStorage['tw-voicecheck'] = '1'`; off for everyone else. */
export function voiceCheckOn(): boolean {
  try {
    if (new URLSearchParams(location.search).get('voicecheck') === '1') localStorage.setItem('tw-voicecheck', '1');
    if (new URLSearchParams(location.search).get('voicecheck') === '0') localStorage.removeItem('tw-voicecheck');
    return localStorage.getItem('tw-voicecheck') === '1';
  } catch {
    return false;
  }
}

/**
 * A small readout for finding out why someone cannot hear someone: for each link, its state, the bytes and sound that
 * arrived (they should keep growing while the other talks), whether the speaker element plays, and what my own mic
 * is doing. Only shown when {@link voiceCheckOn}; returns the function that takes it down.
 */
export function mountVoiceCheck(mesh: Mesh, media: LocalMedia): () => void {
  if (!voiceCheckOn()) return () => undefined;
  const box = document.createElement('pre');
  box.className = 'voice-check';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText =
    'position:fixed;left:4px;bottom:4px;z-index:99999;margin:0;padding:6px 8px;max-width:96vw;overflow:auto;' +
    'font:11px/1.35 ui-monospace,monospace;color:#9f9;background:rgba(0,0,0,.78);border-radius:6px;pointer-events:none;white-space:pre-wrap;overflow-wrap:anywhere';
  document.body.append(box);
  const last = new Map<number, number>();
  const tick = async () => {
    const t = media.rawTrack;
    const mic = t ? `${t.readyState}${t.enabled ? '' : ',off'}${t.muted ? ',MUTED' : ''}` : 'none';
    const rows = await mesh.check();
    const lines = rows.map((r) => {
      const grew = r.bytes > (last.get(r.sid) ?? 0);
      last.set(r.sid, r.bytes);
      return `#${r.sid} ${r.state}/${r.ice} rx=${r.bytes}${grew ? '+' : '='} e=${r.energy} ${r.paused ? 'PAUSED ' : ''}${r.muted ? 'mute ' : ''}vol=${r.volume.toFixed(2)} tx=${r.sending} ${r.path}`;
    });
    box.textContent = [`voice check  mic=${mic}  wantMic=${media.mic.value}`, ...lines].join('\n');
  };
  const timer = setInterval(() => void tick(), 2000);
  void tick();
  (window as unknown as { __voiceCheck?: () => Promise<unknown> }).__voiceCheck = () => mesh.check();
  return () => {
    clearInterval(timer);
    box.remove();
    delete (window as unknown as { __voiceCheck?: () => Promise<unknown> }).__voiceCheck;
  };
}
