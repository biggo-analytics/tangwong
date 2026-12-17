import type { OfficeBooking } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';

const utc = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('.000', '')
    .replace(/\.\d+Z$/, 'Z');
export function GoogleCalendarSync({
  house,
  booking,
  room,
}: {
  house: HouseSession;
  booking: OfficeBooking;
  room: string;
}) {
  const [busy, setBusy] = useState(false);
  const link = new URLSearchParams({
    action: 'TEMPLATE',
    text: booking.title,
    location: room,
    details: `${location.origin}/h/${house.id}`,
    dates: `${utc(booking.start)}/${utc(booking.end)}`,
  });
  const add = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/houses/${house.id}/calendar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking: booking.id }),
      });
      if (!res.ok) throw new Error();
      const { url } = (await res.json()) as { url: string };
      if (new URL(url).origin !== 'https://accounts.google.com') throw new Error();
      location.assign(url);
    } catch {
      setBusy(false);
      toast('เชื่อมต่อไม่ได้ ลองเปิดแบบฟอร์ม Google Calendar แทน');
    }
  };
  return (
    <details>
      <summary>เพิ่มลง Google Calendar</summary>
      <p>บันทึกนัดนี้ครั้งเดียวลงปฏิทินของคุณ หากยกเลิกการจอง ให้ลบนัดในปฏิทินด้วย</p>
      <button type="button" class="btn sm" disabled={busy} onClick={add}>
        {busy ? 'กำลังเชื่อมต่อ…' : 'เชื่อม Google และบันทึกนัด'}
      </button>{' '}
      <a target="_blank" rel="noopener noreferrer" href={`https://calendar.google.com/calendar/render?${link}`}>
        เปิดแบบฟอร์ม Google Calendar
      </a>
    </details>
  );
}
