//! Who is away on which day (ADR 0058): what a house says at its rooms and beside its people.
use super::{Span, AFTER_LUNCH, LONGEST, MIDNIGHT, NOON};
use crate::{calendar::row, dates::Work, with_buffer};

/// Leave by the clock that may go over days, as a team room keeps it: from `start` on the first day until `end` on the
/// last.
const CLOCK: u32 = 4;
/// The most days of one answer.
const WINDOW: i32 = 31;

impl Span {
    fn known(&self) -> bool {
        if self.part != CLOCK {
            return self.sound();
        }
        let days = i64::from(self.to) - i64::from(self.from);
        (0..=i64::from(LONGEST)).contains(&days)
            && (0..MIDNIGHT).contains(&self.start)
            && (0..=MIDNIGHT).contains(&self.end)
    }

    fn covers(&self, day: i32) -> (i32, i32) {
        if self.part != CLOCK {
            return self.on(day);
        }
        (
            if day == self.from { self.start } else { 0 },
            if day == self.to { self.end } else { MIDNIGHT },
        )
    }
}

/// Whether somebody works between two times away. Nobody does over lunch.
fn apart(end: i32, start: i32) -> bool {
    end < start && (end < NOON || AFTER_LUNCH < start)
}

/// The times at which people are away, from the day `from` on for `days` days, on those that the house works.
///
/// The buffer holds the holidays and then `rows` requests as six `i32`: which person (from 0), and the from, to, part,
/// start and end of the request. The answer takes their place as four `i32` each, in this order: the day counted from
/// `from`, the person, the first minute and the minute it ends. Two times of one person that touch, or that only lunch
/// keeps apart, are one. It is how many there are, -1 for input that makes no sense, or -2 for more than fit.
#[no_mangle]
pub extern "C" fn leave_away(from: i32, days: i32, week: u32, holidays: usize, rows: usize) -> i32 {
    if !(1..=WINDOW).contains(&days) {
        return -1;
    }
    let Some(end) = from.checked_add(days) else {
        return -1;
    };
    with_buffer(|buf| {
        let input = holidays
            .checked_mul(4)
            .and_then(|at| buf.get(at..))
            .and_then(|rest| rest.as_chunks::<24>().0.get(..rows));
        let (Some(work), Some(input)) = (Work::read(buf, week, holidays), input) else {
            return -1;
        };
        let mut times: Vec<[i32; 4]> = Vec::new();
        for raw in input {
            let [who, first, last, part, start, stop] = row(raw);
            let span = Span {
                from: first,
                to: last,
                part: part as u32,
                start,
                end: stop,
            };
            if who < 0 || !span.known() {
                continue;
            }
            for day in first.max(from)..=last.min(end - 1) {
                let (start, stop) = span.covers(day);
                if start < stop && work.works(day) {
                    times.push([day - from, who, start, stop]);
                }
            }
        }
        times.sort_unstable();
        let mut joined: Vec<[i32; 4]> = Vec::new();
        for time in times {
            match joined.last_mut() {
                Some(last) if last[..2] == time[..2] && !apart(last[3], time[2]) => {
                    last[3] = last[3].max(time[3]);
                }
                _ => joined.push(time),
            }
        }
        let out = buf.as_chunks_mut::<4>().0;
        if joined.len() * 4 > out.len() {
            return -2;
        }
        for (raw, n) in out.iter_mut().zip(joined.as_flattened()) {
            *raw = n.to_le_bytes();
        }
        joined.len() as i32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        calendar::tests::put,
        dates::tests::{NEW_YEAR, WEEKDAYS},
    };

    /// Monday 2027-01-04.
    const MON: i32 = NEW_YEAR + 3;
    const FULL: i32 = 0;
    const MORNING: i32 = 1;
    const AFTERNOON: i32 = 2;
    const HOURS: i32 = 3;
    const BY_CLOCK: i32 = CLOCK as i32;

    fn away(from: i32, days: i32, holidays: &[i32], rows: &[[i32; 6]]) -> Vec<[i32; 4]> {
        put(&[holidays, rows.as_flattened()].concat());
        let n = leave_away(from, days, WEEKDAYS, holidays.len(), rows.len());
        assert!(n >= 0, "{n}");
        with_buffer(|buf| {
            let rows = buf.as_chunks::<16>().0;
            rows[..n as usize].iter().map(|raw| row(raw)).collect()
        })
    }

    #[test]
    fn says_who_is_away_on_each_day() {
        // the second is away from Friday to Monday: nobody works over the weekend
        let rows = [
            [1, MON - 3, MON, FULL, 0, 0],
            [0, MON, MON, HOURS, 600, 720],
            [2, MON + 1, MON + 1, AFTERNOON, 0, 0],
        ];
        assert_eq!(
            away(MON - 3, 5, &[], &rows),
            [
                [0, 1, 0, 1440],
                [3, 0, 600, 720],
                [3, 1, 0, 1440],
                [4, 2, 780, 1440]
            ]
        );
        // a holiday says more than who would have been away on it
        assert_eq!(away(MON, 1, &[MON], &rows), [] as [[i32; 4]; 0]);
        assert_eq!(away(MON, 2, &[MON - 3, MON], &rows), [[1, 2, 780, 1440]]);
    }

    #[test]
    fn keeps_to_the_halves_of_the_first_and_last_day() {
        let rows = [[0, MON, MON + 2, MORNING, 0, 0]];
        assert_eq!(
            away(MON, 7, &[], &rows),
            [[0, 0, 0, 1440], [1, 0, 0, 1440], [2, 0, 0, 720]]
        );
        let rows = [[0, MON, MON + 1, AFTERNOON, 0, 0]];
        assert_eq!(
            away(MON, 7, &[], &rows),
            [[0, 0, 780, 1440], [1, 0, 0, 1440]]
        );
    }

    #[test]
    fn joins_what_only_lunch_keeps_apart() {
        let day = |rows: &[[i32; 3]]| {
            let rows: Vec<_> = rows
                .iter()
                .map(|[part, start, end]| [0, MON, MON, *part, *start, *end])
                .collect();
            away(MON, 1, &[], &rows)
                .iter()
                .map(|t| [t[2], t[3]])
                .collect::<Vec<_>>()
        };
        // both halves are the whole day, in whichever order they were asked for
        assert_eq!(day(&[[AFTERNOON, 0, 0], [MORNING, 0, 0]]), [[0, 1440]]);
        assert_eq!(day(&[[HOURS, 600, 720], [HOURS, 780, 840]]), [[600, 840]]);
        assert_eq!(day(&[[HOURS, 600, 660], [HOURS, 660, 690]]), [[600, 690]]);
        assert_eq!(day(&[[HOURS, 600, 750], [HOURS, 630, 660]]), [[600, 750]]);
        // an hour of work on either side of lunch keeps them two
        assert_eq!(
            day(&[[HOURS, 600, 690], [HOURS, 780, 840]]),
            [[600, 690], [780, 840]]
        );
        assert_eq!(
            day(&[[HOURS, 600, 720], [HOURS, 810, 840]]),
            [[600, 720], [810, 840]]
        );
    }

    #[test]
    fn two_people_are_never_joined() {
        let rows = [
            [0, MON, MON, MORNING, 0, 0],
            [1, MON, MON, AFTERNOON, 0, 0],
            [0, MON + 1, MON + 1, MORNING, 0, 0],
        ];
        assert_eq!(
            away(MON, 2, &[], &rows),
            [[0, 0, 0, 720], [0, 1, 780, 1440], [1, 0, 0, 720]]
        );
    }

    #[test]
    fn leave_by_the_clock_goes_over_days() {
        // from two o'clock on Friday until eleven on Tuesday
        let rows = [[0, MON - 3, MON + 1, BY_CLOCK, 840, 660]];
        assert_eq!(
            away(MON - 4, 7, &[], &rows),
            [[1, 0, 840, 1440], [4, 0, 0, 1440], [5, 0, 0, 660]]
        );
        // until midnight: there is nothing left of the day after
        let rows = [[0, MON, MON + 1, BY_CLOCK, 540, 0]];
        assert_eq!(away(MON, 2, &[], &rows), [[0, 0, 540, 1440]]);
        let rows = [[0, MON, MON, BY_CLOCK, 600, 540]];
        assert_eq!(away(MON, 1, &[], &rows), [] as [[i32; 4]; 0]);
    }

    #[test]
    fn passes_over_what_makes_no_sense() {
        let rows = [
            [-1, MON, MON, FULL, 0, 0],
            [0, MON, MON - 1, FULL, 0, 0],
            [0, MON, MON + 1, HOURS, 600, 660],
            [0, MON, MON, 5, 0, 0],
            [0, i32::MIN, i32::MAX, BY_CLOCK, 0, 0],
            [0, MON, MON, BY_CLOCK, -1, 60],
            [0, MON, MON, BY_CLOCK, 0, 1441],
            [0, MON - 365, MON, FULL, 0, 0],
        ];
        assert_eq!(away(MON, 1, &[], &rows), [[0, 0, 0, 1440]]);
        assert_eq!(leave_away(MON, 0, WEEKDAYS, 0, 0), -1);
        assert_eq!(leave_away(MON, 32, WEEKDAYS, 0, 0), -1);
        assert_eq!(leave_away(i32::MAX, 1, WEEKDAYS, 0, 0), -1);
        assert_eq!(leave_away(MON, 1, WEEKDAYS, 20_000, 0), -1);
        assert_eq!(leave_away(MON, 1, WEEKDAYS, usize::MAX, 0), -1);
        assert_eq!(leave_away(MON, 1, WEEKDAYS, 0, 2731), -1);
        // a house that never works has nobody away
        put(&rows[7]);
        assert_eq!(leave_away(MON, 1, 0, 0, 1), 0);
    }

    #[test]
    fn says_when_the_answer_does_not_fit() {
        let rows: Vec<_> = (0..1000)
            .map(|who| [who, MON, MON + 4, FULL, 0, 0])
            .collect();
        put(rows.as_flattened());
        assert_eq!(leave_away(MON, 5, WEEKDAYS, 0, 1000), -2);
        assert_eq!(away(MON, 4, &[], &rows).len(), 4000);
    }
}
