//! Room and owner comparisons are made on the host. Only relative flags,
//! numeric times and stable array indexes cross the boundary.
use crate::with_buffer;

fn number(row: &[u8]) -> f64 {
    f64::from_le_bytes(row[..8].try_into().unwrap())
}

// Rows are (start, end, same-room | same-owner << 1). Return a permutation
// including the new booking. Overlap always wins over either capacity limit.
#[no_mangle]
pub extern "C" fn office_plan(n: usize, start: f64, end: f64) -> i32 {
    if n > 60 || !start.is_finite() || !end.is_finite() || start >= end {
        return -3;
    }
    with_buffer(|b| {
        let mut times = [0_f64; 61];
        let mut mine = 0;
        for (i, row) in b.as_chunks::<17>().0[..n].iter().enumerate() {
            let from = number(row);
            let until = number(&row[8..]);
            if !from.is_finite() || !until.is_finite() || row[16] > 3 {
                return -3;
            }
            if row[16] & 1 != 0 && start < until && end > from {
                return -1;
            }
            if row[16] & 2 != 0 {
                mine += 1;
            }
            times[i] = from;
        }
        if n >= 60 || mine >= 12 {
            return -2;
        }
        times[n] = start;
        // All inputs have been consumed. Build the permutation in place.
        let order = &mut b[..=n];
        // Existing lists are normally sorted. Insertion also handles old
        // snapshots with out-of-order bookings and equal start times.
        for (i, &t) in times[..=n].iter().enumerate() {
            let mut j = i;
            while j > 0 && times[order[j - 1] as usize] > t {
                order[j] = order[j - 1];
                j -= 1;
            }
            order[j] = i as u8;
        }
        (n + 1) as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stable_booking_boundaries_and_priority() {
        let prepare = || {
            with_buffer(|b| {
                for row in &mut b.as_chunks_mut::<17>().0[..60] {
                    row[..8].copy_from_slice(&10_f64.to_le_bytes());
                    row[8..16].copy_from_slice(&20_f64.to_le_bytes());
                    row[16] = 3;
                }
            })
        };
        prepare();
        assert_eq!(office_plan(61, 10., 20.), -3);
        assert_eq!(office_plan(60, 19., 30.), -1);
        assert_eq!(office_plan(12, 20., 30.), -2);
        assert_eq!(office_plan(2, 20., 30.), 3);
        with_buffer(|b| assert_eq!(b[..3], [0, 1, 2]));
        prepare();
        assert_eq!(office_plan(2, 0., 10.), 3);
        with_buffer(|b| assert_eq!(b[..3], [2, 0, 1]));
        assert_eq!(office_plan(0, 1., 2.), 1);
    }
}
