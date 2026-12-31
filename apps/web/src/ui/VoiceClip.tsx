import { useEffect, useRef, useState } from 'preact/hooks';
import { captureAudio, referenceAudio } from '../lib/capture-audio';
import { monoWav } from '../lib/media-anchor';
import { closeMic, prepareMic, speechNode } from '../lib/speech-input';

/** WebKit builds without MediaRecorder can still capture local 16 kHz PCM. Never connect to transcription. */
export function VoiceClip({ ready }: { ready: (blob: Blob) => void }) {
  const session = useRef<((save: boolean) => void) | null>(null);
  const [seconds, left] = useState<number>();
  const [error, fail] = useState(false);
  useEffect(() => {
    const cancel = () => session.current?.(false);
    window.addEventListener('pagehide', cancel);
    return () => {
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }, []);
  const start = async () => {
    if (session.current) return;
    fail(false);
    left(-1);
    let context: AudioContext | undefined;
    let stream: MediaStream | undefined;
    let mic: AudioWorkletNode | undefined;
    let audio = referenceAudio;
    const chunks: ArrayBuffer[] = [];
    let samples = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = (save: boolean) => {
      if (session.current !== stop) return;
      session.current = null;
      clearTimeout(timer);
      for (const t of stream?.getTracks() ?? []) t.stop();
      closeMic(mic, true);
      void context?.close().catch(() => {});
      left(undefined);
      if (save && samples) ready(monoWav(chunks, samples * 2, 16000, 2));
      else if (save) fail(true);
    };
    const abort = () => {
      if (session.current !== stop) return;
      stop(false);
      fail(true);
    };
    session.current = stop;
    try {
      context = new AudioContext();
      const prepared = prepareMic(context).catch(() => undefined);
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session.current !== stop) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      stream.getAudioTracks()[0]!.addEventListener('ended', () => stop(true), { once: true });
      timer = setTimeout(abort, 10000);
      const module = await prepared;
      if (session.current !== stop) return;
      if (module) audio = captureAudio(module);
      mic = speechNode(context, module, ({ data }) => {
        if (!data || session.current !== stop) return;
        const frame = data.subarray(0, 960000 - samples);
        try {
          chunks.push(audio.pcm16([frame], frame.length));
        } catch {
          return abort();
        }
        samples += frame.length;
        left(Math.ceil(60 - samples / 16000));
        if (samples >= 960000) stop(true);
      });
      mic.onprocessorerror = abort;
      context.createMediaStreamSource(stream).connect(mic);
      mic.connect(context.destination);
      clearTimeout(timer);
      timer = setTimeout(() => stop(true), 60000);
      left(60);
    } catch {
      abort();
    }
  };
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined')
    return <p role="alert">อุปกรณ์นี้อัดคลิปไม่ได้ ลองแนบไฟล์จากเครื่อง</p>;
  return seconds === undefined ? (
    <>
      <p>เบราว์เซอร์นี้อัดได้เฉพาะเสียง สูงสุด 60 วินาที ขออนุญาตผู้ร่วมสนทนาก่อนอัด</p>
      {error && <p role="alert">ไม่ได้รับเสียง ตรวจสิทธิ์ไมค์แล้วลองอีกครั้ง</p>}
      <button class="btn primary" type="button" onClick={start}>
        เริ่มอัดเสียง
      </button>
    </>
  ) : seconds < 0 ? (
    <p role="status">รอการอนุญาตจากเครื่อง…</p>
  ) : (
    <>
      <strong role="status">กำลังอัด · เหลือ {seconds} วินาที</strong>
      <button class="btn stop" type="button" onClick={() => session.current?.(true)}>
        หยุดอัด
      </button>
    </>
  );
}
