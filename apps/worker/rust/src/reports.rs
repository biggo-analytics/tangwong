//! Standup ranking and time-window analysis. No text, speaker IDs or room IDs.
use crate::{
    numeric::{is_slow, latency_candidate},
    with_buffer,
};

// One (topic, capped UTF-16 length) pair per distinct clip in capture order.
// The first four codes are topics in product priority order, 4 means no topic.
// Keep ties stable, including clips which reach the length cap.
#[no_mangle]
pub extern "C" fn standup_picks(count: usize) -> i32 {
    if count > 3000 {
        return -1;
    }
    with_buffer(|buf| {
        let mut best = [None; 5];
        let rows = &buf[..count * 2];
        for (i, row) in rows.as_chunks::<2>().0.iter().enumerate() {
            let Some(slot) = best.get_mut(row[0] as usize) else {
                return -1;
            };
            if slot.is_none_or(|j: usize| row[1] > rows[2 * j + 1]) {
                *slot = Some(i);
            }
        }
        let mut out = [0; 3];
        let mut used = 0;
        for &index in best[..4].iter().flatten().take(3) {
            out[used] = index;
            used += 1;
        }
        if used == 0 {
            if let Some(index) = best[4] {
                out[0] = index;
                used = 1;
            }
        } else {
            // Fill any remaining slots with the longest unused topical clips.
            while used < 3 {
                let mut extra = None;
                for (i, row) in rows.as_chunks::<2>().0.iter().enumerate() {
                    if row[0] < 4
                        && !out[..used].contains(&i)
                        && extra.is_none_or(|j: usize| row[1] > rows[2 * j + 1])
                    {
                        extra = Some(i);
                    }
                }
                let Some(index) = extra else { break };
                out[used] = index;
                used += 1;
            }
        }
        for (dest, &index) in buf.as_chunks_mut::<2>().0.iter_mut().zip(&out[..used]) {
            dest.copy_from_slice(&(index as u16).to_le_bytes());
        }
        used as i32
    })
}

fn number(b: &[u8]) -> f64 {
    f64::from_le_bytes(b[..8].try_into().unwrap())
}

// Up to seven days plus an hour at 5 minute resolution. Rows are newest first.
// Read (at, requests, totalMs) and replace the first field with the baseline
// only for slow requests. Earlier rows are never inputs to later calculations.
#[no_mangle]
pub extern "C" fn slow_windows(count: usize, window: f64) -> i32 {
    if count > 2028 || window <= 0. || !window.is_finite() {
        return -1;
    }
    with_buffer(|buf| {
        let rows = &mut buf[..count * 24];
        for i in 0..count {
            let (row, older) = rows[i * 24..].split_at_mut(24);
            let at = number(row);
            let total = number(&row[8..]);
            let duration = number(&row[16..]);
            let mut baseline = f64::NAN;
            if latency_candidate(total, duration) {
                // Sum oldest to newest, exactly as in the original reference.
                let (mut n, mut ms) = (0., 0.);
                for prev in older.as_chunks::<24>().0.iter().take(12).rev() {
                    if number(prev) >= at - 12. * window {
                        n += number(&prev[8..]);
                        ms += number(&prev[16..]);
                    }
                }
                if is_slow(duration / total, ms, n) != 0 {
                    baseline = ms / n;
                }
            }
            row[..8].copy_from_slice(&baseline.to_le_bytes());
        }
        count as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stable_ties_and_topic_order() {
        with_buffer(|b| b[..10].copy_from_slice(&[4, 80, 2, 21, 0, 8, 2, 21, 2, 20]));
        assert_eq!(standup_picks(5), 3);
        with_buffer(|b| assert_eq!(b[..6], [2, 0, 1, 0, 3, 0]));
        assert_eq!(standup_picks(0), 0);
        assert_eq!(standup_picks(3001), -1);
        with_buffer(|b| b[0] = 5);
        assert_eq!(standup_picks(1), -1);
    }

    #[test]
    fn sparse_history_includes_only_the_preceding_hour() {
        with_buffer(|b| {
            for (dest, v) in b
                .as_chunks_mut::<8>()
                .0
                .iter_mut()
                .zip([14_f64, 20., 12000., 2., 50., 5000., 1., 10., 100000.])
            {
                dest.copy_from_slice(&v.to_le_bytes());
            }
        });
        assert_eq!(slow_windows(3, 1.), 3);
        with_buffer(|b| {
            assert_eq!(number(b), 100.);
            assert!(number(&b[24..]).is_nan());
        });
        assert_eq!(slow_windows(2029, 1.), -1);
    }
}
