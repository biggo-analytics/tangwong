//! Door tools only need to know if an opening exists, and whether it belongs to
//! a corridor. They need no floor graphics, collision tiles or zone metadata.
use super::{rects, with_buffer, Rect};

impl Rect {
    fn holds(self, d: Self, walls: &[Self]) -> bool {
        // A manual door's first tile must produce exactly this pair when
        // clicked. The last tile of a side would shift that pair backwards.
        if d.x > self.x
            && d.right() < self.right()
            && d.w == 2
            && ((d.y == self.y && d.h == 2) || (d.bottom() == self.bottom() && d.h == 1))
        {
            return true;
        }
        if d.w == 1
            && d.h == 2
            && (d.x == self.x || d.right() == self.right())
            && d.y >= self.y + 2
            && d.bottom() < self.bottom()
        {
            return true;
        }
        if !d.on_floor(self) || !matches!((d.w, d.h), (2, 1) | (1, 2)) {
            return false;
        }
        let (a, b) = d.span();
        (a..b).all(|v| {
            walls
                .iter()
                .any(|&w| w.on_floor(self) && w.touches(d) && v >= w.span().0 && v < w.span().1)
        })
    }

    // Examine only the queried side, across the wall. An isolated hit widens
    // towards the end of the side, or backwards if it hit the very last tile.
    fn passage(self, x: i32, y: i32, corridors: &[Self]) -> bool {
        let north = y == self.y || y == self.y + 1;
        let across = north || y == self.bottom() - 1;
        let (at, lo, end, outer, inner) = if across {
            let (a, b) = if north {
                (self.y - 1, self.y + 2)
            } else {
                (self.bottom(), self.bottom() - 2)
            };
            (x, self.x + 1, self.right() - 1, a, b)
        } else if x == self.x || x == self.right() - 1 {
            (y, self.y + 2, self.bottom() - 1, x - 1, x + 1)
        } else {
            return false;
        };
        if !(lo..end).contains(&at) {
            return false;
        }
        let hit = |i| {
            (lo..end).contains(&i)
                && corridors.iter().any(|&c| {
                    if across {
                        c.h >= c.w && (c.covers(i, outer) || c.covers(i, inner))
                    } else {
                        c.w >= c.h && (c.covers(outer, i) || c.covers(inner, i))
                    }
                })
        };
        hit(at) || (hit(at - 1) && !hit(at - 2)) || (at == end - 2 && hit(at + 1))
    }
}

// Input: tap, rooms, interior walls, manual doors, corridors. For removal
// checks only the orphan flags are needed, and the tap row is ignored.
#[no_mangle]
pub extern "C" fn layout_doors(
    rooms: u32,
    walls: u32,
    doors: u32,
    corridors: u32,
    orphans: u32,
) -> i32 {
    with_buffer(|buf| {
        let n = 1 + [rooms, walls, doors, corridors]
            .into_iter()
            .map(u64::from)
            .sum::<u64>();
        if n > (buf.len() / 8) as u64 {
            return -1;
        }
        let rows = rects(buf, n as usize).unwrap();
        let tap = rows[0];
        let (rooms, tail) = rows[1..].split_at(rooms as usize);
        let (walls, tail) = tail.split_at(walls as usize);
        let (doors, corridors) = tail.split_at(doors as usize);
        let live = |d: Rect| rooms.iter().any(|&q| q.holds(d, walls));
        if orphans != 0 {
            for (flag, &d) in buf.iter_mut().zip(doors) {
                *flag = u8::from(!live(d));
            }
            return doors.len() as i32;
        }
        // Every candidate pair includes the tap. Two bits for each of nine
        // nearby cells: 0 closed, 1 manual, 2 corridor (takes precedence).
        let mut openings = 0;
        for i in 0..9 {
            let x = tap.x + i % 3 - 1;
            let y = tap.y + i / 3 - 1;
            let value = if !corridors.is_empty()
                && rooms
                    .iter()
                    .any(|&q| q.covers(x, y) && q.passage(x, y, corridors))
            {
                2
            } else {
                i32::from(doors.iter().any(|&d| d.covers(x, y) && live(d)))
            };
            openings |= value << (i * 2);
        }
        openings
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn r(x: i32, y: i32, w: i32, h: i32) -> Rect {
        Rect { x, y, w, h }
    }
    #[test]
    fn widens_a_single_corridor_hit_and_ignores_parallel_corridors() {
        let q = r(-4, -2, 8, 8);
        let passages = [r(-4, -6, 2, 4), r(2, 6, 2, 4), r(-4, -3, 8, 2)];
        assert!(q.passage(-2, -1, &passages));
        assert!(!q.passage(-1, -1, &passages));
        assert!(q.passage(1, 5, &passages));
        assert!(!q.passage(0, 5, &passages));
        assert!(!q.passage(-4, -2, &passages));
    }
    #[test]
    fn keeps_doors_in_matching_walls_and_reports_corridor_precedence() {
        let rows = [
            r(2, 0, 1, 1),
            r(0, 0, 8, 8),
            r(1, 3, 4, 1),
            r(1, 0, 2, 2),
            r(2, 3, 2, 1),
            r(2, 3, 1, 2),
            r(0, 6, 1, 2),
            r(2, -3, 2, 3),
        ];
        with_buffer(|buf| {
            for (r, b) in rows.into_iter().zip(buf.as_chunks_mut::<8>().0) {
                r.write(b);
            }
        });
        let bits = layout_doors(1, 1, 4, 1, 0);
        assert_eq!((bits >> 6) & 3, 1);
        assert_eq!((bits >> 8) & 3, 2);
        assert_eq!(layout_doors(1, 1, 4, 0, 1), 4);
        with_buffer(|buf| assert_eq!(&buf[..4], &[0, 0, 1, 1]));
        assert_eq!(layout_doors(u32::MAX, 1, 1, 1, 0), -1);
    }
}
