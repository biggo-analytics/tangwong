import { type BookingPlan, type OfficeBooking, planBooking } from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

export const workerBooking: BookingPlan = (bookings, booking) => {
  if (bookings.length > 60) return planBooking(bookings, booking);
  const view = scratchView();
  for (let i = 0; i < bookings.length; i++) {
    const item = bookings[i]!;
    const offset = i * 17;
    view.setFloat64(offset, item.start, true);
    view.setFloat64(offset + 8, item.end, true);
    view.setUint8(offset + 16, Number(item.zone === booking.zone) | (Number(item.uid === booking.uid) << 1));
  }
  const n = wasm.office_plan(bookings.length, booking.start, booking.end);
  if (n === -1) return 'overlap';
  if (n === -2) return 'limit';
  if (n !== bookings.length + 1) return planBooking(bookings, booking);
  const indices = bytes();
  const sorted: OfficeBooking[] = [];
  for (let i = 0; i < n; i++) {
    const index = indices[i]!;
    sorted.push(index === bookings.length ? booking : bookings[index]!);
  }
  return sorted;
};
