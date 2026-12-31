//! Dates as the number of days since 1970-01-01: no clock and no time zone. The host turns `YYYY-MM-DD` into one.

/// 0 is Sunday. 1970-01-01 was a Thursday.
pub(super) fn weekday(day: i32) -> u32 {
    (day.rem_euclid(7) as u32 + 4) % 7
}

/// Year, month (1 to 12) and day of a day number (the proleptic Gregorian calendar, after H. Hinnant's
/// `civil_from_days`).
pub(super) fn civil(day: i32) -> (i32, u32, u32) {
    let z = i64::from(day) + 719_468;
    let era = z.div_euclid(146_097);
    let of_era = z.rem_euclid(146_097);
    let years = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * years + years / 4 - years / 100);
    // the year of this count begins in March: the last two months of it are the next year's January and February
    let from_march = (5 * of_year + 2) / 153;
    let date = of_year - (153 * from_march + 2) / 5 + 1;
    let month = if from_march < 10 {
        from_march + 3
    } else {
        from_march - 9
    };
    let year = years + era * 400 + i64::from(month <= 2);
    (year as i32, month as u32, date as u32)
}

#[cfg(feature = "worker")]
pub(super) fn year(day: i32) -> i32 {
    civil(day).0
}

/// The day number of a date. A month outside 1 to 12 counts on into the years around it.
pub(super) fn day_of(year: i32, month: i32, date: u32) -> i32 {
    let months = i64::from(year) * 12 + i64::from(month) - 1;
    let (year, month) = (months.div_euclid(12), months.rem_euclid(12) + 1);
    let from_march = (month + 9) % 12;
    let year = year - i64::from(month <= 2);
    let of_era = year.rem_euclid(400);
    let of_year = (153 * from_march + 2) / 5 + i64::from(date) - 1;
    let days = of_era * 365 + of_era / 4 - of_era / 100 + of_year;
    (year.div_euclid(400) * 146_097 + days - 719_468) as i32
}

/// The days a house works: one bit for each weekday (bit 0 is Sunday), and its holidays in order.
pub(super) struct Work<'a> {
    week: u32,
    holidays: &'a [[u8; 4]],
}

/// Nobody has to look further than this for a day of work. It ends the search in a house that has none.
#[cfg(feature = "worker")]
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
    #[cfg(feature = "worker")]
    pub(super) fn after(&self, day: i32, nth: u32) -> Option<i32> {
        (1..=HORIZON)
            .map_while(|n| day.checked_add(n))
            .filter(|d| self.works(*d))
            .nth(nth.checked_sub(1)? as usize)
    }

    /// The last working day before `day`.
    #[cfg(feature = "worker")]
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
        assert_eq!(civil(NEW_YEAR), (2027, 1, 1));
        assert_eq!(civil(11_016), (2000, 2, 29));
        assert_eq!(civil(-1), (1969, 12, 31));
        // every day of two hundred years against a plain count
        let mut day = 0;
        for y in 1970..2170 {
            let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
            for month in 1..=12 {
                let length = match month {
                    4 | 6 | 9 | 11 => 30,
                    2 if leap => 29,
                    2 => 28,
                    _ => 31,
                };
                for date in 1..=length {
                    assert_eq!((year(day), civil(day)), (y, (y, month, date)), "day {day}");
                    assert_eq!(day_of(y, month as i32, date), day);
                    day += 1;
                }
            }
        }
    }

    #[test]
    fn months_count_on_into_other_years() {
        assert_eq!(day_of(2026, 13, 1), NEW_YEAR);
        assert_eq!(day_of(2028, -11, 1), NEW_YEAR);
        assert_eq!(day_of(2027, 0, 31), NEW_YEAR - 1);
        assert_eq!(civil(day_of(1600, 2, 29)), (1600, 2, 29));
        assert_eq!(civil(i32::MAX).1, 7);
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
