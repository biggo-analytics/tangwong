import type { Summary } from '@tangwong/meeting';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { downloadText } from '../lib/download-text';
import type { HouseSession } from '../lib/house';

const precise = new Intl.DateTimeFormat('th-TH', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Bangkok',
});
export function TranscriptDownload({ house, sum }: { house: HouseSession; sum?: Summary }) {
  const session = useRef<AbortController | undefined>(undefined);
  const [count, update] = useState<number>();
  const [note, setNote] = useState('');
  const room = house.meetAt.value;
  const sid = house.sid.value;
  const connected = house.status.value === 'open';
  useLayoutEffect(
    () => () => {
      session.current?.abort();
      session.current = undefined;
      update(undefined);
    },
    [room, sid, connected],
  );
  async function download() {
    if (session.current || !connected) return;
    const current = new AbortController();
    session.current = current;
    const until = sum?.endedAt ?? house.serverNow() + 1;
    setNote('');
    update(0);
    try {
      const lines = await house.downloadTranscript(sum?.startedAt ?? 0, until, current.signal, update);
      if (current.signal.aborted) return;
      if (!lines.length) return setNote('ไม่พบคำพูดที่บันทึกไว้ในช่วงนี้');
      const content = [
        `บทถอดเสียงอัตโนมัติ · ${sum ? `Daily รอบ ${sum.id}` : 'ห้องประชุม'} · เวลาไทย · ${lines.length} ช่วง`,
        'อาจมีช่วงตกหล่นหรือถอดผิด ตรวจสอบก่อนนำไปใช้หรือส่งต่อ',
        '',
        ...lines.map((m) => `${precise.format(m.at)} · #${m.id} · ${m.name} · ${m.text}`),
      ].join('\n');
      downloadText(`tangwong-${room}-${until}.txt`, 'text/plain;charset=utf-8', `\uFEFF${content}`);
      setNote(`เตรียมไฟล์แล้ว ${lines.length} ช่วง · ไฟล์ที่โหลดจะอยู่ในเครื่องจนกว่าคุณจะลบ`);
    } catch {
      if (!current.signal.aborted) setNote('โหลดไม่ครบ จึงยังไม่สร้างไฟล์ กรุณาลองใหม่');
    } finally {
      if (session.current === current) {
        session.current = undefined;
        update(undefined);
      }
    }
  }
  return (
    <>
      {count === undefined ? (
        <button type="button" class="btn sm" disabled={!connected} onClick={download}>
          {sum ? 'ดาวน์โหลดทั้งรอบ (.txt)' : 'ดาวน์โหลดทุกช่วงที่เก็บไว้ (.txt)'}
        </button>
      ) : (
        <button type="button" class="btn sm" onClick={() => session.current?.abort()}>
          ยกเลิกดาวน์โหลด · {count} ช่วง
        </button>
      )}
      {note && <small role="status">{note}</small>}
    </>
  );
}
