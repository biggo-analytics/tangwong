//! Numeric inputs only. The host controls voter visibility and draws the random queue index.
use crate::with_buffer;

// Each ballot is a little-endian bit set of the choices selected by one voter.
// No name, member ID or option text enters shared memory.
#[no_mangle]
pub extern "C" fn vote_counts(count: usize, options: usize) -> i32 {
    if count > 128 || !(2..=10).contains(&options) {
        return -1;
    }
    with_buffer(|b| {
        let mut totals = [0u8; 10];
        for pair in b[..2 * count].as_chunks::<2>().0 {
            let mut bits = u16::from_le_bytes(*pair);
            if bits >> options != 0 {
                return -1;
            }
            while bits != 0 {
                totals[bits.trailing_zeros() as usize] += 1;
                bits &= bits - 1;
            }
        }
        b[..options].copy_from_slice(&totals[..options]);
        options as i32
    })
}

// A bounded set avoids scanning the entire played list for each of 100 tracks.
// IDs are positive safe integers, never truncated to i32.
fn slot(table: &[u64; 256], id: u64) -> usize {
    let mut i = (id & 255) as usize;
    while table[i] != 0 && table[i] != id {
        i = (i + 1) & 255;
    }
    i
}

#[no_mangle]
pub extern "C" fn music_remaining(done: usize, queued: usize) -> i32 {
    if done > 101 || queued > 100 {
        return -1;
    }
    with_buffer(|b| {
        let mut seen = [0u64; 256];
        let mut n = 0;
        for i in 0..done + queued {
            let id = f64::from_le_bytes(b[8 * i..8 * i + 8].try_into().unwrap()) as u64;
            let j = slot(&seen, id);
            if i < done {
                seen[j] = id;
            } else if seen[j] == 0 {
                // Write indices behind the read cursor to preserve the original queue order.
                b[n] = (i - done) as u8;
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
    fn ballots_are_masks_with_bounded_counts() {
        with_buffer(|b| b[..256].fill(0));
        with_buffer(|b| {
            for pair in b[..256].as_chunks_mut::<2>().0 {
                pair.copy_from_slice(&513u16.to_le_bytes());
            }
        });
        assert_eq!(vote_counts(128, 10), 10);
        with_buffer(|b| assert_eq!(b[..10], [128, 0, 0, 0, 0, 0, 0, 0, 0, 128]));
        assert_eq!(vote_counts(129, 10), -1);
        assert_eq!(vote_counts(1, 2), -1);
    }
    #[test]
    fn queue_preserves_order_through_collisions() {
        with_buffer(|b| {
            for (chunk, id) in
                b.as_chunks_mut::<8>()
                    .0
                    .iter_mut()
                    .zip([1_f64, 257., 513., 1., 257., 4294967297.])
            {
                chunk.copy_from_slice(&id.to_le_bytes());
            }
        });
        assert_eq!(music_remaining(2, 4), 2);
        with_buffer(|b| assert_eq!(b[..2], [0, 3]));
        assert_eq!(music_remaining(0, 101), -1);
        assert_eq!(music_remaining(102, 1), -1);
    }
}
