//! One call combines the severity flags and the trailing-hour latency baseline.
//! Rows run newest to oldest, with up to twelve extra older rows on a chunk boundary.
use crate::numeric::{incident_flags, is_slow};
use crate::with_buffer;

const STRIDE: usize = 64;
const PREVIOUS: usize = 12;

fn number(row: &[u8; STRIDE], index: usize) -> f64 {
    f64::from_le_bytes(row.as_chunks::<8>().0[index])
}

// (time, requests, total ms, errors, voice, jitter, leaves, abnormal leaves).
// Only reported rows are overwritten. The untouched suffix still contributes
// to the previous hour. Missing five-minute windows have no samples.
#[no_mangle]
pub extern "C" fn incident_windows(count: usize, report: usize, window: f64) -> i32 {
    if count > 65536 / STRIDE || report > count || !window.is_finite() || window <= 0. {
        return -1;
    }
    with_buffer(|buf| {
        let rows = &mut buf.as_chunks_mut::<STRIDE>().0[..count];
        for i in 0..report {
            let (row, older) = rows[i..].split_first_mut().unwrap();
            let at = number(row, 0);
            let http = number(row, 1);
            let ms = number(row, 2);
            let mut flags = incident_flags(
                http,
                number(row, 3),
                ms,
                number(row, 4),
                number(row, 5),
                number(row, 6),
                number(row, 7),
            );
            if flags & 2 != 0 {
                let mut requests = 0.;
                let mut duration = 0.;
                // Keep summation order identical to the scalar host.
                for prev in older.iter().take(PREVIOUS).rev() {
                    if number(prev, 0) >= at - PREVIOUS as f64 * window {
                        requests += number(prev, 1);
                        duration += number(prev, 2);
                    }
                }
                if is_slow(ms / http, duration, requests) == 0 {
                    flags &= !2;
                } else {
                    row[8..16].copy_from_slice(&(duration / requests).to_le_bytes());
                }
            }
            row[0] = flags as u8;
        }
        report as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weighted_previous_hour_across_boundary() {
        with_buffer(|b| {
            let rows = b.as_chunks_mut::<STRIDE>().0;
            for (row, counters) in rows.iter_mut().zip([
                [13_f64, 20., 20000., 1., 10., 3., 10., 3.],
                [12., 10., 7000., 0., 0., 0., 0., 0.],
                [1., 40., 4000., 0., 0., 0., 0., 0.],
                [0., 100., 900000., 0., 0., 0., 0., 0.],
            ]) {
                for (field, n) in row.as_chunks_mut::<8>().0.iter_mut().zip(counters) {
                    *field = n.to_le_bytes();
                }
            }
        });
        assert_eq!(incident_windows(4, 1, 1.), 1);
        with_buffer(|b| {
            let rows = b.as_chunks::<STRIDE>().0;
            assert_eq!(rows[0][0], 15);
            assert_eq!(number(&rows[0], 1), 220.);
            assert_eq!(number(&rows[1], 0), 12.);
        });
        assert_eq!(incident_windows(1025, 1, 1.), -1);
        assert_eq!(incident_windows(1, 2, 1.), -1);
        assert_eq!(incident_windows(1, 1, f64::NAN), -1);
    }
}
