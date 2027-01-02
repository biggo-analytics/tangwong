//! Leave (ADR 0056): the working time a request takes, whether two requests meet, which way a request goes and when an
//! approver is reminded. Who may do what, the texts and every write stay on the host.
//!
//! Dates are days since 1970-01-01 and times are minutes since midnight. Holidays and stored requests come through the
//! scratch buffer, so a kernel answers a negative number when a count does not fit in it.
mod away;

use crate::{
    dates::{year, Work},
    with_buffer,
};

/// Working minutes in a day of eight hours.
const FULL_DAY: i32 = 480;
const NOON: i32 = 720;
const AFTER_LUNCH: i32 = 780;
const MIDNIGHT: i32 = 1440;
/// The longest request in days, and so the longest walk over them.
const LONGEST: i32 = 366;

/// `MORNING`: the last day only until noon. `AFTERNOON`: the first day only from one o'clock. `HOURS`: part of one day.
const MORNING: u32 = 1;
const AFTERNOON: u32 = 2;
const HOURS: u32 = 3;

struct Span {
    from: i32,
    to: i32,
    part: u32,
    start: i32,
    end: i32,
}

impl Span {
    fn sound(&self) -> bool {
        let days = i64::from(self.to) - i64::from(self.from);
        (0..i64::from(LONGEST)).contains(&days)
            && (self.part < HOURS
                || (self.part == HOURS
                    && days == 0
                    && 0 <= self.start
                    && self.start < self.end
                    && self.end <= MIDNIGHT))
    }

    /// The minutes of `day` that it covers, from the first up to but not including the second.
    fn on(&self, day: i32) -> (i32, i32) {
        if self.part == HOURS {
            return (self.start, self.end);
        }
        let start = if self.part == AFTERNOON && day == self.from {
            AFTER_LUNCH
        } else {
            0
        };
        let end = if self.part == MORNING && day == self.to {
            NOON
        } else {
            MIDNIGHT
        };
        (start, end)
    }

    fn meets(&self, other: &Span) -> bool {
        (self.from.max(other.from)..=self.to.min(other.to)).any(|day| {
            let (a, b) = (self.on(day), other.on(day));
            a.0 < b.1 && b.0 < a.1
        })
    }
}

/// Working minutes of a request, 480 a day and 240 for a half day. By the hour the lunch hour does not count. `every`
/// counts each day of the calendar, as the law counts maternity leave. Zero when nobody works then, -1 for a span that
/// makes no sense. The buffer holds the holidays.
#[no_mangle]
#[allow(clippy::too_many_arguments)] // plain numbers are all that crosses the boundary
pub extern "C" fn leave_minutes(
    from: i32,
    to: i32,
    part: u32,
    start: i32,
    end: i32,
    week: u32,
    every: u32,
    holidays: usize,
) -> i32 {
    let span = Span {
        from,
        to,
        part,
        start,
        end,
    };
    if !span.sound() {
        return -1;
    }
    with_buffer(|buf| {
        let Some(work) = Work::read(buf, week, holidays) else {
            return -1;
        };
        let counts = |day: i32| every != 0 || work.works(day);
        if part == HOURS {
            let lunch = (end.min(AFTER_LUNCH) - start.max(NOON)).max(0);
            return if counts(from) {
                (end - start - lunch).min(FULL_DAY)
            } else {
                0
            };
        }
        let days = (from..=to).filter(|day| counts(*day)).count() as i32;
        let half = match part {
            MORNING => counts(to),
            AFTERNOON => counts(from),
            _ => false,
        };
        days * FULL_DAY - if half { FULL_DAY / 2 } else { 0 }
    })
}

/// The first of `rows` stored requests that shares any minute with this one, -1 for none and -2 for input that makes no
/// sense. A row is five `i32`: from, to, part, start and end.
#[no_mangle]
pub extern "C" fn leave_clash(
    from: i32,
    to: i32,
    part: u32,
    start: i32,
    end: i32,
    rows: usize,
) -> i32 {
    let span = Span {
        from,
        to,
        part,
        start,
        end,
    };
    with_buffer(|buf| {
        let Some(rows) = buf.as_chunks::<20>().0.get(..rows) else {
            return -2;
        };
        if !span.sound() {
            return -2;
        }
        rows.iter()
            .position(|row| {
                let n = |i: usize| i32::from_le_bytes([0, 1, 2, 3].map(|b| row[i * 4 + b]));
                let other = Span {
                    from: n(0),
                    to: n(1),
                    part: n(2) as u32,
                    start: n(3),
                    end: n(4),
                };
                other.sound() && span.meets(&other)
            })
            .map_or(-1, |i| i as i32)
    })
}

/// What stands in the way of filing it `today`, as bits: 1 too late for the days this type needs ahead, 2 too far back,
/// 4 later than the end of next year, 8 longer than one request may be. A limit of 0 means none, but `back` counts as it
/// is: 0 allows no day that has passed.
#[no_mangle]
pub extern "C" fn leave_rules(
    from: i32,
    today: i32,
    ahead: i32,
    back: i32,
    longest: i32,
    minutes: i32,
) -> u32 {
    let gap = i64::from(from) - i64::from(today);
    u32::from(ahead > 0 && gap < i64::from(ahead))
        | u32::from(gap < -i64::from(back)) << 1
        | u32::from(year(from) > year(today) + 1) << 2
        | u32::from(longest > 0 && i64::from(minutes) > i64::from(longest) * i64::from(FULL_DAY))
            << 3
}

/// The minutes that a period hands on to the next: what is left of its days, never more than `limit` days.
#[no_mangle]
pub extern "C" fn leave_carry(days: i32, adjusted: i32, spent: i32, limit: i32) -> i32 {
    let left = (i64::from(days) + i64::from(adjusted)) * i64::from(FULL_DAY) - i64::from(spent);
    left.clamp(0, i64::from(limit.max(0)) * i64::from(FULL_DAY)) as i32
}

/// Where a request stands. `WAIT` has a step, the rest have none.
const WAIT: u32 = 0;
/// Sent back: the person who asked changes it and sends it again.
const BACK: u32 = 1;
const APPROVED: u32 = 2;
const REFUSED: u32 = 3;
const CANCELLED: u32 = 4;
/// Approved, and the person now asks to cancel it.
const UNDO: u32 = 5;

const YES: u32 = 0;
const NO: u32 = 1;
const RETURN: u32 = 2;
/// Changed and sent again by the person who asked.
const RESEND: u32 = 3;
/// The person who asked takes it back.
const WITHDRAW: u32 = 4;

/// The next place of a request: `state | step << 8`, or -1 when that cannot be done from where it stands. `begun` says
/// that the leave has started, so taking it back needs an approver.
#[no_mangle]
pub extern "C" fn leave_step(state: u32, event: u32, step: u32, steps: u32, begun: u32) -> i32 {
    let (next, at) = match (state, event) {
        (WAIT, YES) if step.saturating_add(1) < steps => (WAIT, step + 1),
        (WAIT, YES) => (APPROVED, step),
        (WAIT, NO) => (REFUSED, step),
        (WAIT, RETURN) => (BACK, step),
        // nobody has agreed to anything yet, so it may still change
        (WAIT, RESEND) if step == 0 => (WAIT, 0),
        (BACK, RESEND) => (WAIT, 0),
        (WAIT | BACK, WITHDRAW) => (CANCELLED, step),
        (APPROVED, WITHDRAW) if begun == 0 => (CANCELLED, step),
        (APPROVED, WITHDRAW) => (UNDO, step),
        (UNDO, YES) => (CANCELLED, step),
        (UNDO, NO | WITHDRAW) => (APPROVED, step),
        _ => return -1,
    };
    if at > 255 {
        return -1;
    }
    (next | at << 8) as i32
}

const THAI: f64 = 25_200_000.;
const DAY_MS: f64 = 86_400_000.;
/// Nine in the morning, when people start.
const MORNING_MS: f64 = 9. * 3_600_000.;

/// When somebody who has not answered hears of it again: at nine in Bangkok on the `days`-th working day after `asked`,
/// or on the last working day before `first` when that comes sooner. NaN for never. The buffer holds the holidays.
#[no_mangle]
pub extern "C" fn leave_remind(
    asked: f64,
    days: u32,
    first: i32,
    week: u32,
    holidays: usize,
) -> f64 {
    let day = ((asked + THAI) / DAY_MS).floor();
    if days == 0 || !(0. ..2_000_000.).contains(&day) {
        return f64::NAN;
    }
    let day = day as i32;
    with_buffer(|buf| {
        let Some(work) = Work::read(buf, week, holidays) else {
            return f64::NAN;
        };
        let turn = work.after(day, days);
        let eve = work.before(first).filter(|eve| *eve > day);
        match turn.into_iter().chain(eve).min() {
            Some(at) => f64::from(at) * DAY_MS + MORNING_MS - THAI,
            None => f64::NAN,
        }
    })
}

/// The first day of work after `last`, or -1. The buffer holds the holidays.
#[no_mangle]
pub extern "C" fn leave_return(last: i32, week: u32, holidays: usize) -> i32 {
    with_buffer(|buf| {
        Work::read(buf, week, holidays)
            .and_then(|work| work.after(last, 1))
            .unwrap_or(-1)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dates::tests::{NEW_YEAR, WEEKDAYS};

    /// Monday 2027-01-04.
    const MON: i32 = NEW_YEAR + 3;
    const FULL: u32 = 0;

    fn holidays(days: &[i32]) -> usize {
        with_buffer(|buf| {
            for (raw, day) in buf.as_chunks_mut::<4>().0.iter_mut().zip(days) {
                *raw = day.to_le_bytes();
            }
        });
        days.len()
    }
    fn minutes(from: i32, to: i32, part: u32, hours: (i32, i32), days: &[i32]) -> i32 {
        let n = holidays(days);
        leave_minutes(from, to, part, hours.0, hours.1, WEEKDAYS, 0, n)
    }

    #[test]
    fn counts_working_days_and_halves() {
        assert_eq!(minutes(MON, MON + 4, FULL, (0, 0), &[]), 5 * 480);
        // over the weekend, and a week with a holiday in it
        assert_eq!(minutes(MON, MON + 7, FULL, (0, 0), &[]), 6 * 480);
        assert_eq!(minutes(MON, MON + 4, FULL, (0, 0), &[MON + 1]), 4 * 480);
        assert_eq!(minutes(MON, MON + 1, AFTERNOON, (0, 0), &[]), 720);
        assert_eq!(minutes(MON, MON, MORNING, (0, 0), &[]), 240);
        // a half day is not taken off a day that does not count
        assert_eq!(minutes(MON, MON + 1, AFTERNOON, (0, 0), &[MON]), 480);
        assert_eq!(minutes(MON, MON + 1, MORNING, (0, 0), &[MON + 1]), 480);
        assert_eq!(minutes(MON - 2, MON - 1, FULL, (0, 0), &[]), 0);
    }

    #[test]
    fn counts_hours_without_lunch() {
        assert_eq!(minutes(MON, MON, HOURS, (540, 720), &[]), 180);
        assert_eq!(minutes(MON, MON, HOURS, (690, 810), &[]), 60);
        assert_eq!(minutes(MON, MON, HOURS, (720, 780), &[]), 0);
        assert_eq!(minutes(MON, MON, HOURS, (480, 1200), &[]), 480);
        assert_eq!(minutes(MON, MON, HOURS, (540, 600), &[MON]), 0);
    }

    #[test]
    fn counts_every_day_when_the_type_says_so() {
        let n = holidays(&[MON]);
        assert_eq!(
            leave_minutes(MON - 2, MON + 4, FULL, 0, 0, WEEKDAYS, 1, n),
            7 * 480
        );
        // a house that works on Saturday
        assert_eq!(
            leave_minutes(MON, MON + 6, FULL, 0, 0, WEEKDAYS | 1 << 6, 0, 0),
            6 * 480
        );
    }

    #[test]
    fn refuses_what_makes_no_sense() {
        assert_eq!(minutes(MON + 1, MON, FULL, (0, 0), &[]), -1);
        assert_eq!(minutes(MON, MON + 366, FULL, (0, 0), &[]), -1);
        assert_eq!(minutes(i32::MIN, i32::MAX, FULL, (0, 0), &[]), -1);
        assert!(minutes(MON, MON + 365, FULL, (0, 0), &[]) > 0);
        assert_eq!(minutes(MON, MON + 1, HOURS, (540, 600), &[]), -1);
        assert_eq!(minutes(MON, MON, HOURS, (600, 600), &[]), -1);
        assert_eq!(minutes(MON, MON, HOURS, (600, 1441), &[]), -1);
        assert_eq!(minutes(MON, MON, 4, (0, 0), &[]), -1);
        assert_eq!(leave_minutes(MON, MON, FULL, 0, 0, WEEKDAYS, 0, 20_000), -1);
    }

    fn stored(rows: &[[i32; 5]]) -> usize {
        with_buffer(|buf| {
            for (raw, n) in buf
                .as_chunks_mut::<4>()
                .0
                .iter_mut()
                .zip(rows.iter().flatten())
            {
                *raw = n.to_le_bytes();
            }
        });
        rows.len()
    }

    #[test]
    fn finds_requests_that_share_time() {
        let n = stored(&[
            [MON - 7, MON - 7, 0, 0, 0],
            [MON, MON + 1, 1, 0, 0],
            [MON + 3, MON + 3, 3, 540, 660],
        ]);
        assert_eq!(leave_clash(MON + 2, MON + 2, FULL, 0, 0, n), -1);
        assert_eq!(leave_clash(MON + 1, MON + 2, FULL, 0, 0, n), 1);
        // it ends at noon on the second day, so that afternoon is free
        assert_eq!(leave_clash(MON + 1, MON + 2, AFTERNOON, 0, 0, n), -1);
        assert_eq!(leave_clash(MON + 1, MON + 1, HOURS, 700, 800, n), 1);
        assert_eq!(leave_clash(MON + 1, MON + 1, HOURS, 720, 800, n), -1);
        assert_eq!(leave_clash(MON + 3, MON + 3, HOURS, 660, 720, n), -1);
        assert_eq!(leave_clash(MON + 3, MON + 3, HOURS, 650, 720, n), 2);
        assert_eq!(leave_clash(MON - 20, MON + 20, FULL, 0, 0, n), 0);
        assert_eq!(leave_clash(MON + 1, MON, FULL, 0, 0, n), -2);
        assert_eq!(leave_clash(MON, MON, FULL, 0, 0, 5000), -2);
        // a stored row that makes no sense is passed over
        let n = stored(&[[MON, MON - 1, 0, 0, 0], [MON, MON, 9, 0, 0]]);
        assert_eq!(leave_clash(MON, MON, FULL, 0, 0, n), -1);
    }

    #[test]
    fn says_what_stands_in_the_way() {
        assert_eq!(leave_rules(MON, MON, 0, 30, 0, 480), 0);
        assert_eq!(leave_rules(MON + 2, MON, 3, 30, 0, 480), 1);
        assert_eq!(leave_rules(MON + 3, MON, 3, 30, 0, 480), 0);
        assert_eq!(leave_rules(MON - 30, MON, 0, 30, 0, 480), 0);
        assert_eq!(leave_rules(MON - 31, MON, 0, 30, 0, 480), 2);
        assert_eq!(leave_rules(MON - 1, MON, 0, 0, 0, 480), 2);
        assert_eq!(leave_rules(MON - 31, MON, 2, 30, 0, 480), 3);
        // the last day of next year, and the day after it
        assert_eq!(leave_rules(NEW_YEAR + 730, NEW_YEAR, 0, 0, 0, 480), 0);
        assert_eq!(leave_rules(NEW_YEAR + 731, NEW_YEAR, 0, 0, 0, 480), 4);
        assert_eq!(leave_rules(MON, MON, 0, 30, 5, 5 * 480), 0);
        assert_eq!(leave_rules(MON, MON, 0, 30, 5, 5 * 480 + 1), 8);
        assert_eq!(leave_rules(i32::MAX, i32::MIN, 0, 0, 0, 0), 4);
    }

    #[test]
    fn hands_on_what_is_left_up_to_the_limit() {
        assert_eq!(leave_carry(6, 0, 4 * 480, 5), 2 * 480);
        assert_eq!(leave_carry(6, 2, 480, 5), 5 * 480);
        assert_eq!(leave_carry(6, -2, 5 * 480, 5), 0);
        assert_eq!(leave_carry(6, 0, 0, 0), 0);
        assert_eq!(leave_carry(6, 0, 0, -3), 0);
    }

    #[test]
    fn a_request_goes_step_by_step() {
        let go = |state, event, step, steps, begun| {
            let next = leave_step(state, event, step, steps, begun);
            (next >= 0).then_some((next as u32 & 255, next as u32 >> 8))
        };
        assert_eq!(go(WAIT, YES, 0, 2, 0), Some((WAIT, 1)));
        assert_eq!(go(WAIT, YES, 1, 2, 0), Some((APPROVED, 1)));
        assert_eq!(go(WAIT, YES, 0, 0, 0), Some((APPROVED, 0)));
        assert_eq!(go(WAIT, NO, 1, 3, 0), Some((REFUSED, 1)));
        assert_eq!(go(WAIT, RETURN, 1, 2, 0), Some((BACK, 1)));
        assert_eq!(go(BACK, RESEND, 1, 2, 0), Some((WAIT, 0)));
        assert_eq!(go(WAIT, RESEND, 0, 2, 0), Some((WAIT, 0)));
        assert_eq!(go(WAIT, RESEND, 1, 2, 0), None);
        assert_eq!(go(WAIT, WITHDRAW, 1, 2, 0), Some((CANCELLED, 1)));
        assert_eq!(go(BACK, WITHDRAW, 1, 2, 0), Some((CANCELLED, 1)));
        assert_eq!(go(APPROVED, WITHDRAW, 1, 2, 0), Some((CANCELLED, 1)));
        assert_eq!(go(APPROVED, WITHDRAW, 1, 2, 1), Some((UNDO, 1)));
        assert_eq!(go(UNDO, YES, 1, 2, 1), Some((CANCELLED, 1)));
        assert_eq!(go(UNDO, NO, 1, 2, 1), Some((APPROVED, 1)));
        assert_eq!(go(UNDO, WITHDRAW, 1, 2, 1), Some((APPROVED, 1)));
        assert_eq!(go(WAIT, YES, u32::MAX, 0, 0), None);
    }

    #[test]
    fn what_is_over_stays_over() {
        for state in [REFUSED, CANCELLED, 6, u32::MAX] {
            for event in 0..=5 {
                assert_eq!(leave_step(state, event, 0, 2, 0), -1);
            }
        }
        for event in [YES, NO, RETURN, RESEND, 5] {
            assert_eq!(leave_step(APPROVED, event, 0, 2, 0), -1);
        }
        for event in [YES, NO, RETURN, 5] {
            assert_eq!(leave_step(BACK, event, 0, 2, 0), -1);
        }
        for event in [RETURN, RESEND, 5] {
            assert_eq!(leave_step(UNDO, event, 0, 2, 0), -1);
        }
    }

    fn nine(day: i32) -> f64 {
        f64::from(day) * DAY_MS + 2. * 3_600_000.
    }

    #[test]
    fn reminds_on_working_mornings() {
        // asked on Friday evening: the next working day is Monday
        let friday = nine(MON - 3) + 9. * 3_600_000.;
        let never = i32::MAX;
        assert_eq!(leave_remind(friday, 1, never, WEEKDAYS, 0), nine(MON));
        assert_eq!(leave_remind(friday, 2, never, WEEKDAYS, 0), nine(MON + 1));
        // half past one on Saturday morning is Saturday in Bangkok, though Friday in UTC
        assert_eq!(
            leave_remind(nine(MON - 2) - 7.5 * 3_600_000., 1, never, WEEKDAYS, 0),
            nine(MON)
        );
        let n = holidays(&[MON]);
        assert_eq!(leave_remind(friday, 1, never, WEEKDAYS, n), nine(MON + 1));
        // the last working day before the leave starts, when that is sooner
        assert_eq!(
            leave_remind(nine(MON), 3, MON + 2, WEEKDAYS, 0),
            nine(MON + 1)
        );
        // but not the day it was asked, or one before it
        assert_eq!(
            leave_remind(nine(MON), 3, MON + 1, WEEKDAYS, 0),
            nine(MON + 3)
        );
        assert_eq!(
            leave_remind(nine(MON), 3, MON - 9, WEEKDAYS, 0),
            nine(MON + 3)
        );
    }

    #[test]
    fn never_reminds_without_a_day() {
        assert!(leave_remind(nine(MON), 0, i32::MAX, WEEKDAYS, 0).is_nan());
        assert!(leave_remind(nine(MON), 1, i32::MIN, 0, 0).is_nan());
        assert!(leave_remind(f64::NAN, 1, i32::MAX, WEEKDAYS, 0).is_nan());
        assert!(leave_remind(f64::INFINITY, 1, i32::MAX, WEEKDAYS, 0).is_nan());
        assert!(leave_remind(nine(MON), 1, i32::MAX, WEEKDAYS, 20_000).is_nan());
    }

    #[test]
    fn knows_the_day_people_are_back() {
        assert_eq!(leave_return(MON - 3, WEEKDAYS, 0), MON);
        assert_eq!(leave_return(MON - 3, 0, 0), -1);
        let n = holidays(&[MON]);
        assert_eq!(leave_return(MON - 3, WEEKDAYS, n), MON + 1);
        assert_eq!(leave_return(MON, WEEKDAYS, 20_000), -1);
    }
}
