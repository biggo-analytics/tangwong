//! Geometry only. The host validates the operation and retains all database IDs.
//! Signed tile coordinates fit in i16. Use i32 for edges and intermediate arithmetic.
use crate::with_buffer;

mod checks;
mod doors;
#[cfg(feature = "worker")]
mod groups;
#[cfg(feature = "worker")]
mod reclaim;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Rect {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

impl Rect {
    fn read(row: &[u8; 8]) -> Self {
        let n = |i: usize| i32::from(i16::from_le_bytes([row[i], row[i + 1]]));
        Self {
            x: n(0),
            y: n(2),
            w: n(4),
            h: n(6),
        }
    }
    fn write(self, row: &mut [u8]) {
        for (chunk, value) in row
            .as_chunks_mut::<2>()
            .0
            .iter_mut()
            .zip([self.x, self.y, self.w, self.h])
        {
            chunk.copy_from_slice(&(value as i16).to_le_bytes());
        }
    }
    fn right(self) -> i32 {
        self.x + self.w
    }
    fn bottom(self) -> i32 {
        self.y + self.h
    }

    fn joined(self, b: Self, edge: i32) -> bool {
        ((self.right() == b.x || b.right() == self.x)
            && self.bottom().min(b.bottom()) - self.y.max(b.y) >= edge)
            || ((self.bottom() == b.y || b.bottom() == self.y)
                && self.right().min(b.right()) - self.x.max(b.x) >= edge)
    }
}

fn rects(buf: &[u8], count: usize) -> Option<Vec<Rect>> {
    let rows = buf.as_chunks::<8>().0.get(..count)?;
    Some(rows.iter().map(Rect::read).collect())
}

// Row zero is the current house footprint, including the fused building if applicable.
#[no_mangle]
pub extern "C" fn layout_connected(count: u32, edge: i32) -> u32 {
    with_buffer(|buf| {
        let Some(plots) = rects(buf, count as usize) else {
            return 0;
        };
        if plots.is_empty() || edge < 1 {
            return 0;
        }
        let seen = &mut buf[..plots.len()];
        seen.fill(0);
        seen[0] = 1;
        let mut todo = vec![0usize];
        while let Some(i) = todo.pop() {
            for (j, &b) in plots.iter().enumerate() {
                if seen[j] == 0 && plots[i].joined(b, edge) {
                    seen[j] = 1;
                    todo.push(j);
                }
            }
        }
        count
    })
}

fn mask(width: i32) -> u64 {
    u64::MAX >> (64 - width)
}

// One word per row of the target plot. Mark clipped horizontal intervals once,
// then walk the free runs left to right, preserving the browser's insertion order.
fn free_rows(r: Rect, covered: &[Rect]) -> Option<[u64; 64]> {
    if !(1..=64).contains(&r.w) || !(1..=64).contains(&r.h) {
        return None;
    }
    let mut free = [mask(r.w); 64];
    for &c in covered {
        let left = r.x.max(c.x);
        let right = r.right().min(c.right());
        if left >= right {
            continue;
        }
        let keep = !(mask(right - left) << (left - r.x));
        for y in r.y.max(c.y)..r.bottom().min(c.bottom()) {
            free[(y - r.y) as usize] &= keep;
        }
    }
    Some(free)
}

fn uncovered(r: Rect, covered: &[Rect]) -> Option<Vec<Rect>> {
    let free = free_rows(r, covered)?;
    let mut out: Vec<Rect> = Vec::new();
    let mut last: [Option<usize>; 64] = [None; 64];
    for (dy, &row) in free[..r.h as usize].iter().enumerate() {
        let mut bits = row;
        while bits != 0 {
            let start = bits.trailing_zeros() as usize;
            let w = (bits >> start).trailing_ones() as i32;
            let y = r.y + dy as i32;
            bits &= !(mask(w) << start);
            if let Some(i) = last[start].filter(|&i| out[i].w == w && out[i].bottom() == y) {
                out[i].h += 1;
            } else {
                last[start] = Some(out.len());
                out.push(Rect {
                    x: r.x + start as i32,
                    y,
                    w,
                    h: 1,
                });
            }
        }
    }
    Some(out)
}

// Count includes the target in row zero. No more than 32 runs × 64 rows.
#[no_mangle]
pub extern "C" fn layout_uncovered(count: u32) -> i32 {
    with_buffer(|buf| {
        let Some(rows) = rects(buf, count as usize) else {
            return -1;
        };
        let Some((&target, covered)) = rows.split_first() else {
            return -1;
        };
        let Some(out) = uncovered(target, covered) else {
            return -1;
        };
        for (r, row) in out.iter().zip(buf.as_chunks_mut::<8>().0) {
            r.write(row);
        }
        out.len() as i32
    })
}

impl Rect {
    fn horizontal(self) -> bool {
        self.h == 1
    }
    fn span(self) -> (i32, i32) {
        if self.horizontal() {
            (self.x, self.right())
        } else {
            (self.y, self.bottom())
        }
    }
    fn segment(self, start: i32, end: i32) -> Self {
        if self.horizontal() {
            Self {
                x: start,
                w: end - start,
                ..self
            }
        } else {
            Self {
                y: start,
                h: end - start,
                ..self
            }
        }
    }
    fn touches(self, b: Self) -> bool {
        self.horizontal() == b.horizontal()
            && (if self.horizontal() {
                self.y == b.y
            } else {
                self.x == b.x
            })
            && self.span().0 <= b.span().1
            && b.span().0 <= self.span().1
    }
    fn erased_by(self, cut: Self) -> bool {
        (cut.w.max(cut.h) < 2 || self.horizontal() == cut.horizontal())
            && self.x < cut.right()
            && cut.x < self.right()
            && self.y < cut.bottom()
            && cut.y < self.bottom()
    }
    fn on_floor(self, room: Self) -> bool {
        self.x > room.x
            && self.y >= room.y + 2
            && self.right() < room.right()
            && self.bottom() < room.bottom()
    }
    fn supported_by(self, walls: &[Self]) -> bool {
        if !matches!((self.w, self.h), (2, 1) | (1, 2)) {
            return false;
        }
        let (start, end) = self.span();
        (start..end).all(|point| {
            walls
                .iter()
                .any(|&w| self.touches(w) && point >= w.span().0 && point < w.span().1)
        })
    }
}

// Input: operation, wall segments, doors, rooms. Result: one remove flag per
// wall then per door, followed by the inserted rectangles, in storage order.
#[no_mangle]
pub extern "C" fn layout_walls(add: u32, walls: u32, doors: u32, rooms: u32, min: i32) -> i32 {
    with_buffer(|buf| {
        let count = 1 + u64::from(walls) + u64::from(doors) + u64::from(rooms);
        if count > (buf.len() / 8) as u64 || min < 1 || add > 1 {
            return -1;
        }
        let rows = rects(buf, count as usize).unwrap();
        let op = rows[0];
        let (walls, other) = rows[1..].split_at(walls as usize);
        let (doors, rooms) = other.split_at(doors as usize);
        let (flags, output) = buf.split_at_mut(walls.len() + doors.len());
        flags.fill(0);
        let mut insert = Vec::new();
        let mut left = Vec::new();
        let (mut lo, mut hi) = op.span();
        for (i, &s) in walls.iter().enumerate() {
            let (from, to) = s.span();
            if add == 1 {
                if !op.touches(s) {
                    continue;
                }
                lo = lo.min(from);
                hi = hi.max(to);
            } else if s.erased_by(op) {
                // A single-tile eraser cuts either orientation at an intersection.
                let (a, b) = if s.horizontal() {
                    (op.x, op.right())
                } else {
                    (op.y, op.bottom())
                };
                if a - from >= min {
                    insert.push(s.segment(from, a));
                }
                if to - b >= min {
                    insert.push(s.segment(b, to));
                }
            } else {
                left.push(s);
                continue;
            }
            flags[i] = 1;
        }
        if add == 1 {
            insert.push(op.segment(lo, hi));
        } else {
            left.extend_from_slice(&insert);
            for (i, &d) in doors.iter().enumerate() {
                if rooms.iter().any(|&room| d.on_floor(room)) && !d.supported_by(&left) {
                    flags[walls.len() + i] = 1;
                }
            }
        }
        if insert.len() > output.len() / 8 {
            return -1;
        }
        for (r, row) in insert.iter().zip(output.as_chunks_mut::<8>().0) {
            r.write(row);
        }
        insert.len() as i32
    })
}

// The host resolves catalog sizes and chair orientation once per piece.
// Each 21-byte row: bottom-left x,y (f64), w,h,face (u8), source index (u16).
#[cfg(feature = "worker")]
#[derive(Clone, Copy)]
struct Piece {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    face: u8,
    source: u16,
}

#[cfg(feature = "worker")]
impl Piece {
    fn read(row: &[u8; 21]) -> Self {
        Self {
            x: f64::from_le_bytes(row[..8].try_into().unwrap()),
            y: f64::from_le_bytes(row[8..16].try_into().unwrap()),
            w: f64::from(row[16]),
            h: f64::from(row[17]),
            face: row[18],
            source: u16::from_le_bytes([row[19], row[20]]),
        }
    }

    fn faces(self, table: Self, reach: f64) -> bool {
        if self.source == table.source {
            return false;
        }
        let right = self.x + self.w;
        let top = self.y - self.h;
        let mid_x = (self.x + right) / 2.;
        let mid_y = (self.y + top) / 2.;
        let table_right = table.x + table.w;
        let table_top = table.y - table.h;
        let vertical = mid_x >= table.x && mid_x <= table_right;
        let horizontal = mid_y >= table_top && mid_y <= table.y;
        match self.face {
            0 => vertical && table_top >= self.y - reach - 4. && table_top <= self.y + reach,
            1 => vertical && table.y <= top + reach + 4. && table.y >= top - reach - 10.,
            2 => horizontal && table_right >= self.x - reach && table_right <= right + reach,
            3 => horizontal && table.x >= right - reach && table.x <= right + reach,
            _ => false,
        }
    }
}

// Chairs first, then tables. Return the first matching table's one-based row for each chair.
#[cfg(feature = "worker")]
#[no_mangle]
pub extern "C" fn layout_desks(chairs: u32, tables: u32, reach: f64) -> u32 {
    with_buffer(|buf| {
        let Some(count) = chairs.checked_add(tables) else {
            return 0;
        };
        let Some(rows) = buf.as_chunks::<21>().0.get(..count as usize) else {
            return 0;
        };
        let (seats, desks) = rows.split_at(chairs as usize);
        let desks: Vec<_> = desks.iter().map(Piece::read).collect();
        let matches: Vec<_> = seats
            .iter()
            .map(|row| {
                let chair = Piece::read(row);
                desks
                    .iter()
                    .position(|&d| chair.faces(d, reach))
                    .map_or(0, |i| (i + 1) as u16)
            })
            .collect();
        for (out, table) in buf.as_chunks_mut::<2>().0.iter_mut().zip(matches) {
            out.copy_from_slice(&table.to_le_bytes());
        }
        chairs
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(x: i32, y: i32, w: i32, h: i32) -> Rect {
        Rect { x, y, w, h }
    }

    fn write(rows: &[Rect]) {
        with_buffer(|buf| {
            for (&rect, row) in rows.iter().zip(buf.as_chunks_mut::<8>().0) {
                rect.write(row);
            }
        });
    }

    #[test]
    fn connected_includes_the_house_and_chains_but_not_a_corner() {
        write(&[
            r(0, 0, 4, 4),
            r(-6, 1, 4, 2),
            r(-2, 1, 2, 2),
            r(4, 3, 2, 2),
            r(0, -4, 3, 4),
        ]);
        assert_eq!(layout_connected(5, 2), 5);
        with_buffer(|buf| assert_eq!(&buf[..5], &[1, 1, 1, 0, 1]));
        assert_eq!(layout_connected(u32::MAX, 2), 0);
        assert_eq!(layout_connected(0, 2), 0);
    }

    #[test]
    fn full_width_runs_clip_and_join_only_consecutive_rows() {
        let target = r(-64, -64, 64, 64);
        assert_eq!(uncovered(target, &[]), Some(vec![target]));
        assert_eq!(uncovered(target, &[target]), Some(vec![]));
        let rows = [r(-2, 0, 6, 6), r(-4, 1, 4, 3), r(2, 1, 6, 3), r(1, 2, 1, 1)];
        write(&rows);
        assert_eq!(layout_uncovered(4), 5);
        with_buffer(|buf| {
            assert_eq!(
                rects(buf, 5).unwrap(),
                [
                    r(-2, 0, 6, 1),
                    r(0, 1, 2, 1),
                    r(0, 2, 1, 1),
                    r(0, 3, 2, 1),
                    r(-2, 4, 6, 2)
                ]
            )
        });
        assert_eq!(layout_uncovered(0), -1);
        assert_eq!(layout_uncovered(u32::MAX), -1);
        assert_eq!(uncovered(r(0, 0, 65, 1), &[]), None);
    }

    #[test]
    fn cuts_both_walls_at_a_crossing_and_drops_only_unsupported_interior_doors() {
        let cross = [
            r(6, 6, 1, 1),
            r(3, 6, 8, 1),
            r(6, 2, 1, 6),
            r(5, 6, 2, 1),
            r(6, 2, 1, 2),
            r(3, 0, 2, 1),
            r(0, 0, 12, 12),
        ];
        write(&cross);
        assert_eq!(layout_walls(0, 2, 3, 1, 2), 3);
        with_buffer(|buf| {
            assert_eq!(&buf[..5], &[1, 1, 1, 0, 0]);
            assert_eq!(
                rects(&buf[5..], 3).unwrap(),
                [r(3, 6, 3, 1), r(7, 6, 4, 1), r(6, 2, 1, 4)]
            );
        });
        write(&[r(2, 0, 3, 1), r(0, 0, 2, 1), r(5, 0, 3, 1)]);
        assert_eq!(layout_walls(1, 2, 0, 0, 2), 1);
        with_buffer(|buf| assert_eq!(rects(&buf[2..], 1).unwrap(), [r(0, 0, 8, 1)]));
        assert_eq!(layout_walls(0, u32::MAX, 1, 1, 2), -1);
    }

    #[cfg(feature = "worker")]
    #[test]
    fn checks_chair_direction_and_inclusive_reach_before_selecting_the_first_table() {
        let seat = Piece {
            x: 0.,
            y: 0.,
            w: 16.,
            h: 21.,
            face: 0,
            source: 0,
        };
        let table = Piece {
            x: 8.,
            y: 28.,
            w: 32.,
            h: 22.,
            face: 0,
            source: 1,
        };
        assert!(seat.faces(table, 6.));
        assert!(!seat.faces(Piece { y: 28.01, ..table }, 6.));
        assert!(!seat.faces(Piece { source: 0, ..table }, 6.));
        assert!(Piece { face: 1, ..seat }.faces(Piece { y: -37., ..table }, 6.));
        assert!(Piece { face: 2, ..seat }.faces(
            Piece {
                x: -38.,
                y: 0.,
                ..table
            },
            6.
        ));
        assert!(Piece { face: 3, ..seat }.faces(
            Piece {
                x: 22.,
                y: 0.,
                ..table
            },
            6.
        ));
        with_buffer(|buf| {
            for (row, p) in buf.as_chunks_mut::<21>().0.iter_mut().zip([
                seat,
                Piece { y: 29., ..table },
                table,
                table,
            ]) {
                row[..8].copy_from_slice(&p.x.to_le_bytes());
                row[8..16].copy_from_slice(&p.y.to_le_bytes());
                row[16..19].copy_from_slice(&[p.w as u8, p.h as u8, p.face]);
                row[19..21].copy_from_slice(&p.source.to_le_bytes());
            }
        });
        assert_eq!(layout_desks(1, 3, 6.), 1);
        with_buffer(|buf| assert_eq!(&buf[..2], &[2, 0]));
        assert_eq!(layout_desks(u32::MAX, 1, 6.), 0);
    }
}
