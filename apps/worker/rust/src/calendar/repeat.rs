//! Which days a rule gives. A rule has its own day for each time, which names that time for good. A holiday can move
//! where it is shown: payday on the 25th is paid on Friday when the 25th is a Sunday.
use crate::{
    dates::{civil, day_of, weekday, Work},
    with_buffer,
};

const DAY: u32 = 1;
const WEEK: u32 = 2;
/// The same date of the month, or the last day of a month that is too short for it.
const MONTH: u32 = 3;
/// The same weekday of the month, as in the second Tuesday. The fifth stands for the last one.
const MONTH_WEEKDAY: u32 = 4;
const YEAR: u32 = 5;

/// On a day off: leave it out, or show it on the working day before or after.
const SKIP: u32 = 1;
const BEFORE: u32 = 2;
const AFTER: u32 = 3;

/// The furthest that a day off moves something. In a house that never works it stays where it is.
const SHIFT: i32 = 31;
/// Days beyond this many from 1970 are a mistake. It keeps every sum below inside an `i32`.
const FAR: i32 = 200_000;
/// The holidays stand before this place in the buffer, and the answer starts here.
const OUT: usize = 4096;

struct Rule {
    start: i32,
    unit: u32,
    every: i32,
    /// For `WEEK`: a bit for each weekday, 0 is Sunday.
    days: u32,
}

/// The Monday of the week that a day is in.
fn monday(day: i32) -> i32 {
    day - (weekday(day) as i32 + 6) % 7
}

fn month_length(year: i32, month: i32) -> i32 {
    day_of(year, month + 1, 1) - day_of(year, month, 1)
}

impl Rule {
    fn sound(&self) -> bool {
        matches!(self.unit, DAY | WEEK | MONTH | MONTH_WEEKDAY | YEAR)
            && (1..=999).contains(&self.every)
            && (-FAR..=FAR).contains(&self.start)
            && (self.unit != WEEK || self.days & 127 != 0)
    }

    /// Months between two turns, for the units that count in months.
    fn months(&self) -> i32 {
        if self.unit == YEAR {
            12 * self.every
        } else {
            self.every
        }
    }

    /// The number of the turn that `day` is in or after, never below the first (0).
    fn turn_at(&self, day: i32) -> i32 {
        let turn = match self.unit {
            DAY => (day - self.start) / self.every,
            WEEK => (monday(day) - monday(self.start)) / 7 / self.every,
            _ => {
                let ((y, m, _), (y0, m0, _)) = (civil(day), civil(self.start));
                ((y - y0) * 12 + m as i32 - m0 as i32) / self.months()
            }
        };
        turn.max(0)
    }

    /// The days of one turn, in order. Those of a first week may lie before the start.
    fn turn(&self, n: i32) -> impl Iterator<Item = i32> + '_ {
        let (first, bits) = match self.unit {
            DAY => (self.start + n * self.every, 1),
            WEEK => {
                // Monday comes first here, and Sunday last
                let bits = (self.days & 127) >> 1 | (self.days & 1) << 6;
                (monday(self.start) + 7 * n * self.every, bits)
            }
            _ => (self.month_day(n), 1),
        };
        (0..7)
            .filter(move |i| bits & (1 << i) != 0)
            .map(move |i| first + i)
    }

    fn month_day(&self, n: i32) -> i32 {
        let (year, month, date) = civil(self.start);
        let month = month as i32 + n * self.months();
        let length = month_length(year, month);
        if self.unit != MONTH_WEEKDAY {
            return day_of(year, month, 1) + (date as i32).min(length) - 1;
        }
        let first = day_of(year, month, 1);
        let ahead = (weekday(self.start) + 7 - weekday(first)) as i32 % 7;
        let nth = (date as i32 - 1) / 7;
        let day = ahead + 7 * nth;
        // the fifth: the last one, which is the fourth in most months
        first + if day < length { day } else { day - 7 }
    }
}

struct Turns<'a> {
    rule: Rule,
    /// The last day of its own that it may have.
    until: i32,
    /// How many times it happens, 0 for no end. A time that a day off left out is not counted.
    count: u32,
    off: u32,
    work: Work<'a>,
}

impl Turns<'_> {
    /// Where the time of `own` is shown, or nowhere.
    fn shown(&self, own: i32) -> Option<i32> {
        if self.work.works(own) {
            return Some(own);
        }
        let near = |step: i32| {
            (1..=SHIFT)
                .map(|n| own + step * n)
                .find(|day| self.work.works(*day))
                .unwrap_or(own)
        };
        match self.off {
            SKIP => None,
            BEFORE => Some(near(-1)),
            AFTER => Some(near(1)),
            _ => Some(own),
        }
    }

    /// Own and shown day of every time that is shown from `from` to `to`, in order, until `take` has enough.
    fn walk(&self, from: i32, to: i32, mut take: impl FnMut(i32, i32) -> bool) {
        let end = self.until.min(to.saturating_add(SHIFT));
        // a count needs every time from the start; anything else starts near the window
        let first = if self.count > 0 {
            0
        } else {
            self.rule.turn_at(from.saturating_sub(2 * SHIFT))
        };
        let (mut before, mut left) = (i32::MIN, self.count);
        for n in first.. {
            for own in self.rule.turn(n) {
                if own > end {
                    return;
                }
                if own < self.rule.start {
                    continue;
                }
                let Some(shown) = self.shown(own) else {
                    continue;
                };
                // a weekend moved to Friday gives one Friday, not three
                if shown == before {
                    continue;
                }
                before = shown;
                if self.count > 0 {
                    if left == 0 {
                        return;
                    }
                    left -= 1;
                }
                if (from..=to).contains(&shown) && !take(own, shown) {
                    return;
                }
            }
        }
    }
}

/// The days that a rule shows from `from` to `to`, as pairs of `i32` from byte 4096 on: its own day, and the day it is
/// shown on. Answers how many, or -1 for a rule that makes no sense. `limit` is the most to give, 0 for as many as fit.
/// The buffer holds the holidays.
#[no_mangle]
#[allow(clippy::too_many_arguments)] // plain numbers are all that crosses the boundary
pub extern "C" fn cal_dates(
    start: i32,
    unit: u32,
    every: i32,
    days: u32,
    until: i32,
    count: u32,
    off: u32,
    week: u32,
    holidays: usize,
    from: i32,
    to: i32,
    limit: usize,
) -> i32 {
    let rule = Rule {
        start,
        unit,
        every,
        days,
    };
    if !rule.sound() || off > AFTER || from < -FAR || to > FAR || holidays * 4 > OUT {
        return -1;
    }
    with_buffer(|buf| {
        let (input, out) = buf.split_at_mut(OUT);
        let Some(work) = Work::read(input, week, holidays) else {
            return -1;
        };
        let turns = Turns {
            rule,
            until,
            count,
            off,
            work,
        };
        let rows = out.as_chunks_mut::<8>().0;
        let room = if limit == 0 {
            rows.len()
        } else {
            limit.min(rows.len())
        };
        let mut n = 0;
        if from <= to {
            turns.walk(from, to, |own, shown| {
                rows[n][..4].copy_from_slice(&own.to_le_bytes());
                rows[n][4..].copy_from_slice(&shown.to_le_bytes());
                n += 1;
                n < room
            });
        }
        n as i32
    })
}

#[cfg(test)]
mod tests {
    use super::super::{row, tests::put};
    use super::*;
    use crate::dates::tests::{NEW_YEAR, WEEKDAYS};

    /// Monday 2027-01-04.
    const MON: i32 = NEW_YEAR + 3;
    const EVER: i32 = i32::MAX;

    struct Ask {
        start: i32,
        unit: u32,
        every: i32,
        days: u32,
        until: i32,
        count: u32,
        off: u32,
        week: u32,
        limit: usize,
    }
    const ASK: Ask = Ask {
        start: MON,
        unit: DAY,
        every: 1,
        days: 0,
        until: EVER,
        count: 0,
        off: 0,
        week: WEEKDAYS,
        limit: 0,
    };

    fn pairs(ask: &Ask, holidays: &[i32], from: i32, to: i32) -> Vec<(i32, i32)> {
        put(holidays);
        let n = cal_dates(
            ask.start,
            ask.unit,
            ask.every,
            ask.days,
            ask.until,
            ask.count,
            ask.off,
            ask.week,
            holidays.len(),
            from,
            to,
            ask.limit,
        );
        assert!(n >= 0);
        with_buffer(|buf| {
            buf[OUT..]
                .as_chunks::<8>()
                .0
                .iter()
                .take(n as usize)
                .map(|raw| {
                    let [own, shown] = row(raw);
                    (own, shown)
                })
                .collect()
        })
    }
    fn shown(ask: &Ask, holidays: &[i32], from: i32, to: i32) -> Vec<i32> {
        pairs(ask, holidays, from, to).iter().map(|p| p.1).collect()
    }
    /// Dates as `(month, day)`, for the long units.
    fn dates(ask: &Ask, from: i32, to: i32) -> Vec<(u32, u32)> {
        shown(ask, &[], from, to)
            .iter()
            .map(|d| (civil(*d).1, civil(*d).2))
            .collect()
    }
    const fn at(day: i32) -> i32 {
        NEW_YEAR + day - 1
    }

    #[test]
    fn days_and_weeks() {
        assert_eq!(
            shown(&Ask { every: 3, ..ASK }, &[], MON, MON + 9),
            [MON, MON + 3, MON + 6, MON + 9]
        );
        // the window opens between two times
        assert_eq!(
            shown(&Ask { every: 3, ..ASK }, &[], MON + 100, MON + 104),
            [MON + 102]
        );
        // Monday, Wednesday and Sunday every second week, from a Wednesday on
        let ask = Ask {
            start: MON + 2,
            unit: WEEK,
            every: 2,
            days: 0b000_1011,
            ..ASK
        };
        assert_eq!(
            shown(&ask, &[], 0, MON + 30),
            [
                MON + 2,
                MON + 6,
                MON + 14,
                MON + 16,
                MON + 20,
                MON + 28,
                MON + 30
            ]
        );
        assert_eq!(shown(&ask, &[], MON + 15, MON + 19), [MON + 16]);
        assert!(shown(&ask, &[], 0, MON + 1).is_empty());
        assert!(shown(&ask, &[], MON + 9, MON + 8).is_empty());
    }

    #[test]
    fn months_by_date_and_by_weekday() {
        // the 31st: the last day of shorter months, and back to the 31st after them
        let ask = Ask {
            start: at(31),
            unit: MONTH,
            ..ASK
        };
        assert_eq!(
            dates(&ask, NEW_YEAR, NEW_YEAR + 150),
            [(1, 31), (2, 28), (3, 31), (4, 30), (5, 31)]
        );
        assert_eq!(
            dates(&Ask { every: 5, ..ask }, NEW_YEAR + 200, NEW_YEAR + 520),
            [(11, 30), (4, 30)]
        );
        // the second Tuesday (12 January)
        let ask = Ask {
            start: at(12),
            unit: MONTH_WEEKDAY,
            ..ASK
        };
        assert_eq!(
            dates(&ask, NEW_YEAR, NEW_YEAR + 130),
            [(1, 12), (2, 9), (3, 9), (4, 13), (5, 11)]
        );
        // the fifth Friday (29 January) is the last Friday of every month
        let ask = Ask {
            start: at(29),
            unit: MONTH_WEEKDAY,
            ..ASK
        };
        assert_eq!(
            dates(&ask, NEW_YEAR, NEW_YEAR + 180),
            [(1, 29), (2, 26), (3, 26), (4, 30), (5, 28), (6, 25)]
        );
    }

    #[test]
    fn years_and_the_leap_day() {
        let leap = day_of(2028, 2, 29);
        let ask = Ask {
            start: leap,
            unit: YEAR,
            ..ASK
        };
        let got = shown(&ask, &[], leap, leap + 1500);
        assert_eq!(
            got.iter().map(|d| civil(*d)).collect::<Vec<_>>(),
            [
                (2028, 2, 29),
                (2029, 2, 28),
                (2030, 2, 28),
                (2031, 2, 28),
                (2032, 2, 29)
            ]
        );
        // far ahead without walking there
        assert_eq!(
            shown(&ask, &[], day_of(2060, 1, 1), day_of(2060, 12, 31)),
            [day_of(2060, 2, 29)]
        );
    }

    #[test]
    fn ends_on_a_day_or_after_some_times() {
        let ask = Ask {
            until: MON + 2,
            ..ASK
        };
        assert_eq!(shown(&ask, &[], 0, MON + 50), [MON, MON + 1, MON + 2]);
        let ask = Ask { count: 3, ..ASK };
        assert_eq!(shown(&ask, &[], 0, MON + 50), [MON, MON + 1, MON + 2]);
        assert_eq!(shown(&ask, &[], MON + 2, MON + 50), [MON + 2]);
        // times that a day off left out are made up for at the end
        let ask = Ask {
            start: MON + 3,
            count: 3,
            off: SKIP,
            ..ASK
        };
        assert_eq!(
            shown(&ask, &[MON + 4], 0, MON + 50),
            [MON + 3, MON + 7, MON + 8]
        );
    }

    #[test]
    fn days_off_leave_out_or_move() {
        // payday on the 25th. In 2027 April's is a Sunday, July's too, and September's a Saturday
        let pay = Ask {
            start: at(25),
            unit: MONTH,
            off: BEFORE,
            ..ASK
        };
        assert_eq!(
            dates(&pay, NEW_YEAR, NEW_YEAR + 280),
            [
                (1, 25),
                (2, 25),
                (3, 25),
                (4, 23),
                (5, 25),
                (6, 25),
                (7, 23),
                (8, 25),
                (9, 24)
            ]
        );
        // it keeps its own day, and a window sees what moved into it from outside
        let april = day_of(2027, 4, 25);
        assert_eq!(pairs(&pay, &[], april - 2, april - 2), [(april, april - 2)]);
        assert!(pairs(&pay, &[], april - 1, april).is_empty());
        // Friday is a holiday as well: Thursday
        assert_eq!(
            pairs(&pay, &[april - 2], april - 9, april),
            [(april, april - 3)]
        );
        assert_eq!(
            pairs(&Ask { off: AFTER, ..pay }, &[april + 1], april, april + 9),
            [(april, april + 2)]
        );
        assert!(pairs(&Ask { off: SKIP, ..pay }, &[], april - 9, april + 9).is_empty());
    }

    #[test]
    fn a_weekend_moves_to_one_day_and_nobody_moves_far() {
        let ask = Ask { off: BEFORE, ..ASK };
        assert_eq!(
            shown(&ask, &[], MON, MON + 8),
            [MON, MON + 1, MON + 2, MON + 3, MON + 4, MON + 7, MON + 8]
        );
        // the same whether the window starts before that Friday or on it
        assert_eq!(pairs(&ask, &[], MON + 4, MON + 6), [(MON + 4, MON + 4)]);
        let ask = Ask { off: AFTER, ..ASK };
        assert_eq!(
            pairs(&ask, &[], MON + 5, MON + 8),
            [(MON + 5, MON + 7), (MON + 8, MON + 8)]
        );
        // a house without a working day
        let ask = Ask {
            off: BEFORE,
            week: 0,
            ..ASK
        };
        assert_eq!(shown(&ask, &[], MON, MON + 1), [MON, MON + 1]);
        let ask = Ask { off: SKIP, ..ask };
        assert!(shown(&ask, &[], MON, MON + 400).is_empty());
    }

    #[test]
    fn a_window_gives_the_same_as_the_whole() {
        for unit in DAY..=YEAR {
            for off in 0..=AFTER {
                for every in [1, 2, 5] {
                    let ask = Ask {
                        start: at(30),
                        unit,
                        every,
                        days: 0b101_0010,
                        off,
                        ..ASK
                    };
                    let holidays = [at(60), at(61), at(103), at(104), at(105)];
                    let all = pairs(&ask, &holidays, 0, NEW_YEAR + 1200);
                    for from in (NEW_YEAR..NEW_YEAR + 1100).step_by(17) {
                        let some = pairs(&ask, &holidays, from, from + 40);
                        let cut: Vec<_> = all
                            .iter()
                            .copied()
                            .filter(|p| (from..=from + 40).contains(&p.1))
                            .collect();
                        assert_eq!(some, cut, "unit {unit} off {off} every {every} from {from}");
                    }
                }
            }
        }
    }

    #[test]
    fn gives_no_more_than_asked_or_than_fits() {
        assert_eq!(
            shown(&Ask { limit: 2, ..ASK }, &[], MON + 5, MON + 500),
            [MON + 5, MON + 6]
        );
        assert_eq!(shown(&ASK, &[], MON, MON + 9000).len(), (65_536 - OUT) / 8);
    }

    #[test]
    fn refuses_a_rule_that_makes_no_sense() {
        let ask = |unit, every, days, off, start, holidays, from, to| {
            cal_dates(
                start, unit, every, days, EVER, 0, off, WEEKDAYS, holidays, from, to, 0,
            )
        };
        assert_eq!(ask(DAY, 1, 0, 0, MON, 0, MON, MON), 1);
        for bad in [
            ask(0, 1, 0, 0, MON, 0, MON, MON),
            ask(6, 1, 0, 0, MON, 0, MON, MON),
            ask(DAY, 0, 0, 0, MON, 0, MON, MON),
            ask(DAY, 1000, 0, 0, MON, 0, MON, MON),
            ask(WEEK, 1, 0, 0, MON, 0, MON, MON),
            ask(WEEK, 1, 1 << 7, 0, MON, 0, MON, MON),
            ask(DAY, 1, 0, 4, MON, 0, MON, MON),
            ask(DAY, 1, 0, 0, i32::MAX, 0, MON, MON),
            ask(DAY, 1, 0, 0, MON, 1025, MON, MON),
            ask(DAY, 1, 0, 0, MON, 0, i32::MIN, MON),
            ask(DAY, 1, 0, 0, MON, 0, MON, i32::MAX),
        ] {
            assert_eq!(bad, -1);
        }
        // the last day it knows is a Sunday: that Friday
        assert_eq!(ask(YEAR, 999, 0, AFTER, FAR - 2, 1024, -FAR, FAR), 1);
    }
}
