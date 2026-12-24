//! Daily meeting tasks are selected and preordered by SQL id in the host.
//! An input row holds a local owner rank and the SQL updated_at timestamp.
//! The output is a permutation of row indices, without user text or IDs.
use crate::with_buffer;
use std::cmp::Reverse;

#[no_mangle]
pub extern "C" fn task_order(count: usize, owners: usize) -> i32 {
    if count > 4096 || owners > count {
        return -1;
    }
    with_buffer(|buf| {
        let mut keys = Vec::with_capacity(count);
        for (i, row) in buf.as_chunks::<16>().0[..count].iter().enumerate() {
            let owner = u16::from_le_bytes([row[0], row[1]]);
            let time = f64::from_le_bytes(row[8..].try_into().unwrap());
            if owner as usize >= owners
                || time.trunc() != time
                || time.abs() > 9_007_199_254_740_991.
            {
                return -1;
            }
            // The original index retains SQLite's binary ID order on ties.
            keys.push((owner, Reverse(time as i64), i as u16));
        }
        keys.sort_unstable();
        for (out, (_, _, index)) in buf.as_chunks_mut::<2>().0.iter_mut().zip(keys) {
            *out = index.to_le_bytes();
        }
        count as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn owner_then_newest_then_original_order() {
        with_buffer(|buf| {
            let rows = [(2u16, 90.), (0, 10.), (1, -1.), (0, 20.), (0, 20.), (1, 0.)];
            for (row, (owner, at)) in buf.as_chunks_mut::<16>().0.iter_mut().zip(rows) {
                row[..2].copy_from_slice(&owner.to_le_bytes());
                row[8..].copy_from_slice(&f64::to_le_bytes(at));
            }
        });
        assert_eq!(task_order(6, 3), 6);
        with_buffer(|buf| assert_eq!(&buf[..12], &[3, 0, 4, 0, 1, 0, 5, 0, 2, 0, 0, 0]));
    }

    #[test]
    fn bounds_and_malformed_metadata() {
        assert_eq!(task_order(0, 0), 0);
        assert_eq!(task_order(4097, 1), -1);
        assert_eq!(task_order(1, 2), -1);
        with_buffer(|b| b.fill(0));
        assert_eq!(task_order(1, 0), -1);
        assert_eq!(task_order(4096, 1), 4096);
        with_buffer(|b| assert_eq!(&b[8190..8192], &4095u16.to_le_bytes()));
        for bad in [f64::NAN, f64::INFINITY, 0.5, 9_007_199_254_740_992.] {
            with_buffer(|b| b[8..16].copy_from_slice(&bad.to_le_bytes()));
            assert_eq!(task_order(1, 1), -1);
        }
    }
}
