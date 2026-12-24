//! Standup ranking and time-window analysis. No text, speaker IDs or room IDs.
use crate::{
    numeric::{is_slow, latency_candidate},
    with_buffer,
};

// One (topic, capped UTF-16 length) pair per distinct clip in capture order.
// The first four codes are topics in product priority order, 4 means no topic.
// Keep ties stable, including clips which reach the length cap.
fn pick(rows: &[u8]) -> Option<([usize; 3], usize)> {
    let mut best = [None; 5];
    for (i, row) in rows.as_chunks::<2>().0.iter().enumerate() {
        let slot = best.get_mut(row[0] as usize)?;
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
    Some((out, used))
}

// The speaker groups are contiguous. Each starts with its u16 clip count
// followed by pairs of (topic, length). Reuse each group for its selected
// count and local u16 indices: the output never exceeds that group's input.
#[no_mangle]
pub extern "C" fn standup_groups(groups: usize, count: usize) -> i32 {
    if count > 3000 || groups > count {
        return -1;
    }
    with_buffer(|buf| {
        let mut start = 0;
        let mut remaining = count;
        for _ in 0..groups {
            let n = u16::from_le_bytes([buf[start], buf[start + 1]]) as usize;
            if n == 0 || n > remaining {
                return -1;
            }
            let end = start + 2 + 2 * n;
            let Some((out, used)) = pick(&buf[start + 2..end]) else {
                return -1;
            };
            buf[start..start + 2].copy_from_slice(&(used as u16).to_le_bytes());
            for (dest, &index) in buf[start + 2..end]
                .as_chunks_mut::<2>()
                .0
                .iter_mut()
                .zip(&out[..used])
            {
                dest.copy_from_slice(&(index as u16).to_le_bytes());
            }
            start = end;
            remaining -= n;
        }
        if remaining == 0 {
            groups as i32
        } else {
            -1
        }
    })
}

// Inputs are timestamps and numeric row IDs only. Explicitly preserve the
// source order on ties and reject malformed legacy keys before sorting.
#[no_mangle]
pub extern "C" fn standup_order(count: usize, start: f64, end: f64) -> i32 {
    if count > 3000 || !start.is_finite() || !end.is_finite() {
        return -1;
    }
    with_buffer(|buf| {
        let mut order = Vec::with_capacity(count);
        for (i, row) in buf.as_chunks::<16>().0[..count].iter().enumerate() {
            let at = number(row);
            if at >= start && at < end {
                let id = number(&row[8..]);
                if !id.is_finite() {
                    return -1;
                }
                order.push((at, id, i as u16));
            }
        }
        // Late clips commonly arrive in ordered runs. The stable sort can
        // merge these runs and preserves input order for equal (at, id).
        order.sort_by(|a, b| {
            a.0.partial_cmp(&b.0)
                .unwrap()
                .then_with(|| a.1.partial_cmp(&b.1).unwrap())
        });
        for (dest, (_, _, index)) in buf.as_chunks_mut::<2>().0.iter_mut().zip(&order) {
            *dest = index.to_le_bytes();
        }
        order.len() as i32
    })
}

// A non-completed item uses NaN. The last instant of the standup is
// inclusive for task closure, unlike the half-open speech window.
#[no_mangle]
pub extern "C" fn standup_closed(count: usize, midnight: f64, end: f64) -> i32 {
    if count > 8192 || !midnight.is_finite() || !end.is_finite() {
        return -1;
    }
    with_buffer(|buf| {
        let mut total = 0;
        for i in 0..count {
            let at = number(&buf[8 * i..]);
            let closed = at >= midnight && at < midnight + 86_400_000. && at <= end;
            buf[i] = u8::from(closed);
            total += i32::from(closed);
        }
        total
    })
}

fn number(b: &[u8]) -> f64 {
    f64::from_le_bytes(b[..8].try_into().unwrap())
}

#[derive(Clone, Copy, Default)]
struct Owner {
    first: u16,
    latest: u16,
    at: Option<f64>,
    tasks: u16,
    closed: u16,
}

// Same-day notes (local owner slot, original index, timestamp), followed
// by tasks (slot or MAX, closing instant or NaN). A late note cannot set
// the owner's position or displayed name. Equal times keep the first note.
#[no_mangle]
pub extern "C" fn standup_round(
    notes: usize,
    tasks: usize,
    slots: usize,
    midnight: f64,
    end: f64,
) -> i32 {
    if notes > 4096
        || tasks > 4096
        || notes + tasks > 4096
        || slots > notes
        || !midnight.is_finite()
        || !end.is_finite()
    {
        return -1;
    }
    with_buffer(|buf| {
        let (updates, work) = buf.split_at_mut(12 * notes);
        let mut people = vec![Owner::default(); slots];
        let mut order = Vec::with_capacity(slots);
        for row in updates.as_chunks::<12>().0 {
            let slot = usize::from(u16::from_le_bytes([row[0], row[1]]));
            let Some(person) = people.get_mut(slot) else {
                return -1;
            };
            let at = number(&row[4..]);
            if !at.is_finite() {
                return -1;
            }
            if at > end {
                continue;
            }
            let index = u16::from_le_bytes([row[2], row[3]]);
            if person.at.is_none() {
                order.push(slot);
                person.first = index;
            }
            if person.at.is_none_or(|prev| at > prev) {
                person.latest = index;
                person.at = Some(at);
            }
        }
        for i in 0..tasks {
            let row = &work[i * 10..];
            let slot = u16::from_le_bytes([row[0], row[1]]);
            let at = number(&row[2..]);
            let closed = at >= midnight && at < midnight + 86_400_000. && at <= end;
            if slot != u16::MAX {
                let Some(person) = people.get_mut(usize::from(slot)) else {
                    return -1;
                };
                person.tasks += 1;
                person.closed += u16::from(closed);
            }
            work[i] = u8::from(closed);
        }
        for (out, &slot) in updates.as_chunks_mut::<5>().0.iter_mut().zip(&order) {
            let owner = &people[slot];
            out[..2].copy_from_slice(&owner.first.to_le_bytes());
            out[2..4].copy_from_slice(&owner.latest.to_le_bytes());
            let morning = crate::numeric::thai_hour(owner.at.unwrap()) < 12.;
            let complete = owner.tasks != 0 && owner.closed == owner.tasks;
            out[4] = u8::from(morning) | (u8::from(complete) << 1);
        }
        order.len() as i32
    })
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
        with_buffer(|b| {
            b[..16].copy_from_slice(&[5, 0, 4, 80, 2, 21, 0, 8, 2, 21, 2, 20, 1, 0, 4, 60])
        });
        assert_eq!(standup_groups(2, 6), 2);
        with_buffer(|b| {
            assert_eq!(b[..8], [3, 0, 2, 0, 1, 0, 3, 0]);
            assert_eq!(b[12..16], [1, 0, 0, 0]);
        });
        assert_eq!(standup_groups(0, 0), 0);
        assert_eq!(standup_groups(1, 3001), -1);
        assert_eq!(standup_groups(2, 1), -1);
        for header in [[0, 0, 0, 0], [2, 0, 0, 0], [1, 0, 5, 0]] {
            with_buffer(|b| b[..4].copy_from_slice(&header));
            assert_eq!(standup_groups(1, 1), -1);
        }
    }

    #[test]
    fn capture_window_and_closing_instant_are_distinct() {
        with_buffer(|buf| {
            for (row, (at, id)) in buf.as_chunks_mut::<16>().0.iter_mut().zip([
                (5., 4.),
                (4., 3.),
                (5., 2.),
                (5., 2.),
                (6., 1.),
                (3., 0.),
            ]) {
                row[..8].copy_from_slice(&f64::to_le_bytes(at));
                row[8..].copy_from_slice(&f64::to_le_bytes(id));
            }
        });
        assert_eq!(standup_order(6, 4., 6.), 4);
        with_buffer(|b| assert_eq!(b[..8], [1, 0, 2, 0, 3, 0, 0, 0]));
        assert_eq!(standup_order(3001, 0., 1.), -1);
        with_buffer(|buf| {
            for (word, t) in
                buf.as_chunks_mut::<8>()
                    .0
                    .iter_mut()
                    .zip([3., 4., 5., 6., 7., f64::NAN])
            {
                *word = t.to_le_bytes();
            }
        });
        assert_eq!(standup_closed(6, 4., 6.), 3);
        with_buffer(|b| assert_eq!(b[..6], [0, 1, 1, 1, 0, 0]));
        assert_eq!(standup_closed(8193, 0., 1.), -1);
    }

    #[test]
    fn round_keeps_first_visible_order_last_update_and_inclusive_closure() {
        let noon = 18_000_000_f64; // UTC 05:00
        with_buffer(|b| {
            for (i, (slot, at)) in [
                (0_u16, noon + 1.),
                (1, noon - 1.),
                (0, noon - 2.),
                (0, noon),
                (0, noon),
            ]
            .into_iter()
            .enumerate()
            {
                let row = &mut b[12 * i..];
                row[..2].copy_from_slice(&slot.to_le_bytes());
                row[2..4].copy_from_slice(&(i as u16).to_le_bytes());
                row[4..12].copy_from_slice(&at.to_le_bytes());
            }
            for (i, (slot, at)) in [(1_u16, noon), (0, noon + 1.), (u16::MAX, noon)]
                .into_iter()
                .enumerate()
            {
                let row = &mut b[60 + 10 * i..];
                row[..2].copy_from_slice(&slot.to_le_bytes());
                row[2..10].copy_from_slice(&at.to_le_bytes());
            }
        });
        assert_eq!(standup_round(5, 3, 2, -25_200_000., noon), 2);
        with_buffer(|b| {
            assert_eq!(b[..10], [1, 0, 1, 0, 3, 2, 0, 3, 0, 0]);
            assert_eq!(b[60..63], [1, 0, 1]);
        });
        assert_eq!(standup_round(4096, 1, 0, 0., noon), -1);
        assert_eq!(standup_round(1, 0, 1, 0., noon), -1);
        assert_eq!(standup_round(0, 0, 0, 0., f64::NAN), -1);
        assert_eq!(standup_round(0, 0, 0, 0., noon), 0);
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
