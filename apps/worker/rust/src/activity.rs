//! Projection plans for one synchronous broadcast. No user identifiers or text.
use crate::with_buffer;
const VIEWERS: usize = 50;
const QUESTIONS: usize = 60;
const ENTRIES: usize = 128;
const OFFLINE: u8 = 255;

// Signups return a one-based position per viewer (zero when absent). Questions
// return order then flags per viewer in original position order: bit 0 = own,
// bit 1 = liked. Include offline votes in the public counts.
#[no_mangle]
pub extern "C" fn activity_votes(people: usize, n: usize, ask: u32, size: usize) -> i32 {
    if people > VIEWERS || n > ENTRIES || ask > 1 || (ask == 1 && n > QUESTIONS) || size > 65536 {
        return -1;
    }
    with_buffer(|buf| {
        if ask == 0 {
            if n != size {
                return -1;
            }
            let mut positions = [0_u8; VIEWERS];
            for (i, &owner) in buf[..n].iter().enumerate() {
                if owner == OFFLINE {
                    continue;
                }
                let who = usize::from(owner);
                // Preserve noncanonical historical data via the shared implementation.
                if who >= people || positions[who] != 0 {
                    return -1;
                }
                positions[who] = (i + 1) as u8;
            }
            buf[..people].copy_from_slice(&positions[..people]);
            return people as i32;
        }
        let mut flags = [0u8; VIEWERS * QUESTIONS];
        let mut keys = [(0u16, 0f64); QUESTIONS];
        let mut order = [0u8; QUESTIONS];
        let mut data = &buf[..size];
        for i in 0..n {
            order[i] = i as u8;
            let Some((&owner, rest)) = data.split_first() else {
                return -1;
            };
            data = rest;
            if owner != OFFLINE {
                let who = usize::from(owner);
                if who >= people {
                    return -1;
                }
                flags[who * n + i] = 1;
            }
            let Some((header, rest)) = data.split_at_checked(10) else {
                return -1;
            };
            let id = f64::from_le_bytes(header[..8].try_into().unwrap());
            if !id.is_finite() {
                return -1;
            }
            let likes = u16::from_le_bytes([header[8], header[9]]);
            keys[i] = (likes, id);
            let Some((voters, rest)) = rest.split_at_checked(usize::from(likes)) else {
                return -1;
            };
            data = rest;
            for &voter in voters {
                if voter == OFFLINE {
                    continue;
                }
                let who = usize::from(voter);
                if who >= people {
                    return -1;
                }
                flags[who * n + i] |= 2;
            }
        }
        if !data.is_empty() {
            return -1;
        }
        order[..n].sort_by(|&a, &b| {
            let a = keys[usize::from(a)];
            let b = keys[usize::from(b)];
            b.0.cmp(&a.0).then_with(|| a.1.total_cmp(&b.1))
        });
        let count = n * people;
        buf[..n].copy_from_slice(&order[..n]);
        buf[n..n + count].copy_from_slice(&flags[..count]);
        (n + count) as i32
    })
}

// Input: end times of bookings, help signs and stages. Return their surviving
// positions in the same order. The host alone selects questions for verified zones.
#[no_mangle]
pub extern "C" fn activity_active(count: usize, now: f64) -> i32 {
    if count > 60 + 100 + 4 {
        return -1;
    }
    with_buffer(|buf| {
        let mut used = 0;
        for i in 0..count {
            if f64::from_le_bytes(buf[i * 8..i * 8 + 8].try_into().unwrap()) > now {
                buf[used] = i as u8;
                used += 1;
            }
        }
        used as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn question_order_preserves_private_flags_and_offline_counts() {
        with_buffer(|b| {
            for (row, (owner, id, like)) in b
                .as_chunks_mut::<12>()
                .0
                .iter_mut()
                .zip([(1, 99_f64, 1), (0, 1., OFFLINE)])
            {
                row[0] = owner;
                row[1..9].copy_from_slice(&id.to_le_bytes());
                row[9..].copy_from_slice(&[1, 0, like]);
            }
        });
        assert_eq!(activity_votes(2, 2, 1, 24), 6);
        with_buffer(|b| assert_eq!(&b[..6], &[1, 0, 0, 1, 3, 0]));
        with_buffer(|b| b[..3].copy_from_slice(&[0, OFFLINE, 0]));
        assert_eq!(activity_votes(2, 3, 0, 3), -1);
        with_buffer(|b| b[..3].copy_from_slice(&[0, OFFLINE, 1]));
        assert_eq!(activity_votes(2, 3, 0, 3), 2);
        with_buffer(|b| assert_eq!(&b[..2], &[1, 3]));
        assert_eq!(activity_votes(51, 2, 1, 24), -1);
        assert_eq!(activity_votes(2, 61, 1, 24), -1);
        assert_eq!(activity_votes(2, 129, 0, 24), -1);
        assert_eq!(activity_votes(2, 2, 1, 1), -1);
        assert_eq!(activity_votes(2, 2, 1, usize::MAX), -1);
    }

    #[test]
    fn expiration_excludes_equal_times() {
        with_buffer(|b| {
            for (row, n) in b.as_chunks_mut::<8>().0.iter_mut().zip([2_f64, 1., 3., 0.]) {
                row.copy_from_slice(&n.to_le_bytes());
            }
        });
        assert_eq!(activity_active(4, 1.), 2);
        with_buffer(|b| assert_eq!(&b[..2], &[0, 2]));
        assert_eq!(activity_active(165, 1.), -1);
    }
}
