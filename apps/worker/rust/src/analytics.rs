//! Sum already grouped dashboard rows, avoiding another read of monitor_bins.
//! Metric labels stay on the host. A slot is local to this query.
use crate::with_buffer;

mod incidents;
mod people;

const LIMIT: usize = 256;

#[no_mangle]
pub extern "C" fn metric_totals(count: usize, width: usize) -> i32 {
    if width > LIMIT || count > 65536 / 10 {
        return -1;
    }
    with_buffer(|buf| {
        let mut sums = [0_f64; LIMIT];
        for row in &buf.as_chunks::<10>().0[..count] {
            let slot = u16::from_le_bytes([row[0], row[1]]) as usize;
            let value = f64::from_le_bytes(row[2..].try_into().unwrap());
            if slot >= width || value < 0. || value.fract() != 0. {
                return -1;
            }
            sums[slot] += value;
            if sums[slot] > 9_007_199_254_740_991. {
                return -1;
            }
        }
        for (out, total) in buf.as_chunks_mut::<8>().0.iter_mut().zip(&sums[..width]) {
            *out = total.to_le_bytes();
        }
        width as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sparse_slots_and_overflow() {
        let fill = |extra: f64| {
            with_buffer(|b| {
                for (row, (slot, value)) in
                    b.as_chunks_mut::<10>()
                        .0
                        .iter_mut()
                        .zip([(2u16, 8_f64), (0, 3.), (2, extra)])
                {
                    row[..2].copy_from_slice(&slot.to_le_bytes());
                    row[2..].copy_from_slice(&value.to_le_bytes());
                }
            })
        };
        fill(11.);
        assert_eq!(metric_totals(3, 3), 3);
        with_buffer(|b| {
            assert_eq!(b[..8], 3_f64.to_le_bytes());
            assert_eq!(b[8..16], 0_f64.to_le_bytes());
            assert_eq!(b[16..24], 19_f64.to_le_bytes());
        });
        for bad in [f64::NAN, -1., 1.5, 9_007_199_254_740_991.] {
            fill(bad);
            assert_eq!(metric_totals(3, 3), -1);
        }
        assert_eq!(metric_totals(6554, 2), -1);
        assert_eq!(metric_totals(0, 257), -1);
    }
}
