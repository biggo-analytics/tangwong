import { useSignal } from '@preact/signals';
import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import { type CaptionFeed, localCaptions } from '../lib/meeting-captions';
import { type MicHealth, startCapture } from '../lib/meeting-capture';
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
  const health = useSignal<MicHealth>('ok');
  const quota = useSignal(false);
  const preview = useRef<CaptionFeed | undefined>(undefined);
  const partial = useSignal('');
  const unavailable = useSignal(false);
  const captions = enabled && !privateCall && house.liveCaptions.value;
  const line = house.liveLine.value;
  useLayoutEffect(() => {
    if (!line || !captions) {
      house.liveLine.value = null;
      return;
    }
    const timer = setTimeout(() => {
      house.liveLine.value = null;
    }, 6500);
    return () => clearTimeout(timer);
  }, [line, captions]);
  useLayoutEffect(() => {
    unavailable.value = false;
    partial.value = '';
    if (!captions || !input) return;
    const local = localCaptions(
      (text) => {
        partial.value = text;
      },
      () => {
        partial.value = '';
        unavailable.value = true;
      },
    );
    preview.current = local.feed;
    return () => {
      preview.current = undefined;
      local.stop();
    };
  }, [captions, input, room, sid, mode]);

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
    health.value = 'ok';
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
          if (!active) return;
          health.value = 'ok';
          house.missingSpeech.value = true;
          preview.current?.(null);
          if (quota.peek()) return;
          retrying.value = true;
          retry = setTimeout(listen, 5000);
        },
        () => pending.delete(capture),
        (frame) => {
          if (active) preview.current?.(frame);
        },
        (state) => {
          if (active && current === capture) health.value = state;
        },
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
  else if (media.pushToTalk.value && !media.transmitting.value) detail = 'เมื่อกดพูด';
  else if (health.value === 'no-signal') detail = 'ถ้ากำลังพูด ลองเช็กไมค์';
  else if (health.value === 'low') detail = 'เสียงเบา ลองเข้าใกล้ไมค์';
  else if (health.value === 'clipping') detail = 'เสียงดังเกินไป ลองถอยจากไมค์';
  return (
    <>
      <span role="status" class="meet-capture" data-live={!!input && !privateCall && !quota.value && !retrying.value}>
        ถอดเสียง{mode === 'cloud' ? 'บนคลาวด์' : 'ในเครื่อง'} · {detail}
        {captions && unavailable.value && ' · ดูได้เฉพาะคำพูดที่ถอดเสร็จ'}
      </span>
      {captions && (line || partial.value) && (
        <div class="meet-captions" aria-live="polite">
          {line && (
            <div>
              <b>{line.name} · </b>
              {line.text}
            </div>
          )}
          {partial.value && (
            <div>
              <b>ฉัน (ร่าง) · </b>
              {partial.value.slice(-130)}
            </div>
          )}
        </div>
      )}
    </>
  );
}
