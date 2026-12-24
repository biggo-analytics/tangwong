//! Return land to the house after the plan's rooms and corridors have gone.
//! Only the active set changes between deletions. Build the shared-edge graph once.
use super::{mask, rects, with_buffer, Rect};

struct Connections {
    house: u64,
    neighbours: [u64; 64],
}

impl Connections {
    fn new(house: Rect, plots: &[Rect], edge: i32) -> Self {
        let mut graph = Self {
            house: 0,
            neighbours: [0; 64],
        };
        for (i, &a) in plots.iter().enumerate() {
            if a.joined(house, edge) {
                graph.house |= 1 << i;
            }
            for (j, &b) in plots[..i].iter().enumerate() {
                if a.joined(b, edge) {
                    graph.neighbours[i] |= 1 << j;
                    graph.neighbours[j] |= 1 << i;
                }
            }
        }
        graph
    }

    fn all_reachable(&self, active: u64) -> bool {
        let mut seen = self.house & active;
        let mut todo = seen;
        while todo != 0 && seen != active {
            let row = todo.trailing_zeros() as usize;
            todo &= todo - 1;
            let next = self.neighbours[row] & active & !seen;
            seen |= next;
            todo |= next;
        }
        active == seen
    }
}

fn contains(area: Rect, plot: Rect) -> bool {
    area.x <= plot.x
        && area.y <= plot.y
        && plot.right() <= area.right()
        && plot.bottom() <= area.bottom()
}

/// Input rows: current house footprint, plots oldest first, plan areas, rooms,
/// corridors and furniture foot tiles. Output: plot indices in deletion order.
/// Even at 64 plots the house itself needs no bit in the active set.
#[no_mangle]
pub extern "C" fn layout_reclaim(
    plots: u32,
    areas: u32,
    rooms: u32,
    corridors: u32,
    feet: u32,
    edge: i32,
    face: i32,
) -> i32 {
    let count = 1 + [plots, areas, rooms, corridors, feet]
        .map(u64::from)
        .iter()
        .sum::<u64>();
    if !(1..=64).contains(&plots) || edge < 1 || !(1..=32767).contains(&face) || count > 65536 / 8 {
        return -1;
    }
    with_buffer(|buf| {
        let rows = rects(buf, count as usize).unwrap();
        let (plots, rest) = rows[1..].split_at(plots as usize);
        let (areas, rest) = rest.split_at(areas as usize);
        let (rooms, rest) = rest.split_at(rooms as usize);
        let (corridors, feet) = rest.split_at(corridors as usize);
        let mut graph = None;
        let mut active = mask(plots.len() as i32);
        let mut removed = 0;

        for (i, &plot) in plots.iter().enumerate().rev() {
            if !areas.iter().any(|&a| contains(a, plot))
                || rooms
                    .iter()
                    .any(|&r| r.overlaps(plot) || r.face(face).overlaps(plot))
                || corridors.iter().any(|&c| c.overlaps(plot))
                || feet.iter().any(|p| plot.covers(p.x, p.y))
            {
                continue;
            }
            let graph = graph.get_or_insert_with(|| Connections::new(rows[0], plots, edge));
            let rest = active & !(1 << i);
            if graph.all_reachable(rest) {
                active = rest;
                buf[removed] = i as u8;
                removed += 1;
            }
        }
        removed as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: i32, y: i32, w: i32, h: i32) -> Rect {
        Rect { x, y, w, h }
    }

    fn load(rows: &[Rect]) {
        with_buffer(|buf| {
            for (r, dst) in rows.iter().zip(buf.as_chunks_mut::<8>().0) {
                r.write(dst);
            }
        });
    }

    #[test]
    fn full_chain_and_bad_counts() {
        let rows: Vec<_> = (0..=64).map(|i| rect(2 * i, -3, 2, 2)).collect();
        load(&[&rows[..], &[rect(2, -3, 128, 2)]].concat());
        assert_eq!(layout_reclaim(64, 1, 0, 0, 0, 2, 2), 64);
        with_buffer(|buf| assert!(buf[..64].iter().copied().eq((0..64).rev())));
        assert_eq!(layout_reclaim(65, 1, 0, 0, 0, 2, 2), -1);
        assert_eq!(layout_reclaim(1, u32::MAX, 0, 0, 0, 2, 2), -1);
        assert_eq!(layout_reclaim(1, 1, 0, 0, 0, 0, 2), -1);
    }

    #[test]
    fn removing_one_of_two_bridges_keeps_the_other() {
        // The outer plot is outside the plan. At least one bridge must stay.
        load(&[
            rect(0, 0, 2, 4),
            rect(2, 0, 2, 2),
            rect(2, 2, 2, 2),
            rect(4, 0, 2, 4),
            rect(2, 0, 2, 4),
        ]);
        assert_eq!(layout_reclaim(3, 1, 0, 0, 0, 2, 2), 1);
        with_buffer(|buf| assert_eq!(buf[0], 1));
    }

    #[test]
    fn rooms_faces_corridors_and_feet_block_land() {
        load(&[
            rect(0, 0, 10, 2),
            rect(0, -2, 2, 2),
            rect(2, -2, 2, 2),
            rect(4, -2, 2, 2),
            rect(6, -2, 2, 2),
            rect(8, -2, 2, 2),
            rect(0, -2, 10, 2),
            rect(0, -2, 2, 2),
            rect(2, -4, 2, 2),
            rect(4, -2, 2, 2),
            rect(6, -2, 1, 1),
        ]);
        assert_eq!(layout_reclaim(5, 1, 2, 1, 1, 2, 2), 1);
        with_buffer(|buf| assert_eq!(buf[0], 4));
    }
}
