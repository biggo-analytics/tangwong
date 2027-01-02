//! Where a calendar in Thai time shows what other parts of the house keep as moments: the cards of a Trello board with
//! the moment they are due, and the appointments of a team room.
use crate::with_buffer;

/// Bangkok is seven hours ahead all year.
const THAI_MS: f64 = 7. * 3_600_000.;
const MINUTE_MS: f64 = 60_000.;
const DAY: i64 = 1440;
/// Days beyond this many from 1970 are a mistake.
const FAR: f64 = 200_000. * 1440.;

/// Minutes since 1970 in Thai time.
fn minute(ms: f64) -> Option<i64> {
    let at = ((ms + THAI_MS) / MINUTE_MS).floor();
    (-FAR..=FAR).contains(&at).then_some(at as i64)
}

/// What touches the days from `from` up to and with `to`, in the order in which it begins, and at most `limit` of it.
///
/// The buffer holds `rows` pairs of `f64`: when it begins and when it ends, in milliseconds since 1970. An end that is
/// no number, or that comes before the beginning, is none: the thing takes no time. The answer takes their place as four
/// `i32` each: which row, the first day, the minute of it (-1 for whole days) and the length in minutes or in days.
/// Whatever lasts a day or longer is whole days. It is how many there are, or -1 for more rows than fit.
#[no_mangle]
pub extern "C" fn cal_moments(rows: usize, from: i32, to: i32, limit: usize) -> i32 {
    with_buffer(|buf| {
        let Some(input) = buf.as_chunks::<16>().0.get(..rows) else {
            return -1;
        };
        let mut found: Vec<(i64, [i32; 4])> = Vec::new();
        for (i, raw) in input.iter().enumerate() {
            let (at, end) = raw.split_at(8);
            let read = |part: &[u8]| f64::from_le_bytes(std::array::from_fn(|i| part[i]));
            let Some(start) = minute(read(at)) else {
                continue;
            };
            let end = minute(read(end)).map_or(start, |end| end.max(start));
            let (first, last) = (start.div_euclid(DAY), (end - 1).max(start).div_euclid(DAY));
            if first > i64::from(to) || last < i64::from(from) {
                continue;
            }
            let (minute, length) = if end - start >= DAY {
                (-1, last - first + 1)
            } else {
                (start.rem_euclid(DAY), end - start)
            };
            found.push((
                start,
                [i as i32, first as i32, minute as i32, length as i32],
            ));
        }
        found.sort_unstable();
        found.truncate(limit);
        for ((_, out), raw) in found.iter().zip(buf.as_chunks_mut::<16>().0) {
            for (n, raw) in out.iter().zip(raw.as_chunks_mut::<4>().0) {
                *raw = n.to_le_bytes();
            }
        }
        found.len() as i32
    })
}

#[cfg(test)]
mod tests {
    use super::{super::row, *};
    use crate::dates::tests::NEW_YEAR;

    /// A moment of Thai time.
    fn at(day: i32, hour: f64) -> f64 {
        f64::from(day) * 86_400_000. + hour * 3_600_000. - THAI_MS
    }

    fn moments(rows: &[(f64, f64)], from: i32, to: i32, limit: usize) -> Vec<[i32; 4]> {
        with_buffer(|buf| {
            for (raw, n) in buf
                .as_chunks_mut::<8>()
                .0
                .iter_mut()
                .zip(rows.iter().flat_map(|(a, b)| [a, b]))
            {
                *raw = n.to_le_bytes();
            }
        });
        let n = cal_moments(rows.len(), from, to, limit);
        assert!(n >= 0);
        with_buffer(|buf| {
            let rows = buf.as_chunks::<16>().0;
            rows[..n as usize].iter().map(|raw| row(raw)).collect()
        })
    }

    #[test]
    fn a_card_is_due_on_its_day_in_bangkok() {
        let none = f64::NAN;
        // one in the morning in Bangkok is still the day before in UTC
        let cards = [
            (at(NEW_YEAR + 1, 17.), none),
            (at(NEW_YEAR, 1.), none),
            (at(NEW_YEAR, 0.), none),
            (at(NEW_YEAR + 2, 0.), none),
            (at(NEW_YEAR, 0.) - 1., none),
        ];
        assert_eq!(
            moments(&cards, NEW_YEAR, NEW_YEAR + 1, 9),
            [
                [2, NEW_YEAR, 0, 0],
                [1, NEW_YEAR, 60, 0],
                [0, NEW_YEAR + 1, 1020, 0]
            ]
        );
        // seconds do not count, and the earliest come first when there are too many
        assert_eq!(
            moments(&[(at(NEW_YEAR, 9.) + 59_999., none)], NEW_YEAR, NEW_YEAR, 9),
            [[0, NEW_YEAR, 540, 0]]
        );
        assert_eq!(
            moments(&cards, NEW_YEAR - 9, NEW_YEAR + 9, 2),
            [[4, NEW_YEAR - 1, 1439, 0], [2, NEW_YEAR, 0, 0]]
        );
    }

    #[test]
    fn an_appointment_has_a_length() {
        let rows = [
            (at(NEW_YEAR, 9.), at(NEW_YEAR, 10.5)),
            // over midnight
            (at(NEW_YEAR, 23.), at(NEW_YEAR, 25.)),
            // a day and longer
            (at(NEW_YEAR, 9.), at(NEW_YEAR + 1, 9.)),
            (at(NEW_YEAR, 0.), at(NEW_YEAR + 1, 0.)),
            (at(NEW_YEAR, 9.), at(NEW_YEAR, 8.)),
        ];
        assert_eq!(
            moments(&rows, NEW_YEAR, NEW_YEAR, 9),
            [
                [3, NEW_YEAR, -1, 1],
                [0, NEW_YEAR, 540, 90],
                [2, NEW_YEAR, -1, 2],
                [4, NEW_YEAR, 540, 0],
                [1, NEW_YEAR, 1380, 120]
            ]
        );
        // the day after sees what goes on over midnight, and not what ends at it
        assert_eq!(
            moments(&rows, NEW_YEAR + 1, NEW_YEAR + 1, 9),
            [[2, NEW_YEAR, -1, 2], [1, NEW_YEAR, 1380, 120]]
        );
    }

    #[test]
    fn strange_moments_are_left_out() {
        let rows = [
            (f64::NAN, 0.),
            (f64::INFINITY, 0.),
            (f64::MAX, 0.),
            (f64::MIN, 0.),
            (at(NEW_YEAR, 9.), f64::INFINITY),
        ];
        assert_eq!(
            moments(&rows, i32::MIN, i32::MAX, 9),
            [[4, NEW_YEAR, 540, 0]]
        );
        assert_eq!(moments(&[], 0, 9, 9), [] as [[i32; 4]; 0]);
        assert_eq!(cal_moments(4097, 0, 9, 9), -1);
        assert_eq!(cal_moments(usize::MAX, 0, 9, 9), -1);
    }
}
