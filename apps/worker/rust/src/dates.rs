//! Dates as the number of days since 1970-01-01: no clock and no time zone. The host turns `YYYY-MM-DD` into one.

/// 0 is Sunday. 1970-01-01 was a Thursday.
pub(super) fn weekday(day: i32) -> u32 {
    (day.rem_euclid(7) as u32 + 4) % 7
}

/// The year of a day number (the proleptic Gregorian calendar, after H. Hinnant's `civil_from_days`).
pub(super) fn year(day: i32) -> i32 {
    let z = i64::from(day) + 719_468;
    let era = z.div_euclid(146_097);
    let of_era = z.rem_euclid(146_097);
    let years = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * years + years / 4 - years / 100);
    // the year of this count begins in March: the last two months of it are the next year's January and February
    (years + era * 400 + i64::from(of_year >= 306)) as i32
}

/// The days a house works: one bit for each weekday (bit 0 is Sunday), and its holidays in order.
pub(super) struct Work<'a> {
    week: u32,
    holidays: &'a [[u8; 4]],
}

/// Nobody has to look further than this for a day of work. It ends the search in a house that has none.
const HORIZON: i32 = 1500;

impl<'a> Work<'a> {
    /// `count` holidays from the start of the buffer, each a little-endian day number, in ascending order.
    pub(super) fn read(buf: &'a [u8], week: u32, count: usize) -> Option<Self> {
        let holidays = buf.as_chunks::<4>().0.get(..count)?;
        Some(Self { week, holidays })
    }

    pub(super) fn works(&self, day: i32) -> bool {
        self.week & (1 << weekday(day)) != 0
            && self
                .holidays
                .binary_search_by_key(&day, |raw| i32::from_le_bytes(*raw))
                .is_err()
    }

    /// The `nth` working day after `day` (the first is 1).
    pub(super) fn after(&self, day: i32, nth: u32) -> Option<i32> {
        (1..=HORIZON)
            .map_while(|n| day.checked_add(n))
            .filter(|d| self.works(*d))
            .nth(nth.checked_sub(1)? as usize)
    }

    /// The last working day before `day`.
    pub(super) fn before(&self, day: i32) -> Option<i32> {
        (1..=HORIZON)
            .map_while(|n| day.checked_sub(n))
            .find(|d| self.works(*d))
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;

    pub(crate) const WEEKDAYS: u32 = 0b011_1110;

    /// 2027-01-01, a Friday.
    pub(crate) const NEW_YEAR: i32 = 20_819;

    #[test]
    fn weekdays_and_years() {
        assert_eq!(weekday(0), 4);
        assert_eq!(weekday(-1), 3);
        assert_eq!(weekday(-4), 0);
        assert_eq!(weekday(NEW_YEAR), 5);
        assert_eq!(weekday(i32::MIN), weekday(i32::MIN + 7));
        assert_eq!((year(NEW_YEAR - 1), year(NEW_YEAR)), (2026, 2027));
        // the last day of February and the first of March in a leap year, and the turn of a century that is none
        assert_eq!((year(11_016), year(11_017)), (2000, 2000));
        assert_eq!((year(0), year(-1)), (1970, 1969));
        assert_eq!((year(47_481), year(47_482)), (2099, 2100));
        // every day of two hundred years against a plain count
        let mut day = 0;
        for y in 1970..2170 {
            let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
            for _ in 0..if leap { 366 } else { 365 } {
                assert_eq!(year(day), y, "day {day}");
                day += 1;
            }
        }
    }

    #[test]
    fn working_days_skip_the_weekend_and_holidays() {
        let mut buf = [0; 16];
        for (raw, day) in buf
            .as_chunks_mut::<4>()
            .0
            .iter_mut()
            .zip([NEW_YEAR, NEW_YEAR + 3])
        {
            *raw = day.to_le_bytes();
        }
        let work = Work::read(&buf, WEEKDAYS, 2).unwrap();
        assert!(!work.works(NEW_YEAR) && !work.works(NEW_YEAR + 1) && !work.works(NEW_YEAR + 3));
        assert!(work.works(NEW_YEAR + 4));
        assert_eq!(work.after(NEW_YEAR - 1, 1), Some(NEW_YEAR + 4));
        assert_eq!(work.after(NEW_YEAR - 1, 2), Some(NEW_YEAR + 5));
        assert_eq!(work.after(NEW_YEAR, 0), None);
        assert_eq!(work.before(NEW_YEAR + 4), Some(NEW_YEAR - 1));
        assert!(Work::read(&buf, WEEKDAYS, 5).is_none());
    }

    #[test]
    fn a_house_that_never_works_has_no_next_day() {
        let work = Work::read(&[], 0, 0).unwrap();
        assert_eq!(work.after(NEW_YEAR, 1), None);
        assert_eq!(work.before(NEW_YEAR), None);
        // bits above the week mean nothing, and the ends of the range do not overflow
        let odd = Work::read(&[], 1 << 9, 0).unwrap();
        assert_eq!(odd.after(i32::MAX - 2, 1), None);
        assert_eq!(odd.before(i32::MIN + 2), None);
    }
}
