import { bangkokClock, dayKey } from '@tangwong/meeting';
import type { ExtraEntry } from '@tangwong/protocol/team';

export const thaiInput = (n: number) => `${dayKey(n)}T${bangkokClock(n)}`;
export const thaiTime = (s: string) => Date.parse(`${s}:00+07:00`);
export const timestamp = (n: number) => thaiInput(n).replace('T', ' ');

const utc = (n: number) =>
  new Date(n)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
/** Fold at 75 UTF-8 octets without breaking a Thai code point. RFC 5545 §3.1. */
function fold(line: string) {
  let n = 0;
  let out = '';
  const encoder = new TextEncoder();
  for (const ch of line) {
    const len = encoder.encode(ch).length;
    if (n + len > 75) {
      out += '\r\n ';
      n = 1;
    }
    out += ch;
    n += len;
  }
  return out;
}
type Schedule = Extract<ExtraEntry, { feature: 'calendar' | 'content' }>;
export function calendarExport(row: Schedule) {
  const { start, end, title, created, id } = row;
  const summary = title.replace(/[\\;,]/g, '\\$&').replace(/[\r\n]/g, ' ');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TangWong//Team//TH',
    'BEGIN:VEVENT',
    `UID:tw-${id}-${created}`,
    `DTSTAMP:${utc(row.updated)}`,
    `DTSTART:${utc(start)}`,
    `DTEND:${utc(end)}`,
    fold(`SUMMARY:${summary}`),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];
  const query = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${utc(start)}/${utc(end)}` });
  return { ics: lines.join('\r\n'), google: `https://calendar.google.com/calendar/render?${query}` };
}
export function downloadText(name: string, type: string, text: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type }));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Conservative, local-only check: the position's accuracy circle must fit within the chosen radius. */
export function withinOffice(
  pinLat: number,
  pinLon: number,
  radius: number,
  coords: Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'accuracy'>,
) {
  const { latitude, longitude, accuracy } = coords;
  if (!(Math.abs(pinLat) <= 90 && Math.abs(pinLon) <= 180 && radius >= 10 && radius <= 5000 && accuracy >= 0))
    return false;
  const rad = Math.PI / 180;
  const a =
    Math.sin(((pinLat - latitude) * rad) / 2) ** 2 +
    Math.cos(pinLat * rad) * Math.cos(latitude * rad) * Math.sin(((pinLon - longitude) * rad) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(a)) + accuracy <= radius;
}
