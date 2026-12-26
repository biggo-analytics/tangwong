//! Browser-only map and voice calculations. Room access, WebRTC and live objects stay on the page.
use crate::with_buffer;

fn number(b: &[u8]) -> f64 {
    f64::from_le_bytes(b[..8].try_into().unwrap())
}

// First the land in tile coordinates, then obstacles in map pixels, as [left,top,right,bottom].
// f64 preserves fractional furniture sizes and the actor's sub-pixel position at a doorway.
struct Floor<'a> {
    land: &'a [[u8; 32]],
    obstacles: &'a [[u8; 32]],
}

impl<'a> Floor<'a> {
    fn read(buf: &'a [u8], land: u32, solids: u32) -> Option<Self> {
        let n = u64::from(land) + u64::from(solids);
        if land == 0 || n > (buf.len() / 32) as u64 {
            return None;
        }
        let (land, obstacles) = buf[..32 * n as usize]
            .as_chunks::<32>()
            .0
            .split_at(land as usize);
        Some(Self { land, obstacles })
    }

    fn free(&self, x: f64, y: f64) -> bool {
        let (l, t) = (x - 5., y - 4.);
        let (r, b) = (l + 10., t + 4.);
        // boxOnLand with a 2px margin. Both dimensions are smaller than a tile.
        let xs = [((l - 2.) / 16.).floor(), ((r + 2.) / 16.).ceil() - 1.];
        let ys = [((t - 2.) / 16.).floor(), ((b + 2.) / 16.).ceil() - 1.];
        for &ty in &ys[..=usize::from(ys[0] != ys[1])] {
            for &tx in &xs[..=usize::from(xs[0] != xs[1])] {
                if !self.land.iter().any(|a| {
                    tx >= number(a)
                        && ty >= number(&a[8..])
                        && tx < number(&a[16..])
                        && ty < number(&a[24..])
                }) {
                    return false;
                }
            }
        }
        !self.obstacles.iter().any(|a| {
            l < number(&a[16..]) && r > number(a) && t < number(&a[24..]) && b > number(&a[8..])
        })
    }
}

const FALLBACK: i32 = -2;
const BLOCKED: i32 = -1;

// Row-major order matches the original walk. Return an index, never an unchecked destination.
#[no_mangle]
pub extern "C" fn world_grid(
    land: u32,
    solids: u32,
    cx: f64,
    cy: f64,
    dx: f64,
    dy: f64,
    cols: u32,
    rows: u32,
    step: u32,
) -> i32 {
    with_buffer(|buf| {
        let Some(floor) = Floor::read(buf, land, solids) else {
            return FALLBACK;
        };
        if !(1..=1024).contains(&cols)
            || !(1..=1024).contains(&rows)
            || !matches!(step, 2 | 4)
            || ![cx, cy, dx, dy].iter().all(|v| v.is_finite())
        {
            return FALLBACK;
        }
        let mut best = BLOCKED;
        let mut distance = f64::INFINITY;
        let mut pair = (0., 0.);
        for row in 0..rows {
            let y = dy + f64::from(row * step);
            if y * y > distance {
                continue;
            }
            for col in 0..cols {
                let x = dx + f64::from(col * step);
                let d = x * x + y * y;
                if d > distance || !floor.free(cx + x, cy + y) {
                    continue;
                }
                if d == distance {
                    // Equal radii with different offsets can round differently in browser Math.hypot.
                    if (x.abs(), y.abs()) != pair && (y.abs(), x.abs()) != pair {
                        best = FALLBACK
                    }
                    continue;
                }
                pair = (x.abs(), y.abs());
                distance = d;
                best = (row * cols + col) as i32;
            }
        }
        best
    })
}

// Only requested if a live host rule rejects the closest point. Keep the existing
// single-result search cheap. Return cell indices, never coordinates or access decisions.
const BATCH: usize = 32;

#[no_mangle]
pub extern "C" fn world_grid_options(
    land: u32,
    solids: u32,
    cx: f64,
    cy: f64,
    dx: i32,
    dy: i32,
    cols: u32,
    rows: u32,
    step: u32,
    rejected: u32,
) -> i32 {
    with_buffer(|buf| {
        let Some(floor) = Floor::read(buf, land, solids) else {
            return FALLBACK;
        };
        if !(1..=1024).contains(&cols)
            || !(1..=1024).contains(&rows)
            || !matches!(step, 2 | 4)
            || !cx.is_finite()
            || !cy.is_finite()
            || dx.unsigned_abs() > 4096
            || dy.unsigned_abs() > 4096
            || rejected >= cols * rows
        {
            return FALLBACK;
        }
        let mut choices = [(i32::MAX, 0u32); BATCH];
        let mut n = 0;
        for row in 0..rows {
            let y = dy + (row * step) as i32;
            if y * y >= choices[BATCH - 1].0 {
                continue;
            }
            for col in 0..cols {
                let i = row * cols + col;
                let x = dx + (col * step) as i32;
                let d = x * x + y * y;
                if i == rejected
                    || d >= choices[BATCH - 1].0
                    || !floor.free(cx + f64::from(x), cy + f64::from(y))
                {
                    continue;
                }
                let slot = choices[..n].partition_point(|v| v.0 <= d);
                choices.copy_within(slot..n.min(BATCH - 1), slot + 1);
                choices[slot] = (d, i);
                n = (n + 1).min(BATCH);
            }
        }
        // Leave the last radius to the reference search if the batch might split
        // a tie. The host compares Math.hypot and original row order within each radius.
        if n == BATCH {
            let edge = choices[n - 1].0;
            n = choices.partition_point(|v| v.0 < edge);
        }
        for (dst, (_, index)) in buf.as_chunks_mut::<4>().0.iter_mut().zip(&choices[..n]) {
            dst.copy_from_slice(&index.to_le_bytes());
        }
        n as i32
    })
}

// The first 384 bytes hold 24 unit vectors generated by this browser's Math.sin/cos.
#[no_mangle]
pub extern "C" fn world_radial(land: u32, solids: u32, x: f64, y: f64) -> i32 {
    with_buffer(|buf| {
        let (vectors, buf) = buf.split_at(24 * 16);
        let Some(floor) = Floor::read(buf, land, solids) else {
            return FALLBACK;
        };
        if !x.is_finite() || !y.is_finite() {
            return FALLBACK;
        }
        // The page already checked all 24 rays at the first radius.
        for i in 1..160 {
            let r = ((i + 1) * 2) as f64;
            for (k, v) in vectors.as_chunks::<16>().0.iter().enumerate() {
                if floor.free(x + number(v) * r, y + number(&v[8..]) * r) {
                    return (i * 24 + k) as i32;
                }
            }
        }
        BLOCKED
    })
}

#[no_mangle]
pub extern "C" fn world_radial_options(
    land: u32,
    solids: u32,
    x: f64,
    y: f64,
    rejected: u32,
) -> i32 {
    with_buffer(|buf| {
        let (vectors, scene) = buf.split_at(24 * 16);
        let Some(floor) = Floor::read(scene, land, solids) else {
            return FALLBACK;
        };
        if !x.is_finite() || !y.is_finite() || !(24..160 * 24).contains(&rejected) {
            return FALLBACK;
        }
        let mut choices = [0u32; BATCH];
        let mut n = 0;
        for i in rejected + 1..160 * 24 {
            let r = f64::from((i / 24 + 1) * 2);
            let v = &vectors[(i % 24) as usize * 16..];
            if floor.free(x + number(v) * r, y + number(&v[8..]) * r) {
                choices[n] = i;
                n += 1;
                if n == BATCH {
                    break;
                }
            }
        }
        for (dst, index) in buf.as_chunks_mut::<4>().0.iter_mut().zip(&choices[..n]) {
            dst.copy_from_slice(&index.to_le_bytes());
        }
        n as i32
    })
}

const MAX_PEERS: usize = 128;
#[derive(Default, Clone, Copy)]
struct Peer {
    sid: u32,
    x: i32,
    y: i32,
    ring: u16,
}
impl Peer {
    fn distance(self, other: Self) -> i64 {
        let dx = i64::from(self.x) - i64::from(other.x);
        let dy = i64::from(self.y) - i64::from(other.y);
        dx * dx + dy * dy
    }
    fn nearest(self, all: &[Peer]) -> Option<u32> {
        all.iter()
            .filter(|p| p.sid != self.sid)
            .min_by_key(|&&p| (self.distance(p), p.sid))
            .map(|p| p.sid)
    }
}

// One 16-byte row per eligible peer, local first. No names, zones or account IDs.
// Byte 14 is the result: 0 outside, 1 inside, 2 exact radius (host Math.hypot tie).
#[no_mangle]
pub extern "C" fn world_proximity(n: u32, duo: u32) -> i32 {
    let n = n as usize;
    if !(1..=MAX_PEERS).contains(&n) || duo > u16::MAX.into() {
        return FALLBACK;
    }
    with_buffer(|buf| {
        let mut peers = [Peer::default(); MAX_PEERS];
        for (p, b) in peers[..n].iter_mut().zip(buf.as_chunks::<16>().0) {
            p.sid = u32::from_le_bytes(b[..4].try_into().unwrap());
            p.x = i32::from_le_bytes(b[4..8].try_into().unwrap());
            p.y = i32::from_le_bytes(b[8..12].try_into().unwrap());
            p.ring = u16::from_le_bytes(b[12..14].try_into().unwrap());
            if p.x.unsigned_abs() > 65535 || p.y.unsigned_abs() > 65535 {
                return FALLBACK;
            }
        }
        let peers = &peers[..n];
        let me = peers[0];
        let duo = duo as u16;
        let nearest = if me.ring == duo {
            me.nearest(peers)
        } else {
            None
        };
        for (i, &p) in peers.iter().enumerate().skip(1) {
            let radius = i64::from(me.ring.min(p.ring));
            let d = me.distance(p);
            buf[i * 16 + 14] = if d > radius * radius
                || (me.ring == duo && nearest != Some(p.sid))
                // For a remote duo ring we only need to disprove that this listener wins.
                || (p.ring == duo && peers[1..].iter().any(|&q| {
                    q.sid != p.sid && (p.distance(q), q.sid) < (d, me.sid)
                })) {
                0
            } else if d == radius * radius {
                2
            } else {
                1
            };
        }
        n as i32
    })
}

// The host retains every microphone. Rank only the remaining eligible links and
// return their input indices in preference order, stopping once the budget is full.
#[no_mangle]
pub extern "C" fn world_links(n: u32, slots: u32) -> i32 {
    let (n, slots) = (n as usize, slots as usize);
    if n > MAX_PEERS || slots > n {
        return FALLBACK;
    }
    with_buffer(|buf| {
        let mut ranks = [(0., 0u32, 0u8); MAX_PEERS];
        let ranks = &mut ranks[..n];
        for (i, (rank, b)) in ranks.iter_mut().zip(buf.as_chunks::<16>().0).enumerate() {
            let d = number(b);
            let sid = u32::from_le_bytes(b[8..12].try_into().unwrap());
            if !d.is_finite() {
                return FALLBACK;
            }
            let share = if b[12] != 0 { 0. } else { 2e6 };
            let linked = if b[13] != 0 { 0. } else { 1e6 };
            *rank = (share + linked + d, sid, i as u8);
        }
        for i in 0..slots {
            let mut best = i;
            for j in i + 1..n {
                if ranks[j] < ranks[best] {
                    best = j
                }
            }
            ranks.swap(i, best);
            buf[i] = ranks[i].2;
        }
        slots as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn grid_includes_edges_and_skips_a_wall() {
        with_buffer(|b| {
            for (i, v) in [0f64, 0., 4., 4., 19., 0., 21., 64.]
                .into_iter()
                .enumerate()
            {
                b[8 * i..8 * i + 8].copy_from_slice(&v.to_le_bytes());
            }
        });
        assert_eq!(world_grid(1, 1, 20., 20., -6., 0., 7, 1, 2), 0);
        assert_eq!(world_grid(1, 0, 7., 6., 0., 0., 1, 1, 2), 0);
        assert_eq!(world_grid(1, 0, 6., 6., 0., 0., 1, 1, 2), BLOCKED);
        assert_eq!(world_grid(1, u32::MAX, 0., 0., 0., 0., 1, 1, 2), FALLBACK);
        assert_eq!(world_radial(u32::MAX, 1, 0., 0.), FALLBACK);
    }
    #[test]
    fn grid_options_skip_rejected_cell_and_leave_clipped_ties_for_host() {
        with_buffer(|b| {
            for (i, v) in [0f64, 0., 40., 40.].into_iter().enumerate() {
                b[8 * i..8 * i + 8].copy_from_slice(&v.to_le_bytes());
            }
        });
        assert_eq!(
            world_grid_options(1, 0, 150., 150., i32::MIN, 0, 33, 33, 4, 544),
            FALLBACK
        );
        assert_eq!(
            world_grid_options(1, 0, 150., 150., -64, -64, 33, 33, 4, 1089),
            FALLBACK
        );
        let n = world_grid_options(1, 0, 150., 150., -64, -64, 33, 33, 4, 544);
        assert!(n >= 4 && n < BATCH as i32);
        with_buffer(|b| {
            let choices: Vec<_> = b[..n as usize * 4]
                .as_chunks::<4>()
                .0
                .iter()
                .map(|v| u32::from_le_bytes(*v))
                .collect();
            assert_eq!(&choices[..4], &[511, 543, 545, 577]);
            assert!(!choices.contains(&544));
        });
    }

    #[test]
    fn radial_options_stay_inside_the_spiral() {
        with_buffer(|b| {
            b[..24 * 16].fill(0);
            for (i, v) in [0f64, 0., 40., 40.].into_iter().enumerate() {
                let start = 24 * 16 + 8 * i;
                b[start..start + 8].copy_from_slice(&v.to_le_bytes());
            }
        });
        assert_eq!(world_radial_options(1, 0, 150., 150., 3840), FALLBACK);
        assert_eq!(world_radial_options(1, 0, 150., 150., 3837), 2);
        with_buffer(|b| {
            assert_eq!(&b[..4], &3838u32.to_le_bytes());
            assert_eq!(&b[4..8], &3839u32.to_le_bytes());
        });
    }
    #[test]
    fn nearest_breaks_ties_by_session_id() {
        let me = Peer {
            sid: 12,
            ..Peer::default()
        };
        let a = Peer { sid: 3, x: 1, ..me };
        let b = Peer {
            sid: 2,
            x: -1,
            ..me
        };
        assert_eq!(me.nearest(&[me, a, b]), Some(2));
        assert_eq!(world_proximity(129, 40), FALLBACK);
        assert_eq!(world_links(8, 9), FALLBACK);
    }
}
