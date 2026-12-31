//! A calendar in the form that other calendar programs read (RFC 5545). Every time of something that repeats is written
//! out, so that a program needs to know nothing about the rules or the holidays of the house.
//!
//! The fields, by tag. `n` the name of the calendar · `h` the host of the site, for the identifiers · `e` begins an entry
//! with its identifier · `s` its numbers: day, first minute (-1 for the whole day), length in minutes or days, and when it
//! was last changed in seconds since 1970 · `t` title · `p` place · `d` description · `u` address of the page ·
//! `f` free time: nobody is busy because of it
use crate::{
    dates::civil,
    text::{clean, fields, one_line, with_text},
};

/// Bangkok is seven hours ahead all year.
const THAI: i64 = 7 * 60;
const DAY: i64 = 1440;

/// A line of at most 75 bytes; what is longer goes on after a line break and a space, never inside a character.
fn line(text: &str, out: &mut String) {
    let mut room = 75;
    for c in text.chars() {
        if c.len_utf8() > room {
            out.push_str("\r\n ");
            room = 74;
        }
        out.push(c);
        room -= c.len_utf8();
    }
    out.push_str("\r\n");
}

/// What people typed, in a value: `\`, `;`, `,` and line breaks have a meaning of their own there.
fn value(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 8);
    for c in clean(text) {
        match c {
            '\n' => out.push_str("\\n"),
            '\\' | ';' | ',' => out.extend(['\\', c]),
            c => out.push(c),
        }
    }
    out
}

fn date(day: i64) -> Option<String> {
    let (year, month, day) = civil(i32::try_from(day).ok()?);
    (0..=9999)
        .contains(&year)
        .then(|| format!("{year:04}{month:02}{day:02}"))
}

/// Minutes since 1970 in UTC.
fn stamp(minutes: i64, seconds: i64) -> Option<String> {
    let (day, minute) = (minutes.div_euclid(DAY), minutes.rem_euclid(DAY));
    Some(format!(
        "{}T{:02}{:02}{seconds:02}Z",
        date(day)?,
        minute / 60,
        minute % 60
    ))
}

#[derive(Default)]
struct Entry<'a> {
    id: &'a str,
    numbers: &'a str,
    title: &'a str,
    place: &'a str,
    about: &'a str,
    url: &'a str,
    free: bool,
}

impl Entry<'_> {
    fn write(&self, host: &str, out: &mut String) -> Option<()> {
        let mut numbers = self.numbers.split(',').map(str::parse::<i64>);
        let mut next = || numbers.next()?.ok();
        let (day, first, length, changed) = (next()?, next()?, next()?, next()?);
        // the identifier is ours, never text that somebody typed
        let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '.');
        if self.id.is_empty()
            || !self.id.chars().all(plain)
            || !(-200_000..=200_000).contains(&day)
            || !(-1..DAY).contains(&first)
            || !(1..=100_000).contains(&length)
            || !(0..=100_000_000_000).contains(&changed)
        {
            return None;
        }
        let (start, end) = if first < 0 {
            let at = |day| Some(format!(";VALUE=DATE:{}", date(day)?));
            (at(day)?, at(day + length)?)
        } else {
            let from = day * DAY + first - THAI;
            let at = |minute| Some(format!(":{}", stamp(minute, 0)?));
            (at(from)?, at(from + length)?)
        };
        line("BEGIN:VEVENT", out);
        line(&format!("UID:{}@{host}", self.id), out);
        line(
            &format!("DTSTAMP:{}", stamp(changed / 60, changed % 60)?),
            out,
        );
        line(&format!("DTSTART{start}"), out);
        line(&format!("DTEND{end}"), out);
        line(
            &format!("SUMMARY:{}", value(&one_line(self.title, 200))),
            out,
        );
        for (name, text) in [("LOCATION", self.place), ("DESCRIPTION", self.about)] {
            if !text.is_empty() {
                line(&format!("{name}:{}", value(text)), out);
            }
        }
        if !self.url.is_empty() {
            if !self.url.starts_with("http")
                || self
                    .url
                    .chars()
                    .any(|c| c.is_whitespace() || c.is_control())
            {
                return None;
            }
            line(&format!("URL:{}", self.url), out);
        }
        line(
            if self.free {
                "TRANSP:TRANSPARENT"
            } else {
                "TRANSP:OPAQUE"
            },
            out,
        );
        line("END:VEVENT", out);
        Some(())
    }
}

/// The whole file. An entry that makes no sense refuses all of it: a program that reads half a calendar deletes the rest.
#[no_mangle]
pub extern "C" fn cal_ics() -> i32 {
    with_text(|input, out| {
        let parts = fields(input)?;
        let one = |tag| parts.iter().find(|part| part.0 == tag).map(|part| part.1);
        let host = one(b'h')?;
        if host.is_empty()
            || !host
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '.'))
        {
            return None;
        }
        let name = value(&one_line(one(b'n')?, 100));
        for text in [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//TangWong//Calendar//TH",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            "X-WR-TIMEZONE:Asia/Bangkok",
            "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
            "X-PUBLISHED-TTL:PT1H",
        ] {
            line(text, out);
        }
        line(&format!("NAME:{name}"), out);
        line(&format!("X-WR-CALNAME:{name}"), out);
        let mut entry: Option<Entry> = None;
        for (tag, text) in &parts {
            if *tag == b'e' {
                if let Some(done) = entry.take() {
                    done.write(host, out)?;
                }
                entry = Some(Entry {
                    id: text,
                    ..Entry::default()
                });
                continue;
            }
            let Some(entry) = &mut entry else {
                continue;
            };
            match tag {
                b's' => entry.numbers = text,
                b't' => entry.title = text,
                b'p' => entry.place = text,
                b'd' => entry.about = text,
                b'u' => entry.url = text,
                b'f' => entry.free = true,
                _ => return None,
            }
        }
        if let Some(last) = entry {
            last.write(host, out)?;
        }
        line("END:VCALENDAR", out);
        Some(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::text::tests::{answer, put};

    fn file(entries: &[(u8, &str)]) -> Option<String> {
        put(&[&[(b'n', "บ้านทดสอบ"), (b'h', "house.example")], entries].concat());
        let size = cal_ics();
        (size >= 0).then(|| answer(size))
    }
    /// Lines as a program reads them, with the folded ones put together again.
    fn lines(file: &str) -> Vec<String> {
        assert!(file
            .split("\r\n")
            .all(|raw| raw.len() <= 75 && !raw.contains('\n')));
        file.replace("\r\n ", "")
            .split("\r\n")
            .map(str::to_owned)
            .collect()
    }

    #[test]
    fn a_timed_entry_and_a_whole_day() {
        let file = file(&[
            (b'e', "m12-20822"),
            // 2027-01-04 09:30 for 45 minutes, changed at 2027-01-01 00:00:05 UTC
            (b's', "20822,570,45,1798761605"),
            (b't', "ประชุมทีม"),
            (b'p', "ห้องประชุม, ชั้น 2"),
            (b'd', "วาระ;\nข้อ 1\\2"),
            (b'u', "https://house.example/h/1?cal=12"),
            (b'e', "h20819"),
            (b's', "20819,-1,2,0"),
            (b't', "วันขึ้นปีใหม่"),
            (b'f', ""),
        ])
        .unwrap();
        let lines = lines(&file);
        for wanted in [
            "BEGIN:VCALENDAR",
            "NAME:บ้านทดสอบ",
            "UID:m12-20822@house.example",
            "DTSTAMP:20270101T000005Z",
            "DTSTART:20270104T023000Z",
            "DTEND:20270104T031500Z",
            "SUMMARY:ประชุมทีม",
            "LOCATION:ห้องประชุม\\, ชั้น 2",
            "DESCRIPTION:วาระ\\;\\nข้อ 1\\\\2",
            "URL:https://house.example/h/1?cal=12",
            "TRANSP:OPAQUE",
            "DTSTART;VALUE=DATE:20270101",
            "DTEND;VALUE=DATE:20270103",
            "TRANSP:TRANSPARENT",
            "END:VCALENDAR",
        ] {
            assert!(lines.iter().any(|line| line == wanted), "{wanted}");
        }
        assert_eq!(lines.iter().filter(|line| *line == "END:VEVENT").count(), 2);
        assert_eq!(lines.last().unwrap(), "");
        // the second one has no place, no description and no address
        assert_eq!(
            lines
                .iter()
                .filter(|line| line.starts_with("LOCATION"))
                .count(),
            1
        );
        assert_eq!(
            lines.iter().filter(|line| line.starts_with("URL")).count(),
            1
        );
    }

    #[test]
    fn early_morning_is_the_day_before_in_utc_and_midnight_may_pass() {
        let file = file(&[(b'e', "a"), (b's', "20819,60,1440,0"), (b't', "x")]).unwrap();
        assert!(file.contains("DTSTART:20261231T180000Z\r\nDTEND:20270101T180000Z"));
    }

    #[test]
    fn long_lines_are_folded_between_characters() {
        let title = "ก".repeat(150);
        let file = file(&[(b'e', "a"), (b's', "0,-1,1,0"), (b't', &title)]).unwrap();
        assert!(lines(&file).contains(&format!("SUMMARY:{title}")));
        let mut out = String::new();
        line(&"a".repeat(75), &mut out);
        assert_eq!(out.len(), 77);
        out.clear();
        line(&"a".repeat(76), &mut out);
        assert_eq!(out, format!("{}\r\n a\r\n", "a".repeat(75)));
    }

    #[test]
    fn text_cannot_leave_its_value() {
        let file = file(&[
            (b'e', "a"),
            (b's', "0,-1,1,0"),
            (b't', "x\r\nEND:VEVENT\u{7}\u{202e}"),
            (b'd', "a\r\nBEGIN:VALARM"),
        ])
        .unwrap();
        let lines = lines(&file);
        assert!(lines.contains(&"SUMMARY:x END:VEVENT".to_owned()));
        assert!(lines.contains(&"DESCRIPTION:a\\nBEGIN:VALARM".to_owned()));
        assert_eq!(
            lines
                .iter()
                .filter(|line| line.starts_with("END:VEVENT"))
                .count(),
            1
        );
    }

    #[test]
    fn an_empty_calendar_is_still_a_calendar() {
        assert!(file(&[])
            .unwrap()
            .ends_with("X-WR-CALNAME:บ้านทดสอบ\r\nEND:VCALENDAR\r\n"));
    }

    #[test]
    fn refuses_what_makes_no_sense() {
        for (id, numbers) in [
            ("", "0,-1,1,0"),
            ("a b", "0,-1,1,0"),
            ("a", ""),
            ("a", "0,-1,1"),
            ("a", "x,-1,1,0"),
            ("a", "200001,-1,1,0"),
            ("a", "0,1440,1,0"),
            ("a", "0,-2,1,0"),
            ("a", "0,0,0,0"),
            ("a", "0,0,1,-1"),
        ] {
            assert_eq!(
                file(&[(b'e', id), (b's', numbers), (b't', "x")]),
                None,
                "{id} {numbers}"
            );
        }
        let entry = [(b'e', "a"), (b's', "0,-1,1,0")];
        assert_eq!(
            file(&[entry[0], entry[1], (b'u', "javascript:alert(1)")]),
            None
        );
        assert_eq!(file(&[entry[0], entry[1], (b'u', "https://a b")]), None);
        assert_eq!(file(&[entry[0], entry[1], (b'q', "?")]), None);
        // a year with five digits has no place in the format
        assert_eq!(date(4_000_000), None);
        put(&[(b'n', "x"), (b'h', "a@b")]);
        assert_eq!(cal_ics(), -1);
        put(&[(b'h', "house.example")]);
        assert_eq!(cal_ics(), -1);
    }
}
