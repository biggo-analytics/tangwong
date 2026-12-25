//! Experiment: the caller has already checked permissions, catalog sizes, land and fixed solids.
//! Evaluate only the furniture part of a batch against one immutable snapshot.
use crate::with_buffer;

fn number(row: &[u8], offset: usize) -> f64 {
    f64::from_le_bytes(row[offset..offset + 8].try_into().unwrap())
}

// Obstacle: left, top, right, bottom, id, table flag, and the four picture bounds.
// Query: left, top, right, bottom, id to skip (NaN for none), table-top flag.
fn blocks(item: &[u8], q: &[u8]) -> bool {
    let intersects = number(q, 0) < number(item, 16)
        && number(q, 16) > number(item, 0)
        && number(q, 8) < number(item, 24)
        && number(q, 24) > number(item, 8);
    if !intersects || number(item, 32) == number(q, 32) {
        return false;
    }
    let held = number(q, 40) != 0.0
        && number(item, 40) != 0.0
        && number(q, 0) >= number(item, 48)
        && number(q, 16) <= number(item, 64)
        && number(q, 8) >= number(item, 56)
        && number(q, 24) <= number(item, 72);
    !held
}

// Hash 32 px rows into 64 buckets. Aliases just add candidates to the exact check.
fn bands(row: &[u8]) -> impl Iterator<Item = usize> {
    let start = (number(row, 8) / 32.0).floor() as i32;
    let end = (number(row, 24) / 32.0).floor() as i32;
    (start..=end).take(64).map(|y| (y & 63) as usize)
}

// One byte per query immediately after the input. Oversized snapshots stay in TypeScript.
#[no_mangle]
pub extern "C" fn world_floor_preview(solids: usize, count: usize) -> i32 {
    if solids > 600 || count > 300 {
        return -1;
    }
    with_buffer(|buf| {
        let (items, rest) = buf.split_at_mut(solids * 80);
        let (queries, out) = rest.split_at_mut(count * 48);
        let items = items.as_chunks::<80>().0;
        let mut rows = [[0u64; 10]; 64];
        for (i, item) in items.iter().enumerate() {
            for y in bands(item) {
                rows[y][i / 64] |= 1 << (i % 64);
            }
        }
        for (i, q) in queries.as_chunks::<48>().0.iter().enumerate() {
            let hit = bands(q).any(|y| {
                for (j, &word) in rows[y].iter().enumerate() {
                    let mut bits = word;
                    while bits != 0 {
                        let k = j * 64 + bits.trailing_zeros() as usize;
                        if blocks(&items[k], q) {
                            return true;
                        }
                        bits &= bits - 1;
                    }
                }
                false
            });
            out[i] = u8::from(hit);
        }
        count as i32
    })
}
