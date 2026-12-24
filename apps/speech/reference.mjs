// Test image only. Original JavaScript converter for differential tests and timings.
export function reference(bytes) {
  const pcm = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const audio = new Float32Array(bytes.byteLength / 2);
  for (let i = 0; i < audio.length; i++) audio[i] = pcm.getInt16(i * 2, true) / 32768;
  return audio;
}
