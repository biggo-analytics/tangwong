//! Per-broadcast availability and paged merging of already-authorized chat rows.
use crate::with_buffer;

const MAX_PEERS: usize = 50;
const MAX_POLLS: usize = 6;
const OFFLINE: u8 = 255;

// Each poll has a byte of slot count. Each slot has a byte of voter count followed by
// recipient numbers. The host preserves the original counts, including offline members.
#[no_mangle]
pub extern "C" fn poll_slots(people: usize, polls: usize, size: usize) -> i32 {
    if people > MAX_PEERS || polls > MAX_POLLS || size > MAX_POLLS * (1 + 6 * 129) {
        return -1;
    }
    with_buffer(|buf| {
        let mut masks = [0u8; MAX_POLLS * MAX_PEERS];
        let mut input = buf[..size].iter().copied();
        for p in 0..polls {
            let Some(slots @ 1..=6) = input.next() else {
                return -1;
            };
            for slot in 0..slots {
                let Some(count @ 0..=128) = input.next() else {
                    return -1;
                };
                for _ in 0..count {
                    match input.next() {
                        Some(OFFLINE) => (),
                        Some(i) if usize::from(i) < people => {
                            masks[usize::from(i) * polls + p] |= 1 << slot
                        }
                        _ => return -1,
                    }
                }
            }
        }
        if input.next().is_some() {
            return -1;
        }
        let n = polls * people;
        buf[..n].copy_from_slice(&masks[..n]);
        n as i32
    })
}

const BLOCK: usize = 1024;
const PAGE_LOOKAHEAD: usize = 61;

// Little-endian f64 pairs retain exact JS timestamps and message IDs above u32.
// Every source supplies a complete block or its entire remaining tail. Consume at
// most one block of the merged order, dropping the prefix before the requested page.
#[no_mangle]
pub extern "C" fn merge_items(
    a: usize,
    b: usize,
    c: usize,
    skip: usize,
    take: usize,
    newest: u32,
) -> i32 {
    let lengths = [a, b, c];
    if lengths.iter().any(|&n| n > BLOCK)
        || skip > BLOCK
        || take > PAGE_LOOKAHEAD
        || skip + take > BLOCK
        || newest > 1
    {
        return -1;
    }
    with_buffer(|buf| {
        let rows = buf.as_chunks::<16>().0;
        let mut heads = [0, a, a + b];
        let ends = [a, a + b, a + b + c];
        let mut result = [0u16; 3 + PAGE_LOOKAHEAD];
        let mut used = 0;
        while used < skip + take {
            let mut best = None;
            let mut key = (0., 0.);
            for (source, &index) in heads.iter().enumerate() {
                if index == ends[source] {
                    continue;
                }
                let row = &rows[index];
                let pair = (
                    f64::from_le_bytes(row[..8].try_into().unwrap()),
                    f64::from_le_bytes(row[8..].try_into().unwrap()),
                );
                // Strict comparisons preserve source order on ties, including in descending order.
                if best.is_none() || (if newest == 1 { pair > key } else { pair < key }) {
                    best = Some(source);
                    key = pair;
                }
            }
            let Some(source) = best else { break };
            if used >= skip {
                result[3 + used - skip] = heads[source] as u16;
            }
            result[source] += 1;
            heads[source] += 1;
            used += 1;
        }
        for (out, word) in buf
            .as_chunks_mut::<2>()
            .0
            .iter_mut()
            .zip(&result[..3 + used.saturating_sub(skip)])
        {
            out.copy_from_slice(&word.to_le_bytes());
        }
        used as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slot_masks_are_private_and_bounded() {
        let data = [2, 3, 0, 1, OFFLINE, 1, 0, 1, 1, 1];
        with_buffer(|b| b[..data.len()].copy_from_slice(&data));
        assert_eq!(poll_slots(3, 2, data.len()), 6);
        with_buffer(|b| assert_eq!(b[..6], [3, 0, 1, 1, 0, 0]));
        for bytes in [&[7][..], &[1, 129], &[1, 1], &[1, 1, 3], &[1, 0, 4]] {
            with_buffer(|b| b[..bytes.len()].copy_from_slice(bytes));
            assert_eq!(poll_slots(3, 1, bytes.len()), -1);
        }
        assert_eq!(poll_slots(51, 1, 3), -1);
        assert_eq!(poll_slots(1, 7, 3), -1);
        assert_eq!(poll_slots(1, 1, usize::MAX), -1);
    }

    #[test]
    fn stable_pages_preserve_large_keys_and_report_consumed_counts() {
        let big = 1u64 << 40;
        for newest in [0, 1] {
            let ids = if newest == 1 {
                [big + 2, big, big + 2, big + 1]
            } else {
                [big, big + 2, big + 1, big + 2]
            };
            with_buffer(|b| {
                for (row, id) in b.as_chunks_mut::<16>().0.iter_mut().zip(ids) {
                    row[..8].copy_from_slice(&10_f64.to_le_bytes());
                    row[8..].copy_from_slice(&(id as f64).to_le_bytes());
                }
            });
            assert_eq!(merge_items(2, 0, 2, 1, 2, newest), 3);
            let indices = if newest == 1 {
                [1, 0, 2, 2, 3]
            } else {
                [2, 0, 1, 2, 1]
            };
            with_buffer(|b| assert_eq!(b[..10], indices.map(u16::to_le_bytes).as_flattened()[..]));
        }
        assert_eq!(merge_items(0, 0, 0, 0, 61, 1), 0);
        assert_eq!(merge_items(1025, 0, 0, 0, 1, 0), -1);
        assert_eq!(merge_items(1, 0, 0, 1024, 1, 0), -1);
        assert_eq!(merge_items(1, 0, 0, 0, 62, 0), -1);
    }
}
