//! One house snapshot per call. Identifiers and socket operations stay in the Worker.
use crate::with_buffer;

// Reserve the high bit of each member index for the ping flag. The house admits 50 peers.
const LIMIT: usize = 127;
const DAY: f64 = 86_400_000.0;

// Pairs of (zone, media flags). Zone 0/1/2 is yard/private/common, 3+ is
// a local meeting index. Return zone counts, media counts and sorted occupied sizes.
#[no_mangle]
pub extern "C" fn presence_counts(count: usize) -> i32 {
    if count > LIMIT {
        return -1;
    }
    with_buffer(|buf| {
        let mut sizes = [0u8; 253];
        let mut totals = [0u8; 7];
        let mut rooms = 0;
        for pair in buf[..count * 2].as_chunks::<2>().0 {
            let zone = usize::from(pair[0]);
            totals[zone.min(3)] += 1;
            if zone >= 3 {
                let size = &mut sizes[zone - 3];
                rooms += usize::from(*size == 0);
                *size += 1;
            }
            for bit in 0..3 {
                totals[4 + bit] += (pair[1] >> bit) & 1;
            }
        }
        buf[..7].copy_from_slice(&totals);
        if rooms != 0 {
            let out = &mut buf[7..7 + rooms];
            for (cell, size) in out.iter_mut().zip(sizes.into_iter().filter(|&n| n > 0)) {
                *cell = size;
            }
            out.sort_unstable_by(|a, b| b.cmp(a));
        }
        rooms as i32
    })
}

// Connections use the temporary index of a locked room, or 255 for an unrelated zone.
// Return empty indices in lock order so the host can perform its usual unlock side effects.
#[no_mangle]
pub extern "C" fn empty_meetings(peers: usize, rooms: usize) -> i32 {
    if peers > LIMIT || rooms > 255 {
        return -1;
    }
    with_buffer(|buf| {
        let mut occupied = [false; 256];
        for &slot in &buf[..peers] {
            occupied[usize::from(slot)] = true;
        }
        let mut n = 0;
        for (slot, &used) in occupied[..rooms].iter().enumerate() {
            if !used {
                buf[n] = slot as u8;
                n += 1;
            }
        }
        n as i32
    })
}

// Flushes normally cover five minutes. Pack (start_ms, media_flags) into nine bytes per tab.
// Each eight-byte output row fits behind the input cursor. Restored longer spans fall back
// to usage_days before any writes. Media totals round the full span independently of midnight.
#[no_mangle]
pub extern "C" fn usage_batch(count: usize, end: f64) -> i32 {
    if count > LIMIT || !end.is_finite() {
        return -1;
    }
    let midnight = crate::numeric::thai_midnight(end);
    with_buffer(|buf| {
        let mut media = [0u32; 3];
        for i in 0..count {
            let from = f64::from_le_bytes(buf[i * 9..i * 9 + 8].try_into().unwrap());
            if !from.is_finite() || from < midnight - DAY || from > end {
                return -1;
            }
            let flags = buf[i * 9 + 8];
            let seconds = crate::numeric::usage_seconds(from, end) as u32;
            for (bit, total) in media.iter_mut().enumerate() {
                if flags & (1 << bit) != 0 {
                    *total += seconds;
                }
            }
            let (previous, today) = if from < midnight {
                (
                    crate::numeric::usage_seconds(from, midnight) as u32,
                    crate::numeric::usage_seconds(midnight, end) as u32,
                )
            } else {
                (0, seconds)
            };
            let out = &mut buf[i * 8..i * 8 + 8];
            out[..4].copy_from_slice(&previous.to_le_bytes());
            out[4..].copy_from_slice(&today.to_le_bytes());
        }
        let tail = count * 8;
        buf[tail..tail + 8].copy_from_slice(&midnight.to_le_bytes());
        for (offset, seconds) in media.into_iter().enumerate() {
            let at = tail + 8 + offset * 4;
            buf[at..at + 4].copy_from_slice(&seconds.to_le_bytes());
        }
        0
    })
}

// Eight bytes of elapsed ms followed by a member index with a ping flag.
// A legacy tab can be the freshest, but it must never be closed by this sweep.
#[no_mangle]
pub extern "C" fn stale_tabs(count: usize, stale: f64, lone: f64) -> i32 {
    if count > LIMIT {
        return -1;
    }
    with_buffer(|buf| {
        let mut youngest = [f64::INFINITY; LIMIT];
        let mut ages = [0.; LIMIT];
        for (i, row) in buf[..count * 9].as_chunks::<9>().0.iter().enumerate() {
            let slot = usize::from(row[8] & 127);
            let age = f64::from_le_bytes(row[..8].try_into().unwrap());
            if slot >= count || !age.is_finite() {
                return -1;
            }
            youngest[slot] = youngest[slot].min(age);
            ages[i] = age;
        }
        let mut n = 0;
        for (i, &age) in ages[..count].iter().enumerate() {
            let tag = buf[i * 9 + 8];
            let fresher = youngest[usize::from(tag & 127)] < age;
            if tag & 128 != 0 && age > if fresher { stale } else { lone } {
                buf[n] = i as u8;
                n += 1;
            }
        }
        n as i32
    })
}

// The host writes the rows synchronously. Keep the same rounding for each half-open
// slice, including when a very long restored span needs more than one chunk.
#[no_mangle]
pub extern "C" fn usage_days(mut from: f64, to: f64) -> usize {
    if !from.is_finite() || !to.is_finite() || from >= to {
        return 0;
    }
    with_buffer(|buf| {
        let mut day = crate::numeric::thai_midnight(from);
        buf[..8].copy_from_slice(&day.to_le_bytes());
        let mut count = 0;
        for cell in buf[8..].as_chunks_mut::<4>().0.iter_mut().take(92) {
            let end = to.min(day + DAY);
            let seconds = crate::numeric::usage_seconds(from, end) as u32;
            cell.copy_from_slice(&seconds.to_le_bytes());
            count += 1;
            if end >= to {
                break;
            }
            day += DAY;
            from = end;
        }
        count
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn returns_only_empty_locks_in_room_order() {
        with_buffer(|b| b[..5].copy_from_slice(&[0, 0, 255, 4, 2]));
        assert_eq!(empty_meetings(5, 6), 3);
        with_buffer(|b| assert_eq!(b[..3], [1, 3, 5]));
        assert_eq!(empty_meetings(0, 41), 41);
        assert_eq!(empty_meetings(128, 1), -1);
        assert_eq!(empty_meetings(0, 256), -1);
    }

    #[test]
    fn batch_distinguishes_whole_media_seconds_and_daily_slices() {
        let day = crate::numeric::thai_midnight(0.);
        with_buffer(|b| {
            b[..8].copy_from_slice(&(day - 500.).to_le_bytes());
            b[8] = 3;
            b[9..17].copy_from_slice(&day.to_le_bytes());
            b[17] = 6;
        });
        assert_eq!(usage_batch(2, day + 500.), 0);
        with_buffer(|b| {
            let read = |i: usize| u32::from_le_bytes(b[i..i + 4].try_into().unwrap());
            assert_eq!([read(0), read(4), read(8), read(12)], [1, 1, 0, 1]);
            assert_eq!([read(24), read(28), read(32)], [1, 2, 1]);
            b[..8].copy_from_slice(&(day - DAY - 1.).to_le_bytes());
        });
        assert_eq!(usage_batch(1, day), -1);
        assert_eq!(usage_batch(0, f64::NAN), -1);
        assert_eq!(usage_batch(LIMIT + 1, day), -1);
    }

    #[test]
    fn occupancy_counts_connections_and_sorts_only_occupied_rooms() {
        with_buffer(|b| b[..12].copy_from_slice(&[3, 3, 5, 4, 0, 7, 5, 0, 1, 0, 2, 1]));
        assert_eq!(presence_counts(6), 2);
        with_buffer(|b| assert_eq!(b[..9], [1, 1, 1, 3, 3, 2, 2, 2, 1]));
        assert_eq!(presence_counts(0), 0);
        with_buffer(|b| assert_eq!(b[..7], [0; 7]));
        assert_eq!(presence_counts(LIMIT + 1), -1);
    }

    #[test]
    fn newest_tab_ties_and_non_pinging_clients_survive() {
        with_buffer(|b| {
            for (i, (age, id)) in [
                (91., 128),
                (1., 0),
                (91., 129),
                (91., 129),
                (901., 130),
                (902., 3),
            ]
            .into_iter()
            .enumerate()
            {
                b[9 * i..9 * i + 8].copy_from_slice(&f64::to_le_bytes(age));
                b[9 * i + 8] = id;
            }
        });
        assert_eq!(stale_tabs(6, 90., 900.), 2);
        with_buffer(|b| assert_eq!(b[..2], [0, 4]));
        assert_eq!(stale_tabs(128, 90., 900.), -1);
        with_buffer(|b| b[8] = 127);
        assert_eq!(stale_tabs(1, 90., 900.), -1);
    }

    #[test]
    fn midnight_rounds_each_day_separately_and_limits_the_output() {
        let day = crate::numeric::thai_midnight(0.);
        assert_eq!(usage_days(day - 500., day + 499.), 2);
        with_buffer(|b| assert_eq!(b[8..16], [1, 0, 0, 0, 0, 0, 0, 0]));
        assert_eq!(usage_days(day, day + 93. * DAY), 92);
        assert_eq!(usage_days(day, day), 0);
        assert_eq!(usage_days(f64::NAN, day), 0);
    }
}
