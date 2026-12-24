//! Size and quota checks come from the protocol. These are the geometric
//! predicates that need the entire surrounding layout and furniture snapshot.
use super::{free_rows, rects, with_buffer, Rect};

// Statuses are decoded by layout-rust.ts. Never expose storage IDs to Wasm.
const OK: i32 = 0;
const OVERLAP: i32 = 1;
const LAND: i32 = 2;
const DISCONNECTED: i32 = 3;
const DECOR: i32 = 4;
const FACE: i32 = 5;
const WALL: i32 = 6;
const OUTSIDE: i32 = 7;
const MISSING: i32 = 8;

impl Rect {
    fn overlaps(self, b: Self) -> bool {
        self.x < b.right() && b.x < self.right() && self.y < b.bottom() && b.y < self.bottom()
    }

    pub(super) fn covers(self, x: i32, y: i32) -> bool {
        self.x <= x && x < self.right() && self.y <= y && y < self.bottom()
    }

    fn on_land(self, land: &[Self]) -> bool {
        free_rows(self, land).is_some_and(|rows| rows[..self.h as usize].iter().all(|&r| r == 0))
    }

    fn face(self, rows: i32) -> Self {
        Self {
            y: self.bottom(),
            h: rows,
            ..self
        }
    }

    // A v2 shared wall is one column, one row, or diagonally opposite corners.
    fn shares(self, b: Self, min: i32) -> bool {
        let w = self.right().min(b.right()) - self.x.max(b.x);
        let h = self.bottom().min(b.bottom()) - self.y.max(b.y);
        let column = w == 1 && (self.right() - 1 == b.x || b.right() - 1 == self.x);
        let row = h == 1 && (self.bottom() - 1 == b.y || b.bottom() - 1 == self.y);
        min > 0 && ((column && (row || h >= min)) || (row && w >= min))
    }

    fn face_clear(self, b: Self, min: i32, rows: i32) -> bool {
        !self.face(rows).overlaps(b)
            || (self.shares(b, min)
                && (self.bottom() - 1 == b.y || self.right().min(b.right()) - self.x.max(b.x) == 1))
    }
}

struct Site<'a> {
    land: &'a [Rect],
    rooms: &'a [Rect],
    walls: &'a [Rect],
    feet: &'a [Rect],
}

impl Site<'_> {
    fn blocked(&self, r: Rect) -> bool {
        self.feet.iter().any(|p| r.covers(p.x, p.y))
    }

    fn room(&self, r: Rect, change: Option<(Rect, bool)>, share: i32, rows: i32) -> i32 {
        if !r.on_land(self.land) {
            return LAND;
        }
        if self
            .rooms
            .iter()
            .any(|&q| r.overlaps(q) && !r.shares(q, share))
        {
            return OVERLAP;
        }
        if change.is_none() && self.blocked(r) {
            return DECOR;
        }
        let face = r.face(rows);
        if !face.on_land(self.land)
            || self
                .rooms
                .iter()
                .any(|&q| !r.face_clear(q, share, rows) || !q.face_clear(r, share, rows))
        {
            return FACE;
        }
        let Some((old, resize)) = change else {
            return if self.blocked(face) { FACE } else { OK };
        };
        if resize
            && self
                .walls
                .iter()
                .any(|&w| w.on_floor(old) && !w.on_floor(r))
        {
            return WALL;
        }
        // A resize retains north-wall decor too. Moves transport everything in
        // the original room. Preserve the first refusal in placement order.
        let usable = Rect {
            x: r.x + 1,
            w: r.w - 2,
            h: r.h - 1,
            ..r
        };
        for p in self.feet {
            if old.covers(p.x, p.y) {
                if resize && !usable.covers(p.x, p.y) {
                    return DECOR;
                }
            } else if r.covers(p.x, p.y) {
                return DECOR;
            } else if face.covers(p.x, p.y) {
                return FACE;
            }
        }
        OK
    }

    fn wall(&self, r: Rect) -> i32 {
        if !self.rooms.iter().any(|&q| r.on_floor(q)) {
            return OUTSIDE;
        }
        if self.blocked(r) {
            return DECOR;
        }
        // Crossings in the other direction never count as duplicate tiles.
        let (a, b) = r.span();
        let mut covered = 0u64;
        for &w in self.walls {
            if r.touches(w) {
                let (lo, hi) = w.span();
                let start = lo.max(a);
                let width = hi.min(b) - start;
                if width > 0 {
                    covered |= super::mask(width) << (start - a);
                }
            }
        }
        if covered == super::mask(b - a) {
            OVERLAP
        } else {
            OK
        }
    }
}

// Two leading rectangles (target, then house or previous room), then the four
// slices. The host omits irrelevant groups and the edited room by storage ID.
#[no_mangle]
pub extern "C" fn layout_check(
    op: u32,
    land: u32,
    rooms: u32,
    walls: u32,
    feet: u32,
    edge: i32,
    face: i32,
) -> i32 {
    with_buffer(|buf| {
        let n = 2 + [land, rooms, walls, feet]
            .into_iter()
            .map(u64::from)
            .sum::<u64>();
        if n > (buf.len() / 8) as u64 || !(1..=64).contains(&face) {
            return -1;
        }
        let rows = rects(buf, n as usize).unwrap();
        let (r, old) = (rows[0], rows[1]);
        if !(1..=64).contains(&r.w) || !(1..=64).contains(&r.h) {
            return -1;
        }
        let (land, tail) = rows[2..].split_at(land as usize);
        let (rooms, tail) = tail.split_at(rooms as usize);
        let (walls, feet) = tail.split_at(walls as usize);
        let site = Site {
            land,
            rooms,
            walls,
            feet,
        };
        match op {
            0 => {
                if r.overlaps(old) || land.iter().any(|&p| r.overlaps(p)) {
                    OVERLAP
                } else if r.joined(old, edge) || land.iter().any(|&p| r.joined(p, edge)) {
                    OK
                } else {
                    DISCONNECTED
                }
            }
            1..=3 => site.room(r, (op != 1).then_some((old, op == 2)), edge, face),
            4 => {
                if !r.on_land(land) {
                    LAND
                } else if site.blocked(r) {
                    DECOR
                } else {
                    OK
                }
            }
            5 => site.wall(r),
            6 => {
                if walls.iter().any(|&w| w.erased_by(r)) {
                    OK
                } else {
                    MISSING
                }
            }
            _ => -1,
        }
    })
}

// Desk bounds, followed by the candidate and existing items (x, base, width).
// Use f64 for exact parity with the web, including stretched or fractional surfaces.
#[no_mangle]
pub extern "C" fn layout_desk_place(count: u32, slack: f64, depth: f64) -> i32 {
    with_buffer(|buf| {
        let num = |i: usize| f64::from_le_bytes(buf[i * 8..i * 8 + 8].try_into().unwrap());
        if count as usize > (buf.len() / 8 - 7) / 3 {
            return -1;
        }
        let (x, y, w) = (num(4), num(5), num(6));
        if x < num(0) - slack || x + w > num(1) + slack || y < num(2) || y > num(3) {
            return 1;
        }
        for i in 0..count as usize {
            let at = 7 + 3 * i;
            let (left, base, width) = (num(at), num(at + 1), num(at + 2));
            if x < left + width && left < x + w && y - depth < base && base - depth < y {
                return 2;
            }
        }
        0
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn r(x: i32, y: i32, w: i32, h: i32) -> Rect {
        Rect { x, y, w, h }
    }
    fn load(rows: &[Rect]) {
        with_buffer(|buf| {
            for (&r, b) in rows.iter().zip(buf.as_chunks_mut::<8>().0) {
                r.write(b);
            }
        });
    }
    #[test]
    fn shared_room_and_furniture_on_a_boundary() {
        load(&[
            r(-8, 0, 8, 8),
            r(0, 0, 1, 1),
            r(-8, 0, 4, 10),
            r(-4, 0, 4, 10),
            r(-1, 0, 8, 8),
            r(-4, 8, 1, 1),
        ]);
        assert_eq!(layout_check(1, 2, 1, 0, 0, 0, 2), OVERLAP);
        assert_eq!(layout_check(1, 2, 1, 0, 0, 4, 2), OK);
        assert_eq!(layout_check(1, 2, 1, 0, 1, 4, 2), FACE);
        assert_eq!(layout_check(4, 1, 0, 0, 0, 4, 2), LAND);
        assert_eq!(layout_check(4, u32::MAX, 0, 0, 0, 4, 2), -1);
    }
    #[test]
    fn moving_carries_obstacles_but_resizing_preserves_walls() {
        load(&[
            r(0, 0, 8, 8),
            r(0, 0, 10, 10),
            r(0, 0, 10, 10),
            r(7, 2, 2, 1),
            r(7, 3, 1, 1),
        ]);
        assert_eq!(layout_check(2, 1, 0, 1, 1, 4, 2), WALL);
        assert_eq!(layout_check(3, 1, 0, 1, 1, 4, 2), OK);
        assert_eq!(layout_check(2, 1, 0, 0, 1, 4, 2), DECOR);
    }
    #[test]
    fn checks_land_and_parallel_wall_coverage() {
        load(&[
            r(2, 3, 6, 1),
            r(8, 2, 3, 4),
            r(0, 0, 10, 10),
            r(2, 3, 2, 1),
            r(4, 3, 4, 1),
        ]);
        assert_eq!(layout_check(0, 0, 0, 0, 0, 2, 2), DISCONNECTED);
        assert_eq!(layout_check(5, 0, 1, 2, 0, 0, 2), OVERLAP);
        assert_eq!(layout_check(5, 0, 1, 1, 0, 0, 2), OK);
        assert_eq!(layout_check(6, 0, 1, 2, 0, 0, 2), OK);
    }
    #[test]
    fn desk_edges_and_feet_touching_are_allowed() {
        with_buffer(|buf| {
            for (b, x) in buf
                .as_chunks_mut::<8>()
                .0
                .iter_mut()
                .zip([0.0_f64, 40., 0., 10., -3., 4., 9., 0., 8., 12.])
            {
                *b = x.to_le_bytes();
            }
        });
        assert_eq!(layout_desk_place(1, 3., 4.), 0);
        assert_eq!(layout_desk_place(1, 2., 4.), 1);
        assert_eq!(layout_desk_place(1, 3., 4.1), 2);
        assert_eq!(layout_desk_place(u32::MAX, 3., 4.), -1);
    }
}
