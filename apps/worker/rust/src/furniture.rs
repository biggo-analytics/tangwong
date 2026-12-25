//! Geometry only. Ownership, access checks, catalog dimensions and writes stay in the host.
use crate::with_buffer;
const MAX: usize = 300;

fn number(row: &[u8], offset: usize) -> f64 {
    f64::from_le_bytes(row[offset..offset + 8].try_into().unwrap())
}

// A surface carries the first matching chair's one-based position in the original
// snapshot (zero for an ordinary table). Several surfaces can share the same rider.
// Return the first chair per loose piece followed by one rider bitset per table.
#[no_mangle]
pub extern "C" fn furniture_links(tables: usize, pieces: usize) -> i32 {
    if tables > MAX || pieces > MAX {
        return -1;
    }
    with_buffer(|buf| {
        let stride = pieces.div_ceil(8);
        let size = 2 * pieces + stride * tables;
        let start = 34 * tables + 18 * pieces;
        let (input, output) = buf.split_at_mut(start);
        let (surfaces, things) = input.split_at(34 * tables);
        let (owners, riders) = output[..size].split_at_mut(2 * pieces);
        riders.fill(0);
        for (i, row) in things.as_chunks::<18>().0.iter().enumerate() {
            let (x, y) = (number(row, 0), number(row, 8));
            let right = x + f64::from(row[16]);
            let assigned = row[17] != 0;
            let mut first = 0;
            for (j, table) in surfaces.as_chunks::<34>().0.iter().enumerate() {
                let chair = u16::from_le_bytes([table[32], table[33]]);
                if chair > MAX as u16 {
                    return -1;
                }
                if (assigned || chair != 0)
                    && x >= number(table, 0)
                    && right <= number(table, 8)
                    && y >= number(table, 16)
                    && y <= number(table, 24)
                {
                    riders[j * stride + i / 8] |= 1 << (i % 8);
                    if !assigned && (first == 0 || chair < first) {
                        first = chair;
                    }
                }
            }
            owners[i * 2..i * 2 + 2].copy_from_slice(&first.to_le_bytes());
        }
        buf.copy_within(start..start + size, 0);
        size as i32
    })
}

// Ordinary pieces are restored before desk items. The caller supplies only approved
// candidates, in SQL order. A conflict is the same catalog item at exactly the same spot.
#[no_mangle]
pub extern "C" fn furniture_restore(live: usize, candidates: usize, available: usize) -> i32 {
    if live > MAX || candidates > MAX || available > MAX {
        return -1;
    }
    with_buffer(|buf| {
        let rows = buf[..(live + candidates) * 18].as_chunks::<18>().0;
        let mut keep = [0u8; MAX];
        let mut free = available;
        for (i, current) in rows[live..].iter().enumerate() {
            if free == 0 {
                break;
            }
            if !rows[..live + i].iter().any(|other| {
                other[16..] == current[16..]
                    && number(other, 0) == number(current, 0)
                    && number(other, 8) == number(current, 8)
            }) {
                keep[i] = 1;
                free -= 1;
            }
        }
        buf[..candidates].copy_from_slice(&keep[..candidates]);
        candidates as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overlapping_tables_use_the_first_chair_and_all_riders() {
        with_buffer(|b| {
            for (row, seat) in b[..102]
                .as_chunks_mut::<34>()
                .0
                .iter_mut()
                .zip([7u16, 3, 0])
            {
                for (pair, n) in row
                    .as_chunks_mut::<8>()
                    .0
                    .iter_mut()
                    .zip([1_f64, 18., 2., 8.])
                {
                    pair.copy_from_slice(&n.to_le_bytes());
                }
                row[32..].copy_from_slice(&seat.to_le_bytes());
            }
            for (row, (width, assigned)) in
                b[102..]
                    .as_chunks_mut::<18>()
                    .0
                    .iter_mut()
                    .zip([(17, 0), (18, 0), (8, 1)])
            {
                row[..8].copy_from_slice(&1_f64.to_le_bytes());
                row[8..16].copy_from_slice(&8_f64.to_le_bytes());
                row[16..].copy_from_slice(&[width, assigned]);
            }
        });
        assert_eq!(furniture_links(3, 3), 9);
        with_buffer(|b| assert_eq!(&b[..9], &[3, 0, 0, 0, 0, 0, 5, 5, 4]));
        assert_eq!(furniture_links(301, 1), -1);
        assert_eq!(furniture_links(1, usize::MAX), -1);
        with_buffer(|b| b.fill(0));
        assert_eq!(furniture_links(MAX, MAX), 12000);
    }

    #[test]
    fn restore_preserves_order_and_capacity() {
        with_buffer(|b| {
            b.fill(0);
            for (row, kind) in b.as_chunks_mut::<18>().0.iter_mut().zip([1, 1, 2, 2, 3, 4]) {
                row[16] = kind;
            }
        });
        assert_eq!(furniture_restore(1, 5, 2), 5);
        with_buffer(|b| assert_eq!(b[..5], [0, 1, 0, 1, 0]));
        assert_eq!(furniture_restore(1, MAX + 1, 2), -1);
    }
}
