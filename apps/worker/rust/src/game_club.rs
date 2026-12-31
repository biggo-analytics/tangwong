//! Correspondence clocks and single-elimination brackets. No player identifiers
//! enter Wasm. The host maps each pairing to local seats 0 and 1.
use crate::with_buffer;

const DAY: f64 = 86_400_000.;
const PENDING: u8 = 2;
const ROW: usize = 10;

/// Return the number of first-round boards, -1 for an invalid field or -2 for capacity.
#[no_mangle]
pub extern "C" fn club_seed(total: u32, unique: u32, active: u32, player_peak: u32) -> i32 {
    if !matches!(total, 2 | 4 | 8) || total != unique {
        -1
    } else if active >= 32 || player_peak >= 8 {
        -2
    } else {
        (total / 2) as i32
    }
}

/// Duration codes 0 and 1 denote pending invitation and completed event retention.
/// Live boards use the actual hours. All clocks start from the supplied server time.
#[no_mangle]
pub extern "C" fn club_deadline(at: f64, duration: u32) -> f64 {
    let days = match duration {
        0 => 7.,
        1 => 30.,
        24 => 1.,
        72 => 3.,
        _ => return -1.,
    };
    at + days * DAY
}

/// Keep revisions as f64 so that an untrusted revision cannot wrap through i32.
/// Returns -1 for a stale action, 2 for a move or the winning seat for resignation.
#[no_mangle]
pub extern "C" fn club_turn(
    now: f64,
    due: f64,
    expected: f64,
    supplied: f64,
    seat: i32,
    turn: i32,
    resign: u32,
) -> i32 {
    if !now.is_finite()
        || !due.is_finite()
        || now >= due
        || expected != supplied
        || !(0..=1).contains(&seat)
        || !(0..=1).contains(&turn)
    {
        return -1;
    }
    match resign {
        1 => 1 - seat,
        0 if seat == turn => 2,
        _ => -1,
    }
}

/// Resolve all boards at once in seed order. Each row is f64 LE deadline,
/// turn, winner (2 when unresolved). Only the winner byte is updated on timeout.
/// Return the earliest live deadline, 0 for a champion, -1 to pair all winners,
/// or -2 if the snapshot is invalid. A clock of zero only queries the next wake.
#[no_mangle]
pub extern "C" fn club_round(count: usize, now: f64) -> f64 {
    if !matches!(count, 1 | 2 | 4) || !now.is_finite() || now < 0. {
        return -2.;
    }
    with_buffer(|buf| {
        let mut next = f64::INFINITY;
        for row in buf[..count * ROW].as_chunks_mut::<ROW>().0 {
            match row[9] {
                0 | 1 => continue,
                PENDING if row[8] < 2 => (),
                _ => return -2.,
            }
            let due = f64::from_le_bytes(row[..8].try_into().unwrap());
            if !due.is_finite() || due <= 0. {
                return -2.;
            }
            if due <= now {
                row[9] = 1 - row[8];
            } else {
                next = next.min(due);
            }
        }
        if next.is_finite() {
            next
        } else if count == 1 {
            0.
        } else {
            -1.
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valid_fields_and_limits() {
        for n in [2, 4, 8] {
            assert_eq!(club_seed(n, n, 31, 7), (n / 2) as i32);
        }
        assert_eq!(club_seed(3, 3, 0, 0), -1);
        assert_eq!(club_seed(4, 3, 0, 0), -1);
        assert_eq!(club_seed(8, 8, 32, 0), -2);
        assert_eq!(club_seed(8, 8, 0, 8), -2);
    }

    #[test]
    fn clocks_and_revision_guards() {
        assert_eq!(club_deadline(10., 24), 10. + DAY);
        assert_eq!(club_deadline(10., 72), 10. + DAY * 3.);
        assert_eq!(club_deadline(10., 0), 10. + DAY * 7.);
        assert_eq!(club_deadline(10., 1), 10. + DAY * 30.);
        assert_eq!(club_turn(8., 9., 0., 0., 1, 1, 0), 2);
        assert_eq!(club_turn(8., 9., 0., 0., 0, 1, 0), -1);
        assert_eq!(club_turn(8., 9., 0., 0., 0, 1, 1), 1);
        assert_eq!(club_turn(9., 9., 0., 0., 1, 1, 0), -1);
        assert_eq!(club_turn(8., 9., 0., 4294967296., 1, 1, 0), -1);
    }

    #[test]
    fn timeout_never_rewrites_finished_boards() {
        with_buffer(|buf| {
            for (i, (due, turn, winner)) in [(20_f64, 1, 1), (15., 0, 2), (10., 1, 2), (10., 0, 2)]
                .into_iter()
                .enumerate()
            {
                let row = &mut buf[i * ROW..][..ROW];
                row[..8].copy_from_slice(&due.to_le_bytes());
                row[8] = turn;
                row[9] = winner;
            }
        });
        assert_eq!(club_round(3, 0.), -2.);
        assert_eq!(club_round(4, 0.), 10.);
        assert_eq!(club_round(4, 10.), 15.);
        with_buffer(|b| assert_eq!([b[9], b[19], b[29], b[39]], [1, 2, 0, 1]));
        assert_eq!(club_round(4, 20.), -1.);
        with_buffer(|b| assert_eq!([b[9], b[19]], [1, 1]));
        assert_eq!(club_round(1, 20.), 0.);
    }
}
