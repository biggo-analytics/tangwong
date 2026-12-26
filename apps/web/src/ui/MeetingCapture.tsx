import { useSignal } from '@preact/signals';
import { useLayoutEffect, useMemo } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import { startCapture } from '../lib/meeting-capture';
import '../styles/meeting-capture.css';

type Capture = ReturnType<typeof startCapture>;

export function MeetingCapture({
  house,
  media,
  room,
  privateCall,
}: {
  house: HouseSession;
  media: LocalMedia;
  room: string | null;
  privateCall: boolean;
}) {
  const sid = house.sid.value;
  const mode = house.speechMode.value;
  const enabled = !!room && !!sid && house.speechEnabled.value && house.status.value === 'open';
  const mic = media.mic.value;
  const input = mic && media.micInput.value;
  const retrying = useSignal(false);
  const quota = useSignal(false);

  // A muted mic can still have a final segment in flight. Revoke even these uploads on exit.
  const pending = useMemo(() => new Set<Capture>(), [house, media, room, sid, mode, enabled, privateCall]);
  useLayoutEffect(
    () => () => {
      for (const capture of pending) capture.discard();
      pending.clear();
    },
    [pending],
  );

  useLayoutEffect(() => {
    retrying.value = false;
    quota.value = false;
    if (!enabled || privateCall || !input) return;
    let current: Capture;
    let retry: ReturnType<typeof setTimeout>;
    let active = true;
    const listen = () => {
      retrying.value = false;
      const capture = startCapture(
        input,
        mode,
        async (payload, signal, at) => {
          try {
            await house.submitSpeech(room, sid, payload, signal, at);
          } catch (error) {
            if (active && error instanceof Error && error.message === 'speech_quota') quota.value = true;
            throw error;
          }
        },
        () => {
          if (!active || quota.peek()) return;
          retrying.value = true;
          retry = setTimeout(listen, 5000);
        },
        () => pending.delete(capture),
      );
      current = capture;
      pending.add(current);
    };
    listen();
    return () => {
      active = false;
      clearTimeout(retry);
      if (pending.has(current)) current.stop();
    };
  }, [input, pending]);

  if (!enabled) return null;
  let detail = 'คนในห้องอ่านได้';
  if (privateCall) detail = 'พักระหว่างคอล';
  else if (!mic) detail = 'ปิดไมค์อยู่';
  else if (!input) detail = 'รอไมค์';
  else if (quota.value) detail = 'ไม่มีนาทีคงเหลือ เปลี่ยนไปถอดเสียงในเครื่องได้';
  else if (retrying.value) detail = 'ถอดเสียงสะดุด กำลังลองใหม่';
  else if (media.pushToTalk.value) detail = 'เมื่อกดพูด';
  return (
    <span role="status" class="meet-capture" data-live={!!input && !privateCall && !quota.value && !retrying.value}>
      ถอดเสียง{mode === 'cloud' ? 'บนคลาวด์' : 'ในเครื่อง'} · {detail}
    </span>
  );
}
