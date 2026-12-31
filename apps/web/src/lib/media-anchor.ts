/**
 * Chrome sends media-session actions (the automatic mini window, media keys) to one frame only: the top-most frame
 * that has a player. While the house music plays, the only player is the YouTube iframe, so the house page never
 * hears "enterpictureinpicture" and the mini window does not open on a tab switch. A looped silent clip in the page
 * itself makes the page that frame again. It plays nothing audible and holds no microphone or network.
 */

/** Ten seconds of 8 kHz 8-bit mono silence as a WAV file. Longer than Chrome's five-second "short sound" cut-off. */
export function silentWav(seconds = 10): Blob {
  const rate = 8000;
  const n = rate * seconds;
  return monoWav([new Uint8Array(n).fill(128).buffer], n, rate, 1);
}

/** A PCM WAV with one channel. Blob parts avoid copying a full recording into a second buffer. */
export function monoWav(parts: ArrayBuffer[], n: number, rate: number, width: 1 | 2) {
  const buf = new ArrayBuffer(44);
  const v = new DataView(buf);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * width, true); // bytes per second
  v.setUint16(32, width, true); // block align
  v.setUint16(34, 8 * width, true); // bits per sample
  text(36, 'data');
  v.setUint32(40, n, true);
  return new Blob([buf, ...parts], { type: 'audio/wav' });
}

export class MediaAnchor {
  private el: HTMLAudioElement | null = null;
  private url = '';

  get playing() {
    return !!this.el && !this.el.paused;
  }

  start() {
    if (typeof document === 'undefined') return;
    if (!this.el) {
      this.url = URL.createObjectURL(silentWav());
      const el = document.createElement('audio');
      el.src = this.url;
      el.loop = true;
      el.dataset.mediaAnchor = '';
      this.el = el;
    }
    // no autoplay without a click first: the music needed one, so this normally plays
    void this.el.play().catch(() => {});
  }

  stop() {
    if (!this.el) return;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
    this.el = null;
    URL.revokeObjectURL(this.url);
    this.url = '';
  }
}
