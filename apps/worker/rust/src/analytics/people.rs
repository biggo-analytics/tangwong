//! A person's activity can span several houses. Count each day only once,
//! without copying member identifiers or names across the boundary.
use crate::with_buffer;

const END: u8 = u8::MAX;

/// A u16 count per day followed by one byte per day ordinal and an END marker
/// per person. The output is compacted in place, preserving person order.
/// At least two bytes are needed per count (one day and one terminator), so
/// a single 64 KiB batch can never overflow a u16 daily count.
#[no_mangle]
pub extern "C" fn people_days(width: usize, length: usize) -> i32 {
    if width > 128 || length > 65536 - width * 2 {
        return -1;
    }
    with_buffer(|buf| {
        let (totals, rows) = buf.split_at_mut(width * 2);
        let mut counts = [0u16; 128];
        let mut active = 0u128;
        let mut write = 0;
        for i in 0..length {
            let index = rows[i];
            if index == END {
                while active != 0 {
                    let day = active.trailing_zeros() as usize;
                    counts[day] += 1;
                    rows[write] = day as u8;
                    write += 1;
                    active &= active - 1;
                }
                rows[write] = END;
                write += 1;
            } else if usize::from(index) < width {
                active |= 1 << index;
            } else {
                return -1;
            }
        }
        if active != 0 {
            return -1;
        }
        for (out, n) in totals.as_chunks_mut::<2>().0.iter_mut().zip(counts) {
            *out = n.to_le_bytes();
        }
        write as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deduplicates_days_across_houses_and_resets_per_person() {
        with_buffer(|buf| buf[256..265].copy_from_slice(&[127, 1, 1, 63, END, END, 1, 127, END]));
        assert_eq!(people_days(128, 9), 8);
        with_buffer(|buf| {
            assert_eq!(buf[256..264], [1, 63, 127, END, END, 1, 127, END]);
            assert_eq!(buf[2..4], 2u16.to_le_bytes());
            assert_eq!(buf[126..128], 1u16.to_le_bytes());
            assert_eq!(buf[254..256], 2u16.to_le_bytes());
        });
        assert_eq!(people_days(129, 0), -1);
        assert_eq!(people_days(128, 65536), -1);
        with_buffer(|buf| buf[4..6].copy_from_slice(&[1, 2]));
        assert_eq!(people_days(2, 2), -1);
        assert_eq!(people_days(2, 1), -1);
    }
}
