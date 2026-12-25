import type { VoiceFx as FxId } from '@tangwong/protocol';

/** The voice changer's effect: '' is the plain voice (nothing is built, the mic goes out as it is). */
export type VoiceFx = '' | FxId;

/** The choices in the voice settings, in the order they are shown (3 x 2). */
export const VOICE_FX_OPTIONS: { id: VoiceFx; name: string; icon: string; line: string }[] = [
  { id: '', name: 'ปกติ', icon: '🙂', line: 'fxNormal' },
  { id: 'robot', name: 'หุ่นยนต์', icon: '🤖', line: 'fxRobot' },
  { id: 'high', name: 'เสียงเล็ก', icon: '🐿️', line: 'fxUp' },
  { id: 'low', name: 'เสียงใหญ่', icon: '🐻', line: 'fxDown' },
  { id: 'radio', name: 'วิทยุ', icon: '📻', line: 'fxRadio' },
  { id: 'echo', name: 'ก้อง', icon: '⛰️', line: 'fxEcho' },
];

export function fxName(fx: VoiceFx): string {
  return VOICE_FX_OPTIONS.find((o) => o.id === fx)?.name ?? '';
}

export function fxIcon(fx: VoiceFx): string {
  return VOICE_FX_OPTIONS.find((o) => o.id === fx)?.icon ?? '';
}

/** A stored or received value as a known effect ('' for anything else). */
export function asFx(x: unknown): VoiceFx {
  return VOICE_FX_OPTIONS.some((o) => o.id === x) ? (x as VoiceFx) : '';
}

/** What an effect is made of, in signal order (pure, so it can be checked without any audio). */
export type FxStage = 'ring' | 'comb' | 'pitch-up' | 'pitch-down' | 'highpass' | 'lowpass' | 'clip' | 'gain' | 'echo';

export function fxStages(fx: VoiceFx): FxStage[] {
  switch (fx) {
    case 'robot':
      return ['ring', 'comb'];
    case 'high':
      return ['pitch-up'];
    case 'low':
      return ['pitch-down'];
    case 'radio':
      return ['highpass', 'lowpass', 'clip', 'gain'];
    case 'echo':
      return ['echo'];
    default:
      return [];
  }
}

/** About +5 / -5 semitones. */
const SEMI = 5;
const UP = 2 ** (SEMI / 12);
const DOWN = 2 ** (-SEMI / 12);
/** Pitch shifter: how long one delay sweep lasts and how long the crossfade between the two lines is (s). */
const SWEEP = 0.1;
const FADE = 0.04;

/** A built effect: connect `output` onward; `stop` ends its oscillators and disconnects everything. */
export interface FxGraph {
  output: AudioNode;
  stop: () => void;
}

/** A soft-clip curve (tanh) for the radio's light distortion. */
function clipCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * drive);
  }
  return c;
}

/** One sweep of delay time for the pitch shifter: a ramp over SWEEP (down: 0..1, up: 1..0), then rest (a cycle is 2*SWEEP-2*FADE). */
function sweepBuffer(ctx: BaseAudioContext, up: boolean): AudioBuffer {
  const a = Math.round(SWEEP * ctx.sampleRate);
  const total = a + Math.round((SWEEP - 2 * FADE) * ctx.sampleRate);
  const buf = ctx.createBuffer(1, total, ctx.sampleRate);
  const p = buf.getChannelData(0);
  for (let i = 0; i < a; i++) p[i] = up ? 1 - i / a : i / a;
  return buf;
}

/** Fade in over FADE, hold, fade out over FADE (equal power), then silence for the rest of the cycle. */
function fadeBuffer(ctx: BaseAudioContext): AudioBuffer {
  const a = Math.round(SWEEP * ctx.sampleRate);
  const f = Math.round(FADE * ctx.sampleRate);
  const total = a + Math.round((SWEEP - 2 * FADE) * ctx.sampleRate);
  const buf = ctx.createBuffer(1, total, ctx.sampleRate);
  const p = buf.getChannelData(0);
  for (let i = 0; i < a; i++) {
    if (i < f) p[i] = Math.sqrt(i / f);
    else if (i < a - f) p[i] = 1;
    else p[i] = Math.sqrt(1 - (i - (a - f)) / f);
  }
  return buf;
}

/**
 * Build the effect between `input` and the returned `output` (the plain voice has no nodes: output is the input).
 * Plain WebAudio only. The pitch shifter is the two-delay-line crossfade kind: two delays swept by a ramp (the delay
 * shrinking or growing at a steady rate is what shifts the pitch), each faded in and out so the jump back is hidden.
 * Its delay stays under ~35 ms, so the voice is not noticeably late.
 */
export function buildFx(ctx: BaseAudioContext, input: AudioNode, fx: VoiceFx): FxGraph {
  const nodes: AudioNode[] = [];
  const sources: (AudioScheduledSourceNode & { stop: (t?: number) => void })[] = [];
  const add = <T extends AudioNode>(n: T): T => {
    nodes.push(n);
    return n;
  };
  const start = <T extends AudioScheduledSourceNode>(n: T, at = 0): T => {
    n.start(at);
    sources.push(n);
    return n;
  };
  let out: AudioNode = input;

  for (const stage of fxStages(fx)) {
    switch (stage) {
      case 'ring': {
        // ring modulation: the voice times a ~55 Hz sine (the oscillator drives the gain of a gain node held at 0)
        const g = add(ctx.createGain());
        g.gain.value = 0;
        const osc = add(ctx.createOscillator());
        osc.type = 'sine';
        osc.frequency.value = 55;
        osc.connect(g.gain);
        start(osc);
        out.connect(g);
        out = g;
        break;
      }
      case 'comb': {
        // a short delay fed back on itself, mixed with the dry voice: the metallic ring
        const mix = add(ctx.createGain());
        const d = add(ctx.createDelay(0.1));
        d.delayTime.value = 0.011;
        const fb = add(ctx.createGain());
        fb.gain.value = 0.45;
        out.connect(mix);
        out.connect(d);
        d.connect(fb);
        fb.connect(d);
        d.connect(mix);
        out = mix;
        break;
      }
      case 'pitch-up':
      case 'pitch-down': {
        const up = stage === 'pitch-up';
        // the delay moves by (ratio - 1) * SWEEP over one sweep: that is the rate the pitch changes by
        const depth = Math.abs((up ? UP : DOWN) - 1) * SWEEP;
        const sweep = sweepBuffer(ctx, up);
        const fade = fadeBuffer(ctx);
        const mix = add(ctx.createGain());
        const offset = SWEEP - FADE;
        for (const at of [0, offset]) {
          const mod = add(ctx.createBufferSource());
          mod.buffer = sweep;
          mod.loop = true;
          const modGain = add(ctx.createGain());
          modGain.gain.value = depth;
          const d = add(ctx.createDelay(1));
          d.delayTime.value = 0;
          mod.connect(modGain);
          modGain.connect(d.delayTime);
          const fd = add(ctx.createBufferSource());
          fd.buffer = fade;
          fd.loop = true;
          const level = add(ctx.createGain());
          level.gain.value = 0;
          fd.connect(level.gain);
          out.connect(d);
          d.connect(level);
          level.connect(mix);
          start(mod, ctx.currentTime + at);
          start(fd, ctx.currentTime + at);
        }
        out = mix;
        break;
      }
      case 'highpass':
      case 'lowpass': {
        const f = add(ctx.createBiquadFilter());
        f.type = stage;
        f.frequency.value = stage === 'highpass' ? 400 : 3000;
        out.connect(f);
        out = f;
        break;
      }
      case 'clip': {
        const w = add(ctx.createWaveShaper());
        w.curve = clipCurve(3);
        out.connect(w);
        out = w;
        break;
      }
      case 'gain': {
        const g = add(ctx.createGain());
        g.gain.value = 0.9;
        out.connect(g);
        out = g;
        break;
      }
      case 'echo': {
        // dry voice plus a 250 ms delay that feeds back (0.35) on itself
        const mix = add(ctx.createGain());
        const d = add(ctx.createDelay(1));
        d.delayTime.value = 0.25;
        const fb = add(ctx.createGain());
        fb.gain.value = 0.35;
        out.connect(mix);
        out.connect(d);
        d.connect(fb);
        fb.connect(d);
        d.connect(mix);
        out = mix;
        break;
      }
    }
  }

  return {
    output: out,
    stop: () => {
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          // already stopped
        }
      }
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          // already disconnected
        }
      }
    },
  };
}
