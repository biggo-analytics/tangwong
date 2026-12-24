//! Bounded SFU subscription plans. Session identifiers, access checks, SDP
//! and the actual publication and receiver tracks stay on the host.
use crate::with_buffer;

const LIMIT: usize = 64;

// Each validated (sid, kind) pair is a 16-bit sid and two low bits.
// Revisions are deliberately ignored: one source cannot be pulled twice.
#[no_mangle]
pub extern "C" fn sfu_distinct(count: usize) -> u32 {
    if !(1..=LIMIT).contains(&count) {
        return 0;
    }
    with_buffer(|buf| {
        // At most half full, so a linear probe always reaches an empty slot.
        let mut keys = [0_u32; LIMIT * 2];
        for &row in buf[..4 * count].as_chunks::<4>().0 {
            let key = u32::from_le_bytes(row);
            if !(4..=0x3ffff).contains(&key) || key & 3 == 3 {
                return 0;
            }
            let mut i = key as usize % keys.len();
            while keys[i] != 0 {
                if keys[i] == key {
                    return 0;
                }
                i = (i + 1) % keys.len();
            }
            keys[i] = key;
        }
        1
    })
}

// First the requested keys, then the provider result keys. Each byte is
// (temporary publisher slot * 3 + kind). Return indices in request order.
// Consume each requested key exactly once, even on a reordered response.
#[no_mangle]
pub extern "C" fn sfu_order(count: usize) -> i32 {
    if !(1..=LIMIT).contains(&count) {
        return -1;
    }
    with_buffer(|buf| {
        let mut positions = [u8::MAX; LIMIT * 3];
        let (out, actual) = buf[..2 * count].split_at_mut(count);
        for (i, &key) in out.iter().enumerate() {
            let key = usize::from(key);
            if key >= count * 3 || positions[key] != u8::MAX {
                return -1;
            }
            positions[key] = i as u8;
        }
        for (i, &key) in actual.iter().enumerate() {
            let Some(pos) = positions.get_mut(usize::from(key)) else {
                return -1;
            };
            if *pos == u8::MAX {
                return -1;
            }
            out[usize::from(*pos)] = i as u8;
            *pos = u8::MAX;
        }
        count as i32
    })
}

// Return retained receiver positions in the original order. A missing or
// duplicate mid must reject the entire request before the provider call.
#[no_mangle]
pub extern "C" fn sfu_trim(open: usize, remove: usize) -> i32 {
    if open > LIMIT || !(1..=open).contains(&remove) {
        return -1;
    }
    with_buffer(|buf| {
        let mut removed = 0_u64;
        for &index in &buf[..remove] {
            if usize::from(index) >= open || removed & (1 << index) != 0 {
                return -1;
            }
            removed |= 1 << index;
        }
        let mut n = 0;
        for i in 0..open {
            if removed & (1 << i) == 0 {
                buf[n] = i as u8;
                n += 1;
            }
        }
        n as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sources_are_unique_per_session_and_kind() {
        with_buffer(|b| {
            for (row, key) in b
                .as_chunks_mut::<4>()
                .0
                .iter_mut()
                .zip([4_u32, 132, 5, 0x3fffe, 4])
            {
                *row = key.to_le_bytes();
            }
        });
        assert_eq!(sfu_distinct(4), 1);
        assert_eq!(sfu_distinct(5), 0);
        assert_eq!(sfu_distinct(0), 0);
        assert_eq!(sfu_distinct(65), 0);
        for bad in [0_u32, 7, 0x40000] {
            with_buffer(|b| b[..4].copy_from_slice(&bad.to_le_bytes()));
            assert_eq!(sfu_distinct(1), 0);
        }
    }

    #[test]
    fn provider_replies_must_be_permutations() {
        with_buffer(|b| b[..6].copy_from_slice(&[0, 2, 3, 3, 0, 2]));
        assert_eq!(sfu_order(3), 3);
        with_buffer(|b| assert_eq!(&b[..3], &[1, 2, 0]));
        for bad in [
            [0, 0, 0, 1],
            [0, 1, 0, 0],
            [0, 1, 1, 2],
            [0, 1, 255, 1],
            [0, 6, 6, 0],
        ] {
            with_buffer(|b| b[..4].copy_from_slice(&bad));
            assert_eq!(sfu_order(2), -1);
        }
        assert_eq!(sfu_order(0), -1);
        assert_eq!(sfu_order(65), -1);
    }

    #[test]
    fn trim_checks_the_top_bit_and_preserves_order() {
        with_buffer(|b| b[..3].copy_from_slice(&[63, 0, 3]));
        assert_eq!(sfu_trim(64, 3), 61);
        with_buffer(|b| {
            assert_eq!(b[..3], [1, 2, 4]);
            assert_eq!(b[60], 62);
        });
        for bad in [[2, 2], [3, 1], [255, 0]] {
            with_buffer(|b| b[..2].copy_from_slice(&bad));
            assert_eq!(sfu_trim(3, 2), -1);
        }
        assert_eq!(sfu_trim(65, 1), -1);
        assert_eq!(sfu_trim(1, 2), -1);
        assert_eq!(sfu_trim(1, 0), -1);
    }
}
