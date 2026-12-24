//! Synchronous delivery plans. Each row represents a socket in the host's
//! current snapshot. Room names, socket IDs and message contents stay in JS.
use crate::{numeric::sfu_route, spatial::spatial_access, with_buffer};

const ROW: usize = 17;
const PRIVATE: u8 = 1;
const SAME_ZONE: u8 = 2;
const SOURCE: u8 = 4;
const IN_CALL: u8 = 8;
const SENDER: u8 = 16;

// Two f64 coordinates and flags per viewer, compacted in place to one byte.
// Near chat echoes to the sender. Pen frames go to the sharer's audience
// except the drawer, who need not be the sharer.
#[no_mangle]
pub extern "C" fn audience_plan(
    x: f64,
    y: f64,
    private: u32,
    call: u32,
    pen: u32,
    count: u32,
) -> u32 {
    with_buffer(|buf| {
        if count as usize > buf.len() / ROW || pen > 1 {
            return 0;
        }
        for i in 0..count as usize {
            let row = &buf[i * ROW..(i + 1) * ROW];
            let flags = row[16];
            let access = spatial_access(
                f64::from_le_bytes(row[..8].try_into().unwrap()),
                f64::from_le_bytes(row[8..16].try_into().unwrap()),
                x,
                y,
                u32::from(flags & PRIVATE),
                private,
                u32::from(flags & SAME_ZONE),
                u32::from(flags & SOURCE),
                u32::from(flags & IN_CALL),
                call,
            );
            // spatial_access returns bit 0 for near chat and bit 1 for a share.
            buf[i] = u8::from(if pen == 1 {
                flags & SENDER == 0 && access & 2 != 0
            } else {
                flags & SOURCE != 0 || access & 1 != 0
            });
        }
        count
    })
}

// Each pair is an ephemeral room index and two flags (call, private talk).
// Zero means no SFU and one represents the house call. Counts are per scope,
// so two meetings below the threshold cannot make one another eligible.
#[no_mangle]
pub extern "C" fn audience_sfu(count: u32, minimum: u32) -> u32 {
    if count > 254 || minimum == 0 {
        return 0;
    }
    with_buffer(|buf| {
        let n = count as usize;
        let mut counts = [0u8; 256];
        for i in 0..n {
            let room = buf[2 * i];
            let flags = buf[2 * i + 1];
            let scope = match sfu_route(u32::from(flags & 2), u32::from(room), u32::from(flags & 1))
            {
                1 => room,
                2 => 1,
                _ => 0,
            };
            counts[scope as usize] += 1;
            buf[i] = scope;
        }
        for scope in &mut buf[..n] {
            if u32::from(counts[*scope as usize]) < minimum {
                *scope = 0;
            }
        }
        count
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn private_room_call_and_pen_echo_are_independent() {
        let rows = [
            SAME_ZONE | SOURCE,
            SAME_ZONE | SENDER,
            PRIVATE,
            PRIVATE | IN_CALL,
        ];
        let write = || {
            with_buffer(|b| {
                for (i, flags) in rows.iter().enumerate() {
                    b[i * ROW..i * ROW + 16].fill(0);
                    b[i * ROW + 16] = *flags;
                }
            })
        };
        write();
        assert_eq!(audience_plan(1000., 0., 1, 1, 0, 4), 4);
        with_buffer(|b| assert_eq!(&b[..4], &[1, 1, 0, 0]));
        write();
        assert_eq!(audience_plan(1000., 0., 1, 1, 1, 4), 4);
        with_buffer(|b| assert_eq!(&b[..4], &[1, 0, 0, 1]));
    }

    #[test]
    fn public_distance_and_invalid_sizes() {
        with_buffer(|b| {
            b[..2 * ROW].fill(0);
            b[..8].copy_from_slice(&160f64.to_le_bytes());
            b[ROW..ROW + 8].copy_from_slice(&160.01f64.to_le_bytes());
        });
        assert_eq!(audience_plan(0., 0., 0, 0, 0, 2), 2);
        with_buffer(|b| assert_eq!(&b[..2], &[1, 0]));
        assert_eq!(audience_plan(0., 0., 0, 0, 0, u32::MAX), 0);
        assert_eq!(audience_plan(0., 0., 0, 0, 2, 1), 0);
    }

    #[test]
    fn count_scopes_before_writing_and_clear_old_results() {
        // Room 2 beats the house call. The last participant is in a private talk.
        let write =
            || with_buffer(|b| b[..12].copy_from_slice(&[2, 1, 2, 0, 3, 1, 0, 1, 0, 1, 3, 3]));
        write();
        assert_eq!(audience_sfu(6, 2), 6);
        with_buffer(|b| assert_eq!(&b[..6], &[2, 2, 0, 1, 1, 0]));
        write();
        assert_eq!(audience_sfu(6, 3), 6);
        with_buffer(|b| assert_eq!(&b[..6], &[0; 6]));
        assert_eq!(audience_sfu(255, 1), 0);
        assert_eq!(audience_sfu(1, 0), 0);
    }
}
