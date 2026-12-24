//! Anonymous scheduling and automation decisions. Provider credentials, names,
//! resource IDs, event text and calendar dates stay on the host.
use crate::with_buffer;

const DAY: f64 = 86_400_000.0;
const HALF_HOUR: f64 = 1_800_000.0;
const SLOTS: usize = 7 * 16;
const OUTPUT: usize = SLOTS * 8;

fn read(bytes: &[u8]) -> f64 {
    f64::from_le_bytes(bytes[..8].try_into().unwrap())
}

// The host zeroes the 112 result cells before the first chunk. Each chunk
// receives the previous result cells followed by busy pairs. All times are
// millisecond offsets from 09:00 on the first day. -1 marks an excluded slot.
#[no_mangle]
pub extern "C" fn team_free(weekday: u32, elapsed: f64, count: u32) -> u32 {
    with_buffer(|buf| {
        let (output, pairs) = buf.split_at_mut(OUTPUT);
        let count = count as usize;
        if weekday > 6 || count > pairs.len() / 16 {
            return 0;
        }
        let ranges = pairs[..count * 16]
            .as_chunks::<16>()
            .0
            .iter()
            .map(|pair| (read(pair), read(&pair[8..])));
        if ranges
            .clone()
            .any(|(from, to)| !from.is_finite() || !to.is_finite() || from >= to)
        {
            return 0;
        }
        for (index, cell) in output.as_chunks_mut::<8>().0.iter_mut().enumerate() {
            if read(cell) < 0.0 {
                continue;
            }
            let day = index / 16;
            let workday = (weekday as usize + day) % 7;
            let start = day as f64 * DAY + (index % 16) as f64 * HALF_HOUR;
            let busy = matches!(workday, 0 | 6)
                || start <= elapsed
                || ranges
                    .clone()
                    .any(|(from, to)| from < start + HALF_HOUR && start < to);
            let offset = if busy { -1.0 } else { start };
            cell.copy_from_slice(&offset.to_le_bytes());
        }
        1
    })
}

// Row zero contains the still-eligible future slots in first-calendar order.
// Each subsequent row is one anonymous membership mask. Intersect without
// limiting the result until every calendar has been examined.
#[no_mangle]
pub extern "C" fn team_common(width: u32, height: u32) -> u32 {
    with_buffer(|buf| {
        let width = width as usize;
        let height = height as usize;
        if width == 0 || height < 2 || height > buf.len() / width {
            return 0;
        }
        let (eligible, rows) = buf[..width * height].split_at_mut(width);
        for row in rows.chunks_exact(width) {
            for (slot, present) in eligible.iter_mut().zip(row) {
                *slot &= present;
            }
        }
        1
    })
}

// One byte per item: exists, same list/head, then three old and three new
// flags (approved, merged, checks failed). A single pass handles all rules.
// Missing prior PRs do not count as transitions. Only CI can fire again for a new head.
fn transition(flags: u8) -> u8 {
    if flags & 1 == 0 {
        return 1; // new issue or card
    }
    let changed = flags & 2 == 0;
    let before = (flags >> 2) & 7;
    let after = flags >> 5;
    let retry = if changed { 4 } else { 0 };
    let raised = after & (!before | retry);
    (raised << 2) | (u8::from(changed) << 1)
}

#[no_mangle]
pub extern "C" fn team_transitions(count: usize) -> usize {
    with_buffer(|buf| {
        let Some(rows) = buf.get_mut(..count) else {
            return 0;
        };
        for row in rows {
            *row = transition(*row);
        }
        count
    })
}

// Reports carry elapsed milliseconds only. A missing clock is NaN, so that
// zero (started this very instant) remains distinct from an unknown start.
#[no_mangle]
pub extern "C" fn team_report(
    next: u32,
    was_done: u32,
    mut started: f64,
    mut blocked: f64,
    mut total: f64,
    mut completed: f64,
    reported: f64,
) -> u32 {
    let done = next == 2;
    if !done && started.is_nan() {
        started = 0.0;
    }
    if next == 1 {
        if blocked.is_nan() {
            blocked = 0.0;
        }
    } else if !blocked.is_nan() {
        if total.is_nan() {
            total = 0.0;
        }
        total += blocked.max(0.0);
        blocked = f64::NAN;
    }
    if !done {
        completed = f64::NAN;
    } else if completed.is_nan() {
        completed = if was_done != 0 && !reported.is_nan() {
            reported
        } else {
            0.0
        };
    }
    with_buffer(|buf| {
        for (cell, value) in buf
            .as_chunks_mut::<8>()
            .0
            .iter_mut()
            .zip([started, blocked, total, completed])
        {
            cell.copy_from_slice(&value.to_le_bytes());
        }
    });
    4
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn free_slots_keep_half_open_boundaries_and_all_busy_chunks() {
        with_buffer(|b| {
            b[..OUTPUT].fill(0);
            b[OUTPUT..OUTPUT + 8].copy_from_slice(&HALF_HOUR.to_le_bytes());
            b[OUTPUT + 8..OUTPUT + 16].copy_from_slice(&(2.0 * HALF_HOUR).to_le_bytes());
        });
        assert_eq!(team_free(5, -1., 1), 1);
        with_buffer(|b| {
            assert_eq!(read(b), 0.);
            assert_eq!(read(&b[8..]), -1.);
            assert_eq!(read(&b[16..]), 2.0 * HALF_HOUR);
            assert_eq!(read(&b[16 * 8..]), -1.);
            assert_eq!(read(&b[32 * 8..]), -1.);
            assert_eq!(read(&b[48 * 8..]), 3.0 * DAY);
        });
        assert_eq!(team_free(5, 0., 0), 1);
        with_buffer(|b| {
            assert_eq!(read(b), -1.);
            assert_eq!(read(&b[8..]), -1.);
            b[OUTPUT..OUTPUT + 16].fill(0);
        });
        assert_eq!(team_free(5, 0., 1), 0);
        assert_eq!(team_free(5, 0., u32::MAX), 0);
    }

    #[test]
    fn calendar_intersection_accumulates_and_checks_bounds() {
        with_buffer(|b| b[..9].copy_from_slice(&[1, 0, 1, 1, 1, 1, 0, 1, 1]));
        assert_eq!(team_common(3, 3), 1);
        with_buffer(|b| assert_eq!(&b[..3], &[0, 0, 1]));
        assert_eq!(team_common(0, 2), 0);
        assert_eq!(team_common(u32::MAX, 2), 0);
        assert_eq!(team_common(2, u32::MAX), 0);
    }

    #[test]
    fn event_transitions_require_comparable_snapshots() {
        for bits in 0..=u8::MAX {
            let present = bits & 1 != 0;
            let changed = bits & 2 == 0;
            let actual = transition(bits);
            assert_eq!(actual & 1 != 0, !present);
            assert_eq!(actual & 2 != 0, present && changed);
            for flag in [4, 8, 16] {
                let old = bits & flag != 0;
                let new = bits & (flag << 3) != 0;
                assert_eq!(
                    actual & flag != 0,
                    present && new && (!old || flag == 16 && changed)
                );
            }
        }
        with_buffer(|b| b[..4].copy_from_slice(&[0, 1, 3, 255]));
        assert_eq!(team_transitions(4), 4);
        with_buffer(|b| assert_eq!(b[..4], [1, 2, 0, 0]));
        assert_eq!(team_transitions(65537), 0);
    }

    #[test]
    fn task_clocks_accumulate_only_elapsed_blocked_intervals() {
        let none = f64::NAN;
        team_report(1, 0, none, 5., 8., none, 7.);
        with_buffer(|b| {
            assert_eq!(read(b), 0.);
            assert_eq!(read(&b[8..]), 5.);
            assert_eq!(read(&b[16..]), 8.);
            assert!(read(&b[24..]).is_nan());
        });
        team_report(2, 0, 10., 5., 8., none, 7.);
        with_buffer(|b| {
            assert_eq!(read(b), 10.);
            assert!(read(&b[8..]).is_nan());
            assert_eq!(read(&b[16..]), 13.);
            assert_eq!(read(&b[24..]), 0.);
        });
        team_report(2, 1, none, -5., none, none, 7.);
        with_buffer(|b| {
            assert!(read(b).is_nan());
            assert_eq!(read(&b[16..]), 0.);
            assert_eq!(read(&b[24..]), 7.);
        });
    }
}
