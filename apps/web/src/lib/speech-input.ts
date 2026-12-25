import { loadAudioModule } from './browser-wasm';
import worklet from './speech-mic.mjs?worker&url';

// Let the worklet start immediately even on a cold cache. A late module can serve the next
// session. Switching filters mid-utterance would discard the previous filter's history.
export async function prepareMic(context: AudioContext) {
  const compilation = loadAudioModule().catch(() => undefined);
  await Promise.all([context.resume(), context.audioWorklet.addModule(worklet)]);
  return Promise.race([compilation, undefined]);
}

export function speechNode(context: AudioContext, module?: WebAssembly.Module) {
  const options: AudioWorkletNodeOptions = { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' };
  if (module) {
    try {
      return new AudioWorkletNode(context, 'standup-mic', { ...options, processorOptions: { module } });
    } catch {
      // Some browsers cannot clone a module into a worklet. Keep the original processor.
    }
  }
  return new AudioWorkletNode(context, 'standup-mic', options);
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
