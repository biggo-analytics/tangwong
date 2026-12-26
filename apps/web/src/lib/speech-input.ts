import { loadAudioModule } from './browser-wasm';
import worklet from './speech-mic.mjs?worker&url';
import { voiceCheckOn, voiceLog } from './voicecheck';

// Let the worklet start immediately even on a cold cache. A late module can serve the next
// session. Switching filters mid-utterance would discard the previous filter's history.
export async function prepareMic(context: AudioContext) {
  const compilation = loadAudioModule().catch(() => undefined);
  await Promise.all([context.resume(), context.audioWorklet.addModule(worklet)]);
  return Promise.race([compilation, undefined]);
}

export function speechNode(
  context: AudioContext,
  module: WebAssembly.Module | undefined,
  receive: (event: MessageEvent<Float32Array | null>) => void,
) {
  const diagnose = voiceCheckOn();
  const options: AudioWorkletNodeOptions = { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' };
  let node: AudioWorkletNode | undefined;
  if (module) {
    try {
      node = new AudioWorkletNode(context, 'standup-mic', { ...options, processorOptions: { module, diagnose } });
    } catch {
      // Some browsers cannot clone a module into a worklet. Keep the original processor.
    }
  }
  if (diagnose) options.processorOptions = { diagnose };
  node ??= new AudioWorkletNode(context, 'standup-mic', options);
  if (!diagnose) node.port.onmessage = receive;
  else {
    node.port.onmessage = (event) => {
      const data = event.data;
      if (data?.filterName) {
        voiceLog('speech-filter', data.rate, data.filterName, data.timed ? 'timed' : 'clock unavailable');
      } else if (data?.times instanceof Float32Array) {
        const times: Float32Array = data.times.sort();
        const ms = (p: number) => times[Math.ceil(times.length * p) - 1]!.toFixed(3);
        voiceLog(
          'speech-block',
          'p95ms',
          ms(0.95),
          'p99ms',
          ms(0.99),
          'over-budget',
          data.overBudget,
          'of',
          times.length,
        );
      } else receive(event);
    };
  }
  return node;
}

export function closeMic(node: AudioWorkletNode | undefined, discard: boolean) {
  if (!node) return;
  if (discard) {
    try {
      node.port.postMessage('discard');
    } catch {
      // The processor may have closed before the user cancelled.
    }
  }
  node.disconnect();
  node.port.close();
}
