import { MAX_FILE_BYTES, type SharedFile } from '@tangwong/protocol';
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { worldWasm } from '../lib/browser-wasm';
import { Modal } from './common';
import './clip.css';

type Source = 'screen' | 'camera' | 'voice';
const LIMIT = 60;
const video = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 12, max: 15 } };

/** The browser owns capture. Only byte counts and elapsed time cross the Wasm boundary. */
export function clipRemaining(used: number, chunk: number, elapsed: number) {
  const ms = Math.min(LIMIT * 1000, Math.max(0, Math.trunc(elapsed)));
  const wasm = worldWasm()?.wasm;
  if (wasm) return wasm.world_clip_remaining(MAX_FILE_BYTES, used, chunk, ms, LIMIT * 1000);
  const left = MAX_FILE_BYTES - used - Math.max(chunk, Math.ceil((MAX_FILE_BYTES * 12) / 100));
  if (left <= 0) return 0;
  const estimate = ms >= 1000 && used ? Math.floor((left * ms) / used) : Infinity;
  return Math.ceil(Math.min(estimate, LIMIT * 1000 - ms) / 1000);
}

function preview(file: Blob, name: string) {
  return { url: URL.createObjectURL(file), file, name };
}

function Playback({ src, audio, name }: { src: string; audio: boolean; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <p role="alert">อุปกรณ์นี้เล่นคลิปชนิดนี้ไม่ได้ ลองเปิดด้วยแอปอื่น</p>;
  return audio ? (
    // biome-ignore lint/a11y/useMediaCaption: voice notes do not include a separate caption track
    <audio controls src={src} aria-label={name} onError={() => setFailed(true)} />
  ) : (
    // biome-ignore lint/a11y/useMediaCaption: locally recorded attachment with native controls
    <video controls playsInline src={src} aria-label={name} onError={() => setFailed(true)} />
  );
}

export function ClipPlayer({ file, url, close }: { file: SharedFile; url: string; close: () => void }) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    let local = '';
    // Only this authenticated request may download the file. Never navigate to an untrusted blob.
    void (async () => {
      try {
        const res = await fetch(url, { signal: abort.signal });
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        if (blob.size !== file.size || blob.size > MAX_FILE_BYTES) throw new Error();
        if (abort.signal.aborted) return;
        local = URL.createObjectURL(blob.slice(0, blob.size, file.type));
        setSrc(local);
      } catch {
        if (!abort.signal.aborted) setError(true);
      }
    })();
    return () => {
      abort.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [file.type, file.size, url]);
  return createPortal(
    <Modal open title="เล่นคลิป" onClose={close}>
      <div class="clip-modal">
        <strong>{file.name}</strong>
        {error ? (
          <p role="alert">โหลดคลิปไม่ได้ ลองตรวจสิทธิ์และเปิดอีกครั้ง</p>
        ) : src ? (
          <Playback name={file.name} src={src} audio={file.type.startsWith('audio/')} />
        ) : (
          <p role="status">กำลังโหลดคลิป…</p>
        )}
      </div>
    </Modal>,
    document.body,
  );
}

export function RecordClip({ attach, close }: { attach: (file: File) => boolean; close: () => void }) {
  const screen = !!navigator.mediaDevices?.getDisplayMedia;
  const supported = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  const [source, choose] = useState<Source>(screen ? 'screen' : 'camera');
  const [mic, setMic] = useState(true);
  const [clip, setClip] = useState<ReturnType<typeof preview> | null>(null);
  const [error, setError] = useState('');
  const [seconds, left] = useState(LIMIT);
  const [mode, setMode] = useState<'idle' | 'asking' | 'recording' | 'stopping'>('idle');
  const session = useRef<{ cancel: () => void; finish: () => void } | null>(null);
  useEffect(() => {
    const cancel = () => {
      session.current?.cancel();
      setMode('idle');
    };
    window.addEventListener('pagehide', cancel);
    return () => {
      window.removeEventListener('pagehide', cancel);
      session.current?.cancel();
    };
  }, []);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );
  async function start() {
    if (session.current) return;
    setError('');
    left(LIMIT);
    setMode('asking');
    const tracks: MediaStreamTrack[] = [];
    let recorder: MediaRecorder | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const release = () => {
      clearInterval(timer);
      clearTimeout(deadline);
      for (const t of tracks) t.stop();
    };
    const cancel = () => {
      cancelled = true;
      session.current = null;
      if (recorder?.state === 'recording') recorder.stop();
      release();
    };
    const finish = () => {
      if (cancelled) return;
      if (!recorder) {
        cancel();
        setMode('idle');
        return;
      }
      if (recorder.state === 'recording') {
        setMode('stopping');
        recorder.stop();
      }
      release();
    };
    session.current = { cancel, finish };
    const add = (stream: MediaStream) => {
      if (cancelled) {
        for (const t of stream.getTracks()) t.stop();
        return false;
      }
      for (const t of stream.getTracks()) {
        tracks.push(t);
        t.addEventListener('ended', finish, { once: true });
      }
      return true;
    };
    try {
      const devices = navigator.mediaDevices;
      if (source === 'screen') {
        if (!add(await devices.getDisplayMedia({ audio: false, video }))) return;
        if (mic && !add(await devices.getUserMedia({ audio: true }))) return;
      } else if (
        !add(
          await devices.getUserMedia({ audio: source === 'voice' || mic, video: source === 'camera' ? video : false }),
        )
      )
        return;
      const kind = source === 'voice' ? 'audio' : 'video';
      const mimeType = [`${kind}/webm`, `${kind}/mp4`].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw new Error();
      const rec = new MediaRecorder(new MediaStream(tracks), {
        mimeType,
        videoBitsPerSecond: 850000,
        audioBitsPerSecond: 64000,
      });
      recorder = rec;
      const parts: Blob[] = [];
      let size = 0;
      let chunk = 0;
      const started = performance.now();
      const remaining = () => clipRemaining(size, chunk, performance.now() - started);
      rec.ondataavailable = (e) => {
        if (cancelled || !e.data.size) return;
        chunk = e.data.size;
        size += chunk;
        if (size <= MAX_FILE_BYTES) parts.push(e.data);
        if (size > MAX_FILE_BYTES || !remaining()) finish();
      };
      rec.onerror = () => {
        if (!cancelled) {
          cancel();
          setMode('idle');
          setError('การอัดหยุดลง ลองอัดใหม่หรือเปลี่ยนแหล่งที่มา');
        }
      };
      rec.onstop = () => {
        if (cancelled) return;
        release();
        session.current = null;
        setMode('idle');
        if (!size || size > MAX_FILE_BYTES) return setError('คลิปว่างหรือใหญ่เกินกำหนด ลองอัดใหม่ให้สั้นลง');
        setClip(preview(new Blob(parts, { type: mimeType }), `clip-${Date.now()}.${mimeType.split('/')[1]}`));
      };
      rec.start(500);
      setMode('recording');
      deadline = setTimeout(finish, LIMIT * 1000);
      timer = setInterval(() => {
        left(remaining());
      }, 250);
    } catch {
      if (cancelled) return;
      cancel();
      setMode('idle');
      setError('เริ่มอัดไม่ได้ ตรวจสิทธิ์กล้อง ไมค์ หรือการแชร์หน้าจอ แล้วลองใหม่');
    }
  }
  return createPortal(
    <Modal open title="อัดคลิปอธิบายงาน" size="sm" onClose={close}>
      <div class="clip-modal">
        {!supported ? (
          <p role="alert">เบราว์เซอร์นี้อัดคลิปไม่ได้ ลองแนบไฟล์จากเครื่องแทน</p>
        ) : clip ? (
          <>
            <Playback src={clip.url} name="ตัวอย่างคลิป" audio={clip.file.type.startsWith('audio/')} />
            <p>คลิปยังอยู่ในเครื่อง ตรวจเนื้อหาก่อนแนบ แล้วกดส่งในแชท</p>
            <div>
              <button type="button" class="btn" onClick={() => setClip(null)}>
                ทิ้งแล้วอัดใหม่
              </button>
              <button
                type="button"
                class="btn primary"
                onClick={() => {
                  if (attach(new File([clip.file], clip.name, { type: clip.file.type }))) close();
                }}
              >
                แนบคลิป
              </button>
            </div>
          </>
        ) : mode === 'idle' ? (
          <>
            <p>อัดได้สูงสุด 60 วินาที ระบบจะหยุดก่อนหากไฟล์ใกล้เต็ม เลี่ยงข้อมูลส่วนตัวและขออนุญาตผู้ที่อยู่ในคลิปก่อน</p>
            <label>
              สิ่งที่ต้องการอัด{' '}
              <select value={source} onChange={(e) => choose(e.currentTarget.value as Source)}>
                {screen && <option value="screen">หน้าจอ ไม่รวมเสียงระบบ</option>}
                <option value="camera">กล้อง</option>
                <option value="voice">เสียงจากไมค์เท่านั้น</option>
              </select>
            </label>
            {source !== 'voice' && (
              <label>
                <input type="checkbox" checked={mic} onChange={(e) => setMic(e.currentTarget.checked)} />{' '}
                อัดเสียงจากไมค์ด้วย
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button type="button" class="btn primary" onClick={() => void start()}>
              เริ่มอัด
            </button>
          </>
        ) : mode === 'recording' ? (
          <>
            <strong role="status">กำลังอัด · เหลือ {seconds} วินาทีโดยประมาณ</strong>
            <button type="button" class="btn stop" onClick={() => session.current?.finish()}>
              หยุดอัด
            </button>
          </>
        ) : (
          <p role="status">{mode === 'asking' ? 'รอการอนุญาตจากเครื่อง…' : 'กำลังเตรียมคลิป…'}</p>
        )}
      </div>
    </Modal>,
    document.body,
  );
}
