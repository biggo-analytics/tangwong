//! When people have time, and whether two things want the same room.
use super::row;
use crate::with_buffer;

const DAY: i32 = 1440;
/// Proposals on one day, so that the list shows more than one morning.
const A_DAY: usize = 3;
/// More people than an appointment may have.
const PEOPLE: u32 = 256;
const SLOT_BYTES: usize = 4 + PEOPLE as usize / 8;

struct Slot {
    from: i32,
    away: u32,
    seen: [u64; PEOPLE as usize / 64],
}

/// Times at which the fewest people are busy, best first, and at most three on a day.
///
/// The buffer holds `rows` busy times as three `i32`: which person (from 0), the first minute and the minute it ends.
/// Minutes count from midnight of the first day of the search. `days` has a bit for each day that may be used, from
/// `open` to `close` in minutes of the day; nothing starts before `now`. A proposal starts at a multiple of `step`.
///
/// The answer takes the place of the rows: the first minute as an `i32`, then 32 bytes with one bit per busy person,
/// least significant bit first. At most 32 days of three proposals fit comfortably in the same buffer.
/// It is the number of proposals, or -1 for input that makes no sense.
#[no_mangle]
#[allow(clippy::too_many_arguments)] // plain numbers are all that crosses the boundary
pub extern "C" fn cal_free(
    rows: usize,
    people: u32,
    mins: i32,
    open: i32,
    close: i32,
    days: u32,
    now: i32,
    step: i32,
    limit: usize,
) -> i32 {
    if !(1..=DAY).contains(&mins)
        || !(0..DAY).contains(&open)
        || !(open..=DAY).contains(&close)
        || !(5..=DAY).contains(&step)
        || !(1..=PEOPLE).contains(&people)
    {
        return -1;
    }
    with_buffer(|buf| {
        let Some(input) = buf.as_chunks::<12>().0.get(..rows) else {
            return -1;
        };
        let busy: Vec<(u32, i32, i32)> = input
            .iter()
            .map(|raw| {
                let [who, start, end] = row(raw);
                (who as u32, start, end)
            })
            .filter(|(who, start, end)| *who < people && start < end)
            .collect();
        let mut candidates = Vec::new();
        let mut chosen: Vec<Slot> = Vec::new();
        let rank = |s: &Slot| (s.away, s.from);
        for day in (0..32).filter(|day| days & (1 << day) != 0) {
            let midnight = day * DAY;
            let today: Vec<_> = busy
                .iter()
                .filter(|(_, start, end)| *start < midnight + close && midnight + open < *end)
                .collect();
            for start in (open..=close - mins).step_by(step as usize) {
                let (from, to) = (midnight + start, midnight + start + mins);
                if from < now {
                    continue;
                }
                let mut seen = [0_u64; PEOPLE as usize / 64];
                for (who, start, end) in &today {
                    if *start < to && from < *end {
                        seen[*who as usize / 64] |= 1 << (who % 64);
                    }
                }
                let away = seen.iter().map(|part| part.count_ones()).sum();
                if away < people {
                    candidates.push(Slot { from, away, seen });
                }
            }
            // Only proposals on the same day can rule each other out. Keep at most three masks
            // per day for the final ranking instead of keeping every candidate across all days.
            candidates.sort_unstable_by_key(rank);
            let first = chosen.len();
            for slot in candidates.drain(..) {
                if chosen[first..]
                    .iter()
                    .all(|s| (s.from - slot.from).abs() >= mins)
                {
                    chosen.push(slot);
                    if chosen.len() - first == A_DAY {
                        break;
                    }
                }
            }
        }
        chosen.sort_unstable_by_key(rank);
        chosen.truncate(limit);
        for (slot, out) in chosen.iter().zip(buf.as_chunks_mut::<SLOT_BYTES>().0) {
            out[..4].copy_from_slice(&slot.from.to_le_bytes());
            for (part, word) in slot.seen.iter().zip(out[4..].as_chunks_mut::<8>().0) {
                *word = part.to_le_bytes();
            }
        }
        chosen.len() as i32
    })
}

/// The first of `mine` spans that shares a minute with one of `others`: `place << 13 | place of the other`, or -1 for
/// none, or -2 when they do not fit. A span is two `i32`, its first minute and the minute it ends; `mine` come first.
#[no_mangle]
pub extern "C" fn cal_clash(mine: usize, others: usize) -> i32 {
    with_buffer(|buf| {
        let spans = buf.as_chunks::<8>().0;
        let Some(all) = mine
            .checked_add(others)
            .and_then(|count| spans.get(..count))
        else {
            return -2;
        };
        let (mine, others) = all.split_at(mine);
        for (i, a) in mine.iter().enumerate() {
            let [from, to] = row::<2>(a);
            let meets = |raw: &[u8; 8]| {
                let [start, end] = row::<2>(raw);
                start < to && from < end
            };
            if let Some(j) = others.iter().position(meets) {
                return (i << 13 | j) as i32;
            }
        }
        -1
    })
}

#[cfg(test)]
mod tests {
    use super::super::tests::put;
    use super::*;

    const OPEN: i32 = 540;
    const CLOSE: i32 = 1080;

    fn free(busy: &[[i32; 3]], people: u32, mins: i32, days: u32, now: i32) -> Vec<(i32, i32)> {
        put(busy.as_flattened());
        let n = cal_free(busy.len(), people, mins, OPEN, CLOSE, days, now, 30, 5);
        assert!(n >= 0);
        with_buffer(|buf| {
            buf.as_chunks::<SLOT_BYTES>()
                .0
                .iter()
                .take(n as usize)
                .map(|raw| {
                    let [from] = row(raw);
                    let away = raw[4..].iter().map(|b| b.count_ones() as i32).sum();
                    (from, away)
                })
                .collect()
        })
    }

    #[test]
    fn proposes_times_when_everybody_is_free() {
        // nobody is busy: three on the first day, then the next day
        assert_eq!(
            free(&[], 2, 60, 0b11, 0),
            [(540, 0), (600, 0), (660, 0), (DAY + 540, 0), (DAY + 600, 0)]
        );
        // one is busy until ten, the other from eleven to four
        let busy = [[0, 480, 600], [1, 660, 960]];
        assert_eq!(free(&busy, 2, 60, 1, 0), [(600, 0), (960, 0), (1020, 0)]);
        assert_eq!(free(&busy, 2, 120, 1, 0), [(960, 0), (540, 1), (660, 1)]);
    }

    #[test]
    fn takes_the_fewest_missing_when_nobody_fits() {
        // the first is away the whole day, and the second in the morning
        let busy = [[0, 0, DAY], [1, 0, 720]];
        assert_eq!(free(&busy, 3, 60, 1, 0), [(720, 1), (780, 1), (840, 1)]);
        // two busy times of one person are one person
        let busy = [[0, 540, 600], [0, 570, 700]];
        assert_eq!(free(&busy, 2, 480, 1, 0), [(540, 1)]);
        // everybody away: nothing to propose
        assert_eq!(free(&[[0, 0, DAY]], 1, 60, 1, 0), []);
    }

    #[test]
    fn returns_each_busy_person_once_in_their_original_position() {
        let busy = [255, 64, 63, 64, 7, 0, 128, 192].map(|who| [who, OPEN, CLOSE]);
        assert_eq!(free(&busy, 256, 540, 1, 0), [(OPEN, 7)]);
        with_buffer(|buf| {
            let mut mask = [0u8; 32];
            mask[0] = 0x81;
            mask[7] = 0x80;
            mask[8] = 1;
            mask[16] = 1;
            mask[24] = 1;
            mask[31] = 0x80;
            assert_eq!(buf[4..SLOT_BYTES], mask);
        });
        // Reusing the scratch space with a smaller group must clear all the old bits.
        assert_eq!(free(&[], 1, 540, 1, 0), [(OPEN, 0)]);
    }

    #[test]
    fn ranks_days_together_before_limiting_the_answer() {
        let busy = [[0, 0, DAY], [1, 0, 2 * DAY]];
        assert_eq!(
            free(&busy, 3, 60, 0b111, 0),
            [
                (2 * DAY + 540, 0),
                (2 * DAY + 600, 0),
                (2 * DAY + 660, 0),
                (DAY + 540, 1),
                (DAY + 600, 1)
            ]
        );
        assert_eq!(cal_free(0, 1, 5, 0, DAY, u32::MAX, 0, 5, usize::MAX), 96);
        assert_eq!(cal_free(0, 1, 5, 0, DAY, 1, 0, 5, 0), 0);
    }

    #[test]
    fn keeps_to_the_days_and_the_clock() {
        assert_eq!(
            free(&[], 1, 540, 0b1_0110, 0),
            [(DAY + 540, 0), (2 * DAY + 540, 0), (4 * DAY + 540, 0)]
        );
        // half past ten today
        assert_eq!(free(&[], 1, 240, 1, 630), [(630, 0)]);
        assert_eq!(free(&[], 1, 60, 1, DAY), []);
        // an appointment longer than the day is open
        assert_eq!(free(&[], 1, 541, 1, 0), []);
        // it goes on over midnight and is still in the way in the morning
        assert_eq!(
            free(&[[0, 1200, DAY + 600]], 1, 60, 0b10, 0),
            [(DAY + 600, 0), (DAY + 660, 0), (DAY + 720, 0)]
        );
    }

    #[test]
    fn many_people_and_strange_rows() {
        let busy: Vec<_> = (0..200).map(|who| [who, 540, 1020]).collect();
        assert_eq!(free(&busy, 256, 60, 1, 0)[0], (1020, 0));
        assert_eq!(free(&busy, 256, 540, 1, 0), [(540, 200)]);
        // a person nobody asked for, and a time that ends before it starts
        assert_eq!(
            free(&[[9, 0, DAY], [-1, 0, DAY], [0, 700, 600]], 1, 540, 1, 0),
            [(540, 0)]
        );
        let ask = |rows, people, mins, open, close, step| {
            cal_free(rows, people, mins, open, close, 1, 0, step, 5)
        };
        for bad in [
            ask(5462, 1, 60, 540, 1080, 30),
            ask(0, 0, 60, 540, 1080, 30),
            ask(0, 257, 60, 540, 1080, 30),
            ask(0, 1, 0, 540, 1080, 30),
            ask(0, 1, 1441, 540, 1080, 30),
            ask(0, 1, 60, -1, 1080, 30),
            ask(0, 1, 60, 540, 539, 30),
            ask(0, 1, 60, 540, 1441, 30),
            ask(0, 1, 60, 540, 1080, 0),
        ] {
            assert_eq!(bad, -1);
        }
    }

    #[test]
    fn finds_the_first_clash_of_a_room() {
        let clash = |mine: &[[i32; 2]], others: &[[i32; 2]]| {
            put(&[mine.as_flattened(), others.as_flattened()].concat());
            let n = cal_clash(mine.len(), others.len());
            (n >= 0).then_some((n >> 13, n & 8191))
        };
        let others = [[600, 660], [2000, 2060], [1990, 2010]];
        assert_eq!(clash(&[[540, 600], [660, 700]], &others), None);
        assert_eq!(clash(&[[540, 600], [2005, 2100]], &others), Some((1, 1)));
        assert_eq!(clash(&[[540, 601]], &others), Some((0, 0)));
        assert_eq!(clash(&[], &others), None);
        assert_eq!(clash(&[[0, 5000]], &[]), None);
        assert_eq!(cal_clash(8000, 193), -2);
        assert_eq!(cal_clash(usize::MAX, 1), -2);
    }
}
