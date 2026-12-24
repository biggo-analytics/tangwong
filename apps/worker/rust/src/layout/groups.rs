//! All matching areas are retained: two rooms may share a wall. The host decides
//! whether to move a piece, keep it with a neighbour or assign the first desk.
use super::{with_buffer, Rect};

/// Input: up to 64 i16 rectangles, then (x, y) pairs of f64 pixel coordinates.
/// Output: one u64 room mask at the start of each pair, in placement order.
#[no_mangle]
pub extern "C" fn layout_groups(areas: usize, count: usize, tile: f64) -> i32 {
    if areas > 64 || count > (65536 - areas * 8) / 16 || !tile.is_finite() || tile <= 0. {
        return -1;
    }
    with_buffer(|buf| {
        let (bounds, points) = buf.split_at_mut(areas * 8);
        let bounds = bounds.as_chunks::<8>().0;
        for pair in &mut points.as_chunks_mut::<16>().0[..count] {
            let x = (f64::from_le_bytes(pair[..8].try_into().unwrap()) / tile).floor();
            let y = ((f64::from_le_bytes(pair[8..].try_into().unwrap()) - 1.) / tile).floor();
            let mut mask = 0u64;
            if x.is_finite() && y.is_finite() {
                for (i, row) in bounds.iter().enumerate() {
                    if Rect::read(row).covers(x as i32, y as i32) {
                        mask |= 1 << i;
                    }
                }
            }
            pair[..8].copy_from_slice(&mask.to_le_bytes());
        }
        count as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_edges_and_highest_slot() {
        with_buffer(|b| {
            b[..544].fill(0);
            for i in [0, 31, 32, 63] {
                Rect {
                    x: -2,
                    y: -1,
                    w: 2,
                    h: 1,
                }
                .write(&mut b[i * 8..][..8]);
            }
            b[512..520].copy_from_slice(&(-0.5_f64).to_le_bytes());
            b[528..536].copy_from_slice(&(-1_f64).to_le_bytes());
            b[536..544].copy_from_slice(&1_f64.to_le_bytes());
        });
        assert_eq!(layout_groups(64, 2, 16.), 2);
        with_buffer(|b| {
            assert_eq!(b[512..520], 0x8000000180000001u64.to_le_bytes());
            assert_eq!(b[528..536], 0u64.to_le_bytes());
        });
        assert_eq!(layout_groups(65, 1, 16.), -1);
        assert_eq!(layout_groups(0, 4097, 16.), -1);
        assert_eq!(layout_groups(1, 0, 0.), -1);
    }
}
