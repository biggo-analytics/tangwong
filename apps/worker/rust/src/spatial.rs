//! Stateless house geometry. The host retains WebSockets, protocol zone strings and
//! hibernation attachments. Coordinates and millisecond timestamps stay JS numbers.
use crate::with_buffer;

const INTEREST: f64 = 640.0;
const NEAR: f64 = 160.0;

#[no_mangle]
pub extern "C" fn spatial_interest_radius() -> f64 {
    INTEREST
}

#[no_mangle]
pub extern "C" fn spatial_near_radius() -> f64 {
    NEAR
}

fn within(ax: f64, ay: f64, bx: f64, by: f64, radius: f64) -> bool {
    let dx = ax - bx;
    let dy = ay - by;
    dx * dx + dy * dy <= radius * radius
}

// The host classifies zones with the protocol's isPrivateZone and compares
// the actual strings (including built room ids) without hashing or truncating.
const HEAR: u32 = 1;
const SHARE: u32 = 2;

#[no_mangle]
pub extern "C" fn spatial_access(
    ax: f64,
    ay: f64,
    bx: f64,
    by: f64,
    private_a: u32,
    private_b: u32,
    same_zone: u32,
    same_socket: u32,
    call_a: u32,
    call_b: u32,
) -> u32 {
    let hear = if private_a != 0 || private_b != 0 {
        same_zone != 0
    } else {
        within(ax, ay, bx, by, NEAR)
    };
    if hear {
        HEAR | SHARE
    } else if same_socket != 0 || (call_a != 0 && call_b != 0) {
        SHARE
    } else {
        0
    }
}

// Return all decisions for one recipient in one call. A newly visible peer
// needs to be sent back to the mover even if that peer is standing still.
const FORWARD: u32 = 1;
const REFRESH: u32 = 2;
const BATCH_FORWARD: u32 = 4;
const BATCH_REFRESH: u32 = 8;

#[no_mangle]
pub extern "C" fn spatial_relay(
    x: f64,
    y: f64,
    old_x: f64,
    old_y: f64,
    peer_x: f64,
    peer_y: f64,
    online: u32,
    mover_batch: u32,
    peer_batch: u32,
) -> u32 {
    if !within(x, y, peer_x, peer_y, INTEREST) {
        return 0;
    }
    let busy = online >= 12;
    let mut flags = FORWARD;
    if busy && peer_batch != 0 {
        flags |= BATCH_FORWARD;
    }
    if !within(old_x, old_y, peer_x, peer_y, INTEREST) {
        flags |= REFRESH;
        if busy && mover_batch != 0 {
            flags |= BATCH_REFRESH;
        }
    }
    flags
}

// One boundary crossing for a busy house. Each 17-byte input row contains
// two f64 coordinates and a batch flag. The compact output overwrites only
// rows already read. The host retains Map order and all socket references.
#[no_mangle]
pub extern "C" fn spatial_relays(
    x: f64,
    y: f64,
    old_x: f64,
    old_y: f64,
    count: u32,
    batch: u32,
) -> u32 {
    with_buffer(|buf| {
        if count as usize > buf.len() / 17 {
            return 0;
        }
        for i in 0..count as usize {
            let start = i * 17;
            let px = f64::from_le_bytes(buf[start..start + 8].try_into().unwrap());
            let py = f64::from_le_bytes(buf[start + 8..start + 16].try_into().unwrap());
            let accepts = u32::from(buf[start + 16]);
            buf[i] = spatial_relay(x, y, old_x, old_y, px, py, count, batch, accepts) as u8;
        }
        count
    })
}

// Input is a sequence of little-endian f64 timestamps in arrival order.
// Low bit: accepted. Remaining bits: expired prefix to remove, even on rejection.
#[no_mangle]
pub extern "C" fn spatial_admit_move(count: u32, now: f64) -> u32 {
    with_buffer(|buf| {
        let count = count as usize;
        if count > buf.len() / 8 {
            return 0;
        }
        let time = |i: usize| f64::from_le_bytes(buf[i * 8..i * 8 + 8].try_into().unwrap());
        let mut expired = 0;
        while expired < count && time(expired) <= now - 1000.0 {
            expired += 1;
        }
        let kept = count - expired;
        let reject = kept >= 10 || (kept >= 3 && time(count - 3) > now - 200.0);
        ((expired as u32) << 1) | u32::from(!reject)
    })
}

#[no_mangle]
pub extern "C" fn spatial_contains_tile(x: f64, y: f64, w: f64, h: f64, tx: f64, ty: f64) -> u32 {
    u32::from(tx >= x && tx < x + w && ty >= y && ty < y + h)
}

// Furniture is positioned by its bottom edge. A foot on an exact horizontal
// boundary belongs to the tile above it, also for negative coordinates.
#[no_mangle]
pub extern "C" fn spatial_contains_foot(
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    px: f64,
    py: f64,
    tile: f64,
) -> u32 {
    spatial_contains_tile(x, y, w, h, (px / tile).floor(), ((py - 1.0) / tile).floor())
}

#[no_mangle]
pub extern "C" fn spatial_contains_rect(
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    bx: f64,
    by: f64,
    bw: f64,
    bh: f64,
) -> u32 {
    u32::from(bx >= x && by >= y && bx + bw <= x + w && by + bh <= y + h)
}

// A positive intersection produces four little-endian f64 values (x, y, w, h).
#[no_mangle]
pub extern "C" fn spatial_intersection(
    ax: f64,
    ay: f64,
    aw: f64,
    ah: f64,
    bx: f64,
    by: f64,
    bw: f64,
    bh: f64,
) -> u32 {
    let x = ax.max(bx);
    let y = ay.max(by);
    let w = (ax + aw).min(bx + bw) - x;
    let h = (ay + ah).min(by + bh) - y;
    if w <= 0.0 || h <= 0.0 {
        return 0;
    }
    with_buffer(|buf| {
        for (out, value) in buf.as_chunks_mut::<8>().0.iter_mut().zip([x, y, w, h]) {
            out.copy_from_slice(&value.to_le_bytes());
        }
    });
    1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn access_keeps_private_zones_and_house_calls_distinct() {
        assert_eq!(
            spatial_access(0., 0., 96., 128., 0, 0, 0, 0, 0, 0),
            HEAR | SHARE
        );
        assert_eq!(spatial_access(0., 0., 96., 129., 0, 0, 1, 0, 0, 0), 0);
        assert_eq!(spatial_access(0., 0., 0., 0., 0, 1, 0, 0, 1, 0), 0);
        assert_eq!(spatial_access(0., 0., 0., 0., 1, 0, 0, 0, 1, 1), SHARE);
        assert_eq!(
            spatial_access(0., 0., 999., 0., 1, 1, 1, 0, 0, 0),
            HEAR | SHARE
        );
        assert_eq!(spatial_access(0., 0., 999., 0., 0, 0, 0, 1, 0, 0), SHARE);
    }

    #[test]
    fn relay_batches_each_direction_independently() {
        let relay =
            |old, size, mover, peer| spatial_relay(384., 512., old, 0., 0., 0., size, mover, peer);
        assert_eq!(relay(640., 12, 1, 1), FORWARD | BATCH_FORWARD);
        assert_eq!(relay(641., 11, 1, 1), FORWARD | REFRESH);
        assert_eq!(relay(641., 12, 1, 0), FORWARD | REFRESH | BATCH_REFRESH);
        assert_eq!(relay(641., 12, 0, 1), FORWARD | REFRESH | BATCH_FORWARD);
        assert_eq!(spatial_relay(385., 512., 0., 0., 0., 0., 12, 1, 1), 0);
    }

    #[test]
    fn movement_window_expires_before_it_checks_bursts() {
        let base = 1_800_000_000_000.0;
        let times = [0., 100., 200., 300., 400., 500., 600., 900., 901., 902.];
        with_buffer(|buf| {
            for (out, offset) in buf.as_chunks_mut::<8>().0.iter_mut().zip(times) {
                out.copy_from_slice(&f64::to_le_bytes(base + offset));
            }
        });
        assert_eq!(spatial_admit_move(0, base), 1);
        assert_eq!(spatial_admit_move(10, base + 999.), 0);
        assert_eq!(spatial_admit_move(10, base + 1000.), 2);
        assert_eq!(spatial_admit_move(10, base + 1100.), 5);
        assert_eq!(spatial_admit_move(10, base + 1902.), 21);
        assert_eq!(spatial_admit_move(u32::MAX, base), 0);
    }

    #[test]
    fn room_edges_and_land_clipping() {
        assert_eq!(spatial_contains_foot(-1., -1., 1., 1., -1., 0., 16.), 1);
        assert_eq!(spatial_contains_foot(-1., -1., 1., 1., -1., 1., 16.), 0);
        assert_eq!(spatial_contains_tile(-1., -1., 1., 1., 0., -1.), 0);
        assert_eq!(spatial_contains_rect(1., 2., 3., 4., 2., 3., 2., 3.), 1);
        assert_eq!(spatial_contains_rect(1., 2., 3., 4., 2., 3., 3., 3.), 0);
        assert_eq!(spatial_intersection(0., 0., 2., 2., 2., 1., 2., 1.), 0);
        assert_eq!(spatial_intersection(0., 0., 3., 2., 2., 1., 2., 1.), 1);
        with_buffer(|buf| {
            for (chunk, value) in buf.as_chunks::<8>().0.iter().zip([2., 1., 1., 1.]) {
                assert_eq!(*chunk, f64::to_le_bytes(value));
            }
        });
    }
}
