//! Pure event and LINE calculations. Identities, private text, group links, the
//! Bangkok day and all durable writes stay in the Worker.
use crate::with_buffer;

const WEEK: f64 = 7. * 86_400_000.;

// Bangkok has no DST. Store the complete series in one call, or reject it
// before the caller reserves any slots. Outputs are little-endian f64 dates.
#[no_mangle]
pub extern "C" fn event_times(at: f64, weeks: usize, earliest: f64, latest: f64) -> i32 {
    if !(1..=8).contains(&weeks)
        || !at.is_finite()
        || at.fract() != 0.
        || !(earliest <= at && at + (weeks - 1) as f64 * WEEK <= latest)
    {
        return -1;
    }
    with_buffer(|buf| {
        for (i, row) in buf.as_chunks_mut::<8>().0[..weeks].iter_mut().enumerate() {
            row.copy_from_slice(&(at + i as f64 * WEEK).to_le_bytes());
        }
    });
    weeks as i32
}

// 0 = cleared, 1 = yes, 2 = maybe, 3 = no, 4 = waiting.
// The caller applies buf[0] to the person replying, removes their old
// position, then admits exactly the returned prefix of the remaining FIFO.
// -1 = unchanged (in particular a repeated yes never loses its place).
const YES: u32 = 1;
const WAITING: u32 = 4;

#[no_mangle]
pub extern "C" fn event_reply(
    old: u32,
    answer: u32,
    accepted: u32,
    waiting: u32,
    capacity: u32,
) -> i32 {
    if old > WAITING
        || answer >= WAITING
        || capacity > 50
        || (old == WAITING && waiting == 0)
        || (old == YES && accepted == 0)
    {
        return -2;
    }
    if old == answer || (old == WAITING && answer == YES) {
        return -1;
    }
    let occupied = accepted - u32::from(old == YES);
    let ahead = waiting - u32::from(old == WAITING);
    let free = capacity.saturating_sub(occupied);
    let promote = free.min(ahead);
    let next = if answer == YES && capacity > 0 && free == promote {
        WAITING
    } else {
        answer
    };
    with_buffer(|buf| buf[0] = next as u8);
    promote as i32
}

// Count UTF-16 code units, as JS and LINE do. Reviewed reports must be
// delivered verbatim. Ordinary announcements may end before a split emoji.
#[no_mangle]
pub extern "C" fn line_payload_length(
    units: u32,
    limit: u32,
    last_unit: u32,
    reviewed: u32,
) -> i32 {
    if limit == 0 || limit > i32::MAX as u32 {
        return -1;
    }
    if units <= limit {
        return units as i32;
    }
    if reviewed != 0 {
        return -1;
    }
    (limit - u32::from((0xd800..=0xdbff).contains(&last_unit))) as i32
}

// Shared daily quota, with a lower ceiling for announcements. Refuse a
// malformed stored count until the Bangkok day rolls over.
#[no_mangle]
pub extern "C" fn line_next_count(same_day: u32, sent: f64, ceiling: u32) -> u32 {
    let count = if same_day == 0 { 0. } else { sent };
    if count < 0. || count.fract() != 0. || count >= ceiling as f64 {
        return 0;
    }
    count as u32 + 1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn weekly_is_inclusive_and_atomic() {
        let at = 1_810_000_000_000.;
        let end = at + 7. * WEEK;
        assert_eq!(event_times(at, 8, at, end), 8);
        with_buffer(|buf| {
            for (i, row) in buf.as_chunks::<8>().0[..8].iter().enumerate() {
                assert_eq!(f64::from_le_bytes(*row), at + i as f64 * 604_800_000.);
            }
        });
        assert_eq!(event_times(at, 8, at, end - 1.), -1);
        assert_eq!(event_times(at, 1, at + 1., end), -1);
        assert_eq!(event_times(at, 1, at, at), 1);
        assert_eq!(event_times(at, 0, at, end), -1);
        assert_eq!(event_times(at, 9, at, end + WEEK), -1);
        assert_eq!(event_times(f64::NAN, 1, at, end), -1);
    }

    #[test]
    fn fifo_has_priority_and_replies_are_idempotent() {
        let next = || with_buffer(|buf| buf[0] as u32);
        assert_eq!(event_reply(0, YES, 2, 1, 2), 0);
        assert_eq!(next(), WAITING);
        assert_eq!(event_reply(WAITING, YES, 2, 2, 2), -1);
        assert_eq!(event_reply(YES, YES, 2, 2, 2), -1);
        assert_eq!(event_reply(WAITING, 2, 2, 2, 2), 0);
        assert_eq!(next(), 2);
        assert_eq!(event_reply(YES, 0, 2, 2, 2), 1);
        assert_eq!(next(), 0);
        assert_eq!(event_reply(YES, 3, 2, 2, 2), 1);
        assert_eq!(next(), 3);
        assert_eq!(event_reply(0, YES, 0, 2, 2), 2);
        assert_eq!(next(), WAITING);
        assert_eq!(event_reply(3, YES, 0, 2, 3), 2);
        assert_eq!(next(), YES);
        assert_eq!(event_reply(2, YES, 80, 0, 0), 0);
        assert_eq!(next(), YES);
        assert_eq!(event_reply(0, 0, 0, 0, 0), -1);
        assert_eq!(event_reply(WAITING, 0, 1, 0, 1), -2);
    }

    #[test]
    fn line_payload_and_daily_limits() {
        assert_eq!(line_payload_length(4900, 4900, 0, 1), 4900);
        assert_eq!(line_payload_length(4901, 4900, 0, 1), -1);
        assert_eq!(line_payload_length(4901, 4900, 0xd83d, 0), 4899);
        assert_eq!(line_payload_length(4902, 4900, 0xde00, 0), 4900);
        assert_eq!(line_next_count(1, 19., 20), 20);
        assert_eq!(line_next_count(1, 20., 20), 0);
        assert_eq!(line_next_count(1, 20., 40), 21);
        assert_eq!(line_next_count(1, 40., 40), 0);
        assert_eq!(line_next_count(0, 40., 40), 1);
        assert_eq!(line_next_count(1, f64::NAN, 40), 0);
    }
}
