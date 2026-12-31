//! Pure policies. Use f64 for JS dates and counters. Keep identities, attachment
//! mutation and atomic SQLite writes on the host side.
use crate::with_buffer;

#[no_mangle]
pub extern "C" fn token_balance(elapsed: f64, remaining: f64, rate: f64, capacity: f64) -> f64 {
    (remaining + elapsed.max(0.) * rate / 1000.).min(capacity) - 1.
}

// A negative result means rejection, zero means reset the window before accepting.
#[no_mangle]
pub extern "C" fn frame_window(elapsed: f64, count: f64, limit: f64) -> f64 {
    let used = if elapsed >= 1000. { 0. } else { count };
    if used >= limit {
        -1.
    } else if elapsed >= 1000. {
        0.
    } else {
        used + 1.
    }
}

#[no_mangle]
pub extern "C" fn thai_midnight(ms: f64) -> f64 {
    ((ms + 25_200_000.) / 86_400_000.).floor() * 86_400_000. - 25_200_000.
}
#[no_mangle]
pub extern "C" fn thai_hour(ms: f64) -> f64 {
    ((ms - thai_midnight(ms)) / 3_600_000.).floor()
}
// Unix day zero was Thursday. Check today through the same weekday next week,
// keeping the meeting contract's inclusive one-minute grace period.
#[no_mangle]
pub extern "C" fn next_daily(now: f64, minute: u32, weekdays: u32) -> f64 {
    if minute >= 1440 || weekdays & 127 == 0 || !now.is_finite() {
        return f64::NAN;
    }
    let midnight = thai_midnight(now);
    let weekday = ((midnight + 25_200_000.) / 86_400_000. + 4.).rem_euclid(7.) as u32;
    for offset in 0..=7 {
        let at = midnight + f64::from(offset) * 86_400_000. + f64::from(minute) * 60_000.;
        if weekdays & (1 << ((weekday + offset) % 7)) != 0 && at >= now - 60_000. {
            return at;
        }
    }
    f64::NAN
}

#[no_mangle]
pub extern "C" fn usage_seconds(from: f64, to: f64) -> f64 {
    ((to - from) / 1000.).round()
}
#[no_mangle]
pub extern "C" fn window_start(ms: f64, width: f64) -> f64 {
    (ms / width).floor() * width
}
#[no_mangle]
pub extern "C" fn bin_width(hours: f64, window: f64) -> f64 {
    if hours == 1. {
        window
    } else if hours == 24. {
        3_600_000.
    } else {
        21_600_000.
    }
}

pub(super) fn latency_candidate(http: f64, ms: f64) -> bool {
    http >= 20. && ms / http >= 500.
}

#[no_mangle]
pub extern "C" fn incident_flags(
    http: f64,
    errors: f64,
    ms: f64,
    voice: f64,
    jitter: f64,
    leave: f64,
    abnormal: f64,
) -> u32 {
    let mut flags = 0;
    if http >= 20. && errors / http > 0.01 {
        flags |= 1
    }
    if latency_candidate(http, ms) {
        flags |= 2
    }
    if voice >= 10. && jitter / voice > 0.2 {
        flags |= 4
    }
    if leave >= 10. && abnormal / leave > 0.2 {
        flags |= 8
    }
    flags
}
#[no_mangle]
pub extern "C" fn is_slow(mean: f64, ms: f64, count: f64) -> u32 {
    u32::from(count >= 50. && mean > 2. * ms / count)
}

#[no_mangle]
pub extern "C" fn plan_fits(
    members: f64,
    rooms: f64,
    bytes: f64,
    max_members: f64,
    max_rooms: f64,
    mb: f64,
) -> u32 {
    u32::from(members <= max_members && rooms <= max_rooms && bytes <= mb * 1_000_000.)
}
#[no_mangle]
pub extern "C" fn speech_exceeds(
    used: f64,
    pending: f64,
    bytes: f64,
    minutes: f64,
    rate: f64,
) -> u32 {
    u32::from(used + pending + bytes > minutes * 60. * rate)
}

fn month_length(year: i32, month: i32) -> i32 {
    match month {
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

// A civil timestamp in Bangkok has no DST transitions. Preserve time of day
// and clamp only once, in the target month (not at intervening month ends).
#[no_mangle]
pub extern "C" fn period_end(start: f64, year: i32, month: i32, day: i32, annual: u32) -> f64 {
    let mut y = year;
    let mut m = month;
    let mut days = 0;
    for _ in 0..if annual == 1 { 12 } else { 1 } {
        days += month_length(y, m);
        if m == 12 {
            m = 1;
            y += 1;
        } else {
            m += 1
        }
    }
    days -= (day - month_length(y, m)).max(0);
    start + f64::from(days) * 86_400_000.
}

#[no_mangle]
pub extern "C" fn amount_ok(n: f64, max: f64) -> u32 {
    u32::from(n > 0. && n <= max && n <= 9_007_199_254_740_991. && n.trunc() == n)
}

// NaN distinguishes invalid input from a valid transaction which does not balance.
#[no_mangle]
pub extern "C" fn ledger_sum(count: u32, initial: f64) -> f64 {
    with_buffer(|b| {
        let Some(data) = b.get(..(count as usize).saturating_mul(8)) else {
            return f64::NAN;
        };
        data.as_chunks::<8>()
            .0
            .iter()
            .try_fold(initial, |sum, v| {
                let amount = f64::from_le_bytes(*v);
                (amount != 0. && amount.abs() <= 9_007_199_254_740_991. && amount.trunc() == amount)
                    .then_some(sum + amount)
            })
            .unwrap_or(f64::NAN)
    })
}

#[no_mangle]
pub extern "C" fn sfu_route(grouped: u32, meeting: u32, call: u32) -> u32 {
    if grouped != 0 {
        0
    } else if meeting != 0 {
        1
    } else if call != 0 {
        2
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn sfu_capacity(ready: u32, open: u32, requested: u32, max: u32) -> u32 {
    u32::from(ready != 0 && open.saturating_add(requested) <= max)
}

#[no_mangle]
pub extern "C" fn image_matches(kind: u32, len: u32) -> u32 {
    with_buffer(|b| {
        let h = &b[..len.min(64) as usize];
        let good = match kind {
            0 => h.starts_with(b"\x89PNG\r\n\x1a\n"),
            1 => h.starts_with(b"\xff\xd8\xff"),
            2 => h.starts_with(b"GIF87a") || h.starts_with(b"GIF89a"),
            3 => h.starts_with(b"RIFF") && h.get(8..12) == Some(b"WEBP"),
            4 if h.get(4..8) == Some(b"ftyp") => {
                let end = h
                    .len()
                    .min(u32::from_be_bytes(h[..4].try_into().unwrap()) as usize);
                (8..end).step_by(4).any(|i| {
                    i != 12 && i + 4 <= end && (&h[i..i + 4] == b"avif" || &h[i..i + 4] == b"avis")
                })
            }
            5 => h.starts_with(b"%PDF-"),
            _ => false,
        };
        u32::from(good)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn counters_do_not_reset_early() {
        assert_eq!(frame_window(999., 20., 20.), -1.);
        assert_eq!(frame_window(1000., 20., 20.), 0.);
        assert_eq!(token_balance(-1., 0., 20., 30.), -1.);
        assert_eq!(token_balance(50., 0., 20., 30.), 0.);
        assert_eq!(incident_flags(100., 1., 50000., 10., 2., 10., 2.), 2);
        assert_eq!(incident_flags(100., 2., 49999., 10., 3., 10., 3.), 13);
    }
    #[test]
    fn standup_grace_and_weekly_rollover() {
        let thu = 1 << 4;
        let at = 2. * 3_600_000.;
        assert_eq!(next_daily(at + 60_000., 540, thu), at);
        assert_eq!(next_daily(at + 60_001., 540, thu), at + 7. * 86_400_000.);
        assert!(next_daily(at, 540, 0).is_nan());
        assert!(next_daily(at, 1440, thu).is_nan());
    }
    #[test]
    fn calendar_and_reservations() {
        assert_eq!(period_end(0., 2000, 1, 31, 0), 29. * 86_400_000.);
        assert_eq!(period_end(0., 2100, 1, 31, 0), 28. * 86_400_000.);
        assert_eq!(period_end(0., 2024, 2, 29, 1), 365. * 86_400_000.);
        assert_eq!(speech_exceeds(0., 1., 1_919_999., 1., 32_000.), 0);
        assert_eq!(speech_exceeds(0., 1., 1_920_000., 1., 32_000.), 1);
        assert_eq!(amount_ok(0.5, 100.), 0);
        assert_eq!(amount_ok(f64::INFINITY, f64::INFINITY), 0);
    }
    #[test]
    fn header_length_limits() {
        with_buffer(|b| b[..20].copy_from_slice(b"\0\0\0\x14ftypmif1avifavis"));
        assert_eq!(image_matches(4, 20), 1);
        assert_eq!(image_matches(4, 19), 0);
        assert_eq!(image_matches(4, 7), 0);
        assert_eq!(image_matches(10, u32::MAX), 0);
    }
}
