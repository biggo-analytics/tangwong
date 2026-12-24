//! Resolve simultaneous choices from the original baskets, including cycles.
//! Seats use their actual indices so gaps cannot change reveal ordering.
use crate::with_buffer;

const SEATS: usize = 6;
const STUMPS: usize = 5;
const KINDS: usize = 4;
const STORE: u8 = 1;
const PICK: u8 = 2;
const STEAL: u8 = 8;

// Layout: choices[6], baskets[6][4], burrows[6][4], stumps[5][4],
// picker masks[5], thief masks[6], reasons[6], and final scores[6][6].
// Each seat row in scores contains totals by kind, full sets, and points.
#[no_mangle]
pub extern "C" fn game_stumps_resolve(active: u32, finish: u32) -> i32 {
    with_buffer(|buf| {
        let n = active.count_ones() as usize;
        if active >= 64 || !(3..=SEATS).contains(&n) || finish > 1 {
            return -1;
        }
        let mut picks = [0u8; STUMPS];
        let mut thieves = [0u8; SEATS];
        for (seat, &choice) in buf[..SEATS].iter().enumerate() {
            if choice == 0 {
                continue;
            }
            if active & (1 << seat) == 0 {
                return -1;
            }
            match choice {
                STORE => {}
                PICK..=6 if ((choice - PICK) as usize) < n - 1 => {
                    picks[(choice - PICK) as usize] |= 1 << seat
                }
                STEAL..=13 => {
                    let target = (choice - STEAL) as usize;
                    if target == seat || active & (1 << target) == 0 {
                        return -1;
                    }
                    thieves[target] |= 1 << seat;
                }
                _ => return -1,
            }
        }
        // The complete bag holds 60 items. This bound also guarantees that
        // transfers and the final points fit in one byte, even for a malformed mix.
        if buf[6..74].iter().map(|&v| u32::from(v)).sum::<u32>() > 60 {
            return -1;
        }
        let mut initial = [0u8; 24];
        initial.copy_from_slice(&buf[6..30]);
        for (stump, &mask) in picks.iter().enumerate() {
            if mask.count_ones() == 1 {
                let to = 6 + KINDS * mask.trailing_zeros() as usize;
                let from = 54 + KINDS * stump;
                for i in 0..KINDS {
                    buf[to + i] += buf[from + i];
                    buf[from + i] = 0;
                }
            }
        }
        buf[74..79].copy_from_slice(&picks);
        buf[79..85].copy_from_slice(&thieves);
        for (seat, &mask) in thieves.iter().enumerate() {
            let base = seat * KINDS;
            let stored = buf[seat] == STORE;
            let basket = &initial[base..base + KINDS];
            // Clashes take precedence over a stored or empty target.
            let reason = if mask.count_ones() > 1 {
                1
            } else if stored {
                2
            } else if basket == [0; 4] {
                3
            } else {
                0
            };
            buf[85 + seat] = reason;
            let to = if stored {
                30 + base
            } else if mask != 0 && reason == 0 {
                6 + KINDS * mask.trailing_zeros() as usize
            } else {
                continue;
            };
            for (i, &v) in basket.iter().enumerate() {
                buf[to + i] += v;
                buf[6 + base + i] -= v;
            }
        }
        if finish == 0 {
            return 0;
        }
        let mut winners = 0;
        let mut best = (0, 0);
        for seat in 0..SEATS {
            if active & (1 << seat) == 0 {
                continue;
            }
            let offset = 91 + seat * 6;
            for i in 0..KINDS {
                buf[offset + i] = buf[6 + seat * KINDS + i] + buf[30 + seat * KINDS + i];
            }
            let [a, b, c, gold] = [
                buf[offset],
                buf[offset + 1],
                buf[offset + 2],
                buf[offset + 3],
            ];
            let sets = a.min(b).min(c);
            let points = a + b + c + 2 * sets + 2 * gold;
            buf[offset + 4] = sets;
            buf[offset + 5] = points;
            let score = (points, gold);
            if score > best {
                winners = 0;
                best = score;
            }
            if score == best {
                winners |= 1 << seat;
            }
        }
        winners
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn swaps_only_initial_baskets_and_breaks_ties_by_gold() {
        with_buffer(|buf| {
            buf[..127].fill(0);
            buf[..6].copy_from_slice(&[STEAL + 2, 0, STEAL, 0, PICK, 0]);
            buf[6] = 2;
            buf[6 + 2 * 4 + 3] = 1;
            buf[54] = 2;
        });
        assert_eq!(game_stumps_resolve(0b010101, 1), 1);
        with_buffer(|buf| {
            assert_eq!(&buf[6..10], &[0, 0, 0, 1]);
            assert_eq!(buf[14], 2);
            assert_eq!(buf[22], 2);
            assert_eq!(buf[54], 0);
            assert_eq!(buf[74], 16);
        });
    }

    #[test]
    fn clash_precedes_storing_and_missing_targets_are_invalid() {
        with_buffer(|buf| {
            buf[..127].fill(0);
            buf[..3].copy_from_slice(&[STORE, STEAL, STEAL]);
            buf[6] = 4;
        });
        assert_eq!(game_stumps_resolve(7, 0), 0);
        with_buffer(|buf| {
            assert_eq!(buf[85], 1);
            assert_eq!(buf[30], 4);
            buf[1] = STEAL + 5;
        });
        assert_eq!(game_stumps_resolve(7, 0), -1);
        assert_eq!(game_stumps_resolve(128, 0), -1);
    }
}
