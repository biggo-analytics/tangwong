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

const MAX_LOG = 80;
const SHOW_LOG = 14;
const entries: string[] = [];
let onLog: (() => void) | null = null;

function stamp() {
  const d = new Date();
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

/** Record a timestamped voice diagnostic event (no-op unless `?voicecheck=1` is enabled). */
export function voiceLog(event: string): void {
  if (!voiceCheckOn()) return;
  const line = `${stamp()} ${event}`;
  entries.push(line);
  if (entries.length > MAX_LOG) entries.splice(0, entries.length - MAX_LOG);
  console.info('[voice]', line);
  onLog?.();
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
    'position:fixed;left:4px;bottom:4px;z-index:99999;margin:0;padding:6px 8px;max-width:96vw;max-height:55vh;overflow:auto;' +
    'font:11px/1.35 ui-monospace,monospace;color:#9f9;background:rgba(0,0,0,.82);border-radius:6px;pointer-events:none;white-space:pre-wrap;overflow-wrap:anywhere';
  document.body.append(box);
  const last = new Map<number, number>();
  let lastRows: string[] = [];
  const render = () => {
    const t = media.rawTrack;
    const mic = t ? `${t.readyState}${t.enabled ? '' : ',off'}${t.muted ? ',MUTED' : ''}` : 'none';
    const sid = typeof mesh.mySid === 'number' ? `  sid=${mesh.mySid}` : '';
    const tail = entries.length ? ['--- events ---', ...entries.slice(-SHOW_LOG)] : [];
    box.textContent = [`voice check${sid}  mic=${mic}  wantMic=${media.mic.value}`, ...lastRows, ...tail].join('\n');
  };
  const tick = async () => {
    const rows = await mesh.check();
    lastRows = rows.map((r) => {
      const grew = r.bytes > (last.get(r.sid) ?? 0);
      last.set(r.sid, r.bytes);
      const role = r.offerer === undefined ? '' : r.offerer ? ' off' : ' ans';
      const rxTrk = r.rxTrack ? ` trk=${r.rxTrack}` : '';
      return `#${r.sid}${role} ${r.state}/${r.ice} rx=${r.bytes}${grew ? '+' : '='} e=${r.energy} ${r.paused ? 'PAUSED ' : ''}${r.muted ? 'mute ' : ''}vol=${r.volume.toFixed(2)} tx=${r.sending}${rxTrk} ${r.path}`;
    });
    render();
  };
  onLog = render;
  const timer = setInterval(() => void tick(), 2000);
  void tick();
  const win = window as unknown as { __voiceCheck?: () => Promise<unknown>; __voiceLog?: () => string[] };
  win.__voiceCheck = () => mesh.check();
  win.__voiceLog = () => [...entries];
  return () => {
    onLog = null;
    clearInterval(timer);
    box.remove();
    delete win.__voiceCheck;
    delete win.__voiceLog;
  };
}
